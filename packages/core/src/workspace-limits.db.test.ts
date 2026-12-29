// Workspace Limits against the real database (spec 0029, ticket #265; GLOSSARY: Workspace Limit, Archived Metric):
// the rule over the limit gives the same answer in the core and in the trigger, every way a Metric is made is held
// to it, parallel creations never pass the room, nothing else stops over the limit, and only Installation Admins set
// a limit, which the Installation Admin's list shows with nothing but names and numbers.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { createMetricWithKey } from "./api-metrics";
import { archiveMetric, restoreMetric } from "./archived-metrics";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { createMetric, metricEffects, type MetricEffects } from "./metrics";
import { forgetStoredSettings } from "./settings-in-effect";
import { submitValue } from "./submissions";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace, opened, SIGNED_IN } from "./test/db-fixtures";
import { defaultLimitFrom, GRACE_DAYS, LimitReached, limitOf, limitRule, metricCount, syncDefaultLimit } from "./workspace-limits";
import { setWorkspaceLimit, workspaceLimitRows } from "./workspace-limits-admin";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const quiet = (): MetricEffects => ({ ...metricEffects, promptSubmitter: vi.fn(async () => {}) });
const days = (n: number) => new Date(Date.now() - n * 86_400_000);

// The Installation Admins and default as they were, put back after.
let admins: Record<string, unknown>[] = [];
beforeAll(async () => { admins = ((await db().from("installation_admins").select("*")).data ?? []) as Record<string, unknown>[]; });
afterAll(async () => {
  delete process.env.ZIFFR_DEFAULT_METRICS_LIMIT; delete process.env.ZIFFR_DEFAULT_LIMIT_LABEL;
  forgetStoredSettings(); await syncDefaultLimit(true);
  await db().from("installation_admins").delete().neq("person_id", "");
  if (admins.length) await db().from("installation_admins").insert(admins);
});

/** A workspace with an Owner and `n` Metrics, and its own limit when given. */
async function withMetrics(n: number, limit?: number | null, label: string | null = null) {
  const w = await ws(); const sara = await w.person("owner");
  for (let i = 0; i < n; i++) await w.metric(sara, { name: `M${i}` });
  if (limit !== undefined) await db().from("workspace_limits").insert({ workspace_id: w.id, metrics: limit, label, set_by: "installation_admin" });
  return { w, sara, make: (name = "New") => createMetric(w.actor(sara), { name }, quiet()) };
}
const since = async (id: string) => (await db().from("workspaces").select("over_limit_since").eq("id", id).single()).data?.over_limit_since as string | null;
const setSince = (id: string, at: Date | null) => db().from("workspaces").update({ over_limit_since: at?.toISOString() ?? null }).eq("id", id);

describe("the rule over the limit", () => {
  // count, limit, days since it went over (null: not over), expected.
  // The last case's fifth item: days since the last grace started (null: never).
  const cases: [number, number | null, number | null, "allow" | "over" | "refuse", (number | null)?][] = [
    [0, null, null, "allow"], [500, null, null, "allow"],
    [8, 10, null, "allow"], [9, 10, null, "allow"],
    [10, 10, null, "over"], [10, 10, 3, "over"], [11, 10, 3, "refuse"],
    [10, 10, GRACE_DAYS - 0.01, "over"], [10, 10, GRACE_DAYS, "refuse"], [10, 10, 30, "refuse"], [9, 10, 30, "allow"],
    [50, 50, null, "over"], [54, 50, 1, "over"], [55, 50, 1, "refuse"],
    [219, 200, 5, "over"], [220, 200, 5, "refuse"], [1099, 1000, 1, "over"], [1100, 1000, 1, "refuse"],
    // 10 % rounds down, but the room is at least one Metric.
    [1, 1, null, "over"], [2, 1, 1, "refuse"], [9, 9, null, "over"], [10, 9, 1, "refuse"], [15, 15, null, "over"], [16, 15, 1, "refuse"],
    // A limit set below the count: beyond the room, nothing new.
    [25, 10, 0, "refuse"],
    // One grace per 90 days: going over again within 90 days of the last grace's start gets none.
    [10, 10, null, "refuse", 20], [10, 10, null, "refuse", 89.9], [10, 10, null, "over", 13.9], [10, 10, null, "refuse", GRACE_DAYS], [10, 10, null, "over", 90], [10, 10, null, "over", 200], [9, 10, null, "allow", 20],
    [10, 10, 3, "over", 3],
  ];
  it("gives the same answer in the core and in the database for every case", async () => {
    const now = new Date();
    for (const [count, limit, ago, want, lastAgo = null] of cases) {
      const at = ago === null ? null : new Date(now.getTime() - ago * 86_400_000);
      const last = lastAgo === null ? null : new Date(now.getTime() - lastAgo * 86_400_000);
      expect(limitRule(count, limit, at, now, last), `core ${count}/${limit}/${ago}/${lastAgo}`).toBe(want);
      const { data, error } = await db().rpc("workspace_limit_rule", { p_count: count, p_limit: limit, p_since: at?.toISOString() ?? null, p_now: now.toISOString(), p_last_grace: last?.toISOString() ?? null });
      expect(error).toBeNull();
      expect(data, `database ${count}/${limit}/${ago}/${lastAgo}`).toBe(want);
    }
  });
});

describe("the rule with days of its own (ticket #517)", () => {
  // count, limit, days since over, expected, days since last grace, days over the limit, days between periods.
  const cases: [number, number, number | null, "allow" | "over" | "refuse", number | null, number, number][] = [
    // No days over the limit: the limit holds at once.
    [10, 10, null, "refuse", null, 0, 90], [10, 10, 1, "refuse", null, 0, 90], [9, 10, null, "allow", null, 0, 90],
    // 30 days over the limit.
    [10, 10, 29.9, "over", null, 30, 90], [10, 10, 30, "refuse", null, 30, 90], [10, 10, null, "over", 29, 30, 90], [10, 10, null, "refuse", 31, 30, 90], [10, 10, null, "over", 91, 30, 90],
    // Every 7 days, and no wait at all between two periods.
    [10, 10, null, "refuse", 10, 7, 30], [10, 10, null, "over", 31, 7, 30], [10, 10, null, "over", 20, 7, 0], [10, 10, null, "over", 2, 7, 0],
    // The edges: 90 days over the limit, a 730-day wait.
    [10, 10, 89, "over", null, 90, 730], [10, 10, null, "refuse", 729, 14, 730], [10, 10, null, "over", 731, 14, 730],
  ];
  it("gives the same answer in the core and in the database for every case", async () => {
    const now = new Date();
    for (const [count, limit, ago, want, lastAgo, grace, every] of cases) {
      const at = ago === null ? null : new Date(now.getTime() - ago * 86_400_000);
      const last = lastAgo === null ? null : new Date(now.getTime() - lastAgo * 86_400_000);
      expect(limitRule(count, limit, at, now, last, { days: grace, every }), `core ${count}/${limit}/${ago}/${lastAgo}/${grace}/${every}`).toBe(want);
      const { data, error } = await db().rpc("workspace_limit_rule", { p_count: count, p_limit: limit, p_since: at?.toISOString() ?? null, p_now: now.toISOString(), p_last_grace: last?.toISOString() ?? null, p_grace: grace, p_every: every });
      expect(error).toBeNull();
      expect(data, `database ${count}/${limit}/${ago}/${lastAgo}/${grace}/${every}`).toBe(want);
    }
  });
  it("makes the trigger hold the limit at once with no days over it, and go back to 14 when the setting goes", async () => {
    try {
      process.env.ZIFFR_LIMIT_GRACE_DAYS = "0";
      forgetStoredSettings(); await syncDefaultLimit(true);
      const { w, make } = await withMetrics(10, 10, "Free");
      await expect(make("Eleventh")).rejects.toBeInstanceOf(LimitReached);
      expect(await since(w.id)).toBeNull();
      expect((await db().from("installation_limit_default").select("grace_days, grace_every_days").eq("only_row", true).single()).data).toEqual({ grace_days: 0, grace_every_days: 90 });
      delete process.env.ZIFFR_LIMIT_GRACE_DAYS;
      forgetStoredSettings(); await syncDefaultLimit(true);
      await make("Eleventh");
      expect(await since(w.id)).not.toBeNull();
    } finally {
      delete process.env.ZIFFR_LIMIT_GRACE_DAYS;
    }
  });
  it("shows the days in effect in the words of the refusal and the usage", async () => {
    expect(new LimitReached(11, { metrics: 10, label: null }, new Date("2027-01-01T00:00:00Z"), 30).message).toContain("had its 30 days over the limit");
  });
});

describe("making Metrics under a limit", () => {
  it("allows 10 % more for 14 days, then waits; the refusal says why", async () => {
    const { w, make } = await withMetrics(9, 10, "Free");
    await make("Tenth");
    expect(await since(w.id)).toBeNull();
    await make("Eleventh");
    expect(await since(w.id)).not.toBeNull();
    const refused = await make("Twelfth").catch((e) => e);
    expect(refused).toBeInstanceOf(LimitReached);
    expect(refused.message).toBe("This Workspace holds 11 Metrics, more than the 10 its Free plan allows. Archive a Metric, or ask an Owner to change the plan.");
    expect(await metricCount(w.id)).toBe(11);
  });

  it("after the grace waits while it holds as many as its limit; archiving down and restoring renews nothing (#457)", async () => {
    const { w, sara, make } = await withMetrics(10, 10);
    await setSince(w.id, days(GRACE_DAYS + 1));
    await expect(make()).rejects.toThrow("This Workspace holds 10 Metrics, as many as its limit allows. Archive a Metric, or ask whoever runs this Ziffr to raise the limit.");
    // Archiving one makes room and ends the grace; the grace's start is remembered.
    const { data: one } = await db().from("metrics").select("id").eq("workspace_id", w.id).limit(1).single();
    await db().from("workspaces").update({ last_grace_started_at: days(GRACE_DAYS + 1).toISOString() }).eq("id", w.id);
    await archiveMetric(w.actor(sara), one!.id);
    expect(await since(w.id)).toBeNull();
    // Within 90 days of that grace the next step over gets no new one: refused at once, with the date in the words.
    const refused = await make("Back to ten").then(() => null, (e) => e);
    expect(refused).toBeNull(); // 9 held, the tenth fits the limit
    const second = await make("Over again").catch((e) => e);
    expect(second).toBeInstanceOf(LimitReached);
    expect(second.message).toMatch(/the next ones are possible from \d+ \w+ \d{4}\./);
    expect(await since(w.id)).toBeNull();
    // Bringing the Archived Metric back counts like a new one.
    await expect(restoreMetric(w.actor(sara), one!.id)).rejects.toBeInstanceOf(LimitReached);
  });

  it("archiving down during the grace and going over again before the 14 days end resumes that grace, not a new one", async () => {
    const { w, sara, make } = await withMetrics(10, 10);
    await make("Over");
    const start = (await since(w.id))!;
    const { data: one } = await db().from("metrics").select("id").eq("workspace_id", w.id).limit(1).single();
    await archiveMetric(w.actor(sara), one!.id);
    expect(await since(w.id)).toBeNull();
    await restoreMetric(w.actor(sara), one!.id);
    expect(await since(w.id)).toBe(start);
    const { data } = await db().from("workspaces").select("last_grace_started_at").eq("id", w.id).single();
    expect(new Date(data!.last_grace_started_at as string).getTime()).toBe(new Date(start).getTime());
  });

  it("gives a new grace once 90 days have passed since the last one started", async () => {
    const { w, make } = await withMetrics(10, 10);
    await db().from("workspaces").update({ last_grace_started_at: days(91).toISOString() }).eq("id", w.id);
    await make("Over");
    const s = new Date((await since(w.id))!).getTime();
    expect(s).toBeGreaterThan(Date.now() - 60_000);
    const { data } = await db().from("workspaces").select("last_grace_started_at").eq("id", w.id).single();
    expect(new Date(data!.last_grace_started_at as string).getTime()).toBe(s);
  });

  it("refuses at once through every way in while the last grace is under 90 days old", async () => {
    const { w, sara } = await withMetrics(10, 10);
    await db().from("workspaces").update({ last_grace_started_at: days(20).toISOString() }).eq("id", w.id);
    const key = { ...w.actor(sara), key: { id: "1", scopes: ["metrics:write"] } };
    await expect(createMetricWithKey(key, { name: "By key" }, quiet())).rejects.toBeInstanceOf(LimitReached);
    const { error } = await db().from("metrics").insert({ slug: `raw-${w.id.slice(0, 8)}`, name: "Raw", owner_id: sara, workspace_id: w.id, format: "number", period: "month", submission_rule: "overwrite", polarity: "higher" });
    expect(error?.code).toBe("ZF441");
    expect(await since(w.id)).toBeNull();
  });

  it("a limit set below the count within 90 days of the last grace shares that grace instead of starting one", async () => {
    const { w } = await withMetrics(10);
    await db().from("workspaces").update({ last_grace_started_at: days(20).toISOString() }).eq("id", w.id);
    await db().from("workspace_limits").insert({ workspace_id: w.id, metrics: 5, set_by: "installation_admin" });
    const { data } = await db().from("workspaces").select("over_limit_since, last_grace_started_at").eq("id", w.id).single();
    expect(new Date(data!.over_limit_since as string).getTime()).toBe(new Date(data!.last_grace_started_at as string).getTime());
  });

  it("holds the API, Duplicate and the Metric Catalog to it too, and the API says the count and limit", async () => {
    const { w, sara } = await withMetrics(2, 1);
    const key = { ...w.actor(sara), key: { id: "1", scopes: ["metrics:write"] } };
    await expect(createMetricWithKey(key, { name: "By key" }, quiet())).rejects.toMatchObject({ count: 2, limit: { metrics: 1 } });
    const { data: original } = await db().from("metrics").select("id").eq("workspace_id", w.id).limit(1).single();
    await expect(createMetric(w.actor(sara), { name: "Copy", duplicateOf: original!.id }, quiet())).rejects.toBeInstanceOf(LimitReached);
    const { data: catalog } = await db().from("catalog_metrics").select("id").limit(1).single();
    await expect(createMetric(w.actor(sara), { name: "From the catalog", fromCatalogId: catalog!.id }, quiet())).rejects.toBeInstanceOf(LimitReached);
    // A Metric inserted by any other way meets the same trigger.
    const { error } = await db().from("metrics").insert({ slug: `raw-${w.id.slice(0, 8)}`, name: "Raw", owner_id: sara, workspace_id: w.id, format: "number", period: "month", submission_rule: "overwrite", polarity: "higher" });
    expect(error?.code).toBe("ZF441");
  });

  it("never lets parallel creations pass the room", async () => {
    const { w, make } = await withMetrics(0, 5);
    const results = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => make(`Parallel ${i}`)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(6);
    expect(results.filter((r) => r.status === "rejected").every((r) => (r as PromiseRejectedResult).reason instanceof LimitReached)).toBe(true);
    expect(await metricCount(w.id)).toBe(6);
  });

  it("counts Derived Metrics, not Archived ones; a limit set below the count starts the grace, one above ends it", async () => {
    const { w, sara } = await withMetrics(3);
    await w.metric(sara, { name: "Derived", formula: "1" });
    const { data: some } = await db().from("metrics").select("id").eq("workspace_id", w.id).limit(1).single();
    await archiveMetric(w.actor(sara), some!.id);
    expect(await metricCount(w.id)).toBe(3);
    await db().from("workspace_limits").insert({ workspace_id: w.id, metrics: 2, set_by: "installation_admin" });
    expect(await since(w.id)).not.toBeNull();
    await db().from("workspace_limits").update({ metrics: 3 }).eq("workspace_id", w.id);
    expect(await since(w.id)).toBeNull();
  });
});

describe("over the limit nothing else stops", () => {
  it("values still arrive and Prompts still go out", async () => {
    const { w, sara } = await withMetrics(0);
    const cleo = await w.contact({ email: "cleo@field.test" });
    const m = await w.metric(sara, { name: "Visits" });
    const code = await w.token(m.id, cleo);
    await w.metric(sara, { name: "Other" });
    await db().from("workspace_limits").insert({ workspace_id: w.id, metrics: 1, set_by: "installation_admin" });
    await setSince(w.id, days(GRACE_DAYS + 5));
    // The Prompt first: once the number is in, nobody is asked for it.
    expect(await deliverPrompt({ metricId: m.id, submitterId: cleo, senderId: sara })).toBeTruthy();
    expect((await submitValue({ source: "web_form", sender: code, text: "4" }, { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) })).ok).toBe(true);
    expect((await submitValue({ source: "mail", sender: "cleo@field.test", text: "5", workspaceId: w.id }, { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) })).ok).toBe(true);
  });
});

describe("reading the default", () => {
  it("reads the limit and its name each on its own; a limit it cannot read is said, never guessed", () => {
    expect(defaultLimitFrom({ ZIFFR_DEFAULT_METRICS_LIMIT: "1,000", ZIFFR_DEFAULT_LIMIT_LABEL: "x".repeat(40) })).toEqual({ metrics: 1000, label: "x".repeat(30), problem: null });
    expect(defaultLimitFrom({ ZIFFR_DEFAULT_METRICS_LIMIT: "10k", ZIFFR_DEFAULT_LIMIT_LABEL: "Free" })).toEqual({ metrics: null, label: "Free", problem: expect.stringContaining("cannot be read") });
    expect(defaultLimitFrom({})).toEqual({ metrics: null, label: null, problem: null });
  });
});

describe("the Installation's default", () => {
  it("applies to Workspaces without a limit of their own, never to the demo or a trial", async () => {
    process.env.ZIFFR_DEFAULT_METRICS_LIMIT = "2"; process.env.ZIFFR_DEFAULT_LIMIT_LABEL = "Free";
    forgetStoredSettings(); await syncDefaultLimit(true);
    try {
      const { w, make } = await withMetrics(2);
      expect(await limitOf(w.id)).toEqual({ metrics: 2, label: "Free" });
      await make("Third");
      await expect(make("Fourth")).rejects.toThrow("its Free plan allows");
      // A limit of its own wins, also "no limit".
      await db().from("workspace_limits").insert({ workspace_id: w.id, metrics: null, set_by: "installation_admin" });
      expect(await limitOf(w.id)).toBeNull();
      await make("Fourth");
      expect(await limitOf(DEMO_WORKSPACE_ID)).toBeNull();
      const trial = await ws(); await trial.trial(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
      expect(await limitOf(trial.id)).toBeNull();
    } finally {
      delete process.env.ZIFFR_DEFAULT_METRICS_LIMIT; delete process.env.ZIFFR_DEFAULT_LIMIT_LABEL;
      forgetStoredSettings(); await syncDefaultLimit(true);
    }
  });
});

describe("who sets a limit", () => {
  it("only an Installation Admin, never for the demo; the list shows names and numbers only; the Audit Log keeps it", async () => {
    const { w, sara } = await withMetrics(3);
    await expect(setWorkspaceLimit({ personId: sara, ...SIGNED_IN }, w.id, { metrics: "50", label: "Small" })).rejects.toThrow(Forbidden);
    await expect(workspaceLimitRows({ personId: sara })).rejects.toThrow(Forbidden);
    await db().from("installation_admins").insert({ person_id: sara });
    await expect(setWorkspaceLimit({ personId: sara, ...SIGNED_IN }, DEMO_WORKSPACE_ID, { metrics: "5", label: "" })).rejects.toThrow(Forbidden);
    await expect(setWorkspaceLimit({ personId: sara, ...SIGNED_IN }, "not-a-workspace", { metrics: "5", label: "" })).rejects.toThrow(Forbidden);
    await expect(setWorkspaceLimit({ personId: sara, ...SIGNED_IN }, w.id, { metrics: "1.5", label: "" })).rejects.toThrow("whole number");
    await expect(setWorkspaceLimit({ personId: sara, ...SIGNED_IN }, w.id, { metrics: "5", label: "x".repeat(31) })).rejects.toThrow("30 characters");

    await setWorkspaceLimit({ personId: sara, ...SIGNED_IN }, w.id, { metrics: "1,000", label: "Business" });
    const row = (await workspaceLimitRows({ personId: sara })).find((r) => r.workspaceId === w.id)!;
    expect(Object.keys(row).sort()).toEqual(["label", "limit", "metrics", "name", "overSince", "own", "setAt", "setBy", "setByName", "workspaceId"]);
    expect(row).toMatchObject({ metrics: 3, limit: 1000, label: "Business", own: true, setBy: "installation_admin" });
    expect((await workspaceLimitRows({ personId: sara })).some((r) => r.workspaceId === DEMO_WORKSPACE_ID)).toBe(false);

    await setWorkspaceLimit({ personId: sara, ...SIGNED_IN }, w.id, null);
    expect((await db().from("workspace_limits").select("workspace_id").eq("workspace_id", w.id)).data).toEqual([]);
    const events = await opened("audit_events", w.id, (await db().from("audit_events").select("id, kind, details").eq("workspace_id", w.id).eq("kind", "workspace.limit_changed").order("id")).data, { dropId: true });
    expect(events?.map((e) => e.details)).toEqual([
      expect.objectContaining({ from_limit: null, to_limit: 1000, to_label: "Business", by: "installation_admin" }),
      expect.objectContaining({ from_limit: 1000, to_limit: null, default: true }),
    ]);
    await db().from("installation_admins").delete().eq("person_id", sara);
  });
});
