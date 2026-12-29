// What a click in a dropped spreadsheet means (spec 0145; GLOSSARY: Metric, Period): the cell's place as tab and
// address, a name from the row's label, and the row's history when the row above it holds months or dates. Pure.

/** One cell of a dropped sheet: what it shows, and what it holds. */
export type GridCell = { text: string; kind: "number" | "text" | "date" | "empty" };
/** One tab of a dropped sheet, row by row from A1. */
export type Grid = { name: string; rows: GridCell[][] };
/** Where a number stands: one cell, or a row of dates with a row of values beside it. */
export type Place = { cell?: string; dates?: string; values?: string };
/** What a click picks. `history` is set when the row has months or dates above it. */
export type Pick = { name: string; cell: string; history: { dates: string; values: string; period: "day" | "week" | "month" | "quarter" | "year" } | null };

const MONTH = /^(jan|feb|mar|mär|apr|may|mai|jun|jul|aug|sep|oct|okt|nov|dec|dez)[a-zä]*\.?[ -]+\d{4}$/i;
const ISO = /^\d{4}-\d{1,2}(-\d{1,2})?$|^\d{1,2}\.\d{1,2}\.\d{4}$/;

// The workflow reads a date cell, or a heading that names a month and its year or a day.
const isDate = (c: GridCell | undefined) => !!c && (c.kind === "date" || (c.kind === "text" && (ISO.test(c.text.trim()) || MONTH.test(c.text.trim()))));

/** A column's letters: 0 is A, 26 is AA. */
export function columnName(c: number): string {
  let letters = "";
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

const tabOf = (name: string) => (/^[A-Za-z0-9_]+$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);
const at = (r: number, c: number) => `${columnName(c)}${r + 1}`;

/** The place of one cell, with its tab: "Summary!F17". */
export const cellAddress = (grid: Grid, r: number, c: number) => `${tabOf(grid.name)}!${at(r, c)}`;

// How far apart the heading's dates are says how often the number comes.
function periodOf(cells: GridCell[]): NonNullable<Pick["history"]>["period"] {
  const times = cells.slice(0, 2).map((c) => Date.parse(c.text.trim().replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, "$3-$2-$1")));
  if (times.length < 2 || times.some(Number.isNaN)) return "month";
  const days = Math.abs(times[1] - times[0]) / 86_400_000;
  return days < 2 ? "day" : days < 20 ? "week" : days < 60 ? "month" : days < 200 ? "quarter" : "year";
}

/** What clicking the cell at row r, column c (from 0) picks; null for a cell that holds no number. */
export function pickAt(grid: Grid, r: number, c: number): Pick | null {
  if (grid.rows[r]?.[c]?.kind !== "number") return null;
  let label = "";
  for (let x = c - 1; x >= 0 && !label; x--) if (grid.rows[r][x]?.kind === "text") label = grid.rows[r][x].text.trim();
  // The nearest row above that holds a date in this column is the heading.
  let head = r - 1;
  while (head >= 0 && !isDate(grid.rows[head]?.[c])) head--;
  let history: Pick["history"] = null;
  if (head >= 0) {
    let from = c, to = c;
    while (from > 0 && isDate(grid.rows[head][from - 1])) from--;
    while (isDate(grid.rows[head][to + 1])) to++;
    to = Math.min(to, from + 365);
    if (to > from) {
      const range = (row: number) => `${tabOf(grid.name)}!${at(row, from)}:${at(row, to)}`;
      history = { dates: range(head), values: range(r), period: periodOf(grid.rows[head].slice(from, to + 1)) };
    }
  }
  if (!label) for (let y = r - 1; y >= 0 && !label; y--) if (grid.rows[y]?.[c]?.kind === "text") label = grid.rows[y][c].text.trim();
  return { name: (label || cellAddress(grid, r, c)).slice(0, 80), cell: cellAddress(grid, r, c), history };
}

const columnIndex = (letters: string) => [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;

/** Whether the cell at row r, column c is part of the place. */
export function inPlace(grid: Grid, place: Place, r: number, c: number): boolean {
  const tab = `${tabOf(grid.name)}!`;
  return [place.cell, place.dates, place.values].some((ref) => {
    if (!ref?.startsWith(tab)) return false;
    const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(ref.slice(tab.length));
    if (!m) return false;
    const [c1, r1] = [columnIndex(m[1]), Number(m[2]) - 1];
    const [c2, r2] = m[3] ? [columnIndex(m[3]), Number(m[4]) - 1] : [c1, r1];
    return r >= r1 && r <= r2 && c >= c1 && c <= c2;
  });
}
