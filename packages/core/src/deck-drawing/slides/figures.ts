// A Metric's figures as the summary, chart and table slides write them (spec 0069; GLOSSARY: Metric, Period, Target):
// its latest value, the one before, the change, whether it is on target, its values over the last periods and the chart
// of them. Visibility: it reads the data it is given, which `listedData` has cut to the slide's Metrics. Pure.
import { difference } from "../../exact";
import { writeNumber } from "@ziffr/figures";
import { summary, targetFor } from "../../compare";
import { latestOfEach, resolverFrom } from "../../display-periods";
import { compactValue } from "../../format";
import { shiftPeriod, periodLabel } from "../../periods";
import type { CanvasData, Metric } from "../../types";
import { chartFormFor } from "../chart-form";
import { chartTitle, drawChart, type ChartSeries, type ChartSpec } from "../chart";
import type { Box, Obj } from "../objects";
import type { BigFigure, Region, SlideSource } from "../slide-type";
import { afterWord, midLine, nameOf, unitWords } from "./listed";
import { drawParts, noParts, partsOf, type Parts } from "./parts-chart";

/** How many periods a slide shows where its description does not say. */
const PERIODS = 8;

/** The periods a slide's description asks for, kept within what the format allows. */
export function periodCount(slide: SlideSource): number {
  const asked = slide.options.periods;
  return typeof asked === "number" && Number.isInteger(asked) ? Math.min(53, Math.max(2, asked)) : PERIODS;
}

/** A figure with its unit, shortened where it is large. */
const written = (metric: Metric, data: CanvasData, value: number) => compactValue(metric, value, data.numberStyle);

/** A change of a share in percent, in percentage points written out: "+1 point", "−2.5 points". */
export const pointsChange = (metric: Metric, data: CanvasData, abs: number) =>
  writeNumber(abs, metric.decimals, data.numberStyle, { unit: Number(Math.abs(abs).toFixed(metric.decimals)) === 1 ? "point" : "points", side: "after", change: true });

/** A change since the period before: in percent, in points for a share in percent, else as a difference. */
export function changeText(metric: Metric, data: CanvasData, abs: number, pct: number | null | undefined): string {
  if (metric.unit === "%") return pointsChange(metric, data, abs);
  if (typeof pct === "number") return writeNumber(pct, 1, data.numberStyle, { unit: "%", side: "after", change: true });
  return writeNumber(abs, metric.decimals, data.numberStyle, { unit: metric.unit, side: metric.unit_position, change: true });
}

/** A Metric's newest figures, written. A dash stands where there is none. */
export type Figure = {
  name: string;
  unit: string;
  /** The newest period in words; empty without a value. */
  period: string;
  latest: string;
  before: string;
  change: string;
  /** The change with the period it is measured from, as a sentence's end. */
  since: string;
  /** Whether the newest value is on target; null without a target or a value. */
  onTarget: boolean | null;
};

/** A Metric's summary against the period before, from its own values only. A calculated Metric is read as it is kept:
 * a slide is cut to the Metrics it lists, so working the earlier period out again from its inputs would find nothing
 * where they are not listed. Visibility: nothing but this Metric's own values and targets is read. */
export function ownSummary(metric: Metric, data: CanvasData) {
  return summary(metric, resolverFrom([{ ...metric, formula: null }], data.series, data), data.targets[metric.id], {
    keys: ["prev"],
    yearStart: data.yearStart,
    attainmentMethod: data.attainmentMethod,
  });
}

/** The newest figures of a Metric, from the same working as its widgets. */
export function figureOf(metric: Metric, data: CanvasData): Figure {
  const found = ownSummary(metric, data);
  const prev = found.comparisons.find((c) => c.key === "prev" && c.available);
  const change = prev?.abs === undefined ? "–" : changeText(metric, data, prev.abs, prev.pct);
  const previous = found.period ? shiftPeriod(found.period, metric.period, -1) : null;
  return {
    name: nameOf(metric),
    unit: unitWords(metric.unit),
    period: found.period ? periodLabel(found.period, metric.period, data.yearStart) : "",
    latest: found.value === undefined ? "–" : written(metric, data, found.value),
    before: prev?.previous === undefined ? "–" : written(metric, data, prev.previous),
    change,
    since: prev?.abs === undefined || !previous ? "Nothing to compare with yet" : `${change} since ${afterWord(periodLabel(previous, metric.period, data.yearStart))}`,
    onTarget: found.value === undefined ? null : found.onTarget,
  };
}

/** A Metric's value as a slide's large figure, under the Metric and the period; a unit that follows it stands small. */
export function bigValue(metric: Metric, data: CanvasData, value: number, period: string, words?: string): BigFigure {
  const unit = metric.unit_position === "after" && metric.unit !== "%" ? unitWords(metric.unit) : "";
  return { label: `${nameOf(metric)}, ${period}`, value: written(unit ? { ...metric, unit: "" } : metric, data, value), after: unit || undefined, words };
}

/** A Metric's newest value as a slide's large figure, with its change; none without a value. */
export function bigNewest(metric: Metric, data: CanvasData): BigFigure | undefined {
  const figure = figureOf(metric, data);
  const newest = latestOfEach(data.series[metric.slug] ?? []).filter((p) => Number.isFinite(p.value)).at(-1);
  return newest && figure.period ? bigValue(metric, data, newest.value, periodLabel(newest.period, metric.period, data.yearStart), figure.since) : undefined;
}

/** How many of the figures a slide shows are on target, of those that have a target and a value; none where no figure
 * has. It counts only what the slide itself shows. */
export function onTargetCount(figures: Pick<Figure, "onTarget" | "period">[]): BigFigure | undefined {
  const aimed = figures.filter((f) => f.onTarget !== null);
  if (!aimed.length) return undefined;
  const periods = new Set(aimed.map((f) => f.period));
  return {
    label: periods.size === 1 ? `On target, ${aimed[0]!.period}` : "On target, newest values",
    value: String(aimed.filter((f) => f.onTarget).length),
    after: `of ${aimed.length}`,
    words: aimed.length < figures.length ? "Metrics with no target or value are not counted." : undefined,
  };
}

/** Whether a value is on target, in words with a mark every font has. */
export const onTargetWords = (onTarget: boolean | null) => (onTarget === null ? "No target" : onTarget ? "• On target" : "× Off target");

/** A Metric's values over the periods up to its newest one, null where a period has none. */
export type History = { periods: string[]; values: (number | null)[] };

/** The last `count` periods up to `end` (the Metric's newest period with a value, unless said), starting at the first
 * of them that has a value. Empty where none has. */
export function historyOf(metric: Metric, data: CanvasData, count: number, end?: string): History {
  const points = latestOfEach(data.series[metric.slug] ?? []).filter((p) => Number.isFinite(p.value));
  const last = end ?? points.at(-1)?.period;
  if (!last) return { periods: [], values: [] };
  const known = new Map(points.map((p) => [p.period, p.value]));
  const periods = Array.from({ length: count }, (_, i) => shiftPeriod(last, metric.period, i + 1 - count));
  const first = periods.findIndex((p) => known.has(p));
  const shown = first < 0 ? [] : periods.slice(first);
  return { periods: shown, values: shown.map((p) => known.get(p) ?? null) };
}

/** How a chart of a slide draws its Metric. */
export type ChartOptions = {
  /** Say the newest change over the chart: the slide's one main chart. */
  change?: boolean;
  count: number;
  /** The form the slide asks for; left out, `chartFormFor` picks for the Metric. */
  form?: unknown;
  target: boolean;
  /** Write the unit with each value, where nothing else on the slide says it. */
  unit?: boolean;
  /** A Metric whose values fill part of each column. */
  part?: Metric;
  /** A Metric drawn as a line to read the values against. */
  reference?: Metric;
};

/** One chart of a slide: its title, and what is drawn; null where the Metric has no value to draw. */
export type Trend = { title: string; unit: string; spec: ChartSpec | null; /** A chart of the newest Breakdown, instead of one over periods. */ parts?: Parts; empty: string };

/** A period's target as numbers: one, or the two ends of a range. */
export function aimsOf(metric: Metric, data: CanvasData, period: string): number[] {
  const t = targetFor(metric, period, data.targets[metric.id]);
  const number = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v));
  const one = number(t.value);
  const both = [number(t.min), number(t.max)].flatMap((v) => (v === null ? [] : [v]));
  // A range has both ends, which `value` alone does not say.
  const ends = both.length === 2 || one === null ? both : [one];
  return [...new Set(ends)];
}

/** The target of each period drawn over a chart's own periods and named at its end with the newest period's figure:
 * one thin line over columns, stepped where it changes, a dashed line beside a line, two of either for a range. Empty where there is no target. */
export function targetSeries(metric: Metric, data: CanvasData, periods: string[], line: boolean, write: (v: number) => string): ChartSeries[] {
  const aims = periods.map((p) => aimsOf(metric, data, p));
  if (!aims.some((a) => a.length)) return [];
  const newest = aims.at(-1)!;
  const label = newest.length ? `Target ${newest.map(write).join(" – ")}` : "Target";
  const look = line ? ({ color: "muted", as: "line", dash: true, quiet: true } as const) : ({ color: "ink", as: "level", quiet: true } as const);
  const low: ChartSeries = { name: "Target", values: aims.map((a) => a[0] ?? null), ...look };
  if (!aims.some((a) => a.length > 1)) return [{ ...low, endLabel: label }];
  return [low, { name: "Target", values: aims.map((a) => a[1] ?? null), endLabel: label, ...look }];
}

/** Where there is no target, the average of the shown periods as a quiet dashed line. Only for values that go up and
 * down around a level (six or more, the ends closer than half the spread): a steady climb is not read against its
 * middle, and an average of shares would not be the share of the whole. */
export function averageSeries(metric: Metric, values: (number | null)[], write: (v: number) => string): ChartSeries[] {
  const known = values.filter((v): v is number => v !== null);
  if (metric.unit === "%" || known.length < 6) return [];
  if (!(Math.abs(known.at(-1)! - known[0]!) < (Math.max(...known) - Math.min(...known)) / 2)) return [];
  const mean = known.reduce((a, b) => a + b, 0) / known.length;
  return [{ name: "Average", values: values.map(() => mean), color: "muted", as: "line", dash: true, quiet: true, endLabel: `Average ${write(mean)}` }];
}

/** The change of the newest period, for a bracket over a chart: on the same period a year before where the chart shows
 * it, else on the period before. Nothing where either figure is missing. */
export function changeBracket(metric: Metric, data: CanvasData, periods: string[], categories: string[], values: (number | null)[]): ChartSpec["bracket"] {
  const to = values.length - 1;
  const newest = periods[to];
  const yearAgo = newest ? periods.indexOf(newest.replace(/^\d{4}/, (year) => String(Number(year) - 1))) : -1;
  const from = yearAgo >= 0 ? yearAgo : to - 1;
  const [then, now] = [values[from], values[to]];
  if (then === null || then === undefined || now === null || now === undefined) return undefined;
  const abs = difference(now, then);
  const change = changeText(metric, data, abs, then > 0 ? (abs / then) * 100 : null);
  // A change that is written as nothing is not worth a note.
  if (!/[1-9]/.test(change)) return undefined;
  return { from, to, words: `${change} ${yearAgo >= 0 ? "in a year" : `on ${midLine(categories[from]!)}`}` };
}

/** The chart of a Metric over its last periods, the newest standing out. */
export function trendOf(metric: Metric, data: CanvasData, options: ChartOptions): Trend {
  const name = nameOf(metric);
  if (options.form === "ranked" || options.form === "shares") {
    const found = partsOf(metric, data, options.form);
    const title = { title: found ? `${name}, ${found.period}` : name, unit: unitWords(metric.unit), empty: noParts(metric, options.form), spec: null };
    return found ? { ...title, parts: found.parts } : title;
  }
  const { periods, values } = historyOf(metric, data, options.count);
  const title = { title: name, unit: unitWords(metric.unit), empty: `No value of ${name} to chart yet.` };
  if (!periods.length) return { ...title, spec: null };
  // A filled part needs columns, and a reference line reads best against them.
  const line = !options.part && chartFormFor(metric, periods.length, options.form ?? (options.reference ? "columns" : undefined)) === "line";
  const bare = (v: number | null) => (v === null ? null : compactValue(options.unit ? metric : { ...metric, unit: "" }, v, data.numberStyle));
  const series: ChartSeries[] = [
    line
      ? { name, values, color: "accent", words: values.map(bare) }
      : { name, values, color: "past", pointColors: values.map((_, i) => (i === values.length - 1 ? "accent" : "past")), words: values.map(bare) },
  ];
  /** Another Metric over the same periods, named at its end with its newest value. */
  const other = (m: Metric, look: Omit<ChartSeries, "name" | "values" | "endLabel">): ChartSeries => {
    const theirs = historyOf(m, data, periods.length, periods.at(-1));
    const known = new Map(theirs.periods.map((p, i) => [p, theirs.values[i]!]));
    const list = periods.map((p) => known.get(p) ?? null);
    const newest = list.at(-1);
    const label = newest === null || newest === undefined ? `${nameOf(m)}, no value yet` : `${nameOf(m)} ${bare(newest)}`;
    return { name: nameOf(m), values: list, endLabel: label, ...look };
  };
  if (options.part) series.push(other(options.part, { color: "accent", pointColors: values.map(() => "accent") }));
  if (options.reference) series.push(other(options.reference, { color: "ink", as: "line", dash: true }));
  if (options.part) series[0] = { ...series[0]!, color: "neutral2", pointColors: undefined };
  const write = (v: number) => bare(v)!;
  let targets = options.target ? targetSeries(metric, data, periods, line, write) : [];
  // A target that is the line the values are read against (a quota that is the target) is drawn once, under one name.
  const at = series.findIndex((s) => options.reference && s.name === nameOf(options.reference) && s.as === "line");
  const aim = targets.length === 1 ? targets[0]!.values : null;
  if (at >= 0 && aim && aim.at(-1) != null && aim.every((v, i) => v === null || v === series[at]!.values[i])) {
    series[at] = { ...series[at]!, endLabel: `${series[at]!.name} and target ${write(aim.at(-1)!)}` };
    targets = [];
  }
  series.push(...targets);
  if (!targets.length && !line && !options.part && !options.reference) series.push(...averageSeries(metric, values, write));
  const categories = periods.map((p) => periodLabel(p, metric.period, data.yearStart, true).replaceAll(" ", "\u00a0"));
  return {
    ...title,
    spec: {
      bracket: options.change ? changeBracket(metric, data, periods, categories, values) : undefined,
      kind: line ? "line" : "columns",
      // A period stays on one line ("May 26"): a narrow chart then names every n-th period instead of wrapping each.
      categories,
      series,
      alt: `${name} over ${periods.length === 1 ? "one period" : `${periods.length} periods`}`,
    },
  };
}

/** A chart under its title in a box, or the sentence that there is nothing to chart. */
export function drawTrend(trend: Trend, box: Box, region: Region, match: Pick<ChartSpec, "endRoom"> = {}): Obj[] {
  if (trend.parts) return drawParts(trend.parts, trend.title, trend.unit, box, region);
  const { pen, measure } = region;
  return [...chartTitle(pen, measure, box, trend.title, trend.unit), ...drawPlot(trend, chartUnder(box), region, match)];
}

/** A trend's chart without its title, for where a card already names it; the words for an empty one in its place. */
export function drawPlot(trend: Trend, box: Box, region: Region, match: Pick<ChartSpec, "endRoom"> = {}): Obj[] {
  const { pen, measure } = region;
  if (trend.spec) return [drawChart(pen, measure, box, { ...trend.spec, ...match }).object];
  const words = measure.fit(trend.empty, box.w, { size: 16 }, 3);
  return [pen.text({ ...box, h: Math.min(72, box.h) }, [words], { size: 16, color: "muted" })];
}

const chartUnder = (box: Box): Box => ({ x: box.x, y: box.y + 32, w: box.w, h: box.h - 32 });

/** Charts side by side, read as one: the same room for names, so their columns are as wide. */
export function drawTrends(trends: Trend[], boxes: Box[], region: Region): Obj[] {
  const { pen, measure } = region;
  const endRoom = Math.max(0, ...trends.flatMap((t, i) => (t.spec ? [drawChart(pen, measure, chartUnder(boxes[i]!), t.spec).endRoom] : [])));
  return trends.flatMap((t, i) => drawTrend(t, boxes[i]!, region, { endRoom }));
}
