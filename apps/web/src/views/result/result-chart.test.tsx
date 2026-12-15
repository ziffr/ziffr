// @vitest-environment happy-dom
// The chart above a result's words (ticket #1076): it draws the numbers the core's chart holds and no others, a period without a value is a gap, a bar the
// words are about is told apart by more than colour, and the picture is reachable by keyboard and described by the Takeaway. The charts are the ones the core
// gives for a real result (the very data the Takeaway is written from).
import { act, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import { entryOf, type EntryId } from "@ziffr/core/method-picker";
import { runEntry, type PickWorld, type Picked } from "@ziffr/core/method-picker-run";
import type { BarsChart, EffectsChart, ForecastChart, GridChart, LinesChart, RankedChart, ResultChart } from "@ziffr/core/result-chart";
import { ResultCharts } from "./index";

// Charts measure their box in a browser; here every chart gets the same fixed size.
vi.mock("recharts", async (orig) => {
  const real = await orig<typeof import("recharts")>();
  const Fixed = ({ children }: { children: ReactNode }) => (isValidElement(children) ? cloneElement(children as ReactElement<{ width: number; height: number }>, { width: 480, height: 240 }) : null);
  return { ...real, ResponsiveContainer: Fixed };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// No observer: WhenSeen then draws the forecast chart at once (nothing here scrolls).
vi.stubGlobal("IntersectionObserver", undefined);

const data = sampleCanvasData("sara", "1,234.5");
const [a, b, c] = data.metrics;
const world: PickWorld = { metrics: data.metrics, series: data.series, breakdowns: {}, ctx: { style: "1,234.5", charts: true }, yearStart: 1 as never, today: "2027-01-15" };
const chartOf = (id: EntryId, slots: Picked["slots"], settings: Picked["settings"] = {}): ResultChart => runEntry(entryOf(id)!, world, { slots, settings }).chart!;

let host: HTMLElement; let root: Root;
async function draw(chart: ResultChart | undefined) {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<ResultCharts chart={chart} describedBy="words" style="1,234.5" yearStart={1} />); });
  // The forecast's chart code is a separate chunk, fetched on first draw; on a busy machine that takes a while, so wait for its line.
  const until = Date.now() + 4000;
  do await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  while (chart?.some((p) => p.kind === "forecast") && !host.querySelector("path.recharts-line-curve") && Date.now() < until);
}
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe("the chart of a result", () => {
  it("is described by the Takeaway, reachable by keyboard, and named", async () => {
    await draw(chartOf("correlation", { first: [a], second: [b] }));
    const figures = [...host.querySelectorAll("figure")];
    expect(figures.map((f) => f.getAttribute("data-result-chart-part"))).toEqual(["lines", "scatter"]);
    for (const f of figures) {
      expect(f.getAttribute("aria-describedby")).toBe("words");
      expect(f.tabIndex).toBe(0);
      expect(f.getAttribute("aria-label")).toBeTruthy();
      expect(f.querySelector("figcaption")!.textContent).toBe(f.getAttribute("aria-label"));
    }
  });

  it("draws the value checked against the usual range with its words, and nothing without one (#3159)", async () => {
    await draw(chartOf("usual", { metric: [a] }));
    expect(host.querySelector("[data-level=asked]")).toBeNull();
    expect(host.textContent).not.toContain("Your value");
    act(() => root.unmount()); host.remove();
    await draw(chartOf("usual", { metric: [a] }, { value: 123456789 }));
    expect(host.querySelector("[data-level=asked]")!.getAttribute("data-value")).toBe("123456789");
    expect(host.textContent).toMatch(/Your value: .*123/);
  });

  it("takes no room where there is no picture", async () => {
    await draw(undefined);
    expect(host.innerHTML).toBe("");
    act(() => root.unmount()); host.remove();
    await draw([]);
    expect(host.innerHTML).toBe("");
  });

  it("draws every number of a chart of lines, each line with its own marker and name, and a gap where a period has no value", async () => {
    const chart = chartOf("correlation", { first: [a], second: [b] });
    const lines = chart[0] as LinesChart;
    // Make a gap: the first Metric has no value in the fifth period.
    lines.lines[0].values[4] = null;
    await draw([lines]);
    const dots = [...host.querySelectorAll("[data-chart=lines] [data-period]")];
    const first = dots.filter((d) => d.tagName === "circle");
    const second = dots.filter((d) => d.tagName === "rect");
    expect(first.map((d) => d.getAttribute("data-value"))).toEqual(lines.lines[0].values.filter((v) => v !== null).map(String));
    expect(second.map((d) => d.getAttribute("data-value"))).toEqual(lines.lines[1].values.map(String));
    expect(first.some((d) => d.getAttribute("data-period") === lines.periods[4])).toBe(false);
    // The legend names both lines and the side of each axis.
    const legend = host.querySelector("ul")!.textContent!;
    expect(legend).toContain(`${a.name}`);
    expect(legend).toContain("(left axis)");
    expect(legend).toContain("(right axis)");
  });

  it("marks the best delay with a solid bar and a word under it, and draws every delay's number", async () => {
    await draw(chartOf("lag", { first: [a], second: [b] }));
    const bars = [...host.querySelectorAll("rect[data-label]")];
    const chart = chartOf("lag", { first: [a], second: [b] })[0] as BarsChart;
    expect(bars.map((r) => r.getAttribute("data-value"))).toEqual(chart.bars.map((x) => String(x.value)));
    const best = chart.bars.find((x) => x.tag === "best")!;
    expect(bars.find((r) => r.getAttribute("data-label") === best.label)!.getAttribute("fill")).toBe("var(--chart-1)");
    expect(bars.filter((r) => r.getAttribute("fill") === "var(--chart-1)")).toHaveLength(1);
    expect(host.textContent).toContain("best delay");
  });

  it("writes each driver's share with its strength word", async () => {
    const chart = chartOf("moves", { metric: [a], drivers: [b, c] });
    await draw(chart);
    const bars = chart.find((p) => p.kind === "bars") as BarsChart;
    const rows = [...host.querySelectorAll("[data-chart=rows] li")];
    expect(rows.map((r) => r.getAttribute("data-label"))).toEqual(bars.bars.map((x) => x.label));
    bars.bars.forEach((x, i) => expect(rows[i].textContent).toContain(x.note!));
  });

  it("writes a what-if's rows in each Metric's own unit, and a row nothing can be said of without a bar", async () => {
    const chart = chartOf("what-if", { metric: [a], others: [b, c] }, { percent: 10 });
    await draw(chart);
    const effects = chart[0] as EffectsChart;
    const rows = [...host.querySelectorAll("[data-chart=effects] li")];
    expect(rows).toHaveLength(effects.rows.length);
    effects.rows.forEach((r, i) => expect(rows[i].getAttribute("data-value")).toBe(r.effect === null ? "" : String(r.effect)));
    expect(rows[0].textContent).toContain("the change asked for");
  });

  it("writes every pair of the matrix with its number and its word", async () => {
    const chart = chartOf("matrix", { metrics: [a, b, c] });
    await draw(chart);
    const grid = chart[0] as GridChart;
    const cells = [...host.querySelectorAll("[data-chart=grid] td[data-r]")];
    expect(cells).toHaveLength(grid.cells.length);
    for (const cell of grid.cells) expect(host.textContent).toContain(cell.word!);
    expect(host.querySelector("table caption")).toBeTruthy();
  });

  it("writes small changes with the decimals the words use, never as 0", async () => {
    const unit = { name: "M", unit: "€", unit_position: "after" as const, decimals: 0 };
    await draw([{ kind: "bars", measure: "change", unit, about: ["M"], bars: [{ label: "A", value: 0.4 }, { label: "B", value: -0.3 }, { label: "", value: 0.1, tag: "total" }] }]);
    const text = host.textContent!.replace(/\s/g, " ");
    expect(text).toContain("+0.4 €");
    expect(text).toMatch(/[−-]0\.3 €/);
  });

  it("draws a forecast's history with a gap where a period has no value: the line has two segments", async () => {
    const chart = chartOf("forecast", { metric: [a] });
    const f = chart[0] as ForecastChart;
    f.history.splice(10, 1);
    await draw([f]);
    const solid = [...host.querySelectorAll("path.recharts-line-curve")].filter((p) => p.getAttribute("stroke") === "var(--chart-1)" && !p.getAttribute("stroke-dasharray"));
    expect(solid).toHaveLength(1);
    expect((solid[0].getAttribute("d")!.match(/M/g) ?? []).length).toBe(2);
  });

  it("draws peers by place with a line at the middle and the middle half shaded, each with its place and value in words (Peer standing)", async () => {
    const unit = { name: "NRR", unit: "%", unit_position: "after" as const, decimals: 0 };
    const ranked: RankedChart = { kind: "ranked", unit, rows: [{ label: "Acme", value: 118, place: 1 }, { label: "Cora", value: 100, place: 2 }, { label: "Beta", value: 94, place: 3 }], middle: 100, half: { lo: 97, hi: 109 } };
    await draw([ranked]);
    expect(host.querySelector("figure")!.getAttribute("data-result-chart-part")).toBe("ranked");
    expect(host.querySelector("figcaption")!.textContent).toBe("NRR: each peer's place, with the middle and the middle half");
    const rows = [...host.querySelectorAll("[data-chart=ranked] li")];
    expect(rows.map((r) => [r.getAttribute("data-label"), r.getAttribute("data-value"), r.textContent])).toEqual([["Acme", "118", "1st Acme118 %"], ["Cora", "100", "2nd Cora100 %"], ["Beta", "94", "3rd Beta94 %"]]);
    expect(host.querySelectorAll("[data-part=middle]")).toHaveLength(3);
    expect(host.querySelectorAll("[data-part=half]")).toHaveLength(3);
    expect(host.querySelector("p")!.textContent).toBe("The dark line is the middle (100 %). The shaded stretch is the middle half, 97 % to 109 %.");
  });

  it("draws no shade for the middle half where there is none, and a bar below zero from zero to the left", async () => {
    const unit = { name: "Margin", unit: "%", unit_position: "after" as const, decimals: 0 };
    await draw([{ kind: "ranked", unit, rows: [{ label: "A", value: 10, place: 1 }, { label: "B", value: -10, place: 2 }], middle: 0, half: null }]);
    expect(host.querySelectorAll("[data-part=half]")).toHaveLength(0);
    expect(host.querySelector("figcaption")!.textContent).toBe("Margin: each peer's place, with the middle");
    expect(host.querySelector("p")!.textContent).toBe("The dark line is the middle (0 %).");
    const bars = [...host.querySelectorAll("[data-chart=ranked] li > span:nth-child(2) > span:not([data-part])")] as HTMLElement[];
    expect(bars.map((b) => [b.style.left, b.style.width])).toEqual([["50.00%", "50.00%"], ["0.00%", "50.00%"]]);
  });
});
