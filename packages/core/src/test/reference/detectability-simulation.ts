// Detectability (spec 0109 ticket 2; GLOSSARY: Change point, Takeaway): the seeded simulations behind "the smallest step the check sees 4 times in 5". Test support only:
// the committed table (takeaways/detectability-table.ts) is made by `run`, and a small seeded run in the tests holds the table to it.
import { afterDate } from "../../methods/before-after";
import { changePoint } from "../../methods/change-point";
import { series } from "./methods-fixture";

/** A small seeded generator (the same one the other simulations use), uniform in (0, 1). */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
}
/** A standard normal draw (Box-Muller). */
export const normal = (r: () => number): number => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());

/** Share of `count` seeded series of `n` periods (independent ups and downs of 1, a level step of `step` in the middle) in which the change point says "found". */
export function changePointRate(n: number, step: number, count: number, seed: number): number {
  const r = rng(seed);
  let found = 0;
  for (let s = 0; s < count; s++) {
    const values = Array.from({ length: n }, (_, i) => Math.round((100 + (i >= n / 2 ? step : 0) + normal(r)) * 100) / 100);
    const res = changePoint(series(values), "month");
    if (res.ok && res.found) found++;
  }
  return found / count;
}

/** The smallest step on the grid (in usual ups and downs) the change point finds in at least 4 of 5 of `count` series, or null where even the largest step on the grid is missed too often. */
export function smallestChangePointStep(n: number, count: number, seed: number, grid: readonly number[]): number | null {
  for (const step of grid) if (changePointRate(n, step, count, seed + Math.round(step * 10)) >= 0.8) return step;
  return null;
}

/** The grid of steps (in usual ups and downs) the change point's table is read on: 1 to 12 in halves. */
export const STEP_GRID: readonly number[] = Array.from({ length: 23 }, (_, i) => 1 + i * 0.5);
/** The numbers of periods of the change point's table. */
export const CHANGE_POINT_PERIODS: readonly number[] = [8, 10, 12, 16, 20, 24, 30, 36, 48, 60, 72, 96, 120];

/** One row per number of periods: the smallest step on `STEP_GRID` the change point finds in at least 4 of 5 of `count` seeded series. */
export function changePointTable(count: number, seed: number): Record<number, number | null> {
  return Object.fromEntries(CHANGE_POINT_PERIODS.map((n) => [n, smallestChangePointStep(n, count, seed + n, STEP_GRID)]));
}

// ---- the change point's wrong claims by how far past the bar they are (the cut points of "how sure" for "found") ----
type Gen = (n: number, r: () => number) => number[];
const ar = (phi: number): Gen => (n, r) => {
  let e = 0;
  return Array.from({ length: n }, () => 100 + (e = phi * e + normal(r)));
};
/** Series with no change in them: the families the false-alarm test of the change point uses. */
export const NULL_FAMILIES: Record<string, Gen> = {
  "white noise with a gentle trend": (n, r) => Array.from({ length: n }, (_, i) => 100 + 0.2 * i + normal(r)),
  "random walk": (n, r) => {
    let v = 100;
    return Array.from({ length: n }, () => (v += normal(r)));
  },
  "carry-over 0.8": ar(0.8),
  "carry-over 0.5": ar(0.5),
};

/** How many times its bar a found change point clears it: the quantity `changePointJudgement` reads (judging.ts). */
export function barRatio(res: { kept: number | null; effective: number; tries: number }): number {
  const gain = res.kept === null ? 0 : -Math.log(res.kept) * (res.effective - 4);
  return gain / (2 * Math.log(20 * res.tries));
}

/** For series with no change: the share (of `count` per cell) found at each ratio on `grid` or above, the worst over every family and every `sizes` entry. */
export function worstNullRates(grid: readonly number[], sizes: readonly number[], count: number, seed: number): number[] {
  const worst = grid.map(() => 0);
  let k = 0;
  for (const gen of Object.values(NULL_FAMILIES)) {
    for (const n of sizes) {
      const r = rng(seed + 31 * ++k);
      const hits = grid.map(() => 0);
      for (let s = 0; s < count; s++) {
        const res = changePoint(series(gen(n, r).map((v) => Math.round(v * 100) / 100)), "month");
        if (!res.ok || !res.found) continue;
        const ratio = barRatio(res);
        grid.forEach((g, i) => {
          if (ratio >= g) hits[i]++;
        });
      }
      hits.forEach((h, i) => (worst[i] = Math.max(worst[i], h / count)));
    }
  }
  return worst;
}

// ---- the usual range: how well a range of the middle 80 % is known from n values ----
const erf = (x: number): number => {
  // Abramowitz and Stegun 7.1.26 is too coarse for tails; use the series/continued form through the complementary error function of Numerical Recipes (erfc, 1.2e-7).
  const t = 1 / (1 + 0.5 * Math.abs(x));
  const y = 1 - t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? y : -y;
};
/** The standard normal curve's chance of a value at or below `x`. */
export const normalCdf = (x: number): number => 0.5 * (1 + erf(x / Math.SQRT2));

/** The p-quantile of `values` as the usual range reads it (type 7, quantiles.ts). */
export function type7(sorted: number[], p: number): number {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  return sorted[lo] + (h - lo) * ((sorted[lo + 1] ?? sorted[lo]) - sorted[lo]);
}

/** Of `count` seeded histories of `n` values (normal, or lognormal for a skewed Metric), the share whose usual range (10th to 90th percentile) holds a value of the same kind
 * between 80 − `tolerance` and 80 + `tolerance` times in 100: how often the range can be trusted to mean what it says. The worst of the two kinds. */
export function rangeKnownRate(n: number, tolerance: number, count: number, seed: number): number {
  let worst = 1;
  for (const skewed of [false, true]) {
    const r = rng(seed + (skewed ? 7 : 0));
    let ok = 0;
    for (let s = 0; s < count; s++) {
      const v = Array.from({ length: n }, () => (skewed ? Math.exp(normal(r)) : normal(r))).sort((a, b) => a - b);
      const [lo, hi] = [type7(v, 0.1), type7(v, 0.9)];
      const cdf = (x: number) => (skewed ? (x <= 0 ? 0 : normalCdf(Math.log(x))) : normalCdf(x));
      const cover = cdf(hi) - cdf(lo);
      if (Math.abs(cover - 0.8) <= tolerance) ok++;
    }
    worst = Math.min(worst, ok / count);
  }
  return worst;
}

// ---- Did it work and a link: the closed forms held to a seeded run ----
/** Share of `count` seeded histories (`before` periods of independent ups and downs of 1 on a flat level, then `since` periods `size` higher) in which Did it work's gap passes its bar. */
export function gapSeenRate(before: number, since: number, size: number, count: number, seed: number): number {
  const r = rng(seed);
  let seen = 0;
  for (let s = 0; s < count; s++) {
    const values = Array.from({ length: before + since }, (_, i) => Math.round((100 + (i >= before ? size : 0) + normal(r)) * 1000) / 1000);
    const points = series(values);
    const res = afterDate(points, "month", points[before].period);
    if (res.ok && Math.abs(res.gap) > res.bar) seen++;
  }
  return seen / count;
}

/** Share of `count` seeded samples of `n` pairs from a pair of Metrics with correlation `rho` in which atanh|r| · √(n − 3) passes `bar` (the rule of every link Method). */
export function linkSeenRate(n: number, rho: number, bar: number, count: number, seed: number): number {
  const r = rng(seed);
  let seen = 0;
  for (let s = 0; s < count; s++) {
    const [x, y] = [Array.from({ length: n }, () => normal(r)), Array.from({ length: n }, () => normal(r))].map((v, i, all) => (i === 0 ? v : v.map((e, k) => rho * all[0][k] + Math.sqrt(1 - rho * rho) * e)));
    const [mx, my] = [x.reduce((a, b) => a + b, 0) / n, y.reduce((a, b) => a + b, 0) / n];
    let [sxy, sxx, syy] = [0, 0, 0];
    for (let k = 0; k < n; k++) {
      sxy += (x[k] - mx) * (y[k] - my);
      sxx += (x[k] - mx) ** 2;
      syy += (y[k] - my) ** 2;
    }
    const corr = sxy / Math.sqrt(sxx * syy);
    if (Math.atanh(Math.min(Math.abs(corr), 0.999999)) * Math.sqrt(n - 3) >= bar) seen++;
  }
  return seen / count;
}
