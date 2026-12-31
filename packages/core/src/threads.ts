// Thread replies (GLOSSARY: Thread, Correction), wherever they are written: in Ziffr or answered through a Connection.
// Every function looks the Action up in one Workspace only.
import { disputedByCorrection } from "./connectors/types";
import { db } from "./db";
import { track } from "./analytics";
import { insertSealed, reserveIds, sealRow } from "./sealed-columns";
import { Refused } from "./actor";
import { assertStepFor } from "./rating-values";
import { assertPeriodTaken } from "./period-taken";
import { REPLIES_PER_KEY_CREATOR_PER_DAY } from "./ask-limits";
import { deliver } from "./deliveries";
import { changeActionState, writeStatusLine } from "./action-state";
import { FROM_APP, queueWebhookEvent, type ChangeSource } from "./webhook-events";
import { announceJourney } from "./webhook-announce";
import type { ConnectorId } from "./connectors/index";

/** Who takes part in an Action: asker, assignee and the metric's owner. Only they reply. */
export async function participants(ws: string, actionId: number) {
  const { data: a } = await db().from("actions").select("id, asker_id, assignee_id, previous_assignee_id, status, kind, purpose, metric_id, period_start, metrics(owner_id)").eq("id", actionId).eq("workspace_id", ws).maybeSingle();
  if (!a) return null;
  // A Checklist Task has no Metric and so no Metric owner: its Workflow's owner is its asker.
  return { ...a, owner_id: (a.metrics as unknown as { owner_id: string } | null)?.owner_id ?? a.asker_id };
}

/** Saves a reply made through a key unless the day's limit is used up, counting and saving in one database transaction
 * (`reply_within_limit`), so replies made at the same moment cannot all pass the count. The words are sealed here as insertSealed does.
 * A count that cannot be made refuses. Returns the new message's id. */
async function insertReplyWithinLimit(ws: string, row: Record<string, unknown>): Promise<number> {
  const [id] = await reserveIds("thread_messages", 1);
  const sealedRow = await sealRow("thread_messages", ws, { ...row, id, workspace_id: ws });
  const { data, error } = await db().rpc("reply_within_limit", { p_row: sealedRow, p_limit: REPLIES_PER_KEY_CREATOR_PER_DAY });
  const r = data as { id?: number | string; refused?: string; count?: number } | null;
  if (error || !r) throw new Error("The reply could not be sent.");
  if (r.refused) throw new Refused(`You have replied ${r.count} times today this way; try again tomorrow.`);
  if (r.id === undefined) throw new Error("The reply could not be sent.");
  return Number(r.id);
}

/** How confirmSelfCheck begins when it asked an Approver instead. */
const PASSED_ON = "Someone else can approve it now";

/** What a reply did: decided or ticked off its task, or was posted as words (with a proposed Correction, if any). */
export type ReplyDid = "approved" | "sent_back" | "done" | "confirmed" | "passed_on" | "corrected" | "posted";

/** Adds a reply and tells the others, through each one's Connector. On an approval task, "approve" or
 * "send back: …" from the approver decide it, from Ziffr or from Slack, email or WhatsApp. On a Self-check,
 * "confirm" or "Correction: <value>" from the submitter it is for decide it the same way. `commands` is false for words that
 * are only words (a program's reply, a Webhook's). `opts.via` names the Webhook a reply came through (shown as "via <name>");
 * `opts.keepState` adds the message without moving the Action to answered. Returns what the words did. */
export async function postReply(ws: string, actionId: number, authorId: string, body: string, correction: number | null, source: ChangeSource = FROM_APP, commands = true, opts: { via?: string; viaWebhookId?: string; keepState?: boolean; /** A reply through an Access Key: saved only within the day's limit (REPLIES_PER_KEY_CREATOR_PER_DAY). */ limited?: boolean; /** Put before the saved words only (not the message to the other person): "Marked done: ". */ prefix?: string } = {}): Promise<{ did: ReplyDid; metricId: number | null; /** The engine's own words for a decision. */ said?: string }> {
  const a = await participants(ws, actionId);
  // Whom a Checklist Task was handed on from keeps answering it only while they are still in the Workspace.
  const handedFrom = a?.previous_assignee_id === authorId && (await db().from("memberships").select("user_id").eq("workspace_id", ws).eq("user_id", authorId).maybeSingle()).data ? authorId : null;
  if (!a || ![a.asker_id, a.assignee_id, a.owner_id, handedFrom].includes(authorId)) throw new Error("Only the people on this thread can reply.");
  // After the participant check, so an outsider learns nothing of the Scale: a Correction proposed for a Rating is a Step of it, or it is not proposed (spec 0122).
  if (correction !== null && a.metric_id) {
    await assertStepFor(ws, a.metric_id as number, correction);
    // Refused before the message is saved: an accepted one would put a value on the period (spec 0131).
    await assertPeriodTaken(ws, a.metric_id as number, a.period_start as string);
  }
  // The engine names the next Approver by account id, and a reply goes out by mail or chat: nobody is named there.
  const did = (what: ReplyDid, said?: string) => ({ did: what, metricId: (a.metric_id as number | null) ?? null, ...(said === undefined ? {} : { said: unnamed(said) }) });
  // `commands` is false for a program's reply (API, MCP): its words are only words. "approve", "send back", "confirm" and
  // a Correction decide a value only from the channels a person uses, never through a scope that cannot (ticket #427).
  // Words that dispute the value without a number that could be taken ("approved, correction: 4300") approve and confirm
  // nothing: they are posted as words. The app's path comes here without parseReply, so it is checked here.
  const disputed = correction === null && disputedByCorrection(body) !== undefined;
  if (commands && a.purpose === "approval" && a.assignee_id === authorId && a.status === "open" && correction === null) {
    const { approve, sendBack } = await import("./workflow-engine");
    // "approved: the new price list explains it": the words after it are the reason, kept with a held value (one line).
    const ok = body.match(/^\s*approved?\b[ \t]*[:,\-\u2013\u2014]?[ \t]*([^\n]*)/i);
    if (ok && !disputed) { return did("approved", await approve(ws, actionId, authorId, source, ok[1]!.trim())); }
    const back = body.match(/^\s*send back\s*:?\s*([\s\S]*)$/i);
    if (back) { return did("sent_back", await sendBack(ws, actionId, authorId, back[1].trim().slice(0, 1000), source)); }
  }
  // A Checklist Task is ticked off by "done" (the rest of the words are the note), from Ziffr, email, Slack or Telegram; any other
  // reply is only words: the Task stays open until it is ticked off (spec 0045).
  if (commands && a.purpose === "checklist" && a.assignee_id === authorId && a.status === "open") {
    // Only "done" on a line of its own, or "done:" and the note: "Done? Not yet" is only words.
    const done = body.match(/^\s*(?:done|erledigt)[.!]?[ \t]*(?::[ \t]*([\s\S]*)|\r?\n([\s\S]*))?$/i);
    if (done && await finishTask(ws, actionId, authorId, source, done[1] ?? done[2])) return did("done");
  }
  if (commands && a.purpose === "self_check" && a.assignee_id === authorId && a.status === "open") {
    const { confirmSelfCheck, correctSelfCheck } = await import("./workflow-engine");
    if (correction !== null) { return did("corrected", await correctSelfCheck(ws, actionId, authorId, correction, source)); }
    if (!disputed && /^\s*(confirm(ed)?|yes)\b/i.test(body)) {
      const said = await confirmSelfCheck(ws, actionId, authorId, source);
      // With someone else to approve it by now, confirming decides nothing.
      return did(said.startsWith(PASSED_ON) ? "passed_on" : "confirmed", said);
    }
  }
  const row = {
    action_id: actionId,
    author_id: authorId,
    body: (opts.prefix ?? "") + (body || (correction !== null ? "Proposing a correction." : "…")),
    correction_value: correction,
    correction_status: correction !== null ? "proposed" : null,
    via: opts.via ?? null,
    via_webhook_id: opts.viaWebhookId ?? null,
  };
  const [message] = opts.limited ? [{ id: await insertReplyWithinLimit(ws, row) }] : await insertSealed("thread_messages", ws, [row]);
  const messageId = Number(message?.id) || null;
  if (correction !== null && a.metric_id && a.period_start) await announceJourney("correction.proposed", a.metric_id, a.period_start, { source, personId: authorId, threadMessageId: messageId });
  // A comment is a reply in a Thread; "on" says what the Thread is about, no more (Metric and period, a Metric, or neither).
  track({ personId: authorId, workspaceId: ws }, "comment_posted", { on: a.metric_id && a.period_start ? "value" : a.metric_id ? "metric" : "other" });
  // The Assignee replying moves an open Action to answered; not an Approval or Self-check, which only their own
  // commands decide: answered, it could no longer be decided and the value would wait for good. The change tells the
  // Webhooks (with the reply); a reply that changes no state is an update of its own.
  const moved = !opts.keepState && a.assignee_id === authorId && a.status === "open" && a.purpose !== "approval" && a.purpose !== "self_check" && a.purpose !== "checklist"
    ? await changeActionState(ws, actionId, { to: "answered", from: ["open"], guard: { assigneeId: authorId, purpose: "plain_or_escalation" }, messageId }, source)
    : null;
  if (!moved?.changed) {
    await db().from("actions").update({ updated_at: new Date().toISOString() }).eq("id", actionId).eq("workspace_id", ws);
    await queueWebhookEvent(ws, "action.updated", source, { actionId, metricId: a.metric_id, period: a.period_start, threadMessageId: messageId });
  }
  const other = authorId === a.assignee_id ? a.asker_id : a.assignee_id;
  // A reply that came through a Webhook says so to the asker too: the author is the assignee, the words may be another person's.
  await deliver({ kind: "reply", actionId, senderId: authorId, recipientId: other, text: opts.via ? `(via ${opts.via}) ${body}` : body, correction });
  if (correction !== null && a.owner_id !== other) await deliver({ kind: "correction", actionId, senderId: authorId, recipientId: a.owner_id, text: body, correction });
  return did("posted");
}

/** The longest note that comes with a task marked done. */
export const DONE_NOTE_MAX = 2000;

/** A task marked done, in Ziffr or by closing its ticket, with an optional note (kept as the Thread's last reply). Never an
 * Approval or Self-check: those are decided by approving, sending back, confirming or correcting, and one marked done would
 * leave its value waiting for good. A Checklist Task (spec 0045) is closed by it, since nobody has to look at it again for
 * the period to be done; any other task is answered, for its asker to close. The Thread gets one line: the note as "Marked done: …", else a status
 * line. `via` is set for a call through a key (its note is a reply that counts against the day's limit and says "(via …)")
 * or a Webhook (which also words the line). */
export async function finishTask(ws: string, actionId: number, byId: string, source: ChangeSource = FROM_APP, note?: string | null, via: { limited?: boolean; via?: string; viaWebhookId?: string; text?: string } = {}) {
  const { data: row } = await db().from("actions").select("purpose").eq("id", actionId).eq("workspace_id", ws).maybeSingle();
  const checklist = row?.purpose === "checklist";
  const words = String(note ?? "").trim().slice(0, DONE_NOTE_MAX);
  const line = { by: byId, via: via.via, viaWebhookId: via.viaWebhookId, text: via.text, limited: via.limited };
  const { changed } = await changeActionState(ws, actionId, { to: checklist ? "closed" : "answered", from: ["open"], reason: "done", line: words ? undefined : line, guard: { assigneeId: byId, kind: "task", purpose: checklist ? "checklist" : "plain_or_escalation" } }, source);
  if (!changed) return false;
  const { data } = await db().from("actions").select("asker_id").eq("id", actionId).eq("workspace_id", ws).maybeSingle();
  // The note is the Thread's last reply and tells the asker with the done message; a task done without one only says it is done.
  // A note through a key that is over the day's limit is left out; the task is done all the same, and the asker is told so.
  if (words) {
    try { await postReply(ws, actionId, byId, words, null, source, false, { keepState: true, limited: via.limited, via: via.via, prefix: "Marked done: " }); } catch (e) {
      if (!(e instanceof Refused) || !via.limited) throw e;
      await writeStatusLine(ws, actionId, { ...line, text: "Marked done." });
      if (data) await deliver({ kind: "done", actionId, senderId: byId, recipientId: data.asker_id });
    }
  } else if (data) await deliver({ kind: "done", actionId, senderId: byId, recipientId: data.asker_id });
  return true;
}

/** A Connector picked for one message, or none to use the recipient's preference. */
export type Via = ConnectorId | null | undefined;

const ACCOUNT_ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** The engine's words about a decision without the account ids it puts where a person goes. */
const unnamed = (said: string) => said
  .replace(new RegExp(`${ACCOUNT_ID} approves next`, "g"), "the next Approver is asked")
  .replace(new RegExp(` from ${ACCOUNT_ID}`, "g"), "");
