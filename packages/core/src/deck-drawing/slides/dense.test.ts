import { describe, expect, it } from "vitest";

import { STARTER_THEME } from "../../standard-themes";
import type { CanvasData } from "../../types";
import { drawDeck, type DeckDrawingInput } from "../draw-deck";
import { flatten, type Obj } from "../objects";
import { aimOf, chartDetail, periodColumns } from "./dense";
import { data, DECK, metric, slide, text } from "./test-slides";

const NAMES = ["Revenue", "Margin", "Orders", "Headcount", "Churn", "Leads", "Visits", "Refunds"];
const metrics = NAMES.map((name, i) => metric(i + 1, name, { target_min: i === 0 ? 20 : null, target_max: null }));
const numbers = data(metrics, Object.fromEntries(metrics.map((m, i) => [m.id, [10 + i, 12 + i]])));

const drawn = (slides: DeckDrawingInput["slides"], more: Partial<DeckDrawingInput> = {}, from: CanvasData = numbers) =>
  drawDeck({
    name: "Review",
    design: "compact",
    emphasis: "strong",
    slides,
    data: from,
    theme: STARTER_THEME,
    period: DECK.period,
    date: DECK.date,
    today: DECK.today,
    ...more,
  });
const cells = (objects: Obj[]) => flatten(objects).flatMap((o) => (o.type === "table" ? o.rows.flatMap((r) => r.cells.flatMap((c) => c.body.paras.flatMap((p) => p.runs.map((run) => run.t)))) : []));
/** Every word of each slide, those in tables too. */
const words = (deck: ReturnType<typeof drawn>) => deck.slides.map((s) => [text(s.objects), ...cells(s.objects)].join(" | ").replaceAll("\n", " "));

const all = metrics.map((m) => m.id);
const slides = [slide("summary", all), { ...slide("chart", [1], { target: true }), id: "sl_chart" }, { ...slide("table", [1, 2]), id: "sl_table" }];

describe("the further blocks of a compact deck", () => {
  it("shows seven figures on a summary, the periods and changes of one chart, and a table's earlier periods", () => {
    const [summary, chart, table] = words(drawn(slides));
    expect(summary).toContain("Visits");
    expect(summary).toContain("A summary shows 7 figures");
    for (const word of ["Period", "Gap to target", "Since Aug 26"]) expect(chart).toContain(word);
    for (const word of ["Target", "Off target: 1"]) expect(table).toContain(word);
    expect(table).not.toContain("Before");
  });

  it("shows none of them through a View Link, nor in another design", () => {
    for (const more of [{ viewLink: true }, { design: "band" as const }]) {
      const [summary, chart, table] = words(drawn(slides, more));
      expect(summary).not.toContain("Churn");
      expect(summary).toContain("A summary shows 4 figures");
      for (const word of ["Gap to target", "Since Aug 26"]) expect(chart).not.toContain(word);
      expect(table).toContain("Before");
      expect(table).not.toContain("target: ");
    }
  });

  it("counts in a summary's headline the figures the slide shows", () => {
    const targets = data(
      metrics.map((m) => ({ ...m, target_min: 20 })),
      Object.fromEntries(metrics.map((m, i) => [m.id, [10 + i, 12 + i]])),
    );
    expect(drawn(slides, {}, targets).slides[0]!.headline).toContain("of 7 targets");
    expect(drawn(slides, { design: "band" }, targets).slides[0]!.headline).toContain("of 4 targets");
  });
});

describe("a compact block's figures", () => {
  const write = (v: number) => String(v);

  it("measures no gap to a target of two ends", () => {
    const range = metric(1, "Range", { polarity: "target", target_min: 5, target_max: 9 });
    expect(aimOf(range, data([range], {}), "2026-01-01", write)).toEqual({ words: "5 – 9", value: null });
    expect(aimOf(metrics[1]!, numbers, "2026-01-01", write)).toBeNull();
  });

  it("names the highest and lowest of three values or more", () => {
    const three = data([metrics[1]!], {}, { series: { m2: ["07", "08", "09"].map((month, i) => ({ period: `2026-${month}-01`, value: [5, 9, 7][i]! })) } });
    const detail = chartDetail(metrics[1]!, three, 8, true)!;
    expect(detail.facts.map((f) => [f.label, f.value])).toEqual([
      ["Since Aug 26", "−22.2 %"],
      ["Since Jul 26", "+40.0 %"],
      ["Highest", "9"],
      ["Lowest", "5"],
    ]);
    // Without a target there is no row for one.
    expect(detail.rows.map((r) => r.label)).toEqual(["Value"]);
  });

  it("has nothing for a Metric without a value", () => {
    expect(chartDetail(metrics[0]!, data(metrics, {}), 8, true)).toBeUndefined();
    expect(periodColumns(metrics, data(metrics, {}), 8)).toBeUndefined();
  });

  it("names no earlier period where the newest ones differ", () => {
    expect(periodColumns([metrics[0]!, metrics[1]!], data(metrics, { 1: [1, 2], 2: [1, null] }), 8)).toBeUndefined();
  });

  it("looks back no further than the periods the slide shows, and never more than four", () => {
    const months = ["03", "04", "05", "06", "07", "08", "09"];
    const long = data([metrics[1]!], {}, { series: { m2: months.map((month, i) => ({ period: `2026-${month}-01`, value: i })) } });
    const earlier = (count: number) => periodColumns([metrics[1]!], long, count)!.rows[0]!.earlier;
    expect(earlier(2)).toEqual(["5"]);
    expect(earlier(3)).toEqual(["4", "5"]);
    expect(earlier(8)).toEqual(["2", "3", "4", "5"]);
    // The table slide hands its option on.
    const [table] = words(drawn([{ ...slide("table", [2], { periods: 2 }), id: "sl_table" }], {}, long));
    expect(table).toContain("Aug 26");
    expect(table).not.toContain("Jul 26");
  });
});
