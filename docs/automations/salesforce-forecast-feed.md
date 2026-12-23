# Salesforce sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that follows the schedule of your [Feed](../guides/feeds.md) (every day at 9 as shipped), asks Ziffr which periods of its Metrics are still empty, asks Salesforce for opportunity totals (read only) and sends each Metric the figure it is given: **Closed**, **Pipeline**, **Commit**, **Best case**, or one salesperson's own. It fills a day, week, month, quarter or year Metric, each for its own period. It is an [Automation Template](automation-templates.md); the older settings still work as the fallback.

<!-- tried:start n8n/salesforce-forecast (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

**How far it was checked:** The queries are written for Salesforce's REST Query API (version 62.0), and the workflow's code is tested against made-up answers.

| File | Direction | What it does |
|---|---|---|
| [`salesforce-forecast-feed.json`](salesforce-forecast-feed.json) | Salesforce to Ziffr | On the Feed's schedule: asks Ziffr which periods are empty, picks the figure of each Metric, runs up to two grouped queries (read only), and sends the values with a note where they are approximate. |

## The figures

Each Metric of the Feed says which figure it is (in Ziffr, on the Metric's Feed line). The figure text is lowercase, such as `closed` or `closed:owner=005000000000001aaa`.

| Figure | Kind | What it adds up |
|---|---|---|
| `closed` | range | Won opportunities (`IsWon = true`) whose `CloseDate` lies in the Metric's own period, by `OwnerId`. |
| `closed-qtd`, `commit-qtd`, `bestcase-qtd` | as without `-qtd` | The same, with the won deals counted **quarter to date**: from the first day of the quarter up to the end of the period, starting again with each quarter (a week that spans two quarters counts for the one it starts in). The open opportunities in them are those closing by the quarter's end. |
| `pipeline-qtd` | snapshot | The open opportunities that close by the end of the quarter. |
| `pipeline` | snapshot | Open opportunities (`IsClosed = false`) as they stand now, whatever their close date. |
| `commit` | snapshot | Closed in the period, plus the open opportunities with the forecast category `Forecast`. |
| `bestcase` | snapshot | As commit, plus the categories `BestCase` and `MostLikely`. |

**Which closed figure?** For a weekly Metric that counts since the quarter began, such as **Closed this quarter** in the Sales forecast Pack (and its **Commit** and **Best case**), use the figure with `-qtd`, such as `closed-qtd` or `closed-qtd:owner=<id>`. For a Metric that counts each period by itself, such as won amount per week or month, use the one without. The old settings mean quarter to date for a weekly Metric and the period itself for any other.

**Open deals by quarter.** With `-qtd` (`pipeline-qtd`, `commit-qtd`, `bestcase-qtd`) the open deals are only those that close by the end of the quarter the period starts in; overdue ones count. This is what the Sales forecast Pack's **Pipeline value**, **Commit** and **Best case** mean. Without `-qtd`, every open deal counts, whatever its close date.

Each figure takes `:owner=<id>` for one salesperson: the User id (starting `005`, the 18-character form, in lower case: Salesforce's 15-character form tells upper from lower case, which the lower case of a figure text would lose, so it is never taken in a figure text; the 18-character form stays unique when lowercased. In the **Owners** table either form may stand: a 15-character id is made 18 characters long first). Without it, the figure is the team's. A snapshot of an ended period is filed late with a Value Note that says it is approximate; closed is exact, since it is read for the period's days.

The figure text is data: an id with anything but letters and digits, a quote, a semicolon or an unknown figure is skipped with a reason and never reaches a query. Salesforce does the adding up: no opportunity and no name is read, only totals per owner and forecast category. The queries are `SELECT OwnerId, SUM(Amount), COUNT(Id), COUNT(Amount) ... GROUP BY OwnerId` and the same with `ForecastCategory`; a grouped query answers at once with at most 2,000 rows, and more stops the run. An opportunity without an amount counts as 0 and the note says how many. A category the template does not know stops the run. In an org with several currencies, Salesforce gives the totals in the org's default currency.

`closed` is the Metric's own period (`closed-qtd` is "this quarter to date", as in the earlier weekly form), and `pipeline` is every open opportunity (`pipeline-qtd` those closing by the quarter's end); compare them before you switch a Pack's Metrics over.

`CloseDate` is a date without a time, so your time zone decides only which period is meant.

## Set up

<!-- steps:start n8n/salesforce-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Salesforce use a **user of its own** for this that may **read all opportunities** (View All on Opportunity, and read on the fields Amount, Close Date, Stage and Owner) and may change nothing. The totals hold only what that user can see: one who sees only some opportunities gives sums that are too low.
2. Make a connected app (or external client app) for n8n, and in n8n a **Salesforce OAuth2 API** credential signed in as that user. n8n asks for full access in that credential; the user's permissions are what keeps it to reading.
3. In Ziffr, install and set up the **Sales forecast** Pack, with a line for each salesperson, or make the Metrics yourself. They may be of any period (day, week, month, quarter or year), and their unit should be the currency the template adds up.
4. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
5. In n8n choose **Workflows, Import from file** and pick `salesforce-forecast-feed.json`.
6. Open the **Settings** node: your Salesforce address (`instanceUrl`, such as `https://yourcompany.my.salesforce.com`; only a `salesforce.com` address is taken, since the login is sent there) and your time zone.
7. In Ziffr give each Metric its **figure text** on the Feed (the optional **Figure** next to the Metric): which number of your CRM it takes, such as `closed-qtd` or `pipeline`. For **Closed this quarter** take `closed-qtd` (won since the quarter began); `closed` is the Metric's own period only. For **Pipeline value** take `pipeline-qtd` (what can still close this quarter); where the CRM has commit and best case, they take their `-qtd` figures too. The guide lists them. The file holds no list of Metrics, so a Metric added later needs no new download. For a salesperson's own Metric for **Closed this quarter** use `closed-qtd:owner=<their User id>` (starting `005`; the address of a user's page in Setup holds it). Leave commit and best case as they are to skip them.
8. Choose the Salesforce credential in **Read totals**.
9. In n8n open the credential `Ziffr Feed Key: your Feed`, which the file already holds on the nodes that talk to Ziffr (the note **Start here** in it says the same). Paste your Feed Key as `Bearer ` followed by the key. Keep the key in the credential, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only. If you took the file from the docs and it has no such credential, choose **Create new credential**, name it `Authorization` and use the same value.
10. Press **Execute workflow** once (it files the last period that has ended and is still empty; a pipeline read more than two days after the period ended is filed with a note that it is approximate), compare the figures with your CRM, and activate the workflow.
11. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare **Closed this quarter** and **Pipeline value** in Ziffr with your CRM's own report. A difference usually means a different time zone, currency or visibility of deals.
- The first run lists the ids that have deals in the output of **Figures**, which is how you find a salesperson's id.
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric.
- Totals that are too low usually mean the Salesforce user cannot see every opportunity.

<!-- steps:end -->

## Limits

- Your org must have the **Forecast Category** field on opportunities, which Salesforce has as standard.
- The org's fiscal year setting is not read: quarters follow your Ziffr Workspace's year start. Set it to the same month.
- The login stays in n8n; revoke it in Salesforce if it leaks.
