import { describe, expect, it } from "vitest";
import { combineWords, derivedPeriodProblem, splitsInputs } from "./derived-period";

const day = { name: "Mood", period: "day", aggregation: "average" };

describe("derivedPeriodProblem", () => {
  it("allows the inputs' own period and a longer one", () => {
    expect(derivedPeriodProblem("day", [day], false)).toBeNull();
    for (const p of ["week", "month", "quarter", "year"]) expect(derivedPeriodProblem(p, [day], false)).toBeNull();
  });
  it("refuses splitting, prev, none and mixed periods in plain words", () => {
    expect(derivedPeriodProblem("day", [{ ...day, period: "week" }], false, "entry")).toBe("Its inputs are counted by week, it by day. An entry cannot be split into shorter periods: give it the period of its inputs or a longer one.");
    expect(derivedPeriodProblem("week", [day], true)).toMatch(/cannot reach back/);
    expect(derivedPeriodProblem("week", [{ ...day, aggregation: "none" }], false)).toBe("Mood is set to Aggregation none, so it cannot be combined into a week: set it to sum, average or last value.");
    expect(derivedPeriodProblem("week", [day, { ...day, period: "week" }], false)).toMatch(/different periods/);
  });
  it("names the words and the split", () => {
    expect(splitsInputs("day", "week")).toBe(true);
    expect(splitsInputs("week", "week")).toBe(false);
    expect([combineWords("sum"), combineWords("average"), combineWords("last"), combineWords("none")]).toEqual(["added up", "averaged", "the last value", "not combined"]);
  });
});
