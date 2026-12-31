// Look-ups into an opened Spreadsheet Source file (spec 0147), each built once, and the work a file may cost. A file
// is untrusted: many labels, merged areas or wide headers must end in a hold, never in a page that hangs.
import { labelKey } from "./spreadsheet-reading-cells";
import type { Cell, Sheet } from "./spreadsheet-reading-file";

/** The steps left for one file; `spend` throws once they are used up. */
export type Work = { left: number };

/** A file asked for more work than a real workbook needs. */
export class TooMuchWork extends Error {}

/** Enough for hundreds of Places in a full workbook, and done within seconds. */
export const newWork = (): Work => ({ left: 30_000_000 });

/** Counts steps of work. */
export function spend(work: Work, steps = 1): void {
  work.left -= steps;
  if (work.left < 0) throw new TooMuchWork();
}

type Area = Sheet["merges"][number];
type Areas = { byRow: Map<number, Area[]>; tall: Area[] };

// Areas up to this height are listed under each of their rows; taller ones (a label beside a whole block) are few.
const LISTED_ROWS = 64;

const areas = new WeakMap<Sheet, Areas>();

function areasOf(work: Work, sheet: Sheet): Areas {
  let found = areas.get(sheet);
  if (found) return found;
  found = { byRow: new Map(), tall: [] };
  for (const area of sheet.merges) {
    if (area.r2 - area.r >= LISTED_ROWS) {
      found.tall.push(area);
      continue;
    }
    spend(work, area.r2 - area.r + 1);
    for (let r = area.r; r <= area.r2; r++) {
      const list = found.byRow.get(r);
      if (list) list.push(area);
      else found.byRow.set(r, [area]);
    }
  }
  for (const list of found.byRow.values()) list.sort((a, b) => a.c - b.c);
  areas.set(sheet, found);
  return found;
}

/** The merged area that covers a cell. */
export function merged(work: Work, sheet: Sheet, r: number, c: number): Area | undefined {
  const { byRow, tall } = areasOf(work, sheet);
  const list = byRow.get(r);
  if (list) {
    // The areas of one row do not overlap: the last one that starts at or before `c` is the only candidate.
    let low = 0;
    let high = list.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (list[mid]!.c <= c) low = mid + 1;
      else high = mid;
    }
    const area = list[low - 1];
    if (area && c <= area.c2) return area;
  }
  spend(work, tall.length);
  return tall.find((m) => r >= m.r && r <= m.r2 && c >= m.c && c <= m.c2);
}

const columns = new WeakMap<Sheet, Map<number, Map<number, Cell>>>();

/** The cells of one column, by row. */
export function columnOf(sheet: Sheet, c: number): Map<number, Cell> | undefined {
  let found = columns.get(sheet);
  if (!found) {
    columns.set(sheet, (found = new Map()));
    for (const [r, cells] of sheet.rows) {
      for (const [col, cell] of cells) {
        const column = found.get(col);
        if (column) column.set(r, cell);
        else found.set(col, new Map([[r, cell]]));
      }
    }
  }
  return found.get(c);
}

const lines = new WeakMap<Sheet, Map<string, number[]>>();

/** The positions of a row (or, `down`, a column) that hold something, merged areas included, in order. */
export function filled(work: Work, sheet: Sheet, down: boolean, line: number): number[] {
  let cache = lines.get(sheet);
  if (!cache) lines.set(sheet, (cache = new Map()));
  const key = `${down}|${line}`;
  let found = cache.get(key);
  if (found) return found;
  const own = down ? columnOf(sheet, line) : sheet.rows.get(line);
  const out = new Set(own?.keys());
  spend(work, out.size + 1);
  const { byRow, tall } = areasOf(work, sheet);
  const covering = down ? sheet.merges : [...(byRow.get(line) ?? []), ...tall];
  spend(work, covering.length);
  for (const area of covering) {
    const [from, to, first, last] = down ? [area.c, area.c2, area.r, area.r2] : [area.r, area.r2, area.c, area.c2];
    if (line < from || line > to || !sheet.rows.get(area.r)?.get(area.c)) continue;
    const end = Math.min(last, down ? sheet.lastRow : sheet.lastCol);
    spend(work, Math.max(0, end - first + 1));
    for (let pos = first; pos <= end; pos++) out.add(pos);
  }
  found = [...out].sort((a, b) => a - b);
  cache.set(key, found);
  return found;
}

type Spot = { r: number; c: number; cell: Cell };

const texts = new WeakMap<Sheet, Map<string, Spot[]>>();

/** The text cells of a tab that read as `key` (a `labelKey`), row by row. */
export function textCells(sheet: Sheet, key: string): Spot[] {
  let found = texts.get(sheet);
  if (!found) {
    texts.set(sheet, (found = new Map()));
    for (const [r, cells] of sheet.rows) {
      for (const [c, cell] of cells) {
        if (cell.t !== "s") continue;
        const text = labelKey(cell.s!);
        const list = found.get(text);
        if (list) list.push({ r, c, cell });
        else found.set(text, [{ r, c, cell }]);
      }
    }
  }
  return found.get(key) ?? [];
}
