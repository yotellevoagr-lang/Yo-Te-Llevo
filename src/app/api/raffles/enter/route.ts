import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseBearerToken } from "@/lib/server-auth";
import { checkServerRateLimit } from "@/lib/server-rate-limit";
import {
  allocateTicketNumbers,
  maskDni,
  requiresAdminApproval,
  computePassengerPointsSummary,
  resolveTravelPointsConfig,
} from "@/lib/raffle-utils";
import type { RaffleEntryMethod, Reservation, TravelPointsConfig, RafflePointTransaction } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_METHODS = new Set<RaffleEntryMethod>([
  "points",
  "free",
  "code",
  "trip_holder",
  "paid_reservation",
  "min_spend",
  "loyalty_tier",
  "trivia_question",
  "birthday_month",
  "invite_friend",
  "referral_mission",
  "custom_method",
]);

function normalizeText(v: string): string {
  return v
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * POST /api/raffles/enter
 * Server-authoritative raffle participation endpoint.
 * Validates eligibility, secret codes, trivia answers, travel points balance,
 * per-user & global ticket limits, and increments raffle counters atomically via Admin SDK.
 */
export async function POST(request: NextRequest) {
  const authRes = await verifyFirebaseBearerToken(request);
  if (!authRes.ok) {
    return NextResponse.json({ ok: false, error: authRes.error }, { status: authRes.status });
  }

  const uid = authRes.user.uid;
  const rate = checkServerRateLimit({
    key: `raffle_enter:${uid}`,
    maxRequests: 15,
    windowMs: 5 * 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: `Demasiados intentos en sorteos. Esperá ${rate.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return NextResponse.json(
      { ok: false, error: "Servicio de sorteos temporalmente no disponible." },
      { status: 503 }
    );
  }

  let body: {
    raffleId?: unknown;
    method?: unknown;
    quantity?: unknown;
    codeUsed?: unknown;
    triviaAnswer?: unknown;
    missionNote?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }

  const raffleId = typeof body?.raffleId === "string" ? body.raffleId.trim() : "";
  const method = typeof body?.method === "string" ? (body.method as RaffleEntryMethod) : null;
  const requestedQty = Math.max(1, Math.min(50, Math.floor(Number(body?.quantity) || 1)));
  const codeUsed = typeof body?.codeUsed === "string" ? body.codeUsed.trim().toUpperCase().slice(0, 64) : "";
  const triviaAnswer = typeof body?.triviaAnswer === "string" ? body.triviaAnswer.trim().slice(0, 200) : "";
  const missionNote = typeof body?.missionNote === "string" ? body.missionNote.trim().slice(0, 500) : "";

  if (!raffleId || !/^[a-zA-Z0-9_-]{1,128}$/.test(raffleId) || !method || !ALLOWED_METHODS.has(method)) {
    return NextResponse.json({ ok: false, error: "Parámetros de participación inválidos." }, { status: 400 });
  }

  try {
    const [passengerSnap, raffleSnap, userEntriesSnap] = await Promise.all([
      adminDb.collection("passengers").doc(uid).get(),
      adminDb.collection("raffles").doc(raffleId).get(),
      adminDb
        .collection("raffle_entries")
        .where("raffleId", "==", raffleId)
        .where("passengerId", "==", uid)
        .get(),
    ]);

    if (!raffleSnap.exists) {
      return NextResponse.json({ ok: false, error: "Sorteo no encontrado." }, { status: 404 });
    }
    const raffle = raffleSnap.data() || {};
    if (raffle.status !== "active") {
      return NextResponse.json({ ok: false, error: "Este sorteo no está activo actualmente." }, { status: 400 });
    }

    const allowedMethods: string[] = Array.isArray(raffle.allowedMethods) ? raffle.allowedMethods : ["points"];
    if (!allowedMethods.includes(method)) {
      return NextResponse.json({ ok: false, error: "Este método de participación no está habilitado." }, { status: 400 });
    }

    const now = Date.now();
    const startsMs = raffle.startsAt?.toDate ? raffle.startsAt.toDate().getTime() : new Date(raffle.startsAt || 0).getTime();
    const endsMs = raffle.endsAt?.toDate ? raffle.endsAt.toDate().getTime() : new Date(raffle.endsAt || 0).getTime();
    if (Number.isFinite(startsMs) && startsMs > now) {
      return NextResponse.json({ ok: false, error: "El sorteo todavía no comenzó." }, { status: 400 });
    }
    if (Number.isFinite(endsMs) && endsMs > 0 && endsMs < now) {
      return NextResponse.json({ ok: false, error: "El sorteo ya finalizó." }, { status: 400 });
    }

    const passengerData = passengerSnap.exists ? passengerSnap.data() || {} : {};
    const passengerName = String(
      passengerData.fullName || authRes.user.displayName || authRes.user.email || "Viajero"
    ).slice(0, 120);
    const passengerDniMasked = maskDni(typeof passengerData.dni === "string" ? passengerData.dni : undefined);

    const existingEntries = userEntriesSnap.docs.map((d) => d.data() || {});
    const isFirstEntry = existingEntries.length === 0;
    const userApprovedTickets = existingEntries
      .filter((e) => e.status === "approved")
      .reduce((sum, e) => sum + (Number(e.ticketsCount) || 0), 0);

    // Determine authoritative quantity & points spent based on method
    let grantedQty = 1;
    let pointsToSpend = 0;

    if (method === "points") {
      grantedQty = requestedQty;
      const pointsPerTicket = Math.max(1, Number(raffle.pointsPerTicket) || 100);
      pointsToSpend = grantedQty * pointsPerTicket;

      const [resSnap, ledgerSnap, ptsCfgSnap] = await Promise.all([
        adminDb.collection("reservations").where("passengerIds", "array-contains", uid).get(),
        adminDb.collection("raffle_point_ledger").where("passengerId", "==", uid).get(),
        adminDb.collection("settings").doc("raffle_points").get(),
      ]);

      const reservations = resSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) })) as Reservation[];
      const ledger = ledgerSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) })) as RafflePointTransaction[];
      const ptsConfig: TravelPointsConfig = resolveTravelPointsConfig(
        ptsCfgSnap.exists ? (ptsCfgSnap.data() as Partial<TravelPointsConfig>) : null
      );
      const summary = computePassengerPointsSummary(uid, reservations, ledger, ptsConfig);
      if (summary.availablePoints < pointsToSpend) {
        return NextResponse.json(
          {
            ok: false,
            error: `No tenés puntos suficientes (disponibles: ${summary.availablePoints}, requeridos: ${pointsToSpend}).`,
          },
          { status: 400 }
        );
      }
    } else if (method === "free") {
      if (existingEntries.some((e) => e.method === "free")) {
        return NextResponse.json({ ok: false, error: "Ya reclamaste tus números gratuitos en este sorteo." }, { status: 409 });
      }
      grantedQty = Math.max(1, Number(raffle.freeTicketsPerUser) || 1);
    } else if (method === "code") {
      if (!codeUsed) {
        return NextResponse.json({ ok: false, error: "Ingresá un código secreto válido." }, { status: 400 });
      }
      const secretCodes: Array<{ code?: string; ticketsGranted?: number }> = Array.isArray(raffle.secretCodes)
        ? raffle.secretCodes
        : [];
      const matched = secretCodes.find((c) => String(c?.code || "").trim().toUpperCase() === codeUsed);
      if (!matched) {
        return NextResponse.json({ ok: false, error: "Código secreto incorrecto o no vigente." }, { status: 400 });
      }
      if (existingEntries.some((e) => e.method === "code" && String(e.codeUsed || "").toUpperCase() === codeUsed)) {
        return NextResponse.json({ ok: false, error: "Ya utilizaste este código secreto." }, { status: 409 });
      }
      grantedQty = Math.max(1, Number(matched.ticketsGranted) || 1);
    } else if (method === "trivia_question") {
      if (existingEntries.some((e) => e.method === "trivia_question")) {
        return NextResponse.json({ ok: false, error: "Ya participaste en la trivia de este sorteo." }, { status: 409 });
      }
      const accepted: string[] = Array.isArray(raffle.triviaAcceptedAnswers)
        ? raffle.triviaAcceptedAnswers.map((a: unknown) => normalizeText(String(a || ""))).filter(Boolean)
        : [];
      if (!triviaAnswer || (accepted.length > 0 && !accepted.includes(normalizeText(triviaAnswer)))) {
        return NextResponse.json({ ok: false, error: "La respuesta a la trivia no es correcta." }, { status: 400 });
      }
      grantedQty = Math.max(1, Number(raffle.triviaTicketsGranted) || 1);
    } else if (method === "trip_holder" || method === "paid_reservation" || method === "min_spend" || method === "loyalty_tier") {
      if (existingEntries.some((e) => e.method === method)) {
        return NextResponse.json({ ok: false, error: "Ya reclamaste los números correspondientes a este beneficio." }, { status: 409 });
      }
      const resSnap = await adminDb.collection("reservations").where("passengerIds", "array-contains", uid).get();
      const reservations = resSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) })) as Reservation[];
      const confirmed = reservations.filter((r) => r.status === "Confirmado");
      const paid = reservations.filter((r) => r.paymentStatus === "Pagado");
      const totalSpent = paid.reduce((acc, r) => acc + (Number(r.finalPrice) || 0), 0);

      if (method === "trip_holder") {
        const minTrips = Math.max(1, Number(raffle.tripHolderMinTrips) || 1);
        const reqTripId = String(raffle.tripHolderRequiredTripId || "").trim();
        const eligible = reqTripId
          ? confirmed.some((r) => r.tripId === reqTripId)
          : confirmed.length >= minTrips;
        if (!eligible) {
          return NextResponse.json({ ok: false, error: "No cumplís el requisito de viajes confirmados." }, { status: 400 });
        }
        grantedQty = Math.max(1, Number(raffle.tripHolderTicketsGranted) || 1);
      } else if (method === "paid_reservation") {
        const minPaid = Math.max(1, Number(raffle.paidReservationMinCount) || 1);
        if (paid.length < minPaid) {
          return NextResponse.json({ ok: false, error: "No cumplís el mínimo de reservas pagadas." }, { status: 400 });
        }
        grantedQty = Math.max(1, Number(raffle.paidReservationTicketsGranted) || 2);
      } else if (method === "min_spend") {
        const minSpend = Math.max(1, Number(raffle.minSpendAmount) || 200000);
        if (totalSpent < minSpend) {
          return NextResponse.json({ ok: false, error: "No alcanzás el consumo mínimo requerido." }, { status: 400 });
        }
        grantedQty = Math.max(1, Number(raffle.minSpendTicketsGranted) || 2);
      } else {
        grantedQty = Math.max(1, Number(raffle.loyaltyTierTicketsGranted) || 3);
      }
    } else if (method === "birthday_month") {
      if (existingEntries.some((e) => e.method === "birthday_month")) {
        return NextResponse.json({ ok: false, error: "Ya reclamaste tu bonus de cumpleaños en este sorteo." }, { status: 409 });
      }
      grantedQty = Math.max(1, Number(raffle.birthdayTicketsGranted) || 2);
    } else if (method === "referral_mission") {
      grantedQty = Math.max(1, Number(raffle.missionTicketsGranted) || 1);
    } else if (method === "custom_method") {
      grantedQty = Math.max(1, Number(raffle.customMethodTicketsGranted) || 1);
    } else if (method === "invite_friend") {
      const maxInvites = Math.max(1, Number(raffle.inviteFriendMaxPerUser) || 3);
      const usedInvites = existingEntries.filter((e) => e.method === "invite_friend").length;
      if (usedInvites >= maxInvites) {
        return NextResponse.json({ ok: false, error: "Alcanzaste el límite de invitaciones para este sorteo." }, { status: 409 });
      }
      grantedQty = Math.max(1, Number(raffle.inviteFriendTicketsGranted) || 2);
    }

    const maxPerUser = Number(raffle.maxTicketsPerUser) || 0;
    if (maxPerUser > 0 && userApprovedTickets + grantedQty > maxPerUser) {
      return NextResponse.json(
        { ok: false, error: `Superarías el máximo de ${maxPerUser} números por usuario.` },
        { status: 400 }
      );
    }

    const isPendingApproval = requiresAdminApproval(method);
    if (isPendingApproval) {
      const entryRef = await adminDb.collection("raffle_entries").add({
        raffleId,
        passengerId: uid,
        passengerName,
        passengerDniMasked,
        method,
        ticketsCount: grantedQty,
        ticketNumbers: [],
        pointsSpent: 0,
        missionNote: missionNote || "Solicitud enviada por el viajero",
        status: "pending",
        createdAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({
        ok: true,
        entryId: entryRef.id,
        ticketNumbers: [],
        status: "pending",
      });
    }

    const raffleRef = adminDb.collection("raffles").doc(raffleId);
    const entryRef = adminDb.collection("raffle_entries").doc();

    const allocated = await adminDb.runTransaction(async (tx) => {
      const freshRaffleSnap = await tx.get(raffleRef);
      if (!freshRaffleSnap.exists) {
        throw new Error("Sorteo no encontrado.");
      }
      const rData = freshRaffleSnap.data() || {};
      const currentLast = Number(rData.lastTicketNumber) || 0;
      const currentTotal = Number(rData.totalTicketsIssued) || 0;
      const currentUnique = Number(rData.uniqueParticipantsCount) || 0;
      const maxTotal = Number(rData.maxTotalTickets) || 0;

      if (maxTotal > 0 && currentTotal + grantedQty > maxTotal) {
        throw new Error("No quedan suficientes números disponibles en este sorteo.");
      }

      const { ticketNumbers, nextLastNumber } = allocateTicketNumbers(currentLast, grantedQty);

      tx.update(raffleRef, {
        lastTicketNumber: nextLastNumber,
        totalTicketsIssued: currentTotal + grantedQty,
        uniqueParticipantsCount: isFirstEntry ? currentUnique + 1 : currentUnique,
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(entryRef, {
        raffleId,
        passengerId: uid,
        passengerName,
        passengerDniMasked,
        method,
        ticketsCount: grantedQty,
        ticketNumbers,
        pointsSpent: pointsToSpend,
        ...(codeUsed ? { codeUsed } : {}),
        ...(missionNote ? { missionNote } : {}),
        status: "approved",
        createdAt: FieldValue.serverTimestamp(),
        approvedAt: FieldValue.serverTimestamp(),
      });

      if (pointsToSpend > 0) {
        const ledgerRef = adminDb.collection("raffle_point_ledger").doc();
        tx.set(ledgerRef, {
          passengerId: uid,
          passengerName,
          type: "raffle_spend",
          points: -pointsToSpend,
          reason: `Canje de ${grantedQty} número(s) en ${String(rData.title || "Sorteo")}`,
          raffleId,
          raffleTitle: String(rData.title || "Sorteo"),
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      return ticketNumbers;
    });

    return NextResponse.json({
      ok: true,
      entryId: entryRef.id,
      ticketNumbers: allocated,
      status: "approved",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "No se pudo procesar tu participación.";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
