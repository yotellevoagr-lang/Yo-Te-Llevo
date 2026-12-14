import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTicketQrPayload,
  parseTicketQrPayload,
  buildManifestRows,
  groupManifestByBoardingPoint,
  computeTripBoardingStats,
  matchScannedQrToManifestRow,
} from './ticket-checkin-utils';
import type { Tour, Reservation, Passenger, BoardingPoint } from './types';

const sampleTour: Tour = {
  id: 'tour-mdz',
  destination: 'Mendoza',
  origin: 'San Lorenzo',
  date: new Date(2026, 5, 20, 8, 0, 0),
  price: 280000,
  currency: 'ARS',
  isPublic: true,
  coordinator: 'Martín Pérez',
  coordinatorPhone: '3476554433',
};

const sampleBoardingPoints: BoardingPoint[] = [
  { id: 'bp-sl', name: 'Terminal San Lorenzo' },
  { id: 'bp-ros', name: 'Rosario Centro' },
];

const samplePassengers: Passenger[] = [
  {
    id: 'p1',
    fullName: 'Ana López',
    dni: '35111222',
    dob: new Date(1990, 4, 15),
    phone: '3476111222',
    nationality: 'Argentina',
    tierId: 'adult',
    boardingPointId: 'bp-sl',
  },
  {
    id: 'p2',
    fullName: 'Mateo López',
    dni: '52111222',
    dob: new Date(2014, 7, 10), // minor (<18)
    phone: '',
    nationality: 'Argentina',
    tierId: 'child',
    boardingPointId: 'bp-sl',
  },
  {
    id: 'p3',
    fullName: 'Carlos Ruiz',
    dni: '28999888',
    dob: new Date(1981, 1, 20),
    phone: '3415556677',
    nationality: 'Argentina',
    tierId: 'adult',
    boardingPointId: 'bp-ros',
  },
];

const sampleReservations: Reservation[] = [
  {
    id: 'res-a',
    tripId: 'tour-mdz',
    passenger: 'Ana López',
    passengerIds: ['p1', 'p2'],
    paxCount: 2,
    assignedSeats: [
      { seatId: '12', unit: 1 },
      { seatId: '13', unit: 1 },
    ],
    assignedCabins: [],
    status: 'Confirmado',
    paymentStatus: 'Pagado',
    sellerId: 's1',
    finalPrice: 560000,
    boardingPointId: 'bp-sl',
    insuredPassengerIds: ['p1', 'p2'],
    boardingCheckins: {
      p1: { status: 'boarded', checkedInAt: '2026-06-20T07:45:00.000Z', method: 'qr' },
    },
  },
  {
    id: 'res-b',
    tripId: 'tour-mdz',
    passenger: 'Carlos Ruiz',
    passengerIds: ['p3'],
    paxCount: 1,
    assignedSeats: [{ seatId: '24', unit: 1 }],
    assignedCabins: [],
    status: 'Confirmado',
    paymentStatus: 'Parcial',
    sellerId: 's1',
    finalPrice: 280000,
    installments: {
      count: 2,
      details: [
        { amount: 140000, isPaid: true },
        { amount: 140000, isPaid: false },
      ],
    },
    boardingPointId: 'bp-ros',
  },
];

describe('ticket-checkin-utils', () => {
  it('encodes and parses v2 QR payloads and remains compatible with legacy v1 QR format', () => {
    const v2 = buildTicketQrPayload('res-a', 'p1', 'tour-mdz');
    const parsedV2 = parseTicketQrPayload(v2);
    assert.equal(parsedV2.reservationId, 'res-a');
    assert.equal(parsedV2.passengerId, 'p1');
    assert.equal(parsedV2.tripId, 'tour-mdz');

    const legacyV1 = JSON.stringify({ tId: 'res-a', pId: 'p1' });
    const parsedV1 = parseTicketQrPayload(legacyV1);
    assert.equal(parsedV1.reservationId, 'res-a');
    assert.equal(parsedV1.passengerId, 'p1');
  });

  it('builds complete CNRT manifest rows, detects minors, groups by boarding point, and calculates stats', () => {
    const rows = buildManifestRows({
      tour: sampleTour,
      reservations: sampleReservations,
      passengers: samplePassengers,
      boardingPoints: sampleBoardingPoints,
      referenceDate: new Date(2026, 5, 20),
    });

    assert.equal(rows.length, 3);
    const minorRow = rows.find((r) => r.passengerId === 'p2');
    assert.ok(minorRow);
    assert.equal(minorRow.isMinor, true);
    assert.equal(minorRow.seatLabel, '13');

    const groups = groupManifestByBoardingPoint(rows);
    assert.equal(groups.length, 2);
    assert.equal(groups[0].boardingPointName, 'Rosario Centro');
    assert.equal(groups[1].boardingPointName, 'Terminal San Lorenzo');
    assert.equal(groups[1].boarded, 1);
    assert.equal(groups[1].pending, 1);

    const stats = computeTripBoardingStats(rows);
    assert.equal(stats.total, 3);
    assert.equal(stats.boarded, 1);
    assert.equal(stats.pending, 2);
    assert.equal(stats.minors, 1);
    assert.equal(stats.unpaidReservations, 1);
    assert.equal(stats.percentBoarded, 33);
  });

  it('matches scanned QR codes to exact passenger + group, flags wrong trip, and supports DNI lookup', () => {
    const rows = buildManifestRows({
      tour: sampleTour,
      reservations: sampleReservations,
      passengers: samplePassengers,
      boardingPoints: sampleBoardingPoints,
      referenceDate: new Date(2026, 5, 20),
    });

    const validScan = matchScannedQrToManifestRow(
      buildTicketQrPayload('res-a', 'p1', 'tour-mdz'),
      rows,
      'tour-mdz'
    );
    assert.equal(validScan.matched, true);
    assert.equal(validScan.primaryRow?.passengerId, 'p1');
    assert.equal(validScan.groupRows.length, 2);

    const wrongTrip = matchScannedQrToManifestRow(
      buildTicketQrPayload('res-a', 'p1', 'tour-other'),
      rows,
      'tour-mdz'
    );
    assert.equal(wrongTrip.matched, false);
    assert.equal(wrongTrip.reason, 'wrong_trip');

    const byDni = matchScannedQrToManifestRow('28.999.888', rows, 'tour-mdz');
    assert.equal(byDni.matched, true);
    assert.equal(byDni.primaryRow?.passengerId, 'p3');
  });
});
