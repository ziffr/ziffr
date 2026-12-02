// The Mailbox poller against the real database, with a fake mailbox (spec 0083, ticket 2; GLOSSARY: Mailbox, Held Reply):
// the same rules as the signed forward (it hands every message to receiveEmail), deletion only after the outcome is
// committed, a message with no valid token left alone, a duplicate Message-ID deleted without a second record, a held reply
// kept and later deleted with the person told, a refusal for a message too large, nothing deleted when the mailbox cannot be
// reached, the host checked again on every connection, the limit of 50 a run, and Health with its notices to the
// Installation Admins. Also: the place the run keeps (a window full of mail left alone never hides a new reply, a new
// UIDVALIDITY starts from the top), a copy deleted before it counts, a limited reply kept up to 24 hours, an unknown token
// not even downloaded, the lease, and a held reply settled and deleted only by its own id and place.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { MAX_INBOUND_BYTES, parseInbound, receiveEmail, type InboundEmail, type InboundOutcome } from "./inbound-email";
import { mailboxReplyAddress } from "./mailbox";
import { type MailboxConnector, type MailboxMessage, type MailboxSession } from "./mailbox-client";
import { FAILURES_BEFORE_TELLING, HELD_MAILBOX_DAYS, LIMITED_MAILBOX_HOURS, LIMITED_PER_SENDER, LIMITED_SHARE, PENDING_LIMIT, REPLIES_PER_RUN, repliesJob, type RepliesDeps } from "./mailbox-poller";
import { forgetStoredSettings, settingsInEffect } from "./settings-in-effect";
import { valuesOf, workspace } from "./test/db-fixtures";

const SETTINGS = {
  ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test",
  ZIFFR_INBOUND_DOMAIN: "in.ziffr.example.test", ZIFFR_INBOUND_SECRET: "w".repeat(40),
  ZIFFR_MAILBOX_ADDRESS: "ziffr@mail.example.test", ZIFFR_MAILBOX_HOST: "imap.example.test", ZIFFR_MAILBOX_USER: "ziffr", ZIFFR_MAILBOX_PASSWORD: "aaaa-bbbb-qqqq-zzzz", // gitleaks:allow
};
const saved: Record<string, string | undefined> = {};
let savedHealth: Record<string, unknown>[] = [];
beforeAll(async () => {
  for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; }
  savedHealth = (await db().from("mailbox_health").select("*")).data ?? [];
});
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  await db().from("mailbox_health").delete().eq("id", 1);
  if (savedHealth.length) await db().from("mailbox_health").insert(savedHealth);
  forgetStoredSettings();
});
const cleanups: (() => Promise<void>)[] = [];
beforeEach(async () => {
  forgetStoredSettings();
  await db().from("mailbox_health").delete().eq("id", 1);
  await db().from("mailbox_state").delete().eq("id", 1);
  await db().from("mailbox_pending").delete().gte("uid", 0);
  await db().from("mailbox_held").delete().gte("id", 0);
  await db().from("mailbox_seen").delete().gte("seen_at", "2000-01-01");
});
afterEach(async () => { delete process.env.ZIFFR_INBOUND_AUTHSERV_ID; delete process.env.ZIFFR_MAILBOX_AUTHSERV_ID; for (const c of cleanups.splice(0)) await c(); });

type Fake = { uid: number; raw: string; size?: number; flagged?: boolean; from?: string | null; to: string[]; messageId?: string | null };
/** A mailbox in memory that answers as the real one does and keeps what was done to it. */
function fakeMailbox(messages: Fake[], uidValidity = 7) {
  const removed: number[] = [];
  const held: number[] = [];
  const downloaded: number[] = [];
  const afterCalls: number[] = [];
  const box = { uidValidity };
  const live = () => messages.filter((m) => !removed.includes(m.uid));
  const summary = (m: Fake): MailboxMessage => ({ uid: m.uid, size: m.size ?? m.raw.length, flagged: Boolean(m.flagged), messageId: m.messageId === undefined ? `<m${m.uid}@client.test>` : m.messageId, from: m.from ?? null, to: m.to });
  const session: MailboxSession = {
    info() { return { uidValidity: box.uidValidity, top: messages.reduce((t, m) => Math.max(t, m.uid), 0) }; },
    async after(uid, limit) { afterCalls.push(uid); return live().filter((m) => m.uid > uid).sort((a, b) => a.uid - b.uid).slice(0, limit).map(summary); },
    async messages(uids) { return live().filter((m) => uids.includes(m.uid)).map(summary); },
    async source(uid, max) { downloaded.push(uid); const m = messages.find((x) => x.uid === uid)!; return m.raw.length > max ? null : new TextEncoder().encode(m.raw); },
    async hold(uid) { held.push(uid); const m = messages.find((x) => x.uid === uid)!; m.flagged = true; },
    async remove(uid) { removed.push(uid); },
    async close() {},
  };
  const connect = vi.fn<MailboxConnector>(async () => session);
  return { removed, held, downloaded, afterCalls, connect, messages, box };
}

/** Fills the retry room with rows of another numbering and tells the poller its place is known, so the first-run wipe leaves them. */
async function fillRoom(rows: { kind: string; sender_hash?: string }[]) {
  const fingerprint = createHash("sha256").update(`${SETTINGS.ZIFFR_MAILBOX_ADDRESS}|${SETTINGS.ZIFFR_MAILBOX_HOST}|993|${SETTINGS.ZIFFR_MAILBOX_USER}`).digest("hex");
  await db().from("mailbox_state").upsert({ id: 1, uidvalidity: 7, last_uid: 0, fingerprint });
  await db().from("mailbox_pending").insert(rows.map((r, i) => ({ uidvalidity: 99, uid: 1000 + i, first_at: new Date().toISOString(), ...r })));
}

const deps = (over: RepliesDeps = {}): RepliesDeps => ({ resolve: async () => ({ address: "203.0.113.7", servername: "imap.example.test" }), tellAdmins: async () => {}, tellPerson: async () => {}, answer: async () => {}, ...over });

/** A Prompt to a person and the token of its reply address, as the mailbox would receive a reply to it. */
async function prompted() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner", { email: `sara-${randomUUID().slice(0, 8)}@example.test` });
  const annMail = `ann-${randomUUID().slice(0, 8)}@example.test`;
  const ann = await w.person("member", { email: annMail });
  const m = await w.metric(sara, { name: "Orders", sources: ["web_form", "mail"] }); await w.token(m.id, ann);
  await deliverPrompt({ metricId: m.id, submitterId: ann, senderId: sara });
  const { data } = await db().from("deliveries").select("reply_token").eq("recipient_id", ann).not("reply_token", "is", null).limit(1).single();
  const to = mailboxReplyAddress(data!.reply_token as string, await settingsInEffect())!;
  const raw = (id: string, text = "17", vouched = true) => [...(vouched ? ["Authentication-Results: mx.provider.test; dmarc=pass header.from=example.test"] : []), `From: Ann <${annMail}>`, `To: ${to}`, "Subject: Re: Orders", `Message-ID: <${id}@client.test>`, "Content-Type: text/plain; charset=utf-8", "", text].join("\r\n");
  return { w, m, ann, annMail, to, raw };
}

describe("repliesJob", () => {
  it("records a reply, then deletes it from the mailbox, and the mailbox is empty of it", async () => {
    process.env.ZIFFR_INBOUND_AUTHSERV_ID = "mx.provider.test"; forgetStoredSettings();
    const p = await prompted();
    const box = fakeMailbox([{ uid: 1, raw: p.raw("one"), to: [p.to], from: p.annMail, messageId: "<one@client.test>" }]);
    const run = await repliesJob({ ...deps(), connect: box.connect });
    expect(run).toMatchObject({ state: "ok", taken: 1, deleted: 1, held: 0 });
    expect(await valuesOf(p.m.id)).toMatchObject([{ value: 17, submitter_id: p.ann, source: "mail" }]);
    expect(box.removed).toEqual([1]);
  });

  it("holds a vouched reply while no mail server name is confirmed, and takes it at once with the confirmed name (spec 0083, decision 6)", async () => {
    // Neither the confirmed name nor the signed forward's setting is in effect, from the environment or a page earlier tests saved.
    delete process.env.ZIFFR_INBOUND_AUTHSERV_ID; delete process.env.ZIFFR_MAILBOX_AUTHSERV_ID;
    await db().from("installation_settings").delete().in("name", ["ZIFFR_INBOUND_AUTHSERV_ID", "ZIFFR_MAILBOX_AUTHSERV_ID", "ZIFFR_MAILBOX_AUTHSERV_FOR"]);
    forgetStoredSettings();
    const p = await prompted();
    // The trust decision itself: with no name nobody vouches, with the header's name the reply is vouched for, with another name it is not.
    expect((await parseInbound(p.raw("x"), SETTINGS.ZIFFR_MAILBOX_ADDRESS)).verified).toBe(false);
    process.env.ZIFFR_MAILBOX_AUTHSERV_ID = "mx.provider.test"; forgetStoredSettings();
    expect((await parseInbound(p.raw("x"), SETTINGS.ZIFFR_MAILBOX_ADDRESS)).verified).toBe(true);
    process.env.ZIFFR_MAILBOX_AUTHSERV_ID = "other.provider.test"; forgetStoredSettings();
    expect((await parseInbound(p.raw("x"), SETTINGS.ZIFFR_MAILBOX_ADDRESS)).verified).toBe(false);
    delete process.env.ZIFFR_MAILBOX_AUTHSERV_ID; forgetStoredSettings();
    // "taken" counts every message with a known token that was dealt with, held ones too; what tells them apart is held, deleted and no value.
    const held = fakeMailbox([{ uid: 1, raw: p.raw("held"), to: [p.to], from: p.annMail, messageId: "<held@client.test>" }]);
    expect(await repliesJob({ ...deps(), connect: held.connect })).toMatchObject({ state: "ok", taken: 1, held: 1, deleted: 0 });
    expect(await valuesOf(p.m.id)).toEqual([]);
    expect(held.removed).toEqual([]);
    // The confirmed name is the Installation Setting the Confirm this name button stores. The poller keeps its place in the mailbox
    // between runs of one test, so each later message has a higher uid than the one before.
    process.env.ZIFFR_MAILBOX_AUTHSERV_ID = "mx.provider.test"; forgetStoredSettings();
    const p2 = await prompted();
    const box = fakeMailbox([{ uid: 2, raw: p2.raw("taken"), to: [p2.to], from: p2.annMail, messageId: "<taken@client.test>" }]);
    expect(await repliesJob({ ...deps(), connect: box.connect })).toMatchObject({ state: "ok", taken: 1, held: 0, deleted: 1 });
    expect(await valuesOf(p2.m.id)).toMatchObject([{ value: 17, source: "mail" }]);
    // A name that does not match the server's own header vouches for nothing.
    process.env.ZIFFR_MAILBOX_AUTHSERV_ID = "other.provider.test"; forgetStoredSettings();
    const p3 = await prompted();
    const wrong = fakeMailbox([{ uid: 3, raw: p3.raw("wrong"), to: [p3.to], from: p3.annMail, messageId: "<wrong@client.test>" }]);
    expect(await repliesJob({ ...deps(), connect: wrong.connect })).toMatchObject({ taken: 1, held: 1, deleted: 0 });
    expect(await valuesOf(p3.m.id)).toEqual([]);
  });

  it("connects to the checked address with the host's name for the certificate, checking the host on every run", async () => {
    const box = fakeMailbox([]);
    const resolve = vi.fn(async () => ({ address: "203.0.113.7", servername: "imap.example.test" }));
    await repliesJob({ ...deps({ resolve }), connect: box.connect });
    await repliesJob({ ...deps({ resolve }), connect: box.connect });
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(resolve).toHaveBeenCalledWith("imap.example.test");
    expect(box.connect).toHaveBeenCalledWith({ address: "203.0.113.7", servername: "imap.example.test", port: 993, user: "ziffr", password: "aaaa-bbbb-qqqq-zzzz" }); // gitleaks:allow
  });

  it("does not connect when the host now points inside the server's network", async () => {
    const box = fakeMailbox([]);
    const run = await repliesJob({ ...deps({ resolve: async () => { throw Object.assign(new Error("x"), { code: "EPRIVATEHOST" }); } }), connect: box.connect });
    expect(run).toMatchObject({ state: "failed", reason: "The mailbox host is inside this server's own network." });
    expect(box.connect).not.toHaveBeenCalled();
  });

  it("leaves a message with no valid token alone: not read, not held, not deleted", async () => {
    const receive = vi.fn(async (): Promise<InboundOutcome> => "recorded");
    const box = fakeMailbox([
      { uid: 1, raw: "From: a@x.test\r\n\r\nhi", to: ["ziffr@mail.example.test"] },
      { uid: 2, raw: "x", to: [`other+${"a".repeat(32)}@mail.example.test`] },
      { uid: 3, raw: "x", to: [`ziffr+short@mail.example.test`] },
      { uid: 4, raw: "x", to: [`ziffr+${"a".repeat(32)}@elsewhere.example.test`] },
    ]);
    const run = await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(run).toMatchObject({ state: "ok", taken: 0, deleted: 0 });
    expect(receive).not.toHaveBeenCalled();
    expect(box.removed).toEqual([]);
    expect(box.held).toEqual([]);
  });

  it("deletes a message seen twice without recording it again", async () => {
    process.env.ZIFFR_INBOUND_AUTHSERV_ID = "mx.provider.test"; forgetStoredSettings();
    const p = await prompted();
    const box = fakeMailbox([
      { uid: 1, raw: p.raw("twice"), to: [p.to], from: p.annMail, messageId: "<twice@client.test>" },
      { uid: 2, raw: p.raw("twice"), to: [p.to], from: p.annMail, messageId: "<twice@client.test>" },
    ]);
    const receive = vi.fn((e: InboundEmail) => receiveEmail(e));
    const run = await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(run).toMatchObject({ taken: 2, deleted: 2 });
    expect(await valuesOf(p.m.id)).toHaveLength(1);
    // The copy was deleted before receiveEmail saw it, so it used nothing of the sender's hourly limit and was not even downloaded.
    expect(receive).toHaveBeenCalledOnce();
    expect(box.downloaded).toEqual([1]);
    expect(box.removed).toEqual([1, 2]);
  });

  it("does not let a stranger's copy with the same Message-ID take the place of the person's own", async () => {
    const p = await prompted();
    const receive = vi.fn(async (): Promise<InboundOutcome> => "wrong_sender");
    const box = fakeMailbox([
      { uid: 1, raw: p.raw("same"), to: [p.to], from: p.annMail, messageId: "<same@client.test>" },
      { uid: 2, raw: p.raw("same"), to: [p.to], from: "stranger@example.test", messageId: "<same@client.test>" },
    ]);
    await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(receive).toHaveBeenCalledTimes(2);
  });

  it("deletes a second copy of a held reply and leaves the held one flagged", async () => {
    const p = await prompted();
    const receive = vi.fn((e: InboundEmail) => receiveEmail(e));
    const box = fakeMailbox([
      { uid: 1, raw: p.raw("hh", "17", false), to: [p.to], from: p.annMail, messageId: "<hh@client.test>" },
      { uid: 2, raw: p.raw("hh", "17", false), to: [p.to], from: p.annMail, messageId: "<hh@client.test>" },
    ]);
    const run = await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(run).toMatchObject({ held: 1, deleted: 1 });
    expect(receive).toHaveBeenCalledOnce();
    expect(box.removed).toEqual([2]);
  });

  it("keeps a held reply flagged, deletes it after 14 days and tells the person", async () => {
    const p = await prompted();
    const box = fakeMailbox([{ uid: 1, raw: p.raw("held", "17", false), to: [p.to], from: p.annMail, messageId: "<held@client.test>" }]);
    const tellPerson = vi.fn(async () => {});
    const first = await repliesJob({ ...deps({ tellPerson }), connect: box.connect });
    expect(first).toMatchObject({ taken: 1, held: 1, deleted: 0 });
    expect(box.held).toEqual([1]);
    expect(box.removed).toEqual([]);
    expect(await valuesOf(p.m.id)).toEqual([]);
    expect((await db().from("mailbox_held").select("message_id").eq("message_id", "<held@client.test>")).data).toHaveLength(1);
    // A later run leaves it alone.
    await repliesJob({ ...deps({ tellPerson }), connect: box.connect });
    expect(box.removed).toEqual([]);
    expect(tellPerson).not.toHaveBeenCalled();
    // 14 days on, it is deleted and the person is told.
    const later = Date.now() + (HELD_MAILBOX_DAYS * 86_400 + 60) * 1000;
    const swept = await repliesJob({ ...deps({ tellPerson }), connect: box.connect, now: () => later });
    expect(swept.heldDeleted).toBe(1);
    expect(box.removed).toEqual([1]);
    expect(tellPerson).toHaveBeenCalledOnce();
    expect((await db().from("mailbox_held").select("message_id").eq("message_id", "<held@client.test>")).data).toEqual([]);
  });

  it("deletes a held reply when its own held reply is gone, without telling the person; another confirmation of theirs settles nothing", async () => {
    const p = await prompted();
    const box = fakeMailbox([{ uid: 1, raw: p.raw("conf", "17", false), to: [p.to], from: p.annMail, messageId: "<conf@client.test>" }]);
    const tellPerson = vi.fn(async () => {});
    await repliesJob({ ...deps({ tellPerson }), connect: box.connect });
    const { data: row } = await db().from("mailbox_held").select("reply_id").eq("message_id", "<conf@client.test>").single();
    expect(row!.reply_id).not.toBeNull();
    // A confirmation of some other reply of the same person does not settle this one.
    await db().from("audit_events").insert({ workspace_id: p.w.id, actor_id: p.ann, actor_name: "Ann", kind: "email_reply.confirmed" });
    expect((await repliesJob({ ...deps({ tellPerson }), connect: box.connect })).heldDeleted).toBe(0);
    expect(box.removed).toEqual([]);
    // Its own held reply is confirmed (deleted): now it is settled.
    await db().from("held_replies").delete().eq("id", row!.reply_id);
    const run = await repliesJob({ ...deps({ tellPerson }), connect: box.connect });
    expect(run.heldDeleted).toBe(1);
    expect(box.removed).toEqual([1]);
    expect(tellPerson).not.toHaveBeenCalled();
  });

  it("deletes a held reply only where the message at its place is still the same one, flagged, whatever its Message-ID looks like", async () => {
    const p = await prompted();
    const weird = "<a),message_id.neq.x,(b@client.test>";
    const box = fakeMailbox([
      { uid: 1, raw: p.raw("w1", "17", false), to: [p.to], from: p.annMail, messageId: weird },
      { uid: 2, raw: p.raw("w2", "17", false), to: [p.to], from: p.annMail, messageId: "<w2@client.test>" },
    ]);
    await repliesJob({ ...deps(), connect: box.connect });
    expect(box.held).toEqual([1, 2]);
    // The message at uid 2 is now another one (the folder was changed under us): it must not be deleted.
    box.messages[1].messageId = "<other@client.test>";
    const later = Date.now() + (HELD_MAILBOX_DAYS * 86_400 + 60) * 1000;
    const swept = await repliesJob({ ...deps(), connect: box.connect, now: () => later });
    expect(swept.heldDeleted).toBe(1);
    expect(box.removed).toEqual([1]);
    expect((await db().from("mailbox_held").select("id")).data).toEqual([]);
  });

  it("clears a held row 14 days old even when its message was never flagged", async () => {
    const p = await prompted();
    await db().from("mailbox_held").insert({ message_id: "<never@client.test>", workspace_id: p.w.id, recipient_id: p.ann, held_at: new Date(Date.now() - 15 * 86_400_000).toISOString(), uid: null, uidvalidity: null });
    const box = fakeMailbox([]);
    await repliesJob({ ...deps(), connect: box.connect });
    expect((await db().from("mailbox_held").select("id")).data).toEqual([]);
    expect(box.removed).toEqual([]);
  });

  it("answers a message that is too large, but only to the person it belongs to, then deletes it", async () => {
    const p = await prompted();
    const answer = vi.fn<NonNullable<RepliesDeps["answer"]>>(async () => {});
    const box = fakeMailbox([
      { uid: 1, raw: "x", size: MAX_INBOUND_BYTES + 1, to: [p.to], from: p.annMail },
      { uid: 2, raw: "x", size: MAX_INBOUND_BYTES + 1, to: [p.to], from: "someone-else@example.test" },
    ]);
    const run = await repliesJob({ ...deps({ answer }), connect: box.connect });
    expect(run.deleted).toBe(2);
    expect(box.removed).toEqual([1, 2]);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer.mock.calls[0][1]).toBe(p.annMail);
  });

  it("deletes and skips nothing when the mailbox cannot be reached, and takes the message up when it can", async () => {
    const p = await prompted();
    const box = fakeMailbox([{ uid: 1, raw: p.raw("later", "17", false), to: [p.to], from: p.annMail }]);
    const down = await repliesJob({ ...deps(), connect: async () => { throw Object.assign(new Error("refused"), { code: "ECONNREFUSED" }); } });
    expect(down).toMatchObject({ state: "failed", taken: 0, deleted: 0, reason: "The mailbox host refused the connection; the port may be closed." });
    expect(box.removed).toEqual([]);
    const up = await repliesJob({ ...deps(), connect: box.connect });
    expect(up).toMatchObject({ state: "ok", taken: 1 });
  });

  it("does not delete a message whose outcome could not be recorded", async () => {
    const p = await prompted();
    const box = fakeMailbox([{ uid: 1, raw: p.raw("boom"), to: [p.to], from: p.annMail }]);
    const run = await repliesJob({ ...deps({ receive: async () => { throw new Error("The email could not be recorded."); } }), connect: box.connect });
    expect(run).toMatchObject({ state: "ok", errors: 1, deleted: 0 });
    expect(box.removed).toEqual([]);
    // It is kept by its place and taken up again, though the run's place has moved on.
    expect((await db().from("mailbox_pending").select("uid, kind")).data).toEqual([{ uid: 1, kind: "retry" }]);
    const again = await repliesJob({ ...deps({ receive: async () => "recorded" }), connect: box.connect });
    expect(again.deleted).toBe(1);
    expect(box.removed).toEqual([1]);
    expect((await db().from("mailbox_pending").select("uid")).data).toEqual([]);
  });

  it(`takes at most ${REPLIES_PER_RUN} messages a run and leaves the rest for the next`, async () => {
    const p = await prompted();
    const receive = vi.fn(async (): Promise<InboundOutcome> => "refused");
    const box = fakeMailbox(Array.from({ length: REPLIES_PER_RUN + 2 }, (_, i) => ({ uid: i + 1, raw: p.raw(`n${i}`), to: [p.to], from: p.annMail })));
    const run = await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(run).toMatchObject({ taken: REPLIES_PER_RUN, deleted: REPLIES_PER_RUN, left: 2 });
    expect(receive).toHaveBeenCalledTimes(REPLIES_PER_RUN);
    const next = await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(next).toMatchObject({ taken: 2, deleted: 2, left: 0 });
  });

  it("stops starting messages after its time is up", async () => {
    const p = await prompted();
    const receive = vi.fn(async (): Promise<InboundOutcome> => "refused");
    let t = 1_000_000;
    const box = fakeMailbox(Array.from({ length: 5 }, (_, i) => ({ uid: i + 1, raw: p.raw(`t${i}`), to: [p.to], from: p.annMail })));
    const run = await repliesJob({ ...deps({ receive, seconds: 10 }), connect: box.connect, now: () => (t += 4000) });
    expect(run.left).toBeGreaterThan(0);
    expect(run.taken + run.left).toBe(5);
  });

  it("never lets mail that is left alone hide a new reply: the run keeps its place and moves past it", async () => {
    const p = await prompted();
    const receive = vi.fn(async (): Promise<InboundOutcome> => "recorded");
    const noise = Array.from({ length: 450 }, (_, i) => ({ uid: i + 1, raw: "x", to: ["someone@mail.example.test"] }));
    const box = fakeMailbox([...noise, { uid: 451, raw: p.raw("late"), to: [p.to], from: p.annMail }]);
    for (let i = 0; i < 4; i++) expect((await repliesJob({ ...deps({ receive }), connect: box.connect })).state).toBe("ok");
    expect(receive).toHaveBeenCalledOnce();
    expect(box.removed).toEqual([451]);
    // Each run read only above the place of the one before.
    expect(box.afterCalls.slice(0, 3)).toEqual([0, 200, 400]);
    expect(box.afterCalls[box.afterCalls.length - 1]).toBe(451);
  });

  it("starts again from the current top, touching nothing, when the mailbox's UIDVALIDITY changes", async () => {
    const p = await prompted();
    const receive = vi.fn(async (): Promise<InboundOutcome> => "recorded");
    const box = fakeMailbox([{ uid: 1, raw: p.raw("a"), to: [p.to], from: p.annMail }]);
    await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(box.removed).toEqual([1]);
    box.box.uidValidity = 8;
    box.messages.push({ uid: 1, raw: p.raw("b"), to: [p.to], from: p.annMail }, { uid: 2, raw: p.raw("c"), to: [p.to], from: p.annMail });
    box.removed.length = 0;
    await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(receive).toHaveBeenCalledOnce();
    expect(box.removed).toEqual([]);
    expect((await db().from("mailbox_state").select("uidvalidity, last_uid").eq("id", 1).single()).data).toMatchObject({ uidvalidity: 8, last_uid: 2 });
    box.messages.push({ uid: 3, raw: p.raw("d"), to: [p.to], from: p.annMail });
    await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(box.removed).toEqual([3]);
  });

  it("does not download or touch a message whose token no reply has, and moves past it", async () => {
    const receive = vi.fn(async (): Promise<InboundOutcome> => "recorded");
    const box = fakeMailbox([{ uid: 1, raw: "x", to: [`ziffr+${"Q".repeat(32)}@mail.example.test`], from: "a@example.test" }]);
    const run = await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(run).toMatchObject({ state: "ok", taken: 0, deleted: 0 });
    expect(box.downloaded).toEqual([]);
    expect(box.removed).toEqual([]);
    expect(receive).not.toHaveBeenCalled();
    await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(box.afterCalls).toEqual([0, 1]);
  });

  it("keeps a reply that was over the limit for a later run, and deletes it unanswered after 24 hours", async () => {
    const p = await prompted();
    const answer = vi.fn(async () => {});
    let outcome: InboundOutcome = "limited";
    const receive = vi.fn(async (): Promise<InboundOutcome> => outcome);
    const box = fakeMailbox([{ uid: 1, raw: p.raw("lim"), to: [p.to], from: p.annMail }, { uid: 2, raw: p.raw("lim2"), to: [p.to], from: p.annMail }]);
    await repliesJob({ ...deps({ receive, answer }), connect: box.connect });
    expect(box.removed).toEqual([]);
    expect((await db().from("mailbox_pending").select("uid, kind").order("uid")).data).toEqual([{ uid: 1, kind: "limited" }, { uid: 2, kind: "limited" }]);
    // Under the limit again: taken, then deleted.
    outcome = "recorded";
    await repliesJob({ ...deps({ receive, answer }), connect: box.connect });
    expect(box.removed).toEqual([1, 2]);
    expect((await db().from("mailbox_pending").select("uid")).data).toEqual([]);
    // Another that stays limited past a day goes without an answer.
    box.messages.push({ uid: 3, raw: p.raw("lim3"), to: [p.to], from: p.annMail });
    outcome = "limited";
    await repliesJob({ ...deps({ receive, answer }), connect: box.connect });
    expect(box.removed).toEqual([1, 2]);
    const calls = receive.mock.calls.length;
    await repliesJob({ ...deps({ receive, answer }), connect: box.connect, now: () => Date.now() + (LIMITED_MAILBOX_HOURS * 3600 + 60) * 1000 });
    expect(box.removed).toEqual([1, 2, 3]);
    expect(receive.mock.calls.length).toBe(calls);
    expect(answer).not.toHaveBeenCalled();
  });

  it("leaves a message alone when its Message-ID was used by another sender's reply: not deleted, not counted, not written down, and the place moves past it", async () => {
    const p = await prompted();
    const receive = vi.fn(async (): Promise<InboundOutcome> => "duplicate");
    const box = fakeMailbox([{ uid: 1, raw: p.raw("taken"), to: [p.to], from: p.annMail, messageId: "<taken@client.test>" }]);
    const run = await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(run).toMatchObject({ state: "ok", deleted: 0, duplicates: 1, note: "1 reply was left in the mailbox because their message ID was seen before." });
    expect((await db().from("mailbox_health").select("note").eq("id", 1).single()).data!.note).toBe(run.note);
    expect(box.removed).toEqual([]);
    expect((await db().from("mailbox_seen").select("dedupe_key")).data).toEqual([]);
    expect((await db().from("mailbox_pending").select("uid")).data).toEqual([]);
    expect((await db().from("mailbox_state").select("last_uid").eq("id", 1).single()).data!.last_uid).toBe(1);
    await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(receive).toHaveBeenCalledOnce();
  });

  it("is not stopped by a flood of copies and limited replies: a real reply behind them is still taken in the same run", async () => {
    const p = await prompted();
    // The retry room is already nearly full of forged senders' rows, and copies come first in the mailbox.
    await fillRoom(Array.from({ length: PENDING_LIMIT }, (_, i) => ({ kind: "limited", sender_hash: `forged-${i}` })));
    const receive = vi.fn(async (e: InboundEmail): Promise<InboundOutcome> => (e.text?.includes("real") ? "recorded" : e.text?.includes("copy") ? "duplicate" : "limited"));
    const flood: Fake[] = Array.from({ length: 10 }, (_, i) => ({ uid: i + 1, raw: p.raw(`f${i}`, i % 2 ? "copy" : "limited"), to: [p.to], from: `forged${i}@example.test`, messageId: `<f${i}@client.test>` }));
    const box = fakeMailbox([...flood, { uid: 20, raw: p.raw("real", "real"), to: [p.to], from: p.annMail, messageId: "<real@client.test>" }]);
    const run = await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(run.state).toBe("ok");
    expect(box.removed).toEqual([20]);
    expect(run.full).toBe(5);
    expect((await db().from("mailbox_state").select("last_uid").eq("id", 1).single()).data!.last_uid).toBe(20);
  });

  it("keeps at most 5 limited replies for one sender and leaves the rest untouched, moving past them", async () => {
    const p = await prompted();
    const receive = vi.fn(async (): Promise<InboundOutcome> => "limited");
    const box = fakeMailbox(Array.from({ length: LIMITED_PER_SENDER + 3 }, (_, i) => ({ uid: i + 1, raw: p.raw(`s${i}`), to: [p.to], from: p.annMail, messageId: `<s${i}@client.test>` })));
    const run = await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect((await db().from("mailbox_pending").select("uid")).data).toHaveLength(LIMITED_PER_SENDER);
    expect(run.full).toBe(3);
    expect(run.note).toBe("3 replies were left in the mailbox because too many are waiting.");
    expect(box.removed).toEqual([]);
    expect((await db().from("mailbox_state").select("last_uid").eq("id", 1).single()).data!.last_uid).toBe(LIMITED_PER_SENDER + 3);
    expect((await db().from("mailbox_health").select("note, failures_in_row").eq("id", 1).single()).data).toEqual({ note: run.note, failures_in_row: 0 });
  });

});

describe("repliesJob, limits and recovery", () => {
  it("lets limited replies use only 80 percent of the room, so other kinds always find a place", async () => {
    const p = await prompted();
    const cap = Math.floor(PENDING_LIMIT * LIMITED_SHARE);
    await fillRoom(Array.from({ length: cap }, (_, i) => ({ kind: "limited", sender_hash: `forged-${i}` })));
    const tellAdmins = vi.fn(async () => {});
    const limited = fakeMailbox([{ uid: 1, raw: p.raw("l"), to: [p.to], from: p.annMail }]);
    const run = await repliesJob({ ...deps({ receive: async () => "limited", tellAdmins }), connect: limited.connect });
    expect(run).toMatchObject({ state: "ok", full: 1 });
    expect((await db().from("mailbox_pending").select("uid", { count: "exact", head: true })).count).toBe(cap);
    expect(tellAdmins).not.toHaveBeenCalled();
    // A retry still finds room.
    const retry = fakeMailbox([{ uid: 2, raw: p.raw("r"), to: [p.to], from: p.annMail }]);
    await repliesJob({ ...deps({ receive: async () => { throw new Error("The email could not be recorded."); } }), connect: retry.connect });
    expect((await db().from("mailbox_pending").select("uid, kind").eq("uid", 2)).data).toEqual([{ uid: 2, kind: "retry" }]);
  });

  it("stops keeping anything at the total limit, leaves the message untouched and moves past it", async () => {
    const p = await prompted();
    await fillRoom(Array.from({ length: PENDING_LIMIT }, () => ({ kind: "retry" })));
    const box = fakeMailbox([{ uid: 1, raw: p.raw("full"), to: [p.to], from: p.annMail }]);
    const run = await repliesJob({ ...deps({ receive: async () => { throw new Error("The email could not be recorded."); } }), connect: box.connect });
    expect(run.full).toBe(1);
    expect(box.removed).toEqual([]);
    expect((await db().from("mailbox_state").select("last_uid").eq("id", 1).single()).data!.last_uid).toBe(1);
  });

  it("deletes a copy of a message only when the poller's own key matched", async () => {
    process.env.ZIFFR_INBOUND_AUTHSERV_ID = "mx.provider.test"; forgetStoredSettings();
    const p = await prompted();
    const receive = vi.fn((e: InboundEmail) => receiveEmail(e));
    const box = fakeMailbox([
      { uid: 1, raw: p.raw("own"), to: [p.to], from: p.annMail, messageId: "<own@client.test>" },
      { uid: 2, raw: p.raw("own"), to: [p.to], from: p.annMail, messageId: "<own@client.test>" },
    ]);
    await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(box.removed).toEqual([1, 2]);
  });

  it("does not let a run that hung past its lease free the next run's lease or overwrite its place", async () => {
    const box = fakeMailbox([{ uid: 5, raw: "x", to: ["ziffr@mail.example.test"] }]);
    const other = new Date(Date.now() + 240_000).toISOString();
    // A newer run took the lease while this one was away at the mailbox.
    box.connect.mockImplementationOnce(async () => {
      await db().from("mailbox_state").update({ lease_until: other, last_uid: 99 }).eq("id", 1);
      return (await box.connect.getMockImplementation()!({ address: "", port: 993, user: "", password: "" })) as MailboxSession;
    });
    await repliesJob({ ...deps(), connect: box.connect });
    const { data } = await db().from("mailbox_state").select("lease_until, last_uid").eq("id", 1).single();
    expect(new Date(data!.lease_until as string).toISOString()).toBe(other);
    expect(Number(data!.last_uid)).toBe(99);
  });

  it("settles a held reply by the id receiveEmail gave, however old it is and whatever the clock says", async () => {
    const p = await prompted();
    const box = fakeMailbox([{ uid: 1, raw: p.raw("byid", "17", false), to: [p.to], from: p.annMail, messageId: "<byid@client.test>" }]);
    const tellPerson = vi.fn(async () => {});
    await repliesJob({ ...deps({ tellPerson }), connect: box.connect });
    const { data: row } = await db().from("mailbox_held").select("reply_id").eq("message_id", "<byid@client.test>").single();
    expect(row!.reply_id).not.toBeNull();
    await db().from("held_replies").delete().eq("id", row!.reply_id);
    // Ten hours on: still before the link could run out, and settled all the same.
    const run = await repliesJob({ ...deps({ tellPerson }), connect: box.connect, now: () => Date.now() + 10 * 3_600_000 });
    expect(run.heldDeleted).toBe(1);
    expect(tellPerson).not.toHaveBeenCalled();
  });

  it("looks at every held row, not only the oldest 100, and stays silent for a row it cannot tell", async () => {
    const p = await prompted();
    const rows = Array.from({ length: 130 }, (_, i) => ({ message_id: `<bulk${i}@client.test>`, workspace_id: p.w.id, recipient_id: p.ann, held_at: new Date(Date.now() - 15 * 86_400_000).toISOString(), uid: null, uidvalidity: null }));
    await db().from("mailbox_held").insert(rows);
    const box = fakeMailbox([]);
    await repliesJob({ ...deps(), connect: box.connect });
    expect((await db().from("mailbox_held").select("id")).data).toEqual([]);
  });

  it("does not move its place past a limited reply whose write failed, yet goes on and takes the reply behind it", async () => {
    const p = await prompted();
    const receive = vi.fn(async (e: InboundEmail): Promise<InboundOutcome> => (e.text?.includes("real") ? "recorded" : "limited"));
    const box = fakeMailbox([
      { uid: 1, raw: p.raw("a", "limited"), to: [p.to], from: p.annMail, messageId: "<a@client.test>" },
      { uid: 2, raw: p.raw("real", "real"), to: [p.to], from: p.annMail, messageId: "<real@client.test>" },
    ]);
    // Writes to the retry room fail; reads work.
    const client = db();
    const orig = client.from.bind(client);
    const spy = vi.spyOn(client, "from").mockImplementation(((t: string) => {
      const b = orig(t as never) as unknown as Record<string, unknown>;
      if (t !== "mailbox_pending") return b as never;
      return new Proxy(b, { get: (target, prop) => (prop === "upsert" ? () => Promise.resolve({ error: { message: "write failed" } }) : (target[prop as string] as (...a: unknown[]) => unknown).bind(target)) }) as never;
    }) as never);
    try {
      await repliesJob({ ...deps({ receive }), connect: box.connect });
    } finally {
      spy.mockRestore();
    }
    expect(box.removed).toEqual([2]);
    expect((await db().from("mailbox_state").select("last_uid").eq("id", 1).single()).data!.last_uid).toBe(0);
  });

  it("does not move its place past a reply whose outcome could not be saved and whose retry write failed, yet takes the reply behind it", async () => {
    const p = await prompted();
    const receive = vi.fn(async (e: InboundEmail): Promise<InboundOutcome> => {
      if (e.text?.includes("real")) return "recorded";
      throw new Error("not committed");
    });
    const box = fakeMailbox([
      { uid: 1, raw: p.raw("a", "broken"), to: [p.to], from: p.annMail, messageId: "<a@client.test>" },
      { uid: 2, raw: p.raw("real", "real"), to: [p.to], from: p.annMail, messageId: "<real@client.test>" },
    ]);
    const client = db();
    const orig = client.from.bind(client);
    const spy = vi.spyOn(client, "from").mockImplementation(((t: string) => {
      const b = orig(t as never) as unknown as Record<string, unknown>;
      if (t !== "mailbox_pending") return b as never;
      return new Proxy(b, { get: (target, prop) => (prop === "upsert" ? () => Promise.resolve({ error: { message: "write failed" } }) : (target[prop as string] as (...a: unknown[]) => unknown).bind(target)) }) as never;
    }) as never);
    try {
      await repliesJob({ ...deps({ receive }), connect: box.connect });
    } finally {
      spy.mockRestore();
    }
    expect(box.removed).toEqual([2]);
    expect((await db().from("mailbox_state").select("last_uid").eq("id", 1).single()).data!.last_uid).toBe(0);
  });

  it("clears the duplicate note at the next run that has none", async () => {
    const p = await prompted();
    let outcome: InboundOutcome = "duplicate";
    const receive = vi.fn(async (): Promise<InboundOutcome> => outcome);
    const box = fakeMailbox([{ uid: 1, raw: p.raw("taken"), to: [p.to], from: p.annMail, messageId: "<taken@client.test>" }]);
    await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect((await db().from("mailbox_health").select("note").eq("id", 1).single()).data!.note).not.toBeNull();
    outcome = "recorded";
    await repliesJob({ ...deps({ receive }), connect: fakeMailbox([]).connect });
    expect((await db().from("mailbox_health").select("note").eq("id", 1).single()).data!.note).toBeNull();
  });

  it("does not overlap with a run that holds the lease, and takes the lease again once its time is up", async () => {
    const box = fakeMailbox([]);
    await db().from("mailbox_state").upsert({ id: 1, lease_until: new Date(Date.now() + 120_000).toISOString() });
    const busy = await repliesJob({ ...deps(), connect: box.connect });
    expect(busy.state).toBe("busy");
    expect(box.connect).not.toHaveBeenCalled();
    await db().from("mailbox_state").update({ lease_until: new Date(Date.now() - 1000).toISOString() }).eq("id", 1);
    expect((await repliesJob({ ...deps(), connect: box.connect })).state).toBe("ok");
    expect((await db().from("mailbox_state").select("lease_until").eq("id", 1).single()).data!.lease_until).toBeNull();
  });

  it("tells the Installation Admins once after three failed runs in a row, and once when it recovers", async () => {
    const tellAdmins = vi.fn(async () => {});
    const box = fakeMailbox([]);
    const down = async () => { throw Object.assign(new Error("no"), { authenticationFailed: true }); };
    for (let i = 0; i < FAILURES_BEFORE_TELLING + 2; i++) await repliesJob({ ...deps({ tellAdmins }), connect: down });
    expect(tellAdmins).toHaveBeenCalledTimes(1);
    expect(String(tellAdmins.mock.calls[0])).not.toContain("aaaa-bbbb-qqqq-zzzz"); // gitleaks:allow
    const { data } = await db().from("mailbox_health").select("failure, failures_in_row").eq("id", 1).single();
    expect(data).toMatchObject({ failure: "The mailbox did not accept the user or password.", failures_in_row: FAILURES_BEFORE_TELLING + 2 });
    await repliesJob({ ...deps({ tellAdmins }), connect: box.connect });
    expect(tellAdmins).toHaveBeenCalledTimes(2);
    await repliesJob({ ...deps({ tellAdmins }), connect: box.connect });
    expect(tellAdmins).toHaveBeenCalledTimes(2);
  });
});
