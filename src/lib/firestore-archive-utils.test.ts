import test from "node:test";
import assert from "node:assert/strict";
import {
  isTourHistorical,
  partitionToursByArchive,
  partitionReservationsByTourArchive,
  paginateItems,
} from "./firestore-archive-utils";
import type { Tour, Reservation } from "./types";

const NOW = new Date("2026-12-22T12:00:00.000Z");

const makeTour = (id: string, isoDate: string, isArchived?: boolean): Tour => ({
  id,
  destination: `Destino ${id}`,
  date: new Date(isoDate),
  price: 100000,
  isArchived,
});

const makeRes = (id: string, tripId: string): Reservation => ({
  id,
  tripId,
  passenger: `Pasajero ${id}`,
  passengerIds: [`p-${id}`],
  paxCount: 1,
  assignedSeats: [],
  assignedCabins: [],
  status: "Confirmado",
  paymentStatus: "Pagado",
  sellerId: "unassigned",
  finalPrice: 100000,
});

test("isTourHistorical separates > 180 days old or manually archived tours from active/recent tours", () => {
  assert.equal(isTourHistorical(makeTour("future", "2027-02-10T00:00:00Z"), NOW), false);
  assert.equal(isTourHistorical(makeTour("recent", "2026-09-01T00:00:00Z"), NOW), false);
  assert.equal(isTourHistorical(makeTour("old", "2026-04-01T00:00:00Z"), NOW), true);
  assert.equal(isTourHistorical(makeTour("manual", "2027-01-15T00:00:00Z", true), NOW), true);
});

test("partitionToursByArchive and partitionReservationsByTourArchive group records consistently", () => {
  const tours = [
    makeTour("t-future", "2027-01-15T00:00:00Z"),
    makeTour("t-recent", "2026-10-01T00:00:00Z"),
    makeTour("t-old", "2025-11-10T00:00:00Z"),
  ];
  const { activeTours, historicalTours } = partitionToursByArchive(tours, NOW);
  assert.deepEqual(activeTours.map((t) => t.id), ["t-future", "t-recent"]);
  assert.deepEqual(historicalTours.map((t) => t.id), ["t-old"]);

  const reservations = [
    makeRes("r1", "t-future"),
    makeRes("r2", "t-old"),
    makeRes("r3", "t-recent"),
  ];
  const { activeReservations, historicalReservations } =
    partitionReservationsByTourArchive(reservations, tours, NOW);
  assert.deepEqual(activeReservations.map((r) => r.id), ["r1", "r3"]);
  assert.deepEqual(historicalReservations.map((r) => r.id), ["r2"]);
});

test("paginateItems clamps out-of-bounds pages and slices cleanly", () => {
  const data = Array.from({ length: 25 }, (_, i) => i + 1);
  const p1 = paginateItems(data, 1, 10);
  assert.equal(p1.items.length, 10);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.hasPrev, false);
  assert.equal(p1.hasNext, true);

  const p3 = paginateItems(data, 99, 10);
  assert.equal(p3.page, 3);
  assert.deepEqual(p3.items, [21, 22, 23, 24, 25]);
  assert.equal(p3.hasPrev, true);
  assert.equal(p3.hasNext, false);

  const empty = paginateItems([], 2, 10);
  assert.equal(empty.page, 1);
  assert.equal(empty.totalPages, 1);
  assert.deepEqual(empty.items, []);
});
