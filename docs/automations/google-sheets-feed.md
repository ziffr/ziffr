# Google Sheets to Ziffr (Automation Template for a Feed)

This n8n workflow reads a Google Sheet every morning and records its numbers as the values of your Metrics. Use it when somebody already keeps numbers such as headcount, absence or monthly cost in a sheet and nobody should have to retype them.

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Ziffr never runs it and never holds your Google account. It sends through a [Feed](../guides/feeds.md), with a Feed Key that you keep in an n8n credential (a file downloaded in Ziffr with a new key holds the key itself, so do not share that file).

<!-- tried:start n8n/google-sheets (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

An earlier version was tried on 2026-12-28 against a Google Sheets test account, through n8n into a test Ziffr (next.ziffr.net). This version has not been. The whole flow ran: it read from the source and sent to Ziffr.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`google-sheets-feed.json`](google-sheets-feed.json) | Google Sheets to Ziffr | Every day at 9 (UTC) as shipped (the file Ziffr makes for a Feed runs at the Feed's own time): asks Ziffr which periods are filled, reads the sheet, checks each row, sends the good ones, and fails the run if Ziffr refuses a value. |

## The sheet

One row per value, under a header row. The order of the columns does not matter. Other columns are ignored and never leave the sheet.

| Column | What it holds |
|---|---|
| `metric` | The Metric's slug, the last part of the Metric's address: small letters, digits and hyphens. |
| `value` | A plain number such as `42`, `3.5` or `-12`. No percent sign, thousands separator or unit. |
| `period` | Optional. The first day of the period, written `2026-10-01`. Empty means the current period. Use it to fill past months. |

Northwind keeps its monthly people and cost numbers like this:

| metric | value | period |
|---|---|---|
| headcount | 48 | 2026-11-01 |
| absence-rate | 3.4 | 2026-11-01 |
| cost | 182500 | 2026-11-01 |

A row Ziffr would refuse (not a slug, not a number, not a day, or the same Metric and period twice) is skipped, and the run's output says which row and why. Empty rows are ignored. At most 500 rows go in one run.

## Starter sheet

In Ziffr, **Fill from n8n** (on a Metric, or after **Set up from a Pack**) offers a starter sheet: a CSV file with the columns `metric`, `value` and `period` and one row for each Metric you picked. In a new Google Sheet choose **File**, **Import**, **Upload** to fill the sheet with it. It is made for you and is not a link to a shared sheet.

## Single cells and history from any sheet

For numbers that stand anywhere in a sheet, in a cell with a formula too, you need no table. Nothing is calculated, by Ziffr or by the workflow: each value is exactly what stands in the cell. If you need a sum, a difference or a percentage, put a formula in your sheet and point at that cell.

When you download the file in Ziffr, open **Read single cells instead of a table** and give each Metric a cell, such as `Summary!F17` or `'P&L 2026'!C4`, or a range of dates and a range of values, such as `Plan!B3:M3` and `Plan!B7:M7`. They are written into the **Settings** node of the file. You can also write or change them there (**Add Field**, type **String**):

| Name | Value | What is sent |
|---|---|---|
| `spreadsheetId` | the file's id | |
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

<!-- steps:start n8n/google-sheets (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
2. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `google-sheets-feed.json`.
3. If you gave Ziffr the sheet link and the tab name before downloading, they are already in the **Settings** node; if not, open it and fill in the sheet's id (the long string in its address, between `/d/` and `/edit`) and the name of the tab (the name on the tab at the bottom of the sheet; a sheet made by File, Import is often called `Untitled`). Check my setup in Ziffr tells you when one of them is still missing. The sheet needs the columns `metric`, `value` and, if you like, `period`: put `metric-slug` in the column `metric`.
4. Numbers that stand in single cells need no table: give the cells in Ziffr when you download, or add lines in the **Settings** node such as `cell:metric-slug` = `Summary!F17` (history: `dates:metric-slug` and `values:metric-slug`). Nothing is calculated: each value is the cell's own, so put any formula in the sheet.
5. Add the credential **Google Sheets OAuth2 API** in n8n and choose it in **Read the sheet** and **Read the cells**.
6. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
7. Press **Execute workflow** once. In Ziffr the Metrics `metric-slug` show the values, from "Feed". Then activate the workflow (newer n8n: **Publish**). The schedule node is named for when it runs.
8. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures are not recorded a second time, so nothing is counted twice.
- A row whose `metric` is not one of `metric-slug` is refused: check the spelling of the slug.

<!-- steps:end -->

## What happens to a value

- The **current period** is checked like any value: an Unusual Value waits for Approval. It is sent on every run, because it may still change. A Feed that updates as State (every new one made with **New Feed** or with a template) counts the same figure once; a changed figure takes the place of the one this Feed sent before, also for a Metric whose values add up or are all kept. Other people's values stay.
- A **past period that already has a value** is not sent again. To correct it, change it in Ziffr.
- A **past period with no value** is an Import: it is recorded without the Unusual Value check and marked as imported.
- Running twice records nothing twice.
- A **refused value** fails the run in n8n. The other values of that run are recorded.

## Limits

- Numbers only. Formatted cells such as `12 %` or `€ 1,200` are not read: add a column with the plain number.
- One sheet and one tab per workflow. For more, import it again.
- A Feed may record 10,000 values a day unless your Installation sets another limit, at most 500 at a time.
- The Feed Key can only write values for its Feed's Metrics. It is still a secret: if it leaks, revoke it in Ziffr under **Connections**, **Coming in**, **Feeds**.
- Whoever can edit the sheet can change a Metric's value. Share it as you would share the numbers.
- If a newer n8n asks for other node settings, import the file again or fix the node.

## Related

[Feeds](../guides/feeds.md) · [Microsoft Excel](excel-feed.md) · [Forms](forms-feed.md) · [All Automation Templates](README.md)
