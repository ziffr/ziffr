// Analyze for keys (GLOSSARY: Method, Takeaway, Heads-up, Access Key; spec 0082, ticket #1732), against the database: allowed,
// refused (scope, too many, a Slot left empty) and not found (a Metric the creator may not see answers like one that does not exist).
import { afterEach, describe, expect, it } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import { Forbidden, Refused, type KeyActor, type Scope } from "./actor";
import { listAnalysesWithKey, listHeadsUpsWithKey, listTakeawaysWithKey, runAnalysisWithKey } from "./api-analysis";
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
  return { w, visits, revenue, secret, key };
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
