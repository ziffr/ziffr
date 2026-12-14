import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openDb } from "../src/db.ts";
import { loadDigestConfig, runDigest, type MailTransport } from "../src/lead-digest.ts";
import { createNotifier } from "../src/lead-notify.ts";
import { costLines, loadSpendSettings, runBurnAlerts } from "../src/spend.ts";
import { recordUsage, startSession } from "../src/limits.ts";

const T = Date.parse("2026-12-09T12:00:00Z"), H = 3_600_000, D = 24 * H;
const cfg = { from: "hello@ziffr.net", to: "owner@ziffr.net" };
type Mail = { subject: string; text: string };
const fake = (): MailTransport & { sent: Mail[] } => { const sent: Mail[] = []; return { sent, async sendMail(m) { sent.push(m); } }; };
const settings = (env: Record<string, string> = {}) => loadSpendSettings({ DAILY_CAP_USD: "5", ...env });
function use(db: ReturnType<typeof openDb>, ts: number, cost: number, session = "s1"): void {
  try { startSession(db, session, "h", ts); } catch { /* already there */ }
  recordUsage(db, { session, ipHash: "h", inputTokens: 1, outputTokens: 1, cacheRead: 0, cacheWrite: 0, costUsd: cost, turn: 1, cut: null }, 1000, ts);
}

describe("cost lines", () => {
  it("does the month, total, today and average math", () => {
    const db = openDb(":memory:");
    use(db, Date.parse("2026-11-20T10:00:00Z"), 1, "a");          // last month: only in the total
    use(db, Date.parse("2026-12-02T10:00:00Z"), 0.5, "b");
    use(db, Date.parse("2026-12-08T10:00:00Z"), 0.25, "c");       // yesterday
    use(db, Date.parse("2026-12-08T11:00:00Z"), 0.25, "c");
    use(db, Date.parse("2026-12-09T09:00:00Z"), 1, "d");          // today
    const t = costLines(db, settings(), T).join("\n");
    expect(t).toContain("Yesterday: 1 chat, 2 model calls.");
    expect(t).toContain("Today so far: $1.00 of the daily cap of $5.00 (20% used).");
    expect(t).toContain("Month to date: $2.00. Total since start: $3.00.");
    expect(t).toContain("Average cost per chat: $0.75 (4 chats since start).");
  });
  it("says credits left when the balance is set and how to set it when not", () => {
    const db = openDb(":memory:");
    use(db, Date.parse("2026-12-05T10:00:00Z"), 2, "a"); use(db, Date.parse("2026-12-01T10:00:00Z"), 9, "b");
    const set = costLines(db, settings({ CREDIT_BALANCE_USD: "50", CREDIT_BALANCE_AS_OF: "2026-12-02" }), T).join("\n");
    expect(set).toContain("Estimated credits left: $48.00 (balance $50.00 on 2026-12-02 minus $2.00 this service spent since; other uses of the same key are not counted).");
    expect(set).not.toContain("low credit");
    expect(costLines(db, settings(), T).join("\n")).toContain("Credit balance: not set (Anthropic shows it only in the Console; set CREDIT_BALANCE_USD and CREDIT_BALANCE_AS_OF to get an estimate here)");
    expect(costLines(db, settings({ CREDIT_BALANCE_USD: "6", CREDIT_BALANCE_AS_OF: "2026-12-02" }), T).join("\n")).toContain("ATTENTION: low credit");
  });
  it("needs both credit settings or neither", () => {
    expect(() => settings({ CREDIT_BALANCE_USD: "5" })).toThrow(/both/);
    expect(() => settings({ CREDIT_BALANCE_USD: "5", CREDIT_BALANCE_AS_OF: "soon" })).toThrow(/date/);
  });
  it("the daily mail carries the lines and the loaded config has the defaults", async () => {
    const db = openDb(":memory:"), t = fake();
    use(db, T - D, 0.4, "a");
    db.prepare("INSERT INTO alerts (kind, day, ts) VALUES ('spend50','2026-12-08',?)").run(T - D);
    const c = loadDigestConfig({ ZIFFR_SMTP_URL: "smtp://x", AGENT_DIGEST_TO: "owner@ziffr.net" });
    expect(c.spend).toMatchObject({ hourlyUsd: 0.5, dayFraction: 0.6, lowCreditUsd: 5, credit: null });
    await runDigest(db, t, c, T);
    expect(t.sent[0].text).toContain("Month to date:");
    expect(t.sent[0].text).toContain("Credit balance: not set");
  });
});

describe("burn alerts", () => {
  it("sends nothing under the thresholds", async () => {
    const db = openDb(":memory:"), t = fake();
    use(db, T - 2 * H, 0.1);
    expect(await runBurnAlerts(db, t, cfg, settings(), T)).toBe(0);
    expect(t.sent).toHaveLength(0);
  });
  it("fires once per reason, not again within 6h, again after 6h", async () => {
    const db = openDb(":memory:"), t = fake(), s = settings();
    use(db, T - 10 * 60_000, 0.7);                                  // hourly + spike (no history)
    expect(await runBurnAlerts(db, t, cfg, s, T)).toBe(2);
    expect(t.sent.map((m) => m.subject).join("|")).toContain("ALERT: Ziffr chat is spending fast (");
    expect(await runBurnAlerts(db, t, cfg, s, T + 5 * H + 59 * 60_000)).toBe(0);
    use(db, T + 6 * H, 0.7, "s2");
    expect(await runBurnAlerts(db, t, cfg, s, T + 6 * H + 60_000)).toBe(2);
    const body = t.sent[0].text;
    expect(body).toContain("docker exec ziffr-agent-agent-1 touch /data/OFF");
    expect(body).toContain("docker exec ziffr-agent-agent-1 rm /data/OFF");
    expect(body).toContain("daily cap of $5.00 stops the chat anyway");
  });
  it("fires on the day fraction, the spike, low credit and the cap each by itself", async () => {
    const day = openDb(":memory:"), t1 = fake();
    for (let i = 0; i < 4; i++) use(day, T - (5 + i) * H, 0.76, `s${i}`);   // 3.04 of 5 today, nothing in the last hour
    expect(await runBurnAlerts(day, t1, cfg, settings(), T)).toBe(1);
    expect(t1.sent[0].subject).toContain("above 60% of the daily cap");

    const spike = openDb(":memory:"), t2 = fake();
    for (let i = 1; i <= 7; i++) use(spike, T - i * D, 0.5, `d${i}`);        // 0.5 a day = ~0.003 an hour
    use(spike, T - 5 * 60_000, 0.3);
    expect(await runBurnAlerts(spike, t2, cfg, settings({ ALERT_HOURLY_USD: "9" }), T)).toBe(1);
    expect(t2.sent[0].subject).toContain("more than 10 times");

    const low = openDb(":memory:"), t3 = fake();
    expect(await runBurnAlerts(low, t3, cfg, settings({ CREDIT_BALANCE_USD: "4", CREDIT_BALANCE_AS_OF: "2026-12-01" }), T)).toBe(1);
    expect(t3.sent[0].subject).toContain("estimated credits left $4.00");
    expect(await runBurnAlerts(openDb(":memory:"), fake(), cfg, settings(), T)).toBe(0); // no balance set: no low-credit alert

    const cap = openDb(":memory:"), t4 = fake();
    cap.prepare("INSERT INTO alerts (kind, day, ts) VALUES ('daily_cap','2026-12-09',?)").run(T - H);
    cap.prepare("INSERT INTO alerts (kind, day, ts) VALUES ('kill_switch','2026-12-09',?)").run(T - H);
    expect(await runBurnAlerts(cap, t4, cfg, settings(), T)).toBe(2);
    expect(await runBurnAlerts(cap, t4, cfg, settings(), T + H)).toBe(0);
  });
  it("remembers across restarts, runs in the notifier tick and holds no personal data", async () => {
    const dir = mkdtempSync(join(tmpdir(), "alert-")), path = join(dir, "a.sqlite"), s = settings(), t = fake();
    const db1 = openDb(path); use(db1, T - 60_000, 0.9);
    await createNotifier(db1, t, { ...cfg, maxPerHour: 3, spend: s }).tick(T);
    const n = t.sent.length; expect(n).toBeGreaterThan(0);
    db1.prepare("INSERT INTO leads (ts, session, ip_hash, email, note) VALUES (?,?,?,?,?)").run(T, "s1", "iphash123", "secret.person@acme.example", "my private note");
    db1.close();
    await createNotifier(openDb(path), t, { ...cfg, maxPerHour: 3, spend: s }).tick(T + 60_000);
    const alerts = t.sent.slice(0, n);
    expect(t.sent.slice(n).every((m) => m.subject.startsWith("New Ziffr chat lead"))).toBe(true); // no second alert, only the lead mail
    for (const m of alerts) expect(m.subject + m.text).not.toMatch(/secret\.person|private note|iphash123|acme\.example/);
  });
  it("a failed send is retried on the next pass", async () => {
    const db = openDb(":memory:"), s = settings(); use(db, T - 60_000, 0.9);
    const bad: MailTransport = { async sendMail() { throw new Error("down"); } };
    await expect(runBurnAlerts(db, bad, cfg, s, T)).rejects.toThrow();
    expect(await runBurnAlerts(db, fake(), cfg, s, T + 20_000)).toBeGreaterThan(0);
  });
});
