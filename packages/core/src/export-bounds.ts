// What bounds the work of an Export Run (GLOSSARY: Export Run; spec 0132, ticket #3516) before and while its files are built:
// values are counted by the database before one is read, and the bytes are added up as they are made. Over a bound the run
// fails; nothing is cut short.
import { db } from "./db";
import { EXPORT_VALUE_ROWS } from "./metric-values-export";
import { getMetrics, withInputs } from "./workspace-data";

/** A run that would hold more than it may. `bytes`: over the size limit, else over the number of Metrics or values. */
export class TooMuch extends Error {
  /** @param bytes whether it was the size limit */
  constructor(readonly bytes: boolean) {
    super("Too much for one run.");
    this.name = "TooMuch";
  }
}

const CHUNK = 100;

/** How many recorded values or Breakdown rows these Metrics hold (of `periods` only, if given), counted by the database. */
export async function count(table: "observations" | "breakdown_rows", ids: number[], periods?: string[]): Promise<number> {
  // A Breakdown row knows its value, not its Metric.
  const [columns, metric, period] = table === "observations" ? ["id", "metric_id", "period_start"] : ["id, observations!inner(metric_id)", "observations.metric_id", "observations.period_start"];
  let sum = 0;
  for (let at = 0; at < ids.length; at += CHUNK) {
    const query = db().from(table).select(columns, { count: "exact", head: true }).in(metric, ids.slice(at, at + CHUNK));
    const { count: n, error } = await (periods ? query.in(period, periods) : query);
    if (error || n === null) throw new Error("The values could not be counted.");
    sum += n;
  }
  return sum;
}

/** The Offered ids with what their values are worked out from in their source Workspaces. */
async function withSources(ids: number[]): Promise<number[]> {
  const out = new Set(ids);
  const calculated: { id: number; workspace_id: string }[] = [];
  for (let at = 0; at < ids.length; at += CHUNK) {
    const { data, error } = await db().from("metrics").select("id, workspace_id").in("id", ids.slice(at, at + CHUNK)).not("formula", "is", null);
    if (error) throw new Error("The values could not be counted.");
    calculated.push(...((data ?? []) as { id: number; workspace_id: string }[]));
  }
  for (const ws of new Set(calculated.map((c) => c.workspace_id))) {
    for (const id of withInputs(await getMetrics(ws), calculated.filter((c) => c.workspace_id === ws).map((c) => c.id))) out.add(id);
  }
  return [...out];
}

/** Refuses (TooMuch) a run over more recorded values and Breakdown rows than one may read: the Workspace's own `ids`, inputs
 * included, and the Offered ones. Only counts are read. */
export async function assertFewEnough(ids: number[], offeredIds: number[]): Promise<void> {
  const all = [...new Set([...ids, ...(offeredIds.length ? await withSources(offeredIds) : [])])];
  const values = await count("observations", all);
  if (values > EXPORT_VALUE_ROWS || values + (await count("breakdown_rows", all)) > EXPORT_VALUE_ROWS) throw new TooMuch(false);
}

/** Adds up the bytes of the lines as they are made and stops the run (TooMuch) once they pass `max`. It counts the texts of
 * the cells only, so it is never more than the files will be; the files themselves are measured at the end. */
export function byteMeter(max: number): (lines: readonly object[]) => void {
  let total = 0;
  return (lines) => {
    for (const line of lines) for (const v of Object.values(line)) total += Buffer.byteLength(String(v ?? ""), "utf8");
    if (total > max) throw new TooMuch(true);
  };
}
