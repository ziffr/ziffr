# Pipedrive sales forecast to Ziffr (Automation Template for a Feed)

One n8n workflow that adds up your Pipedrive deals every Monday and sends the week's **Closed this quarter** and **Pipeline value** to Ziffr through a [Feed](../guides/feeds.md). It is an [Automation Template](../../GLOSSARY.md): a file you import into your own n8n. Read [what the CRM forecast templates have in common](crm-forecast-feeds.md) for the figures, the week, reruns and salespeople.

**No commit and no best case:** Pipedrive's deals have no forecast category, so a person sends those, as the Pack expects.

**Tried against a real n8n and Pipedrive:** not yet — owner to try. The requests are written after Pipedrive's OpenAPI description of API v2, and the workflow's code is tested against made-up answers.

| File | Direction | What it does |
|---|---|---|
| [`pipedrive-forecast-feed.json`](pipedrive-forecast-feed.json) | Pipedrive to Ziffr | Every Monday at 12 (UTC): asks Ziffr which weeks are filled, lists won and open deals (read only, every page), adds them up per team and owner, sends the figures to the Feed endpoint, and fails the run if Ziffr refuses one. |

## How Pipedrive is read

| What | How |
|---|---|
| Won | Deals with the status `won` whose `won_time` (the moment they were marked won) falls between the quarter's first day and the week's end, in your time zone. Only deals changed since the quarter began are listed. |
| Open | All deals with the status `open`; those with an `expected_close_date` in the quarter count. Open deals without that date are not counted, and the output says how many. |
| Amount and currency | `value`. Pipedrive's list does not convert, so every counted deal must be in the currency of the setting `currency`. One deal in another currency stops the run, rather than send a sum that is too low or mixed. |
| Owner | `owner_id`. |
| Pages | 500 deals a page, up to 100 pages (50,000 deals) for each of the two lists. More stops the run. |

**n8n receives whole deals.** Pipedrive's list cannot be cut down to the fields the sums need: each deal comes with its title, the ids of its person and organisation, its custom fields and the rest, which may hold personal data. Only the totals are sent to Ziffr, but n8n can keep all of it in its saved runs: turn that off, or delete old runs, as [What n8n keeps](crm-forecast-feeds.md#what-n8n-keeps) says. Archived and deleted deals are not counted.

## Set up

<!-- steps:start n8n/pipedrive-forecast (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Pipedrive take the **API token** of a user who **sees all deals** (Personal preferences, API). Pipedrive cannot limit a token to reading: it can do what its user can. Use a user with as few rights as will still see the deals. The workflow only sends `GET` requests.
2. In Ziffr, install and set up the **Sales forecast** Pack, with a line for each salesperson, or make the Metrics yourself. They must be **weekly**, and their unit should be the currency the template adds up.
3. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
4. Your Feed is already a Submitter of `metric-slug` if you got this file from Ziffr. If you took it from the docs, add the Feed under **Who submits** on each Metric. A person who stays a Submitter is still asked on Monday while the week has no value: take them off to stop that, and keep whoever should be able to correct a figure.
5. In n8n choose **Workflows, Import from file** and pick `pipedrive-forecast-feed.json`.
6. Open the **Settings** node: your Ziffr address (`https://your-ziffr.example`), your deals' currency (such as `EUR`), your time zone, and the slugs of the Metrics (`metric-slug`; after setting up the Pack usually `closed-this-quarter` and `pipeline-value`).
7. In n8n add a credential of the type **Header Auth** named `Pipedrive API Token`: name `x-api-token`, value the token. Choose it in **Read won deals** and **Read open deals**. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter `api.pipedrive.com`.
8. In n8n add a credential of the type **Header Auth** named `Ziffr Feed Key`: name `Authorization`, value `Bearer ` followed by your Feed Key. Choose it in **What is filled** and **Send to Ziffr**. Keep the key in the credential, never in the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only.
9. For salespeople with their own Metrics, fill in the **Owners** node. Use their Pipedrive user ids.
10. Press **Execute workflow** once on a Monday or Tuesday, compare the figures with your CRM, and activate the workflow.

On the first run, watch for:

- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare **Closed this quarter** and **Pipeline value** in Ziffr with your CRM's own report. A difference usually means a different time zone, currency or visibility of deals.
- The first run lists the ids that have deals in the output of **Figures**, which is how you find a salesperson's id.
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric.
- Compare the totals with Pipedrive's own report.

<!-- steps:end -->

## Limits

- **One currency.** For several, convert in the node **Figures** with your own rates, or send the figures another way.
- The token stays in n8n; make a new one in Pipedrive if it leaks.
