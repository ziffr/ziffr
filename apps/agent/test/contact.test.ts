import { describe, expect, it } from "vitest";
import { handleContact } from "../src/contact-route.ts";
import { openDb } from "../src/db.ts";
import { createNotifier } from "../src/lead-notify.ts";
import type { MailTransport } from "../src/lead-digest.ts";

const T = 1_800_000_000_000;
const cfg = { turnstileSecret: "s", turnstileVerifyUrl: "http://turnstile.invalid/", turnstileHostnames: ["ziffr.net"] };
const resolver = { resolveMx: async () => [{ exchange: "mx.acme.example", priority: 10 }], resolve4: async () => [], resolve6: async () => [] };
const who = { ip: "203.0.113.9", ipHash: "h" };
const form = { turnstile: "t", name: "Ada", company: "Acme", email: "ada@acme-corp.de", people: "40", plan: "Team", message: "Hello\r\nBcc: x@evil.example" };
const answer = (action: string): void => { globalThis.fetch = async () => new Response(JSON.stringify({ success: true, hostname: "ziffr.net", action })); };
const send = (db: ReturnType<typeof openDb>, body: unknown) => handleContact(db, who, body, cfg, T, { resolver });

describe("the Business contact form", () => {
  it("stores the message and mails it to sales with the sender as Reply-To", async () => {
    answer("contact-form");
    const db = openDb(":memory:"), sent: Array<{ to: string; replyTo?: string; subject: string; text: string }> = [];
    const transport: MailTransport = { async sendMail(m) { sent.push(m); } };
    expect(await send(db, form)).toEqual({ status: 200, body: { ok: true } });
    await createNotifier(db, transport, { from: "agent@ziffr.net", to: "owner@ziffr.net", maxPerHour: 20 }).tick(T);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "sales@ziffr.net", replyTo: "ada@acme-corp.de", subject: "Team enquiry: acme-corp.de" });
    expect(sent[0]!.text).toContain("Company: Acme");
    expect(sent[0]!.text).toContain("Plan: Team");
    // Line breaks in a field cannot start a new line in the mail.
    expect(sent[0]!.text).toContain("Message: Hello Bcc: x@evil.example");
  });
  it("is never dropped by the flood limit", async () => {
    answer("contact-form");
    const db = openDb(":memory:"), sent: string[] = [];
    await send(db, form);
    const n = createNotifier(db, { async sendMail(m) { sent.push(m.to); } }, { from: "agent@ziffr.net", to: "owner@ziffr.net", maxPerHour: 0 });
    expect(await n.tick(T)).toMatchObject({ sent: 0, skipped: 0 });
    expect(db.prepare("SELECT instant_at FROM leads").get()).toEqual({ instant_at: null });
  });
  it("does not let a message that cannot be sent block the next one or the chat leads", async () => {
    answer("contact-form");
    const db = openDb(":memory:"), sent: string[] = [];
    await send(db, form);
    await send(db, { ...form, email: "bo@acme-corp.de" });
    db.prepare("INSERT INTO leads (ts, session, ip_hash, email, note, purpose) VALUES (?,?,?,?,?,?)").run(T, "s", "h", "c@acme.example", "", "followup");
    const n = createNotifier(db, { async sendMail(m) { if (m.text.includes("ada@acme-corp.de")) throw new Error("refused"); sent.push(m.to); } }, { from: "agent@ziffr.net", to: "owner@ziffr.net", maxPerHour: 20 });
    expect(await n.tick(T)).toMatchObject({ sent: 2, failed: true });
    expect(sent).toEqual(["sales@ziffr.net", "owner@ziffr.net"]);
  });
  it("sends without Reply-To when the server refuses it, and refuses dot shapes up front", async () => {
    answer("contact-form");
    const db = openDb(":memory:"), sent: Array<string | undefined> = [];
    expect(await send(db, { ...form, email: "a..b@acme-corp.de" })).toMatchObject({ body: { error: "invalid_email" } });
    await send(db, form);
    const n = createNotifier(db, { async sendMail(m) { if (m.replyTo) throw new Error("bad reply-to"); sent.push(m.replyTo); } }, { from: "agent@ziffr.net", to: "owner@ziffr.net", maxPerHour: 20 });
    expect(await n.tick(T)).toMatchObject({ sent: 1, failed: false });
    expect(sent).toEqual([undefined]);
  });
  it("refuses a failed or foreign Turnstile answer, missing fields, bad shapes and a fourth message in a day", async () => {
    const db = openDb(":memory:");
    answer("agent-chat");
    expect(await send(db, form)).toMatchObject({ status: 403 });
    answer("contact-form");
    expect(await send(db, { ...form, company: "  " })).toMatchObject({ body: { error: "missing_field" } });
    expect(await send(db, { ...form, name: 5 })).toMatchObject({ body: { error: "bad_body" } });
    expect(await send(db, { ...form, email: "nope" })).toMatchObject({ body: { error: "invalid_email" } });
    for (let i = 0; i < 3; i++) expect((await send(db, form)).status).toBe(200);
    expect(await send(db, form)).toMatchObject({ status: 429 });
  });
});
