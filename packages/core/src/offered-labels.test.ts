// The names an offered Widget gives its series and its title (issue #2427): the source when the names alike, the Metric otherwise, nothing for a Guest.
import { describe, expect, it } from "vitest";
import { offeredTitle, SERIES_COLOURS, seriesLabels, servedOf } from "./offered-labels";
import { overlayData } from "./offered-overlay";
import { sampleCanvasData } from "./sample-data";
import type { OfferedMetric } from "./offered-metrics";

const om = (id: number, name: string, source: string, values: number[] = [1, 2, 3]): OfferedMetric => ({
  id, name, description: "", unit: "$", unit_position: "after", format: "number", decimals: 0, period: "month", polarity: "higher", target_min: null, target_max: null,
  source_workspace_name: source, owner_name: null, breakdowns: {}, series: values.map((value, i) => ({ period: `2026-0${i + 1}-01`, value })),
} as OfferedMetric);

describe("series labels", () => {
  it("labels by source when the same name comes from different sources, with the Metric in the tooltip", () => {
    const l = seriesLabels([om(1, "ARR", "Birch"), om(2, "ARR", "Alder")]);
    expect(l.map((x) => x.label)).toEqual(["Birch", "Alder"]);
    expect(l.map((x) => x.detail)).toEqual(["ARR", "ARR"]);
  });
  it("labels by Metric name when the names differ, with the source in the tooltip", () => {
    const l = seriesLabels([om(1, "ARR", "Birch"), om(2, "NRR", "Birch")]);
    expect(l.map((x) => x.label)).toEqual(["ARR", "NRR"]);
    expect(l[0].detail).toBe("Offered by Birch");
  });
  it("keeps a source's colour whatever order the Widget lists them in, and repeats colours dashed from the sixth source", () => {
    const names = ["F", "E", "D", "C", "B", "A"];
    const a = seriesLabels(names.map((s, i) => om(i + 1, "ARR", s)));
    const b = seriesLabels([...names].reverse().map((s, i) => om(i + 1, "ARR", s)));
    const colourOf = (ls: ReturnType<typeof seriesLabels>) => Object.fromEntries(ls.map((x) => [x.source, x.colour]));
    expect(colourOf(a)).toEqual(colourOf(b));
    expect(a.filter((x) => x.dashed)).toHaveLength(1);
    expect(Math.max(...a.map((x) => x.colour))).toBe(SERIES_COLOURS - 1);
  });
  it("numbers two series that would read alike", () => {
    expect(seriesLabels([om(1, "ARR", "Birch"), om(2, "ARR", "Birch")]).map((x) => x.label)).toEqual(["ARR", "ARR 2"]);
  });
});

describe("title", () => {
  it("is the name for one, the shared name with the Workspaces for several of one name, else N Metrics, empty for none", () => {
    expect(offeredTitle([om(1, "ARR", "Birch")])).toBe("ARR");
    expect(offeredTitle([om(1, "ARR", "Birch"), om(2, "ARR", "Alder"), om(3, "ARR", "Cedar")])).toBe("ARR, from 3 Workspaces");
    expect(offeredTitle([om(1, "ARR", "Birch"), om(2, "NRR", "Birch")])).toBe("2 Metrics");
    expect(offeredTitle([])).toBe("");
  });
});

describe("served series only", () => {
  const withTiles = (offered: unknown) => ({ ...sampleCanvasData("v", "1,234.5"), offered }) as never;
  it("leaves out a series that is not served, so nothing of it is named", () => {
    const tiles = { 7: { state: "available", metric: om(7, "ARR", "Birch") }, 8: { state: "not_available" }, 9: { state: "no_longer_available" } };
    expect(servedOf([7, 8, 9], tiles as never).map((o) => o.id)).toEqual([7]);
    const o = overlayData(withTiles(tiles), [7, 8, 9]);
    expect(o.labels).toHaveLength(1);
    expect(o.unavailable).toBe(2);
  });
  it("shows a Guest nothing: no label, no title", () => {
    const tiles = { 7: { state: "not_available" }, 8: { state: "not_available" } };
    expect(overlayData(withTiles(tiles), [7, 8]).labels).toEqual([]);
    expect(offeredTitle(servedOf([7, 8], tiles as never))).toBe("");
  });
  it("names the shown Metrics by their labels when there are several", () => {
    const tiles = { 1: { state: "available", metric: om(1, "ARR", "Birch") }, 2: { state: "available", metric: om(2, "ARR", "Alder") } };
    expect(overlayData(withTiles(tiles), [1, 2]).shown.map((m) => m.name)).toEqual(["Birch", "Alder"]);
  });
});
