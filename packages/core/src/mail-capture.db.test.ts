// Values sent by email without being asked (spec 0077, ticket #1554), against the database, a fake mail transport and,
// for the confirmation link, the local Mailpit: who may send, that the address alone records and says nothing, forged,
// forwarded, automatic and repeated mail, a flood, and how an address ends.
import { blockInOrganisationOf } from "./test/organisation-admin-fixtures";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { captureAddressState, createCaptureAddress, removeCaptureAddress } from "./capture-address";
import { CAPTURE_TURNS_PER_MINUTE } from "./capture-limit";
import { db } from "./db";
import { confirmHeldReply, HELD_PER_DELIVERY, heldReplyView } from "./held-replies";
import { parseInbound, receiveEmail } from "./inbound-email";
import type { OutgoingMail } from "./mail";
import { auditRowsOf, rowsOf, valuesOf, workspace } from "./test/db-fixtures";
import { setQuickAdd } from "./workspace-settings";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:55424";
const DOMAIN = "in.ziffr.example.test";
const SETTINGS = {
  ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test",
  ZIFFR_INBOUND_DOMAIN: DOMAIN, ZIFFR_INBOUND_SECRET: "i".repeat(40), ZIFFR_INBOUND_AUTHSERV_ID: "mx.provider.test",
};
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const address = (who: string) => `${who}-${randomUUID().slice(0, 8)}@example.test`;

/** A workspace where Ann, with an address on file, submits to "Calories" and has her own Quick add address. */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner", { email: address("sara") });
  const mail = address("ann");
  const ann = await w.person("member", { email: mail });
  const m = await w.metric(sara, { name: "Calories", period: "day", sources: ["web_form", "mail"], submission_rule: "overwrite" });
  await w.token(m.id, ann);
  const actor = w.actor(ann, "member");
  const { address: to } = await createCaptureAddress(actor);
  const outbox: OutgoingMail[] = [];
  const effects = {
    submission: { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) },
    transport: vi.fn(async (m: OutgoingMail) => { outbox.push(m); return { messageId: randomUUID() }; }),
  };
  type Mail = { from?: string; to?: string; body?: string; headers?: string[]; auth?: "pass" | "fail" | "none"; id?: string; date?: Date; subject?: string };
  const raw = (o: Mail = {}) => {
    const from = o.from ?? mail;
    return [
      ...(o.auth === "none" ? [] : [`Authentication-Results: mx.provider.test; dmarc=${o.auth ?? "pass"} header.from=${from.split("@")[1]}`]),
      `From: Someone <${from}>`, `To: ${o.to ?? to}`, `Subject: ${o.subject ?? "value"}`, `Date: ${(o.date ?? new Date()).toUTCString()}`,
      `Message-ID: <${o.id ?? randomUUID()}@mail.example.test>`, ...(o.headers ?? []), "Content-Type: text/plain; charset=utf-8", "", o.body ?? "Calories 900",
    ].join("\r\n");
  };
  const send = async (o: Mail = {}) => receiveEmail(await parseInbound(raw(o)), effects);
  const values = async () => (await valuesOf(m.id)).map((v) => v.value);
  return { w, sara, ann, mail, m, actor, to, outbox, effects, raw, send, values };
}

/** The confirmation links mailed to an address, from Mailpit as the person would see them. */
async function linksTo(to: string): Promise<string[]> {
  const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}" subject:"Confirm the value"`)}`)).json() as { messages: { ID: string }[] };
  const texts = await Promise.all(messages.map(async (m) => ((await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as { Text: string }).Text));
  return texts.reverse().flatMap((t) => [...t.matchAll(/\/api\/confirm-reply\/([A-Za-z0-9_-]{43})/g)].map((x) => x[1]!));
}

describe("a value sent to a person's own address", () => {
  it("is recorded when the provider vouches for them, and answered at the address on file without a reply address", async () => {
    const s = await setup();
    expect(s.to).toMatch(new RegExp(`^add\\+[a-z2-7]{32}@${DOMAIN.replaceAll(".", "\\.")}$`));
    const secret = s.to.slice(4, 36);
    // Only a hash is stored, and no audit entry names the address.
    expect(JSON.stringify(await rowsOf("capture_addresses", { workspace_id: s.w.id }))).not.toContain(secret);
    expect(JSON.stringify(await auditRowsOf(s.w.id, "quick_add_address"))).not.toContain(secret);
    expect(await captureAddressState(s.actor)).toMatchObject({ since: expect.any(String), available: true, why: "" });

    const id = randomUUID();
    const body = `Calories 900\r\n\r\nOn Mon, Ziffr wrote:\r\n> Calories 5000`;
    expect(await s.send({ id, body })).toBe("recorded");
    expect(await valuesOf(s.m.id)).toMatchObject([{ value: 900, source: "mail", submitter_id: s.ann }]);
    expect(s.outbox).toHaveLength(1);
    expect(s.outbox[0]!.to).toBe(s.mail);
    expect(s.outbox[0]!.replyTo).toBeUndefined();
    expect(JSON.stringify(s.outbox)).not.toContain(secret);
    // Delivered again: nothing more, and nothing said.
    expect(await s.send({ id, body })).toBe("duplicate");
    expect(await s.values()).toEqual([900]);
    expect(s.outbox).toHaveLength(1);
  });

  it("records nothing and says nothing to anyone who has only the address", async () => {
    const s = await setup();
    // Another sender nobody vouches for.
    expect(await s.send({ from: address("eve"), auth: "none" })).toBe("wrong_sender");
    // The person's address forged, and the provider saying so.
    expect(await s.send({ auth: "fail" })).toBe("unverified");
    // An address nobody has.
    expect(await s.send({ to: `add+${"a".repeat(32)}@${DOMAIN}` })).toBe("unknown_token");
    // Written to others too, or automatic, or old: perhaps the person's own mail, kept or passed on.
    expect(await s.send({ headers: [`Cc: ${address("bob")}`] })).toBe("unknown_token");
    expect(await s.send({ headers: ["Auto-Submitted: auto-replied"] })).toBe("automatic");
    expect(await s.send({ date: new Date(Date.now() - 3 * 86_400_000) })).toBe("expired");
    expect(await s.values()).toEqual([]);
    expect(s.outbox).toEqual([]);
    expect(await rowsOf("held_replies", { workspace_id: s.w.id })).toEqual([]);
  });

  it("tells a vouched-for other sender once that nothing was recorded, without naming anything, and tells the person", async () => {
    const s = await setup();
    const other = address("eve");
    expect(await s.send({ from: other })).toBe("wrong_sender");
    expect(await s.send({ from: other })).toBe("wrong_sender");
    expect(await s.values()).toEqual([]);
    expect(s.outbox.map((m) => m.to)).toEqual([other, s.mail]);
    expect(s.outbox[0]).toMatchObject({ subject: "Your email was not recorded" });
    expect(s.outbox[1]!.text).not.toMatch(/reply to a message|link/i);
    expect(s.outbox[0]!.replyTo).toBeUndefined();
    expect(JSON.stringify(s.outbox[0])).not.toContain(s.mail);
    expect(JSON.stringify(s.outbox[0])).not.toContain("Calories");
    expect(JSON.stringify(s.outbox)).not.toContain(s.to.slice(4, 36));
  });

  it("sends a sender who asks for no automatic answer nothing, and the person nothing once they stopped email", async () => {
    const s = await setup();
    expect(await s.send({ from: address("eve"), headers: ["X-Auto-Response-Suppress: All"] })).toBe("wrong_sender");
    expect(s.outbox.map((m) => m.to)).toEqual([s.mail]);
    const t = await setup();
    await db().from("email_opt_outs").insert({ workspace_id: t.w.id, person_id: t.ann });
    const other = address("eve");
    expect(await t.send({ from: other })).toBe("wrong_sender");
    expect(t.outbox.map((m) => m.to)).toEqual([other]);
  });

  it("records nothing from a forwarded message, an attached one, quoted words or the subject, and tells only the person", async () => {
    const s = await setup();
    expect(await s.send({ subject: "Fwd: Calories", body: "Calories 5000" })).toBe("refused");
    expect(await s.send({ body: "---------- Forwarded message ---------\r\nFrom: Bob\r\nCalories 5000" })).toBe("refused");
    expect(await s.send({ subject: "Calories 5000", body: "> Calories 5000" })).toBe("empty");
    expect(await s.values()).toEqual([]);
    expect(s.outbox.map((m) => m.to)).toEqual([s.mail, s.mail, s.mail]);
  });

  it("holds an unvouched message until the person confirms it from the link mailed to them, once", async () => {
    const s = await setup();
    // No number: nothing worth confirming.
    expect(await s.send({ auth: "none", body: "hello there" })).toBe("unverified");
    expect(await s.send({ auth: "none" })).toBe("held");
    expect(await s.values()).toEqual([]);
    expect(s.outbox).toEqual([]);
    const [token] = await linksTo(s.mail);
    expect(await heldReplyView(token!)).toMatchObject({ kind: "capture", text: "Calories 900" });
    expect(await s.values()).toEqual([]);
    expect(await confirmHeldReply(token!)).toMatchObject({ ok: true });
    expect(await s.values()).toEqual([900]);
    expect(await confirmHeldReply(token!)).toBeNull();
    // Only so many wait at once.
    for (let i = 0; i < HELD_PER_DELIVERY; i++) expect(await s.send({ auth: "none", body: `Calories ${i + 1}` })).toBe("held");
    expect(await s.send({ auth: "none", body: "Calories 77" })).toBe("limited");
    expect(await rowsOf("held_replies", { workspace_id: s.w.id })).toHaveLength(HELD_PER_DELIVERY);
  });

  it("takes a flood only up to the limit, and says so once", async () => {
    const s = await setup();
    const outcomes: string[] = [];
    for (let i = 0; i < CAPTURE_TURNS_PER_MINUTE + 4; i++) outcomes.push(await s.send({ body: `Calories ${i + 1}` }));
    expect(outcomes.filter((o) => o === "recorded")).toHaveLength(CAPTURE_TURNS_PER_MINUTE);
    expect(outcomes.filter((o) => o === "limited")).toHaveLength(4);
    expect(s.outbox).toHaveLength(CAPTURE_TURNS_PER_MINUTE + 1);
  });

  it("ends with the address: replaced, removed, or the person gone", async () => {
    const s = await setup();
    expect(await s.send({ auth: "none" })).toBe("held");
    const [token] = await linksTo(s.mail);
    const { address: next } = await createCaptureAddress(s.actor);
    expect(next).not.toBe(s.to);
    // The old address and what waited for it are gone.
    expect(await s.send()).toBe("unknown_token");
    expect(await heldReplyView(token!)).toBeNull();
    expect(await s.send({ to: next })).toBe("recorded");
    await removeCaptureAddress(s.actor);
    expect(await s.send({ to: next, body: "Calories 5" })).toBe("unknown_token");
    expect(await captureAddressState(s.actor)).toMatchObject({ since: null });
    await createCaptureAddress(s.actor);
    await s.w.dropMember(s.ann);
    expect(await rowsOf("capture_addresses", { workspace_id: s.w.id })).toEqual([]);
  });

  it("ends with the person's place in the workspace, also when a contact of theirs stays", async () => {
    const s = await setup();
    const { error } = await db().from("contacts").insert({ workspace_id: s.w.id, person_id: s.ann, email: s.mail });
    expect(error).toBeNull();
    expect(await s.send({ auth: "none" })).toBe("held");
    await s.w.dropMember(s.ann);
    expect(await rowsOf("contacts", { workspace_id: s.w.id, person_id: s.ann })).toHaveLength(1);
    expect(await rowsOf("capture_addresses", { workspace_id: s.w.id })).toEqual([]);
    expect(await rowsOf("held_replies", { workspace_id: s.w.id })).toEqual([]);
    // Made a member again: the old address stays ended.
    expect((await db().from("memberships").insert({ workspace_id: s.w.id, user_id: s.ann, role: "member" })).error).toBeNull();
    expect(await s.send()).toBe("unknown_token");
    expect(await captureAddressState(s.actor)).toMatchObject({ since: null });
    expect(await s.values()).toEqual([]);
  });

  it("takes nothing while sending unasked is switched off, and still lets the address be removed", async () => {
    const s = await setup();
    await setQuickAdd(s.w.actor(s.sara), false);
    expect(await s.send()).toBe("refused");
    expect(s.outbox).toMatchObject([{ to: s.mail }]);
    await expect(createCaptureAddress(s.actor)).rejects.toThrow(/switched off/);
    await removeCaptureAddress(s.actor);
    expect(await rowsOf("capture_addresses", { workspace_id: s.w.id })).toEqual([]);
    expect(await s.values()).toEqual([]);
  });

  it("is for signed-in members only, and never in a Practice Workspace", async () => {
    const s = await setup();
    const contact = await s.w.contact({ email: address("carl") });
    await expect(createCaptureAddress(s.w.actor(contact, "guest"))).rejects.toThrow(Forbidden);
    const p = await workspace("Practice", { practice: true }); cleanups.push(p.cleanup);
    const own = await p.person("owner", { id: p.practiceFor!, email: address("pat") });
    expect(await captureAddressState(p.actor(own))).toEqual({ since: null, available: false, why: "" });
    await expect(createCaptureAddress(p.actor(own))).rejects.toThrow(/not available/);
  });
});

describe("a mail from a blocked person", () => {
  it("is refused and records nothing when their Organisation has blocked them", async () => {
    const s = await setup();
    const undo = await blockInOrganisationOf(s.w.id, s.ann);
    try {
      expect(await s.send()).toBe("refused");
      expect(await s.values()).toEqual([]);
    } finally { await undo(); }
  });
});
