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

/** The Feed mode a new Feed gets when it is made with this template (#3572): a period's set is replaced in State, and a
 * set takes no notes, so only the template that needs State gets it. */
export function templateFeedMode(templateId: string): "events" | "state" {
  return templateId === "attio-forecast" ? "state" : "events";
}

/** Which Settings fields hold a template's sheet, or null when it reads none. */
export function sheetFieldsOf(templateId: string): { id: string; tab: string } | null {
  if (templateId === "google-sheets" || templateId === "google-forms") return { id: "spreadsheetId", tab: "sheetName" };
  return templateId === "excel" ? { id: "workbookId", tab: "sheetName" } : null;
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
