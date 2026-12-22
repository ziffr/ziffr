// The one reader and writer of the `forecasts` table (GLOSSARY: Forecast; spec 0131, ticket #3507). Forecasts are kept
// apart from `observations`, so nothing that reads actual values sees one unless it asks here by name. The latest row of
// a Metric and period is the forecast; earlier rows are what an Undo brings back. A period with an actual value has no
// forecast anywhere: the actual has taken its place.
// SECURITY (AGENTS.md rule 3): these functions take Metric ids the caller has already checked the person may see.
import { randomUUID } from "node:crypto";
import { judgeAgainstRange, rangeWords } from "./allowed-range";
import { db } from "./db";
import { rangeForWrite } from "./range-hold";
import type { BreakdownInput, Recording } from "./record-value";
import { openRows, sealRow } from "./sealed-columns";
import type { Metric, Observation } from "./types";

/** How many forecasts of one Metric and period are kept, so that one that is replaced often stays small. */
const KEPT = 20;
/** The most parts of a forecast's Breakdown. */
const MOST_PARTS = 1000;
/** The longest label of such a part. */
const MOST_LABEL = 200;
const PAGE = 1000;
const UNREAD = "The forecasts could not be read. Try again in a moment.";

/** A forecast as it stands: the latest one of its Metric and period. */
export type Forecast = {
  id: string;
  /** Orders the forecasts of a period; Undo names the one a person was shown by it. */
  seq: number;
  metricId: number;
  period: string;
  value: number;
  breakdown: BreakdownInput[] | null;
  submitterId: string | null;
  enteredBy: string | null;
  submittedByName: string | null;
  enteredByName: string | null;
  source: string;
  accessKeyId: number | null;
  createdAt: string;
};

type Row = Record<string, unknown>;

function toForecast(r: Row): Forecast {
  return {
    id: String(r.id), seq: Number(r.seq), metricId: Number(r.metric_id), period: String(r.period_start), value: Number(r.value),
    breakdown: typeof r.breakdown === "string" && r.breakdown ? (JSON.parse(r.breakdown) as BreakdownInput[]) : null,
    submitterId: (r.submitter_id as string | null) ?? null, enteredBy: (r.entered_by as string | null) ?? null,
    submittedByName: (r.submitted_by_name as string | null) ?? null, enteredByName: (r.entered_by_name as string | null) ?? null,
    source: String(r.source), accessKeyId: r.access_key_id === null || r.access_key_id === undefined ? null : Number(r.access_key_id), createdAt: String(r.created_at),
  };
}

/** Every stored row of these Metrics within the days given, oldest first, opened. A failed read throws: never a half answer. */
async function storedRows(ws: string, metricIds: number[], window: { from?: string | null; to?: string | null }): Promise<Forecast[]> {
  if (!metricIds.length) return [];
  const out: Row[] = [];
  for (let at = 0; ; at += PAGE) {
    let q = db().from("forecasts").select("*").eq("workspace_id", ws).in("metric_id", metricIds);
    if (window.from) q = q.gte("period_start", window.from);
    if (window.to) q = q.lte("period_start", window.to);
    const { data, error } = await q.order("seq").range(at, at + PAGE - 1);
    if (error) throw new Error(UNREAD);
    out.push(...((data ?? []) as Row[]));
    if ((data?.length ?? 0) < PAGE) break;
  }
  return (await openRows("forecasts", ws, out)).map(toForecast);
}

/** The periods of these Metrics that have an actual value, held or not, as "metric period". */
async function withActual(ws: string, forecasts: Forecast[]): Promise<Set<string>> {
  const found = new Set<string>();
  if (!forecasts.length) return found;
  const ids = [...new Set(forecasts.map((f) => f.metricId))];
  const periods = [...new Set(forecasts.map((f) => f.period))];
  for (let at = 0; ; at += PAGE) {
    const { data, error } = await db().from("observations").select("id, metric_id, period_start").eq("workspace_id", ws).in("metric_id", ids).in("period_start", periods).order("id").range(at, at + PAGE - 1);
    if (error) throw new Error(UNREAD);
    for (const r of data ?? []) found.add(`${r.metric_id} ${r.period_start}`);
    if ((data?.length ?? 0) < PAGE) return found;
  }
}

/** The forecasts that stand for these Metrics: the latest per period, only for periods with no actual value yet. */
export async function currentForecasts(ws: string, metricIds: number[], window: { from?: string | null; to?: string | null } = {}): Promise<Forecast[]> {
  const latest = new Map<string, Forecast>();
  for (const f of await storedRows(ws, metricIds, window)) latest.set(`${f.metricId} ${f.period}`, f);
  const all = [...latest.values()];
  const actual = await withActual(ws, all);
  return all.filter((f) => !actual.has(`${f.metricId} ${f.period}`)).sort((a, b) => a.metricId - b.metricId || a.period.localeCompare(b.period));
}

/** A forecast in the shape the series builder reads, marked. Only for series kept apart from the actual ones. */
export function forecastObservation(f: Forecast): Observation {
  return { metric_id: f.metricId, period_start: f.period, value: f.value, submitter_id: f.submitterId, source: f.source, created_at: f.createdAt, forecast: true } as Observation;
}

/** Why a Metric does not take this value as a forecast, or null: there is no Approval for a forecast, so one outside the
 * Allowed range is refused. */
export async function forecastRefusal(ws: string, metric: Metric, value: number, personId: string | null): Promise<string | null> {
  const range = await rangeForWrite(ws, metric.id);
  if (range.min === null && range.max === null) return null;
  if (judgeAgainstRange(range, value).verdict === "inside") return null;
  // Visibility: the range's numbers go to an Owner, Admin or member only. Fails closed, as `guestMayNotSeeEarlier` does.
  // (A key without metrics:read never gets these words: api-submissions.ts answers it with its own.)
  const { data: member, error } = personId ? await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", personId).maybeSingle() : { data: null, error: null };
  if (error || !member || !["owner", "admin", "member"].includes(member.role)) return `The value is outside the range ${metric.name} allows, so the forecast was not recorded.`;
  return `The value is outside the range ${metric.name} allows (${rangeWords(range, (v) => String(v))}), so the forecast was not recorded.`;
}

/** A Breakdown as it is kept: only label, value and parent, and no more of them than a forecast holds. */
function keptParts(rows: BreakdownInput[]): BreakdownInput[] | null {
  if (rows.length > MOST_PARTS) throw new Error(`A forecast's Breakdown takes at most ${MOST_PARTS} rows.`);
  if (!rows.length) return null;
  return rows.map((r) => ({ label: String(r.label).slice(0, MOST_LABEL), value: Number(r.value), ...(typeof r.parent === "string" && r.parent.trim() ? { parent: r.parent.slice(0, MOST_LABEL) } : {}) }));
}

const same = (a: Forecast, value: number, parts: BreakdownInput[] | null, who: string | null) =>
  a.value === value && a.submitterId === who && JSON.stringify(a.breakdown) === JSON.stringify(parts);

/** The write, or with `write` false only what it would answer. A forecast replaces the one before, whatever the Metric's
 * Submission Rule: the rule is about actual values. */
const forecastRecording = (write: boolean): Recording => async (ws, metric, period, value, row, _imported, rows) => {
  const parts = keptParts(rows);
  const stored = await storedRows(ws, [metric.id], { from: period, to: period });
  const before = stored.at(-1) ?? null;
  const answer = { data: { observation_id: 0, outcome: before ? ("overwritten" as const) : ("recorded" as const), before: before?.value ?? null, after: value, earlier: 0 }, error: null };
  if (!write || (before && same(before, value, parts, row.submitter_id))) return answer;
  const sealed = await sealRow("forecasts", ws, { id: randomUUID(), value, breakdown: parts ? JSON.stringify(parts) : null });
  const { error } = await db().from("forecasts").insert({ ...sealed, workspace_id: ws, metric_id: metric.id, period_start: period, submitter_id: row.submitter_id, entered_by: row.entered_by ?? null, source: row.source, access_key_id: row.access_key_id });
  if (error) return { data: null, error: { message: error.message, code: error.code } };
  const old = stored.slice(0, Math.max(0, stored.length + 1 - KEPT)).map((f) => f.id);
  if (old.length) await db().from("forecasts").delete().eq("workspace_id", ws).in("id", old);
  return answer;
};

/** Records a forecast, in place of `record-value` for a period that has not begun. */
export const recordForecast: Recording = forecastRecording(true);
/** What {@link recordForecast} would answer; writes nothing. */
export const previewForecast: Recording = forecastRecording(false);

/** The latest stored forecast of one Metric and period, whether or not an actual has taken its place. */
export async function latestForecast(ws: string, metricId: number, period: string): Promise<Forecast | null> {
  return (await storedRows(ws, [metricId], { from: period, to: period })).at(-1) ?? null;
}

/** Deletes one forecast row (Undo): the one before it stands again. */
export async function deleteForecast(ws: string, id: string): Promise<void> {
  const { error } = await db().from("forecasts").delete().eq("workspace_id", ws).eq("id", id);
  if (error) throw new Error("The value could not be undone. Try again.");
}

/** Deletes every forecast of a Metric, or only those of periods starting on or before `upTo`, with its values. */
export async function deleteForecasts(ws: string, metricId: number, upTo?: string): Promise<void> {
  let q = db().from("forecasts").delete().eq("workspace_id", ws).eq("metric_id", metricId);
  if (upTo) q = q.lte("period_start", upTo);
  const { error } = await q;
  if (error) throw new Error("The forecasts could not be deleted. Try again in a moment.");
}

/** Writes a forecast a Workspace export carried: no person of the old Workspace, only the name they had there. */
export async function importForecast(ws: string, metricId: number, period: string, value: number, more: { submittedByName?: string; createdAt?: string; breakdown?: BreakdownInput[] }): Promise<void> {
  const parts = keptParts(more.breakdown ?? []);
  const sealed = await sealRow("forecasts", ws, { id: randomUUID(), value, breakdown: parts ? JSON.stringify(parts) : null, submitted_by_name: more.submittedByName ?? null });
  const { error } = await db().from("forecasts").insert({ ...sealed, workspace_id: ws, metric_id: metricId, period_start: period, source: "web_form", ...(more.createdAt ? { created_at: more.createdAt } : {}) });
  if (error) throw new Error("Values could not be written.");
}
