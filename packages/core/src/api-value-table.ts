// A table of values from programs (spec 0082, #1731; GLOSSARY: Access Key, Source, Submission Rule, Lock, Approval):
// periods down, Metrics across, well beyond the 50 values of `submitObservations`. Every filled cell goes through that
// same operation, so it meets what one value meets: who submits for the Metric, its Sources, Submission Rule, Locks,
// condensed periods and Approvals. Nothing is shortcut: the table only saves the program the 50-value chunks.
// Outside data: shapes, sizes and periods are checked whole and first, so a table that is refused wrote nothing; after
// that one cell is refused on its own and never stops or changes the others.
import { assertScope, type Actor, type KeyActor } from "./actor";
import { submitObservations, VALUES_PER_CALL, type ApiItemResult } from "./api-submissions";
import { submissionEffects, type SubmissionEffects } from "./submissions";

/** The most Metrics (columns) one table may name. */
export const TABLE_COLUMNS_MAX = 50;
/** The most periods (rows) one table may hold. */
export const TABLE_ROWS_MAX = 500;
/** The most filled cells one table may send: ten times a call of several values. Each cell does what one value does, so
 * the call stays within what one request can finish. */
export const TABLE_CELLS_MAX = 500;

/** A table: the Metrics' slugs, and for each period its first day and one value per Metric in the same order. A
 * cell left `null` is left alone: nothing is sent, counted or answered for it. */
export type ValueTable = { metrics: string[]; rows: { period: string; values: (number | null)[] }[] };

/** What became of one filled cell: the place in the table (0-based `row` and `column`), the period as sent, and what a
 * single value answers. A cell the key's creator may not send to answers `not_found`, as for one that does not exist. */
export type TableCellResult = ApiItemResult & { row: number; column: number; period_sent: string };

/** Whether the text is a real calendar day, YYYY-MM-DD. */
function isDay(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Checks the table's shape and size and returns its filled cells; throws a plain Error (the API answers 422 with its words), writing nothing, for anything else.
 * Cells with a value that is no finite number stay in, to be refused one by one. */
function cellsOf(table: ValueTable): { row: number; column: number; slug: string; period: string; value: unknown }[] {
  if (!table || !Array.isArray(table.metrics) || !Array.isArray(table.rows)) throw new Error("Send the Metrics and the rows of the table.");
  const { metrics, rows } = table;
  if (!metrics.length || metrics.length > TABLE_COLUMNS_MAX) throw new Error(`Name 1 to ${TABLE_COLUMNS_MAX} Metrics.`);
  if (!rows.length || rows.length > TABLE_ROWS_MAX) throw new Error(`Send 1 to ${TABLE_ROWS_MAX} rows.`);
  if (!metrics.every((m) => typeof m === "string" && m.length > 0 && m.length <= 100)) throw new Error("Each Metric is named by its slug.");
  if (new Set(metrics).size !== metrics.length) throw new Error("Each Metric may be named once.");
  const days = new Set<string>();
  const cells: { row: number; column: number; slug: string; period: string; value: unknown }[] = [];
  rows.forEach((r, row) => {
    if (!r || !isDay(r.period)) throw new Error(`Row ${row + 1}: the period must be a day, YYYY-MM-DD: the first day of the period.`);
    if (days.has(r.period)) throw new Error(`Row ${row + 1}: ${r.period} is in the table twice.`);
    days.add(r.period);
    if (!Array.isArray(r.values) || r.values.length !== metrics.length) throw new Error(`Row ${row + 1}: send one value or null for each of the ${metrics.length} Metrics.`);
    r.values.forEach((value, column) => { if (value !== null && value !== undefined) cells.push({ row, column, slug: metrics[column]!, period: r.period, value }); });
  });
  if (!cells.length) throw new Error("The table holds no value.");
  if (cells.length > TABLE_CELLS_MAX) throw new Error(`A table may hold at most ${TABLE_CELLS_MAX} values; this one holds ${cells.length}. Send it in several calls.`);
  return cells;
}

/** Submits a table of values (scope values:submit), cell by cell through `submitObservations`, so each meets the rules
 * of one value and is answered on its own: one that is refused, locked or not found does not stop or change the others.
 * Recorded per Metric, oldest period first, so a Metric's Unusual Value check compares a value with the one before it as
 * it stands by then. Results come back in table order (by row, then column). `untouched`: nothing at all was written.
 * Visibility: no total or comparison is made across cells, and a Metric the creator does not see answers as one that
 * does not exist. The caller claims the cells against the key's daily limit first (`claimValues`). */
export async function submitValueTable(actor: Actor | KeyActor, table: ValueTable, effects: SubmissionEffects = submissionEffects): Promise<{ results: TableCellResult[]; untouched: boolean }> {
  assertScope(actor, "values:submit");
  const cells = cellsOf(table).sort((a, b) => a.column - b.column || a.period.localeCompare(b.period));
  const results: TableCellResult[] = [];
  let untouched = true;
  for (let at = 0; at < cells.length; at += VALUES_PER_CALL) {
    const chunk = cells.slice(at, at + VALUES_PER_CALL);
    // A value that is no finite number is refused here, as the one-value route's schema refuses it.
    const sendable = chunk.filter((c) => typeof c.value === "number" && Number.isFinite(c.value));
    const done = sendable.length ? await submitObservations(actor, sendable.map((c) => ({ metric: c.slug, value: c.value as number, period: c.period })), effects) : { results: [], untouched: true };
    if (!done.untouched) untouched = false;
    let next = 0;
    for (const c of chunk) {
      const place = { row: c.row, column: c.column, period_sent: c.period };
      if (sendable.includes(c)) results.push({ ...done.results[next++]!, ...place });
      else results.push({ metric: c.slug, status: "refused", code: "unprocessable", detail: "The value is not a number.", ...place });
    }
  }
  return { results: results.sort((a, b) => a.row - b.row || a.column - b.column), untouched };
}
