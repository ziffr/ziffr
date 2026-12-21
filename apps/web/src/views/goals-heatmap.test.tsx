// The Goals heatmap view (spec 0124 section 3): Steps written in cells, a row that opens the Metric page, dashed and n/a cells, and every name as text only.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { heatmapFacts } from "@ziffr/core/goals-heatmap-rollup";
import { SCALE_PRESETS } from "@ziffr/core/rating-presets";
import { GoalsHeatmapFactsView, shortHeader } from "./goals-heatmap";

const r = (id: number, name: string) => ({ id, slug: `r-${id}`, name, polarity: "higher" as const, period: "week" as const, scale: SCALE_PRESETS["1-5"].steps });
const opts = { chosen: "week" as const, yearStart: { month: 1, day: 1 } as never, today: "2026-12-16" };

describe("GoalsHeatmapFactsView", () => {
  it("writes the Step in the cell, links the row to the Metric page and marks empty and n/a cells", () => {
    const facts = heatmapFacts([r(1, "Delivery")], { "r-1": [{ period: "2026-12-14", value: 5 }] }, { "r-1": ["2026-12-07"] }, opts);
    const html = renderToStaticMarkup(<GoalsHeatmapFactsView facts={facts} />);
    expect(html).toContain('href="/metrics/r-1"');
    expect(html).toContain('data-cell="step"');
    expect(html).toContain('data-cell="na"');
    expect(html).toContain('data-cell="empty"');
    expect(html).toContain("min-h-11");
  });
  it("draws a name as text, never as markup, and says when there is nothing to show", () => {
    const facts = heatmapFacts([r(1, "<img src=x onerror=alert(1)>")], {}, {}, opts);
    const html = renderToStaticMarkup(<GoalsHeatmapFactsView facts={facts} />);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(renderToStaticMarkup(<GoalsHeatmapFactsView facts={heatmapFacts([], {}, {}, opts)} />)).toContain("No Goals to show yet.");
  });
  it("stops a very long name at two lines, with the whole name in the title and in the link's text", () => {
    const long = "Delivery on time ".repeat(30).trim();
    const html = renderToStaticMarkup(<GoalsHeatmapFactsView facts={heatmapFacts([r(1, long)], {}, {}, opts)} />);
    expect(html).toContain("line-clamp-2");
    expect(html).toContain(`title="${long}"`);
    expect(html).toContain(`>${long}<`);
    expect(html).toContain("min-h-11");
  });
  it("writes short column headers with the full words only in the aria-label and title", () => {
    const facts = heatmapFacts([r(1, "Delivery")], {}, {}, opts);
    const html = renderToStaticMarkup(<GoalsHeatmapFactsView facts={facts} />);
    const first = facts.columns[0];
    expect(first.label.length).toBeGreaterThan(8);
    expect(html).toContain(`aria-label="${first.label}"`);
    expect(html).toContain(`title="${first.label}"`);
    expect(html).toContain(`in-data-compact:whitespace-normal">${shortHeader(first.start, first.label, "week").top}</span>`);
    expect(html).not.toContain(`>${first.label}<`);
  });
  it("shows the year only on the first column and where it changes", () => {
    expect(shortHeader("2026-10-26", "x", "week")).toEqual({ top: "26 Oct", year: "'26" });
    expect(shortHeader("2026-11-02", "x", "week", "2026-10-26").year).toBe("");
    expect(shortHeader("2027-01-04", "x", "week", "2026-12-28")).toEqual({ top: "4 Jan", year: "'27" });
    expect(shortHeader("2026-10-01", "x", "month", "2026-09-01").top).toBe("Oct");
  });
});
