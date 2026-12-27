import nodemailer from "nodemailer";
import { describe, expect, it } from "vitest";
import { openDb } from "../src/db.ts";
import { runDigest, type MailTransport } from "../src/lead-digest.ts";
import { renderInstant } from "../src/lead-notify.ts";
import { loadSpendSettings, renderBurnAlert, runBurnAlerts } from "../src/spend.ts";

const T = 1_800_000_000_000;
const row = { id: 1, ts: T, purpose: "stay_in_touch", email: "anna@acme.example", email_kind: "business", consent_id: "c1", consent_ts: T, note: "Hi <script>alert(1)</script> & \"co\"", language: "en" };

describe("owner mails: HTML part", () => {
  it("the instant mail escapes the visitor's text, shows the facts and a Reply link", () => {
    const m = renderInstant(row);
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;co&quot;");
    expect(m.html).toContain("anna@acme.example");
    expect(m.html).toContain('href="mailto:anna@acme.example?subject=');
    expect(m.html).toContain("cid:ziffr-wordmark");
    expect(m.html).not.toMatch(/src="https?:/);
    expect(m.text).toContain("Note: Hi <script>");
  });
  it("makes no Reply link for an address that is not plain", () => {
    expect(renderInstant({ ...row, email: 'a"b@x.example' }).html).not.toContain("mailto:");
  });
  it("the burn alert shows the reason and the switch-off command", () => {
    const m = renderBurnAlert("$0.64 in the last hour", loadSpendSettings({}));
    expect(m.html).toContain("$0.64 in the last hour");
    expect(m.html).toContain("touch /data/OFF");
    expect(m.text).toContain("the Ziffr chat service");
  });
  it("the daily mail carries the numbers, an alert note, the wordmark attachment and the old text", async () => {
    const db = openDb(":memory:");
    const sent: Array<Record<string, unknown>> = [];
    const t = nodemailer.createTransport({ jsonTransport: true });
    const transport: MailTransport = { async sendMail(m) { const info = await t.sendMail(m); sent.push(JSON.parse(info.message as string)); return info; } };
    db.prepare("INSERT INTO leads (ts, session, ip_hash, email, note, purpose, email_kind) VALUES (?,?,?,?,?,?,?)").run(T, "s", "h", "a@acme.example", "<b>hi</b>", "followup", "business");
    db.prepare("INSERT INTO daily (day, cost_usd, calls) VALUES (?,?,1)").run(new Date(T - 86_400_000).toISOString().slice(0, 10), 0.12);
    db.prepare("INSERT INTO alerts (kind, day, ts) VALUES ('daily_cap', ?, ?)").run(new Date(T).toISOString().slice(0, 10), T);
    await runDigest(db, transport, { from: "chat@ziffr.net", to: "owner@example.org", capUsd: 5 }, T);
    const html = String(sent[0].html);
    expect(html).toContain("$0.12 of $5.00 (2%)");
    expect(html).toContain("Attention.");
    expect(html).toContain("&lt;b&gt;hi&lt;/b&gt;");
    expect(html).not.toContain("<b>hi</b>");
    expect(html).not.toContain("CREDIT_BALANCE");
    expect(html).not.toMatch(/src="https?:/);
    expect(String(sent[0].text)).toContain("Credit balance: not set");
    expect((sent[0].attachments as Array<{ cid?: string }>).map((a) => a.cid)).toEqual(["ziffr-wordmark", "ziffr-wordmark-dark"]);
  });
  it("sends the HTML and the wordmark with a burn alert", async () => {
    const db = openDb(":memory:");
    db.prepare("INSERT INTO usage (ts, session, ip_hash, input_tokens, output_tokens, cache_read, cache_write, cost_usd, turn) VALUES (?,?,?,?,?,?,?,?,?)").run(T - 1000, "s", "h", 1, 1, 0, 0, 0.9, 1);
    const sent: Array<{ html?: string; attachments?: unknown[] }> = [];
    await runBurnAlerts(db, { async sendMail(m) { sent.push(m); } }, { from: "a@ziffr.net", to: "o@example.org" }, loadSpendSettings({}), T);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent[0].html).toContain("cid:ziffr-wordmark");
    expect(sent[0].attachments).toHaveLength(2);
  });
});
