/**
 * What the holder of a personal link may be shown of a Hierarchy cell (GLOSSARY: Hierarchy cell, Item Access; spec 0131).
 * A Token lets a person send a value, not read one: only the cell's owner and whoever has Item Access see it.
 */
import { visibleMetricIds } from "./access";
import { db } from "./db";
import type { Metric } from "./types";

/** Whether the number standing in this period must be kept from this person: the Metric is a cell, they do not see it,
 * and they did not send all of it (an added total holds what others sent). Fails closed: unsure is hidden. */
export async function cellValueHidden(ws: string, metric: Metric, personId: string | null | undefined, period: string): Promise<boolean> {
  if (!metric.hierarchy_item_id) return false;
  if (!personId) return true;
  const { data, error } = await db().from("observations").select("submitter_id, entered_by").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period);
  if (error) return true;
  if ((data ?? []).every((o) => (o.entered_by ?? o.submitter_id) === personId)) return false;
  try {
    return !(await visibleMetricIds(ws, personId, [{ ...metric, workspace_id: ws } as Metric])).has(metric.id);
  } catch {
    return true;
  }
}
