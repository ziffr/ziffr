# HubSpot sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that adds up your HubSpot deals every Monday and sends the week's **Closed this quarter** and **Pipeline value**, and if you like **Commit** and **Best case**, to Ziffr through a [Feed](../guides/feeds.md). It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Read [what the CRM forecast templates have in common](crm-forecast-feeds.md) for the figures, the week, reruns and salespeople.

**Tried against a real n8n and HubSpot:** not yet — owner to try. The requests are written after HubSpot's API documentation (2026-09), and the workflow's code is tested against made-up answers.

| File | Direction | What it does |
|---|---|---|
| [`hubspot-forecast-feed.json`](hubspot-forecast-feed.json) | HubSpot to Ziffr | Every Monday at 12 (UTC): asks Ziffr which weeks are filled, searches the quarter's won and open deals (read only, every page), adds them up per team and owner, sends the figures to the Feed endpoint, and fails the run if Ziffr refuses one. |

## How HubSpot is read

| What | How |
|---|---|
| Won | Deals with `hs_is_closed_won` and a close date from the quarter's first day to the week's end. |
| Open | Deals that are not closed (`hs_is_closed` is false) with a close date in the quarter. |
| Amount | `amount_in_home_currency`: the amount in your company currency, converted by HubSpot. A deal in another currency without it stops the run. |
| Owner | `hubspot_owner_id`. |
| Category | `hs_manual_forecast_category`: `COMMIT` is commit; `BEST_CASE` and `MOST_LIKELY` are added for best case. |

HubSpot keeps a close date with a time of day. The template counts it in your `timeZone`. If deals on the first or last day of a quarter fall on the wrong side, compare with HubSpot and set `timeZone` to the zone your HubSpot dates are stored in, such as `UTC`.

Forecast categories can differ between accounts. When commit or best case is asked for, the template first reads which categories yours has and stops if `COMMIT` or `BEST_CASE` is not one, listing those it found. Change `COMMIT` and `UPSIDE` at the top of the node **Figures** to match.

## Set up

<!-- steps:start n8n/hubspot-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In HubSpot make a **service key** (or a private app, which HubSpot now calls a legacy app) with the one scope `crm.objects.deals.read`. Copy its token.
2. In Ziffr, install and set up the **Sales forecast** Pack, with a line for each salesperson, or make the Metrics yourself. They must be **weekly**, and their unit should be the currency the template adds up.
3. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
4. Your Feed is already a Submitter of `metric-slug` if you got this file from Ziffr. If you took it from the docs, add the Feed under **Who submits** on each Metric. A person who stays a Submitter is still asked on Monday while the week has no value: take them off to stop that, and keep whoever should be able to correct a figure.
5. In n8n choose **Workflows, Import from file** and pick `hubspot-forecast-feed.json`.
6. Open the **Settings** node: your Ziffr address (`https://your-ziffr.example`), your time zone, and the slugs of the Metrics (`metric-slug`). After setting up the Pack they are usually `closed-this-quarter`, `pipeline-value`, `commit` and `best-case`; leave commit and best case as they are to skip them.
7. Add the credential for the token in n8n (**HubSpot App Token**; newer n8n versions call it **HubSpot Service Key**) and choose it in **Read won deals**, **Read open deals** and **Read forecast categories**.
8. In n8n add a credential of the type **Header Auth** named `Ziffr Feed Key`: name `Authorization`, value `Bearer ` followed by your Feed Key. Choose it in **What is filled** and **Send to Ziffr**. Keep the key in the credential, never in the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only.
9. For salespeople with their own Metrics, fill in the **Owners** node. The id is HubSpot's owner id; HubSpot's Owners API says who each one is.
10. Press **Execute workflow** once on a Monday or Tuesday, compare the figures with your CRM, and activate the workflow.

On the first run, watch for:

- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare **Closed this quarter** and **Pipeline value** in Ziffr with your CRM's own report. A difference usually means a different time zone, currency or visibility of deals.
- The first run lists the ids that have deals in the output of **Figures**, which is how you find a salesperson's id.
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric.
- If commit or best case is asked for and HubSpot's forecast categories differ from `COMMIT` and `UPSIDE`, the run stops and lists the ones it found: change them at the top of the node **Figures**.

<!-- steps:end -->

## Limits

- A search hands out at most **10,000 deals**. With more won or open deals in a quarter, the run fails and sends nothing.
- HubSpot's search can lag a few moments behind a change.
- The token can read every deal of the account. It stays in n8n; revoke it in HubSpot if it leaks.
