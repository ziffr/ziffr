// The state and sureness of a result (spec 0109, ticket 1): the rules worked by hand, and one row for every Method and outcome so that
// no claim leaves without exactly one of the three states.
import { describe, expect, it } from "vitest";
import { resolverFrom } from "../compare";
import { correlate } from "../correlation";
import type { ValueUnit } from "../format";
import { changePointTakeaway } from "../methods/change-point";
import { afterDateTakeaway } from "../methods/before-after";
import { spearmanTakeaway } from "../methods/spearman";
import { JANUARY } from "../periods";
import { close, series } from "../test/reference/methods-fixture";
import { metric, months } from "../test/fixtures";
import { atMost, changePointJudgement, combine, forecastSureness, gapJudgement, whatIfSureness, headsUpJudgement, judge, linkJudgement, RESULT_STATES, SEEN_RATIO, usualRangeJudgement, type Judgement } from "./judging";
import { correlationTakeaway, driversTakeaway, stamp, type Takeaway, type TakeawayContext } from "./takeaway";

const ctx: TakeawayContext = { style: "1,234.5" };
const euro: ValueUnit = { unit: "€", unit_position: "after", decimals: 0 };
const monthStart = (i: number) => new Date(Date.UTC(2024, i, 1)).toISOString().slice(0, 10);
const no = { caution: false };

describe("judge", () => {
  it("a found result is 'Not very sure' under 1.25 times its bar, 'Fairly sure' from there, 'Quite sure' from 1.6, and never 'Quite sure' with a caution", () => {
    const f = (ratio: number, caution = false) => judge({ claims: true, ratio, margin: 0, caution });
    expect(f(1.0)).toEqual({ state: "found", sureness: 1 });
    expect(f(1.2499)).toEqual({ state: "found", sureness: 1 });
    expect(f(1.25)).toEqual({ state: "found", sureness: 2 });
    expect(f(1.5999)).toEqual({ state: "found", sureness: 2 });
    expect(f(1.6)).toEqual({ state: "found", sureness: 3 });
    expect(f(1.6, true)).toEqual({ state: "found", sureness: 2 });
    expect(f(1.3, true)).toEqual({ state: "found", sureness: 2 });
    expect(f(1.0, true)).toEqual({ state: "found", sureness: 1 });
    expect(f(Infinity)).toEqual({ state: "found", sureness: 3 });
    // A ratio that is not a number is the careful step.
    expect(f(NaN)).toEqual({ state: "found", sureness: 1 });
  });
  it("a result that claims nothing is 'too early' under a margin of 1, 'nothing' from there, and only 'Quite sure' from 5/3 without a caution; 'too early' is always step 1", () => {
    const n = (margin: number, caution = false) => judge({ claims: false, ratio: 0, margin, caution });
    expect(n(0.9999)).toEqual({ state: "too-early", sureness: 1 });
    expect(n(NaN)).toEqual({ state: "too-early", sureness: 1 });
    expect(n(-1)).toEqual({ state: "too-early", sureness: 1 });
    expect(n(1)).toEqual({ state: "nothing", sureness: 2 });
    expect(n(1.6666)).toEqual({ state: "nothing", sureness: 2 });
    expect(n(5 / 3)).toEqual({ state: "nothing", sureness: 3 });
    expect(n(5 / 3, true)).toEqual({ state: "nothing", sureness: 2 });
    expect(n(Infinity)).toEqual({ state: "nothing", sureness: 3 });
  });
  it("atMost lowers the sureness and never raises it", () => {
    expect(atMost({ state: "found", sureness: 3 }, 2)).toEqual({ state: "found", sureness: 2 });
    expect(atMost({ state: "found", sureness: 1 }, 2)).toEqual({ state: "found", sureness: 1 });
  });
});

describe("a link between two Metrics", () => {
  it("sees a clear link (|r| 0.7) from 14 pairs on, not from 13: atanh(0.7) · √(n − 3) against 1.96 + 0.84", () => {
    // atanh(0.7) = 0.8673; 13 pairs: 0.8673 · √10 = 2.743 < 2.8016; 14 pairs: 0.8673 · √11 = 2.877 ≥ 2.8016.
    const at = (n: number) => linkJudgement({ strength: "cant-tell", r: 0, n, bar: 1.959963984540054, ...no });
    expect(at(13)).toEqual({ state: "too-early", sureness: 1 });
    expect(at(14)).toEqual({ state: "nothing", sureness: 2 });
    // "Quite sure" where a link of |r| 0.5 would show: margin atanh(0.7) ÷ atanh(0.5) = 1.579, √(n − 3) ≥ 1.579 · 2.8016 ÷ 0.8673 = 5.10, so n − 3 ≥ 26.0, from 30 pairs (29 give 5.099).
    expect(at(29)).toEqual({ state: "nothing", sureness: 2 });
    expect(at(30)).toEqual({ state: "nothing", sureness: 3 });
  });
  it("more looks raise the bar, so the same pairs see less: best of 7 delays (bar 2.69) needs 0.8673 · √(n − 3) ≥ 3.5317, n ≥ 20", () => {
    const at = (n: number) => linkJudgement({ strength: "cant-tell", r: 0, n, bar: 2.690109527158867, ...no });
    expect(at(19).state).toBe("too-early");
    expect(at(20).state).toBe("nothing");
  });
  it("too few pairs for the rule, or an r that is not a number, is 'too early', never 'nothing'", () => {
    expect(linkJudgement({ strength: "cant-tell", r: 0.5, n: 3, bar: 1.96, ...no })).toEqual({ state: "too-early", sureness: 1 });
    expect(linkJudgement({ strength: "cant-tell", r: NaN, n: 50, bar: 1.96, ...no })).toEqual({ state: "too-early", sureness: 1 });
  });
  it("a found link: strong r 0.9 on 30 pairs is 3.9 times the bar ('Quite sure'); r 0.71 on 9 pairs only 1.11 times ('Not very sure')", () => {
    // atanh(0.9) = 1.4722 · √27 = 7.650; ÷ 1.96 = 3.90.
    expect(linkJudgement({ strength: "strong", r: 0.9, n: 30, bar: 1.959963984540054, ...no })).toEqual({ state: "found", sureness: 3 });
    // atanh(0.71) = 0.8872 · √6 = 2.173; ÷ 1.96 = 1.109.
    expect(linkJudgement({ strength: "strong", r: 0.71, n: 9, bar: 1.959963984540054, ...no })).toEqual({ state: "found", sureness: 1 });
    // r 0.55 on 20 pairs: 0.6184 · √17 = 2.550; ÷ 1.96 = 1.30.
    expect(linkJudgement({ strength: "moderate", r: 0.55, n: 20, bar: 1.959963984540054, ...no })).toEqual({ state: "found", sureness: 2 });
    expect(linkJudgement({ strength: "strong", r: 0.9, n: 30, bar: 1.959963984540054, caution: true })).toEqual({ state: "found", sureness: 2 });
  });
});

describe("a gap against a trend", () => {
  it("sees a clear step (5 times the usual misses) when about 1.43 times its bar is no more than that", () => {
    expect(SEEN_RATIO).toBeCloseTo(1.4294, 4);
    // With many degrees of freedom the ratio is 1.43 (1.44 at 200). Bar 3, spread 1: sees 4.3, margin 1.16. Bar 3.6: sees 5.2 > 5, margin 0.97.
    const at = (bar: number) => gapJudgement({ claims: false, gap: 0.5, bar, df: 200, spread: 1, blind: false, ...no });
    expect(at(3)).toEqual({ state: "nothing", sureness: 2 });
    expect(at(3.6)).toEqual({ state: "too-early", sureness: 1 });
    // A narrow bar of 2: sees 2.9, margin 1.74 ≥ 1.667.
    expect(at(2)).toEqual({ state: "nothing", sureness: 3 });
    // Few degrees of freedom: t(80 %) ÷ t(97.5 %) is 0.31 at 3, so the check sees 1.31 times the bar (3.9), a clear step still.
    expect(gapJudgement({ claims: false, gap: 0.5, bar: 3, df: 3, spread: 1, blind: false, ...no }).state).toBe("nothing");
  });
  it("is never 'nothing' where the reading cannot be trusted, or there is no width or no ups and downs to go by", () => {
    expect(gapJudgement({ claims: false, gap: 0, bar: 0.1, df: 200, spread: 1, blind: true, ...no }).state).toBe("too-early");
    expect(gapJudgement({ claims: false, gap: 0, bar: 0, df: 200, spread: 1, blind: false, ...no }).state).toBe("too-early");
    expect(gapJudgement({ claims: false, gap: 0, bar: 1, df: 200, spread: 0, blind: false, ...no }).state).toBe("too-early");
  });
  it("a found gap is judged on how many times its bar it clears: 6 on a bar of 2 is 3 times", () => {
    expect(gapJudgement({ claims: true, gap: -6, bar: 2, df: 200, spread: 1, blind: false, ...no })).toEqual({ state: "found", sureness: 3 });
    expect(gapJudgement({ claims: true, gap: 2.6, bar: 2, df: 200, spread: 1, blind: false, ...no })).toEqual({ state: "found", sureness: 2 });
    expect(gapJudgement({ claims: true, gap: 2.2, bar: 2, df: 200, spread: 1, blind: false, ...no })).toEqual({ state: "found", sureness: 1 });
  });
});

describe("a change point", () => {
  const at = (effective: number, found = false, kept: number | null = 0.9) => changePointJudgement({ found, kept, effective, tries: 10, oneIn: 20, ...no });
  it("sees a clear step (5 usual ups and downs) from 36 effective periods (the table), and one of 3 from 60 ('Quite sure')", () => {
    expect(at(24)).toEqual({ state: "too-early", sureness: 1 });
    expect(at(35.9)).toEqual({ state: "too-early", sureness: 1 });
    expect(at(36)).toEqual({ state: "nothing", sureness: 2 });
    expect(at(59)).toEqual({ state: "nothing", sureness: 2 });
    expect(at(60)).toEqual({ state: "nothing", sureness: 3 });
  });
  it("a found change is judged on the gain over the bar: −ln(kept) · (effective − 4) ÷ (2 · ln 200) with 10 dates tried", () => {
    // effective 28: 24 · −ln(kept) over 10.5966. kept 0.45: 19.17, 1.81 times; kept 0.51: 1.525; kept 0.55: 1.354; kept 0.6: 1.157; kept 0.62: 1.083.
    expect(at(28, true, 0.45)).toEqual({ state: "found", sureness: 3 });
    expect(at(28, true, 0.51)).toEqual({ state: "found", sureness: 2 });
    expect(at(28, true, 0.55)).toEqual({ state: "found", sureness: 2 });
    expect(at(28, true, 0.6)).toEqual({ state: "found", sureness: 1 });
    expect(at(28, true, 0.62)).toEqual({ state: "found", sureness: 1 });
    expect(at(28, true, 0)).toEqual({ state: "found", sureness: 3 });
    expect(at(28, false, null).state).toBe("too-early");
  });
});

describe("a Heads-up and several rows", () => {
  it("a Heads-up is found; at or under 1 in 1000 'Quite sure', at or under 1 in 200 'Fairly sure', else 'Not very sure'", () => {
    expect(headsUpJudgement(0.001)).toEqual({ state: "found", sureness: 3 });
    expect(headsUpJudgement(0.0011)).toEqual({ state: "found", sureness: 2 });
    expect(headsUpJudgement(0.005)).toEqual({ state: "found", sureness: 2 });
    expect(headsUpJudgement(0.0051)).toEqual({ state: "found", sureness: 1 });
  });
  it("rows: the first that found something; 'nothing' only if every row says so, at the lowest step; else 'too early'; no rows, none", () => {
    const [f2, f3, n2, n3, t] = [{ state: "found", sureness: 2 }, { state: "found", sureness: 3 }, { state: "nothing", sureness: 2 }, { state: "nothing", sureness: 3 }, { state: "too-early", sureness: 1 }] as Judgement[];
    expect(combine([])).toBeNull();
    expect(combine([n3, f2, f3])).toEqual(f2);
    expect(combine([n3, n2])).toEqual({ state: "nothing", sureness: 2 });
    expect(combine([n3, t])).toEqual({ state: "too-early", sureness: 1 });
    expect(combine([t])).toEqual({ state: "too-early", sureness: 1 });
  });
});

// ---- one row for every Method and outcome: each answer has one of the three states, and the one the series was built to have ----

const a = metric({ id: 1, slug: "visits", name: "Visits", period: "month" });
const b = metric({ id: 2, slug: "revenue", name: "Revenue", period: "month" });
/** Pseudo-random values from a fixed seed. */
const random = (seed: number, n: number) => {
  let x = seed;
  return Array.from({ length: n }, () => ((x = (x * 1103515245 + 12345) % 2147483648), (x / 2147483648) * 10));
};
const pair = (xs: number[], ys: number[]) => correlate(a, b, resolverFrom([a, b], { [a.slug]: months("2024-01", xs), [b.slug]: months("2024-01", ys) }), { yearStart: JANUARY });
const wavy = (n: number) => Array.from({ length: n }, (_, i) => 10 + ((i * 35) % 97) + i / 100);
const flat = (n: number, seed: number) => random(seed, n).map((v) => 100 + v);
const jump = (n: number, at: number, seed: number) => flat(n, seed).map((v, i) => (i >= at ? v + 80 : v));
const noise = (i: number) => ((i * 37) % 11) - 5;
const planted = (n: number, at: number, step: number) => Array.from({ length: n }, (_, i) => 1000 + 10 * i + 8 * noise(i) + (i >= at ? step : 0));

const rows: { method: string; outcome: ResultStateName; takeaway: () => Takeaway }[] = [
  { method: "correlation", outcome: "found", takeaway: () => correlationTakeaway(a, b, pair(wavy(24), wavy(24).map((v, i) => 2 * v + (i % 3) / 5)), ctx) },
  { method: "correlation", outcome: "nothing", takeaway: () => correlationTakeaway(a, b, pair(flat(48, 1), flat(48, 2)), ctx) },
  { method: "correlation", outcome: "too-early", takeaway: () => correlationTakeaway(a, b, pair(flat(8, 1), flat(8, 2)), ctx) },
  { method: "rank correlation", outcome: "found", takeaway: () => spearmanTakeaway("Visits", "Revenue", series(wavy(24)), series(wavy(24).map((v, i) => 2 * v + (i % 3) / 5)), "month", "values", ctx) },
  { method: "rank correlation", outcome: "nothing", takeaway: () => spearmanTakeaway("Visits", "Revenue", series(flat(48, 1)), series(flat(48, 2)), "month", "values", ctx) },
  { method: "rank correlation", outcome: "too-early", takeaway: () => spearmanTakeaway("Visits", "Revenue", series(flat(8, 1)), series(flat(8, 2)), "month", "values", ctx) },
  { method: "change point", outcome: "found", takeaway: () => changePointTakeaway("Signups", series(jump(36, 18, 3)), "month", euro, ctx) },
  { method: "change point", outcome: "nothing", takeaway: () => changePointTakeaway("Signups", series(flat(72, 4)), "month", euro, ctx) },
  { method: "change point", outcome: "too-early", takeaway: () => changePointTakeaway("Signups", series(flat(24, 4)), "month", euro, ctx) },
  { method: "did it work", outcome: "found", takeaway: () => afterDateTakeaway("Signups", series(planted(48, 36, 300)), "month", monthStart(36), euro, ctx) },
  { method: "did it work", outcome: "nothing", takeaway: () => afterDateTakeaway("Signups", series(flat(48, 6)), "month", monthStart(36), euro, ctx) },
  { method: "did it work", outcome: "too-early", takeaway: () => afterDateTakeaway("Signups", series(flat(9, 6)), "month", monthStart(6), euro, ctx) },
];
type ResultStateName = (typeof RESULT_STATES)[number];

describe("every Method and outcome has exactly one of the three states", () => {
  for (const r of rows) {
    it(`${r.method}: ${r.outcome}`, () => {
      const t = r.takeaway();
      expect(t.kind, "an answer").toBe("answer");
      expect(RESULT_STATES).toContain(t.state);
      expect(t.state).toBe(r.outcome);
      expect([1, 2, 3]).toContain(t.sureness);
      // 'Too early' is always the lowest step; a result with a caution under it is never the top.
      if (t.state === "too-early") expect(t.sureness).toBe(1);
      if (t.cautions.length > 0) expect(t.sureness).not.toBe(3);
    });
  }
  it("the word and the state never disagree on a link: 'can't tell from these numbers' is never found", () => {
    for (const r of rows) {
      const t = r.takeaway();
      if (t.strength === "cant-tell") expect(t.state).not.toBe("found");
      else if (t.strength !== null) expect(t.state).toBe("found");
    }
  });
  it("a refusal has no state and no sureness, and the two are null together", () => {
    const few = correlationTakeaway(a, b, pair([1, 2, 3], [3, 2, 1]), ctx);
    expect(few.kind).toBe("refusal");
    expect([few.state, few.sureness]).toEqual([null, null]);
    for (const r of rows) expect(r.takeaway().state === null).toBe(r.takeaway().sureness === null);
  });
  it("Drivers judges the whole answer from its rows, strongest first", () => {
    const together = wavy(24).map((v, i) => 2 * v + (i % 3) / 5);
    const others = [metric({ id: 2, slug: "x", name: "X", period: "month" }), metric({ id: 3, slug: "y", name: "Y", period: "month" })];
    const histories = { visits: months("2024-01", wavy(24)), x: months("2024-01", together), y: months("2024-01", flat(24, 9)) };
    const resolve = resolverFrom([a, ...others], histories);
    const ranked = others.map((m) => ({ metric: m, result: correlate(a, m, resolve, { yearStart: JANUARY }) })) as Parameters<typeof driversTakeaway>[1];
    const t = driversTakeaway(a, ranked, ctx);
    expect(t.state).toBe("found");
    expect(t.rows.map((r) => r.takeaway.state)).toContain("found");
  });
  it("stamp writes a judgement into the two fields, and none (no rows) into two nulls", () => {
    expect(stamp({ state: "found", sureness: 2 })).toEqual({ state: "found", sureness: 2 });
    expect(stamp(null)).toEqual({ state: null, sureness: null });
  });
  it("close: the helper used above is the one the methods tests use", () => {
    expect(close(1, 1)).toBe(true);
  });
});

describe("forecast and what-if sureness (spec 0109 ticket 8)", () => {
  it("reads a forecast's sureness from how often its range held, never the top step with a caution, and 1 with no record", () => {
    const at = (tested: number, inBand: number, caution = false) => forecastSureness({ tested, inBand }, caution);
    expect([at(12, 10), at(12, 9), at(12, 8), at(12, 7), at(6, 4), at(5, 5), at(12, 10, true)]).toEqual([3, 3, 2, 1, 2, 1, 2]);
    // 7 of 12 held is 58 %, under the 3 in 5 that "fairly" needs (FORECAST_SURE): Not very sure; 8 of 12 (67 %) is the first Fairly sure.
    expect(forecastSureness(null, false)).toBe(1);
    expect(at(0, 0)).toBe(1);
  });
  it("takes a what-if's sureness from its weakest row", () => {
    const row = (kind: string, strength: string | null = null) => ({ kind, strength });
    expect(whatIfSureness([row("worked-out")], false)).toBe(3);
    expect(whatIfSureness([row("worked-out"), row("estimated", "moderate")], false)).toBe(2);
    expect(whatIfSureness([row("estimated", "strong"), row("guess")], false)).toBe(1);
    expect(whatIfSureness([row("estimated", "strong"), row("refused")], true)).toBe(2);
    expect(whatIfSureness([], false)).toBe(1);
  });
});

describe("usualRangeJudgement (every branch)", () => {
  it("outside is found, how sure follows the count, and a caution never gives the top step", () => {
    expect(usualRangeJudgement({ outside: true, n: 11, caution: false })).toEqual({ state: "found", sureness: 1 });
    expect(usualRangeJudgement({ outside: true, n: 20, caution: false })).toEqual({ state: "found", sureness: 1 });
    expect(usualRangeJudgement({ outside: true, n: 21, caution: false })).toEqual({ state: "found", sureness: 2 });
    expect(usualRangeJudgement({ outside: true, n: 24, caution: false })).toEqual({ state: "found", sureness: 3 });
    expect(usualRangeJudgement({ outside: true, n: 24, caution: true })).toEqual({ state: "found", sureness: 2 });
    expect(usualRangeJudgement({ outside: true, n: 21, caution: true })).toEqual({ state: "found", sureness: 2 });
  });
  it("inside is nothing standing out from 12 values, and too early below", () => {
    expect(usualRangeJudgement({ outside: false, n: 11, caution: false })).toEqual({ state: "too-early", sureness: 1 });
    expect(usualRangeJudgement({ outside: false, n: 12, caution: false })).toEqual({ state: "nothing", sureness: 1 });
    expect(usualRangeJudgement({ outside: false, n: 21, caution: false })).toEqual({ state: "nothing", sureness: 2 });
    expect(usualRangeJudgement({ outside: false, n: 30, caution: false })).toEqual({ state: "nothing", sureness: 3 });
    expect(usualRangeJudgement({ outside: false, n: 30, caution: true })).toEqual({ state: "nothing", sureness: 2 });
  });
});
