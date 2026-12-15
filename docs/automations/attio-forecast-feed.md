# Attio sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that adds up your Attio deals every Monday, and again a minute or so after a deal changes in Attio, and sends the week's **Closed this quarter** and **Pipeline value**, and if you like **Commit** and **Best case**, to Ziffr through a [Feed](../guides/feeds.md). It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Read [what the CRM forecast templates have in common](crm-forecast-feeds.md) for the figures, the week, reruns and salespeople.

**Tried against a real n8n and Attio:** not yet — owner to try, the weekly run and the webhook path both. The requests and the webhook check are written after Attio's REST API documentation (2026-12), and the workflow's code is tested against made-up answers. Nothing here was run against Attio, against n8n's Webhook node or against the exchange rate service.

| File | Direction | What it does |
|---|---|---|
| [`attio-forecast-feed.json`](attio-forecast-feed.json) | Attio to Ziffr | Every Monday at 12 (UTC), and after a change to a deal (see [Near-time updates](#near-time-updates)): asks Ziffr which weeks are filled, reads your Attio deal stages and stops if a stage you named does not exist, reads the won and open deals (read only, every page), converts other currencies, adds everything up per team and owner, sends the figures to the Feed endpoint, and fails the run if Ziffr refuses one. |

It uses plain **HTTP Request** nodes against Attio's REST API, not the community node.

## What you set

Attio's stages are free text and Attio has no forecast category, so the template cannot know what a stage means. You say so in the node **Stages** at the top, with the titles written exactly as Attio shows them:

| List | Meaning | As shipped |
|---|---|---|
| `won` | Stages that mean a deal is won. | `Won 🎉` |
| `open` | Stages of a deal that can still close. | `Lead`, `In Progress` |
| `commit` | Open stages whose deals you call Commit. Empty sends no commit figure. | empty |
| `bestCase` | Open stages you add for Best case, besides those in `commit`. Empty sends nothing for it. | empty |

Before any deal is read the run asks Attio for the stages of the Deals object and **stops, listing what it found,** if a title is not one of them, if a title is in both `won` and `open`, if `commit` or `bestCase` names a stage that is not open, or if you named a Metric for commit or best case and left its stages empty.

| What | How |
|---|---|
| Won | Deals in a `won` stage whose close date (see below) lies from the quarter's first day to the week's end. |
| Open | Deals in an `open` stage whose close date lies in the quarter. |
| Amount | The deal's `value` attribute. |
| Owner | The deal's `owner`, Attio's workspace member id (a UUID). |
| Commit | Closed this quarter plus the open deals in the `commit` stages. |
| Best case | Closed this quarter plus the open deals in the `commit` and `bestCase` stages. |

### The close date

Attio Deals have no standard close date attribute that this template could rely on. In the node **Settings**, `closeDateAttribute` is the slug of a date attribute of your deals (for example `close_date`), or empty:

- **Set:** a won deal counts by that date (its own, if it has none by the time its stage was set), and an open deal counts in the pipeline only if that date is in the quarter. An open deal without a date is not in the pipeline; the run's output says how many.
- **Empty:** a won deal counts by when its stage became won (the `active_from` of the stage value, which Attio's documentation lists for status values), and **every open deal is in the pipeline, whatever its quarter.** The output says so.
- A won deal with neither a date nor a stage time stops the run with a message.

Dates with a time of day are counted in your `timeZone`; a date without one is a calendar day.

### Other currencies

The **Settings** node holds `homeCurrency`, the currency of your Metrics. Everything is added up and converted **in the workflow**; Ziffr is sent the final figures only and does no conversion.

- A deal in another currency is converted with the rate of the **day of the run** from the European Central Bank, through the free, key-less [Frankfurter](https://frankfurter.dev) service (`https://api.frankfurter.dev/v1/latest?base=<home>&symbols=<the others>`). Only currency codes are sent to it, never a deal or an amount. The bank publishes on working days, so on a Monday the rate is usually Friday's.
- The rates used are listed in the output of the node **Figures**.
- A deal with a value and **no currency code** stops the run. So does a currency Frankfurter has no rate for, or a Frankfurter that does not answer. Nothing is sent then.
- The conversion is not Attio's: compare the first run's figures with your own report.

## Set up

1. In Attio, make an **API key** (Workspace settings, Developers) with the scopes **Read** for records (`record_permission:read`) and the object configuration (`object_configuration:read`), and nothing else.
2. Do [the part in Ziffr](crm-forecast-feeds.md#set-up-the-part-in-ziffr).
3. In n8n, import `attio-forecast-feed.json` (**Workflows → Import from file**), or get it from Ziffr with your address in it (**Fill from n8n**).
4. **Settings** node: your Ziffr address, `homeCurrency`, your time zone, `closeDateAttribute` if you have one, and the slugs of the Metrics. After setting up the Pack they are usually `closed-this-quarter`, `pipeline-value`, `commit` and `best-case`; check each Metric's address. Leave commit and best case as they are to skip them.
5. **Stages** node: your stage titles, as above.
6. In n8n add a **Header Auth** credential named `Attio API Key` (name `Authorization`, value `Bearer ` and your key) and choose it in **Read stages**, **Read won deals** and **Read open deals**.
7. For salespeople with their own Metrics, fill in the **Owners** node. The id is Attio's workspace member id. A first run lists the ids that have deals in the output of **Figures**; Attio's workspace members list says who each one is.

## Near-time updates

Besides the weekly run, Attio can tell n8n when a record changes, so the figures follow a little after the change. **Import only: nothing is written to Attio, and Ziffr gets no new logic.** A change only starts the same full read as the weekly run (all deals, added up, converted, sent). Nothing is ever added up from the events, which carry no values. A rerun for the same week replaces its figures, as described in [what the CRM forecast templates have in common](crm-forecast-feeds.md). The weekly run stays as the safety net.

How it works, in the nodes on the lower row:

1. **Attio update** (Webhook, POST) answers 200 at once, because Attio waits 5 seconds and otherwise tries again.
2. **Verify Attio event** checks the signature. Stops the run if the secret is not set or the signature is missing or wrong. It keeps only `record.created`, `record.updated`, `record.deleted` and `record.merged`.
3. **Read Deals object** and **Pick Deals events** look up the id of your Deals object once per run and ignore events about other objects (people, companies, ...).
4. If no run is waiting or running, **Wait for more changes** pauses for `updateDelaySeconds` and the workflow continues with **What is filled**, as every Monday. A change while a run waits or runs starts nothing new: a burst of changes becomes about one run per delay.

In **Settings**: `attioWebhookSecret` (the secret Attio gives you, below) and `updateDelaySeconds`: whole seconds from 10 to 300, 60 if left as shipped. Anything else stops the run with a plain message. (The upper limit keeps the wait shorter than the lock below.)

**What a near-time run sends.** It uses the weekly run's week: the week that has just ended. So during the week it sends a fresh **Closed this quarter** for that week (a deal won late is added), and, like Monday's run, the pipeline, commit and best case only on a Monday or Tuesday. It does not file the running week. Nothing changed in that rule.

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

The "one run at a time" lock is a time stamp in the workflow's static data, which n8n keeps for an active workflow only (not for a test run). It is freed when a run ends, and it **expires after 10 minutes**, so a run that died cannot block the next for ever. It is simple, not strict: with several n8n workers (queue mode), or two deliveries in the very same moment, or a static data that n8n has not yet saved while the first run waits, two runs may start. That is harmless, because each run reads everything and a rerun replaces the same figures. A change that comes while a run is already reading may be missed until the next run or Monday.

## What could be confirmed, and what not

Confirmed in Attio's documentation: the query endpoint (`POST /v2/objects/deals/records/query`, `limit` 500, `offset`), the stage statuses endpoint, that status values carry `active_from`, the currency value (`currency_value`, `currency_code`), the owner as an actor reference, and the scopes. **Not confirmed** by running it: that your workspace's deals have the attributes `stage`, `value` and `owner` under those slugs (they are the standard ones), the filter by stage title with an emoji, how a date attribute of yours is written, Frankfurter's answer (the template reads version 1, which its documentation calls deprecated but available), and how n8n pages the query.

## Limits

- Attio has no sum: the template reads the deals and adds up itself. Up to **50,000** deals of each of the two reads (100 pages of 500); with more, the run fails and sends nothing. Won deals are read by stage, not by date, so every won deal ever is read: a workspace with more than 50,000 of them needs the template changed.
- While the pages are read a deal may move from one page to another and be missed; Attio's query is not sorted here.
- The webhook: Attio delivers at most 25 requests a second to one URL, waits 5 seconds for the answer (the Webhook node answers at once) and tries a non-2xx answer again up to 10 times over about 3 days. A burst of changes is collapsed into about one run per `updateDelaySeconds`.
- Attio answers 429 above 100 reads a second; each read is tried again up to 4 times, 5 seconds apart.
- The key can read every deal of the workspace. It stays in n8n; revoke it in Attio if it leaks. Attio's whole deals reach your n8n: see [what n8n keeps](crm-forecast-feeds.md#what-n8n-keeps).
