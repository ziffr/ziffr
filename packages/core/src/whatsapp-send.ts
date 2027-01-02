// Sending by WhatsApp (spec 0075, ticket 5; GLOSSARY: Connection, Delivery, Workspace). The WhatsApp Connection words each
// Delivery (connectors/whatsapp.ts); this sends it from the Workspace's own WhatsApp number to the account the person
// linked themselves, through the queue every real Connector uses: queued, claimed in the database within limits, retried
// by the job. Inside the 24-hour window after the person last wrote, the same words Telegram gets go as free text; outside
// it only an approved template goes (whatsapp-templates.ts), and without one the Delivery waits, with the reason on it.
// Every message counts for the Workspace's calendar month, hints and confirmations included; at the cap messages wait
// and the Owners and Admins are told once a month. WhatsApp is never a fallback for another Connector that failed, and it
// never goes out in the demo, in a Practice Workspace, where it is off, or to someone not linked.
import type { Actor } from "./actor";
import { whatsAppHolderOf } from "./whatsapp-organisation";
import { db } from "./db";
import { deliverNotice } from "./deliveries";
import { failForGood, startChatSend, withFormLink } from "./internal/delivery-send";
import { withApprovalNote } from "./internal/approval-note";
import { giveUpAfter, OPT_OUT_KINDS, type SendResult } from "./mail";
import { sendingLimit } from "./sending-limit";
import { heldBack, isPracticeWorkspace, PRACTICE_HELD, wayClosed, mayAnswer } from "./practice";
import { tellIfAnswered } from "./prompt-ways";
import { DEMO_WORKSPACE_ID } from "./team";
import { claimTrialSend, keepInOutbox, trialEnded } from "./trials";
import { sendingHeldBack } from "./user-block";
import { callGraph, plainGraphError, WhatsAppError } from "./whatsapp-api";
import { settingsInEffect } from "./settings-in-effect";
import { siteOf, whatsAppCredentials, whatsAppPreviewOn } from "./whatsapp-connection";
import { whatsAppSafeText } from "./whatsapp-text";
import { markOwedWhatsAppSent, owedWhatsAppMessages, whatsAppLinkOf, whatsAppWorkspaceName, type OwedWhatsApp } from "./whatsapp-people";
import { NAMED_OF, refreshWhatsAppTemplates, sanitiseTemplateValue, templateFor, templateValues, workspaceNameForTemplate, type TemplateKind } from "./whatsapp-templates";

/** WhatsApp messages one account may get in an hour; the rest wait. */
export const WHATSAPP_PER_RECIPIENT_PER_HOUR = 20;
/** The lines a Workspace may send in 24 hours to accounts that are not linked ("I do not know you yet"); counted apart from the month. */
export const WHATSAPP_STRANGER_LINES_PER_DAY = 20;
/** WhatsApp messages one person may cause in 24 hours (as the sender of Prompts, questions, notices). */
export const WHATSAPP_PER_SENDER_PER_DAY = 300;
/** How long after a person's last message free text may be sent: Meta's customer-service window, less a minute. */
export const WHATSAPP_WINDOW_MS = 24 * 3_600_000 - 60_000;
/** How long a Delivery waits for an approved template before it is given up. */
const TEMPLATE_WAIT_DAYS = 7;
/** The longest free text sent (Meta takes 4096). */
const MAX_TEXT = 4000;
/** How long a connection that Meta refused is left alone before one message tries again. */
const REFUSED_PAUSE_MS = 3_600_000;

/** Whether a new WhatsApp Delivery in this workspace is really sent: the preview is on and the Workspace has connected its
 * own Meta account (never in the demo); otherwise it stays in the Outbox as before. */
export async function whatsAppSends(workspaceId: string): Promise<boolean> {
  if (!whatsAppPreviewOn() || workspaceId === DEMO_WORKSPACE_ID) return false;
  // An ended (or closed) trial sends nothing, as for Telegram, Slack and Teams.
  if (await trialEnded(workspaceId)) return false;
  return Boolean(await whatsAppHolderOf(workspaceId));
}

/** Whether WhatsApp may be offered as a way for Prompts: for the team's default when the Workspace really sends by it, for
 * the person themself only when they also linked their own account (as Telegram's way is offered only to linked
 * people). Booleans about the viewer and the Workspace only. A way already chosen is shown whatever this says. */
export async function whatsAppChoiceOffered(actor: Pick<Actor, "workspaceId" | "personId">): Promise<{ team: boolean; mine: boolean }> {
  const team = await whatsAppSends(actor.workspaceId);
  return { team, mine: team && Boolean(await whatsAppLinkOf(actor.workspaceId, actor.personId)) };
}

/** What a failed call to Meta means for Ziffr: `payment` and `token` stop sending until fixed, `recipient` is for this
 * one message, `limit` is Meta's own limit (try later), `other` counts as a failed attempt. `plain` is the words kept. */
export type WhatsAppTrouble = { kind: "payment" | "token" | "recipient" | "limit" | "other"; plain: string };

/** Sorts a failed call to Meta by its error code (never by Meta's own words, which are not kept). */
export function classifyWhatsAppError(e: unknown): WhatsAppTrouble {
  if (!(e instanceof WhatsAppError)) return { kind: "other", plain: "WhatsApp could not be reached. Ziffr tries again." };
  const code = e.code;
  if (code === 131042) return { kind: "payment", plain: "Meta stopped the messages: the payment method of the WhatsApp account is missing or was refused. Fix it in WhatsApp Manager under Billing; Ziffr tries again within the hour." };
  if (code === 190 || e.status === 401) return { kind: "token", plain: plainGraphError(401, 190) };
  if (code === 131026) return { kind: "recipient", plain: "That number is not on WhatsApp, or it has not accepted WhatsApp's terms. Nothing was sent." };
  if (code !== null && [130429, 131056, 131048, 131049, 80007, 4, 17, 32, 613].includes(code) || e.status === 429) return { kind: "limit", plain: "Meta's own sending limit is reached. Ziffr tries again later." };
  if (e.status === 0) return { kind: "other", plain: "Meta did not answer. Ziffr tries again." };
  return { kind: "other", plain: `Meta refused the message${code !== null ? ` (code ${code})` : ""}. Ziffr tries again.` };
}

type Connection = { phoneNumberId: string; token: string; cap: number; status: string; lastError: string | null; checkedAt: number | null };

/** The connection's way to send, opened, and what Ziffr knows of its state; null when the Workspace has none that opens. */
async function connectionOf(workspaceId: string): Promise<Connection | null> {
  const creds = await whatsAppCredentials(workspaceId).catch(() => null);
  if (!creds) return null;
  const { data } = await db().from("whatsapp_connections").select("monthly_cap, status, last_error, last_checked_at").eq("workspace_id", creds.holderId ?? workspaceId).maybeSingle();
  if (!data) return null;
  return { phoneNumberId: creds.phoneNumberId, token: creds.token, cap: Number(data.monthly_cap), status: String(data.status), lastError: data.last_error ? String(data.last_error) : null, checkedAt: data.last_checked_at ? Date.parse(data.last_checked_at) : null };
}

/** Whether a connection Meta refused is still left alone: sending tries again an hour after the last refusal, so one
 * message finds out whether it was fixed. */
const leftAlone = (c: Connection): boolean => c.status === "needs_attention" && c.checkedAt !== null && Date.now() - c.checkedAt < REFUSED_PAUSE_MS;

/** Writes what a failed send means for the connection's checklist: the reason of the last send, and, where Meta refused
 * the token or the payment, that the connection needs attention until one message goes through. */
async function noteTrouble(workspaceId: string, t: WhatsAppTrouble): Promise<void> {
  const patch: Record<string, unknown> = { last_send_error: t.plain.slice(0, 400) };
  if (t.kind === "payment" || t.kind === "token") Object.assign(patch, { status: "needs_attention", last_error: t.plain.slice(0, 400), last_checked_at: new Date().toISOString() });
  await db().from("whatsapp_connections").update(patch).eq("workspace_id", (await whatsAppHolderOf(workspaceId)) ?? workspaceId);
}

/** Writes that a message went through: the time, no open complaint, and a connection Meta had refused is fine again. */
async function noteSent(workspaceId: string): Promise<void> {
  const now = new Date().toISOString();
  const holder = (await whatsAppHolderOf(workspaceId)) ?? workspaceId;
  await db().from("whatsapp_connections").update({ last_sent_at: now, last_send_error: null }).eq("workspace_id", holder);
  await db().from("whatsapp_connections").update({ status: "connected", last_error: null, last_checked_at: now }).eq("workspace_id", holder).eq("status", "needs_attention");
}

/** Tells the Owners and Admins, once a calendar month, that messages wait because the monthly cap is reached. */
async function tellCapReached(workspaceId: string, cap: number): Promise<void> {
  // A Practice Workspace counts under the home whose connection it borrows, so it is that home's cap that is reached: the
  // notice is claimed for, sent from and told to the Owners and Admins of the home, never swallowed by the Practice Workspace.
  const counted = await db().rpc("whatsapp_counted_under", { p_workspace: workspaceId });
  if (counted.error) return;
  workspaceId = (counted.data as string | null) ?? workspaceId;
  const { data: first } = await db().rpc("claim_whatsapp_cap_notice", { p_workspace: workspaceId });
  if (first !== true) return;
  const { data: members } = await db().from("memberships").select("user_id, role").eq("workspace_id", workspaceId).in("role", ["owner", "admin"]);
  for (const m of members ?? []) {
    try {
      await deliverNotice(workspaceId, {
        recipientId: m.user_id as string, senderId: null, via: "email", subject: "WhatsApp messages are waiting: this month's limit is reached",
        text: `Ziffr has sent ${cap} WhatsApp messages this month, the limit set for this Workspace, so further ones wait until next month. Nothing is lost: they stay in the Outbox. An Owner or Admin can raise the limit on the Connections page. Meta charges your WhatsApp Business account for these messages; Ziffr adds nothing.`,
        link: "/connectors",
      });
    } catch {
      // The others are still told.
    }
  }
}

/** Claims one message in the database: 'ok' (with the row to give back), or what stopped it. */
async function claim(workspaceId: string, deliveryId: number | null, mark: string, cap: number, maxAttempts: number, perRecipient = WHATSAPP_PER_RECIPIENT_PER_HOUR): Promise<{ r: "ok"; id: number } | { r: "wait" | "cap" | "gone" }> {
  const { data, error } = await db().rpc("claim_whatsapp_send", { p_workspace: workspaceId, p_delivery: deliveryId, p_recipient: mark, p_per_recipient: perRecipient, p_per_sender: WHATSAPP_PER_SENDER_PER_DAY, p_cap: cap, p_max_attempts: maxAttempts });
  if (error) throw new Error("The WhatsApp message could not be claimed for sending.");
  const out = data as { r?: string; id?: number } | null;
  if (out?.r === "ok" && typeof out.id === "number") return { r: "ok", id: out.id };
  if (out?.r === "wait" || out?.r === "cap") return { r: out.r };
  return { r: "gone" };
}

/** Claims one line for an account that is not linked: its own small daily budget per Workspace, never the monthly cap. */
async function claimStranger(workspaceId: string, mark: string, perRecipient: number): Promise<{ r: "ok"; id: number } | { r: "wait" | "cap" | "gone" }> {
  const { data, error } = await db().rpc("claim_whatsapp_stranger_send", { p_workspace: workspaceId, p_recipient: mark, p_per_recipient: perRecipient, p_per_day: WHATSAPP_STRANGER_LINES_PER_DAY });
  if (error) throw new Error("The WhatsApp message could not be claimed for sending.");
  const out = data as { r?: string; id?: number } | null;
  return out?.r === "ok" && typeof out.id === "number" ? { r: "ok", id: out.id } : { r: "wait" };
}

/** Takes back a claim Meta did not take: the send row goes and the month's count drops. */
async function giveBack(sendId: number): Promise<void> {
  await db().rpc("give_back_whatsapp_send", { p_send: sendId });
}

/** One message to Meta; the id Meta gave it. Throws a WhatsAppError, or an Error when Meta named no message. */
async function post(c: Connection, body: Record<string, unknown>): Promise<string> {
  const res = await callGraph("POST", [c.phoneNumberId, "messages"], { token: c.token, body: { messaging_product: "whatsapp", recipient_type: "individual", ...body } });
  const first = Array.isArray(res.messages) ? (res.messages[0] as { id?: unknown } | undefined) : undefined;
  const id = typeof first?.id === "string" && first.id.length > 0 && first.id.length <= 300 ? first.id : null;
  if (!id) throw new WhatsAppError("Meta did not name the message.", 200);
  return id;
}

const freeText = (to: string, text: string) => ({ to, type: "text", text: { body: text.slice(0, MAX_TEXT), preview_url: false } });

/** Claims and posts one free message body; the id Meta gave it when sent. The shared part of every free message. */
async function sendFree(workspaceId: string, to: { waId: string; mark: string }, body: Record<string, unknown>, perRecipient = WHATSAPP_PER_RECIPIENT_PER_HOUR, stranger = false): Promise<{ status: "sent"; id: string } | { status: "waiting" | "failed" }> {
  if (!(await whatsAppSends(workspaceId))) return { status: "failed" };
  const c = await connectionOf(workspaceId);
  if (!c || leftAlone(c)) return { status: "failed" };
  const got = stranger ? await claimStranger(workspaceId, to.mark, perRecipient) : await claim(workspaceId, null, to.mark, c.cap, await sendingLimit("sendAttempts"), perRecipient);
  if (got.r === "cap") { await tellCapReached(workspaceId, c.cap); return { status: "waiting" }; }
  if (got.r !== "ok") return { status: got.r === "wait" ? "waiting" : "failed" };
  try {
    const id = await post(c, body);
    await noteSent(workspaceId);
    return { status: "sent", id };
  } catch (e) {
    await giveBack(got.id);
    await noteTrouble(workspaceId, classifyWhatsAppError(e));
    return { status: "failed" };
  }
}

/** Sends one free-text message to an account that wrote within the last day: a confirmation, the digits of a Contact's
 * confirmation, a hint. Counted like every message and claimed within the limits. 'sent', 'waiting' (a limit; the cap
 * tells the Owners and Admins once a month) or 'failed' (nothing counted). Never throws for Meta's answers. */
export async function sendWhatsAppText(workspaceId: string, to: { waId: string; mark: string }, text: string): Promise<"sent" | "waiting" | "failed"> {
  return (await sendFree(workspaceId, to, freeText(to.waId, text))).status;
}

/** The words of a reply button may have 20 characters, a body 1024 (Meta's limits). */
const BUTTON_TITLE = 20;
const BUTTON_BODY = 1024;

/** The cleaning every answer passes (whatsapp-text.ts), as a function: the proposal flow compares its text with it and shows nothing it would change. */
export async function whatsAppSafe(): Promise<(text: string) => string> {
  const raw = String((await settingsInEffect()).ZIFFR_SITE_URL ?? "").replace(/\/+$/, "");
  const site = /^https?:\/\/\S+$/.test(raw) ? raw : null;
  return (t: string) => whatsAppSafeText(t, site);
}

/** An answer to what the person just asked (spec 0119), with the follow-up asks: up to three as Meta's reply buttons where
 * each title fits, else as numbered words under the text. Free text is sent only inside the 24 hours after the person last
 * wrote (`lastInboundAt`); outside it nothing is sent, and no template is used. `perRecipient` lowers the hourly limit for
 * one number. The id of the message Meta made, so a quoted "1" can be matched to it. */
export async function sendWhatsAppAnswer(workspaceId: string, to: { waId: string; mark: string; lastInboundAt: Date }, text: string, asks: string[], perRecipient?: number, stranger = false): Promise<{ status: "sent"; id: string } | { status: "waiting" | "failed" | "closed" }> {
  if (Date.now() - to.lastInboundAt.getTime() >= WHATSAPP_WINDOW_MS) return { status: "closed" };
  // Names in the words are other people's typing: formatting marks and links are taken out (whatsapp-text.ts).
  const safe = await whatsAppSafe();
  const body = safe(text).slice(0, MAX_TEXT);
  const labels = asks.map((a) => safe(a).trim() || "Ask");
  const buttons = labels.length > 0 && labels.length <= 3 && labels.every((a) => a.length <= BUTTON_TITLE) && body.length <= BUTTON_BODY;
  const message = buttons
    ? { to: to.waId, type: "interactive", interactive: { type: "button", body: { text: body }, action: { buttons: labels.map((title, i) => ({ type: "reply", reply: { id: `a${i + 1}`, title } })) } } }
    : freeText(to.waId, labels.length ? `${body}\nReply: ${labels.map((a, i) => `${i + 1} ${a}`).join("  ")}`.slice(0, MAX_TEXT) : body);
  return sendFree(workspaceId, to, message, perRecipient, stranger);
}

const NEWS_WORDS: Record<string, string> = { question: "question", task: "task", notice: "notice", alert: "alert", heads_up: "heads-up", decision: "decision", reply: "reply", checklist: "checklist item" };

/** Ziffr's own link in a message's words: the last address that begins with the site's own address. The words hold what
 * other people typed (a reply with a link), and a template sent from the business number must never carry a link someone
 * else chose, so an address elsewhere is never taken; with none of Ziffr's own, the site itself. */
export function ownLink(text: string, site: string): string {
  const home = site.replace(/\/+$/, "");
  const own = (text.match(/https?:\/\/[^\s]+/g) ?? []).filter((u) => u === home || u.startsWith(`${home}/`) || u.startsWith(`${home}?`));
  return own.at(-1) ?? home;
}

/** The values for the template of a Delivery's kind, from the words it carries (nothing else of it leaves in a template). */
function valuesFor(kind: TemplateKind, deliveryKind: string, text: string, site: string, upload = false): string[] {
  const link = ownLink(text, site);
  // A reminder that is news is about a task or a file to upload, not one number: fixed words of Ziffr's own, nothing of either.
  if (kind === "news") return deliveryKind === "reminder" ? ["reminder", upload ? "your new file to upload" : "a task that is still open", link] : [NEWS_WORDS[deliveryKind] ?? "message", "your numbers", link];
  const lines = text.split("\n");
  const second = lines[1] ?? "";
  const cut = second.lastIndexOf(", ");
  return [lines[0] ?? "", cut > 0 ? second.slice(0, cut) : second || "your number", cut > 0 ? second.slice(cut + 2) : "-", link].map((v) => sanitiseTemplateValue(v));
}

/** Sends one queued WhatsApp Delivery. It is claimed first, so the immediate send and the retry job never both send it. */
export async function sendWhatsAppDelivery(id: number): Promise<SendResult> {
  const start = await startChatSend(id, "whatsapp");
  if ("done" in start) return start.done;
  const { d, maxAttempts } = start;
  const never = (why: string) => failForGood(id, why);
  // A Practice Workspace (spec 0063) sends nothing by WhatsApp; a trial reaches only people who accepted; nothing reaches a Blocked User.
  if (await wayClosed(d.workspace_id, "whatsapp", d.recipient_id)) return keepInOutbox(id, PRACTICE_HELD);
  const held = await sendingHeldBack(d.workspace_id, d.recipient_id);
  if (held) return keepInOutbox(id, held);
  if (!(await whatsAppSends(d.workspace_id))) return never("WhatsApp is off in this workspace.");
  const link = await whatsAppLinkOf(d.workspace_id, d.recipient_id);
  if (!link) return never("Not connected to WhatsApp.");
  // From a Practice Workspace only to the very account recorded for its person, compared with where this would go.
  if (await heldBack(d.workspace_id, "whatsapp", { recipientId: d.recipient_id, destination: link.mark })) return keepInOutbox(id, PRACTICE_HELD);
  // "Stop these" on a Prompt or reminder stops those two kinds on WhatsApp only; questions, tasks and replies keep coming.
  if (OPT_OUT_KINDS.includes(d.kind)) {
    const { data: out } = await db().from("whatsapp_opt_outs").select("person_id").eq("workspace_id", d.workspace_id).eq("person_id", d.recipient_id).maybeSingle();
    if (out) return never("They stopped reminders on WhatsApp.");
  }
  const c = await connectionOf(d.workspace_id);
  if (!c) return never("WhatsApp is off in this workspace.");
  const wait = async (why: string, minutes: number): Promise<SendResult> => {
    await db().from("deliveries").update({ not_before: new Date(Date.now() + minutes * 60_000).toISOString(), last_error: why.slice(0, 200) }).eq("id", id).eq("mail_state", "queued");
    return "waiting";
  };
  // What Meta refused is not tried again until an hour has passed, then by one message.
  if (leftAlone(c)) return wait(c.lastError ?? "Meta refused the connection. Fix it on the Connections page.", 30);
  // The address is read as the connection reads it (an Installation Setting counts too); without a public https one the
  // links in the words would be broken, so the message waits instead of going out.
  const site = siteOf((await settingsInEffect()).ZIFFR_SITE_URL);
  if (!site) return wait("Waiting: this Ziffr has no public https address (ZIFFR_SITE_URL) to put in links.", 60);
  const text = await withApprovalNote(await withFormLink(String(d.body), d, site), d, "whatsapp", site);
  // Inside the window the same words Telegram gets; outside it only an approved template, checked before anything is claimed.
  let message: Record<string, unknown>;
  if (Date.now() - link.lastInboundAt.getTime() < WHATSAPP_WINDOW_MS) message = freeText(link.waId, text);
  else {
    // The reminder template asks for a number (question, Metric, period, form), so only a reminder about a Prompt takes it. A
    // task's reminder is news; its Delivery kind stays "reminder", so "Stop these" above still holds it back.
    const plain: "prompt" | "reminder" | "news" = d.kind === "prompt" ? "prompt" : d.kind === "reminder" && d.prompt_id ? "reminder" : "news";
    // A person with several Workspaces behind this number gets the version that names the Workspace (spec 0112); anyone else
    // keeps the plain one. The name comes from the database only, and only for a Workspace the person is a member of.
    const named = await workspaceNameForTemplate(d.workspace_id, d.recipient_id);
    const kind: TemplateKind = named ? NAMED_OF[plain] : plain;
    const choice = await templateFor(d.workspace_id, kind);
    if (!choice.usable) {
      if (Date.now() - Date.parse(String(d.created_at)) > TEMPLATE_WAIT_DAYS * 86_400_000) return never(`Not sent: no approved template within ${TEMPLATE_WAIT_DAYS} days (${choice.reason}).`);
      // The state shown in the Outbox: it waits for the new template and goes by the person's other ways meanwhile.
      if (named) return wait(`Waiting: needs the new template that names the Workspace; it is ${choice.reason}.`, 30);
      return wait(`Waiting: outside the 24-hour chat, only an approved template can be sent, and it is ${choice.reason}.`, 30);
    }
    const words = valuesFor(plain, d.kind, text, site, !d.action_id && !d.prompt_id);
    const { values } = templateValues(kind, named ? [named, ...words] : words);
    message = { to: link.waId, type: "template", template: { name: choice.name, language: { code: choice.language }, components: [{ type: "body", parameters: values.map((v) => ({ type: "text", text: v })) }] } };
  }
  const trial = await claimTrialSend(id);
  if (trial === "wait") return "waiting";
  if (trial === "gone") return "skipped";
  const got = await claim(d.workspace_id, id, link.mark, c.cap, maxAttempts);
  if (got.r === "cap") {
    await tellCapReached(d.workspace_id, c.cap);
    await db().from("deliveries").update({ last_error: "Waiting: this month's WhatsApp limit is reached." }).eq("id", id);
    return "waiting";
  }
  if (got.r === "wait") return "waiting";
  if (got.r !== "ok") return "skipped";
  try {
    const messageId = await post(c, message);
    await db().from("deliveries").update({ mail_state: "sent", attempts: Number(d.attempts) + 1, sent_at: new Date().toISOString(), provider_id: messageId, whatsapp_message_id: messageId, last_error: null }).eq("id", id);
    await noteSent(d.workspace_id);
    await tellIfAnswered(d.workspace_id, id);
    return "sent";
  } catch (e) {
    await giveBack(got.id);
    return trouble(e, id, d.workspace_id, Number(d.attempts), maxAttempts);
  }
}

/** A call to Meta that did not work: Meta's own limits wait without using an attempt; a payment or token Meta refused
 * fails the message and stops sending until fixed; a number not on WhatsApp fails only this one; anything else counts
 * as a failed attempt, with the waits of the shared queue (1, 2, 4, 8 minutes). Only the plain words are kept. */
async function trouble(e: unknown, id: number, workspaceId: string, attempts: number, maxAttempts: number): Promise<SendResult> {
  const t = classifyWhatsAppError(e);
  await noteTrouble(workspaceId, t);
  if (t.kind === "limit") {
    await db().from("deliveries").update({ mail_state: "queued", not_before: new Date(Date.now() + 5 * 60_000).toISOString(), last_error: t.plain }).eq("id", id);
    return "waiting";
  }
  if (t.kind === "payment" || t.kind === "token" || t.kind === "recipient") {
    await db().from("deliveries").update({ mail_state: "failed", attempts: attempts + 1, last_attempt_at: new Date().toISOString(), last_error: t.plain }).eq("id", id);
    return "failed";
  }
  const next = attempts + 1;
  await db().from("deliveries").update({ mail_state: next >= maxAttempts ? "failed" : "queued", attempts: next, last_attempt_at: new Date().toISOString(), last_error: t.plain.slice(0, 200) }).eq("id", id);
  return "failed";
}

/** Sends what chats are owed that is no Delivery: the confirmation after a link, and the four digits of a Contact's
 * confirmation. Both go as free text, because the person just wrote. */
async function sendOwed(): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  const say = async (m: OwedWhatsApp): Promise<string> =>
    m.what === "digits"
      ? `Your Ziffr confirmation number is ${m.digits}. Type it on the page you opened from your email. Never give it to anyone else.`
      : `You are connected to Ziffr in the workspace “${(await whatsAppWorkspaceName(m.workspaceId)).replace(/[\r\n]+/g, " ").slice(0, 100)}”. Ziffr can send your requests here now, and answers you send count as yours.${(await isPracticeWorkspace(m.workspaceId)) ? ` This is a Nordwind Workspace: it sends only to the number ending in ${m.waId.slice(-4)}.` : ""} To stop it, send STOP ALL.`;
  for (const m of await owedWhatsAppMessages(50, whatsAppSends)) {
    // Not to anyone the Workspace holds back (spec 0136). What is held is never sent later, so it is owed no longer: left
    // owed, it would fill the capped read on every run and take it from other Workspaces.
    if (!(await mayAnswer(m.workspaceId, "whatsapp", m.mark))) { await markOwedWhatsAppSent(m); continue; }
    const out = await sendWhatsAppText(m.workspaceId, { waId: m.waId, mark: m.mark }, await say(m));
    if (out === "sent") { await markOwedWhatsAppSent(m); sent++; } else if (out === "failed") failed++;
  }
  return { sent, failed };
}

/** Sends the WhatsApp Deliveries that are due (as every Connector's queue chooses them), at most `limit` per run, the
 * messages chats are owed, and reads Meta's template states for Workspaces whose messages wait. */
export async function sendWaitingWhatsApp(limit = 50): Promise<{ sent: number; failed: number }> {
  // Sends are kept only for the limits, which look back 31 days at most (a month's count is kept in its own table).
  await db().from("whatsapp_sends").delete().lt("sent_at", new Date(Date.now() - 31 * 86_400_000).toISOString());
  const tenMinutesAgo = new Date(Date.now() - 600_000).toISOString();
  await db().from("deliveries").update({ mail_state: "queued" }).eq("connector", "whatsapp").eq("mail_state", "sending").lt("last_attempt_at", tenMinutesAgo);
  const maxAttempts = await sendingLimit("sendAttempts");
  await giveUpAfter(maxAttempts, "whatsapp");
  // A Delivery waiting for a template may be waiting for Meta's approval: ask at most every ten minutes.
  const { data: waiting } = await db().from("deliveries").select("workspace_id").eq("connector", "whatsapp").eq("mail_state", "queued").not("last_error", "is", null).limit(200);
  for (const ws of new Set((waiting ?? []).map((w) => w.workspace_id as string))) await refreshWhatsAppTemplates(ws, 600);
  const { data: ids, error } = await db().rpc("due_deliveries_via", { p_connector: "whatsapp", p_limit: limit, p_max_attempts: maxAttempts });
  if (error) throw new Error("The waiting WhatsApp messages could not be read.");
  let sent = 0;
  let failed = 0;
  for (const r of (ids ?? []) as (number | { due_deliveries_via: number })[]) {
    const out = await sendWhatsAppDelivery(typeof r === "number" ? r : r.due_deliveries_via);
    if (out === "sent") sent++;
    else if (out === "failed") failed++;
  }
  const owed = await sendOwed();
  return { sent: sent + owed.sent, failed: failed + owed.failed };
}
