# Attio sales forecast to Ziffr (Automation Template for a Feed)

With this n8n workflow, pipeline, commit, worst and best case, won and lost deals arrive in Ziffr from Attio without anyone typing them. It sends the figures **as they stand now** for the running quarter **every day, and again a minute or so after a deal changes**, so each Metric's history shows the quarter developing.

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. It sends to a [Feed](../guides/feeds.md) set to **State**. The other CRM templates ([what they have in common](crm-forecast-feeds.md)) work by period; this one does not.

<!-- tried:start n8n/attio-forecast (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

An earlier version was tried on 2026-12-28 against an Attio developer or test account, through n8n into a test Ziffr (next.ziffr.net). This version has not been. The whole flow ran: it read from the source and sent to Ziffr.

<!-- tried:end -->

**How far it was checked:** The requests and the webhook check are written after Attio's REST API documentation (2026-12), and the workflow's code is tested against made-up answers. Nothing here was run against Attio, against n8n's Webhook node, against the exchange rate service or against a Ziffr Feed set to State.

## Set up

Make the Feed with **New Feed** at [app.ziffr.net/connectors/coming-in/feeds](https://app.ziffr.net/connectors/coming-in/feeds) (you need to be a Workspace Owner or Admin). The template stops if the Feed is not set to **State**.

<!-- steps:start n8n/attio-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Attio make an **API key** (Workspace settings, Developers) with the scopes **Read** for records (`record_permission:read`) and the object configuration (`object_configuration:read`), and nothing else.
2. In Ziffr the Feed must stay on **State** (the default for a new Feed): Ziffr then keeps the newest figures.
3. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
4. Make sure the Metrics are **quarterly** (the two of the year yearly), with the unit of your home currency and the in-period aggregation **Last**.
5. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `attio-forecast-feed.json`.
6. Open the **Settings** node: `homeCurrency`, your time zone, `closeDateAttribute` if you have one, and the attributes of your deals that hold the commit flag and the worst and best case.
7. Open the **Stages** node and write your won, lost and open stage titles exactly as Attio shows them, emoji included.
8. In n8n add a credential of the type **Header Auth** named `Attio API Key`: name `Authorization`, value the word `Bearer`, a space and your Attio key. Choose it in **Read stages**, **Read won deals**, **Read lost deals** and **Read open deals**.
9. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
10. In Ziffr give each Metric its **figure text** on the Feed (the optional **Figure** next to the Metric): which number of your CRM it takes, such as `closedWon` or `pipeline`. The guide lists them. The file holds no list of Metrics, so a Metric added later needs no new download.
11. Press **Execute workflow** once, compare the figures with Attio, then activate the workflow. It runs every day at 6 (UTC). For updates a minute after a deal changes, set up the webhook as the guide describes.
12. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare the pipeline and closed figures in Ziffr with Attio's own report. A difference usually means a different time zone, currency or the stages you named.
- If the run stops with a list of stages, a stage title in **Stages** is not one Attio has: copy the titles from that list.
- A deal with a value but no currency code stops the run, and so does a currency the exchange rate service has no rate for. Nothing is sent then.

<!-- steps:end -->

**Three things the steps do not say:**

- If your deals have no close date attribute, clear the `closeDateAttribute` line in **Settings**. Left as it came, the run stops.
- The **Figure** field on the Feed takes only `pipeline`, `commit`, `worst` and `best` (also with `:owner=<member id>`, all in lowercase). `closed` is not an Attio figure, and names with capital letters, such as `closedWon`, are refused there. Give those Metrics to the template by their slug in the node **Settings** or **Owners**. The slug is the **Name in Feeds and the API** on the Metric's **Settings** tab.
- Any figure's Metric can be named by its slug in **Settings** or **Owners**, also the four above.

Example: Northwind gives the quarterly Metric "Pipeline value, North" the figure `pipeline:owner=<Sam's Attio member id>` and enters the slug of its quarterly Metric for won deals as `closedWonMetric` in **Settings**. On 15 December the Metrics hold the figures for the quarter that began on 1 October, and they move as deals change.

## The figures

Each figure is a **Metric of its own**, and each is optional. All are **quarterly** Metrics except the two of the year, which are **yearly**; their unit is your home currency. Besides the counts and sales cycles [below](#number-of-deals-and-sales-cycle), there are thirteen: **this quarter seven** (pipeline, commit, worst, best, won, won from commit, lost), **next quarter four** (pipeline, commit, worst, best) and **the year two** (won, lost).

The numbers come from attributes of your own deals, which you name in **Settings** (see [What you set](#what-you-set)): **V** is the deal's value (the standard `value`), **W** its worst-case value, **B** its best-case value, and **C** its commit flag. The figures are sums over the **open** deals whose close date is in the quarter (for the next-quarter Metrics: in the next quarter).

| Setting | Figure | What it adds up |
|---|---|---|
| `pipelineMetric` | Pipeline | **V** of all open deals closing this quarter, committed ones included. |
| `commitMetric` | Commit | **V** of the open deals closing this quarter whose **C** is on. A plain sum: it does **not** include closed won. |
| `worstMetric` | Worst | **W** of **all** open deals closing this quarter, committed ones included. |
| `bestMetric` | Best | **B** of **all** open deals closing this quarter, committed ones included. |
| `closedWonMetric` | Closed won | **V** of deals in a `won` stage whose close date is in the quarter, up to now. Also sent for **every earlier quarter of the Fiscal Year**, filed under that quarter's first day (deals whose close date is inside that quarter). |
| `closedWonCommitMetric` | Won from commit | **V** of the deals won in the quarter whose **C** is on. |
| `closedLostMetric` | Closed lost | **V** of deals in a `lost` stage whose close date is in the quarter, up to now. Also sent for **every earlier quarter of the Fiscal Year**, same rule as Closed won. |
| `nextPipelineMetric`, `nextCommitMetric`, `nextWorstMetric`, `nextBestMetric` | Next quarter | The same four, for open deals whose close date is in the **next** quarter. There is no closed part: nothing can be closed in a quarter that has not begun. |
| `yearWonMetric`, `yearLostMetric` | Won this year, lost this year | Deals in a `won` / `lost` stage from the Fiscal Year's first day up to now, same close date rule. **Yearly** Metrics. |

**Won and Lost in every quarter.** Each run sends Closed won and Closed lost (and the other figures that start with `closed`) for the quarter running and for each earlier quarter of the current Fiscal Year (at most four), so the Metrics have a value for every quarter of the year, not only the current one. Today 2026-12-15 with a Fiscal Year from January: 2026-01-01, 2026-04-01, 2026-07-01 (whole quarters) and 2026-10-01 (up to now). The quarter's figure is rebuilt from Attio on every run, so a deal changed later corrects it. It uses the deals already read for the two figures of the year, so there is no extra request. A quarter with no won or lost deal sends 0 when Attio showed deals at all; when it showed none, nothing is sent (not 0), as for the quarter running. What Ziffr does with an earlier quarter: an identical figure changes nothing, a changed one replaces the earlier one, and a quarter that is **locked** in Ziffr is not changed but offered as a proposed correction (the last node counts these as `proposedAsCorrection`; it is not a failure). A quarter of an earlier Fiscal Year is not touched; the Closed won and Closed lost of those come from earlier runs. The check "Ziffr says the current period is..." applies to the quarter running only.

**Size of a call.** One run sends at most 500 values (the Feed limit; the Shape values node skips the rest and says so) and the template reads at most 100 Metrics of the Feed. Every figure that starts with `closed` also sends up to three values for the earlier quarters (a Fiscal Year has four). So a line of Owners with all thirteen amount figures sends at most 22 values, and about 20 such lines fit in a call; with the counts and sales cycles too, fewer fit. The earlier quarters come last, so a call that is too large loses history, not the quarter running; use a second Feed for more salespeople.

**How the figures relate.** Commit is a subset of Pipeline: the committed deals only. Worst and Best are the low and high end of the same open deals as Pipeline, committed ones included, so the commit flag does not change them. Worst <= Pipeline holds when each deal's worst-case value is at most its value, and Best >= Pipeline when each deal's best-case value is at least its value, but Ziffr does not enforce it and the workflow does not check it: a worst-case value above V, or a best-case value below V, is used as it is and the output of the node **Figures** says how many deals have one, so you can look at them.

**Low case, high case and commit view are not worked out here.** They are sums of Metrics, so make them in Ziffr as **Derived Metrics**:

- Low case = Closed won + Worst
- High case = Closed won + Best
- Commit view = Closed won + Commit

**A deal with an empty worst-case or best-case value uses its own value V for that figure.** Worst case for a deal with no worst number is V, and best case for a deal with no best number is V, converted to the home currency like every amount. Why: a deal with no range is read as "no spread", so it counts the same in the low case, the high case and the pipeline, instead of dropping out of the worst and best figures. A worst or best that is filled in, even **0**, is used as it is: 0 is a number, only an empty value falls back. The output of **Figures** still says, per figure and per period, how many deals fell back ("Worst case: 3 of 12 deal(s) closing this quarter had no worst_value and counted its value"). This applies to this quarter and next quarter, for the team and per salesperson; closed won, closed lost and the year figures are not affected. A deal with no value V counts 0 and is counted in the output.

"Up to now" is the moment of the run. A deal that nothing adds up to still sends **0** when Attio showed deals; when Attio showed **no deal at all** (for the team, or for a salesperson of **Owners**) nothing is sent, because that is more often a missing right or a wrong id than a real nothing.

## Number of deals and sales cycle

Besides the amounts, sixteen more Metrics are optional, each with its own slug in **Settings**: the **number of deals** behind pipeline, commit, won and lost (this quarter, next quarter, this year) and the **sales cycle** of closed deals, as an **average** and a **median** in days, for won and for lost deals, for every quarter of the Fiscal Year and for the year. The sales cycle of a deal is its close date minus the day it was made (`createdDateAttribute`, else the time Attio created the record), in whole days. A closed deal with no usable day, or one that closes before it was made, is counted in the numbers of deals and in the amounts, and left out of the days; the run says how many. A period with no closed deal sends no sales cycle (not 0).

## Period

- The quarter is a **Fiscal Year quarter**: counted from the month your Workspace's year starts in, which Ziffr tells the workflow, in the `timeZone` of the Settings node. Every figure but the two of the year is filed under the **first day of the current quarter**; **Won this year** and **Lost this year** are filed under the **first day of the current Fiscal Year**.
- **Every run sends the figures as they stand now.** The Feed is set to **State**, so Ziffr keeps the newest set and replaces the earlier one; an identical set changes nothing (no history entry, no Approval, no Workflow run). So a rerun, the daily run and a run after a change are all harmless, and the Metric's history shows the quarter developing. When a new quarter begins, the first run files its figures under the new first day; the old quarter keeps what the last run of its last day sent.
- **Next quarter's figures are separate Metrics, filed under the current quarter.** Ziffr takes no period that has not begun, so "pipeline of next quarter" cannot be filed under next quarter. Read such a Metric as "what the deals closing next quarter add up to, as seen during this quarter". When the next quarter begins, those deals are in the ordinary pipeline Metric, and the next-quarter Metrics start over with the quarter after.
- Next quarter needs a **close date attribute** (`closeDateAttribute`): without one, next quarter's deals cannot be told from this quarter's. The next-quarter figures are then **not sent** and the run says why.
- The run checks, before sending anything, that every Metric named is quarterly (the year's two yearly), that the Feed is set to State, and that Ziffr counts the same quarter as the workflow (Ziffr counts days in its server's time, normally UTC; right after midnight at a quarter's start the two can differ and the run stops with a message; the next run is fine).

## Which Metric is which figure

Besides the slugs in **Settings**, a Metric of the Feed can say what it is: in Ziffr, you can give the Metric its **figure** (only `pipeline`, `commit`, `worst` and `best` can be typed there, see [Set up](#set-up)). The names the workflow knows are (`pipeline`, `commit`, `worst`, `best`, `closedWon`, `closedLost`, `yearWon`, `yearLost`, `nextPipeline`, `nextCommit`, `nextWorst`, `nextBest`, and the numbers of deals and sales cycle ones), or a name narrowed to one salesperson, such as `pipeline:owner=<Attio member id>`. The workflow reads the Feed's Metrics, every page, and fills each Metric by its figure, so a Metric you add later needs no change in n8n. Names are matched exactly, an owner id only compared (never put into a request); a figure the template does not know, or any other key, is skipped and said in the output of **Figures**. Settings and **Owners** still work and win: a Metric they name is not taken twice, and a second Metric for a figure they already fill is skipped. Whoever may edit a Metric in Ziffr can set its figure, so a wrong one never stops the run for everybody: a Metric of the Feed whose period does not fit the figure, whose figure is malformed or shared with another Metric, or whose figure needs an attribute or a lost stage that is not set, is left out and the output of the node **Period** or **Figures** says why. (A Metric you name in Settings or Owners that does not fit still stops the run.) No figure is ever sent as 0 for something that is not set up. Check my setup on the Feed shows which Metrics carry a figure this template reads.

**Schedule.** Download the file from Ziffr (**Fill from n8n**) and it follows the Feed's schedule, with your address and a credential slot named `Ziffr Feed Key: <Feed name>` and a "Start here" note in it. The file you import by hand runs every day at 6. Either way the webhook run and the daily run send the figures as they stand now; this is State, so a figure filed late needs no "Approximate" note: each run replaces the earlier one.

## What you set

Attio's stages are free text and Attio has no forecast category, so the template cannot know what a stage means, and it does not guess. Two places say it.

**The node Stages** says which stages mean won, lost and open, with the titles written exactly as Attio shows them:

| List | Meaning | As shipped |
|---|---|---|
| `won` | Stages that mean a deal is won. | `Won 🎉` |
| `lost` | Stages that mean a deal is lost. | `Lost` |
| `open` | Stages of a deal that can still close. This is how "open" is decided. | `Lead`, `In Progress` |

The titles must match exactly, emoji included. Copy them from the message of the run: when a title is wrong it lists the stages Attio has, printed exactly. For a default Attio the four lists are: open: `Lead`, `In Progress`; won: `Won 🎉`; lost: `Lost`.

Before any deal is read the run asks Attio for the stages of the Deals object and **stops, listing what it found,** if a title is not one of them, if a title is in two of `won`, `lost` and `open`, or if you named a Metric for lost deals and left `lost` empty. (Commit, worst and best case are no longer set by stage.)

**The node Settings** names the attributes of your deals that hold the numbers. Their slugs are yours, so they have **no real default**: as shipped each is a placeholder, which counts as "not set".

| Setting | What it is | Not set means |
|---|---|---|
| `valueAttribute` | The deal's value V, a currency attribute. | The standard `value`. |
| `worstAttribute` | W, the worst-case value, for example `worst`: a number or a currency attribute. A currency attribute carries its own `currency_code`; worst and best are read in the currency of the deal's own value if they are plain numbers. | No worst-case figure can be sent: naming a worst Metric then stops the run with a message. |
| `bestAttribute` | B, the best-case value, for example `best`: a number or a currency attribute, read the same way. | The same for best. |
| `commitAttribute` | C, the commit flag, for example `commit_3`. | Commit needs it: naming a commit Metric without it stops the run. Worst and best do not use it. Pipeline needs no flag. |
| `createdDateAttribute` | The day a deal was made, a date attribute, for example `created_on`. Used for the sales cycle only. | Empty, or a deal without a value in it: the time Attio created the record. Name one for deals imported from another system, which Attio dates with the import. |
| `commitTrueValues` | The words that mean yes for a commit flag that is a select, status or text: a comma-separated line (`Yes,True`) or a list (`["Yes","True"]`), not case-sensitive. | `Yes,True`. |

**Shapes of the commit flag that are read:** a **checkbox** (checked is committed; Attio sends no value for an unchecked box, and that is read as not committed); a **select** or a **status**, committed when the title of the chosen option is one of `commitTrueValues`; and a **text** attribute whose text is one of them. A deal with no flag set is **not committed**. Any other attribute type (a number, a currency, a date) stops the run with a message naming `commitAttribute`; the flag is never guessed.

Amount is the deal's value attribute; owner is the deal's `owner`, Attio's workspace member id (a UUID). All of V, W and B are converted like any amount, each with its **own** currency (see [Other currencies](#other-currencies)).

### The close date

Attio Deals have no standard close date attribute that this template could rely on. In the node **Settings**, `closeDateAttribute` is the slug of a date attribute of your deals (for example `close_date`), or empty (clear the line: the placeholder text it is shipped with stops the run):

- **Set:** a won or lost deal counts by that date (its own, if it has none by the time its stage was set), and an open deal counts in the four figures of the quarter or of next quarter by that date. An open deal without a date is in neither; the run's output says how many.
- **Empty:** a won or lost deal counts by when its stage was set (the `active_from` of the stage value, which Attio's documentation lists for status values), and **every open deal is in this quarter's figures, whatever its date.** No next-quarter figure can be sent. The output says so.
- A won or lost deal with neither a date nor a stage time stops the run with a message.
- A won deal whose close date is still to come is not closed yet and is not counted until that day.

Dates with a time of day are counted in your `timeZone`; a date without one is a calendar day.

### Other currencies

The **Settings** node holds `homeCurrency`, the currency of your Metrics. Everything is added up and converted **in the workflow**; Ziffr is sent the final figures only and does no conversion.

- A deal in another currency is converted with the rate of the **day of the run** from the European Central Bank, through the free, key-less [Frankfurter](https://frankfurter.dev) service (`https://api.frankfurter.dev/v1/latest?base=<home>&symbols=<the others>`). Only currency codes are sent to it, never a deal or an amount. The bank publishes on working days, so on a Monday the rate is usually Friday's. As each run converts at that day's rate, a figure can move a little with the rate alone.
- The rates used are listed in the output of the node **Figures**.
- V, W and B are each converted with their own `currency_code`, so a worst case in dollars on a deal worth euros is fine. A deal with a value, worst case or best case and **no currency code** stops the run. So does a currency Frankfurter has no rate for, or a Frankfurter that does not answer. Nothing is sent then.
- The conversion is not Attio's: compare the first run's figures with your own report.

### Salespeople

For salespeople with Metrics of their own, fill in the node **Owners**: one line per person with `owner` (Attio's workspace member id) and the slug of that person's Metric for each figure, under the same names as the table above without "Metric" (`closedWon`, `closedLost`, `pipeline`, `commit`, `worst`, `best`, `yearWon`, `yearLost`, `nextPipeline`, `nextCommit`, `nextWorst`, `nextBest`). A figure left out sends nothing for that person. Each line adds up that owner's deals with the same definitions; a name that is not in this list stops the run. The notes about deals without a worst or best case are for the team's figures only. A first run lists the ids that have deals in the output of **Figures**.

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

n8n must give the Code node the raw body. The Webhook node has the option **Raw Body** switched on (set in this template): the body is then also available as binary data `data`, which **Verify Attio event** signs. If you change the node, keep it. The signature check needs nothing on the server: the HMAC is written out in the node, so a self-hosted n8n needs no setting such as `NODE_FUNCTION_ALLOW_BUILTIN`.

### The lock, and where it stops working

The "one run at a time" lock is a time stamp in the workflow's static data, which n8n keeps for an active workflow only (not for a test run). It is freed when a run ends, and it **expires after 10 minutes**, so a run that died cannot block the next for ever. It is simple, not strict: with several n8n workers (queue mode), or two deliveries in the very same moment, or a static data that n8n has not yet saved while the first run waits, two runs may start. That is harmless, because each run reads everything and Ziffr (State) keeps the newest figures. A change that comes while a run is already reading may be missed until the next run.

## What could be confirmed, and what not

Confirmed in Attio's documentation: the query endpoint (`POST /v2/objects/deals/records/query`, `limit` 500, `offset`), the stage statuses endpoint, that status values carry `active_from`, the currency value (`currency_value`, `currency_code`), the owner as an actor reference, and the scopes. **Not confirmed** by running it: that your workspace's deals have the attributes `stage`, `value` and `owner` under those slugs (they are the standard ones), how your commit, worst-case and best-case attributes are shaped in the API (a checkbox's `value`, a select's `option.title` and a status's `status.title` are taken from Attio's documentation of attribute values, not run), the filter by stage title with an emoji, how a date attribute of yours is written, Frankfurter's answer (the template reads version 1, which its documentation calls deprecated but available), and how n8n pages the query.

## The file

| File | Direction | What it does |
|---|---|---|
| [`attio-forecast-feed.json`](attio-forecast-feed.json) | Attio to Ziffr | Every day at 6 (UTC; change the hour in the trigger node), and after a change to a deal (see [Near-time updates](#near-time-updates)): checks that the Feed is set to State and the Metrics are quarterly, reads your Attio deal stages and stops if a stage you named does not exist or an attribute a figure needs is not named, reads the won, lost and open deals (read only, every page), converts other currencies, adds everything up per team and owner, sends the figures to the Feed endpoint, and fails the run if Ziffr refuses one. |

## Limits

- Attio has no sum: the template reads the deals and adds up itself. Up to **50,000** deals of each of the three reads (100 pages of 500); with more, the run fails and sends nothing. Won and lost deals are read by stage, not by date, so every won and every lost deal ever is read: a workspace with more than 50,000 of them needs the template changed.
- While the pages are read a deal may move from one page to another and be missed; Attio's query is not sorted here.
- The figures are the state of the deals **at the moment of the run**. Attio keeps no history the template could ask for, so a figure is never worked out for a day in the past; the history is the one the Feed builds from run to run. A deal moved to another quarter, or deleted, simply changes the next figure; the figures of past quarters are those of the last run before the quarter ended.
- Next quarter's figures are filed under the current quarter (Ziffr takes no future period) and need a close date attribute. Closed won and lost, and the two of the year, are by stage, not by commit flag. A deal closing in the quarter after next is in no figure.
- A quarter that began after the last run has no figure until a run happens; the daily run takes care of that.
- The webhook: Attio delivers at most 25 requests a second to one URL, waits 5 seconds for the answer (the Webhook node answers at once) and tries a non-2xx answer again up to 10 times over about 3 days. A burst of changes is collapsed into about one run per `updateDelaySeconds`.
- Attio answers 429 above 100 reads a second; each read is tried again up to 4 times, 5 seconds apart.
- The key can read every deal of the workspace. It stays in n8n; revoke it in Attio if it leaks. Attio's whole deals reach your n8n: see [what n8n keeps](crm-forecast-feeds.md#what-n8n-keeps).

## Related

- [What the CRM forecast templates have in common](crm-forecast-feeds.md)
- [Feeds](../guides/feeds.md)
