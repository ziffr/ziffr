// The wireframe of a dashboard for a card (GLOSSARY: Dashboard, Widget). Pure: from each widget's template and place on
// the 12-column grid to blocks in a fixed 12:5 box. Only geometry and the kind of widget go in and out, never a value,
// a title or a Metric, so what a card draws cannot show more than the person may see (visibility is the product).
import { holdsRating } from "./rating-widget-kinds";

/** The box the blocks are drawn in (a 12:5 viewBox) and the grid it is cut from. */
export const THUMB = { width: 192, height: 80, columns: 12, maxRows: 16, gap: 1.5, maxBlocks: 48 } as const;

/** The few looks a card tells apart: big numbers, charts, lists and tables, Goals and Ratings, and text or anything else. */
export type ThumbKind = "stat" | "chart" | "list" | "goal" | "text";

/** What a widget needs for its block: its template and its place on the grid. */
export type ThumbWidget = { template: string; x: number; y: number; w: number; h: number };
/** One block of the wireframe, in box units (the viewBox's own). */
export type ThumbBlock = { kind: ThumbKind; x: number; y: number; w: number; h: number };

const STAT = new Set(["number", "big-number", "gauge", "progress", "bullet", "scoreboard", "streak"]);
const LIST = new Set(["table", "variance-table", "ranked", "overdue-board", "what-changed", "matrix"]);
const TEXT = new Set(["note", "section", "story", "story-line", "design", "slide", "canvas", "analysis"]);
// Anything else the Views draw is a chart (line, bars, forecast, drivers, heatmap ...), which is what an unknown template most likely is.
/** The kind of look for a widget template. */
export function thumbKind(template: string): ThumbKind {
  if (holdsRating(template)) return "goal";
  if (STAT.has(template)) return "stat";
  if (LIST.has(template)) return "list";
  if (TEXT.has(template)) return "text";
  return "chart";
}

const whole = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.trunc(n) : 0);

/** The blocks of a dashboard, cut after the first `maxRows` rows; the order is by place (top to bottom, left to right),
 * so the same widgets always give the same wireframe. Never a block outside the box. */
export function thumbnailBlocks(widgets: ThumbWidget[]): ThumbBlock[] {
  const { width, height, columns, maxRows, gap, maxBlocks } = THUMB;
  const col = width / columns;
  const out: ThumbBlock[] = [];
  const placed = widgets.map((w) => ({ t: w.template, x: whole(w.x), y: whole(w.y), w: whole(w.w), h: whole(w.h) })).sort((a, b) => a.y - b.y || a.x - b.x || a.t.localeCompare(b.t) || a.w - b.w || a.h - b.h);
  // The rows actually used (at least 4, at most maxRows) fill the box, so a short dashboard is not drawn in a mostly empty frame.
  const used = Math.max(4, Math.min(maxRows, Math.max(0, ...placed.map((p) => Math.max(0, p.y) + Math.max(1, p.h)))));
  const row = height / used;
  for (const p of placed) {
    const x0 = Math.max(0, Math.min(columns - 1, p.x));
    const x1 = Math.max(x0 + 1, Math.min(columns, p.x + Math.max(1, p.w)));
    const y0 = Math.max(0, p.y);
    if (y0 >= used) continue;
    const y1 = Math.min(used, y0 + Math.max(1, p.h));
    out.push({ kind: thumbKind(p.t), x: x0 * col + gap / 2, y: y0 * row + gap / 2, w: (x1 - x0) * col - gap, h: (y1 - y0) * row - gap });
    if (out.length >= maxBlocks) break;
  }
  return out;
}
