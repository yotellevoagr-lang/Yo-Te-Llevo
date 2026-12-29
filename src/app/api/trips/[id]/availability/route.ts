import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AVAILABILITY_CACHE_TTL_MS = 60_000;
const AVAILABILITY_CACHE_MAX_SIZE = 200;

interface AvailabilityPayload {
  ok: true;
  tripId: string;
  occupiedCount: number;
  takenSeats: Array<{ seatId: string; unit: number }>;
  takenCabins: Array<{ cabinId: string; unit: number }>;
}

const availabilityCache = new Map<string, { data: AvailabilityPayload; ts: number }>();
const availabilityInFlight = new Map<string, Promise<AvailabilityPayload | { status: number; error: string }>>();

const AVAILABILITY_HEADERS = {
  "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120",
};

/**
 * GET /api/trips/[id]/availability
 * Public, zero-PII endpoint returning ONLY occupied seat count and taken seat/cabin identifiers
 * for a public tour, so booking pages never need public read access to `reservations`.
 * Uses a 60s server memory cache + in-flight dedupe to minimize Firestore reads.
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

  const cached = availabilityCache.get(tripId);
  if (cached && Date.now() - cached.ts < AVAILABILITY_CACHE_TTL_MS) {
    return NextResponse.json(cached.data, { headers: AVAILABILITY_HEADERS });
  }

  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return NextResponse.json(
      { ok: false, code: "ADMIN_UNAVAILABLE", error: "Disponibilidad en vivo temporalmente no disponible." },
      { status: 503 }
    );
  }

  let pending = availabilityInFlight.get(tripId);
  if (!pending) {
    pending = (async (): Promise<AvailabilityPayload | { status: number; error: string }> => {
      const tourDoc = await adminDb.collection("tours").doc(tripId).get();
      if (!tourDoc.exists) {
        return { status: 404, error: "Viaje no encontrado." };
      }
      const tourData = tourDoc.data() || {};
      if (tourData.isPublic !== true || tourData.isArchived === true) {
        return { status: 404, error: "Viaje no disponible públicamente." };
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

      const payload: AvailabilityPayload = {
        ok: true,
        tripId,
        occupiedCount,
        takenSeats,
        takenCabins,
      };

      if (availabilityCache.size >= AVAILABILITY_CACHE_MAX_SIZE) {
        const oldestKey = availabilityCache.keys().next().value;
        if (oldestKey) availabilityCache.delete(oldestKey);
      }
      availabilityCache.set(tripId, { data: payload, ts: Date.now() });
      return payload;
    })();
    availabilityInFlight.set(tripId, pending);
  }

  try {
    const result = await pending;
    if ("status" in result) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }
    return NextResponse.json(result, { headers: AVAILABILITY_HEADERS });
  } catch (err) {
    console.error("[api/trips/availability] Error:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ ok: false, error: "No se pudo consultar la disponibilidad." }, { status: 500 });
  } finally {
    availabilityInFlight.delete(tripId);
  }
}
