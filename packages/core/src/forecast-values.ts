// The one reader and writer of the `forecasts` table (GLOSSARY: Forecast; spec 0131, ticket #3507). Forecasts are kept
// apart from `observations`, so nothing that reads actual values sees one unless it asks here by name. The latest row of
// a Metric and period is the forecast; earlier rows are what an Undo brings back. A period with an actual value has no
// forecast anywhere: the actual has taken its place.
// SECURITY (AGENTS.md rule 3): these functions take Metric ids the caller has already checked the person may see.
import { withoutLocked } from "./kit-lock";
import { randomUUID } from "node:crypto";
import { changeActionState } from "./action-state";
import { judgeAgainstRange, rangeWords } from "./allowed-range";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { deliver, deliverNotice } from "./deliveries";
import { yearStartFor } from "./fiscal-year";
import { formatValue } from "./format";
import { periodEnd, periodLabel, type Span } from "./periods";
import { mayDecide, chooseApprover, rangeForWrite, type SentBackBatch } from "./range-hold";
import type { BreakdownInput, Recording } from "./record-value";
import { cleanNote } from "./value-note-store";
import { insertSealed, openOne, openRows, sealRow } from "./sealed-columns";
import { FROM_APP, type ChangeSource } from "./webhook-events";
import { workspaceToday } from "./workspace-clock";
import { numberStyleOf } from "./workspace-settings";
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
  /** The Value Note it was given with (GLOSSARY: Value Note). */
  note: string | null;
  /** Outside the Allowed range and not yet approved: it shows as no forecast. */
  held: boolean;
  /** The open Approval task of a held one, when somebody could be asked. */
  approvalActionId: number | null;
  /** Who approved a held one; its sender can no longer undo it. */
  approvedBy: string | null;
  createdAt: string;
  /** What is stored but does not open (changed in the database, or under a destroyed key): never read as 0 or as empty. */
  unreadable: { value: boolean; breakdown: boolean; note: boolean };
};

type Row = Record<string, unknown>;

function parts(v: unknown): BreakdownInput[] | null {
  if (typeof v !== "string" || !v) return null;
  try {
    return JSON.parse(v) as BreakdownInput[];
  } catch {
    return null;
  }
}

function toForecast(r: Row, stored: Row): Forecast {
  const breakdown = parts(r.breakdown);
  return {
    unreadable: { value: r.value === null || r.value === undefined, breakdown: Boolean(stored.breakdown) && !breakdown, note: Boolean(stored.note) && (r.note === null || r.note === undefined) },
    id: String(r.id), seq: Number(r.seq), metricId: Number(r.metric_id), period: String(r.period_start), value: Number(r.value),
    breakdown,
    submitterId: (r.submitter_id as string | null) ?? null, enteredBy: (r.entered_by as string | null) ?? null,
    submittedByName: (r.submitted_by_name as string | null) ?? null, enteredByName: (r.entered_by_name as string | null) ?? null,
    source: String(r.source), accessKeyId: r.access_key_id === null || r.access_key_id === undefined ? null : Number(r.access_key_id),
    note: (r.note as string | null) ?? null, held: r.held === true, approvalActionId: r.approval_action_id === null || r.approval_action_id === undefined ? null : Number(r.approval_action_id), createdAt: String(r.created_at),
    approvedBy: (r.approved_by as string | null) ?? null,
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
  // Every forecast, a locked Metric's too: the caller leaves those out unless it exports (currentForecasts).
  return (await openRows("forecasts", ws, out, "complete")).map((r, i) => toForecast(r, out[i]!));
}

/** Every stored forecast of one Metric, replaced ones included, oldest first: for its Metric Record only. */
export async function allForecasts(ws: string, metricId: number): Promise<Forecast[]> {
  return storedRows(ws, [metricId], {});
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

/** The forecasts that stand for these Metrics: the latest per period, only for periods with no actual value yet. One that
 * waits for Approval is left out unless `held` asks for it (the period page and history only). */
export async function currentForecasts(ws: string, metricIds: number[], window: { from?: string | null; to?: string | null } = {}, more: { held?: boolean; unreadable?: boolean; keepLocked?: boolean } = {}): Promise<Forecast[]> {
  const latest = new Map<string, Forecast>();
  const stored = await storedRows(ws, metricIds, window);
  for (const f of more.keepLocked ? stored : await withoutLocked(ws, stored, (r) => r.metricId)) latest.set(`${f.metricId} ${f.period}`, f);
  // One whose value does not open is no number to show, send or ask about; `unreadable` asks for it (to count or remove).
  const all = [...latest.values()].filter((f) => (more.held || !f.held) && (more.unreadable || !f.unreadable.value));
  const actual = await withActual(ws, all);
  return all.filter((f) => !actual.has(`${f.metricId} ${f.period}`)).sort((a, b) => a.metricId - b.metricId || a.period.localeCompare(b.period));
}

/** A forecast in the shape the series builder reads, marked. Only for series kept apart from the actual ones. */
export function forecastObservation(f: Forecast): Observation {
  return { metric_id: f.metricId, period_start: f.period, value: f.value, submitter_id: f.submitterId, source: f.source, created_at: f.createdAt, original_value: null, forecast: true } as Observation;
}

/** A Breakdown as it is kept: only label, value and parent, and no more of them than a forecast holds. */
function keptParts(rows: BreakdownInput[]): BreakdownInput[] | null {
  if (rows.length > MOST_PARTS) throw new Error(`A forecast's Breakdown takes at most ${MOST_PARTS} rows.`);
  if (!rows.length) return null;
  return rows.map((r) => ({ label: String(r.label).slice(0, MOST_LABEL), value: Number(r.value), ...(typeof r.parent === "string" && r.parent.trim() ? { parent: r.parent.slice(0, MOST_LABEL) } : {}) }));
}

const same = (a: Forecast, value: number, parts: BreakdownInput[] | null, who: string | null, note: string | null) =>
  !a.unreadable.value && !a.unreadable.note && !a.unreadable.breakdown && a.value === value && a.submitterId === who && a.note === note && JSON.stringify(a.breakdown) === JSON.stringify(parts);

async function outsideRange(ws: string, metricId: number, value: number): Promise<boolean> {
  const range = await rangeForWrite(ws, metricId);
  return (range.min !== null || range.max !== null) && judgeAgainstRange(range, value).verdict !== "inside";
}

async function closeTask(ws: string, actionId: number): Promise<void> {
  await changeActionState(ws, actionId, { to: "closed", from: ["open"], reason: "closed" }, FROM_APP);
  await db().from("forecasts").update({ approval_action_id: null }).eq("workspace_id", ws).eq("approval_action_id", actionId);
}

/** Closes the open Approval tasks of a period's forecasts: a newer one, an actual value or a deletion takes their place. */
export async function closeForecastTasks(ws: string, metricId: number, period: string): Promise<void> {
  const { data, error } = await db().from("forecasts").select("approval_action_id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).not("approval_action_id", "is", null);
  if (error) throw new Error(UNREAD);
  for (const r of data ?? []) await closeTask(ws, Number(r.approval_action_id));
}

/** Asks an Approver about a held forecast (spec 0107, "Who is asked": never its sender or whoever entered it). Nobody to
 * ask: it waits, and the re-check asks later. */
async function askApproval(ws: string, metric: Metric, f: Forecast): Promise<boolean> {
  const assignee = await chooseApprover(ws, metric, f.submitterId, f.enteredBy);
  if (!assignee) return false;
  const [yearStart, range, style] = await Promise.all([yearStartFor(ws, metric.period), rangeForWrite(ws, metric.id), numberStyleOf(ws)]);
  // SECURITY: the words name the value and the range, and go only to someone `chooseApprover` found may see the Metric.
  const question = `Approve ${metric.name} for ${periodLabel(f.period, metric.period, yearStart)} (a forecast): ${formatValue(metric, f.value, style)}, outside the allowed range (${rangeWords(range)}). Reply “approve”, or “send back:” with what to check.`;
  const asker = metric.owner_id && metric.owner_id !== f.submitterId ? metric.owner_id : assignee;
  const [made] = (await insertSealed("actions", ws, [{ metric_id: metric.id, period_start: f.period, asker_id: asker, assignee_id: assignee, question, kind: "task", purpose: "approval" }], "id")) as { id: number }[];
  if (!made) return false;
  const { error } = await db().from("forecasts").update({ approval_action_id: Number(made.id) }).eq("workspace_id", ws).eq("id", f.id);
  if (error) throw new Error(UNREAD);
  await deliver({ kind: "task", actionId: Number(made.id), senderId: asker, recipientId: assignee, source: { type: "workflow" } });
  return true;
}

/** Held forecasts of a Metric that stand and have no task get one now (a Share or Group member was added, an Undo brought one
 * back, or the nightly pass). Returns how many tasks it made. */
export async function recheckHeldForecasts(ws: string, metricId: number): Promise<number> {
  const waiting = (await currentForecasts(ws, [metricId], {}, { held: true })).filter((f) => f.held && f.approvalActionId === null);
  if (!waiting.length) return 0;
  const { data } = await db().from("metrics").select("*").eq("id", metricId).eq("workspace_id", ws).maybeSingle();
  const metric = (await openOne("metrics", ws, data)) as Metric | null;
  if (!metric) return 0;
  let made = 0;
  for (const f of waiting) if (await askApproval(ws, metric, f)) made++;
  return made;
}

/** Holds every standing forecast nobody approved that lies outside the Allowed range as it is now (the nightly pass: the
 * range changed, or a judging failed). Only of periods not ended on `asOf`: a narrowed range would otherwise ask about
 * every old period that never got a value, all at once. A failure for one Metric never stops the others. */
export async function holdOutsideRange(ws: string, asOf?: string): Promise<void> {
  const today = asOf ?? (await workspaceToday(ws));
  const ids = new Set<number>();
  for (let after = 0; ; ) {
    const { data, error } = await db().from("forecasts").select("metric_id").eq("workspace_id", ws).eq("held", false).is("approved_by", null).gt("metric_id", after).order("metric_id").limit(PAGE);
    if (error) throw new Error(UNREAD);
    if (!data?.length) break;
    for (const r of data) ids.add(Number(r.metric_id));
    after = Number(data.at(-1)!.metric_id);
    if (data.length < PAGE) break;
  }
  for (const id of ids) {
    try {
      const range = await rangeForWrite(ws, id);
      if (range.min === null && range.max === null) continue;
      const { data: metric, error: noMetric } = await db().from("metrics").select("period").eq("workspace_id", ws).eq("id", id).single();
      if (noMetric) throw new Error(UNREAD);
      const outside = (await currentForecasts(ws, [id], {}, { held: true })).filter((f) => !f.held && !f.approvedBy && periodEnd(f.period, metric.period as Span) >= today && judgeAgainstRange(range, f.value).verdict !== "inside");
      for (let at = 0; at < outside.length; at += 200) {
        const { error } = await db().from("forecasts").update({ held: true }).eq("workspace_id", ws).in("id", outside.slice(at, at + 200).map((f) => f.id)).is("approved_by", null);
        if (error) throw new Error(UNREAD);
      }
    } catch (e) {
      console.error("A forecast could not be judged against the allowed range:", e instanceof Error ? e.message : e);
    }
  }
}

/** An Approval task held by the one who sent or entered its forecast is closed and somebody else is asked (spec 0131):
 * after a Contact was merged into `personId`, and for anyone in the nightly pass, which retries what failed then. A
 * failure for one task never stops the others. */
export async function reassignOwnForecastTasks(ws: string, personId?: string): Promise<void> {
  const own: { metricId: number; actionId: number }[] = [];
  for (let after = 0; ; ) {
    const { data, error } = await db().from("forecasts").select("seq, metric_id, approval_action_id, submitter_id, entered_by, actions!inner(assignee_id)").eq("workspace_id", ws).not("approval_action_id", "is", null).gt("seq", after).order("seq").limit(PAGE);
    if (error) throw new Error(UNREAD);
    for (const r of data ?? []) {
      const holder = (r.actions as unknown as { assignee_id: string | null }).assignee_id;
      if (holder && (personId === undefined || holder === personId) && (holder === r.submitter_id || holder === r.entered_by)) own.push({ metricId: Number(r.metric_id), actionId: Number(r.approval_action_id) });
    }
    if ((data?.length ?? 0) < PAGE) break;
    after = Number(data!.at(-1)!.seq);
  }
  for (const o of own) await closeTask(ws, o.actionId).catch((e) => console.error("A forecast's approval could not be reassigned:", e instanceof Error ? e.message : e));
  for (const id of new Set(own.map((o) => o.metricId))) await recheckHeldForecasts(ws, id).catch((e) => console.error("A held forecast could not be asked for approval:", e instanceof Error ? e.message : e));
}

/** The write, or with `write` false only what it would answer. A forecast replaces the one before, whatever the Metric's
 * Submission Rule: the rule is about actual values. One outside the Allowed range is kept, waits for Approval and shows as
 * no forecast until then. */
const forecastRecording = (write: boolean, note: string | null): Recording => async (ws, metric, period, value, row, _imported, rows) => {
  const parts = keptParts(rows);
  const stored = await storedRows(ws, [metric.id], { from: period, to: period });
  const before = stored.at(-1) ?? null;
  const unchanged = Boolean(before && same(before, value, parts, row.submitter_id, note));
  const held = unchanged ? before!.held : await outsideRange(ws, metric.id, value);
  const answer = { data: { observation_id: 0, outcome: before ? ("overwritten" as const) : ("recorded" as const), before: before && !before.unreadable.value ? before.value : null, after: value, earlier: 0, ...(held ? { heldOutsideRange: true } : {}) }, error: null };
  if (!write || unchanged) return answer;
  const id = randomUUID();
  const sealed = await sealRow("forecasts", ws, { id, value, breakdown: parts ? JSON.stringify(parts) : null, note });
  const { error } = await db().from("forecasts").insert({ ...sealed, held, workspace_id: ws, metric_id: metric.id, period_start: period, submitter_id: row.submitter_id, entered_by: row.entered_by ?? null, source: row.source, access_key_id: row.access_key_id });
  if (error) return { data: null, error: { message: error.message, code: error.code } };
  try {
    // The Approval of an earlier one is over: the new forecast has taken its place.
    await closeForecastTasks(ws, metric.id, period);
    if (held) await recheckHeldForecasts(ws, metric.id);
  } catch (e) {
    console.error("The approval of a forecast could not be asked; the re-check asks it:", e instanceof Error ? e.message : e);
  }
  const old = stored.slice(0, Math.max(0, stored.length + 1 - KEPT)).map((f) => f.id);
  if (old.length) await db().from("forecasts").delete().eq("workspace_id", ws).in("id", old);
  return answer;
};

/** Records a forecast, in place of `record-value` for a period that has not begun. */
export const recordForecast = (note: string | null = null): Recording => forecastRecording(true, note);
/** What {@link recordForecast} would answer; writes nothing. */
export const previewForecast = (note: string | null = null): Recording => forecastRecording(false, note);

/** The held forecast this Approval task is about, or null. */
export async function forecastOfTask(ws: string, actionId: number): Promise<Forecast | null> {
  const { data, error } = await db().from("forecasts").select("*").eq("workspace_id", ws).eq("approval_action_id", actionId).maybeSingle();
  if (error) throw new Error(UNREAD);
  const [open] = data ? ((await openRows("forecasts", ws, [data as Row], "display")) as Row[]) : [];
  return open ? toForecast(open, data as Row) : null;
}

/** The held forecast that still waits at this very Approval task (not replaced, no actual value since), or null: what a
 * message or a link may still list and decide. */
export async function waitingForecast(ws: string, actionId: number): Promise<Forecast | null> {
  const f = await forecastOfTask(ws, actionId);
  if (!f?.held) return null;
  const [standing] = await currentForecasts(ws, [f.metricId], { from: f.period, to: f.period }, { held: true });
  return standing?.id === f.id ? f : null;
}

/** Approves or rejects a held forecast: approved, it shows as the forecast; rejected, it is deleted and the one before it
 * stands again. Nobody decides what they sent or entered. Returns the words for the person. */
export async function decideForecastTask(ws: string, a: { id: number; metric_id: number; period_start: string }, f: Forecast, by: string, decision: "approve" | "reject", comment: string, source: ChangeSource = FROM_APP, batch?: SentBackBatch): Promise<string> {
  if (by === f.submitterId) throw new Error("Nobody approves their own value. Ask someone else to approve it.");
  if (f.enteredBy === by) throw new Error("Nobody approves a value they entered. Ask someone else to approve it.");
  const { data: found } = await db().from("metrics").select("*").eq("id", a.metric_id).eq("workspace_id", ws).maybeSingle();
  const metric = (await openOne("metrics", ws, found)) as Metric | null;
  if (!metric || !(await mayDecide(ws, metric, by, f.submitterId, f.enteredBy))) throw new Error("This approval is not yours, or it is done.");
  const standing = (await currentForecasts(ws, [a.metric_id], { from: f.period, to: f.period }, { held: true, unreadable: true }))[0];
  if (standing?.id !== f.id) {
    await closeTask(ws, a.id);
    throw new Error("This forecast was replaced, or the period has its actual value now.");
  }
  if (decision === "approve" && f.unreadable.value) throw new Error("This forecast could not be read, so it cannot be approved. Send it back.");
  // Rejected: it goes, and with it any older one that was never approved either. What stands after is judged first.
  const rejected = decision === "reject" ? (await storedRows(ws, [a.metric_id], { from: f.period, to: f.period })).filter((x) => x.held).map((x) => x.id) : [];
  if (decision === "reject") await holdWhatStandsNext(ws, a.metric_id, f.period, (x) => rejected.includes(x.id));
  if (!(await changeActionState(ws, a.id, { to: decision === "approve" ? "closed" : "answered", from: ["open"], reason: "done", guard: { purpose: "approval", assigneeId: by } }, source)).changed) throw new Error("This approval is not yours, or it is done.");
  const { data: decided, error } = decision === "approve"
    ? await db().from("forecasts").update({ held: false, approval_action_id: null, approved_by: by }).eq("workspace_id", ws).eq("id", f.id).eq("held", true).select("id")
    : await db().from("forecasts").delete().eq("workspace_id", ws).in("id", rejected).eq("held", true).select("id");
  if (error) throw new Error("The decision could not be saved. Try again.");
  // Undone while it was being decided: nothing to approve any more.
  if (!decided?.length) throw new Error("This forecast was replaced, or the period has its actual value now.");
  if (decision === "reject") await recheckHeldForecasts(ws, a.metric_id).catch((e) => console.error("A held forecast could not be asked again:", e instanceof Error ? e.message : e));
  const reason = comment.trim();
  await insertSealed("thread_messages", ws, [{ action_id: a.id, author_id: by, body: decision === "approve" ? (reason ? `Approved: ${reason}` : "Approved.") : `Rejected: ${comment}` }]);
  const range = await rangeForWrite(ws, a.metric_id);
  await recordAudit(ws, by, { kind: decision === "approve" ? "value.approved_outside_range" : "approval.sent_back", object: { type: "metric", id: a.metric_id, name: metric.name }, details: { period: f.period, ...(decision === "approve" ? { range: rangeWords(range) } : {}) } });
  if (decision === "reject" && f.submitterId && batch) {
    batch.metricName = metric.name;
    batch.bySender.set(f.submitterId, (batch.bySender.get(f.submitterId) ?? 0) + 1);
  } else if (decision === "reject" && f.submitterId) {
    // Only that it was not approved: the sender may not see the Metric's range, so it is not named.
    await deliverNotice(ws, { recipientId: f.submitterId, senderId: by, subject: `Your forecast for ${metric.name} was not approved`, text: `Your forecast for ${metric.name} was not approved: ${comment || "it lies outside what this Metric allows"}. Send a new value if it was a mistake.`, link: null }).catch((e) => console.error("The sender could not be told of a rejected forecast:", e instanceof Error ? e.message : e));
  }
  return decision === "approve" ? "Approved; published." : "Rejected; the forecast stays out of every number.";
}

/** The latest stored forecast of one Metric and period, whether or not an actual has taken its place. */
export async function latestForecast(ws: string, metricId: number, period: string): Promise<Forecast | null> {
  return (await storedRows(ws, [metricId], { from: period, to: period })).at(-1) ?? null;
}

/** The forecast that will stand once those `goes` picks are deleted is judged against the Allowed range as it is now, and
 * held if outside, BEFORE anything is deleted: it never shows unjudged, and a range that cannot be read stops the
 * deletion. One that somebody approved stays approved. */
async function holdWhatStandsNext(ws: string, metricId: number, period: string, goes: (f: Forecast) => boolean): Promise<void> {
  const next = (await storedRows(ws, [metricId], { from: period, to: period })).filter((f) => !goes(f)).at(-1);
  if (!next || next.held || next.approvedBy || next.unreadable.value || !(await outsideRange(ws, metricId, next.value))) return;
  const { error } = await db().from("forecasts").update({ held: true }).eq("workspace_id", ws).eq("id", next.id).is("approved_by", null);
  if (error) throw new Error(UNREAD);
}

/** Deletes one forecast row (Undo): the one before it stands again, and is asked about again if it was held. */
export async function deleteForecast(ws: string, f: Forecast): Promise<boolean> {
  await holdWhatStandsNext(ws, f.metricId, f.period, (x) => x.id === f.id);
  // Only as the caller read it: an Approval that lands first changes the row, and nothing is deleted.
  const { data, error } = await db().from("forecasts").delete().eq("workspace_id", ws).eq("id", f.id).is("approved_by", null).eq("held", f.held).select("id");
  if (error) throw new Error("The value could not be undone. Try again.");
  if (!data?.length) return false;
  if (f.approvalActionId !== null) await closeTask(ws, f.approvalActionId);
  await recheckHeldForecasts(ws, f.metricId).catch((e) => console.error("A held forecast could not be asked again:", e instanceof Error ? e.message : e));
  return true;
}

/** Takes away every forecast one Submitter gave for a period (a State Feed's empty set); another's stands again. */
export async function withdrawForecasts(ws: string, metricId: number, period: string, submitterId: string): Promise<void> {
  await holdWhatStandsNext(ws, metricId, period, (f) => f.submitterId === submitterId && !f.approvedBy);
  // Never an approved one, also when the Approval lands while this runs.
  const { data, error } = await db().from("forecasts").delete().eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).eq("submitter_id", submitterId).is("approved_by", null).select("approval_action_id");
  if (error) throw new Error("The forecasts could not be deleted. Try again in a moment.");
  for (const r of data ?? []) if (r.approval_action_id !== null) await closeTask(ws, Number(r.approval_action_id));
  await recheckHeldForecasts(ws, metricId).catch((e) => console.error("A held forecast could not be asked again:", e instanceof Error ? e.message : e));
}

/** Deletes every forecast of a Metric, with its values and their Approval tasks. */
export async function deleteForecasts(ws: string, metricId: number): Promise<void> {
  const { data, error: unread } = await db().from("forecasts").select("approval_action_id").eq("workspace_id", ws).eq("metric_id", metricId).not("approval_action_id", "is", null);
  if (unread) throw new Error("The forecasts could not be deleted. Try again in a moment.");
  for (const r of data ?? []) await closeTask(ws, Number(r.approval_action_id));
  const { error } = await db().rpc("kit_delete_rows", { p_workspace: ws, p_metric: metricId, p_table: "forecasts" });
  if (error) throw new Error("The forecasts could not be deleted. Try again in a moment.");
}

type Ended = { id: string; approval_action_id: number | null };

/** The stored forecasts of periods beginning before `before` that `ended` picks. */
async function endedForecasts(ws: string, metricId: number, before: string, ended: (period: string) => boolean): Promise<Ended[]> {
  const rows: (Ended & { period_start: string })[] = [];
  for (let at = 0; ; at += PAGE) {
    const { data, error } = await db().from("forecasts").select("id, period_start, approval_action_id").eq("workspace_id", ws).eq("metric_id", metricId).lt("period_start", before).order("seq").range(at, at + PAGE - 1);
    if (error) throw new Error(UNREAD);
    rows.push(...((data ?? []) as typeof rows));
    if ((data?.length ?? 0) < PAGE) return rows.filter((r) => ended(String(r.period_start)));
  }
}

/** How many forecasts {@link deleteEndedForecasts} would delete (the Retention preview). */
export async function countEndedForecasts(ws: string, metricId: number, before: string, ended: (period: string) => boolean): Promise<number> {
  return (await endedForecasts(ws, metricId, before, ended)).length;
}

/** Deletes the forecasts of periods that begin before `before` and that `ended` picks, with their Approval tasks (the
 * Retention job). Returns how many went. */
export async function deleteEndedForecasts(ws: string, metricId: number, before: string, ended: (period: string) => boolean): Promise<number> {
  const gone = await endedForecasts(ws, metricId, before, ended);
  for (const r of gone) if (r.approval_action_id !== null) await closeTask(ws, Number(r.approval_action_id));
  for (let at = 0; at < gone.length; at += 200) {
    const { error } = await db().from("forecasts").delete().eq("workspace_id", ws).eq("metric_id", metricId).in("id", gone.slice(at, at + 200).map((r) => r.id));
    if (error) throw new Error("The forecasts could not be deleted. Try again in a moment.");
  }
  return gone.length;
}

/** Writes a forecast a Workspace export carried: no person of the old Workspace, only the name they had there. A held one
 * stays held, and the nightly pass asks about it. With an `id`, writing it again adds nothing (a resumed import). */
export async function importForecast(ws: string, metricId: number, period: string, value: number, more: { submittedByName?: string; createdAt?: string; breakdown?: BreakdownInput[]; note?: string; held?: boolean; approved?: boolean; id?: string }): Promise<void> {
  const parts = keptParts(more.breakdown ?? []);
  const cleaned = more.note === undefined ? null : cleanNote(more.note, "cut");
  const sealed = await sealRow("forecasts", ws, { id: more.id ?? randomUUID(), value, breakdown: parts ? JSON.stringify(parts) : null, note: cleaned && "words" in cleaned ? cleaned.words : null, submitted_by_name: more.submittedByName ?? null });
  const { error } = await db().from("forecasts").upsert({ ...sealed, held: more.held === true,
    // Nobody of this Workspace approved it: a mark that is no person's id keeps it from being undone or withdrawn.
    approved_by: more.approved && more.held !== true ? "import" : null, workspace_id: ws, metric_id: metricId, period_start: period, source: "web_form", ...(more.createdAt ? { created_at: more.createdAt } : {}) }, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw new Error("Values could not be written.");
}
