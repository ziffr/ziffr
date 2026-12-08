// Import Links (spec 0081, ticket #1713; GLOSSARY: Import Link): pure rules for the CSV a spreadsheet reads, no database.
// Plain CSV with a header, one row per number. The period is written as a full date (the first day of the period, 2026-11-01)
// because Google Sheets turns 2026-11 into a date number; the value has no thousands separator and a point for decimals.

import { textCell, valueCell } from "@ziffr/core/csv-cells";

/** What a number's row says about itself: it may be used as it is, or why not. */
export type ImportStatus = "current" | "newer available" | "withdrawn" | "unmaintained" | "frozen";

/** One row of the CSV, as the Recipient may see it: only what the Owner published. */
export type ImportRow = { name: string; unit: string; periodStart: string; value: number | null; decimals: number; version: number; status: ImportStatus; releasedOn: string };

/** The columns, in order. */
export const IMPORT_HEADER = ["number", "unit", "period_start", "value", "version", "status", "released_on"] as const;

/** How many links one Recipient may keep alive for one list. */
export const IMPORT_LINKS_PER_LIST = 5;
/** Reads one link may make in an hour: a spreadsheet refreshes a few times an hour, and Excel reads in bursts of several. */
export const IMPORT_READS_PER_HOUR = 120;

/** The shared cell rules (every text cell quoted, no formulas; a value with the Metric's decimals). */
export { textCell, valueCell };

/** The file: a header and one row per number, lines ended by CRLF. */
export function importCsv(rows: ImportRow[]): string {
  const lines = [IMPORT_HEADER.join(",")];
  for (const r of rows) lines.push([textCell(r.name), textCell(r.unit), r.periodStart, valueCell(r.value, r.decimals), String(r.version), r.status, r.releasedOn].join(","));
  return lines.join("\r\n") + "\r\n";
}

/** The program that read a link, by a coarse label from its User-Agent. Never an authority: it only tells the Recipient which sheet fetched it. */
export function readerOf(userAgent: string | null): "sheets" | "excel" | "other" {
  const ua = userAgent ?? "";
  if (/GoogleDocs|apps-spreadsheets/i.test(ua)) return "sheets";
  if (/Microsoft\.Data\.Mashup|Excel/i.test(ua)) return "excel";
  return "other";
}
