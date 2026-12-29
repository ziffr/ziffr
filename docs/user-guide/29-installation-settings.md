<!-- part: Run your Workspace -->
<!-- screens: apps/web/src/app/installation/**, apps/web/src/app/closed/**, apps/web/src/app/server/** -->
<!-- covers: packages/core/src/installation-*.ts, packages/core/src/mailbox*.ts; terms: Workspace -->
# The Installation admin app

Here you run one Ziffr for others: connect mail and chat apps, look after people and Workspaces, and keep it healthy. You need this if you are an **Installation Admin** of a Ziffr for a team, a club or a company; if someone else runs your Ziffr, skip this chapter.

An **Installation** is one running Ziffr with all its Workspaces. Its **Installation Settings** say what it talks to. Being an Owner of a Workspace does not make you an Installation Admin, and being one shows you nothing a Workspace holds.

## Become the first Installation Admin

A new Ziffr has no Installation Admin. Until it has one, it writes a **setup code** to its server log each time it starts, such as `K7Q2-M9XD-4HRT-BW3N`.

1. Sign in to Ziffr.
2. Open `/installation`, for example `https://ziffr.example.com/installation`.
3. Copy the setup code from the server log. With Docker, run `docker compose logs app` in the folder of your Ziffr stack (the one with `compose.yml`). If it has left the log, opening the page writes a new one.
4. Enter it and choose **Claim**. Above the button, **Connect to the Marketplace** is switched on; it says what the server sends ([Marketplace](#marketplace)). Switch it off and nothing is sent; nothing is sent before this step is finished either.

The code works once. After it, the page answers "not found" to everyone who is not an Installation Admin. After five wrong codes in an hour, wait an hour.

Whoever runs the server can instead name Installation Admins by email address in the setting `ZIFFR_INSTALLATION_ADMINS`. No setup code is needed, and those people show as "Named on the server".

As an Installation Admin, your menu at the bottom of the sidebar has **Installation settings**. Where the server runs a release image, the page names the release, such as "This is Ziffr 0.12.0."; the release notes after it are the ones that concern you.

## Add or remove an Installation Admin

1. Open **Administrators**.
2. Under **Add someone who has signed in here, by their email address**, type the address and choose **Add**. The person must have signed in once before.

**Remove** takes someone off the list, yourself included. The last one stays, so add another first. People named on the server stay until the server's settings change.

## The pages

A list on the left of every page leads to the others. On a phone it is one **Installation** menu above the page.

| Group | Page | What you do there |
| --- | --- | --- |
| | **Overview** | See what needs you, the headline numbers and Health |
| | [**Start-up**](#start-up) | See what is done and what is left after setting up: Automation, the MCP servers, the webhook address, tunnel or domain |
| People | [**Users**](#users) | Look after everyone who signed up |
| People | [**Workspaces**](#workspaces) | See Workspaces, give trial days, close one |
| People | [**Deletions**](#deletions) | See and cancel what waits to be deleted |
| Money | **Trials and limits** | [Workspace Limits](#workspace-limits); on Ziffr Cloud also [Trials](#trials) |
| Money | [**Usage**](#usage) | Daily counts and the Usage Key |
| Configure | **Connections** | [Mail](#mail), [replies](#replies-by-email), [Telegram](#telegram), [Slack](#slack), [Teams](#microsoft-teams) |
| Configure | **Messaging limits** | [Sending limits](#sending-limits) and [how long logs are kept](#how-long-logs-are-kept) |
| Configure | [**Announcements**](#announcements) | Lines above every screen |
| Configure | [**Feature access**](#feature-access) | Features, [Marketplace](#marketplace), [bot check](#check-against-bots), [Scheduled Exports](#scheduled-exports), [Demo](#demo), [Tips](#tips), [Feedback](#feedback), [Updates](#updates) |
| Configure | [**License**](#license) | Upload a License |
| Security | **Administrators** | Add or remove Installation Admins |
| Security | [**Second factor**](#second-factor) | Authenticator app and sessions |
| Security | **Encryption and keys** | [Encryption](#encryption) |
| Security | [**Nordwind Workspace**](#nordwind-workspace) | Your own Nordwind Workspace |
| | [**Audit**](#changes) | Who changed what |
| | [**Health**](#health) | Whether Ziffr does its own work |

The [review queue for **Feedback**](#feedback) exists only in the central version (ziffr.net).

**Overview** lists **Needs you**: mail not working, messages late or failed, background jobs that failed, trials ending within 7 days, people who signed up over a day ago and never signed in, and account deletions waiting or failed. Each item opens the right field or page. Below it are numbers (Users, Workspaces, active Workspaces, running trials, values of the day) and a line on [Health](#health). With `ZIFFR_DOGFOOD_DASHBOARD_URL` set on the server, **Numbers** also links to your dogfood dashboard.

Old links such as `/installation#mail` still work. With the phone block on, a phone says "This page needs a larger screen." on these pages.

### Start-up

A checklist for the first days: Automation and its owner account, the two MCP servers, the n8n API key (with a link to where you make it; Ziffr never takes or stores it), connecting your assistant and the stack helper (with the command that adds the stack helper; a settings file the developer installer wrote is left as it is), your Workspace id with a copy button, the webhook address, the tunnel or domain, and a test call. Each step shows whether it is done where Ziffr can know that. No secret is shown. It lists only Workspaces you belong to.

### Settings set on the server

A setting that your server's settings file already has wins over the page. The page shows it as **Set on the server**, and only the file changes it. On hosted Ziffr (Ziffr Cloud), the Workspace Limits, allowances without a plan, days over the limit, days of a trial and of its data, and the wait before an unused Workspace goes are fixed. They show as **Set by Ziffr Cloud**, as does the limit of a single Workspace. Every log and capacity setting stays yours.

## Mail

Ziffr sends requests for values, reminders, replies and invitations once it has a mail server.

1. Open **Connections** and find **Mail**.
2. Fill in **Mail server** and **Sender**. The two deck fields and the SNS topic are optional.
3. Choose **Save**. It works at once, with no restart.
4. Choose **Send a test email**. It goes to the address you signed in with.

"Working" next to the title means Ziffr has what it needs to send.

| Field | What to enter |
| --- | --- |
| **Mail server** | Your SMTP server with user and password, such as `smtps://user:password@smtp.example.com:465` |
| **Sender** | The address emails come from, such as `Ziffr <ziffr@example.com>`. Your mail server must be allowed to send as it |
| **Sender of mailed decks** (`ZIFFR_DECK_MAIL_FROM`) | An address only for decks mailed to outside people, best on its own subdomain, with SPF and DKIM. Empty: hosted Ziffr mails no deck and says so; your own Ziffr uses the usual sender. The note to the person who sent the deck always uses the usual sender |
| **Amazon SES configuration set for mailed decks** (`ZIFFR_DECK_MAIL_SES_CONFIGURATION_SET`) | Amazon SES only: watch bounces and complaints of mailed decks apart |

A test that fails says why: host not found, nothing answered at that host and port, needs a different connection (TLS), login refused, sender refused, recipient refused, message not accepted, or it did not work. You can test three times a minute and ten times an hour. A test records and posts nothing in any Workspace.

- A server inside your own network, such as `localhost` or `10.0.0.5`, is refused unless the server operator allows it. Options after a `?` are refused.
- The mail server is a secret. The page shows only that it is saved and its last four characters. Leave the field empty to keep it.
- To take a saved value off, here or in any other section of these pages, choose **Remove** beside it and confirm.
- Sign-in links use this mail server too where the sign-in service hands them to Ziffr, as with Docker. Otherwise the sign-in service uses the mail server from the server's settings.

### Mail that does not arrive

With Amazon SES, Ziffr can learn that a mail bounced for good or was reported as spam. It then sends no more mail to that address in any Workspace: a **Mail Block**. A temporary bounce blocks nothing. Sign-in links and codes a person asks for still go out, so nobody is locked out. Other mail servers change nothing.

1. In **Amazon SNS topic for bounces and reports**, enter the ARN of the topic SES reports to. Leave it empty to switch this off. The AWS set-up is in the [email guide](../guides/email.md#bounces-and-spam-reports-amazon-ses).
2. To unblock an address you know works again, type it under **Lift a Mail Block** and choose **Lift**.

Owners and Admins see "Mail to this address does not arrive" beside that person or Contact on **Members and Groups** only where a mail of their own Workspace caused the block. They see nothing about why. Other Workspaces see their mail as sent, although it is not handed to the mail server.

## Replies by email

People can reply to a Prompt, question or task by email, once mail works. Choose one way to bring replies back.

| Way | Good for |
| --- | --- |
| **A mailbox** | Simple; recommended if you host Ziffr yourself |
| **Forwarding by a mail provider** | Advanced |

The status is **Off**, **Not working** (something is saved but emails get no reply address yet), **Working by mailbox** or **Working by forwarding**. If both are set up, the mailbox wins for emails sent from then on; replies to earlier emails still arrive by the domain. If you remove the mailbox, replies to emails already sent to it are no longer read. The page warns you before you save.

### A mailbox

1. Make a mailbox used only for Ziffr, such as `ziffr@company.com`. It must accept plus addresses such as `ziffr+anything@company.com`.
2. Under **Replies by email**, choose **A mailbox**.
3. Fill in **Mailbox address** (no plus sign), **IMAP host** (a server name only, no port or options), **IMAP port** (empty means 993; always TLS), **User** and **Password** (an app password where your provider requires one, as Gmail and Microsoft 365 do).
4. Choose **Save**, then **Receive a test email**. You see "The test email arrived".
5. If the page shows the name the mail server calls itself and that is your provider, choose **Confirm this name**.

Signing in with Google or Microsoft is not built. The password is a secret: the page shows only that it is saved. A host inside your own network is refused unless the operator allows it. A value set on the server wins.

What the test checks: Ziffr sends a message to the mailbox through the mail server, reads it, deletes it and shows the name the mail server wrote. When it fails it says what: host not found, port closed, user or password refused, certificate not trusted, plus address refused, or nothing within a minute. It waits up to a minute, uses no Workspace and sends nobody anything. [Health](#health) shows the last success and failure. After three failed minutes in a row the Installation Admins get one email, and one more when it works again.

**Why confirm the name.** Without a confirmed name, replies by mailbox are always held until the person confirms. With it, replies are taken at once when that server vouches for the sender. Only the name the last successful test found can be confirmed, only for that mailbox; changing host or address clears it. The mailbox's server must write its own `Authentication-Results` and remove others. A name equal to the server that sends Ziffr's mail is never offered.

**What Ziffr does to the mailbox.** Every minute it reads at most 50 new messages, only those with a valid reply code after the last plus. Anything else is left untouched. It deletes a reply once it was recorded, posted, proposed or refused, and a second copy of one already taken. A reply held for the person to confirm stays flagged up to 14 days, then is deleted and the person told. A reply over its sender's hourly limit waits up to 24 hours, then is deleted without answer. If the mailbox cannot be reached, nothing is deleted. Gmail and others keep deleted mail in Trash for their own period.

### Forwarding by a mail provider

Replies go to a domain of their own, such as `in.ziffr.example.com`. Your inbound mail provider forwards each one to Ziffr, signed.

1. Under **Replies by email**, choose **Forwarding by a mail provider**.
2. Enter the **Domain for replies**.
3. Choose **Make a signing secret** and **Copy** it into your provider's forwarder. It is shown once; **Make a new signing secret** replaces it at once.
4. Optional: fill in **Provider that vouches for senders**, the name your provider writes in its Authentication-Results header.
5. Under **Setting it up**, add the MX record the page names. The page also shows the current MX records and the address to forward to, which ends in `/api/inbound/email`. The [email guide](../guides/email.md#taking-replies) has a Cloudflare forwarder.
6. Choose **Test replies by email** and reply to the test with anything.

With a vouching provider, vouched replies are taken at once. Without one, or if the provider's header does not say pass, each reply waits until the person confirms it with a one-time link sent to the address the Workspace keeps for them; the section says "Replies by email need confirmation until a provider vouches for senders." Approvals are never taken by email without a vouching provider.

While a mailbox is set up, the forwarding test is not offered. The test address works once, for thirty minutes, reaches no Workspace, and you can run it five times an hour. The page says for example "Tested just now: Your reply arrived, signed, from your address. Your provider vouched for the sender.", or that a reply came from another address or was not vouched for.

## Telegram

One bot serves the whole Installation; each Workspace turns Telegram on for itself on its Connections page.

1. In Telegram, open **@BotFather**, send `/newbot`, and give the bot a name and a username ending in `bot`.
2. Copy the **token**, such as `7000000001:AAF…`. Whoever has it can act as the bot.
3. In **Connections**, paste it under **Bot token** and choose **Save**. The page says "Saved: @acme_ziffr_bot".
4. Optional: **download it** gives a picture; in @BotFather send `/setuserpic`. One bot has one picture, so messages cannot carry a Workspace's own logo.
5. Choose **Test Telegram**, then **Open the bot in Telegram** (works once, for ten minutes), tap **Start** and reply to the bot's message with any number. The bot answers "Telegram works" and the page shows "Tested just now: message sent, answer received".

- Ziffr asks Telegram about the token first and saves nothing Telegram refuses.
- Answers need an `https://` address, or polling on the server (for a laptop). If Telegram cannot send answers here, the token is saved, the section says "Not working" with the reason, and the test is not offered. **Check Telegram** tries again and shows Telegram's last error of the past hour.
- While testing, "No Start yet" means the link was not opened; "Sent, no answer yet" means your answer has not come back, so try **Check Telegram**.
- The test connects you to no Workspace. Five tests an hour.
- **Remove** takes the token off and stops answers; Workspaces then reach nobody by Telegram. A new token does the same for the old bot. The token is shown only by its last four characters.

## Slack

One Slack app serves the whole Installation; each Workspace connects its own Slack workspace.

1. Choose **Create the Slack app**. Slack opens with Ziffr's manifest filled in. Pick the Slack workspace that owns the app and choose **Create**. If the page says Slack only talks to an https address, the server operator sets the https address (`ZIFFR_SITE_URL`) first.
2. Optional: **Download the Slack app icon** and upload it on the app's **Basic Information** page under **Display Information**.
3. On **Basic Information**, under **App Credentials**, copy **Client ID**, **Client Secret** and **Signing Secret** into the fields and choose **Save**. "Working" means Ziffr has all three.
4. In Slack, open **App Manifest** and choose **Verify** next to the events address. Reload Ziffr: "Slack has checked the events address". If not, copy the Signing Secret again.
5. In a Workspace, an Owner or Admin opens **Connections** and chooses **Add to Slack**. A wrong Client ID or Secret shows here.

Without an https address, steps 1 to 3 of the page's own list do not appear. To connect other Slack workspaces, turn on **Manage Distribution** for the app in Slack. Secrets show only their last four characters. A new Signing Secret needs a new **Verify**. The manifest includes `chat:write.customize`, so a Workspace's messages can carry its own name and logo.

## Microsoft Teams

One bot serves the whole Installation; each Workspace connects its own Teams organisation (see [Microsoft Teams](27-connections-and-data.md#microsoft-teams)). You need a public `https` address.

1. Make an Azure Bot with an app registration. Steps and costs are in the [Microsoft Teams guide](../guides/teams.md).
2. Copy these into the fields and choose **Save**.

| Field | What to enter |
| --- | --- |
| **App ID** | The Application (client) ID of the app registration behind your Azure Bot |
| **Client secret** | A client secret's value (not its Secret ID). Teams stops when it expires, until you save a new one |
| `Tenant ID` | The Directory ID of the organisation the app registration belongs to |

The client secret shows only its last four characters.

## Check against bots

A Ziffr that strangers can reach should check that whoever asks for a sign-in link is a person. Ziffr uses Cloudflare Turnstile.

1. In the Cloudflare dashboard, under **Turnstile**, choose **Add widget**, add this Ziffr's domain and pick **Managed**.
2. In **Feature access**, paste **Site key** and **Secret key** and choose **Save**.

Ziffr checks the secret key with Cloudflare first and saves nothing unknown, so a wrong key never locks everyone out. Then the section says "Working", and no sign-in link is sent and no provider opens until the check is passed.

## Users

**Users** lists everyone who signed up, newest first, 50 a page: name, email, status (**Active**, **Blocked** or **Never signed in**, with **Installation Admin** beside it), Workspaces by Role, last sign-in and signup date. Search by name or email, or use the chips **Blocked**, **Never signed in** and **Installation Admins**. The demo's made-up people, Contacts and Feeds are not Users. A list above the table names account deletions that were refused or failed, by id and reason.

Open a row to see the person's facts, Workspaces and Roles, how many View Links, Webhooks and Feeds they made, and audit lines about them. It never shows what a Workspace holds. The **Danger zone** and the row menu hold the actions below. **Erase now** is shown but off.

| Action | What happens |
| --- | --- |
| **Sign out everywhere** | Every browser and app must sign in again. Access Keys and connected assistants keep working. You may sign yourself out |
| **Block** | For an account that must stop now. The person is signed out and cannot sign in |
| **End their access again** | For a Blocked User: ends what they made that is still open |
| **Unblock** | Lets them sign in again |
| **Delete account** | Erases the account at once |
| **Delete account only** | Deletes after seven days, as the person would ask |
| **Delete account and its Workspaces** | For the only Owner of a Workspace |
| **Delete now** | Skips the seven days |

### Block someone

Nothing acts as a Blocked User: replies by email, Slack and Telegram and form links stop, and messages to them stay in the Outbox unsent. Blocking also ends for good, in all their Workspaces, what they made: View Links, Access Keys, connected assistants, keys of Feeds they made, Webhooks (switched off), Personal Webhooks and Calendar Links. **Unblock** does not bring these back. What belongs to a Workspace carries on: Workspaces, Metrics, Shares, Workflows they own, and the Feeds and Webhooks themselves. An Owner may switch the person's Webhook on again. Use **End their access again** if blocking could not end everything, or for people blocked before Ziffr ended what they made.

### Delete an account

**Delete account** (type their email address to confirm; cannot be undone) is refused while they belong to any Workspace. If they are the only Owner, ownership is transferred or the Workspace closed first; otherwise an Owner or Admin removes them, which hands over their work. You cannot delete your own account here or an Installation Admin's. At most 10 an hour.

**Delete account only** is on the page that **Delete account and its Workspaces** opens. It waits seven days (nobody can shorten it). The person is emailed at once and the day before and can choose **Keep my account** in their profile. It is refused for an Installation Admin, yourself, someone who owns a Workspace, or when email cannot reach them. On the day, Ziffr checks again. At most 10 requests an hour. The Changes list records the request, a Keep and the deletion by the person's id only.

### Delete an account and its Workspaces

For the only Owner of a Workspace, the row menu offers **Delete account and its Workspaces**.

1. Choose it. The page lists per Workspace only counts: Metrics, dashboards, decks, people by Role and what is shared outside (View Links, Feeds, Webhooks).
2. Hand ownership over first where you can. **Delete account only** stays refused while they own a Workspace.
3. To go on, type their address, give a reason (kept in the audit, never mailed), tick that you checked the list and choose **Delete account and its Workspaces**.

It needs a second-factor code verified in this session and waits 7 days. It also needs working [mail](#mail): without it, the page says the person cannot be told and nothing is requested. A Workspace with another Owner is never deleted; the person only leaves it. It is refused for a Workspace with a paid plan, the demo, a Nordwind or a Showcase Workspace; billing is never touched. Everyone else in those Workspaces is told at once, by email and in the app, the Workspace takes no new content until the day, and each can download what they own (Metrics with history and notes, dashboards and decks; a Guest only their own values). Cancelling tells them nothing was deleted.

**Delete now**, below those buttons, is for when it cannot wait: type the address, give a reason, tick the box and choose it. The person is signed out and erased at once, with the Workspaces only they own. Nobody is told beforehand, nobody can keep it, and it cannot be undone. It works for a blocked person and without email. The same refusals and the limit of 10 an hour apply, and Changes shows it as its own line.

## Workspaces

**Workspaces** lists every Workspace except demo and Nordwind Workspaces, 50 a page: Owners, kind (**Workspace**, a **Plan**, **Trial**, **Trial ended** or **Closed**), trial days left, people by Role, [Workspace Limit](#workspace-limits), made and last used. Search by name, or an Owner's name or email; narrow with **Trial** and **Trial ending** (ends within 7 days). Open one to see facts, actions and audit lines. **Request deletion** and **Erase now** are shown but off, and you cannot delete a Workspace from this page.

| Action | What happens |
| --- | --- |
| **Change limit** | Gives the Workspace its own limit (not on hosted Ziffr, where Ziffr Cloud sets limits) |
| **Give more days** | Adds days to a running trial, to at most 30 days from today |
| **End trial now** | Ends a running trial today, after a fresh code and the name typed |
| **Close** | Stops the Workspace without deleting it |
| **Reopen** | Brings it back as it was |

**Give more days** sends the trial reminders again and restores the shortened end dates of the trial's Access Keys and View Links. Open invitations keep their own last day. An ended trial cannot be given days. The Workspace's Audit Log records it.

**End trial now** is the trial's ordinary end, and it cannot be undone. Its Owner is told first, by their way of getting messages or by email, even when the trial's messages of the day are used up; if nothing leaves, the page says so and you tell them yourself. Where trials are kept the Workspace stays, or is held when there is no room to open it. Otherwise it closes, its keys and links stop, anyone who would lose their account with it is told the day too, and it is deleted after the grace days. A Workspace with a Plan of Ziffr Cloud's, or of a paying Organisation, cannot be ended here.

**Close** asks you to write whom members should ask. Nobody can sign in, links, mail, Feeds, Webhooks, Workflows, Prompts and Retention stop, and everything is kept. Members read "This Workspace is closed. Ask" and your contact. Owners get an email on closing and reopening. A closed Workspace is not deleted for being unused.

## Deletions

**Deletions** lists accounts and Workspaces waiting to be deleted, soonest first. Each waits seven days (a Workspace's Owner can delete sooner with **Delete now**). Choose **Cancel** to stop one. Ziffr emails the person or the Owners that nothing was deleted; if the email cannot go, it is still cancelled and the page says so.

## Feature access

**Feature access** lists the features that are not part of every Plan, such as Release Lists, and where each value comes from.

- Without Ziffr Cloud, every feature is on for every account, and the page says so.
- With Ziffr Cloud, it shows what each Plan gives and each account's override, with reason and end date. Ziffr Cloud sets all of it.
- The check looks at the account that owns a Workspace, so all of its Workspaces get one answer. When access ends, what exists keeps working; only what adds reach, such as a new Recipient or a new Release, waits.

The small switches below are on the same page.

## Updates

When a newer Ziffr is out, everyone who is signed in sees **Update available** at the bottom of the menu (on a phone, under **More**). It stays until the Installation is updated.

- An Installation Admin sees the version that is out, the version that runs, the command to run on the computer where Ziffr is installed, and **What's new**. The **Overview** page shows the same.
- Everyone else is asked to ask their administrator.
- It never shows on View Links, on signed-out pages, in the demo or while presenting.

To find out, the server asks `https://github.com/ziffr/ziffr/releases/latest` at most once a day. GitHub sees this server's IP address, as with any request; no Ziffr address, version or data is sent. If GitHub cannot be reached, nothing is shown.

It is on unless you set **Updates**, **Check for updates** to **Never** (or the server variable `ZIFFR_UPDATE_CHECK=false`). Hosted ziffr.net has neither the notice nor the setting.

## Marketplace

The **Marketplace** lists Starter Kits others made. A server is connected to it unless you switch that off; without it, Owners and Admins get the Starter Kits that come with Ziffr or install one from a file.

1. Under **Connection**, choose **On** or **Off**.
2. Leave **Marketplace address** empty for Ziffr's own, and save.

The switch at set-up is the same setting. An Installation that was running before the connection became the default sees one notice on this page until it is answered; **Keep it on** records only that you saw it. To stay disconnected, set `ZIFFR_MARKETPLACE=off` before you upgrade.

**The daily message.** While the connection is on and set-up is finished, the server sends the Marketplace one message a day with two things: the Count Number (a random number for this server) and the Ziffr version. The Count Number is made from the Installation ID in a way that cannot be traced back, so it is not linked to a License. The message holds no name, address, person, Workspace or count, and it is how Ziffr's maker learns how many servers run Ziffr. A demo and a test run send none. **What the Marketplace connection sends** on this page shows the Count Number, the last message sent, the last answer and the last failure. Switching the connection off stops it at once.

"Working" means it is on and the address is accepted. An address starts with `https://`, has no user or `?` part and is never inside the server's network unless `ZIFFR_ALLOW_PRIVATE_MARKETPLACE=1`. With a licence for paid Starter Kits, the Marketplace page lists them under **Starter Kits** with a count.

Only the server asks the Marketplace: for lists, a Starter Kit's file, daily newer versions and the daily message. It sends a search, a kit's id and version, the list of installed Marketplace kits (not by Workspace) and Ziffr's version, and never a Workspace's or person's data. It also reads a kit's comments.

**Anonymous counts** (on unless you set it to off) decides whether the server tells the Marketplace that a Starter Kit was installed, favourited or unfavourited: the kit's publisher and name and which of the three, with no person, Workspace, server identity or Ziffr version. Nothing is sent from the demo or a Practice Workspace, or while the connection is off. See [what the counts are](23-starter-kits.md#anonymous-counts). Every file must carry the Marketplace's signature and passes every check before anyone sees it.

## My Starter Kits

Whether Members and Owners can make their own drafts (**My Starter Kits**, see [Starter Kits](23-starter-kits.md#my-starter-kits)) is the server variable `ZIFFR_PACK_DRAFTS`: `1` switches it on. It has no field on these pages.

## Demo

**Offer the demo** decides whether the sign-in page has **Or try the demo first**: **Offered on the login page** or **Not offered**. With Docker on a domain the server turns the demo off, and it shows as set on the server. On a laptop it is offered unless you choose otherwise. A demo-only Ziffr is set so on the server, and nobody signs in there.

**Visitors may change the demo** (off by default) works only on a demo-only Ziffr. Visitors can then try everyday work: entering values, answering as demo people, approving, locking, dashboards, decks, Snapshots, Metrics, Questions, Tasks and sharing among demo people. Everyone sees it, and it starts fresh 15 minutes after a change (see [Getting started](02-getting-started.md#when-the-demo-lets-you-change-things)). Nothing is ever sent from the demo, and the Workspace's settings and people, Contacts, invitations, View Links, keys, Feeds, Webhooks and uploads stay refused. Switching it off closes changes at once. Set it in the server's settings file if you can: the clock for the 15-minute reset reads only its own environment (with Docker Compose use `compose.override.yml`), so a value saved only here keeps the nightly schedule. See [Running a public demo that visitors may change](../guides/self-hosting.md#running-a-public-demo-that-visitors-may-change).

## Tips

Tips are short emails about one thing Ziffr can do that a person has not used yet. They need [Mail](#mail) and the server's [scheduled jobs](../guides/jobs.md) (Docker Compose calls them; elsewhere add `POST /api/jobs/tips`). Check what your law asks before you switch them on.

| Setting | What it does |
| --- | --- |
| **Tips by email** (`ZIFFR_TIPS`) | **Offered** or Off (default). Off: nobody is asked and nothing is sent. Offered: each Owner, Admin and Member is asked once on Home after their first value; only their own yes counts. Their switch is under [Emails](28-your-settings.md#tips-by-email) |
| **Sender of Tips** (`ZIFFR_TIPS_MAIL_FROM`) | Optional own address, so complaints do not hurt other mail; empty means the usual sender |
| **Tips on by default in trials** (`ZIFFR_TIPS_DEFAULT_FOR_TRIALS`) | For hosted Ziffr. **On by default** or **Only after a yes** |
| **Welcome email** (`ZIFFR_WELCOME_MAIL`) | For hosted Ziffr, as it links Ziffr's own user guide and YouTube channel. **Sent** or Off |

Where Ziffr learns of [bounces](#mail-that-does-not-arrive), it sends no Tips to those addresses; otherwise watch your mail provider.

With Tips on by default, every Owner, Admin and Member who joins a running trial gets them without being asked, and keeps them after buying a plan. People who joined before you first turned it on are never added, nor are people who said no, used a stop link or stopped request, summary or invitation emails. The sign-in page, trial join page and First Steps say so. A trial that ends without a plan gets no more, and switching the setting off stops them for everyone who did not say yes.

The **Welcome email** goes once to each Owner, Admin and Member who signs up after you switch it on: what Ziffr is, the next step, help and a link to Your channels. A trial's Owner also reads its length, limits and end. Demo, Guests and earlier people get none. The same switch sends the two [reminder emails](02-getting-started.md#reminders-to-finish) after 2 and 7 days to people who have not finished the Setup Guide. It needs Mail and the `POST /api/jobs/deliveries` job.

## Feedback

**Ask people whether they like Ziffr**: **Ask now and then** or **Never ask**; empty means on for hosted Ziffr and off elsewhere. The card "Enjoying Ziffr?" shows only to Owners, Admins and Members who submitted values on at least 3 days, never in the demo, to Guests or on a View Link. It appears at most three times (after 30, then 60 days), never again after **Star on GitHub** or **Don't ask again**. A yes opens Ziffr's GitHub page; Ziffr tells GitHub nothing. **Not yet** asks "What is missing?"; the words are kept without the name (up to 1,000 characters, newest 500), and the section lists the latest 50. Someone who said something is missing is asked again after 90 days, without the star.

These apply only to the central version (ziffr.net):

- **Feedback from people**: **Post directly** (default) files each feedback on GitHub. **Review first** holds it in **Feedback waiting for review**, a table without names. **Approve** files it, **Edit** changes the words first (the person sees them with a note), **Reject** needs a reason, which the person reads in My feedback. A change applies to new feedback only.
- **Feedback the whole Installation takes a day**: 20 to 100,000, empty means 200; it cannot be switched off. Over it, new feedback is refused with "Feedback is paused for today. Please try again tomorrow."

## Scheduled Exports

The limits for [Scheduled Exports](../guides/scheduled-exports.md), under **Feature access**:

| Field | Values |
| --- | --- |
| **Pushing files to a team's storage** | **Allowed** (also when empty) or **Not allowed** |
| **Hours the files are kept** | 1 to 720; empty means 48 |
| **Largest file, in MB** | 1 to 500; empty means 50 |
| **Private hosts a destination may name** | Exact host names, comma separated, inside the server's network; empty means none |

## License

**License** shows the **Installation ID**. In this version a License changes nothing yet: every feature stays on. To install one, choose **Upload a License**, pick the **License file** or use **Or paste its text**, and choose **Install**.

## Workspace Limits

A **Workspace Limit** is the most Metrics a Workspace may hold. Archived Metrics do not count; Derived Metrics do. With no default and no own limit a Workspace has no limit, which is how most Installations run.

1. Open **Trials and limits**.
2. Enter a **Default limit** and **Name of the default**, such as 10 and "Standard", and choose **Save**. Empty means no limit.
3. To give one Workspace its own limit, choose **Change** on its row, enter the most Metrics and a name such as "Team". **Use the default** gives it back.

The demo never has a limit, and a Trial Workspace keeps its own rule of 25 Metrics while it runs. A limit set by Ziffr Cloud says so; saving here overrides it until Ziffr Cloud sets it again.

| Field | What it does |
| --- | --- |
| **Workspaces without a plan**, **People without a plan**, **Guests without a plan** | Hosted only: the most Workspaces, members and Guests of an Organisation without a paid plan. A grant or plan overrides; nobody is removed |
| **Days over the limit** | 0 to 90, default 14. 0 makes the limit hold at once |
| **Days between two such periods** | 0 to 730, default 90. 0 gives new days whenever a Workspace comes back under |
| **Days from warning to deletion** | 7 to 90, default 14. Lowering it never deletes sooner than a warning said |
| **Delete unused Workspaces after** | 30 to 3650 days (hosted uses 90); empty: never |

**Over the limit** everything keeps working and values keep arriving. The first Metric over it starts 14 days with room for 10 % more (at least one). After that, no new Metric is made and no Archived one brought back while the Workspace holds its limit or more. A limit set below what a Workspace holds starts the days too. Each change is in the Audit Log and in Changes. The change takes effect at once, in the database check too.

**Unused Workspaces** are deleted only on the default limit, never of a paying Organisation, only while a default limit is set and where Ziffr sends email. Used means anyone signs in or opens a page signed in, or a value arrives by any Source; reading by View Link, API or assistant does not count. After the days you set, every Owner gets one email, always by email, with the deletion day 14 days later, that one sign-in or value keeps it, and a link to download its values. If still unused, the key is destroyed first, then the Workspace deleted; a person whose only Workspace it was goes with their sign-in, unless an Installation Admin. A warning older than three weeks no longer counts, and one not sent never deletes. Trials, the demo and Workspaces with own limits are never deleted this way.

## Trials

Trials exist only on a Ziffr Cloud deployment. Elsewhere there is no trial section and every Workspace is an ordinary one. If the server's settings file, or a section saved by an older version, still sets trial days, no Workspace can be made until that is removed.

The section holds what happens when a trial ends and whether trials may have Webhooks. **New trials, daily summary** (`ZIFFR_TRIAL_SUMMARY`, off unless **Sent**) emails Installation Admins who have signed in once a day from 06:00 UTC when a trial started since the last summary: counts of running trials and paying customers, then new ones newest first (Workspace, Owners, start, end; at most 20). Its button opens [Workspaces](#workspaces). The first covers trials after you switch it on; demo and Nordwind Workspaces are left out. It needs Mail and the `POST /api/jobs/deliveries` [job](../guides/jobs.md).

## Trial Limits

Hosted Ziffr only. They bound every trial.

| Limit | Range | Empty means |
| --- | --- | --- |
| **Days a trial lasts** (new trials) | 1 to 30 | 30 |
| **Days a trial's data stays after it ends** | 1 to 60 | 7 |
| **Trials at once** | 1 to 100,000 | 500 |
| **People in a trial** (Owner and open invitations included) | 1 to 25 | 5 |
| **Invitation emails a trial sends a day** (resends count; 0 none) | 0 to 50 | 10 |
| **Invitation emails all trials send a day** (0 none) | 0 to 5,000 | 500 |
| **Metrics** | 5 to 100 | 25 |
| **Messages a trial sends a day** (email, Slack, Telegram) | 10 to 500 | 100 |
| **Access Keys that work** | 1 to 10 | 2 |
| **Feeds, and Feed Keys per Feed** | 1 to 10 | 2 |
| **Connected assistants** | 1 to 5 | 1 |
| **Webhooks** (Workspace and personal; 0 off) | 0 to 10 | 2 |
| **Webhook sends a trial makes a day** | 10 to 1,000 | 200 |
| **View Links that work** (0 none) | 0 to 20 | 5 |
| **Recipients of Release Lists** (all lists; 0 no lists) | 0 to 25 | 5 |

Ziffr Cloud may set them; the two day limits are Ziffr Cloud's alone. A limit it set shows **Set by Ziffr Cloud**, one from the server's file **Set on the server**. Changes apply to running trials at once, except the days. Lowering never deletes or stops what a trial has.

## Sending limits

Every Workspace, person and API key has a ceiling on what it can send and store, so one cannot use up your mail provider, chat apps or server. Under **Messaging limits** each shows its range and normal value; leave a field empty for the normal one. Each is also a `ZIFFR_LIMIT_...` environment variable, and a value on the server wins.

Generated from the code, with the range each may be set to and its normal value (`pnpm test` fails when this table is out of date):

<!-- generated:sending-limits -->
| Setting | Safeguard | Range | Normal | What it does, and when to change it |
| --- | --- | --- | --- | --- |
| `ZIFFR_LIMIT_EMAILS_PER_WORKSPACE_PER_DAY` | Emails per Workspace per day | 50 to 100,000 | 500 | The emails one Workspace may send in 24 hours; the rest wait in the queue. A small mail provider may allow a few hundred in all. |
| `ZIFFR_LIMIT_CHAT_MESSAGES_PER_WORKSPACE_PER_DAY` | Telegram, Slack and Teams messages per Workspace per day | 50 to 50,000 | 500 | A Workspace may send this many messages by each of the three in 24 hours. The providers' own limits stay below it. |
| `ZIFFR_LIMIT_EMAILS_PER_PERSON_PER_DAY` | Emails per person per day | 20 to 5,000 | 300 | The emails one person may cause in 24 hours as the sender of requests, questions and notices, over all their Workspaces. |
| `ZIFFR_LIMIT_SEND_ATTEMPTS` | Tries per message | 1 to 10 | 5 | How often a queued email or chat message is tried before it counts as failed. A flaky mail server may need more. |
| `ZIFFR_LIMIT_ALERTS_PER_WORKSPACE` | Alerts per Workspace | 50 to 10,000 | 500 | The most Alerts one Workspace may hold in all. Those it holds above a lowered number stay. |
| `ZIFFR_LIMIT_ALERT_MESSAGES_PER_WORKSPACE_PER_DAY` | Alert messages per Workspace per day | 100 to 100,000 | 2,000 | The messages Alerts may send for one Workspace in a day, over all channels. After it Alerts still fire into the list; only the messages wait for tomorrow. |
| `ZIFFR_LIMIT_INVITATION_EMAILS_PER_WORKSPACE_PER_DAY` | Invitation emails per Workspace per day | 10 to 2,000 | 50 | The invitation emails one Workspace may send in 24 hours. Each person may still send at most 50 a day. |
| `ZIFFR_LIMIT_VALUES_PER_KEY_PER_DAY` | Values per API key per day | 100 to 1,000,000 | 1,000 | The values one API key may submit in 24 hours. A program that sends every minute for 20 Metrics sends 28,800 a day. |
| `ZIFFR_LIMIT_VALUES_PER_FEED_PER_DAY` | Values per Feed per day | 1,000 to 10,000,000 | 10,000 | The values one Feed may record in 24 hours over all its keys. A person pasting values is held to the same number. |
| `ZIFFR_LIMIT_CALLS_PER_KEY_PER_MINUTE` | Calls per API key per minute | 30 to 6,000 | 60 | The calls one API key may make in any 60 seconds. |
| `ZIFFR_LIMIT_WEBHOOKS_PER_WORKSPACE` | Webhooks per Workspace | 1 to 50 | 5 | The Webhooks one Workspace may hold. A Workspace that holds more than a lowered number keeps them; only new ones wait. |
| `ZIFFR_LIMIT_WEBHOOK_SENDS_PER_WORKSPACE_PER_DAY` | Webhook sends per Workspace per day | 100 to 1,000,000 | 10,000 | The sends a Workspace's Webhooks make in a day; past it they wait for tomorrow. |
| `ZIFFR_LIMIT_SIGN_IN_LINKS_PER_NETWORK_PER_HOUR` | Sign-in links per network address per hour | 5 to 500 | 20 | The sign-in links one network address may ask for in an hour, for any addresses. A company or school behind one address, all signing in at nine on Monday, needs more. |
| `ZIFFR_LIMIT_CONTACTS_PER_WORKSPACE` | Contacts per Workspace | 100 to 100,000 | 1,000 | The Contacts one Workspace keeps at most. |
| `ZIFFR_LIMIT_SNAPSHOTS_PER_DASHBOARD` | Snapshots per dashboard | 100 to 50,000 | 500 | The Snapshots one dashboard keeps at most. |
| `ZIFFR_LIMIT_ALERTS_PER_PERSON` | Alerts per person | 1 to 200 | 20 | The most Alerts one person may hold in one Workspace. This is the ceiling: a Workspace's Owners may lower it for their Workspace, never raise it. Alerts held above a lowered number stay. |
| `ZIFFR_LIMIT_ALERT_MESSAGES_PER_PERSON_PER_DAY` | Alert messages per person per day | 1 to 200 | 20 | The Alert messages one person is sent in a day; after it Alerts still fire into the list. This is the ceiling: a Workspace's Owners may lower it, and each person may lower it for themselves, never raise it. |
| `ZIFFR_LIMIT_VALUES_PER_PERSON_PER_DAY` | Values per person per day | 100 to 1,000,000 | 2,000 | The values one person may submit in 24 hours, by every way: the web form, a form link, a reply to a question, an API key or an assistant. It is counted in each Workspace on its own. Values sent by a Feed or pasted are held to their own limit. |
| `ZIFFR_LIMIT_VALUES_PER_WORKSPACE_PER_DAY` | Values per Workspace per day | 1,000 to 1,000,000 | 10,000 | The values one Workspace may take in 24 hours from signed-in people and their tools: the web form, replies to questions, API keys and assistants. Values sent by form links, Feeds and pastes are counted apart (see below), so they never use up this room. |
| `ZIFFR_LIMIT_VALUES_PER_WORKSPACE_BULK_PER_DAY` | Feed and pasted values per Workspace per day | 10,000 to 1,000,000 | 100,000 | The values one Workspace may take in 24 hours from all its Feeds and pastes together. Each Feed and each person pasting keep their own limit as well. |
| `ZIFFR_LIMIT_VALUES_PER_WORKSPACE_LINKS_PER_DAY` | Form link values per Workspace per day | 300 to 300,000 | 3,000 | The values one Workspace may take in 24 hours from all its form links together. They are counted apart from the values of signed-in people, so links never use up that room. Each link keeps its own limit as well. |
| `ZIFFR_LIMIT_VALUES_PER_FORM_LINK_PER_DAY` | Values per form link per day | 20 to 100,000 | 300 | The values one form link may take in 24 hours. A link is for one person, so a few values per Metric a day is normal; a person who fills in many Metrics at once may need more. |
| `ZIFFR_LIMIT_FORM_VALUES_PER_PERSON_PER_MINUTE` | Values sent from the web form per person per minute | 10 to 600 | 30 | The values one person may send from a Metric's page in any 60 seconds. A person typing never reaches the default; it stops a script, which would load the server. |
| `ZIFFR_LIMIT_ASSISTANT_INVITATIONS_PER_PERSON_PER_DAY` | Invitations by spoken yes per person per day | 1 to 5 | 5 | The invitations one person's assistants may make in 24 hours after a spoken yes, over all connections. |
| `ZIFFR_LIMIT_ASSISTANT_SHARES_PER_PERSON_PER_DAY` | Shares by spoken yes per person per day | 1 to 20 | 20 | The Shares one person's assistants may give in 24 hours after a spoken yes. |
| `ZIFFR_LIMIT_ASSISTANT_WORKSPACES_PER_PERSON_PER_MONTH` | Workspaces made by assistants and programs per person in 30 days | 1 to 3 | 3 | The Workspaces one person's assistants and programs may make in 30 days, over all connections and API calls. One a day in any case. |
| `ZIFFR_LIMIT_ASSISTANT_NEW_ADDRESSES_PER_PERSON_PER_DAY` | New outside addresses by spoken yes per person per day | 1 to 5 | 5 | The new outside addresses one person's assistants may reach in 24 hours after a spoken yes, all ways together. |
<!-- /generated:sending-limits -->

An Installation whose API keys together send more than 10,000 values a day should raise the Workspace limit. Alerts per person and Alert messages per person per day are ceilings that a Workspace's Owners and each person may lower, never raise (see [Workspace settings](25-workspace-settings.md#limits)); a lower ceiling here applies over a higher Workspace value. A person can have only two sends from a Metric's page under way; a third is refused with "Slow down a little: try again in 2 seconds".

None can be switched off. A number outside the range is refused, and a wrong server value is ignored for the normal one. They are the same for every Workspace, Ziffr Cloud never changes them, and lowering one never deletes what exists. A change takes effect within seconds. Limits the database enforces, such as values a Metric takes a day, are not set here.

## How long logs are kept

What is older than these days is removed by itself. A value outside the range is ignored for the usual one, and the section says so.

| Field | Range | Default |
| --- | --- | --- |
| **Days the Audit Log is kept** | 365 to 3,650 | 730 |
| **Days the log of calls by key is kept** | 7 to 730 | 90 |
| **Days the Webhook send log is kept** (Owners and Admins read it on Webhooks) | 1 to 90 | 14 |
| **Days View Counts are kept** | 90 to 800 | 400 |
| **Values one Retention takes a night** (per Metric) | 500 to 100,000 | 5,000 |

Below 730 days the page warns that who did what back then can no longer be told. The Audit Log is never kept shorter than a Retention or open Approval needs: the page refuses and says the minimum, so cancel the Retention or decide the Approval first. The database refuses to remove an event younger than a year.

## Usage

**Usage** shows daily counts: Workspaces, people, Metrics, dashboards, decks, values by Source, program calls and openings. It never shows a name or value, and nothing is sent anywhere. Ziffr counts each day at 04:40 UTC for the day before, so a new Installation shows figures from its second day.

- **The last 30 days** lists days newest first. With fewer than 3 Workspaces only totals show; in larger Installations a figure for one kind or Source is left out on a day with fewer than 3 Workspaces behind it. Kit figures show only for Marketplace Starter Kits that 3 or more Workspaces hold.
- **Tips** shows how many people have [Tips](#tips) on, got one and stopped them, and per Tip how many got it, how many did what it describes and the share (from records today; no opens or clicks tracked; the latest 500 for large Tips). Otherwise "No Tips sent yet".

**Counting rules.** `api_calls`, `feed_calls` and `mcp_calls` are counted in memory and written once a minute, so a crash loses at most a minute. `mcp_calls` are calls of the remote MCP Server; a local MCP Server uses an Access Key and counts as `api_calls`. Values count by Source: `values_feed`, `values_mcp`, `values_api`; Derived Metrics are computed when opened and have none. `signups` are accounts made that day by people who belong to a counted Workspace. `people_active_7d` counts sign-ins in 7 days, so a long open session is not counted; `workspaces_active_7d` counts use within 7 days, including arriving values. `trials_started`, `sizes_booked` (a Plan booked by Ziffr Cloud) and `workspaces_deleted` count events. A missed day is rebuilt from records and creation dates: deleted things are missing, and kinds, Workflows, 7-day figures, calls and openings are left out.

**Usage Key.** A program reads the same figures from `GET /api/v1/installation/usage` with a Usage Key.

1. Choose **Make a Usage Key** and **Copy** it. It is shown once.
2. Send it as `Authorization: Bearer <key>`.

One key at a time. **Make a new Usage Key** replaces it and **Revoke** ends it. It opens only that address, up to 60 calls an hour; anything else answers "not found".

**Workspace left out.** Pick one of your own Workspaces (usually the one with your own numbers) and choose **Save** to leave it out of every figure, from the next day's count. **None** brings it back. Only its Owner can change or remove the choice (`ZIFFR_USAGE_EXCLUDE_WORKSPACE`).

**Product analytics.** On unless you switch it off. It works only where the operator set a PostHog key and salt, as hosted Ziffr does. The server sends a few named events with short words or numbers, a salted hash for the person and the Workspace as a group: never a name, value, note, address or IP. **Off** stops it within a minute. See [Product analytics](../guides/analytics.md).

## Announcements

An **Announcement** is one plain line above every screen, such as for maintenance.

1. Open **Announcements** and choose **Add an Announcement**.
2. Fill in the fields below. The **Preview** shows the line.
3. Choose **Add**. **Change** on a row opens it again; **Switch off** keeps it, **Switch on** brings it back, **Delete** removes it after asking.

| Field | What it means |
| --- | --- |
| **Words** | Plain text, at most 280 characters |
| **Link**, **Words for the link** | Optional; an `https://` address and what it is. Never opened by itself |
| **Level** | **Info** or **Warning (shown first)** |
| **Starts**, **Ends** | Optional, in your browser's time zone |
| **Shown to** | **Everyone** or **The demo only** |
| **Also show it on the sign-in page** | For everyone only; shows words, link and level |
| **Cannot be dismissed** | For a running maintenance window |
| **Switched on** | Whether it is active |

The list shows each as **On**, **Scheduled**, **Ended** or **Off**. At most 20 can be on at once. Changes are listed with their words. A Workspace's Owners and Admins can write their own lines; yours show above them (see [Announcements](25-workspace-settings.md#announcements)).

## Encryption

Every Workspace has its own **Workspace Key**, kept only wrapped under the Installation's `ZIFFR_SECRETS_KEY`. Ziffr seals with it the words people write, Contacts' details, the Outbox, the intake log and the Audit Log. Rows from before an upgrade are clear until a job seals them, a few hundred every five minutes. **Encryption and keys** shows the section **Encryption of Workspaces**:

- Counts of fully encrypted Workspaces, keys, values still clear and moving to a newer key version. Without `ZIFFR_SECRETS_KEY` nothing is encrypted and the job waits.
- **Held back** rows could not be sealed, such as two Contacts with one address; an Owner can remove one on **Members and Groups**. Values that **do not open** are counted apart and left alone.
- A table by kind of value, and Workspaces with the most urgent first. When no line shows a key wrapped under the previous Installation key, `ZIFFR_SECRETS_KEY_PREVIOUS` can go.
- The list holds the 50 Workspaces that need most attention. **Change key** on a row, then **Change the key**, makes a new key version, after an incident or when its Owner asks. It takes over after about ten minutes; a job reseals old values, then destroys the old version once all is moved and a quarter hour has passed. It is recorded in Changes and the Audit Log.

No key is ever shown. Back up `ZIFFR_SECRETS_KEY` apart from the database: without it, nothing in the database is readable.

## Health

**Health** shows whether this Ziffr does its own work.

- **Release**: the running release with release notes. Ziffr does not look for newer ones; the newest is on GitHub and in `version.json` on docs.ziffr.net. On Ziffr Cloud every page footer says "Ziffr" and the number.
- **Messages**: whether mail, Telegram and Slack work, how replies by email stand, how many messages wait and since when, and how many failed for good in 24 hours and 7 days, by channel (Teams counted too). A message due for over 30 minutes raises a warning: check the server clock and the connection.
- **Background jobs**: when each last ran, how often it is called, and failed Workflow and Retention runs in 7 days. A job with nothing to do records nothing. Trial clean-up, unused Workspaces and the monthly usage email record no run.

## Second factor

Where the server sets `ZIFFR_ADMIN_MFA=required` (always on Ziffr's hosted service), every Installation Admin needs a code from an authenticator app as well as signing in. Without one set up, you land on **Second factor** and see nothing else.

1. Choose **Set up an authenticator app**. You need a sign-in from the last 15 minutes; otherwise choose **Sign in again**.
2. Scan the code with your app and enter one code.

After that you are asked once per sign-in and are never offered a sign-in link instead. Where it is not required (the default on your own server) you can set one up anyway. Five wrong codes in ten minutes lock your pages for fifteen; one network address may try 20 codes an hour. Every try and lock is in the Audit (person and address only; addresses cleared after 90 days). There are no recovery codes: if you lose your app, ask the person who runs the server.

## Sessions at the Admin Address

Where a second factor is required, these actions ask for a code verified in this session: deleting, closing and reopening a Workspace, deleting an account, blocking and unblocking, giving trial days, making or revoking a Usage Key, confirming the mail server's name, changing a Workspace Limit, key, Announcement, setting or licence, and adding or removing an Installation Admin. A code from sign-in counts for the session, at most 8 hours. If the session has none, the action says so and nothing is lost: open **Second factor**, give a code under **New code for deleting, closing and other changes**, and do it again.

At an Admin Address, signing in makes an **admin session**: at most 8 hours, ending after 60 minutes without a click (the audit shows **Admin session ended (time limit)**). Signing in at the app's address does not open the Admin Address, and the other way round. **Sign out everywhere**, at the bottom of **Second factor**, ends every session of yours at both.

## An address of its own

Whoever runs the server can give these pages an **Admin Address**, such as `https://admin.example.com`, and restrict who reaches it. The pages then answer only there. It serves only sign-in and these pages; **Open Ziffr** leads back, and **Installation settings** in your menu takes you there. Set-up is in the [self-hosting guide](../guides/self-hosting.md#an-address-of-its-own-for-the-installation-settings). A change is accepted only from its own pages, which browsers are told not to keep, index or show inside another site. A wrong name typed to confirm is refused after ten tries an hour.

## Nordwind Workspace

A **Nordwind Workspace** is a private copy of the demo company, **Nordwind Demo**, to try everything without touching real numbers or reaching real people. Everyone gets one at first sign-in; a Guest does not. A demo-only Installation offers none.

1. Open **Your settings**, **Profile**, find **Nordwind Workspace** and choose **Open** (or **Make a Nordwind Workspace**). Installation Admins find the same section here under **Nordwind Workspace**.
2. It takes up to a minute and opens by itself. Meanwhile it shows "Being set up, a few moments"; then **Open it**, **Start over** and **Delete** appear. After 15 minutes you can start it over.

It is listed last in the Workspace switcher and may be renamed. One made or started over at the Admin Address opens on the app's address: choose it in the switcher.

You take the Owner's place. The others are made-up people who cannot sign in (addresses end in `.invalid`); you can give them things to send and approve, fill Starter Kit Positions and share with them. They answer your questions, and **Show me** on the Inbox page makes one give you a Task, ask a Question, send a value to approve, tell you someone submitted or fire an Alert.

- **Nothing leaves it.** No email, chat message, Access Key, Token or Webhook reaches outside, and no chat app connects. Messages arrive in your **Inbox** ([The Inbox of a Nordwind Workspace](27-connections-and-data.md#the-inbox-of-a-nordwind-workspace)), where you can answer an email.
- Values still come in by hand, Feeds and form links.
- Only you see it. It counts towards no limit, is never deleted as unused and has no Retention. You can take its Workspace Export, which holds only made-up people and you.
- Where the demo lacks numbers back to the previous Fiscal Year or a Target, the copy gets made-up ones. After a Starter Kit Set up you can [fill its Metrics with made-up numbers](23-starter-kits.md#made-up-numbers-in-a-nordwind-workspace).
- Not copied: images in Themes and decks, Questions, Tasks, Findings, pinned dashboards. Where the demo is off here, numbers are not refreshed and the page says when they end.

**Start over** deletes it with its key and makes a fresh copy. **Delete** removes it until you make one again. Both ask you to confirm.

### Try "All values are in"

The Workflow **Monthly finance close** tells you when the month's last number is in (a [Tell step](13-workflows.md)). You are its only Approver.

1. Open **Revenue**, choose **Record a value**, type this month's number and save. Do the same for **Orders** and **Cost**.
2. A number off its Target or far from last month is checked first: open **Connections**, then **Inbox**, and reply `confirm` to each "Check your value" message ([Checking your own value](13-workflows.md#checking-your-own-value)).
3. About a minute after the third, **All values are in for <month>** is in the **Inbox** and the [Outbox](app:/connectors/outbox).

A Nordwind Workspace made before this example has none of it: **Start over** gets it.

## Organisations, Analyze and Ask Ziffr

These are set on the server; they have no field on these pages.

| Variable | What it does |
| --- | --- |
| `ZIFFR_ORGANISATION_ADMIN` | For hosted Ziffr. On: Organisation Admins of an Organisation that holds the feature see who works in its Workspaces and can make or step down Organisation Admins (see [Organisation](25-workspace-settings.md#organisation)). Counts only. A License cannot switch it on |
| `ZIFFR_BILLING_AT_ORGANISATION` | For hosted Ziffr. On: the Organisation's Billing Owner pays for its Plan (the first Organisation Admin until one is named); other Organisation Admins get an email on payment trouble, a planned change or the end. Off: each Workspace's own Billing Owner pays |

### Analyze

`ZIFFR_ANALYZE_LAYOUT` picks the Analyze screen for everyone: the usual layout (default) or the new one, which shows each answer as the widget it can become, takes one sentence to ask and collects answers as a timeline (see [The new layout](19-analyze.md#the-new-layout)). Data and access stay the same.

### Ask Ziffr

`ZIFFR_ASK_ZIFFR` is on unless set off for the whole Installation. Off, no Workspace gets answers to open questions in chat apps and they give their usual reply. Keys, limits and recent questions stay. Use it if a provider or bill goes wrong.

## What an Installation Admin can see

| About | What you see |
| --- | --- |
| **User** | Name, email, signup and last sign-in, blocked or Installation Admin, number of Workspaces |
| **Workspace** | Name, Owners' names and emails, kind, trial dates, limit, counts of people, Metrics and dashboards, made and last used |
| **Installation** | [Usage](#usage) totals, waiting and failed messages, background job times, encryption progress, feedback without names |

You never see a Metric's name or value, a note, comment, dashboard or deck content, a Contact, or any key or secret, and you cannot sign in as someone else. Tell your users about this, for example in your privacy notice. Whoever runs the server and database can reach more than any page shows (see [Encryption](#encryption)). The Audit records that a person [downloaded their own data](28-your-settings.md#download-my-data), never the content.

## The Server section

On a managed server, an Owner or Admin of a Workspace has a **Server** item in the menu (on a phone, under **More**). It is for the people the server's console lists: its administrator. The Workspace for Ziffr operations does not count: an administrator who has only that one chooses **New workspace** in the Workspace switcher first. You need a second-factor code from the last 8 hours.

- **Status**: what runs on the server, disk space, the last backup and the Ziffr version. You can restart n8n here. Times in this section are shown in your Workspace's time zone.
- **Connect**: add or replace the login of each system your automations read. Each system says **connected**, **refused** (a login is saved, but its last test was refused) or **not connected**. What you type goes from your browser straight into the automation engine; Ziffr never receives it. Replacing a login that is already there also asks for a code from your account on the server page (not the one of Ziffr); set that account up once, with the set-password link you can ask for on the server page's sign-in.
- **Logs**: what the services wrote, with secrets and addresses blacked out. Each look is recorded.
- **Backups**: see them, start one, or ask for a restore.
- **Updates and export**: choose when updates are installed, or ask for an export of your data.
- **Access**: who has access and what was done on the server, and whether through Ziffr or on the server page.

The console keeps a sign-in of its own, for when Ziffr is down. Other Installations have no Server item.

![Picture of the Server section on the Status view: the tabs, the running services, disk space, last backup and Ziffr version.](../guides/images/server-section.webp)

## Changes

The **Audit** page filters by **Person (id)**, **About (id)**, **Action**, **From day** and **To day**: fill in any of them and choose **Filter**; **Show all** clears them. It shows 50 lines a page. Lines show ids, action, time and, where recorded, the network address, never a name, email or content.

**Changes** records who changed what: claiming and adding or removing Installation Admins; blocking, unblocking and signing out a User; trial days; saving or removing a setting (the name, never the value); Workspace limits; Announcements (with words); test emails and replies tests. One Installation Admin can block, unblock, sign out and extend trials at most 60 times an hour. When Ziffr deletes a Workspace, such as an ended trial, it shows one line by **Ziffr** with the Workspace's id as it destroys the key. What is left in the database or later backups can no longer be opened; earlier backups open until they expire.
