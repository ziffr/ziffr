# Zoho CRM sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that asks Zoho CRM for deal totals every Monday and sends the week's **Closed this quarter** and **Pipeline value** to Ziffr through a [Feed](../guides/feeds.md). It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Read [what the CRM forecast templates have in common](crm-forecast-feeds.md) for the figures, the week, reruns and salespeople.

**No commit and no best case:** Zoho CRM has no forecast category that maps to them cleanly, so a person sends those, as the Pack expects.

**Tried against a real n8n and Zoho CRM:** not yet. The queries are written after Zoho's COQL description (API v7), and the workflow's code is tested against made-up answers. Two things to look at on the first run: that the totals come back under the names `SUM(Amount)`, `COUNT(Amount)` and `COUNT(Stage)`, and that the owner of a group comes as an id.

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

1. In Zoho, use a user who may **read all deals**. The workflow only sends the two `POST` queries of COQL, which read.
2. Do [the part in Ziffr](crm-forecast-feeds.md#set-up-the-part-in-ziffr).
3. In n8n, import `zoho-forecast-feed.json` (**Workflows → Import from file**), or get it from Ziffr with your address in it (**Fill from n8n**).
4. **Settings** node: your Ziffr address, `zohoApiDomain` (see above), your time zone, the slugs of the Metrics (after setting up the Pack usually `closed-this-quarter` and `pipeline-value`), and if your stages are named differently `wonStages` and `lostStages` (names separated by commas, spelled as in Zoho).
5. Connect n8n to Zoho (the exact steps are in [Connect n8n to Zoho CRM](#connect-n8n-to-zoho-crm) below), then choose the credential `Zoho account` in **Read won totals** and **Read open totals**.
6. For salespeople with their own Metrics, fill in the **Owners** node with their Zoho user ids. A first run lists the ids that have deals in the output of **Figures**.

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

This template has not run against a real Zoho account yet, so go in this order:

1. Import `zoho-forecast-feed.json`, fill the **Settings** node and connect the credential as above. In Ziffr, make the Feed with a Feed Key, and put the Key in n8n as the Header Auth credential `Ziffr Feed Key` ([how](crm-forecast-feeds.md#set-up-the-part-in-ziffr)).
2. Run the workflow by hand (**Execute workflow**). Nothing is sent until the two reads have answered.
3. Open **Read won totals** and **Read open totals** in n8n. Look for: an answer with a `data` list (not an error about the scope or the domain); the names `SUM(Amount)`, `COUNT(Amount)` and `COUNT(Stage)`; the `Owner` as an id. If a name differs, tell us what you see; the **Figures** node is the one to adjust.
4. Open **Figures** and add up the won deals of this quarter by hand in Zoho (**Deals**, filter by stage and Closing Date). The totals must match.
5. Check the two Metrics in Ziffr show the week's values.

## Limits

- Zoho counts each COQL call against your API credits (one for up to 200 rows); two a week is nothing.
- **One currency** per run when `currency` is set; otherwise the amounts are added as they are.
- The OAuth login stays in n8n; remove the connection in Zoho if it leaks.
