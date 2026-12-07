// The table slide (spec 0069; GLOSSARY: Slide Type, Metric, Target): one row for each Metric the slide lists, with its
// latest value, the one before, the change, whether it is on target and its trend. Rows that do not fit go on to
// another slide. Visibility: only the slide's listed Metrics are read. Pure.
import type { Obj, Row } from "../objects";
import type { Region, SlideType } from "../slide-type";
import { boardRow, boardTable, card, questionBox, standingOf, type BoardRow, type Standing } from "./board";
import { periodColumns, standing, STANDING_H, type PeriodColumns } from "./dense";
import { bigNewest, figureOf, historyOf, onTargetWords, periodCount, type Figure, onTargetCount } from "./figures";
import { headlinesOf, subjectOf } from "./headlines";
import { listedData, midLine, nameOf, NOT_THERE, sourceOf } from "./listed";
import { FOOT, figureColumn, rowsShown, tableCell } from "./rows";

/** One Metric's row: its figures and the values its trend is drawn from. */
export type TableRow = Figure & { trend: (number | null)[]; earlier?: string[]; target?: string };

/** What a table slide shows. `rows` are those of this slide, from row `from` of `of`. */
export type TableContent = {
  rows: TableRow[];
  from: number;
  of: number;
  /** A dense design: closer rows, the rows on and off target under them and, where the periods allow, columns for the
   * earlier ones and the target. */
  dense?: { columns?: PeriodColumns };
  /** With figure cards: the cards on top and the rows of the table under them, always on one slide. */
  board?: { cards: { name: string; standing: Standing | null }[]; rows: BoardRow[]; period: string; periods: number; ask?: { heading: string; question: string; text: string } };
};

const HEAD = 40;
const ROW = 52;
const DENSE_ROW = 44;
/** The least width of the names beside the further columns of a dense table. */
const NAME = 220;
const TREND = 132;

const rowHeight = (content: TableContent) => (content.dense ? DENSE_ROW : ROW);

/** The rows of a table, as many to a slide as the region holds. */
const perSlide = (content: TableContent, region: Region) => Math.max(1, Math.floor((region.h - HEAD - FOOT) / rowHeight(content)));

/** One column of figures between the names and the standing: its heading, each row's words and its width. */
type Column = { heading: string; words: string[]; w: number };

/** The columns of figures. A dense table sets the earlier periods before the newest and the target after the change,
 * dropping the oldest until the names have their room; with none left it is set as every other table. */
function columnsOf(content: TableContent, region: Region): Column[] {
  const { rows } = content;
  const column = (heading: string, words: string[], least = 96): Column => ({ heading, words, w: figureColumn(region.measure, [heading, ...words], least, 160) });
  const of = (heading: string, at: "latest" | "before" | "change") => column(heading, rows.map((r) => r[at]));
  const periods = content.dense?.columns;
  if (periods) {
    const after = [column(periods.latest, rows.map((r) => r.latest), 80), column("Change", rows.map((r) => r.change), 80), column("Target", rows.map((r) => r.target ?? "–"), 80)];
    const earlier = periods.earlier.map((heading, i) => column(heading, rows.map((r) => r.earlier?.[i] ?? "–"), 72));
    const used = (list: Column[]) => list.reduce((sum, c) => sum + c.w, 112 + TREND);
    while (earlier.length && region.w - used([...earlier, ...after]) < NAME) earlier.shift();
    if (earlier.length) return [...earlier, ...after];
  }
  return [of("Latest", "latest"), of("Before", "before"), of("Change", "change")];
}

/** A row's trend as a line with its newest value marked; a period without a value leaves a gap. */
function sparkline({ pen }: Region, values: (number | null)[], box: { x: number; y: number; w: number; h: number }): Obj[] {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return [];
  const [low, high] = [Math.min(...known), Math.max(...known)];
  const at = (v: number, i: number): [number, number] => [box.x + (box.w * i) / (values.length - 1), high > low ? box.y + box.h - ((v - low) / (high - low)) * box.h : box.y + box.h / 2];
  const lines = values.slice(1).flatMap((v, i) => {
    const from = values[i];
    return v === null || from === null || from === undefined ? [] : [pen.line(at(from, i), at(v, i + 1), { color: "ink", width: 1.5 })];
  });
  const last = values.at(-1);
  if (last === null || last === undefined) return lines;
  const [x, y] = at(last, values.length - 1);
  return [...lines, pen.shape("ellipse", { x: x - 3, y: y - 3, w: 6, h: 6 }, { fill: "accent" })];
}

/** The table, the trends over its last column and, where it goes on, which rows these are. */
function draw(content: TableContent, region: Region): Obj[] {
  const { x, y, w, pen, measure } = region;
  const columns = columnsOf(content, region);
  const row = rowHeight(content);
  const figures = [...columns.map((c) => c.w), 112];
  const cols = [w - TREND - figures.reduce((a, b) => a + b, 0), ...figures, TREND];
  const headings = ["Metric", ...columns.map((c) => c.heading), "On target", "Trend"];
  const status = columns.length + 1;
  const rows: Row[] = [
    { h: HEAD, header: true, cells: headings.map((words, i) => tableCell(measure, words, cols[i]!, { header: true, right: i > 0 && i < status })) },
    ...content.rows.map((r, n) => {
      // A closer row holds the name on one line.
      const name = tableCell(measure, r.name, cols[0]!, { lines: content.dense ? 1 : 2 });
      const when = r.period ? `${r.unit}, ${midLine(r.period)}` : "No value yet";
      name.body.paras.push({ runs: [{ t: measure.fit(when, cols[0]! - 16, { size: 11 }, 1) }], size: 11, color: "muted" });
      const standingCell = tableCell(measure, onTargetWords(r.onTarget), cols[status]!, { fill: r.onTarget === false ? "badsoft" : undefined });
      const middle = columns.map((c, i) => tableCell(measure, c.words[n]!, cols[i + 1]!, { right: true }));
      return { h: row, cells: [name, ...middle, standingCell, tableCell(measure, "", cols[status + 1]!)] };
    }),
  ];
  const left = x + w - TREND + 12;
  const pad = content.dense ? 12 : 14;
  const trends = content.rows.flatMap((r, i) => sparkline(region, r.trend, { x: left, y: y + HEAD + i * row + pad, w: TREND - 24, h: row - pad * 2 }));
  const end = y + HEAD + content.rows.length * row;
  // Where a dense table leaves room under it, it names the rows off and on target.
  const under = end + FOOT + 12;
  const named = content.dense && y + region.h - under >= STANDING_H ? standing(content.rows, { x, y: under, w }, region) : [];
  return [
    pen.table(x, y, cols, rows, "The figures of each Metric"),
    ...(trends.length ? [pen.group("Trends", "The trend of each Metric as a line", trends)] : []),
    ...rowsShown(pen, { x, y: end + 4, w }, content.from, content.rows.length, content.of),
    ...named,
  ];
}

/** The table of figures. */
export const table: SlideType<TableContent> = {
  id: "table",
  section: "Performance",
  wide: true,
  /** A row for each listed Metric, and the headline the headline rules give for them. */
  fill(slide, data, deck) {
    const listed = listedData(slide, data);
    if (!listed) return NOT_THERE;
    const { metrics } = listed;
    // The first `cards` Metrics are figure cards over a table of the others.
    const cards = typeof slide.options.cards === "number" ? slide.options.cards : 0;
    if (cards) {
      const periods = periodCount(slide);
      // With `repeat` the cards' Metrics have a row too, before or after the others.
      const others = metrics.slice(cards);
      const again = metrics.slice(0, cards);
      const rows = slide.options.repeat === "first" ? metrics : slide.options.repeat === "last" ? [...others, ...again] : others;
      const asked = slide.answers?.[0];
      const board = {
        cards: again.map((m) => ({ name: nameOf(m), standing: standingOf(m, listed.data) })),
        rows: rows.map((m) => boardRow(m, listed.data, periods)),
        period: rows[0]?.period ?? "period",
        periods,
        ask: asked && { heading: typeof slide.options.ask === "string" ? slide.options.ask : "What stands out", question: asked.question, text: asked.text },
      };
      const [headline = ""] = headlinesOf(subjectOf(metrics), listed.data, deck.today);
      return { headline, source: sourceOf(metrics), content: { rows: [], from: 1, of: 0, board } };
    }
    const further = deck.dense ? periodColumns(metrics, listed.data, periodCount(slide)) : undefined;
    const rows: TableRow[] = metrics.map((m, i) => ({ ...figureOf(m, listed.data), trend: historyOf(m, listed.data, periodCount(slide)).values, ...further?.rows[i] }));
    const [headline = "", ...next] = headlinesOf(subjectOf(metrics), listed.data, deck.today);
    const source = sourceOf(metrics);
    // A summary of the same Metrics says the same first: the table then takes the next, or this where there is none.
    const others = [...next, "The figures, Metric by Metric"];
    if (rows.every((r) => !r.period)) return { headline, others, source, cannot: "No value to show yet." };
    const big = rows.length === 1 ? bigNewest(metrics[0]!, listed.data) : onTargetCount(rows);
    const dense = deck.dense ? { columns: further?.columns } : undefined;
    return { headline, others, source, big, content: { rows, from: 1, of: rows.length, dense } };
  },
  /** As many rows to a slide as the region holds. */
  pages(content, region) {
    if (content.board) return [content];
    const most = perSlide(content, region);
    return Array.from({ length: Math.ceil(content.rows.length / most) }, (_, i) => ({
      ...content,
      rows: content.rows.slice(i * most, (i + 1) * most),
      from: content.from + i * most,
    }));
  },
  /** The table, or the cards over it. */
  draw(content, region) {
    const { board } = content;
    if (!board) return draw(content, region);
    const { x, y, w, h } = region;
    const each = (w - 16 * (board.cards.length - 1)) / board.cards.length;
    const { ask } = board;
    const asked = ask ? 144 : 0;
    return [
      ...board.cards.flatMap((c, i) => card(region, { x: x + i * (each + 16), y, w: each, h: 112 }, c.standing, c.name, i === 0)),
      ...boardTable(region, { x, y: y + 132, w, h: h - 132 - asked }, board.rows, board.period, board.periods),
      ...(ask ? questionBox(region, { x, y: y + h - asked + 12, w, h: asked - 22 }, ask.heading, ask.question, ask.text) : []),
    ];
  },
};
