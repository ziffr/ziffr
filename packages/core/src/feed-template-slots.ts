// What a person is asked at the download of an Automation Template (spec 0043; GLOSSARY: Automation Template, Feed,
// Metric): which figure fills which Metric, the period a template can fill, and where its sheet is. Pure, with no
// database, so the panel can use it too. Security: everything typed here is written into a file, so each value is
// matched against a closed set (the figure) or a strict shape (the sheet's id and tab name) on the server; a value an
// n8n workflow could read as an expression ("=" first, or "{{") is refused.
import type { Period } from "./types";

/** One figure of a template that fills one Metric: the name of its field in the Settings node, its words, and the only period it fits (null: any). */
export type TemplateFigure = { setting: string; label: string; period: Period | null };

/** Templates that only work for one period. */
const TEMPLATE_PERIOD: Record<string, Period> = { stripe: "month", shopify: "month", hubspot: "month", bigquery: "month", snowflake: "month" };

/** The words of a Settings field, where its name alone does not say enough. */
const LABELS: Record<string, string> = {
  "stripe.mrrMetric": "Monthly recurring revenue (MRR)", "stripe.customersMetric": "Customers", "stripe.churnedMetric": "Churned customers",
  "shopify.ordersMetric": "Orders", "shopify.salesMetric": "Total sales", "shopify.customersMetric": "New customers",
  "hubspot.dealsWonMetric": "Deals won", "hubspot.newContactsMetric": "New contacts",
  closedMetric: "Closed this quarter", pipelineMetric: "Pipeline value", commitMetric: "Commit", bestCaseMetric: "Best case",
};

/** The one period this template can fill, or null when any period works. */
export function templatePeriod(templateId: string): Period | null {
  return TEMPLATE_PERIOD[templateId] ?? null;
}

/** The figures a template asks about, read from the names of its Settings fields (those ending in "Metric"). */
export function figuresOf(templateId: string, settings: readonly string[]): TemplateFigure[] {
  return settings.filter((s) => /^[A-Za-z]+Metric$/.test(s)).map((setting) => {
    const plain = setting.slice(0, -"Metric".length).replace(/([A-Z])/g, " $1").toLowerCase();
    // Attio's figures are by quarter, except those of the year.
    const period: Period | null = templateId === "attio-forecast" ? (setting.startsWith("year") ? "year" : "quarter") : templatePeriod(templateId);
    return { setting, label: LABELS[`${templateId}.${setting}`] ?? LABELS[setting] ?? plain.charAt(0).toUpperCase() + plain.slice(1), period };
  });
}

/** Which Settings fields hold a template's sheet, or null when it reads none. */
export function sheetFieldsOf(templateId: string): { id: string; tab: string; table?: string } | null {
  if (templateId === "google-sheets" || templateId === "google-forms") return { id: "spreadsheetId", tab: "sheetName" };
  return templateId === "excel" ? { id: "workbookId", tab: "sheetName", table: "tableName" } : null;
}

/** A sheet's id from what was typed (an id, or for Google the whole link), checked; "" for nothing typed. */
export function sheetId(templateId: string, typed: unknown): string {
  const text = typeof typed === "string" ? typed.trim() : "";
  if (!text) return "";
  if (templateId === "excel") {
    if (/^[A-Za-z0-9!_-]{10,200}$/.test(text)) return text;
    throw new Error("That is not a workbook id. It has only letters, digits, ! - and _.");
  }
  const id = /^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:[/?#]|$)/.exec(text)?.[1] ?? text;
  if (/^[A-Za-z0-9_-]{20,100}$/.test(id)) return id;
  throw new Error("Paste the sheet's link, or its id (the long text between /d/ and /edit).");
}

/** A tab's name, checked; "" for nothing typed. */
export function tabName(typed: unknown): string {
  const text = typeof typed === "string" ? typed.trim() : "";
  if (!text) return "";
  if (text.length > 100 || text.startsWith("=") || text.includes("{{") || /[\p{Cc}[\]*?:/\\]/u.test(text)) {
    throw new Error("A tab name has at most 100 characters and none of [ ] * ? : / \\, and does not start with =.");
  }
  return text;
}

/** An Excel table's name, checked; "" for nothing typed. Excel's own rule: starts with a letter or _, no spaces. */
export function tableName(typed: unknown): string {
  const text = typeof typed === "string" ? typed.trim() : "";
  if (!text) return "";
  if (/^[A-Za-z_][A-Za-z0-9_.]{0,254}$/.test(text)) return text;
  throw new Error("A table name starts with a letter or _, and has only letters, digits, _ and . (no spaces).");
}

/** Where a template reads from, as typed: the sheet (link or id), the tab, and for Excel the table. */
export type TemplateSheet = { id?: string; tab?: string; table?: string };

/** The same, checked: every field is a string, "" for nothing given, and only the fields this template has. */
export function checkedSheet(templateId: string, typed: unknown): Required<TemplateSheet> {
  const fields = sheetFieldsOf(templateId);
  const t = (typed && typeof typed === "object" ? typed : {}) as Record<string, unknown>;
  return {
    id: fields ? sheetId(templateId, t.id) : "",
    tab: fields ? tabName(t.tab) : "",
    table: fields?.table ? tableName(t.table) : "",
  };
}

/** The names, in plain words, of what is still not given for a template that reads a sheet. */
export function missingSheet(templateId: string, given: TemplateSheet): string[] {
  const fields = sheetFieldsOf(templateId);
  if (!fields) return [];
  return [
    ...(given.id ? [] : [templateId === "excel" ? "Workbook id" : "Sheet link or id"]),
    ...(given.tab ? [] : ["Tab name"]),
    ...(!fields.table || given.table ? [] : ["Table name"]),
  ];
}

/** The most cells one range may hold, and all value ranges of one file together. */
const MAX_RANGE_CELLS = 366;
const MAX_VALUE_CELLS = 500;

/** Whether a template can read single cells and ranges instead of a table: Google Sheets and Excel. */
export const readsCells = (templateId: string): boolean => templateId === "google-sheets" || templateId === "excel";

/** One row or column of cells on a tab, as typed: the canonical text and the number of cells. */
export type CellRange = { text: string; size: number };

/** A cell or a range such as `Summary!F17`, `'P&L 2026'!C4` or `Plan!B3:M3`; null for anything else. Only a tab name and
 * cell addresses can come out, so nothing typed here reaches a formula, an n8n expression or another part of an address.
 * The same rules stand in the workflow's own reader (scripts/automation-templates/helpers/cells.js; a test holds them together). */
export function cellRange(typed: unknown): CellRange | null {
  const m = /^(?:'((?:[^']|'')+)'|([^'!=][^'!]*))!\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})(?::\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6}))?$/.exec(String(typed ?? "").trim());
  if (!m) return null;
  const tab = (m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2]).trim();
  if (!tab || tab.length > 100 || tab.startsWith("=") || tab.includes("{{") || /[\p{Cc}[\]*?:/\\]/u.test(tab)) return null;
  const column = (letters: string) => [...letters.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  const from = { c: column(m[3]), r: Number(m[4]), a: m[3].toUpperCase() + m[4] };
  const to = m[5] === undefined ? from : { c: column(m[5]), r: Number(m[6]), a: m[5].toUpperCase() + m[6] };
  if ([from, to].some((p) => p.c > 16384 || p.r > 1048576)) return null;
  if (to.c < from.c || to.r < from.r || (to.c > from.c && to.r > from.r)) return null;
  const size = to.c - from.c + to.r - from.r + 1;
  if (size > MAX_RANGE_CELLS) return null;
  const quoted = /^[\p{L}\p{N}_]+$/u.test(tab) ? tab : `'${tab.replace(/'/g, "''")}'`;
  return { text: `${quoted}!${from.a === to.a ? from.a : `${from.a}:${to.a}`}`, size };
}

/** Where one Metric's figures stand: one cell for the current period, or a range of dates and one of values for its history. */
export type MetricCells = { cell?: string; dates?: string; values?: string };

/** One Metric's cells as typed, checked; null when nothing was typed. Throws in plain words, naming the Metric. */
export function checkedMetricCells(name: string, typed: unknown): MetricCells | null {
  const t = (typed && typeof typed === "object" ? typed : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 150) : "");
  const [cell, dates, values] = [text(t.cell), text(t.dates), text(t.values)];
  if (!cell && !dates && !values) return null;
  const who = `\u201c${name}\u201d`;
  if (cell) {
    if (dates || values) throw new Error(`For ${who}, give either one cell, or a range of dates and a range of values.`);
    const one = cellRange(cell);
    if (!one || one.size !== 1) throw new Error(`The cell for ${who} is not one cell. Write it as Summary!F17 or 'P&L 2026'!C4.`);
    return { cell: one.text };
  }
  if (!dates || !values) throw new Error(`Give both the dates and the values for ${who}.`);
  const [d, v] = [cellRange(dates), cellRange(values)];
  if (!d || !v) throw new Error(`The ${d ? "values" : "dates"} for ${who} are not one row or column of at most ${MAX_RANGE_CELLS} cells. Write them as Plan!B3:M3.`);
  if (d.size !== v.size) throw new Error(`The dates and the values for ${who} are not the same length (${d.size} and ${v.size} cells).`);
  return { dates: d.text, values: v.text };
}

/** The cells typed for the chosen Metrics, by Metric slug; `typed` is keyed by Metric id. Empty for a template that reads no cells. */
export function checkedCells(templateId: string, typed: unknown, metrics: readonly { id: number; slug: string; name: string }[]): Record<string, MetricCells> {
  const out: Record<string, MetricCells> = {};
  if (!readsCells(templateId) || !typed || typeof typed !== "object") return out;
  const given = typed as Record<string, unknown>;
  let cells = 0;
  for (const m of metrics) {
    const one = checkedMetricCells(m.name, Object.hasOwn(given, String(m.id)) ? given[String(m.id)] : undefined);
    if (!one) continue;
    out[m.slug] = one;
    if (one.values) cells += cellRange(one.values)!.size;
  }
  if (cells > MAX_VALUE_CELLS) throw new Error(`Together the ranges hold ${cells} cells; one file reads at most ${MAX_VALUE_CELLS}. Choose shorter ranges.`);
  return out;
}
