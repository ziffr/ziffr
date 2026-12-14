// The Allowed range as people and programs see it (GLOSSARY: Allowed range; spec 0107, #2583): the switch starts off, the count
// of recorded values outside, and what an API answer says to a key that may not read values.
import { describe, expect, it } from "vitest";
import { ALLOWED_RANGE_ON_FOR_PEOPLE, apiAllowedRange, assertRangeOnForPeople, countOutside } from "./allowed-range-view";

describe("countOutside", () => {
  it("counts values below the lowest and above the highest, and none without a range", () => {
    const v = [{ value: -1 }, { value: 0 }, { value: 50 }, { value: 100 }, { value: 101 }];
    expect(countOutside({ min: 0, max: 100 }, v)).toBe(2);
    expect(countOutside({ min: 0, max: null }, v)).toBe(1);
    expect(countOutside({ min: null, max: null }, v)).toBe(0);
  });
});

describe("apiAllowedRange", () => {
  const m = { allowed_min: 0, allowed_max: 10 };
  it("says nothing while the range is off for people, and refuses a write", () => {
    if (ALLOWED_RANGE_ON_FOR_PEOPLE) return;
    expect(apiAllowedRange(m, true)).toEqual({});
    expect(() => assertRangeOnForPeople()).toThrow(/not available yet/);
  });
  it("gives status only, never numbers, to a caller who may not read values (when on)", () => {
    if (!ALLOWED_RANGE_ON_FOR_PEOPLE) return;
    expect(apiAllowedRange(m, false)).toEqual({ allowed_range: { status: "set" } });
    expect(apiAllowedRange(m, true)).toEqual({ allowed_range: { status: "set", min: 0, max: 10 } });
    expect(apiAllowedRange({ allowed_min: null, allowed_max: null }, true)).toEqual({ allowed_range: { status: "none" } });
    expect(apiAllowedRange({ ...m, formula: "{a}" }, true)).toEqual({});
  });
});
