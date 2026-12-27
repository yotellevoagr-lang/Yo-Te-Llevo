import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/trips/[id]/availability
 * Public, zero-PII endpoint returning ONLY occupied seat count and taken seat/cabin identifiers
 * for a public tour, so booking pages never need public read access to `reservations`.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ip = getTrustedClientIp(request);
  const limit = checkServerRateLimit({
    key: `trip_avail:${ip}`,
    maxRequests: 60,
    windowMs: 60_000,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: "Demasiadas consultas de disponibilidad." },
      { status: 429 }
    );
  }

  const { id } = await context.params;
  const tripId = String(id || "").trim();
  if (!tripId || tripId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(tripId)) {
    return NextResponse.json({ ok: false, error: "ID de viaje inválido." }, { status: 400 });
  }

  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return NextResponse.json(
      { ok: false, code: "ADMIN_UNAVAILABLE", error: "Disponibilidad en vivo temporalmente no disponible." },
      { status: 503 }
    );
  }

  try {
    const tourDoc = await adminDb.collection("tours").doc(tripId).get();
    if (!tourDoc.exists) {
      return NextResponse.json({ ok: false, error: "Viaje no encontrado." }, { status: 404 });
    }
    const tourData = tourDoc.data() || {};
    if (tourData.isPublic !== true || tourData.isArchived === true) {
      return NextResponse.json({ ok: false, error: "Viaje no disponible públicamente." }, { status: 404 });
    }

    const resSnap = await adminDb
      .collection("reservations")
      .where("tripId", "==", tripId)
      .get();

    let occupiedCount = 0;
    const takenSeats: Array<{ seatId: string; unit: number }> = [];
    const takenCabins: Array<{ cabinId: string; unit: number }> = [];

    for (const d of resSnap.docs) {
      const r = d.data() || {};
      const releasedCount = Array.isArray(r.releasedPassengerIds) ? r.releasedPassengerIds.length : 0;
      const paxCount = Math.max(0, Number(r.paxCount) || 0);
      occupiedCount += Math.max(0, paxCount - releasedCount);

      if (Array.isArray(r.assignedSeats)) {
        for (const s of r.assignedSeats) {
          if (s && typeof s.seatId === "string" && typeof s.unit === "number") {
            takenSeats.push({ seatId: s.seatId, unit: s.unit });
          }
        }
      }
      if (Array.isArray(r.assignedCabins)) {
        for (const c of r.assignedCabins) {
          if (c && typeof c.cabinId === "string" && typeof c.unit === "number") {
            takenCabins.push({ cabinId: c.cabinId, unit: c.unit });
          }
        }
      }
    }

    return NextResponse.json(
      {
        ok: true,
        tripId,
        occupiedCount,
        takenSeats,
        takenCabins,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=15, s-maxage=15",
        },
      }
    );
  } catch (err) {
    console.error("[api/trips/availability] Error:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ ok: false, error: "No se pudo consultar la disponibilidad." }, { status: 500 });
  }
}
