# Notion to Ziffr (Automation Template for a Feed)

One n8n workflow that reads a Notion database every morning and sends the numbers in it to Ziffr as the values of your Metrics. It is an [Automation Template](../../GLOSSARY.md): a file in this repository that you import into your own n8n. Ziffr never runs it, never reads your Notion and never holds your Notion login; the Feed Key it sends with lives in an n8n credential. It sends through a [Feed](../guides/feeds.md), the same way as the [Google Sheets](google-sheets-feed.md) and [Microsoft Excel](excel-feed.md) templates, and it is built on the same shared steps and tested by the same checks.

<!-- tried:start n8n/notion (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`notion-feed.json`](notion-feed.json) | Notion to Ziffr | Every day at 9 (UTC) as shipped (the file Ziffr makes for a Feed runs at the Feed's own time): asks Ziffr which periods are filled, reads the database, checks each row, sends the good ones to the Feed endpoint, and fails the run if Ziffr refuses a value. |

## The database

Make a Notion database (a table) with these properties. The order does not matter, other properties are ignored and never leave Notion, and capitals in a property name do not matter:

| Property | Type | What it holds |
|---|---|---|
| `metric` | Title, Text or Select | The Metric's slug, as Ziffr shows it in the Metric's address (`headcount`, `monthly-absence`): lower case letters, digits and hyphens. |
| `value` | Number (or a Formula that gives a number) | A plain number: `42`, `3.5`, `-12`. A property of another type, or an empty one, is refused. |
| `period` | Date | Optional. The first day of the period the value is for, such as `2026-10-01`. Only the day is used; a time or an end date is dropped. Left empty, the value is for the current period. Use it to fill past months. |

A row Ziffr would refuse (a name that is not a slug, a value that is not a number, a period that is not a day, the same Metric and period twice) is skipped, and the run's output says which row and why. At most 500 rows are read and sent in one run.

## Set up

<!-- steps:start n8n/notion (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
2. In Notion make an internal integration: open notion.so/profile/integrations, choose **New integration**, type **Internal**, and give it **Read content** access only. Copy its secret.
3. **Share the database with the integration.** This is the step people miss: an integration sees nothing until a page is shared with it. Open the database in Notion, choose the **...** menu at the top right, then **Connections**, and add your integration. Without this the run stops with an error saying the database cannot be found.
4. Copy the database's id: the 32 characters in its address, between the last `/` and the `?` (open the database as a full page first).
5. In n8n choose **Workflows, Import from file** and pick `notion-feed.json`.
6. Open the **Settings** node and fill in the database id. The database needs a property `metric` and a property `value` (and, if you like, `period`): put `metric-slug` in `metric`.
7. Add the credential **Notion API** in n8n with the integration's secret and choose it in **Read the database**.
8. In n8n open the credential `Ziffr Feed Key: your Feed`, which the file already holds on the nodes that talk to Ziffr (the note **Start here** in it says the same). Paste your Feed Key as `Bearer ` followed by the key. Keep the key in the credential, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only. If you took the file from the docs and it has no such credential, choose **Create new credential**, name it `Authorization` and use the same value.
9. Press **Execute workflow** once. In Ziffr the Metrics `metric-slug` show the values, from "Feed". Then activate the workflow: it runs every day at 9 (UTC).
10. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures go out with the same key, so nothing is counted twice.
- An error saying the database cannot be found means it is not shared with the integration yet.

<!-- steps:end -->

## What it does with a value

- **A past period that already has a value is not sent again.** The first node asks Ziffr which periods are filled, so rerunning never overwrites or doubles what is there. A past period with no value is an **Import**, recorded without the Unusual Value check. To correct a past value, change it in Ziffr.
- **A value for the current period** is checked as any value is: an Unusual Value waits for Approval. It is sent on every run, so under a Submission Rule that adds (`add`) or keeps both (`keep_both`) a row that stays in the database is counted again each day: keep only new rows there, or use a Metric that takes the latest value.
- **Running twice records nothing twice.** The same rows send the same key, so a retried run replays Ziffr's first answer.
- **A refused value fails the run**, so n8n shows it as failed and whoever watches it looks. The other values of the run were recorded all the same.

## Limits

- **Numbers only.** Text in the `value` property is not read as a number: use a Number property, or a Formula that returns one.
- **One database.** For several, import the workflow again for each.
- **500 rows a run.** Rows after the 500th are not read.
- **Ziffr allows 10,000 values a day** per Feed unless the Installation set another limit, and one batch of at most 500 at a time.
- **The key can write values for its Feed's Metrics and nothing else.** It cannot read a value or see a person. Still, it is a secret: if it leaks, revoke it in Ziffr under **Connectors → Coming in → Feeds** and make another.
- **The database's editors decide what is sent.** Whoever can edit it can change a Metric's value. Share it as you would share the numbers.
- **Notion and n8n can change.** If the Notion node of a newer n8n asks for other settings, import the workflow again from this repository or fix the node; a template that stops working is fixed by a pull request.
