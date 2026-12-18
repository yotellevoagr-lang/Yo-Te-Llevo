import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLiveBroadcastShareUrl,
  buildLiveBroadcastWhatsAppText,
  computeSpinCountdown,
  MAX_ANNOUNCEMENT_LEN,
  MAX_LIVE_SAMPLE_BALLS,
  MAX_LIVE_WINNERS,
  resolveSpectatorPhase,
  sanitizeLiveBroadcastState,
  sanitizeStudioTheme,
  type LiveBroadcastState,
} from "./tombola-live-utils";

test("resolveSpectatorPhase syncs spinning, extracting, and revealed states accurately over elapsed time", () => {
  const start = 1_000_000;
  // 7s spin -> spinMs = 5850ms, totalMs = 7000ms
  assert.equal(
    resolveSpectatorPhase(
      { phase: "spinning", spinStartedAtMs: start, spinDurationSec: 7 },
      start + 2000
    ),
    "spinning"
  );
  assert.equal(
    resolveSpectatorPhase(
      { phase: "spinning", spinStartedAtMs: start, spinDurationSec: 7 },
      start + 6100
    ),
    "extracting"
  );
  assert.equal(
    resolveSpectatorPhase(
      { phase: "spinning", spinStartedAtMs: start, spinDurationSec: 7 },
      start + 9000
    ),
    "revealed"
  );
  assert.equal(
    resolveSpectatorPhase(
      { phase: "idle", spinStartedAtMs: start, spinDurationSec: 7 },
      start + 20000
    ),
    "idle"
  );
});

test("sanitizeLiveBroadcastState enforces compact bounds on sampleBalls, winners, and announcement", () => {
  const oversized: LiveBroadcastState = {
    status: "live",
    streamId: "LIVE-TEST",
    title: "Sorteo Gigante",
    subtitle: "Premio viaje",
    drawMode: "assigned_number",
    accentColor: "#E95289",
    phase: "spinning",
    spinId: "spin-1",
    spinDurationSec: 99,
    spinStartedAtMs: 123456,
    targetTicket: 7,
    targetName: "Lucía",
    targetSubtitle: "1º Premio",
    totalTickets: 120,
    totalParticipants: 80,
    announcement: "A".repeat(400),
    siteLogoUrl: "",
    sampleBalls: Array.from({ length: 100 }, (_, i) => ({
      ticketNumber: i + 1,
      passengerName: `User ${i + 1}`,
      colorIndex: i % 8,
    })),
    winners: Array.from({ length: 50 }, (_, i) => ({
      order: i + 1,
      mode: "assigned_number",
      ticketNumber: i + 1,
      participantName: `Winner ${i + 1}`,
      drawnAtIso: new Date().toISOString(),
    })),
    startedAtIso: new Date().toISOString(),
    updatedAtIso: new Date().toISOString(),
  };

  const clean = sanitizeLiveBroadcastState(oversized);
  assert.equal(clean.sampleBalls.length, MAX_LIVE_SAMPLE_BALLS);
  assert.equal(clean.winners.length, MAX_LIVE_WINNERS);
  assert.equal(clean.announcement.length, MAX_ANNOUNCEMENT_LEN);
  assert.equal(clean.spinDurationSec, 15);
});

test("buildLiveBroadcastShareUrl and WhatsApp invite build clean public and OBS links", () => {
  assert.equal(
    buildLiveBroadcastShareUrl("https://yotelleveo.com/"),
    "https://yotelleveo.com/raffles/live"
  );
  assert.equal(
    buildLiveBroadcastShareUrl("https://yotelleveo.com", { clean: true, aspect: "9:16" }),
    "https://yotelleveo.com/raffles/live?clean=1&aspect=9%3A16"
  );
  const wa = buildLiveBroadcastWhatsAppText("Viaje a Cataratas", "https://yotelleveo.com/raffles/live");
  assert.ok(wa.includes("Viaje a Cataratas"));
  assert.ok(wa.includes("https://yotelleveo.com/raffles/live"));
});

test("sanitizeLiveBroadcastState preserves https and uploaded image data URLs while rejecting unsafe schemes", () => {
  const base: LiveBroadcastState = {
    status: "live",
    streamId: "LIVE-LOGO",
    title: "Sorteo Logo",
    subtitle: "",
    drawMode: "numbers",
    accentColor: "#E95289",
    phase: "idle",
    spinId: "",
    spinDurationSec: 7,
    spinStartedAtMs: 0,
    targetTicket: null,
    targetName: "",
    targetSubtitle: "",
    totalTickets: 10,
    totalParticipants: 10,
    announcement: "",
    siteLogoUrl: "",
    sampleBalls: [],
    winners: [],
    startedAtIso: new Date().toISOString(),
    updatedAtIso: new Date().toISOString(),
  };

  const dataLogo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB";
  assert.equal(
    sanitizeLiveBroadcastState({ ...base, siteLogoUrl: dataLogo }).siteLogoUrl,
    dataLogo
  );
  assert.equal(
    sanitizeLiveBroadcastState({
      ...base,
      siteLogoUrl: "https://cdn.example.com/logo.png",
    }).siteLogoUrl,
    "https://cdn.example.com/logo.png"
  );
  assert.equal(
    sanitizeLiveBroadcastState({
      ...base,
      siteLogoUrl: "javascript:alert(1)",
    }).siteLogoUrl,
    ""
  );
});

test("computeSpinCountdown emits 3-2-1 during final 3 seconds before extraction and sanitizeStudioTheme falls back cleanly", () => {
  const start = 10_000;
  // 7s spin -> spinMs = 5850ms -> countdown starts at start + 2850ms
  assert.equal(computeSpinCountdown("spinning", start, 7, start + 1000), null);
  assert.equal(computeSpinCountdown("spinning", start, 7, start + 3000), 3);
  assert.equal(computeSpinCountdown("spinning", start, 7, start + 4200), 2);
  assert.equal(computeSpinCountdown("spinning", start, 7, start + 5500), 1);
  assert.equal(computeSpinCountdown("spinning", start, 7, start + 5900), null);
  assert.equal(computeSpinCountdown("idle", start, 7, start + 5500), null);

  assert.equal(sanitizeStudioTheme("tv_blue"), "tv_blue");
  assert.equal(sanitizeStudioTheme("unknown_theme"), "gala_gold");
});


