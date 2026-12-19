// The Check-in status view (spec 0124 section 6): progress line, rows that open the Metric page with the state in words, names as text, and counts only for a Snapshot.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CheckInCountsView, CheckInFactsView, GoalsCheckIns, whoLine } from "./goals-check-ins";
import type { CanvasData } from "@ziffr/core/types";

const row = (id: number, name: string, state: "done" | "due" | "late" | "none", words: string, who: string[] = [], whoMore = 0) => ({ id, slug: `r-${id}`, name, state, words, who, whoMore });

describe("CheckInFactsView", () => {
  it("says the progress, each state in words, who is expected, and links to the page", () => {
    const html = renderToStaticMarkup(<CheckInFactsView facts={{ done: 1, total: 3, more: 0, rows: [row(1, "Delivery", "late", "3 days late", ["Ana"]), row(2, "Quality", "done", "Done Tue", ["Bo", "Cy"], 2), row(3, "Hiring", "none", "no schedule")] }} />);
    expect(html).toContain("1 of 3 checked in this period");
    expect(html).toContain("3 days late");
    expect(html).toContain("Done Tue");
    expect(html).toContain("no schedule");
    expect(html).toContain("Bo, Cy +2");
    expect(html).toContain('href="/metrics/r-1"');
    expect(html).toContain("min-h-11");
    expect(html).toContain("flex-col");
  });
  it("draws a name as text, never as markup", () => {
    const html = renderToStaticMarkup(<CheckInFactsView facts={{ done: 0, total: 1, more: 0, rows: [row(1, "<img src=x onerror=alert(1)>", "due", "Due today", ["<b>x</b>"])] }} />);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
  });
  it("names nobody when no person may be named", () => {
    expect(whoLine([], 0)).toBe("");
    expect(renderToStaticMarkup(<CheckInFactsView facts={{ done: 0, total: 1, more: 0, rows: [row(1, "Delivery", "due", "Due today")] }} />)).not.toContain("text-muted-foreground\">Ana");
  });
});

describe("a Snapshot draws counts only", () => {
  it("shows no Goal name and no person, only the count", () => {
    const data = {
      metrics: [{ id: 1, slug: "r-1", name: "Secret Goal", kind: "rating", archived_at: null }, { id: 2, slug: "r-2", name: "Other Goal", kind: "rating", archived_at: null }],
      series: { "r-1": [{ period: "2026-12", value: 3 }], "r-2": [{ period: "2026-11", value: 3 }] },
    } as unknown as CanvasData;
    const html = renderToStaticMarkup(<GoalsCheckIns widget={{ metric_ids: [1, 2], settings: {} }} data={data} forPerson={false} />);
    expect(html).toContain("1 of 2 checked in");
    expect(html).not.toContain("Secret Goal");
    expect(html).not.toContain("late");
    expect(renderToStaticMarkup(<CheckInCountsView done={0} total={0} />)).toContain("No Goals to count yet.");
  });
});
