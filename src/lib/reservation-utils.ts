import type {
  BoardingPoint,
  Installment,
  Passenger,
  PaymentMethod,
  PaymentStatus,
  Reservation,
  SeatLocationPreference,
  Tour,
} from './types';
import { SEAT_LOCATION_LABELS } from './types';

export const PAYMENT_METHOD_ABBR: Record<PaymentMethod, string> = {
  Tarjeta: 'TJ',
  Transferencia: 'TR',
  Efectivo: 'EF',
};

export interface SeatPreferenceMeta {
  id: SeatLocationPreference;
  label: string;
  shortLabel: string;
  hexColor: string;
  hasPreference: boolean;
}

const SEAT_PREF_HEX: Record<SeatLocationPreference, string> = {
  sin_preferencia: '#64748B',
  cama: '#DB2777',
  semicama: '#7C3AED',
  panoramica: '#2563EB',
  cafetera: '#D97706',
};

const SEAT_PREF_SHORT: Record<SeatLocationPreference, string> = {
  sin_preferencia: 'Sin pref.',
  cama: 'Cama',
  semicama: 'Semicama',
  panoramica: 'Panorámica',
  cafetera: 'Cafetera',
};

export function getSeatPreferenceMeta(
  pref?: SeatLocationPreference
): SeatPreferenceMeta {
  const id: SeatLocationPreference = pref || 'sin_preferencia';
  return {
    id,
    label: SEAT_LOCATION_LABELS[id] || SEAT_LOCATION_LABELS.sin_preferencia,
    shortLabel: SEAT_PREF_SHORT[id] || 'Sin pref.',
    hexColor: SEAT_PREF_HEX[id] || SEAT_PREF_HEX.sin_preferencia,
    hasPreference: id !== 'sin_preferencia',
  };
}

export function parseFirestoreDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    return isNaN(raw.getTime()) ? null : raw;
  }
  if (typeof raw === 'object' && raw !== null) {
    const maybeTs = raw as {
      toDate?: () => Date;
      seconds?: number;
      _seconds?: number;
      __ytlDate?: string;
    };
    if (typeof maybeTs.toDate === 'function') {
      const d = maybeTs.toDate();
      return d instanceof Date && !isNaN(d.getTime()) ? d : null;
    }
    if (typeof maybeTs.__ytlDate === 'string') {
      const d = new Date(maybeTs.__ytlDate);
      return isNaN(d.getTime()) ? null : d;
    }
    if (typeof maybeTs.seconds === 'number') {
      const d = new Date(maybeTs.seconds * 1000);
      return isNaN(d.getTime()) ? null : d;
    }
    if (typeof maybeTs._seconds === 'number') {
      const d = new Date(maybeTs._seconds * 1000);
      return isNaN(d.getTime()) ? null : d;
    }
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    // Parse date-only ISO strings (YYYY-MM-DD) in local time so negative UTC offsets never shift to the previous day/month
    const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (isoDateOnly) {
      const d = new Date(Number(isoDateOnly[1]), Number(isoDateOnly[2]) - 1, Number(isoDateOnly[3]), 12, 0, 0, 0);
      return isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === 'number') {
    const d = new Date(raw);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatReservationDate(raw: unknown): string {
  const d = parseFirestoreDate(raw);
  if (!d) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function formatShortDate(raw: unknown): string {
  const d = parseFirestoreDate(raw);
  if (!d) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  return `${day}/${month}/${year}`;
}

export function calculateAgeFromDob(
  dob: unknown,
  referenceDate: Date = new Date()
): number | null {
  const birthDate = parseFirestoreDate(dob);
  if (!birthDate) return null;
  let age = referenceDate.getFullYear() - birthDate.getFullYear();
  const monthDiff = referenceDate.getMonth() - birthDate.getMonth();
  if (
    monthDiff < 0 ||
    (monthDiff === 0 && referenceDate.getDate() < birthDate.getDate())
  ) {
    age--;
  }
  return age >= 0 ? age : null;
}

export function formatMoney(amount: number, currency: 'ARS' | 'USD' = 'ARS'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = Math.round(safe).toLocaleString('es-AR');
  return currency === 'USD' ? `USD ${formatted}` : `$${formatted}`;
}

export interface PassengerReservationInfo {
  passenger: Passenger;
  index: number;
  isPrincipal: boolean;
  fullName: string;
  dni: string;
  age: number | null;
  dobFormatted: string;
  family: string | null;
  phone: string | null;
  tierId: string;
  tierName: string;
  individualPrice: number;
  seatPreference: SeatLocationPreference;
  seatPreferenceMeta: SeatPreferenceMeta;
  resolvedBoardingPointId: string | undefined;
  resolvedBoardingPointName: string | null;
  boardingSource: 'passenger' | 'reservation' | 'none';
  assignedLocationLabel: string | null;
  assignedUnit: number | null;
  isInsured: boolean;
  isReleased: boolean;
  isRetired: boolean;
}

export function resolvePassengerReservationInfo(
  passenger: Passenger,
  index: number,
  reservation: Reservation,
  tour: Tour | undefined,
  boardingPoints: BoardingPoint[]
): PassengerReservationInfo {
  const isPrincipal = index === 0;
  const matchedTier = tour?.pricingTiers?.find((t) => t.id === passenger.tierId);
  const tierName = matchedTier?.name || 'Tarifa Base';
  const individualPrice = matchedTier?.price ?? tour?.price ?? 0;

  const seatPreference: SeatLocationPreference =
    reservation.passengerSeatTypes?.[passenger.id] || 'sin_preferencia';
  const seatPreferenceMeta = getSeatPreferenceMeta(seatPreference);

  const passengerBp = passenger.boardingPointId
    ? boardingPoints.find((bp) => bp.id === passenger.boardingPointId)
    : undefined;
  const reservationBp = reservation.boardingPointId
    ? boardingPoints.find((bp) => bp.id === reservation.boardingPointId)
    : undefined;

  let resolvedBoardingPointId: string | undefined;
  let resolvedBoardingPointName: string | null = null;
  let boardingSource: 'passenger' | 'reservation' | 'none' = 'none';

  if (passengerBp) {
    resolvedBoardingPointId = passengerBp.id;
    resolvedBoardingPointName = passengerBp.name;
    boardingSource = 'passenger';
  } else if (reservationBp) {
    resolvedBoardingPointId = reservationBp.id;
    resolvedBoardingPointName = reservationBp.name;
    boardingSource = 'reservation';
  }

  const combinedAssignments: Array<{ label: string; unit: number }> = [
    ...(reservation.assignedSeats || []).map((s) => ({
      label: `Butaca ${s.seatId}`,
      unit: s.unit,
    })),
    ...(reservation.assignedCabins || []).map((c) => ({
      label: `Cabina ${c.cabinId}`,
      unit: c.unit,
    })),
  ];

  const multiUnit = (tour?.transportUnits?.length || 0) > 1;
  const matchedAssignment = combinedAssignments[index];
  const assignedUnit = matchedAssignment ? matchedAssignment.unit : null;
  const assignedLocationLabel = matchedAssignment
    ? multiUnit
      ? `U${matchedAssignment.unit} · ${matchedAssignment.label}`
      : matchedAssignment.label
    : null;

  const isInsured = (reservation.insuredPassengerIds || []).includes(passenger.id);
  const isReleased = (reservation.releasedPassengerIds || []).includes(passenger.id);

  return {
    passenger,
    index,
    isPrincipal,
    fullName: passenger.fullName,
    dni: passenger.dni || 'Sin DNI',
    age: calculateAgeFromDob(passenger.dob),
    dobFormatted: formatReservationDate(passenger.dob),
    family: passenger.family || null,
    phone: passenger.phone || null,
    tierId: passenger.tierId,
    tierName,
    individualPrice,
    seatPreference,
    seatPreferenceMeta,
    resolvedBoardingPointId,
    resolvedBoardingPointName,
    boardingSource,
    assignedLocationLabel,
    assignedUnit,
    isInsured,
    isReleased,
    isRetired: Boolean(passenger.isRetired),
  };
}

export interface ReservationFinancialSummary {
  calculatedPrice: number;
  finalPrice: number;
  paidAmount: number;
  balance: number;
  paymentProgressPct: number;
  paidInstallmentsCount: number;
  totalInstallmentsCount: number;
  paymentStatus: PaymentStatus;
  statusTone: 'paid' | 'partial' | 'pending' | 'free';
  currency: 'ARS' | 'USD';
  assignedLocationsCount: number;
  hasPriceDifference: boolean;
}

export function computeReservationFinancialSummary(
  reservation: Reservation,
  reservationPassengers: Passenger[],
  tour: Tour | undefined
): ReservationFinancialSummary {
  const currency: 'ARS' | 'USD' = tour?.currency || 'ARS';

  const calculatedPrice = reservationPassengers.reduce((total, p) => {
    const tier = tour?.pricingTiers?.find((t) => t.id === p.tierId);
    return total + (tier?.price ?? tour?.price ?? 0);
  }, 0);

  const details = reservation.installments?.details || [];
  const paidAmount = details.reduce(
    (sum, inst) => (inst.isPaid ? sum + (Number(inst.amount) || 0) : sum),
    0
  );
  const balance = Math.max(0, calculatedPrice - paidAmount);
  const rawBalance = calculatedPrice - paidAmount;

  const paidInstallmentsCount = details.filter((d) => d.isPaid).length;
  const totalInstallmentsCount = details.length;

  let paymentStatus: PaymentStatus = 'Pendiente';
  let statusTone: 'paid' | 'partial' | 'pending' | 'free' = 'pending';
  if (calculatedPrice <= 0) {
    paymentStatus = 'Pagado';
    statusTone = 'free';
  } else if (rawBalance <= 0) {
    paymentStatus = 'Pagado';
    statusTone = 'paid';
  } else if (paidAmount > 0) {
    paymentStatus = 'Parcial';
    statusTone = 'partial';
  }

  const paymentProgressPct =
    calculatedPrice <= 0
      ? 100
      : Math.min(100, Math.max(0, Math.round((paidAmount / calculatedPrice) * 100)));

  const assignedLocationsCount =
    (reservation.assignedSeats?.length || 0) +
    (reservation.assignedCabins?.length || 0);

  return {
    calculatedPrice,
    finalPrice: reservation.finalPrice ?? calculatedPrice,
    paidAmount,
    balance,
    paymentProgressPct,
    paidInstallmentsCount,
    totalInstallmentsCount,
    paymentStatus,
    statusTone,
    currency,
    assignedLocationsCount,
    hasPriceDifference:
      typeof reservation.finalPrice === 'number' &&
      reservation.finalPrice !== calculatedPrice,
  };
}

export function distributeInstallmentsEvenly(
  totalAmount: number,
  targetCount: number,
  existingDetails: Installment[] = []
): Installment[] {
  const safeCount = Math.max(1, Math.min(36, Math.floor(targetCount) || 1));
  const normalized: Installment[] = Array.from({ length: safeCount }, (_, i) => {
    const existing = existingDetails[i];
    return existing ? { ...existing } : { amount: 0, isPaid: false };
  });

  const paidSum = normalized.reduce(
    (sum, inst) => (inst.isPaid ? sum + (Number(inst.amount) || 0) : sum),
    0
  );
  const unpaidIndices = normalized
    .map((inst, idx) => (!inst.isPaid ? idx : -1))
    .filter((idx) => idx !== -1);

  if (unpaidIndices.length === 0) {
    return normalized;
  }

  const remaining = Math.max(0, Math.round(totalAmount - paidSum));
  const baseAmount = Math.floor(remaining / unpaidIndices.length);
  const remainder = remaining - baseAmount * unpaidIndices.length;

  unpaidIndices.forEach((idx, order) => {
    normalized[idx] = {
      ...normalized[idx],
      amount: baseAmount + (order === 0 ? remainder : 0),
    };
  });

  return normalized;
}
