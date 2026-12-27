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
    const lvl3 = computeValiLevelSummary(state);
    assert.equal(lvl3.xp, 90);
    assert.equal(lvl3.level, 3);
    assert.equal(lvl3.title, "Aventurero Pro");
  });

  await t.test("unlocks all Vali wardrobe outfits and respects explicit choice even on staff panels", () => {
    assert.equal(isWardrobeOptionUnlocked("beach", 0), true);
    assert.equal(isWardrobeOptionUnlocked("winter", 0), true);
    assert.equal(isWardrobeOptionUnlocked("party", 0), true);
    assert.equal(isWardrobeOptionUnlocked("gaucho", 0), true);
    assert.equal(isWardrobeOptionUnlocked("pilot", 0), true);
    assert.equal(isWardrobeOptionUnlocked("argentina", 0), true);
    assert.equal(isWardrobeOptionUnlocked("spa", 0), true);
    assert.equal(isWardrobeOptionUnlocked("festive", 0), true);
    assert.equal(isWardrobeOptionUnlocked("diver", 0), true);
    assert.equal(isWardrobeOptionUnlocked("chef", 0), true);

    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "classic",
        wardrobeChoice: "auto",
        xp: 0,
        isStaffPanel: false,
      }),
      "classic"
    );

    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "classic",
        wardrobeChoice: "winter",
        xp: 0,
        isStaffPanel: false,
      }),
      "winter"
    );

    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "classic",
        wardrobeChoice: "gaucho",
        xp: 0,
        isStaffPanel: false,
      }),
      "gaucho"
    );

    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "admin",
        wardrobeChoice: "pilot",
        xp: 0,
        isStaffPanel: true,
      }),
      "pilot"
    );

    assert.equal(
      resolveEffectiveValiOutfit({
        autoOutfit: "admin",
        wardrobeChoice: "auto",
        xp: 0,
        isStaffPanel: true,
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
