// @vitest-environment happy-dom
// The built-in Views draw as they did before they became View Designs (spec 0024, #147). Each case draws a widget
// with Sample Data in a browser-like document and compares what is drawn with the file kept in __drawings__, made by
// the Views as they were written before the renderer: every mark's shape, position and colour, every text, every
// title and every data- attribute. Layout classes are left out (they are styling, checked in the running app).
import { act, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import type { CanvasData, Metric, Point, TemplateId, WidgetSettings } from "@ziffr/core/types";
import { shiftPeriod } from "@ziffr/core/periods";
import { WidgetBody } from "./widget-body";

// Charts measure their box in a browser; here every chart gets the same fixed size.
vi.mock("recharts", async (orig) => {
  const real = await orig<typeof import("recharts")>();
  const Fixed = ({ children }: { children: ReactNode }) => (isValidElement(children) ? cloneElement(children as ReactElement<{ width: number; height: number }>, { width: 480, height: 240 }) : null);
  return { ...real, ResponsiveContainer: Fixed };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The SVG elements that draw something, and the HTML ones that hold values.
const DRAWN = new Set(["path", "circle", "line", "rect", "text", "tspan", "pattern", "polygon", "polyline", "ellipse", "table", "tr", "td", "th", "li"]);
const BLOCKS = new Set(["div", "p", "ul", "svg", "tbody", "thead", "table"]);
// Ids depend on the order React hands them out, not on the drawing.
const LEFT_OUT = new Set(["class", "id", "data-recharts-item-id","clip-path", "tabindex", "xmlns", "role", "aria-label", "aria-hidden"]);

/** What a widget draws, one line per mark, text or value, independent of the markup that holds them. */
function drawing(root: Element): string {
  const out: string[] = [];
  // Text is compared as it reads: a run of text across inline markup is one line, however it is split into nodes.
  let run = "";
  const flush = () => {
    const t = run.replace(/\s+/g, " ").trim();
    if (t) out.push(`"${t}"`);
    run = "";
  };
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      run += n.textContent ?? "";
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const tag = el.tagName.toLowerCase();
    // A tooltip shows only on hover, and a path without a shape draws nothing.
    // A line that only a compact card (Home) shows is hidden everywhere else, so it is not part of the drawing.
    if (el.classList.contains("in-data-compact:block") && el.classList.contains("hidden")) return;
    if (el.classList.contains("recharts-tooltip-wrapper") || (tag === "path" && !el.getAttribute("d"))) return;
    const attrs = [...el.attributes]
      .filter((a) => !LEFT_OUT.has(a.name) && (DRAWN.has(tag) || a.name === "title" || a.name.startsWith("data-") || (a.name === "style" && /background|width/.test(a.value) && !/position|cursor/.test(a.value))))
      .map((a) => `${a.name}=${a.value.replace(/url\(#[^)]*\)/g, "url(#)")}`)
      .sort();
    // A block (or anything drawn) ends a run of text; inline markup does not.
    const block = DRAWN.has(tag) || attrs.length > 0 || BLOCKS.has(tag);
    if (block) flush();
    if (DRAWN.has(tag) || attrs.length) out.push(`<${tag}${attrs.length ? ` ${attrs.join(" ")}` : ""}>`);
    el.childNodes.forEach(walk);
    if (block) flush();
  };
  walk(root);
  flush();
  return `${out.join("\n")}\n`;
}

async function draw(template: TemplateId, metricIds: number[], settings: WidgetSettings, data: CanvasData) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => root.render(<WidgetBody widget={{ template, metric_ids: metricIds, settings }} data={data} />));
  const out = drawing(el);
  act(() => root.unmount());
  el.remove();
  return out;
}

// Fixed "today", so a span to date stays one: the last sample month is June 2026.
const base = (style: CanvasData["numberStyle"] = "1,234.5"): CanvasData => ({ ...sampleCanvasData("v", style), today: "2026-06-20" });
const REVENUE = -1, ORDERS = -2, CUSTOMERS = -3, CHURN = -4, COST = -5;
const withMetric = (d: CanvasData, id: number, change: Partial<Metric>): CanvasData => ({ ...d, metrics: d.metrics.map((m) => (m.id === id ? { ...m, ...change } : m)) });
const withSeries = (d: CanvasData, id: number, points: Point[]): CanvasData => {
  const slug = d.metrics.find((m) => m.id === id)!.slug;
  return { ...d, series: { ...d.series, [slug]: points } };
};
// Sixty months, more than a line draws dots for.
const long = (d: CanvasData) => withSeries(d, REVENUE, Array.from({ length: 60 }, (_, i) => ({ period: shiftPeriod("2021-07-01", "month", i), value: 80000 + 900 * i + (i % 7) * 1500 })));
const withBreakdowns = (d: CanvasData, id: number, by: CanvasData["breakdowns"][number]): CanvasData => ({ ...d, breakdowns: { ...d.breakdowns, [id]: by } });
// Six rows in the newest period (one becomes Other), a period without a Breakdown, and a Metric that is not their sum.
const sixRows = (d: CanvasData) => withBreakdowns(d, REVENUE, { ...Object.fromEntries(Object.entries(d.breakdowns[REVENUE]).filter(([p]) => p !== "2026-04-01")), "2026-06-01": [...d.breakdowns[REVENUE]["2026-06-01"], { label: "Partners", value: 900 }] });
// Ten rows in the newest period, so two are not drawn, and a row ("Online") that is missing in one period.
const tenRows = (d: CanvasData) => {
  const by = Object.fromEntries(Object.entries(d.breakdowns[REVENUE]).map(([p, rows]) => [p, [...rows, ...["Alpha", "Beta", "Gamma", "Delta", "Epsilon"].map((label, i) => ({ label, value: 400 + 20 * i }))]]));
  by["2026-05-01"] = by["2026-05-01"].filter((r) => r.label !== "Online");
  return withBreakdowns(d, REVENUE, by);
};
const band = (d: CanvasData) => withMetric(d, REVENUE, { target_min: 100000, target_max: 130000 });
const pending = (d: CanvasData): CanvasData => ({ ...d, pending: { [REVENUE]: ["2026-06-01"] }, locked: { [REVENUE]: ["2026-04-01", "2026-03-01"] } });

// A Funnel (spec 0117): four steps of one unit and period, each its own Metric; `without` takes a step's Metric away from the data, as for a viewer who may not see it.
const STEP_NAMES = ["Visits", "Signups", "Trials", "Paid"];
const funnelData = (values: (number[] | number | null)[], opts: { unit?: (i: number) => string; without?: number[] } = {}): CanvasData => {
  const d = base();
  const metrics = values.map((_, i): Metric => ({ ...d.metrics[0], id: -10 - i, slug: `step-${i}`, name: STEP_NAMES[i], unit: opts.unit ? opts.unit(i) : "people", unit_position: "after", decimals: 0, period: "month", formula: null }));
  const series = Object.fromEntries(values.map((v, i) => [`step-${i}`, v === null ? [] : [{ period: "2026-05-01", value: 999 }, { period: "2026-06-01", value: Array.isArray(v) ? v[0] : v }]]));
  const gone = new Set((opts.without ?? []).map((i) => `step-${i}`));
  return { ...d, metrics: metrics.filter((m) => !gone.has(m.slug)), series: Object.fromEntries(Object.entries(series).filter(([k]) => !gone.has(k))) };
};
const STEPS = [-10, -11, -12, -13];

// A fixed day, so a period still running is the same in every run.
const dated = (d: CanvasData): CanvasData => ({ ...d, today: "2026-06-20" });
// A Cohort Grid (spec 0117): a Breakdown whose rows are start periods, counted in each later period; `drop` blanks cells, `n` is how many months.
const cohortBy = (n: number, opts: { gap?: boolean; labels?: (i: number) => string } = {}): CanvasData["breakdowns"][number] => {
  const month = (i: number) => `${2025 + Math.floor((i + 0) / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
  return Object.fromEntries(Array.from({ length: n }, (_, p) => [`${month(p)}-01`, Array.from({ length: p + 1 }, (_, s) => ({ label: opts.labels ? opts.labels(s) : month(s), value: Math.round(1000 * Math.pow(0.8, p - s) * (1 + s / 20)) })).filter((r) => !(opts.gap && r.label === month(1) && p === 3))]));
};

const CASES: [string, TemplateId, number[], WidgetSettings, CanvasData][] = [
  ["number", "number", [REVENUE], { window: 12 }, base()],
  ["big-number", "big-number", [REVENUE], {}, base()],
  ["number-churn", "number", [CHURN], { window: 12 }, base()],
  ["number-quarter", "number", [REVENUE], { window: 12, display: "quarter" }, base()],
  ["number-pending", "number", [REVENUE], { window: 12 }, pending(base())],
  ["number-comma", "number", [REVENUE], { window: 6 }, base("1.234,5")],
  ["number-empty", "number", [REVENUE], { window: 12 }, withSeries(base(), REVENUE, [])],
  ["number-one", "number", [REVENUE], { window: 12 }, withSeries(base(), REVENUE, [{ period: "2026-06-01", value: 5 }])],
  ["line", "line", [REVENUE], { window: 12, showTarget: true, showForecast: false }, base()],
  ["line-window", "line", [REVENUE], { window: 6, showTarget: true }, base()],
  ["line-band", "line", [REVENUE], { window: 12, showTarget: true }, band(base())],
  ["line-band-off", "line", [REVENUE], { window: 12, showTarget: false }, band(base())],
  ["line-churn", "line", [CHURN], { window: 12, showTarget: true }, base()],
  ["line-forecast", "line", [REVENUE], { window: 12, showTarget: true, showForecast: true }, band(base())],
  ["line-quarter", "line", [REVENUE], { window: 8, showTarget: true, display: "quarter" }, base()],
  ["line-quarter-customers", "line", [CUSTOMERS], { window: 8, showTarget: true, showForecast: true, display: "quarter" }, base()],
  ["line-long", "line", [REVENUE], { window: 48, showTarget: true }, long(base())],
  ["line-snapshot", "line", [REVENUE], { window: 12, showTarget: true, asOf: "2026-03-31" }, base()],
  ["line-weeks", "line", [ORDERS], { window: 24, showTarget: true }, { ...sampleCanvasData("v", "1,234.5", "week"), today: "2026-06-03" }],
  ["bars", "bars", [REVENUE], { window: 12, showTarget: true }, base()],
  ["bars-band", "bars", [REVENUE], { window: 12, showTarget: true }, band(base())],
  ["bars-band-off", "bars", [REVENUE], { window: 12, showTarget: false }, band(base())],
  ["bars-churn", "bars", [CHURN], { window: 12, showTarget: true }, base()],
  ["bars-quarter", "bars", [CUSTOMERS], { window: 8, showTarget: true, display: "quarter" }, base()],
  ["gauge", "gauge", [REVENUE], {}, base()],
  ["gauge-churn", "gauge", [CHURN], {}, base()],
  ["gauge-band", "gauge", [REVENUE], {}, band(base())],
  ["gauge-empty", "gauge", [REVENUE], {}, withSeries(base(), REVENUE, [])],
  ["table", "table", [REVENUE], { rows: 6 }, base()],
  ["table-pending", "table", [REVENUE], { rows: 4 }, pending(band(base()))],
  ["table-churn", "table", [CHURN], { rows: 6 }, base()],
  ["table-quarter", "table", [REVENUE], { rows: 6, display: "quarter" }, pending(base())],
  ["forecast", "forecast", [REVENUE], { window: 18 }, base()],
  ["forecast-band", "forecast", [REVENUE], { window: 18 }, band(base())],
  ["forecast-quarter", "forecast", [COST], { window: 8, display: "quarter" }, base()],
  ["forecast-short", "forecast", [REVENUE], { window: 18 }, withSeries(base(), REVENUE, base().series["sample-revenue"].slice(-3))],
  ["correlation", "correlation", [REVENUE, ORDERS], {}, base()],
  ["correlation-churn", "correlation", [CHURN, COST], {}, base()],
  ["correlation-one", "correlation", [REVENUE], {}, base()],
  ["correlation-short", "correlation", [REVENUE, ORDERS], {}, withSeries(base(), ORDERS, base().series["sample-orders"].slice(-4))],
  ["matrix", "matrix", [REVENUE, ORDERS, CHURN], {}, base()],
  ["matrix-all", "matrix", [REVENUE, ORDERS, CUSTOMERS, CHURN, COST], {}, base()],
  ["matrix-one", "matrix", [REVENUE], {}, base()],
  ["drivers", "drivers", [REVENUE, ORDERS, CUSTOMERS, CHURN, COST], {}, base()],
  ["drivers-alone", "drivers", [REVENUE], {}, base()],
  ["stacked", "stacked", [REVENUE], { window: 12 }, base()],
  ["stacked-other", "stacked", [REVENUE], { window: 6 }, sixRows(base())],
  ["stacked-negative", "stacked", [REVENUE], { window: 12 }, withBreakdowns(base(), REVENUE, { "2026-06-01": [{ label: "Online", value: 5 }, { label: "Refunds", value: -2 }] })],
  ["stacked-none", "stacked", [REVENUE], { window: 12 }, withBreakdowns(base(), REVENUE, {})],
  ["bump", "bump", [REVENUE], { window: 12 }, base()],
  ["bump-many", "bump", [REVENUE], { window: 6 }, tenRows(base())],
  ["bump-one-period", "bump", [REVENUE], { window: 12 }, withBreakdowns(base(), REVENUE, { "2026-06-01": [{ label: "Online", value: 5 }, { label: "North", value: 2 }] })],
  ["bump-none", "bump", [REVENUE], { window: 12 }, withBreakdowns(base(), REVENUE, {})],
  ["drivers-comma", "drivers", [COST, REVENUE, CHURN], {}, base("1.234,5")],
  ["scoreboard", "scoreboard", [REVENUE, CHURN, CUSTOMERS, ORDERS], { window: 12 }, base()],
  ["scoreboard-comma", "scoreboard", [COST, REVENUE, CHURN], { window: 12 }, base("1.234,5")],
  ["scoreboard-few", "scoreboard", [REVENUE, CHURN], { window: 12 }, base()],
  ["scoreboard-empty-row", "scoreboard", [REVENUE, CHURN, ORDERS], { window: 12 }, withSeries(base(), ORDERS, [])],
  ["bullet", "bullet", [REVENUE, CHURN, CUSTOMERS], {}, band(base())],
  ["bullet-no-target", "bullet", [ORDERS], {}, withMetric(base(), ORDERS, { target_min: null, target_max: null })],
  ["bullet-many", "bullet", [REVENUE, ORDERS, CUSTOMERS, CHURN, COST], {}, band(base())],
  ["histogram", "histogram", [REVENUE], {}, base()],
  ["histogram-one-bin", "histogram", [REVENUE], {}, withSeries(base(), REVENUE, Array.from({ length: 9 }, (_, i) => ({ period: shiftPeriod("2025-10-01", "month", i), value: 4000 })))],
  ["histogram-short", "histogram", [REVENUE], {}, withSeries(base(), REVENUE, base().series["sample-revenue"].slice(-5))],
  ["running-total", "running-total", [REVENUE], { showTarget: true }, base()],
  ["running-total-no-plan", "running-total", [ORDERS], { showTarget: true }, base()],
  ["running-total-plan-off", "running-total", [REVENUE], { showTarget: false }, base()],
  ["running-total-not-sum", "running-total", [CHURN], { showTarget: true }, base()],
  ["running-total-comma", "running-total", [COST], { showTarget: true }, withMetric(base("1.234,5"), COST, { target_max: 60000 })],
  // Control chart (spec 0117): a series with a spike and a dip, one with no value outside its usual range, and one too short to draw.
  ["control", "control", [REVENUE], {}, withSeries(base(), REVENUE, base().series["sample-revenue"].map((p, i) => (i === 20 ? { ...p, value: p.value * 2 } : i === 9 ? { ...p, value: p.value / 3 } : p)))],
  ["control-none-outside", "control", [ORDERS], {}, withSeries(base(), ORDERS, [5, 7, 6, 8, 5, 7, 6, 8, 5, 7, 6, 8].map((value, i) => ({ period: shiftPeriod("2025-11-01", "month", i), value })))],
  ["control-short", "control", [REVENUE], {}, withSeries(base(), REVENUE, base().series["sample-revenue"].slice(-5))],
  // Funnel (spec 0117): four steps, a step larger than the one before, one step only, a step the viewer may not see, a step with another unit, and steps at 0 or without a value.
  ["funnel", "funnel", STEPS, {}, funnelData([1000, 640, 410, 120])],
  ["funnel-larger-step", "funnel", STEPS, {}, funnelData([1000, 640, 700, 120])],
  ["funnel-one-step", "funnel", [-10], {}, funnelData([1000])],
  ["funnel-hidden-step", "funnel", STEPS, {}, funnelData([1000, 640, 410, 120], { without: [1] })],
  ["funnel-unit-mismatch", "funnel", STEPS, {}, funnelData([1000, 640, 410, 120], { unit: (i) => (i === 2 ? "€" : "people") })],
  ["funnel-zero-and-missing", "funnel", STEPS, {}, funnelData([1000, 0, null, 0])],
  // Cohort Grid (spec 0117): a grid of 5 starts, a blank cell, a Breakdown that is not shaped as periods, one start only, and more starts than a phone draws.
  ["cohort", "cohort", [REVENUE], {}, dated(withBreakdowns(base(), REVENUE, cohortBy(5)))],
  ["cohort-gap", "cohort", [REVENUE], {}, dated(withBreakdowns(base(), REVENUE, cohortBy(5, { gap: true })))],
  ["cohort-not-periods", "cohort", [REVENUE], {}, dated(base())],
  ["cohort-one-start", "cohort", [REVENUE], {}, dated(withBreakdowns(base(), REVENUE, cohortBy(1)))],
  ["cohort-many", "cohort", [REVENUE], {}, dated(withBreakdowns(base(), REVENUE, cohortBy(16)))],
];

describe("the built-in Views draw as before", () => {
  it.each(CASES)("%s", async (name, template, ids, settings, data) => {
    await expect(await draw(template, ids, settings, data)).toMatchFileSnapshot(`__drawings__/${name}.txt`);
  });
});
