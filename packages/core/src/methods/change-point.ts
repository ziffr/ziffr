// Change point (GLOSSARY: Change point, Analysis, Takeaway; spec 0041, Method `changePoint`): the one date at which a Metric's level
// or its trend most likely changed, with the size of the change, or none where nothing stands out from the usual ups and downs.
// Pure.
//
// Every date that leaves at least 4 values each side is tried: a straight line is fitted to the values before it and another to
// the values from it on (by their position in the calendar; a period without a value leaves a gap and is never filled in), and
// the date whose two lines leave the smallest sum of squared misses wins (the earliest on a tie). All the sums are worked out
// exactly on the values' text; only the last step to a double is not exact.
//
// Whether that date is a change or only the luckiest of the dates tried is the chance rule. Two free lines against one line are
// four against two numbers to fit, so the improvement is judged by the F ratio with (2, n − 4) degrees of freedom, whose
// chance of being exceeded has a closed form for two degrees of freedom: (SSE₀ ÷ SSE₁)^(−(n − 4)/2) with SSE₀ the misses of
// one line through everything and SSE₁ those of the two lines. Many dates were looked at, so the chance rule is shared among
// them (Bonferroni): the change is real when that chance is below 1 in 20 divided by the number of dates tried, which is
// (SSE₀ ÷ SSE₁)^(n − 4) > (20 · tries)², decided exactly on whole numbers. A date that clears one look but not that bar is "none".
//
// That bar takes each period's miss as independent of the one before. Where the misses follow their own past (a random walk, a carry-over, a
// slow season) a few periods are worth many, and a chance of 1 in 20 is really 1 in 3 or worse (issue 2497: 30 to 70 in 100 series that had
// no change at all). So the bar is also read on the periods the series is worth: the n − 4 periods left after the four numbers fitted count as
// (n − 4) · (1 − ρ) ÷ (1 + ρ) for first autocorrelation ρ of the misses, so the periods the series is worth are 4 + (n − 4) · (1 − ρ) ÷ (1 + ρ) and the
// exponent n − 4 becomes (n − 4) · (1 − ρ) ÷ (1 + ρ). ρ is read both ways a series can
// show it, weighted four to one towards the first: from the one line through everything (right where nothing changed, but a real change is
// itself a long swing in those misses, which would take all of the Method's power) and from the two lines of the best date (a real change leaves
// white misses there, but the date was chosen for leaving the least, which flatters them). The weight is a fitted heuristic, not derived: it was set
// by simulation (change-point-false-alarm.test.ts) as the best of three tried, and it has a cost. With the weight at 0.5 a random walk of 12 periods was
// called a change in 25 of 100, a step of 5 spreads at 24 periods was found in 89 and a turn of 0.8 spreads a period at 24 in 93; at 0.8 (used) in 6, 60
// and 43; at 1.0 in 1, 28 and 1. A real turn in trend is the weak spot: the misses of one line through a bend form one long swing that the estimate
// of carry-over takes for the series' own past (issue: a better estimate is to be found). Never looser than the bar above: ρ below 0 is taken as 0.
import { readSeries } from "../basis";
import { fractionOf, nearest, plus, scaled, type Fraction } from "../exact";
import { formatNumber, type ValueUnit } from "../format";
import { periodsBetween, type Span } from "../periods";
import type { ChartPart } from "../result-chart";
import { changeChart } from "../result-charts";
import { checkSuitability, SUITABILITY, type Finding, type Rerun, type Verdict } from "../suitability";
import { decimalsApart, plainValue, SHARE_UNIT, sizeText, signedText } from "../takeaways/sizes";
import { changePointJudgement } from "../takeaways/judging";
import { changeOutlook } from "../takeaways/outlook";
import { answerTakeaway, refusalTakeaway, sayIn, stamp, withinBudget, type Takeaway, type TakeawayContext } from "../takeaways/takeaway";
import { say, type CaseKey, type Slots } from "../takeaways/wording";
import type { Point } from "../types";
import { spendOn, wideFindings, widthOf } from "../work-bound";
import { MAX_PERIODS } from "./before-after";
import { carriesOver, carryOf } from "./carry-over";
import { add, div, mul, sub, whole } from "./fractions";
import { LIKELY, tQuantile } from "./t-curve";

/** The chance rule's level: a change is real when the chance of so large an improvement by luck is below one in this many, shared among the dates tried. */
export const ONE_IN = 20;
/** How much of the carry-over read from the one line through everything counts against the one read from the two lines of the best date (the rest): see the head of this file. */
export const ONE_LINE_WEIGHT = 0.8;
/** The most values the Method works on at once (BigInt powers grow with the count); the Takeaway looks at the latest `MAX_PERIODS`, far fewer. */
export const MOST_VALUES = 1000;

/** The change point: the date (`period`, the first period of the later part) at which the two lines fit best, the slope of each
 * (per period) and the step in level between them at that date, and whether it clears the chance rule (`found`).
 * `kept` is the share of one line's misses that two lines still leave; `spread` the typical miss of the two lines; `slopeHalf` the
 * 80 % range's half-width of the change in slope; `tries` how many dates were looked at. */
export type ChangePoint = {
  ok: true;
  n: number;
  tries: number;
  index: number;
  period: string;
  before: number;
  after: number;
  slopeChange: number;
  step: number;
  /** Where each of the two lines stands at the change date, in the Metric's unit: the picture draws a line from each, with its slope per period. */
  levelBefore: number;
  levelAfter: number;
  found: boolean;
  /** How many independent periods the n periods are worth where their misses follow their own past (4 to n, with n − 4 scaled by (1 − ρ) ÷ (1 + ρ)): the bar of `found` is read on this count. */
  effective: number;
  kept: number | null;
  spread: number;
  slopeHalf: number;
  /** The misses of one line through all the values carry over from one period to the next (carry-over.ts): the chance rule takes them as independent. */
  carries: boolean;
};

/** Why there is no change point: fewer than 8 values, more than `MOST_VALUES`, or a number too large to work out. */
export type NoChangePoint = { ok: false; why: "few" | "long" | "huge" };

const [ZERO, TEN] = [BigInt(0), BigInt(10)];
const smaller = (a: Fraction, b: Fraction) => a.num * b.den < b.num * a.den;

// The straight line through values i up to (not including) j, from running sums: its mean position and value, Sxx, the slope and
// the squared misses, all exact.
type Sums = Record<"x" | "y" | "xx" | "xy" | "yy", (i: number) => Fraction>;
type Line = { mx: Fraction; my: Fraction; sxx: Fraction; slope: Fraction; sse: Fraction };

function lineThrough(s: Sums, i: number, j: number): Line {
  const part = (a: (i: number) => Fraction) => sub(a(j), a(i));
  const n = whole(j - i);
  const [sx, sy] = [part(s.x), part(s.y)];
  // Sxx = Σx² − (Σx)² ÷ n, Sxy = Σxy − Σx·Σy ÷ n, Syy = Σy² − (Σy)² ÷ n.
  const sxx = sub(part(s.xx), div(mul(sx, sx), n));
  const sxy = sub(part(s.xy), div(mul(sx, sy), n));
  const syy = sub(part(s.yy), div(mul(sy, sy), n));
  return { mx: div(sx, n), my: div(sy, n), sxx, slope: div(sxy, sxx), sse: sub(syy, div(mul(sxy, sxy), sxx)) };
}

// The running sums as whole numbers, every value multiplied by the same power of ten (`unit`) so that no fraction is left: what the search for
// the best date works on. A greatest common divisor at every step of every date was most of the work of the Method.
type Wholes = { unit: bigint; x: bigint[]; y: bigint[]; xx: bigint[]; xy: bigint[]; yy: bigint[] };

function wholesOf(places: number[], values: number[]): Wholes {
  const parts = values.map(scaled);
  const most = Math.max(...parts.map((p) => p.places));
  const ys = parts.map((p) => p.digits * TEN ** BigInt(most - p.places));
  const xs = places.map((x) => BigInt(x));
  const running = (f: (i: number) => bigint) => {
    const out = [ZERO];
    for (let i = 0; i < xs.length; i++) out.push(out[i] + f(i));
    return out;
  };
  return { unit: TEN ** BigInt(most), x: running((i) => xs[i]), y: running((i) => ys[i]), xx: running((i) => xs[i] * xs[i]), xy: running((i) => xs[i] * ys[i]), yy: running((i) => ys[i] * ys[i]) };
}

// The same sums as fractions of the values themselves.
function fractionsOf(s: Wholes): Sums {
  const one = BigInt(1);
  const over = (a: bigint[], den: bigint) => (i: number): Fraction => ({ num: a[i], den });
  return { x: over(s.x, one), y: over(s.y, s.unit), xx: over(s.xx, one), xy: over(s.xy, s.unit), yy: over(s.yy, s.unit * s.unit) };
}

// The squared misses of the straight line through values i up to (not including) j, in units of unit²: (n·Sxx·n·Syy − (n·Sxy)²) ÷ (n · n·Sxx), not in lowest terms.
function missesOf(s: Wholes, i: number, j: number): Fraction {
  const n = BigInt(j - i);
  const [sx, sy] = [s.x[j] - s.x[i], s.y[j] - s.y[i]];
  const xx = n * (s.xx[j] - s.xx[i]) - sx * sx;
  const xy = n * (s.xy[j] - s.xy[i]) - sx * sy;
  const yy = n * (s.yy[j] - s.yy[i]) - sy * sy;
  return { num: yy * xx - xy * xy, den: n * xx };
}

/** The most likely change in level or trend of a series, as described above; the series is read as every Method reads it. */
export function changePoint(points: Point[], span: Span): ChangePoint | NoChangePoint {
  const rows = readSeries(points);
  const n = rows.length;
  const segment = SUITABILITY.shift.segment;
  if (n < 2 * segment) return { ok: false, why: "few" };
  if (n > MOST_VALUES) return { ok: false, why: "long" };
  const places = rows.map((r) => periodsBetween(rows[0].period, r.period, span));
  const xs = places.map(whole);
  const ys = rows.map((r) => fractionOf(r.value));
  const wholes = wholesOf(places, rows.map((r) => r.value));
  const tries = n - 2 * segment + 1;
  let best: { k: number; sse: Fraction } | null = null;
  for (let k = segment; k <= n - segment; k++) {
    const sse = plus(missesOf(wholes, 0, k), missesOf(wholes, k, n));
    // Counted against the work budget of the Method that is running (work-bound.ts), like every other exact step on wide values.
    spendOn(widthOf(sse), widthOf(sse));
    if (!best || smaller(sse, best.sse)) best = { k, sse };
  }
  const { k } = best!;
  // Only the lines that are used are worked out as fractions in lowest terms: the two of the best date and the one through everything.
  const sums = fractionsOf(wholes);
  const [left, right, one] = [lineThrough(sums, 0, k), lineThrough(sums, k, n), lineThrough(sums, 0, n)];
  const sse = add(left.sse, right.sse);
  const d = n - 2 * 2;
  // Found: (SSE₀ ÷ SSE₁)^d is above (20 · tries)², compared by multiplying out so that two lines with no misses at all (SSE₁ = 0) are above
  // every bar, and one line with none (SSE₀ = 0, so SSE₁ = 0 too) is above none. A ratio exactly at the bar cannot occur (the ratio of two sums of squares is a fraction, and a fraction
  // raised to d is a whole number only if it is one: no whole number to the d is (20 · (d − 3))² for d from 4 to 996, see the tests).
  // Stryker disable next-line EqualityOperator: a ratio exactly at the bar never occurs, so `>` and `>=` give the same.
  const clears = (one.sse.num * sse.den) ** BigInt(d) > BigInt(ONE_IN * tries) ** BigInt(2) * (sse.num * one.sse.den) ** BigInt(d);
  const x = xs[k];
  const lineAt = (l: Line, at: Fraction) => add(l.my, mul(l.slope, sub(at, l.mx)));
  const atStart = (l: Line) => lineAt(l, x);
  const variance = div(sse, whole(d));
  const slopeHalf = tQuantile(LIKELY, d) * Math.sqrt(nearest(mul(variance, add(div(whole(1), left.sxx), div(whole(1), right.sxx)))));
  // The misses of the one line through everything: two lines would take a slow wave up into themselves and read it as white. A real change
  // carries over too, which is why the caution says only that the date should be read with care.
  const misses = rows.map((_r, i) => ({ x: Number(xs[i].num), miss: sub(ys[i], add(one.my, mul(one.slope, sub(xs[i], one.mx)))) }));
  // The misses of the two lines of the best date, for the other reading of how far a miss carries into the next.
  const lineMisses = rows.map((_r, i) => ({ x: Number(xs[i].num), miss: sub(ys[i], lineAt(i < k ? left : right, xs[i])) }));
  const carry = Math.min(1, Math.max(0, ONE_LINE_WEIGHT * carryOf(misses) + (1 - ONE_LINE_WEIGHT) * carryOf(lineMisses)));
  const effective = 4 + ((n - 4) * (1 - carry)) / (1 + carry);
  // Where the misses carry over, the gain must also beat the bar on the fewer periods, in logs: -ln(SSE₁ ÷ SSE₀) · (effective − 4) > 2 · ln(20 · tries); with none the exact decision above stands as it is.
  // Stryker disable next-line EqualityOperator: `>` and `>=` differ only for a gain exactly at the bar (equal in doubles), which no series is built to sit at. Stryker disables per kind of mutant, so this line also ignores the `<=` mutant of the same `>`; that is accepted because a run without the line killed it (24 of 25 killed, only `>=` survived), and the false-alarm tests would show a change there. The `carry === 0` mutants are on the next line and are not ignored.
  const worthMore = () => -Math.log(nearest(div(sse, one.sse))) * (effective - 4) > 2 * Math.log(ONE_IN * tries);
  const found = clears && (carry === 0 || worthMore());
  const result = {
    carries: carriesOver(misses),
    effective,
    before: nearest(left.slope),
    after: nearest(right.slope),
    slopeChange: nearest(sub(right.slope, left.slope)),
    step: nearest(sub(atStart(right), atStart(left))),
    levelBefore: nearest(atStart(left)),
    levelAfter: nearest(atStart(right)),
    spread: Math.sqrt(nearest(variance)),
    slopeHalf,
    kept: one.sse.num === ZERO ? null : nearest(div(sse, one.sse)),
  };
  if (![result.before, result.after, result.slopeChange, result.step, result.levelBefore, result.levelAfter, result.spread, result.slopeHalf].every(Number.isFinite)) return { ok: false, why: "huge" };
  return { ok: true, n, tries, index: k, period: rows[k].period, found, ...result };
}

/** How a slope reads: "up 120 a month", "down 40 a month" or neither, by the size in the Metric's unit per period (the Takeaway of a change point and the Heads-up of a change of direction say it the same way). */
export function moving(v: number, unit: ValueUnit, decimals: number, ctx: TakeawayContext, span: Span): string {
  return sayIn(v > 0 ? "cp-up" : v < 0 ? "cp-down" : "cp-flat", { size: sizeText(v, unit, decimals, ctx.style), span }, ctx);
}

/** The change point of a series' latest `MAX_PERIODS` periods and the verdict of its suitability checks, each worked out when it is first asked for: the checks
 * run the change point again without the far-off values, several times the work of the change point itself, and a reader that has no use for a series' change
 * (the Heads-up of a change of direction) never asks for them. `found()` is the latest run the far-off check asked for, the one that gave the finding, or
 * undefined where it asked for none. */
export function readChangePoint(name: string, points: Point[], span: Span) {
  const all = readSeries(points);
  const rows = all.slice(-MAX_PERIODS);
  let last: { found: boolean; period: string } | undefined;
  let known: ChangePoint | NoChangePoint | undefined;
  let checked: Verdict | undefined;
  // Values too wide to work out exactly (work-bound.ts) are refused before any exact arithmetic; a series that is refused for that has no result to read,
  // and every reader looks at the refusals first.
  const result = () => (known ??= wideFindings([{ name, points: rows }]).length > 0 ? { ok: false, why: "huge" } : changePoint(rows, span));
  const rerun = (left: ReadonlySet<string>): Rerun => {
    // With nothing left out it is the change point itself.
    const r = left.size === 0 ? result() : changePoint(rows.filter((p) => !left.has(p.period)), span);
    if (!r.ok) return null;
    last = { found: r.found, period: r.period };
    return { value: r.found ? r.slopeChange : 0, range: 2 * r.slopeHalf };
  };
  const verdict = () => (checked ??= checkSuitability("changePoint", { series: [{ name, points: rows }], span, rerun }));
  return { all, rows, result, verdict, found: () => last };
}

/** The change point of a series' latest `MAX_PERIODS` periods with the verdict of the suitability checks (8 periods, variation, gaps,
 * far-off values, the far-off values asked by the change point itself: whether leaving out the 1 to 3 most extreme moves the change in slope by
 * more than a fifth of its range, or makes the change go away): `readChangePoint` with both worked out, the checks first. The Takeaway reads this one. */
export function checkedChangePoint(name: string, points: Point[], span: Span) {
  const read = readChangePoint(name, points, span);
  const verdict = read.verdict();
  return { ...read, verdict, result: read.result() };
}

/** The Takeaway of a change point: "Around March 2026, Signups changed: before, it went up 120 a month; since, down 40 a month;
 * and at that point its level was 300 lower than the earlier trend would have given." or that nothing stands out. After the suitability checks (8 periods, variation, gaps,
 * far-off values, with the far-off values asked by the change point itself: whether leaving out the 1 to 3 most extreme moves the
 * change in slope by more than a fifth of its range, or makes the change go away), the note on the latest 120 periods, the basis
 * (which says the bar for chance was raised for the dates tried) and one line of what it assumes. No strength word. */
export function changePointTakeaway(name: string, points: Point[], span: Span, unit: ValueUnit, ctx: TakeawayContext): Takeaway {
  // Stryker disable next-line StringLiteral: the key names the Method in the refusal that only a spent allowance writes; the wording of that refusal is held by the test of withinBudget.
  return withinBudget("numbers-method-change-point", ctx, () => changePointTakeawayWithin(name, points, span, unit, ctx));
}

// The Takeaway itself, worked out under the work allowance of work-bound.ts (its series are cut to the latest 120 periods, so no ordinary values come near it).
function changePointTakeawayWithin(name: string, points: Point[], span: Span, unit: ValueUnit, ctx: TakeawayContext): Takeaway {
  const method = sayIn("numbers-method-change-point", {}, ctx);
  const text = (key: CaseKey, slots: Slots = {}) => sayIn(key, { span, ...slots }, ctx);
  const { all, rows, result, verdict, found } = checkedChangePoint(name, points, span);
  const lines = (fs: Finding[]) =>
    fs.map((f) => {
      // The reading without the far-off periods is the last run that was asked for: it says whether the change is still there.
      const without = found()?.found ? text("cp-without-found", { from: found()!.period }) : text("cp-without-none");
      return say(f.case, { span, ...f.slots }, { style: ctx.style, language: ctx.language, yearStart: ctx.yearStart, result: () => without });
    });
  if (verdict.refusals.length > 0) return refusalTakeaway(method, lines(verdict.refusals));
  if (!result.ok) return refusalTakeaway(method, [text("refuse-huge-values", { name })]);
  const cautions = lines(verdict.cautions);
  if (result.found && result.carries) cautions.push(text("caution-carry-over", { name }));
  const notes = all.length > rows.length ? [text("cp-note-latest", { n: rows.length })] : [];
  const style = ctx.style;
  const [n, tries] = [formatNumber(result.n, 0, style), formatNumber(result.tries, 0, style)];
  const kept = result.kept === null ? "–" : plainValue(result.kept * 100, SHARE_UNIT, SHARE_UNIT.decimals, style);
  const base = [
    { label: text("numbers-method"), text: method },
    { label: text("numbers-periods-used"), text: n },
    { label: text("numbers-dates-tried"), text: tries },
    { label: text("numbers-change-date"), text: rows[result.index].period },
    { label: text("numbers-kept"), text: kept },
  ];
  // Spec 0109: what was found and how sure; a caution under the result (far-off periods, a long swing) is never the top step.
  const judged = stamp(changePointJudgement({ found: result.found, kept: result.kept, effective: result.effective, tries: result.tries, oneIn: ONE_IN, caution: cautions.length > 0 }));
  const outlook = changeOutlook(changePointJudgement({ found: result.found, kept: result.kept, effective: result.effective, tries: result.tries, oneIn: ONE_IN, caution: cautions.length > 0 }), { n: result.n, effective: result.effective, span, spread: result.spread, unit }, ctx);
  const answer = { ...answerTakeaway(method), ...judged, ...outlook };
  // The values the Method looked at, and (where it found a change) the two lines it fitted and the date: the numbers of the sentence.
  const picture = (found: typeof result | null): { chart?: ChartPart[] } => (ctx.charts ? { chart: [changeChart(name, unit, span, rows, found && found.ok ? found : null)] } : {});
  const basis = text("cp-basis", { n: result.n, tries: result.tries });
  if (!result.found) {
    return { ...answer, sentence: text(answer.state === "too-early" ? "cp-too-early" : "cp-none", { name, n: result.n }), basis, assumptions: [text("cp-assumes")], cautions, notes, footer: text("footer-change-point"), numbers: base, figures: [{ label: text("numbers-periods-used"), value: result.n, text: n }], ...picture(null) };
  }
  // Different slopes are written with digits that tell them apart, so "up 1 a month; since, up 1 a month" never hides 1.011 and 0.886.
  const decimals = decimalsApart([result.before, result.after, result.step], unit.decimals, style);
  if (decimals === null) return refusalTakeaway(method, [text("refuse-tiny", { name })]);
  const step = text(result.step > 0 ? "cp-step-up" : result.step < 0 ? "cp-step-down" : "cp-step-none", { size: sizeText(result.step, unit, decimals, style) });
  const [before, after] = [moving(result.before, unit, decimals, ctx, span), moving(result.after, unit, decimals, ctx, span)];
  const written = (v: number) => plainValue(v, unit, unit.decimals, style);
  // The slopes and the step in Show the numbers carry the digits of the sentence, so two that differ never read the same there either.
  const signed = (v: number) => signedText(v, unit, decimals, style);
  return {
    ...answer,
    sentence: text("cp-found", { name, from: result.period, before, after, step }),
    ...picture(result),
    basis,
    assumptions: [text("cp-assumes")],
    cautions,
    notes,
    footer: text("footer-change-point"),
    // The numbers in the sentence, as they are written there: the size of each slope and of the step (the words say which way).
    figures: [
      { label: text("numbers-slope-before"), value: Math.abs(result.before), text: sizeText(result.before, unit, decimals, style) },
      { label: text("numbers-slope-after"), value: Math.abs(result.after), text: sizeText(result.after, unit, decimals, style) },
      { label: text("numbers-step"), value: Math.abs(result.step), text: sizeText(result.step, unit, decimals, style) },
    ],
    numbers: [
      ...base,
      { label: text("numbers-slope-before"), text: signed(result.before) },
      { label: text("numbers-slope-after"), text: signed(result.after) },
      { label: text("numbers-step"), text: signed(result.step) },
      { label: text("numbers-miss"), text: written(result.spread) },
    ],
  };
}
