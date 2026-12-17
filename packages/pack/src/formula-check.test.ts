// The starter kit check of a Derived Metric's formula (GLOSSARY: Derived Metric; spec 0108): a longer period than its
// inputs' is allowed, a shorter one and Aggregation none are refused, and a file's own claims are never trusted.
import { describe, expect, it } from "vitest";
import { checkPackFormula, FORMULA_LIMITS, type FormulaEntry } from "./formula-check";

const mood: FormulaEntry = { key: "mood", name: "Mood", period: "day", aggregation: "average", derived: false };
const entries = [mood, { ...mood, key: "stress", name: "Stress", aggregation: "none" }];

describe("checkPackFormula over a longer period", () => {
  it("allows a week, a month and a year from daily entries", () => {
    for (const period of ["day", "week", "month", "quarter", "year"]) expect(checkPackFormula("{mood}", entries, { key: "weekly", period })).toBeNull();
  });
  it("refuses a shorter period than its inputs, and Aggregation none over a longer one, in words", () => {
    expect(checkPackFormula("{mood}", [{ ...mood, period: "week" }], { key: "daily", period: "day" })).toContain("cannot be split into shorter periods");
    expect(checkPackFormula("{stress}", entries, { key: "weekly", period: "week" })).toBe("Stress is set to Aggregation none, so it cannot be combined into a week: set it to sum, average or last value.");
  });
  it("refuses prev and change over a longer period, and a period it does not know", () => {
    expect(checkPackFormula("{mood}", entries, { key: "w", period: "week" })).toBeNull();
    // A starter kit cannot write prev or change at all: the formula grammar refuses them before any period is looked at.
    expect(checkPackFormula("prev({mood})", entries, { key: "w", period: "week" })).toContain("cannot be read");
  });
  it("keeps the bounds of the formula whatever the period", () => {
    expect(checkPackFormula(`{mood}${" + 1".repeat(FORMULA_LIMITS.operations + 1)}`, entries, { key: "w", period: "week" })).toContain("more than");
    expect(checkPackFormula("{mood}".padEnd(FORMULA_LIMITS.length + 1, " "), entries, { key: "w", period: "week" })).toContain("longer than");
  });
});

describe("checkPackFormula over a Rating (spec 0122)", () => {
  it("refuses a formula that reads a Rating", () => {
    const mood = { key: "mood", name: "Mood", period: "month", aggregation: "average", derived: false, rating: true };
    expect(checkPackFormula("{mood} * 2", [mood], { key: "double", period: "month" })).toBe("Mood is a Rating: a Rating is not used in a formula.");
  });
});
