// The template of a Metric File (spec 0115; GLOSSARY: Metric File): a header row, one made-up example row and a notes row,
// made here so the columns can never differ from the ones the reader (metrics-from-file.ts) expects. Every cell is written
// with the cell rule of csv-cells.ts, so a cell that could be read as a formula by a spreadsheet gets its apostrophe.
// Nothing here reads data: the example is the same for everyone and names no real person.
import type { Actor } from "./actor";
import { textCell } from "./csv-cells";
import { METRIC_FILE_COLUMNS, METRIC_FILE_NOTES_MARK } from "./metrics-from-file";
import { mayUseMetricFile } from "./metrics-from-file-may";

type Column = (typeof METRIC_FILE_COLUMNS)[number];

/** One made-up row in the words the columns take; an empty cell takes the form's own choice. The address is made up on purpose. */
export const METRIC_FILE_EXAMPLE: Record<Column, string> = {
  "Name": "Weekly sign-ups", "Description": "New accounts opened in the week.", "Owner email": "alex@example.com", "How often": "Weekly",
  "Number style": "Number", "Unit": "sign-ups", "Unit position": "After", "Decimals": "0", "Which way is good": "Higher is better",
  "Target from": "", "Target to": "", "Periods add up as": "Sum", "If a period gets several values": "Last", "Who submits": "",
  "Ways to send values": "", "Ask for a note": "Always", "How progress is judged": "Workspace default", "How it is calculated": "", "Other names": "",
};

/** One short line per column for the notes row, in the words the reader takes. */
const NOTES: Record<Column, string> = {
  "Name": `${METRIC_FILE_NOTES_MARK} this row is help and is skipped. Delete it or keep it.`,
  "Description": "Optional",
  "Owner email": "Email of a Member; empty means you",
  "How often": "Daily, Weekly, Monthly, Quarterly or Yearly",
  "Number style": "Number, Currency or Percent",
  "Unit": "Optional, such as deals or EUR",
  "Unit position": "Before or After",
  "Decimals": "0 to 4",
  "Which way is good": "Higher is better, Lower is better or Closer to target is better",
  "Target from": "Optional number",
  "Target to": "Optional number",
  "Periods add up as": "Sum, Average, Last value or Does not combine",
  "If a period gets several values": "First, Last, Sum or Last (keep all)",
  "Who submits": "Emails, separated by ;",
  "Ways to send values": "Web form, Email, Slack, Teams, Telegram, WhatsApp or API, separated by ;",
  "Ask for a note": "Always, Only when off target or unusual, or Never",
  "How progress is judged": "By ratio, By distance or Workspace default",
  "How it is calculated": "Optional short note",
  "Other names": "Optional, separated by ;",
};

/** The template file's text (with the byte order mark spreadsheets want), or null for someone who may not use the page. */
export function metricFileTemplate(actor: Actor): string | null {
  if (!mayUseMetricFile(actor)) return null;
  const row = (cells: readonly string[]) => cells.map(textCell).join(",");
  const lines = [METRIC_FILE_COLUMNS, METRIC_FILE_COLUMNS.map((c) => METRIC_FILE_EXAMPLE[c]), METRIC_FILE_COLUMNS.map((c) => NOTES[c])];
  return `﻿${lines.map(row).join("\r\n")}\r\n`;
}
