import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeAnalyticsReport,
  getFriendlyPathLabel,
  normalizeReferrerSource,
  parseBrowserName,
  parseDeviceType,
  type AnalyticsPageViewLike,
  type AnalyticsPresenceLike,
} from "./analytics-utils";
import type { Reservation, Tour } from "./types";

const NOW = new Date("2026-07-15T18:30:00Z");

const TOURS: Tour[] = [
  {
    id: "bariloche-2026",
    destination: "Bariloche Nieve",
    date: new Date("2026-08-10T08:00:00Z"),
    price: 500000,
    currency: "ARS",
    category: "nacional",
  },
];

const RESERVATIONS: Array<Reservation & { createdAt?: Date }> = [
  {
    id: "r1",
    tripId: "bariloche-2026",
    passenger: "Lucía Vega",
    passengerIds: [],
    paxCount: 2,
    assignedSeats: [],
    assignedCabins: [],
    status: "Confirmado",
    paymentStatus: "Pagado",
    sellerId: "",
    finalPrice: 1000000,
    createdAt: new Date("2026-07-15T15:00:00Z"),
  },
];

describe("analytics-utils", () => {
  it("detects device types and browsers from user agent strings", () => {
    assert.equal(
      parseDeviceType("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"),
      "mobile"
    );
    assert.equal(
      parseDeviceType("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15"),
      "tablet"
    );
    assert.equal(
      parseDeviceType("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36"),
      "desktop"
    );
    assert.equal(
      parseBrowserName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36"),
      "Chrome"
    );
    assert.equal(
      parseBrowserName("Mozilla/5.0 (Macintosh; Intel Mac OS X) Version/17.0 Safari/605.1.15"),
      "Safari"
    );
  });

  it("normalizes referrer domains and UTM sources into clean acquisition channels", () => {
    assert.equal(normalizeReferrerSource("https://l.instagram.com/?u=test"), "Instagram");
    assert.equal(normalizeReferrerSource("https://www.google.com.ar/search?q=viajes"), "Google");
    assert.equal(normalizeReferrerSource("", "whatsapp"), "WhatsApp");
    assert.equal(normalizeReferrerSource("https://yotellevo.com/trips", null, "yotellevo.com"), "Directo");
    assert.equal(normalizeReferrerSource(""), "Directo");
  });

  it("resolves booking routes to actual tour destinations", () => {
    const map = new Map(TOURS.map((t) => [t.id, t]));
    assert.equal(getFriendlyPathLabel("/booking/bariloche-2026", map), "Reserva · Bariloche Nieve");
    assert.equal(getFriendlyPathLabel("/trips", map), "Catálogo de Viajes");
  });

  it("computes sessions, bounce rate, admin exclusion, funnel, and destination conversion accurately", () => {
    const views: AnalyticsPageViewLike[] = [
      // Session A: lands on /, browses /trips, views /booking/bariloche-2026 (3 pages -> not bounce)
      {
        id: "v1",
        path: "/",
        timestamp: new Date("2026-07-15T14:00:00Z"),
        sessionId: "sess-a",
        role: "visitor",
        deviceType: "mobile",
        browser: "Chrome",
        source: "Instagram",
      },
      {
        id: "v2",
        path: "/trips",
        timestamp: new Date("2026-07-15T14:02:00Z"),
        sessionId: "sess-a",
        role: "visitor",
        deviceType: "mobile",
        browser: "Chrome",
        source: "Instagram",
      },
      {
        id: "v3",
        path: "/booking/bariloche-2026",
        timestamp: new Date("2026-07-15T14:05:00Z"),
        sessionId: "sess-a",
        role: "visitor",
        deviceType: "mobile",
        browser: "Chrome",
        source: "Instagram",
      },
      // Session B: single page bounce on /flyers
      {
        id: "v4",
        path: "/flyers",
        timestamp: new Date("2026-07-14T11:00:00Z"),
        sessionId: "sess-b",
        role: "visitor",
        deviceType: "desktop",
        browser: "Safari",
        source: "Google",
      },
      // Admin view (should be excluded when includeAdminTraffic is false)
      {
        id: "v5",
        path: "/admin/dashboard",
        timestamp: new Date("2026-07-15T16:00:00Z"),
        sessionId: "sess-admin",
        role: "admin",
        deviceType: "desktop",
        browser: "Chrome",
        source: "Directo",
      },
      // Previous 7d period view (for delta calculation)
      {
        id: "v6",
        path: "/",
        timestamp: new Date("2026-07-05T10:00:00Z"),
        sessionId: "sess-prev",
        role: "visitor",
      },
    ];

    const activeUsers: AnalyticsPresenceLike[] = [
      {
        sessionId: "sess-a",
        path: "/booking/bariloche-2026",
        role: "visitor",
        lastSeen: new Date("2026-07-15T18:28:00Z"),
      },
      {
        sessionId: "sess-stale",
        path: "/",
        role: "visitor",
        lastSeen: new Date("2026-07-15T18:00:00Z"), // > 5 min old -> filtered out
      },
      {
        sessionId: "sess-admin",
        path: "/admin/dashboard/analytics",
        role: "admin",
        lastSeen: new Date("2026-07-15T18:29:00Z"),
      },
    ];

    const report = computeAnalyticsReport({
      allViews: views,
      activeUsers,
      tours: TOURS,
      reservations: RESERVATIONS,
      range: "7d",
      includeAdminTraffic: false,
      now: NOW,
    });

    assert.equal(report.kpis.activeNow, 2); // stale filtered out
    assert.equal(report.kpis.activePublicNow, 1);
    assert.equal(report.kpis.activeStaffNow, 1);
    assert.equal(report.kpis.totalViews, 4); // admin view excluded
    assert.equal(report.kpis.adminViewsExcludedCount, 1);
    assert.equal(report.kpis.uniqueSessions, 2);
    assert.equal(report.kpis.pagesPerSession, 2);
    assert.equal(report.kpis.bounceRatePct, 50); // 1 of 2 sessions bounced
    assert.equal(report.kpis.bookingPageViews, 1);
    assert.equal(report.kpis.reservationsInPeriod, 1);
    assert.equal(report.kpis.bookingConversionPct, 100);
    assert.equal(report.kpis.viewsDeltaPct, 300); // 4 vs 1

    assert.equal(report.topDestinations.length, 1);
    assert.equal(report.topDestinations[0].destination, "Bariloche Nieve");
    assert.equal(report.topDestinations[0].reservationsCount, 1);
    assert.equal(report.topDestinations[0].conversionPct, 100);

    assert.equal(report.sourcesBreakdown[0].label, "Instagram");
    assert.equal(report.sourcesBreakdown[0].count, 3);
  });
});
