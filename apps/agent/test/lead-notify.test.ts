import { DatabaseSync } from "node:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openDb } from "../src/db.ts";
import { runDigest, type MailTransport } from "../src/lead-digest.ts";
import { createNotifier, releaseStaleClaims, nextDelayMs, renderInstant, subjectDomain } from "../src/lead-notify.ts";

const T = 1_800_000_000_000, H = 3_600_000;
const cfg = { from: "hello@ziffr.net", to: "sales@ziffr.net", maxPerHour: 3 };
type Mail = { subject: string; text: string };
function fake(failTimes = 0): MailTransport & { sent: Mail[] } {
  const sent: Mail[] = []; let fails = failTimes;
  return { sent, async sendMail(m) { if (fails > 0) { fails--; throw new Error("smtp down user:secret"); } sent.push(m); } };
}
function add(db: DatabaseSync, email = "a@acme.example"): void {
  db.prepare("INSERT INTO leads (ts, session, ip_hash, email, note, purpose, email_kind, consent_id, consent_ts) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(T, "s", "h", email, "hi", "stay_in_touch", "business", "c-1", T);
}

describe("the instant lead mail", () => {
  it("sends one mail per lead and never twice", async () => {
    const db = openDb(":memory:"), t = fake(), n = createNotifier(db, t, cfg);
    add(db); add(db, "b@beta.example");
    expect(await n.tick(T)).toEqual({ sent: 2, skipped: 0, failed: false });
    expect(await n.tick(T + 20_000)).toEqual({ sent: 0, skipped: 0, failed: false });
    expect(t.sent).toHaveLength(2);
    expect(t.sent[0].subject).toBe("New Ziffr chat lead: acme.example");
    expect(t.sent[0].text).toContain("a@acme.example (business address)");
    expect(t.sent[0].text).toContain("yes, on "); expect(t.sent[0].text).not.toContain("c-1");
    expect(t.sent[0].text).toContain("leads:forget");
  });
  it("marks nothing on failure and succeeds on the retry", async () => {
    const db = openDb(":memory:"), t = fake(1), n = createNotifier(db, t, cfg);
    add(db);
    expect((await n.tick(T)).failed).toBe(true);
    expect(t.sent).toHaveLength(0);
    expect(await n.tick(T + 20_000)).toMatchObject({ sent: 1, failed: false });
  });
  it("claims before sending: a claimed lead is not picked up again, and a crash before the send leaves it for the startup release", async () => {
    const db = openDb(":memory:"), t = fake(); add(db);
    db.prepare("UPDATE leads SET instant_at = ?, instant_state = 'sending'").run(T); // claimed, then the process died
    expect(await createNotifier(db, t, cfg).tick(T + 60_000)).toMatchObject({ sent: 0 });
    expect(releaseStaleClaims(db, T + 11 * 60_000)).toBe(1);
    expect(await createNotifier(db, t, cfg).tick(T + 11 * 60_000)).toMatchObject({ sent: 1 });
  });
  it("releases stale claims at the first pass, not fresh ones", async () => {
    const db = openDb(":memory:"), t = fake(); add(db);
    db.prepare("UPDATE leads SET instant_at = ?, instant_state = 'sending'").run(T);
    expect(await createNotifier(db, t, cfg).tick(T + 5 * 60_000)).toMatchObject({ sent: 0 });
    expect(await createNotifier(db, t, cfg).tick(T + 11 * 60_000)).toMatchObject({ sent: 1 });
  });
  it("does not resend when marking 'sent' fails after a good send", async () => {
    const db = openDb(":memory:"), t = fake(); add(db);
    const real = db.prepare.bind(db);
    (db as unknown as { prepare: (q: string) => unknown }).prepare = (q: string) =>
      q.includes("instant_state = ?") ? { run() { throw new Error("database is locked"); } } : real(q);
    expect(await createNotifier(db, t, cfg).tick(T)).toMatchObject({ sent: 1, failed: false });
    expect(await createNotifier(db, t, cfg).tick(T + 20_000)).toMatchObject({ sent: 0 });
    expect(t.sent).toHaveLength(1);
  });
  it("a failed send is released for retry", async () => {
    const db = openDb(":memory:"), t = fake(1), n = createNotifier(db, t, cfg); add(db);
    expect((await n.tick(T)).failed).toBe(true);
    expect((db.prepare("SELECT instant_state s FROM leads").get() as { s: string }).s).toBe("retry");
    expect(await n.tick(T + 20_000)).toMatchObject({ sent: 1 });
  });
  it("counts claims toward the hourly limit", async () => {
    const db = openDb(":memory:"), t = fake(); for (let i = 0; i < 4; i++) add(db, `c${i}@acme.example`);
    db.prepare("UPDATE leads SET instant_at = ?, instant_state = 'sending' WHERE id <= 3").run(T);
    expect(await createNotifier(db, t, cfg).tick(T + 1000)).toMatchObject({ sent: 0, skipped: 1 });
  });
  it("backs off exponentially up to 15 minutes", () => {
    expect(nextDelayMs(20_000, 0)).toBe(20_000);
    expect(nextDelayMs(20_000, 1)).toBe(40_000);
    expect(nextDelayMs(20_000, 3)).toBe(160_000);
    expect(nextDelayMs(20_000, 30)).toBe(15 * 60_000);
  });
  it("stops at the hourly limit, sends one 'more waiting' mail an hour and leaves the rest to the digest", async () => {
    const db = openDb(":memory:"), t = fake(), n = createNotifier(db, t, cfg);
    for (let i = 0; i < 6; i++) add(db, `p${i}@acme.example`);
    expect(await n.tick(T)).toMatchObject({ sent: 3, skipped: 3 });
    expect(t.sent.map((m) => m.subject).filter((s) => s.includes("more leads"))).toHaveLength(1);
    for (let i = 0; i < 2; i++) add(db, `q${i}@acme.example`);
    await n.tick(T + 600_000);
    expect(t.sent.filter((m) => m.subject.includes("more leads"))).toHaveLength(1);
    expect(t.sent).toHaveLength(4);
    add(db, "late@acme.example");
    expect(await n.tick(T + H + 1000)).toMatchObject({ sent: 1 });
    // the digest still lists all nine
    const d = fake(); expect(await runDigest(db, d, cfg, T + 2 * H)).toEqual({ sent: 9 });
  });
  it("keeps a newline in the address out of the subject", () => {
    expect(subjectDomain("x@evil.example\r\nBcc: a@b.c")).toBe("b.c");
    const r = renderInstant({ id: 1, ts: T, purpose: "followup", email: "x@evil.example\nBcc: z@z.z", email_kind: null, consent_id: null, consent_ts: null, note: "", language: null });
    expect(r.subject).not.toMatch(/[\r\n]/);
    expect(r.text.split("\n").some((l) => l.startsWith("Bcc:"))).toBe(false);
  });
  it("upgrades an old database", () => {
    const dir = mkdtempSync(join(tmpdir(), "notify-")), p = join(dir, "a.sqlite");
    const old = new DatabaseSync(p);
    old.exec("CREATE TABLE leads (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, session TEXT NOT NULL, ip_hash TEXT NOT NULL, email TEXT NOT NULL, note TEXT NOT NULL); INSERT INTO leads (ts,session,ip_hash,email,note) VALUES (1,'s','h','o@old.example','')");
    old.close();
    const db = openDb(p);
    const cols = (db.prepare("PRAGMA table_info(leads)").all() as Array<{ name: string }>).map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(["instant_at", "instant_state", "notified_at"]));
    expect((db.prepare("SELECT instant_at FROM leads").get() as { instant_at: number | null }).instant_at).toBeNull();
    openDb(p).close();
  });
  it("leaves an instantly notified lead in the daily digest", async () => {
    const db = openDb(":memory:"), n = createNotifier(db, fake(), cfg);
    add(db); await n.tick(T);
    const d = fake();
    expect(await runDigest(db, d, cfg, T + 1000)).toEqual({ sent: 1 });
    expect(d.sent[0].text).toContain("a@acme.example");
  });
});
