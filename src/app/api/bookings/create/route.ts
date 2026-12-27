import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseBearerToken } from "@/lib/server-auth";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";
import {
  computeAuthoritativeTripPricing,
  type AuthoritativePassengerInput,
} from "@/lib/payment-pricing-server";
import type { AssignedSeat, Passenger, Reservation, Tour } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface GuestPassengerPayload {
  id?: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  dni: string;
  dob?: string | null;
  phone?: string;
  nationality?: string;
  tierId?: string;
  family?: string;
  boardingPointId?: string;
  isInsured?: boolean;
}

interface CreateBookingBody {
  tripId?: string;
  passengers?: GuestPassengerPayload[];
  selectedSeats?: AssignedSeat[];
  boardingPointId?: string;
  roomTypeId?: string;
  pensionId?: string;
  sellerId?: string;
  onlinePaymentRequested?: boolean;
}

function normalizeDni(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(0, 16);
}

/**
 * POST /api/bookings/create
 * Authoritative server-side booking endpoint for BOTH authenticated clients AND guest bookings.
 * - Validates tour existence, public status, and remaining seat capacity
 * - Rejects duplicate passenger DNIs already booked on the same trip
 * - Checks seat conflicts if client seat selection is enabled
 * - Computes authoritative `finalPrice` on the server (never trusts client price)
 * - Always creates reservations with `status: "Pendiente"`, `paymentStatus: "Pendiente"`
 * - Generates a cryptographically random `paymentAccessToken` (stored hashed on reservation) so
 *   guest checkout/status checks can prove possession without exposing reservations publicly.
 */
export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request);
  const limit = checkServerRateLimit({
    key: `booking_create:${ip}`,
    maxRequests: 10,
    windowMs: 10 * 60_000,
    blockDurationMs: 10 * 60_000,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: `Demasiadas solicitudes de reserva. Esperá ${limit.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  let body: CreateBookingBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Cuerpo de reserva inválido." }, { status: 400 });
  }

  const tripId = typeof body?.tripId === "string" ? body.tripId.trim() : "";
  if (!tripId || !/^[a-zA-Z0-9_-]{1,128}$/.test(tripId)) {
    return NextResponse.json({ ok: false, error: "ID de viaje inválido." }, { status: 400 });
  }

  const rawPassengers = Array.isArray(body?.passengers) ? body.passengers : [];
  if (rawPassengers.length === 0 || rawPassengers.length > 20) {
    return NextResponse.json(
      { ok: false, error: "Debés incluir entre 1 y 20 pasajeros por reserva." },
      { status: 400 }
    );
  }

  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return NextResponse.json(
      { ok: false, code: "ADMIN_UNAVAILABLE", error: "Servicio de reservas no disponible temporalmente." },
      { status: 503 }
    );
  }

  // Optional authenticated caller (clients can book logged-in; guests can book without login)
  let callerUid: string | null = null;
  if (request.headers.get("authorization")) {
    const authRes = await verifyFirebaseBearerToken(request);
    if (authRes.ok) {
      callerUid = authRes.user.uid;
    }
  }

  try {
    const tourSnap = await adminDb.collection("tours").doc(tripId).get();
    if (!tourSnap.exists) {
      return NextResponse.json({ ok: false, error: "El viaje seleccionado no existe." }, { status: 404 });
    }
    const tourData = { id: tourSnap.id, ...(tourSnap.data() || {}) } as Tour;
    if (tourData.isPublic !== true || tourData.isArchived === true) {
      return NextResponse.json(
        { ok: false, error: "Este viaje no está disponible para reservas públicas." },
        { status: 400 }
      );
    }

    // Validate passengers payload & prevent duplicate DNIs within the same booking
    const seenBookingDnis = new Set<string>();
    const sanitizedPassengers: Array<{
      existingId?: string;
      fullName: string;
      firstName: string;
      lastName: string;
      dni: string;
      dob: Date | null;
      phone: string;
      nationality: string;
      tierId: string;
      family: string;
      boardingPointId?: string;
      isInsured: boolean;
    }> = [];

    for (const p of rawPassengers) {
      const fullName = String(p?.fullName || "").trim().slice(0, 120);
      const dni = normalizeDni(p?.dni || "");
      if (!fullName || fullName.length < 2) {
        return NextResponse.json(
          { ok: false, error: "Todos los pasajeros deben tener nombre completo válido." },
          { status: 400 }
        );
      }
      if (!dni || dni.length < 6) {
        return NextResponse.json(
          { ok: false, error: `El DNI de ${fullName} no es válido.` },
          { status: 400 }
        );
      }
      if (seenBookingDnis.has(dni)) {
        return NextResponse.json(
          { ok: false, error: `El DNI ${dni} está repetido en la misma reserva.` },
          { status: 400 }
        );
      }
      seenBookingDnis.add(dni);

      let dobDate: Date | null = null;
      if (p?.dob) {
        const parsed = new Date(p.dob);
        if (!Number.isNaN(parsed.getTime())) dobDate = parsed;
      }

      const nameParts = fullName.split(/\s+/);
      sanitizedPassengers.push({
        existingId: typeof p?.id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(p.id) ? p.id : undefined,
        fullName,
        firstName: (p?.firstName || nameParts[0] || "").trim().slice(0, 60),
        lastName: (p?.lastName || nameParts.slice(1).join(" ") || "").trim().slice(0, 60),
        dni,
        dob: dobDate,
        phone: String(p?.phone || "").trim().slice(0, 32),
        nationality: String(p?.nationality || "Argentina").trim().slice(0, 40),
        tierId: String(p?.tierId || "adult").trim().slice(0, 40),
        family: String(p?.family || "").trim().slice(0, 80),
        boardingPointId:
          typeof p?.boardingPointId === "string" ? p.boardingPointId.trim().slice(0, 64) : undefined,
        isInsured: Boolean(p?.isInsured),
      });
    }

    // Check existing reservations on this trip (capacity, seat conflicts, duplicate passengers)
    const existingResSnap = await adminDb
      .collection("reservations")
      .where("tripId", "==", tripId)
      .get();

    const takenSeatKeys = new Set<string>();
    const bookedPassengerIds = new Set<string>();
    let occupiedCount = 0;

    for (const d of existingResSnap.docs) {
      const r = d.data() || {};
      const releasedIds = new Set<string>(
        Array.isArray(r.releasedPassengerIds) ? r.releasedPassengerIds : []
      );
      const paxCount = Math.max(0, Number(r.paxCount) || 0);
      occupiedCount += Math.max(0, paxCount - releasedIds.size);

      if (Array.isArray(r.passengerIds)) {
        for (const pid of r.passengerIds) {
          if (typeof pid === "string" && !releasedIds.has(pid)) {
            bookedPassengerIds.add(pid);
          }
        }
      }
      if (Array.isArray(r.assignedSeats)) {
        for (const s of r.assignedSeats) {
          if (s && typeof s.seatId === "string" && typeof s.unit === "number") {
            takenSeatKeys.add(`${s.unit}:${s.seatId}`);
          }
        }
      }
    }

    // Compute total capacity from tour transportUnits + settings/layouts if configured
    let totalCapacity = 0;
    if (Array.isArray(tourData.transportUnits) && tourData.transportUnits.length > 0) {
      const layoutsSnap = await adminDb.collection("settings").doc("layouts").get();
      const layoutsData = layoutsSnap.exists ? layoutsSnap.data() || {} : {};
      for (const unit of tourData.transportUnits) {
        const catLayouts = (layoutsData as Record<string, any>)[unit.category] || {};
        const unitCap = Number(catLayouts?.[unit.type]?.capacity) || 0;
        if (unitCap > 0) {
          totalCapacity += unitCap * Math.max(1, Number(unit.count) || 1);
        }
      }
    }

    if (totalCapacity > 0 && occupiedCount + sanitizedPassengers.length > totalCapacity) {
      return NextResponse.json(
        {
          ok: false,
          error: `No hay suficientes lugares disponibles en este viaje (quedan ${Math.max(0, totalCapacity - occupiedCount)}).`,
        },
        { status: 409 }
      );
    }

    // Validate selected seats (only if tour permits client seat selection)
    const cleanSeats: AssignedSeat[] = [];
    if (tourData.allowClientSeatSelection && Array.isArray(body?.selectedSeats)) {
      const seenRequestedSeats = new Set<string>();
      for (const s of body.selectedSeats.slice(0, sanitizedPassengers.length)) {
        const seatId = typeof s?.seatId === "string" ? s.seatId.trim().slice(0, 16) : "";
        const unit = Number(s?.unit);
        if (!seatId || !Number.isInteger(unit) || unit < 1 || unit > 50) continue;
        const key = `${unit}:${seatId}`;
        if (seenRequestedSeats.has(key)) continue;
        if (takenSeatKeys.has(key)) {
          return NextResponse.json(
            {
              ok: false,
              error: `La butaca ${seatId} (unidad ${unit}) ya fue tomada por otro pasajero. Elegí otra.`,
            },
            { status: 409 }
          );
        }
        seenRequestedSeats.add(key);
        cleanSeats.push({ seatId, unit });
      }
    }

    // Resolve or create passenger records cleanly on the server
    const resolvedPassengerIds: string[] = [];
    const insuredPassengerIds: string[] = [];
    const pricingInputs: AuthoritativePassengerInput[] = [];
    let mainPassengerRecord: Passenger | null = null;

    const batch = adminDb.batch();

    for (let i = 0; i < sanitizedPassengers.length; i++) {
      const sp = sanitizedPassengers[i];
      let targetPassengerId: string | null = null;
      let existingPassengerData: Record<string, any> | null = null;

      // If caller is authenticated and references their own profile or family member, verify ownership
      if (callerUid && sp.existingId) {
        const candidateSnap = await adminDb.collection("passengers").doc(sp.existingId).get();
        if (candidateSnap.exists) {
          const cData = candidateSnap.data() || {};
          if (candidateSnap.id === callerUid || cData.familyOwner === callerUid) {
            targetPassengerId = candidateSnap.id;
            existingPassengerData = cData;
          }
        }
      }

      // Otherwise check by DNI if an existing passenger exists (to detect duplicate booking on same trip)
      if (!targetPassengerId) {
        const dniSnap = await adminDb
          .collection("passengers")
          .where("dni", "==", sp.dni)
          .limit(5)
          .get();
        const alreadyBookedDoc = dniSnap.docs.find((d) => bookedPassengerIds.has(d.id));
        if (alreadyBookedDoc) {
          return NextResponse.json(
            {
              ok: false,
              error: `El pasajero ${sp.fullName} (DNI ${sp.dni}) ya tiene una reserva activa en este viaje.`,
            },
            { status: 409 }
          );
        }

        // Reuse unowned guest doc with same DNI if available, or create a new guest passenger doc
        const reusableGuest = dniSnap.docs.find((d) => {
          const data = d.data();
          return !data?.email && !data?.familyOwner;
        });

        if (reusableGuest) {
          targetPassengerId = reusableGuest.id;
          existingPassengerData = reusableGuest.data() || {};
        } else {
          const newDocRef = adminDb.collection("passengers").doc();
          targetPassengerId = newDocRef.id;
          const guestDocData: Record<string, any> = {
            id: targetPassengerId,
            fullName: sp.fullName,
            firstName: sp.firstName,
            lastName: sp.lastName,
            dni: sp.dni,
            dob: sp.dob,
            phone: sp.phone,
            nationality: sp.nationality,
            tierId: sp.tierId,
            family: sp.family || `Familia ${sp.lastName || sp.firstName}`.trim(),
            ...(callerUid ? { familyOwner: callerUid } : {}),
            ...(sp.boardingPointId ? { boardingPointId: sp.boardingPointId } : {}),
          };
          batch.set(newDocRef, guestDocData);
          existingPassengerData = guestDocData;
        }
      }

      if (bookedPassengerIds.has(targetPassengerId)) {
        return NextResponse.json(
          {
            ok: false,
            error: `El pasajero ${sp.fullName} ya se encuentra registrado en este viaje.`,
          },
          { status: 409 }
        );
      }

      resolvedPassengerIds.push(targetPassengerId);
      if (sp.isInsured && tourData.insurance?.active) {
        insuredPassengerIds.push(targetPassengerId);
      }

      pricingInputs.push({
        dob: existingPassengerData?.dob ?? sp.dob,
        tierId: existingPassengerData?.tierId ?? sp.tierId,
        hasInsurance: sp.isInsured,
      });

      if (i === 0) {
        mainPassengerRecord = {
          id: targetPassengerId,
          fullName: existingPassengerData?.fullName || sp.fullName,
          firstName: existingPassengerData?.firstName || sp.firstName,
          lastName: existingPassengerData?.lastName || sp.lastName,
          dni: existingPassengerData?.dni || sp.dni,
          phone: existingPassengerData?.phone || sp.phone,
          nationality: existingPassengerData?.nationality || sp.nationality,
          tierId: existingPassengerData?.tierId || sp.tierId,
          email: existingPassengerData?.email,
          family: existingPassengerData?.family || sp.family,
        };
      }
    }

    // Authoritative server-side pricing
    const pricing = computeAuthoritativeTripPricing({
      tour: tourData,
      passengers: pricingInputs,
    });

    // Generate guest/client checkout proof token (stored as SHA-256 hash on the reservation)
    const accessToken = crypto.randomBytes(24).toString("base64url");
    const accessTokenHash = crypto.createHash("sha256").update(accessToken).digest("hex");

    const reservationRef = adminDb.collection("reservations").doc();
    const cleanBoardingPointId =
      typeof body?.boardingPointId === "string" && body.boardingPointId.trim()
        ? body.boardingPointId.trim().slice(0, 64)
        : undefined;
    const cleanRoomTypeId =
      typeof body?.roomTypeId === "string" && body.roomTypeId.trim()
        ? body.roomTypeId.trim().slice(0, 64)
        : undefined;
    const cleanPensionId =
      typeof body?.pensionId === "string" && body.pensionId.trim()
        ? body.pensionId.trim().slice(0, 64)
        : undefined;

    const reservationDoc: Record<string, any> = {
      id: reservationRef.id,
      tripId,
      passenger: sanitizedPassengers[0].fullName,
      passengerIds: resolvedPassengerIds,
      ...(insuredPassengerIds.length > 0 ? { insuredPassengerIds } : {}),
      paxCount: resolvedPassengerIds.length,
      assignedSeats: cleanSeats,
      assignedCabins: [],
      status: "Pendiente",
      paymentStatus: "Pendiente",
      sellerId: "unassigned",
      finalPrice: pricing.totalPrice,
      currency: pricing.currency,
      ...(cleanBoardingPointId ? { boardingPointId: cleanBoardingPointId } : {}),
      ...(cleanRoomTypeId ? { roomTypeId: cleanRoomTypeId } : {}),
      ...(cleanPensionId ? { pensionId: cleanPensionId } : {}),
      ...(body.onlinePaymentRequested
        ? {
            onlinePayment: {
              status: "pending",
              amount: pricing.onlineAmount,
              depositPercent: pricing.depositPercent,
              createdAt: new Date().toISOString(),
            },
          }
        : {}),
      createdBy: {
        by: callerUid || "guest",
        role: "client",
      },
      paymentAccessTokenHash: accessTokenHash,
      createdAt: new Date().toISOString(),
    };

    batch.set(reservationRef, reservationDoc);
    await batch.commit();

    const { paymentAccessTokenHash: _omit, ...publicReservation } = reservationDoc;

    return NextResponse.json(
      {
        ok: true,
        reservationId: reservationRef.id,
        reservation: publicReservation as Reservation,
        mainPassenger: mainPassengerRecord,
        pricing,
        accessToken,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/bookings/create] Error:", err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { ok: false, error: "No se pudo registrar tu reserva en este momento. Intentá nuevamente." },
      { status: 500 }
    );
  }
}
