# Google Sheets to Ziffr (Automation Template for a Feed)

One n8n workflow that reads a sheet every morning and sends the numbers in it to Ziffr as the values of your Metrics. It is an [Automation Template](../../GLOSSARY.md): a file in this repository that you import into your own n8n. Ziffr never runs it and never holds your Google account; the Feed Key it sends with lives in an n8n credential. It is the way to fill Metrics from numbers somebody already keeps in a spreadsheet, such as headcount, absence or the month's costs, without anyone retyping them. It sends through a [Feed](../guides/feeds.md), the same way as a program written with `@ziffr/feed-kit`.

<!-- tried:start n8n/google-sheets (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`google-sheets-feed.json`](google-sheets-feed.json) | Google Sheets to Ziffr | Every day at 9 (UTC) as shipped (the file Ziffr makes for a Feed runs at the Feed's own time): asks Ziffr which periods are filled, reads the sheet, checks each row, sends the good ones to the Feed endpoint, and fails the run if Ziffr refuses a value. |

## The sheet

One row per value, with a header row and these columns (the order does not matter, other columns are ignored and never leave the sheet):

| Column | What it holds |
|---|---|
| `metric` | The Metric's slug, as Ziffr shows it in the Metric's address (`headcount`, `monthly-absence`): lower case letters, digits and hyphens. |
| `value` | A plain number: `42`, `3.5`, `-12`. No percent sign, no thousands separator, no unit. |
| `period` | Optional. The first day of the period the value is for, written `2026-10-01`. Left empty, the value is for the current period. Use it to fill past months. |

A row Ziffr would refuse (a name that is not a slug, a value that is not a number, a period that is not a day, the same Metric and period twice) is skipped, and the run's output says which row and why. Empty rows are ignored. At most 500 rows are sent in one run; the rest are skipped.

## Starter sheet

**Fill from n8n** (on a Metric or after **Set up from a Pack**) offers a **starter sheet**: a CSV with the columns `metric`, `value` and `period` and a row for each Metric you picked. In a new Google Sheet choose **File, Import, Upload** and it fills the sheet. It is a file made for you, not a link to a shared Sheet, so nobody else's numbers or slugs are ever in it.

## Set up

<!-- steps:start n8n/google-sheets (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
2. In n8n choose **Workflows, Import from file** and pick `google-sheets-feed.json`.
3. If you gave Ziffr the sheet link and the tab name before downloading, they are already in the **Settings** node; if not, open it and fill in the sheet's id (the long string in its address, between `/d/` and `/edit`) and the name of the tab (the name on the tab at the bottom of the sheet; a sheet made by File, Import is often called `Untitled`). Check my setup in Ziffr tells you when one of them is still missing. The sheet needs the columns `metric`, `value` and, if you like, `period`: put `metric-slug` in the column `metric`.
4. Add the credential **Google Sheets OAuth2 API** in n8n and choose it in **Read the sheet**.
5. In n8n open the credential `Ziffr Feed Key: your Feed`, which the file already holds on the nodes that talk to Ziffr (the note **Start here** in it says the same). Paste your Feed Key as `Bearer ` followed by the key. Keep the key in the credential, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only. If you took the file from the docs and it has no such credential, choose **Create new credential**, name it `Authorization` and use the same value.
6. Press **Execute workflow** once. In Ziffr the Metrics `metric-slug` show the values, from "Feed". Then activate the workflow: it runs every day at 9 (UTC).
7. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures go out with the same key, so nothing is counted twice.
- A row whose `metric` is not one of `metric-slug` is refused: check the spelling of the slug.

<!-- steps:end -->

## What it does with a value

- **A value for the current period** is checked as any value is: an Unusual Value waits for Approval, and a Workflow that approves every value holds it. It is sent on every run, since the current period's value may still change, so under a In-period Aggregation that adds (`add`) or keeps both (`keep_both`) a row that stays in the sheet is counted again each day: for such a Metric keep only the rows that are new, or use a Metric that takes the latest value.
- **A past period that already has a value is not sent again.** The first node asks Ziffr which periods are filled, as `@ziffr/feed-kit` does, so rerunning the workflow never overwrites or doubles what is there. A past period with no value is an **Import**, recorded without the Unusual Value check and marked as imported. To correct a past value, change it in Ziffr.
- **Running twice records nothing twice.** The same rows send the same key, so a retried run replays Ziffr's first answer.
- **A refused value fails the run**, so n8n shows it as failed and whoever watches it looks. The other values of the run were recorded all the same, each stands on its own.

## Limits

- **Numbers only.** The template does not read formatted cells (`12 %`, `€ 1,200`): make a column that holds the plain number, with a formula if needed.
- **One sheet, one tab.** For several, import the workflow again for each.
- **Ziffr allows 10,000 values a day** per Feed unless the Installation set another limit, and one batch of at most 500 at a time.
- **The key can write values for its Feed's Metrics and nothing else.** It cannot read a value or see a person. Still, it is a secret: if it leaks, revoke it in Ziffr under **Connectors → Coming in → Feeds** and make another.
- **The sheet's owner decides what is sent.** Whoever can edit the sheet can change a Metric's value. Share the sheet as you would share the numbers.
- **Google can change.** If the Google Sheets node of a newer n8n asks for other settings, import the workflow again from this repository or fix the node; a template that stops working is fixed by a pull request.
