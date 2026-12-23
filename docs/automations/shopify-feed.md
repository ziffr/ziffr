# Shopify to Ziffr (Automation Template for a Feed)

One n8n workflow that reads your Shopify shop once a month and sends three figures to Ziffr as values of your Metrics: **orders**, **total sales** and **new customers**. It is an [Automation Template](../../GLOSSARY.md): a file in this repository that you import into your own n8n. Ziffr never runs it and never holds your Shopify access token; the Feed Key it sends with lives in an n8n credential. It sends through a [Feed](../guides/feeds.md), the same way as the [Stripe](stripe-feed.md) template, and is built on the same shared steps and tested by the same checks.

**Ziffr keeps a record of numbers; it does not calculate them.** The workflow does not read your orders, does not leave out test or cancelled orders, does not add up revenue and does not check currencies. It asks Shopify for figures that Shopify has already worked out, and sends them as they are. What Shopify's report counts as an order or as sales is what you get.

<!-- tried:start n8n/shopify (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

**How far it was checked:** Until it has run, treat the numbers of the first run as unchecked and compare them with Shopify's own reports.

| File | Direction | What it does |
|---|---|---|
| [`shopify-feed.json`](shopify-feed.json) | Shopify to Ziffr | On the 1st of every month at 9 (UTC): asks Ziffr which months are filled, asks Shopify's sales report (ShopifyQL, read only) for the month's orders and total sales and Shopify's customer count for the month's new customers, sends them to the Feed endpoint, and fails the run if Ziffr refuses one. |

## The figures

All three are for the **month that has just ended** (the run on 1 November sends the values for 1 October), so each Metric gets one value a month. A month that already has a value is not sent again, so a rerun never overwrites, adds to or doubles it. Make the Metrics **monthly**.

| Figure | Where it comes from |
|---|---|
| Orders | `orders` of Shopify's `sales` report (`FROM sales SHOW orders, total_sales SINCE … UNTIL …`), worked out by Shopify. |
| Total sales | `total_sales` of the same report: Shopify's own definition (gross sales less discounts and returns, plus shipping and taxes), in the shop's own currency. Ziffr stores a plain number, so name the currency in the Metric's name or unit. |
| New customers | Shopify's `customersCount` for customers created in the month. It must be exact; if Shopify gives only a lower bound, the run fails. |

## What is not covered

- **No other figure.** Refund totals, average order value, orders by product or channel, gross margin and anything else Shopify's report can show are not sent. To get one, ask for a template of its own.
- **Test and cancelled orders** are treated the way Shopify's sales report treats them; this workflow neither adds nor removes any. Check Shopify's report definition if it matters to you.
- **No per-order data.** The workflow never reads an order, a customer, a name or an address; only the three numbers pass through.
- **Days follow the shop.** ShopifyQL reads the whole days of the month in the shop's time zone; the customer count uses UTC month limits. The two can differ by some hours at the edge of a month.
- **Past months are not filled.** Use the assistant text on a Metric ("Fill past periods with my assistant…") or a sheet for the history.

## What it needs

- **Scopes:** `read_reports` (for the ShopifyQL report) and `read_customers` (for the customer count), and nothing else.
- **Plan:** the sales report through the Admin API is Shopify's analytics feature. Shopify decides which plans and apps may use it and may also treat reports as protected customer data for the app. Not checked against a real shop: if Shopify refuses, the run fails with Shopify's message and sends nothing. In that case leave the orders and sales slugs empty and use only the new customers figure, which needs only `read_customers`.

## Set up

<!-- steps:start n8n/shopify (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Shopify open **Settings, Apps and sales channels, Develop apps** (the shop owner may have to allow custom app development first): create an app, and under **Configuration, Admin API integration** give it the scopes **read_reports** and **read_customers** and nothing else. Install it and copy the **Admin API access token**: it is shown once.
2. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
3. Make the Metrics (monthly, any names). This file fills `metric-slug`.
4. In n8n choose **Workflows, Import from file** and pick `shopify-feed.json`.
5. Open the **Settings** node: your shop's name (the part of `your-shop.myshopify.com` before `.myshopify.com`, not the address you show customers), and the slug of each Metric (`metric-slug`; leave a figure's slug empty to skip it).
6. In n8n add a credential of the type **Header Auth** named `Shopify Access Token`: name `X-Shopify-Access-Token`, value the Admin API access token. Choose it in both **Read** nodes.
7. In n8n open the credential `Ziffr Feed Key: your Feed`, which the file already holds on the nodes that talk to Ziffr (the note **Start here** in it says the same). Paste your Feed Key as `Bearer ` followed by the key. Keep the key in the credential, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only. If you took the file from the docs and it has no such credential, choose **Create new credential**, name it `Authorization` and use the same value.
8. Press **Execute workflow** once, in the first days of the month: the values are for the last whole month. Then activate the workflow.
9. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures go out with the same key, so nothing is counted twice.
- If a **Read** node says access is denied, check the two scopes of the app.

<!-- steps:end -->

## Limits

- **A refused value fails the run**, so n8n shows it as failed. Last month has no value yet, so it is an Import: it is recorded without the Unusual Value check. Look at the first run's numbers yourself.
- **The access token can only read reports and customer counts**, and it stays in n8n. The Feed Key can write values for its Feed's Metrics and nothing else. Both are secrets: if one leaks, revoke it (Shopify: uninstall the app or rotate the token; Ziffr: **Connectors → Coming in → Feeds**).
- **Shopify can change.** The template names an API version in its address (`2026-07`); Shopify supports each version for about a year, so after that import the workflow again from this repository or change the version in the two Read nodes. A template that stops working is fixed by a pull request.
