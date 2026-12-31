// A value outside a Metric's Allowed range waits for Approval, with no Workflow needed (GLOSSARY: Allowed range, Approval,
// Period State; spec 0107, ticket 4a, #2579). The write step (record-value.ts) tells the database in the same transaction
// whether the value fits; this module chooses who is asked, keeps ONE open task per held period, decides it (approve or
// reject, in the database, under the period's row lock) and reads the marker of an approved value outside the range.
// Security: the range and a held value are readable only by whoever sees the Metric (visibleMetricIds). The sender is
// never told the range, only that the value waits. Nothing here runs for a Metric without a range.
import { db } from "./db";
import { openNames, openOne, openRows, insertSealed, sealRow } from "./sealed-columns";
import { visibleMetricIds } from "./access";
import { lockedKitThings } from "./kit-lock";
import { hasRange, judgeAgainstRange, OUTSIDE_RANGE_REASON, rangeOf, rangeWords, type AllowedRange } from "./allowed-range";
import { changeActionState } from "./action-state";
import { deliver, deliverNotice } from "./deliveries";
import { recordAudit } from "./audit-log";
import { formatExact } from "./format";
import { periodLabel } from "./periods";
import { yearStartFor } from "./fiscal-year";
import { numberStyleOf } from "./workspace-settings";
import { FROM_APP, type ChangeSource } from "./webhook-events";
import { announceJourney } from "./webhook-announce";
import type { Metric } from "./types";
import { holdOutsideRange, reassignOwnForecastTasks, recheckHeldForecasts } from "./forecast-values";

/** What the write step passes to the database: hold the period (the sealed note, who sent it), or say the value fits. */
export type RangeCheck = { hold: { approval_for: string | null; note: string } | null; fits: boolean };

/** The range a Metric holds for a write. Fails closed: a range that is stored but cannot be opened refuses the write. */
export async function rangeForWrite(ws: string, metricId: number): Promise<AllowedRange> {
  const { data, error } = await db().from("metrics").select("id, kind, allowed_min, allowed_max, allowed_min_sealed, allowed_max_sealed").eq("id", metricId).eq("workspace_id", ws).maybeSingle();
  if (error) throw new Error("The value could not be recorded. Try again in a moment.");
  // A Rating takes Steps and Not applicable (-1), never an amount: no range judges it, whatever a row holds (spec 0122).
  if (data?.kind === "rating") return { min: null, max: null };
  const range = rangeOf(await openOne("metrics", ws, data));
  const stored = Boolean(data?.allowed_min_sealed || data?.allowed_max_sealed);
  if (stored && !hasRange(range)) throw new Error("The value could not be recorded. Try again in a moment.");
  return range;
}

/** Judges the value a period will hold against the range: nothing to do without a range, a hold when it lies outside. */
export async function checkAgainstRange(ws: string, at: { metricId: number; period: string }, range: AllowedRange, value: number, senderId: string | null): Promise<RangeCheck> {
  if (!hasRange(range)) return { hold: null, fits: false };
  const { verdict } = judgeAgainstRange(range, value);
  if (verdict === "inside") return { hold: null, fits: true };
  const sealed = await sealRow("period_states", ws, { metric_id: at.metricId, period_start: at.period, note: OUTSIDE_RANGE_REASON });
  return { hold: { approval_for: senderId, note: String(sealed.note) }, fits: false };
}

/** Whether a person may be asked: a member (never a Guest) who sees the Metric now, not the sender or whoever entered it. */
export async function mayDecide(ws: string, metric: Metric, person: string, sender: string | null, enteredBy: string | null): Promise<boolean> {
  if (person === sender || person === enteredBy) return false;
  const [{ data: member }, { data: feed }] = await Promise.all([
    db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", person).maybeSingle(),
    db().from("feeds").select("person_id").eq("person_id", person).maybeSingle(),
  ]);
  if (!member || member.role === "guest" || feed) return false;
  return (await visibleMetricIds(ws, person, [metric])).has(metric.id);
}

/** Who is asked: the Metric Owner, else a Workspace Owner, who sees the Metric. Null when nobody qualifies (the value waits). */
export async function chooseApprover(ws: string, metric: Metric, sender: string | null, enteredBy: string | null): Promise<string | null> {
  const { data: owners } = await db().from("memberships").select("user_id").eq("workspace_id", ws).eq("role", "owner");
  // Where the Metric has a Workflow with an Approval step, its Approvers come first (spec 0107, "Who is asked").
  const { data: wfId } = await db().from("metrics").select("workflow_id").eq("id", metric.id).eq("workspace_id", ws).maybeSingle();
  const { data: flow } = wfId?.workflow_id ? await db().from("workflows").select("config").eq("id", wfId.workflow_id).eq("workspace_id", ws).maybeSingle() : { data: null };
  const steps = ((flow?.config as { steps?: { type: string; approvers?: string[] }[] } | null)?.steps ?? []).filter((st) => st.type === "approve");
  const named = steps.flatMap((st) => st.approvers ?? []);
  const candidates = [...named, metric.owner_id, ...((owners ?? []).map((o) => o.user_id as string))].filter((p, i, all): p is string => Boolean(p) && all.indexOf(p) === i);
  for (const c of candidates) if (await mayDecide(ws, metric, c, sender, enteredBy)) return c;
  return null;
}

/** The id of the period's latest recording that is not undone: what an approval is bound to, so it cannot approve another value. */
async function latestRecordingId(metricId: number, period: string): Promise<number | null> {
  const { data, error } = await db().from("value_recordings").select("id").eq("metric_id", metricId).eq("period_start", period).is("undone_at", null).order("id", { ascending: false }).limit(1);
  // Fails closed: a read that failed is not "no recording" (that would let an outside value pass unheld).
  if (error) throw new Error("The value could not be checked. Try again in a moment.");
  return data?.[0] ? Number(data[0].id) : null;
}

/** The mark of the period's value now there (the database's history of its values): what a range task is tied to. Fails closed. */
async function valueMark(metricId: number, period: string): Promise<string> {
  const { data, error } = await db().rpc("range_value_mark", { p_metric: metricId, p_period: period });
  if (error || typeof data !== "string") throw new Error("The value could not be checked. Try again in a moment.");
  return data;
}

/** The number the period's latest value has now, for the task to show; null when it cannot be read as a number. */
export async function currentValue(ws: string, metricId: number, period: string): Promise<number | null> {
  const { data } = await db().from("observations").select("id, value, value_sealed").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
  const [latest] = (await openRows("observations", ws, (data ?? []) as Record<string, unknown>[], "display")) as { value: number | null }[];
  return latest && typeof latest.value === "number" ? latest.value : null;
}

async function metricOf(ws: string, metricId: number): Promise<Metric | null> {
  const { data } = await db().from("metrics").select("*").eq("id", metricId).eq("workspace_id", ws).maybeSingle();
  return (await openOne("metrics", ws, data)) as Metric | null;
}

/** Keeps one open task for a held period: made when there is none, updated (text, value, assignee chosen again) when the
 * value changed. Sends once. Safe to repeat: the database allows one open range task per period. Nobody to ask: no task,
 * the value waits. Returns the task id or null. */
export async function settleRangeTask(ws: string, metricId: number, period: string, value: number, sender: string | null, enteredBy: string | null, lockedMetrics?: ReadonlySet<number>): Promise<number | null> {
  // Only a period still held for the range gets a task: a fitting value may have released it, or a Lock landed, since the
  // caller's step committed, and a task or message for a value already published or Locked would be false.
  const { data: held } = await db().from("period_states").select("state, held_for_range").eq("metric_id", metricId).eq("period_start", period).maybeSingle();
  if (!held || held.state !== "approval" || held.held_for_range !== true) return null;
  const metric = await metricOf(ws, metricId);
  // Security: a Locked Kit's value goes into no task or message; the period stays held until the kit opens again.
  if (!metric || (lockedMetrics ?? (await lockedKitThings(ws)).metric).has(metricId)) return null;
  const range = await rangeForWrite(ws, metricId);
  const recordingId = await latestRecordingId(metricId, period);
  if (recordingId === null) return null;
  // The task is tied to the value (spec 0107): the mark is read BEFORE the value shown, so a value written in between only
  // makes the task older than the number it shows, which is refused as changed, never approved for another number.
  const mark = await valueMark(metricId, period);
  const shown = await currentValue(ws, metricId, period);
  if (shown !== null) value = shown;
  else if (Number.isNaN(value)) return null; // nothing readable to show (the caller had no number either)
  const assignee = await chooseApprover(ws, metric, sender, enteredBy);
  const { data: openTask } = await db().from("actions").select("id, held_recording_id, held_value_mark, assignee_id, question").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).eq("status", "open").not("held_recording_id", "is", null).maybeSingle();
  if (!assignee) {
    // The newer value has nobody who qualifies: the old task shows the old value and could not be decided any more, so it closes
    // and the period waits for the re-check (a Share, a Group member, the nightly pass).
    if (openTask) {
      await changeActionState(ws, Number(openTask.id), { to: "closed", from: ["open"], reason: "closed" }, FROM_APP);
      await db().from("period_states").update({ approval_action_id: null }).eq("metric_id", metricId).eq("period_start", period).eq("held_for_range", true);
    }
    return null;
  }
  const [yearStart, style] = await Promise.all([yearStartFor(ws, metric.period), numberStyleOf(ws)]);
  const question = `Approve ${metric.name} for ${periodLabel(period, metric.period, yearStart)}: ${formatExact(metric, value, style)}, outside the allowed range (${rangeWords(range)}). Reply “approve”, or “send back:” with what to check.`;
  const asker = metric.owner_id !== sender && metric.owner_id ? metric.owner_id : assignee;
  // A Correction changes the value under the same recording: the task that showed the old number is closed and a new one
  // asked, so an approval given for the old number can never approve the new one.
  let open = openTask;
  if (open && (Number(open.held_recording_id) === recordingId || open.held_value_mark !== null) && ((await openRows("actions", ws, [open as Record<string, unknown>]))[0]?.question !== question || (open.held_value_mark ?? null) !== mark)) {
    await changeActionState(ws, Number(open.id), { to: "closed", from: ["open"], reason: "closed" }, FROM_APP);
    open = null;
  }
  let id: number | null = open ? Number(open.id) : null;
  if (open) {
    if (Number(open.held_recording_id) === recordingId && open.assignee_id === assignee && open.held_value_mark === mark) return id;
    const sealed = await sealRow("actions", ws, { question });
    await db().from("actions").update({ question: sealed.question, held_recording_id: recordingId, held_value_mark: mark, assignee_id: assignee }).eq("id", id).eq("workspace_id", ws).eq("status", "open");
  } else {
    const [made] = (await insertSealed("actions", ws, [{ metric_id: metricId, period_start: period, held_recording_id: recordingId, held_value_mark: mark, asker_id: asker, assignee_id: assignee, question, kind: "task", purpose: "approval" }], "id")) as { id: number }[];
    id = made ? Number(made.id) : null;
  }
  if (id === null) return null;
  // A Workflow's own approval task of this period is folded into this one (closed, not left to rot): the range task is the
  // approval of the value, asked first of the Workflow's Approvers, and the Workflow does not ask again for this value.
  const { data: stale } = await db().from("actions").select("id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).eq("purpose", "approval").eq("status", "open").is("held_recording_id", null);
  for (const t of stale ?? []) await changeActionState(ws, Number(t.id), { to: "closed", from: ["open"], reason: "closed" }, FROM_APP);
  await db().from("period_states").update({ approval_action_id: id }).eq("metric_id", metricId).eq("period_start", period).eq("held_for_range", true);
  if (!open || open.assignee_id !== assignee) await deliver({ kind: "task", actionId: id, senderId: asker, recipientId: assignee, source: { type: "workflow" } });
  if (!open) await announceJourney("value.approval_requested", metricId, period, { source: { type: "workflow" }, personId: sender });
  return id;
}

/** Closes the open range task of a period whose value now fits the range (the write released the hold in the same transaction). */
export async function closeRangeTask(ws: string, metricId: number, period: string, reason: "done" | "closed" = "done"): Promise<void> {
  const { data: open } = await db().from("actions").select("id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).eq("status", "open").not("held_recording_id", "is", null);
  for (const t of open ?? []) await changeActionState(ws, Number(t.id), { to: "closed", from: ["open"], reason }, FROM_APP);
}

/** Senders of values sent back in one group decision, counted, so each is told once instead of once per value. */
export type SentBackBatch = { metricName: string; bySender: Map<string, number> };

/** Tells each sender once how many of their values were sent back in a group decision, with the reason note. A failure to
 * tell never undoes the decision. The sender wrote the values, so naming their number discloses nothing. */
export async function noticeSentBack(ws: string, by: string, batch: SentBackBatch, comment: string): Promise<void> {
  for (const [sender, n] of batch.bySender) {
    const what = n === 1 ? "Your value" : `${n} of your values`;
    await deliverNotice(ws, { recipientId: sender, senderId: by, subject: `${what} for ${batch.metricName} ${n === 1 ? "was" : "were"} not approved`, text: `${what} for ${batch.metricName} ${n === 1 ? "was" : "were"} not approved: ${comment || "outside what this Metric allows"}. Send new values if it was a mistake.`, link: null }).catch((e) => console.error("The sender could not be told of rejected values:", e instanceof Error ? e.message : e));
  }
}

/** Approves or rejects a range task. The database decides under the period's row lock and refuses when the latest value is
 * no longer the one the task showed. Returns the words for the person. */
export async function decideRangeTask(ws: string, a: { id: number; metric_id: number; period_start: string; asker_id: string }, by: string, decision: "approve" | "reject", comment: string, who: { sender: string | null; enteredBy: string | null }, source: ChangeSource = FROM_APP, handBack = false, batch?: SentBackBatch): Promise<string> {
  if (by === who.sender) throw new Error("Nobody approves their own value. Ask someone else to approve it.");
  if (who.enteredBy && by === who.enteredBy) throw new Error("Nobody approves a value they entered. Ask someone else to approve it.");
  const metric = await metricOf(ws, a.metric_id);
  if (!metric || !(await mayDecide(ws, metric, by, who.sender, who.enteredBy))) throw new Error("This approval is not yours, or it is done.");
  const { data: answer, error } = await db().rpc("decide_range_hold", { p_action: a.id, p_by: by, p_decision: decision, p_reject_note: decision === "reject" ? `rejected: ${OUTSIDE_RANGE_REASON}` : null, p_hand_back: handBack });
  if (error) throw new Error("The decision could not be saved. Try again.");
  if (answer === "changed") {
    // Make the task again for the value now there (an old task, or one whose settle died, would otherwise stay open and keep the
    // re-check away); the person is still told, and the new task shows the new number.
    await settleRangeTask(ws, a.metric_id, a.period_start, Number.NaN, who.sender, who.enteredBy).catch((e) => console.error("The task of a changed value could not be made; the re-check makes it:", e instanceof Error ? e.message : e));
    throw new Error("The value changed. Look at it again.");
  }
  if (answer !== "approved" && answer !== "rejected") throw new Error("This value is not waiting for this approval.");
  await changeActionState(ws, a.id, { to: decision === "approve" ? "closed" : "answered", from: ["open"], reason: "done", guard: { purpose: "approval", assigneeId: by } }, source);
  const reason = comment.trim();
  const text = decision === "approve" ? (reason ? `Approved: ${reason}` : "Approved.") : `Rejected: ${comment}`;
  await insertSealed("thread_messages", ws, [{ action_id: a.id, author_id: by, body: text }]);
  // The reason stays in the Thread only, never a Value Note: the Thread may be limited to a Group, and a note would show on charts.
  const range = await rangeForWrite(ws, a.metric_id);
  await recordAudit(ws, by, { kind: decision === "approve" ? "value.approved_outside_range" : "approval.sent_back", object: { type: "metric", id: a.metric_id, name: metric.name }, details: { period: a.period_start, ...(decision === "approve" ? { range: rangeWords(range) } : {}) } });
  if (decision === "reject" && who.sender && batch) {
    // A group decision: counted here, told once per sender by the caller.
    batch.metricName = metric.name;
    batch.bySender.set(who.sender, (batch.bySender.get(who.sender) ?? 0) + 1);
  } else if (decision === "reject" && who.sender) {
    // Only that it was not approved: the sender may not see the Metric's range, so it is not named.
    await deliverNotice(ws, { recipientId: who.sender, senderId: by, subject: `Your value for ${metric.name} was not approved`, text: `Your value for ${metric.name} was not approved: ${comment || "it lies outside what this Metric allows"}. Send a new value if it was a mistake.`, link: null }).catch((e) => console.error("The sender could not be told of a rejected value:", e instanceof Error ? e.message : e));
  }
  return decision === "approve" ? (handBack ? "Approved. The Workflow checks it next." : "Approved; published.") : "Rejected; the value stays out of every number.";
}

/** Held periods of a Metric without an open task get one now (a Share or Group member was added, or the nightly pass): the
 * latest value of each is read and the task made for whoever now qualifies. Returns how many tasks it made. */
export async function recheckHeldPeriods(ws: string, metricId: number): Promise<number> {
  let made = 0;
  const locked = (await lockedKitThings(ws)).metric;
  // Paged by period, so that more than one page of held periods are all looked at (not only the first thousand).
  for (let after = "", page = 0; page < RECHECK_PAGES; page++) {
    let q = db().from("period_states").select("period_start, approval_for").eq("metric_id", metricId).eq("held_for_range", true).eq("state", "approval").is("approval_action_id", null).order("period_start").limit(RECHECK_PAGE);
    if (after) q = q.gt("period_start", after);
    const { data: held } = await q;
    if (!held?.length) break;
    for (const h of held) {
      const { data: open } = await db().from("actions").select("id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", h.period_start).eq("status", "open").not("held_recording_id", "is", null).maybeSingle();
      if (open) continue;
      const { data: rows } = await db().from("observations").select("id, value, value_sealed, entered_by").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", h.period_start).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
      const [latest] = (await openRows("observations", ws, (rows ?? []) as Record<string, unknown>[], "complete")) as { id: number; value: number | null; entered_by: string | null }[];
      if (!latest || latest.value === null) continue;
      if (await settleRangeTask(ws, metricId, h.period_start as string, Number(latest.value), (h.approval_for as string | null) ?? null, latest.entered_by, locked)) made++;
    }
    after = String(held[held.length - 1].period_start);
    if (held.length < RECHECK_PAGE) break;
  }
  return made + (await recheckHeldForecasts(ws, metricId));
}

/** The marker of every period of a Metric whose value was approved outside the allowed range, for one viewer: "approved
 * outside the allowed range (1 to 5) by Anna, 12 Dec". Empty for anyone who may not see the Metric (the range and the value
 * follow the Metric's visibility), and for a period whose value fits the range as it is now (widened, or a new value). */
export async function approvedOutsideMarkers(ws: string, viewer: string, metricId: number): Promise<{ period: string; text: string }[]> {
  const metric = await metricOf(ws, metricId);
  if (!metric || !(await visibleMetricIds(ws, viewer, [metric])).has(metricId)) return [];
  const range = await rangeForWrite(ws, metricId);
  if (!hasRange(range)) return [];
  const { data: states } = await db().from("period_states").select("period_start, outside_approved_by, outside_approved_at, outside_approved_recording_id").eq("metric_id", metricId).not("outside_approved_recording_id", "is", null);
  const out: { period: string; text: string }[] = [];
  for (const s of states ?? []) {
    const { data: rows } = await db().from("observations").select("id, value, value_sealed").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", s.period_start).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
    const [latest] = (await openRows("observations", ws, (rows ?? []) as Record<string, unknown>[], "display")) as { id: number; value: number | null }[];
    if (!latest || latest.value === null || (await latestRecordingId(metricId, s.period_start as string)) !== Number(s.outside_approved_recording_id) || judgeAgainstRange(range, Number(latest.value)).verdict === "inside") continue;
    // Through openNames: a Contact's name is sealed and must never show as ciphertext.
    const { data: whoRow } = await db().from("profiles").select("id, name").eq("id", s.outside_approved_by as string).maybeSingle();
    const [who] = await openNames(ws, whoRow ? [whoRow] : []);
    const day = new Date(s.outside_approved_at as string).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    out.push({ period: s.period_start as string, text: `approved outside the allowed range (${rangeWords(range)}) by ${(who?.name as string | undefined) ?? "someone"}, ${day}` });
  }
  return out;
}

/** What the sender of a value that waits is told: never the range, which they may not see. */
export const HELD_WORDS = " It lies outside what this Metric allows, so it waits for approval and is left out of the numbers until then.";

/** What follows a recorded value: a fitting one closes the open range task of its period; one outside the range gets its task
 * (asked of someone who sees the Metric). Returns the words for the sender, who is told only that the value waits, never the
 * range (they may not see the Metric). None of it can fail the value. */
export async function afterRecording(ws: string, metricId: number, period: string, data: { heldOutsideRange?: boolean; fitsRange?: boolean; after: number | string }, who: { sender: string | null; enteredBy?: string | null; preview: boolean }): Promise<string> {
  if (who.preview) return "";
  try {
    if (data.fitsRange) await closeRangeTask(ws, metricId, period);
    if (!data.heldOutsideRange) return "";
    await settleRangeTask(ws, metricId, period, Number(data.after), who.sender, who.enteredBy ?? null);
  } catch (e) {
    console.error("The approval of a value outside the range could not be settled:", e instanceof Error ? e.message : e);
  }
  return data.heldOutsideRange ? HELD_WORDS : "";
}

/** Held periods of every Metric in the Workspace without an open task get one now: someone joined a Group, or the nightly pass
 * runs. Only periods of the range hold are read; a failure for one Metric never stops the others. Returns how many tasks it made. */
export async function recheckWorkspaceHeld(ws: string, asOf?: string): Promise<number> {
  let made = 0;
  // Only periods with no task are looked at (one that has a task needs nothing), paged by Metric id so a long list of
  // already-asked periods can never keep the rest from being read.
  for (let after = 0, page = 0; page < RECHECK_PAGES; page++) {
    const { data } = await db().from("period_states").select("metric_id").eq("workspace_id", ws).eq("held_for_range", true).eq("state", "approval").is("approval_action_id", null).gt("metric_id", after).order("metric_id").limit(RECHECK_PAGE);
    if (!data?.length) break;
    for (const id of new Set(data.map((r) => Number(r.metric_id)))) {
      try { made += await recheckHeldPeriods(ws, id); } catch (e) { console.error("A held value could not be asked for approval:", e instanceof Error ? e.message : e); }
    }
    after = Math.max(...data.map((r) => Number(r.metric_id)));
    if (data.length < RECHECK_PAGE) break;
  }
  await holdOutsideRange(ws, asOf).catch((e) => console.error("Forecasts could not be judged:", e instanceof Error ? e.message : e));
  await reassignOwnForecastTasks(ws).catch((e) => console.error("Forecast approvals could not be reassigned:", e instanceof Error ? e.message : e));
  const { data: ahead } = await db().from("forecasts").select("metric_id").eq("workspace_id", ws).eq("held", true).is("approval_action_id", null).order("metric_id").limit(1000);
  for (const id of new Set((ahead ?? []).map((r) => Number(r.metric_id)))) {
    try { made += await recheckHeldForecasts(ws, id); } catch (e) { console.error("A held forecast could not be asked for approval:", e instanceof Error ? e.message : e); }
  }
  return made;
}

/** How many rows one look at held periods reads, and how many such looks one pass makes at most. */
const RECHECK_PAGE = 1000;
const RECHECK_PAGES = 50;

/** The hold a writer took before it wrote: its generation. What the period was before is kept by the database, in the row, from
 * inside the lock (a nested hold carries the first one's state forward), and given back by the release. */
type Held = { generation: number };

/** Step one of a Correction or an Undo: where the Metric has a range, the period is HELD FIRST, in one database step with no
 * read that could fail (the old task can no longer be decided either: the hold clears the period's task), and judged next.
 * Nothing is counted while it waits to be judged. Null when the Metric has no range (nothing changes for it). Throws when the
 * range cannot be read or the hold cannot be taken: the caller then refuses the change or holds without reading. */
async function holdFirst(ws: string, metricId: number, period: string, sender: string | null): Promise<Held | null> {
  if (!hasRange(await rangeForWrite(ws, metricId))) return null;
  return { generation: await holdUnread(ws, metricId, period, sender) };
}

/** Holds a period with no read of the value or the range (the one step that cannot depend on anything that may fail). */
async function holdPayload(ws: string, metricId: number, period: string, sender: string | null): Promise<{ approval_for: string | null; note: string }> {
  const sealed = await sealRow("period_states", ws, { metric_id: metricId, period_start: period, note: OUTSIDE_RANGE_REASON });
  return { approval_for: sender, note: String(sealed.note) };
}

async function holdUnread(ws: string, metricId: number, period: string, sender: string | null): Promise<number> {
  const { data, error } = await db().rpc("hold_period_now", { p_metric: metricId, p_period: period, p_hold: await holdPayload(ws, metricId, period, sender) });
  if (error || typeof data !== "number") throw new Error("The value could not be held. Try again.");
  return data;
}

/** Step two: the value now there is judged. Outside the range the period stays held and its old task is closed (an approval
 * given for another number can never approve this one) and a new one asked; inside, the hold is released under the same lock
 * and only if the latest value is still the one judged. Any failure leaves the period held. True when it is held. */
async function judgeHeld(ws: string, metricId: number, period: string, sender: string | null, first: Held, give: "after" | "was"): Promise<boolean> {
  const range = await rangeForWrite(ws, metricId);
  const recording = await latestRecordingId(metricId, period);
  const { data: rows, error: unread } = await db().from("observations").select("id, value, value_sealed, entered_by").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
  if (unread) throw new Error("The value could not be checked. Try again in a moment.");
  const [latest] = (await openRows("observations", ws, (rows ?? []) as Record<string, unknown>[], "complete")) as { value: number | null; entered_by: string | null }[];
  const outside = latest && typeof latest.value === "number" ? Boolean((await checkAgainstRange(ws, { metricId, period }, range, latest.value, sender)).hold) : false;
  if (outside) {
    // First: if the hold it was given has ended meanwhile (another value was approved), this value holds the period again.
    const { error: settled } = await db().rpc("settle_range_hold", { p_metric: metricId, p_period: period, p_generation: first.generation, p_hold: await holdPayload(ws, metricId, period, sender) });
    if (settled) throw new Error("The value could not be checked. Try again in a moment.");
    await closeRangeTask(ws, metricId, period, "closed");
    await settleRangeTask(ws, metricId, period, Number(latest!.value), sender, latest!.entered_by).catch((e) => console.error("The task of a held value could not be made; the re-check makes it:", e instanceof Error ? e.message : e));
    return true;
  }
  const { data: released, error } = await db().rpc("release_range_hold", { p_metric: metricId, p_period: period, p_recording: recording, p_generation: first.generation, p_give: give });
  if (error) throw new Error("The value could not be checked. Try again in a moment.");
  // Not released: another writer or a newer value is still to be judged, and the period stays held for it.
  if (released === false) return true;
  await closeRangeTask(ws, metricId, period);
  return false;
}

/** Before a Correction is written: the period is held (see holdFirst), or the Correction is refused when it cannot be.
 * Null for a Metric without a range. Pair with `judgeCorrected` once the value is written. */
export async function holdBeforeCorrection(ws: string, metricId: number, period: string, sender: string | null): Promise<unknown> {
  return holdFirst(ws, metricId, period, sender);
}

/** After a Correction is written: the value now there is judged like a new one and the period released or kept held. True
 * when it is held. An error leaves the period held, never counted. */
export async function judgeCorrected(ws: string, metricId: number, period: string, sender: string | null, first: unknown): Promise<boolean> {
  return judgeHeld(ws, metricId, period, sender, first as Held, "after");
}

/** A Correction that could not be written: its hold is lifted again, judging the value that is still there, and the period
 * is given back as it stood. Never throws; if it cannot, the period stays held (a person looks). */
export async function releaseAfterRefusedCorrection(ws: string, metricId: number, period: string, sender: string | null, first: unknown): Promise<void> {
  if (first) await judgeHeld(ws, metricId, period, sender, first as Held, "was").catch((e) => console.error("A refused Correction left its period held:", e instanceof Error ? e.message : e));
}

/** A value an Undo brought back is judged against the range like a new one: held first, then outside it the period waits
 * again for the range Approval and its task is settled; inside, it is released as it was. True when it was held, so the Workflow
 * does not release it. Fails closed: if the value cannot be checked the period is held without reading anything and the error
 * is not raised (a person looks at it); a failure after the hold is raised and leaves it held. */
export async function holdRestoredIfOutside(ws: string, metricId: number, period: string, sender: string | null): Promise<boolean> {
  let first: Held | null;
  try {
    first = await holdFirst(ws, metricId, period, sender);
  } catch (e) {
    console.error("A restored value could not be checked against the range; its period is held:", e instanceof Error ? e.message : e);
    await holdUnread(ws, metricId, period, sender);
    return true;
  }
  if (!first) return false;
  return judgeHeld(ws, metricId, period, sender, first, "was");
}

/** Puts a period back under the range hold when the hand-back to the Workflow did not take it on: the Approval of the range
 * was given, the Workflow could not judge the value, and the period would otherwise wait with no task. */
export async function restoreHold(ws: string, metricId: number, period: string, sender: string | null, enteredBy: string | null, value: number): Promise<void> {
  const { data: st } = await db().from("period_states").select("state, held_for_range, approval_action_id, approval_step, note, outside_approved_recording_id").eq("metric_id", metricId).eq("period_start", period).maybeSingle();
  if (!st || st.state !== "approval" || st.held_for_range || st.approval_action_id !== null) return;
  const recording = await latestRecordingId(metricId, period);
  // Only the hand-back's own mark: the range approval just ended the hold (no step, no note, bound to this very value). A
  // Workflow that waits with no task on purpose (no Approver can see it) writes a note and is left alone, so it is not asked again.
  if (recording === null || st.approval_step !== null || st.note !== null || Number(st.outside_approved_recording_id) !== recording) return;
  const sealed = await sealRow("period_states", ws, { metric_id: metricId, period_start: period, note: OUTSIDE_RANGE_REASON });
  const { data } = await db().rpc("hold_period_for_range", { p_metric: metricId, p_period: period, p_recording: recording, p_hold: { approval_for: sender, note: String(sealed.note) } });
  if (data === true) await settleRangeTask(ws, metricId, period, value, sender, enteredBy);
}

/** The Metrics a Group can see through a Share get their held periods looked at again: someone joined the Group. Bounded and ordered. */
export async function recheckForGroup(ws: string, groupId: number): Promise<number> {
  let made = 0;
  for (let after = 0, page = 0; page < RECHECK_PAGES; page++) {
    const { data } = await db().from("shares").select("object_id").eq("workspace_id", ws).eq("object_type", "metric").eq("group_id", groupId).gt("object_id", after).order("object_id").limit(200);
    if (!data?.length) break;
    for (const r of data) {
      try { made += await recheckHeldPeriods(ws, Number(r.object_id)); } catch (e) { console.error("A held value could not be asked for approval:", e instanceof Error ? e.message : e); }
    }
    after = Math.max(...data.map((r) => Number(r.object_id)));
    if (data.length < 200) break;
  }
  return made;
}
