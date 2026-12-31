# Automation Templates

With an Automation Template you connect Ziffr to another tool without writing code: you import a ready file into n8n or Make. Use one when your numbers already live in another system, or when you want Ziffr's messages in your task list or chat.

The self-install can run the tool for you: [Automation](../../docker/README.md#automation-optional), which runs on n8n. n8n is not part of Ziffr, and you use it under [its own terms](https://docs.n8n.io/sustainable-use-license/). They can change: check the current ones and that your use complies. A template downloaded from that Ziffr already carries an address it can reach.

## Set up a Feed in Ziffr

A template that sends numbers into Ziffr needs a [Feed](../guides/feeds.md) and its Feed Key. You need to be an Owner or Admin.

1. Make the Metrics first, or pick ones you have.
2. Open https://app.ziffr.net/connectors/coming-in/feeds (**Connections → Coming in → Feeds**). With no Feed yet the form is open; otherwise press **New Feed**.
3. Fill in **Name** and keep **What sends the numbers** on **An automation tool (n8n, Make, Zapier)**.
4. Tick the Metrics under **Metrics it may fill (who submits)**. Where your template's guide asks for one, add the **Figure** for a Metric.
5. Under **How often it runs**, choose how often, the time and the **Time zone**.
6. Leave **Create a key now and show it once** ticked and press **Create Feed**.
7. You see the Feed Key. It is shown only once: press **Copy** and keep it secret.
8. Under **Download the file for your tool**, pick your template and import the file (in n8n: **Workflows, Import from file**, in some versions **Import JSON**).
9. If you made a new key while downloading, the file holds it already and there is nothing to paste. Otherwise, in n8n, open the credential named **Ziffr Feed Key: <Feed name>** and paste `Bearer`, a space and the key.

Northwind example: a Feed "Northwind n8n" fills `revenue` and `orders` once a day at 06:00.

### Check the set-up

1. On the Feeds page, press **Check my setup** under the Feed.
2. Read what is ready and what is missing: Metrics the Feed does not submit to yet, the Feed Keys and when each was last used, how the last call ended and when the automation should run.

If you change the schedule later, download the file again and import it: the schedule is written into the file.

## Templates that send numbers to Ziffr

| Your numbers are in | Guide |
|---|---|
| A spreadsheet | [Google Sheets](google-sheets-feed.md), [Microsoft Excel](excel-feed.md), [Airtable](airtable-feed.md), [Notion](notion-feed.md) |
| A form | [Forms to Ziffr](forms-feed.md), [Google Forms](google-forms-feed.md) |
| Payments and shop | [Stripe](stripe-feed.md), [Shopify](shopify-feed.md) |
| A data warehouse | [BigQuery](bigquery-feed.md), [Snowflake](snowflake-feed.md) |
| A CRM | [HubSpot](hubspot-feed.md) |
| A CRM, sales forecast | [What they share](crm-forecast-feeds.md): [HubSpot](hubspot-forecast-feed.md), [Salesforce](salesforce-forecast-feed.md), [Pipedrive](pipedrive-forecast-feed.md), [Attio](attio-forecast-feed.md), [Zoho CRM](zoho-forecast-feed.md) |
| A service desk (ITSM) | [ServiceNow](servicenow-feed.md), [Zendesk](zendesk-feed.md) |
| Shop and billing (subscription numbers) | [Zuora](zuora-feed.md) |
| Accounting and ERP (finance figures) | [NetSuite](netsuite-feed.md) |
| Make or Zapier | [Make](make-feed.md), [Zapier](../guides/zapier.md) |
| Anything else | [Any system to Ziffr](any-feed.md) |

## Templates that work with tasks and messages

[Microsoft To Do](microsoft-todo.md), [Google Tasks](google-tasks.md), [Planner](planner.md), [Asana](asana.md), [Todoist](todoist.md). Slack needs no template: Ziffr's own Slack app sends Tasks with a Done button (see [Slack in detail](../user-guide/06-connecting.md#slack-in-detail)). The messages they use are described in the [Webhooks guide](../guides/webhooks.md).

To fetch a Scheduled Export as soon as it is ready, see [Scheduled Exports](exports.md).

To run a Feed's workflow again when its number did not arrive, see [Run a Feed again](run-feed-again.md).

## Was a template tried for real?

Each guide says whether the template ran against a real account. A trial counts only for the version of the file that was tried.

## Start a flow by a call

Every flow here can be started by calling its webhook, from Ziffr or from any other system. The workflow must be switched on; use the webhook's **Production URL**.

| Flows | Webhook | A call does |
|---|---|---|
| `*-feed.json`, `*-to-ziffr.json` | **Ziffr asks** | The flow's normal run, once. The body is not read, apart from the signature. |
| `*-from-ziffr.json` (tasks, Scheduled Exports) | **Ziffr event** | Handles the message in the body, as when Ziffr sends it. |

A call is accepted with either of these, and with nothing else:

- **The flow's start key**: the header `Authorization: Bearer <startKey>`.
- **Ziffr's Webhook signature** ([how it is made](../guides/webhooks.md)): `x-ziffr-timestamp` (Unix seconds, at most 5 minutes old) and `x-ziffr-signature` (`sha256=` and the hex HMAC-SHA-256 of `<timestamp>.<raw body>`). The secret is `signingSecret` in the node **Start keys**, or for the `from-ziffr` flows the Webhook's signing secret (`secret` in **Settings**). The same signed delivery counts once.

A file downloaded in Ziffr already holds a new random address, start key and (for **Ziffr asks**) signing secret, and its **Start here** note shows them. A file taken from this repository holds placeholders and refuses every call until you set them: long random values of your own, 24 characters or more, and a random path.

**Ziffr asks** answers 200 whether the call was accepted or not; a refused call ends at **Check the call** and nothing else runs. Many calls within a minute end in one run, which starts when the minute has passed. A body over 100 KB is refused when signed.

```sh
curl -X POST "https://your-n8n.example/webhook/ziffr-ask-…" -H "Authorization: Bearer $START_KEY"
```

The `from-ziffr` flows answer 401 to a call they refuse. To send them a message from another system, POST the JSON that Ziffr would send, with the start key: `{"id":"<unique id>","type":"action.created","occurred_at":"<ISO time>","data":{…}}` for tasks (the fields of each event are in the [Webhooks guide](../guides/webhooks.md); examples in `fixtures/`), and `type` `export.ready` or `export.failed` for Scheduled Exports.

## For contributors

- The files `*-from-ziffr.json`, `*-to-ziffr.json` and `*-feed.json` are written by `node scripts/automation-templates/generate.mjs`. Do not edit them by hand: a test fails when a file differs.
- The **Set up** steps of the Feed guides are written in `template-steps.json`; `node scripts/automation-templates/steps-docs.mjs` puts them between the marker lines of each guide (`--check` reports a difference).
- Real trials are recorded in `scripts/automation-templates/trials.json`; `pnpm precheck` fails when a guide claims a trial outside the generated lines.

## When something changes

Every Feed template that reads a system runs on a schedule. Each also carries a second way in, switched off: a webhook ("Something changed") the source calls when something changed. The workflow then reads everything again, as on the schedule, so a call never carries a figure. The note "How it updates" in the file says what to set up in the source.

- **On a schedule**: only the schedule node is on. **When something changes**: switch on "Something changed", switch off the schedule node. **Both**: both on.
- The source proves itself with a password you make (the n8n credential "Ziffr change call") or with its signature (Stripe, Shopify). A call without it does nothing.
- Many calls within a minute end in one read.
- On a self-hosted n8n of your own, the Stripe and Shopify signature checks and the Airtable ping check need `NODE_FUNCTION_ALLOW_BUILTIN=crypto`. Ziffr's own Automation has it set.
- How the address becomes reachable: [docker/README.md](../../docker/README.md#reaching-the-webhooks).
- Moving a workflow to another n8n: keep that one's path and secret, and change the address in the source.

The change triggers follow each vendor's documentation and are not tried on a real account of any source. Airtable and Attio have change paths of their own, described in their guides.
