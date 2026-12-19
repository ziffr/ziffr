// What changed, the read for a person (GLOSSARY: What changed, Rating; spec 0124 section 4). It starts from the Ratings the actor sees (seenRatings, the same
// rule as the Goals overview) and from nothing else, so a hidden Rating leaves no name, Step, count or "and 1 more". Only the last two answers of each Rating are
// read, Not applicable included (the series leave it out, so a change to or from it would otherwise be missed). The note of a Goal that moved is the first
// sentence of its latest Value Note read through `liveGoalNotes`, which keeps the note's own visibility: a note the person may not see is not returned.
import { Forbidden, type Actor } from "./actor";
import { MANY_RATINGS_MAX } from "./rating-widget-kinds";
import { seenRatings } from "./goals-overview";
import { latestPeriods, rollUpChanges, type Answers, type GoalsChangesFacts } from "./goals-changes-rollup";
import type { WidgetSettings } from "./types";

/** What changed for this actor: `ratingSource: "all"` reads every Rating they may see when it is called; otherwise `metricIds` are the Ratings chosen, and any the
 * actor may not see is dropped as if it did not exist. Ids come from a browser: whole numbers, at most MANY_RATINGS_MAX. */
export async function goalsChanges(actor: Actor, pick: { metricIds?: unknown; ratingSource?: WidgetSettings["ratingSource"] | unknown }): Promise<GoalsChangesFacts> {
  const all = pick.ratingSource === "all";
  const chosen = Array.isArray(pick.metricIds) ? pick.metricIds : [];
  if (chosen.length > MANY_RATINGS_MAX || !chosen.every((id) => Number.isSafeInteger(id) && id > 0)) throw new Forbidden(`Ask for at most ${MANY_RATINGS_MAX} Ratings by id.`);
  const { getMetrics, getRecentObservations } = await import("./workspace-data"); // lazy: keep this file light, as goals-overview.ts does
  const { visibleMetricIds, liveGoalNotes } = await import("./access");
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  const seen = seenRatings(metrics, visible, all ? null : new Set<number>(chosen));
  const bySlug = new Map(seen.map((m) => [m.id, m.slug]));
  // The last two periods of each seen Rating; a period waiting for approval or rejected has no answer here (getRecentObservations).
  const answers: Record<string, { period: string; value: number }[]> = {};
  for (const o of seen.length ? await getRecentObservations(ws, 2, seen.map((m) => m.id)) : []) {
    const slug = bySlug.get(o.metric_id);
    if (slug) (answers[slug] ??= []).push({ period: o.period_start, value: o.value });
  }
  const sorted = answers as Answers;
  const first = rollUpChanges(seen, sorted, {}, MANY_RATINGS_MAX);
  if (!first.rows.length) return first;
  // Notes only for the rows that are drawn, and only as this person may read them.
  const periods = latestPeriods(seen.filter((m) => first.rows.some((r) => r.id === m.id)), sorted);
  const goals = await liveGoalNotes(actor, Object.fromEntries([...periods].map(([id, period]) => [id, { note: null, period }])));
  return rollUpChanges(seen, sorted, Object.fromEntries(Object.entries(goals).map(([id, g]) => [id, g.note])), MANY_RATINGS_MAX);
}
