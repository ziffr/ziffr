# Shopify to Ziffr (Automation Template for a Feed)

One n8n workflow that reads your Shopify shop once a month and sends three figures to Ziffr as values of your Metrics: **orders**, **revenue** and **new customers**. It is an [Automation Template](../../GLOSSARY.md): a file in this repository that you import into your own n8n. Ziffr never runs it and never holds your Shopify access token; the Feed Key it sends with lives in an n8n credential. It sends through a [Feed](../guides/feeds.md), the same way as the [Stripe](stripe-feed.md) template, and is built on the same shared steps and tested by the same checks.

**Tried against a real n8n and Shopify shop:** not tried against a real account yet. A test against a real shop is planned; until it has run, treat the numbers of the first run as unchecked and compare them with Shopify's own reports. Whoever tries it first, please say so in the pull request.

| File | Direction | What it does |
|---|---|---|
| [`shopify-feed.json`](shopify-feed.json) | Shopify to Ziffr | On the 1st of every month at 9 (UTC): asks Ziffr which months are filled, reads the month's orders and counts the month's new customers (read only), works out the three figures for the month that has just ended, sends them to the Feed endpoint, and fails the run if Ziffr refuses one. |

## The figures

All three are for the **month that has just ended** (UTC; the run on 1 November sends the values for 1 October), so each Metric gets one value a month. A month that already has a value is not sent again, so a rerun never overwrites, adds to or doubles it. Make the Metrics **monthly**.

| Figure | How it is worked out |
|---|---|
| Orders | The number of orders created in the month, without test orders and without cancelled orders. |
| Revenue | The sum of those orders' **current total** (Shopify's "current total price": with tax and shipping, after discounts, returns and refunds), **in the shop's own currency**: a shop that sells in euros gives euros. Ziffr stores a plain number, so name the currency in the Metric's name or unit. |
| New customers | Shopify's count of customers created in the month. It must be exact; if Shopify gives only a lower bound, the run fails. |

How **refunds** and **test orders** are treated, in plain words:

- **Test orders** (orders made with Shopify's Bogus Gateway or a payment provider in test mode) are left out of orders and revenue.
- **Cancelled orders** are left out of both.
- **Refunds and returns** lower the revenue of the month the order was made in, not the month the money was paid back, because the figure is the order's current total. So a month's revenue can change later when a refund is made; Ziffr keeps the value the run sent, since a filled month is not sent again. An order that was refunded in full but not cancelled still counts as an order, with a total of 0.
- Draft orders, and orders made by an app that Shopify does not show to yours, are not read.

## Set up

1. In Shopify, **Settings → Apps and sales channels → Develop apps** (the shop owner may have to allow custom app development first): create an app, and under **Configuration → Admin API integration** give it the scopes **read_orders** and **read_customers** and nothing else. Install it and copy the **Admin API access token** (shown once).
2. In Ziffr, **Connectors → Coming in → Feeds**: make a Feed, and make a Feed Key for it with an end date within a year. Copy the key (shown once).
3. Make the Metrics (monthly, any names), and on each open **Who submits** and add the Feed.
4. In n8n, import `shopify-feed.json` (**Workflows → Import from file**), or get it from Ziffr with your address already in it (**Fill from n8n** on a Metric or after **Set up from a Pack**).
5. Open the **Settings** node: your Ziffr address, your shop's name (the part of `your-shop.myshopify.com` before `.myshopify.com`, not the address you show customers), and the slug of each Metric (the slug is in the Metric's address; leave a figure's slug empty to skip it). Leave `allOrders` as it is unless you have the access described under Limits (then write `yes`).
6. Add a credential of the type **Header Auth** named `Shopify Access Token`: name `X-Shopify-Access-Token`, value the Admin API access token. Choose it in both **Read** nodes.
7. Add a credential of the type **Header Auth** named `Ziffr Feed Key`: name `Authorization`, value `Bearer ` followed by your key. Choose it in **What is filled** and **Send to Ziffr**. Keep the key in the credential, never in the workflow, so that you can share the workflow.
8. Press **Execute workflow** once, in the first days of the month: the values are for the last whole month. Then activate the workflow.

## Limits

- **It reads at most 12,500 orders a month** (50 pages of 250). If Shopify lists more, the run fails and sends nothing, rather than send a number that is too low.
- **Shopify shows an app only the last 60 days of orders** unless Shopify has given it the `read_all_orders` access (which Shopify restricts to apps with a need for it). The scheduled run, on the 1st, is always within that. A manual run made when the month's start is more than 58 days ago fails with a message saying so, instead of sending a number that is too low. If you have the access, set `allOrders` to `yes`.
- **Times are UTC.** The month is the same wherever your n8n runs, but it may differ by some hours from the month in your shop's reports if the shop's time zone is not UTC. An order made late on the 31st in your time zone may fall in the next month here.
- **One currency.** Revenue is in the shop's currency. If the orders show more than one, the run fails.
- **Past months are not filled.** Use the assistant text on a Metric ("Fill past periods with my assistant…") or a sheet for the history.
- **A refused value fails the run**, so n8n shows it as failed. Last month has no value yet, so it is an Import: it is recorded without the Unusual Value check. Look at the first run's numbers yourself.
- **The access token can only read orders and customers**, and it stays in n8n. The Feed Key can write values for its Feed's Metrics and nothing else. Both are secrets: if one leaks, revoke it (Shopify: uninstall the app or rotate the token; Ziffr: **Connectors → Coming in → Feeds**).
- **Only the three numbers leave Shopify's side.** The workflow reads each order's total, whether it is a test and whether it is cancelled; no order, customer, name or address is sent to Ziffr.
- **Shopify can change.** The template names an API version in its address (`2026-07`); Shopify supports each version for about a year, so after that import the workflow again from this repository or change the version in the two Read nodes. A template that stops working is fixed by a pull request.
