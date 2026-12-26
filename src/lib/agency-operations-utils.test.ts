import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_WHATSAPP_TEMPLATES,
  SIMPLE_MODE_MODULE_VISIBILITY,
  buildWhatsAppUrl,
  calculateTripFinancialSnapshot,
  evaluateReservationHoldAlert,
  getHubForPathname,
  getVisibleHubTabs,
  normalizeWhatsAppPhone,
  renderWhatsAppTemplate,
  resolveModuleVisibility,
  resolveWhatsAppTemplates,
} from "./agency-operations-utils";
import type { Reservation, Tour } from "./types";

test("renders WhatsApp templates with variables and builds Argentine wa.me links", () => {
  const templates = resolveWhatsAppTemplates({
    paymentReminder: "Hola {nombre}, tenés saldo {saldo} para {destino} ({fecha}).",
  });
  assert.equal(templates.bookingConfirmation, DEFAULT_WHATSAPP_TEMPLATES.bookingConfirmation);

  const rendered = renderWhatsAppTemplate(templates.paymentReminder, {
    nombre: "Lucía",
    saldo: "$45.000",
    destino: "Bariloche",
    fecha: "15/07/2026",
  });
  assert.equal(rendered, "Hola Lucía, tenés saldo $45.000 para Bariloche (15/07/2026).");

  assert.equal(normalizeWhatsAppPhone("11 4444-5555"), "5491144445555");
  assert.equal(normalizeWhatsAppPhone("011 4444 5555"), "5491144445555");
  assert.ok(buildWhatsAppUrl("1144445555", rendered).startsWith("https://wa.me/5491144445555?text="));
});

test("evaluates pending reservation hold alerts accurately", () => {
  const now = new Date("2026-06-10T12:00:00Z");
  const overdueRes: Reservation & { createdAt: string } = {
    id: "r1",
    tripId: "t1",
    passenger: "Ana",
    passengerIds: ["p1"],
    paxCount: 1,
    assignedSeats: [],
    assignedCabins: [],
    status: "Pendiente",
    paymentStatus: "Pendiente",
    sellerId: "s1",
    finalPrice: 100000,
    createdAt: "2026-06-07T00:00:00Z", // 84h ago
  };

  const alert = evaluateReservationHoldAlert(overdueRes, { enabled: true, holdHours: 48 }, now);
  assert.equal(alert.isOverdue, true);
  assert.equal(alert.severity, "critical");
  assert.equal(alert.hoursElapsed, 84);
  assert.equal(alert.unpaidBalance, 100000);

  const paidRes: Reservation & { createdAt: string } = {
    ...overdueRes,
    status: "Confirmado",
    paymentStatus: "Pagado",
  };
  const noAlert = evaluateReservationHoldAlert(paidRes, { enabled: true, holdHours: 48 }, now);
  assert.equal(noAlert.isOverdue, false);
  assert.equal(noAlert.severity, "none");
});

test("resolves module visibility with grouped sections OFF by default and controlled by dev flag", () => {
  // Default settings: all sections shown individually (simplifiedNav: false) and weather visible
  const defaultVis = resolveModuleVisibility(null);
  assert.equal(defaultVis.simplifiedNav, false);
  assert.equal(defaultVis.weather, true);

  // Even if legacy moduleVisibility.simplifiedNav was true, dev flag keeps it OFF until enabled
  const legacyVis = resolveModuleVisibility({
    moduleVisibility: { ...SIMPLE_MODE_MODULE_VISIBILITY, simplifiedNav: true },
  });
  assert.equal(legacyVis.simplifiedNav, false);
  assert.equal(legacyVis.weather, false);
  assert.equal(legacyVis.raffles, false);
  assert.equal(legacyVis.flyers, true);

  // Enabling groupedAdminSections in Developer Panel activates unified hubs
  const devEnabledVis = resolveModuleVisibility({
    moduleVisibility: SIMPLE_MODE_MODULE_VISIBILITY,
    devFeatures: { groupedAdminSections: true },
  });
  assert.equal(devEnabledVis.simplifiedNav, true);

  // Graduating groupedAdminSections locks it ON
  const devGraduatedVis = resolveModuleVisibility({
    devFeatures: { groupedAdminSections: false, graduatedFlags: ["groupedAdminSections"] },
  });
  assert.equal(devGraduatedVis.simplifiedNav, true);

  const marketingTabs = getVisibleHubTabs("marketing", devEnabledVis);
  assert.deepEqual(
    marketingTabs.map((t) => t.href),
    ["/admin/dashboard/flyers"]
  );

  const financeHub = getHubForPathname("/admin/dashboard/receipts", devEnabledVis);
  assert.equal(financeHub?.hub.id, "finanzas");
  assert.ok(financeHub?.tabs.some((t) => t.href === "/admin/dashboard/reports"));
  assert.ok(!financeHub?.tabs.some((t) => t.href === "/admin/dashboard/analytics"));
});

test("calculates trip financial snapshot without double counting", () => {
  const tour: Tour = {
    id: "t1",
    destination: "Mendoza",
    date: new Date("2026-08-01T00:00:00Z"),
    price: 150000,
    currency: "ARS",
    costs: {
      transport: [{ unitId: 1, category: "vehicles", amount: 120000, currency: "ARS" }],
      hotel: { amount: 80000, currency: "ARS" },
      extras: [{ id: "e1", description: "Guía", amount: 20000, currency: "ARS" }],
    },
  };
  const reservations: Reservation[] = [
    {
      id: "r1",
      tripId: "t1",
      passenger: "Juan",
      passengerIds: ["p1", "p2"],
      paxCount: 2,
      assignedSeats: [],
      assignedCabins: [],
      status: "Confirmado",
      paymentStatus: "Parcial",
      sellerId: "s1",
      finalPrice: 300000,
      installments: {
        count: 2,
        details: [
          { amount: 150000, isPaid: true },
          { amount: 150000, isPaid: false },
        ],
      },
    },
  ];

  const snap = calculateTripFinancialSnapshot(tour, reservations);
  assert.equal(snap.expectedRevenue, 300000);
  assert.equal(snap.collectedRevenue, 150000);
  assert.equal(snap.pendingRevenue, 150000);
  assert.equal(snap.totalCosts, 220000);
  assert.equal(snap.estimatedNetProfit, 80000);
});
