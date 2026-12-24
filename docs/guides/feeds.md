# Feeds

A Feed brings values for some Metrics into Ziffr from another system, such as a CRM, a data warehouse or a help desk ([spec 0012](../specs/0012-feeds.md), [ADR 0006](../adr/0006-feeds-run-outside-ziffr.md)). It is a program that runs wherever you like: cron, a GitHub Action, a container, an n8n or Zapier automation. It sends values through the API with a **Feed Key**. Ziffr never runs a Feed's code and never holds the other system's credentials.

A Feed belongs to the workspace, not to a person. Its values show up under its name ("HubSpot"), and it keeps working when the person who set it up leaves. A Feed Key can do one thing: record values for the Metrics that take the Feed as a Submitter. It can see their descriptions and which periods already have a value, never the values themselves, the people or any other Metric.

To connect a system step by step, with n8n, Zapier, Make, Power Automate, a scheduled script or a system that only sends webhooks, start with [Connect any system to Ziffr](connect-any-system.md). For a Zap there is a guide of its own: [Send numbers from Zapier](zapier.md).

What a sender does when Ziffr cannot be reached is in [When Ziffr cannot be reached](connect-any-system.md#when-ziffr-cannot-be-reached).

## Setting one up

1. **Create the Feed.** In Connections → Coming in → Feeds (Owners and Admins only), create a Feed named after the system it reads, such as "HubSpot".
2. **Make a Feed Key.** On the same page, create a key for the Feed with an end date within a year. Copy it: it is shown once. Set it as `ZIFFR_FEED_KEY` where the Feed runs, next to `ZIFFR_URL` (where Ziffr runs).
3. **Choose the Feed on each Metric.** On a Metric's Description tab, under "Who submits", pick the Feed in "Values from a Feed" and press Add. That turns on the Metric's API Source ("API and Feeds"). A Metric's owner and its Editors can do this.
4. **Run it.** Pick one of the three ways below.

The Feeds page shows, for each Feed, its keys and their recent calls, the Metrics it submits to, when it last called, and how many values it recorded and had refused in the last 24 hours.

## How values are checked

A Feed's values go through the same rules as anyone's: the Metric's In-period Aggregation, Locks and Approvals. Two things are different:

- **Imports.** A value for a past period that has no value yet is an Import. It is recorded without the Unusual Value check, so connecting two years of history does not raise hundreds of Approvals. The Metric's history marks it "imported". A value for the current period, or one that replaces an existing value, is checked as usual, and a locked period stays locked.
- **No Prompts.** Nobody asks a Feed for a value. When a Feed's value is still missing after the Due Date, the Metric's Workflow escalates to the Metric's owner and names the Feed. Use an Escalation step in the Workflow so that a broken Feed gets noticed.

A Metric fed by a program should usually be set to **Last** for **How a period's value is made** (called `overwrite` in the API). Then a value that changes during the current period (pipeline value, open tickets) simply replaces the earlier one.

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

It also reads BigQuery and Snowflake: add `dialect: bigquery` or `dialect: snowflake` and install the vendor package yourself. The user guide's [Fill from a data warehouse](../user-guide/10-metrics.md#fill-from-a-data-warehouse) has the role, cost limit and a worked example for each, and says when the n8n templates are the better fit.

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

## From n8n, Zapier or any HTTP client

No kit is needed: a Feed is two endpoints ([reference](../reference/api.md)).

1. `GET /api/v1/feed` lists the Feed's Metrics. For each it gives the slug, the period (`day`, `week`, `month`, `quarter`, `year`), the `current` period's first day, and `filled`: the periods that already have a value. `year_start_month` says which month the workspace's quarters and years start from (1 is January).
2. `POST /api/v1/feed/observations` takes 1 to 500 values and answers with one result per item, in order.

Each item of `GET /api/v1/feed` also has `figure`: a short text (1 to 80 characters: small letters, digits and `: = . _ -`) that a person set for this Feed and this Metric, on the Feed's row under **Who submits** on the Metric's page, or `null` when none is set. A Feed that brings in many Metrics can use it to know which part of the source feeds which Metric, for example `stage=closed-won`. A Feed sees only the figures of its own Metrics, never another Feed's. A plain figure (such as `closed`) is set by the Metric's owner or an Editor; a figure that names one person or any other narrowing part (`key=value`, such as `owner=…`) can be set only by an Owner or Admin, because the Feed's key sees every person's data. Treat it as data: never run it or put it into a query unchecked.

Each item may carry a `note`: a Value Note on that value, at most 1,000 characters, for example `"Approximate: filed 3 days late, read as it stood on 2026-03-28"`. The result of an item that sent a note has a `note` too, saying whether it was kept. A note that is too long or empty is not saved and the value stands; so is a note on an item that was refused. A Feed that updates as state keeps no notes.

In n8n, add an **HTTP Request** node after the node that reads your CRM:

- Method `POST`, URL `https://ziffr.example.com/api/v1/feed/observations`
- Authentication: Header Auth, name `Authorization`, value `Bearer {{ $env.ZIFFR_FEED_KEY }}` (keep the key in n8n's credentials, not in the workflow)
- Header `Idempotency-Key`: `pipeline-{{ $now.toFormat('yyyy-MM-dd') }}`, so a retried run records nothing twice
- Body (JSON):

```json
{ "items": [{ "metric": "pipeline-value", "value": {{ $json.total }} }] }
```

The recommended start for any system is the template [Any system to Ziffr](../automations/any-feed.md): the whole Ziffr side is done and yellow notes on the canvas explain each part. A smaller workflow to try the Feed with: [n8n-feed-workflow.json](n8n-feed-workflow.json). Paste it onto an n8n canvas (or use ⋯ → Import from file), replace `https://ziffr.example.com`, `your-metric-slug` and `zk_your_feed_key`, and press Execute workflow: it sends a number from 1 to 5. It has the key in a header field so it works at once; move it into a Header Auth credential before you use it for real, and turn on its daily trigger if you want one value a day. In a trial, **A key for n8n** under **More ways** in the Setup Guide's **Ways in and out** step offers the same workflow with everything filled in.

Leave out `period` to record the current period, or give a period's first day (`2026-10-01`) to fill an earlier one. Each result says `recorded`, `awaiting_approval`, `locked` or `refused`, with a `code` (such as `duplicate` or `period`) for a refusal. `imported: true` marks an Import. One refused item does not stop the rest, so check the results, not only the HTTP status.

### A webhook that other systems call

When the other system can call a URL but not Ziffr's API (a form tool, a shop, a script that only knows webhooks), put an n8n automation in between (not a Ziffr [Webhook](webhooks.md), which only sends messages out). [`n8n-webhook-workflow.json`](n8n-webhook-workflow.json) is a ready one: import it in n8n (Workflows, Import from File), then

1. make a Header Auth credential **Ziffr webhook secret** with the name `X-Webhook-Secret` and a long random value, and give that header to whoever calls the webhook;
2. make a Header Auth credential **Ziffr Feed Key** with the name `Authorization` and the value `Bearer zk_…`;
3. set `ZIFFR_URL` at the top of the **Check and shape** node, and publish the automation.

The webhook takes one value, `{ "metric": "sign-ups", "value": 1 }`, with an optional `period` and `breakdown`, or `{ "items": [ … ] }` with up to 500. It refuses calls without the secret (403) and bodies that are not values (400) before anything reaches Ziffr, passes an `Idempotency-Key` header on, and answers with Ziffr's results. Whoever knows the secret can send values for every Metric the Feed submits to, so give the Feed only the Metrics the webhook is meant for. For a Metric that counts events, such as one sign-up per call, use the In-period Aggregation "add up".

## Into a Hierarchy

A number of a [Hierarchy](../user-guide/24-hierarchies.md) (Business) has one **Hierarchy cell** per item, and each cell is a Metric with its own slug. A Feed sends to it as to any Metric.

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

## After a lost connection

You sent a batch and never saw the answer. Did Ziffr take it?

1. **Send the same batch again with the same `Idempotency-Key`.** If Ziffr took it, you get the first answer back with `Idempotent-Replayed: true`. If it died half way, the repeat carries on after the items it took.
2. **On 409 `in_progress`, wait `Retry-After` seconds** (5) and send it again. The batch still runs.
3. **Or ask the status.** `GET /api/v1/idempotency/{key}` with the Feed Key answers `{ "state": "running" | "done", "items_total", "items_done", "results", "updated_at" }`. It needs no scope and sees only batches that key sent: an unknown key, one older than 24 hours and another key's key all answer 404. Write a key with `/` or `#` in it percent-encoded.
4. **Never make a new key for the same numbers.** A new key is a new batch, and its values are recorded again.

## Check my setup

On **Connections → Coming in → Feeds**, **Check my setup** under a Feed opens a panel (full screen on a phone) for Owners and Admins. It reads and sends no value and says in plain words what is ready and what is missing:

- **Metrics.** The Metrics the Feed should fill (those it submits to, and those the latest downloaded file was made for) and for each: ready, not linked (open the Metric, then **Who submits**, and add the Feed), the API source is off, the Metric is Derived (it takes no values), or its slug is one the templates refuse. A Metric the person may not change is counted ("2 more belong to this Feed that you may not change"), never named. The **figure** of each Metric is shown; when some have one and others do not, the check says the template then looks them up by the slug settings in its flow. When the latest download was a template that reads a table of figures (the forecast templates), a Metric whose figure is not one of that table is marked not ready ("the figure is not one the template reads"); the server keeps only the template's id for this, and a template without such a table, Make, Zapier or an older download skips the check.
- **Keys.** Each Feed Key with its name, its first twelve characters, its end date, whether it has ended or was revoked, when it was last used and how its last call was answered. A key never used says: "Key last used: never. n8n has not reached Ziffr yet. Check the credential and the Ziffr address."
- **Last call.** How it ended. A refused batch is kept under its `Idempotency-Key` for 24 hours and answered the same way even after the cause is fixed: the check says so, and that the way out is to change the batch (a new or salted key) or wait 24 hours.
- **Schedule.** When the automation should run, and that a file downloaded before a change keeps the old schedule.

**Is this key right?** Paste the whole Feed Key into the field to learn whether it is one of this Feed's keys: "This is the key “Nightly”, valid until …", revoked, ended, or "not one of this Feed's keys". Ziffr compares it once with what it stores of the Feed's keys; the key is not saved, logged, audited or shown again, and the field is emptied as soon as the answer is back. A key that is not this Feed's gets the same answer whatever Feed it belongs to. Running the check is limited to 30 a minute per person, and wrong keys to 10 an hour per person and 30 an hour per Workspace. Each check is recorded as "ran Check my setup for" with the Feed's id only.

## Limits

- About 60 calls a minute and 10,000 values a day per Feed, counted over all its keys. Every value sent counts, refused ones too. A batch that would go over the day's limit is refused as a whole with 429 and `Retry-After`.
- One batch at a time per Feed: a second one sent while the first runs gets 429 with `Retry-After`. If a batch dies half way, send it again with the same `Idempotency-Key`: after 60 seconds without progress Ziffr releases the dead batch, keeps the results of the items it took, records only the rest, and answers with all items in order. At most the one value in hand when the call died can be taken twice. A batch sent with a new key records the first items again.
- A batch whose items were refused is kept under its `Idempotency-Key` for 24 hours, and sending it again with that key brings back the same answer (`Idempotent-Replayed: true`), even after you fixed the cause, such as a Metric that could not take values yet. The way out is to change the batch (a new key, or a key that carries something that changes, such as the date) or to wait 24 hours. The Ziffr templates add a salt to their key for this reason.
- How often an automation sends is the **schedule** of the Feed, set under **Settings, Feeds, How often it runs**: every hour, every day, every few days (1 to 31) or on chosen weekdays, at a time, in a time zone (the Workspace's unless you choose another). It is once a day at 06:00 until you change it. The schedule is written into the file of a template that is marked as using it (no template is yet; a template without the mark runs on its own timing and its Schedule node is never changed), so after a change download and import the file again. Zapier shows it as a line to copy into the Zap.
- A batch holds at most 500 values (a Feed that updates as state: up to 20,000 in at most 2,000 sets, one set being one Metric and period, which also count towards the Feed's values a day, 10,000 unless the Installation allows more), and its body at most 4 MB.
- A Feed Key gets 403 on every endpoint other than `/feed`, and a person's Access Key gets 403 on `/feed`.

## When something goes wrong

There are two kinds of answer, and a program should look at both.

**The request is not right: the whole call is refused (a 4xx), nothing in it is recorded, and the error names the field.** The answer is `{ "error": { "code": "…", "message": "…" } }`, and a message such as `items.1.value: Invalid input: expected number, received string` says which item and which field. Fix the request and send it again.

| You got | It means | What to do |
|---|---|---|
| **401** `unauthorized` | No `Authorization: Bearer zk_…` header, a wrong key, a key that ended or was revoked, or its Feed was deleted. A key in the address (`?key=`) is never read. | Send the key in the header. Make a new key under **Connections → Coming in → Feeds**. |
| **403** `forbidden` | A person's Access Key on `/feed`, or a Feed Key on any other endpoint. | Use a Feed Key for `/feed`. |
| **400** `invalid_request`, "not valid JSON" or "Content-Type" | The body is not JSON, or the header is not `Content-Type: application/json`. | Send JSON with that header. |
| **400**, `items: …` | No `items`, not a list, empty, or more than 500 (a Feed that updates as state: 20,000, or more than 2,000 sets of one Metric and period). | Send 1 to 500 items (state: 1 to 20,000 in at most 2,000 sets); send the rest in another call. |
| **400**, `items.N.metric` | Not a Metric slug: lower case letters, digits and hyphens, at most 100 (not the name, not capitals or spaces). | Use the slug `GET /api/v1/feed` lists. |
| **400**, `items.N.value` | Not a number: text such as `"12"` or `"12%"`, `null`, missing, or too big to hold. | Send a JSON number, `12`, with no unit or sign. |
| **400**, `items.N.period` | Not a day written `YYYY-MM-DD` (`October`, `2026-10-01T00:00:00Z`, `2026-13-45`). | Send the period's first day, or leave it out for the current period. |
| **400**, `items.N.breakdown…` | A row without a label or with a value that is not a number, or more than 500 rows. | Fix the row. |
| **400**, a field Ziffr does not know | Only `metric`, `period`, `value` and `breakdown` are taken, and only `items` in the body. | Remove the extra field. |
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
| `not_replaceable` | A Feed that updates as state sent a changed set for a period that has a value, and the Metric's **How a period's value is made** is not **Last: the newer value replaces the older**. Nothing changed. | Set the Metric to that on its page, or stop sending this Metric from this Feed. |
| `archived` | The Metric is archived. | Restore it, or stop sending. |
| `derived` | A Derived Metric is computed, never sent. | Send its inputs. |
| `period_condensed` | The period was condensed by a Retention. | It takes no more values. |
| `no_value` | The value is not a number. | Send a number. |

Two answers that are not refusals: `awaiting_approval` (an Unusual Value, or a Workflow that approves every value: it waits for a person and is not lost) and `locked` (the period is closed; the value went to the Metric's owner as a proposed Correction). `imported: true` marks a past period that had no value, recorded without the Unusual Value check.

These are tested as one table (`sender-errors.db.test.ts`), so a change to Ziffr that makes one of them silently different fails there.
