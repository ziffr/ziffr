// Which Metrics a chooser offers for a widget that draws a Breakdown (GLOSSARY: Breakdown, Metric, Widget Template): ranked bars,
// part of the whole, Pareto and the like. Takes the Actor first and answers only for Metrics this person sees: a hidden
// Metric is neither listed nor does its answer say whether it has a Breakdown. Names nothing and sends no value, only ids.
import { visibleMetricIds } from "./access";
import type { Actor } from "./actor";
import { db } from "./db";
import { inUse } from "./metric-row";
import { getMetrics } from "./workspace-data";

/** The ids of the Metrics in use that this person sees and that have at least one value with Breakdown rows. One query for the whole list. */
export async function metricIdsWithBreakdown(actor: Actor): Promise<number[]> {
  const all = await getMetrics(actor.workspaceId);
  const visible = await visibleMetricIds(actor.workspaceId, actor.personId, all);
  const ids = inUse(all).filter((m) => visible.has(m.id) && !m.formula).map((m) => m.id);
  if (!ids.length) return [];
  const { data, error } = await db().rpc("metrics_with_breakdown", { p_workspace: actor.workspaceId, p_metric_ids: ids });
  if (error) {
    // The database's words stay in the server log; a person gets a sentence of Ziffr's own.
    console.error("Metrics with a Breakdown could not be read:", error.message);
    throw new Error("The Metrics with a breakdown could not be read. Try again in a moment.");
  }
  return ((data ?? []) as number[]).filter((id) => ids.includes(id));
}
