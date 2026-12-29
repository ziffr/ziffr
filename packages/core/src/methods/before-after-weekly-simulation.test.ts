// Before and after on a weekly Metric with a hump of a year seen over under a year of history (GLOSSARY: Analysis, Takeaway; spec 0041,
// Method `afterDate`; issue 2489): seeded simulation, 600 runs a cell, left out of mutation testing like the Heads-up simulations (every
// mutant would run it again); `before-after-season.test.ts` holds the quick tests that kill the mutants of the same rule.
import { describe, expect, it } from "vitest";
import type { ValueUnit } from "../format";
import type { TakeawayContext } from "../takeaways/takeaway";
import { afterDateTakeaway } from "./before-after";

const ctx: TakeawayContext = { style: "1,234.5" };
const unit: ValueUnit = { unit: "", unit_position: "after", decimals: 1 };

// A small seeded generator (mulberry32) and normal noise by Box-Muller: the same runs on every machine.
function noise(seed: number): () => number {
  let a = seed >>> 0;
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
}

// Weekly Metrics with under a year of history (review of the second version): a week has a season of 52 periods, so with fewer than 52 weeks
// before the date (and 3 to check by) nothing can tell a yearly hump from a change. The claim was held back only where the misses of the line
// carried over, which a hump seen over 24 to 36 weeks almost never shows: 40 to 78 % false claims in the cells below. Now no claim is made at
// all there, with the caution. 600 seeded runs a cell; a level of 100, a yearly hump (a cosine of 52 weeks, amplitude A), noise 2.
const WEEKLY_RUNS = 600;
const WEEK = 7 * 24 * 3600 * 1000;

/** One weekly run: `before` weeks, then `after` weeks, the hump peaking right after the date or in a week drawn per run, and from the date a level step of `step` per cent. */
function weekly(before: number, after: number, amplitude: number, peak: "after" | "random", step: number, run: number): { period: string; value: number }[] {
  const next = noise(4_000_000 + 97 * run + before);
  const at = peak === "after" ? before + 1 : Math.floor(52 * (0.5 + 0.5 * Math.tanh(next() / 2))) % 52;
  return Array.from({ length: before + after }, (_, i) => ({
    period: new Date(Date.UTC(2024, 0, 1) + i * WEEK).toISOString().slice(0, 10),
    value: Math.round((100 * (1 + (i >= before ? step : 0) / 100) + amplitude * Math.cos((2 * Math.PI * (i - at)) / 52) + 2 * next()) * 10) / 10,
  }));
}

/** The shares of weekly runs said to have moved (the sentence says the range leaves out zero) and said to have too little history to tell. */
function weeklyCell(before: number, after: number, amplitude: number, peak: "after" | "random", step: number): { claims: number; cautioned: number } {
  let [claims, cautioned] = [0, 0];
  for (let run = 0; run < WEEKLY_RUNS; run++) {
    const points = weekly(before, after, amplitude, peak, step, run);
    const t = afterDateTakeaway("Visits", points, "week", points[before].period, unit, ctx);
    if (/about 1 case in 20/.test(t.sentence ?? "")) claims++;
    if (t.cautions.some((c) => /too little history/.test(c))) cautioned++;
  }
  return { claims: claims / WEEKLY_RUNS, cautioned: cautioned / WEEKLY_RUNS };
}

const WEEKLY_CHANCE = 0.2 + 3 * Math.sqrt((0.2 * 0.8) / WEEKLY_RUNS);
const weeklyCells = [24, 36].flatMap((before) => [0, 3, 6].flatMap((amplitude) => (["after", "random"] as const).flatMap((peak) => [2, 6].map((after) => ({ before, amplitude, peak, after })))));

describe("before and after on a weekly Metric with under a year of history", () => {
  it.each(weeklyCells)("$before weeks, amplitude $amplitude, peak $peak, $after after, nothing changed: no more false claims than chance, and the caution", ({ before, amplitude, peak, after }) => {
    const c = weeklyCell(before, after, amplitude, peak, 0);
    expect(c.claims).toBeLessThanOrEqual(WEEKLY_CHANCE);
    expect(c.cautioned).toBe(1);
  });
  // The cost, said plainly: with this little history a real change is not called one either (no claim at all, with the caution).
  it.each([24, 36])("%s weeks, level up 10 %%: no claim, with the caution (a change cannot be told from a hump yet)", (before) => {
    const c = weeklyCell(before, 2, 6, "random", 10);
    expect(c).toEqual({ claims: 0, cautioned: 1 });
  });
  // 55 weeks leaves 7 year-on-year changes, below the 8 a claim needs (issue 2559): said as short, never claimed.
  it("a year and 3 weeks of history is still short of the 8 changes a claim needs: no claim", () => {
    for (let run = 0; run < 20; run++) {
      const points = weekly(55, 2, 6, "random", 10, run);
      const t = afterDateTakeaway("Visits", points, "week", points[55].period, unit, ctx);
      expect(/about 1 case in 20/.test(t.sentence ?? "")).toBe(false);
    }
  });
  it("60 weeks of history is read like with like again, and a level up 10 % is found", () => {
    let found = 0;
    for (let run = 0; run < 100; run++) {
      const points = weekly(60, 2, 6, "random", 10, run);
      const t = afterDateTakeaway("Visits", points, "week", points[60].period, unit, ctx);
      if (/about 1 case in 20/.test(t.sentence ?? "")) found++;
    }
    // 21 of 100 measured: with 60 weeks a claim is also held back where carry-over cannot be ruled out (issue 2504, `cannotRuleOutCarry`; it was
    // 45 of 100 without). Accepted on purpose: better to say nothing than to call a drift a change.
    expect(found).toBeGreaterThanOrEqual(21);
  });
});
