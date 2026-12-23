// The files of an Export Run (GLOSSARY: Export Run; spec 0132, ticket #3516): `values` and `metrics` in CSV or JSON and the
// `manifest.json`, written from rows that were already cut to what may be given out. Pure: it reads nothing. CSV is UTF-8 with
// commas, decimal points and ISO dates whatever the Number Style, and a text that starts like a formula is escaped as in the
// values download, also where it follows a ";", a tab or a line break inside a text.
import { createHash } from "node:crypto";
import type { ExportFormat } from "./scheduled-exports";
import { spreadsheetCells } from "./spreadsheet-cells";

/** The version of the columns and of the manifest; raised when either changes in a way a reader would notice. */
export const EXPORT_FORMAT_VERSION = 1;
/** The columns of `values`, in order. */
export const VALUE_COLUMNS = ["metric", "period_start", "period_end", "value", "breakdown", "unit", "changed_at"] as const;
/** The columns of `metrics`, in order. */
export const METRIC_COLUMNS = ["metric", "name", "description", "unit", "period", "decimals"] as const;

/** One row of `values`: a period's value, or one line of its Breakdown. */
export type ValueRow = { metric: string; period_start: string; period_end: string; value: number; breakdown: string; unit: string; changed_at: string };
/** One row of `metrics`. */
export type MetricLine = { metric: string; name: string; description: string; unit: string; period: string; decimals: number };
/** A Metric the run left out. Its name only where every Member may still see the Metric. */
export type LeftOut = { metric_id: number; name?: string; reason: "archived" | "not_shared" | "not_offered" };
/** One file of a run, with what the manifest says of it. */
export type ExportFile = { name: string; text: string; rows: number; size: number; sha256: string; columns?: readonly string[] };

const cells = spreadsheetCells("1,234.5");
/** Where a spreadsheet may start a new cell inside a quoted text: one with ";" as list separator splits these comma separated
 * files there (and at a line break), so a sign after it would be read as the start of a formula. */
const HIDDEN_FORMULA = /([;\t\r\n])(?=[ "]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/g;
/** A text cell of an export CSV file: the usual guard, and an apostrophe inside the text before each hidden formula. */
const textCell = (v: unknown) => cells.text(String(v ?? "").replace(HIDDEN_FORMULA, "$1'"));
const NUMBERS = new Set<string>(["value", "decimals"]);

function table(format: ExportFormat, name: string, columns: readonly string[], rows: readonly Record<string, unknown>[]): ExportFile {
  const text = format === "json"
    ? `${JSON.stringify({ format_version: EXPORT_FORMAT_VERSION, rows: rows.map((r) => Object.fromEntries(columns.map((c) => [c, r[c]]))) })}\n`
    : [columns.join(","), ...rows.map((r) => columns.map((c) => (NUMBERS.has(c) ? cells.number(r[c]) : textCell(r[c]))).join(cells.sep))].join("\r\n") + "\r\n";
  return file(`${name}.${format}`, text, rows.length, columns);
}

function file(name: string, text: string, rows: number, columns?: readonly string[]): ExportFile {
  const bytes = Buffer.from(text, "utf8");
  return { name, text, rows, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), columns };
}

/** The files of one run in the order they are stored: the manifest, which says the run is complete, comes last. */
export function exportFiles(run: { exportId: string; number: number; at: string; format: ExportFormat }, values: readonly ValueRow[], metrics: readonly MetricLine[], leftOut: readonly LeftOut[]): ExportFile[] {
  const data = [table(run.format, "values", VALUE_COLUMNS, values), table(run.format, "metrics", METRIC_COLUMNS, metrics)];
  const manifest = {
    format_version: EXPORT_FORMAT_VERSION, export_id: run.exportId, run_number: run.number, run_at: run.at, format: run.format,
    files: data.map((f) => ({ name: f.name, rows: f.rows, size: f.size, sha256: f.sha256, columns: f.columns })),
    left_out: leftOut,
  };
  return [...data, file("manifest.json", `${JSON.stringify(manifest, null, 2)}\n`, 0)];
}

/** A text cut into pieces of at most `size` characters, never through a character that takes two. */
export function pieces(text: string, size = 200_000): string[] {
  const out: string[] = [];
  for (let at = 0; at < text.length; ) {
    let end = Math.min(at + size, text.length);
    const last = text.charCodeAt(end - 1);
    if (end < text.length && last >= 0xd800 && last <= 0xdbff) end += 1;
    out.push(text.slice(at, end));
    at = end;
  }
  return out;
}
