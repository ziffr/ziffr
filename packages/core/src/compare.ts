// The comparison engine (GLOSSARY: Comparison, Attainment, Aggregation). Pure: no server or React code,
// so dashboards, decks, the Metric page, History and the PowerPoint export all compute the same numbers.
import { combines, latestOfEach, seriesBy, valueOver, type DisplayPoint, type Resolver } from "./display-periods";
import { countDay, periodEnd, periodLabel, periodStart, shiftPeriod, type Span, type YearStart } from "./periods";
import type { Metric, Period, Point } from "./types";
import { compactValue, formatNumber, formatPercent } from "./format";
import type { NumberStyle } from "./number-style";
import { methodFor, type AttainmentMethod } from "./attainment-method";
import { changePct, difference, distancePct, percentOf } from "./exact";

/** Which Comparison: the previous period, a calendar span to date (day, week, month, quarter, half) or the year before. */
export type CompareKey = "prev" | "dod" | "wow" | "mom" | "qoq" | "hoh" | "yoy";
type Grain = Span;

/** How each Comparison is named in the interface. */
export const COMPARE_LABEL: Record<CompareKey, string> = {
  prev: "vs previous period", dod: "DoD", wow: "WoW", mom: "MoM", qoq: "QoQ", hoh: "HoH", yoy: "YoY",
};
const GRAIN: Record<Exclude<CompareKey, "prev" | "yoy">, Grain> = { dod: "day", wow: "week", mom: "month", qoq: "quarter", hoh: "half" };
const RANK: Record<Grain, number> = { day: 0, week: 1, month: 2, quarter: 3, half: 4, year: 5 };

/** Which comparisons a metric of this period can have (a monthly metric has no DoD; a quarterly one has the previous
 * quarter, QoQ, HoH and YoY). A yearly Metric's previous period is the year before, so it has YoY only. */
export function comparisonsFor(period: Period): CompareKey[] {
  const all: CompareKey[] = ["prev", "dod", "wow", "mom", "qoq", "hoh", "yoy"];
  if (period === "year") return ["yoy"];
  return all.filter((k) => k === "prev" || k === "yoy" || RANK[GRAIN[k as keyof typeof GRAIN]] >= RANK[period]);
}

/** One Comparison of a metric: the two values, their difference, and whether that is good (GLOSSARY: Comparison). */
export type Comparison = {
  key: CompareKey;
  label: string;
  available: boolean;
  reason?: string;
  current?: number;
  previous?: number;
  abs?: number;
  pct?: number | null;
  currentSpan?: string;
  previousSpan?: string;
  /** true when the change is good for this metric's polarity, null when neither. */
  good?: boolean | null;
};

/** Series and aggregation per metric slug (kept here, where callers have always found it). */
export type { Resolver } from "./display-periods";

function spanLabel(start: string, end: string, p: Period, ys: YearStart) {
  return start === end ? periodLabel(start, p, ys, true) : `${periodLabel(start, p, ys, true)} to ${periodLabel(end, p, ys, true)}`;
}

/** Comparisons for a metric's latest period, combining periods by the metric's Aggregation; `full` compares complete spans instead of spans to date.
 * Quarters, halves and years start from `yearStart`, the workspace's. */
export function compare(metric: Metric, resolve: Resolver, opts: { keys?: CompareKey[]; full?: boolean; asOf?: string; yearStart: YearStart }): Comparison[] {
  const r = resolve(metric.slug);
  // The latest value of each period, oldest first: the latest period is the last one whatever order the points came in.
  const pts = latestOfEach(r?.points ?? []).filter((p) => !opts.asOf || p.period <= opts.asOf);
  // A stored setting that is no list, or names no known Comparison, must not break drawing.
  const keys = Array.isArray(opts.keys) ? opts.keys.filter((k) => Object.hasOwn(COMPARE_LABEL, k)) : comparisonsFor(metric.period);
  const last = pts[pts.length - 1];
  if (!last) return keys.map((key) => ({ key, label: COMPARE_LABEL[key], available: false, reason: "No values yet" }));
  const P = metric.period;
  const ys = opts.yearStart;
  // Derived metrics combine through their inputs, so their aggregation is effectively "by formula".
  const combinable = combines(metric);

  return keys.map((key): Comparison => {
    const base = { key, label: COMPARE_LABEL[key] };
    let cur: [string, string];
    let prev: [string, string];
    // None for the previous period and the year before, which are not calendar spans to date.
    const grain: Grain | undefined = GRAIN[key as keyof typeof GRAIN];

    if (key === "prev" || (grain && RANK[grain] === RANK[P])) {
      const p = shiftPeriod(last.period, P, -1);
      cur = [last.period, last.period];
      prev = [p, p];
    } else if (key === "yoy") {
      // A week a year earlier is the one 52 weeks before: it starts on a Monday too, and most of its days fall on the
      // same dates (the same day a year back is rarely a Monday, and no weekly value starts on it).
      const p = P === "week" ? shiftPeriod(last.period, "week", -52) : shiftPeriod(last.period, "year", -1);
      cur = [last.period, last.period];
      prev = [p, p];
    } else {
      if (!combinable) return { ...base, available: false, reason: `${metric.name} does not combine into longer periods` };
      const g = grain!;
      const gStart = periodStart(countDay(last.period, P), g, ys);
      let s: string;
      let points: DisplayPoint[];
      if (opts.full) {
        // Last complete span vs the one before: the span is complete once the next Metric period counts in a later one (a week counts by most of its days).
        const complete = periodStart(countDay(shiftPeriod(last.period, P, 1), P), g, ys) > gStart;
        s = complete ? gStart : shiftPeriod(gStart, g, -1);
        cur = [firstIn(s), lastBy(periodEnd(s, g))];
        const r = seriesBy(metric, resolve, g, { yearStart: ys, today: shiftPeriod(last.period, P, 1) });
        if (!r.ok) return { ...base, available: false, reason: r.reason };
        points = r.points;
      } else {
        // To date: the current span so far vs the span before up to the same point.
        // Calendar-aligned: 1 Jul to 12 Nov compares with 1 Jan to 12 May, not a day count.
        s = gStart;
        cur = [firstIn(gStart), last.period];
        const r = seriesBy(metric, resolve, g, { yearStart: ys, alignTo: last.period });
        if (!r.ok) return { ...base, available: false, reason: r.reason };
        points = r.points;
      }
      const ps = shiftPeriod(s, g, -1);
      prev = [firstIn(ps), lastBy(opts.full ? periodEnd(ps, g) : shiftPeriod(countDay(last.period, P), g, -1))];
      const at = (start: string) => points.find((p) => p.period === start)?.value;
      return result(base, at(s), at(ps), cur, prev);
    }

    return result(base, valueOver(metric.slug, cur[0], cur[1], resolve, 1), valueOver(metric.slug, prev[0], prev[1], resolve, 1), cur, prev);
  });

  // A span named by the Metric periods it counts: from the first that starts in it to the one its cut falls in, so a
  // weekly Metric's month reads "Week of 2 Nov to Week of 30 Nov", never a week starting on the 1st.
  function firstIn(start: string): string {
    // A week is counted in the span holding most of its days (spec 0108 rule 7): the first one is the one whose fourth day is on or after the start.
    const lo = P === "week" ? shiftPeriod(start, "day", -3) : start;
    const p = periodStart(lo, P, ys);
    return p >= lo ? p : shiftPeriod(p, P, 1);
  }
  function lastBy(day: string): string {
    return periodStart(P === "week" ? shiftPeriod(day, "day", -3) : day, P, ys);
  }

  function result(base: { key: CompareKey; label: string }, current: number | undefined, previous: number | undefined, cur: [string, string], prev: [string, string]): Comparison {
    // A span with no Metric period counted in it up to the cut (the week of 30 Nov counts in December, so November has none by then) is named by its first period only.
    const named = (r: [string, string]) => spanLabel(r[0], r[1] < r[0] ? r[0] : r[1], P, ys);
    if (current === undefined || previous === undefined) {
      return { ...base, available: false, reason: previous === undefined ? "No values for the earlier span" : "Incomplete values for this span", currentSpan: named(cur), previousSpan: named(prev) };
    }
    // Exact on the values' text, as the aggregations are (spec 0022): 0.3 against 0.1 is a change of 0.2 and +200 %.
    const abs = difference(current, previous);
    const pct = changePct(current, previous);
    // Stryker disable next-line EqualityOperator: abs is not 0 past the guard, so `abs > 0` and `abs >= 0` never differ.
    const good = metric.polarity === "target" || abs === 0 ? null : (abs > 0) === (metric.polarity === "higher");
    return { ...base, available: true, current, previous, abs, pct, good, currentSpan: spanLabel(cur[0], cur[1], P, ys), previousSpan: spanLabel(prev[0], prev[1], P, ys) };
  }
}

/** The target for one period: the Target Series value if there is one, otherwise the metric's range. */
export function targetFor(metric: Pick<Metric, "polarity" | "target_min" | "target_max">, period: string, targets?: readonly Point[]) {
  const t = targets?.find((p) => p.period === period);
  if (t) return { min: metric.polarity === "lower" ? null : t.value, max: metric.polarity === "lower" ? t.value : null, fromSeries: true, value: t.value };
  return { min: metric.target_min, max: metric.target_max, fromSeries: false, value: metric.polarity === "lower" ? metric.target_max : metric.target_min };
}

/** The Metric as one period's value is judged (GLOSSARY: Target Series, Target Range): with that period's target
 * (targetFor) as its bounds, so a status chip, a tone and the words about a value say the same as Attainment does. A
 * period's own target is stated as it is, also on a Total whose targets are added up. */
export function judgedAgainst<M extends Pick<Metric, "polarity" | "target_min" | "target_max" | "total">>(metric: M, period: string, targets?: readonly Point[]): M {
  const t = targetFor(metric, period, targets);
  return { ...metric, target_min: t.min, target_max: t.max, total: t.fromSeries ? undefined : metric.total };
}

/** Attainment in %, higher always better (GLOSSARY: Attainment), computed by the Metric's own method or, without
 * one, by `workspaceMethod`, the Workspace's default. Required, so a caller that forgets it does not compile. Null
 * where the method has no percentage that means anything (`targetGap` gives the difference instead), without a
 * target, and for a value that is not a number. */
export function attainment(metric: Metric, value: number, t: { min: number | null; max: number | null }, workspaceMethod: AttainmentMethod): number | null {
  const min = t.min === null ? null : Number(t.min);
  const max = t.max === null ? null : Number(t.max);
  if (!Number.isFinite(value)) return null;
  return methodFor(metric, workspaceMethod) === "ratio" ? byRatio(metric.polarity, value, min, max) : byDistance(metric.polarity, value, min, max);
}

/** Attainment by distance: 100 % plus how far the value is from the target, in steps of the target's own size: 100 %
 * on target, 150 % half a target better, 50 % half a target short. That holds for targets below zero too, where a
 * ratio turns around. A target of 0 has no size to measure by, so there is no percentage. */
function byDistance(polarity: Metric["polarity"], value: number, min: number | null, max: number | null): number | null {
  // `ahead` is a − b: how far the value is on the good side of `target`, negative when it falls short. Exact
  // (exact.ts), so 0.3 against at most 0.2 is 50 % and not 49.99…%.
  const pct = (target: number, a: number, b: number) => (target === 0 || !Number.isFinite(target) ? null : distancePct(a, b, target));
  // Stryker disable next-line ConditionalExpression: pct gives null for no target too (Number.isFinite(null) is false); the guard only keeps the types right.
  if (polarity === "higher") return min === null ? null : pct(min, value, min);
  // Stryker disable next-line ConditionalExpression: as above, for the upper bound.
  if (polarity === "lower") return max === null ? null : pct(max, max, value);
  if (min === null && max === null) return null;
  if (min !== null && value < min) return pct(min, value, min);
  if (max !== null && value > max) return pct(max, max, value);
  return 100;
}

/** Attainment by ratio, as Ziffr computed it up to 0.9.0: value ÷ target, target ÷ value for "lower is better", and
 * for a range the bound the value is outside of, 100 % inside it. A ratio means something only against a positive
 * target, so a target at or below zero has no percentage, and neither has a value at or below zero for "lower is
 * better" (target ÷ 0 is no number, and a negative ratio would call the best value the worst). */
function byRatio(polarity: Metric["polarity"], value: number, min: number | null, max: number | null): number | null {
  // Number.isFinite is false for null, so it also says there is a target.
  const usable = (target: number | null): target is number => Number.isFinite(target) && Number(target) > 0;
  // Exact (exact.ts): 0.1 against at least 0.3 is the double nearest to a third, from the values' text.
  if (polarity === "higher") return usable(min) ? percentOf(value, min) : null;
  if (polarity === "lower") return usable(max) && value > 0 ? percentOf(max, value) : null;
  if (min === null && max === null) return null;
  if (min !== null && value < min) return usable(min) ? percentOf(value, min) : null;
  // Above a positive upper bound the value is positive too, so the ratio is between 0 and 100 %.
  if (max !== null && value > max) return usable(max) ? percentOf(max, value) : null;
  return 100;
}

/** How far a value is from its target, in the Metric's unit: positive above it, negative below, 0 inside a range;
 * null without a target. What a widget shows where Attainment has no percentage (a target of 0; by ratio also a target
 * below 0, or a value at or below 0 for "lower is better"). */
export function targetGap(metric: Metric, value: number, t: { min: number | null; max: number | null }): number | null {
  const min = t.min === null ? null : Number(t.min);
  const max = t.max === null ? null : Number(t.max);
  if (!Number.isFinite(value)) return null;
  if (metric.polarity === "higher") return min === null ? null : difference(value, min);
  if (metric.polarity === "lower") return max === null ? null : difference(value, max);
  // Stryker disable next-line EqualityOperator: on the bound the difference is 0, as inside the range.
  if (min !== null && value < min) return difference(value, min);
  // Stryker disable next-line EqualityOperator: on the bound the difference is 0, as inside the range.
  if (max !== null && value > max) return difference(value, max);
  return min === null && max === null ? null : 0;
}

/** How far a value is from its target, in words (ticket #15): "6.5 pts below target" for a percentage Metric,
 * "8,000 € below target" for others, "on target" at 0. Shown where Attainment has no percentage or would be below 0 %,
 * which says nothing a reader can use. */
export function gapText(metric: Pick<Metric, "format" | "decimals" | "unit" | "unit_position">, gap: number, style: NumberStyle): string {
  if (gap === 0) return "on target";
  const size = Math.abs(gap);
  const amount = metric.format === "percent" ? `${formatNumber(size, metric.decimals, style)} pts` : compactValue(metric, size, style);
  return `${amount} ${gap < 0 ? "below" : "above"} target`;
}

/** Whether a strip shows Attainment as a percentage: only from 0 % up (ticket #15); below that, or without one, the
 * gap to the target instead. */
export const attainmentShown = (a: number | null): a is number => a !== null && a >= 0;

/** Attainment rounded for display in the Number Style, e.g. "92 %": a value that rounds to zero is "0 %", never
 * "-0 %". */
export function attainmentText(a: number, style: NumberStyle, digits = 0): string {
  return formatPercent(a, style, digits);
}

/** For a Metric where lower is better with an upper target above zero, how far the value is from that limit, in words:
 * "64 % below target", "12 % above target", "on target". It is read instead of "N % of target", where 275 % for a value
 * well under its limit reads as far over it (#2184). Words only: Attainment, sorting, Alerts and the API keep their
 * number. Null for every other Metric or target, which keep their own words. */
export function limitText(metric: Pick<Metric, "polarity">, value: number, t: { max: number | null }, style: NumberStyle, digits = 0): string | null {
  const max = Number(t.max); // no limit (null) reads as 0, which is refused like any limit not above zero
  if (metric.polarity !== "lower" || !(max > 0) || !Number.isFinite(max) || !Number.isFinite(value)) return null;
  const under = difference(max, value);
  if (under === 0) return "on target";
  return `${formatPercent(percentOf(Math.abs(under), max), style, digits)} ${under > 0 ? "below" : "above"} target`;
}

/** Everything a widget's comparison strip needs, for the latest period. */
export function summary(metric: Metric, resolve: Resolver, targets: Point[] | undefined, opts: { keys?: CompareKey[]; full?: boolean; yearStart: YearStart; attainmentMethod: AttainmentMethod }) {
  const pts = latestOfEach(resolve(metric.slug)?.points ?? []);
  const last = pts[pts.length - 1];
  // There is a target exactly when there is a latest value.
  const t = last ? targetFor(metric, last.period, targets) : null;
  const att = t ? attainment(metric, last!.value, t, opts.attainmentMethod) : null;
  const gap = t ? targetGap(metric, last!.value, t) : null;
  return {
    value: last?.value,
    period: last?.period,
    target: t,
    attainment: att,
    /** How `attainment` was computed, for the tooltip that names it. */
    method: methodFor(metric, opts.attainmentMethod),
    /** The difference to the target, shown where Attainment has no percentage. */
    gap,
    /** Whether the latest value is on target, from the difference; null without a target. Attainment, where it has
     * a percentage, is 100 % or more exactly then: both are exact, and no value next to its target rounds to 100 %. */
    onTarget: gap === null ? null : metric.polarity === "higher" ? gap >= 0 : metric.polarity === "lower" ? gap <= 0 : gap === 0,
    comparisons: compare(metric, resolve, opts),
  };
}

/** A resolver over a canvas's data (kept here, where callers have always found it). */
export { resolverFrom } from "./display-periods";
