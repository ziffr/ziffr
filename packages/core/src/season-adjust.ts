// Season and trend taken out (GLOSSARY: Takeaway, Method; issue 2496): two Metrics that each rise and fall with the time of year and
// each trend would be read as moving together by whatever their pattern and growth have in common, however they come to be: a
// yearly pattern does not fade the way a carry-over does, so no count of separate periods (effective-count.ts) allows for it. Where both
// Metrics have a yearly pattern, the correlation-type Methods compare what is left of each once its own straight-line trend and its
// own average for each month (or quarter) of the year are taken out, and judge chance on the periods left after the ones the fit used.
// Pure; worked out in doubles (least squares by Gaussian elimination), the residuals rounded to 12 significant digits so the exact
// arithmetic of the Methods that read them stays short.
import { periodsBetween, type Span } from "./periods";
import type { Point } from "./types";

// The yearly pattern for each period: its length in periods, and the 5 % point of the F curve with `length − 1` and `df` degrees of
// freedom as `at + slope ÷ df` (a close fit to the tables for 12 or more degrees).
const SEASONS: Partial<Record<Span, { length: number; at: number; slope: number }>> = {
  month: { length: 12, at: 2, slope: 8 },
  quarter: { length: 4, at: 2.6, slope: 11 },
};

// The place in the year of a period given by its first day: the month 0 to 11, or the quarter 0 to 3.
const placeOf = (period: string, length: number) => (length === 12 ? Number(period.slice(5, 7)) - 1 : Math.floor((Number(period.slice(5, 7)) - 1) / 3));

// Least squares of y on the columns (the design is a list of rows): the residuals. The columns must be independent: the callers' designs are (see seasonTakenOut).
function residualsOf(rows: number[][], y: number[]): number[] {
  const p = rows[0].length;
  // The normal equations (X'X) b = X'y, with y appended as the last column of the augmented matrix.
  const m = Array.from({ length: p }, (_, i) => Array.from({ length: p + 1 }, (_, j) => rows.reduce((s, r, k) => s + r[i] * (j < p ? r[j] : y[k]), 0)));
  for (let c = 0; c < p; c++) {
    // No row swap: X'X of independent columns is positive definite, which Gaussian elimination takes in order without losing accuracy.
    for (let r = 0; r < p; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let j = c; j <= p; j++) m[r][j] -= f * m[c][j];
    }
  }
  const b = m.map((row, i) => row[p] / row[i]);
  return y.map((v, k) => v - rows[k].reduce((s, x, i) => s + x * b[i], 0));
}

const sumSquares = (v: number[]) => v.reduce((s, x) => s + x * x, 0);

/** Why a pair that has a yearly pattern cannot be compared once it is taken out: nothing is left of one of them (a budget line that is exactly its trend and pattern), or the values are too wide to work out in doubles. */
export type SeasonProblem = "nothing-left" | "too-wide";

/** The series with their own straight-line trend and their own average for each place in the year taken out, on the periods they all have,
 * and how many numbers that took (`removed`: the trend and one for each place in the year but one); null where it does not apply: a period
 * that is not a month or a quarter, fewer than two years of periods in common, a place in the year with fewer than two values, or where
 * either of the FIRST TWO series (the pair compared; the others are held the same) has no clear yearly pattern (the share of its variance
 * the places in the year explain beyond the trend, as an F ratio, is below the 5 % point of the F curve; `SEASONS`). */
export function seasonTakenOut(series: Point[][], span: Span): { series: Point[][]; removed: number; problem: SeasonProblem | null } | null {
  const season = SEASONS[span];
  if (!season) return null;
  const finite = series.map((s) => new Map(s.filter((p) => Number.isFinite(p.value)).map((p) => [p.period, p.value])));
  const periods = [...finite[0].keys()].filter((p) => finite.every((m) => m.has(p))).sort();
  const n = periods.length;
  const { length: L } = season;
  if (n < 2 * L) return null;
  const places = periods.map((p) => placeOf(p, L));
  if (Array.from({ length: L }, (_, i) => places.filter((x) => x === i).length).some((c) => c < 2)) return null;
  const t = periods.map((p) => periodsBetween(periods[0], p, span));
  const tMean = t.reduce((s, x) => s + x, 0) / n;
  const trend = t.map((x) => [1, x - tMean]);
  const full = trend.map((r, k) => [...r, ...Array.from({ length: L - 1 }, (_, i) => (places[k] === i + 1 ? 1 : 0))]);
  const df = n - L - 1;
  const out: number[][] = [];
  let problem: SeasonProblem | null = null;
  for (const [i, m] of finite.entries()) {
    const y = periods.map((p) => m.get(p)!);
    // Never singular: the trend column is centred and differs between the periods of one place in the year (at least two each), so neither design is.
    const [flat, left] = [residualsOf(trend, y), residualsOf(full, y)];
    if (i < 2) {
      const [sse0, sse1] = [sumSquares(flat), sumSquares(left)];
      // Values around 1e300 overflow the sums: not a number to compare, and not a reason to compare the raw values instead.
      if (!Number.isFinite(sse0) || !Number.isFinite(sse1)) return { series: [], removed: L, problem: "too-wide" };
      // A series that is exactly its trend and pattern has nothing left over: F is then Infinity (the pattern explained something) or NaN (nothing to explain), which `>=` reads as a pattern or none.
      const f = (sse0 - sse1) / (L - 1) / (sse1 / df);
      if (!(f >= season.at + season.slope / df)) return null;
      // What is left is rounding noise (at most about 1e-9 of the size of the values): a series that is exactly its trend and pattern, such as a budget line.
      if (sse1 <= 1e-18 * sumSquares(y)) problem = "nothing-left";
    }
    out.push(left);
  }
  // The 12 digits are a documented limit (see docs/reference/calculations.md), not a tested value: 6 or 15 digits would stay within the stated accuracy, so no test pins it.
  // Said only once both have been found to have a pattern: a pair without one is compared as it is.
  return { series: out.map((v) => periods.map((period, k) => ({ period, value: Number(v[k].toPrecision(12)) }))), removed: L, problem };
}
