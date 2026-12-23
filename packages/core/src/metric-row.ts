// Metric rows as the database returns them (GLOSSARY: Metric, Archived Metric): numeric columns arrive as strings.
// Pure, so browser code uses it too.
import { ASK_NOTE_DEFAULT, isAskNote } from "./ask-note";
import { isAttainmentMethod } from "./attainment-method";
import { listable } from "./hidden-filter";
import type { Metric } from "./types";

/** A Metric with its target bounds as numbers (or null), and its Attainment method one of the two or null. */
export function normalizeMetric(m: Metric): Metric {
  // A Retention and the confirmation waiting to start are not part of the Metric that browsers, View Links and Snapshots
  // are given: they say who confirmed what and when. The Metric page reads them through `retentionFor`.
  const rest: Metric = { ...m };
  // A lineage id is never shown (spec 0136).
  delete (rest as Record<string, unknown>).lineage_id;
  delete rest.retention;
  delete rest.retention_pending;
  // The cap holds the confirmation's id and counts; it is the job's alone.
  delete (rest as Record<string, unknown>).retention_cap;
  delete rest.inputs_checked;
  // Which Offers a calculation rests on is the core's alone: browsers, links and Snapshots are given only whether it uses offered inputs.
  delete rest.offered_inputs;
  // That a calculation has stopped is read on its own (calculated-stop.ts) by those who may see the Metric, not carried to links and Snapshots.
  for (const column of ["calculation_stopped_at", "calculation_stop_told_at", "calculation_stopped_why"]) delete (rest as Record<string, unknown>)[column];
  // Other Names are read on their own (submitted-names.ts), by those who may see the Metric: never on a View Link or in a
  // Snapshot, which are made of what this returns.
  delete rest.other_names;
  // A Total's columns, among them who opened it: what is sent on is `total` (getMetrics).
  for (const column of ["total_targets", "total_opened_at", "total_opened_by"]) delete (rest as Record<string, unknown>)[column];
  return {
    ...rest, target_min: m.target_min === null ? null : Number(m.target_min), target_max: m.target_max === null ? null : Number(m.target_max),
    ...(m.allowed_min === undefined ? {} : { allowed_min: m.allowed_min === null ? null : Number(m.allowed_min) }), ...(m.allowed_max === undefined ? {} : { allowed_max: m.allowed_max === null ? null : Number(m.allowed_max) }),
    attainment_method: isAttainmentMethod(m.attainment_method) ? m.attainment_method : null,
    ...(m.ask_note === undefined ? {} : { ask_note: isAskNote(m.ask_note) ? m.ask_note : ASK_NOTE_DEFAULT }),
  };
}

/** Whether a Metric is archived (GLOSSARY: Archived Metric). */
export const isArchived = (m: { archived_at?: string | null }): boolean => Boolean(m.archived_at);

/** The Metrics in use, without the archived ones: what the Pool, pickers and lists offer. */
export function inUse<T extends { archived_at?: string | null }>(metrics: readonly T[]): T[] {
  return metrics.filter((m) => !isArchived(m));
}

/** The Ratings a person is offered for a widget of Ratings (the Goal tile, the Goals widgets): in use, not hidden from lists, and only Ratings. The
 * counterpart of `pickable`, so one rule says which Metrics each kind of widget may be filled with. */
export function pickableRatings<T extends { archived_at?: string | null; hidden_from_lists?: boolean | null; kind?: string }>(metrics: readonly T[]): T[] {
  return listable(inUse(metrics)).filter((m) => m.kind === "rating");
}

/** The Metrics a person is offered to choose from (the Pool, pickers of widgets, decks and analyses): in use, not hidden from lists
 * (GLOSSARY: Hidden Metric) and not a Rating. A display setting only: it takes nothing from what the person may see. */
export function pickable<T extends { archived_at?: string | null; hidden_from_lists?: boolean | null; kind?: string }>(metrics: readonly T[]): T[] {
  // A Rating is offered in no widget or deck picker until the Goal tile exists (rating-widget-guard.ts); the core refuses it anyway.
  return listable(inUse(metrics)).filter((m) => m.kind !== "rating");
}

/** The Metrics a person is offered for a widget that draws a Breakdown: what `pickable` offers, and only those among `withBreakdown` (the ids
 * `metricIdsWithBreakdown` gave). Null `withBreakdown` (not known yet) offers nothing, never every Metric. */
export function pickableWithBreakdown<T extends { id: number; archived_at?: string | null; hidden_from_lists?: boolean | null; kind?: string }>(metrics: readonly T[], withBreakdown: ReadonlySet<number> | readonly number[] | null): T[] {
  if (!withBreakdown) return [];
  const has = new Set(withBreakdown);
  return pickable(metrics).filter((m) => has.has(m.id));
}
