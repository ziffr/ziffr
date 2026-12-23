# HubSpot sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that adds up your HubSpot deals every day and sends the **Closed**, **Pipeline** and, if you like, **Commit** and **Best case** figures of any Metric to Ziffr through a [Feed](../guides/feeds.md). It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. It follows the Feed's schedule (when you get it from Ziffr, the Schedule node has the timing you set there) and fills the **last ended period** of each Metric the Feed may fill: a day, week, month, quarter or year. Read [what the CRM forecast templates have in common](crm-forecast-feeds.md) for reruns and salespeople.

<!-- tried:start n8n/hubspot-forecast (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

**How far it was checked:** The requests are written after HubSpot's API documentation (2026-09), and the workflow's code is tested against made-up answers.

| File | Direction | What it does |
|---|---|---|
| [`hubspot-forecast-feed.json`](hubspot-forecast-feed.json) | HubSpot to Ziffr | Every day (or as the Feed says): asks Ziffr which Metrics the Feed may fill and which periods hold a value, picks the ended, still empty periods, searches the won deals of those periods and the open deals (read only, every page), adds them up per team and owner, sends the figures to the Feed endpoint, and fails the run if Ziffr refuses one. A run with nothing to do ends quietly. |

## The figures

The Feed tells the template which figure each Metric is. In Ziffr you set it on the Metric's Feed line as the **figure text**; it is data, never code.

| Figure text | Kind | What is added up |
|---|---|---|
| `closed` | range | Deals won in the period (their close date falls in it). Exact however late it is filed. |
| `closed-qtd`, `commit-qtd`, `best-case-qtd` | as without `-qtd` | The same, with the won deals counted **quarter to date**: from the first day of the quarter up to the end of the period, starting again with each quarter (a week that spans two quarters counts for the one it starts in). The open deals in them are those closing by the quarter's end. |
| `pipeline-qtd` | snapshot | The open deals that close by the end of the quarter. |
| `pipeline` | snapshot | All open deals as they stand when the run reads them. Filed as it is within `closingDays` after the period ended; after that still filed, with a Value Note that it is approximate. |
| `commit` | snapshot | `closed`, plus the open deals in the forecast category Commit. |
| `best-case` | snapshot | `closed`, plus the open deals in Commit, Best case and Most likely. |
| `closed:owner=<id>` and so on | as above | The same for one salesperson. `<id>` is HubSpot's owner id (digits only). |

**Which closed figure?** For a weekly Metric that counts since the quarter began, such as **Closed this quarter** in the Sales forecast Pack (and its **Commit** and **Best case**), use the figure with `-qtd`, such as `closed-qtd` or `closed-qtd:owner=<id>`. For a Metric that counts each period by itself, such as won amount per week or month, use the one without. The old settings mean quarter to date for a weekly Metric and the period itself for any other.

**Open deals by quarter.** With `-qtd` (`pipeline-qtd`, `commit-qtd`, `best-case-qtd`) the open deals are only those that close by the end of the quarter the period starts in; overdue ones count, one without a close date does not. This is what the Sales forecast Pack's **Pipeline value**, **Commit** and **Best case** mean. Without `-qtd`, every open deal counts, whatever its close date.

Anything else (an unknown name, an id that is not digits, a text with a quote or semicolon) is skipped with its reason in the run report and never reaches a search: the owner id is not put into a search at all; the template reads the deals and picks the owner's itself.

A Metric the Feed gives no figure text is looked up in the old settings: the slugs `closedMetric`, `pipelineMetric`, `commitMetric`, `bestCaseMetric` in **Settings** and the table in the **Owners** node. That keeps a template you set up before working.

## How HubSpot is read

| What | How |
|---|---|
| Won | Deals with `hs_is_closed_won` and a close date in the period (all periods asked about are read in one search). |
| Open | Deals that are not closed (`hs_is_closed` is false) whatever their close date (a snapshot). |
| Amount | `amount_in_home_currency`: the amount in your company currency, converted by HubSpot. A deal in another currency without it stops the run. |
| Owner | `hubspot_owner_id`. |
| Category | `hs_manual_forecast_category`: `COMMIT` is commit; `BEST_CASE` and `MOST_LIKELY` are added for best case. |

HubSpot keeps a close date with a time of day. The template counts it in your `timeZone`. If deals on the first or last day of a quarter fall on the wrong side, compare with HubSpot and set `timeZone` to the zone your HubSpot dates are stored in, such as `UTC`.

Forecast categories can differ between accounts. When commit or best case is asked for, the template first reads which categories yours has and stops if `COMMIT` or `BEST_CASE` is not one, listing those it found. Change `COMMIT` and `UPSIDE` at the top of the node **Figures** to match.

## Set up

<!-- steps:start n8n/hubspot-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In HubSpot make a **service key** (or a private app, which HubSpot now calls a legacy app) with the one scope `crm.objects.deals.read`. Copy its token.
2. In Ziffr, install and set up the **Sales forecast** Pack, with a line for each salesperson, or make the Metrics yourself. They may be of any period (day, week, month, quarter or year), and their unit should be the currency the template adds up.
3. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
4. In n8n choose **Workflows, Import from file** and pick `hubspot-forecast-feed.json`.
5. Open the **Settings** node: your time zone.
6. In Ziffr give each Metric its **figure text** on the Feed (the optional **Figure** next to the Metric): which number of your CRM it takes, such as `closed-qtd` or `pipeline`. For **Closed this quarter** take `closed-qtd` (won since the quarter began); `closed` is the Metric's own period only. For **Pipeline value** take `pipeline-qtd` (what can still close this quarter); where the CRM has commit and best case, they take their `-qtd` figures too. The guide lists them. The file holds no list of Metrics, so a Metric added later needs no new download. For a salesperson's own Metric for **Closed this quarter** use `closed-qtd:owner=<their HubSpot owner id>`; leave commit and best case as they are to skip them. The first run lists the ids that have deals in the output of **Figures**; HubSpot's Owners API says who each one is.
7. Add the credential for the token in n8n (**HubSpot App Token**; newer n8n versions call it **HubSpot Service Key**) and choose it in **Read won deals**, **Read open deals** and **Read forecast categories**.
8. In n8n open the credential `Ziffr Feed Key: your Feed`, which the file already holds on the nodes that talk to Ziffr (the note **Start here** in it says the same). Paste your Feed Key as `Bearer ` followed by the key. Keep the key in the credential, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only. If you took the file from the docs and it has no such credential, choose **Create new credential**, name it `Authorization` and use the same value.
9. Press **Execute workflow** once (it files the last period that has ended and is still empty; a pipeline read more than two days after the period ended is filed with a note that it is approximate), compare the figures with your CRM, and activate the workflow.
10. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare **Closed this quarter** and **Pipeline value** in Ziffr with your CRM's own report. A difference usually means a different time zone, currency or visibility of deals.
- The first run lists the ids that have deals in the output of **Figures**, which is how you find a salesperson's id.
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric.
- If commit or best case is asked for and HubSpot's forecast categories differ from `COMMIT` and `UPSIDE`, the run stops and lists the ones it found: change them at the top of the node **Figures**.

<!-- steps:end -->

## Limits

- A search hands out at most **10,000 deals**. With more won deals in the periods asked about, or more open deals, the run fails and sends nothing.
- HubSpot's search can lag a few moments behind a change.
- The token can read every deal of the account. It stays in n8n; revoke it in HubSpot if it leaks.
