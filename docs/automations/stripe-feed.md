# Stripe to Ziffr (Automation Template for a Feed)

One n8n workflow that reads your Stripe subscriptions once a month and sends three figures to Ziffr as values of your Metrics: **monthly recurring revenue**, **customers with a subscription** and **customers who cancelled**. It is an [Automation Template](../../GLOSSARY.md): a file in this repository that you import into your own n8n. Ziffr never runs it and never holds your Stripe key; the Feed Key it sends with lives in an n8n credential. It sends through a [Feed](../guides/feeds.md), the same way as a program written with `@ziffr/feed-kit`.

<!-- tried:start n8n/stripe (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`stripe-feed.json`](stripe-feed.json) | Stripe to Ziffr | On the 1st of every month at 9 (UTC): asks Ziffr which months are filled, reads the subscriptions (read only), works out the three figures for the month that has just ended, sends them to the Feed endpoint, and fails the run if Ziffr refuses one. |

## The figures

All three are for the **month that has just ended** (the run on 1 November sends the values for 1 October), so each Metric gets one value a month. A month that already has a value is not sent again, so a rerun, a manual run on another day or a second Feed never overwrites, adds to or doubles it, whatever the Metric's In-period Aggregation. Make the Metrics **monthly**; a Metric of another period refuses the value.

| Figure | How it is worked out |
|---|---|
| Monthly recurring revenue | Every `active` or `past_due` subscription's plain recurring prices: amount times quantity, brought to one month (a week is 52/12 of a month, a year is a twelfth), in the one currency you name, in whole units (euros, not cents). Discounts, coupons, tax and one-off charges are not counted. |
| Customers | The number of different customers with an `active` or `past_due` subscription. A trial is not yet a customer. |
| Customers who cancelled | Customers whose subscription ended in that month (for one cancelled "at the end of the period", the day it ended, not the day it was asked for) and who have no subscription now. A customer who cancelled one plan and kept another is not counted. |

A price the template cannot add up is left out of the revenue, and the run's output says how many: tiered or volume prices (no single amount), metered prices, prices in another currency, prices without a fixed interval. Customers are still counted. For several currencies, import the workflow again for each and name another Metric.

## Set up

<!-- steps:start n8n/stripe (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Stripe open **Developers, API keys, Create restricted key**: give it **read** access to **Subscriptions** and nothing else. Never use a secret key with write access.
2. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
3. Make the Metrics (monthly, any names). This file fills `metric-slug`.
4. In n8n choose **Workflows, Import from file** and pick `stripe-feed.json`.
5. Open the **Settings** node: the slug of each Metric (`metric-slug`; leave a figure's slug empty to skip it) and the currency, three letters such as `eur`.
6. Add the credential **Stripe API** (the restricted key) in n8n and choose it in both **Read** nodes.
7. In n8n open the credential `Ziffr Feed Key: your Feed`, which the file already holds on the nodes that talk to Ziffr (the note **Start here** in it says the same). Paste your Feed Key as `Bearer ` followed by the key. Keep the key in the credential, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only. If you took the file from the docs and it has no such credential, choose **Create new credential**, name it `Authorization` and use the same value.
8. Press **Execute workflow** once: whatever the day, the values are for the last whole month. Then activate the workflow.
9. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures go out with the same key, so nothing is counted twice.
- Prices the template cannot add up (tiered, metered, another currency) are left out of the revenue, and the run's output says how many: look at it.

<!-- steps:end -->

## Limits

- **It reads at most 5,000 current and 5,000 cancelled subscriptions** (every cancellation ever made is listed, not only last month's, so an account with a long history may reach the limit). If Stripe has more, or a subscription has more items than Stripe lists with it, the run fails and sends nothing, rather than send a number that is too low.
- **Times are UTC.** The workflow runs in UTC, so the month is the same wherever your n8n runs.
- **Past months are not filled.** Use the assistant text on a Metric ("Fill past periods with my assistant…") or a sheet for the history.
- **A refused value fails the run**, so n8n shows it as failed. Last month has no value yet, so it is an Import: it is recorded without the Unusual Value check. Look at the first run's numbers yourself.
- **The restricted key can only read subscriptions**, and it stays in n8n. The Feed Key can write values for its Feed's Metrics and nothing else. Both are secrets: if one leaks, revoke it (Stripe: the key; Ziffr: **Connectors → Coming in → Feeds**).
- **Only the three numbers leave Stripe's side.** No customer, email, id or amount of a single customer is sent to Ziffr.
- **Stripe can change.** If a newer API version asks for other settings, import the workflow again from this repository or fix the node; a template that stops working is fixed by a pull request.
