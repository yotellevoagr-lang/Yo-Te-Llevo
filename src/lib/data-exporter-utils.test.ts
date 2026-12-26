import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTripExportDataset,
  filterToursByScope,
  formatRowsAsCsv,
  formatRowsAsTsv,
  formatTripForWhatsApp,
  naturalSeatCompare,
  sanitizeExcelSheetName,
  EXPORT_PRESETS,
} from "./data-exporter-utils";
import type { BoardingPoint, Passenger, Pension, Reservation, RoomType, Seller, Tour } from "./types";

const sampleTour: Tour = {
  id: "tour-1",
  destination: "Bariloche Clásico",
  date: new Date("2026-07-15T10:00:00Z"),
  price: 250000,
  currency: "ARS",
  category: "nacional",
  departureTime: "21:30",
};

const pastTour: Tour = {
  id: "tour-past",
  destination: "Mar del Plata Verano",
  date: new Date("2025-01-10T10:00:00Z"),
  price: 120000,
  currency: "ARS",
  category: "miniturismo",
};

const boardingPoints: BoardingPoint[] = [
  { id: "bp-b", name: "Terminal Retiro" },
  { id: "bp-a", name: "Avellaneda Centro" },
];

const pensions: Pension[] = [{ id: "pen-1", name: "Media Pensión", description: "Desayuno y cena" }];
const roomTypes: RoomType[] = [{ id: "rt-1", name: "Doble Matrimonial" }];
const sellers: Seller[] = [
  { id: "sel-1", name: "Camila Ventas", dni: "30111222", phone: "1155550000", useFixedCommission: false },
];

const passengers: Passenger[] = [
  {
    id: "p1",
    fullName: "Gómez, María",
    dni: "12345678",
    dob: new Date("1958-04-10T00:00:00Z"),
    phone: "1144445555",
    email: "maria@example.com",
    nationality: "Argentina",
    province: "Buenos Aires",
    tierId: "adulto",
    boardingPointId: "bp-b",
    isRetired: true,
    family: "Familia Gómez",
    dietaryOrMedicalNotes: "Celíaca",
    emergencyContactName: "Juan Gómez",
    emergencyContactPhone: "1133332222",
  },
  {
    id: "p2",
    fullName: "Gómez, Carlos",
    dni: "12345679",
    dob: new Date("1956-08-20T00:00:00Z"),
    phone: "1144445556",
    nationality: "Argentina",
    province: "Buenos Aires",
    tierId: "adulto",
    boardingPointId: "bp-b",
    isRetired: false,
    family: "Familia Gómez",
  },
  {
    id: "p3",
    fullName: "Álvarez, Lucía",
    dni: "38999000",
    dob: new Date("1995-02-05T00:00:00Z"),
    phone: "1177778888",
    nationality: "Argentina",
    province: "Córdoba",
    tierId: "adulto",
    boardingPointId: "bp-a",
    isRetired: false,
  },
];

const reservations: Reservation[] = [
  {
    id: "res-1",
    tripId: "tour-1",
    passenger: "Gómez, María",
    passengerIds: ["p1", "p2"],
    insuredPassengerIds: ["p1"],
    paxCount: 2,
    assignedSeats: [
      { seatId: "12", unit: 1 },
      { seatId: "13", unit: 1 },
    ],
    assignedCabins: [],
    status: "Confirmado",
    paymentStatus: "Parcial",
    sellerId: "sel-1",
    pensionId: "pen-1",
    roomTypeId: "rt-1",
    finalPrice: 500000,
    installments: {
      count: 2,
      details: [
        { amount: 200000, isPaid: true },
        { amount: 300000, isPaid: false },
      ],
    },
  },
  {
    id: "res-2",
    tripId: "tour-1",
    passenger: "Álvarez, Lucía",
    passengerIds: ["p3"],
    insuredPassengerIds: ["p3"],
    paxCount: 1,
    assignedSeats: [{ seatId: "2", unit: 1 }],
    assignedCabins: [],
    status: "Confirmado",
    paymentStatus: "Pagado",
    sellerId: "sel-1",
    finalPrice: 250000,
    installments: {
      count: 1,
      details: [{ amount: 250000, isPaid: true }],
    },
  },
];

test("assigns individual seats per passenger and avoids double-counting family reservation financials", () => {
  const dataset = buildTripExportDataset({
    tour: sampleTour,
    reservations,
    passengers,
    boardingPoints,
    pensions,
    roomTypes,
    sellers,
    options: { sortMode: "seat_asc" },
    referenceDate: new Date("2026-07-15T00:00:00Z"),
  });

  assert.equal(dataset.rows.length, 3);
  // Natural seat order: 2, 12, 13
  assert.deepEqual(
    dataset.rows.map((r) => r.assignedSeat),
    ["2", "12", "13"]
  );

  // Financial totals must NOT double count the 500,000 reservation for Gómez family
  assert.equal(dataset.summary.totalExpected, 750000);
  assert.equal(dataset.summary.totalPaid, 450000);
  assert.equal(dataset.summary.totalPending, 300000);
  assert.equal(dataset.summary.retiredCount, 1);
  assert.equal(dataset.summary.insuredCount, 2);
  assert.equal(dataset.summary.medicalAlertsCount, 1);

  const companionRow = dataset.rows.find((r) => r.passengerId === "p2");
  assert.equal(companionRow?.totalPrice, "— (Grupo)");
  assert.equal(companionRow?.totalPriceNum, 0);
});

test("filters by retired, insured, payment status, custom boarding order, and masks contacts when requested", () => {
  const retiredOnly = buildTripExportDataset({
    tour: sampleTour,
    reservations,
    passengers,
    boardingPoints,
    options: { showRetiredOnly: true, maskContacts: true },
  });
  assert.equal(retiredOnly.rows.length, 1);
  assert.equal(retiredOnly.rows[0].passengerId, "p1");
  assert.equal(retiredOnly.rows[0].phone, "***-5555");
  assert.equal(retiredOnly.rows[0].email, "ma***@example.com");

  const customOrdered = buildTripExportDataset({
    tour: sampleTour,
    reservations,
    passengers,
    boardingPoints,
    options: {
      sortMode: "boarding_custom",
      customBoardingOrderIds: ["bp-b", "bp-a"],
      groupBy: "boardingPoint",
    },
  });
  assert.deepEqual(
    customOrdered.groups.map((g) => g.groupLabel),
    ["Terminal Retiro", "Avellaneda Centro"]
  );
  assert.equal(customOrdered.groups[0].passengerCount, 2);
  assert.equal(customOrdered.groups[1].passengerCount, 1);

  const pendingOnly = buildTripExportDataset({
    tour: sampleTour,
    reservations,
    passengers,
    boardingPoints,
    options: { paymentFilter: "pending" },
  });
  assert.equal(pendingOnly.rows.length, 2);
});

test("filterToursByScope separates active, past, and all tours cleanly", () => {
  const ref = new Date("2026-06-01T00:00:00Z");
  const active = filterToursByScope({ tours: [sampleTour, pastTour], timeScope: "active", referenceDate: ref });
  const past = filterToursByScope({ tours: [sampleTour, pastTour], timeScope: "past", referenceDate: ref });
  const all = filterToursByScope({ tours: [sampleTour, pastTour], timeScope: "all", referenceDate: ref });

  assert.deepEqual(active.map((t) => t.id), ["tour-1"]);
  assert.deepEqual(past.map((t) => t.id), ["tour-past"]);
  assert.equal(all.length, 2);
});

test("exports RFC-4180 CSV with UTF-8 BOM, TSV, WhatsApp summary, natural seat compare, and unique Excel tab names", () => {
  const dataset = buildTripExportDataset({
    tour: sampleTour,
    reservations,
    passengers,
    boardingPoints,
    options: { groupBy: "boardingPoint", sortMode: "boarding_asc" },
  });

  const csv = formatRowsAsCsv(dataset.rows, ["fullName", "dni", "assignedSeat"]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"Gómez, María"'));

  const tsv = formatRowsAsTsv(dataset.rows, ["fullName", "dni"]);
  assert.ok(tsv.startsWith("Apellido y Nombre\tDNI\n"));

  const wa = formatTripForWhatsApp(dataset, ["fullName", "assignedSeat", "dni", "phone"]);
  assert.ok(wa.includes("*BARILOCHE CLÁSICO*"));
  assert.ok(wa.includes("*Avellaneda Centro* (1 pax)"));
  assert.ok(wa.includes("[Jub]"));

  assert.ok(naturalSeatCompare("2", "12") < 0);
  assert.ok(naturalSeatCompare("12", "A asignar") < 0);

  const used = new Set<string>();
  const s1 = sanitizeExcelSheetName("Bariloche: Invierno/2026 *Especial* Muy Largo", used);
  const s2 = sanitizeExcelSheetName("Bariloche: Invierno/2026 *Especial* Muy Largo", used);
  assert.ok(s1.length <= 31);
  assert.ok(s2.length <= 31);
  assert.notEqual(s1, s2);
  assert.ok(EXPORT_PRESETS.length >= 6);
});
