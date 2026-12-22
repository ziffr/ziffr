// Hierarchy cells (GLOSSARY: Hierarchy cell, Metric; spec 0131): a Metric marked as a cell is left out of ordinary
// reads (getOrdinaryMetrics) and comes only when asked for. The mark is a display and load setting, never a permission.
import { Forbidden, Refused, type Actor } from "./actor";
import { visibleMetricIds } from "./access";
import { db } from "./db";
import { ServerFault } from "./server-fault";
import { getMetrics } from "./workspace-data";

/** Marks Metrics as Hierarchy cells, or takes the mark off: an Owner or Admin, for Metrics they see. Ids are checked
 * whole, so one that is not theirs changes nothing. */
export async function setMetricCells(actor: Actor, metricIds: readonly number[], cell: boolean): Promise<void> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden();
  if (!Array.isArray(metricIds) || !metricIds.every((id) => Number.isSafeInteger(id) && id > 0)) throw new Refused("Name the Metrics by their ids.");
  const ids = [...new Set(metricIds)];
  const ws = actor.workspaceId;
  const seen = await visibleMetricIds(ws, actor.personId, await getMetrics(ws));
  if (!ids.every((id) => seen.has(id))) throw new Forbidden();
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await db().from("metrics").update({ hierarchy_cell: cell === true }).eq("workspace_id", ws).in("id", ids.slice(i, i + 200));
    if (error) throw new ServerFault("It could not be saved.");
  }
}
