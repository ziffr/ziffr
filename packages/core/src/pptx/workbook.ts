// The workbook inside a chart (spec 0118, ticket 1): the cells a chart shows are written so "Edit data" in PowerPoint
// shows the same figures as the chart. Cells are written as numbers or plain text, never as formulas; a chart whose
// cells are calculated is left. Every other cell and sheet stays in the workbook as it was.

import { readPart, writePart, type Parts } from "./package";
import { relations } from "./slides";
import { all, child, children, escapeXml, parseXml, path, setInner, splice, type Element } from "./xml";
import type { LeftReason } from "./places";

/** New content for the cells a range names, in its order; null empties a cell. */
export type RangeWrite = { ref: string; values: (string | number | null)[] };

/** One cell: column from 1 and row from 1. */
type Cell = { column: number; row: number; value: string | number | null };

/** "B" as 2. */
function columnNumber(letters: string): number {
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
}

/** 2 as "B". */
function columnLetters(column: number): string {
  return column > 26 ? columnLetters(Math.floor((column - 1) / 26)) + columnLetters(((column - 1) % 26) + 1) : String.fromCharCode(64 + column);
}

const REF = /^(?:'((?:[^']|'')+)'|([^'!(),]+))!\$?([A-Z]{1,3})\$?(\d{1,7})(?::\$?([A-Z]{1,3})\$?(\d{1,7}))?$/;

/** The sheet and cells of "Sheet1!$B$2:$B$5"; null unless it is one row or one column of the expected length. */
function cellsOf(write: RangeWrite): { sheet: string; cells: Cell[] } | null {
  const m = REF.exec(write.ref);
  if (!m) return null;
  const [column, row] = [columnNumber(m[3]), Number(m[4])];
  const [lastColumn, lastRow] = m[5] ? [columnNumber(m[5]), Number(m[6])] : [column, row];
  const across = lastColumn - column;
  const down = lastRow - row;
  if (across < 0 || down < 0 || (across && down) || across + down + 1 !== write.values.length) return null;
  const cells = write.values.map((value, i) => ({ column: column + (across ? i : 0), row: row + (down ? i : 0), value }));
  return { sheet: (m[1]?.replace(/''/g, "'") ?? m[2]) || "", cells };
}

/** The part of each sheet by its name. */
function sheetsOf(book: Parts): Map<string, string> {
  const source = readPart(book, "xl/workbook.xml");
  if (!source) return new Map();
  const rels = relations(book, "xl/workbook.xml");
  return new Map(all(parseXml(source), "x:sheet").map((s) => [s.attrs.name, rels.get(s.attrs["r:id"])?.target ?? ""]));
}

/** Whether a cell is in the header row of a table, where its text is also the column's name. */
function inTableHeader(book: Parts, sheet: string, cells: Cell[]): boolean {
  return [...relations(book, sheet).values()].some((relation) => {
    const source = !relation.external && relation.type.endsWith("/table") ? readPart(book, relation.target) : null;
    if (!source) return false;
    const table = parseXml(source);
    const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(table.attrs.ref ?? "");
    if (!m || table.attrs.headerRowCount === "0") return false;
    return cells.some((c) => c.row === Number(m[2]) && c.column >= columnNumber(m[1]) && c.column <= columnNumber(m[3]));
  });
}

/** One cell as XML; `prefix` is the sheet's own, and the cell keeps its style. */
function cellXml(prefix: string, cell: Cell, style: string | undefined): string {
  const head = `<${prefix}c r="${columnLetters(cell.column)}${cell.row}"${style ? ` s="${escapeXml(style)}"` : ""}`;
  if (cell.value === null) return `${head}/>`;
  if (typeof cell.value === "number") return `${head}><${prefix}v>${cell.value}</${prefix}v></${prefix}c>`;
  return `${head} t="inlineStr"><${prefix}is><${prefix}t xml:space="preserve">${escapeXml(cell.value)}</${prefix}t></${prefix}is></${prefix}c>`;
}

const columnOf = (c: Element) => columnNumber(/^[A-Z]*/.exec(c.attrs.r ?? "")![0]);

/** One row with the new cells in their places. */
function rowXml(source: string, prefix: string, number: number, row: Element | undefined, cells: Cell[]): string {
  const written = new Map<number, string>();
  for (const c of children(row, "x:c")) written.set(columnOf(c), source.slice(c.start, c.end));
  for (const cell of cells) {
    const old = children(row, "x:c").find((c) => columnOf(c) === cell.column);
    if (old || cell.value !== null) written.set(cell.column, cellXml(prefix, cell, old?.attrs.s));
  }
  const inner = [...written].sort((a, b) => a[0] - b[0]).map(([, xml]) => xml).join("");
  if (!row) return inner ? `<${prefix}row r="${number}">${inner}</${prefix}row>` : "";
  const rest = row.children.filter((c) => c.name !== "x:c").map((c) => source.slice(c.start, c.end));
  const edit = setInner(source, row, inner + rest.join(""));
  return splice(source.slice(row.start, row.end), [{ ...edit, start: edit.start - row.start, end: edit.end - row.start }]);
}

/** A sheet's XML with the cells written; rows and cells that did not exist are added in order. */
function writeSheet(source: string, sheetData: Element, cells: Cell[]): string {
  const prefix = sheetData.tag.slice(0, sheetData.tag.indexOf(":") + 1);
  const rows = new Map(children(sheetData, "x:row").map((r) => [Number(r.attrs.r), r]));
  const numbers = [...new Set([...rows.keys(), ...cells.map((c) => c.row)])].sort((a, b) => a - b);
  const byRow = new Map<number, Cell[]>();
  for (const cell of cells) byRow.set(cell.row, [...(byRow.get(cell.row) ?? []), cell]);
  const inner = numbers.map((number) => {
    const row = rows.get(number);
    const mine = byRow.get(number) ?? [];
    return mine.length ? rowXml(source, prefix, number, row, mine) : source.slice(row!.start, row!.end);
  });
  return splice(source, [setInner(source, sheetData, inner.join(""))]);
}

/** Why the cells of a sheet cannot be written, or null when they can. */
function blocked(book: Parts, sheet: string, sheetData: Element, cells: Cell[]): LeftReason | null {
  const rows = children(sheetData, "x:row");
  if (rows.some((r) => !r.attrs.r || children(r, "x:c").some((c) => !c.attrs.r))) return "unreadable-chart";
  const wanted = new Set(cells.map((c) => `${columnLetters(c.column)}${c.row}`));
  if (rows.some((r) => children(r, "x:c").some((c) => wanted.has(c.attrs.r) && child(c, "x:f")))) return "formula-workbook";
  return inTableHeader(book, sheet, cells) ? "unreadable-chart" : null;
}

/** How to write the ranges into an opened workbook, or why they cannot be. Nothing changes until `commit` is called. */
export function fillWorkbook(book: Parts, writes: RangeWrite[]): { commit: () => void } | { reason: LeftReason } {
  const sheets = sheetsOf(book);
  const bySheet = new Map<string, Cell[]>();
  for (const write of writes) {
    const found = cellsOf(write);
    const part = found && sheets.get(found.sheet);
    if (!found || !part) return { reason: "unreadable-chart" };
    bySheet.set(part, [...(bySheet.get(part) ?? []), ...found.cells]);
  }
  const changed: [string, string][] = [];
  for (const [part, cells] of bySheet) {
    const source = readPart(book, part);
    const sheetData = source ? path(parseXml(source), "x:sheetData") : undefined;
    if (!source || !sheetData) return { reason: "unreadable-chart" };
    const reason = blocked(book, part, sheetData, cells);
    if (reason) return { reason };
    // The same cell may be named twice (categories shared by every series); the last one stands.
    const once = new Map(cells.map((c) => [`${c.column}:${c.row}`, c]));
    changed.push([part, writeSheet(source, sheetData, [...once.values()])]);
  }
  return { commit: () => changed.forEach(([part, text]) => writePart(book, part, text)) };
}
