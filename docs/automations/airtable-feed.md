# Airtable to Ziffr (Automation Template for a Feed)

One n8n workflow that reads one Airtable table every morning and sends the numbers in it to Ziffr as the values of your Metrics. It is an [Automation Template](../../GLOSSARY.md): a file in this repository that you import into your own n8n. Ziffr never runs it, never reads your Airtable and never holds your Airtable login; the Feed Key it sends with lives in an n8n credential. It sends through a [Feed](../guides/feeds.md), the same way as the [Google Sheets](google-sheets-feed.md) and [Microsoft Excel](excel-feed.md) templates, and it is built on the same shared steps and tested by the same checks.

<!-- tried:start n8n/airtable (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

An earlier version was tried on 2026-12-11 against a real Airtable base through n8n's Airtable node (reading half only). This version has not been. 8 records, German field names, a currency and a date field and an empty result were read, with the sending step replaced by a node that returned what it would send; the values read were the values in the table. The sending half, with a real Ziffr Feed Key, was not tried.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`airtable-feed.json`](airtable-feed.json) | Airtable to Ziffr | Every day at 9 (UTC) as shipped (the file Ziffr makes for a Feed runs at the Feed's own time): asks Ziffr which periods are filled, reads the table, checks each row, sends the good ones to the Feed endpoint, and fails the run if Ziffr refuses a value. |

## The table

Make an Airtable table with these fields. The order does not matter, other fields are ignored and never leave Airtable, and capitals in a field name do not matter:

| Field | Type | What it holds |
|---|---|---|
| `metric` | Single line text, Long text or Single select | The Metric's slug, as Ziffr shows it in the Metric's address (`headcount`, `monthly-absence`): lower case letters, digits and hyphens. |
| `value` | Number, Currency, Percent, Rating or a Formula that gives a number | A plain number: `42`, `3.5`, `-12`. A Percent field arrives as a fraction (50% is `0.5`). A field of another type (text, a lookup, a list), or an empty one, is refused. |
| `period` | Date | Optional. The first day of the period the value is for, such as `2026-10-01`. Only the day is used. Left empty, the value is for the current period. Use it to fill past months. |

A row Ziffr would refuse (a name that is not a slug or has no entry in the Metric map, a value that is not a number, a period that is not a day or lies in the future, the same Metric and period twice, where a row without a period counts as the current period) is skipped, and the run's output says which row and why. At most 500 rows are sent in one run; the rows after the 500th are ignored.

## A table that already exists

A CRM table, say, has its own field names and its own words for the Metrics. You do not need extra fields or a Code node: say in the **Settings** node what to read. Every entry below is optional and ships empty; empty means "as described above".

| Setting | What it does |
|---|---|
| `Metric field` | The name of the field that says which Metric a row is for, such as `Phase`. Default `metric`. |
| `Value field` | The name of the field with the number, such as `Amount`. Default `value`. |
| `Period field` | The name of the date field, such as `Expected close`. Default `period`. |
| `Metric map` | Turns the words in the Metric field into Metric slugs, as one JSON object: `{"Lead":"leads","Won":"deals-won"}`. A word that is not in the map is used as it is when it is already a slug; otherwise the row is skipped, and the run's output names the row's position and the word. A map that is not valid JSON stops the run with a message. |
| `Period unit` | `day`, `week`, `month`, `quarter` or `year`. Moves each date to the first day of its week (Monday), month, quarter (1 January, April, July, October) or year, so a close date such as `2026-12-17` counts for the month `2026-12-01`. Empty uses the date as written, which must already be the first day of the period. Any other word stops the run with a message. |

Field names are read without regard to capitals or spaces around them. The date is taken as written, with no change of time zone: a date field gives its day, and a date-time field gives its day in UTC (the first ten characters of what Airtable returns), so a time late in the evening may fall on the next day. Rows with the same Metric and period are not added up: only the first is sent (see the limits below), so choose the Period unit and the Metric map with that in mind.

## Set up

<!-- steps:start n8n/airtable (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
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

## How it updates

The workflow has three ways to start a run. Which are switched on is the whole choice; the mapping above is the same in every case, and nothing in the change path adds up or compares numbers (that is Ziffr's job).

| Choice | Switch on | Switch off |
|---|---|---|
| **On a schedule** (as shipped) | `Every day at 9` (in the file Ziffr makes for a Feed, this node is named for the Feed's time) | `Airtable pings`, `Keep the webhook alive` |
| **When something changes** | `Airtable pings`, `Keep the webhook alive` | `Every day at 9` |
| **Both** | all three | nothing. `Every day at 9` is the full read that catches anything a ping missed (move it to the night if you like) |

Two limits, in plain words:

- **Airtable ends a change webhook after 7 days without a refresh.** `Keep the webhook alive` asks Airtable for a refresh every day at 3 (UTC). If the workflow was off for more than a week, make the webhook again (step 3 below).
- **Airtable's free plan has no outgoing webhooks.** Without a paid plan only **On a schedule** is possible; leave the other two nodes off.

To use the change path:

1. Give the access token a second scope, `webhook:manage`, beside `data.records:read`.
2. Open the node `Airtable pings` and copy its **production** URL after you activate the workflow. Give the node a long random path first.
3. Make the webhook once, with the token (in a terminal; the answer holds the webhook's `id` and its `macSecretBase64`, shown only once). Use your own base id, table id and URL:
   `curl -X POST https://api.airtable.com/v0/bases/BASE_ID/webhooks -H "Authorization: Bearer $AIRTABLE_TOKEN" -H "Content-Type: application/json" -d '{"notificationUrl":"YOUR_PRODUCTION_URL","specification":{"options":{"filters":{"recordChangeScope":"TABLE_ID","dataTypes":["tableData"]}}}}'`
4. Fill the node `Webhook settings`: the base id, the webhook `id` and the `macSecretBase64`. The secret stays in your n8n; do not share a copy of the workflow that has it in. It is not an n8n credential, because a Code node cannot read one and the Crypto node's credential takes the secret as text, while Airtable signs with the bytes behind it.
5. Switch the nodes on or off as in the table.

What happens on a ping: only a ping signed with your webhook's secret is taken (the signature is checked first, in constant time); a forged, unsigned or foreign ping is ignored and nothing happens. A real ping only says that something changed. The workflow reads where it stopped last time (its cursor), and only if there is something new does it read the table again in full and send it as above. A repeated ping, or two pings for the same change, find nothing new and stop; a full read twice sends the same rows with the same key, so Ziffr records nothing twice. A ping that is not newer than the last one whose changes were read is ignored without asking Airtable anything, so someone who caught a ping cannot use up your base's request limit by sending it again. If a read fails after the cursor moved, the next ping or the daily read repairs it.

## What it does with a value

- **A past period that already has a value is not sent again.** The first node asks Ziffr which periods are filled, so rerunning never overwrites or doubles what is there. A past period with no value is an **Import**, recorded without the Unusual Value check. To correct a past value, change it in Ziffr.
- **A value for the current period** is checked as any value is: an Unusual Value waits for Approval. It is sent on every run, so under a In-period Aggregation that adds (`add`) or keeps both (`keep_both`) a row that stays in the table is counted again each day: keep only new rows there, or use a Metric that takes the latest value.
- **Running twice records nothing twice.** The same rows send the same key, so a retried run replays Ziffr's first answer.
- **A refused value fails the run**, so n8n shows it as failed and whoever watches it looks. The other values of the run were recorded all the same.

## Limits

- **Numbers only.** Text in the `value` field is not read as a number: use a Number field, or a Formula that returns one.
- **One row per Metric and period.** The workflow does not add rows up: if two records have the same `metric` and `period`, only the first one Airtable returns is sent (Airtable does not return records in the order you see them) and the other is reported as skipped. Sum them first, in an Airtable view or a Formula field.
- **One table.** For several, import the workflow again for each.
- **500 rows a run.** The node reads every record of the table, but only the first 500 are used. Keep the table short, or filter it with a view in a copy of the workflow.
- **Ziffr allows 10,000 values a day** per Feed unless the Installation set another limit, and one batch of at most 500 at a time.
- **The key can write values for its Feed's Metrics and nothing else.** It cannot read a value or see a person. Still, it is a secret: if it leaks, revoke it in Ziffr under **Connectors → Coming in → Feeds** and make another.
- **The base's editors decide what is sent.** Whoever can edit the table can change a Metric's value. Share it as you would share the numbers.
- **Airtable and n8n can change.** If the Airtable node of a newer n8n asks for other settings, import the workflow again from this repository or fix the node; a template that stops working is fixed by a pull request.
