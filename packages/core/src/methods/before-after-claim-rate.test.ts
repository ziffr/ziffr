// Before and after, the rate of wrong claims (GLOSSARY: Analysis, Takeaway; spec 0041, Method `afterDate`; issue 2504): a Metric with no change at
// all is told it changed about 1 time in 20 (the bar of a claim is the 95 % range, `CLAIM`), whatever the length of history, the span and the
// season. Seeded simulation, 300 runs of each cell: monthly 24 and 36 values, quarterly 12 and 16, no season and a season of amplitude 3 and 6
// against noise of 2 on a level of 100 (the season is read year on year in most runs from amplitude 6), few and several periods since the date.
// Before the bar was moved the same cells said 9 to 34 % (an 80 % range leaves out zero in 1 run in 5 by design).
import { describe, expect, it } from "vitest";
import type { Span } from "../periods";
import type { ValueUnit } from "../format";
import type { TakeawayContext } from "../takeaways/takeaway";
import type { Point } from "../types";
import { afterDateTakeaway } from "./before-after";

const RUNS = 300;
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

/** `n` periods of a level of 100 with a cosine season peaking in the last period of a year, noise of 2, and the last `after` periods moved by `shift` %. */
function make(span: Span, n: number, amplitude: number, after: number, shift: number, seed: number): Point[] {
  const next = noise(seed);
  const length = span === "month" ? 12 : 4;
  return Array.from({ length: n }, (_, i) => {
    const day = new Date(Date.UTC(2024, span === "month" ? i : i * 3, 1)).toISOString().slice(0, 10);
    const value = 100 * (i >= n - after ? 1 + shift / 100 : 1) + amplitude * Math.cos((2 * Math.PI * ((i % length) - (length - 1))) / length) + 2 * next();
    return { period: day, value: Math.round(value * 10) / 10 };
  });
}

/** The share of runs whose Takeaway says a change (the sentence names the 1 in 20 of the bar). */
function said(span: Span, n: number, amplitude: number, after: number, shift: number): number {
  let claims = 0;
  for (let run = 0; run < RUNS; run++) {
    const points = make(span, n, amplitude, after, shift, 5000 + run * 7 + n * 131 + amplitude * 17);
    const t = afterDateTakeaway("Sales", points, span, points[n - after].period, unit, ctx);
    if (/about 1 case in 20/.test(t.sentence ?? "")) claims++;
  }
  return claims / RUNS;
}

// The bar is 5 % plus 3 standard errors of 300 runs (1.3 points each), 9 %, and a little more for the cells that mix the two readings. A range
// of 80 % says 14 to 34 % in the cells below that are not seasonal-and-long, so a bar left at the old level fails the cells with no season.
const BAR = 0.05 + 3 * Math.sqrt((0.05 * 0.95) / RUNS);

describe("a Metric with no change is told it changed no more than about 1 time in 20", () => {
  const cells: [Span, number, number][] = [["month", 24, 2], ["month", 24, 6], ["month", 36, 2], ["month", 36, 6], ["quarter", 12, 1], ["quarter", 12, 2], ["quarter", 16, 1], ["quarter", 16, 2]];
  for (const [span, n, after] of cells) {
    for (const amplitude of [0, 3, 6]) {
      it(`${span}, ${n} values, ${after} since the date, season of ${amplitude}`, () => {
        expect(said(span, n, amplitude, after, 0)).toBeLessThanOrEqual(BAR);
      });
    }
  }
});

describe("what the bar costs: a real step is still found, at its own rate", () => {
  // Noise of 2 on a level of 100: a step of 10 % is 5 noises, one of 5 % is 2.5. Found in at least these shares (the measured rates are
  // 80 to 100 % and 85 to 100 % without a season, and lower with a season that is told from the step in a few periods).
  it("monthly 36 with 6 since the date, no season: a step of 5 % and of 10 %", () => {
    expect(said("month", 36, 0, 6, 5)).toBeGreaterThanOrEqual(0.8);
    expect(said("month", 36, 0, 6, 10)).toBeGreaterThanOrEqual(0.8);
  });
  it("quarterly 16 with 2 since the date, no season: a step of 10 %", () => {
    expect(said("quarter", 16, 0, 2, 10)).toBeGreaterThanOrEqual(0.7);
  });
});
