import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseBearerToken } from "@/lib/server-auth";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
 * GET /api/payments/status?ref=<reservationId>
 * Returns the AUTHORITATIVE server-verified payment status for a reservation so
 * `/booking/confirmation` never trusts redirect query parameters (`?payment=success`).
 * Requires either Firebase Bearer auth (owner/participant) or `x-booking-token` header matching `paymentAccessTokenHash`.
 */
export async function GET(request: NextRequest) {
  const ip = getTrustedClientIp(request);
  const rate = checkServerRateLimit({
    key: `mp_status:${ip}`,
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json({ ok: false, error: "Demasiadas consultas." }, { status: 429 });
  }

  const { searchParams } = new URL(request.url);
  const reservationId = String(searchParams.get("ref") || "").trim();
  const accessToken = String(request.headers.get("x-booking-token") || "").trim();

  if (!reservationId || !/^[a-zA-Z0-9_-]{1,128}$/.test(reservationId)) {
    return NextResponse.json({ ok: false, error: "Referencia inválida." }, { status: 400 });
  }

  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return NextResponse.json({ ok: false, error: "Servicio no disponible." }, { status: 503 });
  }

  let callerUid: string | null = null;
  if (request.headers.get("authorization")) {
    const authRes = await verifyFirebaseBearerToken(request);
    if (authRes.ok) callerUid = authRes.user.uid;
  }

  try {
    const resSnap = await adminDb.collection("reservations").doc(reservationId).get();
    if (!resSnap.exists) {
      return NextResponse.json({ ok: false, error: "Reserva no encontrada." }, { status: 404 });
    }

    const r = resSnap.data() || {};
    const passengerIds: string[] = Array.isArray(r.passengerIds) ? r.passengerIds : [];
    const isAuthOwner = Boolean(callerUid) && (passengerIds.includes(callerUid!) || r.createdBy?.by === callerUid);
    const storedHash = typeof r.paymentAccessTokenHash === "string" ? r.paymentAccessTokenHash : "";
    const hasValidToken = Boolean(accessToken && storedHash) && timingSafeHexEqual(hashToken(accessToken), storedHash);

    if (!isAuthOwner && !hasValidToken) {
      return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 403 });
    }

    return NextResponse.json(
      {
        ok: true,
        reservationId,
        reservationStatus: r.status || "Pendiente",
        paymentStatus: r.paymentStatus || "Pendiente",
        onlinePaymentStatus: r.onlinePayment?.status || "pending",
        finalPrice: Number(r.finalPrice) || 0,
        currency: r.onlinePayment?.currency || r.currency || "ARS",
        paxCount: Number(r.paxCount) || 1,
        verifiedAt: r.onlinePayment?.verifiedAt || null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json({ ok: false, error: "No se pudo consultar el estado del pago." }, { status: 500 });
  }
}
