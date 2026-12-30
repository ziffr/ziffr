# HubSpot to Ziffr (Automation Template for a Feed)

This n8n workflow asks HubSpot once a month how many deals were won and how many contacts were created, and records both counts in Ziffr. Use it when those two numbers are all you need; for pipeline and forecast figures use [HubSpot forecast](hubspot-forecast-feed.md).

It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Ziffr never runs it and never holds your HubSpot login. It sends through a [Feed](../guides/feeds.md), with a Feed Key that you keep in an n8n credential (a file downloaded in Ziffr with a new key holds the key itself, so do not share that file).

<!-- tried:start n8n/hubspot (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

An earlier version was tried on 2026-12-28 against a HubSpot developer or test account, through n8n into a test Ziffr (next.ziffr.net). This version has not been. The whole flow ran: it read from the source and sent to Ziffr.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`hubspot-feed.json`](hubspot-feed.json) | HubSpot to Ziffr | On the 1st of every month at 9 (UTC): asks Ziffr which months are filled, asks HubSpot's search for the two totals (read only), sends them for the month that has just ended, and fails the run if Ziffr refuses one. |

## The figures

| Figure | How it is counted |
|---|---|
| Deals won | Deals that are closed won (`hs_is_closed_won`) with a close date in that month. |
| New contacts | Contacts created in that month. |

Both are for the month that has just ended, in UTC: the run on 1 November sends the values for 1 October. Make the Metrics **monthly**; a Metric of another period refuses the value. A month that already has a value is never sent again, so a rerun does not double it.

Only HubSpot's totals are read: the template asks for one record id and reads the count, so no name, email or amount reaches n8n.

Northwind would point these at its Metrics `deals-closed` and `new-customers`, if those are monthly in its Workspace.

## Set up

First [create the Feed in Ziffr](README.md#set-up-a-feed-in-ziffr) and add it under **Who submits** of each Metric. Then:

<!-- steps:start n8n/hubspot (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In HubSpot open **Settings, Integrations, Private Apps, Create a private app**, with the scopes `crm.objects.deals.read` and `crm.objects.contacts.read` and no other. Copy its access token.
2. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
3. Make the Metrics (monthly, any names). This file fills `metric-slug`.
4. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `hubspot-feed.json`.
5. Open the **Settings** node: the slug of each Metric (`metric-slug`; leave a figure's slug empty to skip it).
6. Add the credential **HubSpot App Token** (the private app's token) in n8n and choose it in both **Count** nodes.
7. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
8. Press **Execute workflow** once. In Ziffr the Metrics show last month's values, from "Feed". Then activate the workflow (newer n8n: **Publish**).
9. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures are not recorded a second time, so nothing is counted twice.
- Compare the counts with a HubSpot report for the same month.

<!-- steps:end -->

## Limits

- Two figures only. For deal value or a team's own numbers, change the filters in the **Count** nodes, or use a sheet.
- Past months are not filled. On a Metric, **Fill past periods with my assistant…** gives you a text for the history.
- A refused value fails the run. Last month had no value yet, so it is an Import without the Unusual Value check: look at the first numbers yourself.
- The HubSpot private app can only read deals and contacts and its token stays in n8n. The Feed Key can only write values. If one leaks, revoke it (HubSpot: the app's token; Ziffr: **Connections**, **Coming in**, **Feeds**).
- If HubSpot changes its search API, import the file again or fix the node.

## Related

[Feeds](../guides/feeds.md) · [HubSpot forecast](hubspot-forecast-feed.md) · [All Automation Templates](README.md)
