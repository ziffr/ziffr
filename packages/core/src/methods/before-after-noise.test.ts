// Before and after, year on year: the noise of the gap (GLOSSARY: Analysis, Takeaway; issue 2504). `yearlyNoise` gives, from the weights of the values,
// the divisor of the squared misses, the spread of the gap and the degrees of freedom. Here they are held to a simulation that never uses them:
// values of noise 1 are drawn, the changes, the line and the gap made from them as the Method does, and the averages of many runs compared.
// A line of no misses, plain or year on year, must make no claim however far the gap is.
import { describe, expect, it } from "vitest";
import type { ValueUnit } from "../format";
import type { TakeawayContext } from "../takeaways/takeaway";
import { series } from "../test/reference/methods-fixture";
import { afterDate, afterDateTakeaway, yearlyNoise } from "./before-after";

const ctx: TakeawayContext = { style: "1,234.5" };
const unit: ValueUnit = { unit: "", unit_position: "after", decimals: 1 };
const monthStart = (i: number) => new Date(Date.UTC(2024, i, 1)).toISOString().slice(0, 10);

// mulberry32 and Box-Muller: the same runs on every machine.
function normal(seed: number): () => number {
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

/** The same cases as the Method builds them: `size` values before the date, changes from `season` earlier, `m` periods since. */
function weights(size: number, season: number, m: number) {
  const cur: number[] = [];
  const prev: number[] = [];
  for (let i = season; i < size; i++) {
    cur.push(i);
    prev.push(i - season);
  }
  const afterPrev = Array.from({ length: m }, (_, j) => size + j - season);
  const mean = cur.reduce((s, v) => s + v, 0) / cur.length;
  const dx = cur.map((v) => v - mean);
  const sxx = dx.reduce((s, v) => s + v * v, 0);
  const reach = size + (m - 1) / 2 - mean;
  return { cur, prev, afterPrev, dx, sxx, reach, links: { cur, prev, afterPrev, size } };
}

describe("the noise of a year-on-year gap, against a simulation", () => {
  for (const [size, season, m] of [[22, 12, 3], [20, 12, 6], [16, 4, 2], [24, 12, 1]]) {
    it(`${size} values before the date, a season of ${season}, ${m} since: the divisor, the spread of the gap and the degrees of freedom`, () => {
      const w = weights(size, season, m);
      const noise = yearlyNoise(w.dx, w.sxx, w.reach, m, w.links);
      const next = normal(4242 + size + m);
      const RUNS = 40_000;
      let [sse, sse2, gap2] = [0, 0, 0];
      for (let run = 0; run < RUNS; run++) {
        const v = Array.from({ length: size }, next);
        const since = Array.from({ length: m }, next);
        const c = w.cur.map((cur, i) => v[cur] - v[w.prev[i]]);
        const meanC = c.reduce((s, x) => s + x, 0) / c.length;
        const slope = c.reduce((s, x, i) => s + (x - meanC) * w.dx[i], 0) / w.sxx;
        const misses = c.map((x, i) => x - meanC - slope * w.dx[i]);
        const e = misses.reduce((s, x) => s + x * x, 0);
        sse += e;
        sse2 += e * e;
        // The gap: the mean of the changes since, less the line read at their mean place.
        const after = since.reduce((s, x, j) => s + x - v[w.afterPrev[j]], 0) / m;
        const gap = after - (meanC + slope * w.reach);
        gap2 += gap * gap;
      }
      const meanSse = sse / RUNS;
      const varSse = sse2 / RUNS - meanSse * meanSse;
      // E[SSE] = tr(MC) σ², Var[SSE] = 2 tr((MC)²) σ⁴ = 2 tr(MC)² ÷ df σ⁴, and Var[gap] = (1/m + aᵀa) σ².
      expect(meanSse / noise.divisor).toBeGreaterThan(0.98);
      expect(meanSse / noise.divisor).toBeLessThan(1.02);
      expect(gap2 / RUNS / noise.factor).toBeGreaterThan(0.97);
      expect(gap2 / RUNS / noise.factor).toBeLessThan(1.03);
      const df = (2 * noise.divisor ** 2) / varSse;
      expect(df / noise.df).toBeGreaterThan(0.94);
      expect(df / noise.df).toBeLessThan(1.06);
    });
  }

  it("a plain line (no value a season before in common) has the usual divisor n − 2 and degrees of freedom", () => {
    // Changes of independent values: with no value shared between changes (cur 6 to 11, prev 0 to 5, season 6) C is the identity times 2, so tr(MC) = 2(k − 2).
    const w = weights(12, 6, 2);
    const noise = yearlyNoise(w.dx, w.sxx, w.reach, 2, w.links);
    expect(noise.divisor).toBeCloseTo(2 * (w.cur.length - 2), 9);
    expect(noise.df).toBeCloseTo(w.cur.length - 2, 9);
  });
});

describe("a line with no misses cannot judge the gap, so no change is claimed", () => {
  const says = (values: number[], start: number) => afterDateTakeaway("A", series(values), "month", monthStart(start), unit, ctx);
  it("plain: values exactly on a straight line, then a jump of 50", () => {
    const values = Array.from({ length: 36 }, (_, i) => 10 + 2 * i + (i >= 34 ? 50 : 0));
    const got = afterDate(series(values), "month", monthStart(34));
    expect(got.ok && got.fits && !got.yearly).toBe(true);
    const t = says(values, 34);
    expect(t.sentence).toContain("perfectly straight line");
    expect(t.sentence).not.toContain("1 case in 20");
    expect(t.figures.length).toBeGreaterThan(0);
  });
  it("year on year: a yearly pattern on a straight climb, so the changes lie exactly on a line, then a jump of 50", () => {
    const pattern = [-5, -8, -4, 0, 2, 0, -6, -3, 2, 3, 10, 40];
    const values = Array.from({ length: 36 }, (_, i) => 100 + pattern[i % 12] + 2 * i + (i >= 34 ? 50 : 0));
    const got = afterDate(series(values), "month", monthStart(34));
    expect(got.ok && got.yearly && got.fits).toBe(true);
    const t = says(values, 34);
    expect(t.sentence).toContain("perfectly straight line");
    expect(t.sentence).not.toContain("1 case in 20");
  });
});
