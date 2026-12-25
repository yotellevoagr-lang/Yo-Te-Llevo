import test from "node:test";
import assert from "node:assert/strict";
import {
  generateCoordinatorToken,
  createInitialCoordinatorRounds,
  isCoordinatorLinkValid,
  computeRoundStats,
  buildCoordinatorPassengersSnapshot,
  matchCoordinatorQr,
} from "./coordinator-checkin-utils";
import { buildTicketQrPayload } from "./ticket-checkin-utils";
import type { Tour, Reservation, Passenger, BoardingPoint } from "./types";

test("generateCoordinatorToken produces URL-safe 32-char tokens", () => {
  const t1 = generateCoordinatorToken();
  const t2 = generateCoordinatorToken();
  assert.equal(t1.length, 32);
  assert.match(t1, /^[A-Za-z0-9]+$/);
  assert.notEqual(t1, t2);
});

test("isCoordinatorLinkValid enforces active flag and expiration timestamp", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  assert.equal(isCoordinatorLinkValid(null, now).reason, "not_found");
  assert.equal(
    isCoordinatorLinkValid({ active: false, expiresAt: "2026-12-25T23:59:59Z" }, now).reason,
    "revoked"
  );
  assert.equal(
    isCoordinatorLinkValid({ active: true, expiresAt: "2026-12-21T23:59:59Z" }, now).reason,
    "expired"
  );
  assert.equal(
    isCoordinatorLinkValid({ active: true, expiresAt: "2026-12-25T23:59:59Z" }, now).valid,
    true
  );
});

test("buildCoordinatorPassengersSnapshot strips pricing/balance and supports Ida/Vuelta multi-round stats + QR matching", () => {
  const tour: Tour = {
    id: "trip-1",
    destination: "Bariloche",
    date: new Date("2027-01-10T10:00:00Z"),
    price: 250000,
  };
  const passengers: Passenger[] = [
    {
      id: "p1",
      fullName: "Ana Pérez",
      dni: "30111222",
      nationality: "Argentina",
      tierId: "adult",
      phone: "3415550001",
      dietaryOrMedicalNotes: "Celíaca",
      emergencyContactName: "Carlos Pérez",
      emergencyContactPhone: "3415559999",
    },
    {
      id: "p2",
      fullName: "Luis Gómez",
      dni: "32444555",
      nationality: "Argentina",
      tierId: "adult",
    },
  ];
  const reservations: Reservation[] = [
    {
      id: "res-1",
      tripId: "trip-1",
      passenger: "Ana Pérez",
      passengerIds: ["p1", "p2"],
      paxCount: 2,
      assignedSeats: [
        { seatId: "1", unit: 1 },
        { seatId: "2", unit: 1 },
      ],
      assignedCabins: [],
      status: "Confirmado",
      paymentStatus: "Parcial",
      sellerId: "s1",
      finalPrice: 500000,
      boardingPointId: "bp1",
    },
  ];
  const boardingPoints: BoardingPoint[] = [{ id: "bp1", name: "Terminal Rosario" }];

  const snapshot = buildCoordinatorPassengersSnapshot({
    tour,
    reservations,
    passengers,
    boardingPoints,
  });

  assert.equal(snapshot.length, 2);
  assert.equal("balance" in (snapshot[0] as any), false);
  assert.equal("finalPrice" in (snapshot[0] as any), false);
  assert.equal(snapshot[0].dietaryOrMedicalNotes, "Celíaca");

  const rounds = createInitialCoordinatorRounds("2026-12-22T12:00:00Z");
  assert.equal(rounds.length, 2);
  assert.equal(rounds[0].type, "ida");
  assert.equal(rounds[1].type, "vuelta");

  rounds[0].checkins[snapshot[0].key] = {
    status: "boarded",
    checkedInAt: "2027-01-10T09:30:00Z",
    method: "qr",
  };
  const stats = computeRoundStats(snapshot, rounds[0]);
  assert.deepEqual(stats, { total: 2, boarded: 1, absent: 0, pending: 1, percent: 50 });

  const qr = buildTicketQrPayload("res-1", "p1", "trip-1");
  const match = matchCoordinatorQr(qr, snapshot, "trip-1");
  assert.equal(match.matched, true);
  assert.equal(match.item?.passengerId, "p1");

  const wrongTripQr = buildTicketQrPayload("res-1", "p1", "trip-999");
  const wrongMatch = matchCoordinatorQr(wrongTripQr, snapshot, "trip-1");
  assert.equal(wrongMatch.matched, false);
  assert.equal(wrongMatch.reason, "wrong_trip");
});
