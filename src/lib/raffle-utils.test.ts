import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateTicketNumbers,
  buildBolilleroVisualBalls,
  buildDemoBolilleroPool,
  buildFreeTombolaPool,
  computeAuditFingerprint,
  computePassengerPointsSummary,
  evaluateEntryMethodEligibility,
  formatTicketNumber,
  getInitialsMonogram,
  getRaffleTimePhase,
  isBirthdayInCurrentMonth,
  maskDni,
  maskParticipantName,
  parseAssignedSlotsText,
  parseParticipantNamesText,
  pickRaffleWinners,
  requiresAdminApproval,
  validateTriviaAnswer,
} from './raffle-utils';
import type { Raffle, RaffleEntry } from './types';

function makeSampleRaffle(overrides: Partial<Raffle> = {}): Raffle {
  const now = new Date('2026-12-17T12:00:00Z');
  return {
    id: 'raffle-1',
    title: 'Gran Sorteo Fin de Año',
    description: 'Participá con tus puntos de viaje o código secreto.',
    prizeCategory: 'appliance',
    prizeName: 'Smart TV 55" 4K',
    allowedMethods: ['points', 'free', 'code', 'trip_holder', 'referral_mission'],
    pointsPerTicket: 100,
    freeTicketsPerUser: 1,
    tripHolderMinTrips: 1,
    tripHolderTicketsGranted: 2,
    secretCodes: [{ code: 'VERANO2026', ticketsGranted: 3 }],
    missionTitle: 'Compartí el flyer',
    missionInstructions: 'Subí a tus historias y enviá tu usuario de Instagram',
    missionTicketsGranted: 2,
    maxTicketsPerUser: 5,
    maxTotalTickets: 100,
    winnersCount: 2,
    startsAt: new Date(now.getTime() - 86400000),
    endsAt: new Date(now.getTime() + 86400000 * 7),
    status: 'active',
    totalTicketsIssued: 10,
    uniqueParticipantsCount: 3,
    lastTicketNumber: 10,
    winners: [],
    createdAt: now,
    createdBy: 'admin-1',
    ...overrides,
  };
}

describe('raffle-utils: travel points calculation', () => {
  it('calculates points from confirmed trips, paid bonus, spend share, manual bonuses, and raffle spends', () => {
    const summary = computePassengerPointsSummary(
      'pax-1',
      [
        {
          id: 'res-1',
          tripId: 'trip-bariloche',
          passengerIds: ['pax-1', 'pax-2'],
          status: 'Confirmado',
          paymentStatus: 'Pagado',
          finalPrice: 400000, // 200,000 per passenger -> 20 spend points
          paxCount: 2,
        },
        {
          id: 'res-2',
          tripId: 'trip-mendoza',
          passengerIds: ['pax-1'],
          status: 'Confirmado',
          paymentStatus: 'Parcial',
          finalPrice: 150000, // 15 spend points
          paxCount: 1,
        },
        {
          id: 'res-pending',
          tripId: 'trip-salta',
          passengerIds: ['pax-1'],
          status: 'Pendiente',
          paymentStatus: 'Pendiente',
          finalPrice: 300000,
          paxCount: 1,
        },
      ],
      [
        { passengerId: 'pax-1', type: 'admin_bonus', points: 75 },
        { passengerId: 'pax-1', type: 'raffle_spend', points: -200 },
      ],
      {
        welcomePoints: 50,
        pointsPerConfirmedTrip: 150,
        pointsPerPaidReservationBonus: 50,
        pointsPerSpentStep: 10000,
        pointsPerSpentUnit: 1,
      }
    );

    assert.equal(summary.confirmedTripsCount, 2);
    assert.equal(summary.paidReservationsCount, 1);
    assert.equal(summary.earnedFromTrips, 300);
    assert.equal(summary.earnedFromPaidBonus, 50);
    assert.equal(summary.earnedFromSpend, 35);
    assert.equal(summary.earnedManual, 75);
    assert.equal(summary.spentOnRaffles, 200);
    // 50 welcome + 300 trips + 50 paid + 35 spend + 75 manual = 510 total, minus 200 spent = 310
    assert.equal(summary.totalEarned, 510);
    assert.equal(summary.availablePoints, 310);
  });

  it('never drops available points below zero even if deductions exceed earnings', () => {
    const summary = computePassengerPointsSummary(
      'pax-2',
      [],
      [{ passengerId: 'pax-2', type: 'raffle_spend', points: -999 }],
      { welcomePoints: 50 }
    );
    assert.equal(summary.availablePoints, 0);
  });
});

describe('raffle-utils: eligibility across all participation methods', () => {
  const now = new Date('2026-12-17T12:00:00Z');
  const raffle = makeSampleRaffle();
  const pointsSummary = computePassengerPointsSummary(
    'pax-1',
    [
      {
        id: 'res-1',
        tripId: 'trip-1',
        passengerIds: ['pax-1'],
        status: 'Confirmado',
        paymentStatus: 'Pagado',
        finalPrice: 200000,
        paxCount: 1,
      },
    ],
    []
  ); // 50 + 150 + 50 + 20 = 270 pts

  it('enforces points balance and maxTicketsPerUser cleanly', () => {
    const ok = evaluateEntryMethodEligibility({
      raffle,
      method: 'points',
      quantity: 2,
      pointsSummary,
      userEntries: [],
      now,
    });
    assert.equal(ok.canUse, true);
    assert.equal(ok.maxTicketsNow, 2);

    const tooMany = evaluateEntryMethodEligibility({
      raffle,
      method: 'points',
      quantity: 3,
      pointsSummary,
      userEntries: [],
      now,
    });
    assert.equal(tooMany.canUse, false);
  });

  it('validates secret codes case-insensitively and blocks reuse', () => {
    const ok = evaluateEntryMethodEligibility({
      raffle,
      method: 'code',
      secretCodeInput: '  verano2026 ',
      pointsSummary,
      userEntries: [],
      now,
    });
    assert.equal(ok.canUse, true);
    assert.equal(ok.maxTicketsNow, 3);

    const bad = evaluateEntryMethodEligibility({
      raffle,
      method: 'code',
      secretCodeInput: 'INEXISTENTE',
      pointsSummary,
      userEntries: [],
      now,
    });
    assert.equal(bad.canUse, false);

    const existingEntry: RaffleEntry = {
      id: 'e1',
      raffleId: raffle.id,
      passengerId: 'pax-1',
      passengerName: 'Juan Perez',
      method: 'code',
      ticketsCount: 3,
      ticketNumbers: [11, 12, 13],
      pointsSpent: 0,
      codeUsed: 'VERANO2026',
      status: 'approved',
      createdAt: now,
    };

    const reuse = evaluateEntryMethodEligibility({
      raffle,
      method: 'code',
      secretCodeInput: 'VERANO2026',
      pointsSummary,
      userEntries: [existingEntry],
      now,
    });
    assert.equal(reuse.canUse, false);
  });

  it('blocks participation when raffle is upcoming or already drawn', () => {
    const upcoming = makeSampleRaffle({
      startsAt: new Date(now.getTime() + 86400000),
      endsAt: new Date(now.getTime() + 86400000 * 5),
    });
    assert.equal(getRaffleTimePhase(upcoming, now), 'upcoming');
    const res = evaluateEntryMethodEligibility({
      raffle: upcoming,
      method: 'free',
      pointsSummary,
      userEntries: [],
      now,
    });
    assert.equal(res.canUse, false);
  });
});

describe('raffle-utils: unique ticket allocation & verifiable draw', () => {
  it('allocates sequential unique ticket numbers and formats them cleanly', () => {
    const alloc = allocateTicketNumbers(41, 3);
    assert.deepEqual(alloc.ticketNumbers, [42, 43, 44]);
    assert.equal(alloc.nextLastNumber, 44);
    assert.equal(formatTicketNumber(42), '#0042');
    assert.equal(maskParticipantName('María Belén Gómez'), 'María G.');
    assert.equal(maskDni('34.892.115'), '•••115');
  });

  it('picks unique winners deterministically by seed with audit hashes and ignores pending/rejected entries', () => {
    const now = new Date('2026-12-17T18:00:00Z');
    const entries: RaffleEntry[] = [
      {
        id: 'e1',
        raffleId: 'r1',
        passengerId: 'p1',
        passengerName: 'Ana Torres',
        method: 'points',
        ticketsCount: 3,
        ticketNumbers: [1, 2, 3],
        pointsSpent: 300,
        status: 'approved',
        createdAt: now,
      },
      {
        id: 'e2',
        raffleId: 'r1',
        passengerId: 'p2',
        passengerName: 'Carlos Ruiz',
        method: 'free',
        ticketsCount: 1,
        ticketNumbers: [4],
        pointsSpent: 0,
        status: 'approved',
        createdAt: now,
      },
      {
        id: 'e3',
        raffleId: 'r1',
        passengerId: 'p3',
        passengerName: 'Lucía Pendiente',
        method: 'referral_mission',
        ticketsCount: 5,
        ticketNumbers: [5, 6, 7, 8, 9],
        pointsSpent: 0,
        status: 'pending',
        createdAt: now,
      },
    ];

    const run1 = pickRaffleWinners({
      raffleId: 'r1',
      prizeName: 'Viaje a Bariloche',
      entries,
      winnersCount: 2,
      seed: 'SEED-DEMO-2026',
      now,
    });

    const run2 = pickRaffleWinners({
      raffleId: 'r1',
      prizeName: 'Viaje a Bariloche',
      entries,
      winnersCount: 2,
      seed: 'SEED-DEMO-2026',
      now,
    });

    assert.equal(run1.winners.length, 2);
    assert.notEqual(run1.winners[0].passengerId, run1.winners[1].passengerId);
    assert.ok(!run1.winners.some((w) => w.passengerId === 'p3')); // pending excluded
    assert.equal(run1.verificationCode, run2.verificationCode);
    assert.equal(run1.winners[0].ticketNumber, run2.winners[0].ticketNumber);
    assert.ok(computeAuditFingerprint('test').startsWith('YTL-'));
  });
});

describe('raffle-utils: 7 new participation methods & bolillero sampling', () => {
  const now = new Date('2026-12-17T12:00:00Z');
  const richRaffle = makeSampleRaffle({
    allowedMethods: [
      'paid_reservation',
      'min_spend',
      'loyalty_tier',
      'trivia_question',
      'birthday_month',
      'invite_friend',
      'custom_method',
    ],
    paidReservationMinCount: 1,
    paidReservationTicketsGranted: 2,
    minSpendAmount: 180000,
    minSpendTicketsGranted: 3,
    requiredLoyaltyTier: 'viajero',
    loyaltyTierTicketsGranted: 4,
    triviaQuestion: '¿En qué provincia está Bariloche?',
    triviaAcceptedAnswers: ['Río Negro', 'Rio Negro'],
    triviaTicketsGranted: 2,
    birthdayTicketsGranted: 3,
    inviteFriendTicketsGranted: 2,
    inviteFriendMaxPerUser: 2,
    customMethodTitle: 'Reseña en Google',
    customMethodTicketsGranted: 2,
    maxTicketsPerUser: 20,
  });

  const twoTripSummary = computePassengerPointsSummary(
    'pax-vip',
    [
      {
        id: 'r1',
        tripId: 't1',
        passengerIds: ['pax-vip'],
        status: 'Confirmado',
        paymentStatus: 'Pagado',
        finalPrice: 120000,
        paxCount: 1,
      },
      {
        id: 'r2',
        tripId: 't2',
        passengerIds: ['pax-vip'],
        status: 'Confirmado',
        paymentStatus: 'Parcial',
        finalPrice: 90000,
        paxCount: 1,
      },
    ],
    []
  );

  it('validates paid_reservation, min_spend, and loyalty_tier automatically', () => {
    const paid = evaluateEntryMethodEligibility({
      raffle: richRaffle,
      method: 'paid_reservation',
      pointsSummary: twoTripSummary,
      userEntries: [],
      now,
    });
    assert.equal(paid.canUse, true);
    assert.equal(paid.maxTicketsNow, 2);

    const spend = evaluateEntryMethodEligibility({
      raffle: richRaffle,
      method: 'min_spend',
      pointsSummary: twoTripSummary,
      userEntries: [],
      now,
    });
    assert.equal(spend.canUse, true);
    assert.equal(spend.maxTicketsNow, 3);

    const tier = evaluateEntryMethodEligibility({
      raffle: richRaffle,
      method: 'loyalty_tier',
      pointsSummary: twoTripSummary,
      userEntries: [],
      now,
    });
    assert.equal(tier.canUse, true);
    assert.equal(tier.maxTicketsNow, 4);

    const vipOnly = evaluateEntryMethodEligibility({
      raffle: makeSampleRaffle({ ...richRaffle, requiredLoyaltyTier: 'embajador' }),
      method: 'loyalty_tier',
      pointsSummary: twoTripSummary,
      userEntries: [],
      now,
    });
    assert.equal(vipOnly.canUse, false);
  });

  it('validates trivia answers accent/case-insensitively and checks birthday month', () => {
    assert.equal(validateTriviaAnswer(['Río Negro'], '  rio   negro! '), true);
    assert.equal(validateTriviaAnswer(['Río Negro'], 'Córdoba'), false);

    const okTrivia = evaluateEntryMethodEligibility({
      raffle: richRaffle,
      method: 'trivia_question',
      triviaAnswerInput: 'RIO NEGRO',
      pointsSummary: twoTripSummary,
      userEntries: [],
      now,
    });
    assert.equal(okTrivia.canUse, true);
    assert.equal(okTrivia.maxTicketsNow, 2);

    const wrongTrivia = evaluateEntryMethodEligibility({
      raffle: richRaffle,
      method: 'trivia_question',
      triviaAnswerInput: 'Mendoza',
      pointsSummary: twoTripSummary,
      userEntries: [],
      now,
    });
    assert.equal(wrongTrivia.canUse, false);

    assert.equal(isBirthdayInCurrentMonth('1995-12-04T00:00:00Z', now), true);
    assert.equal(isBirthdayInCurrentMonth('1995-07-04T00:00:00Z', now), false);

    const bdayOk = evaluateEntryMethodEligibility({
      raffle: richRaffle,
      method: 'birthday_month',
      passengerDob: '1994-12-10T12:00:00Z',
      pointsSummary: twoTripSummary,
      userEntries: [],
      now,
    });
    assert.equal(bdayOk.canUse, true);
    assert.equal(bdayOk.maxTicketsNow, 3);

    const bdayWrongMonth = evaluateEntryMethodEligibility({
      raffle: richRaffle,
      method: 'birthday_month',
      passengerDob: '1994-03-10T12:00:00Z',
      pointsSummary: twoTripSummary,
      userEntries: [],
      now,
    });
    assert.equal(bdayWrongMonth.canUse, false);
  });

  it('routes invite_friend, referral_mission, and custom_method to admin approval and enforces invite limits', () => {
    assert.equal(requiresAdminApproval('invite_friend'), true);
    assert.equal(requiresAdminApproval('referral_mission'), true);
    assert.equal(requiresAdminApproval('custom_method'), true);
    assert.equal(requiresAdminApproval('trivia_question'), false);
    assert.equal(requiresAdminApproval('paid_reservation'), false);

    const invite1: RaffleEntry = {
      id: 'inv-1',
      raffleId: richRaffle.id,
      passengerId: 'pax-vip',
      passengerName: 'Ana',
      method: 'invite_friend',
      ticketsCount: 2,
      ticketNumbers: [],
      pointsSpent: 0,
      status: 'pending',
      createdAt: now,
    };
    const invite2: RaffleEntry = { ...invite1, id: 'inv-2', status: 'approved', ticketNumbers: [20, 21] };

    const canInviteSecond = evaluateEntryMethodEligibility({
      raffle: richRaffle,
      method: 'invite_friend',
      pointsSummary: twoTripSummary,
      userEntries: [invite1],
      now,
    });
    assert.equal(canInviteSecond.canUse, true);

    const blockedThird = evaluateEntryMethodEligibility({
      raffle: richRaffle,
      method: 'invite_friend',
      pointsSummary: twoTripSummary,
      userEntries: [invite1, invite2],
      now,
    });
    assert.equal(blockedThird.canUse, false);
  });

  it('guarantees the winning ticket number is always present inside sampled bolillero balls', () => {
    const bigPool = Array.from({ length: 120 }, (_, i) => ({
      ticketNumber: i + 1,
      entryId: `e-${i}`,
      passengerId: `p-${i}`,
      passengerName: `Viajero ${i + 1}`,
    }));
    const visual = buildBolilleroVisualBalls(bigPool, 36, 97);
    assert.equal(visual.length, 36);
    assert.ok(visual.some((b) => b.ticketNumber === 97));

    const demo = buildDemoBolilleroPool();
    assert.ok(demo.length >= 24);
  });
});

describe('raffle-utils: 3-mode tombola (numbers, assigned_number, names_only)', () => {
  it('parses assigned number-to-name lines cleanly and auto-numbers plain names', () => {
    const slots = parseAssignedSlotsText(
      '7 - María López\n#0012: Juan Pérez\nAna Gómez\n3, Carlos Ruiz'
    );
    assert.deepEqual(slots, [
      { ticketNumber: 3, participantName: 'Carlos Ruiz' },
      { ticketNumber: 7, participantName: 'María López' },
      { ticketNumber: 12, participantName: 'Juan Pérez' },
      { ticketNumber: 13, participantName: 'Ana Gómez' },
    ]);
  });

  it('parses participant names with optional weights and builds names_only pool respecting exclusions', () => {
    const participants = parseParticipantNamesText('Lucía Fernández x3\nMartín Gómez, Sofía Morales *2');
    assert.equal(participants.length, 3);
    assert.equal(participants[0].weight, 3);
    assert.equal(participants[1].weight, 1);
    assert.equal(participants[2].weight, 2);

    const poolAll = buildFreeTombolaPool({
      mode: 'names_only',
      totalNumbers: 50,
      assignedSlots: [],
      participants,
      excludedKeys: new Set(),
    });
    assert.equal(poolAll.length, 6);

    const poolWithoutLucia = buildFreeTombolaPool({
      mode: 'names_only',
      totalNumbers: 50,
      assignedSlots: [],
      participants,
      excludedKeys: new Set(['name:lucia fernandez']),
    });
    assert.equal(poolWithoutLucia.length, 3);
    assert.ok(poolWithoutLucia.every((item) => item.passengerName !== 'Lucía Fernández'));
  });

  it('builds assigned_number pool excluding already drawn slots and generates clean monograms', () => {
    const slots = [
      { ticketNumber: 5, participantName: 'Elena Sosa' },
      { ticketNumber: 10, participantName: 'Pedro Díaz' },
    ];
    const pool = buildFreeTombolaPool({
      mode: 'assigned_number',
      totalNumbers: 50,
      assignedSlots: slots,
      participants: [],
      excludedKeys: new Set(['num:5']),
    });
    assert.equal(pool.length, 1);
    assert.equal(pool[0].ticketNumber, 10);
    assert.equal(pool[0].passengerName, 'Pedro Díaz');

    assert.equal(getInitialsMonogram('María López'), 'ML');
    assert.equal(getInitialsMonogram('Valentina'), 'VA');
  });
});


