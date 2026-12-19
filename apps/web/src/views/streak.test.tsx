// The Streak view (spec 0126): glyph and words besides colour, 44 px link, only Metrics the data holds, final values, the data's own day, text only.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CanvasData, Metric } from "@ziffr/core/types";
import { Streak } from "./streak";

const metric = (id: number, over: Partial<Metric> = {}) => ({ id, slug: `m${id}`, name: `Metric ${id}`, period: "month", polarity: "higher", target_min: 10, target_max: null, kind: "number", archived_at: null, ...over }) as unknown as Metric;
const data = (over: Partial<CanvasData> = {}) => ({ metrics: [metric(1)], series: { m1: [{ period: "2026-09-01", value: 12 }, { period: "2026-10-01", value: 12 }, { period: "2026-11-01", value: 5 }, { period: "2026-12-01", value: 99 }] }, targets: {}, pending: {}, today: "2026-12-19", yearStart: 1, attainmentMethod: "ratio", ...over }) as unknown as CanvasData;

describe("Streak", () => {
  it("draws marks as glyph plus words, a 44 px link, and leaves out the period under way", () => {
    const html = renderToStaticMarkup(<Streak widget={{ metric_ids: [1] }} data={data()} />);
    expect(html).toContain("✓");
    expect(html).toContain("✕");
    expect(html).toContain("○");
    expect(html).toContain("off target");
    expect(html).toContain("no value");
    expect(html).toContain("min-h-11");
    expect(html).toContain('href="/metrics/m1"');
    expect(html).toContain("Not on target in the latest period");
    expect(html).toContain("Longest: 2 in a row, ending in 2026");
    expect(html).toContain("grid-cols-6");
  });
  it("a value awaiting Approval does not count", () => {
    const html = renderToStaticMarkup(<Streak widget={{ metric_ids: [1] }} data={data({ pending: { 1: ["2026-11-01"] } })} />);
    expect(html).toContain("2 in a row on target");
  });
  it("a Metric the viewer does not have leaves no row and no name", () => {
    const html = renderToStaticMarkup(<Streak widget={{ metric_ids: [2] }} data={data()} />);
    expect(html).toContain("no Metric here that you may see");
    expect(html).not.toContain("Metric 2");
  });
  it("says there is nothing to count without a Target, and draws names as text", () => {
    const d = data({ metrics: [metric(1, { target_min: null, name: "<img src=x onerror=alert(1)>" })] });
    const html = renderToStaticMarkup(<Streak widget={{ metric_ids: [1] }} data={d} />);
    expect(html).toContain("No Target is set");
    expect(html).not.toContain("<img");
  });
});
