// What Ziffr holds after a scenario (ticket #614; GLOSSARY: Metric, Asking Schedule, Submitter, Observation): read from
// the database the way the test fixtures do, so the eval judges the result and not what the assistant said it did.
// For requests that must change little or nothing (ticket #1466), the Workspace's rows are compared before and after.
import { db } from "@ziffr/core/db";
import type { AskingSchedule } from "@ziffr/core/types";
import { metricTagNames } from "@ziffr/core/tag-sight";
import { opened, valuesOf } from "@ziffr/core/test/db-fixtures";

/** One Metric of the Workspace as the checks see it. */
export type MetricState = { slug: string; name: string; period: string; unit: string; polarity: string; formula: string | null; asking: AskingSchedule | null; submitters: string[]; values: number[]; tags: string[] };
/** One tool call the model made: `turn` 1 answers the opening, 2 the first reply; `readOnly` is the tool's own hint. */
export type ToolCall = { name: string; args: Record<string, unknown>; turn: number; readOnly: boolean; ok: boolean };
/** How many rows of one table appeared, went or were changed during the conversation. */
export type RowChange = { added: number; removed: number; modified: number };
/** A value recorded during the conversation. */
export type NewValue = { slug: string; period: string; value: number };
/** Everything a scenario's checks may look at. `words` holds what the assistant said at the end of each turn;
 * `changed` names only the tables where something changed. */
export type EvalState = {
  personId: string; teammateIds: string[]; metrics: MetricState[]; toolErrors: string[]; lastWords: string;
  calls: ToolCall[]; words: string[]; changed: Record<string, RowChange>; newValues: NewValue[];
};
/** One assertion and its result; `detail` says what was found when it failed. A check that does not apply to its
 * scenario is `notApplicable`: it fails nothing and is not counted as passed. */
export type Check = { name: string; ok: boolean; detail: string; notApplicable?: boolean };
/** A check with its result. */
export const check = (name: string, ok: boolean, detail = ""): Check => ({ name, ok, detail });

/** The Workspace's Metrics with their Asking Schedule, Submitters and recorded values (never touches other Workspaces). */
export async function readMetrics(workspaceId: string, personId: string): Promise<MetricState[]> {
  const { data: rows } = await db().from("metrics").select("id, slug, name, period, unit, polarity, formula, workflow_id").eq("workspace_id", workspaceId).order("id");
  const out: MetricState[] = [];
  for (const m of rows ?? []) {
    const { data: workflow } = m.workflow_id ? await db().from("workflows").select("config").eq("id", m.workflow_id).maybeSingle() : { data: null };
    const { data: tokens } = await db().from("tokens").select("submitter_id").eq("metric_id", m.id);
    out.push({
      slug: m.slug, name: m.name, period: m.period, unit: m.unit ?? "", polarity: m.polarity, formula: m.formula ?? null,
      asking: (workflow?.config as { asking?: AskingSchedule } | null)?.asking ?? null,
      submitters: [...new Set((tokens ?? []).map((t) => t.submitter_id as string))],
      values: (await valuesOf(m.id)).map((v) => v.value),
      tags: (await metricTagNames({ personId, workspaceId, role: "member" }, [m.id])).get(m.id) ?? [],
    });
  }
  return out;
}

// What an assistant's tools could change, and what would show that something was shared or sent.
const WATCHED = [
  "metrics", "observations", "dashboards", "widgets", "dashboard_snapshots", "actions", "thread_messages", "alerts",
  "workflows", "tokens", "tags", "metric_tags", "period_states", "shares", "share_proposals", "view_links", "deliveries",
  "value_notes", "deleted_metrics",
  // Target Series and Projections; it has no workspace_id, so it is read by the Workspace's Metrics.
  "series_values",
] as const;
// The running app's jobs move a waiting message along; only a new one says something was sent.
const ONLY_ADDED: readonly string[] = ["deliveries"];

/** The Workspace's rows, by table and row, as stored. */
export type Snapshot = Record<string, Map<string, Record<string, unknown>>>;

/** Reads the watched tables of one Workspace (never another's); a table that cannot be read stops the scenario, so
 * "nothing changed" is never claimed for rows nobody looked at. */
export async function snapshot(workspaceId: string): Promise<Snapshot> {
  const out: Snapshot = {};
  for (const table of WATCHED) {
    const read = db().from(table).select("*");
    // `metrics` is read first, so its ids are known here.
    const { data, error } = await (table === "series_values" ? read.in("metric_id", [...out.metrics.values()].map((m) => Number(m.id))) : read.eq("workspace_id", workspaceId));
    if (error) throw new Error(`Cannot read ${table}: ${error.message}`);
    out[table] = new Map(((data ?? []) as Record<string, unknown>[]).map((row) => [String(row.id ?? JSON.stringify(row)), row]));
  }
  return out;
}

/** The tables that differ between two snapshots. */
export function changes(before: Snapshot, after: Snapshot): Record<string, RowChange> {
  const out: Record<string, RowChange> = {};
  for (const table of WATCHED) {
    const [a, b] = [before[table], after[table]];
    const onlyAdded = ONLY_ADDED.includes(table);
    const added = [...b.keys()].filter((k) => !a.has(k)).length;
    const removed = onlyAdded ? 0 : [...a.keys()].filter((k) => !b.has(k)).length;
    const modified = onlyAdded ? 0 : [...a.keys()].filter((k) => b.has(k) && JSON.stringify(a.get(k)) !== JSON.stringify(b.get(k))).length;
    if (added || removed || modified) out[table] = { added, removed, modified };
  }
  return out;
}

/** The values that are in `after` and were not in `before`. */
export async function newValues(workspaceId: string, before: Snapshot, after: Snapshot): Promise<NewValue[]> {
  const rows = [...after.observations].filter(([k]) => !before.observations.has(k)).map(([, row]) => row);
  const slugs = new Map([...after.metrics.values()].map((m) => [m.id, String(m.slug)]));
  return (await opened("observations", workspaceId, rows)).map((o) => ({ slug: slugs.get(o.metric_id) ?? "", period: String(o.period_start), value: Number(o.value) }));
}
