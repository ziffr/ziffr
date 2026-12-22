# Salesforce sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that follows the schedule of your [Feed](../guides/feeds.md) (every day at 9 as shipped), asks Ziffr which periods of its Metrics are still empty, asks Salesforce for opportunity totals (read only) and sends each Metric the figure it is given: **Closed**, **Pipeline**, **Commit**, **Best case**, or one salesperson's own. It fills a day, week, month, quarter or year Metric, each for its own period. It is an [Automation Template](automation-templates.md); the older settings still work as the fallback.

**Tried against a real n8n and Salesforce:** not yet — owner to try. The new figure form has not been tried either. The queries are written for Salesforce's REST Query API (version 62.0), and the workflow's code is tested against made-up answers.

| File | Direction | What it does |
|---|---|---|
| [`salesforce-forecast-feed.json`](salesforce-forecast-feed.json) | Salesforce to Ziffr | On the Feed's schedule: asks Ziffr which periods are empty, picks the figure of each Metric, runs up to two grouped queries (read only), and sends the values with a note where they are approximate. |

## The figures

Each Metric of the Feed says which figure it is (in Ziffr, on the Metric's Feed line). The figure text is lowercase, such as `closed` or `closed:owner=005000000000001aaa`.

| Figure | Kind | What it adds up |
|---|---|---|
| `closed` | range | Won opportunities (`IsWon = true`) whose `CloseDate` lies in the Metric's own period, by `OwnerId`. |
| `pipeline` | snapshot | Open opportunities (`IsClosed = false`) as they stand now, whatever their close date. |
| `commit` | snapshot | Closed in the period, plus the open opportunities with the forecast category `Forecast`. |
| `bestcase` | snapshot | As commit, plus the categories `BestCase` and `MostLikely`. |

Each figure takes `:owner=<id>` for one salesperson: the User id (starting `005`, the 18-character form, in lower case: Salesforce's 15-character form tells upper from lower case, which the lower case of a figure text would lose, so it is never taken in a figure text; the 18-character form stays unique when lowercased. In the **Owners** table either form may stand: a 15-character id is made 18 characters long first). Without it, the figure is the team's. A snapshot of an ended period is filed late with a Value Note that says it is approximate; closed is exact, since it is read for the period's days.

The figure text is data: an id with anything but letters and digits, a quote, a semicolon or an unknown figure is skipped with a reason and never reaches a query. Salesforce does the adding up: no opportunity and no name is read, only totals per owner and forecast category. The queries are `SELECT OwnerId, SUM(Amount), COUNT(Id), COUNT(Amount) ... GROUP BY OwnerId` and the same with `ForecastCategory`; a grouped query answers at once with at most 2,000 rows, and more stops the run. An opportunity without an amount counts as 0 and the note says how many. A category the template does not know stops the run. In an org with several currencies, Salesforce gives the totals in the org's default currency.

Closed was "this quarter to date" in the earlier weekly form and is now the Metric's own period, and pipeline is every open opportunity; compare them before you switch a Pack's Metrics over.

`CloseDate` is a date without a time, so your time zone decides only which period is meant.

## Set up

1. In Salesforce, use a **user of its own** for this that may **read all opportunities** (View All on Opportunity, and read on the fields Amount, Close Date, Stage and Owner) and may change nothing. The totals hold only what that user can see: one who sees only some opportunities gives sums that are too low.
2. Make a connected app (or external client app) for n8n, and in n8n a **Salesforce OAuth2 API** credential signed in as that user. n8n asks for full access in that credential; the user's permissions are what keeps it to reading.
3. Do [the part in Ziffr](crm-forecast-feeds.md#set-up-the-part-in-ziffr).
4. In n8n, import `salesforce-forecast-feed.json` (**Workflows → Import from file**), or get it from Ziffr with your address in it (**Fill from n8n**).
5. **Settings** node: your Ziffr address, your Salesforce address (`instanceUrl`, such as `https://yourcompany.my.salesforce.com`; only a `salesforce.com` address is taken, since the login is sent there), your time zone, and, only if you use the older way, the slugs of the Metrics. Leave commit and best case as they are to skip them.
6. Choose the credential in **Read totals**.
7. Salespeople with their own Metrics need nothing here: give the Metric the figure `closed:owner=<id>`. The **Owners** table and the Metric slugs in **Settings** still work for a Metric that has no figure.

## Limits

- Your org must have the **Forecast Category** field on opportunities, which Salesforce has as standard.
- The org's fiscal year setting is not read: quarters follow your Ziffr Workspace's year start. Set it to the same month.
- The login stays in n8n; revoke it in Salesforce if it leaks.
