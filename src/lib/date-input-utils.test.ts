import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatDateMaskInput,
  formatDateToDdMmYyyy,
  parseMaskedDate,
  isoStringToLocalDate,
  localDateToIsoString,
} from "./date-input-utils";

describe("date-input-utils", () => {
  it("auto-inserts slashes while typing dd/mm/aaaa forward and respects backspace", () => {
    assert.equal(formatDateMaskInput("1", ""), "1");
    assert.equal(formatDateMaskInput("15", "1"), "15/");
    assert.equal(formatDateMaskInput("15/0", "15/"), "15/0");
    assert.equal(formatDateMaskInput("15/03", "15/0"), "15/03/");
    assert.equal(formatDateMaskInput("15/03/1995", "15/03/199"), "15/03/1995");
    // Truncates extra digits beyond 8
    assert.equal(formatDateMaskInput("15/03/19959", "15/03/1995"), "15/03/1995");

    // Deleting trailing slash does NOT immediately re-append it
    assert.equal(formatDateMaskInput("15", "15/"), "15");
    assert.equal(formatDateMaskInput("15/03", "15/03/"), "15/03");
  });

  it("supports shorthand slash entry and pasted ISO or raw digits", () => {
    assert.equal(formatDateMaskInput("5/", "5"), "05/");
    assert.equal(formatDateMaskInput("05/3/", "05/3"), "05/03/");
    assert.equal(formatDateMaskInput("1995-03-15", ""), "15/03/1995");
    assert.equal(formatDateMaskInput("15031995", ""), "15/03/1995");
  });

  it("validates real calendar dates including leap years and year bounds", () => {
    const valid = parseMaskedDate("15/03/1995");
    assert.equal(valid.status, "valid");
    assert.equal(formatDateToDdMmYyyy(valid.date), "15/03/1995");

    // Leap year valid vs non-leap year invalid
    assert.equal(parseMaskedDate("29/02/2024").status, "valid");
    assert.equal(parseMaskedDate("29/02/2025").status, "invalid");
    assert.equal(parseMaskedDate("31/04/2025").status, "invalid");
    assert.equal(parseMaskedDate("15/13/2025").status, "invalid");

    // Year bounds respected
    assert.equal(parseMaskedDate("15/03/1850", { fromYear: 1920, toYear: 2026 }).status, "invalid");
    assert.equal(parseMaskedDate("15/03/1990", { fromYear: 1920, toYear: 2026 }).status, "valid");

    // Empty and incomplete states
    assert.equal(parseMaskedDate("").status, "empty");
    assert.equal(parseMaskedDate("15/03/19").status, "incomplete");
  });

  it("converts cleanly between YYYY-MM-DD ISO strings and local Dates without timezone drift", () => {
    const d = isoStringToLocalDate("2027-01-17");
    assert.ok(d);
    assert.equal(formatDateToDdMmYyyy(d), "17/01/2027");
    assert.equal(localDateToIsoString(d), "2027-01-17");
    assert.equal(isoStringToLocalDate(""), undefined);
    assert.equal(isoStringToLocalDate("2025-02-30"), undefined);
  });
});
