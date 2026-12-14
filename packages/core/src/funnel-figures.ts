// The figures of a Funnel (GLOSSARY: Funnel; spec 0117, chart 5): an ordered list of Metrics, one per step, each in one Unit and one
// Period, shown step by step with each step's value for the latest period every step has, its share of the first step and the drop
// to the next. Pure: it reads what it is given and adds no value. The order is the person's (the widget's list); Ziffr never
// guesses it. VISIBILITY: a step is `null` where the viewer may not see its Metric; that step is left out and carries NO name, NO
// value and NO id (only its place in the list), and no drop is worked out to or from it. The caller (the widget body) makes the
// step `null` from the Metrics the core gave the viewer, so a Metric the viewer may not see never reaches this file at all.
import { latestOfEach } from "./display-periods";
import type { Metric, Point } from "./types";
import { FUNNEL_STEPS } from "./view-design";

/** What a Funnel needs, as the widget's setup lists it and its own note repeats it. */
export const FUNNEL_RESTRICTIONS: readonly string[] = [
  "Steps must use the same unit and period.",
  `From ${FUNNEL_STEPS.min} to ${FUNNEL_STEPS.max} Metrics, each one once, in the order of the funnel.`,
  "Each step needs a value for a period all the steps share.",
];

/** The part of a Metric a step needs. */
export type FunnelMetric = Pick<Metric, "name" | "unit" | "unit_position" | "decimals" | "period">;

/** One step as given: its Metric and values, or `null` for a Metric the viewer may not see. */
export type FunnelStepInput = { metric: FunnelMetric; points: readonly Point[] } | null;

/** One step as drawn. A step the viewer may not see has no name and no value. */
export type FunnelRow = {
  /** Its place in the list, from 0. */
  index: number;
  /** `value`: drawn; `none`: the Metric has no value for the period; `hidden`: not available to the viewer. */
  state: "value" | "none" | "hidden";
  name: string | null;
  value: number | null;
  /** The bar's length from 0 (0 to 1) on a scale that ends at the largest step. */
  fill: number | null;
  /** The step's share of the first step, or `null` when the first step is 0 or has no value. */
  share: number | null;
  /** The drop from the step before: how many were lost and the part of the step before, or `null` where it is not worked out. */
  drop: { lost: number; pct: number | null } | null;
  /** The name of the step before when this one is larger than it (not a funnel: no drop is drawn). */
  largerThan: string | null;
};

/** What the chart draws, or why it draws nothing. */
export type FunnelFigures =
  | { ok: true; period: string; rows: FunnelRow[]; hidden: number; unit: FunnelMetric }
  | { ok: false; why: string[] };

/** Whether a list of Metric ids can be a Funnel's: a list of 2 to 8 whole numbers, none twice. `null` when it can, else the reason in plain words. Run on the server whenever a Funnel widget is saved. */
export function funnelListProblem(ids: unknown): string | null {
  if (!Array.isArray(ids)) return "A funnel needs a list of Metrics.";
  if (ids.length < FUNNEL_STEPS.min || ids.length > FUNNEL_STEPS.max) return `A funnel has ${FUNNEL_STEPS.min} to ${FUNNEL_STEPS.max} steps.`;
  if (!ids.every((x) => typeof x === "number" && Number.isSafeInteger(x) && x > 0)) return "A funnel's steps must be Metrics.";
  if (new Set(ids).size !== ids.length) return "A Metric can be only one step of a funnel.";
  return null;
}

const sameUnit = (a: FunnelMetric, b: FunnelMetric) => (a.unit ?? "") === (b.unit ?? "") && ((a.unit ?? "") === "" || a.unit_position === b.unit_position);

/** The funnel of the steps, in the order given: values for the latest period every step with values has. */
export function funnelFigures(steps: readonly FunnelStepInput[]): FunnelFigures {
  if (steps.length < FUNNEL_STEPS.min || steps.length > FUNNEL_STEPS.max) return { ok: false, why: [`A funnel has ${FUNNEL_STEPS.min} to ${FUNNEL_STEPS.max} steps.`] };
  const seen = steps.flatMap((s) => (s ? [s] : []));
  const hidden = steps.length - seen.length;
  // The names written below are those of Metrics the viewer sees (`seen`): a hidden step is only ever counted.
  if (seen.length < FUNNEL_STEPS.min) return { ok: false, why: [hidden > 0 ? `${hidden === 1 ? "One step is" : `${hidden} steps are`} not available to you, so there is no funnel to draw.` : "A funnel needs at least 2 steps."] };
  const first = seen[0].metric;
  const odd = seen.filter((s) => s.metric.period !== first.period || !sameUnit(s.metric, first));
  if (odd.length > 0) {
    const how = (m: FunnelMetric) => `${m.name} (${m.unit ? `in ${m.unit}` : "no unit"}, by ${m.period})`;
    return { ok: false, why: ["The steps do not share one unit and period, so the drop between them would mean nothing.", `${how(first)} and ${odd.map((s) => how(s.metric)).join(", ")}.`] };
  }
  const names = seen.map((s) => s.metric.name);
  if (new Set(names).size !== names.length) return { ok: false, why: ["Two steps have the same name, so they cannot be told apart. Rename one Metric."] };
  const latest = seen.map((s) => latestOfEach(s.points));
  const negative = seen.find((_, i) => latest[i].some((p) => p.value < 0));
  if (negative) return { ok: false, why: [`${negative.metric.name} has a value below 0; a funnel counts what is left at each step.`] };
  // A step with no value at all stays in the list as "no value yet"; the others are read for the latest period they all have.
  const withValues = latest.filter((l) => l.length > 0);
  if (withValues.length < FUNNEL_STEPS.min) return { ok: false, why: ["Fewer than 2 steps have a value yet."] };
  const common = withValues.map((l) => new Set(l.map((p) => p.period))).reduce((a, b) => new Set([...a].filter((p) => b.has(p))));
  const period = [...common].sort().at(-1);
  if (period === undefined) return { ok: false, why: ["No period has a value for every step yet."] };
  const rows: FunnelRow[] = [];
  let at = -1;
  const values = steps.map((s) => {
    if (!s) return null;
    at += 1;
    return latest[at].find((p) => p.period === period)?.value ?? null;
  });
  const top = Math.max(...values.flatMap((v) => (v === null ? [] : [v])));
  const head = values[0];
  steps.forEach((s, index) => {
    const value = values[index];
    if (!s) { rows.push({ index, state: "hidden", name: null, value: null, fill: null, share: null, drop: null, largerThan: null }); return; }
    if (value === null) { rows.push({ index, state: "none", name: s.metric.name, value: null, fill: null, share: null, drop: null, largerThan: null }); return; }
    const before = index > 0 ? values[index - 1] : null;
    const beforeName = index > 0 ? steps[index - 1]?.metric.name ?? null : null;
    const larger = before !== null && beforeName !== null && value > before;
    rows.push({
      index, state: "value", name: s.metric.name, value,
      fill: top > 0 ? value / top : 0,
      share: head !== null && head > 0 ? value / head : null,
      drop: before !== null && !larger ? { lost: before - value, pct: before > 0 ? (value - before) / before : null } : null,
      largerThan: larger ? beforeName : null,
    });
  });
  return { ok: true, period, rows, hidden, unit: first };
}
