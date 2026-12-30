# BigQuery to Ziffr (Automation Template for a Feed)

This n8n workflow runs a query you write in BigQuery once a month and records the rows it returns as the values of your Metrics. Use it when your numbers can be worked out from tables in your warehouse.

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Ziffr never runs it, never reads your warehouse and never holds your Google login. It sends through a [Feed](../guides/feeds.md), with a Feed Key that you keep in an n8n credential (a file downloaded in Ziffr with a new key holds the key itself, so do not share that file). If you do not use n8n, see the [SQL Feed package](../../packages/feed-sql/README.md).

<!-- tried:start n8n/bigquery (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`bigquery-feed.json`](bigquery-feed.json) | BigQuery to Ziffr | On the 1st of every month at 9 (UTC): asks Ziffr which months are filled, runs your query, checks each row, sends the good ones, and fails the run if Ziffr refuses a value. |

## The query

The node **Your query** holds an example. Replace it with yours. It must return one row per figure with these columns (capitals do not matter; other columns stay in n8n):

| Column | What it holds |
|---|---|
| `metric` | The Metric's slug, the last part of the Metric's address. |
| `value` | A plain number. Cast it (`CAST(... AS NUMERIC)`) so it does not arrive in scientific notation. |
| `period` | The first day of the period, a `DATE`. |

One query can serve several Metrics: write one `SELECT` for each and join them with `UNION ALL`, as the example does.

The example covers the month that has just ended. You type no dates: use these n8n expressions, which work in UTC, wherever your query needs the start and end.

| Expression | Gives |
|---|---|
| `{{ $now.minus({ months: 1 }).startOf('month').toFormat('yyyy-MM-dd') }}` | first day of last month |
| `{{ $now.startOf('month').toFormat('yyyy-MM-dd') }}` | first day of this month |

Northwind, for example, would count last month's orders for `orders` and last month's order value for `revenue`.

A row Ziffr would refuse (not a slug, not a number, not a day, or the same Metric and period twice) is skipped and named in the run's output. At most 500 rows are sent. A query that returns nothing fails the run.

## Set up

First [create the Feed in Ziffr](README.md#set-up-a-feed-in-ziffr) and add it under **Who submits** of each Metric. Then:

<!-- steps:start n8n/bigquery (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Google Cloud make a **service account** that has the roles **BigQuery Job User** (to run queries) and **BigQuery Data Viewer** on the datasets the query reads, and no others. Make a key for it, or use n8n's Google login.
2. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
3. Make the Metrics (monthly). This file fills `metric-slug`.
4. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `bigquery-feed.json`.
5. Open **Your query**: choose the project and write your query. It returns a column `metric` (one of `metric-slug`) and a column `value` and a column `period` (the period's first day).
6. Add the credential **Google BigQuery** in n8n and choose it in **Your query**.
7. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
8. Press **Execute workflow** once. In Ziffr the Metrics `metric-slug` show the values, from "Feed". Then activate the workflow (newer n8n: **Publish**).
9. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures are not recorded a second time, so nothing is counted twice.
- Run the query in BigQuery first: it must return one row for each figure and nothing else.

<!-- steps:end -->

## What happens to a value

- A **past period that already has a value** is not sent again. To correct it, change it in Ziffr.
- A **past period with no value** is an Import.
- The **current period** is checked like any value: an Unusual Value waits for Approval.
- Running twice records nothing twice. A **refused value** fails the run; the other values are recorded.

## Limits

- **You pay for the query.** It runs once a month on your account: BigQuery bills it, so select only the columns and partitions you need. The template cannot make a query read-only, so give its login read rights only.
- One query node. For another schedule or source, import the file again.
- A Feed may record 10,000 values a day unless your Installation sets another limit, at most 500 at a time.
- The Feed Key can only write values for its Feed's Metrics. If it leaks, revoke it in Ziffr under **Connections**, **Coming in**, **Feeds**.
- If a newer n8n asks for other node settings, import the file again or fix the node.

## Related

[Feeds](../guides/feeds.md) · [All Automation Templates](README.md)
