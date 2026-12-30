# Salesforce sales forecast to Ziffr (Automation Template for a Feed)

With this n8n workflow, won opportunities, the open pipeline, commit and best case arrive in Ziffr from Salesforce without anyone typing them. It runs on your [Feed](../guides/feeds.md)'s schedule (every day at 9 as shipped) and fills the last ended day, week, month, quarter or year of each Metric.

It is an [Automation Template](README.md): a file you import into your own n8n. It asks Salesforce for totals only (read only). Reruns, salespeople and late figures work as in [the CRM forecast templates](crm-forecast-feeds.md).

<!-- tried:start n8n/salesforce-forecast (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

An earlier version was tried on 2026-12-28 against a Salesforce developer or test account, through n8n into a test Ziffr (next.ziffr.net). This version has not been. The whole flow ran: it read from the source and sent to Ziffr.

<!-- tried:end -->

**How far it was checked:** the queries are written for Salesforce's REST Query API (version 62.0), and the workflow's code is tested against made-up answers.

## Set up

Before the steps, [create the Feed in Ziffr](crm-forecast-feeds.md#set-up-the-part-in-ziffr) at [app.ziffr.net/connectors/coming-in/feeds](https://app.ziffr.net/connectors/coming-in/feeds) (you need to be a Workspace Owner or Admin). Where the steps say the **Sales forecast** Starter Kit, they mean the **Sales forecast** Starter Kit.

<!-- steps:start n8n/salesforce-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Salesforce use a **user of its own** for this that may **read all opportunities** (View All on Opportunity, and read on the fields Amount, Close Date, Stage and Owner) and may change nothing. The totals hold only what that user can see: one who sees only some opportunities gives sums that are too low.
2. In Salesforce open **Setup**, **App Manager**, **New External Client App**. Give it a name and a contact email, and tick **Enable OAuth**. (New connected apps can no longer be made.)
3. For the **Callback URL**, open a new **Salesforce OAuth2 API** credential in n8n, copy its **OAuth Redirect URL** and paste it in Salesforce (it differs from one n8n to another).
4. Choose the **OAuth scopes** **Full access (full)** and **Perform requests at any time (refresh_token, offline_access)**. n8n asks for full access; the user's permissions are what keeps it to reading.
5. Under the flow settings tick **Enable Authorization Code and Credentials Flow**. Keep ticked **Require Secret for Web Server Flow**, **Require Secret for Refresh Token Flow** and **Require PKCE**.
6. Press **Consumer Key and Secret**. It opens a new tab (allow pop-ups) and Salesforce emails you a verification code. In the n8n credential, the Key is the **Client ID** and the Secret is the **Client Secret**.
7. In the credential, **Environment Type** is **Production** (also for a Developer Edition org); take **Sandbox** only for a sandbox of a company org. Press **Connect my account** and sign in as the user of step 1. A new app can take about 10 minutes to work. If pressing Connect only shows "Credential saved" and nothing else happens, an earlier sign-in window is probably still open (or pop-ups are blocked): close it, or quit the browser, and press Connect again.
8. In Ziffr, install and set up the **Sales forecast** Pack, with a line for each salesperson, or make the Metrics yourself. They may be of any period (day, week, month, quarter or year), and their unit should be the currency the template adds up.
9. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
10. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `salesforce-forecast-feed.json`.
11. Open the **Settings** node: your Salesforce address (`instanceUrl`: your My Domain address, such as `https://yourcompany.my.salesforce.com`, shown under **Setup**, **My Domain**, not the `lightning.force.com` one; only a `salesforce.com` address is taken, since the login is sent there) and your time zone.
12. In Ziffr give each Metric its **figure text** on the Feed (the optional **Figure** next to the Metric): which number of your CRM it takes, such as `closed-qtd` or `pipeline`. For **Closed this quarter** take `closed-qtd` (won since the quarter began); `closed` is the Metric's own period only. For **Pipeline value** take `pipeline-qtd` (what can still close this quarter); where the CRM has commit and best case, they take their `-qtd` figures too. The guide lists them. The file holds no list of Metrics, so a Metric added later needs no new download. For a salesperson's own Metric for **Closed this quarter** use `closed-qtd:owner=<their User id>` (starting `005`; the address of a user's page in Setup holds it). Leave commit and best case as they are to skip them.
13. Choose the Salesforce credential in **Read totals**.
14. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
15. Press **Execute workflow** once (it files the last period that has ended and is still empty; a pipeline read more than two days after the period ended is filed with a note that it is approximate), compare the figures with your CRM, and activate the workflow (newer n8n: **Publish**).
16. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare **Closed this quarter** and **Pipeline value** in Ziffr with your CRM's own report. A difference usually means a different time zone, currency or visibility of deals.
- The first run lists the ids that have deals in the output of **Figures**, which is how you find a salesperson's id.
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric.
- Totals that are too low usually mean the Salesforce user cannot see every opportunity.
- Salesforce ends a refresh token that is not used for 30 days: connect the credential again if n8n asks.

<!-- steps:end -->

**About late figures:** the steps mention a note for a pipeline read late. A Feed you make with **New Feed** saves no Value Notes: the figure is filed as it stands, and only the run's output in n8n says it was late. See [When it runs](crm-forecast-feeds.md#when-it-runs-and-which-period-it-fills).

**About "Closed this quarter":** take `closed-qtd`; `closed` counts only the deals won within the Metric's own period. See [The figures](crm-forecast-feeds.md#the-figures).

Example: Northwind gives the weekly Metric "Pipeline value, North" the figure `pipeline:owner=005000000000001aaa` (the salesperson's User id in lower case) and the monthly Metric "Closed-won value" the figure `closed`. The first run in December sends November's won opportunities.

## The figures

Each Metric says which figure it is, on its Feed line in Ziffr (the field **Figure**), in lowercase.

| Figure | What it adds up |
|---|---|
| `closed-qtd` | Closed this quarter: won since the quarter began, up to the end of the period. |
| `commit-qtd`, `bestcase-qtd` | `closed-qtd` plus the open opportunities of those categories closing by the quarter's end. |
| `pipeline-qtd` | The pipeline as it stands now, only deals closing by the end of the quarter, without those in the forecast category `Omitted`. |
| `closed` | Won opportunities (`IsWon = true`) whose `CloseDate` lies in the Metric's own period, by `OwnerId`. Exact however late. |
| `pipeline` | Open opportunities (`IsClosed = false`) as they stand now, whatever their close date, without those in the forecast category `Omitted`. |
| `commit` | Closed in the period, plus the open opportunities with the forecast category `Forecast`. |
| `bestcase` | As commit, plus the categories `BestCase` and `MostLikely`. |

Note the spelling `bestcase` (HubSpot's template takes `best-case`). `pipeline`, `commit` and `bestcase` include what is open at the time of the run; filed late, the run says they are approximate.

**One salesperson:** add `:owner=<id>`, the User id that starts `005`, in the **18-character form, in lower case**. Salesforce's 15-character form tells upper from lower case, which a figure text cannot keep, so it is never taken in a figure; the 18-character form stays unique in lower case. In the **Owners** table either form may stand. Without `:owner=`, the figure is the team's.

A figure that is not listed, or an id with anything but letters and digits, a quote or a semicolon, is skipped with a reason and never reaches a query.

A Metric without a figure is looked up in the older settings and the **Owners** table.

**Before you switch over from the older weekly form:** `closed` is the Metric's own period (`closed-qtd` is "this quarter to date", as in the earlier weekly form), and `pipeline` is every open opportunity that is not `Omitted` (`pipeline-qtd` those of them closing by the quarter's end). Compare them before you switch a Pack's Metrics over.

**Which closed figure?** For a weekly Metric that counts since the quarter began, such as **Closed this quarter** in the Sales forecast Pack (and its **Commit** and **Best case**), use the `-qtd` figure, such as `closed-qtd` or `closed-qtd:owner=<id>`; for a Metric counting each period by itself, leave `-qtd` off. The older settings mean quarter to date for a weekly Metric, and the period itself for any other.

**Open deals by quarter.** With `-qtd`, open deals are only those closing by the end of the quarter the period starts in. An overdue deal counts; one without a close date does not. This is what the Pack's Pipeline value, Commit and Best case mean. Without `-qtd`, every open deal counts, whatever its close date. In both, the pipeline leaves out deals in the forecast category `Omitted`.

## How Salesforce is read

| What | How |
|---|---|
| Totals | Salesforce does the adding up, by owner and forecast category: `SELECT OwnerId, SUM(Amount), COUNT(Id), COUNT(Amount) ... GROUP BY OwnerId`, and the same with `ForecastCategory`. No opportunity and no name is read. |
| Size | A grouped query answers with at most 2,000 rows; more stops the run. |
| No amount | The opportunity counts as 0 and the run says how many. |
| Unknown category | Stops the run. |
| Currency | In an org with several currencies, the totals come in the org's default currency. |
| Close date | A date without a time, so your time zone only decides which period is meant. |

| File | Direction | What it does |
|---|---|---|
| [`salesforce-forecast-feed.json`](salesforce-forecast-feed.json) | Salesforce to Ziffr | Asks Ziffr which periods are empty, picks the figure of each Metric, runs up to two grouped queries and sends the values. |

## Limits

- Your org must have the **Forecast Category** field on opportunities, which Salesforce has as standard.
- The org's fiscal year setting is not read: quarters follow your Ziffr Workspace's year start. Set it to the same month.
- The login stays in n8n; revoke it in Salesforce if it leaks.

## Related

- [What the CRM forecast templates have in common](crm-forecast-feeds.md)
- [Feeds](../guides/feeds.md)
