// The Cohort Grid mark drawn (GLOSSARY: Cohort Grid): values and shares written, blanks never 0, and the Breakdown that is not shaped as periods said so.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BUILT_IN_DESIGNS } from "@ziffr/core/built-in-designs";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import { TEMPLATES } from "@ziffr/core/widget-templates";
import type { CanvasData } from "@ziffr/core/types";
import { DesignView } from "./design-view";

const base: CanvasData = { ...sampleCanvasData("v", "1,234.5"), today: "2026-12-20" };
const m = base.metrics[0];
const draw = (by: CanvasData["breakdowns"][number]) => renderToStaticMarkup(<DesignView design={BUILT_IN_DESIGNS.cohort} widget={{ metric_ids: [m.id], settings: {} }} metrics={[m]} data={{ ...base, breakdowns: { [m.id]: by } }} />);
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const good = { "2026-01-01": [{ label: "2026-01", value: 100 }], "2026-02-01": [{ label: "2026-01", value: 80 }, { label: "2026-02", value: 120 }] };

describe("cohort", () => {
  it("is a Widget Template for a Metric with a Breakdown and lists what it needs on the setup", () => {
    expect(TEMPLATES.cohort.needsBreakdown).toBe(true);
    expect(TEMPLATES.cohort.blurb).toContain("Needs a Breakdown whose rows are start periods");
  });
  it("draws the values and the share of the first, with a text alternative", () => {
    const html = draw(good);
    expect(html).toContain('role="img"');
    expect(words(html)).toContain("80 %");
    expect(html).toContain("data-cohort-scroll");
  });
  it("says what shape of Breakdown it needs instead of guessing", () => {
    const html = draw({ "2026-02-01": [{ label: "Germany", value: 5 }], "2026-01-01": [{ label: "Austria", value: 3 }] });
    expect(html).not.toContain("<table");
    expect(words(html)).toContain("&quot;Germany&quot;");
    expect(words(html)).toContain("start periods, like 2026-01");
  });
});
