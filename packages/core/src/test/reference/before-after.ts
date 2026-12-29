// The references for Student's t curve, before and after and the change point (spec 0041, ticket 7; GLOSSARY: Analysis), written
// from the textbooks on exact fractions and sharing nothing with src/methods/ but types:
// - a straight line is the solution of the normal equations by Cramer's rule, [n Σx; Σx Σx²]·[a b] = [Σy Σxy], and its misses are
//   summed from the residuals y − a − b·x (the code works from sums about the means, Sxx, Sxy and Syy − Sxy²/Sxx);
// - the gap of the values after a date is their mean less the mean of the line's values there, and the variance of that gap is
//   the squared miss · (1/m + c'(X'X)⁻¹c) with c = (1, x̄ₐ) and (X'X)⁻¹ = [Σx² −Σx; −Σx n] ÷ det written out (the code uses the
//   closed form 1/m + 1/n + (x̄ₐ − x̄)² ÷ Sxx);
// - the change point tries every date by fitting both parts from scratch, and its chance rule is the F ratio of (SSE₀ − SSE₁) ÷ 2
//   to SSE₁ ÷ (n − 4), whose chance of being exceeded is (1 + 2F ÷ (n − 4))^(−(n − 4)/2), compared with 1 in 20 divided by the
//   number of dates tried;
// - Student's t curve is the regularized incomplete beta function, I_x(½, ν ÷ 2) = the chance within ±t, by Lentz's continued fraction, with
//   x = t² ÷ (ν + t²) and the logarithm of Γ at whole and half-whole numbers summed from its recurrence (the code uses the finite
//   trigonometric sums of Abramowitz and Stegun 26.7.3 and 26.7.4); the quantile is found by bisection.
import { compareExact, fraction, minus, nearestDoubleOf, plus, sumOf, ZERO, type Exact } from "./exact";

const times = (a: Exact, b: Exact) => fraction(a.num * b.num, a.den * b.den);
const divide = (a: Exact, b: Exact) => fraction(a.num * b.den, a.den * b.num);
const whole = (n: number) => fraction(BigInt(n), 1n);

/** The straight line through the points by the normal equations (Cramer's rule): intercept, slope, and the squared misses. */
export function referenceLine(x: readonly number[], y: readonly Exact[]): { intercept: Exact; slope: Exact; sse: Exact } {
  const xs = x.map(whole);
  const n = whole(x.length);
  const [sx, sy] = [sumOf(xs), sumOf(y)];
  const sxx = sumOf(xs.map((v) => times(v, v)));
  const sxy = sumOf(xs.map((v, i) => times(v, y[i])));
  const det = minus(times(n, sxx), times(sx, sx));
  const slope = divide(minus(times(n, sxy), times(sx, sy)), det);
  const intercept = divide(minus(times(sy, sxx), times(sx, sxy)), det);
  const miss = xs.map((v, i) => minus(y[i], plus(intercept, times(slope, v))));
  return { intercept, slope, sse: sumOf(miss.map((r) => times(r, r))) };
}

/** The gap to the line before a date, with what the 80 % range is made of: the exact gap, the exact squared spread of the gap (the squared miss times its factor), and the counts. */
export function referenceAfter(before: { x: number; y: Exact }[], after: { x: number; y: Exact }[]) {
  const [n, m] = [before.length, after.length];
  const { intercept, slope, sse } = referenceLine(before.map((p) => p.x), before.map((p) => p.y));
  const predicted = after.map((p) => plus(intercept, times(slope, whole(p.x))));
  const expected = divide(sumOf(predicted), whole(m));
  const actual = divide(sumOf(after.map((p) => p.y)), whole(m));
  const gap = minus(actual, expected);
  // The squared miss of the line, s² = SSE ÷ (n − 2), and the variance of the line's mean value over the periods after,
  // c'(X'X)⁻¹c · s², with c = (1, mean position after).
  const s2 = divide(sse, whole(n - 2));
  const xs = before.map((p) => whole(p.x));
  const [sx, sxx] = [sumOf(xs), sumOf(xs.map((v) => times(v, v)))];
  const det = minus(times(whole(n), sxx), times(sx, sx));
  const cx = divide(sumOf(after.map((p) => whole(p.x))), whole(m));
  const quadratic = divide(minus(plus(sxx, times(whole(n), times(cx, cx))), times(whole(2), times(cx, sx))), det);
  const variance = times(s2, plus(divide(whole(1), whole(m)), quadratic));
  return { n, m, slope, intercept, sse, s2, expected, actual, gap, variance, quadratic };
}

/** The lag-1 carry-over of the line's misses (only between neighbouring positions), and whether it keeps a claim back on a short straight-line history (under 36 periods, above 0.1). */
export function referenceDrifts(before: { x: number; y: Exact }[]): boolean {
  const { intercept, slope } = referenceLine(before.map((p) => p.x), before.map((p) => p.y));
  const miss = before.map((p) => nearestDoubleOf(minus(p.y, plus(intercept, times(slope, whole(p.x))))));
  let along = 0;
  let all = 0;
  for (let i = 0; i < miss.length; i++) {
    all += miss[i] * miss[i];
    if (i > 0 && before[i].x === before[i - 1].x + 1) along += miss[i] * miss[i - 1];
  }
  return before.length < 36 && along > 0.1 * all;
}

/** What this kind of line missed by before the date, in spreads of the gap: from every origin k (half the values on, and at least four origins
 * where the values allow it) the line on the first k values against the next `m`, |gap| over the root of its exact variance; the smallest size
 * that at least 4 in 5 of one more would stay within (rank r ≥ 0.8 (j + 1), the largest where no rank is that far), from at least 4 sizes; else null. */
export function referencePast(before: { x: number; y: Exact }[], m: number): number | null {
  const last = before.length - m;
  const sizes: number[] = [];
  for (let k = Math.max(4, Math.min(Math.ceil(before.length / 2), last - 3)); k <= last; k++) {
    const at = referenceAfter(before.slice(0, k), before.slice(k, k + m));
    if (at.sse.num !== 0n) sizes.push(Math.abs(nearestDoubleOf(at.gap)) / Math.sqrt(nearestDoubleOf(at.variance)));
  }
  if (sizes.length < 4) return null;
  sizes.sort((a, b) => a - b);
  return sizes.find((_, i) => 5 * (i + 1) >= 4 * (sizes.length + 1)) ?? sizes[sizes.length - 1];
}

/** How many spreads either side the 80 % range takes: the t point, or the past misses' where they are a quarter wider or more; and whether a range may be said at all. */
export function referenceReach(before: { x: number; y: Exact }[], m: number, nu: number): { times: number; ranged: boolean } {
  const [t, past] = [referenceTQuantile(0.9, nu), referencePast(before, m)];
  return { times: past !== null && past > 1.25 * t ? past : t, ranged: past !== null || referenceLine(before.map((p) => p.x), before.map((p) => p.y)).sse.num === 0n };
}

/** The range of the share of the trend's level, by Fieller (the ratio ρ of the mean after to the level the line gives there): the ρ for which
 * (Y − ρE)² ≤ t² · s² · (1/m + ρ² · q) holds, found by bisection outward from Y ÷ E, where it certainly holds; null where it has no end (E² ≤ t²s²q). In percent over the level. */
export function referenceShareRange(ref: ReturnType<typeof referenceAfter>, nu: number, times = referenceTQuantile(0.9, nu)): { lo: number; hi: number } | null {
  const [E, Y, s2, q, m] = [nearestDoubleOf(ref.expected), nearestDoubleOf(ref.actual), nearestDoubleOf(ref.s2), nearestDoubleOf(ref.quadratic), ref.m];
  const t2 = times ** 2;
  if (E * E <= t2 * s2 * q) return null;
  // A line with no miss at all has no spread: the range is the one point.
  if (s2 === 0) return { lo: 100 * (Y / E - 1), hi: 100 * (Y / E - 1) };
  const inside = (rho: number) => (Y - rho * E) ** 2 <= t2 * s2 * (1 / m + rho * rho * q);
  const edge = (direction: 1 | -1) => {
    let [good, step] = [Y / E, 1];
    while (inside(good + direction * step)) step *= 2;
    let bad = good + direction * step;
    for (let i = 0; i < 200; i++) {
      const mid = (good + bad) / 2;
      if (inside(mid)) good = mid;
      else bad = mid;
    }
    return (good + bad) / 2;
  };
  return { lo: 100 * (edge(-1) - 1), hi: 100 * (edge(1) - 1) };
}

/** What the change point tries: for every date with at least 4 values each side, both parts fitted from scratch; the best date (the earliest of equal misses), and whether it clears the chance rule. */
export function referenceChange(x: readonly number[], y: readonly Exact[]) {
  const n = x.length;
  const tries = n - 7;
  let best: { k: number; sse: Exact; left: ReturnType<typeof referenceLine>; right: ReturnType<typeof referenceLine> } | null = null;
  for (let k = 4; k <= n - 4; k++) {
    const left = referenceLine(x.slice(0, k), y.slice(0, k));
    const right = referenceLine(x.slice(k), y.slice(k));
    const sse = plus(left.sse, right.sse);
    if (best === null || compareExact(sse, best.sse) < 0) best = { k, sse, left, right };
  }
  const { k, sse, left, right } = best!;
  const one = referenceLine(x, y);
  const d = n - 4;
  let found = false;
  if (compareExact(one.sse, ZERO) > 0) {
    if (compareExact(sse, ZERO) === 0) found = true;
    else {
      // The chance of an F at least this large, (1 + 2F ÷ d)^(−d/2), against 1 in 20 per date tried: (1 + 2F ÷ d)^d > (20 · tries)².
      const f = divide(divide(minus(one.sse, sse), whole(2)), divide(sse, whole(d)));
      const base = plus(whole(1), divide(times(whole(2), f), whole(d)));
      found = compareExact({ num: base.num ** BigInt(d), den: base.den ** BigInt(d) }, whole((20 * tries) ** 2)) > 0;
    }
  }
  const at = whole(x[k]);
  const step = minus(plus(right.intercept, times(right.slope, at)), plus(left.intercept, times(left.slope, at)));
  return { n, tries, index: k, sse0: one.sse, sse1: sse, left, right, step, found, slopeChange: minus(right.slope, left.slope) };
}

// ---- Student's t curve ----

/** ln Γ(k ÷ 2) for a whole k ≥ 1: Stirling's series from 30 on, and below that Γ(z + 1) = z·Γ(z) up to it. */
function lnGammaHalf(k: number): number {
  let [z, shift] = [k / 2, 0];
  for (; z < 30; z += 1) shift -= Math.log(z);
  const stirling = (z - 0.5) * Math.log(z) - z + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * z) - 1 / (360 * z ** 3) + 1 / (1260 * z ** 5) - 1 / (1680 * z ** 7);
  return stirling + shift;
}

// Lentz's continued fraction for the incomplete beta function (Numerical Recipes, betacf).
function betaFraction(a: number, b: number, x: number): number {
  const tiny = 1e-300;
  const [qab, qap, qam] = [a + b, a + 1, a - 1];
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 100_000; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-16) break;
  }
  return h;
}

/** The regularized incomplete beta function I_x(a, b) for a and b whole or half-whole (given as twice themselves, `a2` and `b2`), x from 0 to 1. */
function beta(x: number, a2: number, b2: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const [a, b] = [a2 / 2, b2 / 2];
  const front = Math.exp(lnGammaHalf(a2 + b2) - lnGammaHalf(a2) - lnGammaHalf(b2) + a * Math.log(x) + b * Math.log1p(-x));
  return x < (a + 1) / (a + b + 2) ? (front * betaFraction(a, b, x)) / a : 1 - (front * betaFraction(b, a, 1 - x)) / b;
}

/** Student's t curve: the chance of a value at or below `t` with `nu` degrees of freedom. The chance of a value within ±|t| is
 * I_x(½, ν ÷ 2) with x = t² ÷ (ν + t²), which keeps its digits near 0; the curve is symmetric. */
export function referenceTCdf(t: number, nu: number): number {
  const x = nu / (nu + t * t);
  // A tail (far below 0, x not near 1): ½ · I_x(ν/2, ½) from its power series x^a ÷ (a · B(a, ½)) · Σ (a)ₖ (½)ₖ ÷ ((a + 1)ₖ k!) xᵏ (A&S 6.6.8),
  // a different route from the continued fraction, with no subtraction. Where x is near 1 the chance is not small, and the
  // chance within ±t below keeps its digits.
  if (t < 0 && x < 0.995) {
    const a = nu / 2;
    let [term, sum] = [1, 1];
    for (let k = 1; term > 1e-18 * sum; k++) {
      term *= ((a + k - 1) * (k - 0.5) * x) / ((a + k) * k);
      sum += term;
    }
    const lnFront = a * Math.log(x) - Math.log(a) - (lnGammaHalf(nu) + 0.5 * Math.log(Math.PI) - lnGammaHalf(nu + 1));
    return 0.5 * Math.exp(lnFront) * sum;
  }
  const within = beta((t * t) / (nu + t * t), 1, nu);
  return t >= 0 ? 0.5 + within / 2 : 0.5 - within / 2;
}

/** The point below which a t value lies with chance `p` (0.5 to 0.999), by bisection on the curve. */
export function referenceTQuantile(p: number, nu: number): number {
  let [lo, hi] = [0, 1e4];
  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2;
    if (referenceTCdf(mid, nu) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The half-width of a range of an exact squared spread: the t point (0.9 below it for the 80 % range, 0.975 for the 95 % bar of a claim) times its square root, the root taken of the double nearest the exact variance. */
export function referenceHalf(variance: Exact, nu: number, below = 0.9): number {
  return referenceTQuantile(below, nu) * Math.sqrt(nearestDoubleOf(variance));
}

/** Before and after read year on year (issue 2489, point 1), worked out from the definition and sharing nothing with src/methods/: the
 * rows are positions in the calendar (months, say) with exact values, `start` the position the date falls on, `length` the periods in
 * a year. The change of a period is its value less the value `length` positions earlier, which must lie before `start`. The straight
 * line is fitted to the changes before `start` (`referenceAfter`), and the changes are read year on year only where
 * 2 · SSE_changes ÷ (n_changes − 2) < SSE_values ÷ (n − 2) (the squared miss of the changes is under half that of the values), by
 * cross-multiplying the two. The levels are put back by the mean of the values a year before the periods since. Null where the changes
 * are not read, with the plain `referenceAfter` the answer then. */
export function referenceYearOnYear(rows: { x: number; y: Exact }[], start: number, length: number) {
  const [before, after] = [rows.filter((r) => r.x < start), rows.filter((r) => r.x >= start)];
  const yearAgo = (r: { x: number }) => before.find((b) => b.x === r.x - length);
  const changes = (of: { x: number; y: Exact }[]) => of.flatMap((r) => { const y = yearAgo(r); return y ? [{ x: r.x, y: minus(r.y, y.y) }] : []; });
  const [dBefore, dAfter] = [changes(before), changes(after)];
  if (dBefore.length < 3 || dAfter.length === 0) return null;
  const plain = referenceLine(before.map((r) => r.x), before.map((r) => r.y));
  const moved = referenceLine(dBefore.map((r) => r.x), dBefore.map((r) => r.y));
  const lhs = times(times(whole(2), moved.sse), whole(before.length - 2));
  const rhs = times(plain.sse, whole(dBefore.length - 2));
  if (compareExact(lhs, rhs) >= 0) return null;
  const base = divide(sumOf(dAfter.map((r) => yearAgo(r)!.y)), whole(dAfter.length));
  const ref = referenceAfter(dBefore, dAfter);
  return { ref, base, expected: plus(ref.expected, base), actual: plus(ref.actual, base), unmatched: after.length - dAfter.length };
}

/** The noise of a year-on-year gap by plain dense linear algebra, sharing nothing with `yearlyNoise` (issue 2504). Values v (`size` of them,
 * each of noise σ²) give the changes c = D v (one row per change: +1 at `cur[i]`, −1 at `prev[i]`); the line is fitted to them at positions
 * `x` by β = (XᵀX)⁻¹Xᵀc with X = [1, x]; the gap is the mean of m changes since (their own noise, plus the mean of the values `afterPrev` a
 * year before) less the line read at `xAfter`. Returns tr(MC) with M = I − X(XᵀX)⁻¹Xᵀ and C = D Dᵀ (SSE ÷ it is σ̂²), tr(MCMC), the Satterthwaite
 * degrees of freedom tr(MC)² ÷ tr(MCMC), and 1/m + aᵀa where a are the weights of the values v in the gap. */
export function referenceYearlyNoise(x: number[], cur: number[], prev: number[], afterPrev: number[], xAfter: number, size: number) {
  const k = x.length;
  const m = afterPrev.length;
  const D = x.map((_, i) => Array.from({ length: size }, (_, v) => (v === cur[i] ? 1 : 0) - (v === prev[i] ? 1 : 0)));
  const mulM = (a: number[][], b: number[][]) => a.map((row) => b[0].map((_, j) => row.reduce((s, v, l) => s + v * b[l][j], 0)));
  const tr = (a: number[][]) => a.reduce((s, row, i) => s + row[i], 0);
  const X = x.map((v) => [1, v]);
  const XtX = [[k, x.reduce((s, v) => s + v, 0)], [x.reduce((s, v) => s + v, 0), x.reduce((s, v) => s + v * v, 0)]];
  const det = XtX[0][0] * XtX[1][1] - XtX[0][1] * XtX[1][0];
  const inv = [[XtX[1][1] / det, -XtX[0][1] / det], [-XtX[1][0] / det, XtX[0][0] / det]];
  const H = mulM(mulM(X, inv), X[0].map((_, j) => X.map((r) => r[j])));
  const M = H.map((row, i) => row.map((v, j) => (i === j ? 1 : 0) - v));
  const C = mulM(D, D[0].map((_, j) => D.map((r) => r[j])));
  const MC = mulM(M, C);
  const divisor = tr(MC);
  const square = tr(mulM(MC, MC));
  // The weights of the values in the gap: −(1/m)·[a value a year before a period since] − (1, xAfter)(XᵀX)⁻¹Xᵀ D.
  const rowAfter = [1, xAfter];
  const hat = [0, 1].map((r) => X.map((_, i) => inv[r][0] * X[i][0] + inv[r][1] * X[i][1]));
  const h = X.map((_, i) => rowAfter[0] * hat[0][i] + rowAfter[1] * hat[1][i]);
  const a = Array.from({ length: size }, (_, v) => -afterPrev.filter((p) => p === v).length / m - h.reduce((s, hi, i) => s + hi * D[i][v], 0));
  return { divisor, square, df: (divisor * divisor) / square, factor: 1 / m + a.reduce((s, v) => s + v * v, 0) };
}
