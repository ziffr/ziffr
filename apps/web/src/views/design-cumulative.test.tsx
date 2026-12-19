// The cumulative mark drawn (GLOSSARY: Target Series): every number on the chart is the one the core has for the same
// Metric, written in its Number Style; a Metric that does not add up shows its value beside its target; the target line can be switched off.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import { againstTarget, runningTotal } from "@ziffr/core/running-total";
import { BUILT_IN_DESIGNS } from "@ziffr/core/built-in-designs";
import type { CanvasData, WidgetSettings } from "@ziffr/core/types";
import { DesignView } from "./design-view";

const data: CanvasData = { ...sampleCanvasData("v", "1.234,5"), today: "2026-06-20" };
const [revenue, , , churn] = data.metrics;
const draw = (m: typeof revenue, settings: WidgetSettings = { showTarget: true }) =>
  renderToStaticMarkup(<DesignView design={BUILT_IN_DESIGNS["running-total"]} widget={{ metric_ids: [m.id], settings }} metrics={[m]} data={data} />);
const alt = (html: string) => /aria-label="([^"]*)"/.exec(html)?.[1].replace(/&quot;/g, '"').replace(/&#x27;/g, "'") ?? "";

describe("the running total drawn", () => {
  it("writes what the core worked out, in order, in its text alternative", () => {
    const model = runningTotal({ metric: revenue, points: data.series[revenue.slug], targets: data.targets[revenue.id], projections: data.projections[revenue.id], yearStart: data.yearStart, today: "2026-06-20", style: data.numberStyle });
    if (!model.ok) throw new Error(model.reason);
    const html = draw(revenue);
    expect(alt(html)).toBe(model.alt);
    for (const l of model.lines) expect(html).toContain(`${l.name} ${l.end}`);
    expect(html).toContain(model.lines[0].words!.split(", ")[0]);
    expect(html).toContain("still running");
  });

  it("draws the target line only while the option is on", () => {
    expect(draw(revenue)).toContain('data-line="plan"');
    expect(draw(revenue, { showTarget: false })).not.toContain('data-line="plan"');
    expect(draw(revenue, { showTarget: false })).not.toContain("of target");
  });

  it("shows any other Metric's latest value and target, and a chart, never an empty frame", () => {
    const html = draw(churn);
    const model = againstTarget({ metric: churn, points: data.series[churn.slug], targets: data.targets[churn.id], projections: data.projections[churn.id], yearStart: data.yearStart, today: "2026-06-20", style: data.numberStyle });
    expect(html).toContain(model.head!.value);
    expect(html).toContain(model.head!.target!);
    expect(alt(html)).toBe(model.alt);
    expect(html).not.toContain("adds up over the year");
  });

  it("marks a latest value so far as the other widgets do, and does not judge it against the target", () => {
    const period = data.series[churn.slug].at(-1)!.period;
    const held = { [churn.id]: [period] };
    const html = renderToStaticMarkup(<DesignView design={BUILT_IN_DESIGNS["running-total"]} widget={{ metric_ids: [churn.id], settings: { showTarget: true } }} metrics={[churn]} data={{ ...data, projections: {}, pending: held, soFar: held }} />);
    expect(html).toContain("A total so far: not final yet");
    expect(html).not.toMatch(/(above|below|on|within) target/);
  });

  it("draws Projections as a dashed line named Expected, and says how they stand", () => {
    const projections = { [churn.id]: [{ period: "2027-01-01", value: 1 }] };
    const html = renderToStaticMarkup(<DesignView design={BUILT_IN_DESIGNS["running-total"]} widget={{ metric_ids: [churn.id], settings: { showTarget: true } }} metrics={[churn]} data={{ ...data, projections }} />);
    expect(html).toContain('data-line="expected"');
    expect(html).toContain("Expected in Jan 27");
  });
});

describe("At this rate drawn", () => {
  // Orders in the sample has a target and no Projections, so the line, its range and its sentence are drawn.
  const orders = data.metrics[1];
  it("draws the line, its range and one sentence under the chart, in the core's words", () => {
    const model = againstTarget({ metric: orders, points: data.series[orders.slug], targets: data.targets[orders.id], projections: data.projections[orders.id], yearStart: data.yearStart, today: "2026-06-20", style: data.numberStyle, rate: true });
    const html = draw(orders);
    expect(model.rate).toBeDefined();
    expect(html).toContain('data-line="rate"');
    expect(html).toContain("data-rate-band");
    expect(html).toContain(model.rate!.sentence.replace(/&/g, "&amp;"));
    expect(alt(html)).toContain("At this rate");
  });

  it("is not drawn for a Metric with Projections, which win", () => {
    const html = draw(revenue);
    expect(html).not.toContain('data-line="rate"');
    expect(html).not.toContain("data-rate-band");
  });
});
