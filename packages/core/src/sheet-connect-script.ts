// The Apps Script that sends numbers from a Google Sheet to a Feed (spec 0145; GLOSSARY: Feed, Feed Key, Metric).
// The "Connect your Google Sheet" page and docs/guides/spreadsheets.md hand out this text; a test holds them together.
// Pure: it takes an address and rows that the caller checked, and puts them in as JavaScript literals only.

/** One row of the Ziffr tab: the Metric's slug, and one cell or a range of dates and one of values. */
export type SheetRow = { metric: string; cell?: string; dates?: string; values?: string };

// JSON is a JavaScript literal, apart from two line separators that older engines do not allow in a string.
const literal = (v: unknown) => JSON.stringify(v).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** The whole script for this address and these rows. */
export function googleScript(url: string, rows: SheetRow[]): string {
  const lines = rows.map((r) => `  ${literal([r.metric, r.cell ?? "", r.dates ?? "", r.values ?? ""])},`).join("\n");
  return `const ZIFFR_URL = ${literal(url)};

// What the Ziffr tab starts with: metric, one cell, or dates and values. Change the tab, not these lines.
const ROWS = [
${lines}
];

/** Run this once: it adds the Ziffr tab, sends your numbers and then sends them every day. */
function setUp() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const tab = book.getSheetByName("Ziffr") || book.insertSheet("Ziffr");
  if (tab.getLastRow() === 0) tab.appendRow(["metric", "cell", "dates", "values"]);
  const have = tab.getDataRange().getValues().map((row) => row[0]);
  // A sheet takes a first ' as a mark for text, so a quoted tab name gets a second one.
  const text = (v) => (v.startsWith("'") ? "'" + v : v);
  for (const row of ROWS) if (!have.includes(row[0])) tab.appendRow(row.map(text));
  for (const trigger of ScriptApp.getProjectTriggers()) {
    if (trigger.getHandlerFunction() === "sendToZiffr") ScriptApp.deleteTrigger(trigger);
  }
  ScriptApp.newTrigger("sendToZiffr").timeBased().everyDays(1).create();
  sendToZiffr();
}

/** The rows of the Ziffr tab, turned into what Ziffr takes. */
function sendToZiffr() {
  const key = PropertiesService.getScriptProperties().getProperty("ZIFFR_FEED_KEY");
  if (!key) throw new Error("Add the script property ZIFFR_FEED_KEY first.");
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const zone = book.getSpreadsheetTimeZone();
  const day = (d) => (d instanceof Date ? Utilities.formatDate(d, zone, "yyyy-MM-dd") : String(d).trim());
  // A tab name in quotes that was typed into a cell has lost its first quote; it is put back.
  const read = (address) => book.getRange(/^[^']+'!/.test(address) ? "'" + address : address).getValues().flat();
  const today = day(new Date());
  const items = [];

  for (const [metric, cell, dates, values] of book.getSheetByName("Ziffr").getDataRange().getValues().slice(1)) {
    if (!metric) continue;
    if (cell) {
      const value = read(cell)[0];
      if (typeof value === "number") items.push({ metric, value });
      continue;
    }
    const days = read(dates).map(day);
    const numbers = read(values);
    if (days.length !== numbers.length) throw new Error(metric + ": dates and values differ in length");
    days.forEach((period, i) => {
      const once = days.indexOf(period) === days.lastIndexOf(period);
      if (once && /^\\d{4}-\\d{2}-\\d{2}$/.test(period) && period <= today && typeof numbers[i] === "number") {
        items.push({ metric, period, value: numbers[i] });
      }
    });
  }

  const refused = [];
  for (let from = 0; from < items.length; from += 500) {
    const answer = UrlFetchApp.fetch(ZIFFR_URL + "/api/v1/feed/observations", {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + key },
      payload: JSON.stringify({ items: items.slice(from, from + 500) }),
    });
    for (const result of JSON.parse(answer.getContentText()).results) {
      console.log(result.metric + " " + (result.period || "") + ": " + result.status);
      if (result.status === "refused") refused.push(result.metric + ": " + result.detail);
    }
  }
  if (refused.length) throw new Error("Ziffr did not take:\\n" + refused.join("\\n"));
}
`;
}

/** The rows the guide shows. */
export const GUIDE_ROWS: SheetRow[] = [
  { metric: "monthly-revenue", cell: "Summary!F17" },
  { metric: "new-customers", dates: "Plan!B3:M3", values: "Plan!B7:M7" },
];
