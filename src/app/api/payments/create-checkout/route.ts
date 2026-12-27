import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseBearerToken } from "@/lib/server-auth";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";
import { resolveSafeAppOrigin, writeServerSecurityLog } from "@/lib/server-security-utils";
import {
  computeAuthoritativeTripPricing,
  isTrustedPaymentLinkUrl,
  type AuthoritativePassengerInput,
} from "@/lib/payment-pricing-server";
import type { Tour } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface CreateCheckoutBody {
  reservationId?: string;
  accessToken?: string;
  payerName?: string;
  payerEmail?: string;
}

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * POST /api/payments/create-checkout
 * Server-authoritative Mercado Pago Checkout Pro preference creation.
 * - NEVER trusts client-supplied amount, currency, paxCount, destination, or customPaymentLink.
 * - Reads `reservations/{reservationId}` and `tours/{tripId}` directly from Firestore on the server.
 * - Verifies ownership (authenticated owner/participant OR valid booking `accessToken`).
 * - Prevents duplicate payment on already-paid reservations and reuses active pending preferences.
 * - Validates fallback per-trip payment link strictly from Firestore against trusted payment domains.
 */
export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request);
  const rate = checkServerRateLimit({
    key: `mp_checkout:${ip}`,
    maxRequests: 15,
    windowMs: 5 * 60_000,
    blockDurationMs: 5 * 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: `Demasiadas solicitudes de pago. Esperá ${rate.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  let body: CreateCheckoutBody | null = null;
  try {
    body = (await request.json()) as CreateCheckoutBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Cuerpo de solicitud inválido." },
      { status: 400 }
    );
  }

  const reservationId = typeof body?.reservationId === "string" ? body.reservationId.trim() : "";
  const accessToken = typeof body?.accessToken === "string" ? body.accessToken.trim() : "";
  const payerName = typeof body?.payerName === "string" ? body.payerName.trim().slice(0, 100) : "";
  const payerEmail = typeof body?.payerEmail === "string" ? body.payerEmail.trim().slice(0, 120) : "";

  if (!reservationId || !/^[a-zA-Z0-9_-]{1,128}$/.test(reservationId)) {
    return NextResponse.json(
      { ok: false, error: "ID de reserva inválido." },
      { status: 400 }
    );
  }

  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return NextResponse.json(
      {
        ok: false,
        error: "La pasarela de pago online requiere configuración del servidor. Podés finalizar tu reserva por WhatsApp.",
      },
      { status: 503 }
    );
  }

  // Optional Firebase user auth
  let callerUid: string | null = null;
  let callerEmail = "";
  if (request.headers.get("authorization")) {
    const authRes = await verifyFirebaseBearerToken(request);
    if (authRes.ok) {
      callerUid = authRes.user.uid;
      callerEmail = authRes.user.email;
    }
  }

  try {
    const resRef = adminDb.collection("reservations").doc(reservationId);
    const resSnap = await resRef.get();
    if (!resSnap.exists) {
      return NextResponse.json(
        { ok: false, error: "La reserva solicitada no existe." },
        { status: 404 }
      );
    }

    const reservation = resSnap.data() || {};
    const passengerIds: string[] = Array.isArray(reservation.passengerIds)
      ? reservation.passengerIds.filter((id: unknown): id is string => typeof id === "string")
      : [];

    // Authorize caller: authenticated participant/creator OR matching booking accessToken
    const isAuthOwner =
      Boolean(callerUid) &&
      (passengerIds.includes(callerUid!) || reservation.createdBy?.by === callerUid);
    const storedHash =
      typeof reservation.paymentAccessTokenHash === "string"
        ? reservation.paymentAccessTokenHash
        : "";
    const hasValidAccessToken =
      Boolean(accessToken && storedHash) &&
      timingSafeHexEqual(hashToken(accessToken), storedHash);

    if (!isAuthOwner && !hasValidAccessToken) {
      return NextResponse.json(
        { ok: false, error: "No tenés autorización para iniciar el pago de esta reserva." },
        { status: 403 }
      );
    }

    // Prevent duplicate payment for already-paid reservations
    if (
      reservation.paymentStatus === "Pagado" ||
      reservation.onlinePayment?.status === "approved"
    ) {
      return NextResponse.json(
        {
          ok: false,
          code: "ALREADY_PAID",
          error: "Esta reserva ya registra un pago aprobado.",
        },
        { status: 409 }
      );
    }

    // Load authoritative tour from Firestore
    const tripId = typeof reservation.tripId === "string" ? reservation.tripId.trim() : "";
    if (!tripId) {
      return NextResponse.json(
        { ok: false, error: "La reserva no está vinculada a un viaje válido." },
        { status: 400 }
      );
    }

    const tourSnap = await adminDb.collection("tours").doc(tripId).get();
    if (!tourSnap.exists) {
      return NextResponse.json(
        { ok: false, error: "El viaje asociado a la reserva no existe." },
        { status: 404 }
      );
    }

    const tour = { id: tourSnap.id, ...(tourSnap.data() || {}) } as Tour;
    if (tour.isPublic !== true || tour.isArchived === true) {
      return NextResponse.json(
        { ok: false, error: "Este viaje ya no acepta pagos online." },
        { status: 400 }
      );
    }

    if (!tour.enableOnlinePayment) {
      return NextResponse.json(
        { ok: false, error: "El pago online no está habilitado para este viaje." },
        { status: 400 }
      );
    }

    // Load passenger docs to compute authoritative server-side price (age tiers + active insurance)
    const insuredSet = new Set<string>(
      Array.isArray(reservation.insuredPassengerIds) ? reservation.insuredPassengerIds : []
    );
    const passengerDocs = await Promise.all(
      passengerIds.slice(0, 20).map((pid) => adminDb.collection("passengers").doc(pid).get())
    );
    const pricingInputs: AuthoritativePassengerInput[] = passengerDocs.map((snap) => {
      const d = snap.exists ? snap.data() || {} : {};
      return {
        dob: d.dob ?? null,
        tierId: typeof d.tierId === "string" ? d.tierId : undefined,
        hasInsurance: insuredSet.has(snap.id),
      };
    });

    const pricing = computeAuthoritativeTripPricing({
      tour,
      passengers: pricingInputs.length > 0 ? pricingInputs : [{}],
    });

    if (!Number.isFinite(pricing.onlineAmount) || pricing.onlineAmount <= 0) {
      return NextResponse.json(
        { ok: false, error: "No se pudo calcular un importe válido para este viaje." },
        { status: 400 }
      );
    }

    // Reuse existing active Mercado Pago checkout preference if amount hasn't changed
    if (
      reservation.onlinePayment?.provider === "mercadopago" &&
      reservation.onlinePayment?.status === "pending" &&
      typeof reservation.onlinePayment?.checkoutUrl === "string" &&
      isTrustedPaymentLinkUrl(reservation.onlinePayment.checkoutUrl) &&
      Number(reservation.onlinePayment?.amount) === pricing.onlineAmount
    ) {
      return NextResponse.json(
        {
          ok: true,
          provider: "mercadopago",
          checkoutUrl: reservation.onlinePayment.checkoutUrl,
          preferenceId: reservation.onlinePayment.externalRef,
          amount: pricing.onlineAmount,
          currency: pricing.currency,
          reused: true,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
    const appUrl = resolveSafeAppOrigin(request).replace(/\/+$/, "");
    const isHttpsOrigin = appUrl.startsWith("https://");

    // 1. Primary path: Mercado Pago Checkout Pro Preference
    if (mpToken) {
      const destination = String(tour.destination || "Viaje").trim().slice(0, 100);
      const preferencePayload: Record<string, unknown> = {
        items: [
          {
            id: tripId,
            title: `Reserva YO TE LLEVO - ${destination} (${pricing.paxCount} pax)`,
            quantity: 1,
            currency_id: pricing.currency,
            unit_price: pricing.onlineAmount,
          },
        ],
        payer: {
          name: payerName || String(reservation.passenger || "").slice(0, 100) || undefined,
          email: payerEmail || callerEmail || undefined,
        },
        external_reference: reservationId,
        back_urls: {
          success: `${appUrl}/booking/confirmation?payment=success&ref=${encodeURIComponent(reservationId)}`,
          pending: `${appUrl}/booking/confirmation?payment=pending&ref=${encodeURIComponent(reservationId)}`,
          failure: `${appUrl}/booking/confirmation?payment=failure&ref=${encodeURIComponent(reservationId)}`,
        },
        ...(isHttpsOrigin
          ? {
              auto_return: "approved",
              notification_url: `${appUrl}/api/payments/webhook`,
            }
          : {}),
        metadata: {
          reservation_id: reservationId,
          trip_id: tripId,
          expected_amount: pricing.onlineAmount,
          expected_currency: pricing.currency,
          deposit_percent: pricing.depositPercent,
          pax_count: pricing.paxCount,
        },
      };

      const idempotencyKey = crypto
        .createHash("sha256")
        .update(`mp-pref:${reservationId}:${pricing.onlineAmount}:${pricing.currency}`)
        .digest("hex")
        .slice(0, 48);

      const mpRes = await fetch("https://api.mercadopago.com/checkout/preferences", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${mpToken}`,
          "X-Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(preferencePayload),
        signal: AbortSignal.timeout(10_000),
      });

      const mpData = await mpRes.json().catch(() => ({}));
      const isSandbox = mpToken.startsWith("TEST-");
      const rawCheckoutUrl = isSandbox
        ? mpData?.sandbox_init_point || mpData?.init_point
        : mpData?.init_point || mpData?.sandbox_init_point;

      if (mpRes.ok && typeof rawCheckoutUrl === "string" && isTrustedPaymentLinkUrl(rawCheckoutUrl)) {
        await resRef.set(
          {
            finalPrice: pricing.totalPrice,
            onlinePayment: {
              provider: "mercadopago",
              status: "pending",
              amount: pricing.onlineAmount,
              currency: pricing.currency,
              depositPercent: pricing.depositPercent,
              checkoutUrl: rawCheckoutUrl,
              externalRef: String(mpData.id || ""),
              createdAt: new Date().toISOString(),
            },
          },
          { merge: true }
        );

        await writeServerSecurityLog({
          role: "client",
          actorId: callerUid || "guest",
          action: "payment_checkout_created",
          detail: `Preferencia Mercado Pago creada para reserva ${reservationId} por ${pricing.currency} ${pricing.onlineAmount}.`,
          severity: "info",
        });

        return NextResponse.json(
          {
            ok: true,
            provider: "mercadopago",
            checkoutUrl: rawCheckoutUrl,
            preferenceId: mpData.id,
            amount: pricing.onlineAmount,
            currency: pricing.currency,
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    // 2. Fallback path: Authoritative per-trip payment link stored in Firestore (NEVER from browser!)
    const tripPaymentLink = typeof tour.onlinePaymentLink === "string" ? tour.onlinePaymentLink.trim() : "";
    if (tripPaymentLink && isTrustedPaymentLinkUrl(tripPaymentLink)) {
      await resRef.set(
        {
          finalPrice: pricing.totalPrice,
          onlinePayment: {
            provider: "custom_link",
            status: "pending",
            amount: pricing.onlineAmount,
            currency: pricing.currency,
            depositPercent: pricing.depositPercent,
            checkoutUrl: tripPaymentLink,
            createdAt: new Date().toISOString(),
          },
        },
        { merge: true }
      );

      return NextResponse.json(
        {
          ok: true,
          provider: "custom_link",
          checkoutUrl: tripPaymentLink,
          amount: pricing.onlineAmount,
          currency: pricing.currency,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error:
          "La pasarela de pago online no está disponible en este momento. Podés finalizar tu reserva por WhatsApp sin problemas.",
      },
      { status: 503 }
    );
  } catch (err) {
    console.error("[api/payments/create-checkout] Error:", err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { ok: false, error: "Error interno al iniciar el pago online." },
      { status: 500 }
    );
  }
}
