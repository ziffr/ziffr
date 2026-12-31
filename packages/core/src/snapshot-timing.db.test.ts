// When automatic and Closing Snapshots are due (spec 0139; GLOSSARY: Closing Snapshot, Lock, Workflow), against the database:
// Metrics without a Workflow, Derived Metrics and waits longer than the period.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { createDashboard, placeWidget } from "./dashboards";
import { setAutoSnapshots, takeDueSnapshots, type AutoSnapshotEffects } from "./auto-snapshots";
import { createDerivedMetric } from "./derived-metrics";
import { deleteSnapshot, listSnapshots, takeSnapshot } from "./snapshots";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const quiet: AutoSnapshotEffects = { notify: async () => {} };

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const owner = w.actor(sara);
  const metric = async (name: string, over: Record<string, unknown> = {}) => w.metric(sara, { name, ...over });
  const dashboard = async (ids: number[], every: "week" | "month", waitDays: number) => {
    const dash = await createDashboard(owner, "Board");
    for (const id of ids) await placeWidget(owner, dash, { type: "metric", id }, undefined, { confirmReveal: true });
    await setAutoSnapshots(owner, dash, { every, waitDays });
    return dash;
  };
  const starts = async (dash: number) => (await listSnapshots(owner, dash)).map((s) => s.start).sort();
  const workflow = async () => {
    const { data, error } = await db().from("workflows").insert({ workspace_id: w.id, name: "Check", owner_id: sara, config: { steps: [] } }).select("id").single();
    if (error) throw error;
    return data.id as number;
  };
  return { w, owner, metric, dashboard, starts, workflow };
}

describe("a period with all values in", () => {
  it("is closed early for Metrics without a Workflow, once every period inside it has a value", async () => {
    const { w, metric, dashboard, starts } = await setup();
    const rev = await metric("Revenue"); const weekly = await metric("Visits", { period: "week" });
    const dash = await dashboard([rev.id, weekly.id], "month", 20);
    await w.value(rev.id, "2026-10-01", 100);
    for (const p of ["2026-10-05", "2026-10-12"]) await w.value(weekly.id, p, 1);
    // One week inside October has no value yet.
    await takeDueSnapshots(w.id, "2026-11-02", quiet);
    expect(await starts(dash)).toEqual(["2026-09-01"]);
    await w.value(weekly.id, "2026-10-19", 1);
    await takeDueSnapshots(w.id, "2026-11-03", quiet);
    expect(await starts(dash)).toEqual(["2026-09-01", "2026-10-01"]);
  });

  it("waits for a Lock where a Metric has a Workflow, and for approval of a value without one", async () => {
    const { w, metric, dashboard, starts, workflow } = await setup();
    const flowed = await metric("Costs", { workflow_id: await workflow() });
    const held = await metric("Leads");
    const dash = await dashboard([flowed.id, held.id], "month", 20);
    await w.value(flowed.id, "2026-10-01", 1); await w.value(held.id, "2026-10-01", 1);
    expect((await db().from("period_states").insert({ metric_id: held.id, period_start: "2026-10-01", state: "approval", workspace_id: w.id })).error).toBeNull();
    await takeDueSnapshots(w.id, "2026-11-02", quiet);
    expect(await starts(dash)).toEqual(["2026-09-01"]);
    await w.lock(flowed.id, "2026-10-01");
    await takeDueSnapshots(w.id, "2026-11-02", quiet);
    expect(await starts(dash)).toEqual(["2026-09-01"]);
    await db().from("period_states").delete().eq("metric_id", held.id);
    await takeDueSnapshots(w.id, "2026-11-02", quiet);
    expect(await starts(dash)).toEqual(["2026-09-01", "2026-10-01"]);
  });

  it("is judged for a Derived Metric by its inputs, on the dashboard or not; an Archived Metric never blocks", async () => {
    const { w, owner, metric, dashboard, starts } = await setup();
    const rev = await metric("Revenue"); const orders = await metric("Orders"); const old = await metric("Old");
    const avg = await createDerivedMetric(owner, { name: "Average", formula: `{${rev.slug}} / {${orders.slug}}` });
    const dash = await dashboard([avg.id, old.id], "month", 20);
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", old.id);
    await w.value(rev.id, "2026-10-01", 100);
    await takeDueSnapshots(w.id, "2026-11-02", quiet);
    expect(await starts(dash)).toEqual(["2026-09-01"]);
    await w.value(orders.id, "2026-10-01", 4);
    await takeDueSnapshots(w.id, "2026-11-02", quiet);
    expect(await starts(dash)).toEqual(["2026-09-01", "2026-10-01"]);
  });

  it("makes a hand-taken Snapshot the Closing one", async () => {
    const { w, owner, metric, dashboard } = await setup();
    const rev = await metric("Revenue"); const orders = await metric("Orders");
    const avg = await createDerivedMetric(owner, { name: "Average", formula: `{${rev.slug}} / {${orders.slug}}` });
    const dash = await dashboard([avg.id], "month", 20);
    await w.value(rev.id, "2026-10-01", 100); await w.value(orders.id, "2026-10-01", 4);
    const id = await takeSnapshot(owner, dash, { kind: "month", start: "2026-10-01" }, { today: "2026-11-02" });
    expect((await db().from("dashboard_snapshots").select("interim").eq("id", id).single()).data).toEqual({ interim: false });
  });
});

describe("a wait longer than the period", () => {
  it("takes the latest week whose wait has passed, once, without backfilling", async () => {
    const { w, owner, metric, dashboard, starts, workflow } = await setup();
    const rev = await metric("Revenue", { period: "week", workflow_id: await workflow() });
    const dash = await dashboard([rev.id], "week", 10);
    // Monday 2 November 2026: the week of 19 October ended 8 days before, the one of 12 October 15 days.
    expect(await takeDueSnapshots(w.id, "2026-11-02", quiet)).toEqual({ taken: 1, failed: 0 });
    expect(await starts(dash)).toEqual(["2026-10-12"]);
    expect(await takeDueSnapshots(w.id, "2026-11-03", quiet)).toEqual({ taken: 0, failed: 0 });
    await deleteSnapshot(owner, (await listSnapshots(owner, dash))[0].id);
    expect(await takeDueSnapshots(w.id, "2026-11-03", quiet)).toEqual({ taken: 0, failed: 0 });
    // The newest week, all in, goes early beside the latest due one (19 October, due 4 November).
    await w.lock(rev.id, "2026-10-26");
    expect(await takeDueSnapshots(w.id, "2026-11-04", quiet)).toEqual({ taken: 2, failed: 0 });
    expect(await starts(dash)).toEqual(["2026-10-19", "2026-10-26"]);
  });
});
