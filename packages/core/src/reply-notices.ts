// What is said when an email was not recorded because it came from another address than the one Ziffr wrote to
// (GLOSSARY: Delivery, Prompt, Action, Thread, Quick add address). Without it the person waits for an answer that never
// counted. Three ways: a plain line on the question or task in the app; an email to the address the Delivery WENT TO
// (known and verified); and a short answer to the address the message came from, ONLY when the receiving provider
// vouched for that sender and the message is new and written to the one address alone (never for unvouched, DMARC-failed,
// automatic, replayed or copied-to-others mail, so forged or kept mail cannot make Ziffr write to a stranger). The answer says nothing about anyone or anything: no address, name, Workspace, Metric, words, link or
// reply address, and Ziffr's own look. Neither mail carries the reply's words or the sender's address. The two are
// limited apart, so a stranger cannot use up the notices of the person asked. The caller sends neither for a departed or
// blocked person, and the person's own notice never goes to someone who stopped email.
import { createHash } from "node:crypto";
import type { Actor } from "./actor";
import { db } from "./db";
import { brandedParts, inboundOn, mailOn, sendMail, type MailTransport } from "./mail";
import { isPracticeOrShowcase } from "./practice";
import { REPLY_DAYS } from "./reply-routing";
import { inboxOf } from "./sign-in-limits";
import { settingsInEffect } from "./settings-in-effect";
import { trialEnded } from "./trials";

/** Notices one Delivery's recipient may be sent in an hour, over all their Deliveries: a flood of forged replies never becomes a mail flood. */
export const NOTICES_PER_RECIPIENT_PER_HOUR = 3;

/** Notices one inbox may be sent in a day, over all Workspaces. */
export const NOTICES_PER_INBOX_PER_DAY = 3;
/** Notices the whole Installation sends in an hour. */
export const NOTICES_ALL_PER_HOUR = 300;

/** The subject of both mails. */
export const NOT_RECORDED_SUBJECT = "Your reply was not recorded";

/** The subject of both mails about an email to a Quick add address, which is no reply. */
export const EMAIL_NOT_RECORDED_SUBJECT = "Your email was not recorded";

/** What a vouched-for sender of a reply from another address is told. It names nothing and nobody. */
export const OTHER_SENDER_REPLY = "Hello,\n\nYour email reply reached Ziffr, but nothing was recorded. It came from a different email address than the one Ziffr sent the message to.\n\nPlease send your answer again from the email account that received the message from Ziffr: open that message there and reply to it.\n\nIf you did not send a reply, you can ignore this email.";
const OTHER_SENDER_CAPTURE = "Hello,\n\nYour email reached Ziffr, but nothing was recorded. It came from a different email address than the one Ziffr expected.\n\nPlease send it again from the email account that receives your messages from Ziffr.\n\nIf you did not send it, you can ignore this email.";

/** The one fixed line, for the person the request went to (`address` is their own) or, without it, for the asker. */
export function notRecordedLine(address: string | null, forAsker = false): string {
  if (forAsker) return "A reply came by email from another address and was not recorded. They can reply from the address Ziffr sent it to, or answer here.";
  return `A reply came by email from another address and was not recorded.${address ? ` Reply from ${address} (the address Ziffr sent it to), or answer here.` : " Reply from the address Ziffr sent it to, or answer here."}`;
}

const keyOf = (what: string) => createHash("sha256").update(`ziffr-inbound:${what}`).digest("hex");

/** The answers to one Delivery's other senders in a day, and to one of those senders' inboxes. */
export const ANSWERS_PER_DELIVERY_PER_DAY = 3;
/** The answers to the senders of one domain in an hour: room for a big mail provider, and no one domain takes the Installation's all. */
export const ANSWERS_PER_DOMAIN_PER_HOUR = 100;

type Claim = (what: string, limit: number) => Promise<boolean>;

/** The Delivery a reply from another address was sent to. */
type Refused = { id: number; workspace_id: string; recipient_id: string; action_id: number | null; kind?: string; prompt_id?: number | null; combined?: boolean | null };

const seen = async (what: string): Promise<number> => (await db().from("inbound_requests").select("id", { count: "exact", head: true }).eq("key", keyOf(what)).gt("at", new Date(Date.now() - 86_400_000).toISOString())).count ?? 0;

// Where no reply is welcome, nothing is said: mail or inbound off, a Practice or Showcase Workspace, an ended trial.
const welcome = async (workspaceId: string): Promise<boolean> => (await mailOn()) && (await inboundOn()) && !(await isPracticeOrShowcase(workspaceId)) && !(await trialEnded(workspaceId));

/** Whether the Delivery still waits for something from its person: an open question, task or approval, a figure not yet
 * in, or a value waiting for their approval. Messages that take no reply wait for nothing. */
async function awaited(d: Refused): Promise<boolean> {
  const ws = d.workspace_id;
  const open = () => db().from("actions").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("status", "open");
  if (d.action_id) return Boolean((await open().eq("id", d.action_id)).count);
  if (d.kind === "approvals") return Boolean((await open().eq("assignee_id", d.recipient_id).eq("purpose", "approval")).count);
  if (d.kind !== "prompt" || !(d.prompt_id || d.combined)) return false;
  let ids = d.prompt_id ? [d.prompt_id] : [];
  if (d.combined) ids = ((await db().from("delivery_prompts").select("prompt_id").eq("workspace_id", ws).eq("delivery_id", d.id)).data ?? []).map((r) => r.prompt_id as number);
  if (!ids.length) return false;
  return Boolean((await db().from("prompts").select("id", { count: "exact", head: true }).eq("workspace_id", ws).in("id", ids).is("answered_at", null)).count);
}

/** Emails the Delivery's own address once a day, in the Workspace's look, that a reply was not recorded, while something
 * is still awaited. Nothing goes to someone who stopped email or where a reply is not welcome. `stillWaiting` is for a
 * Channel Test, which waits on its own record. A failure changes nothing: the reply was refused already. */
export async function noticeWrongSender(d: Refused, address: string, claim: Claim, transport?: MailTransport, stillWaiting = false): Promise<boolean> {
  try {
    if (!(await welcome(d.workspace_id)) || !(stillWaiting || (await awaited(d)))) return false;
    // Only a way that exists is named: a question or task is answered in Ziffr, a test only by reply.
    const or = d.action_id ? ", or answer in Ziffr" : d.kind === "prompt" ? ", or use the link in the message Ziffr sent you" : d.kind === "approvals" ? ", or decide in Ziffr" : "";
    const site = await siteUrl();
    return await sendNotice({ workspaceId: d.workspace_id, personId: d.recipient_id, about: `${d.id}`, address, subject: NOT_RECORDED_SUBJECT,
      text: `A reply to a message from Ziffr came by email from another address, so it was not recorded. Nothing was changed.\n\nPlease reply from this address, the one Ziffr wrote to${or}.`,
      action: d.action_id ? { label: "Answer in Ziffr", url: `${site}/actions/${d.action_id}` } : undefined }, claim, transport);
  } catch {
    return false;
  }
}

const siteUrl = async (): Promise<string> => String((await settingsInEffect()).ZIFFR_SITE_URL ?? "").replace(/\/+$/, "");

type Notice = { workspaceId: string; personId: string; about: string; address: string; subject: string; text: string; action?: { label: string; url: string } };

// The one mail to the person's own address, within its limits, and never to someone who stopped Prompts and reminders by
// email. Claimed first, so a burst of forged copies of one token cannot use up the person's slots.
async function sendNotice({ workspaceId, personId, about, address, subject, text, action }: Notice, claim: Claim, transport?: MailTransport): Promise<boolean> {
  const { data: stopped, error } = await db().from("email_opt_outs").select("person_id").eq("workspace_id", workspaceId).eq("person_id", personId).maybeSingle();
  if (stopped || error) return false;
  // Once a day per Delivery: the claim itself counts an hour, so a day is looked up first.
  const key = `notice:${about}`;
  if (await seen(key)) return false;
  if (!(await claim(key, 1))) return false;
  // By inbox, not by person: a Contact has a person per Workspace, an inbox is one.
  const inbox = inboxOf(address);
  if ((await seen(`notice-day:${inbox}`)) >= NOTICES_PER_INBOX_PER_DAY) return false;
  if (!(await claim(`notice-to:${inbox}`, NOTICES_PER_RECIPIENT_PER_HOUR)) || !(await claim(`notice-all`, NOTICES_ALL_PER_HOUR)) || !(await claim(`notice-day:${inbox}`, NOTICES_PER_INBOX_PER_DAY))) return false;
  await sendMail({ to: address, subject, text, action, ...(await brandedParts(workspaceId, { text, action })) }, workspaceId, transport);
  return true;
}

// The one answer to another sender. Its keys are its own, never the person's. It is sent as nobody's Workspace mail, in
// Ziffr's own look, so that it tells nothing about one.
async function sendAnswer(about: string, from: string, mail: { subject: string; text: string }, claim: Claim, transport?: MailTransport): Promise<boolean> {
  const inbox = inboxOf(from);
  const one = `notice-back:${about}:${inbox}`, per = `notice-back:${about}`, to = `notice-back-to:${inbox}`;
  if ((await seen(one)) || (await seen(per)) >= ANSWERS_PER_DELIVERY_PER_DAY || (await seen(to)) >= NOTICES_PER_INBOX_PER_DAY) return false;
  if (!(await claim(one, 1)) || !(await claim(per, ANSWERS_PER_DELIVERY_PER_DAY)) || !(await claim(to, NOTICES_PER_INBOX_PER_DAY))) return false;
  // The sender's domain before the Installation's all, so one domain of many addresses cannot use that up.
  if (!(await claim(`notice-back-domain:${inbox.slice(inbox.lastIndexOf("@") + 1)}`, ANSWERS_PER_DOMAIN_PER_HOUR)) || !(await claim(`notice-back-all`, NOTICES_ALL_PER_HOUR))) return false;
  await sendMail({ to: from, ...mail }, null, transport);
  return true;
}

/** What is known of the message: `verified` is the provider's word for the sender, `answerable` that it is new, written
 * to the one address alone and not automatic (InboundEmail). Without both nothing is sent back. */
type Sender = { from: string | null; verified: boolean; answerable?: boolean };

/** Tells a vouched-for sender that their reply was not recorded, and how to send it so that it counts. */
export async function answerWrongSender(d: Refused, email: Sender, claim: Claim, transport?: MailTransport, stillWaiting = false): Promise<boolean> {
  try {
    if (!email.verified || !email.answerable || !email.from || !(await welcome(d.workspace_id)) || !(stillWaiting || (await awaited(d)))) return false;
    return await sendAnswer(`${d.id}`, email.from, { subject: NOT_RECORDED_SUBJECT, text: OTHER_SENDER_REPLY }, claim, transport);
  } catch {
    return false;
  }
}

/** The same two mails for a message to a Quick add address from another sender (mail-capture.ts, which has checked the
 * Workspace, the person and that the mail is new). `address` is the person's own. */
export async function noticeWrongCaptureSender(c: { id: number; workspaceId: string; personId: string; address: string }, email: Sender, claim: Claim, transport?: MailTransport): Promise<void> {
  // Vouched mail only, both ways: whoever holds the secret address must not be able to make Ziffr write by forging.
  if (!email.verified || !email.from) return;
  try {
    if (!(await welcome(c.workspaceId))) return;
    if (email.answerable) await sendAnswer(`capture-${c.id}`, email.from, { subject: EMAIL_NOT_RECORDED_SUBJECT, text: OTHER_SENDER_CAPTURE }, claim, transport);
  } catch {
    // Nothing was recorded either way.
  }
  try {
    if (await welcome(c.workspaceId)) await sendNotice({ workspaceId: c.workspaceId, personId: c.personId, about: `capture-${c.id}`, address: c.address, subject: EMAIL_NOT_RECORDED_SUBJECT,
      text: "An email to your Ziffr address came from another email address than this one, so nothing was recorded.\n\nPlease send it again from this address, the one Ziffr has for you." }, claim, transport);
  } catch {
    // The same.
  }
}

/** For these Actions, the line to show this person, keyed by Action id: only where the newest email reply to the Action's own
 * Delivery was refused for its sender, within the days replies are taken, and the Action is still open. The asked person's
 * line names their own address; the asker's does not (rule 3: nobody's address but one's own). */
export async function notRecordedLines(actor: Actor, actionIds: number[]): Promise<Record<number, string>> {
  const ids = [...new Set(actionIds)].slice(0, 200);
  if (!ids.length) return {};
  const ws = actor.workspaceId;
  const { data: actions } = await db().from("actions").select("id, asker_id, assignee_id, status").eq("workspace_id", ws).in("id", ids).eq("status", "open");
  const mine = (actions ?? []).filter((a) => a.assignee_id === actor.personId || a.asker_id === actor.personId);
  if (!mine.length) return {};
  const since = new Date(Date.now() - REPLY_DAYS * 86_400_000).toISOString();
  const { data: ds } = await db().from("deliveries").select("id, action_id, recipient_id").eq("workspace_id", ws).eq("connector", "email").in("action_id", mine.map((a) => a.id as number)).gt("created_at", since);
  const own = (ds ?? []).filter((d) => d.recipient_id === (mine.find((a) => a.id === d.action_id)?.assignee_id));
  if (!own.length) return {};
  const { data: rows } = await db().from("inbound_emails").select("delivery_id, outcome").eq("workspace_id", ws).in("delivery_id", own.map((d) => d.id as number)).gt("received_at", since).order("id", { ascending: true }).limit(2000);
  // The newest row of each Delivery decides: a reply taken since clears the line.
  const newest = new Map<number, string>();
  for (const r of rows ?? []) newest.set(r.delivery_id as number, String(r.outcome));
  const wrong = new Set(own.filter((d) => newest.get(d.id as number) === "wrong_sender").map((d) => d.action_id as number));
  if (!wrong.size) return {};
  const address = mine.some((a) => wrong.has(a.id as number) && a.assignee_id === actor.personId) ? (await db().from("profiles").select("email").eq("id", actor.personId).maybeSingle()).data?.email as string | undefined : undefined;
  const out: Record<number, string> = {};
  for (const a of mine) if (wrong.has(a.id as number)) out[a.id as number] = a.assignee_id === actor.personId ? notRecordedLine(address ?? null) : notRecordedLine(null, true);
  return out;
}
