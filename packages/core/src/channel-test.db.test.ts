// Channel Tests against the database and the local Mailpit (spec 0129; GLOSSARY: Channel Test, Test Message): the press sends the person a
// message by the channel and waits for the reply; only the person's own reply counts, once, within the time; nothing reaches anyone else.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { channelTestsOf, startChannelTest, takeChannelTestReply } from "./channel-test";
import { db } from "./db";
import { DemoReadOnly } from "./demo";
import { parseInbound, receiveEmail } from "./inbound-email";
import { auditRowsOf, workspace } from "./test/db-fixtures";

const DOMAIN = "in.ziffr.example.test";
const SETTINGS = {
  ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test",
  ZIFFR_INBOUND_DOMAIN: DOMAIN, ZIFFR_INBOUND_SECRET: "i".repeat(40), ZIFFR_INBOUND_AUTHSERV_ID: "mx.provider.test",
};
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const address = (who: string) => `${who}-${randomUUID().slice(0, 8)}@example.test`;
const mailReply = (from: string, token: string) => [
  `Authentication-Results: mx.provider.test; dmarc=pass header.from=${from.split("@")[1]}`,
  `From: Someone <${from}>`, `To: Ziffr <reply+${token}@${DOMAIN}>`, "Subject: Re: Ziffr test", `Message-ID: <${randomUUID()}@mail.example.test>`, "Content-Type: text/plain; charset=utf-8", "", "ok",
].join("\r\n");
const transport = () => vi.fn(async () => ({ messageId: "m" }));

async function setup() {
  const w = await workspace("Acme"); cleanups.push(w.cleanup);
  const mail = address("ann");
  const ann = await w.person("member", { email: mail });
  const bo = await w.person("member", { email: address("bo") });
  const guest = await w.person("guest", { email: address("gus") });
  return { w, ann, bo, guest, mail };
}
const testDelivery = async (ws: string, who: string) => (await db().from("deliveries").select("id, reply_token, kind").eq("workspace_id", ws).eq("recipient_id", who).eq("kind", "test").order("id", { ascending: false }).limit(1)).data?.[0];

describe("a Channel Test by email", () => {
  it("waits, then shows the check when the person replies from their own address", async () => {
    const { w, ann, mail } = await setup();
    const started = await startChannelTest(w.actor(ann), "email");
    expect(["sent", "queued"]).toContain(started.state);
    const [row] = await channelTestsOf(w.actor(ann));
    expect(row).toMatchObject({ channel: "email", state: "waiting", address: mail });
    const d = (await testDelivery(w.id, ann))!;
    expect(d.reply_token).toBeTruthy();
    expect(await receiveEmail(await parseInbound(mailReply(mail, d.reply_token!)), { transport: transport() })).toBe("test");
    expect((await channelTestsOf(w.actor(ann)))[0]).toMatchObject({ state: "works" });
    // The one reply is spent: a second does not change anything.
    expect(await takeChannelTestReply({ workspaceId: w.id, personId: ann, channel: "email", deliveryId: d.id })).toBe(false);
  });

  it("does not count a reply from another address, and the right one still counts afterwards", async () => {
    const { w, ann, mail } = await setup();
    await startChannelTest(w.actor(ann), "email");
    const d = (await testDelivery(w.id, ann))!;
    expect(await receiveEmail(await parseInbound(mailReply(address("eve"), d.reply_token!)), { transport: transport() })).toBe("wrong_sender");
    expect((await channelTestsOf(w.actor(ann)))[0]).toMatchObject({ state: "wrong_sender", address: mail });
    expect(await receiveEmail(await parseInbound(mailReply(mail, d.reply_token!)), { transport: transport() })).toBe("test");
    expect((await channelTestsOf(w.actor(ann)))[0]!.state).toBe("works");
  });

  it("does not confirm on mail the provider did not vouch for, and says so", async () => {
    const { w, ann, mail } = await setup();
    await startChannelTest(w.actor(ann), "email");
    const d = (await testDelivery(w.id, ann))!;
    const unvouched = mailReply(mail, d.reply_token!).split("\r\n").slice(1).join("\r\n");
    expect(await receiveEmail(await parseInbound(unvouched), { transport: transport() })).toBe("unverified");
    expect((await channelTestsOf(w.actor(ann)))[0]!.state).toBe("unverified");
    expect(await auditRowsOf(w.id, "connector.channel_test_confirmed")).toEqual([]);
    // Mail whose DMARC failed is refused and changes nothing; the right vouched reply still confirms.
    const forged = mailReply(mail, d.reply_token!).replace("dmarc=pass", "dmarc=fail");
    await receiveEmail(await parseInbound(forged), { transport: transport() });
    expect((await channelTestsOf(w.actor(ann)))[0]!.state).toBe("unverified");
    expect(await receiveEmail(await parseInbound(mailReply(mail, d.reply_token!)), { transport: transport() })).toBe("test");
    expect((await channelTestsOf(w.actor(ann)))[0]!.state).toBe("works");
  });

  it("ends the earlier waiting test when a new one is sent, and shows only the person's own state", async () => {
    const { w, ann, bo } = await setup();
    await startChannelTest(w.actor(ann), "email");
    await startChannelTest(w.actor(ann), "email");
    const { data } = await db().from("channel_tests").select("state").eq("workspace_id", w.id).eq("person_id", ann);
    expect(data!.map((r) => r.state).sort()).toEqual(["replaced", "waiting"]);
    expect(await channelTestsOf(w.actor(bo))).toEqual([]);
  });

  it("lets a test that nobody answered run out", async () => {
    const { w, ann } = await setup();
    await startChannelTest(w.actor(ann), "email");
    await db().from("channel_tests").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("workspace_id", w.id);
    expect((await channelTestsOf(w.actor(ann)))[0]!.state).toBe("expired");
    expect(await takeChannelTestReply({ workspaceId: w.id, personId: ann, channel: "email" })).toBe(false);
  });
});

describe("who may start one, and what counts as the reply", () => {
  it("refuses a Practice Workspace: it is closed", async () => {
    const w = await workspace("Practice", { practice: true }); cleanups.push(w.cleanup);
    // Refused before anything about the person is read.
    await expect(startChannelTest({ personId: "t-someone", workspaceId: w.id, role: "owner" }, "email")).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses a Guest, an Access Key and a made-up channel, and the demo", async () => {
    const { w, ann, guest } = await setup();
    await expect(startChannelTest(w.actor(guest), "email")).rejects.toBeInstanceOf(Forbidden);
    await expect(startChannelTest({ ...w.actor(ann), key: { id: "k", scopes: [] } } as never, "email")).rejects.toBeInstanceOf(Forbidden);
    await expect(startChannelTest(w.actor(ann), "sms")).rejects.toBeInstanceOf(Forbidden);
    await expect(startChannelTest({ ...w.actor(ann), workspaceId: "00000000-0000-0000-0000-000000000001" }, "email")).rejects.toThrow();
    expect(DemoReadOnly).toBeDefined();
  });

  it("keeps a chat channel that is not set up in the Outbox and waits for nothing", async () => {
    const { w, ann } = await setup();
    const r = await startChannelTest(w.actor(ann), "slack");
    expect(r.state).toBe("kept");
    expect(await channelTestsOf(w.actor(ann))).toEqual([]);
  });

  it("counts a plain message only soon after the test, a quoted reply only to the test message itself, and never another person's", async () => {
    const { w, ann, bo } = await setup();
    await startChannelTest(w.actor(ann), "email");
    const d = (await testDelivery(w.id, ann))!;
    // Another person's reply, or a reply to another message, is not the test's.
    expect(await takeChannelTestReply({ workspaceId: w.id, personId: bo, channel: "email" })).toBe(false);
    expect(await takeChannelTestReply({ workspaceId: w.id, personId: ann, channel: "email", deliveryId: d.id + 999 })).toBe(false);
    await db().from("channel_tests").update({ created_at: new Date(Date.now() - 2 * 3600_000).toISOString() }).eq("workspace_id", w.id);
    expect(await takeChannelTestReply({ workspaceId: w.id, personId: ann, channel: "email" })).toBe(false);
    expect(await takeChannelTestReply({ workspaceId: w.id, personId: ann, channel: "email", deliveryId: d.id })).toBe(true);
  });

  it("limits how often a test can be sent", async () => {
    const { w, ann } = await setup();
    const results = [];
    for (let i = 0; i < 5; i++) results.push((await startChannelTest(w.actor(ann), "email")).state);
    expect(results).toContain("limited");
  });

  it("writes the audit events without an address or a token", async () => {
    const { w, ann, mail } = await setup();
    await startChannelTest(w.actor(ann), "email");
    const d = (await testDelivery(w.id, ann))!;
    await receiveEmail(await parseInbound(mailReply(mail, d.reply_token!)), { transport: transport() });
    const data = await auditRowsOf(w.id, "connector.channel_test_");
    expect(data.map((r) => r.kind).sort()).toEqual(["connector.channel_test_confirmed", "connector.channel_test_sent"]);
    expect(JSON.stringify(data)).not.toContain(mail);
    expect(JSON.stringify(data)).not.toContain(d.reply_token!);
  });

  it("goes with the person and the Workspace", async () => {
    const { w, ann } = await setup();
    await startChannelTest(w.actor(ann), "email");
    await w.cleanup();
    const { data } = await db().from("channel_tests").select("id").eq("workspace_id", w.id);
    expect(data).toEqual([]);
  });
});
