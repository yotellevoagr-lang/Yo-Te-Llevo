import test from "node:test";
import assert from "node:assert/strict";
import {
  computeValiLevelSummary,
  formatItineraryForShare,
  formatPackingListForShare,
  isWardrobeOptionUnlocked,
  normalizeValiPassport,
  resolveEffectiveValiOutfit,
  unlockStampInState,
} from "./vali-passport-utils";

test("Vali Stage 3 Passport, Wardrobe & Shareable Plans", async (t) => {
  await t.test("unlocks stamps idempotently and computes traveler levels accurately", () => {
    let state = normalizeValiPassport({});
    assert.equal(computeValiLevelSummary(state).level, 1);
    assert.equal(computeValiLevelSummary(state).title, "Viajero Curioso");

    const r1 = unlockStampInState(state, "first-chat");
    assert.ok(r1.newlyUnlocked);
    state = r1.next;

    // Duplicate unlock returns null and does not double-count XP
    const dup = unlockStampInState(state, "first-chat");
    assert.equal(dup.newlyUnlocked, null);
    assert.equal(computeValiLevelSummary(dup.next).xp, 20);

    state = unlockStampInState(state, "packing-pro").next;
    const lvl2 = computeValiLevelSummary(state);
    assert.equal(lvl2.xp, 45);
    assert.equal(lvl2.level, 2);
    assert.equal(lvl2.title, "Explorador");

    state = unlockStampInState(state, "widget-collector").next;
    state = unlockStampInState(state, "destination-scout").next;
    const lvl2b = computeValiLevelSummary(state);
    assert.equal(lvl2b.xp, 90);
    assert.equal(lvl2b.level, 2);

    state = unlockStampInState(state, "joke-lover").next;
    const lvl3 = computeValiLevelSummary(state);
    assert.equal(lvl3.xp, 115);
    assert.equal(lvl3.level, 3);
    assert.equal(lvl3.title, "Aventurero Pro");
    assert.equal(lvl3.totalStamps, 13);
  });

  await t.test("enforces 5 free starter outfits for guests, XP unlocks for signed-in users, and full access for admins", () => {
    const starterFree = ["auto", "classic", "beach", "winter", "argentina", "explorer", "mashup"] as const;
    for (const id of starterFree) {
      assert.equal(
        isWardrobeOptionUnlocked(id, 0, { isAuthenticated: false, isAdmin: false }),
        true,
        `Guest should have access to starter outfit "${id}"`
      );
    }

    const lockedOutfits = ["party", "gaucho", "pilot", "spa", "festive", "diver", "chef", "tango", "royalty"] as const;
    for (const id of lockedOutfits) {
      // Guest is denied even if high XP is passed
      assert.equal(
        isWardrobeOptionUnlocked(id, 500, { isAuthenticated: false, isAdmin: false }),
        false,
        `Guest must NOT unlock "${id}"`
      );
      // Admin unlocks every outfit at 0 XP
      assert.equal(
        isWardrobeOptionUnlocked(id, 0, { isAuthenticated: true, isAdmin: true }),
        true,
        `Admin must unlock "${id}" at 0 XP`
      );
    }

    // Signed-in client unlocks strictly by XP threshold
    assert.equal(isWardrobeOptionUnlocked("party", 15, { isAuthenticated: true }), false);
    assert.equal(isWardrobeOptionUnlocked("party", 20, { isAuthenticated: true }), true);
    assert.equal(isWardrobeOptionUnlocked("tango", 84, { isAuthenticated: true }), false);
    assert.equal(isWardrobeOptionUnlocked("tango", 85, { isAuthenticated: true }), true);
    assert.equal(isWardrobeOptionUnlocked("royalty", 229, { isAuthenticated: true }), false);
    assert.equal(isWardrobeOptionUnlocked("royalty", 230, { isAuthenticated: true }), true);

    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "classic",
        wardrobeChoice: "auto",
        xp: 0,
        isStaffPanel: false,
        isAuthenticated: false,
      }),
      "classic"
    );

    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "classic",
        wardrobeChoice: "winter",
        xp: 0,
        isStaffPanel: false,
        isAuthenticated: false,
      }),
      "winter"
    );

    // Guest trying to force a locked outfit falls back to autoOutfit
    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "classic",
        wardrobeChoice: "gaucho",
        xp: 200,
        isStaffPanel: false,
        isAuthenticated: false,
      }),
      "classic"
    );

    // Signed-in user with enough XP gets gaucho
    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "classic",
        wardrobeChoice: "gaucho",
        xp: 25,
        isStaffPanel: false,
        isAuthenticated: true,
      }),
      "gaucho"
    );

    // Tornado mashup always renders regardless of auth/XP
    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "classic",
        wardrobeChoice: "mashup",
        xp: 0,
        isStaffPanel: false,
        isAuthenticated: false,
      }),
      "mashup"
    );

    // Admin panel with isAdmin gets pilot at 0 XP
    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "admin",
        wardrobeChoice: "pilot",
        xp: 0,
        isStaffPanel: true,
        isAuthenticated: true,
        isAdmin: true,
      }),
      "pilot"
    );

    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "admin",
        wardrobeChoice: "auto",
        xp: 0,
        isStaffPanel: true,
        isAuthenticated: true,
        isAdmin: true,
      }),
      "admin"
    );
  });

  await t.test("formats packing lists and itineraries cleanly for WhatsApp sharing", () => {
    const packText = formatPackingListForShare(
      [
        { id: "dni", label: "DNI físico", category: "documentos" },
        { id: "abrigo", label: "Campera abrigada", category: "ropa" },
      ],
      { "m1:dni": true },
      "m1"
    );
    assert.ok(packText.includes("✅ DNI físico"));
    assert.ok(packText.includes("⬜ Campera abrigada"));
    assert.ok(packText.includes("YO TE LLEVO"));

    const itinText = formatItineraryForShare([
      { day: "Día 1", title: "Llegada", detail: "Check-in y paseo" },
    ]);
    assert.ok(itinText.includes("Día 1 — Llegada: Check-in y paseo"));
  });
});
