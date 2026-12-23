// Hierarchy cells (GLOSSARY: Hierarchy cell, Metric; spec 0131): a Metric marked as a cell is left out of ordinary
// reads (getOrdinaryMetrics) and comes only when asked for. The mark is a display and load setting, never a permission.
import { Forbidden, Refused, type Actor } from "./actor";
import { visibleMetricIds } from "./access";
import { audit } from "./audit-log";
import { db } from "./db";
import { refuseSeededOne } from "./demo-visitor-metrics";
import { openRows } from "./sealed-columns";
import { ServerFault } from "./server-fault";
import { getMetrics } from "./workspace-data";

/** The most Metrics one call marks: each is checked and written to the Audit Log. */
export const CELLS_PER_CALL = 200;

/** Marks Metrics as Hierarchy cells, or takes the mark off: the Metric Owner (never a Guest) or a Workspace Owner, for
 * Metrics they see, as for hiding a Metric. Every id is checked before the first write, so one that is not theirs
 * changes nothing. */
export async function setMetricCells(actor: Actor, metricIds: readonly number[], cell: boolean): Promise<void> {
  if (actor.key || actor.role === "guest" || typeof cell !== "boolean") throw new Forbidden();
  if (!Array.isArray(metricIds) || !metricIds.every((id) => Number.isSafeInteger(id) && id > 0)) throw new Refused("Name the Metrics by their ids.");
  const ids = [...new Set(metricIds)];
  if (ids.length > CELLS_PER_CALL) throw new Refused(`Name at most ${CELLS_PER_CALL} Metrics at once.`);
  const ws = actor.workspaceId;
  const seen = await visibleMetricIds(ws, actor.personId, await getMetrics(ws));
  if (!ids.every((id) => seen.has(id))) throw new Forbidden();
  const { data, error: unread } = await db().from("metrics").select("id, name, owner_id, hierarchy_cell, hierarchy_item_id").eq("workspace_id", ws).in("id", ids);
  if (unread) throw new ServerFault("It could not be saved.");
  if (actor.role !== "owner" && !(data ?? []).every((m) => m.owner_id === actor.personId)) throw new Forbidden("Only the Metric's owner and the Workspace Owners change this.");
  for (const id of ids) await refuseSeededOne(actor, "metrics", id);
  if (!cell && (data ?? []).some((m) => m.hierarchy_item_id)) throw new Refused("A number of a Hierarchy stays a cell of it.");
  // Only those that still have the other value are written, so each change is recorded once.
  const changing = (await openRows("metrics", ws, data ?? [])).filter((m) => Boolean(m.hierarchy_cell) !== cell);
  if (!changing.length) return;
  const { data: changed, error } = await db().from("metrics").update({ hierarchy_cell: cell }).eq("workspace_id", ws).eq("hierarchy_cell", !cell).in("id", changing.map((m) => m.id)).select("id");
  if (error) throw new ServerFault("It could not be saved.");
  const done = new Set((changed ?? []).map((m) => m.id));
  for (const m of changing) if (done.has(m.id)) await audit(actor, { kind: cell ? "metric.cell_marked" : "metric.cell_unmarked", object: { type: "metric", id: m.id, name: m.name } });
}
