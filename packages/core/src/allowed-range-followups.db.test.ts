// Follow-ups of the Allowed range review (#2594; GLOSSARY: Allowed range, Target Series, Total, View Link): a Target saved while
// the range narrows, and a Metric with a range made into a Total.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Refused } from "./actor";
import { setAllowedRange } from "./allowed-range-set";
import { assertTargetSeriesInside } from "./allowed-range-check";
import { db } from "./db";
import { sealedSeriesSaves } from "./metrics";
import { restoreTotal } from "./total-changes";
import { workspace } from "./test/db-fixtures";

// The first range check (before the write) lets the narrowing through; the one after the write is the real one. This stands
// for a Target saved between the check and the write.
const state = vi.hoisted(() => ({ skipFirst: false }));
vi.mock("./allowed-range-check", async (original) => {
  const real = await original<typeof import("./allowed-range-check")>();
  return { ...real, assertRangeFitsTargets: async (...args: Parameters<typeof real.assertRangeFitsTargets>) => {
    if (state.skipFirst) { state.skipFirst = false; return; }
    return real.assertRangeFitsTargets(...args);
  } };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { state.skipFirst = false; for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const m = await w.metric(sara, { name: "Satisfaction", period: "month" });
  const targets = async () => (await db().from("series_values").select("period_start").eq("metric_id", m.id).eq("kind", "target")).data!;
  const range = async () => (await db().from("metrics").select("allowed_min, allowed_max, allowed_min_sealed, allowed_max_sealed").eq("id", m.id).single()).data!;
  return { w, sara, m, targets, range };
}

describe("a Target saved while the allowed range narrows", () => {
  it("is refused by the database when the range changed after the core read it", async () => {
    const { w, sara, m, targets } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 0, max: 100 });
    const stamp = await assertTargetSeriesInside(w.id, m.id, "target", [80]);
    await setAllowedRange(w.actor(sara), m.id, { min: 0, max: 50 });
    const saves = await sealedSeriesSaves(w.id, m.id, "target", [{ period: "2026-01-01", value: 80 }]);
    const { error } = await db().rpc("set_series_values", { p_metric: m.id, p_kind: "target", p_saves: saves, p_removes: [], p_note: "", p_range: stamp });
    expect(error?.code).toBe("ZF481");
    expect(await targets()).toHaveLength(0);
    const fresh = await assertTargetSeriesInside(w.id, m.id, "target", [40]);
    const ok = await db().rpc("set_series_values", { p_metric: m.id, p_kind: "target", p_saves: await sealedSeriesSaves(w.id, m.id, "target", [{ period: "2026-01-01", value: 40 }]), p_removes: [], p_note: "", p_range: fresh });
    expect(ok.error).toBeNull();
    expect(await targets()).toHaveLength(1);
  });

  it("brings the old range back when a Target landed between the check and the narrowing", async () => {
    const { w, sara, m, range } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 0, max: 100 });
    const saves = await sealedSeriesSaves(w.id, m.id, "target", [{ period: "2026-01-01", value: 80 }]);
    expect((await db().rpc("set_series_values", { p_metric: m.id, p_kind: "target", p_saves: saves, p_removes: [], p_note: "" })).error).toBeNull();
    state.skipFirst = true;
    await expect(setAllowedRange(w.actor(sara), m.id, { min: 0, max: 50 })).rejects.toBeInstanceOf(Refused);
    const after = await range();
    const read = (await import("./allowed-range-check")).readAllowedRange;
    expect(await read(w.id, m.id)).toEqual({ min: 0, max: 100 });
    expect([after.allowed_min, after.allowed_min_sealed].filter((v) => v !== null)).toHaveLength(1);
  });
});

describe("a Metric that has a range, made into a Total", () => {
  it("loses the range, so the database rule holds and nobody sees a generic error", async () => {
    const { w, sara, m, range } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 0, max: 100 });
    await restoreTotal(w.actor(sara), m.id, "own", []);
    expect(await range()).toEqual({ allowed_min: null, allowed_max: null, allowed_min_sealed: null, allowed_max_sealed: null });
  });
});
