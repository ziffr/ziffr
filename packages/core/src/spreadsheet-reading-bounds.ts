// How large a Spreadsheet Source file (spec 0147) would become once parsed, counted before the parser sees it. The
// parser writes out every repeated cell and every cell of a link's area, so a few bytes can ask for billions of cells.
import { partText, tags } from "./spreadsheet-reading-xml";
import type { WorkbookLimits } from "./spreadsheet-source";

// Parts that the parser matches with patterns over the whole text; no real workbook comes near this.
const STRUCTURE_BYTES = 20 * 1024 * 1024;
const STRUCTURE = /(^|\/)(styles|workbook)\.xml$|\.rels$|^\[content_types\]\.xml$/i;
// Each array formula is compared with every cell of its tab.
const ARRAY_WORK = 200_000_000;
// Excel's own limit of a formula; a longer shared one would be copied into every cell that shares it.
const FORMULA_CHARS = 8192;

type Count = { cells: number; arrays: number };

/** Checks the unpacked parts of an .xlsx or .ods. */
export function zipExcess(entries: Map<string, Uint8Array>, max: WorkbookLimits): boolean {
  const count: Count = { cells: 0, arrays: 0 };
  for (const [name, bytes] of entries) {
    if (STRUCTURE.test(name) && bytes.length > STRUCTURE_BYTES) return true;
    const xml = partText(bytes);
    if (!xlsxPart(xml, count, max)) return true;
    if (/table-cell|数据/.test(xml) && !odsPart(xml, count, max)) return true;
    if (count.cells > max.cells || count.arrays * count.cells > ARRAY_WORK) return true;
  }
  return false;
}

/** The number of cells of an area like "A1:C9"; null when it is not one. */
function area(ref: string): number | null {
  const parts = /^\$?([A-Z]{1,3})\$?(\d{1,7})(?::\$?([A-Z]{1,3})\$?(\d{1,7}))?$/.exec(ref);
  if (!parts) return null;
  const column = (letters: string) => [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0);
  const width = parts[3] ? Math.abs(column(parts[3]) - column(parts[1]!)) + 1 : 1;
  const height = parts[4] ? Math.abs(Number(parts[4]) - Number(parts[2])) + 1 : 1;
  return width * height;
}

function xlsxPart(xml: string, count: Count, max: WorkbookLimits): boolean {
  // The same pattern the parser splits rows into cells with.
  const cellTag = /<(?:[\w.-]+:)?c[\s/>]/g;
  while (cellTag.test(xml)) if (++count.cells > max.cells) return false;
  for (const [link] of xml.matchAll(/<(?:[\w.-]+:)?hyperlink\s[^<>]*>/g)) {
    for (const [, ref] of link.matchAll(/ref\s*=\s*["']?([^"'\s/>]*)/g)) {
      const cells = area(ref!);
      if (cells === null) return false;
      count.cells += cells;
      if (count.cells > max.cells) return false;
    }
  }
  for (const match of xml.matchAll(/<(?:[\w.-]+:)?f\s[^<>]*>/g)) {
    const tag = match[0];
    if (/t\s*=\s*["']array["']/.test(tag)) count.arrays++;
    if (/t\s*=\s*["']shared["']/.test(tag) && !tag.endsWith("/>")) {
      const from = match.index + tag.length;
      const to = xml.indexOf("<", from);
      if ((to < 0 ? xml.length : to) - from > FORMULA_CHARS) return false;
    }
  }
  return true;
}

/** The largest number any attribute of that ending gives, read in both ways the parser reads numbers. */
function repeatOf(attributes: string, ending: RegExp): number {
  let most = 1;
  for (const [, text] of attributes.matchAll(ending)) most = Math.max(most, Number(text) || 0, parseInt(text!, 10) || 0);
  return most;
}

const ROWS = /number-rows-repeated\s*=\s*["']?\s*([^"'\s>]*)/g;
const COLUMNS = /number-columns-repeated\s*=\s*["']?\s*([^"'\s>]*)/g;

function odsPart(xml: string, count: Count, max: WorkbookLimits): boolean {
  if (xml.includes("<!DOCTYPE")) return false;
  let rows = 1;
  for (const tag of tags(xml)) {
    // The parser drops everything after "_" in a tag name.
    const name = tag.name.split("_")[0];
    if (name === "table-row" || name === "行") rows = tag.closing ? 1 : repeatOf(tag.attributes, ROWS);
    else if (tag.closing) continue;
    else if (name === "covered-table-cell") count.cells += repeatOf(tag.attributes, COLUMNS);
    else if (name === "table-cell" || name === "数据") {
      // A self-closing cell is written once at most, however often it is repeated.
      count.cells += tag.empty ? 1 : rows * repeatOf(tag.attributes, COLUMNS);
      if (tag.attributes.includes("number-matrix-")) count.arrays++;
    }
    if (count.cells > max.cells) return false;
  }
  return true;
}

/** Checks the workbook stream of an .xls: link areas and array formulas, and the merge records that are joined one by one. */
export function xlsExcess(stream: Uint8Array, max: WorkbookLimits): boolean {
  const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
  const count: Count = { cells: 0, arrays: 0 };
  let merges = 0;
  for (let at = 0; at + 4 <= stream.length; ) {
    const type = view.getUint16(at, true);
    const length = view.getUint16(at + 2, true);
    const body = at + 4;
    if (body + length > stream.length) break;
    // HLink starts with its area; HLinkTooltip has two bytes before it.
    const ref = type === 0x01b8 ? body : type === 0x0800 ? body + 2 : -1;
    if (ref >= 0 && ref + 8 <= body + length) {
      const rows = view.getUint16(ref + 2, true) - view.getUint16(ref, true) + 1;
      const columns = view.getUint16(ref + 6, true) - view.getUint16(ref + 4, true) + 1;
      count.cells += Math.max(0, rows) * Math.max(0, columns);
    } else if (type === 0x00bd) count.cells += Math.floor(length / 6);
    else if (type === 0x00be) count.cells += Math.floor(length / 2);
    else if ([0x00fd, 0x0203, 0x027e, 0x0006, 0x0204, 0x0205, 0x0201].includes(type)) count.cells++;
    else if (type === 0x0221 || type === 0x0021) count.arrays++;
    else if (type === 0x00e5) merges++;
    if (count.cells > max.cells || merges > 5_000) return true;
    at = body + length;
  }
  return count.arrays * count.cells > ARRAY_WORK;
}
