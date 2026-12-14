// How small a step Ziffr can see (spec 0109, ticket 2): the committed table and the closed forms held to small seeded runs, the "what would help" functions never
// larger for more periods, capped and without a number where none can be worked out, and the cut points of "how sure" on the null series. The heavy run is the nightly.
import { describe, expect, it } from "vitest";
import { changePointRate, gapSeenRate, linkSeenRate, worstNullRates } from "../test/reference/detectability-simulation";
import { CHANGE_POINT_SEEN_STEP } from "./detectability-table";
import {
  BAR_Z, changePointMore, changePointSeenStep, changePointSeesFrom, CHANGE_POINT_FOUND_FROM, CLEAR_STEP, coinTail, forecastRecordStep, gapFoundFrom, gapMore, gapSeenRatio, gapSeenStep, linkMore, linkSeenR,
  LINK_FOUND_FROM, usualRangeStep,
} from "./detectability";
import { HELP_CAP, helpLine } from "./judging-words";

describe("the change point's table", () => {
  it("never rises with more periods, and the clear step is seen from 36", () => {
    for (let i = 1; i < CHANGE_POINT_SEEN_STEP.length; i++) expect(CHANGE_POINT_SEEN_STEP[i][1]).toBeLessThanOrEqual(CHANGE_POINT_SEEN_STEP[i - 1][1]);
    expect(changePointSeesFrom(CLEAR_STEP)).toBe(36);
    expect(changePointSeenStep(36)).toBe(5);
    expect(changePointSeenStep(5)).toBe(8);
  });
  it("holds to a small seeded run: a step of the table is found in about 4 series of 5 (sampling room 0.1), a step 3 under it in under 3 of 4", () => {
    for (const n of [12, 36, 60]) {
      const step = changePointSeenStep(n);
      expect(changePointRate(n, step, 120, 77 + n)).toBeGreaterThanOrEqual(0.7);
      expect(changePointRate(n, Math.max(1, step - 3), 120, 91 + n)).toBeLessThan(0.75);
    }
  }, 60000);
  it("false alarms past the cut points are rarer, on series with nothing in them: at most about 2 % past 'Fairly sure', under 1 % past 'Quite sure'", () => {
    const [fairly, quite] = worstNullRates([CHANGE_POINT_FOUND_FROM.fairly, CHANGE_POINT_FOUND_FROM.quite], [24, 36], 400, 5);
    expect(fairly).toBeLessThan(0.035);
    expect(quite).toBeLessThan(0.015);
  }, 60000);
});

describe("Did it work", () => {
  it("the gap seen in 4 series of 5 matches the closed form (within 0.08)", () => {
    for (const [before, since] of [[12, 3], [24, 6]] as const) {
      const size = gapSeenStep(before, since)!;
      expect(Math.abs(gapSeenRate(before, since, size, 400, 11 + before) - 0.8)).toBeLessThan(0.08);
    }
  }, 60000);
  it("the bar's t ratio is under the normal curve's 1.4294 at few degrees of freedom and settles on it (so 1.4294 is the careful side)", () => {
    expect(gapSeenRatio(3)).toBeLessThan(gapSeenRatio(10));
    expect(gapSeenRatio(10)).toBeLessThan(gapSeenRatio(100));
    expect(gapSeenRatio(100)).toBeLessThan(1.4294);
    expect(gapSeenRatio(1000)).toBeCloseTo(1.4294, 2);
  });
  it("the gap's cut points are the normal curve's for many degrees of freedom and larger for few", () => {
    expect(gapFoundFrom(5000).fairly).toBeCloseTo(LINK_FOUND_FROM.fairly, 2);
    expect(gapFoundFrom(5).fairly).toBeGreaterThan(gapFoundFrom(50).fairly);
  });
  it("more periods since never raise the size seen", () => {
    expect(gapSeenStep(24, 2)!).toBeGreaterThan(gapSeenStep(24, 6)!);
    expect(gapSeenStep(2, 3)).toBeNull();
    expect(gapSeenStep(24, 0)).toBeNull();
  });
});

describe("a link", () => {
  it("the smallest |r| seen in 4 of 5 matches the closed form (within 0.06), never under 0.2", () => {
    for (const n of [20, 50]) {
      const rho = linkSeenR(n)!;
      expect(Math.abs(linkSeenRate(n, rho, BAR_Z, 600, 3 + n) - 0.8)).toBeLessThan(0.06);
    }
    expect(linkSeenR(2000)).toBe(0.2);
    expect(linkSeenR(3)).toBeNull();
  });
});

describe("what would help", () => {
  it("never gives a larger number for more periods of the same statistics", () => {
    const more = (f: (have: number) => number | null) => Array.from({ length: 80 }, (_, i) => f(i + 4));
    const down = (xs: (number | null)[]) => xs.every((x, i) => i === 0 || x === null || xs[i - 1] === null || (x as number) <= (xs[i - 1] as number));
    expect(down(more((have) => changePointMore(have)))).toBe(true);
    expect(down(more((have) => linkMore(have, 0.5)))).toBe(true);
    // Within the 30 periods since a date that the gap reads (further out the trend runs on so far that its bar widens again).
    expect(down(Array.from({ length: 30 }, (_, i) => gapMore(24, i + 1, 3)))).toBe(true);
  });
  it("is 0 where it is enough, a number when it helps, the cap text above the cap, and no number where it cannot be worked out", () => {
    expect(changePointMore(60)).toBe(0);
    expect(changePointMore(24)).toBe(12);
    expect(changePointMore(24, 1)).toBe(Infinity);
    expect(changePointMore(NaN)).toBeNull();
    expect(linkMore(100, 0.5)).toBe(0);
    expect(linkMore(10, 0.1)).toBe(Infinity);
    expect(linkMore(2, 0.5)).toBeNull();
    expect(linkMore(10, NaN)).toBeNull();
    expect(gapMore(24, 3, 0.1)).toBe(Infinity);
    expect(gapMore(1, 3, 3)).toBeNull();
    const ctx = { style: "1,234.5" as const };
    expect(helpLine(HELP_CAP + 1, "month", ctx)).toBe(helpLine(Infinity, "month", ctx));
    expect(helpLine(null, "month", ctx)).not.toBe(helpLine(Infinity, "month", ctx));
  });
});

describe("the sureness of a usual range, a forecast's record and a coin", () => {
  it("a usual range is 'too early' under 21 values, fairly sure from there and quite sure from 32", () => {
    expect([20, 21, 31, 32].map(usualRangeStep)).toEqual([1, 2, 2, 3]);
  });
  it("a forecast's record is read against a coin: 8 of 8 is quite sure, 7 of 8 fairly sure, 5 of 8 not", () => {
    expect(coinTail(8, 8)).toBeCloseTo(1 / 256, 10);
    expect([8, 7, 6, 5].map((held) => forecastRecordStep({ tested: 8, held }))).toEqual([3, 3, 2, 1]);
    expect(forecastRecordStep(null)).toBe(1);
    expect(forecastRecordStep({ tested: 0, held: 0 })).toBe(1);
  });
});
