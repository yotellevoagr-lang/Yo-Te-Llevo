import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateTourSeatCapacity,
  computeDashboardMetrics,
  computeReservationPaidAmount,
  computeTourEstimatedCost,
  searchDashboardEntities,
  toSafeDate,
} from "./admin-dashboard-utils";
import type {
  ArcaInvoice,
  CommissionSettings,
  CustomLayoutConfig,
  LayoutCategory,
  Passenger,
  Reservation,
  Seller,
  Tour,
} from "./types";

const NOW = new Date("2026-07-15T12:00:00Z");

const MOCK_LAYOUTS: Record<LayoutCategory, Record<string, CustomLayoutConfig>> = {
  vehicles: {
    bus_46: {
      name: "Bus Semicama 46",
      capacity: 46,
      layout: { floors: {} },
    },
    minibus_19: {
      name: "Minibus 19",
      capacity: 0,
      layout: {
        floors: {
          p1: {
            name: "Planta Baja",
            grid: {
              cols: 4,
              gridData: Array.from({ length: 19 }, (_, idx) => ({
                type: "seat" as const,
                number: idx + 1,
              })),
            },
          },
        },
      },
    },
  },
  airplanes: {},
  cruises: {},
};

const TOURS: Tour[] = [
  {
    id: "tour-bariloche",
    destination: "Bariloche Nieve",
    date: new Date("2026-07-19T08:00:00Z"), // in 4 days
    price: 500000,
    currency: "ARS",
    category: "nacional",
    isPublic: true,
    isFeatured: true,
    transportUnits: [{ id: 1, category: "vehicles", type: "bus_46", count: 1 }],
    costs: {
      transport: [{ unitId: 1, category: "vehicles", amount: 200000, currency: "ARS" }],
      hotel: { amount: 300000, currency: "ARS" },
      extras: [{ id: "e1", description: "Coordinador", amount: 50000, currency: "ARS" }],
    },
  },
  {
    id: "tour-tigre",
    destination: "Escapada Tigre",
    date: new Date("2026-07-28T08:00:00Z"), // in 13 days
    price: 100000,
    currency: "ARS",
    category: "miniturismo",
    isPublic: true,
    transportUnits: [{ id: 1, category: "vehicles", type: "minibus_19", count: 1 }],
    costs: {
      transport: [{ unitId: 1, category: "vehicles", amount: 80000, currency: "ARS" }],
      hotel: { amount: 0, currency: "ARS" },
      extras: [],
    },
  },
  {
    id: "tour-buzios",
    destination: "Buzios Internacional",
    date: new Date("2026-08-10T08:00:00Z"),
    price: 1200,
    currency: "USD",
    category: "internacional",
    isPublic: true,
    transportUnits: [{ id: 1, category: "vehicles", type: "bus_46", count: 1 }],
  },
];

const SELLERS: Seller[] = [
  {
    id: "seller-1",
    name: "Lucía Gómez",
    dni: "32111222",
    phone: "1155551111",
    useFixedCommission: true,
    fixedCommissionRate: 10,
  },
  {
    id: "seller-2",
    name: "Martín Pérez",
    dni: "33444555",
    phone: "1155552222",
    useFixedCommission: false,
  },
];

const COMMISSION_SETTINGS: CommissionSettings = {
  rules: [
    { id: "r1", from: 0, to: 300000, rate: 5 },
    { id: "r2", from: 300001, to: "infinite", rate: 8 },
  ],
};

const PASSENGERS: Passenger[] = [
  {
    id: "pax-1",
    fullName: "Ana Rodríguez",
    dni: "30123456",
    phone: "1144445555",
    email: "ana@example.com",
    nationality: "Argentina",
    tierId: "adulto",
  },
  {
    id: "pax-2",
    fullName: "Carlos Méndez",
    dni: "",
    phone: "",
    email: "carlos@example.com",
    nationality: "Argentina",
    tierId: "adulto",
  },
];

const RESERVATIONS: Array<Reservation & { createdAt?: Date }> = [
  {
    id: "res-1",
    tripId: "tour-bariloche",
    passenger: "Ana Rodríguez",
    passengerIds: ["pax-1"],
    paxCount: 2,
    assignedSeats: [],
    assignedCabins: [],
    status: "Confirmado",
    paymentStatus: "Parcial",
    sellerId: "seller-1",
    finalPrice: 1000000,
    installments: {
      count: 2,
      details: [
        { amount: 600000, isPaid: true, paymentMethod: "Transferencia" },
        { amount: 400000, isPaid: false },
      ],
    },
    createdAt: new Date("2026-07-10T10:00:00Z"),
  },
  {
    id: "res-2",
    tripId: "tour-bariloche",
    passenger: "Carlos Méndez",
    passengerIds: ["pax-2"],
    paxCount: 38,
    assignedSeats: [],
    assignedCabins: [],
    status: "Pendiente",
    paymentStatus: "Pagado",
    sellerId: "seller-2",
    finalPrice: 500000,
    installments: {
      count: 1,
      details: [{ amount: 500000, isPaid: true, paymentMethod: "Efectivo" }],
    },
    createdAt: new Date("2026-07-02T10:00:00Z"),
  },
  {
    id: "res-3",
    tripId: "tour-tigre",
    passenger: "Sofía Castro",
    passengerIds: [],
    paxCount: 2,
    assignedSeats: [],
    assignedCabins: [],
    status: "Confirmado",
    paymentStatus: "Pagado",
    sellerId: "seller-1",
    finalPrice: 200000,
    createdAt: new Date("2026-05-25T10:00:00Z"), // older than 30d, in previous 90d window
  },
  {
    id: "res-4",
    tripId: "tour-buzios",
    passenger: "Diego Morales",
    passengerIds: [],
    paxCount: 2,
    assignedSeats: [],
    assignedCabins: [],
    status: "Confirmado",
    paymentStatus: "Pagado",
    sellerId: "seller-1",
    finalPrice: 2400,
    createdAt: new Date("2026-07-12T10:00:00Z"),
  },
];

describe("admin-dashboard-utils", () => {
  it("normalizes dates from Date, Firestore-like Timestamp, and ISO strings", () => {
    assert.equal(toSafeDate(NOW)?.getTime(), NOW.getTime());
    assert.equal(
      toSafeDate({ toDate: () => NOW })?.getTime(),
      NOW.getTime()
    );
    assert.equal(
      toSafeDate({ seconds: Math.floor(NOW.getTime() / 1000), nanoseconds: 0 })?.getTime(),
      NOW.getTime()
    );
    assert.equal(toSafeDate("invalid-date"), null);
  });

  it("calculates exact tour seat capacity from explicit capacity and cell grids", () => {
    assert.equal(calculateTourSeatCapacity(TOURS[0], MOCK_LAYOUTS), 46);
    assert.equal(calculateTourSeatCapacity(TOURS[1], MOCK_LAYOUTS), 19);
  });

  it("computes reservation paid amount from paid installments and falls back on Pagado status", () => {
    assert.equal(computeReservationPaidAmount(RESERVATIONS[0]), 600000);
    assert.equal(computeReservationPaidAmount(RESERVATIONS[1]), 500000);
    assert.equal(computeReservationPaidAmount(RESERVATIONS[2]), 200000);
  });

  it("computes tour estimated costs matching target currency", () => {
    assert.equal(computeTourEstimatedCost(TOURS[0], "ARS"), 550000);
    assert.equal(computeTourEstimatedCost(TOURS[0], "USD"), 0);
  });

  it("computes full dashboard metrics, alerts, seller commissions, and module pulse", () => {
    const invoices: Array<ArcaInvoice & { id: string }> = [
      {
        id: "inv-1",
        cuitEmisor: "20123456789",
        puntoVenta: 1,
        tipoComprobante: 11,
        tipoComprobanteLabel: "Factura C",
        numeroComprobante: 42,
        fechaComprobante: "2026-07-10",
        concepto: 2,
        docTipoReceptor: 96,
        docNroReceptor: "30123456",
        nombreReceptor: "Ana Rodríguez",
        importeTotal: 600000,
        importeNeto: 600000,
        importeIva: 0,
        moneda: "PES",
        cae: "75123456789012",
        caeVencimiento: "2026-07-20",
        environment: "produccion",
        status: "authorized",
        createdAt: "2026-07-10T11:00:00Z",
      } as unknown as ArcaInvoice & { id: string },
    ];

    const snapshot = computeDashboardMetrics({
      tours: TOURS,
      reservations: RESERVATIONS,
      passengers: PASSENGERS,
      sellers: SELLERS,
      invoices,
      arcaSettings: { cuit: "20123456789", mode: "prod" },
      raffles: [{ id: "raf-1", status: "active", totalTicketsIssued: 120 }],
      locationVotes: [
        { id: "v1", province: "Buenos Aires", city: "La Plata", createdAt: NOW },
        { id: "v2", province: "Buenos Aires", city: "La Plata", createdAt: NOW },
        { id: "v3", province: "Buenos Aires", city: "Quilmes", createdAt: NOW },
      ],
      flyers: [],
      commissionSettings: COMMISSION_SETTINGS,
      layoutsConfig: MOCK_LAYOUTS,
      period: "30d",
      currency: "ARS",
      now: NOW,
    });

    // Period 30d ARS includes res-1 (1,000,000, paid 600,000) and res-2 (500,000, paid 500,000)
    assert.equal(snapshot.kpis.committedRevenue, 1500000);
    assert.equal(snapshot.kpis.collectedRevenue, 1100000);
    assert.equal(snapshot.kpis.pendingReceivables, 400000);
    assert.equal(snapshot.kpis.pendingReservationsCount, 1);
    assert.equal(snapshot.kpis.estimatedCosts, 550000);
    assert.equal(snapshot.kpis.estimatedNetProfit, 950000);
    // Secondary currency (USD) captures res-4
    assert.equal(snapshot.kpis.secondaryCommittedRevenue, 2400);

    // Upcoming departures: Bariloche (40/46 = 87%), Tigre (2/19 = 10.5%), Buzios (2/46)
    assert.equal(snapshot.upcomingDepartures.length, 3);
    assert.equal(snapshot.upcomingDepartures[0].tourId, "tour-bariloche");
    assert.equal(snapshot.upcomingDepartures[0].occupied, 40);
    assert.equal(snapshot.upcomingDepartures[0].capacity, 46);
    assert.equal(snapshot.upcomingDepartures[0].missingDataCount, 1);

    // Seller commissions: seller-1 fixed 10% on 1,000,000 = 100,000; seller-2 tiered 8% on 500,000 = 40,000
    assert.equal(snapshot.sellerLeaderboard[0].sellerId, "seller-1");
    assert.equal(snapshot.sellerLeaderboard[0].estimatedCommission, 100000);
    assert.equal(snapshot.sellerLeaderboard[1].sellerId, "seller-2");
    assert.equal(snapshot.sellerLeaderboard[1].estimatedCommission, 40000);

    // Operational alerts detect urgent unpaid, missing pax data, pending confirmations, almost sold out, low occupancy
    const alertIds = snapshot.operationalAlerts.map((a) => a.id);
    assert.ok(alertIds.includes("urgent-unpaid-departures"));
    assert.ok(alertIds.includes("upcoming-missing-pax-data"));
    assert.ok(alertIds.includes("pending-confirmations"));
    assert.ok(alertIds.includes("almost-sold-out"));
    assert.ok(alertIds.includes("low-occupancy-soon"));

    // Module pulse
    assert.equal(snapshot.modulePulse.invoicesThisMonthCount, 1);
    assert.equal(snapshot.modulePulse.invoicesThisMonthTotal, 600000);
    assert.equal(snapshot.modulePulse.activeRafflesCount, 1);
    assert.equal(snapshot.modulePulse.topVotedLocation, "La Plata");
    assert.equal(snapshot.modulePulse.topVotedCount, 2);
  });

  it("performs instant cross-entity search across trips, reservations, and passengers", () => {
    const resBariloche = searchDashboardEntities("bariloche", {
      tours: TOURS,
      reservations: RESERVATIONS,
      passengers: PASSENGERS,
    });
    assert.ok(resBariloche.some((r) => r.kind === "trip" && r.title === "Bariloche Nieve"));
    assert.ok(resBariloche.some((r) => r.kind === "reservation"));

    const resDni = searchDashboardEntities("30123", {
      tours: TOURS,
      reservations: RESERVATIONS,
      passengers: PASSENGERS,
    });
    assert.ok(resDni.some((r) => r.kind === "passenger" && r.title === "Ana Rodríguez"));
  });
});
