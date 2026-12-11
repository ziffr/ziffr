// Before and after on a seasonal Metric, the edges (GLOSSARY: Analysis, Takeaway; spec 0041, Method `afterDate`; issue 2489): where a
// yearly pattern is told, where it is only said, and the words each case carries. Every expectation is worked by hand in its comment or
// found by a search that shares no code with the Method (exact fractions, every series printed here); none is the code's own output copied.
import { describe, expect, it } from "vitest";
import { fractionOf } from "../exact";
import type { ValueUnit } from "../format";
import type { TakeawayContext } from "../takeaways/takeaway";
import { referenceYearOnYear } from "../test/reference/before-after";
import { exactOf } from "../test/reference/exact";
import { series } from "../test/reference/methods-fixture";
import { afterDate, afterDateTakeaway, seasonTold, type AfterDate, type Row } from "./before-after";

const ctx: TakeawayContext = { style: "1,234.5" };
const unit: ValueUnit = { unit: "", unit_position: "after", decimals: 1 };
const monthStart = (i: number) => new Date(Date.UTC(2024, i, 1)).toISOString().slice(0, 10);
const dayAt = (i: number) => new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10);
const days = (values: number[]) => values.map((value, i) => ({ period: dayAt(i), value }));
const ok = (r: AfterDate | { ok: false; why: string }): AfterDate => {
  if (!r.ok) throw new Error(`no gap: ${r.why}`);
  return r;
};
/** Half-years from January 2020, one row per value. */
const halves = (ys: number[]): Row[] => ys.map((y, i) => ({ period: `${2020 + Math.floor(i / 2)}-${i % 2 ? "07" : "01"}-01`, y: fractionOf(y) }));
const halfPoints = (ys: number[]) => ys.map((value, i) => ({ period: `${2020 + Math.floor(i / 2)}-${i % 2 ? "07" : "01"}-01`, value }));

describe("a yearly pattern told by the misses of the line (seasonTold)", () => {
  // Half-years have two positions in a year, so the groups are the even and the odd rows (k = 2).
  it("passes a ratio exactly at the bar, and not one just above it", () => {
    // 1 9 4 2 2 9 3 2 0 8: the mean is 4 and the slope 0, so the misses are the values less 4: −3 5 0 −2 −2 5 −1 −2 −4 4. Even rows sum to
    // −10, odd rows to 10; between = 10²÷5 + 10²÷5 = 40, all squared misses 104, within = 104 − 40 = 64. The ratio of mean squares is
    // (40 ÷ (2 − 1)) ÷ (64 ÷ (10 − 2)) = 40 ÷ 8 = 5, exactly.
    const rows = halves([1, 9, 4, 2, 2, 9, 3, 2, 0, 8]);
    expect(seasonTold(rows, "half", 5)).toBe(true);
    expect(seasonTold(rows, "half", 4)).toBe(true);
    expect(seasonTold(rows, "half", 6)).toBe(false);
  });
  it("needs 8 degrees of freedom within the positions: 10 values in 2 positions, not 9", () => {
    // A clear alternation (0 and 10 against a mean near 5): ratio far above any bar. 10 rows leave 10 − 2 = 8, 9 rows leave 7.
    expect(seasonTold(halves([0, 10, 0, 10, 0, 10, 0, 10, 0, 10]), "half", 5)).toBe(true);
    expect(seasonTold(halves([0, 10, 0, 10, 0, 10, 0, 10, 0]), "half", 5)).toBe(false);
  });
  it("is not told where the values lie exactly on a line: no miss, so no pattern in the misses", () => {
    expect(seasonTold(halves([1, 3, 5, 7, 9, 11, 13, 15, 17, 19]), "half", 5)).toBe(false);
  });
  it("is not told for a span of one period a year, which has one position", () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ period: `${2010 + i}-01-01`, y: fractionOf(i % 2 ? 10 : 0) }));
    expect(seasonTold(rows, "year", 2)).toBe(false);
  });
});

describe("before and after read year on year, the edges", () => {
  const yearOnYear = (values: number[], start: number) => {
    const got = ok(afterDate(series(values), "month", monthStart(start)));
    const ref = referenceYearOnYear(values.map((v, x) => ({ x, y: exactOf(v) })), start, 12);
    return { got, ref };
  };
  // Found by a search of whole numbers in exact fractions: the squared misses of the changes, 2 · SSE ÷ (changes − 2), stand under the line's
  // SSE ÷ (values − 2) when the values count with n − 2 degrees of freedom (30 values, 18 changes), and no longer with n + 2: the first
  // rule reads them year on year, a rule with n + 2 does not (and the values' misses show no pattern of their own by `SEASON_BAR`).
  it.each([
    [[47, 50, 51, 51, 54, 47, 47, 54, 49, 52, 52, 50, 54, 58, 59, 55, 57, 53, 52, 57, 57, 58, 57, 53, 61, 60, 64, 59, 56, 55, 54, 60, 61]],
    [[52, 53, 56, 56, 54, 46, 49, 49, 53, 56, 58, 51, 52, 55, 55, 55, 53, 51, 53, 53, 58, 56, 61, 53, 58, 59, 58, 64, 61, 58, 59, 56, 58]],
  ])("reads the year-on-year change where the squared misses stand just under the bar (%j)", (values) => {
    const { got, ref } = yearOnYear(values, 30);
    expect(ref, "the reference reads it year on year").not.toBeNull();
    expect(got.yearly).toBe(true);
    expect(got.before).toBe(18);
  });
  it("does not read it year on year where the two squared misses are exactly as large (a series on one straight line: both are 0)", () => {
    const line = Array.from({ length: 33 }, (_, i) => 10 + 2 * i);
    const { got, ref } = yearOnYear(line, 30);
    expect(ref).toBeNull();
    expect(got.yearly).toBe(false);
    expect(got.fits).toBe(true);
    expect(got.gap).toBe(0);
  });
  it("reads half-years against the same half a year before", () => {
    // Every second value 30 above the other, each half-year 2 higher than the one before, plus a small unevenness: the changes from
    // the same half a year before are all near 4, the values wander between two levels.
    const values = Array.from({ length: 12 }, (_, i) => 100 + (i % 2 ? 30 : 0) + 2 * i + [0, 1, -1, 0, 1, -1][i % 6]);
    expect(ok(afterDate(halfPoints(values), "half", "2025-07-01")).yearly).toBe(true);
  });
  it("does not read years against the year before: a year has one period", () => {
    // 0 1 4 9 16 25 36 …: the change from the year before is a straight line (1 3 5 7 …), so it would look like a clear gain if it were read.
    const squares = Array.from({ length: 10 }, (_, i) => ({ period: `${2015 + i}-01-01`, value: i * i }));
    expect(ok(afterDate(squares, "year", "2022-01-01")).yearly).toBe(false);
  });
  it("says it is short of history under 8 changes, and not at exactly 8", () => {
    const pattern = [-5, -8, -4, 0, 2, 0, -6, -3, 2, 3, 10, 40];
    const wobble = [0.3, -0.2, 0.5, -0.4, 0.1, 0.6, -0.5, 0.2, -0.1, 0.4, -0.3, 0.2, -0.6, 0.1, 0.3];
    const seasonal = (months: number) => Array.from({ length: months }, (_, i) => Number((100 + pattern[i % 12] + wobble[(i * 7) % wobble.length]).toFixed(1)));
    // 19 months before the date: 7 changes (months 12 to 18).
    const few = ok(afterDate(series(seasonal(21)), "month", monthStart(19)));
    expect([few.short, few.yearly]).toEqual([true, false]);
    // 20 months before the date: 8 changes, enough.
    const eight = ok(afterDate(series(seasonal(22)), "month", monthStart(20)));
    expect([eight.short, eight.yearly]).toEqual([false, true]);
  });
  it("says it is short of history where no period since the date has a value a year before, however long the history before", () => {
    // 36 months, the date at month 34; months 34 and 35 are set against months 22 and 23, which have no value: no change since the date.
    const values = Array.from({ length: 36 }, (_, i) => (i === 22 || i === 23 ? null : Number((100 + [-5, -8, -4, 0, 2, 0, -6, -3, 2, 3, 10, 40][i % 12] + (i % 5) * 0.1).toFixed(1))));
    const got = ok(afterDate(series(values), "month", monthStart(34)));
    expect([got.short, got.yearly, got.after]).toEqual([true, false, 2]);
  });
});

describe("a pattern too faint to read year on year", () => {
  // Found by a search (exact fractions): the changes are not the closer line, the ratio of the misses by position is under 5 and over 2.
  const faint = [50, 54, 57, 55, 44, 51, 43, 49, 55, 57, 53, 42, 45, 46, 60, 54, 44, 43, 47, 50, 56, 55, 50, 54, 53, 54, 58, 59, 48, 52, 40, 45, 48];
  it("is flagged on the plain reading, and not on a series that has none", () => {
    const got = ok(afterDate(series(faint), "month", monthStart(30)));
    expect([got.yearly, got.maybe, got.short]).toEqual([false, true, false]);
    const wobble = [0.3, -0.2, 0.5, -0.4, 0.1, 0.6, -0.5, 0.2, -0.1, 0.4, -0.3, 0.2, -0.6, 0.1, 0.3];
    const plain = Array.from({ length: 30 }, (_, i) => Number((50 + wobble[i % wobble.length] * 3 + i * 0.1).toFixed(2)));
    expect(ok(afterDate(series(plain), "month", monthStart(27))).maybe).toBe(false);
  });
  it("is said in a caution that names the Metric, the date and a yearly pattern, and the gap is no claim", () => {
    const t = afterDateTakeaway("Sales", series(faint), "month", monthStart(30), unit, ctx);
    expect(t.cautions).toEqual(["The values of Sales before 1 Jul 2026 may have a yearly pattern, too faint to set each period against the same period a year before, so the gap may be that pattern and not a change."]);
    expect(t.sentence).toBe("After 1 Jul 2026, Sales ran about 16.2 % below where its trend pointed (likely between −24.6 % and −7.3 %), but a yearly pattern may be the whole reason, so this is no sign that anything changed.");
    expect(t.numbers!.map((r) => r.label)).toContain("Trend before (per period)");
  });
  it("is said of a daily Metric as a weekly pattern, against the same day a week before", () => {
    const daily = [52, 47, 62, 55, 47, 42, 44, 56, 56, 56, 60, 46, 45, 46, 46, 57, 50, 53, 45, 42, 46, 51, 48, 53, 49, 45, 50, 45, 47, 53, 56];
    const t = afterDateTakeaway("Sales", days(daily), "day", dayAt(28), unit, ctx);
    expect(t.cautions).toEqual(["The values of Sales before 2 Feb 2026 may have a weekly pattern, too faint to set each period against the same period a week before, so the gap may be that pattern and not a change."]);
  });
});

describe("a claim on a pattern too faint to read year on year needs the year-on-year reading to back it (`backed`)", () => {
  // Each series is 30 months before the date and 3 since, found by a search over seeded series (the reading of each part printed beside it):
  // the first has all four parts, each of the others is short of exactly one. Removing any one part from `backed` turns that series true.
  const at = (values: number[]) => ok(afterDate(series(values), "month", monthStart(30)));
  const backed = [55, 54, 50, 49, 47, 43, 45, 45, 46, 49, 52, 55, 55, 54, 55, 54, 52, 50, 47, 47, 48, 50, 53, 53, 54, 53, 51, 45, 46, 46, 50, 51, 52];
  const shortOfHalf = [52, 52, 53, 52, 52, 48, 47, 45, 40, 46, 48, 55, 54, 60, 59, 51, 48, 43, 44, 46, 43, 47, 48, 46, 57, 58, 49, 55, 52, 49, 44, 42, 40];
  const wrongSign = [52, 44, 46, 46, 54, 50, 50, 53, 59, 47, 50, 42, 45, 44, 44, 50, 48, 54, 56, 55, 54, 54, 50, 46, 42, 48, 49, 51, 53, 53, 54, 52, 54];
  const carriesOver = [48, 50, 52, 51, 50, 49, 46, 47, 45, 47, 48, 51, 52, 54, 57, 56, 55, 54, 54, 53, 52, 51, 53, 55, 56, 57, 57, 56, 55, 52, 49, 48, 44];
  const straightLine = [...Array.from({ length: 30 }, (_, i) => 50 + i), 81, 82, 83];
  it("holds where the year-on-year reading points the same way, clears half its range, is not a straight line and does not carry over", () => {
    const got = at(backed);
    expect([got.yearly, got.backed]).toEqual([false, true]);
  });
  it("does not hold where the year-on-year gap is no further from 0 than half its range", () => {
    expect([at(shortOfHalf).yearly, at(shortOfHalf).backed]).toEqual([false, false]);
  });
  it("does not hold where the year-on-year gap points the other way from the plain line's", () => {
    expect([at(wrongSign).yearly, at(wrongSign).backed]).toEqual([false, false]);
  });
  it("does not hold where the misses of the year-on-year line carry over from one period to the next", () => {
    expect([at(carriesOver).yearly, at(carriesOver).backed]).toEqual([false, false]);
  });
  it("does not hold where the year-on-year changes before the date lie exactly on a straight line (nothing to judge a miss by)", () => {
    expect([at(straightLine).yearly, at(straightLine).backed]).toEqual([false, false]);
  });
});

describe("the words of a Takeaway read year on year, or short of history", () => {
  const pattern = [-5, -8, -4, 0, 2, 0, -6, -3, 2, 3, 10, 40];
  const wobble = [0.3, -0.2, 0.5, -0.4, 0.1, 0.6, -0.5, 0.2, -0.1, 0.4, -0.3, 0.2, -0.6, 0.1, 0.3];
  const NOTE = "Sales repeats a pattern through the year, so each period is set against the same period a year before, and the way that difference had been moving is carried on, not a straight line through all the values.";
  it("names what is left out for want of a value a year before, and shows no trend row (a year-on-year change has no one trend)", () => {
    const values = Array.from({ length: 36 }, (_, i) => (i === 22 ? null : Number((100 + pattern[i % 12] + wobble[(i * 7) % wobble.length]).toFixed(1))));
    // The date is month 34; of the 2 months since, month 34 is set against month 22, which has no value.
    const t = afterDateTakeaway("Sales", series(values), "month", monthStart(34), unit, ctx);
    expect(t.notes).toEqual([NOTE, "The 1 month since 1 Nov 2026 with no value a year before are left out."]);
    expect(t.numbers!.map((r) => r.label)).toEqual(["Method", "Date", "Periods before", "Periods after", "Where the trend pointed (average)", "What it was (average)", "Difference", "Likely between", "Typical miss"]);
  });
  it("says, where the change from year to year lies exactly on a line, that the range may be too sure", () => {
    const values = Array.from({ length: 36 }, (_, i) => 100 + pattern[i % 12]);
    const t = afterDateTakeaway("Sales", series(values), "month", monthStart(34), unit, ctx);
    expect(t.sentence).toBe("After 1 Nov 2026, Sales ran exactly where its change from a year before pointed (likely between ±0.0 and ±0.0; that range includes zero).");
    expect(t.cautions).toEqual(["The change from year to year before 1 Nov 2026 lies exactly on a straight line, so the range has no spread to go by and may be too sure."]);
    expect(t.notes).toEqual([NOTE]);
  });
  it("says there is too little history where a pattern may be the whole reason and the misses run in swings", () => {
    // A cosine of amplitude 20 peaking in December, 14 months before 1 Mar 2025 (2 changes), with a small unevenness.
    const values = Array.from({ length: 16 }, (_, i) => Math.round((100 + 20 * Math.cos((2 * Math.PI * ((i % 12) - 11)) / 12) + wobble[i % wobble.length] * 4) * 10) / 10);
    const t = afterDateTakeaway("Sales", series(values), "month", "2025-03-01", unit, ctx);
    expect(t.cautions[0]).toBe("There is too little history to separate a yearly pattern from a change: Sales needs a year and 8 more periods of values before 1 Mar 2025, and until then no change is claimed.");
    expect(t.sentence).toMatch(/but a yearly pattern may be the whole reason, so this is no sign that anything changed\.$/);
  });
});

describe("a yearly reading whose spread is too large to be a number", () => {
  it("says so (huge) instead of a gap, where the squared misses of the changes pass what a number can hold", () => {
    // Three years of one pattern of the order of 1e160, each year a step above the one before by a growing amount (year² · 1e160): the pattern
    // is told, the changes from year to year step from 1e160 to 3e160 and miss their line by about 1e160, whose square is no number.
    const pattern = [-5, -8, -4, 0, 2, 0, -6, -3, 2, 3, 10, 40];
    const values = Array.from({ length: 36 }, (_, i) => (pattern[i % 12] + Math.floor(i / 12) ** 2) * 1e160);
    expect(afterDate(series(values), "month", monthStart(34))).toEqual({ ok: false, why: "huge" });
  });
});

describe("too little history for a Metric with a season: no claim, whether or not the misses carry over", () => {
  // Misses that swing up and down every period do not carry over, so the old rule (a claim held back only where they carry over) would
  // have called a rise of 20 a change; a season cannot be told from a change with 20 weeks (under 52 and 3) before the date, so nothing is claimed.
  const swing = (i: number) => (i % 2 === 0 ? 1 : -1) * 2;
  const weekAt = (i: number) => new Date(Date.UTC(2025, 0, 6 + 7 * i)).toISOString().slice(0, 10);
  const weeks = Array.from({ length: 24 }, (_, i) => ({ period: weekAt(i), value: 100 + swing(i) + (i >= 20 ? 20 : 0) }));
  it("weekly: 20 weeks before the date and a rise of 20 says the range, the caution and no claim", () => {
    const t = afterDateTakeaway("Visits", weeks, "week", weekAt(20), unit, ctx);
    expect(ok(afterDate(weeks, "week", weekAt(20))).short).toBe(true);
    expect(t.sentence).toMatch(/but a yearly pattern may be the whole reason, so this is no sign that anything changed\.$/);
    expect(t.sentence).not.toMatch(/about 1 case in 20/);
    expect(t.cautions[0]).toMatch(/^There is too little history to separate a yearly pattern from a change: Visits needs a year and 8 more periods of values before/);
  });
  it("monthly: 12 months before the date and a rise of 20 says the same", () => {
    const values = Array.from({ length: 14 }, (_, i) => 100 + swing(i) + (i >= 12 ? 20 : 0));
    const t = afterDateTakeaway("Sales", series(values), "month", monthStart(12), unit, ctx);
    expect(t.sentence).toMatch(/no sign that anything changed\.$/);
    expect(t.cautions[0]).toBe("There is too little history to separate a yearly pattern from a change: Sales needs a year and 8 more periods of values before 1 Jan 2025, and until then no change is claimed.");
  });
  it("a year and 8 periods before the date: read like with like again", () => {
    const values = Array.from({ length: 22 }, (_, i) => 100 + swing(i) + (i >= 20 ? 20 : 0));
    expect(ok(afterDate(series(values), "month", monthStart(20))).short).toBe(false);
  });
});
