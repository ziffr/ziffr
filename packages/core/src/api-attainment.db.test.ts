// Attainment and the applied target on a Metric's values through the API's core (GLOSSARY: Attainment, Target Range,
// Target Series): each value carries the very number compare.ts computes for the app, never a second formula.
import { afterEach, describe, expect, it } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import { listObservations } from "./api";
import { attainment, targetFor } from "./compare";
import { db } from "./db";
import { sealedSeriesSaves } from "./metrics";
import { workspace } from "./test/db-fixtures";
import { getMetrics } from "./workspace-data";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ben = await w.person("member");
  const key = (await actorForKey((await createAccessKey(w.actor(ben, "member"), { name: "Script", scopes: ["metrics:read"], expiresOn: inDays(30) })).secret))!;
  const put = async (metricId: number, period: string, value: number) => {
    const { error } = await db().from("observations").insert({ metric_id: metricId, period_start: period, value, submitter_id: ben, source: "api", workspace_id: w.id });
    if (error) throw new Error(error.message);
  };
  return { w, ben, key, put };
}

describe("attainment on a Metric's values", () => {
  it("is the number the app computes, for higher, lower, a Target Series period and no target", async () => {
    const { w, ben, key, put } = await setup();
    const higher = await w.metric(ben, { name: "Sales", polarity: "higher", target_min: 100 });
    const lower = await w.metric(ben, { name: "Costs", polarity: "lower", target_max: 100 });
    const series = await w.metric(ben, { name: "Leads", polarity: "higher", target_min: 100 });
    const none = await w.metric(ben, { name: "Visits" });
    await put(higher.id, "2026-01-01", 120);
    await put(lower.id, "2026-01-01", 125);
    await put(series.id, "2026-01-01", 150); await put(series.id, "2026-02-01", 150);
    await put(none.id, "2026-01-01", 7);
    // February has a Target Series value of 200: it replaces the Target Range for that period only.
    const saves = await sealedSeriesSaves(w.id, series.id, "target", [{ period: "2026-02-01", value: 200 }]);
    expect((await db().rpc("set_series_values", { p_metric: series.id, p_kind: "target", p_saves: saves, p_removes: [], p_note: "" })).error).toBeNull();

    const metrics = await getMetrics(w.id);
    const own = async (slug: string) => (await listObservations(key, slug, { limit: 10 })).items;
    // The same core function the app uses, from the stored Metric, gives the expected number.
    const expected = (slug: string, period: string, value: number, targets?: { period: string; value: number }[]) => {
      const m = metrics.find((x) => x.slug === slug)!;
      return attainment(m, value, targetFor(m, period, targets), "ratio");
    };

    const [h] = await own(higher.slug);
    expect(h).toMatchObject({ target_min: 100, target_max: null, attainment: expected(higher.slug, "2026-01-01", 120) });
    expect(h.attainment).toBe(120);
    const [l] = await own(lower.slug);
    expect(l).toMatchObject({ target_min: null, target_max: 100, attainment: expected(lower.slug, "2026-01-01", 125) });
    expect(l.attainment).toBe(80); // over its limit: below 100 whichever the Polarity
    const [jan, feb] = await own(series.slug);
    expect(jan).toMatchObject({ target_min: 100, attainment: 150 });
    expect(feb).toMatchObject({ target_min: 200, target_max: null, attainment: expected(series.slug, "2026-02-01", 150, [{ period: "2026-02-01", value: 200 }]) });
    expect(feb.attainment).toBe(75);
    const [n] = await own(none.slug);
    expect(n).toMatchObject({ target_min: null, target_max: null, attainment: null });
  });
});
