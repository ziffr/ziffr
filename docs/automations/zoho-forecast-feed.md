# Zoho CRM sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that asks Zoho CRM for deal totals every day and sends the **Closed** and **Pipeline** figures of any Metric to Ziffr through a [Feed](../guides/feeds.md). It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. It follows the Feed's schedule (when you get it from Ziffr, the Schedule node has the timing you set there) and fills the **last ended period** of each Metric the Feed may fill: a day, week, month, quarter or year. Read [what the CRM forecast templates have in common](crm-forecast-feeds.md) for reruns and salespeople.

**No commit and no best case:** Zoho CRM has no forecast category that maps to them cleanly, so a person sends those, as the Pack expects.

<!-- tried:start n8n/zoho-forecast (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

An earlier version was tried on 2026-12-22 against Zoho CRM, EU data centre, API v7 (COQL). This version has not been. The first run failed on the query syntax and was fixed; then the won-deals query and the pipeline ran correctly (a pipeline of 620,000 was recorded in a test Workspace).

<!-- tried:end -->

**Not yet run against a real Zoho CRM:** the open-pipeline query without a date (`Stage not in (...)` alone, all open deals as they stand), the figures read from the Feed's figure text, the Metrics' own periods, a quarter and a figure per owner. Not yet tried over a longer time (several weeks, several currencies). A deal without an amount counts as 0; Zoho does not let one query count them, so the run does not tell you how many.

| File | Direction | What it does |
|---|---|---|
| [`zoho-forecast-feed.json`](zoho-forecast-feed.json) | Zoho CRM to Ziffr | Every day (or as the Feed says): asks Ziffr which Metrics the Feed may fill and which periods hold a value, picks the ended, still empty periods, asks Zoho for the totals they need (read only, one grouped COQL query for each distinct question), sends the figures to the Feed endpoint, and fails the run if Ziffr refuses one. A run with nothing to do ends quietly. |

## The figures

The Feed tells the template which figure each Metric is. In Ziffr you set it on the Metric's Feed line as the **figure text**; it is data, never code.

| Figure text | Kind | What is added up |
|---|---|---|
| `closed` | range | Deals won in the period (their `Closing_Date` falls in it). Read for the period itself, so it is exact however late it is filed. |
| `closed-qtd` | as without `-qtd` | The same, with the won deals counted **quarter to date**: from the first day of the quarter up to the end of the period, starting again with each quarter (a week that spans two quarters counts for the one it starts in). |
| `pipeline-qtd` | snapshot | The open deals that close by the end of the quarter. |
| `pipeline` | snapshot | All open deals as they stand when the run reads them. Inside the first days after the period ended (`closingDays`, 2) it is filed as it is; after that it is still filed, with a Value Note that it is approximate and how many days late it was. |
| `closed:owner=<id>` | range | The same for one salesperson. `<id>` is the Zoho user id (digits only). |
| `pipeline:owner=<id>` | snapshot | The same for one salesperson. |

**Which closed figure?** For a weekly Metric that counts since the quarter began, such as **Closed this quarter** in the Sales forecast Pack, use the figure with `-qtd`, such as `closed-qtd` or `closed-qtd:owner=<id>`. For a Metric that counts each period by itself, such as won amount per week or month, use the one without. The old settings mean quarter to date for a weekly Metric and the period itself for any other.

**Open deals by quarter.** With `-qtd` (`pipeline-qtd`) the open deals are only those that close by the end of the quarter the period starts in; overdue ones count. This is what the Sales forecast Pack's **Pipeline value** means. Without `-qtd`, every open deal counts, whatever its close date.

Anything else (an unknown name, an id that is not digits, a text with a quote or a semicolon) is skipped with its reason in the run report and never reaches a Zoho query: the owner id is not put into the query at all, the template groups by `Owner` and picks the owner's group itself.

A Metric the Feed gives no figure text is looked up in the old settings: the slugs `closedMetric` and `pipelineMetric` in **Settings**, and the table in the **Owners** node (`owner`, `closed`, `pipeline`). That keeps a template you set up before working.

## How Zoho CRM is read

| What | How |
|---|---|
| Won | Deals in a won stage (setting `wonStages`, default `Closed Won`) whose `Closing_Date` falls between the period's first and last day. |
| Open | Deals in no won and no lost stage (`lostStages`, default `Closed Lost` and `Closed Lost to Competition`), whatever their `Closing_Date`. This query has no date and is not tried against a real Zoho yet. |
| Amount | `Amount`, summed by Zoho itself (`SUM(Amount) ... GROUP BY Owner`), so no deal reaches n8n, only a total per owner. |
| Currency | Zoho adds up each deal in its own currency. If your Zoho has more than one, set `currency`: the totals are then grouped by currency too, and one in another currency stops the run rather than send a mixed sum. Leave it empty when you have one. |
| Owner | `Owner`, a Zoho user id. |
| Size | One query for each period asked about and one for the open deals, at most 200 groups each; more stops the run. Metrics that share a period share the query. |

The addresses differ by data centre. Set `zohoApiDomain` to yours: `https://www.zohoapis.com` (US), `.eu`, `.in`, `.com.au`, `.jp`, `.ca`, `.com.cn` or `.sa`. Anything else is refused, so the login is never sent elsewhere.

## Set up

<!-- steps:start n8n/zoho-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Zoho use a **user who may read all deals**, ideally one that can only read: n8n's Zoho login asks for wider scopes than the workflow needs (it covers the whole Zoho CRM node), so a read-only Zoho user keeps it from writing. The workflow itself only sends two COQL queries, which read.
2. In the Zoho **API Console** of your data centre (for .eu: `https://api-console.zoho.eu`) choose **Add Client**, then **Server-based Applications**, not a Self Client: n8n's **Connect** button needs a redirect address, so paste n8n's **OAuth Callback URL** there. The workflow needs the scopes `ZohoCRM.modules.deals.READ` and `ZohoCRM.coql.READ`.
3. In Ziffr, install and set up the **Sales forecast** Pack, with a line for each salesperson, or make the Metrics yourself. They may be of any period (day, week, month, quarter or year), and their unit should be the currency the template adds up.
4. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
5. In n8n choose **Workflows, Import from file** and pick `zoho-forecast-feed.json`.
6. In n8n add a credential **Zoho OAuth2 API** named `Zoho account` (pick your Data Center, paste the client id and secret, press **Connect**) and choose it in **Read totals**.
7. Open the **Settings** node: `zohoApiDomain` for your data centre (for .eu: `https://www.zohoapis.eu`), your time zone, and if your stages are named differently `wonStages` and `lostStages`, spelled as in Zoho.
8. In n8n open the credential `Ziffr Feed Key: your Feed`, which the file already holds on the nodes that talk to Ziffr (the note **Start here** in it says the same). Paste your Feed Key as `Bearer ` followed by the key. Keep the key in the credential, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only. If you took the file from the docs and it has no such credential, choose **Create new credential**, name it `Authorization` and use the same value.
9. In Ziffr give each Metric its **figure text** on the Feed (the optional **Figure** next to the Metric): which number of your CRM it takes, such as `closed-qtd` or `pipeline`. For **Closed this quarter** take `closed-qtd` (won since the quarter began); `closed` is the Metric's own period only. For **Pipeline value** take `pipeline-qtd` (what can still close this quarter); where the CRM has commit and best case, they take their `-qtd` figures too. The guide lists them. The file holds no list of Metrics, so a Metric added later needs no new download. For a salesperson's own Metric for **Closed this quarter** use `closed-qtd:owner=<their Zoho user id>`; only an Owner or Admin can set a figure for one person, so a Metric Editor asks one.
10. Press **Execute workflow** once (it files the last period that has ended and is still empty; a pipeline read more than two days after the period ended is filed with a note that it is approximate), compare the figures with your CRM, and activate the workflow.
11. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare the totals in Ziffr with Zoho's own report: they come from the queries `SUM(Amount)` and `COUNT(Amount)` per Owner, so a difference usually means a different time zone, a currency, or deals the Zoho user cannot see.
- The first run lists the ids that have deals in the output of **Figures**, which is how you find a salesperson's Zoho user id.
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric.

<!-- steps:end -->

## Connect n8n to Zoho CRM

The workflow reads Zoho with n8n's **Zoho OAuth2 API** credential, so n8n holds the login and Ziffr never sees it. The two scopes it needs are `ZohoCRM.modules.deals.READ` (read deals) and `ZohoCRM.coql.READ` (run the totals query). Nothing else is needed, and nothing is written to Zoho.

1. Find your data centre: the address you sign in to Zoho at shows it (`zoho.com` US, `zoho.eu` EU, `zoho.in` India, `zoho.com.au` Australia, `zoho.jp` Japan, `zohocloud.ca` Canada, `zoho.com.cn` China, `zoho.sa` Saudi Arabia). A **.eu** account is the EU data centre.
2. Open the Zoho **API Console** of that data centre (for .eu: `https://api-console.zoho.eu`), signed in as a user who may read all deals.
3. Choose **Add Client**, then **Server-based Applications** (n8n's own page says this type). A **Self Client** also gives a client id and secret and lets you pick the two scopes above, but it has no redirect address, so n8n's **Connect** button cannot finish with it. Use a Self Client only if you will fetch the tokens yourself and paste them into n8n.
4. In n8n open **Credentials, Create credential, Zoho OAuth2 API**. Pick your **Data Center** (for .eu: **EU**). Copy its **OAuth Callback URL**.
5. Back in the API Console enter any **Client Name** and **Homepage URL**, paste the callback URL as **Authorized Redirect URI**, and create the client. Copy its **Client ID** and **Client Secret** into the n8n credential.
6. In n8n choose **Connect my account** (or **Sign in with Zoho**) and agree. Name the credential `Zoho account`.
7. The scopes n8n asks for are fixed by n8n and wider than ours (it covers the whole Zoho CRM node). Zoho shows them on the consent page; if you want to be sure nothing is written, give n8n's Zoho user a profile that may only read deals.
8. In the **Settings** node of the workflow set `zohoApiDomain` to the API address of the same data centre: `https://www.zohoapis.eu` for a .eu account (the table above lists the others). A wrong pair, such as an EU login against `https://www.zohoapis.com`, answers with an authorisation error.

## Trying it for the first time

The older form of this template has run against a real Zoho CRM (see above); the present one has not. On your own account go in this order:

1. Import `zoho-forecast-feed.json`, fill the **Settings** node and connect the credential as above. In Ziffr, make the Feed with a Feed Key, and put the Key in n8n as the Header Auth credential `Ziffr Feed Key` ([how](crm-forecast-feeds.md#set-up-the-part-in-ziffr)).
2. Run the workflow by hand (**Execute workflow**). Nothing is sent until the reads have answered.
3. Open **Read totals** in n8n. Look for: an answer with a `data` list (not an error about the scope or the domain); the names `SUM(Amount)` and `COUNT(Amount)`; the `Owner` as an object with an id.
4. Open **Figures** and add up the won deals of the period by hand in Zoho (**Deals**, filter by stage and Closing Date). The totals must match.
5. Check the Metrics in Ziffr show the period's values, and that the pipeline's Value Note says approximate when it was filed late.

## Limits

- Zoho counts each COQL call against your API credits (one for up to 200 rows); one for each distinct question a day is nothing.
- **One currency** per run when `currency` is set; otherwise the amounts are added as they are.
- The OAuth login stays in n8n; remove the connection in Zoho if it leaks.
