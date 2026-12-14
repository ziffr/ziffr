// The bullet mark drawn (GLOSSARY: Bullet chart, Target Range): every name, value and word is the core's, in the order of
// the Slot; the forecast is a diamond with its words, never colour alone; it sits beside progress, which stays as it was.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BUILT_IN_DESIGNS } from "@ziffr/core/built-in-designs";
import { bulletModel } from "@ziffr/core/bullet-bars";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import { TEMPLATES } from "@ziffr/core/widget-templates";
import type { CanvasData } from "@ziffr/core/types";
import { DesignView } from "./design-view";

const data: CanvasData = { ...sampleCanvasData("v", "1.234,5"), today: "2026-06-20" };
const ids = data.metrics.map((m) => m.id);
const draw = (pick: number[]) =>
  renderToStaticMarkup(<DesignView design={BUILT_IN_DESIGNS.bullet} widget={{ metric_ids: pick, settings: {} }} metrics={pick.map((id) => data.metrics.find((m) => m.id === id)!)} data={data} />);
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("bullet", () => {
  it("is offered as 'Against the Target' beside 'Progress against target', which keeps its place", () => {
    expect(TEMPLATES.bullet).toMatchObject({ id: "bullet", label: "Against the Target", kind: "analysis" });
    expect(TEMPLATES.progress).toMatchObject({ id: "progress", label: "Progress against target" });
  });

  it("writes each name, value and word from the core in Slot order, with a label for the forecast", () => {
    const pick = [ids[2], ids[0], ids[1]];
    const model = bulletModel(pick.map((id) => data.metrics.find((m) => m.id === id)!), data);
    if (!model.ok) throw new Error(model.reason);
    const html = draw(pick);
    const text = words(html);
    const at = model.rows.map((r) => text.indexOf(`${r.name} ${r.value}`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const r of model.rows) if (r.forecast) expect(text).toContain(r.forecast.label);
    expect(html).toContain('data-part="forecast"');
    expect(html).toContain('role="img"');
  });

  it("says 'No Target Range' for a Metric without one and draws no band or target line", () => {
    const html = draw([ids[1]]);
    const m = data.metrics.find((x) => x.id === ids[1])!;
    if (m.target_min === null && m.target_max === null) {
      expect(words(html)).toContain("No Target Range");
      expect(html).not.toContain('data-part="band"');
      expect(html).not.toContain('data-part="target"');
    }
  });
});
