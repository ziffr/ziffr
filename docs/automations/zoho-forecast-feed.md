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
5. Add a credential of the type **Zoho OAuth2 API** named `Zoho account`, for your data centre, with the scopes `ZohoCRM.coql.READ` and `ZohoCRM.modules.deals.READ` (n8n's own credential may ask for wider ones; choose the narrowest it allows). Choose it in **Read won totals** and **Read open totals**.
6. For salespeople with their own Metrics, fill in the **Owners** node with their Zoho user ids. A first run lists the ids that have deals in the output of **Figures**.

## Limits

- Zoho counts each COQL call against your API credits (one for up to 200 rows); two a week is nothing.
- **One currency** per run when `currency` is set; otherwise the amounts are added as they are.
- The OAuth login stays in n8n; remove the connection in Zoho if it leaks.
