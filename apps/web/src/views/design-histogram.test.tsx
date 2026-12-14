// The histogram mark drawn (GLOSSARY: Histogram): every bar, count and word comes from the core's model for the same Metric;
// the latest value has a marker and words, the usual range a bracket, an empty bin an empty slot, and too few values is said in words.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BUILT_IN_DESIGNS } from "@ziffr/core/built-in-designs";
import { histogramModel } from "@ziffr/core/histogram-figures";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import { TEMPLATES } from "@ziffr/core/widget-templates";
import type { CanvasData, Metric } from "@ziffr/core/types";
import { DesignView } from "./design-view";

const data: CanvasData = { ...sampleCanvasData("v", "1.234,5"), today: "2026-06-20" };
const revenue = data.metrics.find((m) => m.name === "Revenue")!;
const draw = (m: Metric, d: CanvasData = data) =>
  renderToStaticMarkup(<DesignView design={BUILT_IN_DESIGNS.histogram} widget={{ metric_ids: [m.id], settings: {} }} metrics={[m]} data={d} />);
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const withValues = (values: number[]): CanvasData => ({ ...data, series: { ...data.series, [revenue.slug]: values.map((value, i) => ({ period: `2026-${String(i + 1).padStart(2, "0")}-01`, value })) } });

describe("histogram", () => {
  it("is a Widget Template for one Metric, listing what it needs in its blurb", () => {
    expect(TEMPLATES.histogram).toMatchObject({ id: "histogram", label: "What is usual?", kind: "metric", size: { w: 6, h: 7 } });
    expect(TEMPLATES.histogram.blurb).toContain("at least 8 periods");
    expect(TEMPLATES.histogram.slots).toEqual([{ label: "Metric with at least 8 periods of values", multiple: false }]);
  });

  it("draws one bar or empty slot per bin with its count written, from the core's model", () => {
    const html = draw(revenue);
    const model = histogramModel({ name: revenue.name, by: "month", unit: revenue, points: data.series[revenue.slug], write: String });
    if (!model.ok) throw new Error(model.reason);
    expect(html.match(/<rect /g)?.length).toBe(model.bins.length);
    for (const b of model.bins.filter((x) => x.count > 0)) expect(html).toContain(`>${b.count}</text>`);
    expect(html).toContain('role="img"');
    expect(html).toMatch(/aria-label="Revenue: 24 values in \d+ equal bins/);
  });

  it("marks the latest value with a marker and its words, and brackets the usual range in words", () => {
    const html = draw(revenue);
    expect(html).toMatch(/<polygon /);
    expect(words(html)).toMatch(/latest: [\d.,]+ €/);
    expect(words(html)).toMatch(/usual [\d.,]+ € to [\d.,]+ €/);
    expect(words(html)).toContain("equal bins");
  });

  it("draws an empty bin as a dashed empty slot with a 0, so the shape is true", () => {
    const html = draw(revenue, withValues([0, 0, 0, 0, 0, 1, 1, 100, 100, 100, 100, 100]));
    expect(html).toContain("stroke-dasharray");
    expect(html).toContain(">0</text>");
  });

  it("says in words why there is no chart with fewer than 8 values, and lists what it needs", () => {
    const html = draw(revenue, withValues([1, 2, 3, 4, 5]));
    expect(html).not.toContain("<svg");
    expect(words(html)).toContain("Needs at least 8 periods of values; Revenue has 5.");
    expect(words(html)).toContain("What it needs: at least 8 months of values; all values are one Metric");
  });

  it("lists every bin in words behind a tap target of 44 px, so nothing is only on hover", () => {
    const html = draw(revenue);
    expect(html).toContain("<details");
    expect(html).toContain("min-h-11");
    expect(words(html)).toContain("Every range in words");
    expect(html).not.toContain("onMouse");
  });

  it("uses Theme tokens only, never a fixed colour", () => {
    expect(draw(revenue)).not.toMatch(/#[0-9a-fA-F]{3,6}\b|rgb\(/);
  });
});
