// What a person is told when an email reply was not recorded because it came from another address (GLOSSARY: Delivery,
// Action, Thread). Without it the person waits for an answer that never counted. Two ways, both safe by design: a plain
// line on the question or task in the app, and at most one email a day per Delivery to the address the Delivery WENT TO
// (known and verified), never to the sender, so forged mail cannot make Ziffr write to a stranger. Neither carries the reply's
// words or the sender's address.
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

/** The one fixed line, for the person the request went to (`address` is their own) or, without it, for the asker. */
export function notRecordedLine(address: string | null, forAsker = false): string {
  if (forAsker) return "A reply came by email from another address and was not recorded. They can reply from the address Ziffr sent it to, or answer here.";
  return `A reply came by email from another address and was not recorded.${address ? ` Reply from ${address} (the address Ziffr sent it to), or answer here.` : " Reply from the address Ziffr sent it to, or answer here."}`;
}

const keyOf = (what: string) => createHash("sha256").update(`ziffr-inbound:${what}`).digest("hex");

/** Emails the Delivery's own address once a day, in the Workspace's look, that a reply was not recorded. Nothing goes where a reply
 * is not welcome (mail off, inbound off, ended trial, demo or practice). A failure changes nothing: the reply was refused already. */
export async function noticeWrongSender(d: { id: number; workspace_id: string; recipient_id: string; action_id: number | null }, address: string, claim: (what: string, limit: number) => Promise<boolean>, transport?: MailTransport): Promise<boolean> {
  try {
    // Only for a question or task still open: a figure request keeps the line of First Steps, and nothing else is answered by mail here.
    if (!d.action_id) return false;
    if (!(await mailOn()) || !(await inboundOn()) || (await isPracticeOrShowcase(d.workspace_id)) || (await trialEnded(d.workspace_id))) return false;
    const [{ data: open }, { data: stopped }] = await Promise.all([
      db().from("actions").select("id").eq("id", d.action_id).eq("workspace_id", d.workspace_id).eq("status", "open").maybeSingle(),
      // Someone who stopped Prompts and reminders by email gets no notice either.
      db().from("email_opt_outs").select("person_id").eq("workspace_id", d.workspace_id).eq("person_id", d.recipient_id).maybeSingle(),
    ]);
    if (!open || stopped) return false;
    // Once a day per Delivery: the claim itself counts an hour, so a day is looked up first. Claimed first, so a burst of
    // forged copies of one token cannot use up the person's slots below.
    const key = `notice:${d.id}`;
    const day = new Date(Date.now() - 86_400_000).toISOString();
    const seen = async (what: string) => (await db().from("inbound_requests").select("id", { count: "exact", head: true }).eq("key", keyOf(what)).gt("at", day)).count ?? 0;
    if (await seen(key)) return false;
    if (!(await claim(key, 1))) return false;
    // By inbox, not by person: a Contact has a person per Workspace, an inbox is one.
    const inbox = inboxOf(address);
    if ((await seen(`notice-day:${inbox}`)) >= NOTICES_PER_INBOX_PER_DAY) return false;
    if (!(await claim(`notice-to:${inbox}`, NOTICES_PER_RECIPIENT_PER_HOUR)) || !(await claim(`notice-all`, NOTICES_ALL_PER_HOUR)) || !(await claim(`notice-day:${inbox}`, NOTICES_PER_INBOX_PER_DAY))) return false;
    const site = String((await settingsInEffect()).ZIFFR_SITE_URL ?? "").replace(/\/+$/, "");
    const text = "A reply to a message from Ziffr came by email from another address, so it was not recorded. Nothing was changed.\n\nPlease reply from this address, the one Ziffr wrote to, or answer in Ziffr.";
    const action = { label: "Answer in Ziffr", url: d.action_id ? `${site}/actions/${d.action_id}` : site };
    await sendMail({ to: address, subject: "Your reply was not recorded", text, action, ...(await brandedParts(d.workspace_id, { text, action })) }, d.workspace_id, transport);
    return true;
  } catch {
    return false;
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
