// Plotted series (GLOSSARY: Metric, Derived Metric, In-period Aggregation): what a chart draws for each Metric, from the
// observations the database holds. Pure, so the series and the Derived Metrics' values are checked against the
// references (derived.test.ts) without a database. workspace-data.ts loads the observations and calls this.
import { combined, targetOver } from "./display-periods";
import { countedValues } from "./rating-reader";
import { evaluate, formulaInputs, inputsProblem, targetInputs, targetReader, usesPrevious } from "./formula";
import { isLonger, JANUARY, ownedStarts, owningStart, periodEnd, periodStart, shiftPeriod, type YearStart } from "./periods";
import { totalSeries, type TotalsRead } from "./totals";
import type { Metric, Observation, Point } from "./types";

/** Plotted series per metric slug. keep_both → latest value wins on the chart. Derived metrics are computed.
 * `targets` are the Target Series by Metric id of every Metric a formula reads with target() (a Metric without an
 * entry has none, so its Target Range applies); left out, such a formula has no value. `totals` says what the reader of
 * these series sees and which parts each Total counts; left out, no Total has a value, nor a formula that reads one.
 * `yearStart` and `today` (the Workspace day; without it no period counts as running) matter to a Derived Metric over a longer period than its inputs (spec 0108): its quarters
 * start from the Fiscal Year, and a period not yet over has no value. */
export function buildSeries(metrics: Metric[], observations: Observation[], targets?: Record<number, readonly Point[]>, totals?: TotalsRead, yearStart: YearStart = JANUARY, today?: string): Record<string, Point[]> {
  const bySlug: Record<string, Point[]> = {};
  const byId = Object.fromEntries(metrics.map((m) => [m.id, m]));
  const raw: Record<string, Map<string, number>> = {};
  // The one reader of a Rating's values (rating-reader.ts): Not applicable is no point on a chart, in a trend or in a roll-up, so the period shows a gap.
  const byMetric = new Map<number, Observation[]>();
  for (const o of observations) { const list = byMetric.get(o.metric_id); if (list) list.push(o); else byMetric.set(o.metric_id, [o]); }
  for (const [id, rows] of byMetric) {
    const m = byId[id];
    if (!m) continue;
    for (const o of countedValues(m, rows)) (raw[m.slug] ??= new Map()).set(o.period_start, o.value);
  }
  // Totals first, from their parts' values, so a formula that reads one reads what this reader may see of it.
  const goals = targets ? { ...targets } : undefined;
  for (const m of metrics.filter((x) => x.total)) {
    const made = totals && !inputsProblem(m, metrics) ? totalSeries(m, totals, raw, byId, goals) : null;
    bySlug[m.slug] = made?.points ?? [];
    raw[m.slug] = new Map(bySlug[m.slug].map((p) => [p.period, p.value]));
    // Where its target is its parts' added up, that is what target() reads, and nothing where it was not worked out.
    if (goals && m.total!.targets === "parts") goals[m.id] = made?.targets ?? [];
    if (totals?.aims && m.total!.targets === "parts") totals.aims[m.id] = made?.targets ?? [];
  }
  for (const m of metrics.filter((x) => !x.total)) {
    // A calculated Metric over offered numbers is not worked out here: its values are stored (calculated-values.ts), so it reads like any other.
    bySlug[m.slug] = m.formula && !m.uses_offered_inputs ? derivedSeries(m, m.formula, metrics, raw, goals, yearStart, today) : [...(raw[m.slug] ?? new Map())].map(([period, value]) => ({ period, value })).sort((a, b) => a.period.localeCompare(b.period));
  }
  return bySlug;
}

// A Derived Metric's values: one for each period in which every input has one and the formula gives a number.
function derivedSeries(m: Metric, formula: string, metrics: Metric[], raw: Record<string, Map<string, number>>, targets: Record<number, readonly Point[]> | undefined, yearStart: YearStart, today: string | undefined): Point[] {
  // Inputs of different periods meet only by chance (a day that starts a month): no series rather than a wrong one.
  // The page and widgets say why (inputsProblem).
  if (inputsProblem(m, metrics)) return [];
  const inputs = formulaInputs(formula);
  const own = inputs.map((s) => raw[s] ?? new Map<string, number>());
  // Inputs counted by a shorter period are combined into this Metric's period first, each by its own Aggregation.
  const from = metrics.find((x) => x.slug === inputs[0])?.period;
  const columns = from && isLonger(m.period, from) ? inputs.map((s, i) => combinedInto(m.period, from, metrics.find((x) => x.slug === s)!.aggregation, own[i], yearStart, today)) : own;
  const periods = [...new Set(columns.flatMap((c) => [...c.keys()]))].sort();
  const back = usesPrevious(formula);
  // What target() reads, by input: nothing where the Target Series were not given, never the range in their place.
  const goals = targetInputs(formula).flatMap((slug) => {
    const input = metrics.find((x) => x.slug === slug);
    if (!input || !targets) return [];
    // Over a longer period than the input's, target() is what a Display Period of that length gives (spec 0108, `targetOver`):
    // the input's Target Series combined by its Aggregation where every period of it in the span has one, else its Target Range
    // for an average or last value, and nothing for a sum.
    if (from && isLonger(m.period, from)) return [{ slug, read: (period: string) => targetOver(input, { targets: targets[input.id] ?? [], yearStart }, period, periodEnd(period, m.period)) }];
    return [{ slug, read: targetReader(input, targets[input.id] ?? []) }];
  });
  return periods.flatMap((period) => {
    // An input with no value in the period is NaN, which evaluate takes as missing: the period then has no value.
    const vars = Object.fromEntries(inputs.map((s, i) => [s, columns[i].get(period) ?? NaN]));
    // prev and change look at the period right before this one (one of the Metric's own, as the inputs share it): when
    // that has no value, there is no change either, never a change over a gap.
    const before = back ? Object.fromEntries(inputs.map((s, i) => [s, columns[i].get(shiftPeriod(period, m.period, -1)) ?? NaN])) : {};
    const aims = Object.fromEntries(goals.map((g) => [g.slug, g.read(period) ?? NaN]));
    const value = evaluate(formula, vars, before, aims);
    return value === null ? [] : [{ period, value }];
  });
}

// One input's values combined into the longer period of a Derived Metric (spec 0108): the periods that count in each span
// are those holding most of their days, the span has a value once at least half of them do (the rule of Display Periods,
// `combined`), and a span not yet over has none: a weekly average of three days is a number nobody asked for.
function combinedInto(period: Metric["period"], from: Metric["period"], aggregation: Metric["aggregation"], values: Map<string, number>, yearStart: YearStart, today: string | undefined): Map<string, number> {
  const bySpan = new Map<string, Point[]>();
  for (const [start, value] of [...values].sort((a, b) => a[0].localeCompare(b[0]))) {
    const span = owningStart(start, from, period, yearStart);
    bySpan.set(span, [...(bySpan.get(span) ?? []), { period: start, value }]);
  }
  const out = new Map<string, number>();
  for (const [span, points] of bySpan) {
    const owned = ownedStarts(span, from, period, yearStart);
    // Over once its last period is: a week that ends after the month does belongs to the month holding most of it.
    if (today !== undefined && today <= periodEnd(owned[owned.length - 1], from)) continue;
    const value = combined(aggregation, points, owned.length);
    if (value !== undefined) out.set(span, value);
  }
  return out;
}

/** The window to read the inputs of `metrics` in: the one asked for, widened to whole periods where a Derived Metric is counted by a longer period than its inputs (spec 0108). */
export function widenedWindow(metrics: readonly Metric[], window: { from?: string | null; to?: string | null }, yearStart: YearStart): { from?: string | null; to?: string | null } {
  const longest = metrics.filter((m) => m.formula && !m.total && formulaInputs(m.formula).some((s) => metrics.find((x) => x.slug === s && isLonger(m.period, x.period)))).map((m) => m.period).sort((a, b) => (isLonger(a, b) ? -1 : 1))[0];
  if (!longest || (!window.from && !window.to)) return window;
  return {
    from: window.from ? shiftPeriod(periodStart(window.from, longest, yearStart), "week", -1) : window.from,
    to: window.to ? shiftPeriod(periodEnd(periodStart(window.to, longest, yearStart), longest), "week", 1) : window.to,
  };
}
