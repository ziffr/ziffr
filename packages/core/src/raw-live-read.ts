// Reading the live Raw Records of one period, all of them (GLOSSARY: Raw Record, Period Figure; spec 0110 ticket 10).
import { db } from "./db";

/** How many rows one request asks for; the API may answer fewer (its row limit). */
const PAGE = 1000;

/** Every live Raw Record of a period, oldest first, with the columns named (`id` must be one). Read in pages: one answer is capped by the
 * API's row limit (1,000 on a self-hosted Installation), a period that holds a Feed's set is never folded and can hold far more, and a part
 * of a period must never pass for all of it. Each page starts after the last id (not at an offset): an Undo between two pages then cannot
 * make a row slip through. A short period is one request. Sealed values come back sealed: the caller opens them and decides who may be told what. */
export async function liveRawRows(workspaceId: string, metricId: number, period: string, columns: string): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let after = 0; ; after = Number(rows[rows.length - 1].id)) {
    // `count` says how many rows are left from here on, so the last page is known without one more, empty request.
    const { data, count, error } = await db().from("raw_records").select(columns, { count: "exact" }).eq("workspace_id", workspaceId).eq("metric_id", metricId).eq("period_start", period).eq("state", "live").gt("id", after).order("id").limit(PAGE);
    if (error) throw new Error("The period's readings could not be read. Try again in a moment.");
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    rows.push(...page);
    if (!page.length || (count !== null && page.length >= count)) return rows;
  }
}
