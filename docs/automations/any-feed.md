# Any system to Ziffr (Automation Template for a Feed)

One n8n workflow with everything on the Ziffr side done, so that only your own system's side is left to you: you put your system's nodes in one marked place and hand over plain rows. It is an [Automation Template](../../GLOSSARY.md): a file in this repository that you import into your own n8n. Ziffr never runs it and never holds your system's login; the Feed Key it sends with lives in an n8n credential. It sends through a [Feed](../guides/feeds.md), the same way as a program written with `@ziffr/feed-kit`. Use it when your system is not one of the other templates (Google Sheets, Excel, Stripe, HubSpot, BigQuery, Snowflake).

<!-- tried:start n8n/any (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

**How far it was checked:** The Code nodes are tested against fixtures; the workflow itself has not been opened in n8n.

| File | Direction | What it does |
|---|---|---|
| [`any-feed.json`](any-feed.json) | Your system to Ziffr | Every day at 9 (UTC) as shipped (the file Ziffr makes for a Feed runs at the Feed's own time): asks Ziffr which periods are filled, runs your nodes, checks and shapes the rows, sends them to the Feed endpoint, waits and tries again when Ziffr is down, and fails the run with the reason when a value is refused. |

## The rows

The node **Figures**, after your own nodes, must hand over plain rows and nothing else:

| Field | Meaning |
|---|---|
| `metric` | The Metric's slug (in the Metric's address): lower case letters, digits and hyphens. |
| `value` | A number. |
| `period` | Optional: the period's first day as `YYYY-MM-DD`. Without it the row is for the current period. A past period that already has a value is left out. |

At most 500 rows go in one run. A row Ziffr would refuse (not a slug, not a number, a period that is not a date) is skipped and reported, not sent. As shipped, **Figures** passes on rows that already have a `metric` and a `value`, and when there are none it sends one example row for the Metric named in Settings, so the workflow runs from end to end the first time. Make your Metric match the period you send: a monthly Metric refuses a value for a day.

## Set up

<!-- steps:start n8n/any (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once, and it is never in the file.
2. Make the Metrics (`metric-slug`) and let them take values from the Feed.
3. In n8n choose **Workflows, Import from file** and pick `any-feed.json`.
4. Open the **Settings** node: the slug of the Metric (`metric-slug`). Add a line for each further Metric if you want to use it in your own code.
5. Replace the node **Put your system here** with your own nodes: read your system, read only, with its login in an n8n credential. Then edit the code of **Figures** to turn what was read into rows, or let your last node output `metric` and `value` fields.
6. In n8n open the credential `Ziffr Feed Key: your Feed`, which the file already holds on the nodes that talk to Ziffr (the note **Start here** in it says the same). Paste your Feed Key as `Bearer ` followed by the key. Keep the key in the credential, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only. If you took the file from the docs and it has no such credential, choose **Create new credential**, name it `Authorization` and use the same value.
7. Press **Execute workflow** once. Then activate the workflow, and change the schedule if every day at 9 is not what you want.
8. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- In Ziffr each Metric shows its value, with the source "Feed".
- An answer 401 means the Feed Key is wrong, ended or revoked. An answer `not_found` or `source` means the Feed is not a Submitter of that Metric: check **Who submits**.
- Running it again is safe: the same figures go out with the same key, so nothing is counted twice.
- Look at the output of **Figures**: each row needs a `metric` that is one of `metric-slug` and a `value` that is a plain number.

<!-- steps:end -->

## The yellow notes

The workflow carries n8n's own yellow notes, so the canvas explains itself:

- **Read me** (top): what the workflow does, the four things to do (Settings, put your system in, the credential for the Feed Key, turn on the schedule) and what it never does (hold your system's login for Ziffr, send anything but rows).
- **Settings**: the Ziffr address and the Metric slug, and where to find them.
- **Put your system here**: read only, the login in an n8n credential, and the shape of the rows, the `period` rule and the limit of 500.
- **What is filled** and **Shape values**: what they do and that you leave them as they are; a row Ziffr would refuse is skipped and reported.
- **Send to Ziffr**: it sends again with the same key for up to about 24 hours, so nothing is recorded twice.
- **Ziffr did not take the values**: the one place a failed delivery ends, and where to wire Slack, mail or an Error Trigger.

The notes hold no key and no real address. Delete them when you no longer need them.

## Limits

- **Your side is yours.** Ziffr checks the rows, not whether your nodes read the right thing: look at the first run's numbers yourself. A first value for a past period is an Import and is recorded without the Unusual Value check.
- **A refused value fails the run**, so n8n shows it as failed.
- **The Feed Key can write values for its Feed's Metrics and nothing else.** If it leaks, revoke it under **Connectors → Coming in → Feeds**.
- **n8n can change.** If a node asks for other settings, import the workflow again from this repository or fix the node.
