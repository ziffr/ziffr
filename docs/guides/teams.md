# Microsoft Teams

Ziffr can send Prompts, reminders, questions, tasks and replies as private messages from a Ziffr bot in Microsoft Teams, and take the answers there. Use it when your organisation works in Teams.

Only Microsoft's public cloud works, and only private chats, not channels or group chats. The demo and a Nordwind Workspace do not offer Teams.

> **Status.** A test bot of this kind worked across two Teams organisations in November 2026. The steps have not been walked through as written. See [Not yet confirmed](#not-yet-confirmed).

## Connect a Workspace

You need to be an Owner or Admin of the Workspace, and you need your organisation's Teams administrator.

1. Open **Connections**, choose Microsoft Teams, then **Set up Teams**, then **Download the app file**. The file holds no secret and nothing about your Workspace.
2. Upload it in Teams (**Apps**, **Manage your apps**, **Upload an app**). If Teams does not let you, your Teams administrator uploads it in the Teams admin center (**Teams apps**, then **Manage apps**) and installs it for the people concerned. If there is no upload button, custom app uploads are switched off in the admin center and must be allowed first. It can take some minutes to appear in Teams.
3. Choose **Open Teams and send**. Teams opens the chat with the Ziffr app with a `connect` message typed. Send it within ten minutes (or copy it from **Teams didn't open?**). A code works once.

The app answers and the page shows who connected and when. Your own account is linked too only if Teams knows the sending account by the address you sign in with; otherwise link it under **Connections** like everyone else. **Disconnect Teams** ends the connection; the app stays installed until your administrator removes it. Upload the file again only when the page shows a new app file version. No Microsoft Teams entry means this Ziffr has no bot yet ([setup](#for-whoever-runs-the-installation)).

Ziffr looks only for people of the connected organisation who have the Ziffr app: members by sign-in address, Contacts by the address the Workspace keeps. Others link their own account with a code. How to link and how to answer a card is in the [user guide](../user-guide/27-connections-and-data.md#microsoft-teams).

## Send a number without being asked

1. Open your private chat with the Ziffr app.
2. Type the Metric and the number, such as "Average order value 52", and send.
3. Ziffr answers with what it recorded and the new total, with an **Undo** button. When it is unsure, it asks with buttons.

This is **Quick add**. It works for Metrics you submit values to that take Teams, and also answers your own open request for that period. An Owner or Admin can switch it off under **Workspace**, then **General**: **Let people send values without being asked**. If a short name and one number fit no Metric and you may create Metrics, Ziffr offers to make one that only you see, and makes it only when you choose **Yes, create it** ([details](../user-guide/11-adding-values.md#sending-a-value-unasked)).

You can also speak the number with the microphone on your phone's keyboard, then check the text and send it. Do not record a voice message: Ziffr does not read sound clips. See [Say it instead of typing it](../user-guide/11-adding-values.md#say-it-instead-of-typing-it).

## Ask about your numbers

In your private chat with the Ziffr app, ask "how are we doing?", ask what is waiting for you, ask a colleague, or set your Away dates ("I'm back"). See [Ask Ziffr in chat](../user-guide/06-connecting.md#ask-ziffr-in-chat).

Connected the same account in several Workspaces? Send `workspace` to see and change where your numbers go ([details](../user-guide/06-connecting.md#chat-apps-when-you-are-in-several-workspaces)).

**Trust.** Messages go through Microsoft, and Teams keeps them. Your Teams administrators can change addresses and take over accounts, and so receive and answer a person's questions, approvals included. Connect only an organisation whose administrators you trust with your numbers.

## For whoever runs the Installation

Set up Teams once for the whole Installation: one bot serves every Workspace. Hosted customers have nothing to do here. You need:

- an Azure account
- a public `https` address for Ziffr (`ZIFFR_SITE_URL`)

The steps below follow Microsoft's pages as read in December 2026. Microsoft renames its screens; where a step differs, trust Microsoft.

### 1. Register the bot

<!-- vale Ziffr.Terms = NO -->

1. In the [Azure portal](https://portal.azure.com) choose *Create a resource*, search for `bot` and choose *Azure Bot*, then *Create* ([Microsoft's steps](https://learn.microsoft.com/en-us/azure/bot-service/bot-service-quickstart-registration)).
2. Pick the pricing tier *F0*. Under *Microsoft App ID* pick the type *Single Tenant* and let Azure create a new app registration. Microsoft no longer offers new multi-tenant bots.
3. Open that app registration. Under *Authentication*, set the supported account types to accounts in *any organisational directory* (multitenant, `signInAudience` `AzureADMultipleOrgs`). The bot itself stays Single Tenant.
4. Under *Certificates & secrets* add a *client secret*. Copy its *Value* (not its Secret ID); Microsoft shows it once. It lasts at most two years, and Teams stops working when it expires, so note the date.
5. Copy the *Application (client) ID* and the *Directory (tenant) ID*.
6. On the Azure Bot, under *Configuration*, set the *Messaging endpoint* to `https://ziffr.example.com/api/teams/messages`, with your Ziffr's address.
7. On the Azure Bot, open *Channels*, choose *Microsoft Teams*, agree to the terms, pick the cloud environment on the *Messaging* tab and choose *Apply* ([Microsoft's steps](https://learn.microsoft.com/en-us/azure/bot-service/channel-connect-teams)).

A bot has one messaging endpoint. A test setup and a live Installation each need their own bot.

Microsoft's pages do not describe a Single Tenant bot used by other organisations. Step 3 makes it work: a test of this set-up sent and received messages in a second organisation. If Microsoft changes this, publishing the app in the Teams Store is the route Microsoft does describe.

<!-- vale Ziffr.Terms = YES -->

### 2. Set it up in Ziffr

Set Ziffr's public address where it runs:

```sh skip="settings from an Azure Bot"
ZIFFR_SITE_URL=https://ziffr.example.com
```

Then give Ziffr the three values. Use either **Installation settings** (`/installation`, under **Microsoft Teams**, see the [user guide](../user-guide/29-installation-settings.md#microsoft-teams)) or the server's settings, which win over the page:

```sh skip="settings from an Azure Bot"
ZIFFR_TEAMS_APP_ID=<Application (client) ID>
ZIFFR_TEAMS_APP_SECRET=<client secret value>
ZIFFR_TEAMS_TENANT_ID=<Directory (tenant) ID>
```

- The page seals the client secret with `ZIFFR_SECRETS_KEY` and never shows it again.
- Teams stays off until all three values and a public `https` `ZIFFR_SITE_URL` are there.
- Ziffr connects out only to `login.microsoftonline.com`, `login.botframework.com` and `smba.trafficmanager.net`.
- Contacts who link their own account confirm it by email, so they need [mail](email.md) set up.

### Costs

| What | Cost |
| --- | --- |
| Teams messages on Azure Bot Service's free tier **F0** | free and unlimited ([pricing](https://azure.microsoft.com/en-us/pricing/details/bot-services/)) |
| Hosting | none: the bot's address is Ziffr itself |
| Store listing, review or developer program | not needed |

An Azure account needs a payment card and has to move to pay-as-you-go within 30 days, which has no spending limit. So create the F0 bot and nothing else (no App Service, no monitoring, no paid channel). Set a budget alert in the Azure portal under *Cost Management*, *Budgets*. An alert warns you; it does not stop spending.

## Not yet confirmed

- The names of the Azure and Teams admin screens above, and the budget alert step.
- What the Azure bill shows after a first full month.
- The cards in the Teams apps for iOS and Android.
- What Microsoft answers about a person after they removed the app. If it differs from what Ziffr expects, Ziffr does not delete that person's Teams ids on removal.

## Related

- [Chat apps](chat-apps.md)
- [Your channels](../user-guide/06-connecting.md)
- [Jobs](jobs.md)
