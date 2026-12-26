import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  normalizePinnedWidgets,
  togglePinnedWidgetList,
  pinWidgetInList,
  reorderPinnedWidgetList,
} from "./home-widgets-store";

describe("home-widgets-store pure helpers", () => {
  it("normalizes unknown, duplicate, or invalid widget IDs safely", () => {
    assert.deepEqual(
      normalizePinnedWidgets(["countdown", "invalid", "countdown", "weather", 42]),
      ["countdown", "weather"]
    );
    assert.deepEqual(normalizePinnedWidgets(null), []);
  });

  it("toggles and pins widgets idempotently", () => {
    const afterPin = pinWidgetInList([], "countdown");
    assert.deepEqual(afterPin, ["countdown"]);
    assert.deepEqual(pinWidgetInList(afterPin, "countdown"), ["countdown"]);

    const afterToggleAdd = togglePinnedWidgetList(afterPin, "weather");
    assert.deepEqual(afterToggleAdd, ["countdown", "weather"]);

    const afterToggleRemove = togglePinnedWidgetList(afterToggleAdd, "countdown");
    assert.deepEqual(afterToggleRemove, ["weather"]);
  });

  it("reorders pinned widgets safely within bounds", () => {
    const start = ["countdown", "weather", "quote"] as const;
    assert.deepEqual(reorderPinnedWidgetList([...start], "quote", "up"), [
      "countdown",
      "quote",
      "weather",
    ]);
    assert.deepEqual(reorderPinnedWidgetList([...start], "countdown", "up"), [
      "countdown",
      "weather",
      "quote",
    ]);
    assert.deepEqual(reorderPinnedWidgetList([...start], "countdown", "down"), [
      "weather",
      "countdown",
      "quote",
    ]);
  });
});
