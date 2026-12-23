# BigQuery to Ziffr (Automation Template for a Feed)

One n8n workflow that runs a query you write in BigQuery once a month and sends the rows it returns to Ziffr as the values of your Metrics. It is an [Automation Template](../../GLOSSARY.md): a file in this repository that you import into your own n8n. Ziffr never runs it, never reads your warehouse and never holds your Google login; the Feed Key it sends with lives in an n8n credential. It sends through a [Feed](../guides/feeds.md), the same way as the [Google Sheets](google-sheets-feed.md) template, on the same shared steps and checks. For a runner that is not n8n, see spec 0048's SQL Feed.

<!-- tried:start n8n/bigquery (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

**How far it was checked:** The node's settings were checked with the n8n tooling.

| File | Direction | What it does |
|---|---|---|
| [`bigquery-feed.json`](bigquery-feed.json) | BigQuery to Ziffr | On the 1st of every month at 9 (UTC): asks Ziffr which months are filled, runs your query, checks each row, sends the good ones to the Feed endpoint, and fails the run if Ziffr refuses a value. |

## The query

The node **Your query** holds an example. Replace it with yours. It must return one row for each figure, with these columns (capitals do not matter, other columns are ignored and never leave n8n):

| Column | What it holds |
|---|---|
| `metric` | The Metric's slug, as Ziffr shows it in the Metric's address: lower case letters, digits and hyphens. |
| `value` | A plain number. Cast it (`CAST(... AS NUMERIC)`) so BigQuery does not answer in scientific notation. |
| `period` | The first day of the period the value is for, a `DATE`. |

One query serves several Metrics: put a `SELECT` for each and join them with `UNION ALL`, as the example does. The example uses the month that has just ended; the dates are written as n8n expressions (`{{ $now.minus({ months: 1 }).startOf('month').toFormat('yyyy-MM-dd') }}` for the month's first day and `{{ $now.startOf('month').toFormat('yyyy-MM-dd') }}` for the next month's), in UTC, so you write no dates yourself. Use them wherever your query needs the period's start and end. Only the expressions in the file are put into the query; nothing from your data or from Ziffr is.

A row Ziffr would refuse (a name that is not a slug, a value that is not a number, a period that is not a day, the same Metric and period twice) is skipped, and the run's output says which row and why. At most 500 rows are sent in one run. A query that returns nothing fails the run in words.

## Set up

<!-- steps:start n8n/bigquery (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Google Cloud make a **service account** that has the roles **BigQuery Job User** (to run queries) and **BigQuery Data Viewer** on the datasets the query reads, and no others. Make a key for it, or use n8n's Google login.
2. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
3. Make the Metrics (monthly). This file fills `metric-slug`.
4. In n8n choose **Workflows, Import from file** and pick `bigquery-feed.json`.
5. Open **Your query**: choose the project and write your query. It returns a column `metric` (one of `metric-slug`) and a column `value` and a column `period` (the period's first day).
6. Add the credential **Google BigQuery** in n8n and choose it in **Your query**.
7. In n8n open the credential `Ziffr Feed Key: your Feed`, which the file already holds on the nodes that talk to Ziffr (the note **Start here** in it says the same). Paste your Feed Key as `Bearer ` followed by the key. Keep the key in the credential, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only. If you took the file from the docs and it has no such credential, choose **Create new credential**, name it `Authorization` and use the same value.
8. Press **Execute workflow** once. In Ziffr the Metrics `metric-slug` show the values, from "Feed". Then activate the workflow.
9. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures go out with the same key, so nothing is counted twice.
- Run the query in BigQuery first: it must return one row for each figure and nothing else.

<!-- steps:end -->

## What it does with a value

- **A past period that already has a value is not sent again.** The first node asks Ziffr which periods are filled, so rerunning never overwrites or doubles what is there. A past period with no value is an **Import**. To correct a past value, change it in Ziffr.
- **A value for the current period** is checked as any value is: an Unusual Value waits for Approval.
- **Running twice records nothing twice.** The same rows send the same key.
- **A refused value fails the run**, so n8n shows it as failed. The other values of the run were recorded all the same.

## Limits

- **Cost is yours.** The query runs as written, once a month, on your project: BigQuery bills it. Select only the columns and partitions you need. The template cannot make a query read-only: grant the service account read roles only.
- **One query node.** For another schedule or source, import the workflow again.
- **Ziffr allows 10,000 values a day** per Feed unless the Installation set another limit, and one batch of at most 500 at a time.
- **The key can write values for its Feed's Metrics and nothing else.** If it leaks, revoke it in Ziffr under **Connectors → Coming in → Feeds** and make another.
- **n8n can change.** If the BigQuery node of a newer n8n asks for other settings, import the workflow again from this repository or fix the node.
