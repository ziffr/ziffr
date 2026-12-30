# Notion to Ziffr (Automation Template for a Feed)

This n8n workflow reads a Notion database every morning and records its numbers as the values of your Metrics. Use it when your team keeps the numbers in Notion.

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Ziffr never runs it, never reads your Notion and never holds your Notion login. It sends through a [Feed](../guides/feeds.md), with a Feed Key that you keep in an n8n credential (a file downloaded in Ziffr with a new key holds the key itself, so do not share that file).

<!-- tried:start n8n/notion (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

An earlier version was tried on 2026-12-28 against a Notion test account, through n8n into a test Ziffr (next.ziffr.net). This version has not been. The whole flow ran: it read from the source and sent to Ziffr.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`notion-feed.json`](notion-feed.json) | Notion to Ziffr | Every day at 9 (UTC) as shipped (the file Ziffr makes for a Feed runs at the Feed's own time): asks Ziffr which periods are filled, reads the database, checks each row, sends the good ones, and fails the run if Ziffr refuses a value. |

## The database

Make a Notion database (a table). The order of the properties does not matter, capitals do not matter, and other properties never leave Notion.

| Property | Type | What it holds |
|---|---|---|
| `metric` | Title, Text or Select | The Metric's slug, the last part of the Metric's address. |
| `value` | Number, or a Formula that gives a number | A plain number. Another type, or an empty one, is refused. |
| `period` | Date | Optional. The first day of the period. Only the day is used; a time or end date is dropped. Empty means the current period. |

Northwind's support lead keeps one row a week, for example `tickets-closed`, `212`, `2026-11-30` (a Monday).

A row Ziffr would refuse (not a slug, not a number, not a day, or the same Metric and period twice) is skipped, and the run's output says which row and why. At most 500 rows are read in one run.

## Set up

First [create the Feed in Ziffr](README.md#set-up-a-feed-in-ziffr) and add it under **Who submits** of each Metric. Then:

<!-- steps:start n8n/notion (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
2. In Notion make an internal integration: open notion.so/profile/integrations, choose **New integration**, type **Internal**, and give it **Read content** access only. Copy its secret.
3. **Share the database with the integration.** This is the step people miss: an integration sees nothing until a page is shared with it. Open the database in Notion, choose the **...** menu at the top right, then **Connections**, and add your integration. Without this the run stops with an error saying the database cannot be found.
4. Copy the database's id: the 32 characters in its address, between the last `/` and the `?` (open the database as a full page first).
5. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `notion-feed.json`.
6. Open the **Settings** node and fill in the database id. The database needs a property `metric` and a property `value` (and, if you like, `period`): put `metric-slug` in `metric`.
7. Add the credential **Notion API** in n8n with the integration's secret and choose it in **Read the database**.
8. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
9. Press **Execute workflow** once. In Ziffr the Metrics `metric-slug` show the values, from "Feed". Then activate the workflow (newer n8n: **Publish**). The schedule node is named for when it runs.
10. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures are not recorded a second time, so nothing is counted twice.
- An error saying the database cannot be found means it is not shared with the integration yet.

<!-- steps:end -->

## What happens to a value

- A **past period that already has a value** is not sent again. To correct it, change it in Ziffr.
- A **past period with no value** is an Import: recorded without the Unusual Value check.
- The **current period** is checked like any value: an Unusual Value waits for Approval. It is sent on every run. A Feed that updates as State (every new one made with **New Feed** or with a template) counts the same figure once; a changed figure takes the place of the one this Feed sent before, also for a Metric whose values add up or are all kept. Other people's values stay.
- Running twice records nothing twice. A **refused value** fails the run; the other values are recorded.

## Limits

- Numbers only.
- One database per workflow. For more, import it again.
- Rows after the 500th are not read.
- A Feed may record 10,000 values a day unless your Installation sets another limit.
- The Feed Key can only write values for its Feed's Metrics. If it leaks, revoke it in Ziffr under **Connections**, **Coming in**, **Feeds**.
- Whoever can edit the database can change a Metric's value.
- If a newer n8n asks for other node settings, import the file again or fix the node.

## Related

[Feeds](../guides/feeds.md) · [Google Sheets](google-sheets-feed.md) · [All Automation Templates](README.md)
