/**
 * Hostile and small hand-made workbooks for the Spreadsheet Source tests (spec 0147, safety and D8). Made when a test
 * runs rather than committed. No test runner is imported here: the browser tests use it too.
 */
import { Zip, ZipDeflate, strToU8, zipSync } from "fflate";
import * as XLSX from "xlsx";

/** A cell of a hand-made sheet: a text, a number, empty, or a formula with its saved result. */
export type MadeCell = string | number | null | { f: string; v: number | string };

/** An .xlsx made from rows, one list of rows per tab. */
export function workbookOf(tabs: Record<string, MadeCell[][]>): Uint8Array {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(tabs)) {
    const sheet = XLSX.utils.aoa_to_sheet([]);
    let columns = 0;
    rows.forEach((row, r) => {
      columns = Math.max(columns, row.length);
      row.forEach((cell, c) => {
        if (cell === null) return;
        const made =
          typeof cell === "object"
            ? { t: typeof cell.v === "number" ? "n" : "s", v: cell.v, f: cell.f }
            : { t: typeof cell === "number" ? "n" : "s", v: cell };
        sheet[XLSX.utils.encode_cell({ r, c })] = made;
      });
    });
    sheet["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(rows.length - 1, 0), c: Math.max(columns - 1, 0) } });
    XLSX.utils.book_append_sheet(book, sheet, name);
  }
  return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

/** A small .xlsx whose one sheet unpacks to `megabytes` of spaces. Built in pieces, so making it costs little. */
export function zipBomb(megabytes: number): Uint8Array {
  const chunks: Uint8Array[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    chunks.push(chunk);
  });
  const add = (name: string, pieces: Uint8Array[]) => {
    const entry = new ZipDeflate(name, { level: 9 });
    zip.add(entry);
    pieces.forEach((piece, i) => entry.push(piece, i === pieces.length - 1));
  };
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
  add("[Content_Types].xml", [
    strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/>' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>',
    ),
  ]);
  add("_rels/.rels", [strToU8(`<Relationships xmlns="${pkg}"><Relationship Id="r1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`)]);
  add("xl/workbook.xml", [strToU8(`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="A" sheetId="1" r:id="r1"/></sheets></workbook>`)]);
  add("xl/_rels/workbook.xml.rels", [
    strToU8(`<Relationships xmlns="${pkg}"><Relationship Id="r1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
  ]);
  const spaces = new Uint8Array(1024 * 1024).fill(32);
  add("xl/worksheets/sheet1.xml", [strToU8(`<worksheet xmlns="${main}"><sheetData>`), ...Array(megabytes).fill(spaces), strToU8("</sheetData></worksheet>")]);
  zip.end();
  return new Uint8Array(Buffer.concat(chunks));
}

/** A file in the container Office writes for a password-protected workbook. */
export function passwordProtected(): Uint8Array {
  const container = XLSX.CFB.utils.cfb_new();
  XLSX.CFB.utils.cfb_add(container, "/EncryptionInfo", Buffer.from([4, 0, 4, 0, 64, 0, 0, 0]));
  XLSX.CFB.utils.cfb_add(container, "/EncryptedPackage", Buffer.alloc(4096, 7));
  return new Uint8Array(XLSX.CFB.write(container, { type: "buffer" }) as Buffer);
}

/** Labels that try to be markup, keys or queries. */
export const HOSTILE_LABELS = [
  "<img src=x onerror=alert(1)>",
  "__proto__",
  "constructor",
  "'; drop table metrics; --",
  "name=eq.1&select=*",
  "=HYPERLINK(\"https://example.invalid\",\"x\")",
];

/** Months 1 to `count` of 2026 as text headers after an empty label column. */
export const monthHeaders = (count: number): MadeCell[] => [
  "",
  ...Array.from({ length: count }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}-01`),
];

const zipped = (parts: Record<string, string | Uint8Array>): Uint8Array =>
  zipSync(Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, typeof part === "string" ? strToU8(part) : part])));

/** An .ods whose one tab holds the given table XML, written by hand so that it may claim anything. */
export function odsOf(rows: string, styles = "", utf16 = false): Uint8Array {
  const content = `<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"><office:automatic-styles>${styles}</office:automatic-styles><office:body><office:spreadsheet><table:table table:name="Data">${rows}</table:table></office:spreadsheet></office:body></office:document-content>`;
  // Without the manifest the parser would not take it for an .ods.
  return zipped({ "META-INF/manifest.xml": "<manifest:manifest/>", "styles.xml": "<office:document-styles/>", "content.xml": utf16 ? new Uint8Array(Buffer.from("\ufeff" + content, "utf16le")) : content });
}

/** One text cell of an .ods. */
export const odsText = (text: string) => `<table:table-cell office:value-type="string"><text:p>${text}</text:p></table:table-cell>`;

/** An .xlsx written by hand: the rows of one tab, what follows them, and its styles. */
export function xlsxOf(rows: string, after = "", styles = "", parts: Record<string, string> = {}): Uint8Array {
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkg = "http://schemas.openxmlformats.org/package/2006";
  return zipped({
    "[Content_Types].xml": `<Types xmlns="${pkg}/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${main}"><sheetData>${rows}</sheetData>${after}</worksheet>`,
    ...(styles ? { "xl/styles.xml": styles } : {}),
    ...parts,
  });
}

/** One text cell of a hand-written .xlsx. */
export const inline = (ref: string, text: string) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`;

/** One record of an .xls stream: its type and its bytes. */
export type BiffRecord = [type: number, data: number[]];

const word = (n: number) => [n & 0xff, (n >> 8) & 0xff];

/** A workbook stream of one tab holding the given records, written by hand so that they may claim anything. */
export function biffStream(records: BiffRecord[]): number[] {
  const record = ([type, data]: BiffRecord) => [...word(type), ...word(data.length), ...data];
  const bof = (part: number): BiffRecord => [0x0809, [...word(0x0600), ...word(part), ...word(0x0dbb), ...word(0x07cc), 0, 0, 0, 0, 6, 0, 0, 0]];
  const eof: BiffRecord = [0x000a, []];
  const boundSheet = (offset: number): BiffRecord => [0x0085, [...word(offset), 0, 0, 0, 0, 1, 0, 65]];
  const globals = (offset: number) => [bof(0x0005), boundSheet(offset), eof].flatMap(record);
  return [...globals(globals(0).length), ...[bof(0x0010), ...records, eof].flatMap(record)];
}

/** An .xls container holding the given streams. */
export function xlsOf(streams: Record<string, number[]>): Uint8Array {
  const container = XLSX.CFB.utils.cfb_new();
  for (const [path, bytes] of Object.entries(streams)) XLSX.CFB.utils.cfb_add(container, path, Buffer.from(bytes));
  return new Uint8Array(XLSX.CFB.write(container, { type: "buffer" }) as Buffer);
}

/** A number record of an .xls, of the type given (BIFF8 is 0x0203). */
export const biffNumber = (row: number, column: number, type = 0x0203): BiffRecord => [type, [...word(row), ...word(column), 0, 0, 0, 0, 0, 0, 0, 0, 0xf0, 0x3f]];
