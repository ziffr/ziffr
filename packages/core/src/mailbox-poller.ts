// The Mailbox poller (spec 0083, ticket 2; GLOSSARY: Mailbox, Held Reply, Installation Admin): the job `replies`, once a
// minute. It connects to the Mailbox (the host checked again every time, the connection made to the checked address,
// TLS with the certificate checked), takes at most 50 messages that hold a reply token in a run, and hands each to
// receiveEmail, the very operation the signed forward calls, so every rule is the same: the 1 MB size cap, the hourly limit
// per sender, the In-period Aggregation, Locks, Approvals and held replies. Only after the outcome is committed is the message
// deleted. A message with no valid token for a reply that exists is not read further and not touched. The run keeps its
// place (the last UID handled, with the UIDVALIDITY it belongs to) and reads only what is above it, so mail that is left
// alone can never fill a window; a lease stops two runs overlapping. A held reply stays in the mailbox, flagged, until the
// person confirms it (found by its own reply id) or 14 days pass. A message whose Message-ID another sender used is left untouched and never written down. A copy of a reply already taken or held is deleted before
// receiveEmail sees it, so it counts against nobody's limit (it is told by sender, token and Message-ID together). A reply
// answered "limited" is kept for up to 24 hours and tried again, never deleted at once, at most 5 per sender and 80 percent of the room; past a cap it is left untouched and the run moves on. If the Mailbox cannot be reached nothing is deleted or skipped. Security: a message
// is untrusted: it is read only through parseInbound, its words are never logged, and a refusal is answered to the
// address the Workspace keeps for the person the token belongs to. The one exception is receiveEmail's short answer, naming
// nothing, to another sender the Mailbox's server vouched for, on a new message written to the reply address alone
// (reply-notices.ts), so forged or kept mail cannot make Ziffr write to an address of somebody's choosing. Nothing here logs or stores a password, a user, an address or a message's words; failures are kept as plain words.
import { createHash } from "node:crypto";
import { db } from "./db";
import { deliverEmailNotice } from "./deliveries";
import { MAX_INBOUND_BYTES, parseInbound, receiveEmail, type InboundEmail, type InboundOutcome } from "./inbound-email";
import { serverAdminAddresses } from "./installation-admins";
import { addressIn, mailOn, sendMail } from "./mail";
import { checkedMailHost } from "./mail-hosts";
import { imapflowConnector, MAILBOX_SCAN_LIMIT, mailboxFailureWords, type MailboxConnector, type MailboxMessage, type MailboxSession } from "./mailbox-client";
import { heldVerdict, MAILBOX_IS_READ, mailboxFrom, mailboxTokens, pendingVerdict } from "./mailbox";
import { settingsInEffect } from "./settings-in-effect";

/** Messages taken in one run. */
export const REPLIES_PER_RUN = 50;
/** Days a held reply stays in the Mailbox before it is deleted and the person told. */
export const HELD_MAILBOX_DAYS = 14;
/** Failed runs in a row after which the Installation Admins are told, once. */
export const FAILURES_BEFORE_TELLING = 3;

/** Hours a reply that was over the hourly limit waits in the Mailbox before it is deleted without an answer. */
export const LIMITED_MAILBOX_HOURS = 24;
/** Hours a message whose outcome could not be saved is tried again, after which it is left untouched. */
export const RETRY_MAILBOX_HOURS = 72;
/** Minutes a run holds the lease; a run that died frees it by itself after this. */
export const LEASE_MINUTES = 5;
/** Most messages kept for a later try; past it a message is left in the Mailbox untouched. */
export const PENDING_LIMIT = 500;
/** Share of PENDING_LIMIT that rate-limited replies may use, so held-up and other kinds always have room (a flood of forged senders cannot fill it). */
export const LIMITED_SHARE = 0.8;
/** Most rate-limited replies kept for one sender address. */
export const LIMITED_PER_SENDER = 5;
/** Messages looked at again in one run, before new ones. */
const PENDING_PER_RUN = 25;
/** The Held Reply's own link works this long; a reply that is gone sooner than this was confirmed (held-replies.ts). */
const HELD_LINK_HOURS = 48;

/** What one run did, as counts. `state` is off where no Mailbox is set up, busy where another run holds the lease. */
export type RepliesRun = { state: "off" | "busy" | "ok" | "failed"; taken: number; deleted: number; held: number; left: number; errors: number; heldDeleted: number; full: number; duplicates: number; reason?: string; note?: string };

/** What a run needs from outside, so tests put in their own. */
export type RepliesDeps = {
  connect?: MailboxConnector;
  /** `onHeld` is told the id of the held reply a held message made, so the sweep finds it by that id. */
  receive?: (email: InboundEmail, onHeld?: (replyId: number) => void) => Promise<InboundOutcome>;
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

const none = (state: RepliesRun["state"]): RepliesRun => ({ state, taken: 0, deleted: 0, held: 0, left: 0, errors: 0, heldDeleted: 0, full: 0, duplicates: 0 });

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
async function recordRun(reason: string | null, now: number, tell: NonNullable<RepliesDeps["tellAdmins"]>, note: string | null = null): Promise<void> {
  const at = new Date(now).toISOString();
  const { data: before } = await db().from("mailbox_health").select("failures_in_row, admins_told").eq("id", 1).maybeSingle();
  if (reason === null) {
    await db().from("mailbox_health").upsert({ id: 1, ok_at: at, failures_in_row: 0, admins_told: false, note });
    // Only the run that turns the flag off tells, so two runs at once tell once.
    if (before?.admins_told) await tell("Ziffr reads replies from the mailbox again", "The mailbox Ziffr takes replies from can be reached again. Replies sent in the meantime were not lost: they are taken now.");
    return;
  }
  const failures = Number(before?.failures_in_row ?? 0) + 1;
  await db().from("mailbox_health").upsert({ id: 1, failed_at: at, failure: reason, failures_in_row: failures, note });
  if (failures >= FAILURES_BEFORE_TELLING && !before?.admins_told) {
    const { data: won } = await db().from("mailbox_health").update({ admins_told: true }).eq("id", 1).eq("admins_told", false).select("id");
    if (won?.length) await tell("Ziffr cannot read replies from the mailbox", `Replies by email are waiting: ${reason} Check the mailbox on the Installation settings page. Nothing is lost while it cannot be reached; the replies are taken when it can.`);
  }
}

/** The Delivery a token names, with who it went to and the address on file for them, or null. A cheap lookup that
 * runs before a message is downloaded. A token of an Installation Admin's test of replies counts as known: receiveEmail takes it. */
async function deliveryOf(token: string): Promise<{ id: number; workspaceId: string; recipientId: string; address: string | null } | null> {
  const { data: d } = await db().from("deliveries").select("id, workspace_id, recipient_id").eq("reply_token", token).maybeSingle();
  if (!d) return null;
  return { id: d.id as number, workspaceId: d.workspace_id as string, recipientId: d.recipient_id as string, address: await addressIn(d.workspace_id as string, d.recipient_id as string) };
}

/** Whether any reply, or any test of replies, has this token. */
async function tokenKnown(token: string): Promise<boolean> {
  const { data } = await db().from("deliveries").select("id").eq("reply_token", token).maybeSingle();
  if (data) return true;
  const { data: test } = await db().from("installation_reply_tests").select("id").eq("token_hash", createHash("sha256").update(token).digest("hex")).maybeSingle();
  return Boolean(test);
}

/** Tells one copy of a reply from another: sender, token and Message-ID together, hashed, so a stranger who uses someone
 * else's Message-ID cannot use up that sender's key. Null for a message with no Message-ID or sender (it is never taken for a copy). */
const dedupeKeyOf = (from: string | null, token: string, messageId: string | null): string | null => (from && messageId ? createHash("sha256").update(`${from}\n${token}\n${messageId}`).digest("hex") : null);

/** The lease: one UPDATE that only succeeds where nobody holds it or the holder's time is up. Gives the value it set, which
 * the run must still find there to free the lease or save its place (a run that hung past its time must not undo the next one). */
async function takeLease(now: number): Promise<string | null> {
  await db().from("mailbox_state").upsert({ id: 1 }, { onConflict: "id", ignoreDuplicates: true });
  const until = new Date(now + LEASE_MINUTES * 60_000).toISOString();
  const free = await db().from("mailbox_state").update({ lease_until: until }).eq("id", 1).is("lease_until", null).select("id");
  if (free.data?.length) return until;
  const over = await db().from("mailbox_state").update({ lease_until: until }).eq("id", 1).lt("lease_until", new Date(now).toISOString()).select("id");
  return over.data?.length ? until : null;
}

/** Looks through the Mailbox once. Never throws: a failure is noted and answered as a `failed` run. */
export async function repliesJob(deps: RepliesDeps = {}): Promise<RepliesRun> {
  if (!MAILBOX_IS_READ) return none("off");
  const mailbox = mailboxFrom(await settingsInEffect());
  if (!mailbox) return none("off");
  const now = deps.now ?? Date.now;
  const connect = deps.connect ?? imapflowConnector;
  const receive = deps.receive ?? ((e: InboundEmail, onHeld?: (replyId: number) => void) => receiveEmail(e, { heldReplyId: onHeld }));
  const tellAdmins = deps.tellAdmins ?? tellAdminsByMail;
  const tellPerson = deps.tellPerson ?? tellPersonByNotice;
  const answer = deps.answer ?? answerByMail;
  const deadline = now() + (deps.seconds ?? 45) * 1000;
  const run = none("ok");
  let session: MailboxSession | null = null;
  let leaseValue: string | null = null;
  // Where this run has got to; saved at the end whatever happens, so a failure halfway loses no ground and skips nothing.
  let place: { uidValidity: number; mark: number } | null = null;
  const fingerprint = createHash("sha256").update(`${mailbox.address}|${mailbox.host}|${mailbox.port}|${mailbox.user}`).digest("hex");
  try {
    leaseValue = await takeLease(now());
    if (!leaseValue) return { ...none("ok"), state: "busy" };
    // The host is checked again on every connection, and the connection goes to the address that was checked, with the
    // host's name for the certificate: a name that changed its address since it was saved reaches nothing new.
    const target = await (deps.resolve ?? checkedMailHost)(mailbox.host);
    session = await connect({ address: target.address, servername: target.servername, port: mailbox.port, user: mailbox.user, password: mailbox.password });
    const info = session.info();
    if (!(info.uidValidity > 0)) throw new Error("no numbering");
    const uv = info.uidValidity;

    // Where the last run stopped. A first run, or another mailbox, starts at the beginning; a new UIDVALIDITY (the server
    // numbered everything again) starts from the current top and touches nothing, as the old places mean nothing now.
    const { data: state } = await db().from("mailbox_state").select("uidvalidity, last_uid, fingerprint").eq("id", 1).maybeSingle();
    let mark = 0;
    if (!state?.fingerprint || state.fingerprint !== fingerprint) {
      await db().from("mailbox_pending").delete().gte("uid", 0);
      await db().from("mailbox_held").delete().gte("id", 0);
    } else if (Number(state.uidvalidity) !== uv) {
      mark = info.top;
      await db().from("mailbox_pending").delete().gte("uid", 0);
      await db().from("mailbox_held").delete().gte("id", 0);
    } else {
      mark = Number(state.last_uid);
    }
    place = { uidValidity: uv, mark };

    const refuse = async (m: MailboxMessage, token: string, what: string) => {
      // Answered only to the person the token belongs to, at the address on file and only when the message says it is from
      // them; anyone else's message is deleted without a word, so Ziffr cannot be made to write to a chosen address.
      const d = await deliveryOf(token);
      if (d?.address && m.from && m.from === d.address.toLowerCase()) await answer(d.workspaceId, d.address, "Your reply was not taken", `Your reply by email was ${what}, so Ziffr did not take it. Please send a shorter one, or answer in Ziffr.`);
      await session!.remove(m.uid);
      run.deleted++;
    };
    // Whether the message is now kept for a later try: "full" where a cap is reached (the message is then left untouched and the
    // run moves past it: a flood must never stall the scan), "failed" where a write failed. Rate-limited rows are capped per
    // sender (hashed, never stored as an address) and in all (a share of the room), so forged senders cannot fill it.
    const keep = async (m: MailboxMessage, kind: "retry" | "limited"): Promise<"kept" | "full" | "failed"> => {
      try {
        const { data: there, error: e1 } = await db().from("mailbox_pending").select("uid").eq("uidvalidity", uv).eq("uid", m.uid).maybeSingle();
        if (e1) return "failed";
        if (there) return "kept";
        const { count, error: e2 } = await db().from("mailbox_pending").select("uid", { count: "exact", head: true });
        if (e2) return "failed";
        if ((count ?? 0) >= PENDING_LIMIT) return "full";
        let senderHash: string | null = null;
        if (kind === "limited") {
          const { count: limited, error: e3 } = await db().from("mailbox_pending").select("uid", { count: "exact", head: true }).eq("kind", "limited");
          if (e3) return "failed";
          if ((limited ?? 0) >= Math.floor(PENDING_LIMIT * LIMITED_SHARE)) return "full";
          senderHash = createHash("sha256").update(`pending-sender\n${m.from ?? ""}`).digest("hex");
          const { count: mine, error: e4 } = await db().from("mailbox_pending").select("uid", { count: "exact", head: true }).eq("kind", "limited").eq("sender_hash", senderHash);
          if (e4) return "failed";
          if ((mine ?? 0) >= LIMITED_PER_SENDER) return "full";
        }
        const { error } = await db().from("mailbox_pending").upsert({ uidvalidity: uv, uid: m.uid, kind, sender_hash: senderHash, first_at: new Date(now()).toISOString() }, { onConflict: "uidvalidity,uid", ignoreDuplicates: true });
        return error ? "failed" : "kept";
      } catch {
        return "failed";
      }
    };

    /** Deals with one message that holds a reply token. "again" means it stays, kept for a later try; "skipped" means it stays untouched with no room to keep it (the run moves past it);
     * "stuck" means a rate-limited reply within its caps could not be written down, so only the run's place must not pass it. */
    const handle = async (m: MailboxMessage): Promise<"done" | "again" | "skipped" | "stuck"> => {
      // Without a valid token for this mailbox: not read further, not kept, not touched.
      const token = mailboxTokens(m.to, mailbox.address)[0];
      if (!token) return "done";
      // No reply has that token: not downloaded, not parsed, not touched (spec decision 7).
      if (!(await tokenKnown(token))) return "done";
      run.taken++;
      if (m.size > MAX_INBOUND_BYTES) { await refuse(m, token, "too large"); return "done"; }
      // A copy of a reply already taken or held goes now, before receiveEmail counts it against the sender's hour.
      const key = dedupeKeyOf(m.from, token, m.messageId);
      if (key) {
        const [seen, held] = await Promise.all([
          db().from("mailbox_seen").select("dedupe_key").eq("dedupe_key", key).maybeSingle(),
          db().from("mailbox_held").select("uid, uidvalidity").eq("dedupe_key", key).maybeSingle(),
        ]);
        const itself = held.data && Number(held.data.uid) === m.uid && Number(held.data.uidvalidity) === uv;
        if ((seen.data || held.data) && !itself) {
          await session!.remove(m.uid);
          run.deleted++;
          return "done";
        }
      }
      const raw = await session!.source(m.uid, MAX_INBOUND_BYTES);
      if (!raw) { await refuse(m, token, "too large"); return "done"; }
      let email: InboundEmail;
      try {
        email = await parseInbound(raw, mailbox.address);
      } catch {
        await refuse(m, token, "not a message Ziffr could read");
        return "done";
      }
      if (!email.tokens.length) return "done";
      let outcome: InboundOutcome;
      let heldId: number | null = null;
      try {
        outcome = await receive(email, (id) => { heldId = id; });
      } catch {
        // The outcome was not committed: the message stays and a later run takes it up by its place.
        run.errors++;
        const k = await keep(m, "retry");
        if (k === "kept") return "again";
        if (k === "full") { run.full++; return "skipped"; }
        // The write failed: the place must not pass it, so it is seen again; the scan goes on past it.
        return "stuck";
      }
      if (outcome === "limited") {
        // Over an hourly limit: kept for a later run (a flood of forged mail must not get real replies deleted), up to 24 hours.
        run.left++;
        const k = await keep(m, "limited");
        if (k === "kept") return "again";
        if (k === "full") { run.full++; return "skipped"; }
        return "stuck";
      }
      if (outcome === "duplicate") {
        // Our own key did not match (that was checked above), so the Message-ID was used by another sender's reply, or a
        // run's outcome was never saved: it may be a real reply that lost to a copy. It is not deleted, not counted as handled and
        // not written down (a flood of copies must not fill the retry room): it is left untouched and the run moves past it.
        // It is counted, so Health can say so: a reply must not vanish without a word.
        run.left++;
        run.duplicates++;
        return "done";
      }
      if (outcome === "held") {
        const d = await deliveryOf(email.tokens[0]);
        // The id as the envelope gave it, which is the one the sweep sees again.
        const id = m.messageId ?? `uid:${m.uid}`;
        // The reply this very message made, as receiveEmail told it; none known means the sweep never settles it early.
        const reply: number | null = heldId;
        if (d) {
          const { error } = await db().from("mailbox_held").insert({ message_id: id.slice(0, 300), workspace_id: d.workspaceId, recipient_id: d.recipientId, held_at: new Date(now()).toISOString(), uid: m.uid, uidvalidity: uv, reply_id: reply, dedupe_key: key });
          if (error?.code === "23505") { await session!.remove(m.uid); run.deleted++; return "done"; }
          if (error) throw new Error("held row");
        }
        await session!.hold(m.uid);
        run.held++;
        return "done";
      }
      // Recorded, posted, proposed, refused, or seen before ("duplicate"): dealt with, so it goes. What was taken is noted
      // first, so a copy that comes later is told from the start.
      if (key) await db().from("mailbox_seen").upsert({ dedupe_key: key, seen_at: new Date(now()).toISOString() }, { onConflict: "dedupe_key", ignoreDuplicates: true });
      await session!.remove(m.uid);
      run.deleted++;
      return "done";
    };

    // 1. Messages kept for a later try, by their place.
    const { data: pending } = await db().from("mailbox_pending").select("uid, kind, first_at").eq("uidvalidity", uv).order("first_at", { ascending: true }).limit(PENDING_PER_RUN);
    const rows = pending ?? [];
    const found = rows.length ? await session.messages(rows.map((r) => Number(r.uid))) : [];
    for (const r of rows) {
      const uid = Number(r.uid);
      const drop = () => db().from("mailbox_pending").delete().eq("uidvalidity", uv).eq("uid", uid);
      const m = found.find((x) => x.uid === uid);
      if (!m) { await drop(); continue; }
      const ageHours = (now() - new Date(r.first_at as string).getTime()) / 3_600_000;
      const verdict = pendingVerdict(r.kind as string, ageHours);
      if (verdict === "delete") {
        // A day over the limit: deleted without an answer, so a flood cannot make Ziffr write to anyone.
        await session.remove(uid);
        await drop();
        run.deleted++;
        continue;
      }
      if (verdict === "drop") { await drop(); continue; }
      if (verdict === "wait") continue;
      if (run.taken >= REPLIES_PER_RUN || now() > deadline) { run.left++; continue; }
      if ((await handle(m)) === "done") await drop();
    }

    // 2. New messages: only those above the place the last run reached, oldest first, and the place moves past each one dealt with.
    const fresh = await session.after(mark, MAILBOX_SCAN_LIMIT);
    let blocked = false;
    for (const m of fresh) {
      if (run.taken >= REPLIES_PER_RUN || now() > deadline) { run.left += fresh.length - fresh.indexOf(m); break; }
      // A message that could not be kept for a later try stops the run: the place stays below it and it is looked at again next run.
      // Nothing but the time stop and the cap ends the scan. Only a rate-limited reply within its caps that could not be written
      // down keeps the place below it (so it is seen again); the scan goes on past it without moving the place.
      if ((await handle(m)) === "stuck") blocked = true;
      if (blocked) continue;
      mark = m.uid;
      place = { uidValidity: uv, mark };
    }
    await db().from("mailbox_seen").delete().lt("seen_at", new Date(now() - 30 * 86_400_000).toISOString());
    await sweepHeld(session, uv, now, deadline, run, tellPerson);
  } catch (e) {
    run.state = "failed";
    run.reason = mailboxFailureWords(e);
  } finally {
    await session?.close();
    if (leaseValue) {
      try {
        // Compare-and-set: only where the lease is still this run's own value.
        await db().from("mailbox_state").update({ lease_until: null, ...(place ? { uidvalidity: place.uidValidity, last_uid: place.mark, fingerprint } : {}) }).eq("id", 1).eq("lease_until", leaseValue);
      } catch {
        // The lease frees itself after five minutes.
      }
    }
  }
  try {
    // Replies left because a cap was full are said once, in plain words, and are not a failure.
    const notes: string[] = [];
    if (run.full > 0) notes.push(`${run.full} ${run.full === 1 ? "reply was" : "replies were"} left in the mailbox because too many are waiting.`);
    if (run.duplicates > 0) notes.push(`${run.duplicates} ${run.duplicates === 1 ? "reply was" : "replies were"} left in the mailbox because their message ID was seen before.`);
    if (notes.length) run.note = notes.join(" ");
    await recordRun(run.state === "failed" ? run.reason ?? "The mailbox could not be read." : null, now(), tellAdmins, run.note ?? null);
  } catch {
    // Health is not worth failing the run for.
  }
  return run;
}

/** Seconds the sweep may spend, on its own clock, so a long run of messages never starves it. */
const SWEEP_SECONDS = 10;
/** Rows read in one batch of the sweep. */
const SWEEP_BATCH = 100;

/** Deletes the held replies that were confirmed or are 14 days old, and tells the person of one that went unconfirmed. A
 * held reply is found by its own row and settled by its own reply id (the one receiveEmail told, never a guess from the
 * clock); the message is deleted only by its stored place, and only when the message there still has the stored Message-ID
 * and the flag. Every row is looked at, in batches, until the sweep's own time is up. Where it cannot be told whether a
 * held reply was confirmed or ran out, nothing is said to the person. */
async function sweepHeld(session: MailboxSession, uv: number, now: () => number, _deadline: number, run: RepliesRun, tellPerson: NonNullable<RepliesDeps["tellPerson"]>): Promise<void> {
  const stop = now() + SWEEP_SECONDS * 1000;
  let after = -1;
  for (;;) {
    const { data: rows, error } = await db().from("mailbox_held").select("id, message_id, workspace_id, recipient_id, held_at, uid, uidvalidity, reply_id").gt("id", after).order("id", { ascending: true }).limit(SWEEP_BATCH);
    if (error || !rows?.length) return;
    const ids = rows.map((r) => r.reply_id).filter((x): x is number => x != null);
    const { data: still, error: e2 } = ids.length ? await db().from("held_replies").select("id").in("id", ids) : { data: [] as { id: number }[], error: null };
    // Unsure whether a held reply is still there: nothing is settled or said in this batch.
    const present = e2 ? null : new Set((still ?? []).map((x) => Number(x.id)));
    for (const r of rows) {
      after = r.id as number;
      if (now() > stop) return;
      const replyId = r.reply_id == null ? null : Number(r.reply_id);
      const verdict = heldVerdict({ ageMs: now() - new Date(r.held_at as string).getTime(), replyId, replyGone: present !== null && replyId != null && !present.has(replyId), days: HELD_MAILBOX_DAYS, linkHours: HELD_LINK_HOURS });
      if (verdict === "wait") continue;
      if (present === null && verdict === "settle") continue;
      let removed = false;
      if (r.uid != null && Number(r.uidvalidity) === uv) {
        const [m] = await session.messages([Number(r.uid)]);
        if (m && m.flagged && (m.messageId ?? `uid:${m.uid}`).slice(0, 300) === r.message_id) {
          await session.remove(m.uid);
          removed = true;
          run.heldDeleted++;
        }
      }
      await db().from("mailbox_held").delete().eq("id", r.id as number);
      if (removed && verdict === "expire") await tellPerson(r.workspace_id as string, r.recipient_id as string, "A reply by email was not confirmed", "A reply you sent by email was not confirmed in time, so Ziffr deleted it and recorded nothing. If it still matters, answer again in Ziffr.");
    }
    if (rows.length < SWEEP_BATCH) return;
  }
}
