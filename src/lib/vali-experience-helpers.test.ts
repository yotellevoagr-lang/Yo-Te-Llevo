import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveSeasonalValiOutfit,
  findUpcomingTripWithinDays,
  estimateGroupTripBudget,
  calculateTripSavingsPlan,
  computeTourUrgencyBadges,
  resolveDestinationMapPoint,
  resolveTourMapPoint,
  extractDepartureDayWeather,
} from "./vali-experience-helpers";
import { incrementValiSecretProgressState, VALI_STAMPS_CATALOG } from "./vali-passport-utils";
import type { Reservation, Tour } from "./types";

function makeTour(overrides: Partial<Tour> = {}): Tour {
  return {
    id: "tour-mza",
    destination: "Mendoza con Bodegas",
    date: new Date("2027-03-15T12:00:00Z"),
    price: 120000,
    currency: "ARS",
    isPublic: true,
    ...overrides,
  } as Tour;
}

test("resolveSeasonalValiOutfit maps Southern Hemisphere dates accurately", () => {
  assert.equal(resolveSeasonalValiOutfit(new Date("2026-12-20T12:00:00Z"))?.outfit, "festive");
  assert.equal(resolveSeasonalValiOutfit(new Date("2026-01-15T12:00:00Z"))?.outfit, "beach");
  assert.equal(resolveSeasonalValiOutfit(new Date("2026-08-10T12:00:00Z"))?.outfit, "winter");
  assert.equal(resolveSeasonalValiOutfit(new Date("2026-05-25T12:00:00Z"))?.outfit, "argentina");
  assert.equal(resolveSeasonalValiOutfit(new Date("2026-07-09T12:00:00Z"))?.outfit, "argentina");
  assert.equal(resolveSeasonalValiOutfit(new Date("2026-10-15T12:00:00Z")), null);
});

test("findUpcomingTripWithinDays finds closest active reservation within 7 days", () => {
  const now = new Date("2027-01-01T10:00:00Z");
  const tours: Tour[] = [
    makeTour({ id: "t1", destination: "Bariloche", date: new Date("2027-01-05T10:00:00Z") }),
    makeTour({ id: "t2", destination: "Salta", date: new Date("2027-01-12T10:00:00Z") }),
    makeTour({ id: "t3", destination: "Past", date: new Date("2026-12-28T10:00:00Z") }),
  ];
  const reservations: Reservation[] = [
    { id: "r1", tripId: "t1", status: "Confirmado" } as Reservation,
    { id: "r2", tripId: "t2", status: "Confirmado" } as Reservation,
    { id: "r3", tripId: "t3", status: "Confirmado" } as Reservation,
  ];
  const found = findUpcomingTripWithinDays(reservations, tours, 7, now);
  assert.ok(found);
  assert.equal(found.destination, "Bariloche");
  assert.equal(found.daysUntil, 4);

  const cancelled = [{ id: "r1", tripId: "t1", status: "Cancelado" } as unknown as Reservation];
  assert.equal(findUpcomingTripWithinDays(cancelled, tours, 7, now), null);
});

test("estimateGroupTripBudget computes group total, deposit, and installments", () => {
  const now = new Date("2027-01-01T10:00:00Z");
  const tours: Tour[] = [
    makeTour({ id: "t-mza", destination: "Mendoza Clásica", price: 100000, date: new Date("2027-03-01T10:00:00Z") }),
    makeTour({ id: "t-brc", destination: "Bariloche Nieve", price: 200000, date: new Date("2027-07-15T10:00:00Z") }),
  ];

  const est = estimateGroupTripBudget("somos 4 para Mendoza en 6 cuotas", tours, now);
  assert.ok(est);
  assert.equal(est.tour.id, "t-mza");
  assert.equal(est.paxCount, 4);
  assert.equal(est.installments, 6);
  assert.equal(est.totalPrice, 400000);
  assert.equal(est.depositTotal, 120000);
  assert.equal(est.installmentTotal, Math.ceil(400000 / 6));
  assert.match(est.summaryText, /Mendoza/);

  const est2 = estimateGroupTripBudget("para 2 personas a bariloche", tours, now);
  assert.ok(est2);
  assert.equal(est2.tour.id, "t-brc");
  assert.equal(est2.paxCount, 2);
  assert.equal(est2.totalPrice, 400000);
});

test("calculateTripSavingsPlan calculates weekly/daily/monthly amounts for trips >= 7 days out", () => {
  const now = new Date("2027-01-01T00:00:00Z");
  const plan = calculateTripSavingsPlan(140000, new Date("2027-01-29T00:00:00Z"), "ARS", now);
  assert.ok(plan);
  assert.equal(plan.daysUntil, 28);
  assert.equal(plan.weeksUntil, 4);
  assert.equal(plan.perWeek, 35000);
  assert.equal(plan.perDay, 5000);
  assert.equal(plan.deposit30, 42000);
  assert.match(plan.shortLabel, /sem/);

  // Too close (< 7 days) returns null
  assert.equal(calculateTripSavingsPlan(100000, new Date("2027-01-04T00:00:00Z"), "ARS", now), null);
});

test("computeTourUrgencyBadges emits sold out, low seats, and closing soon badges", () => {
  const now = new Date("2027-01-01T00:00:00Z");
  const soonTour = makeTour({ date: new Date("2027-01-06T00:00:00Z") });

  const soldOut = computeTourUrgencyBadges(soonTour, { available: 0, capacity: 40 }, now);
  assert.equal(soldOut.length, 1);
  assert.equal(soldOut[0].kind, "sold_out");

  const urgent = computeTourUrgencyBadges(soonTour, { available: 3, capacity: 40 }, now);
  assert.equal(urgent.length, 2);
  assert.equal(urgent[0].kind, "low_seats");
  assert.match(urgent[0].label, /Últimos 3 lugares/);
  assert.equal(urgent[1].kind, "closing_soon");
  assert.match(urgent[1].label, /5 días/);
});

test("resolveDestinationMapPoint maps known destinations and falls back safely", () => {
  const brc = resolveDestinationMapPoint("Bariloche Invierno 2027");
  assert.equal(brc.region, "patagonia");
  assert.equal(brc.climate, "nieve");
  assert.ok(brc.lat < -40 && brc.lat > -42);
  assert.ok(brc.lng < -70 && brc.lng > -72);

  const bra = resolveDestinationMapPoint("Balneario Camboriú Bus");
  assert.equal(bra.region, "internacional");
  assert.equal(bra.climate, "playa");
  assert.ok(bra.lat < -25 && bra.lat > -29);
  assert.ok(bra.lng < -47 && bra.lng > -50);

  const custom = resolveDestinationMapPoint("Pueblo Mágico XYZ");
  assert.ok(custom.x >= 40 && custom.x <= 520);
  assert.ok(custom.y >= 45 && custom.y <= 680);
  assert.ok(custom.lat >= -56 && custom.lat <= -10);
  assert.ok(custom.lng >= -76 && custom.lng <= -34);
});

test("secret achievements progress unlocks stamp at threshold", () => {
  const secretIds = VALI_STAMPS_CATALOG.filter((s) => s.secret).map((s) => s.id);
  assert.ok(secretIds.includes("hide-master"));
  assert.ok(secretIds.includes("rps-champion"));
  assert.ok(secretIds.includes("letter-guardian"));

  const step1 = incrementValiSecretProgressState({ hideFound: 0, rpsWins: 0, lettersRecovered: 0 }, "hideFound");
  assert.equal(step1.count, 1);
  assert.equal(step1.targetStampId, undefined);

  const step2 = incrementValiSecretProgressState(step1.next, "hideFound");
  assert.equal(step2.count, 2);
  assert.equal(step2.targetStampId, undefined);

  const step3 = incrementValiSecretProgressState(step2.next, "hideFound");
  assert.equal(step3.count, 3);
  assert.equal(step3.targetStampId, "hide-master");

  const rps3 = incrementValiSecretProgressState({ hideFound: 0, rpsWins: 2, lettersRecovered: 0 }, "rpsWins");
  assert.equal(rps3.targetStampId, "rps-champion");
});

test("resolveTourMapPoint prefers valid exact mapLocation and falls back safely", () => {
  const withExact = resolveTourMapPoint({
    destination: "Bariloche Invierno 2027",
    mapLocation: { lat: -41.1682, lng: -71.4481, label: "Cerro Catedral Base" },
  });
  assert.equal(withExact.lat, -41.1682);
  assert.equal(withExact.lng, -71.4481);
  assert.equal(withExact.label, "Cerro Catedral Base");
  assert.equal(withExact.region, "patagonia");
  assert.equal(withExact.climate, "nieve");

  const withoutLoc = resolveTourMapPoint({
    destination: "Bariloche Invierno 2027",
    mapLocation: undefined,
  });
  const base = resolveDestinationMapPoint("Bariloche Invierno 2027");
  assert.equal(withoutLoc.lat, base.lat);
  assert.equal(withoutLoc.lng, base.lng);

  const withInvalid = resolveTourMapPoint({
    destination: "Mendoza",
    mapLocation: { lat: 999, lng: Number.NaN },
  });
  const mza = resolveDestinationMapPoint("Mendoza");
  assert.equal(withInvalid.lat, mza.lat);
  assert.equal(withInvalid.lng, mza.lng);
});

test("extractDepartureDayWeather returns exact day forecast or current fallback", () => {
  const payload = {
    current: { temperature_2m: 22.4, weather_code: 0 },
    daily: {
      time: ["2027-01-02", "2027-01-03", "2027-01-04"],
      temperature_2m_min: [11.2, 13.7, 9.8],
      temperature_2m_max: [24.6, 28.1, 19.4],
      precipitation_probability_max: [10, 65, 5],
      weather_code: [1, 63, 0],
    },
  };

  const exact = extractDepartureDayWeather(payload, "2027-01-03T15:00:00Z");
  assert.ok(exact);
  assert.equal(exact.mode, "departure_day");
  if (exact.mode === "departure_day") {
    assert.equal(exact.dateIso, "2027-01-03");
    assert.equal(exact.min, 14);
    assert.equal(exact.max, 28);
    assert.equal(exact.rainProb, 65);
    assert.equal(exact.summary, "Lluvia moderada");
  }

  const fallback = extractDepartureDayWeather(payload, "2027-03-10T12:00:00Z");
  assert.ok(fallback);
  assert.equal(fallback.mode, "current");
  if (fallback.mode === "current") {
    assert.equal(fallback.temp, 22);
    assert.equal(fallback.summary, "Despejado");
  }

  assert.equal(extractDepartureDayWeather(null, "2027-01-03"), null);
});

