// How a Dashboard's Widgets are laid out on paper (GLOSSARY: Dashboard, Widget): reading order, rows of at most twelve
// columns, and a Section's heading kept with the first row under it.
import type { Widget } from "@ziffr/core/types";

/** A Widget on paper: its columns of twelve, its height in pixels (none: as tall as what it says). */
export type PrintCard = { widget: Widget; span: number; height: number | undefined; grows: boolean };

/** Templates whose content is a list or table: as long as it is, over several pages if need be. */
const GROWS = new Set(["note", "section", "variance-table", "overdue-board", "what-changed", "scoreboard", "cohort", "streak"]);

/** The least and most height of a chart or number card: the most fits a landscape page. */
const MIN = 264;
const MAX = 500;

const card = (widget: Widget): PrintCard => {
  const template = widget.template as string;
  const grows = GROWS.has(template) || template.startsWith("goal");
  // Thirds stay thirds; quarters go two by two, as a quarter of a page is too narrow for a number with its comparisons.
  // A Goals heatmap has eight periods beside the names: half a page would push the newest ones out of the card.
  const span = template === "section" || template === "goals-heatmap" || widget.w > 6 ? 12 : widget.w === 4 ? 4 : 6;
  return { widget, span, grows, height: grows ? undefined : Math.min(MAX, Math.max(MIN, widget.h * 44)) };
};

/** The blocks of rows. A block is kept on one page; only one taller than a page is split (print.css). */
export function printRows(widgets: Widget[]): PrintCard[][][] {
  const rows: PrintCard[][] = [];
  let room = 0;
  for (const c of [...widgets].sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id).map(card)) {
    const section = (c.widget.template as string) === "section";
    if (c.span > room || section) rows.push([]);
    rows[rows.length - 1].push(c);
    room = section ? 0 : (c.span > room ? 12 : room) - c.span;
  }
  const blocks: PrintCard[][][] = [];
  let heading: PrintCard[][] = [];
  for (const row of rows) {
    if ((row[0].widget.template as string) === "section") heading.push(row);
    else {
      blocks.push([...heading, row]);
      heading = [];
    }
  }
  if (heading.length) blocks.push(heading);
  return blocks;
}
