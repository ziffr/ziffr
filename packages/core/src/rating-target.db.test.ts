// A Rating's Target Step against the database (GLOSSARY: Rating, Scale, Step, Target Range; spec 0122, Targets for Ratings): set, clear, refuse what is no Step
// (Not applicable included), no target series, and a Snapshot or frozen View Link keeping the Step it was made with.
import { afterEach, describe, expect, it } from "vitest";
import { createDashboard, placeWidget } from "./dashboards";
import { createMetric, saveSeriesRows, updateMetricDetails } from "./metrics";
import { openSnapshot, takeSnapshot } from "./snapshots";
import { db } from "./db";
import { listVersions, restoreVersion, saveNamedVersion } from "./version-history";
import { workspace } from "./test/db-fixtures";
import { createViewLink, openViewLink } from "./view-links";
import { getCanvasData } from "./access";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const owner = w.actor(sara);
  const rating = await createMetric(owner, { name: "Mood", kind: "rating", scalePreset: "1-5" } as never, effects);
  // Read the way a screen does (the columns are sealed at rest).
  const columns = async () => {
    const m = (await getCanvasData(w.id, sara)).metrics.find((x) => x.id === rating.id)!;
    return { target_min: m.target_min as number | null, target_max: m.target_max as number | null };
  };
  return { w, owner, rating, columns };
}

describe("a Rating's target Step", () => {
  it("is set, changed and cleared as the Step number, in the bound its Polarity fits", async () => {
    const t = await setup();
    await updateMetricDetails(t.owner, t.rating.id, { targetMin: 4, targetMax: null });
    expect(await t.columns()).toEqual({ target_min: 4, target_max: null });
    await updateMetricDetails(t.owner, t.rating.id, { targetMin: 3 });
    expect(await t.columns()).toEqual({ target_min: 3, target_max: null });
    await updateMetricDetails(t.owner, t.rating.id, { targetMin: null });
    expect(await t.columns()).toEqual({ target_min: null, target_max: null });
  });

  it("is refused when it is Not applicable, no Step, in the wrong bound or for a range Polarity", async () => {
    const t = await setup();
    await expect(updateMetricDetails(t.owner, t.rating.id, { targetMin: -1 })).rejects.toThrow();
    await expect(updateMetricDetails(t.owner, t.rating.id, { targetMin: 2.5 })).rejects.toThrow();
    await expect(updateMetricDetails(t.owner, t.rating.id, { targetMin: 99 })).rejects.toThrow();
    await expect(updateMetricDetails(t.owner, t.rating.id, { targetMax: 3 })).rejects.toThrow(); // higher is better: targetMin only
    await expect(updateMetricDetails(t.owner, t.rating.id, { polarity: "target", targetMin: 3 })).rejects.toThrow();
    expect(await t.columns()).toEqual({ target_min: null, target_max: null });
  });

  it("follows a change of Polarity only when the Step moves to the bound that fits", async () => {
    const t = await setup();
    await updateMetricDetails(t.owner, t.rating.id, { targetMin: 4 });
    await expect(updateMetricDetails(t.owner, t.rating.id, { polarity: "lower" })).rejects.toThrow();
    await updateMetricDetails(t.owner, t.rating.id, { polarity: "lower", targetMin: null, targetMax: 2 });
    expect(await t.columns()).toEqual({ target_min: null, target_max: 2 });
  });

  it("is refused at create when it is no Step, and a Rating has no target series", async () => {
    const t = await setup();
    await expect(createMetric(t.owner, { name: "Bad", kind: "rating", scalePreset: "1-5", targetMin: 9 } as never, effects)).rejects.toThrow();
    const ok = await createMetric(t.owner, { name: "Good", kind: "rating", scalePreset: "1-5", targetMin: 4 } as never, effects);
    expect(ok.id).toBeGreaterThan(0);
    await expect(saveSeriesRows(t.owner, t.rating.id, "target", [{ period: "2026-10-01", value: 4 }], "")).rejects.toThrow(/one target/);
  });

  it("stays in a Snapshot and a frozen View Link as it was when they were made, whatever changes later", async () => {
    const t = await setup();
    await updateMetricDetails(t.owner, t.rating.id, { targetMin: 4 });
    const dash = await createDashboard(t.owner, "Mood board");
    await placeWidget(t.owner, dash, { type: "spec", template: "goal" as never, metricIds: [t.rating.id] });
    const snap = await takeSnapshot(t.owner, dash, { kind: "month", start: "2026-10-01" }, { today: "2026-12-10" });
    const token = await createViewLink(t.owner, "dashboard", dash, { label: "Frozen", expires: inDays(10), frozen: true });
    await updateMetricDetails(t.owner, t.rating.id, { targetMin: 2 });
    const frozen = (await openSnapshot(t.owner, snap)).data.metrics.find((m) => m.id === t.rating.id);
    expect(frozen).toMatchObject({ target_min: 4, target_max: null });
    const link = (await openViewLink(token))?.data.metrics.find((m) => m.id === t.rating.id);
    expect(link).toMatchObject({ target_min: 4, target_max: null });
    expect(await t.columns()).toEqual({ target_min: 2, target_max: null });
  });
});

describe("restoring a Version of a Rating", () => {
  it("refuses an old Polarity that today's Target Step does not fit, whether targets are sealed or not", async () => {
    const t = await setup();
    await updateMetricDetails(t.owner, t.rating.id, { targetMin: 4 });
    await saveNamedVersion(t.owner, "metric", t.rating.id, "Higher");
    const { versions } = await listVersions(t.owner, "metric", t.rating.id);
    const version = versions.find((v) => v.name === "Higher")!.id;
    // An old Version that carries the other Polarity and no target ends: the check must see today's (opened) target, not the sealed column.
    const { data } = await db().from("versions").select("snapshot").eq("id", version).single();
    const snap: Record<string, unknown> = { ...(data!.snapshot as Record<string, unknown>), polarity: "lower" };
    for (const k of ["target_min", "target_max", "target_min_sealed", "target_max_sealed"]) delete snap[k];
    await db().from("versions").update({ snapshot: snap }).eq("id", version);
    await expect(restoreVersion(t.owner, version)).rejects.toThrow(/cannot be restored/);
    expect(await t.columns()).toEqual({ target_min: 4, target_max: null });
  });
});
