# Microsoft Teams

Ziffr can send Prompts, reminders, questions, tasks and replies as private messages from a Ziffr bot in Microsoft Teams, and take the answers there ([spec 0076](../specs/0076-microsoft-teams.md)). It is offered where the Installation has a Teams bot set up. Only Microsoft's public cloud works, and only private chats, not channels or group chats.

> **Status.** A throwaway bot of this kind worked across two Teams organisations on 30 November 2026. The steps below have not been walked through as written. See [Not yet confirmed](#not-yet-confirmed).

## For a Workspace Owner or Admin

If your Connectors page has no Microsoft Teams box, this Ziffr has no Teams bot yet: whoever runs it sets one up once ([see below](#for-whoever-runs-the-installation); on hosted Ziffr that is its operator). The demo and a Practice Workspace never have the box. You also need your organisation's **Teams administrator**.

1. Open **Connectors** and, in the **Microsoft Teams** box, choose **Download the app file**.
2. Your Teams administrator uploads it in the Teams admin center (**Teams apps**, then **Manage apps**) and installs it for the people concerned. It can take some minutes to appear in Teams. The file holds no secret and nothing about your Workspace.
3. Choose **Open Teams and send**: Teams opens the chat with the Ziffr app with a `connect` message typed. Press send within ten minutes (or copy the message from **Teams didn't open?**). The app answers and the page updates by itself. Your own account is linked too only if Teams knows the sending account by the address you sign in with; otherwise you link it like everyone else, under **Connectors**. A code works once.

The box then says who connected and when. **Disconnect Teams** ends it; the app stays installed in Teams until your administrator removes it. The administrator uploads the app file again only when the box shows a new app file version.

### Who gets messages

Ziffr looks for people only among those of the connected organisation who have the Ziffr app: a member by their sign-in address, a Contact by the address the Workspace keeps. Someone whose address in Teams differs links their own account with a code. How that works, and how people answer a card, is in the [user guide](../user-guide/16-workspace-settings.md#microsoft-teams).

### Say it instead of typing it

You can speak a number instead of typing it, with the **microphone on your phone's keyboard** (dictation). The phone turns your words into text, and Ziffr reads that text like anything you typed.

1. Open your private chat with the Ziffr app.
2. Tap the **microphone on the keyboard** (iPhone: the mic key; Android: the mic on Gboard), say the Metric and the number, for example "Flowers 450", and send.
3. **Do not use the hold-to-record voice message button in Teams.** That sends a sound clip, and Ziffr does not read sound clips.
4. Say the number as digits where you can, and read the text before you send it. Ziffr answers with what it recorded, so you see a mistake at once, and **Undo** takes it back.

More on what Ziffr can read, such as decimals, currency words and several values in one message: [Say it instead of typing it](../user-guide/10-metrics.md#say-it-instead-of-typing-it).

### Trust

Messages go through Microsoft, and Teams keeps them. Your Teams administrators can change addresses and take over accounts of the organisation, and so get a person's questions and answer them, approvals included. Connect only an organisation whose administrators you trust with your numbers.

## For whoever runs the Installation

Done once for the whole Installation: one bot serves every Workspace. Hosted customers have nothing to do here. You need an Azure account and a public `https` address for Ziffr (`ZIFFR_SITE_URL`). Microsoft renames its screens; where a step differs, trust Microsoft's page.

### Costs

- Teams messages are free and unlimited on Azure Bot Service's free tier **F0** ([pricing](https://azure.microsoft.com/en-us/pricing/details/bot-services/)). The bot's address is Ziffr itself, so nothing runs in Azure.
- An Azure account needs a payment card and has to move to pay-as-you-go within 30 days, which has no spending limit. So create the F0 bot and nothing else (no App Service, no monitoring, no paid channel), and set a budget alert (Azure portal, *Cost Management*, *Budgets*). An alert warns you; it does not stop spending.
- No Store listing, review or developer program is needed.

### 1. Register the bot

1. In the [Azure portal](https://portal.azure.com) create an *Azure Bot* ([Microsoft's steps](https://learn.microsoft.com/en-us/azure/bot-service/bot-service-quickstart-registration)): pricing tier **F0**, type of app `Single Tenant`, with a new app registration.
2. Open that app registration. Under *Authentication*, let accounts in *any organisational directory* use it (multitenant, `signInAudience` `AzureADMultipleOrgs`). The bot itself stays `Single Tenant`. Without this change other organisations cannot use the bot.
3. Under *Certificates & secrets* add a *client secret* and copy its *Value* (not its Secret ID); Microsoft shows it once. It lasts at most two years and is replaced by hand, so note the date: Teams stops working when it expires.
4. Copy the *Application (client) ID* and the `Directory (tenant) ID`.
5. On the Azure Bot, under *Configuration*, set the *Messaging endpoint* to `https://ziffr.example.com/api/teams/messages`, with your Ziffr's address.
6. On the Azure Bot, under *Channels*, add *Microsoft Teams*.

A bot has one messaging endpoint, so a test setup and a live Installation each need their own.

### 2. Set it up in Ziffr

Ziffr needs its public address where it runs:

```sh skip="settings from an Azure Bot"
ZIFFR_SITE_URL=https://ziffr.example.com
```

Then give Ziffr the three values, either on **Installation settings** (`/installation`, under **Microsoft Teams**, see the [user guide](../user-guide/18-installation-settings.md#microsoft-teams)) or in the server's settings, which win over the page:

```sh skip="settings from an Azure Bot"
ZIFFR_TEAMS_APP_ID=<Application (client) ID>
ZIFFR_TEAMS_APP_SECRET=<client secret value>
ZIFFR_TEAMS_TENANT_ID=<Directory (tenant) ID>
```

The page seals the client secret with `ZIFFR_SECRETS_KEY` and never shows it again. Teams stays off unless all three values and a public `https` `ZIFFR_SITE_URL` are there.

Ziffr connects out only to `login.microsoftonline.com`, `login.botframework.com` and `smba.trafficmanager.net`. Contacts who link their own account confirm it by email, so they need [mail](email.md) set up.

## Not yet confirmed

- The names of the Azure and Teams admin screens above, and the budget alert step.
- What the Azure bill shows after a first full month.
- The cards in the Teams apps for iOS and Android.
- What Microsoft answers about a person after they removed the app. If it differs from what Ziffr expects, Ziffr does not delete that person's Teams ids on removal.
