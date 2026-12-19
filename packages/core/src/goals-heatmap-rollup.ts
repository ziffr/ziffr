// The grid of the Goals heatmap (GLOSSARY: Goals heatmap, Rating, Step, Scale; spec 0124 section 3). Pure, no database and no Actor, so the browser, a View Link and a
// Snapshot draw the same grid. Rows are Ratings, columns are the last periods of ONE cadence, each cell a tone from `stepTone` with the Step written in it; a Rating
// of another cadence is not drawn (a monthly cell stretched over weeks would say something nobody checked in). Not applicable is a grey cell, "no check-in" an empty one.
// Who may see which Rating is decided in goals-heatmap.ts; everything here is typed words drawn as text only.
import { stepTone, type GoalTone } from "./goal-tile";
import { isNotApplicable } from "./rating-reader";
import { presetOfSteps } from "./rating-presets";
import { scaleView, type ScaleView } from "./scale-view";
import { PERIODS, periodLabel, periodStart, shiftPeriod, type YearStart } from "./periods";
import type { Metric, Period, Point } from "./types";

/** How many periods the grid shows. */
export const HEATMAP_PERIODS = 8;

/** One cell: nothing (no check-in), Not applicable, or a Step with its tone and the short text written in it. */
export type HeatCell = null | { na: true } | { na?: false; tone: GoalTone; text: string; words: string };

/** One Goal's row: what the widget draws and nothing more (the slug opens the Metric's page). */
export type HeatRow = { id: number; slug: string; name: string; scale: string; cells: HeatCell[] };

/** The grid the widget draws. */
export type GoalsHeatmapFacts = {
  /** The cadence of every column and row. */
  period: Period;
  /** The columns, oldest first, each with its short label. */
  columns: { start: string; label: string }[];
  rows: HeatRow[];
  /** Goals the viewer sees that check in at another cadence and so are not drawn (only those the viewer sees). */
  other: number;
  /** Goals of this cadence the viewer sees beyond the cap, not drawn. */
  more: number;
};

/** What the grid needs of a Rating. */
export type HeatRating = Pick<Metric, "id" | "slug" | "name" | "polarity" | "period"> & { scale?: unknown };

/** The Scale in small words: "1 to 5", "Yes/Maybe/No", or the two end words. */
export function scaleWords(view: ScaleView): string {
  const s = view.steps;
  if (!s.length) return "";
  const numbered = s.every((x) => x.label === String(x.value));
  if (numbered) return `${s[0].label} to ${s.at(-1)!.label}`;
  if (s.length <= 3) return [...s].sort((a, b) => a.value - b.value).map((x) => x.label).join("/");
  return `${view.ends.worst} to ${view.ends.best}`;
}

/** The short text written in a cell: the Step's number, or its first letter on a Yes/Maybe/No Scale (so colour is never the only signal). */
function cellText(scale: unknown, label: string, value: number): string {
  const steps = (Array.isArray(scale) ? scale : []) as { label: string; value: number | null }[];
  const preset = presetOfSteps(steps.filter((s) => s.value !== null));
  return preset === "yes-maybe-no" || preset === "yes-no" ? label.slice(0, 1).toUpperCase() : String(value);
}

/** The cadence most of these Ratings use (ties go to the shorter), the one a heatmap without a choice draws. */
export function commonPeriod(ratings: readonly Pick<Metric, "period">[]): Period {
  const n = new Map<Period, number>();
  for (const r of ratings) n.set(r.period, (n.get(r.period) ?? 0) + 1);
  return [...PERIODS].sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0) || PERIODS.indexOf(a) - PERIODS.indexOf(b))[0];
}

/** The grid of these Ratings from their series (Not applicable is left out of series, so `na` names, per slug, the periods answered so). `chosen` is the cadence
 * the setting names; absent, the commonest one. At most `cap` Goals of that cadence are drawn, by name; the others are counted in `more`. Pure. */
export function heatmapFacts(
  ratings: readonly HeatRating[],
  series: Readonly<Record<string, readonly Pick<Point, "period" | "value">[]>>,
  na: Readonly<Record<string, readonly string[]>>,
  opts: { chosen?: Period | null; yearStart: YearStart; today: string; cap?: number; more?: number },
): GoalsHeatmapFacts {
  const period: Period = opts.chosen && PERIODS.includes(opts.chosen) ? opts.chosen : commonPeriod(ratings);
  const same = ratings.filter((r) => r.period === period);
  const sorted = [...same].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id);
  const cap = opts.cap ?? Number.POSITIVE_INFINITY;
  const drawn = sorted.slice(0, cap);
  // The last column is the newest period any drawn Goal has an answer in; with none, the period of today.
  let latest = periodStart(opts.today, period, opts.yearStart);
  const answered = drawn.flatMap((r) => [...(series[r.slug] ?? []).map((p) => p.period), ...(na[r.slug] ?? [])]).filter((p) => p <= latest);
  if (answered.length) latest = answered.reduce((a, b) => (a > b ? a : b));
  const starts = Array.from({ length: HEATMAP_PERIODS }, (_, i) => shiftPeriod(latest, period, i - (HEATMAP_PERIODS - 1)));
  const rows = drawn.map((m): HeatRow => {
    const view = scaleView(m.scale, m.polarity);
    const byStart = new Map((series[m.slug] ?? []).filter((p) => !isNotApplicable(p.value)).map((p) => [p.period, p.value]));
    const naStarts = new Set(na[m.slug] ?? []);
    const cells = starts.map((s): HeatCell => {
      if (naStarts.has(s)) return { na: true };
      const value = byStart.get(s);
      const step = value === undefined ? undefined : view.steps.find((x) => x.value === value);
      // A number the Scale does not have is no Step: an empty cell, never a guessed tone.
      if (value === undefined || !step) return null;
      return { tone: stepTone(m.scale, value, m.polarity), text: cellText(m.scale, step.label, value), words: step.label };
    });
    return { id: m.id, slug: m.slug, name: m.name, scale: scaleWords(view), cells };
  });
  return {
    period,
    columns: starts.map((start) => ({ start, label: periodLabel(start, period, opts.yearStart, true) })),
    rows,
    other: ratings.length - same.length,
    more: (opts.more ?? 0) + (sorted.length - drawn.length),
  };
}
