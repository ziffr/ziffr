// What travels of an Allowed range with a copy of a Metric (spec 0107): both ends when there is a range, nothing otherwise, and
// the file formats refuse what is not a sound range. Pure; no database.
import { describe, expect, it } from "vitest";
import { carriedRange } from "./allowed-range-carry";
import { overlayMetric } from "./offered-overlay";
import type { OfferedMetric } from "./offered-metrics";
import { readWorkspaceExportAll, writeWorkspaceExportAll } from "./workspace-export-file";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";

describe("carriedRange", () => {
  it("carries both ends when the Metric has a range, even one end", () => {
    expect(carriedRange({ allowed_min: 0, allowed_max: 100 })).toEqual({ allowed_min: 0, allowed_max: 100 });
    expect(carriedRange({ allowed_min: 0, allowed_max: null })).toEqual({ allowed_min: 0, allowed_max: null });
  });
  it("carries nothing without a range, for a Derived Metric or a Total, or for nobody", () => {
    expect(carriedRange({})).toEqual({});
    expect(carriedRange({ allowed_min: null, allowed_max: null })).toEqual({});
    expect(carriedRange({ allowed_min: 0, allowed_max: 1, formula: "{a}" })).toEqual({});
    expect(carriedRange({ allowed_min: 0, allowed_max: 1, total: { targets: "own", open: false } })).toEqual({});
    expect(carriedRange(null)).toEqual({});
  });
});

describe("the overlay of an Offered Metric", () => {
  const base: OfferedMetric = { id: 1, name: "A", description: "", unit: "", unit_position: "after", format: "number", decimals: 0, period: "month", polarity: "higher", target_min: null, target_max: null, source_workspace_name: "S", owner_name: null, series: [], breakdowns: {} };
  it("has the range only when the source Metric has one", () => {
    expect(overlayMetric({ ...base, allowed_min: 1, allowed_max: 5 })).toMatchObject({ allowed_min: 1, allowed_max: 5 });
    expect(Object.keys(overlayMetric(base))).not.toContain("allowed_min");
  });
});

describe("a Workspace Export file with a range", () => {
  const header: WorkspaceExportRecord = { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Acme" } };
  const doc = { format: "ziffr.metric/1", name: "Orders", period: "month", aggregation: "sum", polarity: "higher" } as const;
  const records = (extra: Record<string, unknown>) => [header, { kind: "metric", id: "m1", key: "orders", metric: doc, ...extra } as WorkspaceExportRecord];
  // The writer holds a file to the same checks as the reader, so a refused range fails at the write.
  const problems = async (extra: Record<string, unknown>) => {
    try { await readWorkspaceExportAll(await writeWorkspaceExportAll(records(extra))); return []; } catch (e) { return (e as { problems?: unknown[] }).problems ?? [String(e)]; }
  };
  it("reads a sound range and a file without one", async () => {
    expect(await problems({ allowedMin: 0, allowedMax: 100 })).toEqual([]);
    expect(await problems({ allowedMax: 5 })).toEqual([]);
    expect(await problems({})).toEqual([]);
  });
  it("refuses a lowest above the highest, a number that is not finite or too big, and a range on a Derived Metric", async () => {
    expect((await problems({ allowedMin: 5, allowedMax: 1 })).length).toBeGreaterThan(0);
    expect((await problems({ allowedMin: 1e16 })).length).toBeGreaterThan(0);
    expect((await problems({ allowedMin: "1" })).length).toBeGreaterThan(0);
    expect((await problems({ allowedMin: null })).length).toBeGreaterThan(0);
    await expect(writeWorkspaceExportAll([header, { kind: "metric", id: "m1", key: "a", metric: doc }, { kind: "metric", id: "m2", key: "b", metric: { ...doc, name: "B", aggregation: "last", formula: "{a}" }, allowedMin: 0 } as WorkspaceExportRecord])).rejects.toThrow(/Derived Metric/);
  });
});
