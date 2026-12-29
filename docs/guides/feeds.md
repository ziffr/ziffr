# Feeds

With a Feed, another system such as a CRM, a data warehouse or a help desk sends numbers into Ziffr by itself. Use one when nobody should have to type a number that a system already knows.

A Feed is a program that runs where you like: cron, a GitHub Action, or an n8n or Zapier automation. It sends values with a **Feed Key**. Ziffr never runs a Feed's code and never holds the other system's passwords. A Feed belongs to the Workspace, so it keeps working when the person who set it up leaves. Its key can only record values for the Metrics that take the Feed as Submitter, and read their descriptions and which periods are filled.

To connect a system step by step, start with [Connect any system to Ziffr](connect-any-system.md), or [Send numbers from Zapier](zapier.md).

## Set up a Feed

You need to be an Owner or Admin. Example: a CRM sends Northwind's Pipeline value.

1. Open [Connections → Coming in → Feeds](https://app.ziffr.net/settings/feeds). If you already have a Feed, press **New Feed**.
2. Enter a **Name** ("CRM").
3. Under **What sends the numbers**, choose **An automation tool (n8n, Make, Zapier)** or **My own program or another Feed kit (SQL, GitHub, usage)**.
4. Under **Metrics it may fill (who submits)**, tick **Pipeline value**. You can also enter a **Figure** for it (see below).
5. Under **How often it runs**, choose how often, the time and the **Time zone**.
6. Leave **Create a key now and show it once** ticked, set **Key name** and **Until**, and press **Create Feed**.
7. You see "Feed “CRM” is ready" and the key. Press **Copy**: the key is shown only once. Press **Done**.
8. Where the Feed runs, set the key as `ZIFFR_FEED_KEY` and your Ziffr address as `ZIFFR_URL`. In an automation tool, paste `Bearer`, a space and the key.

A call may also say what started it (`"trigger": "schedule"` or `"change"` beside `items`); the workflows you download from Ziffr do, and the Feed shows it. The Feed's row shows when it last called, what was recorded in the last 24 hours, its keys, **Download the file again** and **New Feed Key**.

**Templates** (Owners and Admins, not in the demo) are offered where a Metric gets its Feed: on **New metric** under **Who sends it**, under **Who submits** on a Metric with no Feed yet, and on **Send values with a Feed**. The download fills in your Ziffr's address and the Metric, asks which figure fills it where a template has several, and takes a sheet's link and tab. With **Make a new Feed Key** ticked the key is written into the file, so whoever has the file can send values for the Feed's Metrics until you revoke the key. The other system's own login is still added in n8n.

## Add a Metric to a Feed later

The Metric's owner and its Editors can do this.

1. Open the Metric and its **Settings** tab.
2. Under **Who submits**, choose the Feed in **Values from a Feed** and press **Add**.
3. The Feed appears under **Feeds** with **Remove** and a **Figure** field.

## Check my setup

1. On the Feeds page, press **Check my setup** under the Feed.
2. Read the list: when a key was last used, how the last call ended, when the automation should run, and each Metric with "Ready." or what is missing (not linked, API off, Derived Metric, a slug or figure the template cannot use).
3. To test a key, paste it into **Is a key right? Paste it here (optional)** and press **Check this key**. You read, for example, 'This is the key “Main key”, valid until 23 Mar 2027.' The key is compared once and not kept.
4. Press **Check again** after a change, or **Close**.

Owners and Admins only. The check sends no value and reads none. A Metric you may not change is counted, never named. You can run it 30 times a minute; wrong keys are limited to 10 an hour per person and 30 per Workspace.

## Send values with any HTTP client

A Feed uses two endpoints ([reference](../reference/api.md)).

1. Ask which Metrics the Feed fills:

```sh skip="needs a Feed Key"
curl -s https://app.ziffr.net/api/v1/feed -H "Authorization: Bearer $ZIFFR_FEED_KEY"
```

Each Metric has its `slug`, `period`, the `current` period's first day, `filled` (periods that have a value) and `figure`.

2. Send the values:

```sh skip="needs a Feed Key"
curl -s -X POST https://app.ziffr.net/api/v1/feed/observations \
  -H "Authorization: Bearer $ZIFFR_FEED_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: pipeline-2026-12-23" \
  -d '{"items":[{"metric":"pipeline-value","value":412000}]}'
```

3. Read `results`, one per item in order. Each has a `status`: `recorded`, `unchanged`, `awaiting_approval`, `locked` or `refused` (with a `code`). `imported: true` marks a past period that had no value. One refused item does not stop the rest.

Leave out `period` for the current period, or give a period's first day (`2026-10-01`). The key goes in the header, never in the address.

An item may carry a `note` (a Value Note, at most 1,000 characters). The result says whether it was saved. A Feed that updates as State keeps the note too: it goes on the period's one value, the notes of a set's items are joined with `; `, and a set that is the same as the one before, or is refused or locked, writes nothing, so its note is not saved.

A `figure` says which part of the other system a Metric takes, such as `closed` or `stage=closed-won` (1 to 80 letters, digits and `: = . _ -`). The Metric's owner or an Editor sets a plain one; a `key=value` figure that narrows the data needs an Owner or Admin. Treat it as data: never put it unchecked into a query.

## From n8n, Zapier or any HTTP client

In n8n, add an **HTTP Request** node after the node that reads your system: method `POST`, URL `https://app.ziffr.net/api/v1/feed/observations`, a Header Auth credential with name `Authorization` and value `Bearer zk_…`, a header `Idempotency-Key` that changes daily, and the JSON body above.

Ready-made: the template [Any system to Ziffr](../automations/any-feed.md), or the small [n8n-feed-workflow.json](n8n-feed-workflow.json) (paste it onto a canvas or use Import from file, fill in the address, slug and key, press Execute workflow; move the key into a credential before real use). In a trial, **A key for n8n** under **More ways** in the Setup Guide offers it filled in.

### A webhook that other systems call

When the other system can call a URL but not Ziffr's API (a form tool, a shop, a script that only knows webhooks), put an n8n automation in between (not a Ziffr [Webhook](webhooks.md), which only sends messages out). [`n8n-webhook-workflow.json`](n8n-webhook-workflow.json) is a ready one: import it in n8n (Workflows, Import from File), then

1. make a Header Auth credential **Ziffr webhook secret** with the name `X-Webhook-Secret` and a long random value, and give that header to whoever calls the webhook;
2. make a Header Auth credential **Ziffr Feed Key** with the name `Authorization` and the value `Bearer zk_…`;
3. set `ZIFFR_URL` at the top of the **Check and shape** node, and publish the automation.

The webhook takes one value, `{ "metric": "sign-ups", "value": 1 }`, with an optional `period` and `breakdown`, or `{ "items": [ … ] }` with up to 500. It refuses calls without the secret (403) and bodies that are not values (400) before anything reaches Ziffr, passes an `Idempotency-Key` header on, and answers with Ziffr's results. Whoever knows the secret can send values for every Metric the Feed submits to, so give the Feed only the Metrics the webhook is meant for. For a Metric that counts events, such as one sign-up per call, use the In-period Aggregation "add up".

## Into a Hierarchy

A number of a [Hierarchy](../user-guide/15-hierarchies.md) (Business) has one **Hierarchy cell** per item, and each cell is a Metric with its own slug. A Feed sends to it as to any Metric.

1. Open the cell from the item's page (**History and notes of the own figure** for an item with items below it), choose **Who submits** and add the Feed.
2. Find the slugs. `GET /api/v1/feed` lists every cell the Feed submits to. With an Access Key that has `metrics:read`, `GET /api/v1/hierarchies/items/{itemId}` names the slug of each item's cell in the field `metric`, so a mapping of CRM owner or territory to slug can be built from it.
3. Send the figures from the CRM, one item per cell:

```json
{ "items": [
  { "metric": "revenue-austria", "period": "2026-03-01", "value": 41200 },
  { "metric": "revenue-switzerland", "period": "2026-03-01", "value": 38900 }
] }
```

**A manager's override** is the own figure of an item with items below it, such as a country lead's forecast for Germany. Send it to that item's cell like any other value (`{ "metric": "revenue-germany", "value": 90000 }`), from a second Feed or the same one, or let the manager be asked for it. It never replaces the sum of what is below: both are shown side by side. Whether the level above adds up the own figure or the sum is chosen under **Change what counts** in the Hierarchy.

## How values are checked

| Way of updating | What it does |
|---|---|
| **State** (every Feed made with **New Feed**) | Each call is the full set for every period it names. The newest set replaces the Feed's earlier one. The same set again answers `unchanged`. A set of one value may carry a `breakdown`, which is kept and replaced with it; a set of several values takes none. Under every setting of **How a period's value is made** the Feed replaces its own earlier set; see below. |
| **Events** (some older Feeds, and some made by a program or a Pack) | Every value it sends stays. |

- **Feed wins over other channels** (on by default, on the Feed's row): a changed set replaces what a person entered by hand, on a Metric whose setting is **Last**. Under the other settings a person's value is never replaced. Off: the person's value stays and the set is refused.
- A Feed only ever replaces values it wrote itself. Under **Sum**, its changed set is replaced in the total and other people's and Feeds' values stay in it. Where the setting keeps one value (**First**, **Keep every value** and similar) a set for a period that holds someone else's value is refused or kept beside it.
- A State Feed sends all rows of one Metric and period in one call: together they are the set.
- A Feed's values follow the In-period Aggregation, Locks and Approvals of the Metric. For a number that changes during the period, such as pipeline value, choose **Last** under **How a period's value is made**.
- A value for a past period with no value is an Import: recorded without the Unusual Value check and marked "imported". Current or replacing values are checked, and a locked period stays locked.
- Nobody sends a Feed a Prompt. When its value is missing after the Due Date, the Metric's Workflow escalates to the Metric's owner and names the Feed. Add an Escalation step so a broken Feed is noticed.

More in the [user guide](../user-guide/06-connecting.md#feeds-numbers-from-other-systems).

## Schedule

On the Feed's row, under **How often it runs**, choose every hour, every day (the default, 06:00), every few days (1 to 31) or chosen weekdays, a time and a time zone, then press **Save schedule**. Only templates marked as using it (CRM forecast and Google Forms) read it from their file, so press **Download the file again** and import it. Other templates run on their own timing; Zapier shows a line to copy into the Zap.

## With the feed kit (TypeScript)

[`@ziffr/feed-kit`](../../packages/feed-kit/README.md) gives you the contract and a runner. You write how to fetch one period's value; the runner does the rest:

```ts skip="a Feed for HubSpot, needs a HubSpot account"
// hubspot.feed.mjs
import { defineFeed } from "@ziffr/feed-kit";

export default defineFeed({
  name: "HubSpot",
  metrics: {
    "pipeline-value": {
      // period: the period's first day; periodEnd: the day after its last. Return a number, { value, breakdown }, or null.
      fetch: async ({ period, periodEnd }) => {
        const deals = await myHubSpotClient.openDeals({ from: period, to: periodEnd });
        return { value: deals.total, breakdown: deals.byRegion.map((r) => ({ label: r.name, value: r.total })) };
      },
    },
  },
});
```

```sh skip="needs a Feed Key and the HubSpot Feed; the feed kit's own app test runs a Feed against the app"
ZIFFR_URL=https://ziffr.example.com ZIFFR_FEED_KEY=zk_... npx ziffr-feed run hubspot.feed.mjs --backfill 24 --dry-run
```

A Feed that updates as State (every Feed made with **New Feed**) keeps a breakdown when the value is the only one sent for its Metric and period, as with the feed kit. Several values for one Metric and period are one set, and such a set is refused with a breakdown, because their breakdowns cannot be merged.

Each run fetches the current period of every Metric, plus any of the `--backfill N` periods before it that have no value yet, and records them. The run asks Ziffr which period is current, so a Feed in another time zone fetches the same periods Ziffr counts. A repeated run with the same values records nothing twice. `--dry-run` shows what would be sent and sends nothing. The command exits with 1 when a fetch failed or Ziffr refused a value, so cron or a CI job reports it.

## With the Usage Feed

[`@ziffr/feed-usage`](../../packages/feed-usage/README.md) is a Feed that brings an Installation's own daily Usage totals into a Workspace of your choice. See [Usage](usage.md).

## With the GitHub Feed

[`@ziffr/feed-github`](../../packages/feed-github/README.md) is a Feed that brings the release downloads, stars, forks and watchers of a GitHub repository into a Workspace. See [GitHub Feed](github-feed.md).

## With the SQL Feed (no code)

[`@ziffr/feed-sql`](../../packages/feed-sql/README.md) runs one Postgres query per Metric. The file names the environment variable that holds the connection string, never the string itself:

```yaml
# warehouse.yaml
name: Warehouse
connection_env: WAREHOUSE_URL
metrics:
  monthly-revenue:
    value: |
      select sum(amount) from orders
      where paid_at >= :period_start::date and paid_at < :period_end::date
    breakdown: |
      select country, sum(amount) from orders
      where paid_at >= :period_start::date and paid_at < :period_end::date
      group by 1
```

```sh skip="needs a warehouse database"
WAREHOUSE_URL=postgres://readonly@warehouse/db ZIFFR_URL=... ZIFFR_FEED_KEY=... npx ziffr-feed-sql run warehouse.yaml
```

`:period_start` and `:period_end` are bound as parameters, never pasted into the query. Every query runs in a read-only transaction with a 30-second limit (`statement_timeout_ms` changes it). Still, give it a database user that may only read.

It also reads BigQuery and Snowflake: add `dialect: bigquery` or `dialect: snowflake` and install the vendor package yourself. The user guide's [Fill from a data warehouse](../user-guide/12-managing-metrics.md#fill-from-a-data-warehouse) has the role, cost limit and a worked example for each, and says when the n8n templates are the better fit.

### From cron or a GitHub Action

```yaml
# .github/workflows/feed.yml in your own repository
on:
  schedule: [{ cron: "15 5 * * *" }]
jobs:
  feed:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npx -y @ziffr/feed-sql run warehouse.yaml
        env:
          ZIFFR_URL: https://ziffr.example.com
          ZIFFR_FEED_KEY: ${{ secrets.ZIFFR_FEED_KEY }}
          WAREHOUSE_URL: ${{ secrets.WAREHOUSE_URL }}
```

## Other ready Feeds

- [`@ziffr/feed-usage`](../../packages/feed-usage/README.md): an Installation's daily Usage totals ([Usage](usage.md)).
- [`@ziffr/feed-github`](../../packages/feed-github/README.md): numbers of a GitHub repository ([GitHub Feed](github-feed.md)).

## After a lost connection

You sent a batch and never saw the answer. Did Ziffr take it?

1. **Send the same batch again with the same `Idempotency-Key`.** If Ziffr took it, you get the first answer back with `Idempotent-Replayed: true`. If it died half way, the repeat carries on after the items it took.
2. **On 409 `in_progress`, wait `Retry-After` seconds** (5) and send it again. The batch still runs.
3. **Or ask the status.** `GET /api/v1/idempotency/{key}` with the Feed Key answers `{ "state": "running" | "done", "items_total", "items_done", "results", "updated_at" }`. It needs no scope and sees only batches that key sent: an unknown key, one older than 24 hours and another key's key all answer 404. Write a key with `/` or `#` in it percent-encoded.
4. **Never make a new key for the same numbers.** A new key is a new batch, and its values are recorded again.

## Limits

| Limit | Value |
|---|---|
| Calls | about 60 a minute per Feed |
| Values | 10,000 a day per Feed, over all keys; refused ones count. A batch over the limit is refused whole (429) |
| Batch | 500 values, 4 MB body, one batch at a time per Feed. A Feed that updates as State: up to 20,000 values in at most 2,000 sets (one set is one Metric and period), which also count towards the Feed's values a day (10,000 unless the Installation allows more) |
| Key | ends within a year; a Feed Key gets 403 outside `/feed`, a person's Access Key gets 403 on `/feed` |

A refused batch is kept under its `Idempotency-Key` for 24 hours and answers the same way, even after you fixed the cause. Use a new key (for example with the date) or wait.

## When something goes wrong

There are two kinds of answer, and a program should look at both.

**The request is not right: the whole call is refused (a 4xx), nothing in it is recorded, and the error names the field.** The answer is `{ "error": { "code": "…", "message": "…" } }`, and a message such as `items.1.value: Invalid input: expected number, received string` says which item and which field. Fix the request and send it again.

| You got | It means | What to do |
|---|---|---|
| **401** `unauthorized` | No `Authorization: Bearer zk_…` header, a wrong key, a key that ended or was revoked, or its Feed was deleted. A key in the address (`?key=`) is never read. | Send the key in the header. Make a new key under **Connections → Coming in → Feeds**. |
| **403** `forbidden` | A person's Access Key on `/feed`, or a Feed Key on any other endpoint. | Use a Feed Key for `/feed`. |
| **400** `invalid_request`, "not valid JSON" or "Content-Type" | The body is not JSON, or the header is not `Content-Type: application/json`. | Send JSON with that header. |
| **400**, `items: …` | No `items`, not a list, empty, or too many. | Send 1 to 500 items (State: 1 to 20,000 in at most 2,000 sets), and the rest in another call. |
| **400**, `items.N.metric` | Not a Metric slug: lower case letters, digits and hyphens, at most 100 (not the name, not capitals or spaces). | Use the slug `GET /api/v1/feed` lists. |
| **400**, `items.N.value` | Not a number: text such as `"12"` or `"12%"`, `null`, missing, or too big to hold. | Send a JSON number, `12`, with no unit or sign. |
| **400**, `items.N.period` | Not a day written `YYYY-MM-DD` (`October`, `2026-10-01T00:00:00Z`, `2026-13-45`). | Send the period's first day, or leave it out for the current period. |
| **400**, `items.N.breakdown…` | A row without a label or with a value that is not a number, or more than 500 rows. | Fix the row. |
| **400**, a field Ziffr does not know | Only `metric`, `period`, `value`, `breakdown` and `note` are taken, and only `items` in the body. | Remove the extra field. |
| **400**, `Idempotency-Key` | Not 1 to 200 visible ASCII characters. | Use a plain string such as `crm-2026-10-01`. |
| **400**, "larger than 4 MB" | The body is too big. | Send fewer items, or fewer Breakdown rows. |
| **409** `idempotency_conflict` | The same `Idempotency-Key` with another body. | Use a new key for new values. |
| The same refusal again, with `Idempotent-Replayed: true` | The batch was refused before and is kept under its key for 24 hours; the answer is replayed even though you fixed the cause. | Change the batch (a new or salted key) or wait 24 hours. |
| **409** `in_progress` | The first call with this `Idempotency-Key` still runs. The answer has `Retry-After: 5` and `items_done`. | Wait that long and send the same batch again (a call quiet for 60 seconds is carried on by sending it again), or ask `GET /api/v1/idempotency/{key}`. |
| **429** `rate_limited` | The Feed's 10,000 values a day, its 60 calls a minute, or another batch is still running. `Retry-After` says when. | Wait that many seconds; send fewer values. |
| **500** `internal` | A fault in Ziffr. Nothing is promised about the batch. | Try again with the same `Idempotency-Key`, so nothing is recorded twice. |

**A value is not right: the call answers 200, and that item is `refused` with a `code`, while the rest of the batch still runs.** Look at `results`, one per item in the order you sent them, not only at the HTTP status.

| `code` | It means | What to do |
|---|---|---|
| `not_found` | The Feed is not one of the Metric's Submitters, the slug is wrong, the Metric is not of this Workspace, or the Metric's API Source is off (a Feed does not see such a Metric). | Choose the Feed under the Metric's **Who submits** and keep its API Source on; check the slug against `GET /api/v1/feed`. |
| `period` | Not the first day of one of the Metric's periods (a month's `2026-10-15`), or in the future. | Send the first day of the period. |
| `duplicate` | The Metric's In-period Aggregation rejects a second value for a period. | Use "overwrite" for Metrics a Feed keeps current, or do not resend a period that has a value (`filled` in `GET /feed`). |
| `not_replaceable` | A Feed that updates as state sent a changed set for a period that holds values it may not replace: someone else wrote a value and **How a period's value is made** keeps one value, or the figure holds values that are no longer kept one by one, or both sides carry a breakdown. Nothing changed. | Read the message of the item. Usually: set the Metric to **Last** or **Sum** on its page, or stop sending this Metric from this Feed. |
| `archived` | The Metric is archived. | Restore it, or stop sending. |
| `derived` | A Derived Metric is computed, never sent. | Send its inputs. |
| `period_condensed` | The period was condensed by a Retention. | It takes no more values. |
| `breakdown_not_allowed` | A State Feed sent several values for one Metric and period, at least one with a breakdown. The earlier set stays. | Send one value with its breakdown, or the values without any. |
| `no_value` | The value is not a number. | Send a number. |

Two answers that are not refusals: `awaiting_approval` (an Unusual Value, or a Workflow that approves every value: it waits for a person and is not lost) and `locked` (the period is closed; the value went to the Metric's owner as a proposed Correction). `imported: true` marks a past period that had no value, recorded without the Unusual Value check.

## Related

- [Connect any system to Ziffr](connect-any-system.md), [When Ziffr cannot be reached](connect-any-system.md#when-ziffr-cannot-be-reached)
- [GitHub Feed](github-feed.md), [Webhooks](webhooks.md), [API reference](../reference/api.md)
