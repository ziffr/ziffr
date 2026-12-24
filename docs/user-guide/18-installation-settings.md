<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/installation/**, apps/web/src/app/closed/** -->
<!-- covers: packages/core/src/installation-*.ts, packages/core/src/mailbox*.ts; terms: Workspace -->
# Installation settings

This chapter is for the people who run a Ziffr for others: a team, a club or a company. If someone else runs your Ziffr, you never see this page, and you can skip it.

An **Installation** is one running Ziffr, with all its Workspaces. Its **Installation Settings** say what it talks to: the mail server, Telegram, Slack, Microsoft Teams, and the check against bots. The people who may change them are its **Installation Admins**. Being an Owner of a Workspace does not make you one, and being one shows you nothing a Workspace holds.

## The pages

A list on the left of every page, in groups, leads to the others. On a phone it is one **Installation** menu above the page. The old single Settings page is split into short pages, and its sections below keep their names:

- **Overview** (`/installation`): **Needs you**, a list of what wants attention (mail not working, messages late or failed, background jobs that failed, trials ending within 7 days, people who signed up over a day ago and never signed in, and account deletions waiting or failed, which open the matching filter of Workspaces or Users), each item opening the exact field or page, then headline numbers (Users, Workspaces, active Workspaces, trials running, values of the day) with a small trend each, from the [Usage](#usage) totals and a line on [Health](#health).
- People: [**Users**](#users), everyone who signed up, [**Workspaces**](#workspaces), with giving a trial more days, and [**Deletions**](#deletions).
- Money: **Trials and limits** (Trial Limits, [Trials](#trials) and [Workspace Limits](#workspace-limits)) and [**Usage**](#usage).
- Configure: **Connections** ([Mail](#mail), [Replies by email](#replies-by-email), [Telegram](#telegram), [Slack](#slack), [Teams](#microsoft-teams)), **Messaging limits** ([Sending limits](#sending-limits) and [how long logs are kept](#how-long-logs-are-kept)), [**Announcements**](#announcements) and [**Feature access**](#feature-access), which also holds the small switches: the [Marketplace](#marketplace), [Check against bots](#check-against-bots), [Scheduled Exports](#scheduled-exports), the [Demo](#demo), [Tips](#tips) and the Feedback prompt.
- Security: **Administrators** ([Other Installation Admins](#other-installation-admins)), **Second factor** ([Second factor](#second-factor)), **Encryption and keys** ([Encryption](#encryption)) and the [**Practice Workspace**](#practice-workspace).
- [**Audit**](#changes) (the Changes list), [**Health**](#health) and, only in the central version (ziffr.net), [**Feedback**](#feedback), the review queue.

Old links such as `/installation#mail` still work: the Overview sends them to the page that now holds that section. Every page answers "not found" to everyone who is not an Installation Admin. The pages are made for a larger screen: with the phone block on, a phone says "This page needs a larger screen." for each.

The lists on these pages are tables in Ziffr's common look, and the choices are the same selects as in a Workspace.

## What an Installation Admin can see

- Of each **User**: name, email address, when they signed up and last signed in, whether they are blocked or an Installation Admin, and how many Workspaces they belong to.
- Of each **Workspace**: its name, its Owners' names and email addresses, what kind it is, its trial's dates, its Workspace Limit, how many people, Metrics and dashboards it holds, and when it was made and last used.
- Of the **Installation**: [Usage](#usage) totals, counts of waiting and failed messages, when background jobs ran, how far encryption is, and what people wrote as feedback, without their names.

Never a Metric's name or value, a note, a comment, what is on a dashboard or in a deck, a Contact, or any key or secret. There is no way to sign in as someone else. A Workspace Key stays sealed: these pages open nothing it protects.

This is more than an Installation Admin saw before these pages: the list of Users with their sign-ins, and each Workspace's Owners, kind, dates and counts of people and dashboards. Tell the people who use your Ziffr, for example in your privacy notice. Whoever runs the server and its database can reach more than any page shows (see [Encryption](#encryption)).

## Becoming the first Installation Admin

With the phone block on, every Installation page says on a phone that it needs a larger screen; see [Screens made for a larger screen](07-getting-started.md#screens-made-for-a-larger-screen).

A new Ziffr has no Installation Admin. Until it has one, it writes a **setup code** to its server log each time it starts, such as `K7Q2-M9XD-4HRT-BW3N`.

1. Sign in to Ziffr.
2. Open `/installation`, for example `https://ziffr.example.com/installation`.
3. Copy the setup code from the server log. With Docker, `docker compose logs app` shows it. If it has left the log, opening the page writes a new one.
4. Enter it and choose **Claim**.

The code works once. After it, nobody can claim the Installation again, and the page answers "not found" to everyone who is not an Installation Admin. A wrong code is refused; after five wrong codes in an hour, you wait an hour.

Whoever runs the server can also name Installation Admins in its settings, by email address (`ZIFFR_INSTALLATION_ADMINS`). Then no setup code is needed, and those people are listed as "Named on the server".

Once you are an Installation Admin, your own menu at the bottom of the sidebar has **Installation settings**. On a phone the list of sections is one **Section** menu that names the section you are reading and jumps to the one you choose; from 768 px wide it is a side list with the section you are reading marked. Below its heading, the page says which release this Ziffr is, such as "This is Ziffr 0.12.0.", when the server runs an image made by a release or for `main`: the release notes after it are the ones that concern you.

## Other Installation Admins

Under **Installation Admins**, add someone by the email address they signed in with. They must have signed in to this Ziffr once before. **Remove** takes someone off the list, yourself included, but the last one stays: add another one first. People named on the server stay until the server's settings change.

## Users

**Users** is a table of everyone who signed up at this Ziffr, newest first, 50 a page: name, email address, how they stand (**Active**, **Blocked** or **Never signed in**, with **Installation Admin** beside it), their Workspaces counted by Role, when they last signed in and when they signed up. Search by a part of the name or email address, and narrow it with the chips **Blocked**, **Never signed in** and **Installation Admins**; the count under the table follows. The demo's made-up people, Contacts and Feeds are not Users. The menu at the end of a row has **Open**, **Sign out everywhere**, **Block** (or **Unblock**) and **Delete account**. **Delete account** takes you to the person's page with the delete form open and its address field ready; where the person is in a Workspace it is shown off, with the reason beneath it. Above the table, a list headed Account deletions that were refused or failed names the people whose account deletion was refused or failed, by id and reason, so you can look into them.

Open a person to see their facts, their Workspaces with their Role in each, how many View Links, Webhooks and Feeds they made, and the audit lines about them. It shows account facts only, never what a Workspace holds. Block, Sign out everywhere, End their access again, Unblock and Delete account are in its **Danger zone**; **Request deletion** and **Erase now** are shown but off here; they come in a later release (the request itself is built and described next).

- **Sign out everywhere** ends every session: each of their browsers and apps must sign in again. Their Access Keys and connected assistants keep working. You may sign yourself out too.
- **Block** is for an account that must stop now, such as one that was taken over or that abuses your Ziffr. A **Blocked User** is signed out everywhere and cannot sign in. Nothing acts as them: their replies by email, Slack and Telegram and their form links stop, and no message is sent to them (it stays in the Outbox). Blocking also ends for good, in all their Workspaces, what they made: their View Links, Access Keys and connected assistants, the keys of Feeds they made, Webhooks they made (switched off), their Personal Webhooks and their Calendar Links.
- **End their access again** is for a Blocked User: it ends what they made that is still open, and ends nothing twice. Use it if blocking said it could not end everything. People blocked before Ziffr ended what they made keep their View Links, keys and the rest until an Installation Admin presses it.
- **Unblock** lets them sign in again. What blocking ended is **not brought back**: they make new View Links, keys and Webhooks if they need them.

What belongs to a Workspace carries on while someone is blocked: their Workspaces, Metrics and Shares, the Workflows they own, and the Feeds and Webhooks themselves. An Owner of a Workspace may switch a Webhook the blocked person made on again if the Workspace still wants it. Messages that stayed in the Outbox are not sent later.

**Request deletion** asks for a person's account to be deleted the way the person would ask themself: it waits seven days, which nobody shortens, the person is emailed at once and the day before, and they may choose **Keep my account** in their profile, which cancels it (and writes a line in **Changes**). You type their email address to confirm. It is refused for an Installation Admin (yours or the server's: remove them as Installation Admin first), for yourself, for a person who owns a Workspace (they hand it over or delete it first), and when the person cannot be told by email: then nothing is requested. On the day Ziffr decides again, and does not delete someone who owns a Workspace by then. At most 10 requests an hour. **Changes** lists the request, a Keep, and the deletion by the person's id, never their name.

**Delete account** erases a person's account, for someone who asks you to or whose account must go. You type their email address to confirm, and it cannot be undone. It is refused while they belong to a Workspace: where they are the only Owner it says to transfer ownership first, or close the Workspace; otherwise an Owner or Admin of each Workspace removes them first, which hands their work over. You cannot delete your own account here (use your account page) or an Installation Admin's. At most 10 an hour.

For a person who is the only Owner of a Workspace, the row menu offers **Delete account and its Workspaces**. It opens a page that lists, for each Workspace that would go, only counts: Metrics, dashboards, decks, people by Role and what is shared outside (View Links, Feeds, Webhooks), never a name, a value or a note. The big default button is **Delete account only**, which stays refused while they own a Workspace, so hand ownership over first where you can. To go on, type their address, give a reason (it is kept in the audit line, never mailed), tick that you checked the list and press **Delete account and its Workspaces**. It needs a second-factor code verified in this session and waits 7 days; **Deletions** shows which of the two it is. A Workspace with another Owner is never deleted: the person only leaves it. It is refused, with the reason, for a Workspace with a paid plan, the demo, a Practice or a Showcase Workspace; billing is never touched. Everyone else in those Workspaces is told at once by email and in the app, and the Workspace takes no new content until the day. Each of them can **download what they own** in it (Metrics with their whole history and notes, dashboards and decks; a Guest only their own values). Cancelling the request tells them nothing was deleted.

Below those buttons on the same page, **Delete now** skips the seven days for when it cannot wait: type their address, give a reason, tick the box and press it. The person is signed out and erased at once, with the Workspaces only they own if there are any; nobody is told beforehand, nobody can keep it, and it cannot be undone. It works for a blocked person and without email. The same refusals apply (a paid plan, the demo, an Installation Admin), and it counts toward the same limit of 10 an hour. **Changes** shows it as its own line.

## Workspaces

**Workspaces** is a table of every Workspace by name, 50 a page, except the demo and Practice Workspaces: its Owners, its kind (**Workspace**, a **Plan**, **Trial**, **Trial ended** or **Closed**), the trial's days left and last day, its people counted by Role, its [Workspace Limit](#workspace-limits), and when it was made and last used. Search by its name, or an Owner's name or email address, and narrow it with the chips **Trial** and **Trial ending** (a running trial that ends within 7 days). Open a Workspace to see its facts, the actions below and the audit lines about it; its **Danger zone** shows **Request deletion** and **Erase now** off, they come in a later release.

- **Change limit** gives the Workspace a limit of its own, as under [Workspace Limits](#workspace-limits). On hosted Ziffr, where Ziffr Cloud sets the limits, there is no such button.
- **Give more days** adds days to a running trial. A trial can end at most 30 days from today. Its reminders are sent again before the new end, and the Access Keys and View Links the trial had shortened get their own end date back, as far as the new end allows. Invitations that are still open keep their own last day. A trial that has ended cannot be given days: closing it already revoked its keys and connections. The Workspace's **Audit Log** records the extension.

**Close** stops a Workspace without deleting it. You write whom its members should ask. Nobody can sign in to it, its links, mail, Feeds and Webhooks stop, its Workflows, Prompts and Retention do not run, and everything in it is kept. Its members read "This Workspace is closed. Ask" and that contact. A closed Workspace is not deleted for being unused. **Reopen** brings everything back as it was. You never see what a Workspace holds, only its facts. A Workspace cannot be deleted from this page.

## Deletions

**Deletions** (`/installation/deletions`) lists what waits to be deleted, soonest first. Every request waits seven days (an Owner of a Workspace can delete it sooner with **Delete now**). **Cancel** stops one, and Ziffr emails the person (for an account) or the Owners of the Workspace (for a Workspace) that nothing was deleted; if that email cannot go, the request is still cancelled and the page says so.

## Feature access

**Feature access** lists the features that are not part of every Plan, such as Release Lists, and where each one's value comes from.

- Without Ziffr Cloud, every feature is on for every account, and the page says so.
- With Ziffr Cloud, the page shows what each Plan gives and the overrides of single accounts, each with its reason and end date. An override replaces the Plan's value. Ziffr Cloud sets all of it; nothing can be changed on this page.
- The gate checks the account that owns a Workspace, so all of its Workspaces share one answer. When access ends, what exists keeps working; only what adds reach, such as inviting a new Recipient or publishing a Release, waits.

## Health

**Health** shows whether this Ziffr does its own work, from what it records anyway.

- **Release**: which release this server runs, with a link to its release notes. Ziffr does not look for newer releases, so the page links to the list on GitHub; the newest release is also named on docs.ziffr.net, in its small file `version.json`. On Ziffr Cloud the footer of every page says "Ziffr" and the release number, linking the same notes.
- **Messages**: whether mail, Telegram and Slack work, and how replies by email stand: off, not working, working by mailbox or working by forwarding (Teams messages are counted too), how many messages wait to be sent and since when, and how many failed for good in the last 24 hours and 7 days, by channel. A warning appears when a message has been due for more than 30 minutes: check that the clock runs and that the connection works.
- **Background jobs**: when each last recorded a run, how often it is called, and failed runs of Workflows and Retention in the last 7 days. A job with nothing to do records nothing, so an old time is not a fault by itself. Trial clean-up, unused Workspaces and the monthly usage email record no run.

## Second factor

Where the server sets `ZIFFR_ADMIN_MFA=required` (always on Ziffr's own hosted service), every Installation Admin needs a code from an authenticator app as well as signing in. An admin who has none set up is sent to **Second factor** from every page and sees nothing else until they scan the code with an app and confirm one code. An admin who has one is asked for the code once per sign-in, and is never offered a sign-in link as a way round. Where it is not required (the default for a server you run yourself) the page lets you set one up anyway. Setting one up needs a sign-in from the last 15 minutes: after longer than that, the page says so and offers **Sign in again**, which brings you back to it.

Five wrong codes within ten minutes lock that admin's pages for fifteen minutes, and one network address may try 20 codes an hour. Every code tried, every lock and every code that worked is a line in the Audit, with the person and the connecting address only; addresses are cleared from lines older than 90 days. There are no recovery codes yet: someone who loses their app asks the person who runs the server.

The Audit also records that a person [downloaded their own data](17-your-settings.md#download-my-data), never what was in the file.

## Sessions at the Admin Address

Deleting, closing and reopening a Workspace, deleting an account, blocking and unblocking a User (and ending what a blocked User made), giving a trial more days, making or revoking a Usage Key, confirming the mail server's name, changing a Workspace Limit or key, an Announcement, a setting, the licence, and adding or removing an Installation Admin ask for a code verified in this session, where a second factor is required. A code given when you signed in counts until the session ends, and never longer than 8 hours. If the session has none, the action says so and nothing is lost: open **Second factor**, give a new code under **New code for deleting, closing and other changes**, and do it again. The time is kept by the server, not your browser.

Where there is an Admin Address, signing in there makes an **admin session**. It lasts at most 8 hours, and ends sooner after 60 minutes without a click; then the page asks you to sign in again, and the audit shows **Admin session ended (time limit)**. A sign-in made at the app's own address does not open the Admin Address, and one made at the Admin Address does not open the app: sign in at each. **Sign out everywhere**, at the bottom of **Second factor**, ends every session of yours at both addresses. Each sign-out, and each end by the time limit, is a line in **Changes**.

## An address of its own

Whoever runs the server can give these pages an **Admin Address**, such as `https://admin.example.com`, and restrict who reaches it, for example to a private network. The pages then answer only there; on Ziffr's ordinary address they are "not found". The Admin Address serves signing in and these pages, nothing else of Ziffr, so you sign in there separately and **Open Ziffr** leads back. **Installation settings** in your menu takes you to it. How to set it up is in the [self-hosting guide](../guides/self-hosting.md#an-address-of-its-own-for-the-installation-settings). Without one, everything is where it was.

At the Admin Address a change is accepted only from its own pages, and every page there tells browsers not to keep it, not to index it and not to show it inside another site. Typing a wrong name to confirm something is refused after ten tries in an hour; each refusal is a line in the Audit.

In your own Practice Workspace, made-up people answer when you ask them something (a ready-made reply after a moment), and **Show me** on the Inbox page makes one give you a Task, ask you a Question, send you a value to approve, tell you someone submitted a value, or fire an Alert, all arriving in your Inbox. The same buttons are in the Practice Workspace section of Your settings.

A Practice Workspace made or started over at the Admin Address opens on Ziffr's ordinary address: choose it in the Workspace switcher.

## Practice Workspace

A **Practice Workspace** is a private Workspace of your own to try everything in, named **Nordwind Demo** (you may rename it) and listed last in the Workspace switcher, without touching real numbers or reaching real people. Everyone gets one when they first sign in, made in the background, so signing in never waits for it. Open **Your settings**, choose **Profile**, find **Practice Workspace** and choose **Open** (or **Make a Practice Workspace** if you deleted yours or none was made). Installation Admins find the same section in **Installation settings**. Making takes up to a minute and it opens by itself. While it is being made, the Workspace list shows **Nordwind Demo** with "Being set up, a few moments" and the section says it is being set up; the section shows **Open it**, **Start over** and **Delete** by itself as soon as it is ready. If it has not finished after 15 minutes, you can start it over. Choosing another Workspace in the switcher shows "Opening <name>…" while it opens. While it is being made, the Workspace list shows **Nordwind Demo** with "Being set up, a few moments" and the section says it is being set up; the section shows **Open it**, **Start over** and **Delete** by itself as soon as it is ready. If it has not finished after 15 minutes, you can start it over. Choosing another Workspace in the switcher shows "Opening <name>…" while it opens.

It holds a copy of the demo's company: its Metrics with their history, dashboards, decks, Workflows, Themes and Groups. You take the place of the company's Owner. The other people are **made-up people**: they have names, roles and Shares, you can give them things to send and approve, fill a Starter Kit's Positions with them and share with them, but none of them can sign in, and their addresses end in `.invalid`, which no mail server can reach.

Everything works as in any Workspace, with these differences:

- **Nothing leaves it.** No email, chat message, Access Key, Token or Webhook reaches anything outside Ziffr, and no chat app is connected. Every message to you arrives in your **Inbox** ([The Inbox of a Practice Workspace](16-workspace-settings.md#the-inbox-of-a-practice-workspace)); you can answer an email there.
- **Values still come in:** you can record them, and Feeds and form links work. Anyone you give a form link can send a value there, and sees what the form shows.
- Only you see it. It does not count towards any limit, is never deleted for being unused, and Retention does not run in it.
- You can take its Workspace Export; the file holds only made-up people and you.

Where the demo has no numbers from the start of the previous Fiscal Year, or a Metric where a target makes sense has no Target Series, the copy gets made-up ones, so progress over the year and the year before can be looked at; the demo itself is not changed. After setting up a Starter Kit there you can [fill its Metrics with made-up numbers](19-starter-kits.md#made-up-numbers-in-a-practice-workspace).

What the copy does not carry: images in Themes and decks, Questions, Tasks and Findings, and pinned dashboards. The dashboards, decks and Workflows are yours; the Metrics belong to whom they belong to in the demo. The numbers reach up to today as the demo's do. Where the demo is switched off here, nothing refreshes it, and the page says on which day its numbers end.

### Try "All values are in"

The Workflow **Monthly finance close** tells you when the month's last number is in (a [Tell step](11-workflows.md)). In it you are the only Approver, since the made-up people cannot act. To see the message:

1. In your Practice Workspace, open **Revenue**, choose **Record a value**, type a number for this month and save it. Do the same for **Orders** and **Cost**.
2. A number that is off its Target, or far from last month's, is checked first: open **Connections**, then **Inbox**, and reply `confirm` to each message that starts with "Check your value" ([Checking your own value](11-workflows.md#checking-your-own-value)).
3. About a minute after the last of the three counts, the message **All values are in for <month>** is in the **Inbox**. It is also listed in the [Outbox](app:/connectors/outbox).

A Practice Workspace made before this example came has none of it: **Start over** gets it.

**Start over** deletes your Practice Workspace with everything you made or changed in it, destroys its Workspace Key and makes a fresh copy. **Delete** removes it for good and no new one is made unless you choose **Make a Practice Workspace**. Both ask you to confirm, and they can delete nothing but your own.

Everyone has one, whatever their plan, and also while in a Trial Workspace; a Guest does not. It is not offered on a demo-only Installation. Only an Installation Admin can switch on the ways that send messages to yourself. It is not the demo, which everyone shares, and not a Trial Workspace, which is for trying Ziffr with your own numbers.

## Mail

Ziffr sends requests for values, reminders, replies and invitations by email once it has a mail server.

- **Mail server**: the address of your SMTP server with its user and password, such as `smtps://user:password@smtp.example.com:465`.
- **Sender**: the address emails come from, with a name if you like, such as `Ziffr <ziffr@example.com>`. Your mail server must be allowed to send as it.
- **Sender of mailed decks** (`ZIFFR_DECK_MAIL_FROM`): an address only for decks that Ziffr mails to people outside, best on a subdomain of its own, such as `Ziffr <decks@send.example.com>`, so that a complaint about one does not hurt the emails that ask for numbers. Your mail server must be allowed to send as it, with SPF and DKIM for that domain. Empty: a hosted Ziffr mails no deck and says so; a self-hosted one uses the usual sender. The note to the person who sent the deck always uses the usual sender.
- **Amazon SES configuration set for mailed decks** (`ZIFFR_DECK_MAIL_SES_CONFIGURATION_SET`): only with Amazon SES. Mailed decks are sent under this configuration set, so you can watch their bounces and complaints apart. Empty: none.

Choose **Save**: it works at once, without restarting Ziffr. Then choose **Send a test email**. It goes to the address you signed in with. If it fails, the page says one of: the host name was not found, nothing answered at that host and port, the server needs a different kind of connection (TLS), it refused the login, it refused the sender address, it refused the address it was to send to, it did not accept the message, or it did not work. **Receive a test email**, for a mailbox, is under [Replies by email](#replies-by-email). Neither records or posts anything in a Workspace, and each allows three a minute (**Send a test email** also ten an hour). "Working" next to the section's title means Ziffr has what it needs to send.

A mail server inside the server's own network, such as `localhost` or `10.0.0.5`, is refused unless whoever runs the server allows it. Options after a `?` are refused too.

The mail server is a secret. Once saved, the page never shows it again, only that it is saved and its last four characters. To change it, type a new one; to keep it, leave the field empty.

Sign-in links go out through this mail server too, where the sign-in service hands them to Ziffr, as a Ziffr run with Docker does by itself. Otherwise the sign-in service keeps the mail server from the server's settings for them.

### Mail that does not arrive

With Amazon SES, Ziffr can learn that a mail bounced for good or was reported as spam. It then sends no more mail to that address, in any Workspace: a Mail Block. A temporary bounce blocks nothing. Sign-in links and codes a person asks for are still sent, so nobody is locked out. With any other mail server, nothing changes.

- **Amazon SNS topic for bounces and reports**: the ARN of the topic your SES reports to. Leave it empty to switch this off. The set-up in AWS is in the [email guide](../guides/email.md#bounces-and-spam-reports-amazon-ses).
- **Lift a Mail Block**: type the address and choose **Lift**, when you know mail to it works again.

Owners and Admins see "Mail to this address does not arrive" beside that person or Contact on the Team page only where a mail of their own Workspace caused the block, and nothing about why. Other Workspaces see their mail as sent, although it is not handed to the mail server.

## Replies by email

People can answer a Prompt, a question or a task by replying to its email, once mail works and replies are set up. There are two ways to get the replies back: **A mailbox** (simple, recommended if you host Ziffr yourself) and **Forwarding by a mail provider** (advanced). Choose one to see its fields and its test; choosing saves and removes nothing.

The section has one status: **Off**, **Not working** (something is saved but emails get no reply address yet), **Working by mailbox** or **Working by forwarding**. When both are set up the mailbox wins: emails sent from then on are answered to the mailbox. Replies forwarded to the domain are still taken, so replies to earlier emails arrive. To change back to forwarding, remove the mailbox's values; replies to emails already sent to the mailbox are then no longer read. The page says this before you save.

### A mailbox

Instead of a provider that forwards each reply, you can make one ordinary mailbox only for Ziffr, such as `ziffr@company.com`. Ziffr reads the mailbox every minute, hands each reply to the same step as a forwarded one, and deletes the message from the mailbox once the reply is saved. Use a mailbox only for Ziffr: a message that is not a reply to a Prompt (no code after the plus) is left alone, but everything Ziffr takes is deleted.

- **Mailbox address**: the address of the mailbox. It must accept addresses with a plus, such as `ziffr+anything@company.com`. The address itself has no plus sign before the `@`: Ziffr adds its own.
- **IMAP host**: the name of the IMAP server, such as `imap.company.com`, and nothing else: no port, user or `?options`.
- **IMAP port**: empty means 993. Ziffr always uses TLS; there is no plain-text choice.
- **User**: what the mailbox's server asks you to sign in with, often the address.
- **Password**: an app password where your provider requires one.

Nothing else is needed beside mail: once address, host, user and password are saved, the section says "Working by mailbox". Replies are then sent to its address with a plus and a code before the `@`, for example `ziffr+k3x9@company.com`; without a mailbox, replies go to the domain for replies. A reply Ziffr holds for the person to confirm stays in the mailbox, flagged, until they confirm or 14 days pass; then it is deleted and they are told. If the mailbox cannot be read, nothing is deleted. **Receive a test email**, below the mailbox's fields, checks the whole way: Ziffr sends a message to the mailbox with a plus address of its own through the mail server, reads it from the mailbox, deletes it, and says "The test email arrived". It also shows the name the mail server wrote in the message ("The mail server calls itself mx.example.com"): if that is your provider, confirm it as described below to let it vouch for senders. When it fails the page says what: the mailbox host was not found, the port is closed, the mailbox did not accept the user or password, its certificate could not be trusted, the mail server or mailbox refused an address with a plus, or the message did not arrive within a minute (the mailbox may refuse or reroute plus addresses). It waits up to a minute, so give it time. It uses no Workspace and no reply code, so nobody is sent anything. The **Health** section shows the last success and the last failure of both tests and the last successful check of the mailbox and, if it fails, why; after three failed minutes in a row the Installation Admins get one email, and one more when it works again.

**What Ziffr does to the mailbox.** Every minute it reads at most 50 new messages, and only those whose address holds a valid reply code (the text after the last plus, with the mailbox's own name and domain around it). Anything else is not read and not touched. It deletes a reply once it was recorded, posted, proposed or answered with a refusal, and a second copy of a reply it already took. A reply held for the person to confirm waits, flagged, up to 14 days. A reply over the hourly limit for its sender waits up to 24 hours, tried again each minute, and is then deleted without an answer. A message with no valid code is never touched. If the mailbox cannot be reached, nothing is deleted. Providers such as Gmail keep deleted mail in Trash for their own period.

**Confirming the mail server's name.** After **Receive a test email** shows the name, choose **Confirm this name** under **A mailbox** if that is the server of your mailbox. Replies by mailbox are then taken at once when that server vouches for the sender; the section says so. Only the name the last successful test found can be confirmed, and only for the mailbox it was found on: changing the mailbox host or address clears it. The name only counts if the mailbox's server writes its own `Authentication-Results` at the top of each message and removes any written by others; a name equal to the server that sends Ziffr's mail is never offered. Without a confirmed name, replies by mailbox are always held: **Provider that vouches for senders** is for forwarded replies only and never counts for the mailbox.

**App passwords.** Gmail and Microsoft 365 ask for an app password instead of the account's password when you sign in over IMAP: make one for Ziffr in the account's security settings and enter it as the password. Signing in with Google or Microsoft is not built.

The password is a secret. Once saved, the page never shows it again, not even its last characters. To change it, type a new one; to keep it, leave the field empty. A host inside the server's own network, such as `localhost` or `10.0.0.5`, is refused unless whoever runs the server allows it, as for the mail server. A value set on the server wins and cannot be changed here.

### Forwarding by a mail provider

Replies go to a domain of their own, such as `in.ziffr.example.com`; your inbound mail provider takes them and forwards each one to Ziffr, signed.

- **Domain for replies**: the domain replies go to.
- **Signing secret**: signs what the provider forwards. Choose **Make a signing secret**: the page shows a new one once, with **Copy**, for your provider's forwarder. It never shows it again; **Make a new signing secret** replaces it, and the old one stops working at once.
- **Provider that vouches for senders**: the name your provider writes in its Authentication-Results header. With it, forwarded replies the provider vouched for are taken at once (a mailbox uses the confirmed mail server name instead). Without it, or when the provider's header does not say pass, each reply waits until the person it went to confirms it with a one-time link emailed to the address the Workspace keeps for them, and the section says: "Replies by email need confirmation until a provider vouches for senders." Approvals are never taken by email without a vouching provider.

Under **Setting it up**, the page names the MX record the domain needs, and the MX records it has now, or that it has none yet. It also names the address the provider forwards to, which ends in `/api/inbound/email`. The [email guide](../guides/email.md#taking-replies) has a forwarder for Cloudflare.

While a mailbox is set up, the page does not offer this test; **Receive a test email** under **A mailbox** is the test. Without a mailbox, **Test replies by email** sends you an email whose reply address is the test's own. Reply to it with anything. While the page waits it says "Sent. Reply to the test email"; when your reply arrives through the provider it says, for example, "Tested just now: Your reply arrived, signed, from your address. Your provider vouched for the sender." It also says when a reply came from another address, or when the provider did not vouch for it, since a real reply from another address would be refused, and one the provider did not vouch for would wait for the person to confirm it. The reply address works once, for thirty minutes, and reaches no Workspace. You can run the test five times an hour.

## Telegram

Ziffr asks for values and takes the answers by Telegram once it has a bot. One bot serves the whole Installation; each Workspace then turns Telegram on for itself on its Connections page.

1. In Telegram, open **@BotFather**, send `/newbot`, and give the bot a name and a username ending in `bot`.
2. Copy the **token** BotFather sends, such as `7000000001:AAF…`. Whoever has it can send and read as the bot, so keep it to yourself.
3. Paste it under **Bot token** and choose **Save**.
4. Optional: under the form, **download it** gives a picture for the bot. In @BotFather send `/setuserpic`, choose the bot and send the picture. Telegram has one bot and one picture for every Workspace, so its messages cannot carry a Workspace's own logo.

Ziffr asks Telegram about the token first and saves nothing Telegram refuses. Then it tells Telegram where to send answers, and the page names the bot: "Saved: @acme_ziffr_bot". "Working" next to the title and "Bot @acme_ziffr_bot" below it mean Workspaces can turn Telegram on.

If Telegram could not be told where to send answers, the token is saved anyway and the page says why. This Ziffr's address must start with `https://`, or the server must fetch answers itself (polling, for a laptop). As long as Telegram does not send answers to this Ziffr, the section says "Not working" and the reason below the title, and **Test Telegram** is not offered. **Check Telegram** asks Telegram again, tells it where to send answers again, and shows Telegram's last error about reaching this Ziffr, if there was one in the last hour.

**Test Telegram** checks the whole way, like the test email does for mail. It shows **Open the bot in Telegram**, a link that works once, for ten minutes. Open it and tap **Start**: the bot sends "Ziffr test from …: reply to this message with any number to finish." Reply to that message with any number, such as 1. The bot answers "Telegram works", and the page shows "Tested just now: message sent, answer received". While you do this, the page says what it is waiting for: "No Start yet" means the link was not opened; "Sent, no answer yet" means Ziffr reached Telegram but your answer has not come back, so Telegram may not reach this Ziffr: try **Check Telegram**. The test connects you to no Workspace and changes nobody's Deliveries. You can run it five times an hour.

**Remove** takes the token off the page and tells Telegram to stop sending answers here; Workspaces then reach nobody by Telegram. Saving another token does the same for the bot before it. Like the mail server, the token is a secret: once saved, the page shows only that it is saved and its last four characters.

## Slack

Ziffr sends requests for values to people's Slack and takes their answers once the Installation has a Slack app. One app serves the whole Installation; each Workspace then connects its own Slack workspace on its Connections page.

1. Choose **Create the Slack app**. Slack opens with Ziffr's manifest already filled in for this Ziffr's address. Pick the Slack workspace that owns the app and choose **Create**. If the page says Slack only talks to an https address, whoever runs the server sets this Ziffr's https address there first. **Download the Slack app icon**, below the steps, gives the picture to upload on the app's **Basic Information** page, under **Display Information**. The manifest includes the `chat:write.customize` scope, so a Workspace's messages can carry its own name and logo.
2. On the app's **Basic Information** page in Slack, under **App Credentials**, copy the **Client ID**, the **Client Secret** and the **Signing Secret** into the three fields and choose **Save**. "Working" next to the title means Ziffr has all three.
3. Slack tried the events address once when the app was made, before Ziffr knew the signing secret. In Slack, open the app's **App Manifest** page and choose **Verify** next to the events address. Reload Ziffr's page: "Slack has checked the events address" means Slack reached this Ziffr and signed its request with the secret you saved. If it does not appear, copy the Signing Secret again.

Without an https address the page shows neither step 1 nor step 2, so the line about the events address carries no number.

Slack cannot check the Client ID and Client Secret until a Slack workspace is connected. The next step is in a Workspace: an Owner or Admin opens **Connections** and chooses **Add to Slack**. If the Client ID or Client Secret is wrong, that is where it shows.

To connect Slack workspaces other than the one that owns the app, turn on **Manage Distribution** for the app in Slack. The Client Secret and the Signing Secret are secrets: once saved, the page shows only that they are saved and their last four characters. Saving a new Signing Secret means asking Slack to verify the events address again.

## Microsoft Teams

With a bot set up here and a public `https` address, Ziffr connects organisations, sends its messages there and takes the answers. One bot serves the whole Installation; each Workspace then connects its own Teams organisation on its Connections page (see [Microsoft Teams](16-workspace-settings.md#microsoft-teams)).

Make an Azure Bot with an app registration (steps and costs: the [Microsoft Teams guide](../guides/teams.md)), then copy three things into the fields and choose **Save**:

- **App ID**: the Application (client) ID of the app registration behind your Azure Bot.
- **Client secret**: a client secret of that app registration, its value, not its Secret ID. It expires on the date you chose for it, and Teams stops working then until you save a new one.
- `Tenant ID`: the Directory ID (Azure calls it the `tenant` ID) of the organisation the app registration belongs to.

The client secret is a secret: once saved, the page shows only that it is saved and its last four characters.

## Workspace Limits

A **Workspace Limit** is the most Metrics a Workspace may hold. Archived Metrics do not count; Derived Metrics do. Without a default and without a limit of its own, a Workspace has no limit, which is how most Installations run.

- **Default limit** and **Name of the default** apply to every Workspace without a limit of its own, such as 10 and "Standard". Empty means no limit. "Working" next to the title means a default is set. The demo never has a limit, and a Trial Workspace keeps its own rule of 25 Metrics while it runs.
- **Workspaces without a plan**, **People without a plan** and **Guests without a plan** are for a hosted Installation: the most Workspaces, the most Owners, Admins and Members, and the most Guests, of an Organisation without a paid plan. Empty means no limit. A grant or a paid plan overrides them, and nobody is removed; only another one waits.
- **Workspaces**, in this section, lists every Workspace by name with how many Metrics it holds and its limit, marked "the default" when it has none of its own, and since when it is over its limit. The [Workspaces](#workspaces) page shows more of each, and changes a limit the same way.
- **Change** on a Workspace sets a limit of its own: the most Metrics (empty for no limit at all) and its name, such as "Team". **Use the default** gives it back to the default. Under a limit of its own the page says who set it and when; a limit set by Ziffr Cloud says so, and saving here overrides it until Ziffr Cloud sets it again.

Over its limit a Workspace keeps everything working: its Metrics, values, Prompts, Workflows, dashboards and the API, and values keep arriving. The first Metric that takes it over starts 14 days in which it may hold 10 % more (at least one Metric more). After that, no new Metric can be made, and no Archived Metric brought back, while it holds as many Metrics as its limit or more. People who try are told how many Metrics the Workspace holds and to archive one or ask an Owner. A limit set below what a Workspace already holds starts the 14 days the same way. Each change is in the Workspace's **Audit Log** and in **Changes** below.

**Days over the limit** (0 to 90, default 14) and **Days between two such periods** (0 to 730, default 90) set how long a Workspace may stay over its limit and how long it must wait for the next time. With 0 days over the limit, the limit holds at once and a Metric over it waits right away. With 0 days between periods, a Workspace gets its days again whenever it comes back under its limit. The change takes effect at once, for the database's check too.

**Days from warning to deletion** (7 to 90, default 14) is the wait between the warning an unused Workspace gets and its deletion. A warning keeps the days it promised: lowering the setting never deletes a Workspace sooner than its warning said.

**Delete unused Workspaces after** (empty: never) deletes Workspaces nobody uses, only those on the default limit and never one of a paying Organisation, only while a default limit is set and only where this Ziffr sends email, by which the warning must reach the Owners. A Workspace counts as used when anyone of it signs in or opens a page while signed in, or a value arrives for one of its Metrics by any Source. After the days you set (30 to 3650; hosted Ziffr uses 90) without use, every Owner gets one email (always by email, whatever Connection they prefer): what will be deleted and on which day, 14 days later, that one sign-in or one value keeps it, and a link to download its values. Still unused on that day, the Workspace is deleted: its key is destroyed first, so nothing of it can be read again, and a person whose only Workspace it was goes with their sign-in, unless they are an Installation Admin. A warning older than three weeks no longer counts, and one whose email was not sent never deletes: the Workspace is warned again first. Reading a Workspace only through View Links, the API or an assistant does not count as use. **Changes** keeps one line by the Workspace's id that it was deleted as unused. Trials, the demo and Workspaces with a limit of their own (such as a paid Plan) are never deleted this way.

## Sending limits

Every Workspace, person and API key has a daily or hourly ceiling on what it can send and store. They keep one Workspace or one program from using up your mail provider, the Telegram and Slack apps or your server. Each ceiling has a range and a normal value, shown under its field; leave a field empty to use the normal value. Each is also an environment variable named `ZIFFR_LIMIT_...`, and a value set on the server wins, as everywhere on this page.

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

An Installation whose API keys together send more than 10,000 values a day should raise the Workspace limit.

Alerts per person and Alert messages per person per day are ceilings: a Workspace's Owners may lower them for their Workspace and each person for themselves, never raise them (see [Workspace settings](16-workspace-settings.md#limits)). If you lower a ceiling below what a Workspace set, the lower one applies.

A person can also have only two sends from a Metric's page under way at once; a third is refused with "Slow down a little: try again in 2 seconds" and nothing is recorded.

None of them can be switched off: a number outside the range is refused with its range, and a wrong value on the server is ignored in favour of the normal one. They are the same for every Workspace, whatever its Metrics limit, and Ziffr Cloud never changes them. Lowering one never deletes or stops what already exists: a Workspace with more Webhooks than you now allow keeps them and only cannot add new ones; messages already waiting are sent as the new limit allows. A change takes effect within seconds, without a restart. Limits the database itself enforces, such as how many values a Metric takes in a day, are not set here.

## How long logs are kept

What is older than the days set here goes by itself; what is younger is never removed. A value outside its range is not used, and the usual one applies instead, so a typo can never shorten what is kept below the lowest allowed. The section says so when the server holds such a value.

- **Days the Audit Log is kept**: 365 to 3,650, default 730 (two years). Below 730 the page warns in plain words: who did what back then can no longer be told. The Audit Log is never kept for fewer days than a **Retention** or an **Approval** still refers to: a Metric with a Retention, and a Metric with an open Approval, keep the events their runs and their period's record are told from. The page refuses a lower number and says how many days at least; cancel the Retention or decide the Approval first. The database itself refuses to remove an event younger than a year.
- **Days the log of calls by key is kept**: 7 to 730, default 90.
- **Days the Webhook send log is kept**: 1 to 90, default 14. Owners and Admins read it on their Webhooks page.
- **Days View Counts are kept**: 90 to 800, default 400.
- **Values one Retention takes a night**: 500 to 100,000, default 5,000. The most original values one Metric's Retention condenses in a night; with years of values it takes days to catch up.

## Marketplace

The **Marketplace** lists Starter Kits others made: ready-made Metric Catalog entries, templates, designs and Themes. The connection is off unless you turn it on; without it, Owners and Admins install Starter Kits from a file.

Where the installation has a licence for paid Starter Kits, its page lists them under **Starter Kits** with a count.

- **Connection**: `on` or `off`. "Working" next to the title means it is on and its address is accepted.
- **Marketplace address**: empty for Ziffr's own. It starts with `https://`, has no user or `?` part, and is never inside this server's own network (unless the server allows it with `ZIFFR_ALLOW_PRIVATE_MARKETPLACE=1`).

With it on, this server, never a browser, asks the Marketplace for lists of Starter Kits, a Starter Kit's file and, once a day, which installed Starter Kits have newer versions. It sends a search, a Starter Kit's id and version, the list of Starter Kits installed from the Marketplace on this Installation (not by Workspace) and Ziffr's version. It never sends a Workspace's name, id or data, nor anyone's. Every Starter Kit's file must carry the Marketplace's signature and passes every check before anyone sees it.

## My Starter Kits

Whether Members and Owners can make their own Starter Kit Drafts (**My Starter Kits**, see [Starter Kits](19-starter-kits.md#my-starter-kits)) is not a field on this page. It is the server variable `ZIFFR_PACK_DRAFTS`: set it to `1` to switch My Starter Kits on; without it, My Starter Kits is off.

## Set on the server

A setting your server's settings file already has wins over the page. The page then shows it as **Set on the server**, and it can be changed only there. Nothing changes for a Ziffr that was set up with a file.

On a Ziffr Cloud deployment (hosted Ziffr), the Workspace Limits, the allowances without a plan, the days over the limit, the days a trial lasts and its data stays, and the wait before an unused Workspace goes are fixed by Ziffr Cloud. The page shows them as **Set by Ziffr Cloud** and changes none of them, nor the limit of a single Workspace; only Ziffr Cloud sets those. Every log and capacity setting stays yours.

## Check against bots

A Ziffr that strangers can reach should check that whoever asks for a sign-in link is a person: otherwise a program could make it email any address. Ziffr uses Cloudflare Turnstile.

1. In the Cloudflare dashboard, under **Turnstile**, choose **Add widget**, add this Ziffr's domain, and pick the mode **Managed**.
2. Copy the widget's **Site key** and **Secret key** into the two fields and choose **Save**.

Ziffr asks Cloudflare whether it knows the secret key first and saves nothing Cloudflare does not know, so a wrong key never shuts everyone out of signing in. Once both are saved, the section says "Working", and the sign-in form shows the check: no link is sent and no provider opens until it is passed. The secret key is shown like any secret: only that it is saved and its last four characters.

## Trials

Trials are something hosted Ziffr offers, so this section exists only on a Ziffr Cloud deployment. On any other Ziffr the page has no Trials section, the sign-in page has no trial, and every Workspace made here is an ordinary one. If the server's settings file, or a Trials section saved by an older version, still sets the trial days, no Workspace can be made until that is removed.

On hosted Ziffr this section holds what happens when a trial ends and whether trials may have Webhooks. The numbers that bound a trial are in the next section.

**New trials, daily summary** (`ZIFFR_TRIAL_SUMMARY`, off unless you choose **Sent**) emails the Installation Admins who have signed in once a day, from 06:00 UTC, when at least one trial has started since the last summary. It says how many trials are running and how many customers are paying, then names the new ones, newest first: Workspace name, Owners, start and end, at most 20, then how many more. Its button opens [Workspaces](#workspaces) with the trials. The first one covers trials started after you switch it on. The demo and Practice Workspaces are left out. It needs [Mail](#mail) and the `POST /api/jobs/deliveries` [scheduled job](../guides/jobs.md).

## Trial Limits

Like Trials, this section exists only on hosted Ziffr. It lists the Trial Limits, the numbers that bound every trial, each with its range:

- **Days a trial lasts** (1 to 30; empty: 30). Applies to trials made afterwards.
- **Days a trial's data stays after it ends** (1 to 60; empty: 7).
- **Trials at once** (1 to 100,000; empty: 500).
- **People in a trial** (1 to 25; empty: 5). Members, Admins and Guests, the Owner and the invitations that are still open included.
- **Invitation emails a trial sends a day** (0 to 50; empty: 10). Resends count; 0 means trials send none.
- **Invitation emails all trials send a day** (0 to 5,000; empty: 500). The lever against a campaign that mails strangers; 0 means trials send none.
- **Metrics** (5 to 100; empty: 25).
- **Messages a trial sends a day** (10 to 500; empty: 100). Over email, Slack and Telegram together.
- **Access Keys that work** (1 to 10; empty: 2).
- **Feeds, and Feed Keys per Feed** (1 to 10; empty: 2).
- **Connected assistants** (1 to 5; empty: 1).
- **Webhooks** (0 to 10; empty: 2). Workspace and personal together; 0 switches them off for trials.
- **Webhook sends a trial makes a day** (10 to 1,000; empty: 200).
- **View Links that work** (0 to 20; empty: 5). 0 means trials cannot make any.
- **Recipients of Release Lists** (0 to 25; empty: 5), counted over all Release Lists of one trial. 0 means trials have no Release Lists.

Ziffr Cloud may set them too. The days a trial lasts and the days its data stays are Ziffr Cloud's alone. A limit it set shows as **Set by Ziffr Cloud** and cannot be changed here; one the server's settings file sets shows as **Set on the server**. A change applies to running trials at once, except the days, which apply to trials made afterwards. Lowering a limit never deletes or stops what a trial has: a trial over the new number keeps what it has and cannot add more.

## Usage

The **Usage** section shows what this Installation is used for, as daily counts: how many Workspaces and people there are, how many Metrics, dashboards and decks, how many values arrived by each Source, how many calls programs made and how often dashboards, decks and Metrics were opened. It never shows a Workspace's or a Metric's name, a person or a value, and nothing is sent anywhere. Ziffr counts each day at 04:40 UTC, for the day before, so a new Installation shows figures from its second day.

**How each figure is counted.** Calls (`api_calls`, `feed_calls`, `mcp_calls`) are counted in memory by each server and written once a minute, so a crash loses at most a minute; Like values by Source, `feed_calls` and `mcp_calls` are left out of a day when fewer than 3 Workspaces made such calls. `mcp_calls` are the calls the remote MCP Server makes for a connected assistant, while a local MCP Server uses an ordinary Access Key and counts as `api_calls`. Values arrive by Source: `values_feed` are those a Feed sent, `values_mcp` those of a connected assistant, `values_api` those of a person's Access Key; a Derived Metric is computed when it is opened and never recorded, so it has no figure. `signups` are accounts made that day by people who belong to a Workspace in the figures. `people_active_7d` counts people whose account signed in within 7 days, so someone whose session stays open for weeks is not counted; `workspaces_active_7d` counts Workspaces used within 7 days, where a value from any Source is use too. `trials_started`, `sizes_booked` (a Plan booked by Ziffr Cloud) and `workspaces_deleted` are counts of events, nothing about which Workspace. If a day's count was missed, the next run rebuilds its events from the records and the states that a creation date can show (Workspaces, people, Metrics, dashboards, decks, Feeds, Starter Kits installed); anything deleted since is not counted, so such a day can be a little low, and the kinds of Workspace, Workflows and the 7-day figures are left out for it. Calls and openings of a missed day are lost.

Under **Tips**, the page shows how many people have [Tips](#tips) on, how many were sent at least one and how many stopped them, and a small table with one line for each Tip that was sent: how many people got it, how many of them have done what it describes and the share. "Did it" is read from each person's own records as of today, so it also counts people who did it later for other reasons, not because of the mail; Ziffr tracks no opens or clicks and the page names nobody. For a Tip sent to very many people, the latest 500 are checked and the page says so. Where no Tip was sent, it says "No Tips sent yet".

Under **The last 30 days**, the page lists the days newest first. With fewer than 3 Workspaces, only totals are shown, nothing split by kind, Source or Starter Kit; and in a larger Installation a figure for one kind of Workspace or one Source is left out of a day when fewer than 3 Workspaces are behind it, so that these figures give nobody a view of what one small Workspace does. (The [Workspaces](#workspaces) page does show each Workspace's counts of people, Metrics and dashboards.) Per-Starter Kit figures appear only for Starter Kits from the Marketplace that at least 3 Workspaces hold.

**Usage Key.** A program can read the same figures from `GET /api/v1/installation/usage` with a Usage Key. Choose **Make a Usage Key**: the page shows the key once, with **Copy**, and keeps only a fingerprint of it. There is one key at a time; **Make a new Usage Key** replaces it at once, and **Revoke** ends it. The key opens that one address and nothing else: it is not an Access Key, it sees no Workspace, and the job secret does not open the address either. Anyone else, with a wrong or revoked key, gets "not found". A Usage Key may call it 60 times an hour. The changes list says when a key was made or revoked, never the key.

**Workspace left out.** Pick one of the Workspaces you own, by name, usually the one that holds your own numbers, to leave it out of every figure and of the count of Workspaces, so those numbers do not count themselves. Only a Workspace you own can be picked, and only its Owner can change or remove the choice: leaving a Workspace out changes the next day's totals by exactly that Workspace, so two days side by side would show its size. It takes effect with the next day's count. The setting holds the Workspace's id (`ZIFFR_USAGE_EXCLUDE_WORKSPACE`); the endpoint never names the Workspace.

**Product analytics.** On or off, on unless you switch it off. It does something only where the operator has set a PostHog key and a salt, as hosted Ziffr does; on an Installation without them nothing is sent either way. What is sent: from the server only, a few named events (for example that a Metric, a dashboard or a Snapshot was created, or that a Workspace was opened in a week) with short fixed words or numbers, a salted hash in place of the person, and the Workspace as a group. Never a name, a value, a note, a comment or an address; no IP address and nothing from the browser. **Off** sends nothing at all, within a minute. The full list is in [Product analytics](../guides/analytics.md). Switching it is recorded under Changes by the setting's name.

## Announcements

An **Announcement** is one plain line above every screen of the app, for a maintenance window or anything else everyone should read. The **Announcements** section lists them, a warning first, with their words, level, who sees them, whether the sign-in page shows them, their window and where they stand: **On**, **Scheduled** (not started yet), **Ended** or **Off**.

**Add an Announcement** opens a panel at the side with these fields:

- **Words**: plain text, at most 280 characters; the panel counts what is left. No markup.
- **Link** and **Words for the link** (optional): the address must start with `https://`, and the words say what it is. It is never opened by itself.
- **Level**: info, or warning. A warning is shown before an info.
- **Starts** and **Ends** (optional): so that an Announcement can be written a day ahead and goes by itself. The times are in your browser's time zone, which the panel names beside them. Without a start it shows at once; without an end it stays until you switch it off.
- **Shown to**: everyone, or the demo only.
- **Also show it on the sign-in page**: for people who cannot sign in. Only offered for an Announcement for everyone, and the page then shows its words, link and level and nothing else.
- **Cannot be dismissed**: for a maintenance window that is running; people see no Dismiss button.
- **Switched on**.

Under the fields, a **Preview** shows the line as people will see it, with its icon and, for a warning, the word "Warning:" in front, and says beside it whether people can dismiss it or it stays (then it has no cross). **Change** on a row opens the same panel. **Switch off** keeps an Announcement for later and **Switch on** brings it back; **Delete** asks first and removes it for good. At most 20 Announcements can be on at once; a refusal says so in the panel. Each change is listed under **Changes**, with the words as they were. A Workspace's Owners and Admins can write lines of their own for their Workspace; yours always show above them (see [Announcements](16-workspace-settings.md#announcements)).

## Encryption

Every Workspace has a **Workspace Key** of its own, kept only wrapped under this Installation's `ZIFFR_SECRETS_KEY`, and Ziffr seals the words people write, its Contacts' details and the Outbox, the intake log and the Audit Log with it. Rows written before an upgrade are in clear until a job seals them, a few hundred at a time, every five minutes; nothing stops while it runs. The **Encryption of Workspaces** section shows how far it is.

- At the top, how many Workspaces are fully encrypted and have a key, how many values are still in clear and how many are moving to a newer key version. Without `ZIFFR_SECRETS_KEY` the section says that nothing is encrypted, and the job waits until the key is set.
- **Held back** rows are ones the job could not seal, such as two Contacts of one Workspace with the same address. Nothing is deleted; a Workspace's Owners can remove one of them on **Members and Groups**. Values that **do not open** (changed in the database, or copied from another place) are counted apart and left alone.
- A table by kind of value: how many there are, how many are still in clear and in how many Workspaces the kind is done.
- A list of Workspaces, the ones that need most attention first, with their key versions, whether a key is still wrapped under the previous Installation key, and how many values are in clear. When a line says so for no Workspace, `ZIFFR_SECRETS_KEY_PREVIOUS` can go.

- **Change key**, on each Workspace in the list, makes a new key version current for that Workspace: after an incident, or when its Owner asks, never on a schedule. A second click confirms. The new version takes over after about ten minutes, so that every running server has it first; then new values are sealed with it and the job seals what was written before again under it, a little at a time. The old version shows as retired until the job has moved everything and a quarter of an hour has passed, then it is destroyed. The change is recorded under Changes by the Workspace's id, and in the Workspace's own Audit Log.

The page shows counts and version numbers only, never a key, not even in wrapped form. Back up `ZIFFR_SECRETS_KEY` apart from the database: without it, the database holds nothing readable of any Workspace.

## Tips

Tips are short emails about one thing Ziffr can do that a person has not used yet. They are off on every Ziffr until you choose **Offered** for **Tips by email** (or set `ZIFFR_TIPS=true` on the server). While off, nobody is asked, nobody sees the switch, no new yes is taken and no Tip is sent. While offered, each Owner, Admin and Member is asked once on Home after their first value, and only their own yes counts; they find the switch under [Emails](17-your-settings.md#tips-by-email). Tips need [Mail](#mail), and the server's [scheduled jobs](../guides/jobs.md) send them: Docker Compose calls them in the daytime; elsewhere add `POST /api/jobs/tips` to your scheduler. **Sender of Tips** (`ZIFFR_TIPS_MAIL_FROM`) is optional: an address only for Tips, so that complaints about them do not hurt the delivery of the emails that ask for numbers. Your mail server must be allowed to send as it; empty means the usual sender. Where Ziffr learns of bounces and spam reports ([below](#mail-that-does-not-arrive)), it sends no Tips to those addresses; otherwise watch your mail provider for that. Check what your law asks before you switch Tips on.

**Tips on by default in trials** (`ZIFFR_TIPS_DEFAULT_FOR_TRIALS`, off unless you choose **On by default**) is meant for hosted Ziffr. While Tips are offered, every Owner, Admin and Member who joins a running trial from then on gets them without being asked (and keeps them once a plan is bought); people who joined before Ziffr first had the setting on are never added, except people who said no, used a stop link or stopped Ziffr's emails for requests, the usage summary or invitations. The sign-in page, the page that joins a trial and First Steps tell them. Check what your law asks before you choose it. Ziffr checks all of this before each Tip: a trial that ends without a plan gets no more, and switching the setting off stops them for everyone who did not say yes themselves.

**Welcome email** (`ZIFFR_WELCOME_MAIL`, off unless you choose **Sent**) is meant for hosted Ziffr, because it links Ziffr's own user guide and YouTube channel. Each person who signs up after you switch it on, and is an Owner, Admin or Member, gets it once: what Ziffr is, the next step, where help is and a link to Your channels. The Owner of a trial also reads how long it lasts, its limits and what happens at the end. People who were already here, the demo and Guests get none. The same switch sends the two [reminder emails](07-getting-started.md#reminders-to-finish) to people who have not finished the Setup Guide, after 2 and 7 days. It needs [Mail](#mail) and the `POST /api/jobs/deliveries` [scheduled job](../guides/jobs.md).

## Organisations

**Organisation Admin screens** (`ZIFFR_ORGANISATION_ADMIN`, off unless you choose **On**) is meant for hosted Ziffr. When on, the Organisation Admins of an Organisation that holds the feature see who works in its Workspaces, and can make or step down Organisation Admins (see [Organisation](16-workspace-settings.md#organisation)). It shows counts only, never content. A License on a self-hosted Ziffr cannot switch it on: it needs a hosted Installation and the feature pushed for the Organisation.

**Billing at the Organisation** (`ZIFFR_BILLING_AT_ORGANISATION`, off unless you choose **On**) is meant for hosted Ziffr. When on, the Billing Owner of an Organisation pays for its Plan (the first Organisation Admin until someone is named), and the other Organisation Admins get a short email when a payment goes wrong, a change is planned or the Plan ends. When off, each Workspace's own Billing Owner pays, as before.

## Analyze

**New Analyze layout** (`ZIFFR_ANALYZE_LAYOUT`, the usual layout unless you choose **New layout**) decides which Analyze screen everyone in this Installation sees. The usual layout is the one described in [Analyze](13-analyze.md). The new layout shows each answer as the widget it can become, takes one sentence at the bottom of the page to ask a question and collects the answers as a timeline (see [The new layout](13-analyze.md#the-new-layout)). The choice changes only how Analyze looks: the canvas, the saved results, the plans and everyone's access stay as they are, and you can go back at any time.

## Ask Ziffr

**Ask Ziffr** (`ZIFFR_ASK_ZIFFR`, on unless you choose **Off for the whole Installation**) is the one switch for answers to open questions in the chat apps. Off, no Workspace gets such an answer, whatever its key and plan, and the chat apps give their usual reply. Nothing is deleted: Workspaces keep their keys and limits, and the questions of the last 30 days stay until their own day. Use it when a provider or a bill goes wrong.

## Scheduled Exports

The limits for **Scheduled Exports**, the files a Workspace writes on a schedule, under **Feature access**:

- **Pushing files to a team's storage**: **Allowed** (also when empty) or **Not allowed**.
- **Hours the files are kept**: 1 to 720, empty means 48.
- **Largest file, in MB**: 1 to 500, empty means 50.
- **Private hosts a destination may name**: exact host names, separated by commas, inside this server's network that may still receive files. Empty means none.

## Demo

**Offer the demo** decides whether the sign-in page has **Try the demo**: **Offered on the login page** or **Not offered**. A Ziffr run with Docker on a domain has the demo off on the server, where the page shows it as set on the server; the person who runs it offers the demo there in the server's settings file. On a laptop the demo is offered unless you choose otherwise here. The section says whether the sign-in page offers it. A Ziffr that is a public demo and nothing else is set so on the server; the section then says so, and nobody signs in there. **Visitors may change the demo** (off by default) is for that kind of Ziffr only: elsewhere it has no effect and the section says so. Where it is on, visitors can try the everyday work (entering values, answering as the demo's people, approving and locking, dashboards, decks, Snapshots, Metrics, Questions, Tasks and sharing among the demo's made-up people), and what they change is seen by every visitor and gone when the demo starts fresh, every 15 minutes after a change (see [Getting started](07-getting-started.md#when-the-demo-lets-you-change-things)). Nothing is ever sent from the demo, and what the demo refuses (the Workspace's settings and people, Contacts, invitations, View Links, keys, Feeds, Webhooks, uploads) stays refused. Switching it off closes the demo to changes again at once: the app no longer lets a visitor change anything, and the next call of the reset job closes the database's door as well. Set it in the server's settings file where you can: the clock that starts the 15-minute reset reads only its own environment (with Docker Compose you give it the setting in a `compose.override.yml`), so a value saved on this page alone keeps the reset on its nightly schedule. The operator's steps, the key and the checklist are in [Running a public demo that visitors may change](../guides/self-hosting.md#running-a-public-demo-that-visitors-may-change).

## Feedback

**Ask people whether they like Ziffr** decides whether signed-in people see a small card now and then: "Enjoying Ziffr?". Choose **Ask now and then** or **Never ask**; empty means on for hosted Ziffr and off everywhere else.

The card shows only to Owners, Admins and Members who have submitted values on at least 3 different days, never in the demo, to Guests or on a View Link, and at most three times for each person: the second time after 30 days, the third after 60 more. Nobody sees it again after choosing **Star on GitHub** or **Don't ask again**. A yes opens the Ziffr repository on GitHub, where the person stars it themselves; Ziffr tells GitHub nothing, and cannot see whether they did. A **Not yet** asks "What is missing?". Those words are kept without the person's name, up to 1,000 characters each and the newest 500, and the section lists the latest 50 with their date. Someone who said something is missing is asked again after 90 days, without the request for a star.

**Feedback from people** exists only in the central version (ziffr.net); no other Installation shows it. **Post directly** (the default) files each feedback on GitHub as it arrives. **Review first** holds each feedback in the review queue, which opens from the link in this section, **Feedback waiting for review**. The queue is a table with the kind, the words, the page, the app version and the day, and never says who wrote it. **Approve** files the feedback. **Edit** changes the words first and then approves; the person sees the new words in My feedback with a note that the team edited them. **Reject** needs a reason, closes the feedback without posting it, and the person reads the reason in My feedback. A change of this setting applies to new feedback only; what already waits stays waiting until someone decides. Changing the setting and each decision are recorded under Changes, by the setting's name and the feedback's opaque reference, never its words.

**Feedback the whole Installation takes a day** is the most feedback all people together may send in 24 hours, in the central version (ziffr.net) only; it does nothing on an Installation you run yourself. Over it, new feedback is refused with "Feedback is paused for today. Please try again tomorrow." until the day has passed, so many new accounts cannot fill the queue before real feedback is read. Enter a whole number from 20 to 100,000; empty means 200. It cannot be switched off.

In the central version (ziffr.net), one GitHub account is enough for feedback: the account whose token files the posts can also be the account the Ziffr team answers from. Type the answer as an ordinary comment on the post; only a comment that starts with the line "A Ziffr user replied:" and ends with a last line starting with "Reference:" counts as one Ziffr relayed for a person, and only those are not read back as answers. Do not copy that line into an answer. If the posting account belongs to a GitHub organisation whose membership is private, GitHub reports its comments as from a contributor or no one in particular and they are ignored: make the membership public.

## Changes

The **Audit** page narrows the lines by person (an id), action, the id a line was about and a range of days, 50 to a page. Each line shows only ids, the kind of action, the time and, where it was recorded, the connecting network address, never a name, an email address or content. Search for an id in **About**.

**Changes** lists who changed what, and when: claiming, adding and removing Installation Admins, blocking, unblocking and signing out a User (by their name as it is now; only the account's id is kept), giving a trial more days (by the Workspace's id), saving or removing a setting such as the mail server, the replies signing secret, the Turnstile secret key, trials, the demo, the Telegram bot token or the Slack Client Secret, a Workspace's limit, adding, changing, switching on or off and deleting an Announcement (with its words), test emails and replies tests. It names the setting, never its value. One Installation Admin can block, unblock, sign out and extend trials at most 60 times an hour. When Ziffr deletes a Workspace, such as a trial that ended, it shows one line by **Ziffr** with the Workspace's id, never its name, at the moment it destroys the Workspace's key, the first step of the deletion. What is left of it in the database, or in backups taken afterwards, can no longer be opened; backups from before the deletion open until they expire.
