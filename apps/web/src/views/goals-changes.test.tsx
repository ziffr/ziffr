// The What changed view (spec 0124 section 4): down before up with a word as well as an arrow, rows that open the Metric page, the note, the unchanged count, text only.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { rollUpChanges } from "@ziffr/core/goals-changes-rollup";
import { SCALE_PRESETS } from "@ziffr/core/rating-presets";
import { GoalsChangesFactsView, moveWords } from "./goals-changes";

const scale = SCALE_PRESETS["1-5"].steps;
const r = (id: number, name: string) => ({ id, slug: `r-${id}`, name, polarity: "higher" as const, scale });
const two = (a: number, b: number) => [{ period: "2026-12-01", value: a }, { period: "2026-12-08", value: b }];

describe("GoalsChangesFactsView", () => {
  it("lists down first with the word and the arrow, the note, a link to the page and the unchanged count", () => {
    const facts = rollUpChanges([r(1, "Delivery"), r(2, "Morale"), r(3, "Quality")], { "r-1": two(2, 4), "r-2": two(4, 2), "r-3": two(3, 3) }, { 2: "Two people left." });
    const html = renderToStaticMarkup(<GoalsChangesFactsView facts={facts} />);
    expect(html.indexOf("Morale")).toBeLessThan(html.indexOf("Delivery"));
    expect(html).toContain("↓");
    expect(html).toContain(">down<");
    expect(html).toContain(">up<");
    expect(html).toContain("Two people left.");
    expect(html).toContain('href="/metrics/r-2"');
    expect(html).toContain("1 unchanged");
    expect(html).toContain("min-h-11");
  });
  it("tells new and not applicable in words, and draws names and notes as text, never markup", () => {
    const facts = rollUpChanges([r(1, "<img src=x onerror=alert(1)>"), r(2, "B")], { "r-1": [{ period: "2026-12-08", value: 3 }], "r-2": two(3, -1) }, { 1: "<b>x</b>" });
    const html = renderToStaticMarkup(<GoalsChangesFactsView facts={facts} />);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>x");
    expect(html).toContain("now not applicable");
    expect(moveWords(facts.rows[0])).toMatch(/^new: /);
  });
  it("says so when nothing moved or there is nothing to show", () => {
    expect(renderToStaticMarkup(<GoalsChangesFactsView facts={{ rows: [], unchanged: 3, more: 0 }} />)).toContain("No Goal has moved");
    expect(renderToStaticMarkup(<GoalsChangesFactsView facts={{ rows: [], unchanged: 0, more: 0 }} />)).toContain("No Goals have moved yet.");
  });
});
