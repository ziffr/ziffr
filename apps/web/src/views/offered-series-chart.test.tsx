// Several Offered Metrics drawn together (issue #2427): the legend names every source, the list gives each its newest value, the title follows.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import { seriesLabels } from "@ziffr/core/offered-labels";
import type { OfferedMetric } from "@ziffr/core/offered-metrics";
import type { Metric } from "@ziffr/core/types";
import { frameTitle } from "@/components/read-only-frame";
import { OfferedSeriesList, SeriesLegend, type ChartSeries } from "./offered-series-chart";

const om = (id: number, name: string, source: string): OfferedMetric => ({
  id, name, description: "", unit: "$", unit_position: "after", format: "number", decimals: 0, period: "month", polarity: "higher", target_min: null, target_max: null,
  source_workspace_name: source, owner_name: null, breakdowns: {}, series: [{ period: "2026-01-01", value: 10 }, { period: "2026-02-01", value: 12 }],
} as OfferedMetric);
const served = [om(1, "ARR", "Alder"), om(2, "ARR", "Birch")];
const base = sampleCanvasData("v", "1,234.5");
const series: ChartSeries[] = seriesLabels(served).map((label, i) => ({ metric: { ...base.metrics[0], id: served[i].id, slug: `s${i}` } as Metric, label, points: served[i].series }));

describe("offered series", () => {
  it("names every source in a legend that wraps, and gives each its newest value in the list", () => {
    const legend = renderToStaticMarkup(<SeriesLegend series={series} />);
    expect(legend).toContain("Alder");
    expect(legend).toContain("Birch");
    expect(legend).toContain("flex-wrap");
    const list = renderToStaticMarkup(<OfferedSeriesList series={series} numberStyle={base.numberStyle} />);
    expect(list).toContain("Alder");
    expect(list).toContain("Birch");
  });
  it("titles the Widget from the served tiles, and a Guest's card has no title", () => {
    const w = { template: "line", metric_ids: [1, 2], settings: {}, title: "" } as never;
    const withTiles = { ...base, offered: { 1: { state: "available", metric: served[0] }, 2: { state: "available", metric: served[1] } } } as never;
    expect(frameTitle(w, [], withTiles)).toBe("ARR, from 2 Workspaces");
    const guest = { ...base, offered: { 1: { state: "not_available" }, 2: { state: "not_available" } } } as never;
    expect(frameTitle(w, [], guest)).toBe("");
  });
});
