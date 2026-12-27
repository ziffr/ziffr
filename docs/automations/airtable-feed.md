# Airtable to Ziffr (Automation Template for a Feed)

This n8n workflow reads one Airtable table and records its numbers as the values of your Metrics. Use it when a team already keeps the numbers, or the rows behind them, in Airtable.

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Ziffr never runs it, never reads your Airtable and never holds your Airtable login. It sends through a [Feed](../guides/feeds.md), with a Feed Key that you keep in an n8n credential (a file downloaded in Ziffr with a new key holds the key itself, so do not share that file).

<!-- tried:start n8n/airtable (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

An earlier version was tried on 2026-12-11 against a real Airtable base through n8n's Airtable node (reading half only). This version has not been. 8 records, German field names, a currency and a date field and an empty result were read, with the sending step replaced by a node that returned what it would send; the values read were the values in the table. The sending half, with a real Ziffr Feed Key, was not tried.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`airtable-feed.json`](airtable-feed.json) | Airtable to Ziffr | Every day at 9 (UTC) as shipped (the file Ziffr makes for a Feed runs at the Feed's own time): asks Ziffr which periods are filled, reads the table, checks each row, sends the good ones, and fails the run if Ziffr refuses a value. |

## The table

The order of the fields does not matter, capitals in a field name do not matter, and other fields never leave Airtable.

| Field | Type | What it holds |
|---|---|---|
| `metric` | Single line text, Long text or Single select | The Metric's slug, the last part of the Metric's address. |
| `value` | Number, Currency, Percent, Rating, or a Formula that gives a number | A plain number. A Percent field arrives as a fraction (50% is `0.5`). Text, lookups, lists and empty values are refused. |
| `period` | Date | Optional. The first day of the period. Only the day is used. Empty means the current period. |

A row Ziffr would refuse is skipped, and the run's output says which row and why: not a slug and not in the Metric map, not a number, not a day, a day in the future, or the same Metric and period twice (a row without a period counts as the current period). At most 500 rows are sent in one run; rows after the 500th are ignored.

## Use a table you already have

You need no new fields and no code. In the **Settings** node say what to read. Every entry is optional; empty means the defaults above.

| Setting | What it does |
|---|---|
| `Metric field` | Field that says which Metric a row is for. Default `metric`. |
| `Value field` | Field with the number. Default `value`. |
| `Period field` | The date field. Default `period`. |
| `Metric map` | One JSON object that turns your words into slugs: `{"Lead":"leads","Won":"deals-closed"}`. A word not in the map is used as it is if it is a slug; otherwise the row is skipped and named. Invalid JSON stops the run with a message. |
| `Period unit` | `day`, `week`, `month`, `quarter` or `year`. Moves each date to the first day of its week (Monday), month, quarter or year, so `2026-12-17` counts for `2026-12-01`. Empty uses the date as written. Any other word stops the run. |

Northwind's sales team has a table with the fields `Phase`, `Amount` and `Expected close`. Set `Metric field` to `Phase`, `Value field` to `Amount`, `Period field` to `Expected close` and `Period unit` to `month`.

Field names are read without regard to capitals or spaces around them. A date is taken as written. A date with a time gives its day in UTC, so a late evening time may count for the next day. Rows are not added up: see Limits.

## Set up

First [create the Feed in Ziffr](README.md#set-up-a-feed-in-ziffr) and add it under **Who submits** of each Metric. Then:

<!-- steps:start n8n/airtable (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
2. In Airtable make a personal access token at airtable.com/create/tokens. Give it the scope `data.records:read` (and `webhook:manage` only if you use the change path in the guide) and access to **that one base**. Copy the token: it is shown once.
3. Find the ids: open the table in Airtable; its address looks like `https://airtable.com/appXXXXXXXXXXXXXX/tblYYYYYYYYYYYYYY/...`. The part starting with `app` is the base id, the part starting with `tbl` is the table id.
4. In n8n choose **Workflows, Import from file** and pick `airtable-feed.json`.
5. Open the **Settings** node and fill in the base id and the table id. If the table has its own field names, fill in the optional entries too. The table's `metric` field holds `metric-slug`.
6. Add the credential **Airtable Personal Access Token API** in n8n with your token and choose it in **Read the table**.
7. In n8n open the credential `Ziffr Feed Key: your Feed`, which the file already holds on the nodes that talk to Ziffr (the note **Start here** in it says the same). Paste your Feed Key as `Bearer ` followed by the key. Keep the key in the credential, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only. If you took the file from the docs and it has no such credential, choose **Create new credential**, name it `Authorization` and use the same value.
8. Press **Execute workflow** once. In Ziffr the Metrics `metric-slug` show the values, from "Feed". Then activate the workflow: it runs every day at 9 (UTC).
9. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures go out with the same key, so nothing is counted twice.
- If the run stops at **Read the table**, the token has no access to that base or the ids are wrong.

<!-- steps:end -->

## Choose when it runs

| Choice | Switch on | Switch off |
|---|---|---|
| On a schedule (as shipped) | `Every day at 9` (in the file Ziffr makes for a Feed, this node is named for the Feed's time) | `Airtable pings`, `Keep the webhook alive` |
| When something changes | `Airtable pings`, `Keep the webhook alive` | `Every day at 9` |
| Both | all three | nothing. The daily read catches anything a ping missed. |

Two limits apply to the change path:

- Airtable ends a change webhook after 7 days without a refresh. `Keep the webhook alive` refreshes it every day at 3 (UTC). If the workflow was off for over a week, make the webhook again.
- Airtable's free plan has no outgoing webhooks. There, use the schedule only.

## Update on every change

1. Give the Airtable access token a second scope, `webhook:manage`, beside `data.records:read`.
2. Give the node `Airtable pings` a long random path, activate the workflow and copy its production URL.
3. Make the webhook once, in a terminal. The answer holds the webhook's `id` and its `macSecretBase64`, which is shown only once. Use your own base id, table id and URL.

   ```bash
   curl -X POST https://api.airtable.com/v0/bases/BASE_ID/webhooks \
     -H "Authorization: Bearer $AIRTABLE_TOKEN" -H "Content-Type: application/json" \
     -d '{"notificationUrl":"YOUR_PRODUCTION_URL","specification":{"options":{"filters":{"recordChangeScope":"TABLE_ID","dataTypes":["tableData"]}}}}'
   ```

4. Fill the node `Webhook settings`: the base id, the webhook `id` and the `macSecretBase64`. This secret is stored in the workflow itself, not in a credential, so never share a copy that holds it.
5. Switch the nodes on or off as in the table above.

After a ping the workflow checks its signature, asks Airtable what changed since last time and, if something did, reads the table again and sends it. Pings that are unsigned, forged or old do nothing. A repeated ping finds nothing new. If a read fails, the next ping or the daily read repairs it.

## What happens to a value

- A **past period that already has a value** is not sent again. To correct it, change it in Ziffr.
- A **past period with no value** is an Import: recorded without the Unusual Value check.
- The **current period** is checked like any value: an Unusual Value waits for Approval. It is sent on every run. A Feed that updates as State (every new one made with **New Feed** or with a template) counts the same figure once, and refuses a changed figure for a Metric whose values add up or are all kept: use a Metric that takes the latest value.
- Running twice records nothing twice. A **refused value** fails the run; the other values are recorded.

## Limits

- Numbers only. Use a Number field, or a Formula that returns a number.
- One row per Metric and period. Two records with the same Metric and period are not added up: only the first one Airtable returns is sent (not necessarily the order you see) and the other is reported as skipped. Sum them first in Airtable.
- One table per workflow. For more, import it again.
- 500 rows a run. Keep the table short.
- A Feed may record 10,000 values a day unless your Installation sets another limit.
- The Feed Key can only write values for its Feed's Metrics. If it leaks, revoke it in Ziffr under **Connections**, **Coming in**, **Feeds**.
- Whoever can edit the table can change a Metric's value.
- If a newer n8n asks for other node settings, import the file again or fix the node.

## Related

[Feeds](../guides/feeds.md) · [Google Sheets](google-sheets-feed.md) · [All Automation Templates](README.md)
