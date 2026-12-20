// The Overdue board view (spec 0126): words and a sign for lateness, the Ask again button only where allowed, text only, and a frozen page that keeps a count and never a name.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CanvasData } from "@ziffr/core/types";
import type { BoardFacts, BoardRow } from "@ziffr/core/overdue-board-rules";
import { OverdueBoard, OverdueBoardFactsView } from "./overdue-board";

vi.mock("@/app/overdue-board-actions", () => ({ askAgainOnBoard: async () => ({ asked: 0 }) }));

const row = (over: Partial<BoardRow> = {}): BoardRow => ({ key: "1:2026-10-01", metricId: 1, slug: "revenue", name: "<img src=x onerror=alert(1)>", start: "2026-10-01", period: "Oct", due: "2026-11-04", group: "overdue", days: 3, owner: "Sara", owedBy: ["Ben"], canAsk: true, ...over });
const facts = (rows: BoardRow[]): BoardFacts => ({ overdue: rows, dueToday: [], soon: [], more: 0 });

describe("OverdueBoardFactsView", () => {
  it("says lateness in words and a sign, names who is asked, links the Metric, as text", () => {
    const html = renderToStaticMarkup(<OverdueBoardFactsView facts={facts([row()])} />);
    expect(html).toContain("3 days late");
    expect(html).toContain("owner Sara");
    expect(html).toContain("waiting for Ben");
    expect(html).toContain('href="/metrics/revenue"');
    expect(html).toContain("Ask again");
    expect(html).toContain("min-h-11");
    expect(html).not.toContain("<img");
  });
  it("offers no Ask again where the viewer may not, and names nobody the server did not name", () => {
    const html = renderToStaticMarkup(<OverdueBoardFactsView facts={facts([row({ canAsk: false, owner: null, owedBy: [] })])} />);
    expect(html).not.toContain("Ask again");
    expect(html).not.toContain("owner ");
    expect(html).not.toContain("waiting for");
  });
  it("says so when nothing is late", () => {
    expect(renderToStaticMarkup(<OverdueBoardFactsView facts={facts([])} />)).toContain("Nothing is late");
  });
});

describe("OverdueBoard on a frozen page", () => {
  const metric = { id: 1, slug: "revenue", name: "Secret name", period: "month", kind: "number", archived_at: null, formula: null, workflow_id: 5 };
  const data = (today?: string) => ({ metrics: [metric], series: { revenue: [] }, pending: {}, today, yearStart: 1 }) as unknown as CanvasData;
  const widget = { metric_ids: [1], settings: {} } as never;
  it("keeps a count from the page's own day and no name", () => {
    const html = renderToStaticMarkup(<OverdueBoard widget={widget} data={data("2026-11-19")} />);
    expect(html).toContain("1 of 1 Metric was missing");
    expect(html).not.toContain("Secret name");
    expect(html).not.toContain("Ask again");
  });
  it("says nothing about lateness without the page's day", () => {
    expect(renderToStaticMarkup(<OverdueBoard widget={widget} data={data(undefined)} />)).toContain("not kept here");
  });
});
