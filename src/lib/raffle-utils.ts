import type {
  Raffle,
  RaffleEntry,
  RaffleEntryMethod,
  RaffleLoyaltyTierRequirement,
  RafflePointTransaction,
  RafflePrizeCategory,
  RaffleStatus,
  RaffleWinnerRecord,
  Reservation,
  TravelPointsConfig,
} from './types';

export const RAFFLE_PRIZE_CATEGORY_LABELS: Record<RafflePrizeCategory, string> = {
  trip: 'Viaje',
  benefit: 'Beneficio / Cupón',
  appliance: 'Electrodoméstico',
  experience: 'Experiencia / Escapada',
  cash_voucher: 'Orden de compra / Voucher',
  custom: 'Premio especial',
};

export const RAFFLE_METHOD_LABELS: Record<RaffleEntryMethod, string> = {
  points: 'Puntos de viajes',
  free: 'Participación gratuita',
  code: 'Código secreto',
  trip_holder: 'Viajero confirmado',
  paid_reservation: 'Reserva 100% pagada',
  min_spend: 'Por monto en viajes',
  loyalty_tier: 'Nivel Club de Viajeros',
  trivia_question: 'Trivia / Pregunta instantánea',
  birthday_month: 'Mes de cumpleaños',
  invite_friend: 'Traer un amigo / Referido',
  referral_mission: 'Misión / Consigna',
  custom_method: 'Método personalizado',
  admin_grant: 'Asignación del administrador',
};

export const RAFFLE_METHOD_DESCRIPTIONS: Record<RaffleEntryMethod, string> = {
  points: 'Canjeá los puntos acumulados por tus viajes por bolillas únicas de sorteo.',
  free: 'Sumá tu número sin costo solo por tener cuenta registrada.',
  code: 'Ingresá un código especial compartido por la agencia para obtener chances extra.',
  trip_holder: 'Beneficio directo por haber viajado o tener reserva confirmada.',
  paid_reservation: 'Premia automáticamente a clientes con al menos una reserva 100% saldada.',
  min_spend: 'Otorga bolillas extra al alcanzar un monto mínimo acumulado en viajes.',
  loyalty_tier: 'Exclusivo o bonus según el nivel alcanzado en el Club de Viajeros.',
  trivia_question: 'Respondé una pregunta sobre viajes o la agencia y ganá bolillas al instante.',
  birthday_month: 'Regalo automático de bolillas para viajeros que cumplen años este mes.',
  invite_friend: 'Recomendá a un amigo con su nombre y teléfono; al validarlo sumás bolillas.',
  referral_mission: 'Completá la consigna propuesta por el equipo para recibir chances aprobadas.',
  custom_method: 'Modalidad libre creada por el administrador con instrucciones propias.',
  admin_grant: 'Chances otorgadas directamente por el equipo de la agencia.',
};

export const RAFFLE_LOYALTY_TIER_META: Record<
  RaffleLoyaltyTierRequirement,
  { label: string; minTrips: number; description: string }
> = {
  explorador: {
    label: 'Explorador (1+ viaje)',
    minTrips: 1,
    description: 'Al menos 1 viaje confirmado',
  },
  viajero: {
    label: 'Viajero (2+ viajes)',
    minTrips: 2,
    description: 'Al menos 2 viajes confirmados',
  },
  aventurero: {
    label: 'Aventurero (4+ viajes)',
    minTrips: 4,
    description: 'Al menos 4 viajes confirmados',
  },
  embajador: {
    label: 'Embajador VIP (7+ viajes)',
    minTrips: 7,
    description: 'Al menos 7 viajes confirmados',
  },
};

export function requiresAdminApproval(method: RaffleEntryMethod): boolean {
  return method === 'referral_mission' || method === 'invite_friend' || method === 'custom_method';
}

export function normalizeAnswerText(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateTriviaAnswer(acceptedAnswers: string[] | undefined, userInput: string): boolean {
  const normalizedUser = normalizeAnswerText(userInput);
  if (!normalizedUser) return false;
  const list = Array.isArray(acceptedAnswers) ? acceptedAnswers : [];
  return list.some((ans) => {
    const clean = normalizeAnswerText(ans);
    return clean.length > 0 && clean === normalizedUser;
  });
}

export function isBirthdayInCurrentMonth(
  dob?: string | Date | null,
  now = new Date()
): boolean {
  if (!dob) return false;
  let monthZeroBased = -1;

  if (dob instanceof Date) {
    if (Number.isNaN(dob.getTime())) return false;
    monthZeroBased = dob.getUTCMonth();
  } else if (typeof dob === 'string') {
    const trimmed = dob.trim();
    if (!trimmed) return false;
    // Handle ISO YYYY-MM-DD... directly to avoid timezone shift across midnight
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
    if (isoMatch) {
      monthZeroBased = Number(isoMatch[2]) - 1;
    } else {
      const parsed = new Date(trimmed);
      if (Number.isNaN(parsed.getTime())) return false;
      monthZeroBased = parsed.getUTCMonth();
    }
  }

  if (monthZeroBased < 0 || monthZeroBased > 11) return false;
  return monthZeroBased === now.getUTCMonth();
}

export const RAFFLE_STATUS_LABELS: Record<RaffleStatus, string> = {
  draft: 'Borrador',
  active: 'Activo',
  closed: 'Inscripción cerrada',
  drawn: 'Sorteado',
  cancelled: 'Cancelado',
};

export const RAFFLE_ACCENT_PRESETS: Array<{ label: string; hex: string }> = [
  { label: 'Magenta Marca', hex: '#E95289' },
  { label: 'Esmeralda', hex: '#0F766E' },
  { label: 'Ámbar Dorado', hex: '#D97706' },
  { label: 'Índigo', hex: '#4F46E5' },
  { label: 'Azul Océano', hex: '#0284C7' },
  { label: 'Borgoña', hex: '#9F1239' },
];

export const DEFAULT_TRAVEL_POINTS_CONFIG: TravelPointsConfig = {
  pointsPerConfirmedTrip: 150,
  pointsPerPaidReservationBonus: 50,
  pointsPerSpentStep: 10000,
  pointsPerSpentUnit: 1,
  welcomePoints: 50,
};

export function resolveTravelPointsConfig(
  raw?: Partial<TravelPointsConfig> | null
): TravelPointsConfig {
  return {
    pointsPerConfirmedTrip: Math.max(
      0,
      Math.floor(Number(raw?.pointsPerConfirmedTrip ?? DEFAULT_TRAVEL_POINTS_CONFIG.pointsPerConfirmedTrip) || 0)
    ),
    pointsPerPaidReservationBonus: Math.max(
      0,
      Math.floor(
        Number(raw?.pointsPerPaidReservationBonus ?? DEFAULT_TRAVEL_POINTS_CONFIG.pointsPerPaidReservationBonus) || 0
      )
    ),
    pointsPerSpentStep: Math.max(
      1,
      Math.floor(Number(raw?.pointsPerSpentStep ?? DEFAULT_TRAVEL_POINTS_CONFIG.pointsPerSpentStep) || 10000)
    ),
    pointsPerSpentUnit: Math.max(
      0,
      Math.floor(Number(raw?.pointsPerSpentUnit ?? DEFAULT_TRAVEL_POINTS_CONFIG.pointsPerSpentUnit) || 0)
    ),
    welcomePoints: Math.max(
      0,
      Math.floor(Number(raw?.welcomePoints ?? DEFAULT_TRAVEL_POINTS_CONFIG.welcomePoints) || 0)
    ),
  };
}

export interface PassengerPointsSummary {
  confirmedTripsCount: number;
  paidReservationsCount: number;
  confirmedTripIds: string[];
  totalSpentAmount: number;
  welcomePoints: number;
  earnedFromTrips: number;
  earnedFromPaidBonus: number;
  earnedFromSpend: number;
  earnedManual: number;
  spentOnRaffles: number;
  totalEarned: number;
  availablePoints: number;
}

export function computePassengerPointsSummary(
  passengerId: string,
  reservations: Array<
    Pick<Reservation, 'id' | 'tripId' | 'passengerIds' | 'status' | 'paymentStatus' | 'finalPrice' | 'paxCount'>
  >,
  ledger: Array<Pick<RafflePointTransaction, 'passengerId' | 'type' | 'points'>>,
  rawConfig?: Partial<TravelPointsConfig> | null
): PassengerPointsSummary {
  const config = resolveTravelPointsConfig(rawConfig);
  const matchingReservations = reservations.filter(
    (res) => Array.isArray(res.passengerIds) && res.passengerIds.includes(passengerId)
  );

  let confirmedTripsCount = 0;
  let paidReservationsCount = 0;
  let totalSpentAmount = 0;
  const confirmedTripIdSet = new Set<string>();

  for (const res of matchingReservations) {
    if (res.status === 'Confirmado') {
      confirmedTripsCount += 1;
      if (res.tripId) confirmedTripIdSet.add(res.tripId);
      const paxDivisor = Math.max(1, Number(res.paxCount) || res.passengerIds.length || 1);
      const perPassengerShare = Math.max(0, (Number(res.finalPrice) || 0) / paxDivisor);
      totalSpentAmount += perPassengerShare;
      if (res.paymentStatus === 'Pagado') {
        paidReservationsCount += 1;
      }
    }
  }

  const earnedFromTrips = confirmedTripsCount * config.pointsPerConfirmedTrip;
  const earnedFromPaidBonus = paidReservationsCount * config.pointsPerPaidReservationBonus;
  const earnedFromSpend =
    config.pointsPerSpentUnit > 0
      ? Math.floor(totalSpentAmount / config.pointsPerSpentStep) * config.pointsPerSpentUnit
      : 0;

  let earnedManual = 0;
  let spentOnRaffles = 0;

  for (const tx of ledger) {
    if (tx.passengerId !== passengerId) continue;
    const pts = Number(tx.points) || 0;
    if (tx.type === 'raffle_spend') {
      spentOnRaffles += Math.abs(pts);
    } else if (tx.type === 'raffle_refund') {
      spentOnRaffles = Math.max(0, spentOnRaffles - Math.abs(pts));
    } else if (tx.type === 'admin_bonus') {
      earnedManual += Math.abs(pts);
    } else if (tx.type === 'admin_deduct') {
      earnedManual -= Math.abs(pts);
    }
  }

  const totalEarned = Math.max(
    0,
    config.welcomePoints + earnedFromTrips + earnedFromPaidBonus + earnedFromSpend + earnedManual
  );
  const availablePoints = Math.max(0, totalEarned - spentOnRaffles);

  return {
    confirmedTripsCount,
    paidReservationsCount,
    confirmedTripIds: Array.from(confirmedTripIdSet),
    totalSpentAmount: Math.round(totalSpentAmount),
    welcomePoints: config.welcomePoints,
    earnedFromTrips,
    earnedFromPaidBonus,
    earnedFromSpend,
    earnedManual,
    spentOnRaffles,
    totalEarned,
    availablePoints,
  };
}

export function formatTicketNumber(num: number): string {
  const safe = Math.max(1, Math.floor(Number(num) || 1));
  return `#${String(safe).padStart(4, '0')}`;
}

export function maskParticipantName(fullName: string): string {
  const trimmed = (fullName || '').trim();
  if (!trimmed) return 'Viajero';
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0];
  const first = parts[0];
  const lastInitial = parts[parts.length - 1].charAt(0).toUpperCase();
  return `${first} ${lastInitial}.`;
}

export function maskDni(dni?: string | null): string {
  const digits = (dni || '').replace(/\D/g, '');
  if (digits.length < 4) return '';
  return `•••${digits.slice(-3)}`;
}

export function allocateTicketNumbers(
  currentLastNumber: number,
  quantity: number
): { ticketNumbers: number[]; nextLastNumber: number } {
  const safeStart = Math.max(0, Math.floor(Number(currentLastNumber) || 0));
  const safeQty = Math.max(0, Math.floor(Number(quantity) || 0));
  const ticketNumbers: number[] = [];
  for (let i = 1; i <= safeQty; i++) {
    ticketNumbers.push(safeStart + i);
  }
  return {
    ticketNumbers,
    nextLastNumber: safeStart + safeQty,
  };
}

export type RaffleTimePhase = 'upcoming' | 'open' | 'ended' | 'drawn' | 'draft' | 'cancelled';

export function getRaffleTimePhase(
  raffle: Pick<Raffle, 'status' | 'startsAt' | 'endsAt'>,
  now = new Date()
): RaffleTimePhase {
  if (raffle.status === 'draft') return 'draft';
  if (raffle.status === 'cancelled') return 'cancelled';
  if (raffle.status === 'drawn') return 'drawn';
  if (raffle.status === 'closed') return 'ended';
  const starts = raffle.startsAt instanceof Date ? raffle.startsAt : new Date(raffle.startsAt);
  const ends = raffle.endsAt instanceof Date ? raffle.endsAt : new Date(raffle.endsAt);
  if (!Number.isNaN(starts.getTime()) && now < starts) return 'upcoming';
  if (!Number.isNaN(ends.getTime()) && now > ends) return 'ended';
  return 'open';
}

export interface MethodAvailabilityResult {
  canUse: boolean;
  reason?: string;
  maxTicketsNow: number;
}

export function evaluateEntryMethodEligibility(params: {
  raffle: Raffle;
  method: RaffleEntryMethod;
  quantity?: number;
  secretCodeInput?: string;
  triviaAnswerInput?: string;
  passengerDob?: string | Date | null;
  pointsSummary: PassengerPointsSummary;
  userEntries: RaffleEntry[];
  now?: Date;
}): MethodAvailabilityResult {
  const { raffle, method, pointsSummary, userEntries } = params;
  const now = params.now || new Date();
  const phase = getRaffleTimePhase(raffle, now);

  if (phase !== 'open') {
    const reasonMap: Record<RaffleTimePhase, string> = {
      upcoming: 'El sorteo todavía no abrió inscripciones.',
      ended: 'El período de inscripción ya finalizó.',
      drawn: 'Este sorteo ya fue realizado.',
      draft: 'Este sorteo aún no está publicado.',
      cancelled: 'Este sorteo fue cancelado.',
      open: '',
    };
    return { canUse: false, reason: reasonMap[phase], maxTicketsNow: 0 };
  }

  if (method !== 'admin_grant' && !raffle.allowedMethods.includes(method)) {
    return {
      canUse: false,
      reason: 'Esta modalidad no está habilitada para este sorteo.',
      maxTicketsNow: 0,
    };
  }

  const approvedUserEntries = userEntries.filter((e) => e.status === 'approved');
  const currentUserTickets = approvedUserEntries.reduce((sum, e) => sum + (Number(e.ticketsCount) || 0), 0);
  const remainingUserCap =
    raffle.maxTicketsPerUser > 0
      ? Math.max(0, raffle.maxTicketsPerUser - currentUserTickets)
      : Number.POSITIVE_INFINITY;

  const remainingGlobalCap =
    raffle.maxTotalTickets > 0
      ? Math.max(0, raffle.maxTotalTickets - (Number(raffle.totalTicketsIssued) || 0))
      : Number.POSITIVE_INFINITY;

  const capNow = Math.min(remainingUserCap, remainingGlobalCap);

  if (capNow <= 0) {
    return {
      canUse: false,
      reason:
        remainingGlobalCap <= 0
          ? 'Se agotó el cupo total de números para este sorteo.'
          : `Alcanzaste el máximo de ${raffle.maxTicketsPerUser} números por persona.`,
      maxTicketsNow: 0,
    };
  }

  if (method === 'points') {
    const cost = Math.max(1, Math.floor(Number(raffle.pointsPerTicket) || 100));
    const affordable = Math.floor(pointsSummary.availablePoints / cost);
    const maxNow = Number.isFinite(capNow) ? Math.min(affordable, capNow) : affordable;
    const requested = Math.max(1, Math.floor(Number(params.quantity) || 1));

    if (affordable <= 0) {
      return {
        canUse: false,
        reason: `Necesitás al menos ${cost} puntos disponibles (tenés ${pointsSummary.availablePoints}).`,
        maxTicketsNow: 0,
      };
    }
    if (requested > maxNow) {
      return {
        canUse: false,
        reason: `Podés canjear hasta ${maxNow} número${maxNow === 1 ? '' : 's'} en este momento.`,
        maxTicketsNow: maxNow,
      };
    }
    return { canUse: true, maxTicketsNow: maxNow };
  }

  if (method === 'free') {
    const alreadyClaimedFree = approvedUserEntries.some((e) => e.method === 'free');
    if (alreadyClaimedFree) {
      return {
        canUse: false,
        reason: 'Ya reclamaste tu participación gratuita en este sorteo.',
        maxTicketsNow: 0,
      };
    }
    const grant = Math.min(Math.max(1, raffle.freeTicketsPerUser || 1), capNow);
    return { canUse: grant > 0, maxTicketsNow: grant };
  }

  if (method === 'trip_holder') {
    const alreadyClaimed = approvedUserEntries.some((e) => e.method === 'trip_holder');
    if (alreadyClaimed) {
      return {
        canUse: false,
        reason: 'Ya acreditaste tus chances de viajero confirmado.',
        maxTicketsNow: 0,
      };
    }
    if (
      raffle.tripHolderRequiredTripId &&
      !pointsSummary.confirmedTripIds.includes(raffle.tripHolderRequiredTripId)
    ) {
      return {
        canUse: false,
        reason: 'Requiere tener una reserva confirmada en la salida seleccionada por la agencia.',
        maxTicketsNow: 0,
      };
    }
    const minTrips = Math.max(1, raffle.tripHolderMinTrips || 1);
    if (pointsSummary.confirmedTripsCount < minTrips) {
      return {
        canUse: false,
        reason: `Requiere al menos ${minTrips} viaje${minTrips === 1 ? '' : 's'} confirmado${minTrips === 1 ? '' : 's'} (tenés ${pointsSummary.confirmedTripsCount}).`,
        maxTicketsNow: 0,
      };
    }
    const grant = Math.min(Math.max(1, raffle.tripHolderTicketsGranted || 1), capNow);
    return { canUse: grant > 0, maxTicketsNow: grant };
  }

  if (method === 'paid_reservation') {
    const alreadyClaimed = approvedUserEntries.some((e) => e.method === 'paid_reservation');
    if (alreadyClaimed) {
      return {
        canUse: false,
        reason: 'Ya acreditaste tu bono por reserva 100% pagada.',
        maxTicketsNow: 0,
      };
    }
    const minPaid = Math.max(1, Number(raffle.paidReservationMinCount) || 1);
    if (pointsSummary.paidReservationsCount < minPaid) {
      return {
        canUse: false,
        reason: `Requiere al menos ${minPaid} reserva${minPaid === 1 ? '' : 's'} saldada${minPaid === 1 ? '' : 's'} al 100% (tenés ${pointsSummary.paidReservationsCount}).`,
        maxTicketsNow: 0,
      };
    }
    const grant = Math.min(Math.max(1, Number(raffle.paidReservationTicketsGranted) || 2), capNow);
    return { canUse: grant > 0, maxTicketsNow: grant };
  }

  if (method === 'min_spend') {
    const alreadyClaimed = approvedUserEntries.some((e) => e.method === 'min_spend');
    if (alreadyClaimed) {
      return {
        canUse: false,
        reason: 'Ya acreditaste tu bono por consumo acumulado en viajes.',
        maxTicketsNow: 0,
      };
    }
    const minSpend = Math.max(1, Number(raffle.minSpendAmount) || 200000);
    if (pointsSummary.totalSpentAmount < minSpend) {
      return {
        canUse: false,
        reason: `Requiere acumular al menos $${minSpend.toLocaleString('es-AR')} en viajes confirmados (llevás $${pointsSummary.totalSpentAmount.toLocaleString('es-AR')}).`,
        maxTicketsNow: 0,
      };
    }
    const grant = Math.min(Math.max(1, Number(raffle.minSpendTicketsGranted) || 2), capNow);
    return { canUse: grant > 0, maxTicketsNow: grant };
  }

  if (method === 'loyalty_tier') {
    const alreadyClaimed = approvedUserEntries.some((e) => e.method === 'loyalty_tier');
    if (alreadyClaimed) {
      return {
        canUse: false,
        reason: 'Ya acreditaste tu beneficio de nivel del Club de Viajeros.',
        maxTicketsNow: 0,
      };
    }
    const requiredTier: RaffleLoyaltyTierRequirement = raffle.requiredLoyaltyTier || 'viajero';
    const tierMeta = RAFFLE_LOYALTY_TIER_META[requiredTier] || RAFFLE_LOYALTY_TIER_META.viajero;
    if (pointsSummary.confirmedTripsCount < tierMeta.minTrips) {
      return {
        canUse: false,
        reason: `Requiere nivel ${tierMeta.label} (tenés ${pointsSummary.confirmedTripsCount} viaje${pointsSummary.confirmedTripsCount === 1 ? '' : 's'}).`,
        maxTicketsNow: 0,
      };
    }
    const grant = Math.min(Math.max(1, Number(raffle.loyaltyTierTicketsGranted) || 3), capNow);
    return { canUse: grant > 0, maxTicketsNow: grant };
  }

  if (method === 'trivia_question') {
    const alreadyClaimed = approvedUserEntries.some((e) => e.method === 'trivia_question');
    if (alreadyClaimed) {
      return {
        canUse: false,
        reason: 'Ya respondiste correctamente la trivia de este sorteo.',
        maxTicketsNow: 0,
      };
    }
    const grant = Math.min(Math.max(1, Number(raffle.triviaTicketsGranted) || 1), capNow);
    if (params.triviaAnswerInput !== undefined) {
      if (!validateTriviaAnswer(raffle.triviaAcceptedAnswers, params.triviaAnswerInput)) {
        return {
          canUse: false,
          reason: 'La respuesta no es correcta. Revisá la pista e intentá nuevamente.',
          maxTicketsNow: 0,
        };
      }
    }
    return { canUse: grant > 0, maxTicketsNow: grant };
  }

  if (method === 'birthday_month') {
    const alreadyClaimed = approvedUserEntries.some((e) => e.method === 'birthday_month');
    if (alreadyClaimed) {
      return {
        canUse: false,
        reason: 'Ya reclamaste tu regalo de cumpleaños en este sorteo.',
        maxTicketsNow: 0,
      };
    }
    if (!params.passengerDob) {
      return {
        canUse: false,
        reason: 'Completá tu fecha de nacimiento en tu perfil para validar este beneficio.',
        maxTicketsNow: 0,
      };
    }
    if (!isBirthdayInCurrentMonth(params.passengerDob, now)) {
      return {
        canUse: false,
        reason: 'Disponible solo para viajeros que cumplen años durante este mes.',
        maxTicketsNow: 0,
      };
    }
    const grant = Math.min(Math.max(1, Number(raffle.birthdayTicketsGranted) || 2), capNow);
    return { canUse: grant > 0, maxTicketsNow: grant };
  }

  if (method === 'code') {
    const normalizedInput = (params.secretCodeInput || '').trim().toUpperCase();
    if (!normalizedInput) {
      return { canUse: false, reason: 'Ingresá un código secreto.', maxTicketsNow: 0 };
    }
    const matched = (raffle.secretCodes || []).find(
      (rule) => rule.code.trim().toUpperCase() === normalizedInput
    );
    if (!matched) {
      return { canUse: false, reason: 'Código inválido o inexistente para este sorteo.', maxTicketsNow: 0 };
    }
    const alreadyUsed = approvedUserEntries.some(
      (e) => e.method === 'code' && (e.codeUsed || '').trim().toUpperCase() === normalizedInput
    );
    if (alreadyUsed) {
      return { canUse: false, reason: 'Ya utilizaste este código en este sorteo.', maxTicketsNow: 0 };
    }
    const grant = Math.min(Math.max(1, matched.ticketsGranted || 1), capNow);
    return { canUse: grant > 0, maxTicketsNow: grant };
  }

  if (method === 'invite_friend') {
    const maxInvites = Math.max(1, Number(raffle.inviteFriendMaxPerUser) || 3);
    const activeInvitesCount = userEntries.filter(
      (e) => e.method === 'invite_friend' && (e.status === 'pending' || e.status === 'approved')
    ).length;
    if (activeInvitesCount >= maxInvites) {
      return {
        canUse: false,
        reason: `Alcanzaste el máximo de ${maxInvites} referido${maxInvites === 1 ? '' : 's'} en este sorteo.`,
        maxTicketsNow: 0,
      };
    }
    const grant = Math.min(Math.max(1, Number(raffle.inviteFriendTicketsGranted) || 2), capNow);
    return { canUse: grant > 0, maxTicketsNow: grant };
  }

  if (method === 'referral_mission') {
    const alreadySubmitted = userEntries.some(
      (e) => e.method === 'referral_mission' && (e.status === 'pending' || e.status === 'approved')
    );
    if (alreadySubmitted) {
      return {
        canUse: false,
        reason: 'Ya enviaste o tenés aprobada esta consigna.',
        maxTicketsNow: 0,
      };
    }
    const grant = Math.min(Math.max(1, raffle.missionTicketsGranted || 1), capNow);
    return { canUse: grant > 0, maxTicketsNow: grant };
  }

  if (method === 'custom_method') {
    const alreadySubmitted = userEntries.some(
      (e) => e.method === 'custom_method' && (e.status === 'pending' || e.status === 'approved')
    );
    if (alreadySubmitted) {
      return {
        canUse: false,
        reason: 'Ya enviaste o tenés aprobada tu solicitud para esta modalidad especial.',
        maxTicketsNow: 0,
      };
    }
    const grant = Math.min(Math.max(1, Number(raffle.customMethodTicketsGranted) || 1), capNow);
    return { canUse: grant > 0, maxTicketsNow: grant };
  }

  return { canUse: true, maxTicketsNow: Number.isFinite(capNow) ? capNow : 99 };
}

// Deterministic lightweight 64-bit hex fingerprint for transparent draw auditing
export function computeAuditFingerprint(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const part1 = (h2 >>> 0).toString(16).padStart(8, '0').toUpperCase();
  const part2 = (h1 >>> 0).toString(16).padStart(8, '0').toUpperCase();
  return `YTL-${part1.slice(0, 4)}-${part2.slice(0, 4)}-${part1.slice(4, 8)}`;
}

// Mulberry32 deterministic PRNG seeded from string when seed is provided
function createSeededRandom(seedStr: string): () => number {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let state = (h >>> 0) || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface FlattenedTicketPoolItem {
  ticketNumber: number;
  entryId: string;
  passengerId: string;
  passengerName: string;
  passengerDniMasked?: string;
}

export function flattenApprovedTicketPool(entries: RaffleEntry[]): FlattenedTicketPoolItem[] {
  const pool: FlattenedTicketPoolItem[] = [];
  for (const entry of entries) {
    if (entry.status !== 'approved') continue;
    const nums = Array.isArray(entry.ticketNumbers) ? entry.ticketNumbers : [];
    for (const num of nums) {
      pool.push({
        ticketNumber: num,
        entryId: entry.id,
        passengerId: entry.passengerId,
        passengerName: entry.passengerName,
        passengerDniMasked: entry.passengerDniMasked,
      });
    }
  }
  return pool.sort((a, b) => a.ticketNumber - b.ticketNumber);
}

export interface BolilleroVisualBall {
  ticketNumber: number;
  passengerName: string;
  color: string;
}

const BOLILLERO_BALL_PALETTE = [
  '#E95289',
  '#F59E0B',
  '#0EA5E9',
  '#10B981',
  '#8B5CF6',
  '#EF4444',
  '#14B8A6',
  '#F97316',
];

export function buildBolilleroVisualBalls(
  pool: FlattenedTicketPoolItem[],
  maxBalls = 48,
  ensureTicketNumber?: number | null
): BolilleroVisualBall[] {
  if (!Array.isArray(pool) || pool.length === 0) return [];
  const cap = Math.max(1, Math.min(maxBalls, pool.length));

  let sampled: FlattenedTicketPoolItem[];
  if (pool.length <= cap) {
    sampled = [...pool];
  } else {
    sampled = [];
    const step = pool.length / cap;
    for (let i = 0; i < cap; i++) {
      sampled.push(pool[Math.min(pool.length - 1, Math.floor(i * step))]);
    }
  }

  if (ensureTicketNumber !== null && ensureTicketNumber !== undefined) {
    const alreadyIn = sampled.some((item) => item.ticketNumber === ensureTicketNumber);
    if (!alreadyIn) {
      const exact = pool.find((item) => item.ticketNumber === ensureTicketNumber);
      if (exact) {
        sampled[sampled.length - 1] = exact;
      }
    }
  }

  return sampled.map((item, idx) => ({
    ticketNumber: item.ticketNumber,
    passengerName: item.passengerName,
    color: BOLILLERO_BALL_PALETTE[idx % BOLILLERO_BALL_PALETTE.length],
  }));
}

export function buildDemoBolilleroPool(): FlattenedTicketPoolItem[] {
  const sampleNames = [
    'Lucía Fernández',
    'Martín Gómez',
    'Camila Rossi',
    'Santiago Pérez',
    'Valentina Díaz',
    'Matías Romero',
    'Sofía Morales',
    'Nicolás Herrera',
    'Florencia Silva',
    'Agustín Castro',
    'Julieta Vargas',
    'Federico Méndez',
    'Paula Navarro',
    'Tomás Ortiz',
    'Micaela Suárez',
    'Lucas Benítez',
    'Antonella Ruiz',
    'Joaquín Medina',
    'Victoria Acosta',
    'Diego Paredes',
    'Carla Delgado',
    'Ezequiel Luna',
    'Rocío Cabrera',
    'Gonzalo Molina',
    'Abril Ramos',
    'Facundo Vega',
    'Milagros Arias',
    'Bruno Godoy',
  ];

  return sampleNames.map((name, idx) => ({
    ticketNumber: idx + 1,
    entryId: `demo-entry-${idx + 1}`,
    passengerId: `demo-pax-${idx + 1}`,
    passengerName: name,
    passengerDniMasked: `•••${String(100 + ((idx * 37) % 899))}`,
  }));
}

export function pickRaffleWinners(params: {
  raffleId: string;
  prizeName: string;
  entries: RaffleEntry[];
  winnersCount: number;
  allowMultipleWinsPerUser?: boolean;
  excludePassengerIds?: string[];
  excludeTicketNumbers?: number[];
  seed?: string;
  startingRank?: number;
  isAlternate?: boolean;
  now?: Date;
}): {
  winners: RaffleWinnerRecord[];
  seed: string;
  verificationCode: string;
} {
  const now = params.now || new Date();
  const seed =
    params.seed?.trim() ||
    `${params.raffleId}-${now.getTime()}-${Math.random().toString(36).slice(2, 10)}`;
  const rng = createSeededRandom(seed);

  const excludedPassengers = new Set(params.excludePassengerIds || []);
  const excludedTickets = new Set(params.excludeTicketNumbers || []);

  let pool = flattenApprovedTicketPool(params.entries).filter(
    (item) =>
      !excludedTickets.has(item.ticketNumber) &&
      (params.allowMultipleWinsPerUser || !excludedPassengers.has(item.passengerId))
  );

  const winners: RaffleWinnerRecord[] = [];
  const targetCount = Math.max(1, Math.floor(params.winnersCount || 1));
  const startRank = Math.max(1, Math.floor(params.startingRank || 1));

  for (let i = 0; i < targetCount && pool.length > 0; i++) {
    const idx = Math.floor(rng() * pool.length);
    const chosen = pool[idx];
    const rank = startRank + i;
    const prizeLabel =
      params.isAlternate
        ? `Suplente #${rank} — ${params.prizeName}`
        : targetCount > 1
        ? `${rank}º Premio — ${params.prizeName}`
        : params.prizeName;

    const hash = computeAuditFingerprint(
      `${params.raffleId}|${seed}|${rank}|${chosen.ticketNumber}|${chosen.passengerId}`
    );

    winners.push({
      rank,
      ticketNumber: chosen.ticketNumber,
      entryId: chosen.entryId,
      passengerId: chosen.passengerId,
      passengerName: chosen.passengerName,
      passengerDniMasked: chosen.passengerDniMasked,
      prizeLabel,
      drawnAt: now,
      verificationHash: hash,
      isAlternate: params.isAlternate || false,
    });

    if (params.allowMultipleWinsPerUser) {
      pool = pool.filter((item) => item.ticketNumber !== chosen.ticketNumber);
    } else {
      pool = pool.filter((item) => item.passengerId !== chosen.passengerId);
    }
  }

  const verificationCode = computeAuditFingerprint(
    `${params.raffleId}|${seed}|${winners.map((w) => w.ticketNumber).join(',')}`
  );

  return { winners, seed, verificationCode };
}

export function buildRaffleWhatsAppShareText(raffle: Raffle, siteUrl?: string): string {
  const prizeLabel = RAFFLE_PRIZE_CATEGORY_LABELS[raffle.prizeCategory] || 'Premio';
  const methodsList = raffle.allowedMethods
    .map((m) => RAFFLE_METHOD_LABELS[m])
    .join(', ');
  const lines = [
    `🎉 *${raffle.title}*`,
    `🏆 Premio (${prizeLabel}): ${raffle.prizeName}`,
    raffle.prizeValueLabel ? `💎 Valor estimado: ${raffle.prizeValueLabel}` : '',
    `🎟️ Cómo participar: ${methodsList}`,
    siteUrl ? `👉 Participá aquí: ${siteUrl}/raffles` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

// ==========================================
// 3-MODE TOMBOLA ENGINE (NUMBERS / ASSIGNED NUMBER / NAMES ONLY)
// ==========================================

export type TombolaDrawMode = 'numbers' | 'assigned_number' | 'names_only';

export interface TombolaAssignedSlot {
  ticketNumber: number;
  participantName: string;
}

export interface TombolaNameParticipant {
  id: string;
  name: string;
  weight: number;
}

export function getInitialsMonogram(name: string): string {
  const clean = (name || '').trim();
  if (!clean) return '★';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

/**
 * Parses bulk text of number-to-name assignments.
 * Accepts lines like:
 *   "1 - María López"
 *   "#0015: Juan Pérez"
 *   "24, Sofía Morales"
 *   "Lucía Fernández" (auto-assigns next available sequential number)
 */
export function parseAssignedSlotsText(rawText: string): TombolaAssignedSlot[] {
  const lines = (rawText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const byNumber = new Map<number, string>();
  let nextAutoNumber = 1;

  for (const line of lines) {
    const match = /^#?(\d{1,4})\s*(?:[-–—:|,.\t]\s*|\s+)(.+)$/.exec(line);
    if (match) {
      const num = Math.max(1, Math.min(9999, parseInt(match[1], 10)));
      const name = match[2].trim();
      if (name) {
        byNumber.set(num, name);
        if (num >= nextAutoNumber) nextAutoNumber = num + 1;
      }
    } else {
      while (byNumber.has(nextAutoNumber) && nextAutoNumber <= 9999) {
        nextAutoNumber++;
      }
      if (nextAutoNumber <= 9999) {
        byNumber.set(nextAutoNumber, line);
        nextAutoNumber++;
      }
    }
  }

  return Array.from(byNumber.entries())
    .map(([ticketNumber, participantName]) => ({ ticketNumber, participantName }))
    .sort((a, b) => a.ticketNumber - b.ticketNumber);
}

/**
 * Parses participant names for "names_only" mode.
 * Supports one name per line or comma-separated names, plus optional ball weight ("Ana Gómez x3" or "Ana Gómez *2").
 */
export function parseParticipantNamesText(rawText: string): TombolaNameParticipant[] {
  const rawTokens = (rawText || '')
    .split(/[\r\n,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const results: TombolaNameParticipant[] = [];
  rawTokens.forEach((token, idx) => {
    const weightMatch = /^(.*?)\s*[xX*]\s*(\d{1,3})$/.exec(token);
    if (weightMatch) {
      const cleanName = weightMatch[1].trim();
      const weight = Math.max(1, Math.min(50, parseInt(weightMatch[2], 10) || 1));
      if (cleanName) {
        results.push({ id: `name-${idx + 1}`, name: cleanName, weight });
      }
    } else {
      results.push({ id: `name-${idx + 1}`, name: token, weight: 1 });
    }
  });
  return results;
}

export function buildFreeTombolaPool(params: {
  mode: TombolaDrawMode;
  totalNumbers: number;
  assignedSlots: TombolaAssignedSlot[];
  participants: TombolaNameParticipant[];
  excludedKeys: Set<string>;
}): FlattenedTicketPoolItem[] {
  const { mode, totalNumbers, assignedSlots, participants, excludedKeys } = params;

  if (mode === 'numbers') {
    const safeTotal = Math.max(1, Math.min(9999, Math.floor(totalNumbers) || 50));
    const items: FlattenedTicketPoolItem[] = [];
    for (let n = 1; n <= safeTotal; n++) {
      const key = `num:${n}`;
      if (excludedKeys.has(key)) continue;
      items.push({
        ticketNumber: n,
        entryId: key,
        passengerId: key,
        passengerName: `Número ${formatTicketNumber(n)}`,
      });
    }
    return items;
  }

  if (mode === 'assigned_number') {
    return assignedSlots
      .filter((slot) => slot.participantName.trim().length > 0)
      .filter((slot) => !excludedKeys.has(`num:${slot.ticketNumber}`))
      .map((slot) => ({
        ticketNumber: slot.ticketNumber,
        entryId: `num:${slot.ticketNumber}`,
        passengerId: `num:${slot.ticketNumber}`,
        passengerName: slot.participantName.trim(),
      }))
      .sort((a, b) => a.ticketNumber - b.ticketNumber);
  }

  // mode === 'names_only'
  const items: FlattenedTicketPoolItem[] = [];
  let virtualTicket = 1;
  for (const p of participants) {
    const cleanName = p.name.trim();
    if (!cleanName) continue;
    const key = `name:${normalizeAnswerText(cleanName)}`;
    if (excludedKeys.has(key)) continue;
    const count = Math.max(1, Math.min(50, Math.floor(p.weight) || 1));
    for (let i = 0; i < count; i++) {
      items.push({
        ticketNumber: virtualTicket++,
        entryId: `${key}#${i + 1}`,
        passengerId: key,
        passengerName: cleanName,
      });
    }
  }
  return items;
}

