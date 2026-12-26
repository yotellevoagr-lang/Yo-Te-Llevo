import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateQuickInstallmentQuote,
  detectCircularMouseSpin,
  formatCountdownParts,
  getPwaWelcomeMessage,
  resolveValiOutfit,
  shouldAutoDockValiMobile,
} from "./vali-physics-utils";

describe("Vali 2.0 pure logic & mobile widgets helpers", () => {
  it("resolves contextual Vali outfits for routes, categories, and panels", () => {
    assert.equal(resolveValiOutfit({ panelContext: "admin", pathname: "/admin/dashboard" }), "admin");
    assert.equal(resolveValiOutfit({ panelContext: "employee", pathname: "/employee/dashboard" }), "employee");
    assert.equal(resolveValiOutfit({ pathname: "/raffles" }), "party");
    assert.equal(resolveValiOutfit({ pathname: "/community" }), "community");
    assert.equal(resolveValiOutfit({ pathname: "/vote-zone" }), "vote");
    assert.equal(resolveValiOutfit({ pathname: "/tours", search: "?category=internacional" }), "beach");
    assert.equal(resolveValiOutfit({ pathname: "/tours", search: "?category=nacional" }), "mountain");
    assert.equal(resolveValiOutfit({ pathname: "/" }), "default");
  });

  it("detects rapid circular mouse spins around Vali without false positives", () => {
    const now = 5000;
    // Generate 2 full revolutions (24 steps) in 1200ms
    const spinSamples = Array.from({ length: 24 }, (_, idx) => ({
      angleRad: ((idx / 11) * Math.PI * 2) % (Math.PI * 2) - Math.PI,
      timeMs: now - 1200 + idx * 50,
    }));
    assert.equal(detectCircularMouseSpin(spinSamples, now), true);

    // Straight gentle motion (no full revolutions) should NOT trigger dizzy
    const linearSamples = Array.from({ length: 12 }, (_, idx) => ({
      angleRad: 0.2 + idx * 0.05,
      timeMs: now - 600 + idx * 50,
    }));
    assert.equal(detectCircularMouseSpin(linearSamples, now), false);
  });

  it("auto-docks Vali on mobile during fast scroll or input focus, never on desktop or when chatting", () => {
    assert.equal(
      shouldAutoDockValiMobile({
        viewportWidth: 390,
        scrollSpeedPxPerSec: 360,
        isInputFocused: false,
        isChatOpen: false,
      }),
      true
    );
    assert.equal(
      shouldAutoDockValiMobile({
        viewportWidth: 390,
        scrollSpeedPxPerSec: 0,
        isInputFocused: true,
        isChatOpen: false,
      }),
      true
    );
    assert.equal(
      shouldAutoDockValiMobile({
        viewportWidth: 390,
        scrollSpeedPxPerSec: 400,
        isInputFocused: true,
        isChatOpen: true,
      }),
      false
    );
    assert.equal(
      shouldAutoDockValiMobile({
        viewportWidth: 1440,
        scrollSpeedPxPerSec: 600,
        isInputFocused: true,
        isChatOpen: false,
      }),
      false
    );
  });

  it("builds time-of-day Spanish PWA welcome greetings for Vali", () => {
    const morning = getPwaWelcomeMessage(9, "Lucía Gómez");
    assert.match(morning.greeting, /Buen día, Lucía/);

    const afternoon = getPwaWelcomeMessage(16, null);
    assert.match(afternoon.greeting, /Hola/);

    const night = getPwaWelcomeMessage(22, "Martín");
    assert.match(night.greeting, /Buenas noches, Martín/);
  });

  it("computes mobile countdown parts accurately", () => {
    const now = new Date("2026-06-01T12:00:00Z");
    const future = new Date("2026-06-04T15:30:00Z");
    const parts = formatCountdownParts(future, now);
    assert.equal(parts.days, 3);
    assert.equal(parts.hours, 3);
    assert.equal(parts.minutes, 30);
    assert.equal(parts.isPast, false);

    const past = formatCountdownParts(new Date("2026-05-01T10:00:00Z"), now);
    assert.equal(past.isPast, true);
  });

  it("computes mobile Vali Express installment quote cleanly", () => {
    const quote = calculateQuickInstallmentQuote({
      price: 200000,
      passengers: 2,
      depositPercent: 30,
      installments: 4,
    });
    assert.equal(quote.subtotal, 400000);
    assert.equal(quote.depositAmount, 120000);
    assert.equal(quote.remainingAmount, 280000);
    assert.equal(quote.installmentAmount, 70000);
    assert.equal(quote.perPersonInstallment, 35000);
  });
});
