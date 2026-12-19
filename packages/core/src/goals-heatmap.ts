// Goals heatmap, the read for a person (GLOSSARY: Goals heatmap, Rating, Step; spec 0124 section 3). Like the Goals overview it starts from the Metrics the actor sees
// (seenRatings over visibleMetricIds) and from nothing else, so a Rating they may not see is in no row, no cell, no "other cadence" count and no "and N more": the
// result is the same as if it did not exist. Only the facts the grid draws go back: names, Scale words, a tone and a short text per cell. The grid itself is pure
// (goals-heatmap-rollup.ts). The series leave Not applicable (-1) out on purpose, so the recent answers are read apart, for the Ratings the person sees only.
import { Forbidden, type Actor } from "./actor";
import { yearStartOf } from "./fiscal-year";
import { workspaceToday } from "./workspace-clock";
import { seenRatings } from "./goals-overview";
import { HEATMAP_PERIODS, heatmapFacts, type GoalsHeatmapFacts } from "./goals-heatmap-rollup";
import { PERIODS } from "./periods";
import { MANY_RATINGS_MAX } from "./rating-widget-kinds";
import type { Period, WidgetSettings } from "./types";

/** The heatmap for this actor: `ratingSource: "all"` reads every Rating they may see when it is called; otherwise `metricIds` are the Ratings chosen, and any the
 * actor may not see is dropped as if it did not exist. `period` is the one cadence drawn (absent: the commonest among the Ratings in view). Input comes from a
 * browser: whole numbers, at most MANY_RATINGS_MAX, and a known cadence word. */
export async function goalsHeatmap(actor: Actor, pick: { metricIds?: unknown; ratingSource?: WidgetSettings["ratingSource"] | unknown; period?: unknown }): Promise<GoalsHeatmapFacts> {
  const all = pick.ratingSource === "all";
  const chosen = Array.isArray(pick.metricIds) ? pick.metricIds : [];
  if (chosen.length > MANY_RATINGS_MAX || !chosen.every((id) => Number.isSafeInteger(id) && id > 0)) throw new Forbidden(`Ask for at most ${MANY_RATINGS_MAX} Ratings by id.`);
  if (pick.period != null && !(PERIODS as readonly unknown[]).includes(pick.period)) throw new Forbidden("That is not a period.");
  const { getMetrics, getRecentObservations } = await import("./workspace-data"); // lazy, as goals-overview.ts: keeps this file light for a browser's import of the pure part
  const { visibleMetricIds, seriesFor } = await import("./access");
  const { isNotApplicable } = await import("./rating-reader");
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  const seen = seenRatings(metrics, visible, all ? null : new Set<number>(chosen));
  const { series } = await seriesFor(ws, metrics, visible, seen.map((m) => m.id));
  // Only Ratings of `seen` are read; a period waiting for approval or rejected has no answer here either.
  const bySlug = new Map(seen.map((m) => [m.id, m.slug]));
  const na: Record<string, string[]> = {};
  for (const o of seen.length ? await getRecentObservations(ws, HEATMAP_PERIODS, seen.map((m) => m.id)) : []) {
    const slug = bySlug.get(o.metric_id);
    if (slug && isNotApplicable(o.value)) (na[slug] ??= []).push(o.period_start);
  }
  return heatmapFacts(seen, series, na, { chosen: (pick.period as Period | null | undefined) ?? null, yearStart: await yearStartOf(ws), today: await workspaceToday(ws), cap: MANY_RATINGS_MAX });
}
