// Tables of a slide (spec 0069; GLOSSARY: Slide): one way a cell is set, how wide a column of figures is, which rows
// go on which slide, and the words that say so. Shared by the slide types that draw a table. Pure.
import type { Measure } from "../measure";
import { textBody, type Cell, type Obj, type Pen } from "../objects";
import type { Role } from "../theme";

/** A cell's room, left and right of its words together. */
const PADDING = 16;
/** The height of the line under a table that goes on. */
export const FOOT = 24;

type CellLook = { header?: boolean; right?: boolean; fill?: Role; lines?: number; size?: number; bold?: boolean; color?: Role };

/** How a table's headings are set: small spaced capitals, so the figures under them lead. */
export const HEADING = { size: 11, bold: true, caps: true, track: 0.08 } as const;

/** A cell of words in a column this wide: at most two lines, unless said, over a thin rule. */
export function tableCell(measure: Measure, words: string, width: number, { header = false, right = false, fill, lines = 2, size = 13, bold = false, color = "ink" }: CellLook = {}): Cell {
  const setting = header ? HEADING : { size, bold };
  return {
    body: textBody([measure.fit(words, width - PADDING, setting, lines)], {
      ...setting,
      color: header ? "muted" : color,
      align: right ? "right" : "left",
      valign: "middle",
      inset: [8, 2, 8, 2],
      line: 1.2,
    }),
    borderBottom: { color: header ? "ink" : "rule", width: 1 },
    ...(fill ? { fill } : {}),
  };
}

/** Whether words stand on one line of a column this wide: a table sets its names large only where they all do. */
export const onOneLine = (measure: Measure, words: string, width: number, set: { size: number; bold?: boolean }) => measure.wrap(words, width - PADDING, set).length <= 1;

/** The width of a column of figures: what its heading and its widest one need, within these bounds. */
export function figureColumn(measure: Measure, figures: string[], least: number, most: number, set: { size: number; bold?: boolean } = { size: 13 }, heading?: string): number {
  const widest = measure.columnFor(
    [...figures.map((words): [string, { size: number; bold?: boolean }] => [words, set]), ...(heading ? [[heading, HEADING] as [string, typeof HEADING]] : [])],
    PADDING + 4,
  );
  return Math.min(most, Math.max(least, widest));
}

/** The height of each of these rows in this room: they share what is free, up to `most`, so that a short table does
 * not huddle at the top of its slide. */
export const stretched = (room: number, count: number, least: number, most: number) => Math.max(least, Math.min(most, Math.floor(room / Math.max(1, count))));

/** The fewest rows a table's last slide should hold: one row alone reads as a mistake. */
const FEWEST = 3;

/** Rows of these heights shared out over as many slides as they take, in order; a slide holds at least one, and the
 * last takes rows from the one before rather than be left with one or two. */
export function pagesOf<Row>(rows: Row[], height: (row: Row) => number, room: (page: number) => number): Row[][] {
  const pages: Row[][] = [];
  let used = 0;
  for (const row of rows) {
    const h = height(row);
    const page = pages.at(-1);
    if (page && used + h <= room(pages.length - 1)) {
      page.push(row);
      used += h;
    } else {
      pages.push([row]);
      used = h;
    }
  }
  const [before, last] = [pages.at(-2), pages.at(-1)];
  if (before && last) {
    while (last.length < FEWEST && before.length > last.length + 1 && used + height(before.at(-1)!) <= room(pages.length - 1)) {
      used += height(before.at(-1)!);
      last.unshift(before.pop()!);
    }
  }
  return pages;
}

/** Under a table that goes on over several slides, which of its rows these are; nothing under a whole one. */
export function rowsShown(pen: Pen, at: { x: number; y: number; w: number }, from: number, count: number, of: number): Obj[] {
  if (of <= count) return [];
  const words = count === 1 ? `Row ${from} of ${of}` : `Rows ${from} to ${from + count - 1} of ${of}`;
  return [pen.text({ ...at, h: 18 }, [words], { size: 12, color: "muted" })];
}
