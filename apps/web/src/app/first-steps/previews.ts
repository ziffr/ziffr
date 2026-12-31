// What the previews of the first Dashboard draw (spec 0151; GLOSSARY: First Steps, Dashboard, Widget). Where a Metric has
// too little history for a look, example figures stand in, in this browser only: nothing of them is saved or sent.
import { periodStart, shiftPeriod } from "@ziffr/core/periods";
import type { CanvasData, Metric } from "@ziffr/core/types";

/** How many periods with a value a chart needs before it shows the person's own. */
const ENOUGH = 3;
const EXAMPLE = [62, 71, 68, 80, 86, 94];

/** Whether this look would show example figures: no number at all, or fewer than a chart needs. */
export function showsExample(look: string, count: number): boolean {
  return count === 0 || (look !== "big-number" && count < ENOUGH);
}

/** How many periods hold a value of the person's own. */
export function periodsWithValue(data: CanvasData, metric: Metric): number {
  return new Set((data.series[metric.slug] ?? []).filter((p) => !p.forecast).map((p) => p.period)).size;
}

/** A copy of the data in which this Metric holds example figures, with none of its own lines beside them. */
export function exampleData(data: CanvasData, metric: Metric, today: Date = new Date()): CanvasData {
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const current = periodStart(day, metric.period, data.yearStart);
  const series = EXAMPLE.map((value, i) => ({ period: shiftPeriod(current, metric.period, i - (EXAMPLE.length - 1)), value }));
  const id = metric.id;
  return {
    ...data,
    series: { ...data.series, [metric.slug]: series },
    targets: { ...data.targets, [id]: [] }, projections: { ...data.projections, [id]: [] }, breakdowns: { ...data.breakdowns, [id]: {} },
    pending: { ...data.pending, [id]: [] }, locked: { ...data.locked, [id]: [] }, openActions: {}, openNotes: {}, soFar: {}, provisional: {}, condensed: {},
  };
}

/** The word for several of a Metric's periods, as in "Add earlier months". */
export function periodsWord(period: Metric["period"]): string {
  return ({ day: "days", week: "weeks", month: "months", quarter: "quarters", year: "years" } as const)[period];
}

/** What a paste into one of the value fields holds: one value per line, the last cell of each, or the cells of one row. */
export function pastedValues(text: string): string[] {
  const lines = text.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
  const cells = lines.length === 1 ? lines[0].split("\t") : lines.map((l) => l.split("\t").pop()!);
  return cells.map((c) => c.trim());
}
