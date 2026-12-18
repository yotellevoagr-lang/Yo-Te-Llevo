import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateZoneVotes,
  buildZoneOpeningWhatsAppUrl,
  filterRawVotesByTimeframe,
  haversineDistanceKm,
  normalizeZoneKey,
  resolveCityCoordinates,
} from "./zone-votes-utils";
import type { BoardingPoint, LocationVote } from "./types";

test("normalizeZoneKey merges accents, casing, and trailing spaces cleanly", () => {
  assert.equal(
    normalizeZoneKey("  Santa Fé ", "Cañada de Gómez"),
    normalizeZoneKey("SANTA FE", "canada   de gomez")
  );
});

test("aggregateZoneVotes computes KPIs, merges duplicate city spellings, cross-checks boarding points and goals", () => {
  const now = new Date("2026-06-15T12:00:00Z");
  const votes: (LocationVote & { id: string })[] = [
    {
      id: "v1",
      province: "Santa Fe",
      city: "Rosario",
      estimatedPassengers: 3,
      voterName: "Ana",
      voterWhatsapp: "3415551111",
      desiredDestination: "Cataratas",
      neighborhood: "Terminal Mariano Moreno",
      createdAt: new Date("2026-06-10T10:00:00Z"),
    },
    {
      id: "v2",
      province: "santa fé",
      city: "rosario ",
      estimatedPassengers: 2,
      desiredDestination: "cataratas",
      createdAt: new Date("2026-06-05T10:00:00Z"),
    },
    {
      id: "v3",
      province: "Santa Fe",
      city: "Casilda",
      estimatedPassengers: 4,
      voterWhatsapp: "3464552222",
      createdAt: new Date("2026-05-01T10:00:00Z"),
    },
    {
      id: "v4",
      province: "Entre Ríos",
      city: "Victoria",
      estimatedPassengers: 1,
      createdAt: new Date("2026-06-12T10:00:00Z"),
    },
  ];

  const boardingPoints: BoardingPoint[] = [
    { id: "bp-ros", name: "Terminal de Rosario", city: "Rosario" },
  ];

  const result = aggregateZoneVotes(votes, {
    now,
    boardingPoints,
    expansionSettings: { defaultTargetVotes: 2, zones: {} },
    geoSettings: { latitude: -32.7495, longitude: -60.7336, radiusKm: 40 },
  });

  assert.equal(result.totalVotes, 4);
  assert.equal(result.totalEstimatedPassengers, 10);
  assert.equal(result.uniqueCities, 3);
  assert.equal(result.uniqueProvinces, 2);
  assert.equal(result.contactableVoters, 2);
  assert.equal(result.votesLast30d, 3);
  assert.equal(result.zonesMeetingGoal, 1);

  const rosario = result.cities[0];
  assert.equal(rosario.city, "Rosario");
  assert.equal(rosario.votesCount, 2);
  assert.equal(rosario.estimatedPassengers, 5);
  assert.equal(rosario.status, "enabled");
  assert.equal(rosario.matchedBoardingPointName, "Terminal de Rosario");
  assert.equal(rosario.goalReached, true);
  assert.ok(typeof rosario.distanceFromHubKm === "number" && rosario.distanceFromHubKm > 15 && rosario.distanceFromHubKm < 35);
  assert.equal(rosario.topDestinations[0].count, 2);
});

test("filterRawVotesByTimeframe filters 7d, 30d, 90d accurately", () => {
  const now = new Date("2026-06-15T12:00:00Z");
  const votes: LocationVote[] = [
    { id: "1", province: "Santa Fe", city: "Rosario", createdAt: new Date("2026-06-13T12:00:00Z") },
    { id: "2", province: "Santa Fe", city: "Casilda", createdAt: new Date("2026-05-25T12:00:00Z") },
    { id: "3", province: "Santa Fe", city: "Rafaela", createdAt: new Date("2026-04-01T12:00:00Z") },
    { id: "4", province: "Santa Fe", city: "Funes", createdAt: new Date("2025-12-01T12:00:00Z") },
  ];

  assert.equal(filterRawVotesByTimeframe(votes, "7d", now).length, 1);
  assert.equal(filterRawVotesByTimeframe(votes, "30d", now).length, 2);
  assert.equal(filterRawVotesByTimeframe(votes, "90d", now).length, 3);
  assert.equal(filterRawVotesByTimeframe(votes, "all", now).length, 4);
});

test("resolveCityCoordinates returns exact coords for known cities and deterministic fallback for unknown towns", () => {
  const rosario = resolveCityCoordinates("Santa Fe", "Rosario");
  assert.equal(rosario.isApproximate, false);
  assert.ok(rosario.lat < -32 && rosario.lat > -34);

  const customA = resolveCityCoordinates("Santa Fe", "Pueblo Inventado 123");
  const customB = resolveCityCoordinates("Santa Fe", "Pueblo Inventado 123");
  assert.equal(customA.isApproximate, true);
  assert.deepEqual(customA, customB);

  const dist = haversineDistanceKm(-32.7495, -60.7336, rosario.lat, rosario.lng);
  assert.ok(dist >= 18 && dist <= 30);
});

test("buildZoneOpeningWhatsAppUrl formats Argentine numbers and prefilled message cleanly", () => {
  const url = buildZoneOpeningWhatsAppUrl({
    phone: "0341-555-1234",
    voterName: "Lucas",
    city: "Rosario",
    province: "Santa Fe",
    boardingPointName: "Terminal Mariano Moreno",
  });
  assert.ok(url?.startsWith("https://wa.me/5493415551234?text="));
  assert.ok(url?.includes(encodeURIComponent("Lucas")));
  assert.ok(url?.includes(encodeURIComponent("Terminal Mariano Moreno")));
  assert.equal(buildZoneOpeningWhatsAppUrl({ phone: "   ", city: "Rosario", province: "Santa Fe" }), null);
});
