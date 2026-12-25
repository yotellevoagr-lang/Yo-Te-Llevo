import type {
  BoardingPoint,
  CoordinatorCheckinLink,
  CoordinatorCheckinRound,
  CoordinatorManifestSnapshotItem,
  Passenger,
  Pension,
  Reservation,
  RoomType,
  Tour,
} from "./types";
import {
  buildManifestRows,
  parseTicketQrPayload,
  toSafeDate,
  type ManifestPassengerRow,
} from "./ticket-checkin-utils";

const TOKEN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

export function generateCoordinatorToken(length: number = 32): string {
  const bytes = new Uint8Array(length);
  if (typeof globalThis !== "undefined" && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = "";
  for (let i = 0; i < length; i++) {
    out += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return out;
}

export function buildDefaultCoordinatorExpiry(tour: Pick<Tour, "date" | "days" | "nights">): Date {
  const base = toSafeDate(tour.date) || new Date();
  const durationDays = Math.max(
    1,
    Number(tour.days || 0) || (Number(tour.nights || 0) > 0 ? Number(tour.nights) + 1 : 2)
  );
  const expiry = new Date(base.getTime());
  expiry.setDate(expiry.getDate() + durationDays + 2);
  expiry.setHours(23, 59, 59, 999);
  const minTomorrow = new Date();
  minTomorrow.setDate(minTomorrow.getDate() + 2);
  minTomorrow.setHours(23, 59, 59, 999);
  return expiry.getTime() > minTomorrow.getTime() ? expiry : minTomorrow;
}

export function createInitialCoordinatorRounds(nowIso: string = new Date().toISOString()): CoordinatorCheckinRound[] {
  return [
    {
      id: "ida",
      label: "Ida (Salida)",
      type: "ida",
      createdAt: nowIso,
      checkins: {},
    },
    {
      id: "vuelta",
      label: "Vuelta (Regreso)",
      type: "vuelta",
      createdAt: nowIso,
      checkins: {},
    },
  ];
}

/**
 * Builds a privacy-scoped passenger snapshot for a coordinator link:
 * strictly operational/safety fields ONLY — zero financial/pricing/balance data.
 */
export function buildCoordinatorPassengersSnapshot(params: {
  tour: Tour;
  reservations: Reservation[];
  passengers: Passenger[];
  boardingPoints: BoardingPoint[];
  pensions?: Pension[];
  roomTypes?: RoomType[];
}): CoordinatorManifestSnapshotItem[] {
  const rows = buildManifestRows(params);
  const passengerMap = new Map(params.passengers.map((p) => [p.id, p]));

  return rows.map((row) => {
    const pax = passengerMap.get(row.passengerId);
    return {
      key: row.key || `${row.reservationId}:${row.passengerId}`,
      reservationId: row.reservationId || "",
      passengerId: row.passengerId || "",
      fullName: row.fullName || "Pasajero",
      dni: row.dni || "",
      age: typeof row.age === "number" ? row.age : null,
      isMinor: Boolean(row.isMinor),
      phone: row.phone || "",
      emergencyContactName: pax?.emergencyContactName || "",
      emergencyContactPhone: pax?.emergencyContactPhone || "",
      dietaryOrMedicalNotes: pax?.dietaryOrMedicalNotes || "",
      boardingPointName: row.boardingPointName || "Sin asignar",
      seatLabel: row.seatLabel || "S/A",
      unitLabel: row.unitLabel || "—",
      roomTypeName: row.roomTypeName || "—",
      pensionName: row.pensionName || "—",
    };
  });
}

export function isCoordinatorLinkValid(
  link: Pick<CoordinatorCheckinLink, "active" | "expiresAt"> | null | undefined,
  now: Date = new Date()
): { valid: boolean; reason?: "not_found" | "revoked" | "expired" } {
  if (!link) return { valid: false, reason: "not_found" };
  if (!link.active) return { valid: false, reason: "revoked" };
  const exp = new Date(link.expiresAt);
  if (Number.isNaN(exp.getTime()) || exp.getTime() < now.getTime()) {
    return { valid: false, reason: "expired" };
  }
  return { valid: true };
}

export interface CoordinatorRoundStats {
  total: number;
  boarded: number;
  absent: number;
  pending: number;
  percent: number;
}

export function computeRoundStats(
  passengers: CoordinatorManifestSnapshotItem[],
  round: CoordinatorCheckinRound | null | undefined
): CoordinatorRoundStats {
  const total = passengers.length;
  if (!round || total === 0) {
    return { total, boarded: 0, absent: 0, pending: total, percent: 0 };
  }
  let boarded = 0;
  let absent = 0;
  for (const p of passengers) {
    const status = round.checkins?.[p.key]?.status;
    if (status === "boarded") boarded++;
    else if (status === "absent") absent++;
  }
  const pending = Math.max(0, total - boarded - absent);
  const percent = total > 0 ? Math.round((boarded / total) * 100) : 0;
  return { total, boarded, absent, pending, percent };
}

/**
 * Adapts a coordinator snapshot + active round into ManifestPassengerRow[]
 * so we can reuse the existing QrCheckinScanner component cleanly with zero financial leaks.
 */
export function snapshotToScannerRows(
  link: CoordinatorCheckinLink,
  round: CoordinatorCheckinRound
): ManifestPassengerRow[] {
  const list = Array.isArray(link.passengersSnapshot) ? link.passengersSnapshot : [];
  const countsByRes = new Map<string, number>();
  for (const p of list) {
    countsByRes.set(p.reservationId, (countsByRes.get(p.reservationId) || 0) + 1);
  }
  const seenRes = new Set<string>();

  return list.map((p, idx) => {
    const isTitular = !seenRes.has(p.reservationId);
    seenRes.add(p.reservationId);
    const entry = round.checkins?.[p.key];
    return {
      order: idx + 1,
      key: p.key,
      reservationId: p.reservationId,
      passengerId: p.passengerId,
      tripId: link.tripId,
      fullName: p.fullName,
      dni: p.dni,
      nationality: "",
      dobText: "—",
      age: p.age,
      isMinor: p.isMinor,
      phone: p.phone,
      boardingPointId: p.boardingPointName,
      boardingPointName: p.boardingPointName,
      seatLabel: p.seatLabel,
      unitLabel: p.unitLabel,
      reservationStatus: "Confirmado",
      paymentStatus: "Pagado", // Never expose balances to temporary coordinator
      balance: 0,
      isReleased: false,
      hasInsurance: false,
      pensionName: p.pensionName,
      roomTypeName: p.roomTypeName,
      isGroupTitular: isTitular,
      groupSize: countsByRes.get(p.reservationId) || 1,
      checkinStatus: entry?.status === "boarded" ? "boarded" : entry?.status === "absent" ? "absent" : "pending",
    };
  });
}

export function matchCoordinatorQr(
  raw: string,
  passengers: CoordinatorManifestSnapshotItem[],
  tripId: string
): { matched: boolean; reason?: "wrong_trip" | "not_found"; item?: CoordinatorManifestSnapshotItem } {
  const parsed = parseTicketQrPayload(raw);
  if (!parsed.rawText) return { matched: false, reason: "not_found" };
  if (parsed.tripId && parsed.tripId !== tripId) {
    return { matched: false, reason: "wrong_trip" };
  }
  if (parsed.reservationId) {
    const byExact = passengers.find(
      (p) =>
        p.reservationId === parsed.reservationId &&
        (!parsed.passengerId || p.passengerId === parsed.passengerId)
    );
    if (byExact) return { matched: true, item: byExact };
    const byRes = passengers.find((p) => p.reservationId === parsed.reservationId);
    if (byRes) return { matched: true, item: byRes };
  }
  const clean = parsed.rawText.replace(/\./g, "").toLowerCase();
  const byDni = passengers.find((p) => p.dni.replace(/\./g, "").toLowerCase() === clean);
  if (byDni) return { matched: true, item: byDni };
  return { matched: false, reason: "not_found" };
}
