// The table slide (spec 0069; GLOSSARY: Slide Type, Metric, Target): one row for each Metric the slide lists, with its
// latest value, the one before, the change, whether it is on target and its trend. Rows that do not fit go on to
// another slide. Visibility: only the slide's listed Metrics are read. Pure.
import { plain } from "../../formula-tree";
import type { CanvasData, Metric } from "../../types";
import type { Obj, Row } from "../objects";
import type { Region, SlideType } from "../slide-type";
import type { Role } from "../theme";
import { boardRow, boardTable, card, questionBox, standingOf, type BoardRow, type Standing } from "./board";
import { periodColumns, standing, STANDING_H, type PeriodColumns } from "./dense";
import { bigNewest, figureOf, historyOf, onTargetWords, periodCount, type Figure, onTargetCount } from "./figures";
import { headlinesOf, subjectOf } from "./headlines";
import { latestPoint, listedData, midLine, nameOf, NOT_THERE, sourceOf } from "./listed";
import { FOOT, figureColumn, onOneLine, pagesOf, rowsShown, stretched, tableCell } from "./rows";

/** One Metric's row: its figures and the values its trend is drawn from. */
export type TableRow = Figure & { /** "What is behind it": the newest note of the shown period, cut; empty where there is none. */ note?: string; trend: (number | null)[]; earlier?: string[]; target?: string; /** Whether the change is for the better; null where neither way is. */ better?: boolean | null };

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
/** The tallest a row grows to where a table leaves its slide room. */
/** The narrowest region that takes the large type: beside a large figure the names need their room. */
const ROOMY = 1000;
const MOST_ROW = 68;
const MOST_DENSE_ROW = 52;
/** The least width of the names beside the further columns of a dense table. */
const NAME = 220;
const TREND = 132;

/** The width of the "What is behind it" column, and the most of a note it shows. */
const NOTE = 260;
const NOTE_CUT = 120;

const noteOf = (metric: Metric, data: CanvasData) => {
  const period = latestPoint(metric, data)?.period;
  const words = plain((period && data.notes?.[metric.id]?.[period]?.[0]?.words) || "").replace(/\s+/g, " ").trim();
  return words.length > NOTE_CUT ? `${words.slice(0, NOTE_CUT - 1).trimEnd()}…` : words;
};

const hasNotes = (content: TableContent) => content.rows.some((r) => r.note !== undefined);

// A note takes up to 4 lines in its column.
const rowHeight = (content: TableContent) => (hasNotes(content) ? 68 : content.dense ? DENSE_ROW : ROW);

/** One column of figures between the names and the standing: its heading, each row's words and its width. */
type Column = { heading: string; words: string[]; w: number; look?: { size?: number; bold?: boolean; color?: Role }; tones?: Role[] };

/** The tone of a change: good or bad where the Metric says which way is better. */
const changeTone = (row: TableRow): Role => (row.better === true ? "good" : row.better === false ? "bad" : "ink");

/** The columns of figures. A dense table sets the earlier periods before the newest and the target after the change,
 * dropping the oldest until the names have their room; with none left it is set as every other table. */
function columnsOf(content: TableContent, region: Region): Column[] {
  const { rows } = content;
  const column = (heading: string, words: string[], least = 96): Column => ({ heading, words, w: figureColumn(region.measure, words, least, 160, { size: 13, bold: true }, heading) });
  const periods = content.dense?.columns;
  if (periods) {
    // The newest period is bold and the change takes its tone, as in the wider table.
    const latest = column(periods.latest, rows.map((r) => r.latest), 80);
    const change = column("Change", rows.map((r) => r.change), 80);
    const after = [{ ...latest, look: { bold: true } }, { ...change, look: { bold: true }, tones: rows.map(changeTone) }, column("Target", rows.map((r) => r.target ?? "–"), 80)];
    const earlier = periods.earlier.map((heading, i) => column(heading, rows.map((r) => r.earlier?.[i] ?? "–"), 72));
    const used = (list: Column[]) => list.reduce((sum, c) => sum + c.w, 112 + TREND);
    while (earlier.length && region.w - used([...earlier, ...after]) < NAME) earlier.shift();
    if (earlier.length) return [...earlier, ...after];
  }
  // The newest value is what the slide is read for: large and bold, the one before it muted, the change in its tone.
  const roomy = !content.dense && region.w >= ROOMY;
  const set = (heading: string, at: "latest" | "before" | "change", size: number, bold: boolean): Column => {
    // A figure too long for its column leaves its unit to the line under the Metric's name: a figure is never cut.
    const words = rows.map((r) => (r.unit && r[at].endsWith(r.unit) && region.measure.width(r[at], { size, bold }) > 150 ? r[at].slice(0, -r.unit.length).trimEnd() : r[at]));
    return { heading, words, w: figureColumn(region.measure, words, roomy ? 108 : 96, 190, { size, bold }, heading), look: { size, bold, color: at === "before" ? "muted" : "ink" } };
  };
  const [big, small] = roomy ? [18, 14] : [14, 13];
  return [set("Latest", "latest", big, true), set("Before", "before", small, false), { ...set("Change", "change", small, true), tones: rows.map(changeTone) }];
}

/** A row's trend as a line with its newest value marked; a period without a value leaves a gap. */
function sparkline({ pen }: Region, values: (number | null)[], box: { x: number; y: number; w: number; h: number }): Obj[] {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return [];
  const [low, high] = [Math.min(...known), Math.max(...known)];
  const at = (v: number, i: number): [number, number] => [box.x + (box.w * i) / (values.length - 1), high > low ? box.y + box.h - ((v - low) / (high - low)) * box.h : box.y + box.h / 2];
  const lines = values.slice(1).flatMap((v, i) => {
    const from = values[i];
    return v === null || from === null || from === undefined ? [] : [pen.line(at(from, i), at(v, i + 1), { color: "accent", width: 2 })];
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
  // A dense table keeps room under it for the rows on and off target.
  const free = region.h - HEAD - FOOT - (content.dense ? STANDING_H + 12 : 0);
  const row = stretched(free, content.rows.length, rowHeight(content), content.dense ? MOST_DENSE_ROW : MOST_ROW);
  const figures = [...columns.map((c) => c.w), 112];
  // With notes the last column gives the trend's place to the words, so that names and figures keep theirs.
  const notes = hasNotes(content);
  const last = notes ? NOTE : TREND;
  const cols = [w - last - figures.reduce((a, b) => a + b, 0), ...figures, last];
  const headings = ["Metric", ...columns.map((c) => c.heading), "On target", notes ? "What is behind it" : "Trend"];
  const status = columns.length + 1;
  // A name that takes two lines is set smaller, so that a row never grows past its height.
  const large = !content.dense && w >= ROOMY && content.rows.every((r) => onOneLine(measure, r.name, cols[0]!, { size: 16, bold: true }));
  const names = large ? { size: 16, sub: 12 } : { size: content.dense || w < ROOMY ? 13 : 14, sub: 11 };
  const rows: Row[] = [
    { h: HEAD, header: true, cells: headings.map((words, i) => tableCell(measure, words, cols[i]!, { header: true, right: i > 0 && i < status })) },
    ...content.rows.map((r, n) => {
      // A closer row holds the name on one line.
      const name = tableCell(measure, r.name, cols[0]!, { lines: content.dense ? 1 : 2, size: names.size, bold: true });
      const when = r.period ? `${r.unit}, ${midLine(r.period)}` : "No value yet";
      name.body.paras.push({ runs: [{ t: measure.fit(when, cols[0]! - 16, { size: names.sub }, 1), bold: false }], size: names.sub, color: "muted" });
      const tone: Role = r.onTarget === null ? "muted" : r.onTarget ? "good" : "bad";
      const standingCell = tableCell(measure, onTargetWords(r.onTarget), cols[status]!, { bold: r.onTarget !== null, color: tone });
      const middle = columns.map((c, i) => tableCell(measure, c.words[n]!, cols[i + 1]!, { right: true, ...c.look, ...(c.tones ? { color: c.tones[n] } : {}) }));
      const cells = [name, ...middle, standingCell, tableCell(measure, r.note ?? "", cols[status + 1]!, { lines: 4, size: 11 })];
      // A row off target is shaded from end to end.
      return { h: row, cells: r.onTarget === false ? cells.map((cell) => ({ ...cell, fill: "badsoft" as Role })) : cells };
    }),
  ];
  const left = x + w - TREND + 12;
  const pad = content.dense ? 12 : Math.round(row * 0.27);
  const trends = notes ? [] : content.rows.flatMap((r, i) => sparkline(region, r.trend, { x: left, y: y + HEAD + i * row + pad, w: TREND - 24, h: row - pad * 2 }));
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
        // Headings name the rhythm only where every row has it.
        period: rows.every((m) => m.period === rows[0]?.period) ? (rows[0]?.period ?? "") : "",
        periods,
        ask: asked && { heading: typeof slide.options.ask === "string" ? slide.options.ask : "What stands out", question: asked.question, text: asked.text },
      };
      const [headline = ""] = headlinesOf(subjectOf(metrics), listed.data, deck.today);
      return { headline, source: sourceOf(metrics), content: { rows: [], from: 1, of: 0, board } };
    }
    const further = deck.dense ? periodColumns(metrics, listed.data, periodCount(slide)) : undefined;
    const rows: TableRow[] = metrics.map((m, i) => {
      const trend = historyOf(m, listed.data, periodCount(slide)).values;
      const [was, is] = [trend.at(-2), trend.at(-1)];
      const better = m.polarity === "target" || was == null || is == null || was === is ? null : is > was === (m.polarity === "higher");
      const note = slide.options.notes ? noteOf(m, listed.data) : undefined;
      return { ...figureOf(m, listed.data), trend, better, ...further?.rows[i], ...(note === undefined ? {} : { note }) };
    });
    const [headline = "", ...next] = headlinesOf(subjectOf(metrics), listed.data, deck.today);
    const source = sourceOf(metrics);
    // A summary or a chart of the same Metrics says the same first: the table then takes the next, or this where there is none.
    const others = [...next, "The figures, Metric by Metric"];
    if (rows.every((r) => !r.period)) return { headline, others, source, cannot: "No value to show yet." };
    const big = rows.length === 1 ? bigNewest(metrics[0]!, listed.data) : onTargetCount(rows);
    const dense = deck.dense ? { columns: further?.columns } : undefined;
    return { headline, others, source, big, content: { rows, from: 1, of: rows.length, dense } };
  },
  /** As many rows to a slide as the region holds. */
  pages(content, region) {
    if (content.board) return [content];
    let from = content.from;
    return pagesOf(content.rows, () => rowHeight(content), () => region.h - HEAD - FOOT).map((rows) => {
      const page = { ...content, rows, from };
      from += rows.length;
      return page;
    });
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
