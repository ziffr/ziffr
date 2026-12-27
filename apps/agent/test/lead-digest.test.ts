import nodemailer from "nodemailer";
import { describe, expect, it } from "vitest";
import { openDb } from "../src/db.ts";
import { DIGEST_MAX_LEADS, loadDigestConfig, runDigest, mailSender, DigestConfigError, type MailTransport } from "../src/lead-digest.ts";

const T = 1_800_000_000_000;
const cfg = { from: "chat@ziffr.net", to: "owner@example.org" };

function add(db: ReturnType<typeof openDb>, o: Partial<{ email: string; note: string; purpose: string; kind: string; consent: string | null }> = {}): void {
  db.prepare("INSERT INTO leads (ts, session, ip_hash, email, note, purpose, email_kind, consent_id) VALUES (?,?,?,?,?,?,?,?)")
    .run(T, "s", "h", o.email ?? "a@acme.example", o.note ?? "", o.purpose ?? "followup", o.kind ?? "business", o.consent ?? null);
}
/** The JSON transport records the message instead of sending it. */
function recorder(): MailTransport & { sent: Array<Record<string, unknown>> } {
  const t = nodemailer.createTransport({ jsonTransport: true });
  const sent: Array<Record<string, unknown>> = [];
  return { sent, async sendMail(m) { const info = await t.sendMail(m); sent.push(JSON.parse(info.message as string)); return info; } };
}
const marked = (db: ReturnType<typeof openDb>) => Number((db.prepare("SELECT COUNT(*) AS n FROM leads WHERE notified_at IS NOT NULL").get() as { n: number }).n);

describe("the daily lead digest", () => {
  it("still sends the cost report on a day without new leads", async () => {
    const db = openDb(":memory:"), t = recorder();
    expect(await runDigest(db, t, cfg, T)).toEqual({ sent: 0 });
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0].text as string).toMatch(/spend|cost|\$/i);
  });
  it("sends one mail for two leads, marks both, and a second run marks nothing new", async () => {
    const db = openDb(":memory:"), t = recorder();
    add(db, { note: "Call me", kind: "business" });
    add(db, { email: "b@gmail.example", purpose: "stay_in_touch", kind: "free_mail", consent: "c-2026-12-09" });
    expect(await runDigest(db, t, cfg, T)).toEqual({ sent: 2 });
    expect(marked(db)).toBe(2);
    expect(t.sent).toHaveLength(1);
    const m = t.sent[0], body = m.text as string;
    expect(m.subject).toBe("Ziffr chat: 2 new leads");
    expect(typeof m.html).toBe("string");
    expect(body).toContain("a@acme.example (business address)");
    expect(body).toContain("asked for a follow-up");
    expect(body).toContain("b@gmail.example (free mail address)");
    expect(body).toContain("agreed to stay in touch"); expect(body).not.toContain("c-2026-12-09");
    expect(body).toContain("Note: Call me");
    expect(body).toContain("Business addresses: 1. Free mail addresses: 1.");
    expect(body).toContain("UTC"); expect(body).toContain("Europe/Berlin");
    expect(body).toContain("leads:export");
    expect(body).toContain("leads:forget");
    expect(await runDigest(db, t, cfg, T + 1)).toEqual({ sent: 0 });
    expect(marked(db)).toBe(2); // the second run reports no lead again (it only carries the cost report)
    expect(t.sent).toHaveLength(2);
    expect(t.sent[1].text as string).not.toContain("a@acme.example");
  });
  it("says 'lead' for one", async () => {
    const db = openDb(":memory:"), t = recorder();
    add(db);
    await runDigest(db, t, cfg, T);
    expect(t.sent[0].subject).toBe("Ziffr chat: 1 new lead");
  });
  it("marks nothing when sending fails, and the next run retries", async () => {
    const db = openDb(":memory:");
    add(db);
    await expect(runDigest(db, { sendMail: async () => { throw new Error("smtp down"); } }, cfg, T)).rejects.toThrow("smtp down");
    expect(marked(db)).toBe(0);
    const t = recorder();
    expect(await runDigest(db, t, cfg, T + 1)).toEqual({ sent: 1 });
  });
  it("keeps hostile text in the plain body only", async () => {
    const db = openDb(":memory:"), t = recorder();
    add(db, { note: "hi\r\nBcc: x@y.z\r\n\r\n<script>alert(1)</script> <b>bold</b>" + "x".repeat(2000) });
    add(db, { email: "evil\r\nBcc: x@y.z@acme.example" });
    await runDigest(db, t, cfg, T);
    const m = t.sent[0], body = m.text as string;
    expect(body).toContain("hi Bcc: x@y.z <script>alert(1)</script>");
    expect(body.split("\n").some((l) => l.startsWith("Bcc:"))).toBe(false);
    expect(body).not.toContain("x".repeat(501));
    expect(typeof m.html).toBe("string");
    expect(JSON.stringify({ ...m, text: undefined, html: undefined, attachments: undefined })).not.toContain("Bcc: x@y.z");
    expect(m.subject).toBe("Ziffr chat: 2 new leads");
    expect(m.to).toEqual([{ address: "owner@example.org", name: "" }]);
  });
  it("lists at most 50, says how many more, and marks only the listed", async () => {
    const db = openDb(":memory:"), t = recorder();
    for (let i = 0; i < DIGEST_MAX_LEADS + 3; i++) add(db, { email: `p${i}@acme.example` });
    expect(await runDigest(db, t, cfg, T)).toEqual({ sent: DIGEST_MAX_LEADS });
    expect(marked(db)).toBe(DIGEST_MAX_LEADS);
    expect(t.sent[0].subject).toBe("Ziffr chat: 53 new leads");
    expect(t.sent[0].text).toContain("3 more new lead(s) are not listed");
    expect(await runDigest(db, t, cfg, T + 1)).toEqual({ sent: 3 });
  });
});

describe("digest settings", () => {
  const ok = { ZIFFR_SMTP_URL: "smtps://u:p@smtp.example", AGENT_MAIL_FROM: "chat@ziffr.net", AGENT_DIGEST_TO: "owner@example.org" };
  it("accepts good settings", () => expect(loadDigestConfig(ok).from).toBe("chat@ziffr.net"));
  it("sender defaults to hello@ziffr.net; the address comes from the app's own ZIFFR_SMTP_URL", () => {
    expect(loadDigestConfig({ ZIFFR_SMTP_URL: ok.ZIFFR_SMTP_URL, AGENT_DIGEST_TO: ok.AGENT_DIGEST_TO }).from).toBe("agent@ziffr.net");
    expect(() => loadDigestConfig({ AGENT_SMTP_URL: "smtps://u:p@h", AGENT_DIGEST_TO: "a@b.example" })).toThrow(/ZIFFR_SMTP_URL/);
  });
  it("refuses a sender outside ziffr.net", () => {
    expect(() => loadDigestConfig({ ...ok, AGENT_MAIL_FROM: "chat@example.org" })).toThrow(DigestConfigError);
    expect(() => loadDigestConfig({ ...ok, AGENT_MAIL_FROM: "chat@ziffr.net.evil.example" })).toThrow(/ziffr\.net/);
  });
  it("names what is missing, without echoing secrets", () => {
    expect(() => loadDigestConfig({})).toThrow(/ZIFFR_SMTP_URL, AGENT_DIGEST_TO/);
    try { loadDigestConfig({ ...ok, AGENT_DIGEST_TO: "a@b.example, c@d.example" }); } catch (e) { expect(String(e)).not.toContain("u:p"); }
    expect(() => loadDigestConfig({ ...ok, AGENT_DIGEST_TO: "a@b.example, c@d.example" })).toThrow(/one valid address/);
  });
});

describe("the sender name", () => {
  it("defaults, accepts a custom name, and refuses header injection", () => {
    expect(mailSender("agent@ziffr.net", undefined, "Ziffr Sales Agent")).toEqual({ name: "Ziffr Sales Agent", address: "agent@ziffr.net" });
    expect(mailSender("a@ziffr.net", "Team Ziffr", "X").name).toBe("Team Ziffr");
    const bad = mailSender("a@ziffr.net", 'Eve"\r\nBcc: x@evil.example <y>', "X").name;
    expect(bad).not.toMatch(/[\r\n"<>]/);
    expect(mailSender("a@ziffr.net", "\r\n<>\"", "Fallback").name).toBe("Fallback");
    expect(mailSender("a@ziffr.net", "n".repeat(100), "X").name).toHaveLength(60);
  });
  it("owner mails carry the name and no Reply-To", async () => {
    const db = openDb(":memory:"), sent: Array<{ from: unknown; replyTo?: unknown }> = [];
    await runDigest(db, { async sendMail(m) { sent.push(m); } }, { ...cfg, capUsd: 5 }, Date.now());
    expect(sent[0].from).toEqual({ name: "Ziffr Sales Agent", address: "chat@ziffr.net" });
    expect(sent[0].replyTo).toBeUndefined();
  });
  it("reads AGENT_MAIL_FROM_NAME and defaults the address to agent@ziffr.net", () => {
    const base = { ZIFFR_SMTP_URL: "smtps://u:p@h", AGENT_DIGEST_TO: "o@example.org" };
    expect(loadDigestConfig(base).from).toBe("agent@ziffr.net");
    expect(loadDigestConfig({ ...base, AGENT_MAIL_FROM_NAME: "Bot" }).fromName).toBe("Bot");
  });
});
