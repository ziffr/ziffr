// Import Links (spec 0081, ticket #1713; GLOSSARY: Import Link): pure rules for the CSV a spreadsheet reads, no database.
// Plain CSV with a header, one row per number. The period is written as a full date (the first day of the period, 2026-11-01)
// because Google Sheets turns 2026-11 into a date number; the value has no thousands separator and a point for decimals.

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

/** A text cell that no spreadsheet can take for a formula (a leading = + - @ tab or return is made harmless), quoted where CSV needs it. */
export function textCell(s: string): string {
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A value as plain digits with a point: never a thousands separator, never an exponent; empty for a number without one. */
export function valueCell(value: number | null, decimals: number): string {
  if (value === null || !Number.isFinite(value) || Math.abs(value) >= 1e21) return "";
  return value.toFixed(Math.min(Math.max(Math.trunc(decimals) || 0, 0), 10));
}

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
