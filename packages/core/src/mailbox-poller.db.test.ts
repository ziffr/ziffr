// The Mailbox poller against the real database, with a fake mailbox (spec 0083, ticket 2; GLOSSARY: Mailbox, Held Reply):
// the same rules as the signed forward (it hands every message to receiveEmail), deletion only after the outcome is
// committed, a message with no valid token left alone, a duplicate Message-ID deleted without a second record, a held reply
// kept and later deleted with the person told, a refusal for a message too large, nothing deleted when the mailbox cannot be
// reached, the host checked again on every connection, the limit of 50 a run, and Health with its notices to the
// Installation Admins.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { MAX_INBOUND_BYTES, type InboundEmail, type InboundOutcome } from "./inbound-email";
import { mailboxReplyAddress } from "./mailbox";
import { type MailboxConnector, type MailboxMessage, type MailboxSession } from "./mailbox-client";
import { FAILURES_BEFORE_TELLING, HELD_MAILBOX_DAYS, REPLIES_PER_RUN, repliesJob, type RepliesDeps } from "./mailbox-poller";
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
beforeEach(async () => { forgetStoredSettings(); await db().from("mailbox_health").delete().eq("id", 1); });
afterEach(async () => { delete process.env.ZIFFR_INBOUND_AUTHSERV_ID; for (const c of cleanups.splice(0)) await c(); });

type Fake = { uid: number; raw: string; size?: number; flagged?: boolean; seen?: boolean; from?: string | null; to: string[]; messageId?: string | null };
/** A mailbox in memory that answers as the real one does and keeps what was done to it. */
function fakeMailbox(messages: Fake[]) {
  const removed: number[] = [];
  const held: number[] = [];
  const session: MailboxSession = {
    async unseen() { return messages.filter((m) => !m.seen && !removed.includes(m.uid)).map(summary); },
    async flagged() { return messages.filter((m) => m.flagged && !removed.includes(m.uid)).map(summary); },
    async source(uid, max) { const m = messages.find((x) => x.uid === uid)!; return m.raw.length > max ? null : new TextEncoder().encode(m.raw); },
    async hold(uid) { held.push(uid); const m = messages.find((x) => x.uid === uid)!; m.seen = true; m.flagged = true; },
    async remove(uid) { removed.push(uid); },
    async close() {},
  };
  const summary = (m: Fake): MailboxMessage => ({ uid: m.uid, size: m.size ?? m.raw.length, flagged: Boolean(m.flagged), messageId: m.messageId === undefined ? `<m${m.uid}@client.test>` : m.messageId, from: m.from ?? null, to: m.to });
  const connect = vi.fn<MailboxConnector>(async () => session);
  return { removed, held, connect, messages };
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
    const run = await repliesJob({ ...deps(), connect: box.connect });
    expect(run).toMatchObject({ taken: 2, deleted: 2 });
    expect(await valuesOf(p.m.id)).toHaveLength(1);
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

  it("deletes a held reply the person confirmed, without telling them", async () => {
    const p = await prompted();
    const box = fakeMailbox([{ uid: 1, raw: p.raw("conf", "17", false), to: [p.to], from: p.annMail, messageId: "<conf@client.test>" }]);
    const tellPerson = vi.fn(async () => {});
    await repliesJob({ ...deps({ tellPerson }), connect: box.connect });
    await db().from("audit_events").insert({ workspace_id: p.w.id, actor_id: p.ann, actor_name: "Ann", kind: "email_reply.confirmed" });
    const run = await repliesJob({ ...deps({ tellPerson }), connect: box.connect });
    expect(run.heldDeleted).toBe(1);
    expect(box.removed).toEqual([1]);
    expect(tellPerson).not.toHaveBeenCalled();
  });

  it("answers a message that is too large, but only to the person it belongs to, then deletes it", async () => {
    const p = await prompted();
    const answer = vi.fn(async () => {});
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
  });

  it(`takes at most ${REPLIES_PER_RUN} messages a run and leaves the rest for the next`, async () => {
    const p = await prompted();
    const receive = vi.fn(async (_e: InboundEmail): Promise<InboundOutcome> => "refused");
    const box = fakeMailbox(Array.from({ length: REPLIES_PER_RUN + 2 }, (_, i) => ({ uid: i + 1, raw: p.raw(`n${i}`), to: [p.to], from: p.annMail })));
    const run = await repliesJob({ ...deps({ receive }), connect: box.connect });
    expect(run).toMatchObject({ taken: REPLIES_PER_RUN, deleted: REPLIES_PER_RUN, left: 2 });
    expect(receive).toHaveBeenCalledTimes(REPLIES_PER_RUN);
  });

  it("stops starting messages after its time is up", async () => {
    const p = await prompted();
    const receive = vi.fn(async (_e: InboundEmail): Promise<InboundOutcome> => "refused");
    let t = 1_000_000;
    const box = fakeMailbox(Array.from({ length: 5 }, (_, i) => ({ uid: i + 1, raw: p.raw(`t${i}`), to: [p.to], from: p.annMail })));
    const run = await repliesJob({ ...deps({ receive, seconds: 10 }), connect: box.connect, now: () => (t += 4000) });
    expect(run.left).toBeGreaterThan(0);
    expect(run.taken + run.left).toBe(5);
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
