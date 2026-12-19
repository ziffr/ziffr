// The Metrics a breakdown widget's chooser offers (GLOSSARY: Breakdown) against the real database: only Metrics with a value
// that has breakdown rows, only what the person sees, and a hidden Metric's breakdown is neither listed nor hinted at.
import { afterEach, describe, expect, it, vi } from "vitest";
import { metricIdsWithBreakdown } from "./breakdown-pickers";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("metricIdsWithBreakdown", () => {
  it("lists only Metrics that have breakdown rows", async () => {
    const w = await workspace("Pickers"); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const withRows = (await w.metric(sara, { name: "Sales by region" })).id;
    const plain = (await w.metric(sara, { name: "Closed This Year" })).id;
    const obs = await w.value(withRows, "2027-01-01", 10);
    await w.value(plain, "2027-01-01", 5);
    const { error } = await db().from("breakdown_rows").insert([{ observation_id: obs, label: "North", value: 6, position: 0, workspace_id: w.id }, { observation_id: obs, label: "South", value: 4, position: 1, workspace_id: w.id }]);
    expect(error).toBeNull();
    expect(await metricIdsWithBreakdown(w.actor(sara))).toEqual([withRows]);
  });

  it("offers nothing when no Metric has a breakdown", async () => {
    const w = await workspace("Pickers none"); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const m = (await w.metric(sara, { name: "Plain" })).id;
    await w.value(m, "2027-01-01", 1);
    expect(await metricIdsWithBreakdown(w.actor(sara))).toEqual([]);
  });

  it("does not offer, nor reveal, the breakdown of a Metric the person cannot see", async () => {
    const w = await workspace("Pickers hidden"); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ben = await w.person("member");
    const secret = (await w.metric(sara, { name: "Secret split" })).id;
    const obs = await w.value(secret, "2027-01-01", 10);
    await db().from("breakdown_rows").insert({ observation_id: obs, label: "A", value: 10, position: 0, workspace_id: w.id });
    expect(await metricIdsWithBreakdown(w.actor(sara))).toEqual([secret]);
    expect(await metricIdsWithBreakdown(w.actor(ben, "member"))).toEqual([]);
  });
});
