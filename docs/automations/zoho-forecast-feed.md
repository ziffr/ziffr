# Zoho CRM sales forecast to Ziffr (Automation Template for a Feed)

With this n8n workflow, won deals and the open pipeline arrive in Ziffr from Zoho CRM without anyone typing them. It runs on your [Feed](../guides/feeds.md)'s schedule (every day unless you change it) and fills the **last ended period** of each Metric: a day, week, month, quarter or year.

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. There is **no commit and no best case**, because Zoho CRM has no forecast category that maps to them cleanly: a person sends those. Reruns, salespeople and late figures work as in [the CRM forecast templates](crm-forecast-feeds.md).

<!-- tried:start n8n/zoho-forecast (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

An earlier version was tried on 2026-12-28 against a Zoho CRM developer or test account, through n8n into a test Ziffr (next.ziffr.net). This version has not been. The whole flow ran: it read from the source and sent to Ziffr.

<!-- tried:end -->

**Not yet run against a real Zoho CRM:** the open-pipeline query without a date (`Stage not in (...)` alone, all open deals as they stand), figures read from the Feed's figure text, the Metrics' own periods, a quarter and a figure per owner, and use over several weeks or several currencies. A deal without an amount counts as 0; Zoho does not let one query count them, so the run does not say how many.

## Set up

Before the steps, [create the Feed in Ziffr](crm-forecast-feeds.md#set-up-the-part-in-ziffr) at [app.ziffr.net/connectors/coming-in/feeds](https://app.ziffr.net/connectors/coming-in/feeds) (you need to be a Workspace Owner or Admin). Where the steps say the **Sales forecast** Starter Kit, they mean the **Sales forecast** Starter Kit. Connect n8n to Zoho as in [Connect n8n to Zoho CRM](#connect-n8n-to-zoho-crm).

<!-- steps:start n8n/zoho-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Zoho use a **user who may read all deals**, ideally one that can only read: n8n's Zoho login asks for wider scopes than the workflow needs (it covers the whole Zoho CRM node), so a read-only Zoho user keeps it from writing. The workflow itself only sends two COQL queries, which read.
2. In the Zoho **API Console** of your data centre (for .eu: `https://api-console.zoho.eu`) choose **Add Client**, then **Server-based Applications**, not a Self Client: n8n's **Connect** button needs a redirect address, so paste n8n's **OAuth Callback URL** there. The workflow needs the scopes `ZohoCRM.modules.deals.READ` and `ZohoCRM.coql.READ`.
3. In Ziffr, install and set up the **Sales forecast** Pack, with a line for each salesperson, or make the Metrics yourself. They may be of any period (day, week, month, quarter or year), and their unit should be the currency the template adds up.
4. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
5. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `zoho-forecast-feed.json`.
6. In n8n add a credential **Zoho OAuth2 API** named `Zoho account` (pick your Data Center, paste the client id and secret, press **Connect**) and choose it in **Read totals**.
7. Open the **Settings** node: `zohoApiDomain` for your data centre (for .eu: `https://www.zohoapis.eu`), your time zone, and if your stages are named differently `wonStages` and `lostStages`, spelled as in Zoho.
8. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
9. In Ziffr give each Metric its **figure text** on the Feed (the optional **Figure** next to the Metric): which number of your CRM it takes, such as `closed-qtd` or `pipeline`. For **Closed this quarter** take `closed-qtd` (won since the quarter began); `closed` is the Metric's own period only. For **Pipeline value** take `pipeline-qtd` (what can still close this quarter); where the CRM has commit and best case, they take their `-qtd` figures too. The guide lists them. The file holds no list of Metrics, so a Metric added later needs no new download. For a salesperson's own Metric for **Closed this quarter** use `closed-qtd:owner=<their Zoho user id>`; only an Owner or Admin can set a figure for one person, so a Metric Editor asks one.
10. Press **Execute workflow** once (it files the last period that has ended and is still empty; a pipeline read more than two days after the period ended is filed with a note that it is approximate), compare the figures with your CRM, and activate the workflow (newer n8n: **Publish**).
11. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare the totals in Ziffr with Zoho's own report: they come from the queries `SUM(Amount)` and `COUNT(Amount)` per Owner, so a difference usually means a different time zone, a currency, or deals the Zoho user cannot see.
- The first run lists the ids that have deals in the output of **Figures**, which is how you find a salesperson's Zoho user id.
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric.

<!-- steps:end -->

**About late figures:** the steps mention a note for a pipeline read late. A Feed you make with **New Feed** saves no Value Notes: the figure is filed as it stands, and only the run's output in n8n says it was late. See [When it runs](crm-forecast-feeds.md#when-it-runs-and-which-period-it-fills).

**About "Closed this quarter":** take `closed-qtd`; `closed` counts only the deals won within the Metric's own period. See [The figures](crm-forecast-feeds.md#the-figures).

Example: Northwind gives the monthly Metric "Closed-won value" the figure `closed` and the monthly Metric "Pipeline value" the figure `pipeline`. The first run in December sends November's won deals and the pipeline as it stands.

## Connect n8n to Zoho CRM

The workflow reads Zoho with n8n's **Zoho OAuth2 API** credential, so n8n holds the login and Ziffr never sees it. The two scopes it needs are `ZohoCRM.modules.deals.READ` (read deals) and `ZohoCRM.coql.READ` (run the totals query). Nothing else is needed, and nothing is written to Zoho.

1. Find your data centre: the address you sign in to Zoho at shows it (`zoho.com` US, `zoho.eu` EU, `zoho.in` India, `zoho.com.au` Australia, `zoho.jp` Japan, `zohocloud.ca` Canada, `zoho.com.cn` China, `zoho.sa` Saudi Arabia). A **.eu** account is the EU data centre.
2. Open the Zoho **API Console** of that data centre (for .eu: `https://api-console.zoho.eu`), signed in as a user who may read all deals.
3. Choose **Add Client**, then **Server-based Applications** (n8n's own page says this type). A **Self Client** also gives a client id and secret and lets you pick the two scopes above, but it has no redirect address, so n8n's **Connect** button cannot finish with it. Use a Self Client only if you will fetch the tokens yourself and paste them into n8n.
4. In n8n open **Credentials, Create credential, Zoho OAuth2 API**. Pick your **Data Center** (for .eu: **EU**). Copy its **OAuth Callback URL**.
5. Back in the API Console enter any **Client Name** and **Homepage URL**, paste the callback URL as **Authorized Redirect URI**, and create the client. Copy its **Client ID** and **Client Secret** into the n8n credential.
6. In n8n choose **Connect my account** (or **Sign in with Zoho**) and agree. Name the credential `Zoho account`.
7. The scopes n8n asks for are fixed by n8n and wider than ours (it covers the whole Zoho CRM node). Zoho shows them on the consent page; if you want to be sure nothing is written, give n8n's Zoho user a profile that may only read deals.
8. In the **Settings** node of the workflow set `zohoApiDomain` to the API address of the same data centre: `https://www.zohoapis.eu` for a .eu account ([How Zoho CRM is read](#how-zoho-crm-is-read) lists the others). A wrong pair, such as an EU login against `https://www.zohoapis.com`, answers with an authorisation error.

## Trying it for the first time

The older form of this template has run against a real Zoho CRM (see above); the present one has not. On your own account, go in this order:

1. Import `zoho-forecast-feed.json`, fill the **Settings** node and connect the credential as above. In Ziffr, make the Feed with a Feed Key, and put the key into the file's credential `Ziffr Feed Key: your Feed` ([how](crm-forecast-feeds.md#set-up-the-part-in-ziffr)).
2. Run the workflow by hand (**Execute workflow**). Nothing is sent until the reads have answered.
3. Open **Read totals** in n8n. Look for an answer with a `data` list (not an error about the scope or the domain), the names `SUM(Amount)` and `COUNT(Amount)`, and `Owner` as an object with an id.
4. Open **Figures**, and in Zoho add up the won deals of the period by hand (**Deals**, filter by stage and Closing Date). The totals must match.
5. Check that the Metrics in Ziffr show the period's values. If the pipeline was read late, the run's output says so.

## The figures

Set each Metric's figure on its Feed line in Ziffr (the field **Figure**). It is data, never code.

| Figure | What is added up |
|---|---|
| `closed-qtd` | Closed this quarter: won since the quarter began, up to the end of the period. |
| `pipeline-qtd` | The pipeline as it stands now, only deals closing by the end of the quarter. |
| `closed` | Deals won in the period (their `Closing_Date` falls in it). Exact however late it is filed. |
| `pipeline` | All open deals as they stand when the run reads them. Within `closingDays` (2) after the period ended it is filed as it is; later it is still filed, and the run says how many days late. |
| `closed:owner=<id>` | `closed` for one salesperson. `<id>` is the Zoho user id (digits only). |
| `pipeline:owner=<id>` | `pipeline` for one salesperson. |

Anything else (an unknown name, an id that is not digits, a text with a quote or a semicolon) is skipped with its reason and never reaches a Zoho query. The owner id is not put into the query: the template groups by `Owner` and picks the owner's group itself.

A Metric without a figure is looked up in the older settings: the slugs `closedMetric` and `pipelineMetric` in **Settings**, and the table in the **Owners** node (`owner`, `closed`, `pipeline`).

**Which closed figure?** For a weekly Metric that counts since the quarter began, such as **Closed this quarter** in the Sales forecast Pack, use the `-qtd` figure, such as `closed-qtd` or `closed-qtd:owner=<id>`; for a Metric counting each period by itself, leave `-qtd` off. The older settings mean quarter to date for a weekly Metric, and the period itself for any other.

**Open deals by quarter.** With `-qtd`, open deals are only those closing by the end of the quarter the period starts in. An overdue deal counts; one without a close date does not. This is what the Pack's Pipeline value means. Without `-qtd`, every open deal counts.

## How Zoho CRM is read

| What | How |
|---|---|
| Won | Deals in a won stage (setting `wonStages`, default `Closed Won`) whose `Closing_Date` falls between the period's first and last day. |
| Open | Deals in no won and no lost stage (`lostStages`, default `Closed Lost` and `Closed Lost to Competition`), whatever their `Closing_Date`. This query has no date and is not tried against a real Zoho yet. |
| Amount | `Amount`, added up by Zoho itself (`SUM(Amount) ... GROUP BY Owner`), so no deal reaches n8n, only a total per owner. |
| Currency | Zoho adds up each deal in its own currency. If your Zoho has more than one, set `currency`: the totals are then grouped by currency too, and one in another currency stops the run. Leave it empty when you have one. |
| Owner | `Owner`, a Zoho user id. |
| Size | One query for each period asked about and one for the open deals, at most 200 groups each; more stops the run. Metrics that share a period share the query. |

The addresses differ by data centre. Set `zohoApiDomain` to yours: `https://www.zohoapis.com` (US), `.eu`, `.in`, `.com.au`, `.jp`, `.ca`, `.com.cn` or `.sa`. Anything else is refused, so the login is never sent elsewhere.

| File | Direction | What it does |
|---|---|---|
| [`zoho-forecast-feed.json`](zoho-forecast-feed.json) | Zoho CRM to Ziffr | Asks Ziffr which Metrics the Feed fills and which periods hold a value, picks the ended, still empty periods, asks Zoho for the totals (read only, one grouped COQL query for each distinct question), sends the figures, and fails the run if Ziffr refuses one. A run with nothing to do ends quietly. |

## Limits

- Zoho counts each COQL call against your API credits (one for up to 200 rows); one for each distinct question a day is very little.
- **One currency** per run when `currency` is set; otherwise the amounts are added as they are.
- The OAuth login stays in n8n; remove the connection in Zoho if it leaks.

## Related

- [What the CRM forecast templates have in common](crm-forecast-feeds.md)
- [Feeds](../guides/feeds.md)
