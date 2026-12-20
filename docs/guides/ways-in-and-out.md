# Ways in and out

Every way numbers come into Ziffr and go out of it, on one page, in the order the app shows them under **Workspace → Connections**: **Apps**, **Coming in**, **Going out**. Each way has its own guide; this page says what it is, who it is for and where to start. The same list is the Setup Guide step "Ways in and out".

You see only what you may use. A Guest has **Apps** and **Going out**, for their own chat accounts and what Ziffr sent them.

## Which one do I pick?

| Your situation | Start with |
| --- | --- |
| I type the number myself | [The personal form link](form-links.md), or [Quick add](quick-add.md) when I want to send it unasked |
| My team answers by chat | [Slack](slack.md), [Microsoft Teams](teams.md), [Telegram](telegram.md) or [WhatsApp](whatsapp.md) under **Apps** |
| My team lives in email | [Email](email.md) |
| People outside my team send one number a week | [The personal form link](form-links.md): no login needed |
| A spreadsheet or a form already holds the numbers | [Forms to Ziffr](../automations/forms-feed.md), or the [Google Sheets](../automations/google-sheets-feed.md) or [Microsoft Excel](../automations/excel-feed.md) template with its starter sheet |
| Another system holds the numbers (a CRM, a shop, a warehouse) | A [Feed](feeds.md), with a [ready-made n8n template](../automations/README.md) or [Connect any system](connect-any-system.md) |
| I write my own program | [The API](api.md) with an [Access Key](access-keys.md) |
| I want an AI assistant to look up or send numbers | [The MCP Server](mcp.md) (**AI assistants** under **Apps**) |
| I want to show numbers to someone outside the team | [View Links](view-links.md), or a [Release List](../user-guide/20-release-lists.md) for named people |
| I want another tool to hear what happens in Ziffr | [Webhooks](webhooks.md) |

Every value goes through the same checks, whichever way it came: the In-period Aggregation, Approval of Unusual Values and Locks. How Ziffr reads a number you type is in [How Ziffr reads a number you send](../user-guide/04-connecting.md#how-ziffr-reads-a-number-you-send).

## Apps

One row each under **Connections → Channels**. A chat app both asks and takes the answer: Ziffr sends Prompts, reminders and questions, and a reply records the number. Until an app is set up, its messages only land in the Outbox. The overview is [Connect Slack, Teams, Telegram and WhatsApp](chat-apps.md).

| Entry | What it is | For whom | What you do | Guide |
| --- | --- | --- | --- | --- |
| Email | Prompts as real email; replying with the number records it | Anyone, a non-technical person included | Nothing to connect for people; whoever runs Ziffr sets up mail once | [Email](email.md) |
| Slack | Direct messages from Ziffr; answer in the thread or with a button | Teams that work in Slack | An Owner or Admin chooses **Add to Slack**; the Slack app itself is made once at [api.slack.com/apps](https://api.slack.com/apps) by whoever runs Ziffr | [Slack](slack.md) |
| Microsoft Teams | Private messages from a Ziffr bot | Teams that work in Teams | A Teams administrator uploads the app file; an Owner or Admin connects with a code; the Azure bot is registered once ([Microsoft's steps](https://learn.microsoft.com/en-us/azure/bot-service/bot-service-quickstart-registration)) | [Microsoft Teams](teams.md); not yet confirmed against a real Teams, see the guide |
| Telegram | Messages from Ziffr's bot | People on their phone: shop owners, field teams, freelancers | An Owner or Admin chooses **Turn on**; each person connects their own Telegram once. The bot is made once with BotFather | [Telegram](telegram.md) |
| WhatsApp (preview) | Messages by WhatsApp | People who live in WhatsApp | An Owner or Admin connects the Workspace's own Meta account ([Meta's start page](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)); Meta charges your account; offered only where whoever runs Ziffr switched it on | [WhatsApp](whatsapp.md); not yet confirmed, see the guide |
| AI assistants | An assistant such as Claude looks up numbers and sends them in, with your rights and no more | People who already work with an assistant | Connect it by your Ziffr's address and approve it, or make an Access Key for one on your own computer | [The MCP Server](mcp.md) |

Each person sets where they want to receive messages under **Your settings → Channels**. Whatever Ziffr sends is listed under **Connections → Going out → Messages to people**.

## Coming in

Under **Connections → Coming in**. Each Metric says which Sources it accepts; you can turn on several.

| Entry | What it is | For whom | What you do | Guide |
| --- | --- | --- | --- | --- |
| Replies from people | Metrics that take a reply by email or chat | Anyone you ask | Nothing here: the entry lists them. Set the way under **Apps** | [Email](email.md), [Chat apps](chat-apps.md) |
| Your form links | A link for one Metric; open it, type the number | Anyone, Contacts without a login included | Add the person under **Who submits**; Ziffr sends the link | [The personal form link](form-links.md) |
| Quick add | Send a value unasked: "Calories 900" | Anyone who submits to the Metric | Write it in your private chat, to your own Quick add address or on the **Send a value** page | [Quick add](quick-add.md) |
| Feeds | A small program or workflow sends numbers from another system on a schedule | A technical colleague; the people only see the values | An Owner or Admin makes the Feed and its key | [Feeds](feeds.md), [Connect any system](connect-any-system.md) |
| Send from a program | A call to copy for each of your Metrics | A developer | Copy the example, add your Access Key | [The API](api.md), [Access Keys](access-keys.md) |
| What arrived | The latest values that came in, whichever way | Anyone checking that a way works | Nothing: it is a list | the user guide chapter [Connecting Ziffr](../user-guide/04-connecting.md) |

### Feeds without code

Where the numbers sit in a spreadsheet, a form or a business tool, you do not write a Feed. Ziffr offers n8n workflows you import into your own n8n. None holds a key or an address of yours.

| You have | Use |
| --- | --- |
| A Google Form or a Microsoft Form | [Forms to Ziffr](../automations/forms-feed.md) |
| A Google Sheet | [Google Sheets to Ziffr](../automations/google-sheets-feed.md). **Fill from n8n** on a Metric offers a starter sheet with a row for each Metric you picked |
| An Excel workbook | [Microsoft Excel to Ziffr](../automations/excel-feed.md), with a starter workbook from the same place |
| Stripe, HubSpot, BigQuery or Snowflake | [Stripe](../automations/stripe-feed.md), [HubSpot](../automations/hubspot-feed.md), [BigQuery](../automations/bigquery-feed.md), [Snowflake](../automations/snowflake-feed.md) |
| A weekly sales forecast from a CRM | [What the CRM forecasts have in common](../automations/crm-forecast-feeds.md) |
| Any other system | [Any system to Ziffr](../automations/any-feed.md): only the step that reads your system is yours |
| A GitHub repository | [GitHub Feed](github-feed.md) |

The guides for these templates say "not yet tried against a real account" where that is so; read that line before you rely on one. The n8n side is the same for all: import the file, make a credential for your system, paste Ziffr's address and a Feed Key. The list of all templates is in [Automation Templates](../automations/README.md).

## Going out

Under **Connections → Going out**.

| Entry | What it is | For whom | What you do | Guide |
| --- | --- | --- | --- | --- |
| Messages to people | Everything Ziffr sent: Prompts, reminders, replies, with who got what | Anyone | Nothing: it is a list. Each person picks their channels under **Your settings → Channels** | [Chat apps](chat-apps.md), [Email](email.md) |
| Release Lists | Named people outside the team read chosen numbers and are told of each new one | Owners | Claim your domain, make a list, invite Recipients, publish a Release | [Release Lists](../user-guide/20-release-lists.md) |
| Webhooks | Signed messages to a program when something happens, such as a task given or a value recorded. A person can add their own under **Your Webhooks** | An Owner or Admin, a developer | Add the address of the program | [Webhooks](webhooks.md) and the [Automation Templates](../automations/README.md) |
| Access Keys | A secret that lets a program or assistant read and send in your Workspace | A developer, a technical colleague | Make a key with only what it needs | [Access Keys](access-keys.md), [The API](api.md) |
| Links that show data | A link that shows one dashboard or deck to someone without a login | Owners of dashboards and decks | **View links…** on the dashboard | [View Links](view-links.md) |

Also going out, and not on the Connections page: dashboards and decks shared with people in the team (Shares), decks as PowerPoint or PDF, Alerts to one person when a Metric crosses a level they chose, and a Calendar Link that shows a person's Schedule in their calendar app. They are in the user guide chapter [Connecting Ziffr](../user-guide/04-connecting.md#how-numbers-go-out).

## Where else to look

- The app's own words: [Connecting Ziffr to people and systems](../user-guide/04-connecting.md).
- Who may see or send what: [Workspace settings](../user-guide/16-workspace-settings.md).
- Words used here: [GLOSSARY](../../GLOSSARY.md).
