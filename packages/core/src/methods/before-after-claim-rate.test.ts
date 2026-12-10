// Before and after, the rate of wrong claims (GLOSSARY: Analysis, Takeaway; spec 0041, Method `afterDate`; issue 2504): a Metric with no change at
// all is told it changed about 1 time in 20 (the bar of a claim is the 95 % range, `CLAIM`), whatever the length of history, the span and the
// season, where its ups and downs do not carry over from one period to the next. Seeded simulation, 1,000 runs of each cell: monthly 24, 36 and
// 48 values, quarterly 12 and 16, weekly 60 and 64, with 6 and 12 periods since (monthly), 1 and 2 (quarterly), 2 (weekly), no season and a season
// of amplitude 6, noise of 2 on a level of 100. Measured over amplitudes 0, 3 and 6: 1.7 to 5.4 % in every cell, so the ceiling is 6 %, the
// number the Methods guide and the Takeaway give. Where the ups and downs do carry over (a miss that is half the one before: 0.5) a claim is
// made in up to 19 % of runs (2 to 19 % across the cells), the test holds that to 20 % and the guide says so. Before the bar was moved the same cells said 9 to 34 %.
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

/** `n` periods of a level of 100 with a cosine season peaking in the last period of a year (of `length` periods), noise of 2 that carries over by `phi`, and the last `after` periods moved by `shift` %. */
function make(span: Span, n: number, amplitude: number, after: number, shift: number, seed: number, phi = 0): Point[] {
  const next = noise(seed);
  const length = span === "month" ? 12 : span === "quarter" ? 4 : 52;
  let miss = 0;
  return Array.from({ length: n }, (_, i) => {
    const day = new Date(span === "week" ? Date.UTC(2024, 0, 1) + i * 7 * 864e5 : Date.UTC(2024, span === "month" ? i : i * 3, 1)).toISOString().slice(0, 10);
    miss = phi * miss + 2 * next();
    const value = 100 * (i >= n - after ? 1 + shift / 100 : 1) + amplitude * Math.cos((2 * Math.PI * ((i % length) - (length - 1))) / length) + miss;
    return { period: day, value: Math.round(value * 10) / 10 };
  });
}

/** The share of runs whose Takeaway says a change (the sentence names the 1 in 20 of the bar). */
function said(span: Span, n: number, amplitude: number, after: number, shift: number, phi = 0): number {
  let claims = 0;
  for (let run = 0; run < RUNS; run++) {
    const points = make(span, n, amplitude, after, shift, 9000 + run * 13 + (n - after) * 101 + after * 7 + amplitude * 31, phi);
    const t = afterDateTakeaway("Sales", points, span, points[n - after].period, unit, ctx);
    if (/about 1 case in 20/.test(t.sentence ?? "")) claims++;
  }
  return claims / RUNS;
}

// 6 %: the upper end of the measured 1.7 to 5.4 %, rounded up. It is the number the sentence and the Methods guide give ("about 1 case in 20").
const CEILING = 0.06;
const CELLS: [Span, number, number][] = [["month", 24, 6], ["month", 24, 12], ["month", 36, 6], ["month", 36, 12], ["month", 48, 6], ["month", 48, 12], ["quarter", 12, 1], ["quarter", 12, 2], ["quarter", 16, 1], ["quarter", 16, 2], ["week", 60, 2], ["week", 64, 2]];

describe("a Metric with no change is told it changed no more than about 1 time in 20", () => {
  for (const [span, before, after] of CELLS) {
    for (const amplitude of [0, 6]) {
      it(`${span}, ${before} values before and ${after} since the date, season of ${amplitude}`, { timeout: 120_000 }, () => {
        expect(said(span, before + after, amplitude, after, 0)).toBeLessThanOrEqual(CEILING);
      });
    }
  }
});

describe("where the ups and downs carry over, the rate is higher and the guide says so", () => {
  // A miss that is half the one before (0.5): measured 2 to 19 % across the cells above (the carry-over is seen and the claim withheld in about
  // half of the runs of the longer ones): 19.2, 10.8 and 12.7 % in the three cells below. The ceiling is the upper end, rounded up.
  for (const [span, before, after] of [["month", 24, 12], ["month", 36, 6], ["quarter", 16, 2]] as [Span, number, number][]) {
    it(`${span}, ${before} values before and ${after} since the date`, { timeout: 120_000 }, () => {
      expect(said(span, before + after, 0, after, 0, 0.5)).toBeLessThanOrEqual(0.2);
    });
  }
});

describe("what the bar costs: a real step is still found, at its own rate", () => {
  // Noise of 2 on a level of 100: a step of 10 % is 5 noises, one of 5 % is 2.5. Measured (1,000 runs, no season): monthly 36 with 6 since 92 and 93 %
  // for steps of 5 and 10 %, quarterly 16 with 2 since 62 and 83 %, weekly 60 with 2 since 74 and 83 %; with a season of 6 as little as 17 to 65 % for 5 %.
  it("monthly 36 with 6 since the date, no season: a step of 5 % and of 10 %", () => {
    expect(said("month", 42, 0, 6, 5)).toBeGreaterThanOrEqual(0.9);
    expect(said("month", 42, 0, 6, 10)).toBeGreaterThanOrEqual(0.9);
  });
  it("quarterly 16 with 2 since the date, no season: a step of 10 %", () => {
    expect(said("quarter", 18, 0, 2, 10)).toBeGreaterThanOrEqual(0.8);
  });
});
