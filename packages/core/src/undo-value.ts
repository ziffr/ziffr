/**
 * Undo (GLOSSARY: Undo): a sender takes back their latest value for a Metric and period within 24 hours, and what was
 * there before is restored. The database decides and restores in one transaction (undo_value); this module checks the
 * Actor, says a refusal in plain words and does what follows.
 */
import { visibleMetricIds } from "./access";
import { eventForChange } from "./action-state";
import { assertScope, Refused, type Actor, type KeyActor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { openRows } from "./sealed-columns";
import { FROM_APP, queueWebhookEvent, type ChangeSource } from "./webhook-events";
import { rejudgeRestored } from "./workflow-engine";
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
  approved: "Someone else has approved this value. Propose a Correction instead.",
  being_decided: "This value is being decided right now. Try again in a moment.",
  corrected: "A Correction has been made for this period, so the value cannot be undone.",
  changed: "The value has changed since, so it cannot be undone. Propose a Correction instead.",
} as const;

/** A code of {@link UNDO_REFUSALS}. */
export type UndoRefusal = keyof typeof UNDO_REFUSALS;

/** What an Undo answers. `value` is left out for an Access Key that may not read values. */
export type Undone = { metric: string; period: string; empty: boolean; value?: number | null };

type Answer = { refused?: UndoRefusal; empty?: boolean; rejudge?: boolean; closed?: { id: number; from: "open" | "answered" }[] };

const refuse = (code: UndoRefusal) => new Refused(UNDO_REFUSALS[code]);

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

  const recordings = db().from("value_recordings").select("id, op").eq("workspace_id", ws).eq("metric_id", metric.id).eq("period_start", period);
  const { data: found, error: unread } = await (recording === undefined ? recordings.order("id", { ascending: false }).limit(1) : recordings.eq("id", recording));
  if (unread) broke(NOT_UNDONE, unread);
  const mine = found?.[0];
  if (!mine) throw refuse("not_found");

  const key = "key" in actor && actor.key ? actor.key : null;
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
    return (await openRows("observations", ws, (rows ?? []) as Record<string, unknown>[]))[0];
  };
  const restored = answer.empty ? undefined : await current();
  // The restored total of an addition may be one its sender must not be told (#1524).
  if (answer.rejudge && typeof restored?.submitter_id === "string") await rejudgeRestored(metric.id, period, restored.submitter_id, { withheld: mine.op === "add" });
  const done: Undone = { metric: slug, period, empty: Boolean(answer.empty) };
  // A key that cannot read values learns nothing new.
  if (!key || key.scopes.includes("metrics:read")) done.value = typeof restored?.value === "number" ? restored.value : null;
  return done;
}
