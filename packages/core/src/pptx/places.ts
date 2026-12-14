// What a caller of the PowerPoint filling asks for and gets back (spec 0118, ticket 1). A "place" is one spot in the
// uploaded file: a stretch of text in a shape or a table cell, or the data of one chart. The spec's words for a mapped
// place (Fill Spot) and the finished file (Filled Copy) reach the glossary with ticket 5. Numbers and periods are
// written by @ziffr/figures, so a filled file reads like the rest of Ziffr.

import { writeNumber, writePeriod } from "@ziffr/figures";

/** The shape of a number as it stands in the file: "€ 4.2m" is before "€ ", after "m", scale 1e6, one decimal. */
export type NumberFormat = {
  decimals: number;
  /** A Number Style of @ziffr/figures, such as "1.234,5". */
  style: string;
  before?: string;
  after?: string;
  /** The value is divided by this first. */
  scale?: number;
  /** False writes the digits without thousands marks, as "3357". */
  group?: boolean;
  /** Write "+" for more, as for a change. */
  change?: boolean;
  minus?: string;
};

/** A period to name, as `writePeriod` takes it. */
export type PeriodValue = { start: string; span: string; yearStart: number; short?: boolean };

/** What to put into a text place; a null number is written "n/a", never the old figure. */
export type TextValue = { number: number | null; format: NumberFormat } | { period: PeriodValue } | { text: string };

/** A stretch of one paragraph's text: `start` counts characters, `old` is what stood there when the place was chosen. */
type Stretch = { slide: number; shape: string; paragraph: number; start: number; old: string; value: TextValue };

/** A place in a text box or placeholder. `slide` counts from 1 in the order shown; `shape` is the shape's id. */
export type TextPlace = Stretch & { kind: "text" };

/** A place in a table cell; `row` and `column` count from 0, merged cells included. */
export type CellPlace = Stretch & { kind: "cell"; row: number; column: number };

/** New data for one classic chart; it keeps its number of points and series. */
export type ChartPlace = {
  kind: "chart";
  slide: number;
  shape: string;
  /** One name per point, for every series; left out, the names stay. */
  categories?: (string | { period: PeriodValue })[];
  /** By the series' `c:idx`; a null is a gap, and in a pie or stacked chart clears the whole chart. */
  series: { index: number; values: (number | null)[] }[];
};

/** One place to fill. */
export type Place = TextPlace | CellPlace | ChartPlace;

/** Why a place was left as it was. */
export type LeftReason =
  | "no-such-place"
  | "text-changed"
  | "already-filled"
  | "automatic-field"
  | "line-break"
  | "fallback-copy"
  | "picture"
  | "smartart"
  | "embedded-object"
  | "think-cell"
  | "newer-chart"
  | "chart-kind"
  | "linked-workbook"
  | "no-workbook"
  | "formula-workbook"
  | "grouped-categories"
  | "chart-shape"
  | "unreadable-chart";

/** What a person should know about a filled place. */
export type FillWarning = "longer" | "mixed-format" | "label-made-automatic" | "pivot-link-removed" | "chart-cleared" | "workbook-link-removed" | "outside-axis";

/** What happened to one place. */
export type Outcome = { filled: true; warnings: FillWarning[] } | { filled: false; reason: LeftReason };

/** An outcome for a place left as it was. */
export function left(reason: LeftReason): Outcome {
  return { filled: false, reason };
}

const MAX_TEXT = 1000;

/** The shape a number is written in where the person has set none: that of the old text, except for a change. A change
 * carries its sign, and a change in percent is written as percent ("+4.2%") whatever stood there before. */
export function defaultFormat(old: NumberFormat, change?: "difference" | "percent"): NumberFormat {
  if (!change) return old;
  if (change === "difference" || /^\s?%$/.test(old.after ?? "")) return { ...old, change: true };
  return { decimals: 1, style: old.style, after: "%", change: true, ...(old.minus ? { minus: old.minus } : {}) };
}

/** The characters that go into the file for a value. */
export function writeValue(value: TextValue): string {
  if ("text" in value) return value.text.slice(0, MAX_TEXT);
  if ("period" in value) {
    const p = value.period;
    return writePeriod(p.start, p.span, p.yearStart, p.short).slice(0, MAX_TEXT);
  }
  const { number, format } = value;
  const scaled = number === null ? NaN : number / (format.scale || 1);
  if (!Number.isFinite(scaled)) return "n/a";
  const unit = (format.before ?? "").slice(0, 20);
  const written = writeNumber(scaled, format.decimals, format.style, { unit, side: "before", change: format.change, minus: format.minus, group: format.group });
  return written + (format.after ?? "").slice(0, 20);
}
