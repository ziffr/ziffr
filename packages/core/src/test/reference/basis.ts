// The reference for basis choice (spec 0041, rule 2; GLOSSARY: Analysis), written from the definitions on exact
// fractions and sharing nothing with basis.ts:
// - a change is a value minus the value one period earlier;
// - the straight line through the points (x, y) has slope Sxy ÷ Sxx and intercept ȳ − slope · x̄, with the sums taken
//   about the means; what is left of a value is y − (intercept + slope · x);
// - the line explains R² = 1 − SSE ÷ SST of the variance, SSE the sum of the squared leftovers and SST the sum of
//   the squared distances from ȳ. A series is trending when R² is above ½ (a series that does not change is not),
//   and two series are compared by change when both are.
import { compareExact, exactOf, nearestDoubleOf, fraction, minus, plus, ZERO, type Exact } from "./exact";

const times = (a: Exact, b: Exact) => fraction(a.num * b.num, a.den * b.den);
const divide = (a: Exact, b: Exact) => fraction(a.num * b.den, a.den * b.num);
const whole = (n: number) => fraction(BigInt(n), 1n);
const total = (vs: readonly Exact[]) => vs.reduce(plus, ZERO);

/** The change from `before` to `now`. */
export const referenceChange = (before: Exact, now: Exact): Exact => minus(now, before);

/** The least-squares line through (x, y), its leftovers and how much of the variance it explains; null for fewer than
 * two points, or points all at one x. `r2` is null where the y do not vary. */
export function referenceLine(xs: readonly number[], ys: readonly Exact[]): { intercept: Exact; slope: Exact; leftovers: Exact[]; r2: Exact | null } | null {
  const n = xs.length;
  const px = xs.map(whole);
  const mean = (vs: readonly Exact[]) => divide(total(vs), whole(n));
  if (n < 2) return null;
  const [mx, my] = [mean(px), mean(ys)];
  const sxx = total(px.map((x) => times(minus(x, mx), minus(x, mx))));
  if (sxx.num === 0n) return null;
  const sxy = total(px.map((x, i) => times(minus(x, mx), minus(ys[i], my))));
  const slope = divide(sxy, sxx);
  const intercept = minus(my, times(slope, mx));
  const leftovers = px.map((x, i) => minus(ys[i], plus(intercept, times(slope, x))));
  const sst = total(ys.map((y) => times(minus(y, my), minus(y, my))));
  const sse = total(leftovers.map((e) => times(e, e)));
  return { intercept, slope, leftovers, r2: sst.num === 0n ? null : minus(whole(1), divide(sse, sst)) };
}

/** Whether the line explains more than half of the variance. */
export function referenceTrending(xs: readonly number[], ys: readonly Exact[]): boolean {
  const line = referenceLine(xs, ys);
  return !!line?.r2 && compareExact(line.r2, fraction(1n, 2n)) > 0;
}

// The two-sided 1 % point of Student's t (scipy.stats.t.ppf(0.995, df)) for 4 to 34 degrees of freedom (issue 2608).
const T_AT_1_PERCENT = [4.604, 4.032, 3.707, 3.499, 3.355, 3.250, 3.169, 3.106, 3.055, 3.012, 2.977, 2.947, 2.921, 2.898, 2.878, 2.861, 2.845, 2.831, 2.819, 2.807, 2.797, 2.787, 2.779, 2.771, 2.763, 2.756, 2.750, 2.744, 2.738, 2.733, 2.728];

/** Whether the slope is beyond chance at 1 % (Student's t on n − 2 degrees): t² = R² · df ÷ (1 − R²) above the point of the t curve squared, from the table. Fewer than 6 points: no. */
export function referenceSlopeBeyondChance(xs: readonly number[], ys: readonly Exact[]): boolean {
  const fit = referenceLine(xs, ys);
  const r2 = fit?.r2;
  // Where the leftovers' carry-over r (delay 1) is above one half, the values count only as n · (1 − r) ÷ (1 + r) independent ones (a series that follows its own past wanders into slopes); a gentler carry-over counts every value.
  const e = (fit?.leftovers ?? []).map(nearestDoubleOf);
  const m = e.reduce((a, b) => a + b, 0) / (e.length || 1);
  const ss = e.reduce((a, b) => a + (b - m) ** 2, 0);
  let lag = 0;
  for (let t = 0; t + 1 < e.length; t++) lag += (e[t] - m) * (e[t + 1] - m);
  const r = ss > 0 ? lag / ss : 0;
  const df = Math.floor(xs.length * (r > 0.5 ? (1 - r) / (1 + r) : 1)) - 2;
  if (!r2 || df < 4) return false;
  const c = exactOf(String(T_AT_1_PERCENT[df - 4]));
  return compareExact(times(r2, whole(df)), times(times(c, c), minus(whole(1), r2))) > 0;
}

/** "changes" where both series trend, or (with no yearly pattern to take out, said by `season`) both slopes are beyond chance; else "values". */
export function referenceBasis(xs: readonly number[], a: readonly Exact[], b: readonly Exact[], season = false): "changes" | "values" {
  if (referenceTrending(xs, a) && referenceTrending(xs, b)) return "changes";
  return !season && referenceSlopeBeyondChance(xs, a) && referenceSlopeBeyondChance(xs, b) ? "changes" : "values";
}
