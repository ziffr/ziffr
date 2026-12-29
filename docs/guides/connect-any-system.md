# Connect any system to Ziffr

Here you let a CRM, shop, database, help desk, spreadsheet or script send its numbers into Ziffr. Use this when a system already knows a number and nobody should type it again.

**Anything that can make one web call can send numbers to Ziffr**, through a [Feed](feeds.md). Ziffr never calls your system, never holds its password and never runs your code. Your system, or a tool between the two, sends the numbers to Ziffr.

| Your system | Use |
|---|---|
| is a Google Sheet or an Excel workbook | [Send numbers from a spreadsheet](spreadsheets.md) |
| has a ready [Automation Template](../automations/README.md) (spreadsheets, billing, CRMs, warehouses) | [n8n](#n8n), with **Fill from n8n** |
| can be read by a workflow tool you have | [n8n](#n8n), [Zapier](#zapier), [Make](#make) or [Power Automate](#power-automate) |
| is a database or has an API, and you can run a script | [a scheduled script](#a-scheduled-script-cron) |
| can only send webhooks | [one step in between](#a-system-that-only-sends-webhooks) |

## Make a Feed and its key

You need to be an Owner or Admin. Northwind wants its CRM to fill **Pipeline value**.

1. Make the Metric, or pick one you have. Its **slug** is the last part of its address, such as `pipeline-value`.
2. Open [app.ziffr.net/connectors/coming-in/feeds](https://app.ziffr.net/connectors/coming-in/feeds) (**Connections → Coming in → Feeds**).
3. Under **New Feed**, enter a **Name** after the system, such as "Northwind CRM".
4. Choose **An automation tool (n8n, Make, Zapier)** or **My own program or another Feed kit (SQL, GitHub, usage)**.
5. Tick the Metrics under **Metrics it may fill (who submits)**.
6. Leave **Create a key now and show it once** ticked and press **Create Feed**.
7. Copy the key. It is shown once, and ends within a year.

The Feed now has its own card with its Metrics, its keys and its last calls.

## The one call

Send your number with `POST /api/v1/feed/observations`. Replace `https://your-ziffr.example` with your Ziffr's address:

```sh run
curl -X POST https://your-ziffr.example/api/v1/feed/observations \
  -H "Authorization: Bearer $ZIFFR_FEED_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: crm-first-try" \
  -d '{ "items": [{ "metric": "pipeline-value", "value": 125000 }] }'
```

Ziffr answers with one result for each item, in the order you sent them:

```json
{ "results": [{ "metric": "pipeline-value", "period": "2026-12-01", "status": "recorded", "imported": false, "detail": "Recorded." }] }
```

Open **Pipeline value** in Ziffr. The value is in its history under the Feed's name.

### What an item takes

The body is `{ "items": [ … ] }` with 1 to 500 items. A field Ziffr does not know, anywhere, refuses the whole call.

| Field | Needed | What |
|---|---|---|
| `metric` | yes | The Metric's slug. |
| `value` | yes | A JSON number: `125000` or `-3.5`. Not `"125000"`, not `125.000,00`, no unit or sign. |
| `period` | no | The first day of the period, `YYYY-MM-DD`. Left out: the current period. Words such as `last_month` are refused. |
| `breakdown` | no | The value's parts: `[{ "label": "North", "value": 70000 }]`. A part may name its `parent`, see [the API guide](api.md#submitting-values). |

### Read `status`, not only the HTTP code

The call answers 200 also when an item was not taken.

| `status` | Meaning |
|---|---|
| `recorded` | The value is in. |
| `awaiting_approval` | It is in and waits for a person to approve it. Do not send it again. |
| `locked` | The period is closed. The value went to the Metric's owner as a proposed Correction. |
| `refused` | Not taken. `code` and `detail` say why; the other items were handled all the same. |

### Which period a value goes to

- Without `period`, a Feed's value is for the running period, also while the period before it has no value. With it, send the period's first day: a week's Monday, `2026-11-01` for a month, and for quarters and years the day your Workspace's year makes them start.
- A day that does not start a period of that Metric, or lies in the future, is refused.
- A value for a **past period that has none** is an Import: it is recorded without the Unusual Value check. Under a Workflow that approves every value, one for the period the Workflow is closing, or a later one, still waits for approval.
- A value for a period that **has one** follows the Metric's In-period Aggregation: it may replace it, add to it, stand beside it or be refused. For a number your system keeps current, choose **Last** (`overwrite` in the API).

### What a Feed Key can do

- It records values for its Feed's Metrics and sees which periods have one.
- It cannot read a value, see a person or touch another Metric.
- It keeps working when you leave, so use it rather than your own Access Key.
- Keep it in the tool's store for secrets, never in an address, a web page or a file you share.

Your Ziffr must be reachable from where the call is made: a cloud tool cannot reach a Ziffr on your private network.

## Ask which periods are filled

Before you send past periods, ask. `GET /api/v1/feed` lists the Metrics of your Feed and, for each, the periods that already have a value. It never shows a value.

```sh run
curl "https://your-ziffr.example/api/v1/feed?limit=100" \
  -H "Authorization: Bearer $ZIFFR_FEED_KEY"
```

```json
{
  "name": "Northwind CRM",
  "update_mode": "state",
  "year_start_month": 1,
  "metrics": {
    "items": [{ "slug": "pipeline-value", "name": "Pipeline value", "period": "month", "unit": "€", "format": "currency", "decimals": 0, "submission_rule": "overwrite", "current": "2026-12-01", "due_working_days": 2, "figure": null, "filled": ["2026-10-01", "2026-11-01"] }],
    "next": null
  }
}
```

- `current` is the running period as Ziffr counts it, on its server's clock (normally UTC). Use it rather than your own.
- `figure` is the short text a person set for this Feed and this Metric under **Who submits** (see the [feeds guide](feeds.md)), or `null`.
- `filled` holds at most the latest 1,000 periods. A period with a value that waits for approval counts as filled.
- `limit` is 1 to 100 (50 if left out). When `next` is not null, ask again with `&cursor=` and that value.
- A Metric that is missing here does not have the Feed under **Who submits**, has its API Source off, or takes no values (it is calculated, or a Total).

A sender that never overwrites history sends a past period only when it is not in `filled`.

## Sending the same thing twice

Networks fail, and tools retry. Send an `Idempotency-Key` header (1 to 200 visible ASCII characters, no spaces) that names this delivery, such as `crm-2026-12`.

| You send, within 24 hours | Ziffr does |
|---|---|
| the same key with the same items | Answers as the first time, with the header `Idempotent-Replayed: true`, and records nothing. |
| the same key with other items | 409 `idempotency_conflict`. Use a new key for new numbers. |
| the same key while the first call still runs | 409 `in_progress`, with `Retry-After: 5` and `items_done` in the body. Wait. |
| the same key and items, for a call with several items, when the first call has made no progress for 60 seconds | Carries on where the first stopped: items it already took keep their results and are not recorded again, and the rest are recorded. The answer lists all items in order. |
| the same key after a 429 or 500 | Handles it as new. |

- The stored answer includes refused items. After you fix what refused them, use a new key.
- A call with several items keeps each result as it is taken. If it dies after item 34, send the same call again with the same key: the first 34 are not recorded twice, even under "add up". Only a value being recorded at the moment the call died can be taken twice: at most one for `POST /observations`, and at most 5 for a Feed batch that sends events, which records up to 5 Metrics side by side. Under "add up" such a value counts twice.
- Without a key, or after 24 hours, a repeat is a new value, and the In-period Aggregation applies again: under "add up" it counts twice.

### After a lost connection

You sent a call and never saw the answer. Did Ziffr take it?

1. Send it again with the same `Idempotency-Key`. If Ziffr took it, you get the first answer back with `Idempotent-Replayed: true`, and nothing is recorded twice. If the first call died half way, the repeat carries on after the items it took.
2. On 409 `in_progress`, wait `Retry-After` seconds (5) and send it again. The first call still runs. The body names `items_done`.
3. Or ask what the key recorded. `GET /api/v1/idempotency/{key}` answers `{ "state": "running" | "done", "items_total", "items_done", "results", "updated_at" }`. `done` means there is nothing to send again, and `results` holds the answer. Write a key with `/` or `#` in it percent-encoded. The call needs no scope, and a key sees only calls it sent itself: an unknown key, one older than 24 hours and another key's key all answer 404.
4. Never make a new key for the same numbers. A new key is a new call, and the numbers are recorded again.

A 409 `idempotency_conflict` means the same key came with other items. Make a new key only if the numbers are new.

## When Ziffr cannot be reached

Ziffr can be down for a few minutes, for instance while an update restarts it. A refused connection, a timeout and the answers 502, 503 and 504 all mean "not now". Keep the number: it is still yours to send.

1. Keep the push until Ziffr has answered with a success.
2. Try again after a network error and after 500, 502, 503 and 504. Wait longer each time (10 seconds, then 20, 40 and so on, up to about 10 minutes). If the answer has a `Retry-After` header, wait at least that long. Give up after 24 hours and tell a person.
3. Use the same `Idempotency-Key` for every try of one delivery. Then a try whose answer got lost never records twice. Make a new key only for new numbers.

The 24 hours of retrying match the 24 hours Ziffr remembers a key. The [SDK](../../packages/sdk/README.md) tries a call with an idempotency key again a few times after 1, 2, 4 and 8 seconds, which covers a short hiccup, not a long outage. A Feed from [`@ziffr/feed-kit`](../../packages/feed-kit/README.md) or the SQL Feed sends again on its next run. The ready n8n Feed templates [wait and send again](#when-ziffr-is-down-the-ready-feed-templates) for up to about 24 hours. Your own script or workflow needs the steps above.

## n8n

**With a ready template:**

1. Open the Metric and, under **Who submits**, choose **Fill from n8n**.
2. You get a workflow with your Ziffr's address in it, for the systems under [Automation Templates](../automations/README.md).

**With your own workflow:**

1. Read your system with its n8n node.
2. Add an **HTTP Request** node: method `POST`, URL `…/api/v1/feed/observations`, authentication **Header Auth** (name `Authorization`, value `Bearer ` and your key), a header `Idempotency-Key`, and a JSON body.
3. Add a check after it that fails the run when a result says `refused`, so you hear of it.

It is easier to start from the template [Any system to Ziffr](../automations/any-feed.md), which has the Ziffr side done and yellow notes that explain each part. [`n8n-feed-workflow.json`](n8n-feed-workflow.json) is a small one to try the Feed with. n8n's own retry setting tries at most 5 times, at most 5 seconds apart. That does not cover a restart or an outage of minutes; the ready templates do.

### When Ziffr is down: the ready Feed templates

Every ready Feed template sends its values with an `Idempotency-Key` made from the figures, so the same figures always send the same key. The send is a loop of four nodes, and a fifth is asked once at the end:

1. **Send to Ziffr** sends the values and keeps the whole answer, whatever its status.
2. **What now** reads the answer. After a lost answer or a 429, 500, 502, 503 or 504 it waits the `Retry-After` seconds when Ziffr sent them, else 30 seconds, doubling up to 10 minutes. After a 409 `in_progress` it waits the `Retry-After` seconds, else 5, and writes `items_done` to the run log. Any other 409 is waited out the same way. It never makes a new key for the same numbers.
3. **Wait to try again** waits, then **Send to Ziffr** sends the same values with the same key.
4. After about 150 tries (roughly 24 hours) the run gives up, after asking Ziffr what the key recorded. It also stops at once on 400, 401, 403 and 404, on a 409 with the code `idempotency_conflict`, and when a value in a 200 answer was refused.

**Ziffr did not take the values** is the one node where a failed delivery ends. It fails the run with the reason, key included, so n8n's Error Trigger or an error workflow can tell you. To send a Slack message or a mail yourself, open that node, turn on its setting that continues after an error, and wire it on. Values recorded, waiting for approval or proposed as a correction count as taken.

If Ziffr dies after taking 34 of 40 values, the run waits, sends the same values with the same key, gets 409 `in_progress` with `items_done` while the dead call is fresh, and after 60 seconds Ziffr records the other 6 and answers 200. The 34 are not counted again; of the other 6, at most 5 that were being recorded when the call died can be taken twice. If the run gives up first, **What Ziffr recorded** asks for the key's result, and the error says "Ziffr has 34 of 40 items recorded" and names the refused items. Fix those by hand and do not send the recorded ones again. A 409 `idempotency_conflict` stops the run at once: "The same Idempotency-Key was used for other numbers."

## Zapier

1. After the step that gets your number, add **Webhooks by Zapier** with the event **Custom Request** (Zapier does not offer this app on its free plan).
2. Send [the one call](#the-one-call) with it.

[Send numbers from Zapier](zapier.md) is the step-by-step guide, with every field to copy, what to put in `Idempotency-Key`, how to hear of a refused value and what to do when Ziffr is down.

## Make

1. After the module that gets your number, add the **HTTP** app's **Make a request**.
2. Set URL `https://your-ziffr.example/api/v1/feed/observations`, method `POST`.
3. Authentication: your key as an **API key** sent in a header named `Authorization`, with the value `Bearer zk_…`.
4. Body content type **application/JSON**, body input method **JSON string**, with the body shown above. Map the number without quotes.
5. **Parse response** yes, and **Return error if HTTP request fails** yes.
6. A refused item is not an HTTP failure: add a filter or router on `results[].status`.

## Power Automate

1. After the action that gets your number, add the **HTTP** action (it usually needs a premium licence: check yours).
2. Set method `POST`, URI `https://your-ziffr.example/api/v1/feed/observations`.
3. Set the headers `Authorization` = `Bearer zk_…` and `Content-Type` = `application/json`.
4. Body: the JSON above, with your number inserted without quotes.
5. In the action's settings, turn on **Secure inputs**, so the key is not shown in the run history.
6. Check each result's `status` in a condition.

## A scheduled script (cron)

Any computer that can run a script on a timer will do.

1. Put the header in a file only the script's user can read, so the key shows neither in the script nor in the list of processes:

```sh skip="needs a key file and your own system"
# once: umask 077 && echo "Authorization: Bearer zk_..." > /etc/ziffr/header
```

2. Save the script. `/opt/crm/open-pipeline-total` stands for your own command, which prints one plain number:

```sh skip="needs a key file and your own system"
#!/bin/sh
set -eu
value=$(/opt/crm/open-pipeline-total)   # your own command: prints one plain number
today=$(date -u +%Y-%m-%d)
answer=$(curl --silent --show-error --fail-with-body --retry 3 \
  -X POST https://your-ziffr.example/api/v1/feed/observations \
  -H @/etc/ziffr/header -H "Content-Type: application/json" \
  -H "Idempotency-Key: pipeline-$today-$value" \
  -d "{ \"items\": [{ \"metric\": \"pipeline-value\", \"value\": $value }] }")
echo "$answer"
# A 200 can still hold a value that was not taken.
case $answer in *'"status":"refused"'*|*'"status":"locked"'*) exit 1 ;; esac
```

3. Run it on a timer, for instance every morning at 6:30:

```text
30 6 * * *  /opt/ziffr/send-pipeline.sh >> /var/log/ziffr-pipeline.log 2>&1
```

The script needs curl 7.76 or later. It sends the running period, so each run replaces the last value under "overwrite". For a database, the [SQL Feed](../../packages/feed-sql/README.md) does all of this from one query a Metric, and [`@ziffr/feed-kit`](../../packages/feed-kit/README.md) does it for a TypeScript program, including asking which periods are filled.

## A system that only sends webhooks

Many systems can tell another address that something happened. **Most cannot post that straight to Ziffr**, because Ziffr takes only:

- your Feed Key in the header `Authorization: Bearer …` (never in the address),
- `Content-Type: application/json`,
- and exactly the body `{ "items": [{ "metric": …, "value": … }] }`. A system's own record, with its own field names, is refused with 400.

If your system lets you set both headers and write the whole body yourself, it can call Ziffr directly. If not, put **one step in between** that receives its message and makes the call above. (Ziffr's [Webhooks](webhooks.md) are the other direction. The address they report back to takes the status of a Task, never a value.)

**Decide what to send first.** A webhook announces an event; Ziffr keeps a number for a period.

- **Better:** let the webhook only start the step, which asks your system for the current total and sends that, to a Metric with the rule "overwrite". A lost or repeated message then does no harm.
- **Counting events:** send `1` for each, to a Metric with the rule "add up", with an `Idempotency-Key` made from the event's id. A repeat within 24 hours is not counted again; a later one is, and a message that never arrives is never counted.

**With n8n:**

1. Import [`n8n-webhook-workflow.json`](n8n-webhook-workflow.json) and set it up as the [Feeds guide](feeds.md#a-webhook-that-other-systems-call) says. As it comes, it takes `{ "metric": …, "value": … }` and wants a secret in the header `X-Webhook-Secret`.
2. For your system's own message, change the node **Check and shape**: replace the line that begins `const raw =` with your translation, for example one that counts won deals:

```js skip="a line of an n8n Code node; the field names are your system's"
const raw = body.deal?.status === 'won' ? [{ metric: 'deals-won', value: 1 }] : [];
```

3. An event that does not count then gets the answer "Send 1 to 500 items." and sends nothing. Add an **If** node before it if your system treats that as a failure.
4. To count each event once, also replace the line that begins `const idem =` with `const idem = 'deal-' + String(body.deal?.id ?? '');`.

If your system cannot send the secret header, use another proof it can give, such as its signature, checked in n8n. An address nobody knows is weak protection: whoever knows it can send values.

**With Zapier, Make or Power Automate** the shape is the same: a trigger that receives a webhook (Zapier: **Webhooks by Zapier**, **Catch Hook**; Make: **Webhooks**, **Custom webhook**; Power Automate: **When an HTTP request is received**), then the call from its section above.

## Check that it works

1. Open **Connections → Coming in → Feeds**. Each Feed shows its keys and their recent calls, when it last called, and how many values were recorded and refused in the last 24 hours.
2. Open the Metric. Its history shows the value under the Feed's name.
3. Give the Metric's Workflow an **Escalation** step. Nobody asks a Feed for a value, so this is how the owner hears that your system stopped sending.

## Errors

A refused call is `{ "error": { "code": "…", "message": "…" } }`; nothing in it was recorded.

| HTTP | Usual cause |
|---|---|
| 400 | Not JSON, no `Content-Type: application/json`, a field of the wrong shape (the message names it), or a body over 4 MB. |
| 401 | No `Authorization: Bearer …` header, or the key is wrong, ended or revoked. A key in the address is not read. |
| 403 | Your own Access Key instead of a Feed Key. |
| 409 | `idempotency_conflict`: an `Idempotency-Key` used again with other items. `in_progress`: its first call still runs (see `Retry-After`). |
| 429 | Too many calls or values, or another batch still runs. Wait for the seconds in `Retry-After`. |
| 500 | A fault in Ziffr. Send again with the same `Idempotency-Key`. |
| 502, 503, 504 | Ziffr is not up, for instance during an update. A self-hosted Ziffr answers `unavailable` (503) with `Retry-After`. Send again with the same `Idempotency-Key`, as [described above](#when-ziffr-cannot-be-reached). |

Every code, also for refused items, is in the Feeds guide under [When something goes wrong](feeds.md#when-something-goes-wrong).

## Limits

For each Feed, over all its keys:

| Limit | Value |
|---|---|
| Calls | About 60 a minute, `GET` and `POST` together |
| Values | 10,000 in 24 hours. Refused items count too; a batch that would pass the limit is refused whole |
| One call | 500 items and 4 MB, and one `POST` at a time |

Whoever runs your Ziffr can change the first two. Send many numbers in one call rather than one call each.

## Related

[Feeds](feeds.md) · [API guide](api.md) (a person's own Access Key, one value at a time) · [API reference](../reference/api.md) · [Fill from a data warehouse](../user-guide/12-managing-metrics.md#fill-from-a-data-warehouse) · [Paste values from a spreadsheet](../user-guide/11-adding-values.md#paste-values-from-a-spreadsheet)
