// Sending by Microsoft Teams (spec 0076, ticket #1510; GLOSSARY: Delivery, Connector, Prompt). Each Delivery goes as a
// card in a private message from the Installation's bot, through the queue the other Connectors use: queued, claimed in
// the database within limits, retried by the job.
// Security: only to the account a member or Contact of the Delivery's Workspace is matched to now, in the organisation
// that Workspace is connected to (teams-people.ts), and only to a service address on Microsoft's Bot Connector host
// (teams-api.ts). Never in the demo, nothing without a connection, and whether the Workspace holds the message back
// (Practice, trial, Blocked User, opt-out, Archived Metric) is asked before anything is sent. Only an error code of
// Microsoft's is kept.
import { db } from "./db";
import { archivedMetricHolds, failForGood, withFormLink } from "./internal/delivery-send";
import { withApprovalNote } from "./internal/approval-note";
import { openRows } from "./sealed-columns";
import { heldBack, PRACTICE_HELD } from "./practice";
import { giveUpAfter, OPT_OUT_KINDS, type SendResult } from "./mail";
import { sendingLimit } from "./sending-limit";
import { STOPPED_REASON } from "./prompt-route";
import { TEAMS_NOT_CONNECTED } from "./teams-words";
import { sendTeamsActivity, teamsAppNow, TeamsError } from "./teams-api";
import { teamsTenantOf, type TeamsAccount } from "./teams-confirm";
import { teamsAccountFor } from "./teams-people";
import { teamsCardActivity } from "./teams-card";
import { tellIfAnswered } from "./prompt-ways";
import { DEMO_WORKSPACE_ID } from "./team";
import { claimTrialSend, keepInOutbox } from "./trials";
import { sendingHeldBack } from "./user-block";

/** Teams messages one person may get in an hour from one organisation; the rest wait. */
export const TEAMS_PER_RECIPIENT_PER_HOUR = 20;
/** Teams messages one person may cause in 24 hours (as the sender of Prompts, questions, notices). */
export const TEAMS_PER_SENDER_PER_DAY = 300;
/** Messages to one organisation in a minute: 10 a second. Only messages are counted, not the questions about who
 * someone is, which share the 50 requests a second Microsoft allows an app there; the room left covers them. */
export const TEAMS_PER_ORGANISATION_PER_MINUTE = 600;
// How long a send is kept: longer than any limit counts.
const SENDS_KEPT_DAYS = 31;

/** Whether a new Teams Delivery in this Workspace is really sent: Teams is on and the Workspace connected. */
export async function teamsSends(workspaceId: string): Promise<boolean> {
  return workspaceId !== DEMO_WORKSPACE_ID && (await teamsTenantOf(workspaceId)) !== null;
}

/** What the card offers beside its words: the field to answer in, and whether it can approve or stop. */
async function cardParts(d: { workspace_id: string; kind: string; action_id: number | null; combined?: unknown }) {
  // A message that asks for several figures is answered in lines, each with its number in front.
  const field = d.kind === "prompt" ? (d.combined ? "text" as const : "number" as const) : ["question", "task", "reply"].includes(d.kind) ? "text" as const : null;
  let approve = false;
  if (d.action_id && d.kind === "task") {
    const { data: a } = await db().from("actions").select("purpose, status").eq("id", d.action_id).eq("workspace_id", d.workspace_id).maybeSingle();
    approve = a?.purpose === "approval" && a.status === "open";
  }
  return { field, approve, stop: OPT_OUT_KINDS.includes(d.kind) };
}

/** Sends one queued Teams Delivery. It is claimed first, so the immediate send and the retry job never both send it. */
export async function sendTeamsDelivery(id: number): Promise<SendResult> {
  const maxAttempts = await sendingLimit("sendAttempts");
  const { data: found } = await db().from("deliveries").select("id, workspace_id, recipient_id, kind, action_id, body, attempts, form_token_id, prompt_id, alert_id, alert_metric_id, heads_up_metric_a, heads_up_metric_b, heads_up_key, heads_up_told_id, tell_workflow_id, snapshot_dashboard_id, sender_id, filled_in_observation_id, total_rests, combined")
    .eq("id", id).eq("connector", "teams").eq("mail_state", "queued").lt("attempts", maxAttempts).maybeSingle();
  if (!found) return "skipped";
  const [d] = await openRows("deliveries", found.workspace_id, [found]);
  // What never goes out, whatever the limits: it is marked failed for good, if it is still queued.
  const never = (why: string) => failForGood(id, why);
  // Words that do not open (changed in the database, or under a destroyed key) never go out, not even as "null".
  if (d.body === null) return never("Its text cannot be read any more.");
  // Nothing goes out for an Archived Metric, also when it was archived after this was queued.
  const archived = await archivedMetricHolds(d);
  if (archived) return never(archived);
  // A Practice Workspace (spec 0063) sends nothing by Teams.
  if (await heldBack(d.workspace_id, "teams", { recipientId: d.recipient_id })) return keepInOutbox(id, PRACTICE_HELD);
  // A trial reaches only people who accepted, never a Contact, whatever is set up (ADR 0015); nothing reaches a Blocked User.
  const held = await sendingHeldBack(d.workspace_id, d.recipient_id);
  if (held) return keepInOutbox(id, held);
  const app = await teamsAppNow();
  if (d.workspace_id === DEMO_WORKSPACE_ID || !app || !(await teamsTenantOf(d.workspace_id))) return never(TEAMS_NOT_CONNECTED);
  // Someone who stopped Prompts and reminders in Teams gets none, also ones queued before they stopped.
  if (OPT_OUT_KINDS.includes(d.kind)) {
    const { data: out, error: unread } = await db().from("teams_opt_outs").select("person_id").eq("workspace_id", d.workspace_id).eq("person_id", d.recipient_id).maybeSingle();
    if (unread) throw new Error("Who stopped these messages could not be read.");
    if (out) return never(STOPPED_REASON.teams);
  }
  let account: TeamsAccount;
  try {
    const match = await teamsAccountFor(d.workspace_id, d.recipient_id);
    if (match.userId === null) return never(match.why);
    account = match;
  } catch (e) {
    return trouble(e, id, Number(d.attempts), false);
  }
  const destination = `${account.tenantId}:${account.userId}`;
  if (await heldBack(d.workspace_id, "teams", { recipientId: d.recipient_id, destination })) return keepInOutbox(id, PRACTICE_HELD);
  // Claimed in the database within the limits, so neither parallel sends nor many Deliveries pass them.
  const trial = await claimTrialSend(id);
  if (trial === "wait") return "waiting";
  if (trial === "gone") return "skipped";
  const { data: claim, error } = await db().rpc("claim_teams_send", {
    p_id: id, p_tenant: account.tenantId, p_recipient: destination, p_per_workspace: await sendingLimit("chatPerWorkspace"),
    p_per_recipient: TEAMS_PER_RECIPIENT_PER_HOUR, p_per_sender: TEAMS_PER_SENDER_PER_DAY, p_per_tenant_minute: TEAMS_PER_ORGANISATION_PER_MINUTE, p_max_attempts: maxAttempts,
  });
  if (error) throw new Error("The Teams message could not be claimed for sending.");
  if (claim === "wait") return "waiting";
  if (claim !== "ok") return "skipped";
  const site = String(process.env.ZIFFR_SITE_URL);
  const text = await withApprovalNote(await withFormLink(String(d.body), d, site), d, "teams", site);
  const card = teamsCardActivity({ deliveryId: id, text, own: [site], ...(await cardParts(d)) });
  let went: { activity: string | null };
  try {
    const posted = await sendTeamsActivity(app, { serviceUrl: account.serviceUrl, conversationId: account.conversationId }, card);
    // The activity's id, to change the card later. A message that went is "sent" with or without a usable one.
    const activity = posted.id && /^[\x21-\x7e]{1,200}$/.test(posted.id) ? posted.id : null;
    went = { activity };
  } catch (e) {
    return trouble(e, id, Number(d.attempts), true);
  }
  await markSent(id, Number(d.attempts) + 1, went.activity);
  await tellIfAnswered(d.workspace_id, id);
  return "sent";
}

/** Records that a card went, trying three times. When it cannot be recorded the Delivery stays "sending", which the job
 * later marks failed: a card that went is never sent again. */
async function markSent(id: number, attempts: number, activity: string | null): Promise<void> {
  for (let i = 0; i < 3; i++) {
    const { error } = await db().from("deliveries").update({ mail_state: "sent", attempts, sent_at: new Date().toISOString(), provider_id: activity, last_error: null }).eq("id", id);
    if (!error) return;
    await new Promise((r) => setTimeout(r, 200 * (i + 1)));
  }
  throw new Error("That the Teams message went could not be recorded.");
}

/** A call to Microsoft that did not work: a `429` waits as long as asked without using an attempt, anything else counts
 * as a failed attempt. Only the error code is kept. */
async function trouble(e: unknown, id: number, attempts: number, claimed: boolean): Promise<SendResult> {
  const code = e instanceof TeamsError ? e.code : "error";
  // Before the claim another sender may have taken the Delivery meanwhile: it is changed only in the state this send
  // left it in, so one on its way is never queued again.
  const state = claimed ? "sending" : "queued";
  if (e instanceof TeamsError && e.code === "ratelimited") {
    // Microsoft's wait, not ours: the send it refused does not count against Ziffr's limits either.
    if (claimed) await db().from("teams_sends").delete().eq("delivery_id", id);
    await db().from("deliveries").update({ mail_state: "queued", not_before: new Date(Date.now() + (e.retryAfter ?? 60) * 1000).toISOString(), last_error: "Teams asked to wait." }).eq("id", id).eq("mail_state", state);
    return "waiting";
  }
  const next = attempts + 1;
  await db().from("deliveries").update({ mail_state: next >= (await sendingLimit("sendAttempts")) ? "failed" : "queued", attempts: next, last_attempt_at: new Date().toISOString(), last_error: `Teams refused it (${code}).`.slice(0, 200) }).eq("id", id).eq("mail_state", state);
  return "failed";
}

/** Sends the Teams Deliveries that are due (as the email queue chooses them), at most `limit` per run. */
export async function sendWaitingTeams(limit = 50): Promise<{ sent: number; failed: number }> {
  await db().from("teams_sends").delete().lt("sent_at", new Date(Date.now() - SENDS_KEPT_DAYS * 86_400_000).toISOString());
  const tenMinutesAgo = new Date(Date.now() - 600_000).toISOString();
  // A card left "sending" may have gone, so it is never sent a second time.
  await db().from("deliveries").update({ mail_state: "failed", last_error: "It may have been sent already." }).eq("connector", "teams").eq("mail_state", "sending").lt("last_attempt_at", tenMinutesAgo);
  const maxAttempts = await sendingLimit("sendAttempts");
  await giveUpAfter(maxAttempts, "teams");
  const { data: ids, error } = await db().rpc("due_deliveries_via", { p_connector: "teams", p_limit: limit, p_max_attempts: maxAttempts });
  if (error) throw new Error("The waiting Teams messages could not be read.");
  let sent = 0;
  let failed = 0;
  for (const r of (ids ?? []) as (number | { due_deliveries_via: number })[]) {
    const out = await sendTeamsDelivery(typeof r === "number" ? r : r.due_deliveries_via);
    if (out === "sent") sent++;
    else if (out === "failed") failed++;
  }
  return { sent, failed };
}
