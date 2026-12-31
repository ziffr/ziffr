// How large a Spreadsheet Source file (spec 0147) would become once parsed, counted before the parser sees it. The
// parser writes out every repeated cell and every cell of a link's area, so a few bytes can ask for billions of cells.
// The parser is lenient, so each count reads the file the way the parser does, or refuses what is unusual.
import { byteText, parserAttributes, partText, withoutComments } from "./spreadsheet-reading-xml";
import type { ReadRefusal, WorkbookLimits } from "./spreadsheet-source";

// Parts that the parser matches with patterns over the whole text; no real workbook comes near this.
const STRUCTURE_BYTES = 20 * 1024 * 1024;
const STRUCTURE = /(^|\/)(styles|workbook)\.xml$|\.rels$|^\[content_types\]\.xml$/i;
// Each array formula is compared with every cell of its tab.
const ARRAY_WORK = 200_000_000;
// Excel's own limit of a formula; a longer shared one would be copied into every cell that shares it.
const FORMULA_CHARS = 8192;
// Each cell of a shared formula is written out anew: the longest of them times those cells. Real files stay far below.
const FORMULA_WORK = 200_000_000;
// The longest record of an .xls; a shared formula joined out of several would be copied into every cell that shares it.
const RECORD_BYTES = 8224;
// Merged areas of one .xls, which the parser gathers one record at a time.
const MERGE_RECORDS = 5_000;
const MERGED_AREAS = 200_000;

/** `notes` are comments: each makes a cell on every tab that points to its part. */
type Count = { cells: number; arrays: number; notes: number; shared: number; longest: number };

/** Why the unpacked parts of an .xlsx or .ods are refused, or null. Removes the parts the parser must not see. */
export function zipExcess(entries: Map<string, Uint8Array>, max: WorkbookLimits): ReadRefusal | null {
  const texts = new Map<string, string>();
  for (const [name, bytes] of entries) {
    if (STRUCTURE.test(name) && bytes.length > STRUCTURE_BYTES) return "unpacked_too_large";
    // UTF-16BE is decoded differently from one place of the parser to the next; no program writes it.
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return "unreadable";
    texts.set(name, byteText(bytes));
  }
  const book = tabsOf(texts, max);
  if (typeof book === "string") return book;

  const count: Count = { cells: 0, arrays: 0, notes: 0, shared: 0, longest: 0 };
  // The comparisons array formulas cost: a tab's formulas only meet the cells of that tab.
  let work = 0;
  for (const [name, text] of texts) {
    // Only chart sheets are made into cells, from the numbers a chart keeps; Ziffr reads no charts.
    if (text.includes("<c:numCache>")) {
      entries.delete(name);
      continue;
    }
    const before = { cells: count.cells, arrays: count.arrays };
    if (!xlsxPart(text, count, max)) return "unpacked_too_large";
    // As the parser reads an .ods: without its comments, and only then looked at.
    const plain = withoutComments(partText(entries.get(name)));
    if (/table-cell|数据/.test(plain) && !odsPart(plain, count, max)) return "unpacked_too_large";
    const cells = count.cells + count.notes * book;
    work += (count.arrays - before.arrays) * (count.cells - before.cells);
    // Comments make cells on tabs whose part is not known here, so every array formula is counted against all of them.
    if (cells > max.cells || work + count.arrays * count.notes * book > ARRAY_WORK || count.longest * count.shared > FORMULA_WORK) return "unpacked_too_large";
  }
  return null;
}

// The pattern the parser splits a workbook and its relationships into tags with.
const PARSER_TAG = /<[/?]?[a-zA-Z0-9:_-]+(?:\s+[^"\s?<>/]+\s*=\s*(?:"[^"]*"|'[^']*'|[^'"<>\s=]+))*\s*[/?]?>/g;
const COMMENT_TYPES = [
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments",
  "http://schemas.microsoft.com/office/2017/10/relationships/threadedComment",
];

/** An entry's name as the parser looks names up. */
const entryName = (name: string) => name.replace(/\\/g, "/").replace(/^Root Entry\//i, "").replace(/^\//, "").toLowerCase();

/**
 * How many tabs an .xlsx has (at least 1), or why it is refused. The parser parses a part once for every tab that
 * points to it, so no two tabs may share one, and there may be no more of them than tabs are allowed.
 */
function tabsOf(texts: Map<string, string>, max: WorkbookLimits): number | ReadRefusal {
  const books: { name: string; ids: string[] }[] = [];
  for (const [name, text] of texts) {
    if (!/<(?:\w*:)?sheet[ \r\n]/.test(text)) continue;
    if (text.length > STRUCTURE_BYTES) return "unpacked_too_large";
    const ids: string[] = [];
    let tabs = 0;
    for (const [tag] of withoutComments(text).matchAll(PARSER_TAG)) {
      if (!/^<(?:\w+:)?sheet[ \r\n]/.test(tag)) continue;
      if (++tabs > max.tabs) return "too_many_tabs";
      const attributes = parserAttributes(tag);
      // Without one the parser guesses the tab's part.
      const id = attributes.id || attributes.strRelID;
      // "undefined" is what the parser files a relationship without an Id under.
      if (!id || id === "undefined") return "unreadable";
      ids.push(id);
    }
    if (new Set(ids).size !== ids.length) return "unreadable";
    books.push({ name, ids });
  }

  const names = new Set([...texts.keys()].map(entryName));
  const related = new Map<string, Set<string>>();
  for (const [name, text] of texts) {
    if (!name.toLowerCase().endsWith(".rels")) continue;
    const targets = new Map<string, string>();
    const comments = [0, 0];
    for (const [tag] of withoutComments(text).matchAll(PARSER_TAG)) {
      if (!/^<Relationship[ \r\n]/.test(tag)) continue;
      const attributes = parserAttributes(tag);
      const kind = COMMENT_TYPES.indexOf(attributes.Type ?? "");
      // The parser reads every one of them for its tab; a tab has one of each.
      if (kind >= 0 && ++comments[kind]! > 1) return "unreadable";
      // Google Sheets writes a link to another file with neither an Id nor a Target; no tab can be found through it.
      if (!attributes.Id && attributes.TargetMode === "External" && attributes.Target === undefined) continue;
      if (!attributes.Id) return "unreadable";
      if (attributes.Target !== undefined) targets.set(attributes.Id, attributes.Target);
    }
    related.set(entryName(name), new Set(targets.keys()));
    const directory = name.replace(/_rels\/[\S\s]*$/, "");
    for (const { ids } of books) {
      if (!ids.every((id) => targets.has(id))) continue;
      const parts = new Set<string>();
      for (const id of ids) {
        const target = targets.get(id)!;
        // Escapes and detours, which the parser would undo and no program writes.
        if (/&|_x|\.\.|\/\.\/|\/\//.test(target)) return "unreadable";
        const part = ["xl/" + target.replace(/\/?xl\//, ""), target, directory + target].map(entryName).find((p) => names.has(p));
        if (part === undefined) continue;
        if (parts.has(part)) return "unreadable";
        parts.add(part);
      }
    }
  }
  // The workbook's own relationships, found as the parser finds them, must name every tab; else it guesses the parts.
  for (const { name, ids } of books) {
    const own = entryName(name).replace(/[^/]*$/, (base) => `_rels/${base}.rels`);
    const found = related.get(own) ?? related.get("xl/_rels/workbook.xml.rels");
    if (!ids.every((id) => found?.has(id))) return "unreadable";
  }
  return Math.max(1, ...books.map(({ ids }) => ids.length));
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

/** A tag's bytes as text, as the parser decodes it; null when they are not UTF-8, which it would decode its own way. */
function decoded(tag: string): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(tag, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

function xlsxPart(text: string, count: Count, max: WorkbookLimits): boolean {
  // The same pattern the parser splits rows into cells with.
  const cellTag = /<(?:[\w.-]+:)?c[\s/>]/g;
  while (cellTag.test(text)) if (++count.cells > max.cells) return false;
  for (const [link] of text.matchAll(/<(?:[\w.-]+:)?hyperlink\s[^<>]*>/g)) {
    const tag = decoded(link);
    if (tag === null) return false;
    const ref = parserAttributes(tag).ref;
    if (ref === undefined) continue;
    const cells = area(ref);
    if (cells === null) return false;
    count.cells += cells;
    if (count.cells > max.cells) return false;
  }
  // A comment, and the shape of a note, each make a cell where none was.
  for (const [comment] of text.matchAll(/<(?:[\w.-]+:)?(?:threadedC|c)omment\b[^<>]*>/g)) {
    const tag = decoded(comment);
    if (tag === null) return false;
    if (parserAttributes(tag).ref !== undefined && ++count.notes > max.cells) return false;
  }
  const shape = /<(?:[\w.-]+:)?shape\b/g;
  while (shape.test(text)) if (++count.notes > max.cells) return false;

  // Rows are split at their closing tag, and what has no cell tag between them is read as a cell too.
  const rowEnd = /<\/(?:\w+:)?row>/g;
  while (rowEnd.test(text)) if (++count.cells > max.cells) return false;
  return formulas(text, count);
}

const places = (text: string, pattern: RegExp) => Array.from(text.matchAll(pattern), (found) => found.index);

/** Walks `sorted` forward: the first place at or after `from`, which must never go back. */
function walk(sorted: number[]) {
  let next = 0;
  return (from: number) => {
    while (next < sorted.length && sorted[next]! < from) next++;
    return sorted[next];
  };
}

/** Counts array and shared formulas; false when a shared one is longer than a formula may be. */
function formulas(text: string, count: Count): boolean {
  // Each walked forward once. A formula ends inside the cell or row it starts in, split as the parser splits them.
  const ends = walk(places(text, /<\/(?:\w+:)?f>/g));
  const cellEnds = walk(places(text, /<(?:\w+:)?c[ />]|<\/(?:\w+:)?row>/g));
  const saysArray = walk(places(text, /t="array"/g));
  const saysShared = walk(places(text, /t="shared"/g));
  for (const match of text.matchAll(/<(?:[\w.-]+:)?f\b[^<>]*>/g)) {
    const tag = match[0];
    const type = parserAttributes(tag).t;
    const from = match.index + tag.length;
    const end = ends(from);
    const close = end !== undefined && end < (cellEnds(from) ?? Infinity) ? end : undefined;
    // The parser also looks for these words in everything from the tag to the closing one.
    const said = (at: number | undefined) => at !== undefined && at < (close ?? from);
    if (type === "array" || said(saysArray(match.index))) count.arrays++;
    const shared = type === "shared" || said(saysShared(match.index));
    // A formula closed in its own tag takes the shared one of its group, whatever it calls itself.
    if (shared || tag.endsWith("/>")) count.shared++;
    if (!shared || close === undefined) continue;
    if (close - from > FORMULA_CHARS) return false;
    count.longest = Math.max(count.longest, close - from);
  }
  return true;
}

/** The largest number a repeat gives, read in both ways the parser reads numbers. */
const repeat = (text: string | undefined) => Math.max(1, Number(text) || 0, parseInt(text ?? "", 10) || 0);

// The pattern the parser splits the content of an .ods into tags with.
const ODS_TAG = /<(\/?)(?:[^\s?><!/:"]*:|)([^\s?<>:/"]+)(?:\s+[^<>=?"'\s]+="[^"]*?")*\s*\/?>/g;

/** `xml` is a part without its comments. */
function odsPart(xml: string, count: Count, max: WorkbookLimits): boolean {
  if (xml.includes("<!DOCTYPE")) return false;
  let rows = 1;
  // Of the cell tag last read: the parser writes that many again at every closing tag of a cell.
  let columns = 1;
  for (const match of xml.matchAll(ODS_TAG)) {
    const [tag, slash, full] = match;
    // The parser drops everything after "_" in a tag name.
    const name = full!.replace(/_[\s\S]*$/, "");
    const closing = slash === "/";
    if (name === "table-row" || name === "行") rows = closing ? 1 : repeat(parserAttributes(tag)["number-rows-repeated"]);
    else if (name === "covered-table-cell") {
      if (closing) continue;
      columns = repeat(parserAttributes(tag)["number-columns-repeated"]);
      count.cells += columns;
    } else if (name === "table-cell" || name === "数据") {
      if (closing) count.cells += rows * columns;
      else {
        const attributes = parserAttributes(tag);
        columns = repeat(attributes["number-columns-repeated"]);
        // A self-closing cell is written once at most, however often it is repeated.
        if (tag.charAt(tag.length - 2) === "/") count.cells++;
        if (attributes["number-matrix-columns-spanned"] ?? attributes["number-matrix-rows-spanned"]) count.arrays++;
      }
    }
    if (count.cells > max.cells) return false;
  }
  return true;
}

// Records the parser joins to the one before them, and the bytes of their own header that it leaves out.
const CONTINUED = new Map([
  [0x003c, 0],
  [0x043c, 0],
  [0x0812, 4],
  [0x0875, 12],
  [0x087f, 12],
]);
// Records that make one cell at most, of every version of the format: numbers, texts, booleans, formulas and notes.
const ONE_CELL = new Set([0x0002, 0x0003, 0x0004, 0x0005, 0x0006, 0x001c, 0x00d6, 0x00fd, 0x0201, 0x0203, 0x0204, 0x0205, 0x0206, 0x027e, 0x0406]);
// A formula's text result (0x0007, 0x0207) goes into the cell of its formula and is not counted again.

/** Checks the workbook stream of an .xls: cells, link areas, array and shared formulas, and merged areas. */
export function xlsExcess(stream: Uint8Array, max: WorkbookLimits): boolean {
  const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
  let cells = 0;
  let arrays = 0;
  let formulaCells = 0;
  let longest = 0;
  let merges = 0;
  let merged = 0;
  for (let at = 0; at + 4 <= stream.length; ) {
    const type = view.getUint16(at, true);
    const body = at + 4;
    at = body + view.getUint16(at + 2, true);
    if (at > stream.length) break;
    // The record with what continues it: its length, and its first bytes.
    let length = at - body;
    const head = Array.from(stream.subarray(body, Math.min(at, body + 10)));
    while (at + 4 <= stream.length) {
      const skip = CONTINUED.get(view.getUint16(at, true));
      if (skip === undefined) break;
      const end = at + 4 + view.getUint16(at + 2, true);
      const from = at + 4 + skip;
      length += Math.max(0, Math.min(end, stream.length) - from);
      if (head.length < 10) head.push(...stream.subarray(from, Math.min(end, from + 10 - head.length)));
      at = end;
    }
    const word = (i: number) => head[i]! | (head[i + 1]! << 8);
    if (type === 0x01b8 || type === 0x0800) {
      // HLink starts with its area; HLinkTooltip has two bytes before it.
      const ref = type === 0x01b8 ? 0 : 2;
      if (head.length < ref + 8) return true;
      cells += Math.max(0, word(ref + 2) - word(ref) + 1) * Math.max(0, word(ref + 6) - word(ref + 4) + 1);
    } else if (type === 0x00bd) cells += Math.max(0, Math.floor((length - 6) / 6));
    else if (type === 0x00be) cells += Math.floor(length / 2);
    else if (ONE_CELL.has(type)) cells++;
    else if (type === 0x00e5) {
      merges++;
      merged += Math.floor(length / 8);
    } else if (type === 0x0221 || type === 0x0021 || type === 0x04bc) {
      if (length > RECORD_BYTES) return true;
      if (type !== 0x04bc) arrays++;
      else longest = Math.max(longest, length);
    }
    if (type === 0x0006 || type === 0x0206 || type === 0x0406) formulaCells++;
    if (cells > max.cells || merges > MERGE_RECORDS || merged > MERGED_AREAS) return true;
  }
  // Any formula record may take a shared formula.
  return arrays * cells > ARRAY_WORK || longest * formulaCells > FORMULA_WORK;
}
