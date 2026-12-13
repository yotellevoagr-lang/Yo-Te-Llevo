import test from "node:test";
import assert from "node:assert/strict";
import { buildReportsCsv, computeReportAnalytics, type ReportsRawData } from "./reports-utils";

const sampleRaw: ReportsRawData = {
  tours: [
    {
      id: "t1",
      destination: "Bariloche",
      date: new Date("2026-04-15T12:00:00Z"),
      price: 200000,
      currency: "ARS",
      costs: {
        hotel: { amount: 150000, currency: "ARS" },
        transport: [{ unitId: 1, category: "vehicles", amount: 100000, currency: "ARS" }],
        extras: [{ id: "e1", description: "Guía", amount: 25000, currency: "ARS" }],
      },
    },
    {
      id: "t2",
      destination: "Iguazú",
      date: new Date("2026-05-10T12:00:00Z"),
      price: 150000,
      currency: "ARS",
      costs: {
        hotel: { amount: 80000, currency: "ARS" },
        transport: [{ unitId: 1, category: "vehicles", amount: 60000, currency: "ARS" }],
        extras: [],
      },
    },
  ],
  reservations: [
    {
      id: "r1",
      tripId: "t1",
      passenger: "Ana",
      passengerIds: ["p1", "p2"],
      paxCount: 2,
      assignedSeats: [],
      assignedCabins: [],
      status: "Confirmado",
      paymentStatus: "Pagado",
      sellerId: "s1",
      finalPrice: 400000,
      installments: {
        count: 2,
        details: [
          { amount: 200000, isPaid: true, paymentMethod: "Transferencia", paidAt: new Date("2026-04-01T12:00:00Z") },
          { amount: 200000, isPaid: true, paymentMethod: "Tarjeta", paidAt: new Date("2026-04-10T12:00:00Z") },
        ],
      },
    },
    {
      id: "r2",
      tripId: "t2",
      passenger: "Luis",
      passengerIds: ["p3"],
      paxCount: 1,
      assignedSeats: [],
      assignedCabins: [],
      status: "Confirmado",
      paymentStatus: "Pagado",
      sellerId: "s2",
      finalPrice: 150000,
      installments: {
        count: 1,
        details: [
          { amount: 150000, isPaid: true, paymentMethod: "Efectivo", paidAt: new Date("2026-05-05T12:00:00Z") },
        ],
      },
    },
  ],
  sellers: [
    { id: "s1", name: "Camila", dni: "1", phone: "1", useFixedCommission: false },
    { id: "s2", name: "Martín", dni: "2", phone: "2", useFixedCommission: true, fixedCommissionRate: 10 },
  ],
  commissionSettings: {
    rules: [{ id: "rule1", from: 1, to: "infinite", rate: 5 }],
  },
  customExpenses: [
    { id: "ce1", description: "Publicidad", amount: 30000, currency: "ARS", date: new Date("2026-04-20T12:00:00Z") },
  ],
  externalCommissions: [
    { id: "ec1", description: "Asistencia", amount: 20000, currency: "ARS", date: new Date("2026-04-18T12:00:00Z") },
  ],
  excursionIncomes: [
    { id: "ex1", description: "Catamarán", amount: 40000, currency: "ARS", date: new Date("2026-05-11T12:00:00Z") },
  ],
};

test("computeReportAnalytics calculates income, split costs, commissions, margin, and monthly series", () => {
  const result = computeReportAnalytics(sampleRaw, {
    from: new Date("2026-04-01T00:00:00Z"),
    to: new Date("2026-05-31T23:59:59Z"),
    includePastTours: true,
  });

  // Income: 400k + 150k + 20k + 40k = 610k
  assert.equal(result.totalIncome.ARS, 610000);
  // Hotel: 150k + 80k = 230k; Transport: 100k + 60k = 160k; Extras: 25k; Custom: 30k
  assert.equal(result.totalHotelCosts.ARS, 230000);
  assert.equal(result.totalTransportCosts.ARS, 160000);
  // Commissions: 5% of 400k = 20k; 10% of 150k = 15k -> 35k
  assert.equal(result.totalCommissionsPaid.ARS, 35000);
  // Total expenses: 230k + 160k + 25k + 30k + 35k = 480k
  assert.equal(result.totalExpenses.ARS, 480000);
  assert.equal(result.netProfit.ARS, 130000);
  assert.equal(result.monthlySeries.length, 2);
  assert.equal(result.sellerPerformance[0].sellerName, "Camila");
});

test("buildReportsCsv outputs clean CSV rows for trip profitability", () => {
  const result = computeReportAnalytics(sampleRaw, {
    from: new Date("2026-04-01T00:00:00Z"),
    to: new Date("2026-05-31T23:59:59Z"),
  });
  const csv = buildReportsCsv(result, "ARS");
  assert.match(csv, /"Bariloche"/);
  assert.match(csv, /"Iguazú"/);
  assert.equal(csv.split("\n").length, 3);
});

test("computeReportAnalytics splits active vs finished trips and summaries accurately", () => {
  const refNow = new Date("2026-05-01T12:00:00Z");
  const withFinished = computeReportAnalytics(sampleRaw, {
    from: new Date("2026-04-01T00:00:00Z"),
    to: new Date("2026-05-31T23:59:59Z"),
    includePastTours: true,
    now: refNow,
  });

  // t1 (Apr 15) is finished; t2 (May 10) is active
  assert.equal(withFinished.finishedTripReports.length, 1);
  assert.equal(withFinished.finishedTripReports[0].tour.id, "t1");
  assert.equal(withFinished.finishedTripReports[0].isFinished, true);
  assert.equal(withFinished.activeTripReports.length, 1);
  assert.equal(withFinished.activeTripReports[0].tour.id, "t2");
  assert.equal(withFinished.activeTripReports[0].isFinished, false);
  assert.equal(withFinished.activeTripsSummary.count, 1);
  assert.equal(withFinished.finishedTripsSummary.count, 1);
  assert.equal(withFinished.activeTripsSummary.income.ARS, 150000);
  assert.equal(withFinished.finishedTripsSummary.income.ARS, 400000);

  const activeOnly = computeReportAnalytics(sampleRaw, {
    from: new Date("2026-04-01T00:00:00Z"),
    to: new Date("2026-05-31T23:59:59Z"),
    includePastTours: false,
    now: refNow,
  });
  assert.equal(activeOnly.tripReports.length, 1);
  assert.equal(activeOnly.finishedTripReports.length, 0);
  assert.equal(activeOnly.activeTripReports.length, 1);
});

test("direct company sales incur zero commission while real sellers earn configured commission", () => {
  const rawWithDirectSales: ReportsRawData = {
    ...sampleRaw,
    reservations: [
      // Real seller s1 (5% rule) -> 20,000 commission
      sampleRaw.reservations[0],
      // Direct sale: unassigned -> 0 commission
      {
        id: "r-direct-1",
        tripId: "t1",
        passenger: "Directo Unassigned",
        passengerIds: ["p10"],
        paxCount: 2,
        assignedSeats: [],
        assignedCabins: [],
        status: "Confirmado",
        paymentStatus: "Pagado",
        sellerId: "unassigned",
        finalPrice: 300000,
        installments: {
          count: 1,
          details: [
            { amount: 300000, isPaid: true, paymentMethod: "Transferencia", paidAt: new Date("2026-04-05T12:00:00Z") },
          ],
        },
      },
      // Direct sale: admin UID not in sellers + Pagado with NO installments -> counts finalPrice, 0 commission
      {
        id: "r-direct-2",
        tripId: "t1",
        passenger: "Directo Admin",
        passengerIds: ["p11"],
        paxCount: 1,
        assignedSeats: [],
        assignedCabins: [],
        status: "Confirmado",
        paymentStatus: "Pagado",
        sellerId: "8jb6LkWA1MhJWzMdMJKxowKDHG82",
        finalPrice: 200000,
      },
    ],
  };

  const result = computeReportAnalytics(rawWithDirectSales, {
    from: new Date("2026-04-01T00:00:00Z"),
    to: new Date("2026-04-30T23:59:59Z"),
  });

  // Reservation income = 400k (s1) + 300k (direct 1) + 200k (direct 2 without installments) = 900k
  assert.equal(result.totalReservationIncome.ARS, 900000);
  // ONLY Camila (s1) gets 5% of 400k = 20k; BOTH direct sales get $0 commission
  assert.equal(result.totalCommissionsPaid.ARS, 20000);

  const directRow = result.sellerPerformance.find((s) => s.sellerId === "__direct__");
  assert.ok(directRow);
  assert.equal(directRow.sellerName, "Venta Directa (Empresa)");
  assert.equal(directRow.reservationsCount, 2);
  assert.equal(directRow.salesTotal.ARS, 500000);
  assert.equal(directRow.commissionTotal.ARS, 0);
});

test("handles non-standard payment methods, date-only strings, and serialized Firestore timestamps safely", () => {
  const messyRaw: ReportsRawData = {
    tours: [
      {
        id: "t-may",
        destination: "Salta",
        // Date-only string on 1st of month must NOT shift to April in negative UTC offsets
        date: "2026-05-01" as unknown as Date,
        price: 100000,
        currency: "ARS",
        costs: {
          hotel: { amount: 50000, currency: "ARS" },
          transport: [],
          extras: [],
        },
      },
    ],
    reservations: [
      {
        id: "r-messy",
        tripId: "t-may",
        passenger: "Test",
        passengerIds: ["p1"],
        paxCount: 1,
        assignedSeats: [],
        assignedCabins: [],
        status: "Confirmado",
        paymentStatus: "Pagado",
        sellerId: "",
        finalPrice: 100000,
        installments: {
          count: 2,
          details: [
            { amount: "60000" as unknown as number, isPaid: true, paymentMethod: "Mercado Pago" as unknown as "Transferencia" },
            { amount: "40000" as unknown as number, isPaid: true, paymentMethod: "Débito" as unknown as "Tarjeta" },
          ],
        },
      },
    ],
    sellers: [],
    commissionSettings: { rules: [{ id: "r1", from: 1, to: "infinite", rate: 10 }] },
    customExpenses: [
      {
        id: "ce-ts",
        description: "Gasto",
        amount: 10000,
        currency: "ARS",
        date: { __ytlDate: "2026-05-10T15:00:00.000Z" } as unknown as Date,
      },
    ],
    externalCommissions: [],
    excursionIncomes: [],
  };

  const result = computeReportAnalytics(messyRaw, {
    from: new Date(2026, 4, 1), // May 1, 2026 local
    to: new Date(2026, 4, 31),  // May 31, 2026 local
  });

  assert.equal(result.tripReports.length, 1);
  assert.equal(result.totalReservationIncome.ARS, 100000);
  assert.equal(result.incomeByMethod.Transferencia.ARS, 60000);
  assert.equal(result.incomeByMethod.Tarjeta.ARS, 40000);
  assert.equal(result.totalCustomExpenses.ARS, 10000);
  assert.equal(result.totalCommissionsPaid.ARS, 0);
});

