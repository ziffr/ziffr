import nodemailer from "nodemailer";
import { describe, expect, it } from "vitest";
import { openDb } from "../src/db.ts";
import { DigestConfigError, loadDigestConfig, runDigest, type MailTransport } from "../src/lead-digest.ts";
import { recordAlert, recordUsage, startSession } from "../src/limits.ts";

const T = 1_800_000_000_000;
const DAY = 86_400_000;
const cfg = { from: "chat@ziffr.net", to: "owner@example.org", capUsd: 5 };

type Db = ReturnType<typeof openDb>;
const addLead = (db: Db): void => {
  db.prepare("INSERT INTO leads (ts, session, ip_hash, email, note, purpose, email_kind) VALUES (?,?,?,?,?,?,?)").run(T, "s", "h", "a@acme.example", "", "followup", "business");
};
/** The JSON transport records the message instead of sending it. */
function recorder(): MailTransport & { sent: Array<Record<string, unknown>> } {
  const t = nodemailer.createTransport({ jsonTransport: true });
  const sent: Array<Record<string, unknown>> = [];
  return { sent, async sendMail(m) { const info = await t.sendMail(m); sent.push(JSON.parse(info.message as string)); return info; } };
}
const unreported = (db: Db): number => Number((db.prepare("SELECT COUNT(*) AS n FROM alerts WHERE reported_at IS NULL").get() as { n: number }).n);
const usage = { session: "s", ipHash: "h", inputTokens: 1, outputTokens: 1, cacheRead: 0, cacheWrite: 0, turn: 1, cut: null };

describe("spend lines and alerts in the daily mail", () => {
  it("adds yesterday's spend and cap to a lead mail", async () => {
    const db = openDb(":memory:"), t = recorder();
    db.prepare("INSERT INTO daily (day, cost_usd, calls) VALUES (?,?,1)").run(new Date(T - DAY).toISOString().slice(0, 10), 0.12);
    addLead(db);
    await runDigest(db, t, cfg, T);
    expect(String(t.sent[0].text)).toContain("Chat agent spend yesterday: $0.12 of $5.00 (2%)");
    expect(String(t.sent[0].subject)).toBe("Ziffr chat: 1 new lead");
  });
  it("still sends the cost report for zero leads and no event (the daily mail always goes out)", async () => {
    const db = openDb(":memory:"), t = recorder();
    db.prepare("INSERT INTO daily (day, cost_usd, calls) VALUES (?,?,1)").run(new Date(T - DAY).toISOString().slice(0, 10), 3);
    expect(await runDigest(db, t, cfg, T)).toEqual({ sent: 0 });
    expect(t.sent).toHaveLength(1);
    expect(String(t.sent[0].text)).toContain("$3.00");
  });
  it("sends a spend-only mail when a 50% or 80% alert is waiting, once", async () => {
    const db = openDb(":memory:"), t = recorder();
    startSession(db, "s", "h", T - DAY);
    recordUsage(db, { ...usage, costUsd: 4.2 }, 5, T - DAY); // crosses 50% and 80%
    await runDigest(db, t, cfg, T);
    expect(t.sent.length).toBe(1);
    expect(String(t.sent[0].subject)).toBe("Ziffr chat: spend alert");
    const body = String(t.sent[0].text);
    expect(body).toContain("Chat agent spend yesterday: $4.20 of $5.00 (84%)");
    expect(body).toContain("passed 50%");
    expect(body).toContain("passed 80%");
    await runDigest(db, t, cfg, T + 1);
    expect(t.sent.length).toBe(2); // the daily mail always goes out, but the alert is reported once
    expect(String(t.sent[1].text)).not.toContain("passed 50%");
  });
  it("says clearly, with the time, that the daily cap or the kill switch tripped", async () => {
    const db = openDb(":memory:"), t = recorder();
    recordAlert(db, "daily_cap", T - 3_600_000);
    recordAlert(db, "kill_switch", T - 1_800_000);
    recordAlert(db, "kill_switch", T - 1_000_000); // same day: the first time stays
    addLead(db);
    await runDigest(db, t, cfg, T);
    const body = String(t.sent[0].text);
    expect(body).toMatch(/ATTENTION: The DAILY CAP was reached.* at .* UTC/);
    expect(body).toMatch(/ATTENTION: The KILL SWITCH was on/);
    expect(String(t.sent[0].subject)).toBe("Ziffr chat: 1 new lead (spend alert)");
    expect(unreported(db)).toBe(0);
  });
  it("keeps an alert unreported when the send fails", async () => {
    const db = openDb(":memory:");
    recordAlert(db, "daily_cap", T);
    await expect(runDigest(db, { sendMail: async () => { throw new Error("smtp down"); } }, cfg, T)).rejects.toThrow("smtp down");
    expect(unreported(db)).toBe(1);
  });
  it("records a cap alert when the call that crosses the cap is logged", () => {
    const db = openDb(":memory:");
    startSession(db, "s", "h", T);
    recordUsage(db, { ...usage, costUsd: 5.5 }, 5, T);
    expect(db.prepare("SELECT kind FROM alerts ORDER BY kind").all()).toEqual([{ kind: "daily_cap" }, { kind: "spend50" }, { kind: "spend80" }]);
  });
  it("reads the cap from DAILY_CAP_USD and refuses a bad one", () => {
    const ok = { ZIFFR_SMTP_URL: "smtps://u:p@h", AGENT_DIGEST_TO: "a@b.example" };
    expect(loadDigestConfig(ok).capUsd).toBe(5);
    expect(loadDigestConfig({ ...ok, DAILY_CAP_USD: "2.5" }).capUsd).toBe(2.5);
    expect(() => loadDigestConfig({ ...ok, DAILY_CAP_USD: "5usd" })).toThrow(DigestConfigError);
  });
});
