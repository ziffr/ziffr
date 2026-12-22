// When each period's recorded value of a Metric last changed, for the `values` file of an Export Run (GLOSSARY: Export Run;
// spec 0132, ticket #3516). Times only, no values; the caller has decided that the Metrics may be given out.
import { db } from "./db";

/** For each Metric, the latest time a value of each period was recorded. The database answers one row per period. */
export async function lastChanged(ws: string, metricIds: number[]): Promise<Record<number, Record<string, string>>> {
  const out: Record<number, Record<string, string>> = {};
  for (let at = 0; at < metricIds.length; at += 100) {
    const { data, error } = await db().rpc("export_last_changed", { p_workspace: ws, p_metric_ids: metricIds.slice(at, at + 100) });
    if (error) throw new Error("The values could not be read.");
    for (const [metric, period, time] of (data ?? []) as [number, string, string][]) (out[metric] ??= {})[period] = time;
  }
  return out;
}
