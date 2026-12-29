// Before and after (GLOSSARY: Analysis, Takeaway, Recipe; spec 0041, Method `afterDate`): did a Metric run above or below where
// its own trend pointed after a date, and by how much, with the range that gap is likely between. The Recipe "Did it work?"
// asks it, optionally with a Metric that should not have been touched, set beside it. Pure.
//
// The trend is the least-squares straight line through the periods before the date, by their position in the calendar (a
// period without a value leaves a gap in the positions and is never filled in). The periods that start on or after the date are
// "after"; a period that began before the date and runs past it holds both and is left out of both, and said. The gap is
// the mean of the values after, less the mean of the line's values there (the line's value at the mean position, for a line),
// worked out exactly on the values' text; only the last step to a double is not exact.
//
// The range is the textbook prediction interval for the mean of m new values about a line fitted to n: the gap ± t · s ·
// √(1/m + 1/n + (x̄ₐ − x̄ᵦ)² ÷ Sxx), with s² = SSE ÷ (n − 2) the squared misses of the line before the date and t the point of
// Student's t curve with n − 2 degrees of freedom that holds 80 % (0.9 below it, t-curve.ts); the 80 % range is what is printed, to read the size by.
// A claim is made on a stricter bar (issue 2504): the gap must be further from 0 than the 95 % range's half-width (`bar`, 0.975 below it), a
// two-sided test at 5 %, so a Metric with no change is told it changed about 1 time in 20, not 1 in 5. Year on year (below) the degrees of
// freedom are 2/3 of the rows' (`degreesOf`). It assumes the ups and downs
// after the date are as large as those before it, that each is independent of the one before, and that the trend would have
// carried on: the Takeaway says so. It is a range, never a verdict: no strength word is given.
//
// The formula above trusts the line. So on the straight path the same kind of line is also asked how it did earlier: from every
// origin with half the values before the date, fitted and carried over as many periods as there are since (`pastSpreads`). Where
// the size 4 in 5 of those misses stayed within is a quarter larger than the t point or more (`WIDEN_FROM`), the range and the
// claim bar widen to it; with fewer than 4 such misses no range is said. And under 36 periods (`DRIFT_HISTORY`) whose misses
// lean the same way, a claim is never more than "not very sure".
// A short history gets no claim either where carry-over cannot be ruled out (`cannotRuleOutCarry`, issue 2504): r1 estimated from a few values is
// biased downwards and noisy, so the 2/√m flag misses most of it. Ziffr would rather say nothing than call a drift a change. The cost, a real
// step found less often on short histories, is measured in `before-after-claim-rate.test.ts`.
import { readSeries } from "../basis";
import { fractionOf, nearest, type Fraction } from "../exact";
import { formatDate, formatNumber, type ValueUnit } from "../format";
import { periodEnd, periodsBetween, shiftPeriod, type Span } from "../periods";
import type { ChartPart } from "../result-chart";
import { afterChart } from "../result-charts";
import { checkSuitability, SEASON_LENGTH, type Finding } from "../suitability";
import { decimalsApart, plainValue, SHARE_UNIT, signedText, sizeText } from "../takeaways/sizes";
import { atMost, gapJudgement, type Judgement } from "../takeaways/judging";
import { gapOutlook, type Outlook } from "../takeaways/outlook";
import { answerTakeaway, refusalTakeaway, sayIn, stamp, type Figure, type NumberRow, withinBudget, type Takeaway, type TakeawayContext } from "../takeaways/takeaway";
import type { CaseKey, Slots } from "../takeaways/wording";
import type { Point } from "../types";
import { carriesOver, carryOf } from "./carry-over";
import { add, div, mul, sub, total, whole } from "./fractions";
import { fourInFive } from "./range-calibration";
import { LIKELY, tQuantile } from "./t-curve";

/** The level a gap must clear before the Takeaway says anything changed: the gap's range at 95 % leaves out zero, so a Metric with no change
 * at all is told it changed in about 1 run in 20 (5 %), not the 1 in 5 that the 80 % range ("likely between") gives. Two levels on purpose:
 * 80 % is the range to read the size by, where a range that is too wide hides the size; 95 % is the bar for a claim, where a wrong claim is
 * acted on. The bar is the one-sided-by-sign test: |gap| > t(0.975) · s · √(1/m + 1/n + (x̄ₐ − x̄)² ÷ Sxx), the two-sided 5 % test of "no change". */
export const CLAIM = 0.975;

/** The fewest year-on-year changes before the date that a Metric with a season is read on (issue 2504, 2559). With 3 changes (15 months of
 * values, say) the claim rate measured 7.5 to 14 % in a Metric with no change (the gap and the misses are too far from independent, and the
 * choice between the readings is made on the same few values); from 8 it is 1.7 to 5.5 %. Below it no claim is made, and the Takeaway says so. */
export const MIN_CHANGES = 8;

/** Which values each year-on-year change is made of, by place in the values before the date: change `i` is value `cur[i]` less value
 * `prev[i]`; `afterPrev` are the values a year before each period since the date; `size` is the number of values before the date. */
export type Links = { cur: number[]; prev: number[]; afterPrev: number[]; size: number };

/** What the noise of a year-on-year gap is made of, from the weights of the values (issue 2504, where the first rule, 2/3 of the rows'
 * degrees of freedom, was right only for a long history). Let σ² be the noise of one value (a fixed yearly pattern is gone from the
 * changes). A change is `c = D v`, with D one row per change (+1 at its value, −1 at the value a year before). The line fitted to the k
 * changes has the residual matrix M = I − H (H the hat matrix of the positions), so its squared misses are SSE = cᵀ M c and
 *   E[SSE] = σ² · tr(M C), with C = D Dᵀ the covariance of the changes in units of σ²,
 * so σ̂² = SSE ÷ tr(M C) is unbiased (for a plain line C = I and tr(M) = k − 2, the usual divisor). The gap is the mean of the m periods since
 * (each their own noise σ², independent of the values before) less the mean of their values a year before, less the line read at the mean
 * position, Σ hᵢ cᵢ with hᵢ = 1/k + (x̄ₐ − x̄)(xᵢ − x̄) ÷ Sxx. That is a sum of the noise of the periods since and a weighted sum of the
 * values before, a = −(1/m)·[a value a year before a period since] − Σ hᵢ ([curᵢ] − [prevᵢ]), so its variance is σ² · (1/m + aᵀa) exactly,
 * which counts that a value a year before a period since also sits in a change before the date (the assumption of independent changes
 * did not, and was too small by a factor of 1.26 to 1.44 at 36 months). SSE is a sum of squares with weights the eigenvalues of M C, so
 * Satterthwaite's degrees of freedom are tr(M C)² ÷ tr(M C M C) (for a plain line k − 2). The gap and SSE are not exactly independent
 * here (the plain line has them so), which is why the claim rate is measured in before-after-claim-rate.test.ts and not taken from this.
 * `divisor` is tr(M C), `factor` is 1/m + aᵀa, `df` the degrees of freedom (a double: the caller rounds it down). Not defined where `tr(M C)` is 0, which 8 or more changes never give. */
export function yearlyNoise(dx: number[], sxx: number, reach: number, m: number, links: Links): { divisor: number; factor: number; df: number } {
  const k = dx.length;
  const h = dx.map((d) => 1 / k + (reach * d) / sxx);
  const a = new Array<number>(links.size).fill(0);
  for (const j of links.afterPrev) a[j] -= 1 / m;
  // Stryker disable next-line EqualityOperator: `i <= k` runs once more with nothing to read (undefined places), which writes a property no sum over the places reads.
  for (let i = 0; i < k; i++) {
    a[links.cur[i]] -= h[i];
    a[links.prev[i]] += h[i];
  }
  const factor = 1 / m + a.reduce((s, v) => s + v * v, 0);
  // G = M C, with M = I − H and C[a][b] the shared values of change a and b (+1 for the same position, −1 for one's value being the other's year before).
  const c = (x: number, y: number) => Number(links.cur[x] === links.cur[y]) + Number(links.prev[x] === links.prev[y]) - Number(links.cur[x] === links.prev[y]) - Number(links.prev[x] === links.cur[y]);
  const cc = Array.from({ length: k }, (_, x) => Array.from({ length: k }, (_, y) => c(x, y)));
  const g = Array.from({ length: k }, (_, x) => Array.from({ length: k }, (_, y) => {
    let s = 0;
    for (let z = 0; z < k; z++) s += (Number(x === z) - 1 / k - (dx[x] * dx[z]) / sxx) * cc[z][y];
    return s;
  }));
  let [divisor, square] = [0, 0];
  for (let x = 0; x < k; x++) {
    divisor += g[x][x];
    for (let y = 0; y < k; y++) square += g[x][y] * g[y][x];
  }
  // G has the eigenvalues of M C, which are not negative and not all 0 for 8 or more changes, so both traces are above 0 and no guard is needed.
  return { divisor, factor, df: (divisor * divisor) / square };
}

/** How many periods before the date a Takeaway looks at, at most: the latest 120 (spec 0041, Limits). */
export const MAX_PERIODS = 120;

/** The values of a series split at a date: those that start before it and end before it (`before`), those that start on or
 * after it (`after`), and the one that began before the date and runs past it, which belongs to neither (`straddle`). */
export type Split = { before: Point[]; after: Point[]; straddle: Point | null };

/** The gap to the trend and its range. `gap` is what the values after the date averaged, less what the trend gave there; `lo` and
 * `hi` are the 80 % range around it; `share` is the same as a percentage of where the trend pointed, where that is above 0. `fits`
 * says the line before the date had no miss at all, so the range has no width to go by. */
export type AfterDate = {
  ok: true;
  before: number;
  after: number;
  /** The slope of the trend, in the Metric's unit per period. */
  slope: number;
  /** Where the trend pointed, averaged over the periods after the date. */
  expected: number;
  /** What the values after the date averaged. */
  actual: number;
  gap: number;
  /** The degrees of freedom of the gap's range (Student's t curve): what the sureness cut points of the gap are read on (takeaways/detectability.ts). */
  df: number;
  half: number;
  /** How far the gap must be from 0 before the Takeaway says something changed: the half-width of its 95 % range (`CLAIM`). */
  bar: number;
  lo: number;
  hi: number;
  /** The typical miss of the line before the date: √(SSE ÷ (n − 2)). */
  spread: number;
  share: { gap: number; lo: number; hi: number } | null;
  /** Whether a range may be said. False where the gap is read on a straight line and there are too few past misses to judge the line by
   * (under `after` + 7 periods with a value before the date): `half`, `lo`, `hi` and the ends of `share` are then those of the plain
   * formula, which holds far less than 4 times in 5 on a Metric that drifts, and must not be shown. */
  ranged: boolean;
  /** Fewer than `DRIFT_HISTORY` periods with a value before the date, and neighbouring misses of the line lean the same way (r₁ above 0):
   * such a series can drift a long way by itself, so a claim is never said with more than "not very sure". */
  runsOn: boolean;
  fits: boolean;
  /** The misses of the line before the date carry over from one period to the next (carry-over.ts): the range takes them as independent. */
  carries: boolean;
  /** The history is too short to rule out ups and downs that carry over (`cannotRuleOutCarry`): no claim is made, however large the gap. */
  drifts: boolean;
  /** The gap is read year on year: each period since the date against the same period a year before, and the trend is the one of that
   * year-on-year change (see `YEARLY_BAR`). `slope` and `spread` are then those of the year-on-year change, `expected` and `actual`
   * are still levels of the Metric, and `share` is null. */
  yearly: boolean;
  /** How many periods since the date had no value a year before (before the date) and were left out; 0 unless `yearly`. */
  unmatched: number;
  /** The span has a yearly (for days, weekly) pattern but there are too few periods before the date to set the periods since against the
   * same period a year before (under a year and 3 periods, or none since with a value then): the plain reading stands, and it cannot
   * tell the pattern from a change. The Takeaway cautions and makes no claim (issue 2559): fewer than `MIN_CHANGES` (8) periods before the date with a value a season earlier
   * (monthly under 20 months of values before the date, quarterly under 12 quarters, weekly under 60 weeks, daily under 15 days). */
  short: boolean;
  /** The values before the date have a yearly pattern that is faint (`SEASON_MAYBE`) but not clear enough to read year on year: the plain reading stands. */
  maybe: boolean;
  /** Where the Metric could be read year on year but is read plainly (a pattern too faint to tell), a claim also needs the year-on-year reading to clear its own bar: a faint pattern the plain line cannot follow made it claim 8 to 20 % of the time with no change. True where year on year is not possible or is the reading. */
  backed: boolean;
};

/** Why there is no gap: the date is not a day, fewer than 3 values before it or none after it, or a number too large to work out. */
export type NoAfterDate = { ok: false; why: "date" | "before" | "after" | "huge" };

const ZERO = BigInt(0);

/** Whether a text is a real calendar day written yyyy-mm-dd. */
export function isDay(text: unknown): text is string {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, day] = text.split("-").map(Number);
  // setUTCFullYear, since Date.UTC reads the years 0 to 99 as 1900 to 1999. A month or a day that is too large or too small rolls
  // over into another month, so the month still being the one written says the whole date is real.
  const d = new Date(0);
  d.setUTCFullYear(y, m - 1, day);
  return d.getUTCMonth() === m - 1;
}

/** The series split at a date; null where `date` is not a day. A value that is not a number is no value, a period twice counts
 * once with the value given last, and the periods run oldest first. */
export function splitAt(points: Point[], span: Span, date: string): Split | null {
  if (!isDay(date)) return null;
  const out: Split = { before: [], after: [], straddle: null };
  for (const p of readSeries(points)) {
    if (p.period >= date) out.after.push(p);
    else if (periodEnd(p.period, span) >= date) out.straddle = p;
    else out.before.push(p);
  }
  return out;
}

/** A period's value held exactly, for the straight line. */
export type Row = { period: string; y: Fraction };

/** A yearly pattern is read year on year only where the typical miss of the year-on-year change is well below the plain trend's: twice
 * the squared miss of the year-on-year line is less than the squared miss of the straight line. Why 2: a Metric with no pattern has a
 * year-on-year change twice as uneven as the values themselves (each change holds two ups and downs), so its two squared misses stand at
 * about 2 to 1 the other way; a bar of 1 would switch to year on year on a chance dip, and 2 asks the pattern to be at least three times
 * as large as the ups and downs it hides in before the values are set against the year before. */
export const YEARLY_BAR = 2;

/** Under this many periods with a value before the date (three years of months), a claim on values whose neighbouring misses lean the same
 * way at all is "not very sure" (`runsOn`): with no change such a Metric was told "fairly" or "quite" sure far more often than a steady one. */
export const DRIFT_HISTORY = 36;

/** The range from the past misses replaces the plain t range only where it is at least this many times wider: the few, overlapping past
 * misses swing from series to series, and a steady series is to keep the range it had. */
export const WIDEN_FROM = 1.25;

/** How many spreads of the gap (the line's own formula) a straight line like this one missed by, 4 times in 5, before the date: for every
 * origin k from half the values on (`m` values ahead still before the date), the line on the first k values against the mean of the next
 * `m`, |gap| ÷ its spread; the ⌈4 (j + 1) / 5⌉-th smallest of the j sizes (`fourInFive`). Null with fewer than 4. `x` are the positions in
 * the calendar and `y` the values less the first; only the latest `MAX_PERIODS` are tried, as a Takeaway reads no more. */
function pastSpreads(x: readonly number[], y: readonly number[], m: number): number | null {
  const n = Math.min(x.length, MAX_PERIODS);
  const [xs, ys] = [x.slice(-n), y.slice(-n)];
  const last = n - m;
  const flat = 1e-9 * Math.max(...ys.map(Math.abs), 0);
  const mean = (a: readonly number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const sizes: number[] = [];
  for (let k = Math.max(4, Math.min(Math.ceil(n / 2), last - 3)); k <= last; k++) {
    const [px, py] = [xs.slice(0, k), ys.slice(0, k)];
    const [mx, my] = [mean(px), mean(py)];
    const sxx = px.reduce((s, v) => s + (v - mx) ** 2, 0);
    const slope = px.reduce((s, v, i) => s + (v - mx) * (py[i] - my), 0) / sxx;
    const miss = Math.sqrt(py.reduce((s, v, i) => s + (v - my - slope * (px[i] - mx)) ** 2, 0) / (k - 2));
    // Values exactly on a line have no spread to count in (only the rounding of the sums is left).
    if (miss <= flat) continue;
    const reach = mean(xs.slice(k, k + m)) - mx;
    sizes.push(Math.abs(mean(ys.slice(k, k + m)) - my - slope * reach) / (miss * Math.sqrt(1 / m + 1 / k + (reach * reach) / sxx)));
  }
  return fourInFive(sizes);
}

/** A yearly pattern is also told by the values before the date themselves: their misses from the straight line, sorted by their position in
 * the year (the month, say), differ between positions `SEASON_BAR` times as much as within one (the ratio of the two mean squares, each
 * over its degrees of freedom). It catches the patterns too small for `YEARLY_BAR`, whose year-on-year line is not clearly the closer one
 * because each change holds two ups and downs. In 400 seeded runs of monthly values with noise 2 and no pattern it passed in 2.0 % at 2 years,
 * 0.3 % at 3 and none at 4; a cosine of amplitude 4 passed in 83 %, one of 3 in 41 %. */
export const SEASON_BAR = 5;
/** The fewest degrees of freedom within the positions of a year that a yearly pattern is told by (below them the ratio swings too far). */
export const SEASON_DOF = 8;
/** A fainter pattern (a ratio of `SEASON_MAYBE`, passed by chance in some runs with none) is not read year on year but is said, and no claim is made. */
export const SEASON_MAYBE = 2;

const fractionsOf = (points: Point[]): Row[] => points.map((p) => ({ period: p.period, y: fractionOf(p.value) }));

/** The misses of the straight line through the rows, each with its position in the calendar. */
function lineResiduals(rows: Row[], span: Span): { at: number; miss: Fraction }[] {
  const first = rows[0].period;
  const xs = rows.map((r) => whole(periodsBetween(first, r.period, span)));
  const mean = (fs: Fraction[]) => div(total(fs), whole(fs.length));
  const [mx, my] = [mean(xs), mean(rows.map((r) => r.y))];
  const dx = xs.map((x) => sub(x, mx));
  const dy = rows.map((r) => sub(r.y, my));
  const slope = div(total(dx.map((d, i) => mul(d, dy[i]))), total(dx.map((d) => mul(d, d))));
  return rows.map((_, i) => ({ at: Number(xs[i].num), miss: sub(dy[i], mul(slope, dx[i])) }));
}

/** The squared misses of the straight line through the rows (by their position in the calendar), exact. */
const lineMisses = (rows: Row[], span: Span): Fraction => total(lineResiduals(rows, span).map((r) => mul(r.miss, r.miss)));

/** Whether the values before the date have a yearly pattern that the ratio of means squares (see `SEASON_BAR`) passes `bar` for, exactly. */
export function seasonTold(before: Row[], span: Span, bar: number): boolean {
  const length = SEASON_LENGTH[span];
  const groups = new Map<number, Fraction[]>();
  for (const { at, miss } of lineResiduals(before, span)) groups.set(at % length, [...(groups.get(at % length) ?? []), miss]);
  const [k, n] = [groups.size, before.length];
  // Stryker disable next-line ConditionalExpression: with one position its group is every miss, which sum to 0, so `between` is 0 and the check below returns false too.
  if (k < 2) return false;
  if (n - k < SEASON_DOF) return false;
  // The misses sum to 0, so the positions' means account for the sum over positions of (sum of misses)² ÷ count; the rest is within them.
  const between = total([...groups.values()].map((g) => div(mul(total(g), total(g)), whole(g.length))));
  const within = sub(total([...groups.values()].flat().map((m) => mul(m, m))), between);
  if (between.num === ZERO) return false;
  // between ÷ (k − 1) ≥ SEASON_BAR · within ÷ (n − k), the denominators being positive.
  const [lhs, rhs] = [mul(between, whole(n - k)), mul(within, whole(bar * (k - 1)))];
  return lhs.num * rhs.den >= rhs.num * lhs.den;
}

/** The year-on-year change of the periods before and since the date (each against the period a season before, which must be before the
 * date), or null where the Metric is not read that way: no season (a year has one period), fewer than 3 changes before the date, none
 * since, or the straight line of the changes not clearly closer than the line of the values (`YEARLY_BAR`). `base` is the mean of the
 * values a year before the periods since the date. A yearly pattern that stays the same is gone from the changes; a level that moved
 * since the date is not, which is the point of it. */
function yearOnYear(before: Row[], after: Row[], span: Span): { before: Row[]; after: Row[]; base: Fraction; unmatched: number; links: Links; chosen: boolean } | "short" | null {
  const length = SEASON_LENGTH[span];
  if (length < 2) return null;
  const past = new Map(before.map((r) => [r.period, r.y]));
  const yearBefore = (r: Row) => past.get(shiftPeriod(r.period, span, -length));
  const change = (r: Row): Row[] => {
    const year = yearBefore(r);
    return year === undefined ? [] : [{ period: r.period, y: sub(r.y, year) }];
  };
  const [changesBefore, changesAfter] = [before.flatMap(change), after.flatMap(change)];
  if (changesBefore.length < MIN_CHANGES || changesAfter.length === 0) return "short";
  // The squared miss is the squared misses over the degrees of freedom left (n − 2); compared without dividing:
  // 2 · SSE_year ÷ (n_year − 2) < SSE ÷ (n − 2), the denominators being positive.
  const lhs = mul(mul(whole(YEARLY_BAR), lineMisses(changesBefore, span)), whole(before.length - 2));
  const rhs = mul(lineMisses(before, span), whole(changesBefore.length - 2));
  // Either the changes are clearly the closer line or the values before the date have a yearly pattern of their own (`SEASON_BAR`).
  const chosen = lhs.num * rhs.den < rhs.num * lhs.den || seasonTold(before, span, SEASON_BAR);
  const years = after.flatMap((r) => yearBefore(r) ?? []);
  const at = new Map(before.map((r, i) => [r.period, i]));
  const links: Links = {
    cur: changesBefore.map((r) => at.get(r.period)!),
    prev: changesBefore.map((r) => at.get(shiftPeriod(r.period, span, -length))!),
    afterPrev: changesAfter.map((r) => at.get(shiftPeriod(r.period, span, -length))!),
    size: before.length,
  };
  return { before: changesBefore, after: changesAfter, base: div(total(years), whole(years.length)), unmatched: after.length - changesAfter.length, links, chosen };
}

/** The gap of the values on or after `date` to the straight-line trend of the values before it, and the 80 % range it is likely
 * between, as described above. Where the Metric has a yearly pattern that the straight line cannot follow, the gap is read like with
 * like instead (`yearly`): each period since the date against the same period a year before. */
export function afterDate(points: Point[], span: Span, date: string): AfterDate | NoAfterDate {
  const split = splitAt(points, span, date);
  if (!split) return { ok: false, why: "date" };
  const [before, after] = [fractionsOf(split.before), fractionsOf(split.after)];
  // A line needs 3 values to have a miss to judge by (n − 2 degrees of freedom).
  if (before.length < 3) return { ok: false, why: "before" };
  if (after.length === 0) return { ok: false, why: "after" };
  const year = yearOnYear(before, after, span);
  if (year === "short") {
    const fit = line(before, after, span, null, null);
    return fit.ok ? { ...fit, short: true } : fit;
  }
  if (!year) return line(before, after, span, null, null);
  if (year.chosen) {
    const yearly = line(year.before, year.after, span, year.base, year.links);
    return yearly.ok ? { ...yearly, unmatched: year.unmatched } : yearly;
  }
  const fit = line(before, after, span, null, null);
  if (!fit.ok) return fit;
  // A pattern too faint to read year on year can still be there: a plain line over a year and a bit of a faint wave points wrongly by about
  // its height, which the noise does not cover. A claim then also needs the year-on-year reading to point the same way and clear half its range
  // (`backed`), which is exact for any pattern; and a pattern that is plainer than `SEASON_MAYBE` is said, with no claim. That reading is only
  // worked out within the periods a Takeaway looks at (`MAX_PERIODS`), as it costs the cube of the changes.
  const asks = year.links.cur.length <= MAX_PERIODS;
  const yearly = asks ? line(year.before, year.after, span, year.base, year.links) : fit;
  const backed = asks && yearly.ok && !yearly.fits && !yearly.carries && Math.abs(yearly.gap) > yearly.half && Math.sign(yearly.gap) === Math.sign(fit.gap);
  return { ...fit, backed, maybe: seasonTold(before, span, SEASON_MAYBE) };
}

/** With a short history, carry-over that is there often goes unseen (`carriesOver` needs r₁ above 2 ÷ √m), and a Metric with no change that drifts is
 * told it changed far more than 1 time in 20 (measured: a random walk, 24 months, 18 %; year on year up to 47 %). So under three years a claim also
 * needs the lag-1 carry-over `r1` of the misses to be at most 0.1. Year on year the `rows` are changes against a year before, fewer and noisier, so the
 * limit is lower the fewer there are: -0.3 under 10, -0.2 under 18, 0.1 under 36 and 0.2 under 48. It costs real changes too (guide: "Did it work?"). */
export function cannotRuleOutCarry(r1: number, rows: number, yearly: boolean): boolean {
  if (!yearly) return rows < DRIFT_HISTORY && r1 > 0.1;
  return rows < 48 && r1 > (rows < 10 ? -0.3 : rows < 18 ? -0.2 : rows < DRIFT_HISTORY ? 0.1 : 0.2);
}

// The line before the date and the gap of the values after it. With `base` (year on year) the rows are changes against a year before: the
// gap and its range are those of the changes, `expected` and `actual` are lifted back to levels by the mean of the values a year before,
// and no share is said (a share of a year-on-year change has no meaning).
function line(before: Row[], after: Row[], span: Span, base: Fraction | null, links: Links | null): AfterDate | NoAfterDate {
  const n = before.length;
  const first = before[0].period;
  const [xs, ys] = [before.map((p) => whole(periodsBetween(first, p.period, span))), before.map((p) => p.y)];
  const [xa, ya] = [after.map((p) => whole(periodsBetween(first, p.period, span))), after.map((p) => p.y)];
  const mean = (fs: Fraction[]) => div(total(fs), whole(fs.length));
  const [mx, my, mxa, mya] = [mean(xs), mean(ys), mean(xa), mean(ya)];
  const dx = xs.map((x) => sub(x, mx));
  const dy = ys.map((y) => sub(y, my));
  const sxx = total(dx.map((d) => mul(d, d)));
  const sxy = total(dx.map((d, i) => mul(d, dy[i])));
  const syy = total(dy.map((d) => mul(d, d)));
  const slope = div(sxy, sxx);
  // The squared misses of the line: Syy less what the line accounts for (Sxy ÷ Sxx · Sxy), exactly.
  const sse = sub(syy, mul(slope, sxy));
  const variance = div(sse, whole(n - 2));
  const reach = sub(mxa, mx);
  const expected = add(my, mul(slope, reach));
  const gap = sub(mya, expected);
  // The spread of a mean of m new values about a line that was fitted to n: 1/m + 1/n + (x̄ₐ − x̄ᵦ)² ÷ Sxx, times the squared miss.
  const factor = add(add(div(whole(1), whole(after.length)), div(whole(1), whole(n))), div(mul(reach, reach), sxx));
  // Past the most degrees of freedom the curve is worked out for, the point is NaN, which the check below turns into "huge".
  // Year on year the noise of a value and of the gap come from the weights of the values (`yearlyNoise`), not from n − 2 rows.
  const noise = links ? yearlyNoise(dx.map(nearest), nearest(sxx), nearest(reach), after.length, links) : null;
  const df = noise ? Math.max(1, Math.floor(noise.df)) : n - 2;
  const valueVariance = noise ? nearest(sse) / noise.divisor : nearest(variance);
  const spreadOfGap = Math.sqrt(noise ? valueVariance * noise.factor : nearest(mul(variance, factor)));
  // The 80 % range on a straight line: the t point, or what this kind of line missed by before the date where that is clearly more
  // (`pastSpreads`). Year on year the noise has its own reckoning (`yearlyNoise`) and the range stays the t range.
  const t = tQuantile(LIKELY, df);
  const past = base ? null : pastSpreads(xs.map(nearest), ys.map((y) => nearest(sub(y, ys[0]))), after.length);
  const ranged = base !== null || sse.num === ZERO || past !== null;
  const times = past !== null && past > WIDEN_FROM * t ? past : t;
  const half = times * spreadOfGap;
  // The bar for a claim (`CLAIM`): the gap's range at 95 %, of which only the half-width is kept; and never inside the range that is said.
  const bar = Math.max(tQuantile(CLAIM, df) * spreadOfGap, ranged ? half : 0);
  const [gapNumber, expectedNumber] = [nearest(gap), nearest(base ? add(expected, base) : expected)];
  const [lo, hi] = [gapNumber - half, gapNumber + half];
  const spread = Math.sqrt(valueVariance);
  if (![gapNumber, expectedNumber, half, bar, lo, hi, spread].every(Number.isFinite)) return { ok: false, why: "huge" };
  // A share of where the trend pointed is only said where that is above 0: a share of 0 or of a negative level means nothing. Its range counts
  // the uncertainty of the level it is a share of (Fieller's interval for the ratio ρ of the mean after to the trend's level: the ρ with
  // (Y − ρE)² ≤ t²s²(1/m + ρ²q), q = 1/n + (x̄ₐ − x̄)² ÷ Sxx), written with u = Y ÷ E, g = t²s²q ÷ E² and h = t²s²/m ÷ E²:
  // ρ = (u ± √(u²g + h(1 − g))) ÷ (1 − g). It holds 0 exactly where the range of the gap does. Where the level is not clearly above 0
  // (g ≥ 1) the ratio has no finite range, and no share is said.
  let share: AfterDate["share"] = null;
  if (!base && expected.num > ZERO) {
    const [t2, level2] = [times ** 2, mul(expected, expected)];
    const [u, g, h] = [nearest(div(mya, expected)), t2 * nearest(div(mul(variance, add(div(whole(1), whole(n)), div(mul(reach, reach), sxx))), level2)), t2 * nearest(div(variance, mul(whole(after.length), level2)))];
    // Stryker disable next-line EqualityOperator: g is t² times a fraction and is never exactly 1, where the range would have no end.
    if (g < 1) {
      const root = Math.sqrt(u * u * g + h * (1 - g));
      const ends = { gap: nearest(div(mul(gap, whole(100)), expected)), lo: 100 * ((u - root) / (1 - g) - 1), hi: 100 * ((u + root) / (1 - g) - 1) };
      if (!Object.values(ends).every(Number.isFinite)) return { ok: false, why: "huge" };
      share = ends;
    }
  }
  const misses = before.map((p, i) => ({ x: Number(xs[i].num), miss: sub(dy[i], mul(slope, dx[i])) }));
  const actual = nearest(base ? add(mya, base) : mya);
  return { ok: true, before: n, after: after.length, slope: nearest(slope), expected: expectedNumber, actual, gap: gapNumber, df, half, bar, lo, hi, spread, share, ranged, runsOn: (links ? links.size : n) < DRIFT_HISTORY && carryOf(misses) > 0, fits: sse.num === ZERO, carries: carriesOver(misses), drifts: cannotRuleOutCarry(carryOf(misses), n, base !== null), yearly: base !== null, unmatched: 0, short: false, maybe: false, backed: true };
}

/** One series said in words for `afterDateTakeaway`: the lines that refuse, or the sentence and the lines that go with it. */
type Refused = { refusals: string[] };
type Piece = { chart?: ChartPart; sentence: string; clear: boolean; counts: { before: number; after: number }; yearly: boolean; back: string; cycle: string; cautions: string[]; notes: string[]; numbers: NumberRow[]; figures: Figure[]; range: Takeaway["range"]; judged: Judgement; outlook: Outlook };
const refused = (x: Refused | Piece): x is Refused => "refusals" in x;

// One series' Takeaway pieces: the date, the checks, the gap and its range written in the unit (or as a share of the trend).
function lookAt(name: string, points: Point[], span: Span, date: string, unit: ValueUnit, ctx: TakeawayContext, main: boolean): Refused | Piece {
  const text = (key: CaseKey, slots: Slots = {}) => sayIn(key, { span, ...slots }, ctx);
  const refuse = (...refusals: string[]): Refused => ({ refusals });
  if (!isDay(date)) return refuse(text("refuse-date"));
  const since = formatDate(date);
  // Only the latest periods before the date are used; the rest are said to be left out.
  const split = splitAt(points, span, date)!;
  const used = split.before.slice(-MAX_PERIODS);
  // A date years back would average a long, far extrapolation of the line: only the first periods since it are used.
  const later = split.after.slice(0, MAX_PERIODS);
  const notes: string[] = [];
  if (used.length < split.before.length) notes.push(text("ba-note-latest", { n: used.length, since }));
  if (later.length < split.after.length) notes.push(text("ba-note-first", { n: later.length, since }));
  if (split.straddle) notes.push(text("ba-note-straddle", { from: split.straddle.period, since }));
  // The checks look at the whole series (the values before, the one that holds the date, and those after); the minimum of 6 is
  // held to the periods before the date that the line is fitted to, which are the ones counted in `periods`.
  const whole = [...used, split.straddle, ...later].filter((p): p is Point => p !== null);
  const verdict = checkSuitability("afterDate", { series: [{ name, points: whole }], span, periods: used.length });
  const found = (f: Finding) => text(f.case, f.slots);
  if (verdict.refusals.length > 0) return refuse(...verdict.refusals.map(found));
  const cautions = verdict.cautions.map(found);
  if (later.length === 0) return refuse(text("refuse-no-after", { name, since }));
  const result = afterDate([...used, ...later], span, date);
  // Past the checks, only a number too large to work out is left to refuse.
  if (!result.ok) return refuse(text("refuse-huge-values", { name }));
  const style = ctx.style;
  // Where the trend pointed is above 0, the gap is said as a share of it; otherwise in the Metric's unit.
  const [unitUsed, values, base] = result.share ? [SHARE_UNIT, result.share, SHARE_UNIT.decimals] : [unit, { gap: result.gap, lo: result.lo, hi: result.hi }, unit.decimals];
  // Where the values before lie exactly on a line the range is not said, and its ends differ from the gap only by the last digits of the sums: spelling
  // them apart would print the gap with 15 decimals ("ran about 15.810276679841897 %"), so the gap alone sets the digits.
  const decimals = decimalsApart(result.fits || !result.ranged ? [values.gap] : [values.gap, values.lo, values.hi], base, style);
  if (decimals === null) return refuse(text("refuse-tiny", { name }));
  const [lo, hi] = [signedText(values.lo, unitUsed, decimals, style), signedText(values.hi, unitUsed, decimals, style)];
  // A claim is made on the 95 % bar, not on the 80 % range that is printed (`CLAIM`): the gap is further from 0 than the bar.
  // Stryker disable next-line EqualityOperator: `>` and `>=` differ only where the gap equals the bar to the last digit; a bar from a t quantile times a measured spread never does (0 of 36,000 seeded runs, issue 2504), and a bar of 0 is the `fits` case, which claims nothing.
  const clear = Math.abs(result.gap) > result.bar && result.backed;
  const size = sizeText(values.gap, unitUsed, decimals, style);
  // Stryker disable next-line EqualityOperator: a gap of exactly 0 is said by "ba-level", which has no place for the gap's words.
  const gapText = text(values.gap > 0 ? "ba-gap-above" : "ba-gap-below", { size });
  // A yearly pattern the straight line cannot follow is read like with like: the gap is to where the change from the same periods a year
  // before pointed (a week before, for days), said so in the sentence (the straight line would call every peak a change, issue 2489),
  // and the periods without a value then are said. Where there is too little history for that, no claim is made.
  const yearly = result.yearly;
  // Too little history (under a season and `MIN_CHANGES` periods before the date) cannot tell a yearly hump from a change, however the misses of the
  // line look: a 52-week hump seen over 24 to 36 weeks almost never carries over by the test, and was called a change in 40 to 78 % of runs.
  // So where the Metric has a season (`short` is only set then: fewer than `MIN_CHANGES` periods before the date with a value a season
  // earlier, issue 2559) no claim is made. That is not only weekly ones: with no period missing, a Metric counted by day with under 15 days
  // before the date, by week under 60 weeks, by month under 20 months, by quarter under 12 quarters or by half-year under 10 half-years,
  // whether or not it has a pattern. Only a yearly Metric has no season.
  const shown = result.short;
  const noClaim = shown || result.maybe;
  // No claim either where the values before the date lie exactly on their line (the bar is 0, and any gap would pass it) or where their
  // misses carry over from one period to the next (the bar assumes they do not: measured, a Metric with no change and a carry-over of 0.5
  // was told it changed in 19 to 24 % of runs, and in 10 to 19 % where this stops it, the test seeing the carry-over in 28 to 59 %).
  // Nor where the history is too short to rule that carry-over out (`cannotRuleOutCarry`).
  const claims = clear && !noClaim && !result.fits && !result.carries && !result.drifts;
  const key = values.gap === 0 ? "ba-level" : noClaim ? "ba-short" : result.fits ? "ba-straight" : result.carries ? "ba-carry" : clear ? (result.drifts ? "ba-drifts" : "ba-clear") : "ba-unclear";
  const [cycle, pattern] = SEASON_LENGTH[span] === 7 ? ["week", "weekly"] : ["year", "yearly"];
  const back = `a ${cycle} before`;
  const between = result.ranged ? text(key === "ba-level" ? "ba-range-level" : "ba-range", { lo, hi }) : "";
  const sentence = text(yearly ? (`${key}-year` as CaseKey) : key, { lead: text(main ? "ba-lead-main" : "ba-lead-beside", { since }), name, since, gap: gapText, between, n: result.after, back, cycle, pattern });
  if (!result.ranged) notes.push(text("ba-note-no-range", { since, m: result.after, need: result.after + 7 }));
  // Under three years of a Metric whose values run on from one to the next, a claim stays at the lowest step (`runsOn`), and says why.
  const runsOn = claims && result.runsOn;
  if (runsOn) cautions.push(text("caution-ba-runs-on", { since, n: DRIFT_HISTORY }));
  if (yearly) notes.push(text("ba-note-year", { name, cycle, back }));
  if (result.unmatched > 0) notes.push(text("ba-note-year-left", { n: result.unmatched, since, back }));
  if (result.maybe) cautions.push(text("caution-ba-maybe", { name, since, pattern, back }));
  if (shown) cautions.push(text("caution-ba-short", { name, since, cycle, pattern }));
  if (result.fits) cautions.push(text(yearly ? "caution-ba-fits-year" : "caution-ba-fits", { since }));
  if (result.carries) cautions.push(text("caution-carry-over", { name }));
  // Show the numbers: every figure in the Metric's unit, with as many decimals as keep it from reading as 0.
  const written = (v: number) => plainValue(v, unit, unit.decimals, style);
  const span2 = (a: string, b: string) => `${a} \u2013 ${b}`;
  const row = (label: CaseKey, value: string): NumberRow => ({ label: main ? text(label) : `${name}: ${text(label)}`, text: value });
  // Spec 0109: found where the bar is cleared; else "nothing stands out" only where a clear step (3 times the usual misses) would have shown. Where the pattern cannot be told
  // from a change, the misses carry over or the values lie on an exact line, the reading cannot be trusted, so it is never "nothing".
  const read = gapJudgement({ claims, gap: result.gap, bar: result.bar, df: result.df, spread: result.spread, blind: noClaim || result.fits || result.carries || result.drifts, caution: cautions.length > 0 });
  const judged = runsOn ? atMost(read, 1) : read;
  return {
    sentence,
    clear: claims,
    judged,
    outlook: gapOutlook(judged, { before: result.before, since: result.after, sinceDate: since, span, gap: result.gap, bar: result.bar, df: result.df, spread: result.spread, blind: noClaim || result.fits || result.carries || result.drifts, yearly, unit, expected: result.share ? result.expected : null }, ctx),
    // Only the Metric asked about is drawn: its values with the day marked, and the two levels the sentence compares since that day.
    ...(main && ctx.charts ? { chart: afterChart(name, unit, span, whole, later, date, result, split.straddle) } : {}),
    counts: { before: result.before, after: result.after },
    yearly,
    back,
    cycle,
    cautions,
    notes,
    // The numbers in the sentence, as they are written there: the size of the gap (its word says above or below) and the two ends.
    figures: [
      { label: text("numbers-gap"), value: Math.abs(values.gap), text: size },
      ...(result.ranged ? [{ label: `${text("numbers-range")} (low)`, value: values.lo, text: lo }, { label: `${text("numbers-range")} (high)`, value: values.hi, text: hi }] : []),
    ],
    range: result.ranged ? { lo: values.lo, hi: values.hi, text: span2(lo, hi) } : null,
    numbers: [
      row("numbers-before", formatNumber(result.before, 0, style)),
      row("numbers-after", formatNumber(result.after, 0, style)),
      ...(yearly ? [] : [row("numbers-trend", written(result.slope))]),
      row("numbers-trend-level", written(result.expected)),
      row("numbers-actual", written(result.actual)),
      row("numbers-gap", written(result.gap)),
      ...(result.ranged ? [row("numbers-range", span2(written(result.lo), written(result.hi)))] : []),
      ...(result.ranged && result.share ? [row("numbers-gap-share", span2(lo, hi))] : []),
      row("numbers-miss", written(result.spread)),
    ],
  };
}

/** The Takeaway of a before-and-after look: "After 1 Mar 2026, Signups ran about 12.0 % above where its trend pointed (likely
 * between +4.0 % and +20.0 %)." with, where a Metric that should not have been touched is given, the same for it beside. After the
 * suitability checks (6 periods before the date; a refusal says what is missing), the notes on what was left out, the range and
 * its basis, and the one line of what it assumes. No strength word: it is a range, not a verdict. A Metric set `beside` must be kept in
 * the same period as the first, since both are cut at the same date, period by period. */
export function afterDateTakeaway(name: string, points: Point[], span: Span, date: string, unit: ValueUnit, ctx: TakeawayContext, beside?: { name: string; points: Point[]; unit: ValueUnit }): Takeaway {
  // Stryker disable next-line StringLiteral: the key names the Method in the refusal that only a spent allowance writes; the wording of that refusal is held by the test of withinBudget.
  return withinBudget("numbers-method-before-after", ctx, () => afterDateTakeawayWithin(name, points, span, date, unit, ctx, beside));
}

// The Takeaway itself, worked out under the work allowance of work-bound.ts (its series are cut to the latest 120 periods, so no ordinary values come near it).
function afterDateTakeawayWithin(name: string, points: Point[], span: Span, date: string, unit: ValueUnit, ctx: TakeawayContext, beside?: { name: string; points: Point[]; unit: ValueUnit }): Takeaway {
  const method = sayIn("numbers-method-before-after", {}, ctx);
  const main = lookAt(name, points, span, date, unit, ctx, true);
  if (refused(main)) return refusalTakeaway(method, main.refusals);
  const since = formatDate(date);
  const cautions = [...main.cautions];
  const notes = [...main.notes];
  const sentences = [main.sentence];
  const numbers = [{ label: sayIn("numbers-method", {}, ctx), text: method }, { label: sayIn("numbers-date", {}, ctx), text: since }, ...main.numbers];
  let besideMoved = false;
  if (beside) {
    const other = lookAt(beside.name, beside.points, span, date, beside.unit, ctx, false);
    if (refused(other)) notes.push(sayIn("ba-beside-refused", { name: beside.name }, ctx), ...other.refusals);
    else {
      sentences.push(other.sentence);
      // A Metric that should not have been touched but moved as well says that something else may be at work.
      if (other.clear) besideMoved = true;
      if (other.clear) cautions.push(sayIn("caution-ba-beside-moved", { name: beside.name }, ctx));
      cautions.push(...other.cautions);
      notes.push(...other.notes);
      numbers.push(...other.numbers);
    }
  }
  return {
    ...answerTakeaway(method),
    // The Metric asked about decides; a Metric beside it that moved as well caps how sure (something else may be at work).
    ...stamp(beside && besideMoved ? atMost(main.judged, 2) : main.judged),
    ...main.outlook,
    sentence: sentences.join(" "),
    range: main.range,
    basis: sayIn(main.yearly ? "ba-basis-year" : "ba-basis", { n: main.counts.before, m: main.counts.after, since, span, back: main.back }, ctx),
    assumptions: [sayIn(main.yearly ? "ba-assumes-year" : "ba-assumes", { since, cycle: main.cycle }, ctx)],
    cautions,
    notes,
    footer: sayIn("footer-before-after", {}, ctx),
    figures: main.figures,
    numbers,
    ...(main.chart ? { chart: [main.chart] } : {}),
  };
}
