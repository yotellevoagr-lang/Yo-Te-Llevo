import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { verifyMercadoPagoWebhookSignature } from "@/lib/payment-pricing-server";
import { writeServerSecurityLog } from "@/lib/server-security-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/payments/webhook
 * Secure Mercado Pago IPN/Webhook handler:
 * 1. Validates HMAC-SHA256 `x-signature` header using `MERCADOPAGO_WEBHOOK_SECRET` (fail-closed).
 * 2. Fetches authoritative payment details directly from `https://api.mercadopago.com/v1/payments/{id}`.
 * 3. Verifies `external_reference`, currency, and amount against the stored reservation.
 * 4. Applies idempotency via `payment_events/{paymentId}` in a Firestore transaction so duplicate
 *    webhook deliveries never double-credit or create duplicate transactions.
 */
export async function POST(request: NextRequest) {
  const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim();

  if (!mpToken || !webhookSecret) {
    return NextResponse.json(
      { ok: false, error: "Webhook de pagos no configurado en el servidor." },
      { status: 503 }
    );
  }

  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return NextResponse.json(
      { ok: false, error: "Base de datos administrativa no disponible." },
      { status: 503 }
    );
  }

  let body: Record<string, any> = {};
  try {
    body = (await request.json()) as Record<string, any>;
  } catch {
    body = {};
  }

  const { searchParams } = new URL(request.url);
  const topic = String(body?.type || body?.topic || searchParams.get("type") || searchParams.get("topic") || "").toLowerCase();
  const dataId = String(
    body?.data?.id || searchParams.get("data.id") || searchParams.get("id") || ""
  ).trim();

  if (!dataId || !/^[a-zA-Z0-9_-]{1,64}$/.test(dataId)) {
    return NextResponse.json({ ok: false, error: "Notificación sin identificador válido." }, { status: 400 });
  }

  // Verify HMAC signature strictly before any processing
  const sigCheck = verifyMercadoPagoWebhookSignature({
    xSignatureHeader: request.headers.get("x-signature"),
    xRequestIdHeader: request.headers.get("x-request-id"),
    dataId,
    webhookSecret,
  });

  if (!sigCheck.ok) {
    await writeServerSecurityLog({
      role: "system",
      action: "mp_webhook_invalid_signature",
      detail: `Notificación Mercado Pago rechazada para dataId=${dataId}: ${sigCheck.reason}`,
      severity: "warning",
    });
    return NextResponse.json({ ok: false, error: "Firma de webhook inválida." }, { status: 401 });
  }

  // Only process payment events (acknowledge merchant_order/other notifications cleanly)
  if (topic && topic !== "payment") {
    return NextResponse.json({ ok: true, ignored: true, topic });
  }

  try {
    // Authoritatively query Mercado Pago API for real payment status
    const mpRes = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${mpToken}`,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      }
    );

    if (!mpRes.ok) {
      return NextResponse.json(
        { ok: false, error: "No se pudo consultar el pago en Mercado Pago." },
        { status: 502 }
      );
    }

    const payment = (await mpRes.json()) as Record<string, any>;
    const paymentId = String(payment?.id || dataId);
    const mpStatus = String(payment?.status || "").toLowerCase();
    const reservationId = String(payment?.external_reference || "").trim();
    const paidAmount = Number(payment?.transaction_amount || 0);
    const paidCurrency = String(payment?.currency_id || "").toUpperCase();

    if (!reservationId || !/^[a-zA-Z0-9_-]{1,128}$/.test(reservationId)) {
      return NextResponse.json({ ok: true, ignored: true, reason: "missing_external_reference" });
    }

    const eventRef = adminDb.collection("payment_events").doc(`mp_${paymentId}`);
    const resRef = adminDb.collection("reservations").doc(reservationId);

    const outcome = await adminDb.runTransaction(async (tx) => {
      const [eventSnap, resSnap] = await Promise.all([tx.get(eventRef), tx.get(resRef)]);

      if (eventSnap.exists && eventSnap.data()?.processedStatus === "approved") {
        return { duplicate: true, status: "approved" as const };
      }

      if (!resSnap.exists) {
        return { missingReservation: true };
      }

      const reservation = resSnap.data() || {};
      const expectedAmount = Number(reservation.onlinePayment?.amount ?? reservation.finalPrice ?? 0);
      const expectedCurrency = String(reservation.onlinePayment?.currency || reservation.currency || "ARS").toUpperCase();
      const finalPrice = Number(reservation.finalPrice || expectedAmount);

      if (mpStatus === "approved") {
        // Verify currency and minimum expected payment amount (small rounding tolerance 0.5)
        if (paidCurrency && paidCurrency !== expectedCurrency) {
          tx.set(eventRef, {
            provider: "mercadopago",
            paymentId,
            reservationId,
            processedStatus: "mismatch_currency",
            paidCurrency,
            expectedCurrency,
            updatedAt: new Date().toISOString(),
          });
          return { mismatch: "currency" as const };
        }
        if (expectedAmount > 0 && paidAmount + 0.5 < expectedAmount) {
          tx.set(eventRef, {
            provider: "mercadopago",
            paymentId,
            reservationId,
            processedStatus: "mismatch_amount",
            paidAmount,
            expectedAmount,
            updatedAt: new Date().toISOString(),
          });
          return { mismatch: "amount" as const };
        }

        const isFullPayment = finalPrice > 0 && paidAmount + 0.5 >= finalPrice;
        const nextPaymentStatus = isFullPayment ? "Pagado" : "Parcial";
        const nowIso = new Date().toISOString();

        const txRef = adminDb.collection("transactions").doc(`mp_${paymentId}`);
        tx.set(txRef, {
          id: txRef.id,
          reservationId,
          tripId: reservation.tripId || "",
          passenger: reservation.passenger || "",
          amount: paidAmount,
          currency: expectedCurrency,
          type: "income",
          method: "Tarjeta",
          provider: "mercadopago",
          externalPaymentId: paymentId,
          description: `Pago online Mercado Pago (#${paymentId}) - Reserva ${reservationId}`,
          date: new Date(),
          createdAt: nowIso,
        });

        tx.set(
          resRef,
          {
            status: "Confirmado",
            paymentStatus: nextPaymentStatus,
            onlinePayment: {
              ...(reservation.onlinePayment || {}),
              provider: "mercadopago",
              status: "approved",
              paymentId,
              paidAmount,
              currency: expectedCurrency,
              verifiedAt: nowIso,
            },
          },
          { merge: true }
        );

        tx.set(eventRef, {
          provider: "mercadopago",
          paymentId,
          reservationId,
          processedStatus: "approved",
          paidAmount,
          currency: expectedCurrency,
          updatedAt: nowIso,
        });

        return { updated: true, status: "approved" as const, nextPaymentStatus };
      }

      // Handle rejected / cancelled / refunded states without overwriting an already-approved payment
      if (
        (mpStatus === "rejected" || mpStatus === "cancelled" || mpStatus === "refunded") &&
        reservation.onlinePayment?.status !== "approved"
      ) {
        const nowIso = new Date().toISOString();
        tx.set(
          resRef,
          {
            onlinePayment: {
              ...(reservation.onlinePayment || {}),
              provider: "mercadopago",
              status: "rejected",
              paymentId,
              mpStatus,
              verifiedAt: nowIso,
            },
          },
          { merge: true }
        );
        tx.set(eventRef, {
          provider: "mercadopago",
          paymentId,
          reservationId,
          processedStatus: mpStatus,
          updatedAt: nowIso,
        });
        return { updated: true, status: mpStatus };
      }

      tx.set(
        eventRef,
        {
          provider: "mercadopago",
          paymentId,
          reservationId,
          processedStatus: mpStatus || "pending",
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      return { updated: false, status: mpStatus || "pending" };
    });

    if ("mismatch" in outcome && outcome.mismatch) {
      await writeServerSecurityLog({
        role: "system",
        action: "mp_payment_mismatch",
        detail: `Discrepancia (${outcome.mismatch}) en pago Mercado Pago #${paymentId} para reserva ${reservationId}.`,
        severity: "critical",
      });
    } else if ("updated" in outcome && outcome.updated) {
      await writeServerSecurityLog({
        role: "system",
        action: "mp_payment_verified",
        detail: `Pago Mercado Pago #${paymentId} verificado (${outcome.status}) para reserva ${reservationId}.`,
        severity: "info",
      });
    }

    return NextResponse.json({ ok: true, paymentId, outcome });
  } catch (err) {
    console.error("[api/payments/webhook] Error:", err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { ok: false, error: "Error procesando notificación de pago." },
      { status: 500 }
    );
  }
}
