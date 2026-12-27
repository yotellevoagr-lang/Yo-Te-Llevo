import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { CommissionSettings, Employee, Passenger, Reservation, Seller } from "./types";
import {
  buildDniCounts,
  calculateAgeSafe,
  computeEmployeeStats,
  computePassengerStats,
  computeSellerMetrics,
  filterEmployeesList,
  filterPassengersList,
  formatDobSafe,
  groupPassengersByFamily,
  paginateArray,
  resolveCommissionRate,
  toSafeDob,
  validateCommissionRules,
} from "./people-utils";

const NOW = new Date(2026, 5, 15);

function makePassenger(overrides: Partial<Passenger> = {}): Passenger {
  return {
    id: "p-1",
    fullName: "Juan Pérez",
    dni: "30111222",
    phone: "1155551234",
    nationality: "Argentina",
    province: "Buenos Aires",
    tierId: "adulto",
    family: "Familia Pérez",
    ...overrides,
  };
}

describe("people-utils date safety & pagination", () => {
  it("parses Dates, Firestore Timestamps, serialized seconds, and invalid values safely", () => {
    const tsWithMethod = { toDate: () => new Date(1995, 2, 10) };
    const tsSerialized = { seconds: Math.floor(new Date(2000, 0, 1).getTime() / 1000) };

    assert.equal(calculateAgeSafe(tsWithMethod, NOW), 31);
    assert.equal(calculateAgeSafe(tsSerialized, NOW), 26);
    assert.equal(toSafeDob("not-a-date"), null);
    assert.equal(formatDobSafe(undefined), "—");
  });

  it("paginates large passenger lists cleanly without exceeding page bounds", () => {
    const bigList = Array.from({ length: 1200 }, (_, i) =>
      makePassenger({ id: `p-${i}`, fullName: `Pasajero ${i}`, dni: String(20000000 + i) })
    );
    const page1 = paginateArray(bigList, 1, 25);
    assert.equal(page1.items.length, 25);
    assert.equal(page1.totalPages, 48);
    assert.equal(page1.startIndex, 1);
    assert.equal(page1.endIndex, 25);

    const clamped = paginateArray(bigList, 999, 25);
    assert.equal(clamped.currentPage, 48);
    assert.equal(clamped.endIndex, 1200);
  });
});

describe("people-utils passenger filtering & grouping", () => {
  const list: Passenger[] = [
    makePassenger({ id: "p1", fullName: "Ana Gómez", dni: "30.111.222", family: "Familia Gómez", email: "ana@test.com" }),
    makePassenger({ id: "p2", fullName: "Carlos Gómez", dni: "30111222", family: "Familia Gómez", phone: "", province: "" }),
    makePassenger({ id: "p3", fullName: "Lucía Díaz", dni: "40999888", family: "", suspended: true, dietaryOrMedicalNotes: "Celíaca" }),
  ];

  it("computes passenger KPIs, duplicates, and filters accurately", () => {
    const dniCounts = buildDniCounts(list);
    const stats = computePassengerStats(list, dniCounts);
    assert.equal(stats.total, 3);
    assert.equal(stats.familiesCount, 1);
    assert.equal(stats.incomplete, 1);
    assert.equal(stats.withAccount, 1);
    assert.equal(stats.suspended, 1);
    assert.equal(stats.duplicateDnis, 2);
    assert.equal(stats.withMedicalNotes, 1);

    const dupes = filterPassengersList({ passengers: list, quickFilter: "duplicates", dniCounts });
    assert.equal(dupes.length, 2);

    const groups = groupPassengersByFamily(list);
    assert.equal(groups[0].familyName, "Familia Gómez");
    assert.equal(groups[1].isIndividualBucket, true);
  });
});

describe("people-utils employees & sellers", () => {
  it("calculates employee payroll & security KPIs and filters cleanly", () => {
    const active: Employee[] = [
      { id: "e1", name: "Marta Silva", dni: "25111222", phone: "1122", email: "marta@a.com", fixedSalary: 450000, twoFactor: { enabled: true } },
      { id: "e2", name: "Diego Ruiz", dni: "28333444", phone: "1133", fixedSalary: 380000, suspended: true },
    ];
    const archived: Employee[] = [
      { id: "e3", name: "Ex Emp", dni: "20999888", phone: "1144", warning: "Ausencias" },
    ];

    const stats = computeEmployeeStats(active, archived);
    assert.equal(stats.active, 2);
    assert.equal(stats.archived, 1);
    assert.equal(stats.with2FA, 1);
    assert.equal(stats.suspended, 1);
    assert.equal(stats.withoutAccount, 1);
    assert.equal(stats.withWarnings, 1);
    assert.equal(stats.totalPayroll, 830000);

    const filtered = filterEmployeesList(active, "ruiz", "suspended");
    assert.deepEqual(filtered.map((e) => e.id), ["e2"]);
  });

  it("computes seller sales, tiered/fixed commissions, and validates rules", () => {
    const sellers: Seller[] = [
      { id: "s1", name: "Laura", dni: "31000111", phone: "1155", useFixedCommission: true, fixedCommissionRate: 12 },
      { id: "s2", name: "Marcos", dni: "32000222", phone: "1166", useFixedCommission: false },
    ];
    const settings: CommissionSettings = {
      rules: [
        { id: "r1", from: 1, to: 10, rate: 5 },
        { id: "r2", from: 11, to: "infinite", rate: 10 },
      ],
    };
    const reservations: Reservation[] = [
      {
        id: "res1",
        tripId: "t1",
        passenger: "Juan",
        passengerIds: ["p1", "p2"],
        paxCount: 2,
        assignedSeats: [],
        assignedCabins: [],
        status: "Confirmado",
        paymentStatus: "Pagado",
        sellerId: "s1",
        finalPrice: 500000,
      },
      {
        id: "res2",
        tripId: "t1",
        passenger: "Grupo",
        passengerIds: [],
        paxCount: 12,
        assignedSeats: [],
        assignedCabins: [],
        status: "Confirmado",
        paymentStatus: "Pagado",
        sellerId: "s2",
        finalPrice: 1000000,
      },
      {
        id: "res3",
        tripId: "t1",
        passenger: "Cancelada",
        passengerIds: [],
        paxCount: 5,
        assignedSeats: [],
        assignedCabins: [],
        status: "Cancelado" as unknown as Reservation["status"],
        paymentStatus: "Pendiente",
        sellerId: "s2",
        finalPrice: 999999,
      },
    ];

    assert.equal(resolveCommissionRate(sellers[1], 12, settings.rules), 10);
    assert.equal(validateCommissionRules(settings.rules), null);
    assert.ok(validateCommissionRules([{ id: "bad", from: 10, to: 5, rate: 5 }]) !== null);

    const metrics = computeSellerMetrics(sellers, reservations, settings);
    const laura = metrics.find((m) => m.seller.id === "s1")!;
    const marcos = metrics.find((m) => m.seller.id === "s2")!;

    assert.equal(laura.applicableRate, 12);
    assert.equal(laura.estimatedCommission, 60000);
    assert.equal(marcos.totalPax, 12);
    assert.equal(marcos.totalSales, 1000000);
    assert.equal(marcos.applicableRate, 10);
    assert.equal(marcos.estimatedCommission, 100000);
  });
});
