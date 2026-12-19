// Variance table, the pure rules (GLOSSARY: Variance table, Target, Polarity; spec 0126): for one Metric and one finished period, the Actual, the Target in effect for that period, the
// variance (how far the Actual is from the Target, in the Metric's own unit), and the Actual of the period before. No database and no Actor: it works only on the final values and Targets the
// caller already holds for this viewer (a live page, a Snapshot or a frozen View Link hand over their own), so a viewer never gets a figure they could not work out. Nothing is estimated:
// every number is a stored value, a stored Target, or their plain difference. A missing value is never 0: it has no variance and says so.
import { targetFor, targetGap } from "./compare";
import { difference } from "./exact";
import { periodStart, shiftPeriod, type Span, type YearStart } from "./periods";
import type { Metric, Point } from "./types";

/** The columns a Variance table may add to its Actual (Actual is always there). */
export const VARIANCE_COLUMNS = ["target", "variance", "previous"] as const;
/** One column the widget can show. */
export type VarianceColumn = (typeof VARIANCE_COLUMNS)[number];
/** Most Metrics one Variance table draws. */
export const VARIANCE_MAX = 25;
/** How many finished periods back the selector reaches (0 is the latest finished one). */
export const VARIANCE_BACK_MAX = 11;

/** Whether a stored "periods back" is one the selector offers. */
export const isVarianceBack = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= VARIANCE_BACK_MAX;
/** Whether a stored list of columns is a set of the known ones, each once. */
export const isVarianceColumns = (v: unknown): v is VarianceColumn[] => Array.isArray(v) && v.length <= VARIANCE_COLUMNS.length && new Set(v).size === v.length && v.every((c) => (VARIANCE_COLUMNS as readonly unknown[]).includes(c));

/** How the Actual stands against its Target, by the Metric's Polarity: ahead of it, on it, behind it, or nothing to say (no Target, or no value). */
export type Standing = "better" | "on" | "worse" | "none";

/** One row of the table. `gap` is Actual minus Target (positive above); for a Target Range it is the distance to the nearest bound and `range` is set so the row says so. */
export type VarianceRow = {
  period: string;
  actual: number | null;
  target: { min: number | null; max: number | null } | null;
  range: boolean;
  gap: number | null;
  standing: Standing;
  previous: number | null;
  /** Actual minus the Actual of the period before; null where either is missing. */
  change: number | null;
  /** Whether that change is good for the Polarity: null for a range Metric (neither way is better) or no change. */
  changeGood: boolean | null;
};

/** The finished period a row is about: the latest one before the period under way, or `back` periods before that. */
export function variancePeriod(span: Span, today: string, yearStart: YearStart, back: number): string {
  return shiftPeriod(periodStart(today, span, yearStart), span, -(1 + back));
}

/** The row of one Metric from its FINAL values (the caller leaves out values awaiting Approval); a period under way is never read. */
export function varianceRow(m: Metric, finished: readonly Point[], targets: readonly Point[] | undefined, ctx: { today: string; yearStart: YearStart; back: number }): VarianceRow {
  const span = m.period as Span;
  const running = periodStart(ctx.today, span, ctx.yearStart);
  const byPeriod = new Map(finished.filter((p) => p.period < running && Number.isFinite(p.value)).map((p) => [p.period, p.value]));
  const period = variancePeriod(span, ctx.today, ctx.yearStart, ctx.back);
  const actual = byPeriod.get(period) ?? null;
  const previous = byPeriod.get(shiftPeriod(period, span, -1)) ?? null;
  const t = targetFor(m, period, targets);
  const has = t.min !== null || t.max !== null;
  const gap = actual !== null && has ? targetGap(m, actual, t) : null;
  const standing: Standing = gap === null ? "none" : gap === 0 ? "on" : m.polarity === "higher" ? (gap > 0 ? "better" : "worse") : m.polarity === "lower" ? (gap < 0 ? "better" : "worse") : "worse";
  const change = actual !== null && previous !== null ? difference(actual, previous) : null;
  const changeGood = change === null || change === 0 || m.polarity === "target" ? null : m.polarity === "lower" ? change < 0 : change > 0;
  return { period, actual, target: has ? { min: t.min, max: t.max } : null, range: has && m.polarity === "target" && !t.fromSeries, gap, standing, previous, change, changeGood };
}
