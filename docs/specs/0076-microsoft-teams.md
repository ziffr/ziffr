# 0076 Microsoft Teams: questions reach people in Teams, from one bot per Installation

**Status:** in progress. **Tracking issue:** #1505 (label `tracking`); tickets #1506 to #1512 carry `spec:0076`.

## Problem Statement

Many teams Ziffr asks for numbers work in Microsoft Teams. Ziffr reaches them by email, Slack or Telegram, none of which they have open, so Prompts are answered late or not at all. Whoever runs Ziffr should be able to offer Teams without paying per message, for a review, for a developer program or for a listing.

## Solution

A Microsoft Teams Connector built like Slack's (spec 0007): one bot per Installation, registered once by whoever runs it. For hosted Ziffr that is its operator; a self-hoster registers their own. There is no Store listing: an Owner or Admin downloads the Teams app file from Ziffr, their Teams administrator uploads it and installs it for the people concerned, and the Owner or Admin connects the organisation by sending the bot a one-time code. Prompts, reminders, questions, tasks and replies then arrive as private messages from the Ziffr bot, as cards that are answered in Teams.

## User Stories

1. As whoever runs an Installation, I want to register one bot and set three values, so that every Workspace can use Teams.
2. As whoever runs an Installation, I want Teams to cost me nothing per message, Workspace or release.
3. As an Owner or Admin, I want to download the app file and see the steps for our Teams administrator.
4. As an Owner or Admin, I want to connect and disconnect our Teams organisation, so that we decide whether our numbers travel through it.
5. As a member, I want to be found by my sign-in address, so that I have nothing to set up.
6. As a member whose Teams address differs, I want to link myself by sending the bot a code.
7. As a Contact without a login, I want to link myself from my personal form page.
8. As a Submitter, I want a Prompt in Teams with a field for the number, so that it is recorded without opening Ziffr.
9. As a Metric owner, I want questions, tasks, reminders and replies in Teams, and an answer to land in the Thread.
10. As an Approver, I want to approve an Unusual Value with one button.
11. As anyone getting Prompts and reminders in Teams, I want to stop them with one button.
12. As an Owner, I want to see in the Outbox whether a Teams message was sent, is waiting or failed, and why someone is not reached.
13. As a self-hoster without the settings, and as a demo visitor, I want Ziffr to work as before and send nothing.

## Costs

For whoever runs the Installation:

- **Messages:** standard channels, Teams among them, are unlimited on Azure Bot Service's free tier F0 ([pricing](https://azure.microsoft.com/en-us/pricing/details/bot-services/)).
- **Hosting:** the bot's address is Ziffr itself; nothing runs in Azure ([register a bot](https://learn.microsoft.com/en-us/azure/bot-service/bot-service-quickstart-registration)).
- **The Azure account** needs a payment card and must be moved to pay-as-you-go within 30 days ([account](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account)). Pay-as-you-go has no spending limit ([spending limit](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/spending-limit)). The guide therefore says: create the F0 bot and nothing else (no App Service, no monitoring, no paid channel), and set a budget alert.
- **No review, listing or program:** the app is uploaded by each customer's administrator ([upload](https://learn.microsoft.com/en-us/microsoftteams/platform/concepts/deploy-and-publish/apps-upload)).
- **Secrets** last at most two years and are replaced by hand.
- **Testing** needs a real Teams organisation. This is the one cost not ruled out (ticket 1).

Ziffr calls no Microsoft Graph interface and nothing metered.

## Implementation Decisions

### The bot

- **One bot per Installation:** an Azure Bot of the `SingleTenant` type with an app registration that other organisations may use. Settings `ZIFFR_TEAMS_APP_ID`, `ZIFFR_TEAMS_APP_SECRET` and `ZIFFR_TEAMS_TENANT_ID` (the bot's own organisation), set in the environment or on the Installation Settings page (spec 0025), plus `ZIFFR_SITE_URL` with a public `https` address. Without them Teams is off and is not offered. No Workspace stores a Microsoft credential.
- **No SDK:** the Bot Connector REST interface, from one module, as Slack's is. Tokens come from `https://login.microsoftonline.com/<tenant>/oauth2/v2.0/token` with scope `https://api.botframework.com/.default`, kept in memory until they expire. Messages go only to the host `smba.trafficmanager.net` (or `ZIFFR_TEAMS_API_URL`, for tests), whatever an incoming message says.
- **Public cloud only.**
- **One address per bot:** a registration has a single messaging address, so a development setup and a live Installation each need their own; the free tier covers both.

### The app file

- Ziffr builds it on request: a zip of `manifest.json` (a pinned schema version, the bot's App ID, personal scope only, no further permissions, the Installation's name and address) and the two icons. The same file serves every Workspace of the Installation. A new version is needed only when the manifest changes, and the Connectors page says so.
- **The icons are the Ziffr mark**, never a drawing of their own. `scripts/app-icons.mjs` generates both from `apps/web/public/icons/icon.svg` into `apps/web/public/brand/`: `ziffr-teams-color.png` (192 px, the full square) and `ziffr-teams-outline.png` (32 px, the mark in white on transparent). `docs/brand/README.md` lists them.

### Connecting an organisation

- An Owner or Admin gets a one-time code (80 random bits, ten minutes, bound to them and the Workspace) and sends `connect <code>` to the bot. The authenticated message names the organisation (Microsoft's id for it), which is stored for the Workspace. The page shows who connected it and when.
- **An organisation may be connected to several Workspaces.** A one-to-one rule would let whoever connected first shut the others out, and a bot cannot tell whether a person administers Teams. A connection reaches only people who have the app installed and are members or Contacts of that Workspace; every card names the Workspace.
- **Turning it off** stops sending at once and fails queued Teams Deliveries with "Teams is not connected".

### Who is who

- Installing the app tells Ziffr the person's Teams id, organisation and private conversation. Only these ids are kept until the organisation is connected, for at most 90 days; removing the app deletes them, once Microsoft confirms the app is gone.
- A Delivery goes to the Teams account found, in this order:
  1. a link the person made with a code;
  2. a **member** by their proven sign-in address, a **Contact** by the address the Workspace keeps, compared with the sign-in name Teams gives for the people who have the app, and with the email address Teams gives only where it is on the sign-in name's domain (an administrator can set that email address to anything). Someone not matched that way links with a code.
- **A member with another address** presses **Link my Teams account** and sends the bot `link <code>` (ten minutes, single use). This overrides an address match, never an account someone else linked with a code.
- **A Contact with another address** makes a code on their personal form page, sends it to the bot, and confirms by email, with the rules and limits of Telegram (spec 0016). A form link travels in emails, so a code alone connects nothing.
- **Nobody maps another person by hand**, Owners and Admins included, so nobody can send a person's questions to a different account.
- One Teams account is one person per Workspace; a member's proven address outweighs a Contact's, as on Slack.
- Someone not found shows in the Outbox as "The Ziffr app is not installed for them in Teams, or their address differs".
- **Trust:** an organisation's administrators can change addresses and take over accounts. That is the trust the Owner gives by connecting it, as with Slack, and the guide says so.

### Sending

- **The shared queue** of the other real Connectors: retries after 1, 2, 4 and 8 minutes, five attempts, claimed in the database within the Installation's sending limits (the chat limit per Workspace applies to Teams too), 20 an hour per recipient, 300 a day per sender. A `429` waits as long as Microsoft asks and uses no attempt; Microsoft allows 50 requests a second per app and organisation ([rate limits](https://learn.microsoft.com/en-us/microsoftteams/platform/bots/how-to/rate-limit)).
- **Cards.** A Prompt is an Adaptive Card with the question, Metric, period, a number field, **Send** and **Stop these in Teams**. A question, task or reply has a text field. An approval task has **Approve**. Workspace words go into the card as plain text, so nothing in them becomes formatting or a hidden link. A Prompt's form link is added only when it is sent. After an answer the card is replaced with what was recorded, with no fields left.
- **Order of ways:** where nobody chose, Slack, then Teams, then Telegram, then email.
- **A Source too:** `teams`. New Metrics take it; a Metric that takes answers by Slack, Telegram or email takes it too (new migration).

### Receiving

- `POST /api/teams/messages`. A request counts only with a Bot Connector token that passes every check in Microsoft's description: signature against the published keys (refreshed daily), issuer, audience the App ID, validity, the `msteams` endorsement, and the service address in the token equal to the activity's ([authentication](https://learn.microsoft.com/en-us/azure/bot-service/rest-api/bot-framework-rest-connector-authentication)). Bodies are capped at 256 KB; each activity is claimed by its id first. Ziffr answers within 15 seconds; unknown event types get 200 and nothing else.
- A card's button names the Delivery and the action only. It is taken only from the Teams account that Delivery went to (as matched now), within 30 days, at most 20 per Delivery, then goes through the shared reply routing: a value through `submitValue` with Source `teams`, text into the Thread, "Correction: 1234" as a proposed Correction.
- **Typed messages.** A plain number is taken when exactly one Prompt to that person is open across their Workspaces; the answer names the Workspace, Metric and period. Any other typed message from the person's private chat is a value sent unasked (spec 0077, #1553), taken as on Telegram and Slack, also while Prompts are open: capture closes the person's own Prompt that the value answers. Where it is not taken (Quick add off, or a file, card, quote or command), the bot asks them to use the card, at most ten times a minute per person.
- **Approvals are taken**, from the account the Delivery went to. This trusts less than Slack's: Slack signs each message, while Microsoft's token names the sender service, the bot and the service address but does not sign the body. Someone holding a valid token could send altered activities until it expires; getting one takes access to the encrypted connection or the server. No Workspace can make such a token. Accepted by the owner on 30 November 2026.
- **Rules that follow** for every ticket that handles an activity: an identity in the body alone proves nothing about a person; messages go only to the service address the token names, never one taken from the body; the HTTP answer carries no Workspace data; an activity whose claim failed is not acted on; nothing is sent without asking whether the Workspace holds it back (a Practice Workspace sends nothing). Each such ticket gets its own security review.
- **Stopping** works like email's opt-out: per person and Workspace, Teams only, and the Metric owners are told.

### The rest

- **Demo:** sends nothing. **Trial Workspaces** follow the trial rules on whom they reach.
- **Data:** new tables are classified for the interactive demo and included in the inventory of what holds a person; kept names and addresses are sealed with the Workspace Key; processed activity ids are deleted after 31 days.
- **Glossary and docs:** **Connector** and **Outbox** name Teams. `whatWorksHere` includes it. New `docs/guides/teams.md` (registration, costs, secret renewal, the administrator's steps); `.env.example` and `docker/README.md`; user guide chapters 04, 16 and 17; threat model with Microsoft as a trust boundary; privacy text that Teams keeps the messages; release note.

## Testing Decisions

- The core is tested against the database with a fake Bot Connector and token service: a local server that signs requests with a test key and records what it was sent. No internal function is mocked, and CI never calls Microsoft.
- Inbound: a missing, expired, wrongly signed or wrong-audience token, a mismatched service address, an oversize and a repeated activity are refused.
- Connecting and linking: a fresh code works once; an expired, used or other Workspace's code is refused; a Member cannot connect; matching by address, never across organisations or Workspaces; a Contact's code connects nothing before the email confirmation.
- Sending: queued, sent, failed, retried, limits and `429`; nothing in the demo, without settings, when disconnected or to someone not matched; no call to any other host.
- Receiving: value, Thread reply, Correction, approval, stop; another account, an old Delivery and a typed number with none or several Prompts open are refused.

## Tickets

1. #1506 **Try it for real** (a person registers the bot; a throwaway script, not kept): answered below. Done.
2. #1507 The bot: settings, tokens, inbound verification, the fake services. Needs 1.
3. #1508 The app file and connecting an organisation, install and removal events. Needs 2.
4. #1509 Matching and linking: addresses, member codes, Contacts' confirmation. Needs 3.
5. #1510 Sending: queue, limits, cards, Source, order of ways. Needs 4.
6. #1511 Receiving: card answers, typed numbers, approvals, stopping. Needs 5.
7. #1512 Guide, threat model, release note and a security review of the whole spec. Needs 6.

Until ticket 6 is merged, an Installation offers Teams only with `ZIFFR_TEAMS_PREVIEW=1`, so nothing half built is switched on.

## Out of Scope

A Store listing and publisher verification; channels, group chats and meetings; Microsoft Graph, and so installing the app or looking people up from Ziffr; single sign-on; government and China clouds; files and images; languages other than English; a bot per Workspace.

## Tried for real (ticket 1, 30 November 2026)

A throwaway bot registered as above, with its app file uploaded to the catalog of a second organisation:

- **Across organisations it works.** A token from the bot's own organisation received from, replied to and wrote unasked into a private chat in the other one. The app registration's `signInAudience` is `AzureADMultipleOrgs`; the bot is of the `SingleTenant` type.
- **Install** sends `installationUpdate` (`add`) and `conversationUpdate`, both with the organisation and the person's directory id.
- **Verification:** every request passed the checks under Receiving; the claim is spelled `serviceurl`.
- **Addresses:** `GET {serviceUrl}/v3/conversations/{conversation}/members/{user}` returns `email`, `userPrincipalName`, `aadObjectId` and `tenantId`, with no added permission.
- **Cards:** both buttons work in a personal chat. `Action.Execute` arrives as an `invoke` named `adaptiveCard/action` and the new card goes back in the response; `Action.Submit` arrives as a `message` with `value`, and the card is replaced by `PUT`. A number field sends its value **as text**, and both carry `replyToId`. Ziffr uses `Action.Execute`.
- **App file:** manifest version 1.19 with a 192 px colour icon, a 32 px outline icon and a developer name, website, privacy address and terms address was accepted.
- **Upload:** the administrator's upload to the organisation's catalog worked; the app took some minutes to appear in Teams.

## Open Questions

- **Testing later releases:** whether the organisation used for the test stays available, and at what price.
- **Cost:** the Azure bill after a first full month shows nothing (check from January 2027).
- **Phones:** the cards in the Teams apps for iOS and Android.
- **After an uninstall:** what Microsoft really answers when asked about a person whose app was removed is still to be confirmed. Ziffr deletes only on an answer of 403 or 404, asked at the service address kept with the account, so if Microsoft answers otherwise after a real uninstall, nothing is deleted.

## Further Notes

- Microsoft's documentation was read on 30 November 2026.
- Why not a bot per Workspace: it removes the operator's account, but every customer would register a bot, which is too much setup.
- WhatsApp (#6) waits until this is built.
