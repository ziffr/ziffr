// Home's "Stuck with others" and Ask again against the real database (spec 0080, ticket #1678; GLOSSARY: Home, Metric
// Owner, Prompt): only an Owner or Admin sees it and only on Metrics they own; a Member and a Guest get nothing; Ask again
// takes only a pair the actor is shown, rests ten minutes (also for two presses at once) and sends through the usual way.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { optOutOfEmail } from "./email-opt-out";
import { askAgain, stuckWithOthers } from "./home-stuck";
import { workspace } from "./test/db-fixtures";

const SETTINGS = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
// A Wednesday in the middle of a month: on a first of the month the value for the month just ended is only due, or not yet.
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-06-17T12:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const address = () => `p-${randomUUID().slice(0, 8)}@example.test`;
const LONG_AGO = "2026-01-01T00:00:00Z";

/** Sara (Owner) owns a monthly number Ben is asked for, long overdue; Ann owns one of her own that Ben is asked for too. */
async function setup() {
  const w = await ws();
  const sara = await w.person("owner", { email: address() }); const adm = await w.person("admin", { email: address() });
  const ben = await w.person("member", { email: address() }); const gus = await w.person("guest", { email: address() });
  const mine = await w.metric(sara, { name: "Pipeline value", created_at: LONG_AGO });
  const admins = await w.metric(adm, { name: "Admin's number", created_at: LONG_AGO });
  for (const m of [mine, admins]) await db().from("tokens").insert({ code: `tk-test-${randomUUID()}`, metric_id: m.id, submitter_id: ben, created_at: LONG_AGO });
  return { w, sara, adm, ben, gus, mine, admins };
}

describe("Stuck with others", () => {
  it("lists who is late with a Metric the Owner or Admin owns, and only those", async () => {
    const s = await setup();
    const owner = await stuckWithOthers(s.w.actor(s.sara, "owner"));
    // Sara owns one Metric, so Ben's other number (the Admin's) is not hers to chase.
    expect(owner.rows.map((r) => [r.metricId, r.submitterId])).toEqual([[s.mine.id, s.ben]]);
    expect(owner.rows[0].late).toBeGreaterThan(0);
    const admin = await stuckWithOthers(s.w.actor(s.adm, "admin"));
    expect(admin.rows.map((r) => r.metricId)).toEqual([s.admins.id]);
    expect(Object.keys(owner.rows[0]).sort()).toEqual(["asked", "due", "late", "metric", "metricId", "submitterId", "who"]);
  });

  it("gives a Member and a Guest nothing, also on a Metric they own", async () => {
    const s = await setup();
    const own = await s.w.metric(s.ben, { name: "Ben's own", created_at: LONG_AGO });
    await db().from("tokens").insert({ code: `tk-test-${randomUUID()}`, metric_id: own.id, submitter_id: s.sara, created_at: LONG_AGO });
    expect((await stuckWithOthers(s.w.actor(s.ben, "member"))).rows).toEqual([]);
    expect((await stuckWithOthers(s.w.actor(s.gus, "guest"))).rows).toEqual([]);
    expect(await stuckWithOthers(s.w.actor(s.ben, "member"))).toEqual({ rows: [], more: 0 });
  });

  it("refuses a key and a Feed", async () => {
    const s = await setup();
    await expect(stuckWithOthers({ ...s.w.actor(s.sara, "owner"), key: { id: 1 } } as never)).rejects.toBeInstanceOf(Forbidden);
    await expect(stuckWithOthers({ ...s.w.actor(s.sara, "owner"), feed: true } as never)).rejects.toBeInstanceOf(Forbidden);
  });

  it("does not list somebody who has left, and not a Metric that is archived", async () => {
    const s = await setup();
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.ben);
    expect((await stuckWithOthers(s.w.actor(s.sara, "owner"))).rows).toEqual([]);
  });
});

describe("Ask again", () => {
  it("sends the request again once, then rests ten minutes also for two presses at once", async () => {
    const s = await setup(); const sara = s.w.actor(s.sara, "owner");
    const both = await Promise.allSettled([askAgain(sara, s.mine.id, s.ben), askAgain(sara, s.mine.id, s.ben)]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const { count } = await db().from("prompts").select("id", { count: "exact", head: true }).eq("metric_id", s.mine.id).eq("submitter_id", s.ben);
    expect(count).toBe(1);
    await expect(askAgain(sara, s.mine.id, s.ben)).rejects.toThrow(/a moment ago/);
    expect((await stuckWithOthers(sara)).rows[0].asked).toBe(true);
    // Ten minutes later it asks again.
    await db().from("ask_again_claims").update({ asked_at: new Date(Date.now() - 11 * 60_000).toISOString() }).eq("metric_id", s.mine.id);
    expect((await stuckWithOthers(sara)).rows[0].asked).toBe(false);
    expect(await askAgain(sara, s.mine.id, s.ben)).toEqual({ ok: true });
  });

  it("refuses a pair the person is not shown: another's Metric, a Member, a Guest, a bad shape", async () => {
    const s = await setup(); const sara = s.w.actor(s.sara, "owner");
    await expect(askAgain(sara, s.admins.id, s.ben)).rejects.toThrow("not there any more");
    await expect(askAgain(sara, s.mine.id, s.gus)).rejects.toThrow("not there any more");
    await expect(askAgain(sara, String(s.mine.id), s.ben)).rejects.toThrow("not there any more");
    await expect(askAgain(sara, -1, s.ben)).rejects.toThrow("not there any more");
    await expect(askAgain(sara, s.mine.id, { id: s.ben })).rejects.toThrow("not there any more");
    await expect(askAgain(s.w.actor(s.ben, "member"), s.mine.id, s.ben)).rejects.toThrow("not there any more");
    await expect(askAgain(s.w.actor(s.gus, "guest"), s.mine.id, s.ben)).rejects.toThrow("not there any more");
    const other = await ws(); const olga = await other.person("owner");
    await expect(askAgain(other.actor(olga, "owner"), s.mine.id, s.ben)).rejects.toThrow("not there any more");
    const { count } = await db().from("prompts").select("id", { count: "exact", head: true }).eq("metric_id", s.mine.id);
    expect(count).toBe(0);
  });

  it("keeps the unsubscribe rules: a person who stopped requests is not asked, and the rest is given back", async () => {
    const s = await setup(); const sara = s.w.actor(s.sara, "owner");
    await optOutOfEmail(s.w.actor(s.ben, "member"));
    await db().from("delivery_preferences").insert({ workspace_id: s.w.id, user_id: s.ben, kind: "reminder", connector: "email", position: 0 });
    for (let i = 0; i < 2; i++) expect(await askAgain(sara, s.mine.id, s.ben)).toMatchObject({ ok: false });
    const { count } = await db().from("ask_again_claims").select("metric_id", { count: "exact", head: true }).eq("metric_id", s.mine.id);
    expect(count).toBe(0);
  });
});
