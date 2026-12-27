/**
 * Undo (GLOSSARY: Undo): a sender takes back their latest value for a Metric and period within 24 hours, and what was
 * there before is restored. The database decides and restores in one transaction (undo_value); this module checks the
 * Actor, says a refusal in plain words and does what follows.
 */
import { combinesValues } from "./metric-choices";
import { heldPeriods } from "./workspace-data";
import { deleteForecast, latestForecast } from "./forecast-values";
import { visibleMetricIds } from "./access";
import { eventForChange } from "./action-state";
import { assertScope, Refused, type Actor, type KeyActor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { openRows } from "./sealed-columns";
import { FROM_APP, queueWebhookEvent, type ChangeSource } from "./webhook-events";
import { rejudgeRestored } from "./workflow-engine";
import { holdRestoredIfOutside } from "./range-hold";
import { getMetrics } from "./workspace-data";

/** Why a value cannot be undone, by the code the database answers. */
export const UNDO_REFUSALS = {
  not_found: "There is no value of yours to undo for this period.",
  undone: "This value is already undone.",
  not_latest: "Another value has arrived since. Only the latest value can be undone.",
  too_late: "A value can be undone for 24 hours. Propose a Correction instead.",
  filled_in: "A value entered for someone else cannot be undone. Propose a Correction instead.",
  imported: "An imported value cannot be undone. Propose a Correction instead.",
  breakdown: "A value with a Breakdown cannot be undone yet. Propose a Correction instead.",
  unchanged: "This value changed nothing, so there is nothing to undo.",
  archived: "This Metric is archived. Restore it first.",
  locked: "This period is locked. Propose a Correction instead.",
  folded: "The readings of this value were folded into one figure. Propose a Correction instead.",
  condensed: "That value can no longer be taken back: the older values it replaced were already condensed.",
  approved: "Someone else has approved this value. Propose a Correction instead.",
  being_decided: "This value is being decided right now. Try again in a moment.",
  corrected: "A Correction has been made for this period, so the value cannot be undone.",
  changed: "The value has changed since, so it cannot be undone. Propose a Correction instead.",
  not_submitter: "You no longer submit values for this Metric. Propose a Correction instead.",
  unavailable: "This value can no longer be undone. Propose a Correction instead.",
} as const;

/** A code of {@link UNDO_REFUSALS}. */
export type UndoRefusal = keyof typeof UNDO_REFUSALS;

/** What an Undo answers. `empty` (no value is left) and `value` are left out for an Access Key that may not read values:
 * both can tell what others sent. */
export type Undone = { metric: string; period: string; empty?: boolean; value?: number | null };

type Answer = { refused?: UndoRefusal; empty?: boolean; rejudge?: boolean; closed?: { id: number; from: "open" | "answered" }[] };

/** Refusals that tell what others did with the period. A key that may not read values gets one answer for all of them. */
const SAYS_OF_OTHERS: ReadonlySet<UndoRefusal> = new Set(["not_found", "not_latest", "changed", "approved", "locked", "folded", "condensed", "being_decided", "corrected", "filled_in", "breakdown", "unchanged"]);

/** Keeps the database's words in the log; the person is told in Ziffr's own. */
function broke(words: string, cause: unknown): never {
  console.error("Undo:", cause);
  throw new Error(words);
}
const NOT_UNDONE = "The value could not be undone. Try again.";

/**
 * Undoes the Actor's own latest value of a Metric for one period. `recording` names the value the person was shown, so
 * that two presses never undo two values. An Access Key undoes only what it sent itself.
 */
export async function undoValue(actor: Actor | KeyActor, input: { metric: string; period: string; recording?: number }, source: ChangeSource = FROM_APP): Promise<Undone> {
  assertScope(actor, "values:submit");
  refuseInDemo(actor);
  const key = "key" in actor && actor.key ? actor.key : null;
  // A key that cannot read values learns nothing new, neither from a refusal nor from the answer.
  const reads = !key || key.scopes.includes("metrics:read");
  const refuse = (code: UndoRefusal) => new Refused(UNDO_REFUSALS[!reads && SAYS_OF_OTHERS.has(code) ? "unavailable" : code]);
  const { metric: slug, period, recording } = input;
  const day = typeof period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(period) ? new Date(`${period}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== period) throw new Refused("Give the period as a date, like 2026-01-01.");
  if (recording !== undefined && (!Number.isSafeInteger(recording) || recording < 1)) throw refuse("not_found");
  const ws = actor.workspaceId;
  // A Metric the person may not see is answered as one that is not there.
  const metrics = await getMetrics(ws);
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  const metric = metrics.find((m) => m.slug === slug && visible.has(m.id));
  if (!metric) throw refuse("not_found");

  // A forecast (spec 0131) has no recording: its own row is taken back, and only by the person or key that sent it.
  const { count: actuals, error: uncounted } = await db().from("value_recordings").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period);
  if (uncounted) broke(NOT_UNDONE, uncounted);
  const ahead = actuals ? null : await latestForecast(ws, metric.id, period);
  if (ahead) {
    const theirs = ahead.submitterId === actor.personId && (!ahead.enteredBy || ahead.enteredBy === actor.personId) && (!key || ahead.accessKeyId === Number(key.id));
    if (!theirs) throw refuse("not_found");
    const { data: own, error: untold } = await db().from("tokens").select("code").eq("workspace_id", ws).eq("metric_id", metric.id).eq("submitter_id", actor.personId).is("stands_in_for", null).limit(1);
    if (untold) broke(NOT_UNDONE, untold);
    if (!own?.length) throw refuse("not_submitter");
    // The same refusals as an actual value's Undo (the database's undo_value): each read stops on an error.
    if (metric.archived_at) throw refuse("archived");
    const { data: state, error: unstated } = await db().from("period_states").select("state").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).maybeSingle();
    if (unstated) broke(NOT_UNDONE, unstated);
    if (state?.state === "locked") throw refuse("locked");
    // Someone approved it: it is no longer the sender's alone to take back.
    if (ahead.approvedBy) throw refuse("approved");
    const { count: corrections, error: unasked } = await db().from("thread_messages").select("id, actions!inner(metric_id, period_start)", { count: "exact", head: true })
      .eq("workspace_id", ws).eq("correction_status", "accepted").eq("actions.metric_id", metric.id).eq("actions.period_start", period);
    if (unasked) broke(NOT_UNDONE, unasked);
    if (corrections) throw refuse("corrected");
    // The same window as for a value, and the very forecast the person was shown when they name one.
    if (Date.now() - new Date(ahead.createdAt).getTime() > 24 * 3600_000 || (recording !== undefined && recording !== ahead.seq)) throw refuse("not_found");
    // Refused when somebody approved it in the meantime.
    if (!(await deleteForecast(ws, ahead))) throw refuse("changed");
    const left = await latestForecast(ws, metric.id, period);
    // A held figure is not told to a Guest (or anyone without a place in the Workspace).
    const hidden = !["owner", "admin", "member"].includes(actor.role) && (await heldPeriods(ws, metric.id)).has(period);
    return reads ? { metric: slug, period, empty: !left, value: hidden ? null : (left && !left.unreadable.value ? left.value : null) } : { metric: slug, period };
  }

  const recordings = db().from("value_recordings").select("id, op, sender_id, access_key_id").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period);
  const { data: found, error: unread } = await (recording === undefined ? recordings.order("id", { ascending: false }).limit(1) : recordings.eq("id", recording));
  if (unread) broke(NOT_UNDONE, unread);
  const mine = found?.[0];
  if (!mine) throw refuse("not_found");

  // Ownership comes first: whatever is not the caller's own (for a key, not sent by that key) is answered as no value,
  // before anything else is looked at. The database checks the same again.
  if (mine.sender_id !== actor.personId || (key && Number(mine.access_key_id) !== Number(key.id))) throw refuse("not_found");
  // Whoever undoes still submits the Metric, with their own Token and not one held as a Stand-in, as for sending.
  const { data: tokens, error: untold } = await db().from("tokens").select("code").eq("workspace_id", ws).eq("metric_id", metric.id).eq("submitter_id", actor.personId).is("stands_in_for", null).limit(1);
  if (untold) broke(NOT_UNDONE, untold);
  if (!tokens?.length) throw refuse("not_submitter");
  const { data, error } = await db().rpc("undo_value", {
    p_workspace: ws, p_metric: metric.id, p_period: period, p_recording: mine.id, p_person: actor.personId, p_access_key: key ? Number(key.id) : null,
  });
  if (error) broke(NOT_UNDONE, error);
  const answer = data as Answer;
  if (answer.refused) throw refuse(answer.refused);

  // The database closed the period's Approvals and Self-checks; their Webhook events are the ones any closing queues.
  for (const task of answer.closed ?? []) {
    const event = eventForChange("task", task.from, "closed", "closed");
    if (event) await queueWebhookEvent(ws, event.type, source, { actionId: task.id, metricId: metric.id, period, threadMessageId: null, reason: event.reason });
  }
  const current = async () => {
    const { data: rows, error: failed } = await db().from("observations").select("id, value, value_sealed, submitter_id")
      .eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
    if (failed) broke("The value is undone, but the period could not be read again.", failed);
    return (await openRows("observations", ws, (rows ?? []) as Record<string, unknown>[], "display"))[0];
  };
  const restored = answer.empty ? undefined : await current();
  // The restored total of an addition may be one its sender must not be told (#1524).
  if (answer.rejudge && typeof restored?.submitter_id === "string") {
    // The value is undone whatever happens here. The period stays held as not approved and a Workflow run looks again.
    // Before the Workflow looks: a restored value outside the range is held again, and an error here is not swallowed.
    if (await holdRestoredIfOutside(ws, metric.id, period, restored.submitter_id)) return reads ? { metric: slug, period, empty: false, value: typeof restored.value === "number" ? restored.value : null } : { metric: slug, period };
    await rejudgeRestored(metric.id, period, restored.submitter_id, { withheld: mine.op === "add" || combinesValues(metric) }).catch((e) => console.error("Undo: the restored value could not be checked yet:", e));
  }
  if (!reads) return { metric: slug, period };
  return { metric: slug, period, empty: Boolean(answer.empty), value: typeof restored?.value === "number" ? restored.value : null };
}
