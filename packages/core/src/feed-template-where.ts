// Where a template reads from (GLOSSARY: Automation Template, Feed): the few things a downloaded file cannot know, such as the Google
// Sheet and its tab, asked once in Ziffr and written into the file's Settings node. Pure rules only: what a template asks for, and the
// shape and size of each answer (checked again on the server; a pasted Google Sheets link is turned into its id here, never in the browser).
// Security: the answers are text from a browser, so each is cut to a known shape; a value that n8n would run as an expression (a leading
// "=") or that holds control characters is refused; only the fields a template names are taken.

/** One thing a template asks for: the field's name, the Settings line it fills, and the words a person sees. */
export type TemplateAsk = { field: string; setting: string; label: string; hint: string; placeholder: string };

/** What each template asks for beyond the Metrics; a template not listed asks nothing. */
export const TEMPLATE_ASKS: Record<string, TemplateAsk[]> = {
  "google-sheets": [
    { field: "sheet", setting: "spreadsheetId", label: "Sheet link or id", hint: "Paste the address of the Google Sheet from your browser. Ziffr takes the id out of it.", placeholder: "https://docs.google.com/spreadsheets/d/…" },
    { field: "tab", setting: "sheetName", label: "Tab name", hint: "The name on the tab at the bottom of the sheet (a sheet made by File, Import is often called Untitled).", placeholder: "e.g. Ziffr numbers" },
  ],
  excel: [
    { field: "workbook", setting: "workbookId", label: "Workbook id", hint: "The id of the workbook on OneDrive or SharePoint.", placeholder: "e.g. 01ABCDEF…" },
    { field: "sheet", setting: "sheetName", label: "Sheet name", hint: "The name on the sheet's tab.", placeholder: "e.g. Sheet1" },
    { field: "table", setting: "tableName", label: "Table name", hint: "The name of the table that holds the rows.", placeholder: "e.g. Ziffr" },
  ],
};

/** The most characters one answer may have before it is looked at. */
const MOST = 400;
const ID = /^[A-Za-z0-9_-]{20,100}$/;
const EXCEL_ID = /^[A-Za-z0-9!_.-]{4,200}$/;
const TABLE = /^[A-Za-z_][A-Za-z0-9_.]{0,254}$/;
// eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/** The Google Sheets id in a pasted link (`https://docs.google.com/spreadsheets/d/<id>/edit#gid=0`) or an id typed as it is. */
export function googleSheetId(text: string): string | null {
  const t = text.trim();
  if (ID.test(t)) return t;
  const m = /^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d{1,2}\/)?d\/([A-Za-z0-9_-]{20,100})(?:[/?#]|$)/.exec(t);
  return m ? m[1] : null;
}

/** A tab or sheet name: 1 to 100 characters, no control characters, and not starting with "=" (n8n would run that as an expression). */
function nameOf(text: string, what: string): string {
  const t = text.trim();
  if (!t || t.length > 100) throw new Error(`${what} is 1 to 100 characters.`);
  if (CONTROL.test(t)) throw new Error(`${what} has a character that is not allowed.`);
  if (t.startsWith("=")) throw new Error(`${what} cannot start with =.`);
  return t;
}

/** What a person gave for one template, cut to what the template asks for: blank answers are left out, an unknown field or a wrong shape is refused in plain words. */
export function cleanTemplateWhere(templateId: string, raw: unknown): Record<string, string> {
  if (raw == null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("Where the numbers are is a few lines of text.");
  const asks = TEMPLATE_ASKS[templateId] ?? [];
  const given = raw as Record<string, unknown>;
  for (const k of Object.keys(given)) if (!asks.some((a) => a.field === k)) throw new Error("This template does not ask for that.");
  const out: Record<string, string> = {};
  for (const a of asks) {
    const v = given[a.field];
    if (v == null) continue;
    if (typeof v !== "string") throw new Error(`${a.label} is text.`);
    if (!v.trim()) continue;
    if (v.length > MOST) throw new Error(`${a.label} is too long.`);
    if (templateId === "google-sheets" && a.field === "sheet") {
      const id = googleSheetId(v);
      if (!id) throw new Error("That does not look like a Google Sheets link. Open the sheet and copy the address from the browser, or paste its id.");
      out[a.field] = id;
    } else if (templateId === "excel" && a.field === "workbook") {
      if (!EXCEL_ID.test(v.trim())) throw new Error("The workbook id has letters, digits and ! _ . - only, 4 to 200 of them.");
      out[a.field] = v.trim();
    } else if (templateId === "excel" && a.field === "table") {
      if (!TABLE.test(v.trim())) throw new Error("A table name has letters, digits, underscores and dots only, and starts with a letter or an underscore.");
      out[a.field] = v.trim();
    } else out[a.field] = nameOf(v, a.label);
  }
  return out;
}

/** The labels of what a template asks for and `where` does not hold yet, in the order asked. */
export function missingTemplateWhere(templateId: string, where: Record<string, string> | null | undefined): string[] {
  return (TEMPLATE_ASKS[templateId] ?? []).filter((a) => !where?.[a.field]).map((a) => a.label);
}
