# Zoho CRM sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that asks Zoho CRM for deal totals every Monday and sends the week's **Closed this quarter** and **Pipeline value** to Ziffr through a [Feed](../guides/feeds.md). It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Read [what the CRM forecast templates have in common](crm-forecast-feeds.md) for the figures, the week, reruns and salespeople.

**No commit and no best case:** Zoho CRM has no forecast category that maps to them cleanly, so a person sends those, as the Pack expects.

**Tried against a real Zoho CRM:** yes, an account in the EU data centre (API v7, COQL): the two queries run, the totals come back as `SUM(Amount)` and `COUNT(Amount)`, and the owner of a group comes as an object with an id. Not yet tried over a longer time (several weeks, several currencies). A deal without an amount counts as 0; Zoho does not let one query count them, so the run does not tell you how many.

| File | Direction | What it does |
|---|---|---|
| [`zoho-forecast-feed.json`](zoho-forecast-feed.json) | Zoho CRM to Ziffr | Every Monday at 12 (UTC): asks Ziffr which weeks are filled, runs two grouped COQL queries side by side (read only), adds up the totals per team and owner, sends the figures to the Feed endpoint, and fails the run if Ziffr refuses one. |

## How Zoho CRM is read

| What | How |
|---|---|
| Won | Deals in a won stage (setting `wonStages`, default `Closed Won`) whose `Closing_Date` falls between the quarter's first day and the week's end. |
| Open | Deals in no won and no lost stage (`lostStages`, default `Closed Lost` and `Closed Lost to Competition`) with a `Closing_Date` in the quarter. Open deals without one are not counted. |
| Amount | `Amount`, summed by Zoho itself (`SUM(Amount) ... GROUP BY Owner`), so no deal reaches n8n, only a total per owner. |
| Currency | Zoho adds up each deal in its own currency. If your Zoho has more than one, set `currency`: the totals are then grouped by currency too, and one in another currency stops the run rather than send a mixed sum. Leave it empty when you have one. |
| Owner | `Owner`, a Zoho user id. |
| Size | One query for each of won and open, at most 200 groups; more stops the run. |

The addresses differ by data centre. Set `zohoApiDomain` to yours: `https://www.zohoapis.com` (US), `.eu`, `.in`, `.com.au`, `.jp`, `.ca`, `.com.cn` or `.sa`. Anything else is refused, so the login is never sent elsewhere.

## Set up

<!-- steps:start n8n/zoho-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Zoho use a **user who may read all deals**, ideally one that can only read: n8n's Zoho login asks for wider scopes than the workflow needs (it covers the whole Zoho CRM node), so a read-only Zoho user keeps it from writing. The workflow itself only sends two COQL queries, which read.
2. In the Zoho **API Console** of your data centre (for .eu: `https://api-console.zoho.eu`) choose **Add Client**, then **Server-based Applications**, not a Self Client: n8n's **Connect** button needs a redirect address, so paste n8n's **OAuth Callback URL** there. The workflow needs the scopes `ZohoCRM.modules.deals.READ` and `ZohoCRM.coql.READ`.
3. In Ziffr, install and set up the **Sales forecast** Pack, with a line for each salesperson, or make the Metrics yourself. They must be **weekly**, and their unit should be the currency the template adds up.
4. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
5. Your Feed is already a Submitter of `metric-slug` if you got this file from Ziffr. If you took it from the docs, add the Feed under **Who submits** on each Metric. A person who stays a Submitter is still asked on Monday while the week has no value: take them off to stop that, and keep whoever should be able to correct a figure.
6. In n8n choose **Workflows, Import from file** and pick `zoho-forecast-feed.json`.
7. In n8n add a credential **Zoho OAuth2 API** named `Zoho account` (pick your Data Center, paste the client id and secret, press **Connect**) and choose it in **Read won totals** and **Read open totals**.
8. Open the **Settings** node: your Ziffr address (`https://your-ziffr.example`), `zohoApiDomain` for your data centre (for .eu: `https://www.zohoapis.eu`), your time zone, and the slugs of the Metrics (`metric-slug`). If your stages are named differently, set `wonStages` and `lostStages`, spelled as in Zoho.
9. In n8n add a credential of the type **Header Auth** named `Ziffr Feed Key`: name `Authorization`, value `Bearer ` followed by your Feed Key. Choose it in **What is filled** and **Send to Ziffr**. Keep the key in the credential, never in the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only.
10. For salespeople with their own Metrics, fill in the **Owners** node. Use their Zoho user ids.
11. Press **Test workflow** once on a Monday or Tuesday, compare the figures with Zoho, then switch the workflow on.

On the first run, watch for:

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

The template has run against a real Zoho CRM once. On your own account go in this order:

1. Import `zoho-forecast-feed.json`, fill the **Settings** node and connect the credential as above. In Ziffr, make the Feed with a Feed Key, and put the Key in n8n as the Header Auth credential `Ziffr Feed Key` ([how](crm-forecast-feeds.md#set-up-the-part-in-ziffr)).
2. Run the workflow by hand (**Execute workflow**). Nothing is sent until the two reads have answered.
3. Open **Read won totals** and **Read open totals** in n8n. Look for: an answer with a `data` list (not an error about the scope or the domain); the names `SUM(Amount)` and `COUNT(Amount)`; the `Owner` as an object with an id.
4. Open **Figures** and add up the won deals of this quarter by hand in Zoho (**Deals**, filter by stage and Closing Date). The totals must match.
5. Check the two Metrics in Ziffr show the week's values.

## Limits

- Zoho counts each COQL call against your API credits (one for up to 200 rows); two a week is nothing.
- **One currency** per run when `currency` is set; otherwise the amounts are added as they are.
- The OAuth login stays in n8n; remove the connection in Zoho if it leaks.
