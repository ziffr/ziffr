# Zoho CRM sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that asks Zoho CRM for deal totals every day and sends the **Closed** and **Pipeline** figures of any Metric to Ziffr through a [Feed](../guides/feeds.md). It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. It follows the Feed's schedule (when you get it from Ziffr, the Schedule node has the timing you set there) and fills the **last ended period** of each Metric the Feed may fill: a day, week, month, quarter or year. Read [what the CRM forecast templates have in common](crm-forecast-feeds.md) for reruns and salespeople.

**No commit and no best case:** Zoho CRM has no forecast category that maps to them cleanly, so a person sends those, as the Pack expects.

**Tried against a real Zoho CRM:** partly. On 2026-12-22 the first run on an account in the EU data centre (API v7, COQL) failed on the query syntax. It was fixed (`Closing_Date between 'a' and 'b'` as one condition, no `COUNT(Stage)`), and then the won-deals query and the pipeline ran correctly (a pipeline of 620,000 was recorded in a test Workspace). Since then the template changed: the pipeline query no longer has a date (`Stage not in (...)` alone, all open deals as they stand), the figures come from the Feed's figure text, and the periods are the Metrics' own. **That form has not been run against a real Zoho yet**, and neither has a quarter or a figure per owner. Not yet tried over a longer time (several weeks, several currencies). A deal without an amount counts as 0; Zoho does not let one query count them, so the run does not tell you how many.

| File | Direction | What it does |
|---|---|---|
| [`zoho-forecast-feed.json`](zoho-forecast-feed.json) | Zoho CRM to Ziffr | Every day (or as the Feed says): asks Ziffr which Metrics the Feed may fill and which periods hold a value, picks the ended, still empty periods, asks Zoho for the totals they need (read only, one grouped COQL query for each distinct question), sends the figures to the Feed endpoint, and fails the run if Ziffr refuses one. A run with nothing to do ends quietly. |

## The figures

The Feed tells the template which figure each Metric is. In Ziffr you set it on the Metric's Feed line as the **figure text**; it is data, never code.

| Figure text | Kind | What is added up |
|---|---|---|
| `closed` | range | Deals won in the period (their `Closing_Date` falls in it). Read for the period itself, so it is exact however late it is filed. |
| `pipeline` | snapshot | All open deals as they stand when the run reads them. Inside the first days after the period ended (`closingDays`, 2) it is filed as it is; after that it is still filed, with a Value Note that it is approximate and how many days late it was. |
| `closed:owner=<id>` | range | The same for one salesperson. `<id>` is the Zoho user id (digits only). |
| `pipeline:owner=<id>` | snapshot | The same for one salesperson. |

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

1. In Zoho, use a user who may **read all deals**. The workflow only sends the two `POST` queries of COQL, which read.
2. Do [the part in Ziffr](crm-forecast-feeds.md#set-up-the-part-in-ziffr).
3. In n8n, import `zoho-forecast-feed.json` (**Workflows → Import from file**), or get it from Ziffr with your address in it (**Fill from n8n**).
4. **Settings** node: your Ziffr address, `zohoApiDomain` (see above), your time zone, and if your stages are named differently `wonStages` and `lostStages` (names separated by commas, spelled as in Zoho).
5. Connect n8n to Zoho (the exact steps are in [Connect n8n to Zoho CRM](#connect-n8n-to-zoho-crm) below), then choose the credential `Zoho account` in **Read totals**.
6. In Ziffr, give each Metric its figure text on the Feed (see [The figures](#the-figures)). For a salesperson's own Metric use `closed:owner=<their Zoho user id>`; only an Owner or Admin can set a figure for one person, so a Metric Editor asks one. (The old way still works: the slugs in **Settings** and the **Owners** table.)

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
