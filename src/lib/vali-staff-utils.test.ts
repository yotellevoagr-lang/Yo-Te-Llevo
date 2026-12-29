import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStaffOperationalSnapshot,
  buildStaffWelcomeMessage,
  detectValiPanelContext,
  getValiPanelIdentity,
  getValiStaffPetQuip,
  getValiStaffSectionContext,
  resolveValiStaffProgrammedReply,
  shouldRenderValiOnPath,
} from "./vali-staff-utils";
import type { Reservation, Tour } from "./types";

test("detectValiPanelContext and shouldRenderValiOnPath distinguish client, admin, employee, and hidden routes", () => {
  assert.equal(detectValiPanelContext("/"), "client");
  assert.equal(detectValiPanelContext("/flyers"), "client");
  assert.equal(detectValiPanelContext("/admin/dashboard"), "admin");
  assert.equal(detectValiPanelContext("/admin/dashboard/reservations"), "admin");
  assert.equal(detectValiPanelContext("/employee/dashboard"), "employee");
  assert.equal(detectValiPanelContext("/employee/dashboard/flyers"), "employee");

  assert.equal(shouldRenderValiOnPath("/"), true);
  assert.equal(shouldRenderValiOnPath("/admin/dashboard/trips"), true);
  assert.equal(shouldRenderValiOnPath("/employee/dashboard/trips"), true);
  assert.equal(shouldRenderValiOnPath("/login"), false);
  assert.equal(shouldRenderValiOnPath("/dev/panel"), false);
  assert.equal(shouldRenderValiOnPath("/coordinator/checkin/abc"), false);
});

test("panel identities and section dialogues differ meaningfully between client, admin, and employee", () => {
  const clientId = getValiPanelIdentity("client");
  const adminId = getValiPanelIdentity("admin");
  const empId = getValiPanelIdentity("employee");

  assert.notEqual(adminId.title, empId.title);
  assert.notEqual(adminId.title, clientId.title);
  assert.notEqual(adminId.inputPlaceholder, empId.inputPlaceholder);

  const adminTrips = getValiStaffSectionContext("admin", "/admin/dashboard/trips");
  const empTrips = getValiStaffSectionContext("employee", "/employee/dashboard/trips");
  assert.notEqual(adminTrips.bubble, empTrips.bubble);
  assert.notEqual(adminTrips.welcomeHint, empTrips.welcomeHint);

  const adminRes = getValiStaffSectionContext("admin", "/admin/dashboard/reservations");
  const empRes = getValiStaffSectionContext("employee", "/employee/dashboard/reservations");
  assert.notEqual(adminRes.bubble, empRes.bubble);

  assert.notEqual(getValiStaffPetQuip("admin", 1), getValiStaffPetQuip("employee", 1));
});

test("buildStaffOperationalSnapshot computes upcoming trips, pending holds, and balances accurately", () => {
  const now = new Date("2026-06-10T12:00:00Z");
  const tours: Tour[] = [
    {
      id: "t-future-pub",
      destination: "Bariloche",
      date: new Date("2026-07-15T10:00:00Z"),
      price: 250000,
      currency: "ARS",
      isPublic: true,
    },
    {
      id: "t-future-priv",
      destination: "Salida Privada",
      date: new Date("2026-08-01T10:00:00Z"),
      price: 180000,
      currency: "ARS",
      isPublic: false,
    },
    {
      id: "t-past",
      destination: "Mendoza Pasado",
      date: new Date("2026-01-10T10:00:00Z"),
      price: 120000,
      currency: "ARS",
      isPublic: true,
    },
  ];
  const reservations: Array<Reservation & { createdAt?: string }> = [
    {
      id: "r1",
      tripId: "t-future-pub",
      passenger: "Ana",
      passengerIds: ["p1"],
      paxCount: 1,
      assignedSeats: [],
      assignedCabins: [],
      status: "Pendiente",
      paymentStatus: "Pendiente",
      sellerId: "s1",
      finalPrice: 250000,
      createdAt: "2026-06-05T00:00:00Z", // > 48h overdue
    },
    {
      id: "r2",
      tripId: "t-future-pub",
      passenger: "Luis",
      passengerIds: ["p2"],
      paxCount: 1,
      assignedSeats: [],
      assignedCabins: [],
      status: "Confirmado",
      paymentStatus: "Pagado",
      sellerId: "s1",
      finalPrice: 250000,
      createdAt: "2026-06-09T00:00:00Z",
    },
  ];

  const snap = buildStaffOperationalSnapshot({
    tours,
    reservations,
    passengersCount: 42,
    flyersCount: 6,
    now,
  });

  assert.equal(snap.upcomingTripsCount, 2);
  assert.equal(snap.publicTripsCount, 1);
  assert.equal(snap.privateTripsCount, 1);
  assert.equal(snap.pendingReservationsCount, 1);
  assert.equal(snap.overdueHoldsCount, 1);
  assert.equal(snap.unpaidBalanceTotal, 250000);
  assert.equal(snap.totalPassengers, 42);
  assert.equal(snap.nextDepartures.length, 2);
  assert.equal(snap.nextDepartures[0].destination, "Bariloche");
  assert.equal(snap.nextDepartures[0].reservationCount, 2);
});

test("employee programmed replies NEVER link to /admin routes and stay focused on sales/operations", () => {
  const snap = buildStaffOperationalSnapshot({
    tours: [
      {
        id: "t1",
        destination: "Cataratas",
        date: new Date("2027-02-10T10:00:00Z"),
        price: 300000,
        currency: "ARS",
        isPublic: true,
      },
      {
        id: "t2",
        destination: "Interno Privado",
        date: new Date("2027-02-20T10:00:00Z"),
        price: 100000,
        currency: "ARS",
        isPublic: false,
      },
    ],
    reservations: [],
    now: new Date("2026-06-10T12:00:00Z"),
  });

  const queries = [
    "¿Qué salidas disponibles tenemos para ofrecer hoy?",
    "Explicame paso a paso cómo cargar una reserva",
    "¿Qué reservas pendientes requieren seguimiento?",
    "Armame un mensaje vendedor para WhatsApp",
    "¿Cómo descargo el Pase QR?",
    "¿Cómo emitir un recibo?",
    "Hola Vali",
    "Cualquier otra pregunta",
  ];

  for (const query of queries) {
    const reply = resolveValiStaffProgrammedReply({
      panel: "employee",
      pathname: "/employee/dashboard",
      query,
      snapshot: snap,
      userName: "Sofía",
    });
    assert.ok(reply.message.length > 20);
    for (const link of reply.links || []) {
      assert.equal(
        link.url.startsWith("/admin"),
        false,
        `Employee reply must not link to admin route: ${link.url}`
      );
    }
  }

  // Public departures response for employee excludes non-public trips
  const tripsReply = resolveValiStaffProgrammedReply({
    panel: "employee",
    pathname: "/employee/dashboard/trips",
    query: "¿Qué salidas disponibles tenemos?",
    snapshot: snap,
  });
  assert.ok(tripsReply.message.includes("Cataratas"));
  assert.equal(tripsReply.message.includes("Interno Privado"), false);
});

test("admin programmed replies include operational pulse and admin dashboard links", () => {
  const snap = buildStaffOperationalSnapshot({
    tours: [
      {
        id: "t1",
        destination: "Salta y Jujuy",
        date: new Date("2027-03-10T10:00:00Z"),
        price: 420000,
        currency: "ARS",
        isPublic: true,
      },
    ],
    reservations: [],
    passengersCount: 15,
    now: new Date("2026-06-10T12:00:00Z"),
  });

  const welcome = buildStaffWelcomeMessage({
    panel: "admin",
    pathname: "/admin/dashboard",
    userName: "Ángela",
    snapshot: snap,
  });
  assert.ok(welcome.content.includes("Ángela"));
  assert.ok(welcome.content.includes("1"));

  const reply = resolveValiStaffProgrammedReply({
    panel: "admin",
    pathname: "/admin/dashboard",
    query: "Dame el resumen operativo de hoy",
    snapshot: snap,
    userName: "Ángela",
  });
  assert.ok(reply.message.includes("Salta y Jujuy"));
  assert.ok((reply.links || []).some((l) => l.url.startsWith("/admin/dashboard")));
});

test("staff Vali answers 'como estas?' warmly instead of falling back to robotic copiloto text", () => {
  const adminHow = resolveValiStaffProgrammedReply({
    panel: "admin",
    pathname: "/admin/dashboard",
    query: "como estas?",
    userName: "Ángela",
  });
  assert.equal(adminHow.mood, "waving");
  assert.ok(!adminHow.message.includes("Como copiloto del **Panel Admin**"));

  const empHow = resolveValiStaffProgrammedReply({
    panel: "employee",
    pathname: "/employee/dashboard",
    query: "como estas?",
  });
  assert.equal(empHow.mood, "waving");
  assert.ok(!empHow.message.includes("Como tu **aliada de ventas**"));
});
