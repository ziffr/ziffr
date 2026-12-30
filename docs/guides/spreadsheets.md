# Send numbers from a spreadsheet

Here your Google Sheet or Excel workbook sends its own numbers to Ziffr once a day, from single cells or from rows and columns of history. Use this when the numbers already stand in a spreadsheet and nobody should type them again.

Ziffr never opens your spreadsheet and never gets your Google or Microsoft sign-in. Your spreadsheet, or a tool beside it, sends the numbers with [the one call](connect-any-system.md#the-one-call) every system uses. For the other direction, a sheet that reads from Ziffr, see [Use in a spreadsheet](../user-guide/10-metrics.md#use-in-a-spreadsheet).

The scripts on this page are examples. You keep and change your own copy.

| Your spreadsheet | Use |
|---|---|
| Google Sheets | [a short script in the sheet](#google-sheets) |
| Excel, with Microsoft's tools | [an Office Script and Power Automate](#excel-with-power-automate) |
| Excel or Google Sheets, with n8n | [a ready file from Ziffr](#with-n8n) |
| any, a few numbers now and then | **Paste values** in the Metrics list, or **Paste history** on a Metric |

## Make a Feed

Do this once. You need to be an Owner or Admin.

1. Create the Metrics, if you do not have them. A Metric's **slug** is the last part of its address, such as `monthly-revenue`.
2. [Make a Feed and its key](connect-any-system.md#make-a-feed-and-its-key): make it with **New Feed**, choose **My own program**, tick the Metrics and copy the key. It is shown once.

## The Ziffr tab

The script and the Power Automate script read a tab named `Ziffr`, with these four headings in the first row and one row per Metric. The Google script adds the tab itself; for Power Automate you add it.

| metric | cell | dates | values |
|---|---|---|---|
| `monthly-revenue` | `Summary!F17` | | |
| `new-customers` | | `Plan!B3:M3` | `Plan!B7:M7` |

- **One cell** (`cell`) is the number for the current period.
- **History** (`dates` and `values`) is one row or one column each, of the same length. Each date is the **first day** of its period: a month is `2026-10-01`, a week is its Monday. A date cell that shows "Oct 2026" is fine when it holds the first day.
- Fill `cell`, or `dates` and `values`, not both. A tab name with a space or a sign needs quotes: `'P&L 2026'!C4`.
- A number moved? Change its row. A new Metric? Tick it on the Feed and add a row.

Nothing is calculated. The number is sent as the cell holds it (a cell that shows 12 % holds 0.12), so put any sum or percentage into your sheet as a formula. An empty cell, text or an error such as `#REF!` is left out, never sent as 0. A date in the future is left out, and so are two dates that are the same.

## Google Sheets

The quickest way is the page **Connect your Google Sheet**, which works [with n8n](#with-n8n). The script below is the way without n8n: you set it up by hand, with [a Feed of your own](#make-a-feed).

1. In your sheet choose "Extensions", "Apps Script".
2. Replace what is there with this script. Change `ZIFFR_URL` if your Ziffr has another address, and the lines of `ROWS` to your Metrics and cells.

```js skip="runs inside Google Sheets"
const ZIFFR_URL = "https://app.ziffr.net";

// What the Ziffr tab starts with: metric, one cell, or dates and values. Change the tab, not these lines.
const ROWS = [
  ["monthly-revenue","Summary!F17","",""],
  ["new-customers","","Plan!B3:M3","Plan!B7:M7"],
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
      if (once && /^\d{4}-\d{2}-\d{2}$/.test(period) && period <= today && typeof numbers[i] === "number") {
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
  if (refused.length) throw new Error("Ziffr did not take:\n" + refused.join("\n"));
}
```

3. Open "Project Settings" (the cog), "Script properties", and add the property `ZIFFR_FEED_KEY` with your key as its value. Save.
4. Back in the editor, choose `setUp` and press "Run". The first time, Google asks you to allow the script to read and write this spreadsheet, to call another service and to run by itself. It may warn that the app is not verified: the script is your own copy.
5. Look at the log below the editor, and at your Metrics in Ziffr. It now runs every day, also when your computer is off.

A number moved? Change its row in the `Ziffr` tab: a later run of `setUp` keeps your rows and only adds those of Metrics that have none.

When a run fails, Google emails you. Anyone who can edit the sheet can open the script's settings and read the key. The key can only send values for this Feed's Metrics and reads none; [revoke it](feeds.md) in Ziffr if it reaches the wrong person.

## Excel with Power Automate

This way is untried: we have not run it against a real Microsoft account. The tried way is [n8n](#with-n8n).

The workbook must be on OneDrive for work or SharePoint. An Office Script reads the tab, and Power Automate sends it, because a script that Power Automate runs cannot call another service itself. The "HTTP" step usually needs a premium Power Automate licence: check yours first.

1. In Excel choose "Automate", "New Script", replace what is there with this script and save it as `Ziffr`.

```ts skip="runs inside Excel as an Office Script"
function main(workbook: ExcelScript.Workbook): string {
  const read = (address: string) => {
    const at = address.lastIndexOf("!");
    const tab = address.slice(0, at).replace(/^'|'$/g, "").replace(/''/g, "'");
    return workbook.getWorksheet(tab).getRange(address.slice(at + 1)).getValues().flat();
  };
  // Excel keeps a date as the number of days since 1899-12-30.
  const day = (d: string | number | boolean) =>
    typeof d === "number" ? new Date(Math.round((d - 25569) * 86400000)).toISOString().slice(0, 10) : String(d).trim();
  const today = new Date().toISOString().slice(0, 10);
  const items: { metric: string; value: number; period?: string }[] = [];

  for (const row of workbook.getWorksheet("Ziffr").getUsedRange().getValues().slice(1)) {
    const [metric, cell, dates, values] = row.map((c) => String(c).trim());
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
      const value = numbers[i];
      const once = days.indexOf(period) === days.lastIndexOf(period);
      if (once && /^\d{4}-\d{2}-\d{2}$/.test(period) && period <= today && typeof value === "number") {
        items.push({ metric, period, value });
      }
    });
  }
  if (items.length > 500) throw new Error("More than 500 numbers: use shorter ranges.");
  return JSON.stringify({ items });
}
```

2. In Power Automate make a "Scheduled cloud flow" that runs once a day.
3. Add "Excel Online (Business)", "Run script": choose the workbook and the script `Ziffr`.
4. Add "HTTP": method `POST`, URI `https://app.ziffr.net/api/v1/feed/observations`, headers `Authorization` = `Bearer ` followed by your key and `Content-Type` = `application/json`, and as "Body" the "result" of the script step. In the step's settings turn on "Secure inputs", so the key is not shown in the run history.
5. So that a refused number is not missed, add a "Condition": when the HTTP body contains `"refused"`, then "Terminate" as "Failed".
6. Press "Test", and look at your Metrics in Ziffr.

## With n8n

The pages **Connect your Google Sheet** and **Connect your Excel workbook** write a whole n8n workflow for you. An Owner or Admin opens them from a set-up Starter Kit, from the Starter Kit's own page, or with **Set up** beside a Feed you make under **Connections**, **Coming in**, **Feeds**. You need n8n: n8n Cloud or your company's own, where IT sets up the Google or Microsoft sign-in once.

The workflow reads one tab of your file, named `Ziffr`, and sends what stands there. Write it as columns `Name`, `Period`, `Value`, or as a table with the names down the first column and the periods across the first row. Each name is the Metric's name in Ziffr. A name Ziffr does not know, or one that two of the Metrics share, is listed in the n8n run and not sent; no Metric is created. This tab is not the `Ziffr` tab of the script below, which lists cell addresses.

1. On the page, tick the numbers to send. Those of your last import from a `Ziffr` tab are ticked for you.
2. Paste the link of the file, from Google Sheets, Excel, OneDrive, SharePoint or Teams.
3. Press **Download my workflow** and follow the steps on the page.

For a file in SharePoint or Teams, n8n needs a sign-in of the type "Microsoft OAuth2 API" with the Scope the page shows. IT provides its Client ID and Client Secret and may have to approve it.

The file holds your Feed Key, so keep it to yourself. The key can only send these numbers, and you can [revoke it](feeds.md) on the Feed. Downloading again ends the key of your earlier file: an older workflow stops until you import the new one.

You can also build the same workflow from a Feed's page: choose the **Google Sheets** or **Excel** template, open **Read single cells instead of a table**, give your cells and ranges and download. The steps: [Google Sheets](../automations/google-sheets-feed.md), [Excel](../automations/excel-feed.md). That way needs no `Ziffr` tab.

## What happens to a number

| In the run | Meaning |
|---|---|
| `recorded` | The value is in. |
| `unchanged` | Ziffr already had exactly this. Sending every day is safe. |
| `awaiting_approval` | It waits for a person to approve it. |
| `locked` | The period is closed. The value went to the Metric's owner as a proposed Correction. |
| `refused` | Not taken; the detail says why, for example a Metric the Feed may not fill, or a date that is not the first day of a period. |

Change a number in your history range and the next run corrects it in Ziffr.

## Related

- [Connect any system](connect-any-system.md)
- [Feeds](feeds.md)
- [Use in a spreadsheet](../user-guide/10-metrics.md#use-in-a-spreadsheet)
