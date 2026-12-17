// What a Workspace Export lists beside each Metric (GLOSSARY: Workspace Export, Observation): whether it has values and when the newest came.
// Pure, so the rule is tested without a database.

/** How many periods have a value, the newest period and when it was recorded, from the latest value of each period (any order). */
export function valueFacts(rows: { period_start: string; created_at?: string | null }[]): { values: number; lastPeriod: string | null; lastLoadedAt: string | null } {
  let last: { period_start: string; created_at?: string | null } | null = null;
  for (const r of rows) if (!last || r.period_start > last.period_start) last = r;
  return { values: rows.length, lastPeriod: last?.period_start ?? null, lastLoadedAt: last?.created_at ? new Date(last.created_at).toISOString() : null };
}
