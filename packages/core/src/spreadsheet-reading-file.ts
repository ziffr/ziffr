// Opens the file behind a Spreadsheet Source (spec 0147): limits, unpacking, and the cells of every tab. The file is
// untrusted: its size is checked before unpacking, what unpacks is counted as it comes out, and no formula is evaluated.
import { Inflate, zipSync } from "fflate";
import * as XLSX from "xlsx";
import type { ReadRefusal, SpreadsheetFile, WorkbookLimits } from "./spreadsheet-source";
import { xlsExcess, zipExcess } from "./spreadsheet-reading-bounds";
import { struckCells } from "./spreadsheet-reading-strike";

/** What a file may be when the caller sets no limit of its own. */
export const DEFAULT_LIMITS: WorkbookLimits = {
  fileBytes: 20 * 1024 * 1024,
  unpackedBytes: 200 * 1024 * 1024,
  tabs: 100,
  rows: 100_000,
  columns: 2_000,
  // Far above real finance files; a file at the limit still fits in memory.
  cells: 5_000_000,
};

const MAX_ENTRIES = 5_000;
// No label or figure is longer; a long text shared by many cells would be compared over and over.
const MAX_TEXT = 1_000;
// Parts that hold no cells and would choose another of the parser's formats: binary workbooks, Numbers, nested zips.
const OTHER_FORMAT = /bin$|\.iwa$|(^|[\\/])index\.zip$/i;

/** One cell as saved in the file. `none` is a formula whose result was never saved. */
export type Cell = {
  t: "n" | "s" | "b" | "e" | "none";
  n?: number;
  s?: string;
  /** Number format, when the file has one. */
  z?: string;
  f?: string;
  struck?: boolean;
};

type Merge = { r: number; c: number; r2: number; c2: number };

/** One tab: its cells by row and column, and its merged areas. */
export type Sheet = {
  name: string;
  rows: Map<number, Map<number, Cell>>;
  merges: Merge[];
  lastRow: number;
  lastCol: number;
};

/** An opened file. */
export type Book = { sheets: Sheet[]; date1904: boolean };

/** Why a file was refused, thrown inside this module only. */
class Refused extends Error {
  constructor(readonly refusal: ReadRefusal) {
    super(refusal);
  }
}

/** Opens a file, or says why it cannot be read. Never throws. */
export function openBook(file: SpreadsheetFile, limits?: Partial<WorkbookLimits>): { ok: true; book: Book } | { ok: false; refusal: ReadRefusal } {
  const max = { ...DEFAULT_LIMITS, ...limits };
  try {
    const bytes = file.bytes;
    if (bytes.length > max.fileBytes) return { ok: false, refusal: "too_large" };
    const book = isZip(bytes)
      ? fromZip(bytes, max)
      : isCfb(bytes)
        ? fromCfb(bytes, max)
        : /\.(csv|tsv|txt)$/i.test(file.name) && !bytes.subarray(0, 4096).includes(0)
          ? fromCsv(bytes, max)
          : null;
    return book ? { ok: true, book } : { ok: false, refusal: "unreadable" };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, refusal: error.refusal };
    const locked = error instanceof Error && /password|encrypt/i.test(error.message);
    return { ok: false, refusal: locked ? "password_protected" : "unreadable" };
  }
}

const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;
const isCfb = (b: Uint8Array) => b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;

// --- zip -------------------------------------------------------------------------------------------------------------

/**
 * Unpacks a zip from its central directory, counting what really comes out: the sizes a file declares are not believed.
 */
function unzip(bytes: Uint8Array, limit: number): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65_535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Refused("unreadable");
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  if (count === 0 || count > MAX_ENTRIES || at >= bytes.length) throw new Refused("unreadable");
  const out = new Map<string, Uint8Array>();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Refused("unreadable");
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const skip = view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + skip;
    if (view.getUint32(local, true) !== 0x04034b50) throw new Refused("unreadable");
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + size > bytes.length) throw new Refused("unreadable");
    const data = bytes.subarray(start, start + size);
    const chunks: Uint8Array[] = [];
    let length = 0;
    const take = (chunk: Uint8Array) => {
      length += chunk.length;
      total += chunk.length;
      if (total > limit) throw new Refused("unpacked_too_large");
      chunks.push(chunk);
    };
    if (method === 0) take(data);
    else if (method === 8) {
      const inflate = new Inflate(take);
      // Small slices keep one step's output small, so the limit stops a bomb early.
      for (let i = 0; i === 0 || i < data.length; i += 8192) inflate.push(data.subarray(i, i + 8192), i + 8192 >= data.length);
    } else throw new Refused("unreadable");
    const whole = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      whole.set(chunk, offset);
      offset += chunk.length;
    }
    chunks.length = 0;
    out.set(name, whole);
  }
  return out;
}

function fromZip(bytes: Uint8Array, max: WorkbookLimits): Book {
  const entries = unzip(bytes, max.unpackedBytes);
  if (!entries.has("[Content_Types].xml") && !entries.has("content.xml")) throw new Refused("unreadable");
  // Macros and printer settings go with them; no cell is read from those.
  for (const name of entries.keys()) if (OTHER_FORMAT.test(name)) entries.delete(name);
  const excess = zipExcess(entries, max);
  if (excess) throw new Refused(excess);
  // The parser gets a zip rebuilt from what was counted, so it cannot unpack anything else.
  const clean = zipSync(Object.fromEntries(entries), { level: 0 });
  // The unpacked parts are let go before the parser makes its own copies of them.
  const struck = struckCells(entries);
  entries.clear();
  const book = fromWorkbook(clean, max);
  mark(book, struck);
  return book;
}

function fromCfb(bytes: Uint8Array, max: WorkbookLimits): Book {
  const container = XLSX.CFB.read(bytes, { type: "array" });
  const names = (container.FileIndex as { name: string }[]).map((entry) => entry.name);
  if (names.includes("EncryptionInfo") || names.includes("EncryptedPackage")) throw new Refused("password_protected");
  // The lookup the parser itself uses: by path from the root, so that no stream of the same name elsewhere is checked.
  const stream = XLSX.CFB.find(container, "/Workbook") || XLSX.CFB.find(container, "/Book");
  if (!stream?.content) throw new Refused("unreadable");
  const records = Uint8Array.from(stream.content as ArrayLike<number>);
  if (xlsExcess(records, max)) throw new Refused("unpacked_too_large");
  // The parser is handed a container holding the checked stream alone, so that it cannot read another one.
  const checked = XLSX.CFB.utils.cfb_new();
  XLSX.CFB.utils.cfb_add(checked, "/Workbook", records as unknown as number[]);
  const book = fromWorkbook(new Uint8Array(XLSX.CFB.write(checked, { type: "buffer" }) as ArrayLike<number>), max);
  mark(book, struckCells(new Map([["Workbook", records]])));
  return book;
}

function mark(book: Book, struck: Map<number, Set<string>>): void {
  for (const [index, cells] of struck) {
    for (const key of cells) {
      const [r, c] = key.split(",").map(Number);
      const cell = book.sheets[index]?.rows.get(r!)?.get(c!);
      if (cell) cell.struck = true;
    }
  }
}

// --- the parser ------------------------------------------------------------------------------------------------------

function fromWorkbook(bytes: Uint8Array, max: WorkbookLimits): Book {
  const parsed = XLSX.read(bytes, { type: "array", dense: true, cellFormula: true, cellNF: true, sheetStubs: true, cellText: false });
  if (parsed.SheetNames.length === 0) throw new Refused("unreadable");
  if (parsed.SheetNames.length > max.tabs) throw new Refused("too_many_tabs");
  const sheets = parsed.SheetNames.map((name) => {
    const source = parsed.Sheets[name];
    const sheet: Sheet = { name, rows: new Map(), merges: [], lastRow: 0, lastCol: 0 };
    const data = (source?.["!data"] ?? []) as (XLSX.CellObject[] | undefined)[];
    // for...in skips the holes of the sparse arrays, however far apart the cells are.
    for (const rowKey in data) {
      const row = data[rowKey];
      if (!row) continue;
      for (const colKey in row) {
        const cell = toCell(row[colKey]);
        if (cell) put(sheet, Number(rowKey), Number(colKey), cell, max);
      }
    }
    for (const merge of source?.["!merges"] ?? []) {
      if (sheet.merges.length >= 10_000) break;
      sheet.merges.push({ r: merge.s.r, c: merge.s.c, r2: merge.e.r, c2: merge.e.c });
    }
    return sheet;
  });
  return { sheets, date1904: Boolean(parsed.Workbook?.WBProps?.date1904) };
}

function toCell(cell: XLSX.CellObject | undefined): Cell | null {
  if (!cell) return null;
  const f = typeof cell.f === "string" ? cell.f : undefined;
  const z = typeof cell.z === "string" ? cell.z : undefined;
  if (cell.t === "z") return f === undefined ? null : { t: "none", f, z };
  if (cell.t === "e") return { t: "e", f, z };
  if (cell.v === undefined || cell.v === null) return f === undefined ? null : { t: "none", f, z };
  if (cell.t === "n") return { t: "n", n: Number(cell.v), f, z };
  if (cell.t === "b") return { t: "b", f, z };
  if (cell.t === "d") {
    const date = new Date(cell.v as string | Date);
    return { t: "s", s: Number.isNaN(date.getTime()) ? String(cell.v) : date.toISOString().slice(0, 10), f, z };
  }
  const text = String(cell.v).slice(0, MAX_TEXT);
  return text === "" && f === undefined ? null : { t: "s", s: text, f, z };
}

function put(sheet: Sheet, r: number, c: number, cell: Cell, max: WorkbookLimits): void {
  if (r >= max.rows) throw new Refused("too_many_rows");
  if (c >= max.columns) throw new Refused("too_many_columns");
  let row = sheet.rows.get(r);
  if (!row) sheet.rows.set(r, (row = new Map()));
  row.set(c, cell);
  if (r > sheet.lastRow) sheet.lastRow = r;
  if (c > sheet.lastCol) sheet.lastCol = c;
}

// --- CSV -------------------------------------------------------------------------------------------------------------

/** A CSV is read here, as text only, so that no number or date is guessed before the Place says how to read it. */
function fromCsv(bytes: Uint8Array, max: WorkbookLimits): Book {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  const head = text.slice(0, 4096).replace(/"[^"]*"/g, "");
  const delimiter = head.includes(";") ? ";" : head.includes("\t") ? "\t" : ",";
  // A CSV has no tab name: it gets the one a spreadsheet program gives its first tab.
  const sheet: Sheet = { name: "Tabelle1", rows: new Map(), merges: [], lastRow: 0, lastCol: 0 };
  let field = "";
  let quoted = false;
  let r = 0;
  let c = 0;
  let cells = 0;
  const end = () => {
    if (field !== "" && ++cells > max.cells) throw new Refused("unpacked_too_large");
    if (field !== "") put(sheet, r, c, { t: "s", s: field.slice(0, MAX_TEXT) }, max);
    field = "";
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === delimiter) {
      end();
      c++;
    } else if (char === "\n") {
      end();
      r++;
      c = 0;
    } else if (char !== "\r") field += char;
  }
  if (quoted) throw new Refused("unreadable");
  end();
  return { sheets: [sheet], date1904: false };
}
