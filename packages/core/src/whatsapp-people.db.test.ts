// Linking people to WhatsApp and the webhook that carries it (spec 0075, ticket 3), against the database, the fake Graph
// API and Mailpit: signed requests only, each message once, a one-time code links the account that sends it, a Contact
// confirms by email, STOP ALL ends a link, and a typed phone number reaches nobody.
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { chatDisconnectView, disconnectByLink } from "./connection-notices";
import { CONNECTION_NOTICE } from "./connection-notice-rules";
import { db } from "./db";
import { closeEndedTrials } from "./trial-end";
import { whatsAppSends } from "./whatsapp-send";
import { opened } from "./test/db-fixtures";
import { connectWhatsApp } from "./whatsapp-connection";
import { receiveWhatsApp, whatsAppChallenge } from "./whatsapp-inbound";
import { confirmWhatsApp, formWhatsAppLink, myWhatsAppLink, startWhatsAppLink, startWhatsAppLinkByForm, unlinkWhatsApp, WHATSAPP_CONFIRM_TRIES, whatsAppConfirmView } from "./whatsapp-people";
import { fakeWhatsApp, type FakeAccount } from "./test/fake-whatsapp";
import { workspace } from "./test/db-fixtures";
import { workspaceCipher } from "./workspace-keys";
import { reencryptionJob } from "./workspace-key-job";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:55424";
const MAIL = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>" };
const saved: Record<string, string | undefined> = {};
let meta: Awaited<ReturnType<typeof fakeWhatsApp>>;
beforeAll(async () => {
  meta = await fakeWhatsApp();
  for (const [k, v] of Object.entries(MAIL)) { saved[k] = process.env[k]; process.env[k] = v; }
});
afterAll(async () => {
  await meta.stop();
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

type Conn = { key: string; verify: string; secret: string; account: FakeAccount; waba: string; phoneId: string };
/** A Workspace with a connected WhatsApp: its owner, the connection's webhook key, secret and ids. */
async function connected() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const account = meta.account();
  await connectWhatsApp(w.actor(owner), { appId: account.appId, appSecret: account.appSecret, token: account.token });
  const { data } = await db().from("whatsapp_connections").select("webhook_key, verify_token, waba_id, phone_number_id").eq("workspace_id", w.id).single();
  const conn: Conn = { key: data!.webhook_key, verify: data!.verify_token, secret: account.appSecret, account, waba: data!.waba_id, phoneId: data!.phone_number_id };
  return { w, owner, conn };
}

let next = 0;
const wamid = () => `wamid.${randomUUID()}.${++next}`;
const payload = (c: Conn, from: string, text: string, over: { id?: string; waba?: string; phoneId?: string; type?: string; ageSeconds?: number } = {}) => Buffer.from(JSON.stringify({
  object: "whatsapp_business_account",
  entry: [{ id: over.waba ?? c.waba, changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "15550100100", phone_number_id: over.phoneId ?? c.phoneId }, contacts: [{ wa_id: from, profile: { name: "Someone" } }], messages: [{ from, id: over.id ?? wamid(), timestamp: String(Math.floor(Date.now() / 1000) - (over.ageSeconds ?? 0)), type: over.type ?? "text", text: { body: text } }] } }] }],
}));
const sign = (secret: string, raw: Buffer) => `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
/** One signed message from `from` to the connection. */
const send = (c: Conn, from: string, text: string, over?: Parameters<typeof payload>[3]) => { const raw = payload(c, from, text, over); return receiveWhatsApp(c.key, raw, sign(c.secret, raw)); };
const codeOf = (url: string) => new URL(url).searchParams.get("text")!;
const phone = () => `4915${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
const linkOf = async (wsId: string, personId: string) => (await db().from("whatsapp_links").select("*").eq("workspace_id", wsId).eq("person_id", personId).maybeSingle()).data;

async function mails(to: string, subject: string): Promise<string[]> {
  const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}" subject:"${subject}"`)}`)).json() as { messages: { ID: string }[] };
  const texts = await Promise.all(messages.map(async (m) => ((await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as { Text: string }).Text));
  return texts.reverse();
}
const tokensTo = async (to: string) => (await mails(to, "Confirm WhatsApp for Ziffr")).map((t) => /\/api\/confirm-whatsapp\/([A-Za-z0-9_-]+)/.exec(t)![1]);

describe("the webhook", () => {
  it("answers Meta's verification only with this connection's verify token", async () => {
    const { conn } = await connected();
    const other = await connected();
    const ask = (key: string, token: unknown) => whatsAppChallenge(key, { mode: "subscribe", token, challenge: "12345" });
    expect(await ask(conn.key, conn.verify)).toBe("12345");
    expect(await ask(conn.key, "wrong")).toBeNull();
    expect(await ask(conn.key, other.conn.verify)).toBeNull();
    expect(await whatsAppChallenge(conn.key, { mode: "unsubscribe", token: conn.verify, challenge: "1" })).toBeNull();
    expect(await ask("x".repeat(43), conn.verify)).toBe("unknown");
    expect(await ask("short", conn.verify)).toBe("unknown");
  });

  it("takes only signed requests for its own connection, with its own ids", async () => {
    const { w, owner, conn } = await connected();
    const other = await connected();
    const url = (await startWhatsAppLink(w.actor(owner, "owner"))).url;
    const code = codeOf(url);
    const raw = payload(conn, phone(), code);
    expect(await receiveWhatsApp(conn.key, raw, null)).toBe(401);
    expect(await receiveWhatsApp(conn.key, raw, "sha256=" + "0".repeat(64))).toBe(401);
    expect(await receiveWhatsApp(conn.key, raw, "sha1=abc")).toBe(401);
    // Another connection's secret, and a body changed after signing.
    expect(await receiveWhatsApp(conn.key, raw, sign(other.conn.secret, raw))).toBe(401);
    expect(await receiveWhatsApp(conn.key, Buffer.concat([raw, Buffer.from(" ")]), sign(conn.secret, raw))).toBe(401);
    expect(await receiveWhatsApp("A".repeat(43), raw, sign(conn.secret, raw))).toBe(404);
    expect(await myWhatsAppLink(w.actor(owner))).toBeNull();
    // Another account's or number's id is ignored (200, nothing happens).
    expect(await send(conn, phone(), code, { waba: "1" + conn.waba })).toBe(200);
    expect(await send(conn, phone(), code, { phoneId: "1" + conn.phoneId })).toBe(200);
    expect(await myWhatsAppLink(w.actor(owner))).toBeNull();
    // Not JSON, signed: still 200.
    const junk = Buffer.from("not json");
    expect(await receiveWhatsApp(conn.key, junk, sign(conn.secret, junk))).toBe(200);
  });

  it("claims each message by its Meta id first, so a repeat changes nothing", async () => {
    const { w, owner, conn } = await connected();
    const code = codeOf((await startWhatsAppLink(w.actor(owner))).url);
    const from = phone();
    const id = wamid();
    expect(await send(conn, from, "hello", { id })).toBe(200);
    const { data: before } = await db().from("whatsapp_links").select("id").eq("workspace_id", w.id);
    expect(before).toEqual([]);
    // The id was used up by "hello": the same id with the code in it does nothing.
    expect(await send(conn, from, code, { id })).toBe(200);
    expect(await myWhatsAppLink(w.actor(owner))).toBeNull();
    expect((await db().from("whatsapp_messages").select("message_id").eq("workspace_id", w.id).eq("message_id", id)).data).toHaveLength(1);
    // A new id with the code links.
    expect(await send(conn, from, code)).toBe(200);
    expect(await myWhatsAppLink(w.actor(owner))).not.toBeNull();
  });

  it("ignores a message older than 30 days (answered 200, not claimed), and takes one of 29 days", async () => {
    const { w, owner, conn } = await connected();
    const code = codeOf((await startWhatsAppLink(w.actor(owner))).url);
    const from = phone();
    const id = wamid();
    expect(await send(conn, from, code, { id, ageSeconds: 31 * 86_400 })).toBe(200);
    expect(await myWhatsAppLink(w.actor(owner))).toBeNull();
    expect((await db().from("whatsapp_messages").select("message_id").eq("workspace_id", w.id).eq("message_id", id)).data).toEqual([]);
    expect(await send(conn, from, code, { ageSeconds: 29 * 86_400 })).toBe(200);
    expect(await myWhatsAppLink(w.actor(owner))).not.toBeNull();
  });
});

describe("linking a member", () => {
  it("links the account that sends a fresh code, once, sealing the account and noting opt-in and the 24-hour window", async () => {
    const { w, owner, conn } = await connected();
    const actor = w.actor(owner, "owner");
    const { url, minutes } = await startWhatsAppLink(actor);
    expect(minutes).toBe(10);
    expect(url).toMatch(/^https:\/\/wa\.me\/15550100100\?text=[A-Za-z0-9_-]{43}$/);
    const code = codeOf(url);
    // Only a hash is kept.
    expect(JSON.stringify((await db().from("whatsapp_link_codes").select("*").eq("workspace_id", w.id)).data)).not.toContain(code);
    const from = phone();
    await send(conn, from, code);
    const link = await linkOf(w.id, owner);
    expect(link).toBeTruthy();
    expect(JSON.stringify(link)).not.toContain(from);
    const at = { table: "whatsapp_links", column: "wa_id", row: link!.id };
    expect((await workspaceCipher(w.id)).open(at, link!.wa_id)).toBe(from);
    expect(link!.opted_in_at).toBeTruthy();
    expect(link!.last_inbound_at).toBeTruthy();
    expect(link!.confirmation_owed_at).toBeTruthy();
    expect(await myWhatsAppLink(actor)).toMatchObject({ linkedAt: expect.any(String) });
    // The code works once.
    const again = phone();
    await send(conn, again, code);
    expect((await db().from("whatsapp_links").select("id").eq("workspace_id", w.id)).data).toHaveLength(1);
  });

  it("refuses expired, used, unknown and other-Workspace codes, and ignores unlinked senders", async () => {
    const { w, owner, conn } = await connected();
    const other = await connected();
    const actor = w.actor(owner, "owner");
    // Expired.
    const old = codeOf((await startWhatsAppLink(actor)).url);
    await db().from("whatsapp_link_codes").update({ created_at: new Date(Date.now() - 11 * 60_000).toISOString() }).eq("workspace_id", w.id);
    await send(conn, phone(), old);
    expect(await myWhatsAppLink(actor)).toBeNull();
    // Unknown.
    await send(conn, phone(), "A".repeat(43));
    // Another Workspace's connection receives this Workspace's code.
    const mine = codeOf((await startWhatsAppLink(actor)).url);
    await send(other.conn, phone(), mine);
    expect(await myWhatsAppLink(actor)).toBeNull();
    expect((await db().from("whatsapp_links").select("id").eq("workspace_id", other.w.id)).data).toEqual([]);
    // Free text from an unlinked account does nothing.
    await send(conn, phone(), "hello there");
    expect((await db().from("whatsapp_links").select("id").eq("workspace_id", w.id)).data).toEqual([]);
    // The right Workspace still takes it.
    await send(conn, phone(), mine);
    expect(await myWhatsAppLink(actor)).not.toBeNull();
  });

  it("does not link one account to two people in a Workspace", async () => {
    const { w, owner, conn } = await connected();
    const bea = await w.person("member");
    const from = phone();
    await send(conn, from, codeOf((await startWhatsAppLink(w.actor(owner, "owner"))).url));
    expect(await linkOf(w.id, owner)).toBeTruthy();
    await send(conn, from, codeOf((await startWhatsAppLink(w.actor(bea, "member"))).url));
    expect(await linkOf(w.id, bea)).toBeNull();
    expect(await linkOf(w.id, owner)).toBeTruthy();
  });

  it("records messages of a linked account, and STOP ALL unlinks them", async () => {
    const { w, owner, conn } = await connected();
    const from = phone();
    await send(conn, from, codeOf((await startWhatsAppLink(w.actor(owner, "owner"))).url));
    const first = (await linkOf(w.id, owner))!.last_inbound_at as string;
    await new Promise((r) => setTimeout(r, 1100));
    await send(conn, from, "42");
    expect(Date.parse((await linkOf(w.id, owner))!.last_inbound_at as string)).toBeGreaterThan(Date.parse(first));
    await send(conn, phone(), "stop all");
    expect(await linkOf(w.id, owner)).toBeTruthy();
    await send(conn, from, "STOP ALL");
    expect(await linkOf(w.id, owner)).toBeNull();
    // The person can unlink themself as well.
    await send(conn, from, codeOf((await startWhatsAppLink(w.actor(owner, "owner"))).url));
    expect(await linkOf(w.id, owner)).toBeTruthy();
    await unlinkWhatsApp(w.actor(owner, "owner"));
    expect(await linkOf(w.id, owner)).toBeNull();
  });
});

describe("the Workspace Key job and the account index", () => {
  it("indexes the account under the purpose the job re-indexes with, so STOP ALL still finds the link after it ran", async () => {
    const { w, owner, conn } = await connected();
    const from = phone();
    await send(conn, from, codeOf((await startWhatsAppLink(w.actor(owner, "owner"))).url));
    const cipher = await workspaceCipher(w.id);
    expect((await linkOf(w.id, owner))!.wa_index).toBe(cipher.blindIndex("whatsapp_links.wa_id", from));
    const run = await reencryptionJob({ only: [w.id], batch: 50 });
    expect(run.errors).toBe(0);
    await send(conn, from, "STOP ALL");
    expect(await linkOf(w.id, owner)).toBeNull();
  });
});

describe("who sent a message", () => {
  it("takes the sender from each message, never from another person's contact entry in the same change", async () => {
    const { w, owner, conn } = await connected();
    const [a, b] = [phone(), phone()];
    await send(conn, a, "hello");
    // One change naming two contacts: B's message must be B's, even though A's contact entry comes first.
    const code = codeOf((await startWhatsAppLink(w.actor(owner, "owner"))).url);
    const raw = Buffer.from(JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: conn.waba, changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "15550100100", phone_number_id: conn.phoneId }, contacts: [{ wa_id: a }, { wa_id: b }], messages: [{ from: b, id: wamid(), timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: code } }] } }] }] }));
    await receiveWhatsApp(conn.key, raw, sign(conn.secret, raw));
    const cipher = await workspaceCipher(w.id);
    expect((await linkOf(w.id, owner))!.wa_index).toBe(cipher.blindIndex("whatsapp_links.wa_id", b));
  });
});

describe("linking a Contact from their form", () => {
  async function setup(email: string | null = `cleo-${randomUUID().slice(0, 8)}@example.test`) {
    const c = await connected();
    const cleo = await c.w.contact(email ? { email } : { phone: "+49 30 1234567" });
    const metric = await c.w.metric(c.owner);
    const form = await c.w.token(metric.id, cleo);
    return { ...c, cleo, form, email: email ?? "" };
  }
  const digitsOf = async (wsId: string) => {
    const { data } = await db().from("whatsapp_link_codes").select("code_hash, digits").eq("workspace_id", wsId).eq("kind", "confirm").single();
    return (await workspaceCipher(wsId)).open({ table: "whatsapp_link_codes", column: "digits", row: data!.code_hash }, data!.digits)!;
  };

  it("connects only once the Contact types the number on the page their email links to, and a typed phone number reaches nobody", async () => {
    const { w, conn, cleo, form, email } = await setup();
    // Earlier tests of this file answered linked people's chat (ticket 6): only the calls from here on count.
    const calls = meta.calls.length;
    expect(await formWhatsAppLink(form)).toEqual({ linked: false, whatsAppOn: true, help: null });
    const from = phone();
    await send(conn, from, codeOf((await startWhatsAppLinkByForm(form)).url));
    // Sending the code connects nothing; the email is what asks.
    expect(await linkOf(w.id, cleo)).toBeNull();
    const [token] = await tokensTo(email);
    expect(token).toBeTruthy();
    expect(await whatsAppConfirmView(token)).toMatchObject({ triesLeft: WHATSAPP_CONFIRM_TRIES });
    // The number is owed to the chat (sending is a later step), sealed, and not in the email.
    const number = await digitsOf(w.id);
    expect(number).toMatch(/^\d{4}$/);
    expect((await mails(email, "Confirm WhatsApp for Ziffr"))[0]).not.toContain(number);
    const wrong = String((Number(number) + 1) % 10_000).padStart(4, "0");
    expect(await confirmWhatsApp(token, wrong)).toEqual({ connected: false, triesLeft: WHATSAPP_CONFIRM_TRIES - 1 });
    expect(await confirmWhatsApp(token, "12")).toEqual({ connected: false, triesLeft: WHATSAPP_CONFIRM_TRIES - 1 });
    expect(await linkOf(w.id, cleo)).toBeNull();
    expect(await confirmWhatsApp(token, number)).toMatchObject({ connected: true });
    expect(await linkOf(w.id, cleo)).toBeTruthy();
    expect(await confirmWhatsApp(token, number)).toBeNull();
    expect(await formWhatsAppLink(form)).toEqual({ linked: true, whatsAppOn: true, help: null });
    await expect(startWhatsAppLinkByForm(form)).rejects.toThrow(/disconnect first/);
    // A typed-in phone number sent nothing, and the only calls to Meta were the connecting ones.
    expect(meta.calls.slice(calls).filter((c) => /messages$/.test(c.path))).toEqual([]);
  });

  it("ends the confirmation after three wrong numbers, and refuses another Contact's account", async () => {
    const { w, conn, cleo, form, email } = await setup();
    await send(conn, phone(), codeOf((await startWhatsAppLinkByForm(form)).url));
    const [token] = await tokensTo(email);
    const number = await digitsOf(w.id);
    const wrong = String((Number(number) + 1) % 10_000).padStart(4, "0");
    for (let i = 0; i < WHATSAPP_CONFIRM_TRIES; i++) await confirmWhatsApp(token, wrong);
    expect(await confirmWhatsApp(token, number)).toBeNull();
    expect(await linkOf(w.id, cleo)).toBeNull();
  });

  it("limits the emails, and says who can help without an address", async () => {
    const { w, conn, form, email } = await setup();
    for (let i = 0; i < 5; i++) await send(conn, phone(), codeOf((await startWhatsAppLinkByForm(form)).url));
    expect((await tokensTo(email)).length).toBe(3);
    const none = await setup(null);
    const info = await formWhatsAppLink(none.form);
    expect(info?.help).toMatch(/no email address/);
    await expect(startWhatsAppLinkByForm(none.form)).rejects.toThrow(/no email address/);
    expect(w.id).toBeTruthy();
  });

  it("offers nothing where WhatsApp is not connected, and a form is no member's", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    await expect(startWhatsAppLink(w.actor(owner, "owner"))).rejects.toThrow(/not connected/);
    const cleo = await w.contact({ email: `c-${randomUUID().slice(0, 8)}@example.test` });
    const form = await w.token((await w.metric(owner)).id, cleo);
    expect(await formWhatsAppLink(form)).toMatchObject({ whatsAppOn: false });
    const c = await connected();
    const memberForm = await c.w.token((await c.w.metric(c.owner)).id, c.owner);
    expect(await formWhatsAppLink(memberForm)).toBeNull();
    await expect(startWhatsAppLinkByForm(memberForm)).rejects.toThrow();
  });
});

describe("telling a member, and an ended trial", () => {
  const noticesOf = async (ws: string, person: string) => {
    const { data } = await db().from("deliveries").select("id, external_ref, subject, body").eq("workspace_id", ws).eq("recipient_id", person).like("external_ref", `${CONNECTION_NOTICE}:%`);
    return (await opened("deliveries", ws, (data ?? []) as never[])) as unknown as { body: string; external_ref: string }[];
  };

  it("emails a member once when a code links their account, a link ends it with no sign-in, and a Contact gets no such notice", async () => {
    const { w, owner, conn } = await connected();
    const number = phone();
    await send(conn, number, codeOf((await startWhatsAppLink(w.actor(owner, "owner"))).url));
    const mail = await noticesOf(w.id, owner);
    expect(mail).toHaveLength(1);
    // Neither the notice's reference nor its disconnect link carries the raw number.
    expect(mail[0].external_ref).not.toContain(number);
    expect(mail[0].body).not.toContain(number);
    expect(mail[0].body).toContain("WhatsApp account: the number ending in");
    const token = /\/api\/disconnect-chat\/(\S+)$/.exec(mail[0].body)![1];
    expect(token).not.toContain(number);
    expect(Buffer.from(token.split(".")[0], "base64url").toString()).not.toContain(number);
    expect(await chatDisconnectView(token)).toMatchObject({ service: "whatsapp", connected: true });
    expect(await disconnectByLink(token)).toMatchObject({ service: "whatsapp" });
    expect(await linkOf(w.id, owner)).toBeNull();
    expect(await chatDisconnectView(token)).toMatchObject({ connected: false });

    const email = `cleo-${randomUUID().slice(0, 8)}@example.test`;
    const cleo = await w.contact({ email });
    const form = await w.token((await w.metric(owner)).id, cleo);
    await send(conn, phone(), codeOf((await startWhatsAppLinkByForm(form)).url));
    expect(await noticesOf(w.id, cleo)).toHaveLength(0);
  });

  it("refuses to send or receive once the trial has ended, and closing it removes the connection and links", async () => {
    const { w, owner, conn } = await connected();
    await send(conn, phone(), codeOf((await startWhatsAppLink(w.actor(owner, "owner"))).url));
    process.env.ZIFFR_WHATSAPP_PREVIEW = "1";
    try {
      expect(await whatsAppSends(w.id)).toBe(true);
      await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", w.id);
      expect(await whatsAppSends(w.id)).toBe(false);
      const raw = payload(conn, phone(), "hello");
      expect(await receiveWhatsApp(conn.key, raw, sign(conn.secret, raw))).toBe(404);
      await closeEndedTrials();
    } finally { delete process.env.ZIFFR_WHATSAPP_PREVIEW; }
    for (const t of ["whatsapp_connections", "whatsapp_links", "whatsapp_link_codes"]) {
      expect([t, (await db().from(t).select("workspace_id").eq("workspace_id", w.id)).data]).toEqual([t, []]);
    }
  });
});
