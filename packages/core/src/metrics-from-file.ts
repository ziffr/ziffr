// Reading a Metric File (GLOSSARY: Metric File; spec 0115, "The columns" and "Validation and untrusted input"): the CSV
// an Owner or Admin uses to create many Metrics. This module is pure: it turns the bytes or text of the file into
// checked rows, each either a `MetricInput` with the emails it names, or a problem in plain words. The preview and the
// confirm step both call it with the file's text, so the server decides every row itself. It never touches the
// database and never throws on bad input. A cell that starts like a formula (`=`, `+`, `-`, `@`) is kept as the text it
// is: Ziffr never evaluates a cell, and the guard sits where text leaves Ziffr (`textCell` in csv-cells.ts), as in spec 0115.
// Whether an Owner email is a Member, and whether a name exists, is for the
// operation that follows (it reads the Workspace through the core).
import { calculationNoteFrom, CALCULATION_NOTE_MAX } from "./calculation-note";
import { POLARITY_LABEL } from "./format";
import { AGGREGATIONS, FORMATS, PERIOD_CHOICES, PERIODS, POLARITIES, SOURCES } from "./metric-choices";
import type { MetricInput } from "./metrics";
import { cleanOtherNames } from "./other-names";
import { PASTE_LIMITS, splitDelimited } from "./paste-reader";
import { isAskNote } from "./ask-note";
import { ATTAINMENT_METHODS } from "./attainment-method";
import { UNIT_POSITIONS } from "./units";

/** What one file may hold: the size is a paste's, the rest keeps one request short and the result readable. */
export const METRIC_FILE_LIMITS = { bytes: PASTE_LIMITS.bytes, rows: 200, columns: 20, cell: 2100, name: 120, description: 2000, unit: 20 } as const;

/** The columns of a Metric File, in the words the template and the page use. */
export const METRIC_FILE_COLUMNS = [
  "Name", "Description", "Owner email", "How often", "Number style", "Unit", "Unit position", "Decimals", "Which way is good",
  "Target from", "Target to", "Periods add up as", "If a period gets several values", "Who submits", "Ways to send values",
  "Ask for a note", "How progress is judged", "How it is calculated", "Other names",
] as const;

/** The most decimals a file may ask for: the New metric form's own limit (the core accepts up to 6). */
export const METRIC_FILE_MAX_DECIMALS = 4;

/** What the Name cell of the template's notes row starts with: a row that starts so is help for the person filling in the
 * file, not a Metric, and the reader leaves it out (spec 0115). */
export const METRIC_FILE_NOTES_MARK = "Notes, not read:";

type Column = (typeof METRIC_FILE_COLUMNS)[number];

/** One row that can be made: the Metric as the form would describe it, and the people the row names by email. */
export type MetricFileRowOk = {
  ok: true;
  /** The record's number in the file, the header being row 1, as a spreadsheet counts. */
  row: number;
  name: string;
  input: MetricInput;
  /** The Owner's email, lower case, or null (empty, or not an email address: the uploader owns it). */
  ownerEmail: string | null;
  /** The emails in "Who submits", lower case, null when the cell is empty (the form's default: the uploader). */
  submitterEmails: string[] | null;
  /** Plain-word remarks about a cell that was left out (never a reason to skip the row). */
  notes: string[];
};
/** One row that cannot be made, with what is wrong and in which column. */
export type MetricFileRowProblem = { ok: false; row: number; name: string; column: string | null; message: string };
/** The reading of one row. */
export type MetricFileRow = MetricFileRowOk | MetricFileRowProblem;

/** Why a whole file is refused. */
export type MetricFileRefusal = "not_text" | "too_large" | "not_utf8" | "empty" | "no_name_column" | "too_many_columns" | "repeated_column" | "no_rows" | "too_many_rows";

/** The reading of a file: its rows, or why none of it is read. */
export type MetricFileReading =
  | { ok: true; rows: MetricFileRow[]; unknownColumns: string[]; delimiter: "," | ";" | "\t" }
  | { ok: false; reason: MetricFileRefusal; message: string; column?: string };

const REFUSED: Record<MetricFileRefusal, string> = {
  not_text: "Choose a CSV file.",
  too_large: "That file is larger than 256 KB. Split it into smaller files.",
  not_utf8: "Ziffr could not read that file. Save the file as CSV UTF-8.",
  empty: "That file is empty.",
  no_name_column: "The first row needs a column called Name.",
  too_many_columns: `That file has more than ${METRIC_FILE_LIMITS.columns} columns. Use only the columns of the template.`,
  repeated_column: "A column is there twice.",
  no_rows: "That file has a header row but no Metrics.",
  too_many_rows: `That file has more than ${METRIC_FILE_LIMITS.rows} rows. Split it.`,
};
const refuse = (reason: MetricFileRefusal, column?: string): MetricFileReading =>
  ({ ok: false, reason, message: column ? `The column ${column} is there twice.` : REFUSED[reason], ...(column ? { column } : {}) });

/** A header or a choice as it is compared: case, surrounding and repeated spaces and a trailing colon do not count. */
const key = (s: string) => s.normalize("NFKC").replace(/\s+/g, " ").trim().replace(/:$/, "").toLowerCase();

const HEADERS = new Map<string, Column>([...METRIC_FILE_COLUMNS.map((c) => [key(c), c] as const), ["owner", "Owner email"], ["target min", "Target from"], ["target max", "Target to"]]);

// Each column's words, as the form shows them, mapped to the stored choice; the lists in metric-choices stay the authority.
const PERIOD_WORDS: ReadonlyMap<string, string> = new Map(Object.entries({ daily: "day", weekly: "week", monthly: "month", quarterly: "quarter", yearly: "year" }));
const RULE_WORDS: ReadonlyMap<string, string> = new Map(Object.entries({ first: "reject", last: "overwrite", sum: "add", "last (keep all)": "keep_both", average: "average", min: "min", max: "max" }));
const AGGREGATION_WORDS: ReadonlyMap<string, string> = new Map(Object.entries({ sum: "sum", average: "average", "last value": "last", "does not combine": "none" }));
const SOURCE_WORDS: ReadonlyMap<string, string> = new Map(Object.entries({ "web form": "web_form", email: "mail", mail: "mail", slack: "slack", teams: "teams", telegram: "telegram", whatsapp: "whatsapp", api: "api" }));
const ASK_WORDS: ReadonlyMap<string, string> = new Map(Object.entries({ always: "always", "only when off target or unusual": "off_target_or_unusual", never: "never" }));
const METHOD_WORDS: ReadonlyMap<string, string> = new Map(Object.entries({ "by ratio": "ratio", "by distance": "distance", "workspace default": "" }));
const POLARITY_WORDS: ReadonlyMap<string, string> = new Map([...Object.entries(POLARITY_LABEL).map(([k, v]) => [key(v), k] as [string, string]), ["higher", "higher"], ["lower", "lower"], ["target", "target"]]);

const EMAIL = /^[^\s@;,<>"]+@[^\s@;,<>"]+\.[^\s@;,<>"]+$/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
/** Printable ASCII only: an address with a control character, a NUL or a letter that lower-cases into ASCII (the Kelvin sign) is not accepted. */
const ASCII_PRINTABLE = /^[\x21-\x7E]+$/;
/** A control character; Description and "How it is calculated" may keep tabs and line breaks, no other cell may. */
const CONTROL_ALL = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
const CONTROL_TEXT = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029]/;
/** An email address as the file may hold it; the length is tested before the pattern so a long cell never reaches it. */
const isEmail = (s: string) => s.length <= 254 && ASCII_PRINTABLE.test(s) && EMAIL.test(s);

/** A problem in one cell, which ends the reading of its row. */
class Bad extends Error {
  constructor(readonly column: Column, message: string) { super(message); }
}

/** A choice from a list of words, or `fallback` when the cell is empty; anything else is a problem naming the words. */
function choose(column: Column, cell: string, words: ReadonlyMap<string, string>, allowed: readonly string[], fallback: string | undefined): string | undefined {
  if (!cell) return fallback;
  const picked = words.get(key(cell));
  if (picked === undefined || (picked !== "" && !allowed.includes(picked))) {
    const names = [...words.keys()].map((w) => w.replace(/^./, (c) => c.toUpperCase()));
    throw new Bad(column, `"${column}" takes ${names.join(", ")}. "${cell.slice(0, 40)}" is none of them.`);
  }
  return picked;
}

/** A finite number, or null when the cell is empty; a comma stands for the decimal point only in a file that uses
 * semicolons or tabs between cells, as a spreadsheet in that language writes it. */
function numberCell(column: Column, cell: string, commaIsPoint: boolean): number | null {
  if (!cell) return null;
  const text = commaIsPoint && cell.length <= 40 && /^[+-]?\d+,\d+$/.test(cell) ? cell.replace(",", ".") : cell;
  const n = text.length <= 40 && NUMBER.test(text) ? Number(text) : NaN;
  if (!Number.isFinite(n)) throw new Bad(column, `"${column}" is not a number: "${cell.slice(0, 40)}".`);
  return n;
}

/** The pieces of a cell that holds a list, separated by ";". */
const pieces = (cell: string) => cell.split(";").map((p) => p.trim()).filter(Boolean);

/** Checks one row's cells, keyed by column, against the lists, lengths and defaults of the New metric form. */
function readRow(row: number, cells: Partial<Record<Column, string>>, commaIsPoint: boolean): MetricFileRow {
  const get = (c: Column) => (cells[c] ?? "").trim();
  const name = get("Name");
  try {
    for (const c of METRIC_FILE_COLUMNS) {
      const cell = cells[c] ?? "";
      if (cell.length > METRIC_FILE_LIMITS.cell) throw new Bad(c, `"${c}" is longer than ${METRIC_FILE_LIMITS.cell.toLocaleString("en")} characters.`);
      if ((c === "Description" || c === "How it is calculated" ? CONTROL_TEXT : CONTROL_ALL).test(cell)) throw new Bad(c, `"${c}" has a character that cannot be shown, such as a line break in a short cell or a control character.`);
    }
    if (!name) throw new Bad("Name", "A Metric needs a name.");
    // Counted in UTF-16 units, as createMetric cuts a name, so a name is never stored shorter than it was read.
    if (name.length > METRIC_FILE_LIMITS.name) throw new Bad("Name", `"Name" is longer than ${METRIC_FILE_LIMITS.name} characters.`);
    const notes: string[] = [];
    const input: MetricInput = { name };

    const description = get("Description").replace(/\r\n?/g, "\n");
    if ([...description].length > METRIC_FILE_LIMITS.description) throw new Bad("Description", `"Description" is longer than ${METRIC_FILE_LIMITS.description.toLocaleString("en")} characters.`);
    if (description) input.description = description;

    const how = (cells["How it is calculated"] ?? "");
    if ([...how.trim()].length > CALCULATION_NOTE_MAX) throw new Bad("How it is calculated", `"How it is calculated" is longer than ${CALCULATION_NOTE_MAX.toLocaleString("en")} characters.`);
    const note = calculationNoteFrom(how);
    if (note) input.calculationNote = note;

    const other = pieces(get("Other names"));
    if (other.length) {
      const cleaned = cleanOtherNames(other, name);
      if ("error" in cleaned) throw new Bad("Other names", cleaned.error);
      if (cleaned.names.length) input.otherNames = cleaned.names;
    }

    // Empty cells are left out of the input, so `createMetric` applies the form's own default (the unit for money, a percent sign).
    const period = choose("How often", get("How often"), PERIOD_WORDS, PERIODS, undefined);
    if (period) input.period = period;
    const format = choose("Number style", get("Number style"), new Map(FORMATS.map((f) => [f, f] as [string, string])), FORMATS, undefined);
    if (format) input.format = format;
    const unit = get("Unit");
    if ([...unit].length > METRIC_FILE_LIMITS.unit) throw new Bad("Unit", `"Unit" is longer than ${METRIC_FILE_LIMITS.unit} characters.`);
    if (unit) input.unit = unit;
    const side = choose("Unit position", get("Unit position"), new Map(UNIT_POSITIONS.map((p) => [p, p] as [string, string])), UNIT_POSITIONS, undefined);
    if (side) input.unitPosition = side;

    const decimals = numberCell("Decimals", get("Decimals"), commaIsPoint);
    if (decimals !== null) {
      if (!Number.isInteger(decimals) || decimals < 0 || decimals > METRIC_FILE_MAX_DECIMALS) throw new Bad("Decimals", `"Decimals" is a whole number from 0 to ${METRIC_FILE_MAX_DECIMALS}.`);
      input.decimals = decimals;
    }
    const polarity = choose("Which way is good", get("Which way is good"), POLARITY_WORDS, POLARITIES, undefined);
    if (polarity) input.polarity = polarity;
    const from = numberCell("Target from", get("Target from"), commaIsPoint);
    const to = numberCell("Target to", get("Target to"), commaIsPoint);
    if (from !== null) input.targetMin = from;
    if (to !== null) input.targetMax = to;

    const aggregation = choose("Periods add up as", get("Periods add up as"), AGGREGATION_WORDS, AGGREGATIONS, undefined);
    if (aggregation) input.aggregation = aggregation;
    const rule = choose("If a period gets several values", get("If a period gets several values"), RULE_WORDS, PERIOD_CHOICES, undefined);
    if (rule) input.submissionRule = rule;

    const ways = pieces(get("Ways to send values"));
    if (ways.length) {
      const picked = ways.map((w) => SOURCE_WORDS.get(key(w)));
      const wrong = ways.find((_, i) => !picked[i] || !SOURCES.includes(picked[i] as (typeof SOURCES)[number]));
      if (wrong !== undefined) throw new Bad("Ways to send values", `"Ways to send values" takes Web form, Email, Slack, Teams, Telegram, WhatsApp or API. "${wrong.slice(0, 40)}" is none of them.`);
      input.sources = [...new Set(picked as string[])];
    }
    const ask = choose("Ask for a note", get("Ask for a note"), ASK_WORDS, ["always", "off_target_or_unusual", "never"], undefined);
    if (ask && isAskNote(ask)) input.askNote = ask;
    const method = choose("How progress is judged", get("How progress is judged"), METHOD_WORDS, ATTAINMENT_METHODS, undefined);
    if (method) input.attainmentMethod = method;

    let ownerEmail: string | null = null;
    const ownerCell = get("Owner email");
    if (ownerCell) {
      if (isEmail(ownerCell)) ownerEmail = ownerCell.toLowerCase();
      else notes.push(`"${get("Owner email").slice(0, 60)}" is not an email address, so you own it.`);
    }
    let submitterEmails: string[] | null = null;
    const submitterCell = pieces(get("Who submits"));
    if (submitterCell.length) {
      submitterEmails = [];
      for (const s of submitterCell) {
        if (isEmail(s)) submitterEmails.push(s.toLowerCase());
        else notes.push(`"${s.slice(0, 60)}" in "Who submits" is not an email address and was left out.`);
      }
      submitterEmails = [...new Set(submitterEmails)];
    }
    return { ok: true, row, name, input, ownerEmail, submitterEmails, notes };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, row, name: name.slice(0, METRIC_FILE_LIMITS.name), column: e.column, message: e.message };
    // Never reached by a cell; kept so that no input can make the reader throw.
    return { ok: false, row, name: name.slice(0, METRIC_FILE_LIMITS.name), column: null, message: "This row could not be read." };
  }
}

/** The delimiter the header row uses: a tab, else a semicolon, else a comma (the paste reader's order). */
function delimiterOf(text: string): "," | ";" | "\t" {
  const header = text.split(/\r\n|\r|\n/, 1)[0];
  return header.includes("\t") ? "\t" : header.includes(";") ? ";" : ",";
}

/** Reads the bytes or the text of a Metric File into checked rows (spec 0115). Refuses a whole file only for its size,
 * encoding, header or row count; every other fault is one row's problem, so one bad row never hides the others. A
 * name that repeats inside the file is not decided here (the first wins, in the operation, with the existing names). */
export function readMetricFile(file: string | Uint8Array): MetricFileReading {
  let text: string;
  if (typeof file === "string") text = file;
  else if (file instanceof Uint8Array) {
    if (file.byteLength > METRIC_FILE_LIMITS.bytes) return refuse("too_large");
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(file); } catch { return refuse("not_utf8"); }
  } else return refuse("not_text");
  if (new TextEncoder().encode(text).length > METRIC_FILE_LIMITS.bytes) return refuse("too_large");
  // A text already decoded wrongly carries the replacement character where the bytes were not UTF-8.
  if (text.includes("�") || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text)) return refuse("not_utf8");
  text = text.replace(/^﻿/, "");
  if (!text.trim()) return refuse("empty");

  const delimiter = delimiterOf(text);
  const records = splitDelimited(text, delimiter);
  const header = records[0].map((h) => h.trim());
  while (header.length && !header[header.length - 1]) header.pop();
  if (header.length > METRIC_FILE_LIMITS.columns) return refuse("too_many_columns");
  const columns: (Column | null)[] = [];
  const unknownColumns: string[] = [];
  const seen = new Set<Column>();
  for (const h of header) {
    const known = HEADERS.get(key(h)) ?? null;
    if (known && seen.has(known)) return refuse("repeated_column", known);
    if (known) seen.add(known);
    else if (h) unknownColumns.push(h.slice(0, 40));
    columns.push(known);
  }
  if (!seen.has("Name")) return refuse("no_name_column");

  const rows: MetricFileRow[] = [];
  let seenData = 0;
  for (let i = 1; i < records.length; i++) {
    const record = records[i];
    // A row with nothing in it (a blank line, a line of delimiters) is not a Metric.
    if (record.every((c) => !c.trim())) continue;
    // The template's notes row (see METRIC_FILE_NOTES_MARK) is help, not a Metric: it is not counted and not listed.
    const nameAt = columns.indexOf("Name");
    if (nameAt >= 0 && (record[nameAt] ?? "").trim().toLowerCase().startsWith(METRIC_FILE_NOTES_MARK.toLowerCase())) continue;
    if (++seenData > METRIC_FILE_LIMITS.rows) return refuse("too_many_rows");
    if (record.length > METRIC_FILE_LIMITS.columns) { rows.push({ ok: false, row: i + 1, name: "", column: null, message: `This row has more than ${METRIC_FILE_LIMITS.columns} cells.` }); continue; }
    const cells: Partial<Record<Column, string>> = {};
    columns.forEach((c, at) => { if (c) cells[c] = record[at] ?? ""; });
    rows.push(readRow(i + 1, cells, delimiter !== ","));
  }
  if (!rows.length) return refuse("no_rows");
  return { ok: true, rows, unknownColumns, delimiter };
}
