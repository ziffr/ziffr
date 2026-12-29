// Reading a dropped or picked file for Paste values (spec 0026, "Later: dropped files"; GLOSSARY: Observation): a CSV
// is text and is read as it is; an XLSX or ODS workbook is read here in the browser by SheetJS, loaded only when such
// a file is dropped, so a crafted file (a zip bomb, entity expansion) only ever reaches the person's own machine and
// the server never parses a zip or XML from a stranger. Either way the result is the grid of cell texts a paste is,
// sent as text exactly like one, under the same limits.
import { PASTE_LIMITS } from "@ziffr/core/paste-reader";
import type { NumberStyle } from "@ziffr/core/number-style";

/** The largest workbook read: larger ones are refused before they are opened. */
export const WORKBOOK_LIMIT = 10 * 1024 * 1024;

/** A file read into the text a paste would be, with the workbook's sheets and the one read; or why not. */
export type FileReading = { ok: true; text: string; sheets: string[]; sheet: string | null; ziffrTab?: boolean; choose?: boolean } | { ok: false; error: string };

const WORKBOOK = /\.(xlsx|xlsm|xls|ods)$/i;
const TEXT = /\.(csv|tsv|txt)$/i;

/** The tab a person fills for Ziffr (spec 0146), by any capitals. */
const isZiffrTab = (name: string) => name.trim().toLowerCase() === "ziffr";

const ERRORS: Record<number, string> = { 0: "#NULL!", 7: "#DIV/0!", 15: "#VALUE!", 23: "#REF!", 29: "#NAME?", 36: "#NUM!", 42: "#N/A", 43: "#GETTING_DATA" };

/** Rewrites the Ziffr tab's cells so they read the same in any Workspace: SheetJS shows numbers in English ("52,300"),
 * which a comma-decimal Workspace would misread. Numbers are written without grouping in the Workspace's decimal mark,
 * dates that show a day as yyyy-mm-dd, month cells as shown, errors by their name. */
function plainCells(XLSX: typeof import("xlsx"), sheet: import("xlsx").WorkSheet, style: NumberStyle) {
  const decimal = style.endsWith(",5") ? "," : ".";
  const number = (v: number) => String(Number(v.toPrecision(12))).replace(".", decimal);
  for (const row of (sheet["!data"] ?? []) as (import("xlsx").CellObject | undefined)[][]) {
    for (const cell of row ?? []) {
      if (!cell) continue;
      const format = typeof cell.z === "string" ? cell.z : "";
      let text: string | null = null;
      if (cell.t === "e") text = ERRORS[cell.v as number] ?? "#VALUE!";
      else if (cell.t === "n" && typeof cell.v === "number") {
        if (format && XLSX.SSF.is_date(format)) {
          // A format without a day names a month or a year: keep what the cell shows.
          if (/d/i.test(format.replace(/"[^"]*"|\[[^\]]*\]/g, ""))) text = XLSX.SSF.format("yyyy-mm-dd", cell.v);
        } else if (cell.w?.includes("%")) text = `${number(cell.v * 100)}%`;
        else {
          const sign = cell.w?.match(/[€£¥$]|[A-Z]{3}|\bkr\b/)?.[0];
          text = sign ? `${sign}${number(cell.v)}` : number(cell.v);
        }
      }
      if (text !== null) Object.assign(cell, { t: "s", v: text, w: text, z: undefined });
    }
  }
}

/** Reads a file into cell text: a CSV or text file as it is, a workbook's sheet (the one named, else the first; with
 * `ziffr` the person is asked when there are several) as rows of tab-separated cells showing what each cell shows, as a paste from the spreadsheet would. */
export async function readFile(file: File, sheet?: string | null, ziffr?: { style: NumberStyle }): Promise<FileReading> {
  if (TEXT.test(file.name) || file.type.startsWith("text/")) {
    if (file.size > PASTE_LIMITS.bytes) return { ok: false, error: "That file is more than 256 KB. Split it, or paste fewer cells at a time." };
    return { ok: true, text: await file.text(), sheets: [], sheet: null };
  }
  if (!WORKBOOK.test(file.name)) return { ok: false, error: "Ziffr reads CSV files and Excel or OpenDocument workbooks (.csv, .xlsx, .xls, .ods)." };
  if (file.size > WORKBOOK_LIMIT) return { ok: false, error: "That workbook is more than 10 MB. Copy the cells you need instead." };
  try {
    // Loaded only now, and only on this page.
    const XLSX = await import("xlsx");
    // Formulas, styles and HTML are not read: only what each cell shows.
    const book = XLSX.read(await file.arrayBuffer(), { type: "array", dense: true, cellFormula: false, cellHTML: false, cellStyles: false, cellNF: !!ziffr, bookVBA: false });
    // With `ziffr`, a tab named Ziffr is the one read, and the only one, wherever it stands among the others.
    const own = ziffr ? book.SheetNames.find(isZiffrTab) : undefined;
    const name = own ?? (sheet && book.SheetNames.includes(sheet) ? sheet : book.SheetNames[0]);
    if (!name) return { ok: false, error: "That workbook has no sheets." };
    // On Paste values several sheets and no Ziffr tab is a question: no sheet is read until the person names it.
    if (ziffr && !own && book.SheetNames.length > 1 && !(sheet && book.SheetNames.includes(sheet))) return { ok: true, text: "", sheets: book.SheetNames, sheet: null, choose: true };
    if (own && ziffr) plainCells(XLSX, book.Sheets[own], ziffr.style);
    // Tabs between cells and a line break between rows, cells as they are shown, quoted when they hold either.
    const text = XLSX.utils.sheet_to_csv(book.Sheets[name], { FS: "\t", RS: "\n", blankrows: false, strip: true });
    return { ok: true, text, sheets: own ? [own] : book.SheetNames, sheet: name, ...(own ? { ziffrTab: true } : {}) };
  } catch {
    return { ok: false, error: "That file could not be read as a workbook. Open it in your spreadsheet and copy the cells instead." };
  }
}
