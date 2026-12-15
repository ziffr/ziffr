# Attio sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that adds up your Attio deals **every day, and again a minute or so after a deal changes in Attio**, and sends the figures **as they stand now** for the quarter that is running to Ziffr through a [Feed](../guides/feeds.md) set to **State**. It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Unlike the other CRM templates ([what they have in common](crm-forecast-feeds.md)) it is not weekly: during the quarter the figures change, and the history of each Metric shows how deals closed or were lost and how best case, commit and worst case moved.

**Tried against a real n8n and Attio:** not yet — owner to try, the scheduled run and the webhook path both. The requests and the webhook check are written after Attio's REST API documentation (2026-12), and the workflow's code is tested against made-up answers. Nothing here was run against Attio, against n8n's Webhook node, against the exchange rate service or against a Ziffr Feed set to State.

| File | Direction | What it does |
|---|---|---|
| [`attio-forecast-feed.json`](attio-forecast-feed.json) | Attio to Ziffr | Every day at 6 (UTC; change the hour in the trigger node), and after a change to a deal (see [Near-time updates](#near-time-updates)): checks that the Feed is set to State and the Metrics are quarterly, reads your Attio deal stages and stops if a stage you named does not exist, reads the won, lost and open deals (read only, every page), converts other currencies, adds everything up per team and owner, sends the figures to the Feed endpoint, and fails the run if Ziffr refuses one. |

It uses plain **HTTP Request** nodes against Attio's REST API, not the community node.

## The figures

Each figure is a **Metric of its own**, and each is optional: it is sent only when its slug is in the node **Settings** (or in a line of **Owners**, per salesperson). Leave a slug as it came to skip the figure. All are **quarterly** Metrics except the year's, which is **yearly**; their unit is your home currency.

| Setting | Figure | What it adds up |
|---|---|---|
| `closedWonMetric` | Closed won | Deals in a `won` stage whose close date is in the quarter, up to now. |
| `closedLostMetric` | Closed lost | Deals in a `lost` stage whose close date is in the quarter, up to now. |
| `pipelineMetric` | Pipeline | Open deals whose close date is in the quarter. |
| `commitMetric` | Commit | Closed won plus the open deals of the quarter in the `commit` stages. |
| `bestCaseMetric` | Best case | Closed won plus the open deals of the quarter in the `commit` and `bestCase` stages. |
| `worstCaseMetric` | Worst case | Closed won plus the open deals of the quarter in the `worstCase` stages. Empty `worstCase` stages: not sent. |
| `yearClosedMetric` | Closed this year | Deals won from the Fiscal Year's first day up to now. A **yearly** Metric. |
| `nextPipelineMetric`, `nextCommitMetric`, `nextBestCaseMetric`, `nextWorstCaseMetric` | Next quarter | The same as pipeline, commit, best case and worst case, for open deals whose close date is in the **next** quarter, **without** the closed part: nothing can be closed in a quarter that has not begun. |

"Up to now" is the moment of the run. A deal that nothing adds up to still sends **0** when Attio showed deals; when Attio showed **no deal at all** (for the team, or for a salesperson of **Owners**) nothing is sent, because that is more often a missing right or a wrong id than a real nothing.

## Period

- The quarter is a **Fiscal Year quarter**: counted from the month your Workspace's year starts in, which Ziffr tells the workflow, in the `timeZone` of the Settings node. Every figure but one is filed under the **first day of the current quarter**; **Closed this year** is filed under the **first day of the current Fiscal Year**.
- **Every run sends the figures as they stand now.** The Feed is set to **State**, so Ziffr keeps the newest set and replaces the earlier one; an identical set changes nothing (no history entry, no Approval, no Workflow run). So a rerun, the daily run and a run after a change are all harmless, and the Metric's history shows the quarter developing. When a new quarter begins, the first run files its figures under the new first day; the old quarter keeps what the last run of its last day sent.
- **Next quarter's figures are separate Metrics, filed under the current quarter.** Ziffr takes no period that has not begun, so "pipeline of next quarter" cannot be filed under next quarter. Read such a Metric as "what the deals closing next quarter add up to, as seen during this quarter". When the next quarter begins, those deals are in the ordinary pipeline Metric, and the next-quarter Metrics start over with the quarter after.
- Next quarter needs a **close date attribute** (`closeDateAttribute`): without one, next quarter's deals cannot be told from this quarter's. The next-quarter figures are then **not sent** and the run says why.
- The run checks, before sending anything, that every Metric named is quarterly (the year's yearly), that the Feed is set to State, and that Ziffr counts the same quarter as the workflow (Ziffr counts days in its server's time, normally UTC; right after midnight at a quarter's start the two can differ and the run stops with a message; the next run is fine).

## What you set

Attio's stages are free text and Attio has no forecast category, so the template cannot know what a stage means. You say so in the node **Stages** at the top, with the titles written exactly as Attio shows them:

| List | Meaning | As shipped |
|---|---|---|
| `won` | Stages that mean a deal is won. | `Won 🎉` |
| `lost` | Stages that mean a deal is lost. | `Lost` |
| `open` | Stages of a deal that can still close. | `Lead`, `In Progress` |
| `commit` | Open stages whose deals you call Commit. Empty sends no commit figure. | empty |
| `bestCase` | Open stages you add for Best case, besides those in `commit`. | empty |
| `worstCase` | Open stages for the Worst case. Empty sends no worst case. | empty |

Before any deal is read the run asks Attio for the stages of the Deals object and **stops, listing what it found,** if a title is not one of them, if a title is in two of `won`, `lost` and `open`, if `commit`, `bestCase` or `worstCase` names a stage that is not open, or if you named a Metric for commit, best case or closed lost and left its stages empty.

Amount is the deal's `value` attribute; owner is the deal's `owner`, Attio's workspace member id (a UUID).

### The close date

Attio Deals have no standard close date attribute that this template could rely on. In the node **Settings**, `closeDateAttribute` is the slug of a date attribute of your deals (for example `close_date`), or empty:

- **Set:** a won or lost deal counts by that date (its own, if it has none by the time its stage was set), and an open deal counts in the pipeline of the quarter or of next quarter by that date. An open deal without a date is in neither; the run's output says how many.
- **Empty:** a won or lost deal counts by when its stage was set (the `active_from` of the stage value, which Attio's documentation lists for status values), and **every open deal is in the pipeline of this quarter, whatever its date.** No next-quarter figure can be sent. The output says so.
- A won or lost deal with neither a date nor a stage time stops the run with a message.
- A won deal whose close date is still to come is not closed yet and is not counted until that day.

Dates with a time of day are counted in your `timeZone`; a date without one is a calendar day.

### Other currencies

The **Settings** node holds `homeCurrency`, the currency of your Metrics. Everything is added up and converted **in the workflow**; Ziffr is sent the final figures only and does no conversion.

- A deal in another currency is converted with the rate of the **day of the run** from the European Central Bank, through the free, key-less [Frankfurter](https://frankfurter.dev) service (`https://api.frankfurter.dev/v1/latest?base=<home>&symbols=<the others>`). Only currency codes are sent to it, never a deal or an amount. The bank publishes on working days, so on a Monday the rate is usually Friday's. As each run converts at that day's rate, a figure can move a little with the rate alone.
- The rates used are listed in the output of the node **Figures**.
- A deal with a value and **no currency code** stops the run. So does a currency Frankfurter has no rate for, or a Frankfurter that does not answer. Nothing is sent then.
- The conversion is not Attio's: compare the first run's figures with your own report.

### Salespeople

For salespeople with Metrics of their own, fill in the node **Owners**: one line per person with `owner` (Attio's workspace member id) and the slug of that person's Metric for each figure, under the same names as the table above without "Metric" (`closedWon`, `closedLost`, `pipeline`, `commit`, `bestCase`, `worstCase`, `yearClosed`, `nextPipeline`, `nextCommit`, `nextBestCase`, `nextWorstCase`). A figure left out sends nothing for that person. A first run lists the ids that have deals in the output of **Figures**.

## Set up

1. In Attio, make an **API key** (Workspace settings, Developers) with the scopes **Read** for records (`record_permission:read`) and the object configuration (`object_configuration:read`), and nothing else.
2. The part in Ziffr: make a [Feed](../guides/feeds.md) (Settings, Feeds) and keep its way of updating on **State** (the default for a new Feed), make a Feed Key, and add the Feed under **Who submits** on each Metric. The Metrics must be **quarterly**, the **Closed this year** one **yearly**, with the **unit** of your home currency, and the Metric's in-period aggregation **Last**, so that a newer figure replaces an older one. Salespeople's Metrics the same.
3. In n8n, import `attio-forecast-feed.json` (**Workflows → Import from file**), or get it from Ziffr with your address in it (**Fill from n8n**).
4. **Settings** node: your Ziffr address, `homeCurrency`, your time zone, `closeDateAttribute` if you have one, and the slugs of the Metrics you want to fill. Check each Metric's address in Ziffr. Leave a figure's slug as it came to skip it.
5. **Stages** node: your stage titles, as above.
6. In n8n add a **Header Auth** credential named `Attio API Key` (name `Authorization`, value `Bearer ` and your key) and choose it in **Read stages**, **Read won deals**, **Read lost deals** and **Read open deals**, and add the one named `Ziffr Feed Key` on **Send to Ziffr**.
7. Press **Execute workflow** once to try it, then activate it. To run at another hour than 6 (UTC), change it in the node **Every day at 6**.

## Near-time updates

Besides the daily run, Attio can tell n8n when a record changes, so the figures follow a little after the change. **Import only: nothing is written to Attio, and Ziffr gets no new logic.** A change only starts the same full read as the daily run (all deals, added up, converted, sent). Nothing is ever added up from the events, which carry no values. A run sends the figures as they stand now and Ziffr (State) replaces the earlier ones, so a burst of runs does no harm. The daily run stays as the safety net.

How it works, in the nodes on the lower row:

1. **Attio update** (Webhook, POST) answers 200 at once, because Attio waits 5 seconds and otherwise tries again.
2. **Verify Attio event** checks the signature. Stops the run if the secret is not set or the signature is missing or wrong. It keeps only `record.created`, `record.updated`, `record.deleted` and `record.merged`.
3. **Read Deals object** and **Pick Deals events** look up the id of your Deals object once per run and ignore events about other objects (people, companies, ...).
4. If no run is waiting or running, **Wait for more changes** pauses for `updateDelaySeconds` and the workflow continues with **What is filled**, as every day. A change while a run waits or runs starts nothing new: a burst of changes becomes about one run per delay.

In **Settings**: `attioWebhookSecret` (the secret Attio gives you, below) and `updateDelaySeconds`: whole seconds from 10 to 300, 60 if left as shipped. Anything else stops the run with a plain message. (The upper limit keeps the wait shorter than the lock below.)

A run started by a change does exactly the work of the daily run: the same quarter, the same figures.

### Set up the webhook once

1. Make n8n reachable over **HTTPS from the internet** (Attio refuses other target URLs and cannot reach a laptop or an office network). In n8n, set a long random **Path** in the Webhook node **Attio update**, activate the workflow and copy its **production** URL (not the test URL).
2. In Attio make a second API key, used only for this step, with the scope `webhook:read-write`. The read-only key of the import needs no new scope: it already has `object_configuration:read`, which finds the Deals object. Revoke the second key afterwards.
3. Create the subscription (replace the token and the URL):

   ```sh
   curl https://api.attio.com/v2/webhooks \
     -H "Authorization: Bearer $ATTIO_WEBHOOK_SETUP_KEY" -H "Content-Type: application/json" \
     -d '{ "data": { "target_url": "https://YOUR-N8N/webhook/YOUR-PATH", "subscriptions": [
       { "event_type": "record.created", "filter": null },
       { "event_type": "record.updated", "filter": null },
       { "event_type": "record.deleted", "filter": null },
       { "event_type": "record.merged", "filter": null } ] } }'
   ```

4. The answer has a `secret`. Attio shows it only now: put it in the Settings node as `attioWebhookSecret` (not into this file or a shared document), then leave `updateDelaySeconds` or set it.
5. Change a deal in Attio and look at n8n's executions: after the delay a full run follows. An event of another object ends the run early on purpose.

### What was confirmed in Attio's documentation, and what not

Confirmed (docs.attio.com, 2026-12): the header `Attio-Signature` (also sent as `X-Attio-Signature`), HMAC-SHA256 with the webhook secret, written in hexadecimal, over the request body; any 2xx is success, anything else is tried again up to 10 times over about 3 days; the timeout is 5 seconds; 25 requests a second per target URL; `POST /v2/webhooks` with `data.target_url` (HTTPS) and `data.subscriptions[]` of `event_type` and `filter`, the scope `webhook:read-write`, the `secret` in the answer, and the event types `record.created`, `record.updated`, `record.deleted` and `record.merged`; `GET /v2/objects/{object}` answering `data.id.object_id`, with `object_configuration:read`. **Not confirmed:** that "the request body" is the raw bytes (the check signs the raw bytes, which is what the documentation's example does with the body); the payload of the record events (taken as `events[].id.object_id`, as in the task description: the documentation page read describes `activity.created` only, so a delivery that is shaped otherwise is dropped, quietly); and whether a filter can limit the subscription to Deals (the documentation shows no filter field for record events), so the workflow ignores other objects itself. How n8n behaves was not run.

n8n must give the Code node the raw body. The Webhook node has the option **Raw Body** switched on (set in this template): the body is then also available as binary data `data`, which **Verify Attio event** signs. If you change the node, keep it. A self-hosted n8n needs `NODE_FUNCTION_ALLOW_BUILTIN=crypto` for the signature check.

### The lock, and where it stops working

The "one run at a time" lock is a time stamp in the workflow's static data, which n8n keeps for an active workflow only (not for a test run). It is freed when a run ends, and it **expires after 10 minutes**, so a run that died cannot block the next for ever. It is simple, not strict: with several n8n workers (queue mode), or two deliveries in the very same moment, or a static data that n8n has not yet saved while the first run waits, two runs may start. That is harmless, because each run reads everything and Ziffr (State) keeps the newest figures. A change that comes while a run is already reading may be missed until the next run.

## What could be confirmed, and what not

Confirmed in Attio's documentation: the query endpoint (`POST /v2/objects/deals/records/query`, `limit` 500, `offset`), the stage statuses endpoint, that status values carry `active_from`, the currency value (`currency_value`, `currency_code`), the owner as an actor reference, and the scopes. **Not confirmed** by running it: that your workspace's deals have the attributes `stage`, `value` and `owner` under those slugs (they are the standard ones), the filter by stage title with an emoji, how a date attribute of yours is written, Frankfurter's answer (the template reads version 1, which its documentation calls deprecated but available), and how n8n pages the query.

## Limits

- Attio has no sum: the template reads the deals and adds up itself. Up to **50,000** deals of each of the three reads (100 pages of 500); with more, the run fails and sends nothing. Won and lost deals are read by stage, not by date, so every won and every lost deal ever is read: a workspace with more than 50,000 of them needs the template changed.
- While the pages are read a deal may move from one page to another and be missed; Attio's query is not sorted here.
- The figures are the state of the deals **at the moment of the run**. Attio keeps no history the template could ask for, so a figure is never worked out for a day in the past; the history is the one the Feed builds from run to run. A deal moved to another quarter, or deleted, simply changes the next figure; the figures of past quarters are those of the last run before the quarter ended.
- Next quarter's figures are filed under the current quarter (Ziffr takes no future period) and need a close date attribute. A deal closing in the quarter after next is in no figure.
- A quarter that began after the last run has no figure until a run happens; the daily run takes care of that.
- The webhook: Attio delivers at most 25 requests a second to one URL, waits 5 seconds for the answer (the Webhook node answers at once) and tries a non-2xx answer again up to 10 times over about 3 days. A burst of changes is collapsed into about one run per `updateDelaySeconds`.
- Attio answers 429 above 100 reads a second; each read is tried again up to 4 times, 5 seconds apart.
- The key can read every deal of the workspace. It stays in n8n; revoke it in Attio if it leaks. Attio's whole deals reach your n8n: see [what n8n keeps](crm-forecast-feeds.md#what-n8n-keeps).
