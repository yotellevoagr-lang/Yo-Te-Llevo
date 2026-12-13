import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAgeFromDob,
  computeReservationFinancialSummary,
  distributeInstallmentsEvenly,
  formatMoney,
  formatReservationDate,
  formatShortDate,
  getSeatPreferenceMeta,
  parseFirestoreDate,
  resolvePassengerReservationInfo,
} from './reservation-utils';
import type { BoardingPoint, Passenger, Reservation, Tour } from './types';

const sampleTour: Tour = {
  id: 'tour-1',
  destination: 'Bariloche',
  date: new Date('2026-07-15T10:00:00Z'),
  price: 150000,
  currency: 'ARS',
  category: 'nacional',
  pricingTiers: [
    { id: 'tier-adult', name: 'Adulto', price: 150000 },
    { id: 'tier-child', name: 'Menor', price: 95000 },
  ],
  transportUnits: [
    { id: 1, category: 'vehicles', type: 'bus_mix_60', count: 1 },
    { id: 2, category: 'vehicles', type: 'bus_cama_40', count: 1 },
  ],
};

const sampleBoardingPoints: BoardingPoint[] = [
  { id: 'bp-1', name: 'Terminal Retiro' },
  { id: 'bp-2', name: 'Liniers' },
];

const samplePassengers: Passenger[] = [
  {
    id: 'p-1',
    fullName: 'Lucía Fernández',
    dni: '34567890',
    dob: new Date('1990-04-10T12:00:00Z'),
    phone: '11-5555-1234',
    family: 'Familia Fernández',
    nationality: 'Argentina',
    tierId: 'tier-adult',
    boardingPointId: 'bp-1',
  },
  {
    id: 'p-2',
    fullName: 'Mateo Fernández',
    dni: '48123456',
    dob: new Date('2016-09-20T12:00:00Z'),
    nationality: 'Argentina',
    tierId: 'tier-child',
  },
];

const sampleReservation: Reservation = {
  id: 'res-1',
  tripId: 'tour-1',
  passenger: 'Lucía Fernández',
  passengerIds: ['p-1', 'p-2'],
  passengerSeatTypes: {
    'p-1': 'cama',
    'p-2': 'panoramica',
  },
  insuredPassengerIds: ['p-1'],
  releasedPassengerIds: ['p-2'],
  paxCount: 2,
  assignedSeats: [
    { seatId: '14', unit: 1 },
    { seatId: '3', unit: 2 },
  ],
  assignedCabins: [],
  status: 'Confirmado',
  paymentStatus: 'Parcial',
  sellerId: 'seller-1',
  finalPrice: 245000,
  boardingPointId: 'bp-2',
  installments: {
    count: 3,
    details: [
      { amount: 100000, isPaid: true, paymentMethod: 'Transferencia', paidAt: new Date('2026-05-01T12:00:00Z') },
      { amount: 72500, isPaid: false },
      { amount: 72500, isPaid: false },
    ],
  },
};

test('parseFirestoreDate handles Date, Timestamp.toDate, seconds object, ISO string, and null', () => {
  const fromDate = parseFirestoreDate(new Date('2026-05-10T00:00:00Z'));
  assert.ok(fromDate instanceof Date);
  assert.equal(fromDate?.getUTCFullYear(), 2026);

  const fromToDate = parseFirestoreDate({ toDate: () => new Date('2025-01-15T12:00:00Z') });
  assert.equal(fromToDate?.getUTCFullYear(), 2025);

  const fromSeconds = parseFirestoreDate({ seconds: 1700000000 });
  assert.ok(fromSeconds instanceof Date);

  assert.equal(parseFirestoreDate('invalid-date'), null);
  assert.equal(parseFirestoreDate(null), null);
});

test('calculateAgeFromDob computes exact age accounting for birthday month/day', () => {
  const ref = new Date('2026-06-01T12:00:00Z');
  assert.equal(calculateAgeFromDob(new Date('1990-04-10T12:00:00Z'), ref), 36);
  assert.equal(calculateAgeFromDob(new Date('2016-09-20T12:00:00Z'), ref), 9);
  assert.equal(calculateAgeFromDob(undefined, ref), null);
});

test('resolvePassengerReservationInfo maps every passenger field with boarding fallback and multi-unit seat label', () => {
  const p1 = resolvePassengerReservationInfo(
    samplePassengers[0],
    0,
    sampleReservation,
    sampleTour,
    sampleBoardingPoints
  );
  assert.equal(p1.isPrincipal, true);
  assert.equal(p1.tierName, 'Adulto');
  assert.equal(p1.individualPrice, 150000);
  assert.equal(p1.seatPreference, 'cama');
  assert.equal(p1.seatPreferenceMeta.label, 'Butaca Cama');
  assert.equal(p1.resolvedBoardingPointName, 'Terminal Retiro');
  assert.equal(p1.boardingSource, 'passenger');
  assert.equal(p1.assignedLocationLabel, 'U1 · Butaca 14');
  assert.equal(p1.isInsured, true);
  assert.equal(p1.isReleased, false);

  const p2 = resolvePassengerReservationInfo(
    samplePassengers[1],
    1,
    sampleReservation,
    sampleTour,
    sampleBoardingPoints
  );
  assert.equal(p2.isPrincipal, false);
  assert.equal(p2.tierName, 'Menor');
  assert.equal(p2.individualPrice, 95000);
  assert.equal(p2.seatPreference, 'panoramica');
  assert.equal(p2.resolvedBoardingPointName, 'Liniers');
  assert.equal(p2.boardingSource, 'reservation');
  assert.equal(p2.assignedLocationLabel, 'U2 · Butaca 3');
  assert.equal(p2.isInsured, false);
  assert.equal(p2.isReleased, true);
});

test('computeReservationFinancialSummary computes price, paid, balance, status and progress', () => {
  const summary = computeReservationFinancialSummary(
    sampleReservation,
    samplePassengers,
    sampleTour
  );
  assert.equal(summary.calculatedPrice, 245000);
  assert.equal(summary.paidAmount, 100000);
  assert.equal(summary.balance, 145000);
  assert.equal(summary.paymentStatus, 'Parcial');
  assert.equal(summary.statusTone, 'partial');
  assert.equal(summary.paymentProgressPct, 41);
  assert.equal(summary.paidInstallmentsCount, 1);
  assert.equal(summary.totalInstallmentsCount, 3);
  assert.equal(summary.assignedLocationsCount, 2);
});

test('distributeInstallmentsEvenly preserves paid installments and splits unpaid remainder cleanly', () => {
  const result = distributeInstallmentsEvenly(245000, 3, [
    { amount: 100000, isPaid: true, paymentMethod: 'Efectivo' },
    { amount: 0, isPaid: false },
    { amount: 0, isPaid: false },
  ]);
  assert.equal(result.length, 3);
  assert.equal(result[0].amount, 100000);
  assert.equal(result[0].isPaid, true);
  assert.equal(result[1].amount, 72500);
  assert.equal(result[2].amount, 72500);

  const oddResult = distributeInstallmentsEvenly(100, 3, []);
  assert.deepEqual(
    oddResult.map((r) => r.amount),
    [34, 33, 33]
  );
});

test('format helpers and seat preference metadata handle defaults gracefully', () => {
  assert.equal(getSeatPreferenceMeta(undefined).hasPreference, false);
  assert.equal(getSeatPreferenceMeta('cafetera').hexColor, '#D97706');
  assert.equal(formatReservationDate(null), '—');
  assert.equal(formatShortDate(null), '');
  assert.match(formatMoney(150000, 'ARS'), /^\$150[.,]000$/);
  assert.match(formatMoney(500, 'USD'), /^USD 500$/);
});
