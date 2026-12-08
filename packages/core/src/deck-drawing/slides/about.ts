// The about slide, About these slides (spec 0069; GLOSSARY: Slide Type, Metric, Period): that Ziffr made the slides,
// when, what a change to a file does, and for each Metric the other slides show what kind of source its numbers come
// from, its latest period and a link to it. Visibility: it names only Metrics the viewer sees on the other slides, and
// no person, Feed or email address. The only links are Ziffr's own, built from the configured address and the Metric,
// each asking for sign-in; through a View Link there is no address and so no link, and nothing is said of downloaded
// files. Pure.
import type { CanvasData, Metric } from "../../types";
import type { Measure } from "../measure";
import type { Region, SlideType } from "../slide-type";
import { latestPoint, nameOf, periodWords } from "./listed";
import { FOOT, onOneLine, pagesOf, rowsShown, tableCell } from "./rows";

/** One Metric's row. `href` is null where the slides carry no links. */
export type AboutRow = { name: string; kind: string; latest: string; href: string | null };

/** What an about slide shows. The words stand on the first slide only; `rows` are this slide's, from `from` of `of`. */
export type AboutContent = { words: string[]; rows: AboutRow[]; from: number; of: number };

const HEAD = 36;
/** The least and the most height of a Metric's row: close enough for a usual deck to fit one slide. */
const ROW = 28;
const MOST_ROW = 44;
const TWO_LINES = 38;
/** The first sentence, what the slides are, leads; the rest are the small print. */
const LEAD = 18;
const SIZE = 13;
const KIND = 296;
const LATEST = 150;
/** Wide enough for the link on one line in every font. */
const LINK = 140;

/** Where a Metric's numbers come from, as a kind and never by name. */
function kindOf(metric: Metric) {
  if (metric.formula || metric.total) return "Calculated";
  if (!metric.sources.includes("api")) return "Typed in";
  return metric.sources.length === 1 ? "From a connected system" : "Typed in or from a connected system";
}

/** One Metric's row. */
function rowOf(metric: Metric, data: CanvasData, address: string | null): AboutRow {
  const point = latestPoint(metric, data);
  return {
    name: nameOf(metric),
    kind: kindOf(metric),
    latest: point ? periodWords(metric, data, point.period) : "No value yet",
    href: address ? `${address}/metrics/${encodeURIComponent(metric.slug)}` : null,
  };
}

/** A paragraph's size: the first leads. */
const sizeOf = (paragraph: number) => (paragraph ? SIZE : LEAD);

/** The words as paragraphs, each broken into its lines, and the height they take together. */
function wordsSet(measure: Measure, words: string[], w: number) {
  // A line of small print as wide as the slide is too long to read.
  const set = words.map((p, i) => ({ lines: measure.wrap(p, Math.min(w, i ? 920 : w), { size: sizeOf(i), bold: !i }), size: sizeOf(i) }));
  return { set, height: words.length ? set.reduce((sum, p) => sum + Math.ceil(p.lines.length * p.size * 1.35) + 6, 12) : 0 };
}

/** The table's columns, with room for the link where there is one. */
function columnsOf(rows: AboutRow[], w: number) {
  const rest = rows.some((r) => r.href) ? [KIND, LATEST, LINK] : [KIND, LATEST];
  return [w - rest.reduce((a, b) => a + b, 0), ...rest];
}

/** The height a Metric's row needs: more where any of its words take two lines. */
const needed = (measure: Measure, row: AboutRow, cols: number[]) =>
  [row.name, row.kind, row.latest].every((words, i) => onOneLine(measure, words, cols[i]!, { size: 13, bold: !i })) ? ROW : TWO_LINES;

/** The words, and the table of this slide's Metrics under them. */
function draw(content: AboutContent, { x, y, w, h, pen, measure }: Region) {
  const { set, height: above } = wordsSet(measure, content.words, w);
  let at = y;
  const text = set.map((p, i) => {
    const tall = Math.ceil(p.lines.length * p.size * 1.35);
    const box = pen.text({ x, y: at, w, h: tall }, [p.lines.join("\n")], { size: p.size, bold: !i, color: i ? "muted" : "ink", line: 1.35 });
    at += tall + 6;
    return box;
  });
  if (!content.rows.length) return text;
  const links = content.rows.some((r) => r.href);
  const cols = columnsOf(content.rows, w);
  const headings = ["Metric", "Where it comes from", "Latest period", "Link"].slice(0, cols.length);
  // Spare room is shared out between the rows.
  const need = content.rows.map((row) => needed(measure, row, cols));
  const spare = Math.max(0, Math.min(MOST_ROW - ROW, Math.floor((h - above - HEAD - FOOT - need.reduce((a, b) => a + b, 0)) / content.rows.length)));
  const rows = content.rows.map((row, n) => {
    const high = need[n]! + spare;
    const cells = [row.name, row.kind, row.latest].map((words, i) => tableCell(measure, words, cols[i]!, { bold: !i, color: i === 1 ? "muted" : "ink" }));
    if (!links) return { h: high, cells };
    const link = tableCell(measure, "Open in Ziffr", cols[3]!, { color: "accent" });
    const run = link.body.paras[0]?.runs[0];
    if (run && row.href) run.href = row.href;
    return { h: high, cells: [...cells, link] };
  });
  const head = { h: HEAD, header: true, cells: headings.map((words, i) => tableCell(measure, words, cols[i]!, { header: true })) };
  return [
    ...text,
    pen.table(x, y + above, cols, [head, ...rows], "Where each number comes from"),
    ...rowsShown(pen, { x, y: y + above + HEAD + rows.reduce((sum, r) => sum + r.h, 0) + 4, w }, content.from, rows.length, content.of),
  ];
}

/** About these slides. */
export const about: SlideType<AboutContent> = {
  id: "about",
  section: "About",
  agenda: false,
  wide: true,
  /** What the slides are, and a row for each Metric the other shown slides list. */
  fill(_slide, data, deck) {
    const metrics = deck.listed.flatMap((id) => data.metrics.find((m) => m.id === id) ?? []);
    const rows = metrics.map((m) => rowOf(m, data, deck.address));
    const where = deck.address ? "Where each number comes from is listed below, with a link that asks you to sign in." : "Where each number comes from is listed below.";
    const words = [
      `Ziffr made these slides. They show the numbers as of ${deck.date}.`,
      // A View Link gives no file, so it says nothing of one.
      ...(deck.viewLink ? [] : ["Changes made in a downloaded file stay in the file and do not go back to Ziffr. Creating the slides again makes a new file with current numbers: Ziffr never overwrites a file you may have edited, and your changes are not carried over."]),
      `Charts are drawn as shapes, so numbers are changed in Ziffr.${rows.length ? ` ${where}` : ""}`,
    ];
    return { headline: "About these slides", source: "Ziffr", content: { words, rows, from: 1, of: rows.length } };
  },
  /** The words and as many rows as fit under them, then rows alone. */
  pages(content, region) {
    if (!content.rows.length) return [content];
    const above = wordsSet(region.measure, content.words, region.w).height;
    let from = content.from;
    return pagesOf(content.rows, (row) => needed(region.measure, row, columnsOf(content.rows, region.w)), (page) => region.h - HEAD - FOOT - (page ? 0 : above)).map((rows, page) => {
      const piece = { ...content, words: page ? [] : content.words, rows, from };
      from += rows.length;
      return piece;
    });
  },
  draw,
};
