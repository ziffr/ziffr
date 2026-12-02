// The Mailbox poller (spec 0083, ticket 2; GLOSSARY: Mailbox, Held Reply, Installation Admin): the job `replies`, once a
// minute. It connects to the Mailbox (the host checked again every time, the connection made to the checked address,
// TLS with the certificate checked), takes at most 50 messages that hold a reply token in a run, and hands each to
// receiveEmail, the very operation the signed forward calls, so every rule is the same: the 1 MB size cap, the hourly limit
// per sender, the Submission Rule, Locks, Approvals and held replies. Only after the outcome is committed is the message
// deleted. A message with no valid token is not read further and not touched. A held reply stays in the mailbox, flagged,
// until the person confirms it or 14 days pass. A message seen twice is deleted without being recorded again (receiveEmail
// answers "duplicate" by the Message-ID). If the Mailbox cannot be reached nothing is deleted or skipped. Security: a message
// is untrusted: it is read only through parseInbound, its words are never logged, and a refusal is answered only to the
// address the Workspace keeps for the person the token belongs to, so nobody can make Ziffr write to an address of their
// choosing. Nothing here logs or stores a password, a user, an address or a message's words; failures are kept as plain words.
import { db } from "./db";
import { deliverEmailNotice } from "./deliveries";
import { MAX_INBOUND_BYTES, parseInbound, receiveEmail, type InboundEmail, type InboundOutcome } from "./inbound-email";
import { serverAdminAddresses } from "./installation-admins";
import { addressIn, mailOn, sendMail } from "./mail";
import { checkedMailHost } from "./mail-hosts";
import { imapflowConnector, mailboxFailureWords, type MailboxConnector, type MailboxMessage, type MailboxSession } from "./mailbox-client";
import { MAILBOX_IS_READ, mailboxFrom, mailboxTokens } from "./mailbox";
import { settingsInEffect } from "./settings-in-effect";

/** Messages taken in one run. */
export const REPLIES_PER_RUN = 50;
/** Days a held reply stays in the Mailbox before it is deleted and the person told. */
export const HELD_MAILBOX_DAYS = 14;
/** Failed runs in a row after which the Installation Admins are told, once. */
export const FAILURES_BEFORE_TELLING = 3;

/** What one run did, as counts. `state` is off where no Mailbox is set up. */
export type RepliesRun = { state: "off" | "ok" | "failed"; taken: number; deleted: number; held: number; left: number; errors: number; heldDeleted: number; reason?: string };

/** What a run needs from outside, so tests put in their own. */
export type RepliesDeps = {
  connect?: MailboxConnector;
  receive?: (email: InboundEmail) => Promise<InboundOutcome>;
  resolve?: (host: string) => Promise<{ address: string; servername?: string }>;
  /** Tells every Installation Admin, in words. */
  tellAdmins?: (subject: string, text: string) => Promise<void>;
  /** Tells a person whose held reply was deleted. */
  tellPerson?: (workspaceId: string, recipientId: string, subject: string, text: string) => Promise<void>;
  /** Answers the sender of a refused message, from Ziffr. */
  answer?: (workspaceId: string, to: string, subject: string, text: string) => Promise<void>;
  now?: () => number;
  /** Seconds after which a run stops starting new messages. */
  seconds?: number;
};

const none = (state: RepliesRun["state"]): RepliesRun => ({ state, taken: 0, deleted: 0, held: 0, left: 0, errors: 0, heldDeleted: 0 });

/** Tells every Installation Admin by email, those added on the page and those the server names; a failure to send is not an error of the run. */
async function tellAdminsByMail(subject: string, text: string): Promise<void> {
  if (!(await mailOn())) return;
  const { data } = await db().from("installation_admins").select("profiles(email)");
  const found = (data ?? []).map((r) => (r.profiles as unknown as { email: string | null } | null)?.email ?? "");
  const to = [...new Set([...found, ...serverAdminAddresses()].map((a) => a.toLowerCase()).filter(Boolean))];
  for (const a of to) {
    try { await sendMail({ to: a, subject, text }, null); } catch { /* one address that does not take mail must not stop the rest */ }
  }
}

async function tellPersonByNotice(workspaceId: string, recipientId: string, subject: string, text: string): Promise<void> {
  await deliverEmailNotice(workspaceId, { recipientId, subject, text, link: null });
}

async function answerByMail(workspaceId: string, to: string, subject: string, text: string): Promise<void> {
  if (!(await mailOn())) return;
  try { await sendMail({ to, subject, text }, workspaceId); } catch { /* the message is deleted all the same */ }
}

/** Notes how a run went, for Installation Health, and tells the Installation Admins once after three failed runs in a row and once on recovery. */
async function recordRun(reason: string | null, now: number, tell: NonNullable<RepliesDeps["tellAdmins"]>): Promise<void> {
  const at = new Date(now).toISOString();
  const { data: before } = await db().from("mailbox_health").select("failures_in_row, admins_told").eq("id", 1).maybeSingle();
  if (reason === null) {
    await db().from("mailbox_health").upsert({ id: 1, ok_at: at, failures_in_row: 0, admins_told: false });
    // Only the run that turns the flag off tells, so two runs at once tell once.
    if (before?.admins_told) await tell("Ziffr reads replies from the mailbox again", "The mailbox Ziffr takes replies from can be reached again. Replies sent in the meantime were not lost: they are taken now.");
    return;
  }
  const failures = Number(before?.failures_in_row ?? 0) + 1;
  await db().from("mailbox_health").upsert({ id: 1, failed_at: at, failure: reason, failures_in_row: failures });
  if (failures >= FAILURES_BEFORE_TELLING && !before?.admins_told) {
    const { data: won } = await db().from("mailbox_health").update({ admins_told: true }).eq("id", 1).eq("admins_told", false).select("id");
    if (won?.length) await tell("Ziffr cannot read replies from the mailbox", `Replies by email are waiting: ${reason} Check the mailbox on the Installation settings page. Nothing is lost while it cannot be reached; the replies are taken when it can.`);
  }
}

/** The Delivery a token names, with who it went to and the address on file for them, or null. */
async function deliveryOf(token: string): Promise<{ workspaceId: string; recipientId: string; address: string | null } | null> {
  const { data: d } = await db().from("deliveries").select("workspace_id, recipient_id").eq("reply_token", token).maybeSingle();
  if (!d) return null;
  return { workspaceId: d.workspace_id as string, recipientId: d.recipient_id as string, address: await addressIn(d.workspace_id as string, d.recipient_id as string) };
}

/** Looks through the Mailbox once. Never throws: a failure is noted and answered as a `failed` run. */
export async function repliesJob(deps: RepliesDeps = {}): Promise<RepliesRun> {
  if (!MAILBOX_IS_READ) return none("off");
  const mailbox = mailboxFrom(await settingsInEffect());
  if (!mailbox) return none("off");
  const now = deps.now ?? Date.now;
  const connect = deps.connect ?? imapflowConnector;
  const receive = deps.receive ?? ((e: InboundEmail) => receiveEmail(e));
  const tellAdmins = deps.tellAdmins ?? tellAdminsByMail;
  const tellPerson = deps.tellPerson ?? tellPersonByNotice;
  const answer = deps.answer ?? answerByMail;
  const deadline = now() + (deps.seconds ?? 45) * 1000;
  const run = none("ok");
  let session: MailboxSession | null = null;
  try {
    // The host is checked again on every connection, and the connection goes to the address that was checked, with the
    // host's name for the certificate: a name that changed its address since it was saved reaches nothing new.
    const target = await (deps.resolve ?? checkedMailHost)(mailbox.host);
    session = await connect({ address: target.address, servername: target.servername, port: mailbox.port, user: mailbox.user, password: mailbox.password });

    const refuse = async (m: MailboxMessage, token: string, what: string) => {
      // Answered only to the person the token belongs to, at the address on file and only when the message says it is from
      // them; anyone else's message is deleted without a word, so Ziffr cannot be made to write to a chosen address.
      const d = await deliveryOf(token);
      if (d?.address && m.from && m.from === d.address.toLowerCase()) await answer(d.workspaceId, d.address, "Your reply was not taken", `Your reply by email was ${what}, so Ziffr did not take it. Please send a shorter one, or answer in Ziffr.`);
      await session!.remove(m.uid);
      run.deleted++;
    };

    const unseen = await session.unseen();
    for (const m of unseen) {
      // Without a valid token for this mailbox: not read further, not kept, not touched.
      const token = mailboxTokens(m.to, mailbox.address)[0];
      if (!token) continue;
      if (run.taken >= REPLIES_PER_RUN || now() > deadline) { run.left++; continue; }
      run.taken++;
      if (m.size > MAX_INBOUND_BYTES) { await refuse(m, token, "too large"); continue; }
      const raw = await session.source(m.uid, MAX_INBOUND_BYTES);
      if (!raw) { await refuse(m, token, "too large"); continue; }
      let email: InboundEmail;
      try {
        email = await parseInbound(raw, mailbox.address);
      } catch {
        await refuse(m, token, "not a message Ziffr could read");
        continue;
      }
      if (!email.tokens.length) continue;
      let outcome: InboundOutcome;
      try {
        outcome = await receive(email);
      } catch {
        // The outcome was not committed: the message stays and the next run takes it up.
        run.errors++;
        continue;
      }
      if (outcome === "held") {
        const d = await deliveryOf(email.tokens[0]);
        const id = m.messageId ?? email.messageId ?? `uid:${m.uid}`;
        if (d) await db().from("mailbox_held").upsert({ message_id: id.slice(0, 300), workspace_id: d.workspaceId, recipient_id: d.recipientId, held_at: new Date(now()).toISOString() }, { onConflict: "message_id", ignoreDuplicates: true });
        await session.hold(m.uid);
        run.held++;
        continue;
      }
      // Recorded, posted, proposed, refused, or seen before ("duplicate"): dealt with, so it goes.
      if (outcome === "duplicate" && m.messageId && (await db().from("mailbox_held").select("message_id").eq("message_id", m.messageId).maybeSingle()).data) continue;
      await session.remove(m.uid);
      run.deleted++;
    }
    await sweepHeld(session, now(), run, tellPerson);
  } catch (e) {
    run.state = "failed";
    run.reason = mailboxFailureWords(e);
  } finally {
    await session?.close();
  }
  try {
    await recordRun(run.state === "failed" ? run.reason ?? "The mailbox could not be read." : null, now(), tellAdmins);
  } catch {
    // Health is not worth failing the run for.
  }
  return run;
}

/** Deletes the held replies that were settled or are 14 days old, and tells the person of one that went unconfirmed. */
async function sweepHeld(session: MailboxSession, now: number, run: RepliesRun, tellPerson: NonNullable<RepliesDeps["tellPerson"]>): Promise<void> {
  const flagged = await session.flagged();
  const ids = flagged.map((m) => m.messageId ?? `uid:${m.uid}`);
  if (!ids.length) return;
  const { data: rows } = await db().from("mailbox_held").select("message_id, workspace_id, recipient_id, held_at").in("message_id", ids);
  for (const r of rows ?? []) {
    const m = flagged.find((x) => (x.messageId ?? `uid:${x.uid}`) === r.message_id);
    if (!m) continue;
    const heldAt = new Date(r.held_at as string).getTime();
    const old = now - heldAt >= HELD_MAILBOX_DAYS * 86_400_000;
    // Confirmed by the person (the Audit Log records it as email_reply.confirmed) since it was held.
    const { count } = await db().from("audit_events").select("id", { count: "exact", head: true }).eq("workspace_id", r.workspace_id).eq("actor_id", r.recipient_id).eq("kind", "email_reply.confirmed").gte("at", r.held_at);
    const settled = (count ?? 0) > 0;
    if (!old && !settled) continue;
    await session.remove(m.uid);
    await db().from("mailbox_held").delete().eq("message_id", r.message_id);
    run.heldDeleted++;
    if (!settled) await tellPerson(r.workspace_id as string, r.recipient_id as string, "A reply by email was not confirmed", "A reply you sent by email was not confirmed in time, so Ziffr deleted it and recorded nothing. If it still matters, answer again in Ziffr.");
  }
}
