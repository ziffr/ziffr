// The workbook inside a chart (spec 0118, ticket 1): the cells a chart shows are written so "Edit data" in PowerPoint
// shows the same figures as the chart. Cells are written as numbers or plain text, never as formulas; a chart whose
// cells are calculated is left. Every other cell and sheet stays in the workbook as it was.

import { readPart, writePart, type Parts } from "./package";
import { relations, relationsName } from "./slides";
import { all, child, children, escapeXml, parseXml, path, remove, setAttribute, setInner, splice, type Element, type Splice } from "./xml";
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

/** Whether any formula of the workbook names table columns, as in "Table1[Sales]"; renaming one would break it. */
function namesColumns(book: Parts): boolean {
  const formula = /<(\w+:)?(f|definedName|calculatedColumnFormula)\b[^<>]*>[^<]*\[/;
  return [...book.keys()].some((name) => /^xl\/(workbook|worksheets\/[^/]+|tables\/[^/]+)\.xml$/i.test(name) && formula.test(readPart(book, name)!));
}

/** A header cell of a table is also the column's name: the table parts with the new names, or null when the cells cannot
 * be names (empty, a number, twice the same) or a formula uses the old ones. */
function renameColumns(book: Parts, sheet: string, cells: Cell[]): [string, string][] | null {
  const changed: [string, string][] = [];
  for (const relation of relations(book, sheet).values()) {
    const source = !relation.external && relation.type.endsWith("/table") ? readPart(book, relation.target) : null;
    if (!source) continue;
    const table = parseXml(source);
    const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(table.attrs.ref ?? "");
    if (!m || table.attrs.headerRowCount === "0") continue;
    const first = columnNumber(m[1]);
    const header = cells.filter((c) => c.row === Number(m[2]) && c.column >= first && c.column <= columnNumber(m[3]));
    if (!header.length) continue;
    const columns = children(child(table, "x:tableColumns"), "x:tableColumn");
    const names = columns.map((c) => c.attrs.name ?? "");
    const splices: Splice[] = [];
    for (const cell of header) {
      const at = cell.column - first;
      const name = cell.value;
      if (!columns[at] || typeof name !== "string" || !name.trim() || name.length > 255 || /[\u0000-\u001f]/.test(name)) return null;
      if (name === names[at]) continue;
      names[at] = name;
      splices.push(setAttribute(source, columns[at], "name", name));
    }
    if (!splices.length) continue;
    if (new Set(names.map((n) => n.toLowerCase())).size !== names.length || namesColumns(book)) return null;
    changed.push([relation.target, splice(source, splices)]);
  }
  return changed;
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
function blocked(sheetData: Element, cells: Cell[]): LeftReason | null {
  const rows = children(sheetData, "x:row");
  if (rows.some((r) => !r.attrs.r || children(r, "x:c").some((c) => !c.attrs.r))) return "unreadable-chart";
  const wanted = new Set(cells.map((c) => `${columnLetters(c.column)}${c.row}`));
  return rows.some((r) => children(r, "x:c").some((c) => wanted.has(c.attrs.r) && child(c, "x:f"))) ? "formula-workbook" : null;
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
    const reason = blocked(sheetData, cells);
    if (reason) return { reason };
    // The same cell may be named twice (categories shared by every series); the last one stands.
    const once = new Map(cells.map((c) => [`${c.column}:${c.row}`, c]));
    const tables = renameColumns(book, part, [...once.values()]);
    if (!tables) return { reason: "unreadable-chart" };
    changed.push([part, writeSheet(source, sheetData, [...once.values()])], ...tables);
  }
  return { commit: () => changed.forEach(([part, text]) => writePart(book, part, text)) };
}

/** A reference into another workbook, as in "[1]Sheet1!A1". A table's column has the table's name before the bracket,
 * or, as in "Table1[[#This Row],[2026]]", stands between the brackets and separators of such a reference; no reference
 * into another workbook is followed by one of those, as its sheet or "!" comes next. */
const OUTSIDE = /(?<![\p{L}\p{N}_.\]])(?!(?<=[[,:]\s*)\[\d+\]\s*[\],:])\[\d+\]/u;

/** Removes the elements `gone` picks from one XML part; true when there were any. */
function drop(book: Parts, name: string, gone: (root: Element) => Element[]): boolean {
  const source = readPart(book, name);
  if (!source) return false;
  const found = gone(parseXml(source));
  if (found.length) writePart(book, name, splice(source, found.map(remove)));
  return found.length > 0;
}

/** The cells' formulas that read another workbook, those that share one included. */
function outsideFormulas(sheet: Element): Element[] {
  const shared = new Set<string>();
  return all(sheet, "x:f").filter((f) => {
    const { t, si } = f.attrs;
    if (OUTSIDE.test(f.text)) {
      if (t === "shared") shared.add(si);
      return true;
    }
    return t === "shared" && !f.text && shared.has(si);
  });
}

/** Breaks a workbook's links to other workbooks: a formula that reads one leaves its last figure behind, a name that does
 * reads #REF!, and the link parts, with the other file's path and the figures kept from it, are taken out. False when the
 * workbook has no such link. */
export function unlinkWorkbook(book: Parts): boolean {
  const linked = [...relations(book, "xl/workbook.xml").values()].filter((r) => r.type.endsWith("/externalLink"));
  if (!linked.length) return false;
  const gone = new Set(linked.flatMap((r) => (r.target ? [r.target, relationsName(r.target)] : [])));
  const source = readPart(book, "xl/workbook.xml")!;
  const root = parseXml(source);
  const names = all(root, "x:definedName").filter((n) => OUTSIDE.test(n.text));
  writePart(book, "xl/workbook.xml", splice(source, [...all(root, "x:externalReferences").map(remove), ...names.map((n) => setInner(source, n, "#REF!"))]));
  let formulas = false;
  for (const name of [...book.keys()]) if (/^xl\/worksheets\/[^/]+\.xml$/i.test(name)) formulas = drop(book, name, outsideFormulas) || formulas;
  // The calculation chain names every formula's cell; Excel repairs a file whose chain names one that is gone.
  const chain = formulas ? [...relations(book, "xl/workbook.xml").values()].find((r) => r.type.endsWith("/calcChain"))?.target : undefined;
  if (chain) gone.add(chain);
  const dropped = chain ? /\/(externalLink|calcChain)$/ : /\/externalLink$/;
  drop(book, relationsName("xl/workbook.xml"), (rels) => all(rels, "rel:Relationship").filter((r) => dropped.test(r.attrs.Type ?? "")));
  for (const name of gone) book.delete(name);
  drop(book, "[Content_Types].xml", (types) => all(types, "types:Override").filter((o) => gone.has((o.attrs.PartName ?? "").replace(/^\//, ""))));
  return true;
}
