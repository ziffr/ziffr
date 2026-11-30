/**
 * What an Undo (GLOSSARY: Undo) asks of a Workflow: whether one happened while a value was judged, and which periods
 * still wait to be judged again. Internal to the core: its callers have the Workspace and the Metric in hand.
 */
import { db } from "./db";

/** How many values of a period have been undone. An undone recording is never removed, so the count only grows. */
export async function undosOf(metricId: number, period: string): Promise<number> {
  const { count, error } = await db().from("value_recordings").select("id", { count: "exact", head: true }).eq("metric_id", metricId).eq("period_start", period).not("undone_at", "is", null);
  if (error || count === null) throw new Error("The undone values could not be counted.", { cause: error });
  return count;
}

/** Longer than the second look an Undo takes by itself, so a run does not take it a second time beside it. */
const SETTLES_MS = 5 * 60_000;

/**
 * The periods among these Metrics that an Undo held as not approved and that were never judged again: held without a
 * note (a value sent back has one), their latest recording undone, and what was there before not already settled. A
 * running total is none of them: a run takes it onward after its Due Date, once.
 */
export async function periodsToJudgeAgain(ws: string, metricIds: number[], now: Date = new Date()): Promise<{ metricId: number; period: string }[]> {
  if (!metricIds.length) return [];
  const { data: held, error } = await db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).in("metric_id", metricIds)
    .eq("state", "submitted").eq("so_far", false).is("note", null).lt("updated_at", new Date(now.getTime() - SETTLES_MS).toISOString());
  if (error) throw new Error("The held periods could not be read.", { cause: error });
  const found: { metricId: number; period: string }[] = [];
  for (const row of held ?? []) {
    const metricId = Number(row.metric_id);
    const period = String(row.period_start);
    const { data, error: failed } = await db().from("value_recordings").select("undone_at, previous_state, previous_state_trusted")
      .eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).order("id", { ascending: false }).limit(1);
    if (failed) throw new Error("The undone values could not be read.", { cause: failed });
    const last = data?.[0];
    const settled = Boolean(last?.previous_state_trusted) && (last?.previous_state === "published" || last?.previous_state === "submitted");
    if (last?.undone_at && !settled) found.push({ metricId, period });
  }
  return found;
}
