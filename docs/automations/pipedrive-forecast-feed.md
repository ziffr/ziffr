# Pipedrive sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that reads your Pipedrive deals every day and sends the **Closed** and **Pipeline** figures of any Metric to Ziffr through a [Feed](../guides/feeds.md). It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. It follows the Feed's schedule (when you get it from Ziffr, the Schedule node has the timing you set there) and fills the **last ended period** of each Metric the Feed may fill: a day, week, month, quarter or year. Read [what the CRM forecast templates have in common](crm-forecast-feeds.md) for reruns and salespeople.

**No commit and no best case:** Pipedrive's deals have no forecast category, so a person sends those, as the Pack expects.

<!-- tried:start n8n/pipedrive-forecast (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

**How far it was checked:** The requests are written after Pipedrive's OpenAPI description of API v2, and the workflow's code is tested against made-up answers (a month, a quarter, a salesperson, a bad figure text, pages, a second currency). The first run on your own account is therefore a trial: see [Trying it for the first time](#trying-it-for-the-first-time).

| File | Direction | What it does |
|---|---|---|
| [`pipedrive-forecast-feed.json`](pipedrive-forecast-feed.json) | Pipedrive to Ziffr | Every day (or as the Feed says): asks Ziffr which Metrics the Feed may fill and which periods hold a value, picks the ended, still empty periods, lists the won and the open deals it needs (read only, every page), adds them up per team and owner, sends the figures to the Feed endpoint, and fails the run if Ziffr refuses one. A run with nothing to do ends quietly. |

## The figures

The Feed tells the template which figure each Metric is. In Ziffr you set it on the Metric's Feed line as the **figure text**; it is data, never code.

| Figure text | Kind | What is added up |
|---|---|---|
| `closed` | range | Deals won in the period: their `won_time` falls on one of its days, in your time zone. Read for the period itself, so it is exact however late it is filed. |
| `closed-qtd` | as without `-qtd` | The same, with the won deals counted **quarter to date**: from the first day of the quarter up to the end of the period, starting again with each quarter (a week that spans two quarters counts for the one it starts in). |
| `pipeline-qtd` | snapshot | The open deals that close by the end of the quarter. |
| `pipeline` | snapshot | All open deals as they stand when the run reads them (also those without an expected close date). Inside the first days after the period ended (`closingDays`, 2) it is filed as it is; after that it is still filed, with a Value Note that it is approximate and how many days late it was. |
| `closed:owner=<id>` | range | The same for one salesperson. `<id>` is the Pipedrive user id (a number without a leading zero). |
| `pipeline:owner=<id>` | snapshot | The same for one salesperson. |

**Which closed figure?** For a weekly Metric that counts since the quarter began, such as **Closed this quarter** in the Sales forecast Pack, use the figure with `-qtd`, such as `closed-qtd` or `closed-qtd:owner=<id>`. For a Metric that counts each period by itself, such as won amount per week or month, use the one without. The old settings mean quarter to date for a weekly Metric and the period itself for any other.

**Open deals by quarter.** With `-qtd` (`pipeline-qtd`) the open deals are only those that close by the end of the quarter the period starts in; overdue ones count, one without an expected close date does not (the run's report says how many). This is what the Sales forecast Pack's **Pipeline value** means. Without `-qtd`, every open deal counts, whatever its close date.

Anything else (an unknown name, such as `commit`, an id that is not a number, a text with a quote or a semicolon) is skipped with its reason in the run report and never reaches a request: the owner id is not put into any request, the template reads the deals and picks the owner's own by the whole id. An id is never cut or lower-cased, so `12` is never `123`.

A Metric the Feed gives no figure text is looked up in the old settings: the slugs `closedMetric` and `pipelineMetric` in **Settings**, and the table in the **Owners** node (`owner`, `closed`, `pipeline`). That keeps a template you set up before working.

## How Pipedrive is read

| What | How |
|---|---|
| Won | Deals with the status `won`, listed when changed since two days before the earliest day a closed figure needs (a deal marked won was changed then or later). The day is the `won_time` in your time zone; a time Pipedrive writes without a zone is UTC. |
| Open | All deals with the status `open`. |
| Amount and currency | `value`. Pipedrive's list does not convert, so every counted deal must be in the currency of the setting `currency`. One deal in another currency stops the run, rather than send a sum that is too low or mixed. A deal with no value counts as 0 and the Value Note says how many. |
| Owner | `owner_id`. |
| Pages | 500 deals a page, up to 100 pages (50,000 deals) for each of the two lists. More stops the run. A read nobody needs asks for deals changed in the far future and answers empty at once. |

**No deal means nothing is sent, not 0:** when no deal counts for a figure (for the team, or for that owner), the figure is skipped and the run report says so. More often that is a missing right or a wrong owner id than a real nothing.

**n8n receives whole deals.** Pipedrive's list cannot be cut down to the fields the sums need: each deal comes with its title, the ids of its person and organisation, its custom fields and the rest, which may hold personal data. Only the figures are sent to Ziffr, but n8n can keep all of it in its saved runs: turn that off, or delete old runs, as [What n8n keeps](crm-forecast-feeds.md#what-n8n-keeps) says. Archived and deleted deals are not counted.

## Set up

<!-- steps:start n8n/pipedrive-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Pipedrive take the **API token** of a user who **sees all deals** (Personal preferences, API). Pipedrive cannot limit a token to reading: it can do what its user can. Use a user with as few rights as will still see the deals. The workflow only sends `GET` requests.
2. In Ziffr, install and set up the **Sales forecast** Pack, with a line for each salesperson, or make the Metrics yourself. They may be of any period (day, week, month, quarter or year), and their unit should be the currency the template adds up.
3. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
4. In n8n choose **Workflows, Import from file** and pick `pipedrive-forecast-feed.json`.
5. Open the **Settings** node: your deals' currency (such as `EUR`) and your time zone.
6. In n8n add a credential of the type **Header Auth** named `Pipedrive API Token`: name `x-api-token`, value the token. Choose it in **Read won deals** and **Read open deals**. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter `api.pipedrive.com`.
7. In n8n open the credential `Ziffr Feed Key: your Feed`, which the file already holds on the nodes that talk to Ziffr (the note **Start here** in it says the same). Paste your Feed Key as `Bearer ` followed by the key. Keep the key in the credential, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only. If you took the file from the docs and it has no such credential, choose **Create new credential**, name it `Authorization` and use the same value.
8. In Ziffr give each Metric its **figure text** on the Feed (the optional **Figure** next to the Metric): which number of your CRM it takes, such as `closed-qtd` or `pipeline`. For **Closed this quarter** take `closed-qtd` (won since the quarter began); `closed` is the Metric's own period only. For **Pipeline value** take `pipeline-qtd` (what can still close this quarter); where the CRM has commit and best case, they take their `-qtd` figures too. The guide lists them. The file holds no list of Metrics, so a Metric added later needs no new download. For a salesperson's own Metric for **Closed this quarter** use `closed-qtd:owner=<their Pipedrive user id>`.
9. Press **Execute workflow** once (it files the last period that has ended and is still empty; a pipeline read more than two days after the period ended is filed with a note that it is approximate), compare the figures with your CRM, and activate the workflow.
10. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare **Closed this quarter** and **Pipeline value** in Ziffr with your CRM's own report. A difference usually means a different time zone, currency or visibility of deals.
- The first run lists the ids that have deals in the output of **Figures**, which is how you find a salesperson's id.
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric.
- Compare the totals with Pipedrive's own report.

<!-- steps:end -->

## Trying it for the first time

This template has not run against a real Pipedrive. On your own account go in this order:

1. Import the file, fill **Settings**, add both credentials ([how](crm-forecast-feeds.md#set-up-the-part-in-ziffr)).
2. Run the workflow by hand (**Execute workflow**). Nothing is sent until the reads have answered.
3. Open **Read won deals** in n8n. Look for: `success: true`, a `data` list of deals with `won_time`, `value`, `currency` and `owner_id`, and `additional_data.next_cursor` on every page but the last.
4. Open **Figures** and add up the won deals of the period by hand in Pipedrive (**Deals**, filter by won date). The totals must match.
5. Check the Metrics in Ziffr show the period's values, and that the pipeline's Value Note says approximate when it was filed late.

## Limits

- **One currency.** For several, convert in the node **Figures** with your own rates, or send the figures another way.
- The token stays in n8n; make a new one in Pipedrive if it leaks.
