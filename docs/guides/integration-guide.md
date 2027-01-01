# Integration guide

Here you can find every way to get numbers into Ziffr and out again, with first steps and an example for each. Use it when you want to connect a person, a system or a tool; the linked guides hold the details.

For the short version, read [Ways in and out](ways-in-and-out.md). In the app, the same choices are under [**Connections**](https://app.ziffr.net/connectors), on the tabs **Channels**, **Coming in** and **Going out**. If you run Ziffr yourself, replace `https://app.ziffr.net` with your own address.

The examples use the Metrics of the demo company Northwind, such as Revenue, Orders, Pipeline value and Trial sign-ups.

## Which way for me

| Your starting situation | Use | Effort |
| --- | --- | --- |
| I type my own numbers | [The screen or Quick add](#the-screen) | Nothing technical |
| Someone without an account knows the number | [Form link](#form-links) | Nothing technical |
| My team lives in Slack, Teams, Telegram or WhatsApp | [Chat apps](#chat-apps) | Low; an Owner or Admin connects the app once |
| I prefer email | [Email](#email) | Nothing technical |
| The numbers are in a sheet I update now and then | [Paste or import a file](#paste-and-file-import) | Nothing technical |
| The numbers are in a sheet or form that keeps changing | [Automation templates](#spreadsheets-and-forms) | A no-code tool |
| The numbers are in a business app (Stripe, Shopify, a CRM) | [Business app templates](#business-apps) | A no-code tool |
| The numbers are in a database or warehouse | [Feed kit](#databases-and-warehouses) | A developer |
| Our own program knows the number | [API or SDK](#your-own-program) | A developer |
| I want an AI assistant to read and record | [AI assistant](#ai-assistants) | Nothing technical |
| Another system must react when something happens | [Webhooks](#webhooks) | A developer or a no-code tool |
| A BI tool or warehouse needs the numbers | [Scheduled Exports](#scheduled-exports) | An Owner or Admin, plus storage or a key |
| A spreadsheet needs live numbers | [Spreadsheet Link](#spreadsheet-links) | Nothing technical |
| People outside must see them | [View Links](#view-links) or [Release Lists](#release-lists) | Nothing technical |

## Before you connect anything

- Every value belongs to a Metric and a period. Without a period, Ziffr takes the current one.
- Ziffr decides sums, not the sender. A Metric's [**How a period's value is made**](../user-guide/06-connecting.md#how-ziffr-reads-a-number-you-send) says whether several numbers add up or the newest wins. Send the number as your system knows it.
- A value can wait for approval, or be refused because its period is locked.
- Each value keeps where it came from, so you can see it in the Metric's history.
- A Nordwind Workspace (shown as "Nordwind Demo") sends nothing to real addresses or chat apps. Try keys, Feeds, assistants and Webhooks in your own Workspace.

## Numbers in: people

### The screen

**For:** anyone with an account who submits to a Metric. **First step:** open [Send a value](https://app.ziffr.net/send).

1. Type the Metric name and the number in **Your value**, such as `Orders 412`, or choose one of **Your Metrics**.
2. Press **Send**. You see "Recorded 412 for Orders" with its period, and **Undo**.

Only Metrics you submit to can be named. Text that fits none records nothing and waits for about a week under **Kept messages**. This is [Quick add](quick-add.md). It also works in a private chat with Ziffr in Telegram, Slack or Teams, and by email to your personal address. An Owner or Admin can switch it off.

Questions that wait for you are on [My schedule](https://app.ziffr.net/schedule), and every Metric has its own page under [Metrics](https://app.ziffr.net/metrics).

### Form links

**For:** people without an account, such as an outside bookkeeper. **Effort:** add the person once. **First step:** on the Metric, add them under **Who submits**.

1. Open the Metric, then **Settings**.
2. Under **Who submits**, choose the person in **Add a person**, press **Add…**, then **Add as Submitter**.
3. Ziffr makes them a form link for this Metric. **Open form link** shows it.
4. They open it, type the number and press **Submit**. No password. They answer for the current period or the one they were asked for.

Example: Greta Lund gets a link for Orders. The page says which period it is for and whether a value is already there, which a new one replaces. After **Submit** it says "Thank you" and offers a note. Anyone who has the link can submit, so it goes to one person only. See [Form links](form-links.md); your own links are on [Coming in → Form links](https://app.ziffr.net/connectors/coming-in/form-links).

### Chat apps

**For:** teams who work in Slack, Microsoft Teams, Telegram or WhatsApp. **First step:** an Owner or Admin connects the app under [Connections](https://app.ziffr.net/connectors).

Ziffr sends a Prompt, you reply with the number, and it is recorded:

> Ziffr: What is Open tickets for this week?
>
> Jonas Brandt: 23

| App | What it needs | Guide |
| --- | --- | --- |
| Slack | An Owner or Admin who may add an app to your Slack workspace | [Slack](slack.md) |
| Microsoft Teams | An Owner or Admin and your Teams administrator. Private chats only; the setup steps are not yet fully confirmed | [Teams](teams.md) |
| Telegram | An Owner or Admin. Each person connects their own Telegram | [Telegram](telegram.md) |
| WhatsApp | A preview, offered only where it is switched on, with your own Meta account | [WhatsApp](whatsapp.md) |

A Nordwind Workspace and the demo never send to Slack or Teams. Start with [Chat apps](chat-apps.md).

### Email

**For:** anyone with an email address. **First step:** nothing, if Ziffr asks you by email: reply with the number.

To send a number that nobody asked for, you need **Quick add** switched on and a Ziffr that can receive email.

1. Open [Your settings → Channels](https://app.ziffr.net/settings/deliveries).
2. Under **By email**, press **Make my address**.
3. Mail that address a line such as `Orders 412`.

A self-hosted Ziffr sends no email until mail is set up; messages wait in the Outbox. See [Email](email.md) and [Quick add](quick-add.md).

### Voice

Use your phone keyboard's dictation in any chat, email or the **Send a value** page. Ziffr gets the text. It does not read voice messages or sound clips.

### AI assistants

**For:** people who work with Claude or another assistant that speaks MCP. **First step:** add the server `https://app.ziffr.net/mcp`. In Claude.ai: **Settings → Connections → Add custom connector**.

Then say, for example: *"Record 14 trial sign-ups for this week in Ziffr."* The assistant works with your own permissions, so it records only for Metrics you submit to. It cannot approve a value or make a View Link. Your connected assistants are under [Your settings → Connected assistants](https://app.ziffr.net/settings/assistants). See [MCP](mcp.md) and [Connecting an assistant](../user-guide/28-your-settings.md#connecting-an-assistant).

An assistant that runs on your computer can use the [`@ziffr/mcp`](../../packages/mcp/README.md) package with an [Access Key](access-keys.md).

## Numbers in: systems

Ziffr never pulls from your system and never holds its credentials. Something on your side sends the numbers.

### Paste and file import

**For:** anyone with a sheet or a CSV file. **Effort:** minutes. **First step:** [Paste values](https://app.ziffr.net/paste-values).

1. Open [Paste values](https://app.ziffr.net/paste-values).
2. Paste the cells into **Cells from your spreadsheet**, or use **Or choose a file** (CSV, Excel or OpenDocument).
3. Press **Read the paste** (a file is read at once). Ziffr shows what every value would do.
4. Untick what you do not want, then press the button that says how many values it records, such as `Record 4 values`.

```text
Metric	2026-09	2026-10
Revenue	118400	124100
Orders	402	431
```

A value that differs much from the usual is marked "unusual" and can wait for approval. At most 2,000 values go in at a time. **Download a template** gives you a CSV that already names your Metrics. For one Metric's history use **Paste history** on its History tab. To create many Metrics from a file, Owners and Admins use **Import** under **Create metric**. See [Paste values from a spreadsheet](../user-guide/11-adding-values.md#paste-values-from-a-spreadsheet).

### Spreadsheets and forms

**For:** a sheet or form that keeps changing. **You need:** your own n8n, an account at the source, and a [Feed and its Feed Key](#feeds-and-feed-keys). **First step:** import a template into n8n.

For example, a Google Sheet holds Units produced by week, and the [Google Sheets template](../automations/google-sheets-feed.md) sends new rows to a Feed. Also available: [Excel](../automations/excel-feed.md), [Google Forms](../automations/google-forms-feed.md) (survey answers added up), [forms via a sheet](../automations/forms-feed.md), [Airtable](../automations/airtable-feed.md) and [Notion](../automations/notion-feed.md).

### Business apps

**For:** numbers that live in another product. **You need:** n8n (or another no-code tool), access to that product, and a Feed Key. **First step:** [Coming in → Feeds](https://app.ziffr.net/connectors/coming-in/feeds), then the Feed's **Send values**.

For example, the HubSpot template adds up open deals and sends Pipeline value. Templates exist for [Stripe](../automations/stripe-feed.md), [Shopify](../automations/shopify-feed.md), [Zuora](../automations/zuora-feed.md) for subscription numbers, [HubSpot](../automations/hubspot-feed.md) and [CRM forecasts](../automations/crm-forecast-feeds.md) (HubSpot, Salesforce, Pipedrive, Attio, Zoho), [ServiceNow](../automations/servicenow-feed.md) and [Zendesk](../automations/zendesk-feed.md) for service desk counts and [NetSuite](../automations/netsuite-feed.md) for finance figures. Most have not yet run against a real account, so check the first run against your own figures. Task apps such as Asana and Todoist have their own [guides](../automations/README.md).

No template for your tool? Use [Any system to Ziffr](../automations/any-feed.md) in n8n, the [Make blueprint](../automations/make-feed.md) (not yet tried), [Zapier](zapier.md) (you copy code into a Webhooks by Zapier step), or [Connect any system](connect-any-system.md). GitHub numbers have their [own guide](github-feed.md).

### Feeds and Feed Keys

The templates above send through a **Feed**: a named way in for one system, which fills only the Metrics that name it under **Who submits**. Only an Owner or Admin makes one.

1. Open [Coming in → Feeds](https://app.ziffr.net/connectors/coming-in/feeds). The form is under **New Feed**.
2. Type a **Name**, such as "Northwind shop", and choose what sends the numbers: an automation tool, or your own program.
3. Tick the Metrics it may fill, such as Orders. For an automation tool, also say how often it runs.
4. Leave **Create a key now and show it once** ticked and press **Create Feed**.
5. Copy the key: it is shown once. You can also make one later with **New Feed Key**, then **Create Feed Key**.
6. Send the values. **Check my setup** helps when nothing arrives.

To add a Metric later, open the Metric's **Settings** and add the Feed under **Who submits**. Send values like this:

```sh skip="needs a Feed Key and a Feed"
curl -X POST https://app.ziffr.net/api/v1/feed/observations \
  -H "Authorization: Bearer $ZIFFR_FEED_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: nightly-2026-12-23" \
  -d '{ "items": [ { "metric": "orders", "value": 438, "period": "2026-12-01" } ] }'
```

```json
{ "results": [ { "metric": "orders", "period": "2026-12-01", "status": "recorded", "imported": false, "detail": "The set replaced this Feed's earlier set." } ] }
```

A Feed made in the app expects each call to carry the full set for a period. The newest call replaces the Feed's own earlier one. `GET /api/v1/feed` lists the Metrics the Feed fills and the periods already filled. A Feed Key ends within a year. See [Feeds](feeds.md).

| Key | Made by | Can do | Use for |
| --- | --- | --- | --- |
| Feed Key | Owner or Admin | Send values to its own Metrics, and list them | An unattended system |
| [Access Key](access-keys.md) | A person with an account | What its scopes and that person allow | Your own scripts and tools |

### Databases and warehouses

**For:** numbers that a query can give. **You need:** a developer, a database login that may read, and a Feed Key. **First step:** [make a Feed](#feeds-and-feed-keys), then describe one query per Metric.

```yaml
# warehouse.yaml
name: warehouse
connection_env: DATABASE_URL
metrics:
  revenue:
    value: |
      select sum(total) from orders
      where paid_at >= :period_start and paid_at < :period_end
```

Run it on your own machine or server with `npx ziffr-feed-sql run warehouse.yaml`. The database credentials stay there. See the [Feed kit for SQL](../../packages/feed-sql/README.md), the [BigQuery](../automations/bigquery-feed.md) and [Snowflake](../automations/snowflake-feed.md) templates and [Fill from a data warehouse](../user-guide/12-managing-metrics.md#fill-from-a-data-warehouse).

### Your own program

**For:** software you write. **Effort:** a developer. **First step:** an Access Key.

1. Open [Your settings → Access Keys](https://app.ziffr.net/settings/keys), type a **Name**, such as "Northwind shop export".
2. Tick what it may do, at least **Submit values**, set **Until**, and press **Create key**. Copy the key: it is shown once.
3. Send a value:

```sh skip="needs a key and real ids in the Workspace"
curl -X POST https://app.ziffr.net/api/v1/metrics/orders/observations \
  -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: orders-2026-11" \
  -d '{ "value": 431, "period": "2026-11-01" }'
```

The answer (201) says what happened:

```json
{ "status": "recorded", "period": "2026-11-01", "value": 431, "detail": "431 orders recorded for Orders, November 2026 (via Access Key)." }
```

The `status` is `recorded` or `awaiting_approval`. The key's owner must submit to the Metric. A note is not a field of this call. Several values go in one call to `POST /api/v1/observations`, which answers with one result for each:

```json
{ "items": [
  { "metric": "orders", "value": 402, "period": "2026-10-01" },
  { "metric": "revenue", "value": 124100, "period": "2026-11-01" }
] }
```

A key with **Create metrics** can also make the Metrics first. Call the API from a server or script: browsers on other sites are not allowed to call it. See [API](api.md), the [API reference](../reference/api.md), the [`@ziffr/sdk`](../../packages/sdk/README.md) package and the [Feed kit](../../packages/feed-kit/README.md) for writing a Feed of your own.

## Numbers out

### Messages and Alerts

**For:** people who should hear about a number without opening Ziffr.

An Alert tells you when a Metric's latest value meets a condition, for example when Open tickets reaches 40.

1. Open the Metric, then **⋯ → Alert me…**.
2. Choose under **Tell me when this Metric**, type the **Value**, and choose **Tell me by**.
3. Press **Set the Alert**.

Your Alerts are listed with their state (such as "waiting") under [Your settings → Alerts](https://app.ziffr.net/settings/alerts). You can hold 20 in a Workspace, at most 5 on one Metric. Choose your channels under [Your settings → Channels](https://app.ziffr.net/settings/deliveries). Workflows send their own messages to the people they name. See [Your Alerts](../user-guide/28-your-settings.md#your-alerts) and [Going out → Messages to people](https://app.ziffr.net/connectors/going-out/messages).

### API

**For:** dashboards of your own, scripts and tools. **First step:** an [Access Key](access-keys.md) with the scope **Read metrics**.

```sh skip="needs a key and real ids in the Workspace"
curl -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" \
  "https://app.ziffr.net/api/v1/metrics/revenue/observations"
```

A key sees what its owner sees, within its scopes. Lists come in pages, and calls are limited per minute. See [API](api.md).

### MCP

**For:** questions in plain words. **First step:** connect your assistant as in [AI assistants](#ai-assistants).

*"How did Win rate and Deals closed move this quarter?"* The assistant reads Metrics, dashboards and decks you may see. See [MCP](mcp.md) and [Working with an assistant](../user-guide/28-your-settings.md#working-with-an-assistant).

### Webhooks

**For:** systems that must react at once. **First step:** an Owner or Admin adds one under [Going out → Webhooks](https://app.ziffr.net/connectors/going-out/webhooks). Where the Workspace allows it, you add your own under [Your settings → Webhooks](https://app.ziffr.net/settings/your-webhooks).

1. Open [Going out → Webhooks](https://app.ziffr.net/connectors/going-out/webhooks) and press **New Webhook**.
2. Give a **Name** and the **Address (https)** of the receiving system, tick the events, then press **Add Webhook**.
3. Copy the secret, which is shown once, into the receiving system.
4. Press **Send test event** and check it arrives.

Ziffr sends a signed message when something happens: an Action, a recorded or unusual value, a fired Alert, a finished or failed export. A Workspace Webhook gets value messages only for Metrics shared with Everyone.

```json
{ "type": "value.recorded",
  "data": { "metric": { "id": 3, "name": "Revenue" },
            "period": "2026-10-01", "value": "48,200", "target": "50,000" } }
```

This is shortened. Check the signature before you trust a message. See [Webhooks](webhooks.md).

### Scheduled Exports

**For:** a BI tool or warehouse that loads files. **You need:** an Owner or Admin. Only Metrics that every Member sees can be chosen, so first share each one with **Everyone in the workspace**.

1. Open [Going out → Scheduled Exports](https://app.ziffr.net/connectors/going-out/exports) and press **New Scheduled Export**.
2. Type a **Name**, such as "Warehouse", and tick the Metrics.
3. Choose **Format** (CSV or JSON), **Runs**, **At** and **Time zone**. A **Webhook** is optional.
4. Press **Create Scheduled Export**, then **Run now** to try it. The run shows "Ready".

Ziffr keeps the files for 48 hours. It can put them into S3-compatible storage or onto an SFTP server (**Send to your storage** on the export's page), or your program fetches them:

1. On the export's page, press **Open Access Keys**.
2. Tick **Fetch a Scheduled Export**, pick "Warehouse" and press **Create key**.
3. Ask for the newest run. The export's page shows its id.

```sh skip="needs a key and real ids in the Workspace"
curl -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" \
  https://app.ziffr.net/api/v1/exports/EXPORT_ID/runs/latest
```

The answer lists the files, such as `values.csv`, `metrics.csv` and `manifest.json`, with their row counts and checksums. Sizes and the number of exports are limited. See [Scheduled Exports](scheduled-exports.md) and the [BI export guide](../automations/exports.md).

### Spreadsheet Links

**For:** a sheet that should stay current. **First step:** on [Metrics](https://app.ziffr.net/metrics), tick the Metrics, choose **Use in a spreadsheet**, then **Make the address**.

1. On [Metrics](https://app.ziffr.net/metrics), tick the Metrics (up to 50) and press **Use in a spreadsheet**.
2. Name the address, such as "Board sheet", and press **Make the address**. Copy it: it is shown once.
3. In Google Sheets paste this into an empty cell. In Excel choose **Data → Get Data → From Web**.

```text
=IMPORTDATA("the address you were given")
```

For Orders the sheet shows:

```text
metric,unit,period,period_start,value,status
"Orders","orders",month,2026-10-01,402,final
"Orders","orders",month,2026-11-01,431,final
"Orders","orders",month,2026-12-01,440,final
```

The address gives the newest 120 periods of each Metric, without notes or targets. Anyone who has it can read those numbers, so treat it like a password. Revoke it under [Spreadsheet connections](https://app.ziffr.net/settings/profile#spreadsheet-links). See [Use in a spreadsheet](../user-guide/10-metrics.md#use-in-a-spreadsheet).

### Calendar Link

**For:** seeing what is due in your own calendar.

1. Open [My schedule](https://app.ziffr.net/schedule) and, at the bottom, open **Add to your calendar**.
2. Press **Get a calendar link**.
3. Copy the **Calendar address** (it is not shown again) and subscribe to it in Apple Calendar, Google Calendar or Outlook.

Your calendar shows all-day entries such as "Revenue for December 2026 due". They carry dates and names, not values, and you can leave the names out. Anyone with the address sees the entries. **Make a new link** replaces it and **Turn off** ends it. The section appears once you have something with a date. See [In your calendar](../user-guide/28-your-settings.md#in-your-calendar).

### View Links

**For:** people without an account who should see one dashboard or deck, such as a board. **First step:** open it, then **⋯ → View links…**, and **Make link and copy it**.

For example, share the Northwind monthly dashboard with your board:

1. Open the dashboard, then **⋯ → View links…**. A deck has a **View links** button.
2. Type "Board" in **For** and set **Works until** (30 days ahead unless you change it).
3. Under **Shows**, keep **Live numbers, until the link ends** or pick a Snapshot, which never changes.
4. Press **Make link and copy it**.

Readers need no account and see names only if you tick **Show names**. **Revoke** ends the link at any time. By API, with the scope **Manage View Links**, you can make one for a dashboard you own, at most 90 days ahead. The answer's `url` is shown only once:

```sh skip="needs a key and real ids in the Workspace"
curl -X POST https://app.ziffr.net/api/v1/dashboards/DASHBOARD_ID/view-links \
  -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" -H "Content-Type: application/json" \
  -d '{ "expires": "2027-01-31", "label": "Board", "frozen": true }'
```

Your links are listed under [Going out → Links that show data](https://app.ziffr.net/connectors/going-out/links). See [View Links](view-links.md).

### Release Lists

**For:** telling many outside people that numbers are published. Owner only, and your plan must include it. **First step:** [Going out → Release Lists](https://app.ziffr.net/connectors/going-out/release-lists).

The steps are **Claim domain**, **Make list**, **Add to this list**, **Invite**, then **Publish and tell people**. See [Release Lists](../user-guide/21-release-lists.md).

### PowerPoint and PDF

**For:** meetings.

1. Open a dashboard, press **Make a deck**, then **Make deck**. Or open a deck you have.
2. Press **Export**.
3. Choose **PowerPoint or Keynote**, **Google Slides**, or **Print or PDF** (your browser's print).

On a paid plan or trial you can also fill your own PowerPoint. By API, with the scope **Read decks**, the file arrives as base64 text in `data`, so decode it:

```sh skip="needs a key and real ids in the Workspace"
curl -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" \
  "https://app.ziffr.net/api/v1/decks/DECK_ID/file?format=powerpoint" \
  | jq -r .data | base64 -d > board.pptx
```

See [Downloading and printing a made deck](../user-guide/20-decks-and-themes.md#downloading-and-printing-a-made-deck).

### Downloads and Workspace Export

**Download values** gives you the history of chosen Metrics as a CSV file:

1. On [Metrics](https://app.ziffr.net/metrics), tick up to 50 Metrics.
2. Press **Download values**.

See [Download values](../user-guide/10-metrics.md#download-values).

**Workspace Export:** the Owner takes everything they may see in the Workspace as one file.

1. Open [Settings → Workspace Export](https://app.ziffr.net/settings/export) and untick what you do not want.
2. Press **Continue** and read what the file will and will not hold.
3. Press **Continue to the download**, then **Download the Workspace Export**.

The file is not encrypted, so keep it as private as the Workspace and delete it when you are done. See [Workspace Export](../user-guide/25-workspace-settings.md#workspace-export).

## What Ziffr does not do

- It does not fetch numbers from your systems. A template, script or Feed on your side sends them.
- It does not read voice messages, photos or files sent in a chat.
- Quick add does not work in WhatsApp.
- There is no Zapier app of its own, and only one general Make blueprint.
- Web pages on other sites cannot call the API.

## If your system is not here

If it can send an HTTP request, [Connect any system](connect-any-system.md) is enough. If it can only send its own kind of webhook, put a small step in between that turns it into the one call, as that guide shows. If it can only write a file, use [paste and file import](#paste-and-file-import).

## Related

- [Ways in and out](ways-in-and-out.md), the short version
- [Connecting sources](../user-guide/06-connecting.md) and [adding values](../user-guide/11-adding-values.md)
- [Access Keys](access-keys.md), [API](api.md), [MCP](mcp.md), [Webhooks](webhooks.md)
