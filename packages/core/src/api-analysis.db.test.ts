// Analyze for keys (GLOSSARY: Method, Takeaway, Heads-up, Access Key; spec 0082, ticket #1732), against the database: allowed,
// refused (scope, too many, a Slot left empty) and not found (a Metric the creator may not see answers like one that does not exist).
import { afterEach, describe, expect, it } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, Refused, type KeyActor, type Scope } from "./actor";
import { listAnalysesWithKey, listHeadsUpsWithKey, listTakeawaysWithKey, runAnalysisWithKey } from "./api-analysis";
import { ANALYSIS_METRIC_NOT_AVAILABLE, ANALYSIS_NOT_INCLUDED, AnalysisNotIncluded, EVERYDAY_ANALYSES, PAID_ANALYSES } from "./analyses-gate";
import { db } from "./db";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const month = (i: number) => `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`;
const wobble = (i: number, k: number) => Math.round(100 + ((i * 37 + k * 11) % 23) * 3 + Math.sin(i * k) * 9 + i * 0.5);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const bob = await w.person("member");
  const mk = async (name: string, k: number) => {
    const m = await w.metric(sara, { name });
    for (let i = 0; i < 24; i++) await w.value(m.id, month(i), wobble(i, k), sara);
    return m;
  };
  const visits = await mk("Visits", 5); const revenue = await mk("Revenue", 3); const secret = await mk("Secret payroll", 7);
  await w.share(visits.id, bob); await w.share(revenue.id, bob);
  const key = async (scopes: Scope[] = ["metrics:read"]) =>
    (await actorForSecret((await createAccessKey(w.actor(bob, "member"), { name: "Program", scopes, expiresOn: inDays(30) })).secret)) as KeyActor;
  return { w, sara, visits, revenue, secret, key };
}

describe("Analyze for keys", () => {
  it("lists the Methods, runs one and reads the Takeaways of Metrics the creator sees, by slug", async () => {
    const t = await setup(); const key = await t.key();
    const list = await listAnalysesWithKey(key, [t.visits.slug, t.revenue.slug]);
    expect(list.metrics.map((m) => m.slug)).toEqual([t.visits.slug, t.revenue.slug]);
    const methods = list.groups.flatMap((g) => g.methods);
    expect(methods.some((m) => m.fit.ok)).toBe(true);
    // Slugs, never ids, and nothing of the app's widget or recipe.
    expect(JSON.stringify(list)).not.toContain("recipeFile");
    const run = await runAnalysisWithKey(key, { method: "forecast", slots: { metric: [t.visits.slug] } });
    expect(run.takeaway.kind).toBe("answer");
    expect(run.takeaway.sentence).toContain("Visits");
    const known = await listTakeawaysWithKey(key, t.revenue.slug);
    expect(known.metric.slug).toBe(t.revenue.slug);
    expect(known.takeaways.length).toBeGreaterThan(0);
    expect(Array.isArray(await listHeadsUpsWithKey(key))).toBe(true);
  });

  it("answers a Metric the creator may not see like one that does not exist, in every call", async () => {
    const t = await setup(); const key = await t.key();
    for (const slug of [t.secret.slug, "no-such-metric"]) {
      await expect(listAnalysesWithKey(key, [t.visits.slug, slug])).rejects.toBeInstanceOf(Forbidden);
      await expect(runAnalysisWithKey(key, { method: "forecast", slots: { metric: [slug] } })).rejects.toBeInstanceOf(Forbidden);
      await expect(listTakeawaysWithKey(key, slug)).rejects.toBeInstanceOf(Forbidden);
    }
    // The hidden Metric is nowhere in what a Heads-up list says.
    expect(JSON.stringify(await listHeadsUpsWithKey(key))).not.toContain("Secret payroll");
  });

  it("refuses a key without metrics:read, too many Metrics, an unknown Method and an empty Slot", async () => {
    const t = await setup();
    const bare = await t.key(["values:submit"]);
    await expect(listAnalysesWithKey(bare, [])).rejects.toBeInstanceOf(Forbidden);
    await expect(runAnalysisWithKey(bare, { method: "forecast", slots: { metric: [t.visits.slug] } })).rejects.toBeInstanceOf(Forbidden);
    await expect(listTakeawaysWithKey(bare, t.visits.slug)).rejects.toBeInstanceOf(Forbidden);
    await expect(listHeadsUpsWithKey(bare)).rejects.toBeInstanceOf(Forbidden);
    const key = await t.key();
    await expect(listAnalysesWithKey(key, Array.from({ length: 51 }, (_, i) => `m-${i}`))).rejects.toBeInstanceOf(Refused);
    await expect(runAnalysisWithKey(key, { method: "no-such-method", slots: {} })).rejects.toThrow(/does not know that Method/);
    await expect(runAnalysisWithKey(key, { method: "forecast", slots: {} })).rejects.toBeInstanceOf(Refused);
  });
});

// The paid questions over the API (spec 0116, ticket 3): the gate runs before anything is worked out, with every Metric the
// question names, and the lists still name all sixteen.
describe("the paid Analyses over the API", () => {
  const KEY = "k".repeat(40);
  const size = `plan ${crypto.randomUUID().slice(0, 8)}`;
  afterEach(async () => { delete process.env.ZIFFR_CLOUD_KEY; await db().from("feature_access_sizes").delete().eq("size", size); });
  // Hosted Ziffr is what enforces plans: with a Cloud key and a pushed plan, the Workspace's Owner is on a plan with or without the key.
  const grant = async (owner: string, paid = true) => {
    process.env.ZIFFR_CLOUD_KEY = KEY;
    await setCloudFeatureSize({ cloud: true }, { size, values: { analyses_basic: true, analyses_paid: paid } });
    await setCloudFeatureAccount({ cloud: true }, { account: owner, size, overrides: [] });
  };
  // Every Slot a question may take, filled with Metrics the creator sees, so only the gate can be what refuses.
  const request = (id: string, a: string, b: string, c: string) => ({ method: id, slots: { metric: [a], held: [a], drivers: [b], others: [c], a: [a], b: [b] } });

  it("refuses each of the twelve without the grant, in the exact words and with no trace of a result", async () => {
    const t = await setup(); const key = await t.key();
    await grant(t.sara, false);
    for (const id of PAID_ANALYSES) {
      const e = await runAnalysisWithKey(key, request(id, t.visits.slug, t.revenue.slug, t.visits.slug)).catch((x) => x);
      expect([id, e.name]).toEqual([id, "AnalysisNotIncluded"]);
      expect(e.message).toBe(ANALYSIS_NOT_INCLUDED);
      expect(JSON.stringify(e.message)).not.toMatch(/takeaway|Visits|Revenue/);
    }
  });

  it("runs a free question with no grant, and a paid one once the plan has it", async () => {
    const t = await setup(); const key = await t.key();
    await grant(t.sara, false);
    for (const id of EVERYDAY_ANALYSES) {
      const e = await runAnalysisWithKey(key, request(id, t.visits.slug, t.revenue.slug, t.visits.slug)).catch((x) => x);
      expect(e).not.toBeInstanceOf(AnalysisNotIncluded);
    }
    await grant(t.sara);
    for (const id of PAID_ANALYSES) {
      const e = await runAnalysisWithKey(key, request(id, t.visits.slug, t.revenue.slug, t.visits.slug)).catch((x) => x);
      expect(e).not.toBeInstanceOf(AnalysisNotIncluded);
    }
  });

  it("says a Metric is not found before it says anything about the plan", async () => {
    const t = await setup(); const key = await t.key();
    await grant(t.sara, false);
    for (const slot of ["held", "drivers", "others"]) {
      const slots = { held: [t.visits.slug], drivers: [t.revenue.slug], others: [t.visits.slug], [slot]: [t.secret.slug] };
      const e = await runAnalysisWithKey(key, { method: "lag", slots }).catch((x) => x);
      expect(e).toBeInstanceOf(Forbidden);
      expect(e).not.toBeInstanceOf(AnalysisNotIncluded);
      expect(e.message).not.toBe(ANALYSIS_NOT_INCLUDED);
    }
  });

  it("still names all sixteen in the list and marks the twelve", async () => {
    const t = await setup(); const key = await t.key();
    const methods = (await listAnalysesWithKey(key, [t.visits.slug, t.revenue.slug])).groups.flatMap((g) => g.methods);
    expect(methods.map((m) => m.id).sort()).toEqual([...EVERYDAY_ANALYSES, ...PAID_ANALYSES].sort());
    for (const m of methods) expect(m.plan).toBe((PAID_ANALYSES as readonly string[]).includes(m.id) ? "Business" : "Team");
    expect(ANALYSIS_METRIC_NOT_AVAILABLE).toBeTruthy();
  });
});

// The route answers through the API's own response schema (apps/web .../analyses/run/route.ts): a Takeaway with a chart must pass it.
describe("Analyze for keys: what the route sends back", () => {
  it.each(["forecast", "moves", "correlation"])("%s passes the response schema, with its chart as a list of parts", async (method) => {
    const t = await setup(); const key = await t.key();
    const slots = { forecast: { metric: [t.visits.slug] }, moves: { metric: [t.visits.slug], drivers: [t.revenue.slug] }, correlation: { first: [t.visits.slug], second: [t.revenue.slug] } }[method]! as Record<string, string[]>;
    const run = await runAnalysisWithKey(key, { method, slots });
    const { AnalysisResult } = await import("../../../apps/web/src/app/api/v1/schemas");
    const parsed = AnalysisResult.parse(run);
    expect(parsed.takeaway.kind).toBe("answer");
    expect(Array.isArray(parsed.takeaway.chart)).toBe(true);
  });
});
