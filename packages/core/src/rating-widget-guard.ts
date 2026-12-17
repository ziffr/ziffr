// Rating (GLOSSARY: Rating, Widget; spec 0122, slice 2): until the Goal tile exists (slice 3) a Rating is placed in no Widget,
// because every View would draw its Steps as raw numbers on an axis. ONE check, called by every writer of a link from a widget (or a
// slide, a template fill) to a Metric: the Dashboard, the Deck and the template writers, the API and MCP (which reach the same
// functions), an import and a restore. It looks at the Workspace's own Metrics by id, so an Offered Metric (never a Rating) passes.
// Only the ids of Metrics in this Workspace are read; nothing of a Metric goes back but the plain words.
import { widgetMetricIds } from "./widget-metrics";
import { Refused } from "./actor";
import { db } from "./db";

/** What a person is told when a Rating is put into a widget, a slide or a template. */
export const RATING_NOT_ON_A_WIDGET = "A Rating shows on its own page; a Dashboard tile for Ratings is coming.";

/** Which of these Metric ids are Ratings of this Workspace. Fails closed: when the database does not answer, the write is not made. */
export async function ratingIdsAmong(workspaceId: string, ids: readonly number[]): Promise<number[]> {
  const list = [...new Set(ids.filter((n) => Number.isSafeInteger(n) && n > 0))];
  if (!list.length) return [];
  const { data, error } = await db().from("metrics").select("id").eq("workspace_id", workspaceId).eq("kind", "rating").in("id", list);
  if (error) throw new Error("The Metrics could not be read.");
  return (data ?? []).map((r) => Number(r.id));
}

/** Refuses, in plain words, an id list that holds a Rating. `already` are the ids a widget draws now: a Rating placed before this
 * rule stays and may be kept, retitled or moved, but no other is added. Call it after the permission and sight checks. */
export async function assertNoRatingOnWidget(workspaceId: string, ids: readonly number[], already: readonly number[] = []): Promise<void> {
  const had = new Set(already);
  const fresh = ids.filter((n) => !had.has(n));
  if ((await ratingIdsAmong(workspaceId, fresh)).length) throw new Refused(RATING_NOT_ON_A_WIDGET);
}

/** Checks a widget being changed: the Metrics and settings it will hold, against those it holds now (a Rating already drawn may stay). Nothing changes when neither is set. */
export async function assertNoRatingAdded(workspaceId: string, cur: { metric_ids?: number[] | null; settings?: unknown }, next: { metricIds?: number[]; settings?: unknown }): Promise<void> {
  if (!next.metricIds && !next.settings) return;
  await assertNoRatingOnWidget(workspaceId, widgetMetricIds(next.metricIds ?? cur.metric_ids ?? [], (next.settings ?? cur.settings) as never), widgetMetricIds(cur.metric_ids ?? [], cur.settings as never));
}
