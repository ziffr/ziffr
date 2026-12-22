// When each period's recorded value of a Metric last changed, for the `values` file of an Export Run (GLOSSARY: Export Run;
// spec 0132, ticket #3516). Times only, no values; the caller has decided that the Metrics may be given out.
import { db } from "./db";
import { allRows, mustRead } from "./workspace-data";

/** For each Metric, the latest time a value of each period was recorded. */
export async function lastChanged(ws: string, metricIds: number[]): Promise<Record<number, Record<string, string>>> {
  const out: Record<number, Record<string, string>> = {};
  for (let at = 0; at < metricIds.length; at += 100) {
    const some = metricIds.slice(at, at + 100);
    const rows = await allRows<{ metric_id: number; period_start: string; created_at: string }>((from, to) =>
      mustRead(db().from("observations").select("metric_id, period_start, created_at").eq("workspace_id", ws).in("metric_id", some).order("id").range(from, to), "The values could not be read."));
    for (const r of rows) {
      const periods = (out[r.metric_id] ??= {});
      if (!periods[r.period_start] || r.created_at > periods[r.period_start]) periods[r.period_start] = r.created_at;
    }
  }
  return out;
}
