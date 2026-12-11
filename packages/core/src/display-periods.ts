// Display Periods (spec 0018; GLOSSARY: Display Period, Aggregation): a Metric's values combined into a longer period
// by its Aggregation. Pure. Widgets, Comparisons and the export all combine through `seriesBy`, so a quarter's value
// is the same in a chart, a table and a Comparison strip.
import { exactTotal } from "./exact";
import { inCondensed, partOfCondensed, partOfPoint, targetOfParts, valueOfParts, type CondensedPoint, type CondensedSpan, type Part } from "./condensed-parts";
import { format } from "date-fns";
import { evaluate, formulaInputs, inputsNotCombined, inputsProblem, rangeNumber, targetInputs, usesPrevious } from "./formula";
import { countDay, isLonger, JANUARY, isPeriodStart, periodEnd, periodLabel, periodsBetween, periodStart, shiftPeriod, type Span, type YearStart } from "./periods";
import type { CanvasData, Metric, Point, TemplateId } from "./types";

/** A period a widget shows a Metric by: its own, or a longer one (GLOSSARY: Display Period). */
export type DisplayPeriod = Exclude<Span, "day">;

/** What target() reads of a Metric besides its Target Range: its Target Series (empty when it has none), where the
 * Fiscal Year starts, and its Condensed Values, whose periods have no target to read. */
export type TargetFacts = { targets: readonly Point[]; yearStart: YearStart; condensed?: readonly Pick<CondensedPoint, "period" | "periodEnd">[] };

/** Series and aggregation per metric slug: how the engine reads metrics, including a derived metric's inputs. Without
 * `aim` the targets are unknown, and a formula that reads one has no value over a span. */
export type Resolver = (slug: string) => { metric: Metric; points: Point[]; aim?: TargetFacts } | undefined;

/** What target({x}) gives over the periods of x that start from `start` through `end` (spec 0062). One period: its
 * Target Series value, else the Target Range's number. More: the series combined by x's Aggregation when every period
 * has a value, none when only some have one; with none at all, the range's number for an average or a last value (a
 * number per period says nothing about a sum). None where a Condensed Value lies in the span: its targets are gone. */
export function targetOver(metric: Metric, aim: TargetFacts | undefined, start: string, end: string): number | undefined {
  if (!aim || aim.condensed?.some((c) => c.period <= end && c.periodEnd >= start)) return undefined;
  const n = periodCount(metric.period, start, end, aim.yearStart);
  if (n === 0) return undefined;
  const own = latestOfEach(aim.targets.filter((t) => countsIn(t.period, metric.period, start, end) && isPeriodStart(t.period, metric.period, aim.yearStart)));
  if (own.length) {
    if (own.length !== n || !own.every((t) => Number.isFinite(t.value))) return undefined;
    return combined(metric.aggregation, own, n);
  }
  return n === 1 || metric.aggregation === "average" || metric.aggregation === "last" ? rangeNumber(metric) : undefined;
}

// What target() gives for each Metric a formula reads it of, over one span; a Metric without a number is left out.
function aimsOver(formula: string, resolve: Resolver, start: string, end: string): Record<string, number> {
  return Object.fromEntries(targetInputs(formula).flatMap((slug) => {
    const r = resolve(slug);
    const goal = r && targetOver(r.metric, r.aim, start, end);
    return goal === undefined ? [] : [[slug, goal]];
  }));
}

/** One value per Display Period: `period` is the span's first day, `value` its Metric periods combined. */
export type DisplayPoint = Point & {
  /** How many of the Metric's periods in the span have a value. */
  held: number;
  /** How many Metric periods the span has in all ("2 of 3 months"). */
  length: number;
  /** The span is not over yet on `today`: its value is to date. */
  toDate: boolean;
  /** The last day counted: the Metric periods starting from `period` through this day make up `value`. */
  through: string;
  /** Set for a Condensed Value drawn as a point of its own (GLOSSARY: Condensed Value): `period` is its span's first day
   * and `held` and `length` are the Metric periods it was made from. */
  condensed?: { into: CondensedSpan };
};

/** A Metric's series by a Display Period, or why it cannot be combined into one. */
export type SeriesBy = { ok: true; points: DisplayPoint[] } | { ok: false; reason: string; points: [] };

const ORDER: DisplayPeriod[] = ["week", "month", "quarter", "half", "year"];

/** Why a Metric with Aggregation "none" is not shown by a longer period (shown where the setting is offered). */
export const NOT_COMBINED = "Combined only for Metrics whose Aggregation is sum, average or last value; this one is set to none.";

/** Why a Derived Metric is shown by its own period where its inputs are not shared (a View Link, a Snapshot). */
export const INPUTS_MISSING = "Shown by its own period here: a Derived Metric is combined from its inputs, which are not shared.";

/** The day after a span's last day: the "today" of a Snapshot of that span, by which the span is over. */
export function dayAfter(day: string): string {
  return shiftPeriod(day, "day", 1);
}

// Whether a Metric is worked out by its formula: a Total's only names its parts, and it combines over longer periods
// as any Metric that takes values does, by its Aggregation, from its own periods (spec 0058).
const byFormula = (m: Pick<Metric, "formula" | "total">): m is typeof m & { formula: string } => Boolean(m.formula) && !m.total;

/** Whether a Metric's values combine into longer periods: by its Aggregation, or a Derived Metric through its inputs. */
export function combines(metric: Pick<Metric, "formula" | "aggregation" | "total">): boolean {
  return byFormula(metric) || metric.aggregation !== "none";
}

/** The Display Periods longer than a Metric's own, shortest first (a monthly Metric: quarter, half-year, year). */
export function displayPeriodsFor(period: Span): DisplayPeriod[] {
  return ORDER.filter((d) => isLonger(d, period));
}

export { isLonger };

/** How many periods of length `p` start between two days (inclusive). */
export function periodsStartingIn(p: Span, from: string, to: string, yearStart: YearStart): number {
  let first = periodStart(from, p, yearStart);
  if (first < from) first = shiftPeriod(first, p, 1);
  // From the first period starting in the range to the one the range's last day falls in, counted, not walked: a
  // daily Metric's year would otherwise step through 365 days.
  return first > to ? 0 : periodsBetween(first, periodStart(to, p, yearStart), p) + 1;
}

/** How many periods of length `p` count in a span from `from` to `to` (inclusive): a week counts in the span holding most of
 * its days (its fourth day, `countDay`), any other period in the span it starts in (spec 0108 rule 7). */
export function periodCount(p: Span, from: string, to: string, yearStart: YearStart): number {
  return p === "week" ? periodsStartingIn(p, shiftPeriod(from, "day", -3), shiftPeriod(to, "day", -3), yearStart) : periodsStartingIn(p, from, to, yearStart);
}

/** Whether a period of length `own` starting on `period` counts in the span from `start` to `end` (see `periodCount`). */
export function countsIn(period: string, own: Span, start: string, end: string): boolean {
  const day = countDay(period, own);
  return day >= start && day <= end;
}

/** The value of a metric over [start, end] (inclusive period starts), or undefined when it cannot be combined.
 * `expected` is how many periods the span should have: it counts once at least half of them have values. */
export function valueOver(slug: string, start: string, end: string, resolve: Resolver, expected: number): number | undefined {
  const r = resolve(slug);
  if (!r) return undefined;
  // One period asked for by its first day (start = end, as Comparisons and the formula tree do): a week is counted by its fourth
  // day (spec 0108 rule 7), so the range that holds just it runs to there.
  return valueWithin(slug, start, start === end ? countDay(end, r.metric.period) : end, resolve, expected);
}

// valueOver for a range whose end is a day, as the Display Periods cut a span: a period counts when the day it counts by is inside.
function valueWithin(slug: string, start: string, end: string, resolve: Resolver, expected: number): number | undefined {
  const r = resolve(slug);
  if (!r) return undefined;
  const { metric, points } = r;
  // One period, as a formula that reaches back asks for: its own periods are the only ones it has.
  const single = end === countDay(start, metric.period);
  // A Derived Metric whose inputs cannot be combined (one is Derived itself, or another period) has no value, and no
  // formula is ever followed from one Derived Metric to another: nothing can recurse, whatever is stored.
  if (byFormula(metric) && inputsProblem(metric, formulaInputs(metric.formula).flatMap((s) => resolve(s)?.metric ?? []))) return undefined;
  if (byFormula(metric) && usesPrevious(metric.formula)) {
    // It reaches back one of its own periods, so it has a value for one period only, never for a longer span.
    if (!single) return undefined;
    const vars: Record<string, number> = {};
    const before: Record<string, number> = {};
    const earlier = shiftPeriod(start, metric.period, -1);
    // A week is counted by its fourth day (spec 0108 rule 7), so the range that holds just it runs to there.
    const upTo = (day: string) => countDay(day, metric.period);
    for (const input of formulaInputs(metric.formula)) {
      const now = valueWithin(input, start, upTo(start), resolve, expected);
      const was = valueWithin(input, earlier, upTo(earlier), resolve, expected);
      if (now !== undefined) vars[input] = now;
      if (was !== undefined) before[input] = was;
    }
    return evaluate(metric.formula, vars, before, aimsOver(metric.formula, resolve, start, upTo(start))) ?? undefined;
  }
  if (byFormula(metric)) {
    // A Derived Metric is computed from its inputs' combined values (revenue minus cost per quarter), not by adding
    // up its own periods: a margin of sums, not a sum of margins.
    // Over a longer period than its inputs (spec 0108) the inputs are combined over the days of the periods counted in the span:
    // each by its own Aggregation, then the formula, as for the periods of the Derived Metric itself.
    const first = resolve(formulaInputs(metric.formula)[0])?.metric;
    const longer = first !== undefined && first.period !== metric.period;
    const range = longer ? daysOfPeriods(metric.period, start, end) : [start, end];
    if (!range) return undefined;
    const vars: Record<string, number> = {};
    for (const input of formulaInputs(metric.formula)) {
      const inMetric = resolve(input)?.metric;
      const count = longer && inMetric ? periodCount(inMetric.period, range[0], range[1], r.aim?.yearStart ?? JANUARY) : expected;
      const v = valueWithin(input, range[0], range[1], resolve, count);
      // Stryker disable next-line ConditionalExpression: `evaluate` gives none for a formula missing an input too; this only stops early.
      if (v === undefined) return undefined;
      vars[input] = v;
    }
    return evaluate(metric.formula, vars, {}, aimsOver(metric.formula, resolve, range[0], range[1])) ?? undefined;
  }
  return combined(metric.aggregation, latestOfEach(points).filter((p) => countsIn(p.period, metric.period, start, end)), expected);
}

/** The days from the first day of the first period of length `own` counted in [start, end] to the last day of the last one, or
 * null when none is: a week counts by its fourth day, so a month's weeks may begin before it and end after it (rule 7). */
export function daysOfPeriods(own: Span, start: string, end: string): [string, string] | null {
  if (own !== "week") return [start, end];
  const lo = shiftPeriod(start, "day", -3);
  let first = periodStart(lo, "week", JANUARY);
  if (first < lo) first = shiftPeriod(first, "week", 1);
  const last = periodStart(shiftPeriod(end, "day", -3), "week", JANUARY);
  return first > last ? null : [first, periodEnd(last, "week")];
}

/** A resolver over a canvas's data: each Metric with its series, nothing for a slug it does not hold. `data` (the
 * Target Series, Fiscal Year start and Condensed Values) is needed to work out a formula that reads a target. */
export function resolverFrom(metrics: readonly Metric[], series: Record<string, Point[]>, data?: { targets?: Record<number, Point[]>; yearStart: YearStart; condensed?: Record<number, CondensedPoint[]> }): Resolver {
  const bySlug = new Map(metrics.map((m) => [m.slug, m]));
  return (slug) => {
    const metric = bySlug.get(slug);
    if (!metric) return undefined;
    const aim = data?.targets && { targets: data.targets[metric.id] ?? [], yearStart: data.yearStart, condensed: data.condensed?.[metric.id] };
    return { metric, points: series[slug] ?? [], aim };
  };
}

/** The latest value of each period, oldest first: a period given twice keeps the value given last, as a chart
 * plots the latest value of a period. Combining must not depend on the order a series comes in (spec 0022). */
export function latestOfEach(points: readonly Point[]): Point[] {
  const byPeriod = new Map<string, number>();
  for (const p of points) byPeriod.set(p.period, p.value);
  // Sorted as text, which is time order for days written yyyy-mm-dd.
  return [...byPeriod.keys()].sort().map((period) => ({ period, value: byPeriod.get(period)! }));
}

/** The values of a span (oldest first) combined by an Aggregation, once at least half of the `expected` periods
 * have one; undefined otherwise and for none. */
export function combined(aggregation: Metric["aggregation"], inSpan: readonly Point[], expected: number): number | undefined {
  // Some metrics skip periods (no deals on weekends); a span counts when at least half of it has values.
  if (!inSpan.length || inSpan.length < Math.ceil(expected / 2)) return undefined;
  if (inSpan.length === 1) return inSpan[0].value;
  // Aggregation none has no value for a span of more than one period.
  if (aggregation === "none") return undefined;
  if (aggregation === "last") return inSpan[inSpan.length - 1].value;
  return total(inSpan, aggregation === "sum" ? 1 : inSpan.length);
}

// Sums and averages are exact (spec 0022, "Exact results"): exact.ts adds the values' text as BigInts and turns
// the total into the double nearest to it, so 0.1 + 0.2 is 0.3 and a thousand values of 0.01 give 10.
const total = (values: readonly Point[], count: number) => exactTotal(values.map((p) => p.value), count);

/** A Metric's series by a Display Period: one point per span with values, oldest first, combined by its Aggregation.
 * A span counts once at least half of it has values; the one `today` (yyyy-mm-dd, default the current day) falls in
 * is to date, counted only up to the latest value. Quarters, halves and years start from `yearStart`.
 * `alignTo` (a Metric period start) cuts every span at the point `alignTo` sits in its own, for Comparisons to date.
 * Each period counts once, with its latest value, whatever order the points come in (spec 0022). By the Metric's
 * own period the points come back as they are, oldest first; a shorter one, or Aggregation "none", is refused. */
export function seriesBy(metric: Metric, resolve: Resolver, display: Span, opts: { yearStart: YearStart; today?: string; alignTo?: string; condensed?: readonly CondensedPoint[] }): SeriesBy {
  const own = metric.period;
  const points = latestOfEach(resolve(metric.slug)?.points ?? []);
  if (display === own) return { ok: true, points: points.map((p) => ({ ...p, held: 1, length: 1, toDate: false, through: p.period })) };
  if (!isLonger(display, own)) return { ok: false, reason: `A ${own}'s value cannot be split into shorter periods.`, points: [] };
  if (!combines(metric)) return { ok: false, reason: NOT_COMBINED, points: [] };
  // A Derived Metric combines through its inputs: one set to Aggregation none leaves every span empty, so it says why
  // instead of drawing an empty chart (spec 0022).
  // So do inputs of another period, or Derived Metrics themselves: no span could be computed rightly from them.
  // Both checks find nothing for a Metric that is not derived.
  const inputs = byFormula(metric) ? formulaInputs(metric.formula).flatMap((s) => resolve(s) ?? []) : [];
  // The period the Derived Metric's inputs are counted by (its own unless it is over a longer one, spec 0108).
  const inputOwn = inputs[0]?.metric.period ?? own;
  const why = byFormula(metric) ? inputsProblem(metric, inputs.map((r) => r.metric)) ?? inputsNotCombined(metric, inputs.map((r) => r.metric)) : null;
  if (why) return { ok: false, reason: why, points: [] };
  const inputPoints = inputs.map((r) => latestOfEach(r.points));
  const ys = opts.yearStart;
  const today = opts.today ?? format(new Date(), "yyyy-MM-dd");
  const latest = points[points.length - 1]?.period;
  const anchor = opts.alignTo ? periodStart(countDay(opts.alignTo, own), display, ys) : null;

  // The spans that hold a value, oldest first (sorted as text, which is time order for days written yyyy-mm-dd). A
  // Derived Metric's spans are also those its inputs have values in: each input counts once it holds half of a span,
  // so two inputs may both count in a half-year without a month of both (spec 0022, #126).
  // Condensed Values of a span no longer than the Display Period count in its spans (spec 0033); longer ones are drawn
  // as points of their own by shownSeries. A Derived Metric has none.
  const condensed = byFormula(metric) ? [] : (opts.condensed ?? []).filter((c) => !isLonger(c.into, display));
  const starts = new Set([...points.map((p) => countDay(p.period, own)), ...inputPoints.flat().map((p) => countDay(p.period, inputOwn)), ...condensed.map((c) => c.period)].map((day) => periodStart(day, display, ys)));
  const out: DisplayPoint[] = [];
  for (const start of [...starts].sort()) {
    const last = periodEnd(start, display);
    const length = periodCount(own, start, last, ys);
    const toDate = today >= start && today <= last;
    // Where the span is cut (a day, inclusive): at the same point as `alignTo`, or at the latest value while the span
    // is not over, so a quarter two months in is two months, not two thirds of a quarter.
    // Stryker disable next-line EqualityOperator: a latest value on the span's last day cuts it there either way.
    const atLatest = toDate && latest !== undefined && countDay(latest, own) <= last;
    let end = last;
    if (anchor) end = shiftPeriod(countDay(opts.alignTo!, own), display, periodsBetween(anchor, start, display));
    else if (atLatest) end = countDay(latest!, own);
    // A Derived Metric over shorter inputs has no value for a period still running (spec 0108): the span today is in counts only
    // up to its last finished period, and not at all when it has none yet, whatever the input days say.
    if (toDate && byFormula(metric) && inputOwn !== own) {
      const finished = latest === undefined ? undefined : countDay(latest, own);
      if (finished === undefined || finished < start) continue;
      if (finished < end) end = finished;
    }
    const inSpan = points.filter((p) => countsIn(p.period, own, start, end));
    const expected = periodCount(own, start, end, ys);
    // A span with a Condensed Value in it combines parts, values and Condensed Values alike, so the number is the one
    // shown before they were condensed (spec 0033); a Condensed Value the cut falls inside has no part to give.
    const inside = condensed.filter((c) => periodStart(c.period, display, ys) === start);
    if (inside.some((c) => c.periodEnd > end)) continue;
    const parts: Part[] = inside.length ? [...inSpan.map(partOfPoint), ...inside.map(partOfCondensed)].sort((a, b) => a.period.localeCompare(b.period)) : [];
    const value = inside.length ? valueOfParts(metric.aggregation, parts, expected) : byFormula(metric) ? valueWithin(metric.slug, start, end, resolve, expected) : combined(metric.aggregation, inSpan, expected);
    if (value === undefined) continue;
    // Every value in the span lies on or before its cut (a span to date is cut at the latest value), so `inSpan`
    // is what it holds; a Derived Metric holds what the input with the fewest values holds.
    const held = byFormula(metric) && inputOwn === own ? Math.min(...inputPoints.map((ps) => ps.filter((p) => countsIn(p.period, inputOwn, start, end)).length)) : inSpan.length + inside.reduce((n, c) => n + c.held, 0);
    out.push({ period: start, value, held, length, toDate, through: end });
  }
  return { ok: true, points: out };
}

/** The views that draw a series and so can show it by a Display Period. */
export const SHOWN_BY: readonly TemplateId[] = ["number", "line", "bars", "table", "forecast"];

/** What each span is called in the setting **Show by**. */
export const DISPLAY_LABEL: Record<Span, string> = { day: "Day", week: "Week", month: "Month", quarter: "Quarter", half: "Half-year", year: "Year" };

const PLURAL: Record<Span, string> = { day: "days", week: "weeks", month: "months", quarter: "quarters", half: "half-years", year: "years" };

/** A count of spans in words: "1 month", "3 months". */
export function spanCount(n: number, span: Span): string {
  return `${n} ${n === 1 ? PLURAL[span].slice(0, -1) : PLURAL[span]}`;
}

/** Whether a value is a Display Period, for checking what a browser or a program sends. */
export function isDisplayPeriod(v: unknown): v is DisplayPeriod {
  return (ORDER as unknown[]).includes(v);
}

/** How much of a span has values: "2 of 3 months". */
export function heldText(p: Pick<DisplayPoint, "held" | "length">, own: Span): string {
  return `${p.held} of ${spanCount(p.length, own)}`;
}

/** Whether a span that is over holds values for fewer of the Metric's periods than it has: a past quarter with two
 * of its three months. Shown (a span counts once half of it has values), but its sum reads low, so it is marked. */
export function isPartial(p: Pick<DisplayPoint, "held" | "length" | "toDate">): boolean {
  return !p.toDate && p.held < p.length;
}

/** A point's name, the same in every view and the export: "Q4 2026 to date, 2 of 3 months" for a span not over yet,
 * "Q2 2026, only 2 of 3 months" for one over with gaps, else the period's name. Short: "Q4 26 to date",
 * "Q2 26, 2 of 3 months". */
export function pointName(p: Pick<DisplayPoint, "period" | "held" | "length" | "toDate" | "condensed">, by: Span, own: Span, yearStart: YearStart, short = false): string {
  // A Condensed Value is named by its own span, and says what it was made from: "October 2023, condensed from 31 days".
  if (p.condensed) {
    const label = periodLabel(p.period, p.condensed.into, yearStart, short);
    return `${label}, condensed from ${p.held === p.length ? spanCount(p.length, own) : heldText(p, own)}`;
  }
  const label = periodLabel(p.period, by, yearStart, short);
  if (p.toDate) return short ? `${label} to date` : `${label} to date, ${heldText(p, own)}`;
  if (isPartial(p)) return `${label}, ${short ? "" : "only "}${heldText(p, own)}`;
  return label;
}

/** A target for one span: a minimum, a maximum, or both. */
export type SpanTarget = { min: number | null; max: number | null };

/** The targets of a series shown by a Display Period, and which kind applies, in words for the chart. */
export type ShownTargets = {
  /** Per span start; absent where no target applies. */
  at: Record<string, SpanTarget>;
  /** The Target Series combined, for drawing as a line; empty when none applies. */
  line: Point[];
  /** Whether the Metric's target range applies to the spans, drawn as a band. */
  range: boolean;
  /** Which target applies, for the chart to say; null when the Metric has none. */
  note: string | null;
};

/** What a widget of one Metric draws: its series by its Display Period (`by`), or its own periods. */
export type Shown = {
  by: Span;
  /** Shown by a longer period than the Metric's own. */
  combined: boolean;
  points: DisplayPoint[];
  /** Why the setting could not be followed (Aggregation "none"); the Metric's own periods are shown instead. */
  reason?: string;
  /** Set when points are Condensed Values drawn beside the rest: "Before November 2023 shown by month, condensed from
   * daily values." (GLOSSARY: Condensed Value). */
  note?: string;
  /** Only when combined: by its own periods a Metric keeps its target range, as always. */
  targets: ShownTargets | null;
};

const VERB = { sum: "added up", average: "averaged", last: "at its last value" } as const;

/** Each span's target: the Target Series combined by the Aggregation where every Metric period it counts has one;
 * else the target range for an average, a last value or a Derived Metric's rate; none for a sum, since a monthly
 * range of 100 to 120 says nothing exact about a quarter of uneven months. */
export function targetsBy(metric: Metric, series: Point[], points: DisplayPoint[], by: Span, yearStart: YearStart, condensed: readonly CondensedPoint[] = []): ShownTargets {
  // Each Metric period's target once (the latest given), oldest first; a day that starts no Metric period is none.
  const targets = latestOfEach(series).filter((t) => isPeriodStart(t.period, metric.period, yearStart));
  const hasRange = metric.target_min !== null || metric.target_max !== null;
  const range = hasRange && metric.aggregation !== "sum";
  const agg = metric.aggregation;
  const at: Record<string, SpanTarget> = {};
  const line: Point[] = [];
  for (const p of points) {
    // The span's Metric periods through its cut all have a target when there are as many targets as periods. Condensed
    // Values inside it bring the targets of the periods they stand for, kept with them (spec 0033).
    const v = targets.filter((t) => countsIn(t.period, metric.period, p.period, p.through));
    const inside = condensed.filter((c) => c.target && (p.condensed ? c.period === p.period : c.period >= p.period && c.period <= p.through && !isLonger(c.into, by)));
    const expected = p.condensed ? p.length : periodCount(metric.period, p.period, p.through, yearStart);
    const combinedTarget = inside.length ? targetOfParts(agg, p.condensed ? [] : v, inside.map((c) => c.target!), expected) : v.length && agg !== "none" && v.length === expected ? (agg === "last" ? v[v.length - 1].value : total(v, agg === "sum" ? 1 : v.length)) : undefined;
    if (combinedTarget !== undefined) {
      // Exact, as the values are: a quarter's target of 0.1, 0.1 and 0.1 is 0.3.
      const value = combinedTarget;
      // As for one period (targetFor): a Metric where lower is better must stay under its target, others reach it.
      at[p.period] = metric.polarity === "lower" ? { min: null, max: value } : { min: value, max: null };
      line.push({ period: p.period, value });
    } else if (range) at[p.period] = { min: metric.target_min, max: metric.target_max };
  }
  const per = DISPLAY_LABEL[by].toLowerCase();
  const one = PLURAL[metric.period].slice(0, -1);
  let note: string | null = null;
  if (line.length && line.length === points.length) note = `Target per ${per}: the Target Series ${VERB[agg as keyof typeof VERB]}.`;
  else if (line.length) note = `Target per ${per}: the Target Series where every ${one} has one${range ? ", else the target range" : ""}.`;
  else if (range) note = `Target per ${per}: the target range.`;
  else if (hasRange) note = `No target per ${per}: the target range is for one ${one}.`;
  return { at, line, range, note };
}

const ADJECTIVE: Record<Span, string> = { day: "daily", week: "weekly", month: "monthly", quarter: "quarterly", half: "half-yearly", year: "yearly" };

/** A Condensed Value drawn as a point of its own, or nothing when it has too few values to count (as a span with
 * fewer than half of its periods has no value by a Display Period either). */
function condensedPoint(metric: Metric, c: CondensedPoint): DisplayPoint | null {
  const value = valueOfParts(metric.aggregation, [partOfCondensed(c)], c.of);
  return value === undefined ? null : { period: c.period, value, held: c.held, length: c.of, toDate: false, through: c.periodEnd, condensed: { into: c.into } };
}

/** The note under a widget that draws Condensed Values: "Before November 2023 shown by month, condensed from daily
 * values." It names the span after the newest one condensed, so it says where the detail starts again. */
function condensedNote(metric: Metric, drawn: readonly CondensedPoint[], yearStart: YearStart): string {
  const newest = drawn.reduce((a, b) => (b.periodEnd > a.periodEnd ? b : a));
  return `Before ${periodLabel(dayAfter(newest.periodEnd), newest.into, yearStart)} shown by ${newest.into}, condensed from ${ADJECTIVE[metric.period]} values.`;
}

/** What a widget of one Metric draws: by `display` when that is longer than the Metric's own period and the Metric
 * combines, else its own periods. `today` (yyyy-mm-dd) marks the span not over yet: a Snapshot's day when drawing one.
 * Condensed Values (spec 0033, `data.condensed`) count in the spans of a Display Period at or above theirs, so those
 * numbers are the ones shown before condensing; shown by anything shorter they are drawn as points of their own, named
 * for what they were made from, with a note, never as invented days. */
export function shownSeries(metric: Metric, data: Pick<CanvasData, "metrics" | "series" | "targets" | "yearStart" | "today" | "condensed">, display: DisplayPeriod | null | undefined, opts: { today?: string } = {}): Shown {
  const condensed = metric.formula ? [] : (data.condensed?.[metric.id] ?? []);
  // A period a Condensed Value stands for shows once, as it: originals not deleted yet are not counted beside it.
  const kept = condensed.length ? (data.series[metric.slug] ?? []).filter((p) => !inCondensed(condensed, p.period)) : (data.series[metric.slug] ?? []);
  const own = latestOfEach(kept).map((p) => ({ ...p, held: 1, length: 1, toDate: false, through: p.period }));
  // The Condensed Values a view draws as points of their own, among the Metric's own points (oldest first).
  const alongside = (by: Span, points: DisplayPoint[]) => {
    const drawn = condensed.filter((c) => isLonger(c.into, by));
    const extra = drawn.flatMap((c) => condensedPoint(metric, c) ?? []);
    return { points: extra.length ? [...extra, ...points].sort((a, b) => a.period.localeCompare(b.period)) : points, drawn };
  };
  if (!display || !isLonger(display, metric.period)) {
    const { points, drawn } = alongside(metric.period, own);
    return { by: metric.period, combined: false, points, ...(drawn.length ? { note: condensedNote(metric, drawn, data.yearStart) } : {}), targets: drawn.length ? targetsBy(metric, data.targets?.[metric.id] ?? [], points.filter((p) => p.condensed), metric.period, data.yearStart, drawn) : null };
  }
  const bySlug = new Map(data.metrics.map((m) => [m.slug, m]));
  const resolve = resolverFrom(data.metrics, condensed.length ? { ...data.series, [metric.slug]: kept } : data.series, data);
  // A View Link or Snapshot leaves a Derived Metric's inputs out (only what is shown goes out): without them its
  // quarters cannot be computed, and adding up its own months would give a sum of margins.
  if (byFormula(metric) && formulaInputs(metric.formula).some((s) => !bySlug.has(s))) {
    return { by: metric.period, combined: false, points: own, reason: INPUTS_MISSING, targets: null };
  }
  const r = seriesBy(metric, resolve, display, { yearStart: data.yearStart, today: opts.today ?? data.today, condensed });
  if (!r.ok) return { by: metric.period, combined: false, points: own, reason: r.reason, targets: null };
  const { points, drawn } = alongside(display, r.points);
  // Stryker disable next-line ArrayDeclaration: targetsBy keeps only targets on a Metric period's first day, so a list with anything else in it is the empty one.
  return { by: display, combined: true, points, ...(drawn.length ? { note: condensedNote(metric, drawn, data.yearStart) } : {}), targets: targetsBy(metric, data.targets?.[metric.id] ?? [], points, display, data.yearStart, condensed) };
}
