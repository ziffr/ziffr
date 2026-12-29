// Before and after, the rate of wrong claims (GLOSSARY: Analysis, Takeaway; spec 0041, Method `afterDate`; issue 2504): a Metric with no change at
// all is told it changed about 1 time in 20 (the bar of a claim is the 95 % range, `CLAIM`), whatever the length of history, the span and the
// season, where its ups and downs do not carry over from one period to the next. Seeded simulation, 1,000 runs of each cell with the peak of the
// season in a random period of the year: monthly 24, 36 and 48 values, quarterly 12 and 16, weekly 60 and 64, daily 15, with 6 and 12 periods since
// (monthly), 1 and 2 (quarterly), 2 and 6 (weekly), 7 (daily); no season and seasons of amplitude 2, 3, 4 and 6, and a trend, noise of 2 on a level
// of 100. Measured: 0.9 to 5.5 % in every cell, so the ceiling is 6 %, the number the Methods guide and the Takeaway give. A faint season (2 to 4)
// that the plain line cannot follow and that is too faint to read year on year made a claim in 8 to 20 % of runs before a claim also needed the
// year-on-year reading to point the same way (`backed`). Where the ups and downs do carry over (0.5, 0.8 or a random walk) a short history
// gets no claim (`cannotRuleOutCarry`), and the test holds the rate to 7 %, "about 1 case in 14" in the guide. The price is a lower detection rate.
import { describe, expect, it } from "vitest";
import type { Span } from "../periods";
import type { ValueUnit } from "../format";
import type { TakeawayContext } from "../takeaways/takeaway";
import type { Point } from "../types";
import { afterDateTakeaway } from "./before-after";

const RUNS = 1000;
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

/** `n` periods of a level of 100 with a cosine season whose peak falls in a random period of the year (of `length` periods: 12, 4, 52, or 7 for days), a
 * straight trend of `trend` a period, noise of 2 that carries over by `phi`, and the last `after` periods moved by `shift` %. */
function make(span: Span, n: number, amplitude: number, after: number, shift: number, seed: number, phi = 0, trend = 0): Point[] {
  const next = noise(seed);
  const length = span === "month" ? 12 : span === "quarter" ? 4 : span === "week" ? 52 : 7;
  const peak = Math.floor(((next() * 1e6) % length + length) % length);
  let miss = 0;
  return Array.from({ length: n }, (_, i) => {
    const at = span === "week" ? Date.UTC(2024, 0, 1) + i * 7 * 864e5 : span === "day" ? Date.UTC(2024, 0, 1) + i * 864e5 : Date.UTC(2024, span === "month" ? i : i * 3, 1);
    miss = phi * miss + 2 * next();
    const value = 100 * (i >= n - after ? 1 + shift / 100 : 1) + trend * i + amplitude * Math.cos((2 * Math.PI * (i - peak)) / length) + miss;
    return { period: new Date(at).toISOString().slice(0, 10), value: Math.round(value * 10) / 10 };
  });
}

/** The share of runs whose Takeaway says a change (the sentence names the 1 in 20 of the bar). */
function said(span: Span, n: number, amplitude: number, after: number, shift: number, phi = 0, trend = 0): number {
  let claims = 0;
  for (let run = 0; run < RUNS; run++) {
    const points = make(span, n, amplitude, after, shift, 9000 + run * 13 + (n - after) * 101 + after * 7 + amplitude * 31, phi, trend);
    const t = afterDateTakeaway("Sales", points, span, points[n - after].period, unit, ctx);
    if (/about 1 case in 20/.test(t.sentence ?? "")) claims++;
  }
  return claims / RUNS;
}

// 6 %: the upper end of the measured rates, rounded up. It is the number the sentence and the Methods guide give ("about 1 case in 20").
const CEILING = 0.06;
const CELLS: [Span, number, number][] = [["month", 24, 6], ["month", 24, 12], ["month", 36, 6], ["month", 36, 12], ["month", 48, 6], ["month", 48, 12], ["quarter", 12, 1], ["quarter", 12, 2], ["quarter", 16, 1], ["quarter", 16, 2], ["week", 60, 2], ["week", 60, 6], ["week", 64, 2], ["day", 15, 7]];

describe("a Metric with no change is told it changed no more than about 1 time in 20", () => {
  for (const [span, before, after] of CELLS) {
    // 0 and 6: no season and one that is read year on year; 2, 3 and 4: a faint one (against noise of 2) that the plain line cannot follow and that is too
    // faint to read year on year, where the claim also needs the year-on-year reading to point the same way (`backed`). A random peak in the year.
    for (const amplitude of [0, 2, 3, 4, 6]) {
      it(`${span}, ${before} values before and ${after} since the date, season of ${amplitude}`, { timeout: 120_000 }, () => {
        expect(said(span, before + after, amplitude, after, 0)).toBeLessThanOrEqual(CEILING);
      });
    }
    it(`${span}, ${before} values before and ${after} since the date, a trend of 0.5 a period and a season of 3`, { timeout: 120_000 }, () => {
      expect(said(span, before + after, 3, after, 0, 0, 0.5)).toBeLessThanOrEqual(CEILING);
    });
  }
});

// The bar of the issue: at most 7 % false "changed" for a random walk and for carry-over (0.5 and 0.8) too, with 2, 3 and 4 years of history (and the
// shorter weekly and daily cells). Seeded, 1,000 runs a cell.
const DRIFTING_CEILING = 0.07;
const DRIFTING: [Span, number, number][] = [["month", 24, 6], ["month", 24, 12], ["month", 36, 6], ["month", 36, 12], ["month", 48, 6], ["month", 48, 12], ["quarter", 8, 2], ["quarter", 12, 2], ["quarter", 16, 2], ["week", 60, 2], ["week", 104, 6], ["day", 15, 7]];

describe("a drifting Metric with no change is told it changed no more than about 1 time in 14", () => {
  for (const [span, before, after] of DRIFTING) {
    for (const phi of [0.5, 0.8, "walk"] as const) {
      for (const amplitude of [0, 3, 6]) {
        it(`${span}, ${before} values before and ${after} since the date, ${phi === "walk" ? "random walk" : `carry-over ${phi}`}, season of ${amplitude}`, { timeout: 120_000 }, () => {
          expect(said(span, before + after, amplitude, after, 0, phi === "walk" ? 1 : phi)).toBeLessThanOrEqual(DRIFTING_CEILING);
        });
      }
    }
  }
});

describe("what the bar costs: a real step is still found, at its own rate", () => {
  // Noise of 2 on a level of 100: a step of 10 % is 5 noises, one of 5 % is 2.5. Measured (1,000 runs, no season): monthly 36 with 6 since 78 and 92 %
  // for steps of 5 and 10 %, quarterly 16 with 2 since 35 and 66 %, weekly 60 with 2 since 43 and 78 %; with a season of 6 as little as 6 to 54 % for 5 %.
  it("monthly 36 with 6 since the date, no season: a step of 5 % and of 10 %", () => {
    expect(said("month", 42, 0, 6, 5)).toBeGreaterThanOrEqual(0.75);
    expect(said("month", 42, 0, 6, 10)).toBeGreaterThanOrEqual(0.9);
  });
  // Issue 2504: no claim where a short history cannot rule out carry-over (`cannotRuleOutCarry`). A real step on a short history is found less
  // often (80 % before), accepted on purpose: better to say nothing than to call a drift a change. The floor is the rate measured.
  it("quarterly 16 with 2 since the date, no season: a step of 10 %", () => {
    expect(said("quarter", 18, 0, 2, 10)).toBeGreaterThanOrEqual(0.65);
  });
});
