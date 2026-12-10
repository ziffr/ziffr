// The starter workbook for the Microsoft Excel template (spec 0043, ticket 5; GLOSSARY: Automation Template, Feed,
// Metric): an .xlsx with a sheet "Values" holding one Excel table, columns metric, value, period, one row per Metric
// the person picked (its slug, value and period empty), and a sheet "Notes" saying what each column means. Built in the
// browser for the person who asked, from the slugs the core already checked; no file on a server and nothing shared.
// Written by hand (a zip of XML) because the SheetJS build we use cannot write tables, and the template reads a table.
import { zipSync, strToU8 } from "fflate";

/** The name the table has; the person types it into the template's Settings node. */
export const STARTER_TABLE_NAME = "ZiffrValues";
/** The sheet the table is on. */
export const STARTER_SHEET_NAME = "Values";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const text = (ref: string, s: string) => `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(s)}</t></is></c>`;

const NOTES = [
  "What the Values sheet is for",
  "metric: the slug of the Metric (lower case letters, digits and hyphens). Filled in for you; leave it as it is.",
  "value: a plain number such as 42, 3.5 or -12. No percent sign, no unit, no text.",
  "period: optional. The first day of the period the value is for, such as 2026-10-01. Left empty, the value is for the current period.",
  `Keep the data in the table called ${STARTER_TABLE_NAME}; add a row for each value. Other columns are ignored.`,
  "Put this workbook on OneDrive or SharePoint, then give its id, the sheet name (Values) and the table name to the n8n template's Settings node.",
];

const HEAD = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;
const RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006";
const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="${OFFICE}/relationships/${type}" Target="${target}"/>`;
const SHEET_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/** The workbook as bytes. `slugs` are the Metrics' slugs, already checked by the core. */
export function starterWorkbook(slugs: string[]): Uint8Array {
  const rows = [["metric", "value", "period"], ...slugs.map((s) => [s, "", ""])];
  const last = rows.length;
  const sheetRows = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => (v === "" ? "" : text(`${"ABC"[c]}${i + 1}`, v))).join("")}</row>`).join("");
  const sheet1 = `${HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OFFICE}/relationships"><cols><col min="1" max="3" width="22" customWidth="1"/></cols><sheetData>${sheetRows}</sheetData><tableParts count="1"><tablePart r:id="rId1"/></tableParts></worksheet>`;
  const table = `${HEAD}<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="1" name="${STARTER_TABLE_NAME}" displayName="${STARTER_TABLE_NAME}" ref="A1:C${last}" totalsRowShown="0"><autoFilter ref="A1:C${last}"/><tableColumns count="3"><tableColumn id="1" name="metric"/><tableColumn id="2" name="value"/><tableColumn id="3" name="period"/></tableColumns><tableStyleInfo name="TableStyleMedium2" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`;
  const sheet2 = `${HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="120" customWidth="1"/></cols><sheetData>${NOTES.map((n, i) => `<row r="${i + 1}">${text(`A${i + 1}`, n)}</row>`).join("")}</sheetData></worksheet>`;
  return zipSync({
    "[Content_Types].xml": strToU8(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${SHEET_TYPE}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${SHEET_TYPE}.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${SHEET_TYPE}.worksheet+xml"/><Override PartName="/xl/tables/table1.xml" ContentType="${SHEET_TYPE}.table+xml"/></Types>`),
    "_rels/.rels": strToU8(`${HEAD}<Relationships xmlns="${RELS}">${rel("rId1", "officeDocument", "xl/workbook.xml")}</Relationships>`),
    "xl/workbook.xml": strToU8(`${HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OFFICE}/relationships"><sheets><sheet name="${STARTER_SHEET_NAME}" sheetId="1" r:id="rId1"/><sheet name="Notes" sheetId="2" r:id="rId2"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`${HEAD}<Relationships xmlns="${RELS}">${rel("rId1", "worksheet", "worksheets/sheet1.xml")}${rel("rId2", "worksheet", "worksheets/sheet2.xml")}</Relationships>`),
    "xl/worksheets/sheet1.xml": strToU8(sheet1),
    "xl/worksheets/_rels/sheet1.xml.rels": strToU8(`${HEAD}<Relationships xmlns="${RELS}">${rel("rId1", "table", "../tables/table1.xml")}</Relationships>`),
    "xl/worksheets/sheet2.xml": strToU8(sheet2),
    "xl/tables/table1.xml": strToU8(table),
  });
}
