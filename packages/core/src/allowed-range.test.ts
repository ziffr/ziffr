// The Allowed range function (GLOSSARY: Allowed range; spec 0107): the one comparison, and the checks of what was sent.
import { describe, expect, it } from "vitest";
import { ALLOWED_RANGE_LIMIT, cleanAllowedRange, expectedOutside, hasRange, judgeAgainstRange, OUTSIDE_RANGE_REASON, rangeOf, rangeWords } from "./allowed-range";

describe("judgeAgainstRange", () => {
  const r = { min: 0, max: 100 };
  it("says inside on both ends and between, with no reason", () => {
    for (const v of [0, 50, 100, 0.0001, 99.9999]) expect(judgeAgainstRange(r, v)).toEqual({ verdict: "inside", reason: null });
  });
  it("says below or above, with the plain reason", () => {
    expect(judgeAgainstRange(r, -0.0001)).toEqual({ verdict: "below", reason: OUTSIDE_RANGE_REASON });
    expect(judgeAgainstRange(r, 100.0001)).toEqual({ verdict: "above", reason: OUTSIDE_RANGE_REASON });
    expect(OUTSIDE_RANGE_REASON).toBe("outside the allowed range");
  });
  it("is open on a side with no end, and on both with none", () => {
    expect(judgeAgainstRange({ min: 0, max: null }, 1e12).verdict).toBe("inside");
    expect(judgeAgainstRange({ min: 0, max: null }, -1).verdict).toBe("below");
    expect(judgeAgainstRange({ min: null, max: 5 }, -1e12).verdict).toBe("inside");
    expect(judgeAgainstRange({ min: null, max: 5 }, 6).verdict).toBe("above");
    expect(judgeAgainstRange({ min: null, max: null }, 7).verdict).toBe("inside");
  });
  it("treats a negative range and an end at zero correctly", () => {
    expect(judgeAgainstRange({ min: -10, max: -1 }, -5).verdict).toBe("inside");
    expect(judgeAgainstRange({ min: -10, max: -1 }, 0).verdict).toBe("above");
    expect(judgeAgainstRange({ min: 0, max: 0 }, 0).verdict).toBe("inside");
  });
  it("never lets a number that is not finite inside", () => {
    for (const v of [NaN, Infinity, -Infinity]) expect(judgeAgainstRange({ min: null, max: null }, v).verdict).not.toBe("inside");
  });
});

describe("rangeOf and rangeWords", () => {
  it("reads a row's ends as numbers, and anything unreadable as no end", () => {
    expect(rangeOf({ allowed_min: "0", allowed_max: 100 })).toEqual({ min: 0, max: 100 });
    expect(rangeOf({ allowed_min: null, allowed_max: undefined })).toEqual({ min: null, max: null });
    expect(rangeOf({ allowed_min: "abc", allowed_max: "" })).toEqual({ min: null, max: null });
    expect(rangeOf(null)).toEqual({ min: null, max: null });
    expect(hasRange({ min: null, max: null })).toBe(false);
    expect(hasRange({ min: 0, max: null })).toBe(true);
  });
  it("says the range in words", () => {
    expect(rangeWords({ min: 1, max: 5 })).toBe("1 to 5");
    expect(rangeWords({ min: 0, max: null })).toBe("at least 0");
    expect(rangeWords({ min: null, max: 9 })).toBe("at most 9");
    expect(rangeWords({ min: null, max: null })).toBe("");
  });
});

describe("cleanAllowedRange", () => {
  it("takes numbers, numeric text and no end", () => {
    expect(cleanAllowedRange(0, 100)).toEqual({ range: { min: 0, max: 100 } });
    expect(cleanAllowedRange("1.5", "2")).toEqual({ range: { min: 1.5, max: 2 } });
    expect(cleanAllowedRange(null, undefined)).toEqual({ range: { min: null, max: null } });
    expect(cleanAllowedRange("", 3)).toEqual({ range: { min: null, max: 3 } });
    expect(cleanAllowedRange(4, 4)).toEqual({ range: { min: 4, max: 4 } });
  });
  it("refuses what is not a finite number, in words", () => {
    for (const bad of [NaN, Infinity, -Infinity, "abc", " ", {}, [], true, "1e999"]) expect(cleanAllowedRange(bad, null).problem, String(bad)).toBe("An allowed range end must be a number.");
    expect(cleanAllowedRange(null, NaN).problem).toBe("An allowed range end must be a number.");
  });
  it("refuses a number that is too big, at the limit and not above it", () => {
    expect(cleanAllowedRange(ALLOWED_RANGE_LIMIT, null).range).toBeDefined();
    expect(cleanAllowedRange(null, -ALLOWED_RANGE_LIMIT).range).toBeDefined();
    expect(cleanAllowedRange(ALLOWED_RANGE_LIMIT * 10, null).problem).toMatch(/between/);
    expect(cleanAllowedRange(null, -ALLOWED_RANGE_LIMIT * 10).problem).toMatch(/between/);
  });
  it("refuses the lowest above the highest", () => {
    expect(cleanAllowedRange(5, 4).problem).toBe("The lowest allowed is above the highest allowed.");
  });
});

describe("expectedOutside", () => {
  it("is true only for a number outside, never for a missing one", () => {
    const r = { min: 0, max: 100 };
    expect(expectedOutside(r, 101)).toBe(true);
    expect(expectedOutside(r, -1)).toBe(true);
    expect(expectedOutside(r, 100)).toBe(false);
    expect(expectedOutside(r, null)).toBe(false);
    expect(expectedOutside(r, undefined)).toBe(false);
    expect(expectedOutside({ min: null, max: null }, 1e9)).toBe(false);
  });
});
