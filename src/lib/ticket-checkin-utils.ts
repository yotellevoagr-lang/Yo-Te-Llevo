import type {
  Tour,
  Reservation,
  Passenger,
  BoardingPoint,
  Pension,
  RoomType,
  BoardingCheckinRecord,
} from './types';

export interface TicketQrPayload {
  v: 2;
  r: string; // reservationId
  p: string; // passengerId
  t: string; // tripId
}

export interface ParsedTicketQr {
  reservationId?: string;
  passengerId?: string;
  tripId?: string;
  rawText: string;
}

export interface ManifestPassengerRow {
  order: number;
  key: string; // `${reservationId}:${passengerId}`
  reservationId: string;
  passengerId: string;
  tripId: string;
  fullName: string;
  dni: string;
  nationality: string;
  dobText: string;
  age: number | null;
  isMinor: boolean;
  phone: string;
  boardingPointId: string;
  boardingPointName: string;
  seatLabel: string;
  unitLabel: string;
  reservationStatus: Reservation['status'];
  paymentStatus: Reservation['paymentStatus'];
  balance: number;
  isReleased: boolean;
  hasInsurance: boolean;
  pensionName: string;
  roomTypeName: string;
  isGroupTitular: boolean;
  groupSize: number;
  checkinStatus: 'boarded' | 'absent' | 'pending';
  checkinRecord?: BoardingCheckinRecord;
}

export interface BoardingPointGroup {
  boardingPointId: string;
  boardingPointName: string;
  rows: ManifestPassengerRow[];
  total: number;
  boarded: number;
  absent: number;
  pending: number;
}

export interface TripBoardingStats {
  total: number;
  boarded: number;
  absent: number;
  pending: number;
  minors: number;
  unpaidReservations: number;
  percentBoarded: number;
}

export interface QrScanMatchResult {
  matched: boolean;
  reason?: 'wrong_trip' | 'not_found' | 'empty';
  primaryRow?: ManifestPassengerRow;
  groupRows: ManifestPassengerRow[];
  wrongTripId?: string;
}

export function buildTicketQrPayload(
  reservationId: string,
  passengerId: string,
  tripId: string
): string {
  const payload: TicketQrPayload = {
    v: 2,
    r: reservationId,
    p: passengerId,
    t: tripId,
  };
  return JSON.stringify(payload);
}

export function parseTicketQrPayload(raw: string): ParsedTicketQr {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { rawText: '' };

  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object') {
      // v2 format: { v: 2, r, p, t }
      if (typeof parsed.r === 'string') {
        return {
          reservationId: parsed.r,
          passengerId: typeof parsed.p === 'string' ? parsed.p : undefined,
          tripId: typeof parsed.t === 'string' ? parsed.t : undefined,
          rawText: trimmed,
        };
      }
      // Legacy v1 format: { tId: reservationId, pId: passengerId }
      if (typeof parsed.tId === 'string') {
        return {
          reservationId: parsed.tId,
          passengerId: typeof parsed.pId === 'string' ? parsed.pId : undefined,
          rawText: trimmed,
        };
      }
    }
  } catch {
    // Plain string fallback (DNI, ticket ID, reservation ID, or name)
  }

  return { rawText: trimmed };
}

export function toSafeDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw && typeof (raw as any).toDate === 'function') {
    const d = (raw as any).toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw) {
    const secs = Number((raw as any).seconds);
    return Number.isNaN(secs) ? null : new Date(secs * 1000);
  }
  const d = new Date(raw as string | number);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function calculatePassengerAge(dob: unknown, referenceDate: Date = new Date()): number | null {
  const birth = toSafeDate(dob);
  if (!birth) return null;
  let age = referenceDate.getFullYear() - birth.getFullYear();
  const monthDiff = referenceDate.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getDate() < birth.getDate())) {
    age--;
  }
  return age >= 0 && age <= 120 ? age : null;
}

export function formatDateAr(raw: unknown): string {
  const d = toSafeDate(raw);
  if (!d) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function buildManifestRows(params: {
  tour: Tour;
  reservations: Reservation[];
  passengers: Passenger[];
  boardingPoints: BoardingPoint[];
  pensions?: Pension[];
  roomTypes?: RoomType[];
  referenceDate?: Date;
}): ManifestPassengerRow[] {
  const {
    tour,
    reservations,
    passengers,
    boardingPoints,
    pensions = [],
    roomTypes = [],
  } = params;
  const refDate = params.referenceDate || toSafeDate(tour.date) || new Date();

  const passengerMap = new Map(passengers.map((p) => [p.id, p]));
  const bpMap = new Map(boardingPoints.map((bp) => [bp.id, bp]));
  const pensionMap = new Map(pensions.map((p) => [p.id, p]));
  const roomTypeMap = new Map(roomTypes.map((rt) => [rt.id, rt]));

  const tripReservations = reservations.filter((r) => r.tripId === tour.id);
  const rows: ManifestPassengerRow[] = [];

  for (const res of tripReservations) {
    const ids = Array.isArray(res.passengerIds) && res.passengerIds.length > 0
      ? res.passengerIds
      : ['sin-pasajero'];

    const seats = res.assignedSeats || [];
    const cabins = res.assignedCabins || [];
    const combinedSlots: { label: string; unit: number }[] = [
      ...seats.map((s) => ({ label: s.seatId, unit: s.unit || 1 })),
      ...cabins.map((c) => ({ label: `Cam. ${c.cabinId}`, unit: c.unit || 1 })),
    ];

    const paidSum = (res.installments?.details || []).reduce(
      (sum, inst) => (inst.isPaid ? sum + (inst.amount || 0) : sum),
      0
    );
    const balance = res.paymentStatus === 'Pagado'
      ? 0
      : Math.max(0, (res.finalPrice || 0) - paidSum);

    const pensionName = res.pensionId ? pensionMap.get(res.pensionId)?.name || 'Sin pensión' : 'Sin pensión';
    const roomTypeName = res.roomTypeId ? roomTypeMap.get(res.roomTypeId)?.name || '—' : '—';
    const insuredSet = new Set(res.insuredPassengerIds || []);
    const releasedSet = new Set(res.releasedPassengerIds || []);
    const checkins = res.boardingCheckins || {};

    ids.forEach((pid, index) => {
      const pax = passengerMap.get(pid);
      const bpId = pax?.boardingPointId || res.boardingPointId || 'unassigned';
      const bpName = bpId !== 'unassigned'
        ? bpMap.get(bpId)?.name || 'Sin punto asignado'
        : 'Sin punto asignado';

      const slot = combinedSlots[index];
      const allSeatsFallback = combinedSlots.map((s) => s.label).join(', ');
      const seatLabel = slot ? slot.label : allSeatsFallback || 'A asignar';
      const unitLabel = slot ? `U${slot.unit}` : combinedSlots[0] ? `U${combinedSlots[0].unit}` : '—';

      const age = calculatePassengerAge(pax?.dob, refDate);
      const record = checkins[pid];
      const checkinStatus: 'boarded' | 'absent' | 'pending' =
        record?.status === 'boarded'
          ? 'boarded'
          : record?.status === 'absent'
          ? 'absent'
          : 'pending';

      rows.push({
        order: 0,
        key: `${res.id}:${pid}`,
        reservationId: res.id,
        passengerId: pid,
        tripId: tour.id,
        fullName: pax?.fullName || (index === 0 ? res.passenger || 'Sin pasajero' : `Pasajero ${index + 1}`),
        dni: pax?.dni || '—',
        nationality: pax?.nationality || 'Argentina',
        dobText: formatDateAr(pax?.dob),
        age,
        isMinor: age !== null && age < 18,
        phone: pax?.phone || '—',
        boardingPointId: bpId,
        boardingPointName: bpName,
        seatLabel,
        unitLabel,
        reservationStatus: res.status,
        paymentStatus: res.paymentStatus,
        balance,
        isReleased: releasedSet.has(pid),
        hasInsurance: insuredSet.has(pid) || Boolean(tour.insurance?.active),
        pensionName,
        roomTypeName,
        isGroupTitular: index === 0,
        groupSize: ids.length,
        checkinStatus,
        checkinRecord: record,
      });
    });
  }

  // Sort by boarding point (unassigned last), then seat/name for orderly boarding
  rows.sort((a, b) => {
    const aUnassigned = a.boardingPointId === 'unassigned' ? 1 : 0;
    const bUnassigned = b.boardingPointId === 'unassigned' ? 1 : 0;
    if (aUnassigned !== bUnassigned) return aUnassigned - bUnassigned;
    const bpCmp = a.boardingPointName.localeCompare(b.boardingPointName, 'es');
    if (bpCmp !== 0) return bpCmp;
    return a.fullName.localeCompare(b.fullName, 'es');
  });

  rows.forEach((row, idx) => {
    row.order = idx + 1;
  });

  return rows;
}

export function groupManifestByBoardingPoint(rows: ManifestPassengerRow[]): BoardingPointGroup[] {
  const map = new Map<string, ManifestPassengerRow[]>();
  for (const row of rows) {
    const key = row.boardingPointId || 'unassigned';
    const list = map.get(key) || [];
    list.push(row);
    map.set(key, list);
  }

  const groups: BoardingPointGroup[] = Array.from(map.entries()).map(([bpId, list]) => {
    const boarded = list.filter((r) => r.checkinStatus === 'boarded').length;
    const absent = list.filter((r) => r.checkinStatus === 'absent').length;
    const pending = list.length - boarded - absent;
    return {
      boardingPointId: bpId,
      boardingPointName: list[0]?.boardingPointName || 'Sin punto asignado',
      rows: list,
      total: list.length,
      boarded,
      absent,
      pending,
    };
  });

  groups.sort((a, b) => {
    if (a.boardingPointId === 'unassigned') return 1;
    if (b.boardingPointId === 'unassigned') return -1;
    return a.boardingPointName.localeCompare(b.boardingPointName, 'es');
  });

  return groups;
}

export function computeTripBoardingStats(rows: ManifestPassengerRow[]): TripBoardingStats {
  const total = rows.length;
  const boarded = rows.filter((r) => r.checkinStatus === 'boarded').length;
  const absent = rows.filter((r) => r.checkinStatus === 'absent').length;
  const pending = total - boarded - absent;
  const minors = rows.filter((r) => r.isMinor).length;
  const unpaidResIds = new Set(
    rows
      .filter((r) => r.paymentStatus !== 'Pagado' && r.balance > 0 && !r.isReleased)
      .map((r) => r.reservationId)
  );
  const percentBoarded = total > 0 ? Math.round((boarded / total) * 100) : 0;

  return {
    total,
    boarded,
    absent,
    pending,
    minors,
    unpaidReservations: unpaidResIds.size,
    percentBoarded,
  };
}

export function matchScannedQrToManifestRow(
  rawScan: string,
  rows: ManifestPassengerRow[],
  activeTripId: string
): QrScanMatchResult {
  const parsed = parseTicketQrPayload(rawScan);
  if (!parsed.rawText) {
    return { matched: false, reason: 'empty', groupRows: [] };
  }

  if (parsed.tripId && parsed.tripId !== activeTripId) {
    return {
      matched: false,
      reason: 'wrong_trip',
      wrongTripId: parsed.tripId,
      groupRows: [],
    };
  }

  // 1. Exact reservation + passenger match
  if (parsed.reservationId) {
    const resRows = rows.filter((r) => r.reservationId === parsed.reservationId);
    if (resRows.length > 0) {
      const exactPax = parsed.passengerId
        ? resRows.find((r) => r.passengerId === parsed.passengerId)
        : undefined;
      return {
        matched: true,
        primaryRow: exactPax || resRows[0],
        groupRows: resRows,
      };
    }
  }

  // 2. Fallback: raw DNI or reservationId substring match
  const cleaned = parsed.rawText.replace(/\./g, '').toLowerCase();
  const byDni = rows.find(
    (r) => r.dni !== '—' && r.dni.replace(/\./g, '').toLowerCase() === cleaned
  );
  if (byDni) {
    const groupRows = rows.filter((r) => r.reservationId === byDni.reservationId);
    return {
      matched: true,
      primaryRow: byDni,
      groupRows,
    };
  }

  const byRes = rows.filter((r) => r.reservationId.toLowerCase() === cleaned);
  if (byRes.length > 0) {
    return {
      matched: true,
      primaryRow: byRes[0],
      groupRows: byRes,
    };
  }

  return { matched: false, reason: 'not_found', groupRows: [] };
}

export function buildWhatsappTicketMessage(params: {
  passengerName: string;
  tour?: Tour;
  boardingPointName?: string;
  seatsText: string;
  displayTicketId: string;
  coordinatorName?: string;
  coordinatorPhone?: string;
}): string {
  const {
    passengerName,
    tour,
    boardingPointName,
    seatsText,
    displayTicketId,
    coordinatorName,
    coordinatorPhone,
  } = params;

  const lines = [
    `Hola ${passengerName}! Te compartimos los datos de tu *Pase de Abordo* de YO TE LLEVO:`,
    ``,
    `*Destino:* ${tour?.destination || 'Viaje'}`,
    `*Fecha:* ${formatDateAr(tour?.date)}`,
    tour?.presentationTime ? `*Presentación:* ${tour.presentationTime}` : null,
    tour?.departureTime ? `*Salida:* ${tour.departureTime}` : null,
    boardingPointName ? `*Punto de embarque:* ${boardingPointName}` : null,
    tour?.platform ? `*Plataforma:* ${tour.platform}` : null,
    `*Ubicación / Butacas:* ${seatsText}`,
    coordinatorName
      ? `*Coordinador/a:* ${coordinatorName}${coordinatorPhone ? ` (${coordinatorPhone})` : ''}`
      : null,
    `*Código Ticket:* ${displayTicketId}`,
    ``,
    `Recordá llevar tu *DNI físico obligatorio* y presentarte con puntualidad. ¡Buen viaje!`,
  ].filter((l): l is string => l !== null);

  return lines.join('\n');
}
