// Connecting WhatsApp (spec 0075, ticket 2), against the database and a fake Graph API on this machine.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { sealRow } from "./sealed-columns";
import { connectWhatsApp, disconnectWhatsApp, getWhatsAppStatus, setWhatsAppCap, whatsAppCredentials } from "./whatsapp-connection";
import { auditRowsOf, workspace } from "./test/db-fixtures";
import { fakeWhatsApp, type FakeAccount } from "./test/fake-whatsapp";
import { isSealed, workspaceCipher } from "./workspace-keys";

let meta: Awaited<ReturnType<typeof fakeWhatsApp>>;
beforeAll(async () => { meta = await fakeWhatsApp(); });
afterAll(async () => { await meta.stop(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const values = (a: FakeAccount, more: Record<string, string> = {}) => ({ appId: a.appId, appSecret: a.appSecret, token: a.token, ...more });
async function owned() {
  const w = await workspace(); cleanups.push(w.cleanup);
  return { w, owner: w.actor(await w.person("owner")) };
}

describe("connecting WhatsApp", () => {
  it("checks the values with Meta, seals the secret and the token, and points the account's webhook at Ziffr", async () => {
    const { w, owner } = await owned();
    const a = meta.account();
    expect(await connectWhatsApp(owner, values(a))).toEqual({ result: "connected" });
    // The app token proved the three belong together.
    expect(meta.of("GET", "debug_token").at(-1)?.token).toBe(`${a.appId}|${a.appSecret}`);
    expect(meta.of("GET", "debug_token").at(-1)?.query.input_token).toBe(a.token);
    const { data: row } = await db().from("whatsapp_connections").select("*").eq("workspace_id", w.id).single();
    expect(JSON.stringify(row)).not.toContain(a.appSecret);
    expect(JSON.stringify(row)).not.toContain(a.token);
    expect(isSealed(row.app_secret) && isSealed(row.token)).toBe(true);
    expect(row).toMatchObject({ app_id: a.appId, waba_id: a.wabaId, phone_number_id: a.numbers[0].id, monthly_cap: 500, webhook_state: "set", status: "connected" });
    // Meta was told the address, with this connection's own key and verify token.
    expect(meta.subscription(a.wabaId)).toEqual({ override_callback_uri: `https://ziffr.example.test/api/whatsapp/updates/${row.webhook_key}`, verify_token: row.verify_token });
    // The credentials open for their Workspace only.
    const creds = await whatsAppCredentials(w.id);
    expect(creds).toMatchObject({ appSecret: a.appSecret, token: a.token });
    const other = await workspace(); cleanups.push(other.cleanup);
    expect((await workspaceCipher(other.id)).open({ table: "whatsapp_connections", column: "token", row: other.id }, row.token)).toBeNull();
    expect(await whatsAppCredentials(other.id)).toBeNull();
    // The page learns the number and a checklist, never a secret.
    const status = await getWhatsAppStatus(owner);
    expect(status).toMatchObject({ available: true, canManage: true, connected: true, displayNumber: "+1 555 010 0100", monthlyCap: 500, paste: null });
    expect(status.checklist.map((c) => [c.key, c.state])).toEqual([["credentials", "done"], ["number", "done"], ["webhook", "done"], ["templates", "waiting"], ["last_send", "waiting"]]);
    expect(JSON.stringify(status)).not.toContain(a.appSecret);
    expect(JSON.stringify(status)).not.toContain(a.token);
    expect((await auditRowsOf(w.id, "whatsapp.connected")).length).toBe(1);
  });

  it("refuses a Member, and tells a Member only whether it is connected", async () => {
    const { w, owner } = await owned();
    const member = w.actor(await w.person("member"), "member");
    const a = meta.account();
    await expect(connectWhatsApp(member, values(a))).rejects.toThrow();
    await expect(disconnectWhatsApp(member)).rejects.toThrow();
    await expect(setWhatsAppCap(member, 10)).rejects.toThrow();
    expect(meta.calls.some((c) => c.token === a.token)).toBe(false);
    await connectWhatsApp(owner, values(a));
    const seen = await getWhatsAppStatus(member);
    expect(seen).toMatchObject({ connected: true, canManage: false, displayNumber: null, checklist: [], monthlyCap: null, paste: null });
  });

  it("refuses values that do not belong together, and stores nothing", async () => {
    const { w, owner } = await owned();
    const a = meta.account();
    const b = meta.account();
    // The secret of another app, a token of another app, a wrong app id.
    await expect(connectWhatsApp(owner, { ...values(a), appSecret: b.appSecret })).rejects.toThrow(/do not belong together/);
    await expect(connectWhatsApp(owner, { ...values(a), token: b.token })).rejects.toThrow(/do not belong together/);
    await expect(connectWhatsApp(owner, { ...values(a), appId: b.appId })).rejects.toThrow(/do not belong together/);
    await expect(connectWhatsApp(owner, { ...values(a), token: "EAAGnotatoken00000000000000" })).rejects.toThrow(/do not belong together/);
    expect((await db().from("whatsapp_connections").select("workspace_id").eq("workspace_id", w.id)).data).toEqual([]);
  });

  it("refuses a token without both WhatsApp permissions", async () => {
    const { owner } = await owned();
    const a = meta.account({ scopes: ["business_management", "whatsapp_business_messaging"] });
    await expect(connectWhatsApp(owner, values(a))).rejects.toThrow(/whatsapp_business_management/);
    expect(meta.calls.some((c) => c.path.endsWith("/subscribed_apps") && c.token === a.token)).toBe(false);
  });

  it("refuses an app or a number that another Workspace here already uses", async () => {
    const first = await owned();
    const second = await owned();
    const a = meta.account();
    await connectWhatsApp(first.owner, values(a));
    await expect(connectWhatsApp(second.owner, values(a))).rejects.toThrow(/already connected to another Workspace/);
    // The same number under another app of the same WhatsApp account.
    const b = meta.account();
    const shared = meta.account({ numbers: [{ id: a.numbers[0].id }] });
    await expect(connectWhatsApp(second.owner, values(shared))).rejects.toThrow(/number is already connected/);
    await connectWhatsApp(second.owner, values(b));
    expect((await getWhatsAppStatus(first.owner)).connected).toBe(true);
  });

  it("asks which number when there are several, and for a PIN to register one that is not", async () => {
    const { owner } = await owned();
    const a = meta.account({ numbers: [{ display_phone_number: "+1 555 000 0001" }, { display_phone_number: "+1 555 000 0002", status: "PENDING" }] });
    const asked = await connectWhatsApp(owner, values(a));
    expect(asked).toMatchObject({ result: "needs", needs: "number", numbers: [{ id: a.numbers[0].id, display: "+1 555 000 0001" }, { id: a.numbers[1].id }] });
    const pinNeeded = await connectWhatsApp(owner, values(a, { phoneNumberId: a.numbers[1].id }));
    expect(pinNeeded).toMatchObject({ result: "needs", needs: "pin" });
    expect(meta.of("POST", "register").length).toBe(0);
    await expect(connectWhatsApp(owner, values(a, { phoneNumberId: a.numbers[1].id, pin: "12ab56" }))).rejects.toThrow(/six digits/);
    expect(await connectWhatsApp(owner, values(a, { phoneNumberId: a.numbers[1].id, pin: "123456" }))).toEqual({ result: "connected" });
    expect(meta.of("POST", "register").at(-1)?.body).toEqual({ messaging_product: "whatsapp", pin: "123456" });
    await expect(connectWhatsApp(owner, values(a, { phoneNumberId: "99999999" }))).rejects.toThrow(/does not belong/);
  });

  it("asks for the WhatsApp Business Account ID where Meta names none, and refuses one the token cannot reach", async () => {
    const { owner } = await owned();
    const a = meta.account({ namesWaba: false });
    expect(await connectWhatsApp(owner, values(a))).toMatchObject({ result: "needs", needs: "waba" });
    expect(await connectWhatsApp(owner, values(a, { wabaId: a.wabaId }))).toEqual({ result: "connected" });
    await expect(connectWhatsApp(owner, values(a, { wabaId: "12345678" }))).rejects.toThrow();
  });

  it("shows the address and verify token to paste where Meta refuses the webhook override", async () => {
    const { w, owner } = await owned();
    const a = meta.account();
    meta.fail(/POST .*subscribed_apps/, { status: 400, code: 100 });
    expect(await connectWhatsApp(owner, values(a))).toEqual({ result: "connected" });
    const status = await getWhatsAppStatus(owner);
    const { data: row } = await db().from("whatsapp_connections").select("webhook_key, verify_token").eq("workspace_id", w.id).single();
    expect(status.paste).toEqual({ address: `https://ziffr.example.test/api/whatsapp/updates/${row!.webhook_key}`, verifyToken: row!.verify_token });
    expect(status.checklist.find((c) => c.key === "webhook")).toMatchObject({ state: "todo" });
  });

  it("stays simulated without the preview switch, a public address or the key that seals secrets", async () => {
    const { w, owner } = await owned();
    const a = meta.account();
    for (const [name, value] of [["ZIFFR_WHATSAPP_PREVIEW", undefined], ["ZIFFR_SITE_URL", "http://localhost:3000"], ["ZIFFR_SECRETS_KEY", undefined]] as const) {
      const was = process.env[name];
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
      try {
        await expect(connectWhatsApp(owner, values(a))).rejects.toThrow();
        expect((await getWhatsAppStatus(owner)).available).toBe(false);
      } finally { process.env[name] = was; }
    }
    expect(meta.calls.some((c) => c.token === `${a.appId}|${a.appSecret}`)).toBe(false);
    expect((await db().from("whatsapp_connections").select("workspace_id").eq("workspace_id", w.id)).data).toEqual([]);
  });

  it("sets a cap an Owner or Admin chose, within sense", async () => {
    const { owner } = await owned();
    await expect(setWhatsAppCap(owner, 10)).rejects.toThrow(/not connected/);
    await connectWhatsApp(owner, values(meta.account()));
    await setWhatsAppCap(owner, 120);
    expect((await getWhatsAppStatus(owner)).monthlyCap).toBe(120);
    await setWhatsAppCap(owner, 0);
    for (const bad of [-1, 1.5, 100_001, Number.NaN]) await expect(setWhatsAppCap(owner, bad)).rejects.toThrow();
    expect((await getWhatsAppStatus(owner)).monthlyCap).toBe(0);
  });

  it("disconnects: the credentials are gone, the app is unsubscribed, a failure at Meta does not stop it", async () => {
    const { w, owner } = await owned();
    const a = meta.account();
    await connectWhatsApp(owner, values(a));
    await disconnectWhatsApp(owner);
    expect(meta.subscription(a.wabaId)).toBeNull();
    expect((await db().from("whatsapp_connections").select("workspace_id").eq("workspace_id", w.id)).data).toEqual([]);
    expect(await whatsAppCredentials(w.id)).toBeNull();
    expect((await getWhatsAppStatus(owner)).connected).toBe(false);
    expect((await auditRowsOf(w.id, "whatsapp.disconnected")).length).toBe(1);
    // Meta refusing the unsubscribe changes nothing about forgetting.
    const b = meta.account();
    await connectWhatsApp(owner, values(b));
    meta.fail(/DELETE .*subscribed_apps/, { status: 400, code: 190 });
    await disconnectWhatsApp(owner);
    expect(await whatsAppCredentials(w.id)).toBeNull();
  });

  it("keeps people's links when the same number is connected again, and removes them (with codes) for another number", async () => {
    const { w, owner } = await owned();
    const person = await w.person("member");
    const a = meta.account();
    await connectWhatsApp(owner, values(a));
    const number = a.numbers[0].id;
    const link = async () => (await db().from("whatsapp_links").select("id").eq("workspace_id", w.id)).data ?? [];
    const addLink = async () => {
      await db().from("whatsapp_links").insert(await sealRow("whatsapp_links", w.id, { id: randomUUID(), workspace_id: w.id, person_id: person, phone_number_id: number, wa_id: "491700000001", wa_index: "idx-1" }));
      await db().from("whatsapp_link_codes").insert({ code_hash: "a".repeat(64), workspace_id: w.id, person_id: person, kind: "member" });
    };
    await addLink();
    // Disconnect and the same number again: the link stays and no note is made.
    await disconnectWhatsApp(owner);
    expect(await link()).toHaveLength(1);
    expect(await connectWhatsApp(owner, values(a))).toEqual({ result: "connected" });
    expect(await link()).toHaveLength(1);
    // Another number: links and pending codes go, and the result says so.
    await disconnectWhatsApp(owner);
    const b = meta.account();
    const r = await connectWhatsApp(owner, values(b));
    expect(r).toMatchObject({ result: "connected", linksRemoved: true });
    expect(await link()).toHaveLength(0);
    expect((await db().from("whatsapp_link_codes").select("code_hash").eq("workspace_id", w.id)).data).toEqual([]);
  });
});
