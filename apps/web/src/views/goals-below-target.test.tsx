// The Below target view (spec 0124 section 5): rows with "n Steps short" in words, the Target and the Step now, the bar with its tick and ring, the counts line, names as text only.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { rollUpBelowTarget } from "@ziffr/core/goals-below-target-rollup";
import { SCALE_PRESETS } from "@ziffr/core/rating-presets";
import { GoalsBelowTargetFactsView, countsLine, leftOutLine } from "./goals-below-target";

const scale = SCALE_PRESETS["1-5"].steps;
const r = (id: number, name: string, min: number | null = 4) => ({ id, slug: `r-${id}`, name, polarity: "higher" as const, target_min: min, target_max: null, scale });

describe("GoalsBelowTargetFactsView", () => {
  it("shows the worst first with Steps short, the Target and now, a link, the tick and the ring, and the counts", () => {
    const facts = rollUpBelowTarget([r(1, "Delivery"), r(2, "Hiring"), r(3, "Safety", null), r(4, "Quality"), r(5, "Support")], { "r-1": [{ period: "2026-12", value: 5 }], "r-2": [{ period: "2026-12", value: 1 }], "r-4": [{ period: "2026-12", value: 3 }], "r-5": [{ period: "2026-12", value: -1 }] });
    const html = renderToStaticMarkup(<GoalsBelowTargetFactsView facts={facts} />);
    expect(html.indexOf("Hiring")).toBeLessThan(html.indexOf("Quality"));
    expect(html).not.toContain("Delivery");
    expect(html).toContain("3 Steps short");
    expect(html).toContain("1 Step short");
    expect(html).toContain('href="/metrics/r-2"');
    expect(html).toContain("Target: ");
    expect(html).toContain("· now ");
    expect(html).toContain('data-testid="scale-target"');
    expect(html).toContain('data-current="true"');
    expect(html).toContain("min-h-11");
    expect(html).toContain("1 Goal has no target; 1 with a target is met.");
    expect(html).toContain("Not judged: 1 not applicable.");
  });
  it("draws a name as text, never as markup", () => {
    const facts = rollUpBelowTarget([r(1, "<img src=x onerror=alert(1)>")], { "r-1": [{ period: "2026-12", value: 1 }] });
    const html = renderToStaticMarkup(<GoalsBelowTargetFactsView facts={facts} />);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });
  it("words the counts and what is left out, and says so when nothing is below", () => {
    expect(countsLine({ noTarget: 3, met: 0 })).toBe("3 Goals have no target.");
    expect(countsLine({ noTarget: 0, met: 0 })).toBeNull();
    expect(leftOutLine({ notApplicable: 0, noCheckIn: 2 })).toBe("Not judged: 2 with no check-in yet.");
    expect(renderToStaticMarkup(<GoalsBelowTargetFactsView facts={rollUpBelowTarget([r(1, "A")], { "r-1": [{ period: "2026-12", value: 5 }] })} />)).toContain("No Goal is below its target.");
  });
});
