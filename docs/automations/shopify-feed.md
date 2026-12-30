# Shopify to Ziffr (Automation Template for a Feed)

This n8n workflow reads your Shopify shop once a month and records orders, total sales and new customers in Ziffr. Use it when your shop runs on Shopify and you want those figures next to your other numbers.

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Ziffr never runs it and never holds your Shopify access token. It sends through a [Feed](../guides/feeds.md), with a Feed Key that you keep in an n8n credential (a file downloaded in Ziffr with a new key holds the key itself, so do not share that file).

**Ziffr keeps a record of numbers; it does not calculate them.** The workflow does not read your orders, does not remove test or cancelled orders, does not add up revenue and does not check currencies. It asks Shopify for figures Shopify has already worked out and sends them as they are.

<!-- tried:start n8n/shopify (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

Until it has run for you, treat the first numbers as unchecked and compare them with Shopify's own reports.

| File | Direction | What it does |
|---|---|---|
| [`shopify-feed.json`](shopify-feed.json) | Shopify to Ziffr | On the 1st of every month at 9 (UTC): asks Ziffr which months are filled, asks Shopify's sales report (ShopifyQL, read only) for the month's orders and total sales and its customer count for new customers, sends them, and fails the run if Ziffr refuses one. |

## The figures

All three are for the month that has just ended (the run on 1 November sends values for 1 October). Make the Metrics **monthly**. A month that already has a value is never sent again.

| Figure | Where it comes from |
|---|---|
| Orders | `orders` of Shopify's `sales` report. |
| Total sales | `total_sales` of the same report: Shopify's own definition (gross sales less discounts and returns, plus shipping and taxes) in the shop's currency. Ziffr stores a plain number, so put the currency in the Metric's unit. |
| New customers | Shopify's `customersCount` for customers created in the month. If Shopify only gives a lower bound, the run fails. |

A Northwind web shop would use monthly Metrics such as `orders` and `revenue`.

## What is not covered

- No other figure, such as refunds, average order value, orders by product or margin.
- Test and cancelled orders are treated as Shopify's sales report treats them.
- No order, customer, name or address is read; only the three numbers pass.
- The report counts whole days in the shop's time zone, the customer count uses UTC month limits, so edges can differ by hours.
- Past months are not filled. On a Metric, **Fill past periods with my assistant…** helps with history, or use a sheet.

## What it needs

- The scopes `read_reports` and `read_customers`, nothing else.
- A plan and app that may use Shopify's sales report through the Admin API. Shopify decides this and may treat reports as protected customer data. This was not checked against a real shop. If Shopify refuses, the run fails with Shopify's message and sends nothing: leave the orders and sales slugs empty and send only new customers, which needs only `read_customers`.

## Set up

First [create the Feed in Ziffr](README.md#set-up-a-feed-in-ziffr) and add it under **Who submits** of each Metric. Then:

<!-- steps:start n8n/shopify (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Shopify open **Settings, Apps and sales channels, Develop apps** (the shop owner may have to allow custom app development first): create an app, and under **Configuration, Admin API integration** give it the scopes **read_reports** and **read_customers** and nothing else. Install it and copy the **Admin API access token**: it is shown once.
2. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
3. Make the Metrics (monthly, any names). This file fills `metric-slug`.
4. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `shopify-feed.json`.
5. Open the **Settings** node: your shop's name (the part of `your-shop.myshopify.com` before `.myshopify.com`, not the address you show customers), and the slug of each Metric (`metric-slug`; leave a figure's slug empty to skip it).
6. In n8n add a credential of the type **Header Auth** named `Shopify Access Token`: name `X-Shopify-Access-Token`, value the Admin API access token. Choose it in both **Read** nodes.
7. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
8. Press **Execute workflow** once, in the first days of the month: the values are for the last whole month. Then activate the workflow (newer n8n: **Publish**).
9. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures are not recorded a second time, so nothing is counted twice.
- If a **Read** node says access is denied, check the two scopes of the app.

<!-- steps:end -->

## Limits

- A refused value fails the run. Last month had no value yet, so it is an Import without the Unusual Value check: look at the first numbers yourself.
- The access token can only read reports and customer counts and stays in n8n. The Feed Key can only write values. If one leaks, revoke it (Shopify: uninstall the app or rotate the token; Ziffr: **Connections**, **Coming in**, **Feeds**).
- The template names a Shopify API version (`2026-07`). Shopify supports each for about a year; afterwards import a newer file or change the version in the two Read nodes.

## Related

[Feeds](../guides/feeds.md) · [Stripe](stripe-feed.md) · [All Automation Templates](README.md)
