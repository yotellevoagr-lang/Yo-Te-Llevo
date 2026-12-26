import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractMemoryPreferencesFromMessage,
  buildValiMemorySummary,
  buildLocalPackingChecklist,
  detectWidgetPinIntent,
} from "./vali-stage2-utils";

describe("Vali Stage 2 traveler memory & smart actions", () => {
  it("extracts style, party size, budget, and travel month from natural Argentine Spanish", () => {
    const mem1 = extractMemoryPreferencesFromMessage(
      "Hola Vali, somos 4 y buscamos algo de montaña para julio hasta 180 mil"
    );
    assert.equal(mem1.preferredStyle, "montana");
    assert.equal(mem1.passengers, 4);
    assert.equal(mem1.budgetArs, 180000);
    assert.equal(mem1.preferredMonth, "Julio");

    const chips = buildValiMemorySummary(mem1);
    assert.equal(chips.length, 4);
    assert.ok(chips.some((c) => c.includes("4 pasajeros")));
    assert.ok(chips.some((c) => c.includes("180")));
  });

  it("preserves prior memory fields when subsequent messages only update one preference", () => {
    const base = { preferredStyle: "playa" as const, passengers: 2 };
    const updated = extractMemoryPreferencesFromMessage(
      "Preferimos viajar en enero con presupuesto de $250.000",
      base
    );
    assert.equal(updated.preferredStyle, "playa");
    assert.equal(updated.passengers, 2);
    assert.equal(updated.preferredMonth, "Enero");
    assert.equal(updated.budgetArs, 250000);
  });

  it("generates destination-aware local packing checklists", () => {
    const beach = buildLocalPackingChecklist("Qué llevo a la playa en Brasil?");
    assert.ok(beach.some((i) => i.id === "swim"));
    const snow = buildLocalPackingChecklist("Armame la valija para Bariloche en invierno");
    assert.ok(snow.some((i) => i.id === "thermal"));
  });

  it("detects widget pinning intents cleanly", () => {
    assert.equal(detectWidgetPinIntent("Quiero fijar el widget de clima en el inicio"), "weather");
    assert.equal(detectWidgetPinIntent("Poné el widget de cuotas en mi inicio"), "quote");
    assert.equal(detectWidgetPinIntent("Qué destinos tienen?"), null);
  });
});
