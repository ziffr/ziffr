// The Variance table view (spec 0126): sign and words besides colour, 44 px link, only Metrics the data holds, final values, the data's own day, a phone's two lines, text only.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CanvasData, Metric } from "@ziffr/core/types";
import { VarianceTable } from "./variance-table";

const metric = (id: number, over: Partial<Metric> = {}) => ({ id, slug: `m${id}`, name: `Metric ${id}`, period: "month", polarity: "higher", target_min: 10, target_max: null, kind: "number", archived_at: null, format: "number", decimals: 0, unit: null, unit_position: "suffix", ...over }) as unknown as Metric;
const data = (over: Partial<CanvasData> = {}) => ({ metrics: [metric(1)], series: { m1: [{ period: "2026-10-01", value: 9 }, { period: "2026-11-01", value: 12 }, { period: "2026-12-01", value: 99 }] }, targets: {}, pending: {}, today: "2026-12-19", yearStart: 1, attainmentMethod: "ratio", numberStyle: { decimal: ".", group: "," }, ...over }) as unknown as CanvasData;
const widget = (ids: number[], settings: object = {}) => ({ metric_ids: ids, settings }) as never;

describe("VarianceTable", () => {
  it("draws the variance with a sign and a word, a 44 px link, two lines on a phone, and leaves out the period under way", () => {
    const html = renderToStaticMarkup(<VarianceTable widget={widget([1])} data={data()} />);
    expect(html).toContain("+ ");
    expect(html).toContain("above target");
    expect(html).toContain("12");
    expect(html).not.toContain("99");
    expect(html).toContain("min-h-11");
    expect(html).toContain('href="/metrics/m1"');
    expect(html).toContain("last period");
    expect(html).toContain("@min-[34rem]:hidden");
  });
  it("says no target and no value, never 0", () => {
    const none = renderToStaticMarkup(<VarianceTable widget={widget([1])} data={data({ metrics: [metric(1, { target_min: null })] })} />);
    expect(none).toContain("no target");
    const empty = renderToStaticMarkup(<VarianceTable widget={widget([1])} data={data({ series: { m1: [] } as never })} />);
    expect(empty).toContain("no value");
    expect(empty).not.toMatch(/>0</);
  });
  it("a value awaiting Approval does not count", () => {
    const html = renderToStaticMarkup(<VarianceTable widget={widget([1])} data={data({ pending: { 1: ["2026-11-01"] } })} />);
    expect(html).toContain("no value");
  });
  it("counts from the data's own day, never the browser's: west of UTC at the day boundary the period is still under way", () => {
    // 1 December 23:30 in Los Angeles is already 2 December in UTC; the data carries the Workspace day, so December is under way and November is the latest finished month.
    const html = renderToStaticMarkup(<VarianceTable widget={widget([1])} data={data({ today: "2026-12-01", series: { m1: [{ period: "2026-11-01", value: 12 }, { period: "2026-12-01", value: 77 }] } as never })} />);
    expect(html).toContain("12");
    expect(html).not.toContain("77");
    // The day before the new month in the Workspace: November is still under way, so October is read, not November.
    const early = renderToStaticMarkup(<VarianceTable widget={widget([1])} data={data({ today: "2026-11-30", series: { m1: [{ period: "2026-10-01", value: 13 }, { period: "2026-11-01", value: 77 }] } as never })} />);
    expect(early).toContain("13");
    expect(early).not.toContain("77");
  });
  it("without a day treats the latest period that has a value as under way", () => {
    const html = renderToStaticMarkup(<VarianceTable widget={widget([1])} data={data({ today: undefined, series: { m1: [{ period: "2026-10-01", value: 13 }, { period: "2026-11-01", value: 77 }] } as never })} />);
    expect(html).toContain("13");
    expect(html).not.toContain("77");
  });
  it("draws 25 rows and says how many more there are, counted after leaving out what the viewer may not see", () => {
    const ids = Array.from({ length: 30 }, (_, i) => i + 1);
    const metrics = ids.slice(0, 28).map((i) => metric(i));
    const series = Object.fromEntries(metrics.map((m) => [m.slug, [{ period: "2026-11-01", value: 12 }]]));
    const html = renderToStaticMarkup(<VarianceTable widget={widget(ids)} data={data({ metrics, series } as never)} />);
    expect(html).toContain("and 3 more not shown here");
    expect(html).not.toContain("Metric 26<");
  });
  it("shows only the chosen columns", () => {
    const html = renderToStaticMarkup(<VarianceTable widget={widget([1], { varianceColumns: ["variance"] })} data={data()} />);
    expect(html).not.toContain("Period before");
    expect(html).not.toContain(" of ");
  });
  it("a Metric the viewer does not have leaves no row and no name; names are drawn as text", () => {
    expect(renderToStaticMarkup(<VarianceTable widget={widget([2])} data={data()} />)).toContain("no Metric here that you may see");
    const html = renderToStaticMarkup(<VarianceTable widget={widget([1])} data={data({ metrics: [metric(1, { name: "<img src=x onerror=alert(1)>" })] })} />);
    expect(html).not.toContain("<img");
  });
});
