import { describe, expect, it } from "vitest";

import { STARTER_THEME } from "../../standard-themes";
import type { BreakdownRow } from "../../types";
import { drawDeck } from "../draw-deck";
import { canBeChart, canBeTable } from "../chart-form";
import { SLIDE_TYPES } from "./index";
import { partFormsFor, partFormsOf, partsOf } from "./parts-chart";
import { data, DECK, metric, SEP, slide, text } from "./test-slides";

const rows = (...values: number[]): BreakdownRow[] => values.map((value, i) => ({ label: `Row ${i + 1}`, value }));
const held = (list: BreakdownRow[], more: Parameters<typeof metric>[2] = {}) =>
  data([metric(1, "Bookings", { aggregation: "sum", ...more })], { 1: [90, 100] }, { breakdowns: { 1: { [SEP]: list } } });

describe("the charts of a Breakdown", () => {
  it("are offered only where the newest Breakdown fits them", () => {
    expect(partFormsOf(metric(1, "Bookings", { aggregation: "sum" }), held(rows(3, 1)))).toEqual(["ranked", "shares"]);
    expect(partFormsOf(metric(1, "Rate", { unit: "%" }), held(rows(3, 1), { unit: "%" }))).toEqual(["ranked"]);
    expect(partFormsOf(metric(1, "Bookings"), held(rows(3, -1)))).toEqual([]);
    expect(partFormsOf(metric(2, "None"), held(rows(3, 1)))).toEqual([]);
  });

  it("ranks the largest first and adds the rest of an amount up as Other", () => {
    const list = rows(1, 2, 3, 4, 5, 6, 7);
    const shares = partsOf(held(list).metrics[0]!, held(list), "shares")!.parts.rows;
    expect(shares.map((r) => r.label)).toEqual(["Row 7", "Row 6", "Row 5", "Row 4", "Other (3 rows)"]);
    expect(shares.reduce((sum, r) => sum + r.value, 0)).toBe(28);
  });

  it("are offered to a slide only where every charted Metric fits and nothing is drawn over periods", () => {
    const d = held(rows(3, 1));
    expect(partFormsFor(slide("chart", [1]), d)).toEqual(["ranked", "shares"]);
    expect(partFormsFor(slide("chart", [1, 9]), d)).toEqual([]);
    expect(partFormsFor({ ...slide("chart", [1]), options: { part: true } }, d)).toEqual([]);
    expect(partFormsFor(slide("gap-table", [1]), d)).toEqual([]);
  });

  it.each(["ranked", "shares"] as const)("draws the %s chart with the rows' words", (form) => {
    const drawn = drawDeck(
      { name: "Review", design: "band", emphasis: "strong", slides: [{ ...slide("chart", [1]), options: { form } }], data: held(rows(3, 1)), theme: STARTER_THEME, period: DECK.period, date: DECK.date, today: DECK.today },
      SLIDE_TYPES,
    );
    expect(text(drawn.slides[0]!.objects)).toContain("Row 1");
  });
});

describe("a switch between a chart and a table", () => {
  it("is offered only where the other one holds the same", () => {
    expect(canBeTable(slide("chart", [1]))).toBe(true);
    expect(canBeTable({ ...slide("chart", [1]), options: { rest: 2 } })).toBe(false);
    expect(canBeChart(slide("table", [1, 2]))).toBe(true);
    expect(canBeChart(slide("table", [1, 2, 3]))).toBe(false);
    expect(canBeChart({ ...slide("table", [1]), options: { cards: true } })).toBe(false);
  });
});
