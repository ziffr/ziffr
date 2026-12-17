// The import selection (spec: import by name): shape rules, the bit set a long list travels in, and what a selection makes of a file.
import { describe, expect, it } from "vitest";
import { IMPORT_SELECTION_HEADER_MAX, cleanImportSelection, decodeOrdinals, emptyIndex, encodeOrdinals, narrowRecord, parseImportSelectionHeader, planImport } from "./workspace-import-selection";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { ReportBuilder, REPORT_USES_TOTAL_MAX } from "./workspace-import-report";

const index = () => {
  const i = emptyIndex();
  i.metrics.push(
    { n: 1, label: "m1", key: "a", name: "Revenue", group: "Sales", values: 3, lastPeriod: "2026-11-01", formulaKeys: [] },
    { n: 2, label: "m2", key: "b", name: "Costs", group: null, values: 0, lastPeriod: null, formulaKeys: [] },
    { n: 3, label: "m3", key: "c", name: "Margin", group: null, values: 0, lastPeriod: null, formulaKeys: ["a", "b"] },
    { n: 4, label: "m4", key: "d", name: "All", group: null, values: 0, lastPeriod: null, formulaKeys: [] },
  );
  i.totals.set("m4", ["m1", "m2"]);
  i.dashboards.push({ n: 1, label: "d1", name: "Sales forecast", uses: ["m1"] }, { n: 2, label: "d2", name: "Overview", uses: ["m2"] });
  i.workflows.push({ n: 1, label: "w1", name: "Monthly", uses: ["m1", "m2"] });
  i.decks.push({ n: 1, label: "k1", name: "Board", uses: ["m1"], theme: "t1" });
  i.themes.push({ n: 1, label: "t1", name: "Dark" });
  i.people.push({ n: 1, label: "p1", name: "Ann", role: "member" });
  return i;
};

describe("the shape of a selection", () => {
  it("takes absent as everything and refuses what is not a list of positive whole numbers", () => {
    expect(cleanImportSelection(undefined)).toBeUndefined();
    expect(cleanImportSelection({ metrics: [1, 1, 2] })).toEqual({ metrics: [1, 2] });
    expect(cleanImportSelection({ metrics: [] })).toEqual({ metrics: [] });
    for (const bad of [[], "x", { nope: [1] }, { metrics: "1" }, { metrics: [0] }, { metrics: [-1] }, { metrics: [1.5] }, { metrics: ["1"] }, { metrics: [10 ** 9] }, { metrics: Array.from({ length: 10_001 }, (_, i) => i + 1) }]) {
      expect(() => cleanImportSelection(bad), JSON.stringify(bad).slice(0, 40)).toThrow();
    }
  });
  it("carries 6000 and 10000 numbers in a header that fits", () => {
    for (const n of [6000, 10_000]) {
      const all = Array.from({ length: n }, (_, i) => i + 1);
      const text = JSON.stringify({ metrics: encodeOrdinals(all), people: encodeOrdinals(all.slice(0, 5000)), dashboards: encodeOrdinals(all.slice(0, 2000)), decks: encodeOrdinals(all.slice(0, 2000)), workflows: encodeOrdinals(all.slice(0, 1000)) });
      expect(text.length).toBeLessThan(IMPORT_SELECTION_HEADER_MAX);
      expect(parseImportSelectionHeader(text)!.metrics).toEqual(all);
    }
  });
  it("carries a long list in a short header and refuses a header that is not one", () => {
    const all = Array.from({ length: 5000 }, (_, i) => i + 1);
    const text = JSON.stringify({ metrics: encodeOrdinals(all), decks: "" });
    expect(text.length).toBeLessThan(1200);
    expect(parseImportSelectionHeader(text)).toEqual({ metrics: all, decks: [] });
    expect(decodeOrdinals(encodeOrdinals([3, 9, 70]))).toEqual([3, 9, 70]);
    expect(parseImportSelectionHeader("")).toBeUndefined();
    for (const bad of ["x", "[]", '{"metrics":1}', '{"metrics":"a b"}', '{"foo":""}', '{"metrics":"' + "A".repeat(2000) + '"}', "x".repeat(9000)]) expect(() => parseImportSelectionHeader(bad), bad.slice(0, 20)).toThrow();
  });
});

describe("what a selection makes of a file", () => {
  it("keeps everything for no selection of a kind, and names what has to go with an unticked Metric", () => {
    const plan = planImport(index(), { metrics: [1, 3, 4] });
    expect([...plan.dropped.metric].sort()).toEqual(["m2", "m3", "m4"]);
    expect([...plan.dropped.dashboard]).toEqual(["d2"]);
    expect([...plan.dropped.workflow]).toEqual(["w1"]);
    expect(plan.dropped.deck.size).toBe(0);
    expect(plan.leftOut.find((l) => l.name === "Margin")).toMatchObject({ byYou: false });
    expect(plan.leftOut.find((l) => l.name === "Costs")).toMatchObject({ byYou: true });
    expect(plan.leftOut.find((l) => l.name === "Overview")!.why).toContain("Costs");
    expect(plan.chosen).toMatchObject({ metrics: 1, dashboards: 1, decks: 1, workflows: 0 });
  });
  it("an empty list takes none of that kind, and a number past the end names nothing", () => {
    expect(planImport(index(), { dashboards: [] }).chosen.dashboards).toBe(0);
    expect(planImport(index(), { dashboards: [1, 99] }).chosen.dashboards).toBe(1);
  });
  it("leaves out the records of what is out, and the references to it", () => {
    const plan = planImport(index(), { metrics: [1], people: [], themes: [] });
    const v = { kind: "value", metric: "m2", period: "2026-01-01", value: 1 } as WorkspaceExportRecord;
    expect(narrowRecord(v, plan)).toBeNull();
    expect(narrowRecord({ ...v, metric: "m1" } as WorkspaceExportRecord, plan)).not.toBeNull();
    expect(narrowRecord({ kind: "share", of: { kind: "metric", id: "m1" }, with: { kind: "person", id: "p1" } } as WorkspaceExportRecord, plan)).toBeNull();
    const m = narrowRecord({ kind: "metric", id: "m1", owner: "p1", submitters: ["p1"] } as WorkspaceExportRecord, plan) as { owner?: string; submitters?: string[] };
    expect(m.owner).toBeUndefined();
    expect(m.submitters).toEqual([]);
    const d = narrowRecord({ kind: "deck", id: "k1", theme: "t1" } as WorkspaceExportRecord, plan) as { theme?: string };
    expect(d).not.toBeNull();
    expect("theme" in d).toBe(false);
    expect(narrowRecord({ kind: "contact", id: "c1", name: "X", submits: ["m1", "m2"] } as WorkspaceExportRecord, plan)).toMatchObject({ submits: ["m1"] });
  });
});

describe("a report of a file with huge Metric lists", () => {
  const metric = (i: number) => ({ kind: "metric", id: `m${i}`, key: `k${i}`, metric: { name: `M${i}` } }) as unknown as WorkspaceExportRecord;
  const dashboard = (i: number, uses: string[]) => ({ kind: "dashboard", id: `d${i}`, dashboard: { name: `D${i}` }, slots: [uses] }) as unknown as WorkspaceExportRecord;
  it("keeps no list past the caps, marks the kinds as whole, and ignores a Metric selection then", () => {
    const b = new ReportBuilder();
    for (let i = 0; i < 3000; i++) b.add(metric(i));
    const labels = Array.from({ length: 3000 }, (_, i) => `m${i}`);
    // 3000 Metrics per dashboard is over the per-item cap: none of it is kept.
    b.add(dashboard(1, labels));
    expect(b.index.dashboards[0]!.uses).toEqual([]);
    expect(b.contents().listed).toMatchObject({ dashboards: false, metrics: false, decks: true });
    // A selection that unticks Metric 1 does not leave anything out: the file comes in whole.
    expect(planImport(b.index, { metrics: [2, 3] }).leftOut).toEqual([]);
    // Many small lists stop at the overall cap.
    const c = new ReportBuilder();
    for (let i = 0; i < 1500; i++) c.add(metric(i));
    for (let i = 0; i < 400; i++) c.add(dashboard(i, labels.slice(0, 900)));
    const kept = c.index.dashboards.reduce((n, d) => n + d.uses.length, 0);
    expect(kept).toBeLessThanOrEqual(REPORT_USES_TOTAL_MAX);
    expect(c.contents().listed.dashboards).toBe(false);
  });
});
