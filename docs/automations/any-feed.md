# Any system to Ziffr (Automation Template for a Feed)

With this n8n workflow you send numbers from any system into your Metrics: Ziffr's side is done, and you add only the nodes that read your system. Use it when there is no template for your system.

An [Automation Template](../../GLOSSARY.md) is a file you import into your own n8n. Ziffr never runs it and never holds your system's login. It sends through a [Feed](../guides/feeds.md).

<!-- tried:start n8n/any (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

| File | Direction | What it does |
|---|---|---|
| [`any-feed.json`](any-feed.json) | Your system to Ziffr | Every day at 9 (UTC) as shipped (the file Ziffr makes for a Feed runs at the Feed's own time): asks Ziffr which periods are filled, runs your nodes, checks the rows, sends them to the Feed, waits and tries again when Ziffr is down, and fails the run with the reason when a value is refused. |

Northwind example: Northwind counts its staff in an HR tool that has no template. The nodes in "Put your system here" read the count and hand over one row for the Metric `headcount`.

## Set up

First [create the Feed in Ziffr](README.md#set-up-a-feed-in-ziffr) and add it under **Who submits** of each Metric. Then:

<!-- steps:start n8n/any (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
2. Make sure the Metrics (`metric-slug`) take values from the Feed (downloading the file in Ziffr does this already).
3. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `any-feed.json`.
4. Open the **Settings** node: the slug of the Metric (`metric-slug`). Add a line for each further Metric if you want to use it in your own code.
5. Replace the node **Put your system here** with your own nodes: read your system, read only, with its login in an n8n credential. Let your last node output the fields `metric` and `value`, and leave **Figures** as it is; only if your rows look different, edit its code. Until there is a row, the run fails and says so: nothing is sent.
6. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
7. Press **Execute workflow** once. Then activate the workflow (newer n8n: **Publish**). The schedule node is named for when it runs: change it there if you want another time.
8. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures are not recorded a second time, so nothing is counted twice.
- Look at the output of **Figures**: each row needs a `metric` that is one of `metric-slug` and a `value` that is a plain number.

<!-- steps:end -->

## Hand over your rows

1. Put your system's nodes in the place marked **Put your system here**. Only read from your system, and keep its login in an n8n credential.
2. End with plain rows in these fields. The node **Figures** takes them from there.

| Field | Meaning |
|---|---|
| `metric` | The Metric's slug (the last part of its address): lower case letters, digits and hyphens. |
| `value` | A number. |
| `period` | Optional: the period's first day as `YYYY-MM-DD`. Without it the row is for the current period. A past period that already has a value is left out. |

3. Press **Execute workflow** once. Until your nodes hand over a row with a `metric` and a `value`, the run fails and says so, and nothing is sent. This also holds later: if your system returns no row, the run fails.

## The yellow notes

The workflow has n8n's yellow notes on the canvas: **Read me** (the whole set-up), **Settings**, **Put your system here**, **What is filled**, **Shape values**, **Send to Ziffr** and **Ziffr did not take the values**. The last one is the single place a failed delivery ends: wire Slack, mail or an Error Trigger there. A file downloaded in Ziffr has **Start here** instead of **Read me**, with one list of what is left. The notes hold no key and no real address, and you may delete them.

## Rules and limits

- At most 500 rows go in one run.
- A row that is not a slug, not a number or has a period that is not a date is skipped and reported, not sent.
- The period must fit the Metric: a monthly Metric refuses a day that is not the first of a month.
- Ziffr cannot tell whether your nodes read the right thing: check the first numbers yourself.
- A first value for a past period is an Import and is recorded without the Unusual Value check.
- A refused value fails the run, so n8n shows it as failed.
- A failed delivery is sent again with the same key for up to about 24 hours, so nothing is recorded twice.
- The Feed Key can write values for its Feed's Metrics and nothing else. If it leaks, revoke it under **Connections → Coming in → Feeds**.
- If n8n changes and a node asks for other settings, import the file again or fix the node.

## Related

- [Set up a Feed](README.md#set-up-a-feed-in-ziffr)
- [Connect any system to Ziffr](../guides/connect-any-system.md)
