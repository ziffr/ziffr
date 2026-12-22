// The one place an Action's state changes (GLOSSARY: Action, Webhook; spec 0034, "One state change, one event"). Every
// way in goes through `changeActionState`: the app, each Connector's inbound (email, Slack, Telegram), a Workflow step
// and the system's own closes. It changes the row with one conditional update (`change_action_status`, `where status = <the status it read>`; a database trigger refuses any other change of the state),
// and only the call that really changed the row writes the send rows for Webhooks, so a change made twice (two
// channels at once, a retry) is one event and the later call is a no-op. A test greps the core for any other writer of
// `actions.status`, so a new channel cannot bypass this. Security: callers decide who may change what (`guard` only
// narrows further); a Workspace is checked in the same statement, and nothing here reads a Workspace's words.
import { db } from "./db";
import { REPLIES_PER_KEY_CREATOR_PER_DAY } from "./ask-limits";
import { insertSealed } from "./sealed-columns";
import { track } from "./analytics";
import { checkFinishedPeriod } from "./send-snapshot";
import { FROM_APP, queueWebhookEvent, type ChangeSource, type DoneReason } from "./webhook-events";
import type { WebhookEvent } from "./webhooks";

/** The three states of an Action. */
export type ActionStatus = "open" | "answered" | "closed";

/** Which Actions a change may apply to, by what the Action is for: a plain one, an Escalation, an Approval, a Self-check or a Checklist Task. */
export type PurposeRule = "any" | "approval" | "plain" | "plain_or_escalation" | "not_self_check" | "approval_or_self_check" | "checklist";

/** One change of state, with the guards the row must meet and what to tell Webhooks. */
export type StateChange = {
  to: ActionStatus;
  /** The statuses it may change from; every other one when left out. */
  from?: ActionStatus[];
  /** Why it is done, for `action.done`; worked out from the change when left out. */
  reason?: DoneReason;
  guard?: { assigneeId?: string; askerId?: string; kind?: "task" | "question"; purpose?: PurposeRule };
  /** The Thread message that came with the change (a reply that answered): its text goes with the event. */
  messageId?: number | null;
  /** The person whose act this is: the change is then written as one status line in the Thread. Left out for the system's
   * own closes, and where the caller already writes the line or the person's words (an approval, a note). */
  line?: StatusLine;
  /** Work the change depends on, done once the row has changed and before anyone is told: when it throws, the Action
   * goes back to the state it was in, nothing is sent, and the error is thrown on. */
  whileHeld?: () => Promise<void>;
};

/** A short line in the Thread saying who changed an Action's state: not a reply, so it answers, tells and sends nothing.
 * `text` and `via` are for a Webhook or a key; the words follow from the change when `text` is left out. */
export type StatusLine = { by: string; text?: string; via?: string; viaWebhookId?: string; /** Came through a key: written only within the day's limit. */ limited?: boolean };

/** Writes a status line. The Thread's own visibility covers it. A line that cannot be saved never undoes the change. */
export async function writeStatusLine(workspaceId: string, actionId: number, line: StatusLine & { text: string }): Promise<void> {
  try {
    // A key could mark done and reopen without end and push the replies out of the Thread: above the day's limit the line
    // is left out, the change itself stays. Counted before the insert, so a few at the same moment may slip past.
    if (line.limited) {
      const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
      const { count } = await db().from("thread_messages").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("author_id", line.by).eq("status_line", true).not("via", "is", null).is("via_webhook_id", null).gte("created_at", since);
      if ((count ?? 0) >= REPLIES_PER_KEY_CREATOR_PER_DAY) return;
    }
    await insertSealed("thread_messages", workspaceId, [{ action_id: actionId, author_id: line.by, body: line.text, via: line.via ?? null, via_webhook_id: line.viaWebhookId ?? null, status_line: true }]);
  } catch (e) {
    console.error("The status line of an Action could not be saved:", actionId, e instanceof Error ? e.message : e);
  }
}

type Row = { id: number; kind: "task" | "question"; status: ActionStatus; purpose: string | null; asker_id: string; assignee_id: string; metric_id: number | null; period_start: string; workflow_id: number | null };

const purposeFits = (purpose: string | null, rule: PurposeRule) =>
  rule === "any" || (rule === "plain" && purpose === null) || (rule === "plain_or_escalation" && (purpose === null || purpose === "escalation"))
  || (rule === "checklist" && purpose === "checklist") || (rule === "approval" && purpose === "approval") || (rule === "not_self_check" && purpose !== "self_check") || (rule === "approval_or_self_check" && (purpose === "approval" || purpose === "self_check"));

/** The event a change makes, or none. A Task that reaches done or closed is `action.done` once (it is not again when the
 * asker closes what was done); a Question answered is `action.answered`, and closed is `action.done`; a reopen is `action.updated`. */
export function eventForChange(kind: "task" | "question", from: ActionStatus, to: ActionStatus, reason?: DoneReason): { type: WebhookEvent; reason: DoneReason | null } | null {
  if (to === "open") return { type: "action.updated", reason: null };
  if (kind === "task") {
    if (from === "answered") return null;
    return { type: "action.done", reason: reason ?? (to === "answered" ? "done" : "closed") };
  }
  if (to === "answered") return { type: "action.answered", reason: null };
  return { type: "action.done", reason: reason ?? (from === "answered" ? "answered" : "closed") };
}

/** Changes one Action of one Workspace and tells the Webhooks, once. `changed` is true only for the call that made the
 * change; `status` is the state the Action is in afterwards (null when there is no such Action here); `refused` is true
 * when the Action is not there or does not fit the guard (a repeat is not a refusal). Neither changes or sends anything. */
export async function changeActionState(workspaceId: string, actionId: number, change: StateChange, source: ChangeSource = FROM_APP): Promise<{ changed: boolean; status: ActionStatus | null; refused: boolean }> {
  const { data } = await db().from("actions").select("id, kind, status, purpose, asker_id, assignee_id, metric_id, period_start, workflow_id").eq("id", actionId).eq("workspace_id", workspaceId).maybeSingle();
  const row = data as Row | null;
  if (!row) return { changed: false, status: null, refused: true };
  const g = change.guard ?? {};
  const allowed = (change.from ?? (["open", "answered", "closed"] as ActionStatus[]).filter((s) => s !== change.to));
  if ((g.assigneeId !== undefined && g.assigneeId !== row.assignee_id) || (g.askerId !== undefined && g.askerId !== row.asker_id)
    || (g.kind !== undefined && g.kind !== row.kind) || !purposeFits(row.purpose, g.purpose ?? "any")) return { changed: false, status: row.status, refused: true };
  // Not a state it may change from (already there, or moved on): a repeat, not a refusal.
  if (!allowed.includes(row.status)) return { changed: false, status: row.status, refused: false };
  // One conditional update: the row must still be as it was read, so two calls at once change it once.
  // The database's one writer of the state (a trigger refuses every other): true only when the row was still as read.
  const { data: done } = await db().rpc("change_action_status", { p_workspace: workspaceId, p_id: row.id, p_from: row.status, p_to: change.to, p_asker: row.asker_id, p_assignee: row.assignee_id });
  if (done !== true) {
    const { data: now } = await db().from("actions").select("status").eq("id", row.id).eq("workspace_id", workspaceId).maybeSingle();
    return { changed: false, status: (now?.status as ActionStatus | undefined) ?? null, refused: false };
  }
  try {
    await change.whileHeld?.();
  } catch (e) {
    const { data: back } = await db().rpc("change_action_status", { p_workspace: workspaceId, p_id: row.id, p_from: change.to, p_to: row.status, p_asker: row.asker_id, p_assignee: row.assignee_id });
    if (back !== true) console.error("An Action could not be put back to the state it was in:", row.id);
    throw e;
  }
  if (change.line) await writeStatusLine(workspaceId, row.id, { ...change.line, text: change.line.text ?? (change.to === "open" ? "Reopened." : change.to === "answered" || change.reason === "done" ? "Marked done." : "Closed.") });
  const event = eventForChange(row.kind, row.status, change.to, change.reason);
  // Webhooks hear nothing of a Checklist Task (spec 0045): their events name a Metric (queueWebhookEvent).
  if (event) await queueWebhookEvent(workspaceId, event.type, source, { actionId: row.id, metricId: row.metric_id, period: row.period_start, threadMessageId: change.messageId ?? null, reason: event.reason });
  // A Checklist Task ticked off (or closed) may finish its Workflow's period (spec 0045); never undoes the change.
  if (change.to === "closed" && row.purpose === "checklist" && row.workflow_id) await checkFinishedPeriod(workspaceId, row.workflow_id, row.period_start);
  // Closed by a person's act (the asker, the Assignee ticking off a Task, an approval decided), not by the system or a Workflow closing what it made.
  if (change.to === "closed" && source.type !== "system" && source.type !== "workflow") track({ personId: null, workspaceId }, "action_resolved");
  return { changed: true, status: change.to, refused: false };
}

/** The Actions a system or Workflow close applies to. */
export type CloseWhere = { ids?: number[]; metricId?: number; period?: string; kind?: "task" | "question"; purposes?: ("approval" | "self_check" | "escalation")[]; /** The states that count as not closed yet; only `open` when left out. */ statuses?: ("open" | "answered")[] };

/** Closes every Action of a Workspace that is not closed yet (open, unless `where.statuses` says more) and fits `where`, one by one
 * through `changeActionState`, so each fires its own event once. Returns how many it closed. */
export async function closeActions(workspaceId: string, where: CloseWhere, source: ChangeSource, reason: DoneReason): Promise<number> {
  let q = db().from("actions").select("id").eq("workspace_id", workspaceId).in("status", where.statuses ?? ["open"]);
  if (where.ids) q = q.in("id", where.ids);
  if (where.metricId !== undefined) q = q.eq("metric_id", where.metricId);
  if (where.period !== undefined) q = q.eq("period_start", where.period);
  if (where.kind !== undefined) q = q.eq("kind", where.kind);
  if (where.purposes) q = q.in("purpose", where.purposes);
  const { data } = await q.order("id");
  let closed = 0;
  for (const a of data ?? []) if ((await changeActionState(workspaceId, a.id as number, { to: "closed", reason }, source)).changed) closed++;
  return closed;
}

/** Tells the Webhooks that chose `action.created` that an Action was given to someone. Called when its Delivery is
 * made, whichever way the Action was made (asked in the app, a Workflow's question, an Approval or a Self-check). */
export async function announceNewAction(actionId: number, source: ChangeSource): Promise<void> {
  const { data } = await db().from("actions").select("workspace_id, metric_id, period_start").eq("id", actionId).maybeSingle();
  if (data) await queueWebhookEvent(data.workspace_id as string, "action.created", source, { actionId, metricId: data.metric_id as number | null, period: data.period_start as string });
}
