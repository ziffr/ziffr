// The cell rules of a CSV another program fetches from an address (GLOSSARY: Import Link, Spreadsheet Link). The file
// is comma-separated and numbers use a point, whatever the Workspace's number style: the reader is a program, not a
// person's own spreadsheet settings (a Values Download follows those).
import { scaled } from "./exact";

// What a spreadsheet may take as the start of a formula, the full-width forms included.
const START = "=+\\-@\\uFF1D\\uFF0B\\uFF0D\\uFF20";
// After any separator or line break: a program that splits there instead of at the comma starts a new cell here.
const AFTER_BREAK = new RegExp(`([,;|\\t\\r\\n\\u2028\\u2029])([\\s"]*)(?=[${START}])`, "g");
const AT_START = new RegExp(`^[\\s"]*[${START}]`);

/** A text cell: always quoted, quotes doubled, and a leading apostrophe wherever a spreadsheet could read a formula. */
export function textCell(s: string): string {
  let out = s.replace(AFTER_BREAK, "$1$2'");
  if (AT_START.test(out) || /^ *[\t\r\n]/.test(out)) out = `'${out}`;
  return `"${out.replace(/"/g, '""')}"`;
}

/** A value cell: plain digits with a point and the Metric's decimals, no thousands separator; empty when there is none. */
export function valueCell(value: number | null, decimals: number): string {
  // From 1e21 on, toFixed writes an exponent, which a spreadsheet would not read as the number meant.
  if (value === null || !Number.isFinite(value) || Math.abs(value) >= 1e21) return "";
  return value.toFixed(Math.min(Math.max(Math.trunc(decimals) || 0, 0), 10));
}

/** A Spreadsheet Link's value cell: the number with every digit it has, a point for decimals, no thousands separator and never an
 * exponent; empty when there is none. Not rounded to the Metric's decimals: the reader calculates with it. */
export function storedValueCell(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "";
  const { digits, places } = scaled(value);
  const text = (digits < BigInt(0) ? -digits : digits).toString().padStart(places + 1, "0");
  const whole = text.slice(0, text.length - places);
  return `${digits < BigInt(0) ? "-" : ""}${whole}${places ? `.${text.slice(-places)}` : ""}`;
}
