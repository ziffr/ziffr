<!-- part: Run your Workspace -->
<!-- screens: apps/web/src/app/settings/appearance/**, apps/web/src/app/login/**, apps/web/src/app/demo/**, apps/web/src/app/settings/schedule/**, apps/web/src/app/schedule/**, apps/web/src/app/settings/profile/**, apps/web/src/app/my-data/**, apps/web/src/components/my-data-download.tsx, apps/web/src/components/person-move.tsx, apps/web/src/app/settings/deliveries/**, apps/web/src/app/settings/emails/**, apps/web/src/app/settings/alerts/**, apps/web/src/components/alerts.tsx, apps/web/src/app/settings/assistants/**, apps/web/src/app/settings/your-webhooks/**, apps/web/src/app/oauth/authorize/**, apps/web/src/components/app-shell.tsx, apps/web/src/components/nav-parts.tsx, apps/web/src/components/view-as.tsx, apps/web/src/components/demo-controls.tsx, apps/web/src/app/home-parts/demo-tour-card.tsx, apps/web/src/lib/demo-tour-steps.ts, apps/web/src/components/legal-footer.tsx, apps/web/src/app/developer-tools/** -->
<!-- covers: packages/core/src/appearance.ts, packages/core/src/profile.ts, packages/core/src/deliveries.ts, packages/core/src/schedule.ts; terms: Delivery, Prompt -->

# Signing in and your own settings

Here you sign in and set up what belongs to you: where Ziffr reaches you, when it stays quiet, how it looks, and which programs may act for you. Come here when you join, before a holiday, or when Ziffr writes to you more or less than you like.

Your own pages are tabs under **Your settings** (open the menu with your name at the foot of the sidebar). The team's pages are in [Workspace settings](25-workspace-settings.md).

## Signing in

1. Open your Ziffr. The page **Sign in to Ziffr** shows whenever you are not signed in.
2. Type your address in **Work email** and choose **Email me a link**.
3. If the email carries a 6-digit code, the page says **Type the code from your email**: type it into **6-digit code** and choose **Sign in**, or follow the link in the email. Without a code the page says **Check your email**: follow the link. The code helps when you read your email on another device. Its subject is "Your sign-in link", or "Confirm your email address" the first time. You land on [Home](app:/).

The link and the code work once, for an hour: using one ends both. The link works only in the browser where you asked for it; to read your email somewhere else, type the code instead. A link that does not sign you in says so: ask for a new email, then type its code or open its link in the same browser. Opening a link uses up the code in the same email. After 5 wrong tries a code ends: use the link, or ask for a new email. After many tries in a day, only the link signs you in for a while. Type the code only on the page where you asked for it. After your first sign-in you [start or join a Workspace](25-workspace-settings.md#starting-a-workspace). If it does not arrive, look in your spam folder. **Use another address** starts again.

Your Ziffr shows only the ways in that are set up for it:

| On the page | What happens |
| --- | --- |
| **Work email**, then **Email me a link** | A link and a 6-digit code by email. No password |
| **Continue with Google** (or with Microsoft, GitHub, LinkedIn) | You sign in with that account |
| **Or try the demo first** | You look around a made-up company without an account, see [The demo](#the-demo) |

- A new account, and an existing one that accepts an Invitation or uses Domain Joining, needs an address the provider or a sign-in link has proven.
- **The link could not be sent. Try again.** means just that. After several requests close together, wait a minute. The demo still opens.
- A Blocked User cannot sign in. Ask whoever runs your Ziffr.
- Where this Ziffr has an **Admin Address**, Installation Admins sign in there, not here.
- On hosted Ziffr a panel beside the form shows what Ziffr does (below it on a phone). At an [Admin Address](29-installation-settings.md) the page is headed **Admin sign-in**, "For the people who run this Ziffr.", and has no words about new accounts, tips or the demo. Where a short Cloudflare check against bots is set up, the sign-in works once it has passed; if it fails, no link is sent and a new check appears. Where trials are offered, one line says a new address gets an account from the same link (see [trials](25-workspace-settings.md#on-a-ziffr-that-offers-trials)). The page follows your Appearance. A demo-only Ziffr shows **Try Ziffr** with no sign-in, only **Try the demo** and a link to run Ziffr yourself; where visitors may change it, everyone sees the changes and they go when it starts fresh, 15 minutes after a change.

**Sign out** is in the menu with your name, and at the foot of [Your settings](app:/settings/profile).

## Your settings

| Tab | What you do there |
| --- | --- |
| [Profile](app:/settings/profile) | Your name and colour, your job here, how much Ziffr sends you, your data |
| [Channels](app:/settings/deliveries) | How and when Ziffr reaches you, Away |
| [Emails](app:/settings/emails) | Every kind of email, and which you can stop |
| [Alerts](app:/settings/alerts) | Your Alerts |
| [Appearance](app:/settings/appearance) | Your own colours, the Workspace's look and App Content |
| [Connected assistants](app:/settings/assistants) | Assistants such as Claude that work for you |
| [Access Keys](app:/settings/keys) | Keys for your programs (not for Guests) |
| [Webhooks](app:/settings/your-webhooks) | Messages to your own tools (not for Guests) |

On a phone the tabs are in a menu labelled **Section** at the top. The demo shows Profile, Channels, Emails, Alerts and Appearance.

## Your channels

A **Delivery** is one message Ziffr sends you through a Connection. On [Your channels](app:/settings/deliveries) you say by which **Channel** it goes.

### Where you get what

Say Mia Hartmann wants requests for Revenue by two ways and everything else by email.

1. Open [Channels](app:/settings/deliveries).
2. Under **How Ziffr reaches you**, set **Send everything to**. **Team default** leaves it to the team. A change is saved at once.
3. To choose for each kind, open **Choose by type instead**.

| Kind | What it covers |
| --- | --- |
| **Requests for numbers** | Prompts for a value and reminders of due tasks. Up to three ways |
| **Questions** | Questions assigned to you |
| **Tasks** | Tasks assigned to you |
| **Replies and updates** | Replies in a Thread, proposed Corrections, decisions and closed tasks |

- Your choice applies in all your Workspaces. Under **Different in** and the Workspace's name you can set one for this Workspace only; **Use my usual choice here** removes it.
- Under **Connected here**, each of Email, Slack, Telegram, Teams and WhatsApp is **Connected** or **Not set up in this workspace** (with a link to set it up). Only connected ones can be picked. An earlier choice that is not connected here is marked **(not connected here)**, the page says which way the message goes instead, and your choice stays for other Workspaces. Teams shows only where a [Teams bot is set up](27-connections-and-data.md#microsoft-teams).
- **Send a test message** beside a connected Channel sends a short message and asks you to reply.
- **Other systems** lists your Personal Webhooks, with **Manage** or **Set up a webhook**. A Webhook is not one of the choices above.
- The demo shows every Channel as an example.

Rules for requests for numbers with more than one way:

- Pick the first way, then **Also by** for a second and third. A Prompt goes by all of them at once and the first answer counts. Other messages are updated where the app allows (an email's form link says **Already answered**). A later answer follows the Metric's In-period Aggregation and is never dropped without a word.
- Reminders go by the first way only.
- A way the Metric does not accept answers by, or that cannot reach you, is left out; the rest still go.
- A Prompt only goes by a way the Metric accepts values by. If your choice is not one, the first of Slack, Teams, Telegram and email that reaches you is used.
- If neither you nor the team chose anything, Prompts go by **every way you have connected**: Slack, Teams, Telegram, email. A newly connected one joins by itself until you pick your own list.

Whoever asks a question can pick another way for that one message. Owners and Admins set the team default. See [Connecting Ziffr](06-connecting.md).

### WhatsApp

WhatsApp is a [preview](27-connections-and-data.md#whatsapp), shown once an Owner or Admin connected the Workspace's Meta account.

1. On Connections choose **Connect WhatsApp**, then **Open WhatsApp** within ten minutes and send the message it has ready.
2. To stop, choose **Disconnect** here, or write STOP ALL in the chat.

Answer by replying, or with a number alone when one request waits. Ziffr never falls back to WhatsApp by itself, because Meta charges the Workspace's WhatsApp account. **Stop these** ends requests and reminders there. Approvals are never decided on WhatsApp; the message only links to Ziffr.

### Quiet hours

Requests, reminders and alerts wait until quiet hours end. Due Dates do not move.

1. On [Channels](app:/settings/deliveries), find **Quiet hours**.
2. Choose **From** and **Until**, for example 19:00 and 07:00, and your **Time zone**.
3. Tick days under **Quiet all day on**, for example **Sat** and **Sun**.
4. Choose **Save**. The page now says **Your own quiet hours.**

**Use the Workspace's default** removes yours. You cannot tick all seven days. The same hour in From and Until means no quiet hours at night; with no days ticked, none at all.

### Away

Before a holiday, tell Ziffr so others are asked instead.

1. On [Channels](app:/settings/deliveries), under **Away**, pick the first day (**Away from**) and the last (**to**). It is saved as soon as both are set.
2. Read who is asked meanwhile, for example "your stand-in is asked: Ben Okafor for Orders and Revenue".
3. Choose **Clear** to remove the dates.

While you are Away, Prompts meant for you go to your Stand-in (only Metrics you can see are listed; a Guest is told no names). The Metric Owner and the Workflow's owner may enter a value for you; it is marked as theirs, you are told by your Delivery Preference, and you can replace it until the period is locked. An Approval waiting for you [moves to someone else](13-workflows.md#when-the-approver-is-not-there). Owners and Admins can also set your dates on **Members and Groups**.

From Slack or Telegram, send one of these as the whole message:

| You write | What happens |
| --- | --- |
| `/away` | Shows your dates |
| `/away tomorrow`, `/away until Friday`, `/away 24 Dec to 2 Jan`, "away until 2 Jan" | Sets them |
| `/back`, "I'm back", "I am back", "back again", "I'm available again", "not away anymore", "I'm in the office again" | Clears them |

In Slack write `/ziffr away …` and `/ziffr back`, because Slack keeps `/away` for itself. German works too (`/away bis Freitag`, "bin wieder da"). The answer names the dates, the Stand-ins and the Metrics without one, and has an **Undo** button. Unclear or past dates change nothing. A reply to one of Ziffr's messages is read as an answer, not as this command.

An assistant can read your dates if it may **Read your questions and tasks**, and change them only if you also tick **Set and clear my Away dates**, which is never ticked for you.

### Send a value

Where **Quick add** is on, you do not have to wait to be asked (you can also write to the Ziffr app privately in Slack, Telegram or Teams). Under **Send numbers to Ziffr**, choose **Send a value** ([app](app:/send)). Type or paste the number.

### Send a value by email

Members can have an address of their own for this, where the Workspace sends and receives email and **Quick add** is on.

1. Beside **By email** choose **Make my address**. Ziffr shows it once, so save it in your contacts.
2. Write a new email to it from your own address, with a Metric's name or Other Name and the value, such as "Orders 2015". One value per line.
3. Ziffr answers with what it recorded or what it needs to know.

- If Ziffr cannot check the sender, it records nothing and sends a link, valid 48 hours, to confirm. At most 3 wait at once.
- Only new text counts, not the subject, signature or quoted words. Forwarded or attached messages record nothing.
- Write to that address only, with nobody in To or Cc. Other senders, automatic replies and messages older than 24 hours are ignored without an answer.
- Up to 10 messages a minute and 200 a day.
- **Replace address** stops the old one at once. **Remove address** ends it.

## Emails

On [Emails](app:/settings/emails) you see every kind of email and stop the optional ones. Untick a box under **You can stop these** to stop it. Emails also link here as **Email preferences**. People who do not sign in (Contacts, invited people, Release List Recipients) have only a stop link in their emails. The demo changes nothing.

| Box | What it does |
| --- | --- |
| **Requests for numbers and reminders** | On at first |
| **Heads-ups** | Shows [Heads-ups](19-analyze.md#heads-ups) under Analyze. Off also stops their messages |
| **Also send me the strongest ones** | Off at first. At most 3 in 7 days, each once, by your way for replies and updates, held by quiet hours |
| **Unused items, once a month** | Owners only, on at first, one setting for all the Workspaces you own. See [Workspace settings](25-workspace-settings.md) |
| **Tips by email** | See below |

### Heads-ups

**Metrics you muted** lists Metrics you muted from a Heads-up, with **Hear about it again**. A Heads-up message cannot be answered, and one is not sent after you lose sight of either Metric.

**Set up elsewhere** links to [Your Alerts](#your-alerts) and Your channels. **Always sent** lists what cannot be stopped, with reasons: sign-in, security, account and plan, work that waits for you, answers to what you did, invitations, shares and release notices (these last have their own stop link), and the welcome email. [Setup Guide reminders](02-getting-started.md#reminders-to-finish) on hosted Ziffr are stopped with their own link or **Don't remind me**. If mail to you bounced for good or was marked as spam, the page says it does not arrive; you then get only sign-in links and codes until an Installation Admin lifts this.

### Requests for numbers by email

Unticking **Requests for numbers and reminders**, or **Unsubscribe from these emails** in a request (then **Stop asking me by email**), stops them. **Your channels** then says **You stopped requests for numbers by email**, with an **Email preferences** link. To undo it, open **Connections → Channels → Email** and press **Get them by email again** under **You**; the page of a Metric you are asked for offers the same button.

After the link you can choose Undo for 30 minutes without signing in. An old email never switches requests back on. The Metric Owner is told once, and may send you one request to resume, at most once in 30 days; its link is valid 7 days. Other ways to reach you are not affected.

### Tips by email

Tips are short mails about something Ziffr can do that you have not used. Tick **Tips by email**, or say yes on the card on Home. You see it only where [Tips are switched on](29-installation-settings.md#tips), if you are an Owner, Admin or Member; never in the demo.

- Off until you say yes. Exception: where this Ziffr has Tips on by default in trials, it is on during the trial and after buying a plan, unless you said no before (also with a deleted account) or stopped Ziffr's other emails. It goes off when a trial ends without a plan.
- One choice for all your Workspaces. It does not change how you are asked for numbers.
- The first comes a day later, then a few days apart, later at most every second week. They hold your name, a few words, a moving picture of made-up data and one button, and nothing about your numbers or other people.
- **Stop these tips** (or your mail program's unsubscribe) works without signing in.

## Your Alerts

An Alert tells you once when a Metric meets a condition, for example when Revenue reaches 150,000.

1. Open the Metric, open its menu (the three dots) and choose **Alert me…**.
2. Under **Tell me when this Metric**, choose the condition, such as **Reaches a value (at or above)**, and fill in the number.
3. Choose **Tell me by** (**my usual way** or **email**) and **Set the Alert**.

The Alert shows as "waiting". It tells only you, only while you can see the Metric, and again only after the condition was false in between.

[Your Alerts](app:/settings/alerts) lists them with their state. **Pause the Alert**, **Resume the Alert**, **Edit the Alert** (then **Save the Alert**) and **Delete the Alert** work from there; delete happens at once. A tick **Include values not approved yet** makes it watch those too. **Also send to** adds up to 3 of your Webhooks that hear your Alerts; you are still told the usual way. For a "no value after the Due Date" Alert the message has an empty value. Nobody else sets or changes your Alerts. The Metric Owner and the Workspace Owners who see the Metric can see that you have an Alert on it, not its condition. A held Alert on "no target" or "no Workflow" resumes after you edit it, others by themselves.

| Limit | Value |
| --- | --- |
| Alerts per Workspace | 20 |
| Alerts per Metric | 5 |
| Alert messages a day | 20, lower under [Messages and calendar](#your-limits) |

A held Alert says why: "you cannot see this Metric now", "the Metric is archived", "the Metric has no target now" or "the Metric has no Workflow now". The page also lists **Workflows that tell you**: those that name you directly or through a Group (Tell steps and checklist items; checklist items wait out quiet hours), with **Stop telling me** and **Tell me again**.

## Appearance

**Light or dark** is in your account menu: choose your name at the bottom of the sidebar, then **System** (as your device), **Light**, **Dark** or **High contrast** under **Appearance**. On a phone, open **More** and tap **Appearance**. The search (Ctrl+K or ⌘K) has the same four as commands. It is saved to you, so every device and Workspace looks the same; in the demo it stays in your browser.

**Your own colours:**

1. Open [Appearance](app:/settings/appearance), tab **App**.
2. Choose **All looks** above the editor, then the dot in front of the look you want: the team default, **Ziffr's look** or one of the Workspace's saved looks.

Your pick is saved for each Workspace on its own. Picking the team default follows it when it changes. If a saved look you chose is deleted, you see the team default again. Guests have no tabs: their Appearance page has the four light and dark choices. Dashboards and Decks keep their own look, set on the **Content** tab; a Theme shows its dark variant when your Appearance is dark unless it is "Always as designed". The rest of the **App** tab is for the Workspace: see [The App tab](20-decks-and-themes.md#the-app-tab) and [The App Content page](20-decks-and-themes.md#the-app-content-page).

## Your profile

[Your settings](app:/settings/profile) (the entry **Profile**) is one short list of what is only yours. Each row shows what it is set to; choose it and it opens in a panel beside the list (the whole screen on a phone). Close the panel with the cross, Escape or your browser's Back.

| Group | Rows |
| --- | --- |
| **About you** | **Name and colour**, **Your job here**, **Sign-in address** |
| **How much Ziffr sends and shows you** | **Messages and calendar** |
| **Your data** | **Spreadsheet connections**, **Download or move** |
| **More** | **Practice with example data**, **Tools for developers** |

Below them are **Sign out** and **Delete my account**. A row you do not have is not shown.

1. Under **Name and colour**, type your **Name** (up to 80 characters), pick one of six colours for your initial, and choose **Save**. It shows in every Workspace.
2. **Sign-in address** is the address you signed in with. It cannot be changed here; if your way of signing in does not prove an address, it says so.

In the demo, names are fixed and the button under the list is **Leave the demo**.

**Practice with example data** holds the **Nordwind Workspace**, with **Open it**, **Start over** and **Delete**. It is a private copy of the demo company with made-up data; nobody else joins it, and its messages come to your Inbox there. It can take a short while to be made (up to 15 minutes), and the switcher says **Being set up, a few moments**. See [Getting started](02-getting-started.md). It has no Access Keys.

### In this Workspace

Open **Your job here** and under **What do you do here?** choose your Business Function, for example **Sales**, and **Save**. It helps Ziffr suggest what fits. Only you and this Workspace's Owners and Admins see it; it stays in this Workspace, is not in exports, and changes are in the Audit Log. Guests are not asked.

### Your limits

Open **Messages and calendar** to turn these down. You can only go lower than what the Workspace allows. Leave a field empty to follow the Workspace. Type a number and choose **Save**.

| Field | Range | Normally |
| --- | --- | --- |
| **Alert messages per person per day** | 1 to 20 | 20 |
| **How far back the overdue list reaches** (days) | 7 to 90 | 90 |
| **Calendar Link: days back** | 0 to 30 | 30 |
| **Calendar Link: days ahead** | 7 to 90 | 90 |

### Your Spreadsheet Links

They are under **Spreadsheet connections**. Guests have them too; the row is missing where an Owner switched them off. Private addresses that give your spreadsheet the values of chosen Metrics. Make one by ticking Metrics in the [Metrics list](app:/metrics) and choosing **Use in a spreadsheet** (see [Spreadsheet Links](27-connections-and-data.md#spreadsheet-links)). Anyone with an address sees what it shows, so choose **Revoke** for one that may have reached someone else.

### Download my data

Open **Download or move** and choose **Download my data** to get one JSON file with what this Ziffr keeps about you in every Workspace: profile, contact details, roles and Groups, settings, the values, notes, questions and replies you wrote, the messages Ziffr sent you, your Access Keys, connected assistants and Webhooks (never their secrets), and what you did.

It holds nothing about others. What you cannot see now appears only as a date and what you did, and the file says what it leaves out. It can be made three times an hour. Only you can get it. Without a Workspace, or after a trial ended, use the button on the screen you see (in First Steps it is in your own menu, on a phone under **More**). Keep the file private.

### Move your settings

This carries your own settings to another Ziffr, in a small file (a Person Move). It is under **Download or move**, headed **Take your settings to another Ziffr**.

1. Choose **Download my settings**. It holds delivery choices, Alerts, the names of your Personal Webhooks and Starter Kit Drafts, your Favourite Starter Kits, and your Roles. No sign-in method, secret, address or value.
2. On the other Ziffr, under **Read a file back here**, pick the file and choose **Check the file**. It tells you what would change; nothing changes yet.
3. Choose **Read it into my account**.

Only Workspaces of the same name that you are already in are read, and only the file you checked can be read in. Only email delivery choices are set and Alerts arrive paused; connect Slack, Telegram, Teams or WhatsApp there and choose them again. Webhooks and Drafts are listed for you to make again.

### Delete your account

This removes your sign-in and details, never a Workspace others share. Choose **Delete my account** under the list; the panel **Delete your account** lists each Workspace and what happens to it.

- If you own a Workspace, you must first make another Member an Owner (Transfer ownership, in the members list) or delete it.
- A Workspace with no other Owner, Admin or Member goes with you. One where you are only a Guest you just leave.
- If you are the only Organisation Admin of an Organisation that still has Workspaces, the panel asks you to name another first. A blocked Admin does not count. Choose **Name another Organisation Admin**, pick someone who is an Owner, Admin or Member of one of its Workspaces and choose **Make them an Admin**. They get an email. An email address is shown only where two people have the same name. If you no longer belong to any Workspace, do the same on **Download my data**, which the first page you see then links to.
- To start, choose **Delete my account**, then **Email me a code**. Type the six digit code (valid 30 minutes, five tries) and choose **Delete my account** again. Only you can ask: no Admin, no key.
- If nothing is shared, it happens at once. Otherwise after 7 days, with the day and **Keep my account** on every page until then. Once it runs, **Keep my account** no longer works.

**Erased:** name, address, phone number, chat handles, sign-in, keys and connections. If an Organisation had blocked you, it keeps your name and a scrambled form of your email address and of your sign-in account's id (neither of them itself), so the block still applies if you sign up again. **Stays:** your values, comments and approvals as "Deleted person"; your name in the Audit Log for 730 days; text that copied your name, such as Snapshots and sent messages. If you said no to Tips or stopped other optional emails, a hash of your mailbox is kept so Tips are not switched on again.

You get an email when you confirm, a reminder the day before, a note if it could not go ahead because you own a Workspace or are the only Organisation Admin, and a last note afterwards (your address is kept sealed for that note and removed once sent, or after 7 days). A Ziffr without email sends none. The only Installation Admin of an Installation others use must name another first. The demo does not offer it. If an Organisation has paused your access and you have no Workspace left to open, the **Your access is paused** page has **Delete my account** (the same code by email) and, while it waits, **Keep my account**. A Workspace you own cannot be handed over while you are paused: ask the Admins named there.

If an Installation Admin asked to delete the only Owner of a Workspace you are in, you get an email and a notice. **Download what you own** (also `/my-data/owned`) gives your Metrics with history and notes, dashboards and decks, as one file or one CSV per Metric; a Guest gets only their own values. It can be made three times an hour.

## The Schedule and your calendar

[Schedule](app:/schedule) shows what is coming, what you asked of others, [the numbers your Feeds send](14-actions.md#numbers-your-feeds-send) and what happened; see [The Schedule](14-actions.md#the-schedule). An assistant or a program can read what the Workspace's Schedule shows you, and Owners and Admins can read a teammate's Schedule through an assistant or the API, showing only Metrics they may see themselves (a Task or Question kept to a Group they are not in appears without its words). Each such read is in the Audit Log.

### In your calendar

1. Open [Schedule](app:/schedule) and choose **Add to your calendar** at the bottom.
2. Tick **No names** if others can see your calendar. Entries then say only what and how many, such as "Ziffr: 2 values due".
3. Choose **Get a calendar link**, then **Copy**. The address is shown once.
4. Subscribe: Apple Calendar: File, New Calendar Subscription. Google Calendar: Other calendars, +, From URL. Outlook: Add calendar, Subscribe from web.

Each entry is all-day, links to Ziffr (sign-in needed), and nothing done in the calendar changes anything. Late ones keep their date, marked "(overdue)"; entries without a date are left out. They cover 30 days back to 90 ahead (see [Your limits](#your-limits)). **No names** can be switched later without a new address. Your calendar app decides how often it fetches; Google can take up to a day.

Anyone with the address sees the entries, so keep it to yourself. **Make a new link** stops the old one at once; **Turn off** ends it. It also ends when you leave the Workspace. Owners and Admins can revoke it under [Calendar Links](27-connections-and-data.md#calendar-links). The demo has none.

## Connected assistants

An assistant such as Claude can read your numbers and, if you allow it, act for you. It never sees more than you do.

### Connecting an assistant

1. In the assistant, add your Ziffr's address followed by `/mcp` as a connector (the [page](app:/settings/assistants) shows it). In Claude.ai: Settings, Connectors, add a custom connector, then **Connect**.
2. Ziffr opens **Connect an assistant to Ziffr?**. Check the name it says it is, and where you go back to. Connect only if you just started this from the assistant.
3. Under **Which Workspaces?** tick up to ten; pick the **Default** it reads from when you name none. A Nordwind Workspace is not listed: assistants cannot reach it.
4. Under **What may it do there?** only reading is ticked at first. Tick more if you want. Messaging rights are never ticked by **Select all**.
5. Set **Until** (90 days at first, a year at most) and choose **Connect** (or **Cancel**).

With several Workspaces ticked, **All chosen** beside a permission limits it to some of them. Guests cannot let an assistant create anything, and a role that may not make an Access Key in a Workspace cannot connect one there. Without a Workspace, start one and press Connect in the assistant again. Addresses you said a spoken yes is enough for are listed on Connected assistants, each with **Remove**.

The page [Connected assistants](app:/settings/assistants) then lists it with "Works until" and the last use. A card says **Reads Metrics and dashboards**, **Reads and sends values** or **Reads and makes changes**.

- **Change** what it may do in one Workspace, then **Save**. **Select all** ticks or clears the list; it leaves out what can message others or change things for everyone. You can also remove it from that Workspace there.
- **Add a workspace**, then **Add workspace**.
- **Disconnect** ends it at once, everywhere.

Owners can also end it under Connections, Going out, Access Keys. A Trial Workspace allows one assistant. A read and write log is on [Access Keys](app:/settings/keys).

For Claude Code and Claude Desktop with an Access Key instead, the page shows the exact command and settings.

**Propose Feeds.** Owners and Admins can also tick **Propose Feeds**, which **Select all** leaves out. The assistant only proposes; see [Feeds your assistant proposes](27-connections-and-data.md#feeds-your-assistant-proposes).

**With no Workspace of your own yet.** Where assistants may act after your yes, you can connect one while your only Workspace is your Nordwind Workspace, or you have none. It does not reach the Nordwind one, and it is listed here, with **Disconnect**, while it waits. It can then only create your first one: see [First Steps](02-getting-started.md#first-steps).

### Several Workspaces in one assistant

One connection reaches several Workspaces; you do not add it again for each. Say which one you mean: "How many orders in Sales?". Without a name it reads the **Default** (**Make default** moves it). Anything it changes needs the Workspace named, or Ziffr refuses. Check the name in each answer.

Only you, signed in, can widen what it may do or add a Workspace. The Default can be removed only when one other Workspace is left. A new Workspace may not appear until a new chat. With an Access Key it has only the key's Workspace.

**Workspaces an assistant creates.** Where this is offered, an assistant with **Create Workspaces** can set up a new Workspace after your yes, with you as its Owner. When you connect it and tick that box, a section **In Workspaces this assistant creates** asks what it may do there: reading, sending values and creating and changing Metrics are ticked to begin with. The same section shows when you tick the box later, under **Change** or **Add a workspace**, and you can change it any time with **New workspaces** on the assistant's card; Workspaces it already made do not change. You are told by email, and only you can delete it: switch to that Workspace, then open Settings, then Workspace. A program's Access Key with this permission can create a Workspace too; you get an email each time, and the key does not reach it. There is no limit on how many a connection reaches: each Workspace it creates joins it.

### Working with an assistant

#### Ready-made requests

**By talking.** When you cannot look at a screen, such as on a drive, pick **Set things up by talking**, or just speak. The assistant asks one short question at a time, names both where two people or Metrics fit, repeats an email address letter by letter, and changes nothing before your clear yes: "maybe", "hm" or silence is no. Recording values and creating Metrics work this way today. A new Workspace, an invitation and sending figures by talking are not switched on yet: do those in Ziffr.

Pick one of these **Starters** in the assistant (in Claude.ai under "+"; in Claude Code as `/ziffr:weekly_review` or `/mcp__ziffr__weekly_review 2026-03`):

| Starter | Name | Needs beyond reading |
| --- | --- | --- |
| What can I do here? | `what_can_i_do` | |
| What do I have to do this week? | `my_week` | |
| Weekly review | `weekly_review` | |
| How did we do? | `how_did_we_do` | |
| Why did it change? | `why_did_it_change` | |
| Will we make it? | `will_we_make_it` | |
| How is the close going? | `how_is_the_close_going` | |
| Answer my open questions | `answer_my_open_questions` | Answer questions and tasks |
| Get me ready for the meeting | `meeting_prep` | Build dashboards, Send decks |
| Tidy my Metrics | `tidy_my_metrics` | Create metrics, Change metrics |
| Record values | `record_values` | Submit values |
| Build a dashboard | `build_dashboard` | Build dashboards |
| Explain a Metric | `explain_metric` | |
| Start tracking | `start_tracking` | Create metrics; Change metrics to name submitters |
| Set targets | `set_targets` | Change metrics |
| Share these numbers with... | `share_numbers` | none (a Share Proposal) |
| Move my definitions to another Ziffr | `move_definitions` | Create metrics, Change metrics (on the live one) |
| Set things up by talking | `by_voice` | What you ask for, such as Create metrics and Submit values |
| Alert me | `alert_me` | Manage alerts, Read metrics |

Starters only plan and wait for your yes before changing anything, except **Record values**. You can also just ask, and the assistant fetches a Starter itself. In Claude Code each word after a command is one answer, so for longer input start without it.

### What your assistants did

Where an assistant may act after your yes, **Connected assistants** lists what it did in the last 30 days.

With its permission, an assistant can also send figures after your yes (up to 10 Metrics, to someone in the Workspace who may see them, or for Metrics you own to an outside address by email, with a link that stops further mails), and send a Deck Mail to an address you have not approved. Neither approves an address. An invitation by an assistant can hold figures and a Task until the person joins; **Undo** or **This was not me** drops them.

| Button or case | What happens |
| --- | --- |
| **Stop** | Something going to an outside address waits 5 minutes; **Stop** keeps it from leaving |
| **Undo** | Takes back what can still be taken back for 24 hours, such as an invitation nobody has accepted. A message already sent cannot be taken back; Ziffr says what stays, and the list says when a stop came too late |
| **This was not me** | Stops and undoes what that assistant did and takes away its permission to act after a yes |
| A Workspace it created | It stays. The assistant loses its access to it, and Ziffr says where you delete it |
| Someone already joined | They stay in. Ziffr says who, with a link to **Members and Groups**, where you remove them |
| Could not leave within an hour of its time | It is not sent, and Ziffr tells you |
| **Not certain** | Something was broken off, so Ziffr cannot say whether it was done or taken back. Check in Ziffr; where **Undo** is offered, you can try it again |
| **Try again** | Something stopped or undone left a part waiting that could not be removed yet. Ziffr also tries this itself |
| You asked to stop, and it left anyway | Where it could not be taken back, Ziffr emails you |
| A Task waiting for someone to join | If it cannot be sent, or they cannot be told about it, Ziffr emails you |

#### What you can ask

For example "What was Revenue last month and why did Churn rate rise?", "Which Metrics are below target?", "Revenue should stay between 40,000 and 60,000 a month" or "Add a line of churn to my Customers dashboard". Say the period in your own words ("last week"); if it does not fit the Metric it asks.

A clear value ("I sold 3 coffees today") is recorded at once and read back; you can [undo it](11-adding-values.md#undoing-a-value). You may use a Metric's Other Name (with **Read metrics**). It asks first if the number, Metric or period is unclear, the value looks impossible, it has a Breakdown (no undo), the Metric is new, or before sharing or deleting. Several numbers are recorded together, each on its own rules, with your words as a note.

#### What the assistant may do, if you let it

| You tick | It can |
| --- | --- |
| Submit values | Record values (they may wait for Approval or be refused in a locked period) and take back its own latest one for 24 hours |
| Create metrics | Create Metrics you own (asking how values come in and who sends them); delete a Metric you own, with all values, after you confirm its name (no undo) |
| Change metrics | Targets, Target Series, Projections, the Unusual Value check (may apply to all Metrics of a Workflow, it says so first), Sources and up to 20 Submitters at a time on Metrics you own or edit; added people are asked at once, at most once a day per Metric and five times in all |
| Read dashboards, Build dashboards | Read and build dashboards and Snapshots |
| Read your questions and tasks, Answer questions and tasks for you | List, reply, close what you asked, mark Tasks done; confirm your Self-check with Submit values |
| Build workflows | Make, change and delete your own Workflows (not who approves or is told) |
| Manage alerts | Manage your Alerts |
| Change Workspace settings | Change the Workspace's name, time zone, numbers and look for everyone (other settings only in Ziffr); the assistant is told to ask you first; only Owners and Admins can tick it, and it is never ticked for you |
| Propose sharing a dashboard or Metrics of yours | Prepare a share of a dashboard or up to 10 Metrics, which you confirm on the Schedule (needs Read dashboards) |
| Prepare Promotions | Compare two Workspaces you own in the same Organisation and give you the page to apply it; never applies or undoes one (needs Read metrics, dashboards and decks in both) |

**After your yes** (not offered yet). The assistant reads back what it is about to do, in Ziffr's words, and does it only after your yes. That works only when you ticked the permission for the connection and an Owner or Admin switched on **Assistants act after a yes** for the Workspace. Say yes only after you heard the names, the addresses and the numbers. Ziffr cannot hear you, so it emails you about everything that was done, and [lists it](#what-your-assistants-did).

| You tick | It can, after your yes |
| --- | --- |
| Create Workspaces | Set up a new Workspace with you as its Owner |
| Invite people | Invite one Guest or Member, with up to 10 Metrics or dashboards of yours |
| Share after my yes | Give a Share; together with the permission for new addresses, send a View Link |
| Send figures after my yes | Send the latest figures of up to 10 Metrics to someone who may see them |
| Send to new addresses after my yes | Send figures, a Deck or a View Link to an address you have not approved, after waiting 5 minutes |

#### What the assistant cannot do

It cannot approve values, manage Feeds, run Workflows now, name Approvers or who is told, rename or merge Tags, manage Groups, remove people or read usage figures. It cannot share, invite people or make View Links, except after your yes with the permissions above, once they are offered. It does not delete dashboards or change a Metric's name, description, period or Workflow. Some of these a program's Access Key can be given, an assistant never. It sees only what you see, a Guest cannot connect one (becoming a Guest disconnects yours), and all it does is in the Access Log. It can misread a number, so ask it to show the values.

## Access Keys

A key lets a program work as you in this Workspace.

1. Open [Access Keys](app:/settings/keys). Type a **Name**, such as "Shop export".
2. Under **What it may do**, tick only what the program needs (**Read metrics** is ticked at first), and set **Until**. **Select all** ticks or clears every box, and the box beside a heading does the same for that group.
3. Choose **Create key**. Copy the key then.

The list shows each key, its end date and last use. Use the button beside it to revoke it; it stops at once. A Nordwind Workspace and the demo have no keys. See [Access Keys](27-connections-and-data.md#access-keys).

## Your Webhooks

A Webhook sends a signed message to your own tool, such as an n8n flow, when something happens. It hears only what you may see, and acts as you.

Owners, Admins and Members only. It needs an Owner or Admin to switch on **People may add their own Webhooks** (Connections, Going out, Webhooks); otherwise the page says **Your Workspace does not allow personal Webhooks; ask an Owner or Admin.**

**Ready-made workflows for your n8n**, below your Webhooks, holds the task files for Todoist, Asana, Google Tasks, Microsoft To Do and Microsoft Planner, with their guides. They work with your own Webhook for the tasks given to you. You can also add a Webhook from [Connections → Going out → Webhooks](app:/connectors/going-out/webhooks) by choosing **Only me**.

1. Open [Webhooks](app:/settings/your-webhooks). Fill in **New Webhook** and **Address (https)**.
2. Tick **Events it gets**. They are folded by subject (**Asking**, **Values**, **Checking**, **Closing**, **Tasks and Questions**, **Alerts**); the box beside a subject chooses or clears all of it. Tasks and Questions are those given to you or asked by you. For the others pick the **Metrics it hears about** (up to 50); for your Alerts, choose this Webhook on the Alert.
3. Choose **Add Webhook**. Copy the secret now; it is shown once, above your Webhooks. Choose **I have copied it**. If Ziffr cannot use the address, it says **Not done** and why, and adds nothing.

The [Automation Templates](../automations/README.md) ask for the **Webhook id**. On the Webhook: **Copy** beside **Webhook id**; **Change** (then **Save**); **Send test event** (once a minute; pick a plain test or a made-up sample of one of its events); **Replace secret** (confirm with **Replace secret**; copy the new one, shown once above your Webhooks; the old one still signs for 24 hours); **Switch off** and **Switch on**; and the bin, which asks "Delete the Webhook …?" before **Delete**.

- A message carries the text of a task or question, the value and Target, earlier periods and the latest comment, as far as you may see them.
- Three per person, up to 1,000 messages a day (a trial has fewer, and only public addresses), https only. The log keeps 14 days.
- Messages travel over TLS, but the text is not end-to-end encrypted: the receiver keeps what it gets.
- A failing Webhook is switched off by itself. Owners and Admins see that you have one, where it points (masked) and when it sent, never the content, and can remove it.
- If you lose sight of Metrics it sends values for, the page offers **Remove the N Metrics you can no longer see**.

See [Personal Webhooks](27-connections-and-data.md#personal-webhooks).

## The demo

**Demo Mode** is a visit to a made-up online shop with made-up people. Every visitor shares it and nothing reaches a real Workspace. It is mostly read-only.

### Opening the demo

1. On the sign-in page choose **Or try the demo first**. If you are signed in, press ⌘K (Ctrl+K), type "demo" and choose **Open the demo**. Ziffr asks **Open the demo?**; choose **Open the demo**, or **Stay in my workspace** to go back.
2. You see Northwind Goods, marked **Shared demo**, as Sara Lindqvist. The menu at the foot of the sidebar shows her name and "Viewing as founder & owner". Open it and pick someone under **View the demo as** to see and act as that person, for example Ben Okafor. On a phone the list **Viewing as** is in the bar at the top and names each person's role.
3. Choose **Leave the demo** in the same menu (on a phone, under **More**; also on your profile). You are back in your own Ziffr.

The demo has nine people: Sara (Owner), Ben (Admin), Greta (a Guest) and six Members. Greta sees only what is shared with her, such as the dashboard Monthly overview and the numbers on it.

### Demo controls

The Outbox, Workflows and Replies pages have a dashed box marked **Demo controls**. Its buttons stand in for what happens by itself in a real Workspace: **Ask for missing values now** and **Send due reminders now** (Outbox), **Pretend today is** with **Run workflows** (Workflows), and sending a message as anyone (Replies). In a read-only demo, anything that would be saved is refused.

### Nothing is saved

In a read-only demo you can open the pages and try the forms. Where something would be saved, Ziffr says **The demo can't be changed.** or shows **Nothing was saved** (with **Back**). Some fields are greyed out, such as names on the profile and the boxes on Emails. Where trials are offered, the message adds "Try it with a trial of your own". The demo sends no email and has no Access Keys, connected assistants, Feeds or Audit Log. A demo that visitors may change says so above every page; see [Getting started](02-getting-started.md#when-the-demo-lets-you-change-things).

### The guided tour

A **Guided tour** card on Home shows the next step, with **Open**, **Done, next step** and **All steps** (**Hide the steps** closes the list, and the circle beside a step marks it done or not done). The six steps are Look at a dashboard, See what others see, Analyze (pick **Cost**, then **What affects it?**, and keep the answer), Open a deck, Capture a value and Define a metric. The card goes when all are done. Your browser remembers where you are.

## The sidebar

From the top: the wordmark (home), the Workspace switcher (your **Nordwind Demo** Nordwind Workspace last, **New workspace**; a Workspace with a [Stage](25-workspace-settings.md#stage) has it as a small mark beside its name, here and at the top of each page), **Search**, **Home**, **Dashboards** (opens your main one, pins below), **Metrics**, **Schedule** (with the number waiting for you), **Decks**, **Analyze**, and one **Workspace** row with **Members and Groups**, **Workflows**, **Connections** and **Settings**. At the foot are **Starter Kits** (Owners and Admins, and Members with My Starter Kits), **Help** and your own menu: **Your settings**, **Plan and billing** (Owners and Admins), **Send feedback** (ziffr.net), **Installation settings** (Installation Admins) and **Sign out**. Guests have only **Dashboards** and **Decks**, plus **Schedule** while something waits for them; links they were sent still open.

Ctrl+B or **Collapse the sidebar** shrinks it to icons. On a phone a bar at the bottom has **Home**, **Dashboards**, **Metrics**, **Schedule** and **More**; Search is the magnifier at the top. **More** holds your pins, **Work**, **This Workspace** (switch Workspace, **Workspace settings**, **Help**) and **You**. Where the Ziffr shows phones only the pages that work there, the others are left out. See [Put Ziffr on your phone](02-getting-started.md#put-ziffr-on-your-phone-or-desktop).

On a managed server, the menu of an Owner or Admin also has **Server** (on a phone, under **More**): see [The Server section](29-installation-settings.md#the-server-section).

## Announcements

Whoever runs your Ziffr, or an Owner or Admin of the Workspace, can put a short line above every page, for example about maintenance on Friday evening. A warning starts with "Warning:"; a link opens in a new tab. The cross dismisses it until you sign in again or the words change; a line for running maintenance has no cross. More than three show as "+2 more announcements"; on a phone a line is cut to one. The operator's lines come first, and Guests do not see the Workspace's lines. A line marked public is also on the sign-in page. See [Announcements](25-workspace-settings.md#announcements).

## Imprint, Privacy notice and Terms

Hosted Ziffr links to its **Imprint**, **Privacy notice** and **Terms** at the foot of pages, with **Source code** and the release number.

## Help beside the page

1. Choose **Help for this screen** (the question mark at the top).
2. Read **About this screen**, or use **Search the user guide**. **Read this section** opens a part, **All chapters** lists all, **Back** returns.

**Wider** and **Narrower** size the panel; **Open full page** and **Open the full guide** leave it; Esc or **Close** closes it. Members also find the Setup Guide there, and an Owner **Continue setting up**.

## Search

Press ⌘K (Ctrl+K) or choose **Search**. Type and use the arrow keys, then Enter.

- Metrics, Dashboards, Decks, Workflows, Tags, people, Groups and pages, by name or plain words ("quiet hours" offers Your channels).
- A Metric and a period, such as "churn march 2026", "revenue Q3" or "Besuche KW 46", opens that Period Record, marked **Value**. Periods follow your Answer Languages and Fiscal Year and must be one of the Metric's own.
- A word like "finance" also offers **Tag: finance (10 Metrics)**. Other names match; same names are told apart.
- Archived Metrics are marked **Archived** and listed last. You find only what you may see; a Guest finds only themselves and their Groups under people.
- **Record a value for** a Metric you submit, and **Switch Workspace to**.
- **Commands** such as **New metric**, **New dashboard**, **Paste values**, **Invite someone** and **Open the demo**.
- With nothing typed you see your last five items, kept in this browser only. What you type is not kept. Your assistant can search the same way.

## On a phone

Buttons are at least 44 pixels high, and the screens work down to 320 pixels wide.

## Send feedback

On ziffr.net, the menu with your name has **Send feedback**.

1. Choose **A problem**, **An idea** or **A question**, write up to 2000 characters and press **Send feedback**.
2. See **My feedback**: **waiting for review**, **open**, **answered** or **closed**.

Your words become public on GitHub, without your name or Workspace data, plus only the page's plain path and the app version. Write nothing private. An answer from the **Ziffr team** reaches you by your way for Tasks and Questions, at most once an hour; its links are shown as plain text, so check where one leads before opening it. You can reply while it is open or answered; replies are public too. A few a day are allowed. A Ziffr you run yourself has no such button.

## The question about Ziffr

Where it is turned on, a card may ask whether you like Ziffr. **Yes** offers a link to the repository on GitHub; **Not yet** asks what is missing and sends it without your name; **Not now** brings it back after 30 and once more after 60 days; **Don't ask again** ends it. It never shows on a form, in the demo or on a View Link.

## Related

- [Getting started](02-getting-started.md)
- [Connecting Ziffr](06-connecting.md)
- [Actions and the Schedule](14-actions.md)
- [Workspace settings](25-workspace-settings.md)
- [Connections and data](27-connections-and-data.md)

## Developer tools

On [Your settings](app:/settings/profile), open **Tools for developers** and tick **Developer tools** to add **Developer** to your menu, above your name (on a phone, under **More**). It opens on **Connect your assistant**: connect Claude or another assistant, say what you want in your own words, and check the result. It can create Metrics and their schedules, record values, build dashboards and set Alerts, within what you allow; it cannot delete a Metric or approve a value. The other tabs hold the Playground, your Starter Kit drafts (only where drafts are switched on) and a check for Starter Kit files with the way to try one in a new Workspace. It is off unless you tick it, only you see the change, and it changes nobody's rights. Guests do not have it. See the [Developer guide](https://docs.ziffr.net/packs-and-themes/test-your-pack/).
