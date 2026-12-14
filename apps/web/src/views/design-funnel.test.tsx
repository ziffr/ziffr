// The funnel mark drawn (GLOSSARY: Funnel): steps in the order of the widget's list, drops written, a step the viewer may not see
// left out without name or value, mismatched units refused in words.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BUILT_IN_DESIGNS } from "@ziffr/core/built-in-designs";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import { TEMPLATES } from "@ziffr/core/widget-templates";
import type { CanvasData, Metric } from "@ziffr/core/types";
import { DesignView } from "./design-view";

const base: CanvasData = { ...sampleCanvasData("v", "1,234.5"), today: "2026-06-20" };
const names = ["Visits", "Signups", "Trials"];
const metrics = names.map((name, i): Metric => ({ ...base.metrics[0], id: -50 - i, slug: `f-${i}`, name, unit: "people", unit_position: "after", decimals: 0, period: "month", formula: null }));
const values = [1000, 640, 410];
const series = Object.fromEntries(metrics.map((m, i) => [m.slug, [{ period: "2026-06-01", value: values[i] }]]));
const draw = (ms: Metric[], ids = metrics.map((m) => m.id)) => renderToStaticMarkup(<DesignView design={BUILT_IN_DESIGNS.funnel} widget={{ metric_ids: ids, settings: {} }} metrics={ms} data={{ ...base, metrics: ms, series }} />);
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("funnel", () => {
  it("is a Widget Template that lists its restrictions on the setup", () => {
    expect(TEMPLATES.funnel.kind).toBe("analysis");
    expect(TEMPLATES.funnel.blurb).toContain("same unit and period");
  });
  it("draws the steps in order with value, share and drop written", () => {
    const text = words(draw(metrics));
    expect(text.indexOf("Visits")).toBeLessThan(text.indexOf("Signups"));
    expect(text).toContain("-36 %, 360 people lost");
    expect(text).toContain('steps must use the same unit and period');
  });
  it("leaves out a step the viewer may not see, without its name or value", () => {
    const html = draw([metrics[0], metrics[2]]);
    expect(words(html)).toContain("not available to you");
    expect(html).not.toContain("Signups");
    expect(html).not.toContain("640");
    expect(html).not.toContain("-51"); // no id of the left-out step either
  });
  it("refuses steps of different units in words and draws no bars", () => {
    const html = draw([metrics[0], { ...metrics[1], unit: "€" }, metrics[2]]);
    expect(html).not.toContain('data-part="bar"');
    expect(words(html)).toContain("Signups");
  });
});
