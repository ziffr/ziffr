# Attio sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that adds up your Attio deals every Monday and sends the week's **Closed this quarter** and **Pipeline value**, and if you like **Commit** and **Best case**, to Ziffr through a [Feed](../guides/feeds.md). It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Read [what the CRM forecast templates have in common](crm-forecast-feeds.md) for the figures, the week, reruns and salespeople.

**Tried against a real n8n and Attio:** not yet — owner to try. The requests are written after Attio's REST API documentation (2026-12), and the workflow's code is tested against made-up answers. Nothing here was run against Attio or against the exchange rate service.

| File | Direction | What it does |
|---|---|---|
| [`attio-forecast-feed.json`](attio-forecast-feed.json) | Attio to Ziffr | Every Monday at 12 (UTC): asks Ziffr which weeks are filled, reads your Attio deal stages and stops if a stage you named does not exist, reads the won and open deals (read only, every page), converts other currencies, adds everything up per team and owner, sends the figures to the Feed endpoint, and fails the run if Ziffr refuses one. |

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

## What could be confirmed, and what not

Confirmed in Attio's documentation: the query endpoint (`POST /v2/objects/deals/records/query`, `limit` 500, `offset`), the stage statuses endpoint, that status values carry `active_from`, the currency value (`currency_value`, `currency_code`), the owner as an actor reference, and the scopes. **Not confirmed** by running it: that your workspace's deals have the attributes `stage`, `value` and `owner` under those slugs (they are the standard ones), the filter by stage title with an emoji, how a date attribute of yours is written, Frankfurter's answer (the template reads version 1, which its documentation calls deprecated but available), and how n8n pages the query.

## Limits

- Attio has no sum: the template reads the deals and adds up itself. Up to **50,000** deals of each of the two reads (100 pages of 500); with more, the run fails and sends nothing. Won deals are read by stage, not by date, so every won deal ever is read: a workspace with more than 50,000 of them needs the template changed.
- While the pages are read a deal may move from one page to another and be missed; Attio's query is not sorted here.
- Attio answers 429 above 100 reads a second; each read is tried again up to 4 times, 5 seconds apart.
- The key can read every deal of the workspace. It stays in n8n; revoke it in Attio if it leaks. Attio's whole deals reach your n8n: see [what n8n keeps](crm-forecast-feeds.md#what-n8n-keeps).
