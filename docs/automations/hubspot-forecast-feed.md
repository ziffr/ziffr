# HubSpot sales forecast to Ziffr (Automation Template for a Feed)

With this n8n workflow, won deals, the open pipeline and, if you like, commit and best case arrive in Ziffr from HubSpot without anyone typing them. It runs on your [Feed](../guides/feeds.md)'s schedule (every day unless you change it) and fills the **last ended period** of each Metric: a day, week, month, quarter or year.

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Reruns, salespeople and late figures work as in [the CRM forecast templates](crm-forecast-feeds.md).

<!-- tried:start n8n/hubspot-forecast (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

An earlier version was tried on 2026-12-28 against a HubSpot developer or test account, through n8n into a test Ziffr (next.ziffr.net). This version has not been. The whole flow ran: it read from the source and sent to Ziffr.

<!-- tried:end -->

**How far it was checked:** the requests follow HubSpot's API documentation (2026-09), and the workflow's code is tested against made-up answers.

## Set up

Before the steps, [create the Feed in Ziffr](crm-forecast-feeds.md#set-up-the-part-in-ziffr) at [app.ziffr.net/connectors/coming-in/feeds](https://app.ziffr.net/connectors/coming-in/feeds) (you need to be a Workspace Owner or Admin). Where the steps say the **Sales forecast** Starter Kit, they mean the **Sales forecast** Starter Kit.

<!-- steps:start n8n/hubspot-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In HubSpot make a **service key** (or a private app, which HubSpot now calls a legacy app) with the one scope `crm.objects.deals.read`. Copy its token.
2. In Ziffr, install and set up the **Sales forecast** Pack, with a line for each salesperson, or make the Metrics yourself. They may be of any period (day, week, month, quarter or year), and their unit should be the currency the template adds up.
3. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
4. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `hubspot-forecast-feed.json`.
5. Open the **Settings** node: your time zone.
6. In Ziffr give each Metric its **figure text** on the Feed (the optional **Figure** next to the Metric): which number of your CRM it takes, such as `closed-qtd` or `pipeline`. For **Closed this quarter** take `closed-qtd` (won since the quarter began); `closed` is the Metric's own period only. For **Pipeline value** take `pipeline-qtd` (what can still close this quarter); where the CRM has commit and best case, they take their `-qtd` figures too. The guide lists them. The file holds no list of Metrics, so a Metric added later needs no new download. For a salesperson's own Metric for **Closed this quarter** use `closed-qtd:owner=<their HubSpot owner id>`; leave commit and best case as they are to skip them. The first run lists the ids that have deals in the output of **Figures**; HubSpot's Owners API says who each one is.
7. Add the credential for the token in n8n (**HubSpot App Token**; newer n8n versions call it **HubSpot Service Key**) and choose it in **Read won deals**, **Read open deals** and **Read forecast categories**.
8. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
9. Press **Execute workflow** once (it files the last period that has ended and is still empty; a pipeline read more than two days after the period ended is filed with a note that it is approximate), compare the figures with your CRM, and activate the workflow (newer n8n: **Publish**).
10. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare **Closed this quarter** and **Pipeline value** in Ziffr with your CRM's own report. A difference usually means a different time zone, currency or visibility of deals.
- The first run lists the ids that have deals in the output of **Figures**, which is how you find a salesperson's id.
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric.
- If commit or best case is asked for and HubSpot's forecast categories differ from `COMMIT` and `UPSIDE`, the run stops and lists the ones it found: change them at the top of the node **Figures**.

<!-- steps:end -->

**About late figures:** the steps mention a note for a pipeline read late. A Feed you make with **New Feed** saves no Value Notes: the figure is filed as it stands, and only the run's output in n8n says it was late. See [When it runs](crm-forecast-feeds.md#when-it-runs-and-which-period-it-fills).

**About "Closed this quarter":** take `closed-qtd`; `closed` counts only the deals won within the Metric's own period. See [The figures](crm-forecast-feeds.md#the-figures).

Example: Northwind gives the weekly Metric "Pipeline value, North" the figure `pipeline:owner=1234567` (the salesperson's HubSpot owner id) and the monthly Metric "Closed-won value" the figure `closed`. The first run in December sends November's won deals, and each week's first run sends the pipeline for the week just ended.

## The figures

Set each Metric's figure on its Feed line in Ziffr (the field **Figure**). It is data, never code.

| Figure | What is added up |
|---|---|
| `closed-qtd` | Closed this quarter: won since the quarter began, up to the end of the period. |
| `commit-qtd`, `best-case-qtd` | `closed-qtd` plus the open deals of those categories closing by the quarter's end. |
| `pipeline-qtd` | The pipeline as it stands now, only deals closing by the end of the quarter. |
| `closed` | Deals won in the period (their close date falls in it). Exact however late it is filed. |
| `pipeline` | All open deals as they stand when the run reads them. |
| `commit` | `closed`, plus the open deals in the forecast category Commit. |
| `best-case` | `closed`, plus the open deals in Commit, Best case and Most likely. |
| `closed:owner=<id>` and so on | The same for one salesperson. `<id>` is HubSpot's owner id (digits only). |

`pipeline`, `commit` and `best-case` include what is open at the time of the run. Read within `closingDays` (2) after the period ended, they are filed as they are; later they are still filed, and the run says they are approximate.

Anything else (an unknown name, an id that is not digits, a text with a quote or semicolon) is skipped with its reason in the run's report and never reaches a search. The owner id is not put into a search at all: the template reads the deals and picks the owner's itself.

A Metric without a figure is looked up in the older settings: the slugs `closedMetric`, `pipelineMetric`, `commitMetric`, `bestCaseMetric` in **Settings** and the table in the **Owners** node.

**Which closed figure?** For a weekly Metric that counts since the quarter began, such as **Closed this quarter** in the Sales forecast Pack (and its **Commit** and **Best case**), use the `-qtd` figure, such as `closed-qtd` or `closed-qtd:owner=<id>`; for a Metric counting each period by itself, leave `-qtd` off. The older settings mean quarter to date for a weekly Metric, and the period itself for any other.

**Open deals by quarter.** With `-qtd`, open deals are only those closing by the end of the quarter the period starts in. An overdue deal counts; one without a close date does not. This is what the Pack's Pipeline value, Commit and Best case mean. Without `-qtd`, every open deal counts.

## How HubSpot is read

| What | How |
|---|---|
| Won | Deals with `hs_is_closed_won` and a close date in the period (all periods asked about are read in one search). |
| Open | Deals that are not closed (`hs_is_closed` is false), whatever their close date. |
| Amount | `amount_in_home_currency`: the amount in your company currency, converted by HubSpot. A deal in another currency without it stops the run. |
| Owner | `hubspot_owner_id`. |
| Category | `hs_manual_forecast_category`: `COMMIT` is commit; `BEST_CASE` and `MOST_LIKELY` are added for best case. |

HubSpot keeps a close date with a time of day, which the template counts in your `timeZone`. If deals on the first or last day of a quarter fall on the wrong side, compare with HubSpot and set `timeZone` to the zone your HubSpot dates are stored in, such as `UTC`.

Forecast categories can differ between accounts. When commit or best case is asked for, the template first reads which categories yours has and stops if `COMMIT` or `BEST_CASE` is missing, listing those it found. Change `COMMIT` and `UPSIDE` at the top of the node **Figures** to match.

| File | Direction | What it does |
|---|---|---|
| [`hubspot-forecast-feed.json`](hubspot-forecast-feed.json) | HubSpot to Ziffr | Asks Ziffr which Metrics the Feed fills and which periods hold a value, picks the ended, still empty periods, searches the won deals of those periods and the open deals (read only, every page), adds them up per team and owner, sends the figures, and fails the run if Ziffr refuses one. A run with nothing to do ends quietly. |

## Limits

- A search hands out at most **10,000 deals**. With more won deals in the periods asked about, or more open deals, the run fails and sends nothing.
- HubSpot's search can lag a few moments behind a change.
- The token can read every deal of the account. It stays in n8n; revoke it in HubSpot if it leaks.

## Related

- [What the CRM forecast templates have in common](crm-forecast-feeds.md)
- [Feeds](../guides/feeds.md)
