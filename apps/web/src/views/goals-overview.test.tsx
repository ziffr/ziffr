// The Goals overview view (spec 0124 section 2): the counts, the worst-first rows that open the Metric page, the left-out line, and every name as text only.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { rollUpGoals } from "@ziffr/core/goals-rollup";
import { SCALE_PRESETS } from "@ziffr/core/rating-presets";
import { GoalsOverviewFactsView, leftOutLine } from "./goals-overview";

const scale = SCALE_PRESETS["1-5"].steps;
const r = (id: number, name: string) => ({ id, slug: `r-${id}`, name, polarity: "higher" as const, scale });

describe("GoalsOverviewFactsView", () => {
  it("shows the counts, the worst Goal first with its Step, a link to its page, and what is not counted", () => {
    const facts = rollUpGoals([r(1, "Delivery"), r(2, "Quality"), r(3, "Hiring"), r(4, "Safety")], { "r-1": [{ period: "2026-12", value: 5 }], "r-2": [{ period: "2026-12", value: 1 }], "r-4": [{ period: "2026-12", value: -1 }] });
    const html = renderToStaticMarkup(<GoalsOverviewFactsView facts={facts} />);
    expect(html).toContain('aria-label="1 good, 0 middling, 1 bad"');
    expect(html.indexOf("Quality")).toBeLessThan(html.indexOf("Delivery"));
    expect(html).toContain('href="/metrics/r-2"');
    expect(html).toContain("Not counted: 1 not applicable, 1 with no check-in yet.");
    expect(html).toContain("min-h-11");
    expect(html).toContain("Good 1");
    expect(html).toContain("Middling 0");
    expect(html).toContain("Bad 1");
    expect(html.match(/width:50%/g)).toHaveLength(2);
    expect(html).toContain("width:0%");
  });
  it("draws a name as text, never as markup", () => {
    const facts = rollUpGoals([r(1, "<img src=x onerror=alert(1)>")], { "r-1": [{ period: "2026-12", value: 3 }] });
    const html = renderToStaticMarkup(<GoalsOverviewFactsView facts={facts} />);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });
  it("says nothing is left out when nothing is, and that there is nothing to show with no Goal", () => {
    expect(leftOutLine({ notApplicable: 0, noCheckIn: 0 })).toBeNull();
    expect(renderToStaticMarkup(<GoalsOverviewFactsView facts={rollUpGoals([], {})} />)).toContain("No Goals to show yet.");
  });
});
