// The gap table slide (spec 0069; GLOSSARY: Slide Type, Total, Breakdown): two Metrics' Breakdowns side by side, or a row
// for each Metric a Total adds up, each with its difference as a figure and a bar. The figures are those of the gap
// table Slide Element (`gapModel`). Rows that do not fit go on to another slide. Visibility: only the slide's listed
// Metrics are read; a Total that adds up one the slide does not list is not drawn. Pure.
import { gapModel, type GapRow } from "../../slide-figures";
import { chartTitle } from "../chart";
import type { Obj, Row } from "../objects";
import type { Region, SlideSource, SlideType } from "../slide-type";
import type { Role } from "../theme";
import { cannotHeadline, gapHeadline } from "./headlines";
import { type Listed, listedData, midLine, nameOf, NOT_THERE, periodWords, readsMore, sourceOf, unitWords } from "./listed";
import { FOOT, figureColumn, onOneLine, pagesOf, rowsShown, stretched, tableCell } from "./rows";

/** What a gap table slide shows. `rows` are those of this slide, from row `from` of `of`; `low` and `high` are the
 * ends of the bars' scale, the same on every slide the table goes on to. */
export type GapContent = {
  title: string;
  unit: string;
  head: [string, string, string, string];
  rows: GapRow[];
  from: number;
  of: number;
  low: number;
  high: number;
  /** Whether a higher number is the better one; null where neither is. */
  higher: boolean | null;
};

const TITLE = 32;
const HEAD = 40;
const ROW = 36;
/** The tallest a row grows to where the table leaves its slide room. */
const MOST_ROW = 60;
const BARS = 220;

/** Why this table cannot be made from what the slide lists, before any figure is read. */
function refusal(slide: SlideSource, { metrics, data }: Listed): string | null {
  const first = metrics[0]!;
  if (slide.options.total !== true) return metrics.length === 2 ? null : "A gap table sets two Metrics side by side, or shows one Total.";
  if (!first.total) return `${nameOf(first)} is not a Total, so it has no parts to show.`;
  return data.totalLists?.[first.id]?.parts.some((p) => !slide.metrics.includes(p.part)) ? readsMore(nameOf(first)) : null;
}

/** The tone of a difference: good or bad where the Metric says which way is better. */
const toneOf = (gap: number, higher: boolean | null): Role => (higher === null ? "neutral2" : gap > 0 === higher ? "good" : "bad");

/** The title, the table, the differences as bars and, where the table goes on, which rows these are. */
function draw(content: GapContent, { x, y, w, h, pen, measure }: Region): Obj[] {
  // The names and what happened lead; the goal is muted and the difference takes its tone.
  const looks = [{ size: 16, bold: true }, { size: 14, bold: false }, { size: 18, bold: true }, { size: 16, bold: true }];
  const figures = [(r: GapRow) => r.goal, (r: GapRow) => r.actual, (r: GapRow) => r.gapText];
  const numbers = figures.map((of, i) => figureColumn(measure, content.rows.map(of), 124, 200, looks[i + 1], content.head[i + 1]));
  const bars = content.high > content.low ? BARS : 0;
  const cols = [w - bars - numbers.reduce((a, b) => a + b, 0), ...numbers];
  const row = stretched(h - TITLE - HEAD - FOOT, content.rows.length, ROW, MOST_ROW);
  if (!content.rows.every((r) => onOneLine(measure, r.label, cols[0]!, looks[0]!))) looks[0] = { size: 13, bold: true };
  const rows: Row[] = [
    { h: HEAD, header: true, cells: content.head.map((words, i) => tableCell(measure, words, cols[i]!, { header: true, right: i > 0 })) },
    ...content.rows.map((r) => ({
      h: row,
      cells: [r.label, r.goal, r.actual, r.gapText].map((words, i) => {
        const color: Role = i === 1 ? "muted" : i === 3 && r.gap !== null && r.gap !== 0 && content.higher !== null ? toneOf(r.gap, content.higher) : "ink";
        return tableCell(measure, words, cols[i]!, { right: i > 0, color, ...looks[i] });
      }),
    })),
  ];
  const top = y + TITLE;
  const objects: Obj[] = [...chartTitle(pen, measure, { x, y, w }, content.title, content.unit), pen.table(x, top, cols, rows, content.title)];
  if (bars) {
    const left = x + w - bars + 16;
    const at = (v: number) => left + ((v - content.low) / (content.high - content.low)) * (bars - 16);
    const marks: Obj[] = content.rows.flatMap((r, i) => {
      if (r.gap === null || r.gap === 0) return [];
      const tall = Math.round(row * 0.42);
      const box = { x: Math.min(at(0), at(r.gap)), y: top + HEAD + i * row + (row - tall) / 2, w: Math.max(2, Math.abs(at(r.gap) - at(0))), h: tall };
      // A bar never reaches past the scale, also where it is widened to be seen.
      box.x = Math.min(box.x, x + w - box.w);
      return [pen.rect(box, toneOf(r.gap, content.higher), { alt: `${r.label}: ${r.gapText}` })];
    });
    marks.push(pen.line([at(0), top + HEAD], [at(0), top + HEAD + content.rows.length * row], { color: "ink" }));
    objects.push(pen.group("Differences", `The differences of ${content.title} as bars`, marks));
  }
  objects.push(...rowsShown(pen, { x, y: top + HEAD + content.rows.length * row + 4, w }, content.from, content.rows.length, content.of));
  return objects;
}

/** The gap table. */
export const gapTable: SlideType<GapContent> = {
  id: "gap-table",
  section: "Performance",
  wide: true,
  /** The rows of the two Breakdowns or of the Total, and the headline that counts those below. */
  fill(slide, data) {
    const listed = listedData(slide, data);
    if (!listed) return NOT_THERE;
    const { metrics } = listed;
    const first = metrics[0]!;
    const total = slide.options.total === true;
    const cannot = (words: string) => ({ headline: cannotHeadline("gap table", nameOf(first)), source: sourceOf(metrics), cannot: words });
    const why = refusal(slide, listed);
    if (why) return cannot(why);
    const model = gapModel({ kind: "gap-table", total }, { data: listed.data, metrics });
    if (model.denied) return NOT_THERE;
    if (!model.rows.length) return cannot(model.empty ?? model.note ?? "No value to show yet.");
    const against = total ? "target" : nameOf(metrics[1]!);
    const period = model.period && periodWords(first, data, model.period);
    const gaps = model.rows.map((r) => r.gap ?? 0);
    const notes = [model.note, model.more ? `${model.more} more rows are not shown.` : null].filter(Boolean);
    return {
      headline: gapHeadline(
        nameOf(first),
        against,
        model.rows.map((r) => r.gap),
      ),
      source: sourceOf(metrics, period),
      note: notes.join(" ") || undefined,
      content: {
        title: `${nameOf(first)} against ${against}${period ? `, ${midLine(period)}` : ""}`,
        unit: unitWords(model.unit ?? ""),
        head: [model.head.row, model.head.goal, model.head.actual, "Difference"],
        rows: model.rows,
        from: 1,
        of: model.rows.length,
        low: Math.min(0, ...gaps),
        high: Math.max(0, ...gaps),
        higher: first.polarity === "target" ? null : first.polarity === "higher",
      },
    };
  },
  /** As many rows to a slide as the region holds. */
  pages(content, region) {
    let from = content.from;
    return pagesOf(content.rows, () => ROW, () => region.h - TITLE - HEAD - FOOT).map((rows) => {
      const page = { ...content, rows, from };
      from += rows.length;
      return page;
    });
  },
  draw,
};
