// The control chart mark drawn (GLOSSARY: Control chart): the picture and the words come from the core's figures for the same Metric, a value outside
// the usual range has a ring and a triangle with its words (never colour alone), too few values say why and list what the chart needs.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BUILT_IN_DESIGNS } from "@ziffr/core/built-in-designs";
import { CONTROL_RESTRICTIONS } from "@ziffr/core/methods/control-chart";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import { TEMPLATES } from "@ziffr/core/widget-templates";
import type { CanvasData } from "@ziffr/core/types";
import { DesignView } from "./design-view";

const data: CanvasData = { ...sampleCanvasData("v", "1.234,5"), today: "2026-06-20" };
const revenue = data.metrics.find((m) => m.name === "Revenue")!;
const draw = (d: CanvasData) => renderToStaticMarkup(<DesignView design={BUILT_IN_DESIGNS.control} widget={{ metric_ids: [revenue.id], settings: {} }} metrics={[revenue]} data={d} />);
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("control chart", () => {
  it("is a Widget Template for one Metric and lists what it needs on its setup", () => {
    expect(TEMPLATES.control).toMatchObject({ id: "control", label: "Is it unusual?", kind: "analysis" });
    expect(TEMPLATES.control.slots).toEqual([{ label: "Metric with at least 8 periods of values", multiple: false }]);
    expect(TEMPLATES.control.blurb).toContain("at least 8");
  });

  it("draws every value outside the usual range with a ring, a triangle and words, and the range in words", () => {
    const spiked = { ...data, series: { ...data.series, [revenue.slug]: data.series[revenue.slug].map((p, i) => (i === 20 ? { ...p, value: p.value * 2 } : p)) } };
    const html = draw(spiked);
    expect(html).toContain('role="img"');
    expect(html).toMatch(/aria-label="Control chart of Revenue by month/);
    expect(html).toContain('data-outside="above"');
    expect(words(html)).toMatch(/Usual range [\d.,]+ € to [\d.,]+ €, median/);
    expect(words(html)).toMatch(/Mar 26: [\d.,]+ €/);
    expect(words(html)).toContain("Values before Mar 26 are not marked");
  });

  it("says why it draws nothing with too few values, and lists what the chart needs", () => {
    const html = draw({ ...data, series: { ...data.series, [revenue.slug]: data.series[revenue.slug].slice(-5) } });
    expect(html).not.toContain("<svg");
    expect(words(html)).toContain("5 of 8 needed");
    expect(words(html)).toContain(CONTROL_RESTRICTIONS[1].replace(/\.$/, "").replace(/^A/, "a"));
  });
});
