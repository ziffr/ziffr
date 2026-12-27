# Ways in and out

Use this page to choose how numbers get into Ziffr and how they get out. Each row points to the guide that walks you through it.

In the app, the same choices are under [**Connections**](https://app.ziffr.net/connectors), on three tabs: **Channels**, **Coming in** and **Going out**. A Guest has **Channels** and **Going out** only. For a worked example of every way, read the [Integration guide](integration-guide.md).

## Which one do I pick?

| Your situation | Start with |
| --- | --- |
| I type my own number | [Quick add](quick-add.md), or [the personal form link](form-links.md) |
| Someone without an account knows the number | [The personal form link](form-links.md): no sign-in |
| My team answers by chat | [Slack](slack.md), [Microsoft Teams](teams.md), [Telegram](telegram.md) or [WhatsApp](whatsapp.md) |
| My team lives in email | [Email](email.md) |
| A sheet or CSV file holds the numbers | [Paste values](../user-guide/11-adding-values.md#paste-values-from-a-spreadsheet) once, or a [template](#feeds-without-code) if the sheet keeps changing |
| Another system holds the numbers (CRM, shop, warehouse) | A [Feed](feeds.md), with a [template](#feeds-without-code) or [Connect any system](connect-any-system.md) |
| I write my own program | The [API](api.md) with an [Access Key](access-keys.md) |
| An AI assistant should read or record | The [MCP Server](mcp.md) |
| People outside should see numbers | A [View Link](view-links.md), or a [Release List](../user-guide/21-release-lists.md) for named people |
| A spreadsheet or BI tool needs the numbers | A [Spreadsheet Link](../user-guide/10-metrics.md#use-in-a-spreadsheet) or [Scheduled Exports](scheduled-exports.md) |
| Another system must react when something happens | [Webhooks](webhooks.md) |

Every value goes through the same checks, whichever way it came: how the Metric makes a period's value, Locks and Approval of Unusual Values. See [How Ziffr reads a number you send](../user-guide/06-connecting.md#how-ziffr-reads-a-number-you-send).

## Channels

A channel is how Ziffr asks a person for a number and takes the answer. Until a chat app is set up, its messages only land in the Outbox. See the overview, [Chat apps](chat-apps.md).

| Channel | Who connects what | Guide |
| --- | --- | --- |
| Email | Nothing for people. Whoever runs Ziffr sets up mail once. | [Email](email.md) |
| Slack | An Owner or Admin chooses **Add to Slack**; in an Organisation on hosted Ziffr, an Organisation Admin does it once. Whoever runs Ziffr makes the Slack app once. | [Slack](slack.md) |
| Microsoft Teams | A Teams administrator uploads the app file; an Owner or Admin connects with a code. | [Microsoft Teams](teams.md) (not yet confirmed against a real Teams organisation) |
| Telegram | An Owner or Admin chooses **Turn on**; each person connects their own Telegram. | [Telegram](telegram.md) |
| WhatsApp (preview) | An Owner or Admin connects the Workspace's own Meta account (in an Organisation with several Workspaces, an Organisation Admin does it once). Meta charges it. Only where whoever runs Ziffr switched it on. | [WhatsApp](whatsapp.md) |
| AI assistants | You connect your assistant and approve it, or give it an Access Key. It has your rights and no more. | [MCP Server](mcp.md) |

Each person picks their channels under **Your settings → Channels**.

## Coming in

| Entry under **Coming in** | What it is for |
| --- | --- |
| **Replies from people** | Lists the Metrics that take a reply by email or chat |
| **Your form links** | [Your personal form links](form-links.md) |
| **Feeds** | [Numbers from another system](feeds.md), made by Owners and Admins |
| **Send values with a Feed** | A call to copy for each of your Metrics |
| **What arrived** | The latest values you sent, whichever way |

[Quick add](quick-add.md) is not a row here. It is the **Send a value** page, your private chat with Ziffr and your personal email address.

### Feeds without code

If the numbers sit in a spreadsheet, form or business tool, you do not write a program. Import a ready-made workflow into your own n8n, give it your system's login and Ziffr's address with a Feed Key, and run it. No template holds a key.

| You have | Template |
| --- | --- |
| Google Sheet | [Google Sheets](../automations/google-sheets-feed.md); **Fill from n8n** offers a starter sheet |
| Excel workbook | [Microsoft Excel](../automations/excel-feed.md), with a starter workbook |
| Google Form or Microsoft Form answers | [Forms](../automations/forms-feed.md), [Google Forms](../automations/google-forms-feed.md) |
| Stripe, Shopify, HubSpot | [Stripe](../automations/stripe-feed.md), [Shopify](../automations/shopify-feed.md), [HubSpot](../automations/hubspot-feed.md) |
| BigQuery, Snowflake | [BigQuery](../automations/bigquery-feed.md), [Snowflake](../automations/snowflake-feed.md) |
| ServiceNow, Zendesk (service desk) | [ServiceNow](../automations/servicenow-feed.md), [Zendesk](../automations/zendesk-feed.md) |
| NetSuite (finance), Zuora (subscriptions) | [NetSuite](../automations/netsuite-feed.md), [Zuora](../automations/zuora-feed.md) |
| Airtable, Notion | [Airtable](../automations/airtable-feed.md), [Notion](../automations/notion-feed.md) |
| A weekly sales forecast from a CRM | [CRM forecasts](../automations/crm-forecast-feeds.md) |
| GitHub | [GitHub Feed](github-feed.md) |
| Zapier | [Zapier](zapier.md) |
| Anything else | [Any system to Ziffr](../automations/any-feed.md) |

Some templates have not yet run against a real account. Their guides say so. See all of them in [Automation Templates](../automations/README.md).

## Going out

| Entry under **Going out** | What it is | Who has it |
| --- | --- | --- |
| **Messages to people** | What Ziffr sent, and who gets what where | Everyone; Guests see the Outbox only |
| **Release Lists** | [Named outside people are told of new numbers](../user-guide/21-release-lists.md) | Owners, where the feature is on |
| **Webhooks** | [Signed messages to a program](webhooks.md) | Owners and Admins |
| **Scheduled Exports** | [Files for a BI tool or warehouse](scheduled-exports.md) | Owners and Admins |
| **Your Webhooks** | [Your own](../user-guide/28-your-settings.md#your-webhooks) | Members, where allowed |
| **Access Keys** | [Every key of the Workspace](access-keys.md) | Owners and Admins |
| **Links that show data** | [View Links](view-links.md), Calendar Links and Spreadsheet Links | Owners and Admins |

Also going out, from other places: Shares of dashboards and decks, deck files (PowerPoint or PDF), Alerts and your own Calendar Link. See [How numbers go out](../user-guide/06-connecting.md#how-numbers-go-out).
