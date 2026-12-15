// The Trial Summary against the database (GLOSSARY: Trial Summary): Installation Admins only, once however many runs
// go at once, only when a trial started, and again after a mail server that was
// not reached. No mail leaves: every run gets a transport that only collects.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import type { OutgoingMail } from "./mail";
import { workspace } from "./test/db-fixtures";
import { trialSummaryJob, trialSummaryMail } from "./trial-summary";

const ENV = { ZIFFR_TRIAL_SUMMARY: "true", ZIFFR_SMTP_URL: "smtp://mail.invalid:25", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved = Object.fromEntries([...Object.keys(ENV), "ZIFFR_INSTALLATION_ADMINS"].map((k) => [k, process.env[k]]));
const made: (() => Promise<unknown>)[] = [];
// Noon of a day to come, so the hour is always past 06:00; each test takes a later day.
let day = Date.parse(`${new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)}T12:00:00Z`);
const setEnv = () => Object.assign(process.env, ENV);
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 61).toString("base64"); setEnv(); });
beforeEach(() => { day += 3 * 86_400_000; });
afterEach(setEnv);
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  await db().from("trial_summary_state").delete().eq("one", true);
  for (const undo of made.reverse()) await undo();
});

async function admin() {
  const w = await workspace("Operators");
  made.push(w.cleanup);
  const id = await w.person("owner");
  const email = `summary-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, password: randomUUID(), email_confirm: true });
  if (error) throw error;
  made.push(() => db().auth.admin.deleteUser(data.user!.id));
  await db().from("profiles").update({ auth_user_id: data.user!.id, email }).eq("id", id).throwOnError();
  process.env.ZIFFR_INSTALLATION_ADMINS = email;
  return email;
}

/** A Trial Workspace that started `ago` before the run's time. */
async function trial(name: string, ago: number) {
  const w = await workspace(name);
  made.push(w.cleanup);
  await db().from("workspaces").update({ trial_started_at: new Date(day - ago).toISOString(), trial_ends_at: new Date(day + 20 * 86_400_000).toISOString() }).eq("id", w.id).throwOnError();
  return w;
}

const HOUR = 3_600_000;
const coveredSince = (ago: number) => db().from("trial_summary_state").upsert({ one: true, covered_until: new Date(day - ago).toISOString(), day: null }).throwOnError();

function outbox() {
  const mails: OutgoingMail[] = [];
  const transport = async (m: OutgoingMail) => { mails.push(m); return { messageId: randomUUID() }; };
  const run = (at = day) => trialSummaryJob({ now: new Date(at), transport });
  return { mails, run };
}
const mine = (mails: OutgoingMail[], to: string) => mails.filter((m) => m.to === to);

describe("the Trial Summary", () => {
  it("goes once to the Installation Admins, whatever runs at once, with the new trials and the counts", async () => {
    const to = await admin();
    await coveredSince(10 * HOUR);
    const o = outbox();
    await trial("Older Co", 5 * HOUR);
    const newer = await trial("Newer https://evil.example", 2 * HOUR);
    await trial("Told before", 20 * HOUR);
    const paying = await workspace("Paying Secret");
    made.push(paying.cleanup);
    const { data } = await db().from("workspaces").select("organisation_id").eq("id", paying.id).single().throwOnError();
    const before = await db().from("organisations").select("id", { count: "exact", head: true }).eq("paid_plan", true);
    await db().from("organisations").update({ paid_plan: true }).eq("id", data!.organisation_id).throwOnError();
    made.push(async () => { await db().from("organisations").update({ paid_plan: false }).eq("id", data!.organisation_id); });
    await Promise.all(Array.from({ length: 4 }, () => o.run()));
    await o.run();
    await o.run(day + 86_400_000);
    expect(mine(o.mails, to)).toHaveLength(1);
    expect(o.mails.every((m) => m.to === to)).toBe(true);
    const m = mine(o.mails, to)[0]!;
    expect(m.text).toMatch(/\d+ trials? running, \d+ paying customers?\./);
    expect(Number(/(\d+) paying/.exec(m.text)![1])).toBe((before.count ?? 0) + 1);
    expect(m.text.indexOf("Newer")).toBeLessThan(m.text.indexOf("Older Co"));
    expect(m.text).toContain("https://ziffr.example.test/installation/workspaces?filter=trial");
    for (const part of [m.text, m.html!]) {
      expect(part).not.toMatch(/Told before|Paying Secret|evil\.example/);
      expect(part).not.toContain(newer.id);
    }
  });

  it("is not sent before 06:00, without a new trial, or while off", async () => {
    await admin();
    const o = outbox();
    await coveredSince(10 * HOUR);
    expect((await o.run()).sent).toBe(0);
    await coveredSince(30 * HOUR);
    await trial("Early Co", 20 * HOUR);
    expect((await o.run(day - 7 * HOUR)).sent).toBe(0);
    delete process.env.ZIFFR_TRIAL_SUMMARY;
    expect((await o.run()).sent).toBe(0);
    expect((await db().from("trial_summary_state").select("one").throwOnError()).data).toEqual([]);
    setEnv();
    expect((await o.run()).sent).toBe(0);
    expect(o.mails).toEqual([]);
  });

  it("tries again after a mail server that was never reached", async () => {
    const to = await admin();
    await coveredSince(10 * HOUR);
    await trial("Retry Co", 2 * HOUR);
    const down = async () => { throw Object.assign(new Error("no connection"), { code: "ECONNREFUSED", syscall: "connect" }); };
    expect(await trialSummaryJob({ now: new Date(day), transport: down })).toEqual({ sent: 0, failed: 1 });
    const o = outbox();
    await o.run(day + 5 * 60_000);
    expect(mine(o.mails, to)).toHaveLength(1);
    expect(mine(o.mails, to)[0]!.text).toContain("Retry Co");
  });

  it("names at most 20 and counts the rest", () => {
    const t = { name: "A", owners: [{ name: "B", email: null }], startedAt: new Date(day).toISOString(), endsAt: new Date(day).toISOString() };
    const m = trialSummaryMail({ to: "a@example.test", url: "https://z.test/x", trials: Array.from({ length: 20 }, () => t), total: 23, running: 1, customers: 0 });
    expect(m.text.match(/^• /gm)).toHaveLength(20);
    expect(m.text).toContain("and 3 more");
    expect(m.text).toContain("1 trial running, 0 paying customers.");
  });

  it("names each Owner with the email address, drops an invalid one, and copes with no Owner", () => {
    const at = new Date(day).toISOString();
    const t = (owners: { name: string; email: string | null }[]) => ({ name: "Demo workspace", owners, startedAt: at, endsAt: at });
    const text = (owners: { name: string; email: string | null }[]) =>
      trialSummaryMail({ to: "a@example.test", url: "https://z.test/x", trials: [t(owners)], total: 1, running: 1, customers: 0 });
    const ok = text([{ name: "hello", email: "hello@example.test" }]);
    expect(ok.text).toContain("Demo workspace (hello, hello@example.test): started");
    expect(ok.html).toContain("hello@example.test");
    const bad = text([{ name: "Eve", email: "eve@x.test><script>" }, { name: "Bob", email: "not an address" }]);
    expect(bad.text).toContain("(Eve; Bob)");
    expect(bad.html).not.toContain("<script>");
    expect(text([]).text).toContain("• Demo workspace: started");
  });
});
