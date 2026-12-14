// Offered Metrics in every View (spec 0100, issue #2524; GLOSSARY: Offered Metric, View): the real View draws them, several in one Widget
// included, marked "Offered by" the source; a View the Offer cannot feed still says so with one tile.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { drawsOffered, OFFERED_VIEWS } from "@ziffr/core/offered-limits";
import type { OfferedMetric } from "@ziffr/core/offered-metrics";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import type { TemplateId, Widget } from "@ziffr/core/types";
import { WidgetBody } from "./widget-body";

const om = (id: number, name: string, source: string): OfferedMetric => ({
  id, name, description: "", unit: "$", unit_position: "after", format: "number", decimals: 0, period: "month", polarity: "higher", target_min: 5, target_max: null,
  source_workspace_name: source, owner_name: null, breakdowns: {}, series: [{ period: "2026-01-01", value: 10 }, { period: "2026-02-01", value: 12 }, { period: "2026-03-01", value: 15 }],
} as OfferedMetric);
const base = sampleCanvasData("v", "1,234.5");
const data = { ...base, offered: { 901: { state: "available", metric: om(901, "ARR", "Alder"), page: true }, 902: { state: "available", metric: om(902, "ARR", "Birch"), page: true } } } as never;
const widget = (template: TemplateId, ids: number[]) => ({ id: 1, template, metric_ids: ids, settings: {}, title: "" }) as unknown as Widget;
const draw = (template: TemplateId, ids: number[]) => renderToStaticMarkup(<WidgetBody widget={widget(template, ids)} data={data} />);

describe("an Offered Metric in a View", () => {
  it("accepts the views that need only what an Offer carries, now including stacked, bump, ranked, share and pictogram", () => {
    for (const v of ["stacked", "bump", "ranked", "share", "pictogram"] as const) expect(OFFERED_VIEWS).toContain(v);
    expect(drawsOffered("forecast")).toBe(false);
    expect(drawsOffered("design")).toBe(false);
  });

  it("draws several Offered Metrics in the real number, gauge, table and pareto Views, each named by its source, with no tile list", () => {
    for (const t of ["number", "gauge", "table", "pareto", "line", "bars", "bump", "heatmap"] as const) {
      const html = draw(t, [901, 902]);
      expect(html, t).toContain("Offered by Alder, Birch");
      expect(html, t).not.toContain('aria-label="Series"');
    }
  });

  it("tells two Offered Metrics of one name apart by their source", () => {
    const html = draw("table", [901, 902]);
    expect(html).toContain("Alder");
    expect(html).toContain("Birch");
  });

  it("keeps the one-Metric views drawn by the real View with the source marked", () => {
    for (const t of ["number", "line", "stacked", "ranked", "share", "pictogram"] as const) expect(draw(t, [901]), t).toContain("Offered by Alder");
  });
});
