/**
 * What the holder of a personal link may be shown of a Hierarchy cell (GLOSSARY: Hierarchy cell, Item Access; spec 0131).
 * A Token lets a person send a value, not read one: only the cell's owner and whoever has Item Access see it.
 */
import { visibleMetricIds } from "./access";
import type { Metric } from "./types";

/** Whether a cell's numbers must be kept from this person: the Metric is a cell and they do not see it. Who sent what
 * stands there says nothing (an added total holds others' values, the rule may have changed, another value may arrive
 * meanwhile), so having sent it opens nothing. Fails closed: unsure is hidden. */
export async function cellValueHidden(ws: string, metric: Metric, personId: string | null | undefined): Promise<boolean> {
  if (!metric.hierarchy_item_id) return false;
  if (!personId) return true;
  try {
    return !(await visibleMetricIds(ws, personId, [{ ...metric, workspace_id: ws } as Metric])).has(metric.id);
  } catch {
    return true;
  }
}
