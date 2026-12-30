# Stripe to Ziffr (Automation Template for a Feed)

This n8n workflow reads your Stripe subscriptions once a month and records monthly recurring revenue, subscribing customers and cancelled customers in Ziffr. Use it when your subscriptions are billed through Stripe.

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Ziffr never runs it and never holds your Stripe key. It sends through a [Feed](../guides/feeds.md), with a Feed Key that you keep in an n8n credential (a file downloaded in Ziffr with a new key holds the key itself, so do not share that file).

<!-- tried:start n8n/stripe (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`stripe-feed.json`](stripe-feed.json) | Stripe to Ziffr | On the 1st of every month at 9 (UTC): asks Ziffr which months are filled, reads the subscriptions (read only), works out the three figures for the month that has just ended, sends them, and fails the run if Ziffr refuses one. |

## The figures

All three are for the month that has just ended (the run on 1 November sends values for 1 October). Make the Metrics **monthly**. A month that already has a value is never sent again.

| Figure | How it is worked out |
|---|---|
| Monthly recurring revenue | The plain recurring prices of every `active` or `past_due` subscription: amount times quantity, brought to one month (a week is 52/12 of a month, a year a twelfth), in the one currency you name, in whole units (euros, not cents). Discounts, coupons, tax and one-off charges are not counted. |
| Customers | Different customers with an `active` or `past_due` subscription. A trial is not yet a customer. |
| Customers who cancelled | Customers whose subscription ended that month (for "cancel at end of period", the day it ended) and who have no subscription now. Cancelling one plan and keeping another does not count. |

Tiered, volume and metered prices, prices in another currency and prices without a fixed interval are left out of revenue, and the run's output says how many. Their customers still count. For several currencies, import the file once per currency and name another Metric.

Only the three numbers leave your n8n: no customer, email or amount of a single customer is sent. A Northwind subscription business would name its monthly Metrics for revenue, customers and cancellations in **Settings**.

## Set up

First [create the Feed in Ziffr](README.md#set-up-a-feed-in-ziffr) and add it under **Who submits** of each Metric. Then:

<!-- steps:start n8n/stripe (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Stripe open **Developers, API keys, Create restricted key**: give it **read** access to **Subscriptions** and nothing else. Never use a secret key with write access.
2. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
3. Make the Metrics (monthly, any names). This file fills `metric-slug`.
4. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `stripe-feed.json`.
5. Open the **Settings** node: the slug of each Metric (`metric-slug`; leave a figure's slug empty to skip it) and the currency, three letters such as `eur`.
6. Add the credential **Stripe API** (the restricted key) in n8n and choose it in both **Read** nodes.
7. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
8. Press **Execute workflow** once: whatever the day, the values are for the last whole month. Then activate the workflow (newer n8n: **Publish**).
9. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures are not recorded a second time, so nothing is counted twice.
- Prices the template cannot add up (tiered, metered, another currency) are left out of the revenue, and the run's output says how many: look at it.

<!-- steps:end -->

## Limits

- It reads at most 5,000 current and 5,000 cancelled subscriptions, counting every cancellation ever made. Beyond that, or if a subscription has more items than Stripe lists with it, the run fails and sends nothing instead of a number that is too low.
- Past months are not filled. On a Metric, **Fill past periods with my assistant…** gives you a text for the history, or use a sheet.
- A refused value fails the run. Last month had no value yet, so it is an Import without the Unusual Value check: look at the first numbers yourself.
- The restricted Stripe key can only read subscriptions and stays in n8n. The Feed Key can only write values. If one leaks, revoke it (Stripe: the key; Ziffr: **Connections**, **Coming in**, **Feeds**).
- If a newer Stripe API version asks for other settings, import the file again or fix the node.

## Related

[Feeds](../guides/feeds.md) · [All Automation Templates](README.md)
