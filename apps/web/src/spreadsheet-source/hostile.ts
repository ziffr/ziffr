/**
 * Hostile and small hand-made workbooks for the Spreadsheet Source tests (spec 0147, safety and D8). Made when a test
 * runs rather than committed. No test runner is imported here: the browser tests use it too.
 */
import { Zip, ZipDeflate, strToU8 } from "fflate";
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
