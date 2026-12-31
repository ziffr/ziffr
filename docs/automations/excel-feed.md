# Microsoft Excel to Ziffr (Automation Template for a Feed)

This n8n workflow reads a table in an Excel workbook every morning and records its numbers as the values of your Metrics. Use it when numbers such as headcount or monthly cost already live in Excel.

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Ziffr never runs it, never reads your workbook and never holds your Microsoft login. It sends through a [Feed](../guides/feeds.md), with a Feed Key that you keep in an n8n credential (a file downloaded in Ziffr with a new key holds the key itself, so do not share that file).

<!-- tried:start n8n/excel (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`excel-feed.json`](excel-feed.json) | Excel to Ziffr | Every day at 9 (UTC) as shipped (the file Ziffr makes for a Feed runs at the Feed's own time): asks Ziffr which periods are filled, reads the table, checks each row, sends the good ones, and fails the run if Ziffr refuses a value. |

## The table

The workbook must be on OneDrive or SharePoint, because n8n reads it through Microsoft's online service. Select your cells and choose **Insert**, **Table**, with headers. The order of the columns does not matter, capitals in a header do not matter, and other columns never leave the workbook.

| Column | What it holds |
|---|---|
| `metric` | The Metric's slug, the last part of the Metric's address. |
| `value` | A plain number. Not text and no unit. A cell that shows `12 %` holds `0.12`, so use a column that holds the number you mean. |
| `period` | Optional. The first day of the period: a date cell or the text `2026-10-01`. Empty means the current period. |

Northwind's finance lead keeps one row per Metric and month, for example `cost`, `182500`, `2026-11-01`, and adds three new rows at each month end.

A row Ziffr would refuse (not a slug, not a number, not a day, or the same Metric and period twice) is skipped, and the run's output says which row and why. Empty rows are ignored. At most 500 rows go in one run.

## Single cells and history from any sheet

For numbers that stand anywhere in a workbook, in a cell with a formula too, you need no table. Nothing is calculated, by Ziffr or by the workflow: each value is exactly what stands in the cell. If you need a sum, a difference or a percentage, put a formula in your sheet and point at that cell.

When you download the file in Ziffr, open **Read single cells instead of a table** and give each Metric a cell, such as `Summary!F17` or `'P&L 2026'!C4`, or a range of dates and a range of values, such as `Plan!B3:M3` and `Plan!B7:M7`. They are written into the **Settings** node of the file. You can also write or change them there (**Add Field**, type **String**):

| Name | Value | What is sent |
|---|---|---|
| `workbookId` | the file's id | |
| `cell:monthly-revenue` | `Summary!F17` | the number in F17, for the current period |
| `dates:new-customers` | `Plan!B3:M3` | with the next line: one figure per period |
| `values:new-customers` | `Plan!B7:M7` | |

The part after the colon is the Metric's slug, the last part of its address in Ziffr.

- **Add a number:** add its line.
- **A number moved:** change the value of its line.
- **Add history:** replace the `cell:` line by a `dates:` and a `values:` line. Each is one row or one column, both the same length; they may be on different tabs. A date is a date cell or text such as `Jan 2026` or `2026-01`. Ziffr's part is only to take the Metric's period that holds the date.
- **Add a Metric later:** create it in Ziffr, add the Feed under **Who submits**, add its line.

The value is read as it is stored: a cell that shows 12 % holds 0.12, and 0.12 is sent. An empty cell, text or an error such as `#REF!` is left out and named in the run (**Check the answers**, `skippedRows`), never sent as 0. If two cells fall in the same period of one Metric, neither is sent. A future period is not sent, and a past period that already holds a value is not sent again. A range holds at most 366 cells, and one file made by Ziffr reads at most 500 history cells. Ziffr writes the cells into the file only and does not keep them: give them again for a new download.

## Set up

First [create the Feed in Ziffr](README.md#set-up-a-feed-in-ziffr) and add it under **Who submits** of each Metric. Then:

<!-- steps:start n8n/excel (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
2. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `excel-feed.json`.
3. If you gave Ziffr the workbook, sheet and table before downloading, they are already in the **Settings** node; if not, open it and fill in the workbook's id (the OneDrive or SharePoint item id), the name of the sheet and the name of the table. Check my setup in Ziffr tells you when one is still missing. The starter workbook from Ziffr has the table `ZiffrValues` on a sheet `Values`, with the columns `metric`, `value` and `period` and a row for each of `metric-slug`.
4. Numbers that stand in single cells need no table: give the cells in Ziffr when you download, or add lines in the **Settings** node such as `cell:metric-slug` = `Summary!F17` (history: `dates:metric-slug` and `values:metric-slug`). Nothing is calculated: each value is the cell's own, so put any formula in the sheet.
5. Add the credential **Microsoft Excel OAuth2 API** in n8n and choose it in **Read the table** and **Read the cells**. n8n's credential needs an app registration in Microsoft Entra (a client id and secret); n8n's Microsoft credentials guide says how. Ask for the least access you can: the template only reads, so grant read access to files if n8n lets you choose.
6. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
7. Press **Execute workflow** once. In Ziffr the Metrics `metric-slug` show the values, from "Feed". Then activate the workflow (newer n8n: **Publish**). The schedule node is named for when it runs.
8. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures are not recorded a second time, so nothing is counted twice.
- If the run stops at **Read the table**, the app registration or the table name is wrong: check the credential first.

<!-- steps:end -->

## What happens to a value

- The **current period** is checked like any value: an Unusual Value waits for Approval. It is sent on every run. A Feed that updates as State (every new one made with **New Feed** or with a template) counts the same figure once; a changed figure takes the place of the one this Feed sent before, also for a Metric whose values add up or are all kept. Other people's values stay.
- A **past period that already has a value** is not sent again. To correct it, change it in Ziffr.
- A **past period with no value** is an Import: recorded without the Unusual Value check.
- Running twice records nothing twice.
- A **refused value** fails the run in n8n. The other values of that run are recorded.

## Without n8n

Ziffr never reads your workbook itself. n8n is only one way to send the numbers. Other ways, which we have not built or tried:

- Copy the cells and use **Paste values** in the Metrics list, or **Paste history** on a Metric.
- Write a Power Automate flow or an Office Script that calls `POST /api/v1/feed/observations`. Examples are in Ziffr under **Connections**, **Coming in**, **Feeds**, in the Feed's **Send values**. Your script must send the period's first day, send an `Idempotency-Key` and read the filled periods (`GET /api/v1/feed`) so it does not send them again.

## Limits

- Numbers only, as above.
- One table per workflow. For more, import it again.
- Dates before 1 March 1900 are not read as dates; the row is skipped with its number.
- A Feed may record 10,000 values a day unless your Installation sets another limit, at most 500 at a time.
- The Feed Key can only write values for its Feed's Metrics. If it leaks, revoke it in Ziffr under **Connections**, **Coming in**, **Feeds**.
- Whoever can edit the table can change a Metric's value.
- If a newer n8n asks for other node settings, import the file again or fix the node.

## Related

[Feeds](../guides/feeds.md) · [Google Sheets](google-sheets-feed.md) · [Forms](forms-feed.md) · [All Automation Templates](README.md)
