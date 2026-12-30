# Google Forms to Ziffr (Automation Template for a Feed)

With this n8n workflow you turn the answers of a Google Form into numbers in Ziffr: a count, an average or a share for each period. Use it for surveys and check-ins that people answer in a form.

It is an [Automation Template](../../GLOSSARY.md), a file you import into your own n8n. It reads the form's response sheet (read only) and sends through a [Feed](../guides/feeds.md).

<!-- tried:start n8n/google-forms (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

An earlier version was tried on 2026-12-28 against a Google Forms test account, through n8n into a test Ziffr (next.ziffr.net). This version has not been. The whole flow ran: it read from the source and sent to Ziffr.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`google-forms-feed.json`](google-forms-feed.json) | Google Forms to Ziffr | Every day (or on the Feed's schedule): asks Ziffr which Metrics the Feed may fill, picks the ended, still empty periods, adds the answers up and sends one value for each Metric and period. A run with nothing to do ends quietly; a refused value fails the run. |

It fills the **last ended period** (day, week, month, quarter or year) of each Metric.

Northwind example: Northwind asks customers for a satisfaction score in a form. The monthly Metric "Satisfaction" has the figure text `avg:satisfaction-score`, so on 1 December it gets November's average.

## Set up

First [create the Feed in Ziffr](README.md#set-up-a-feed-in-ziffr), add it under **Who submits** of each Metric and give each Metric its figure text ([see below](#the-figures)). Then:

<!-- steps:start n8n/google-forms (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Google Forms open your form, choose **Responses**, then **Link to Sheets**: Google keeps every answer as a row in that sheet (the tab is usually called `Form Responses 1`, the first row holds the questions, and the first column `Timestamp` is when the answer came). If the form has no sheet yet, this makes one.
2. In Ziffr make a Metric for each figure you want, of the period you want to see (day, week, month, quarter or year), and let the Feed fill it.
3. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
4. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `google-forms-feed.json`.
5. In n8n add a credential **Google Sheets OAuth2 API** named `Google Sheets account` and choose it in **Read the form answers**. The Google account needs to read the response sheet.
6. Open the **Settings** node and fill in what you did not type at download: your Ziffr address, the sheet's id (the long string in its address, between `/d/` and `/edit`), the tab name (`Form Responses 1` unless you renamed it), your time zone, and only if they differ from the defaults `periodColumn` (the question that holds the period, `Timestamp` unless a question asks the person to type one), `numberFormat` (`auto`, `us` for 1,234.5 or `european` for 1.234,5) and `dateOrder` (`month-first` for 12/05/2026 as 5 December, or `day-first`).
7. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
8. In Ziffr give each Metric its **figure text** on the Feed (the optional **Figure** next to the Metric): `count` (how many answered), `count:<question>`, `avg:<question>`, `sum:<question>`, `min:<question>`, `max:<question>` or `share:<question>=<answer>` (the percent who gave that answer). Write the question as its header in small letters with hyphens: **Satisfaction score** is `satisfaction-score`. A figure with `=` can only be set by an Owner or Admin. The guide has a table.
9. Press **Execute workflow** once (it files the last period that has ended and is still empty), compare the figures with the sheet, and activate the workflow (newer n8n: **Publish**).
10. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure. A run with nothing new ends green and sends nothing.
- If the run stops with a list of headers, the `periodColumn` in **Settings** is not one of them: copy it from that list.
- A line in the output of **Figures** such as "3 answers skipped, not a period" names the rows whose period could not be read. They are left out of every figure.
- A period in which nobody answered gets no value, not 0. An answer 401 means the Feed Key is wrong, ended or revoked.

<!-- steps:end -->

## The sheet

Google Forms keeps the answers in a Google Sheet (in the form, **Responses**, **Link to Sheets**). The tab is usually called `Form Responses 1`. The first row holds the headers, the first column is `Timestamp`, and each response is one row:

| Timestamp | Satisfaction score | Would you recommend us? | Visitors | Month |
|---|---|---|---|---|
| 12/22/2026 14:03:11 | 5 | Yes | 1.234 | November 2026 |
| 12/22/2026 15:40:02 | 3 | No | | 11/2026 |
| 12/23/2026 09:12:45 | 4 | Yes | 1,250 | Q4 2026 |

A tick-box answer is the ticked items joined with commas, and a skipped question is an empty cell. If you made the sheet from a CSV file its tab may be called `Untitled`: use the name you see at the bottom of the sheet.

## The figures

The Feed tells the template which figure each Metric is. In Ziffr, open the Metric, choose the **Settings** tab and, under **Who submits**, type the **figure text** in **Figure for** followed by your Feed's name, then press **Save**. It is data, never code. The template matches a figure exactly and writes a question in small letters, so **in the figure a question is its header in small letters with hyphens**: `Satisfaction score` is `satisfaction-score`, `Would you recommend us?` is `would-you-recommend-us`.

| Figure text | What it is for the period |
|---|---|
| `count` | The number of responses. |
| `count:visitors` | The number of responses that answered that question. |
| `avg:satisfaction-score` | The average of the numbers answered (rounded to 2 decimals). |
| `sum:visitors` | The sum of the numbers answered. |
| `min:visitors`, `max:visitors` | The smallest and the largest number answered. |
| `share:would-you-recommend-us=yes` | The percent (0 to 100) of the people who answered that question who gave that answer. The answer is written in small letters too. For a tick-box question a response counts when any ticked item is that answer. |

A figure with `=` narrows the Metric, so only an Owner or Admin can set it. Anything else (an unknown name, a question the sheet does not have, a text with a quote or a semicolon) is skipped with its reason in the run report and never reaches anything. If two headers become the same word once written like this, that Metric is skipped and says which two.

Every response counts, even two from the same person. A period in which nobody answered gets **no value** (not 0), because Ziffr cannot tell an empty month from a wrong column.

Any figure that names a question (`avg:`, `sum:`, `min:`, `max:`, `count:<question>`, `share:<question>=<answer>`) can only be set by an Owner or Admin of the Workspace, because it chooses which column of your sheet reaches a Metric. A plain `count` can be set by whoever may set figures. The run reports counts, row numbers and column names, never what a person answered.

## Which period an answer belongs to

An answer counts in the period of its **Timestamp**. A form can also ask the person to type the period (`2026-11`, `November 2026`): name that question in the Setting `periodColumn` and its answer decides instead. The template reads:

| Written as | Read as |
|---|---|
| `12/22/2026 14:03:11`, `2026-12-22T14:03:11Z`, `22.12.2026 14:03:11`, `22 December 2026` | that day |
| `12/05/2026` | 5 December, or 12 May with `dateOrder` set to `day-first`; a number above 12 settles it itself, and dots are always day first |
| `2026-11`, `11/2026`, `11.2026`, `2026/11` | that month |
| `November 2026`, `Nov. 2026`, `März 2026` | that month (English and German names) |
| `Q4 2026`, `2026 Q4`, `Q4/2026`, `2026-Q4` | that calendar quarter |
| `2026` | that year |
| `2026-W48`, `KW 48 2026` | that ISO week (Monday to Sunday) |

An answer counts for a Metric when its period lies inside the Metric's period: a month answer counts for a quarter Metric, a quarter answer does not count for a month Metric. An answer with an empty period or one that is not a period is left out of every figure and the run says so, for example "3 answers skipped, not a period (row 4: soon; ...)". If every answer is like that, the run fails with it, because the column is wrong.

Numbers are read both ways: `1.234,5` and `1,234.5` (set `numberFormat` to `us` or `european` when yours is always one of them; in `auto` the last separator is the decimal one when both appear, and a single separator followed by exactly three digits is a thousands separator). Currency signs, spaces and `%` are dropped. An answer that is no number is left out of that figure.

**The closing window does not apply.** The snapshot figures of the CRM templates are read when the run happens, so one filed late carries "Approximate: filed N days late". Here each answer carries its own time, so the figure of a period is exact however late it is filed and has no such note.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `ziffrUrl` | | The address you open Ziffr at. |
| `spreadsheetId` | | The id of the response sheet. |
| `sheetName` | `Form Responses 1` | The tab. |
| `periodColumn` | `Timestamp` | The header of the question or column whose value is the period. |
| `numberFormat` | `auto` | `auto`, `us` (1,234.5) or `european` (1.234,5). |
| `dateOrder` | `month-first` | `month-first` or `day-first`, for dates such as 12/05/2026. |
| `timeZone` | | The time zone "the last ended period" is counted in, such as `Europe/Berlin`. |

## Rules and limits

- At most 50,000 responses and 200 columns are read, and the first 200 characters of a cell. More stops the run with the reason and sends nothing: copy old responses to another tab.
- The workflow never writes to the sheet.
- Only the Metric, the period and the number are sent to Ziffr. No answer, name or address leaves n8n.

## Related

- [Forms to Ziffr](forms-feed.md)
- [Google Sheets](google-sheets-feed.md)
