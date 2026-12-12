// Basis choice (GLOSSARY: Analysis; spec 0041, rule 2): whether two Metrics are compared on their values or on how
// they change, so that two Metrics that only share a trend are not read as related. Pure.
// - `changes`: each value minus the value of the period before, worked out on the values' text;
// - `detrended`: each value minus the Metric's own straight-line trend;
// - `basisFor`: "changes" where both series have a trend (the straight line through each explains more than
//   half of its variance, or its slope is beyond chance where there is no yearly pattern, issue 2608), else "values". A function of the two series and their period, nothing else, so a Metric's
//   page, Drivers, the correlation matrix and every later Analysis agree.
import { autocorrelations } from "./effective-count";
import { fractionOf, lowestTerms, minus, nearest, over, plus, times, type Fraction } from "./exact";
import { periodsBetween, type Span } from "./periods";
import { seasonTakenOut } from "./season-adjust";
import type { Point } from "./types";

/** What two Metrics are compared on: how each changed from the period before, or the values as they are. */
export type Basis = "changes" | "values";

/** The words a result gives for its basis, once, wherever it is shown. */
export function basisText(basis: Basis): string {
  return basis === "changes" ? "compared by change, growth removed" : "compared by value";
}

const ONE = BigInt(1);
const whole = (n: number): Fraction => ({ num: BigInt(n), den: ONE });
const sum = (fs: Fraction[]) => fs.reduce((a, b) => lowestTerms(plus(a, b)), whole(0));
// The series as it is read: a value that is not a number (NaN, Infinity) is no value, a period given twice counts once with
// the value given last, and the periods run oldest first.
// Stryker disable next-line EqualityOperator: the periods are unique once the Map has kept one value each, so `<` and `<=` never differ.
const sorted = (a: Point[]) => [...new Map(a.filter((p) => Number.isFinite(p.value)).map((p) => [p.period, p])).values()].sort((x, y) => (x.period < y.period ? -1 : 1));

/** A series as every Method reads it: a value that is not a number is no value, a period given twice counts once with
 * the value given last, and the periods run oldest first. The input is never changed. */
export function readSeries(points: Point[]): Point[] {
  return sorted(points);
}

/** Each value's change on the period before, as a series of the later period: 12 after 10 is 2, and 0.3 after 0.1
 * is exactly 0.2. A value whose period before is missing has no change, so it is left out; the first value has none. */
export function changes(points: Point[], span: Span): Point[] {
  const s = sorted(points);
  const out: Point[] = [];
  for (let i = 1; i < s.length; i++) {
    if (periodsBetween(s[i - 1].period, s[i].period, span) !== 1) continue;
    out.push({ period: s[i].period, value: nearest(minus(fractionOf(s[i].value), fractionOf(s[i - 1].value))) });
  }
  return out;
}

// The straight line through (position, value), by least squares, on exact fractions, where position counts spans from
// the first value (so a missing period leaves a gap in the positions). `n·Sxy`, `n·Sxx` and `n·Syy` are kept as they are:
// the factor n cancels where it is a ratio.
function line(points: Point[], span: Span) {
  const s = sorted(points);
  const n = whole(s.length);
  const xs = s.map((p) => whole(periodsBetween(s[0].period, p.period, span)));
  const ys = s.map((p) => fractionOf(p.value));
  const [sx, sy] = [sum(xs), sum(ys)];
  const about = (as: Fraction[], bs: Fraction[], sa: Fraction, sb: Fraction) => lowestTerms(minus(times(n, sum(as.map((a, i) => times(a, bs[i])))), times(sa, sb)));
  return { s, n, xs, ys, sx, sy, sxy: about(xs, ys, sx, sy), sxx: about(xs, xs, sx, sx), syy: about(ys, ys, sy, sy) };
}

/** Each value minus the Metric's straight-line trend (least squares on the period's position), worked out exactly:
 * what is left when growth is taken out. None for fewer than two values. */
export function detrended(points: Point[], span: Span): Point[] {
  if (sorted(points).length < 2) return [];
  const { s, n, xs, ys, sx, sy, sxy, sxx } = line(points, span);
  const meanX = over(sx, n);
  const meanY = over(sy, n);
  // Two values or more at different periods: Sxx is above 0 (a period given twice is one value in a series).
  const slope = over(sxy, sxx);
  return s.map((p, i) => ({ period: p.period, value: nearest(minus(ys[i], plus(meanY, times(slope, minus(xs[i], meanX))))) }));
}

/** Whether the straight-line trend explains more than half of the series' variance (the one-series check of `basisFor`, which a Look-alike asks of each Metric): R² = Sxy² ÷ (Sxx · Syy) above ½,
 * decided exactly as 2 · Sxy² > Sxx · Syy. A series that does not change (Syy 0) or has fewer than two values (all three 0)
 * has no trend to speak of: the comparison is 0 > 0. */
export function trendsClearly(points: Point[], span: Span): boolean {
  const { sxy, sxx, syy } = line(points, span);
  const [a, b] = [times(whole(2), times(sxy, sxy)), times(sxx, syy)];
  return a.num * b.den > b.num * a.den;
}

/** Whether the straight-line trend is more than chance (issue 2608): the slope's t test at 1 %, decided exactly as (n−2) · Sxy² > c² · (Sxx · Syy − Sxy²),
 * with c the two-sided 1 % point of the t curve for n−2 degrees, `2.576 + 5 ÷ df + 10 ÷ df²` (a close fit to the tables from 4 degrees up). A weaker trend than
 * `trendsClearly` asks for still gives two unrelated Metrics a strength word by what their trends have in common, so it counts here. Fewer than 6 values: no. */
export function trendsReliably(points: Point[], span: Span): boolean {
  const { s, sxy, sxx, syy } = line(points, span);
  // A series that follows its own past (carry-over) wanders into slopes by itself: the t test counts only the values worth independent ones,
  // n · (1 − r) ÷ (1 + r) for the leftovers' carry-over r from one period to the next, where r is above one half (a Metric that is a line under white noise: r about 0).
  const df = Math.floor(s.length * independentShare(detrended(points, span))) - 2;
  if (df < 4) return false;
  const c = 2.576 + 5 / df + 10 / (df * df);
  const [explained, left] = [times(sxy, sxy), minus(times(sxx, syy), times(sxy, sxy))];
  const [a, b] = [times(whole(df), explained), times(fractionOf(c * c), left)];
  return a.num * b.den > b.num * a.den;
}

// Only a strong carry-over cuts the count: a gentler one (up to one half) leaves a real, steady slope still found, so two Metrics that share one are still compared by change (measured, methods guide).
const STRONG_CARRY_OVER = 0.5;

/** The share of the values that are worth independent ones, (1 − r) ÷ (1 + r) for the carry-over r (delay 1) of the values, where r is above one half; 1 otherwise. */
function independentShare(left: Point[]): number {
  return shareForCarryOver(autocorrelations(left.map((p) => p.value), 1)[0]);
}

/** The share for a carry-over r: (1 − r) ÷ (1 + r) where r is above one half (exactly one half still counts as gentle), 1 otherwise or where r is not a number. */
export function shareForCarryOver(r: number): number {
  return Number.isFinite(r) && r > STRONG_CARRY_OVER ? (1 - r) / (1 + r) : 1;
}

/** The basis two series are compared on: "changes" where both trend clearly, or beyond chance where they have no yearly pattern to take out (a pair with
 * one is read after its own trend and pattern are taken out instead, season-adjust.ts, issue 2496), else "values". `a` and `b` are on the same
 * periods, each `span` long. */
export function basisFor(a: Point[], b: Point[], span: Span): Basis {
  if (trendsClearly(a, span) && trendsClearly(b, span)) return "changes";
  return trendsReliably(a, span) && trendsReliably(b, span) && !seasonTakenOut([a, b], span) ? "changes" : "values";
}
