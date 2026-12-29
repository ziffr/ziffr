// Reading a dropped or picked file for Paste values (spec 0026, "Later: dropped files"; GLOSSARY: Observation): a CSV
// is text and is read as it is; an XLSX or ODS workbook is read here in the browser by SheetJS, loaded only when such
// a file is dropped, so a crafted file (a zip bomb, entity expansion) only ever reaches the person's own machine and
// the server never parses a zip or XML from a stranger. Either way the result is the grid of cell texts a paste is,
// sent as text exactly like one, under the same limits.
import { PASTE_LIMITS } from "@ziffr/core/paste-reader";
import type { Grid, GridCell } from "@/lib/cell-pick";

/** The largest workbook read: larger ones are refused before they are opened. */
export const WORKBOOK_LIMIT = 10 * 1024 * 1024;

/** A file read into the text a paste would be, with the workbook's sheets and the one read; or why not. */
export type FileReading = { ok: true; text: string; sheets: string[]; sheet: string | null } | { ok: false; error: string };

const WORKBOOK = /\.(xlsx|xlsm|xls|ods)$/i;
const TEXT = /\.(csv|tsv|txt)$/i;

/** Reads a file into cell text: a CSV or text file as it is, a workbook's sheet (the first, or the one named) as rows
 * of tab-separated cells showing what each cell shows, as a paste from the spreadsheet would. */
export async function readFile(file: File, sheet?: string | null): Promise<FileReading> {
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
    const book = XLSX.read(await file.arrayBuffer(), { type: "array", dense: true, cellFormula: false, cellHTML: false, cellStyles: false, bookVBA: false });
    const name = sheet && book.SheetNames.includes(sheet) ? sheet : book.SheetNames[0];
    if (!name) return { ok: false, error: "That workbook has no sheets." };
    // Tabs between cells and a line break between rows, cells as they are shown, quoted when they hold either.
    const text = XLSX.utils.sheet_to_csv(book.Sheets[name], { FS: "\t", RS: "\n", blankrows: false, strip: true });
    return { ok: true, text, sheets: book.SheetNames, sheet: name };
  } catch {
    return { ok: false, error: "That file could not be read as a workbook. Open it in your spreadsheet and copy the cells instead." };
  }
}

/** The most rows and columns of a tab shown for clicking. */
export const GRID_LIMIT = { rows: 300, columns: 52 };

/** Reads a workbook into its tabs, cell by cell from A1, so a clicked cell keeps its address. It stays in the browser. */
export async function readGrids(file: File): Promise<{ ok: true; grids: Grid[] } | { ok: false; error: string }> {
  if (!WORKBOOK.test(file.name)) return { ok: false, error: "Drop an Excel or OpenDocument file (.xlsx, .xls or .ods)." };
  if (file.size > WORKBOOK_LIMIT) return { ok: false, error: "That file is more than 10 MB. Delete tabs you do not need from your copy and drop it again." };
  try {
    const XLSX = await import("xlsx");
    const book = XLSX.read(await file.arrayBuffer(), { type: "array", dense: true, cellDates: true, cellFormula: false, cellHTML: false, cellStyles: false, bookVBA: false });
    const grids = book.SheetNames.slice(0, 50).map((name): Grid => {
      const sheet = book.Sheets[name];
      const end = sheet["!ref"] ? XLSX.utils.decode_range(sheet["!ref"]).e : { r: -1, c: -1 };
      const data = sheet["!data"] ?? [];
      const rows = Array.from({ length: Math.min(end.r + 1, GRID_LIMIT.rows) }, (_, r) =>
        Array.from({ length: Math.min(end.c + 1, GRID_LIMIT.columns) }, (_, c): GridCell => {
          const at = data[r]?.[c];
          if (!at || at.v === undefined || at.v === "") return { text: "", kind: "empty" };
          if (at.t === "d") return { text: (at.v as Date).toISOString().slice(0, 10), kind: "date" };
          return { text: String(at.w ?? at.v).slice(0, 200), kind: at.t === "n" ? "number" : "text" };
        }),
      );
      return { name, rows };
    });
    return grids.length ? { ok: true, grids } : { ok: false, error: "That file has no tabs." };
  } catch {
    return { ok: false, error: "That file could not be read. Download it again from your spreadsheet and drop it here." };
  }
}
