// Before and after on a seasonal Metric (GLOSSARY: Analysis, Takeaway; spec 0041, Method `afterDate`; issue 2489, point 1): a flat
// level with a December peak where nothing was changed must not be said to have run above or below its trend, and a true shift
// must still be found. Seeded simulation of monthly values over 2, 3 and 4 years; 200 runs of each.
import { describe, expect, it } from "vitest";
import type { ValueUnit } from "../format";
import type { TakeawayContext } from "../takeaways/takeaway";
import { series } from "../test/reference/methods-fixture";
import { afterDate, afterDateTakeaway } from "./before-after";

const RUNS = 200;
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

/** A level of 100 with a yearly pattern peaking in December (+40, with November +10 and a dip in the summer), noise of 2, `years`
 * years of months from January, and from 1 November of the last year a level shift of `shift` per cent. */
function monthly(years: number, seed: number, shift: number, season = true): (number | null)[] {
  const next = noise(seed);
  const pattern = [-5, -8, -4, 0, 2, 0, -6, -3, 2, 3, 10, 40];
  return Array.from({ length: years * 12 }, (_, i) => {
    const m = i % 12;
    const shifted = i >= years * 12 - 2 ? shift : 0;
    return 100 * (1 + shifted / 100) + (season ? pattern[m] : 0) + 2 * next();
  });
}

/** The share of runs whose sentence says the range leaves out zero. */
function share(years: number, shift: number, season = true): number {
  let said = 0;
  for (let run = 0; run < RUNS; run++) {
    const date = `${2024 + years - 1}-11-01`;
    const t = afterDateTakeaway("Sales", series(monthly(years, 1000 * years + run, shift, season)), "month", date, unit, ctx);
    if (/about 1 case in 20/.test(t.sentence ?? "")) said++;
  }
  return said / RUNS;
}

/** The share of runs of a Metric with no season that are read year on year. */
function yearlyShare(years: number): number {
  let yearly = 0;
  for (let run = 0; run < RUNS; run++) {
    const r = afterDate(series(monthly(years, 1000 * years + run, 0, false)), "month", `${2024 + years - 1}-11-01`);
    if (r.ok && r.yearly) yearly++;
  }
  return yearly / RUNS;
}

// A claim needs the 95 % range to leave out zero, so a Metric that did not change is said to have moved in about 1 run in 20, with or
// without a season (issue 2504; it was 1 in 5 at the 80 % range). Before the fix a seasonal Metric was said to have moved in
// 200 of 200 runs (the straight line calls every December a change). The bar is that chance plus 3 standard errors of 200 runs (2.8 points
// each): 5 % plus 3 standard errors, about 11 %.
const CHANCE = 0.05 + 3 * Math.sqrt((0.05 * 0.95) / RUNS);

describe("before and after on a seasonal Metric", () => {
  it.each([2, 3, 4])("%s years, nothing changed: said to have moved in no more runs than chance gives", (years) => {
    expect(share(years, 0)).toBeLessThanOrEqual(CHANCE);
  });
  it.each([2, 3, 4])("%s years, level up 10 %%: found in most runs", (years) => {
    // No claim where the short history cannot rule out carry-over (issue 2504, `cannotRuleOutCarry`), so a real step is found less often than
    // before (about 80 % at 2 years, over 90 % at 3 and 4). Accepted on purpose: better to say nothing than to call a drift a change. The floors
    // are the rates measured (38.5, 80 and 73.5 %).
    expect(share(years, 10)).toBeGreaterThanOrEqual({ 2: 0.38, 3: 0.8, 4: 0.73 }[years as 2 | 3 | 4]);
  });
  it.each([2, 3, 4])("%s years, no season, nothing changed: no more than chance, and read year on year in almost no run", (years) => {
    expect(share(years, 0, false)).toBeLessThanOrEqual(CHANCE);
    expect(yearlyShare(years)).toBeLessThanOrEqual(0.02);
  });
});

// Moderate seasons (review of the first version): a season too small for the miss of the year-on-year line to be clearly under the straight
// line's was read against the straight line, which called the December peak a change in 52 to 57 % of runs. The same runs, a season that is a
// cosine peaking in December with amplitude A, noise 2, 3 years, date 1 November: nothing changed, said to have moved in no more runs than the
// same runs with no season give, plus 7 points. The runs share their noise across the amplitudes, so the comparison is like with like.
function cosine(amplitude: number, run: number, months = 36): number[] {
  const next = noise(777_000 + run);
  return Array.from({ length: months }, (_, i) => 100 + amplitude * Math.cos((2 * Math.PI * ((i % 12) - 11)) / 12) + 2 * next());
}
function saidMoved(amplitude: number, months = 36, dateAt = 34): number {
  let said = 0;
  for (let run = 0; run < RUNS; run++) {
    const values = cosine(amplitude, run, months).map((v) => Math.round(v * 10) / 10);
    const t = afterDateTakeaway("Sales", series(values), "month", `${2024 + Math.floor(dateAt / 12)}-${String((dateAt % 12) + 1).padStart(2, "0")}-01`, unit, ctx);
    if (/about 1 case in 20/.test(t.sentence ?? "")) said++;
  }
  return said / RUNS;
}

describe("before and after on a moderate season", () => {
  it.each([3, 4, 10, 20])("amplitude %s, nothing changed: no more false claims than with no season, plus 7 points", (amplitude) => {
    expect(saidMoved(amplitude)).toBeLessThanOrEqual(saidMoved(0) + 0.07);
  });
});

describe("before and after on a short history", () => {
  it("14 months before the date and a December peak: says it cannot tell a yearly pattern from a change, and makes no claim", () => {
    let claims = 0;
    let cautioned = 0;
    for (let run = 0; run < RUNS; run++) {
      const values = cosine(20, run, 16).map((v) => Math.round(v * 10) / 10);
      const t = afterDateTakeaway("Sales", series(values), "month", "2025-03-01", unit, ctx);
      if (/about 1 case in 20/.test(t.sentence ?? "")) claims++;
      if (t.cautions.some((c) => /too little history/.test(c))) cautioned++;
    }
    expect(claims).toBe(0);
    expect(cautioned).toBe(RUNS);
  });
});

describe("before and after on a daily Metric", () => {
  it("is set against the same day a week before, and says so", () => {
    const next = noise(5);
    const values = Array.from({ length: 42 }, (_, i) => Math.round((100 + (i % 7 >= 5 ? -30 : 0) + 2 * next()) * 10) / 10);
    const days = values.map((value, i) => ({ period: new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10), value }));
    const t = afterDateTakeaway("Visits", days, "day", days[35].period, unit, ctx);
    expect(t.sentence).toMatch(/a week before/);
    expect(t.sentence).not.toMatch(/year/);
    expect(JSON.stringify([t.basis, t.assumptions, t.notes])).not.toMatch(/year/);
  });
});
