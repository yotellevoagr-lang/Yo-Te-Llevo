import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateBilledReads,
  calculateBilledWrites,
  computeTelemetrySummary,
  type FirestoreTelemetryEvent,
  type RuntimeIssueEvent,
} from "./dev-telemetry";

test("calculateBilledReads follows Firestore billing rules (min 1 read on empty query, 0 on cache hits)", () => {
  assert.equal(calculateBilledReads("network_read", 0), 1);
  assert.equal(calculateBilledReads("network_read", 42), 42);
  assert.equal(calculateBilledReads("aggregate_read", 1), 1);
  assert.equal(calculateBilledReads("listener_push", 12), 12);
  assert.equal(calculateBilledReads("cache_hit_ram", 80), 0);
  assert.equal(calculateBilledReads("cache_hit_ls", 80), 0);
  assert.equal(calculateBilledReads("cache_hit_vault", 80), 0);
  assert.equal(calculateBilledReads("write", 1), 0);
  assert.equal(calculateBilledWrites("write"), 1);
  assert.equal(calculateBilledWrites("delete"), 1);
  assert.equal(calculateBilledWrites("network_read"), 0);
});

test("computeTelemetrySummary aggregates reads by collection, route, source and cache efficiency", () => {
  const now = new Date("2026-12-22T14:00:00Z").getTime();
  const events: FirestoreTelemetryEvent[] = [
    {
      id: "1",
      ts: now - 10_000,
      kind: "network_read",
      collection: "reservations",
      source: "getAllFromCollection",
      route: "/admin/dashboard/reservations",
      docCount: 62,
      billedReads: 62,
      billedWrites: 0,
      durationMs: 240,
      forceRefresh: false,
    },
    {
      id: "2",
      ts: now - 5_000,
      kind: "cache_hit_ram",
      collection: "reservations",
      source: "getAllFromCollection",
      route: "/admin/dashboard/reports",
      docCount: 62,
      billedReads: 0,
      billedWrites: 0,
      durationMs: 0,
    },
    {
      id: "3",
      ts: now - 2_000,
      kind: "network_read",
      collection: "tours",
      source: "getAllFromCollection",
      route: "/tours",
      docCount: 18,
      billedReads: 18,
      billedWrites: 0,
      durationMs: 120,
      forceRefresh: true,
    },
    {
      id: "4",
      ts: now - 1_000,
      kind: "write",
      collection: "reservations",
      docId: "res_1",
      source: "saveDocument",
      route: "/admin/dashboard/reservations",
      docCount: 1,
      billedReads: 0,
      billedWrites: 1,
      durationMs: 95,
    },
  ];

  const issues: RuntimeIssueEvent[] = [
    {
      id: "e1",
      ts: now - 3_000,
      severity: "error",
      category: "firestore_error",
      message: "[Firestore invoices] permission-denied",
      source: "getAllFromCollection",
      route: "/admin/dashboard/billing",
    },
  ];

  const summary = computeTelemetrySummary(events, issues, [], now, now - 60_000);

  assert.equal(summary.billedReadsToday, 80);
  assert.equal(summary.billedWritesToday, 1);
  assert.equal(summary.cacheHitsTotal, 1);
  assert.equal(summary.estimatedReadsSavedByCache, 62);
  assert.equal(summary.byCollection[0].collection, "reservations");
  assert.equal(summary.byCollection[0].billedReads, 62);
  assert.equal(summary.byCollection[0].savedReadsEstimate, 62);
  assert.equal(summary.byRoute[0].route, "/admin/dashboard/reservations");
  assert.equal(summary.totalErrors, 1);
  assert.ok(summary.findings.some((f) => f.id === "permission_denied_detected"));
});
