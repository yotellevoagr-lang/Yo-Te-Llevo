import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  query,
  where,
  limit,
  runTransaction,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { schedulePublicCatalogPublish } from './public-catalog-sync';
import type {
  Raffle,
  RaffleEntry,
  RaffleEntryMethod,
  RafflePointTransaction,
  RaffleStatus,
  RaffleWinnerRecord,
  TravelPointsConfig,
} from './types';
import {
  allocateTicketNumbers,
  DEFAULT_TRAVEL_POINTS_CONFIG,
  maskDni,
  pickRaffleWinners,
  requiresAdminApproval,
  resolveTravelPointsConfig,
} from './raffle-utils';

const RAFFLES_COLLECTION = 'raffles';
const ENTRIES_COLLECTION = 'raffle_entries';
const POINT_LEDGER_COLLECTION = 'raffle_point_ledger';
const POINTS_SETTINGS_DOC_ID = 'raffle_points';

function stripUndefined<T extends Record<string, any>>(obj: T): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result;
}

function toJsDate(val: any, fallback?: Date): Date {
  if (!val) return fallback || new Date();
  if (val instanceof Date) return val;
  if (typeof val?.toDate === 'function') return val.toDate();
  if (typeof val?.seconds === 'number') return new Date(val.seconds * 1000);
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? fallback || new Date() : parsed;
}

function hydrateRaffle(id: string, data: Record<string, any>): Raffle {
  const winners: RaffleWinnerRecord[] = Array.isArray(data.winners)
    ? data.winners.map((w: any) => ({
        ...w,
        rank: Number(w.rank) || 1,
        ticketNumber: Number(w.ticketNumber) || 1,
        drawnAt: toJsDate(w.drawnAt),
      }))
    : [];

  return {
    id,
    title: String(data.title || ''),
    subtitle: data.subtitle || '',
    description: String(data.description || ''),
    prizeCategory: data.prizeCategory || 'custom',
    prizeName: String(data.prizeName || ''),
    prizeValueLabel: data.prizeValueLabel || '',
    prizeImageUrl: data.prizeImageUrl || '',
    linkedTripId: data.linkedTripId || '',
    linkedTripDestination: data.linkedTripDestination || '',
    linkedBenefitId: data.linkedBenefitId || '',
    linkedBenefitCode: data.linkedBenefitCode || '',
    accentColor: data.accentColor || '#E95289',
    featured: Boolean(data.featured),
    allowedMethods: Array.isArray(data.allowedMethods) ? data.allowedMethods : ['points'],
    pointsPerTicket: Number(data.pointsPerTicket) || 100,
    freeTicketsPerUser: Number(data.freeTicketsPerUser) || 1,
    tripHolderMinTrips: Number(data.tripHolderMinTrips) || 1,
    tripHolderRequiredTripId: data.tripHolderRequiredTripId || '',
    tripHolderTicketsGranted: Number(data.tripHolderTicketsGranted) || 1,
    paidReservationMinCount: Number(data.paidReservationMinCount) || 1,
    paidReservationTicketsGranted: Number(data.paidReservationTicketsGranted) || 2,
    minSpendAmount: Number(data.minSpendAmount) || 200000,
    minSpendTicketsGranted: Number(data.minSpendTicketsGranted) || 2,
    requiredLoyaltyTier: data.requiredLoyaltyTier || 'viajero',
    loyaltyTierTicketsGranted: Number(data.loyaltyTierTicketsGranted) || 3,
    triviaQuestion: data.triviaQuestion || '',
    triviaAcceptedAnswers: Array.isArray(data.triviaAcceptedAnswers)
      ? data.triviaAcceptedAnswers.map((a: any) => String(a))
      : [],
    triviaHint: data.triviaHint || '',
    triviaTicketsGranted: Number(data.triviaTicketsGranted) || 1,
    birthdayTicketsGranted: Number(data.birthdayTicketsGranted) || 2,
    inviteFriendTicketsGranted: Number(data.inviteFriendTicketsGranted) || 2,
    inviteFriendMaxPerUser: Number(data.inviteFriendMaxPerUser) || 3,
    secretCodes: Array.isArray(data.secretCodes) ? data.secretCodes : [],
    missionTitle: data.missionTitle || '',
    missionInstructions: data.missionInstructions || '',
    missionTicketsGranted: Number(data.missionTicketsGranted) || 1,
    customMethodTitle: data.customMethodTitle || '',
    customMethodInstructions: data.customMethodInstructions || '',
    customMethodInputPlaceholder: data.customMethodInputPlaceholder || '',
    customMethodTicketsGranted: Number(data.customMethodTicketsGranted) || 1,
    maxTicketsPerUser: Number(data.maxTicketsPerUser) || 0,
    maxTotalTickets: Number(data.maxTotalTickets) || 0,
    winnersCount: Math.max(1, Number(data.winnersCount) || 1),
    allowMultipleWinsPerUser: Boolean(data.allowMultipleWinsPerUser),
    startsAt: toJsDate(data.startsAt),
    endsAt: toJsDate(data.endsAt),
    drawScheduledAt: data.drawScheduledAt ? toJsDate(data.drawScheduledAt) : undefined,
    terms: data.terms || '',
    status: (data.status as RaffleStatus) || 'active',
    totalTicketsIssued: Number(data.totalTicketsIssued) || 0,
    uniqueParticipantsCount: Number(data.uniqueParticipantsCount) || 0,
    lastTicketNumber: Number(data.lastTicketNumber) || 0,
    winners,
    drawSeed: data.drawSeed || undefined,
    drawVerificationCode: data.drawVerificationCode || undefined,
    drawnAt: data.drawnAt ? toJsDate(data.drawnAt) : undefined,
    drawnBy: data.drawnBy || undefined,
    createdAt: toJsDate(data.createdAt),
    createdBy: String(data.createdBy || ''),
    updatedAt: data.updatedAt ? toJsDate(data.updatedAt) : undefined,
  };
}

function hydrateEntry(id: string, data: Record<string, any>): RaffleEntry {
  return {
    id,
    raffleId: String(data.raffleId || ''),
    passengerId: String(data.passengerId || ''),
    passengerName: String(data.passengerName || 'Viajero'),
    passengerDniMasked: data.passengerDniMasked || '',
    method: (data.method as RaffleEntryMethod) || 'points',
    ticketsCount: Number(data.ticketsCount) || 0,
    ticketNumbers: Array.isArray(data.ticketNumbers)
      ? data.ticketNumbers.map((n: any) => Number(n)).filter((n: number) => !Number.isNaN(n))
      : [],
    pointsSpent: Number(data.pointsSpent) || 0,
    codeUsed: data.codeUsed || undefined,
    missionNote: data.missionNote || undefined,
    status: data.status || 'approved',
    grantedBy: data.grantedBy || undefined,
    createdAt: toJsDate(data.createdAt),
    approvedAt: data.approvedAt ? toJsDate(data.approvedAt) : undefined,
  };
}

function hydratePointTx(id: string, data: Record<string, any>): RafflePointTransaction {
  return {
    id,
    passengerId: String(data.passengerId || ''),
    passengerName: data.passengerName || '',
    type: data.type || 'admin_bonus',
    points: Number(data.points) || 0,
    reason: String(data.reason || ''),
    raffleId: data.raffleId || undefined,
    raffleTitle: data.raffleTitle || undefined,
    createdAt: toJsDate(data.createdAt),
    createdBy: data.createdBy || undefined,
  };
}

// ==========================================
// TRAVEL POINTS CONFIG & LEDGER
// ==========================================

export async function getTravelPointsConfig(): Promise<TravelPointsConfig> {
  try {
    const snap = await getDoc(doc(db, 'settings', POINTS_SETTINGS_DOC_ID));
    if (!snap.exists()) return { ...DEFAULT_TRAVEL_POINTS_CONFIG };
    return resolveTravelPointsConfig(snap.data() as Partial<TravelPointsConfig>);
  } catch (err) {
    console.warn('[Raffles] Error loading travel points config, using defaults:', err);
    return { ...DEFAULT_TRAVEL_POINTS_CONFIG };
  }
}

export async function saveTravelPointsConfig(
  config: Partial<TravelPointsConfig>,
  updatedBy?: string
): Promise<TravelPointsConfig> {
  const normalized = resolveTravelPointsConfig(config);
  await setDoc(
    doc(db, 'settings', POINTS_SETTINGS_DOC_ID),
    stripUndefined({
      ...normalized,
      updatedBy: updatedBy || 'admin',
      updatedAt: serverTimestamp(),
    }),
    { merge: true }
  );
  schedulePublicCatalogPublish('settings:raffle_points');
  return normalized;
}

export async function getPassengerPointLedger(
  passengerId: string
): Promise<RafflePointTransaction[]> {
  const q = query(
    collection(db, POINT_LEDGER_COLLECTION),
    where('passengerId', '==', passengerId),
    limit(200)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => hydratePointTx(d.id, d.data()))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export async function getAllPointLedger(maxDocs = 400): Promise<RafflePointTransaction[]> {
  const q = query(collection(db, POINT_LEDGER_COLLECTION), limit(maxDocs));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => hydratePointTx(d.id, d.data()))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export async function recordAdminPointAdjustment(params: {
  passengerId: string;
  passengerName: string;
  points: number;
  type: 'admin_bonus' | 'admin_deduct' | 'raffle_refund';
  reason: string;
  adminId: string;
}): Promise<string> {
  const signedPoints =
    params.type === 'admin_deduct'
      ? -Math.abs(Math.floor(params.points))
      : Math.abs(Math.floor(params.points));

  const docRef = await addDoc(
    collection(db, POINT_LEDGER_COLLECTION),
    stripUndefined({
      passengerId: params.passengerId,
      passengerName: params.passengerName,
      type: params.type,
      points: signedPoints,
      reason: params.reason.trim() || 'Ajuste manual del administrador',
      createdBy: params.adminId,
      createdAt: serverTimestamp(),
    })
  );
  return docRef.id;
}

// ==========================================
// RAFFLES CRUD
// ==========================================

export async function getAllRaffles(maxDocs = 100): Promise<Raffle[]> {
  const q = query(collection(db, RAFFLES_COLLECTION), limit(maxDocs));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => hydrateRaffle(d.id, d.data()))
    .sort((a, b) => {
      if (a.featured && !b.featured) return -1;
      if (!a.featured && b.featured) return 1;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });
}

export async function getRaffleById(raffleId: string): Promise<Raffle | null> {
  const snap = await getDoc(doc(db, RAFFLES_COLLECTION, raffleId));
  if (!snap.exists()) return null;
  return hydrateRaffle(snap.id, snap.data());
}

export async function createRaffle(
  payload: Omit<
    Raffle,
    | 'id'
    | 'createdAt'
    | 'updatedAt'
    | 'totalTicketsIssued'
    | 'uniqueParticipantsCount'
    | 'lastTicketNumber'
    | 'winners'
  >
): Promise<string> {
  const cleanCodes = (payload.secretCodes || [])
    .filter((c) => c.code && c.code.trim().length > 0)
    .map((c) => ({
      code: c.code.trim().toUpperCase(),
      ticketsGranted: Math.max(1, Math.floor(Number(c.ticketsGranted) || 1)),
      description: c.description?.trim() || '',
    }));

  const docRef = await addDoc(
    collection(db, RAFFLES_COLLECTION),
    stripUndefined({
      ...payload,
      secretCodes: cleanCodes,
      totalTicketsIssued: 0,
      uniqueParticipantsCount: 0,
      lastTicketNumber: 0,
      winners: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  schedulePublicCatalogPublish('create:raffles');
  return docRef.id;
}

export async function updateRaffle(
  raffleId: string,
  updates: Partial<Omit<Raffle, 'id' | 'createdAt' | 'createdBy'>>
): Promise<void> {
  const cleanUpdates: Record<string, any> = { ...updates };
  if (Array.isArray(updates.secretCodes)) {
    cleanUpdates.secretCodes = updates.secretCodes
      .filter((c) => c.code && c.code.trim().length > 0)
      .map((c) => ({
        code: c.code.trim().toUpperCase(),
        ticketsGranted: Math.max(1, Math.floor(Number(c.ticketsGranted) || 1)),
        description: c.description?.trim() || '',
      }));
  }
  await updateDoc(
    doc(db, RAFFLES_COLLECTION, raffleId),
    stripUndefined({
      ...cleanUpdates,
      updatedAt: serverTimestamp(),
    })
  );
  schedulePublicCatalogPublish('update:raffles');
}

export async function deleteRaffle(raffleId: string): Promise<void> {
  await deleteDoc(doc(db, RAFFLES_COLLECTION, raffleId));
  schedulePublicCatalogPublish('delete:raffles');
}

// ==========================================
// RAFFLE ENTRIES & TRANSACTIONAL TICKETS
// ==========================================

export async function getEntriesForRaffle(raffleId: string, maxDocs = 500): Promise<RaffleEntry[]> {
  const q = query(
    collection(db, ENTRIES_COLLECTION),
    where('raffleId', '==', raffleId),
    limit(maxDocs)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => hydrateEntry(d.id, d.data()))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export async function getEntriesForPassenger(
  passengerId: string,
  maxDocs = 300
): Promise<RaffleEntry[]> {
  const q = query(
    collection(db, ENTRIES_COLLECTION),
    where('passengerId', '==', passengerId),
    limit(maxDocs)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => hydrateEntry(d.id, d.data()))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export async function enterRaffleWithTickets(params: {
  raffleId: string;
  raffleTitle: string;
  passengerId: string;
  passengerName: string;
  passengerDni?: string;
  method: RaffleEntryMethod;
  quantity: number;
  pointsSpent?: number;
  codeUsed?: string;
  triviaAnswer?: string;
  missionNote?: string;
  grantedBy?: string;
  isFirstEntryForUserInRaffle: boolean;
}): Promise<{ entryId: string; ticketNumbers: number[]; status: 'approved' | 'pending' }> {
  const safeQty = Math.max(1, Math.floor(params.quantity));

  // Client passenger entries are validated and allocated atomically on the server
  if (!params.grantedBy && typeof window !== 'undefined' && auth?.currentUser) {
    const idToken = await auth.currentUser.getIdToken();
    const res = await fetch('/api/raffles/enter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        raffleId: params.raffleId,
        method: params.method,
        quantity: safeQty,
        codeUsed: params.codeUsed,
        triviaAnswer: params.triviaAnswer,
        missionNote: params.missionNote,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      throw new Error(data?.error || 'No se pudo registrar tu participación en el sorteo.');
    }
    return {
      entryId: String(data.entryId || ''),
      ticketNumbers: Array.isArray(data.ticketNumbers) ? data.ticketNumbers : [],
      status: data.status === 'pending' ? 'pending' : 'approved',
    };
  }

  const isPendingApproval = requiresAdminApproval(params.method) && !params.grantedBy;

  if (isPendingApproval) {
    const entryRef = await addDoc(
      collection(db, ENTRIES_COLLECTION),
      stripUndefined({
        raffleId: params.raffleId,
        passengerId: params.passengerId,
        passengerName: params.passengerName,
        passengerDniMasked: maskDni(params.passengerDni),
        method: params.method,
        ticketsCount: safeQty,
        ticketNumbers: [],
        pointsSpent: 0,
        missionNote: params.missionNote?.trim() || 'Solicitud enviada por el viajero',
        status: 'pending',
        createdAt: serverTimestamp(),
      })
    );
    return { entryId: entryRef.id, ticketNumbers: [], status: 'pending' };
  }

  const raffleRef = doc(db, RAFFLES_COLLECTION, params.raffleId);
  const entryRef = doc(collection(db, ENTRIES_COLLECTION));

  const allocated = await runTransaction(db, async (transaction) => {
    const raffleSnap = await transaction.get(raffleRef);
    if (!raffleSnap.exists()) {
      throw new Error('Sorteo no encontrado.');
    }
    const rData = raffleSnap.data();
    const currentLast = Number(rData.lastTicketNumber) || 0;
    const currentTotal = Number(rData.totalTicketsIssued) || 0;
    const currentUnique = Number(rData.uniqueParticipantsCount) || 0;
    const maxTotal = Number(rData.maxTotalTickets) || 0;

    if (maxTotal > 0 && currentTotal + safeQty > maxTotal) {
      throw new Error('No quedan suficientes números disponibles en este sorteo.');
    }

    const { ticketNumbers, nextLastNumber } = allocateTicketNumbers(currentLast, safeQty);

    transaction.update(raffleRef, {
      lastTicketNumber: nextLastNumber,
      totalTicketsIssued: currentTotal + safeQty,
      uniqueParticipantsCount: params.isFirstEntryForUserInRaffle
        ? currentUnique + 1
        : currentUnique,
      updatedAt: serverTimestamp(),
    });

    transaction.set(
      entryRef,
      stripUndefined({
        raffleId: params.raffleId,
        passengerId: params.passengerId,
        passengerName: params.passengerName,
        passengerDniMasked: maskDni(params.passengerDni),
        method: params.method,
        ticketsCount: safeQty,
        ticketNumbers,
        pointsSpent: Math.max(0, Math.floor(params.pointsSpent || 0)),
        codeUsed: params.codeUsed?.trim().toUpperCase() || undefined,
        missionNote: params.missionNote?.trim() || undefined,
        status: 'approved',
        grantedBy: params.grantedBy || undefined,
        createdAt: serverTimestamp(),
        approvedAt: serverTimestamp(),
      })
    );

    if (params.method === 'points' && (params.pointsSpent || 0) > 0) {
      const ledgerRef = doc(collection(db, POINT_LEDGER_COLLECTION));
      transaction.set(
        ledgerRef,
        stripUndefined({
          passengerId: params.passengerId,
          passengerName: params.passengerName,
          type: 'raffle_spend',
          points: -Math.abs(Math.floor(params.pointsSpent || 0)),
          reason: `Canje de ${safeQty} número${safeQty === 1 ? '' : 's'} en "${params.raffleTitle}"`,
          raffleId: params.raffleId,
          raffleTitle: params.raffleTitle,
          createdAt: serverTimestamp(),
          createdBy: params.passengerId,
        })
      );
    }

    return ticketNumbers;
  });

  return { entryId: entryRef.id, ticketNumbers: allocated, status: 'approved' };
}

export async function approvePendingMissionEntry(params: {
  entry: RaffleEntry;
  adminId: string;
  isFirstApprovedForUser: boolean;
}): Promise<number[]> {
  const raffleRef = doc(db, RAFFLES_COLLECTION, params.entry.raffleId);
  const entryRef = doc(db, ENTRIES_COLLECTION, params.entry.id);

  return runTransaction(db, async (transaction) => {
    const raffleSnap = await transaction.get(raffleRef);
    if (!raffleSnap.exists()) throw new Error('Sorteo no encontrado.');
    const rData = raffleSnap.data();
    const currentLast = Number(rData.lastTicketNumber) || 0;
    const currentTotal = Number(rData.totalTicketsIssued) || 0;
    const currentUnique = Number(rData.uniqueParticipantsCount) || 0;
    const safeQty = Math.max(1, Number(params.entry.ticketsCount) || 1);

    const { ticketNumbers, nextLastNumber } = allocateTicketNumbers(currentLast, safeQty);

    transaction.update(raffleRef, {
      lastTicketNumber: nextLastNumber,
      totalTicketsIssued: currentTotal + safeQty,
      uniqueParticipantsCount: params.isFirstApprovedForUser
        ? currentUnique + 1
        : currentUnique,
      updatedAt: serverTimestamp(),
    });

    transaction.update(entryRef, {
      status: 'approved',
      ticketNumbers,
      grantedBy: params.adminId,
      approvedAt: serverTimestamp(),
    });

    return ticketNumbers;
  });
}

export async function rejectPendingMissionEntry(entryId: string, adminId: string): Promise<void> {
  await updateDoc(doc(db, ENTRIES_COLLECTION, entryId), {
    status: 'rejected',
    grantedBy: adminId,
    approvedAt: serverTimestamp(),
  });
}

// ==========================================
// OFFICIAL DRAW PERSISTENCE
// ==========================================

export async function executeOfficialRaffleDraw(params: {
  raffle: Raffle;
  entries: RaffleEntry[];
  adminId: string;
  isAlternate?: boolean;
  seed?: string;
}): Promise<{
  newWinners: RaffleWinnerRecord[];
  allWinners: RaffleWinnerRecord[];
  seed: string;
  verificationCode: string;
}> {
  const existingWinners = params.raffle.winners || [];
  const result = pickRaffleWinners({
    raffleId: params.raffle.id,
    prizeName: params.raffle.prizeName,
    entries: params.entries,
    winnersCount: params.isAlternate ? 1 : params.raffle.winnersCount,
    allowMultipleWinsPerUser: params.raffle.allowMultipleWinsPerUser,
    excludePassengerIds: existingWinners.map((w) => w.passengerId),
    excludeTicketNumbers: existingWinners.map((w) => w.ticketNumber),
    startingRank: params.isAlternate ? existingWinners.length + 1 : 1,
    isAlternate: params.isAlternate,
    seed: params.seed,
  });

  if (result.winners.length === 0) {
    throw new Error('No hay suficientes participantes aprobados para realizar el sorteo.');
  }

  const allWinners = params.isAlternate
    ? [...existingWinners, ...result.winners]
    : result.winners;

  await updateDoc(
    doc(db, RAFFLES_COLLECTION, params.raffle.id),
    stripUndefined({
      status: 'drawn',
      winners: allWinners,
      drawSeed: params.isAlternate ? params.raffle.drawSeed || result.seed : result.seed,
      drawVerificationCode: params.isAlternate
        ? params.raffle.drawVerificationCode || result.verificationCode
        : result.verificationCode,
      drawnAt: serverTimestamp(),
      drawnBy: params.adminId,
      updatedAt: serverTimestamp(),
    })
  );
  schedulePublicCatalogPublish('draw:raffles');

  return {
    newWinners: result.winners,
    allWinners,
    seed: result.seed,
    verificationCode: result.verificationCode,
  };
}
