# Pipedrive sales forecast to Ziffr (Automation Template for a Feed)

With this n8n workflow, won deals and the open pipeline arrive in Ziffr from Pipedrive without anyone typing them. It runs on your [Feed](../guides/feeds.md)'s schedule (every day unless you change it) and fills the **last ended period** of each Metric: a day, week, month, quarter or year.

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. There is **no commit and no best case**, because Pipedrive's deals have no forecast category: a person sends those. Reruns, salespeople and late figures work as in [the CRM forecast templates](crm-forecast-feeds.md).

<!-- tried:start n8n/pipedrive-forecast (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

**How far it was checked:** the requests follow Pipedrive's OpenAPI description of API v2, and the workflow's code is tested against made-up answers (a month, a quarter, a salesperson, a bad figure text, pages, a second currency). Your first run is a trial: see [Trying it for the first time](#trying-it-for-the-first-time).

## Set up

Before the steps, [create the Feed in Ziffr](crm-forecast-feeds.md#set-up-the-part-in-ziffr) at [app.ziffr.net/connectors/coming-in/feeds](https://app.ziffr.net/connectors/coming-in/feeds) (you need to be a Workspace Owner or Admin). Where the steps say the **Sales forecast** Starter Kit, they mean the **Sales forecast** Starter Kit.

<!-- steps:start n8n/pipedrive-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Pipedrive take the **API token** of a user who **sees all deals** (Personal preferences, API). Pipedrive cannot limit a token to reading: it can do what its user can. Use a user with as few rights as will still see the deals. The workflow only sends `GET` requests.
2. In Ziffr, install and set up the **Sales forecast** Pack, with a line for each salesperson, or make the Metrics yourself. They may be of any period (day, week, month, quarter or year), and their unit should be the currency the template adds up.
3. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
4. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `pipedrive-forecast-feed.json`.
5. Open the **Settings** node: your deals' currency (such as `EUR`) and your time zone.
6. In n8n add a credential of the type **Header Auth** named `Pipedrive API Token`: name `x-api-token`, value the token. Choose it in **Read won deals** and **Read open deals**. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter `api.pipedrive.com`.
7. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
8. In Ziffr give each Metric its **figure text** on the Feed (the optional **Figure** next to the Metric): which number of your CRM it takes, such as `closed-qtd` or `pipeline`. For **Closed this quarter** take `closed-qtd` (won since the quarter began); `closed` is the Metric's own period only. For **Pipeline value** take `pipeline-qtd` (what can still close this quarter); where the CRM has commit and best case, they take their `-qtd` figures too. The guide lists them. The file holds no list of Metrics, so a Metric added later needs no new download. For a salesperson's own Metric for **Closed this quarter** use `closed-qtd:owner=<their Pipedrive user id>`.
9. Press **Execute workflow** once (it files the last period that has ended and is still empty; a pipeline read more than two days after the period ended is filed with a note that it is approximate), compare the figures with your CRM, and activate the workflow (newer n8n: **Publish**).
10. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare **Closed this quarter** and **Pipeline value** in Ziffr with your CRM's own report. A difference usually means a different time zone, currency or visibility of deals.
- The first run lists the ids that have deals in the output of **Figures**, which is how you find a salesperson's id.
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric.
- Compare the totals with Pipedrive's own report.

<!-- steps:end -->

**About late figures:** the steps mention a note for a pipeline read late. A Feed you make with **New Feed** saves no Value Notes: the figure is filed as it stands, and only the run's output in n8n says it was late. See [When it runs](crm-forecast-feeds.md#when-it-runs-and-which-period-it-fills).

**About "Closed this quarter":** take `closed-qtd`; `closed` counts only the deals won within the Metric's own period. See [The figures](crm-forecast-feeds.md#the-figures).

Example: Northwind gives the monthly Metric "Closed-won value" the figure `closed` and the monthly Metric "Pipeline value" the figure `pipeline`. The first run in December sends November's won deals and the pipeline as it stands.

## Trying it for the first time

This template has not run against a real Pipedrive. On your own account, go in this order:

1. Import the file, fill **Settings** and add both credentials ([how](crm-forecast-feeds.md#set-up-the-part-in-ziffr)).
2. Run the workflow by hand (**Execute workflow**). Nothing is sent until the reads have answered.
3. Open **Read won deals** in n8n. Look for `success: true`, a `data` list of deals with `won_time`, `value`, `currency` and `owner_id`, and `additional_data.next_cursor` on every page but the last.
4. Open **Figures**, and in Pipedrive add up the won deals of the period by hand (**Deals**, filter by won date). The totals must match.
5. Check that the Metrics in Ziffr show the period's values. If the pipeline was read late, the run's output says so.

## The figures

Set each Metric's figure on its Feed line in Ziffr (the field **Figure**). It is data, never code.

| Figure | What is added up |
|---|---|
| `closed-qtd` | Closed this quarter: won since the quarter began, up to the end of the period. |
| `pipeline-qtd` | The pipeline as it stands now, only deals closing by the end of the quarter. |
| `closed` | Deals won in the period: their `won_time` falls on one of its days, in your time zone. Exact however late it is filed. |
| `pipeline` | All open deals as they stand when the run reads them, also those without an expected close date. Within `closingDays` (2) after the period ended it is filed as it is; later it is still filed, and the run says how many days late. |
| `closed:owner=<id>` | `closed` for one salesperson. `<id>` is the Pipedrive user id (a number without a leading zero). |
| `pipeline:owner=<id>` | `pipeline` for one salesperson. |

Anything else (such as `commit`, an id that is not a number, a text with a quote or a semicolon) is skipped with its reason and never reaches a request. The owner id is not put into any request: the template reads the deals and picks the owner's by the whole id, never cut or lower-cased, so `12` is never `123`.

A Metric without a figure is looked up in the older settings: the slugs `closedMetric` and `pipelineMetric` in **Settings**, and the table in the **Owners** node (`owner`, `closed`, `pipeline`).

**Which closed figure?** For a weekly Metric that counts since the quarter began, such as **Closed this quarter** in the Sales forecast Pack, use the `-qtd` figure, such as `closed-qtd` or `closed-qtd:owner=<id>`; for a Metric counting each period by itself, leave `-qtd` off. The older settings mean quarter to date for a weekly Metric, and the period itself for any other.

**Open deals by quarter.** With `-qtd`, open deals are only those closing by the end of the quarter the period starts in. An overdue deal counts; one without an expected close date does not, and the run's report says how many. This is what the Pack's Pipeline value means. Without `-qtd`, every open deal counts.

## How Pipedrive is read

| What | How |
|---|---|
| Won | Deals with the status `won`, listed when changed since two days before the earliest day a closed figure needs (a deal marked won was changed then or later). The day is the `won_time` in your time zone; a time Pipedrive writes without a zone is UTC. |
| Open | All deals with the status `open`. |
| Amount and currency | `value`. Pipedrive's list does not convert, so every counted deal must be in the currency of the setting `currency`. One deal in another currency stops the run. A deal with no value counts as 0 and the run says how many. |
| Owner | `owner_id`. |
| Pages | 500 deals a page, up to 100 pages (50,000 deals) for each of the two lists; more stops the run. |
| Deals left out | Archived and deleted deals are not counted. |

When no deal counts for a figure (for the team or for an owner), nothing is sent for it, not 0, and the run says so. Usually a right is missing or the owner id is wrong.

**n8n receives whole deals.** Pipedrive's list cannot be cut down to the fields the sums need: each deal comes with its title, the ids of its person and organisation, its custom fields and the rest, which may hold personal data. Only the figures are sent to Ziffr, but n8n can keep all of it in its saved runs: turn that off or delete old runs, as [What n8n keeps](crm-forecast-feeds.md#what-n8n-keeps) says.

| File | Direction | What it does |
|---|---|---|
| [`pipedrive-forecast-feed.json`](pipedrive-forecast-feed.json) | Pipedrive to Ziffr | Asks Ziffr which Metrics the Feed fills and which periods hold a value, picks the ended, still empty periods, lists the won and open deals it needs (read only, every page), adds them up per team and owner, sends the figures, and fails the run if Ziffr refuses one. A run with nothing to do ends quietly. |

## Limits

- **One currency.** For several, convert in the node **Figures** with your own rates, or send the figures another way.
- The token stays in n8n; make a new one in Pipedrive if it leaks.

## Related

- [What the CRM forecast templates have in common](crm-forecast-feeds.md)
- [Feeds](../guides/feeds.md)
