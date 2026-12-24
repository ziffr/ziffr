<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/settings/workspace/**, apps/web/src/app/settings/plan/**, apps/web/src/app/settings/keys/**, apps/web/src/app/settings/feeds/**, apps/web/src/app/settings/webhooks/**, apps/web/src/app/settings/size/**, apps/web/src/app/organisation/plan/**, apps/web/src/app/organisation/billing/**, apps/web/src/app/organisation/people/**, apps/web/src/app/organisation/log/**, apps/web/src/app/organisation/requests/**, apps/web/src/app/settings/organisation-requests/**, apps/web/src/app/paused/**, apps/web/src/app/settings/usage/**, apps/web/src/app/settings/tags/**, apps/web/src/app/settings/export/**, apps/web/src/app/settings/promotions/**, apps/web/src/app/settings/page.tsx, apps/web/src/components/app-shell.tsx, apps/web/src/app/team/**, apps/web/src/app/content/**, apps/web/src/app/connectors/**, apps/web/src/app/try/**, apps/web/src/app/sources/**, apps/web/src/app/audit/**, apps/web/src/app/welcome/**, apps/web/src/app/invite/**, apps/web/src/components/settings-nav.tsx, apps/web/src/lib/settings-links.ts, apps/web/src/app/inbox/** -->
<!-- covers: packages/core/src/workspace-*.ts, packages/core/src/tokens.ts, packages/core/src/invitations.ts, packages/core/src/feeds.ts; terms: Workspace, Access Key, Feed, Connection -->
# Workspace settings

A **Workspace** is the home for everything you track together: your Metrics and their values, the dashboards and widgets that show them, your decks, and the people involved. Only people you invite get in. This chapter goes through its pages one by one: how a Workspace starts, how people join it, and every page behind the **Workspace** row of the sidebar.

Everyone in the Workspace opens these pages, but what each person may change depends on their **Workspace Role**:

| Role | On these pages |
| --- | --- |
| **Owner** | Changes everything, including who else is an Owner and Domain Joining |
| **Admin** | Changes almost everything, but cannot make or remove Owners, change an Owner's role, or switch Domain Joining |
| **Member** | Reads most pages, sets their own Away dates and Delivery Preferences, and makes their own Access Keys |
| **Guest** | The same as a Member, but creates nothing: no Access Keys and no connected assistants. Becoming a Guest revokes the ones they had. Their menu is shorter: Dashboards, Decks and, while something waits for them, Schedule (see [the sidebar](17-your-settings.md#the-sidebar)) |

A Workspace can have several Owners, and it always keeps at least one.

## The Workspace menu

Choose **Workspace** in the sidebar to open its pages. They are:

| Page | Who sees it in the menu | Covered |
| --- | --- | --- |
| **General** | Everyone | Below |
| **Members and Groups** | Everyone but Guests | Below |
| **Connections** | Everyone | Below |
| **Workflows** | Everyone but Guests | In [Workflows](11-workflows.md) |
| **Starter Kits** | Members without My Starter Kits, and the demo; for everyone else it is a row of the sidebar | In [Starter Kits](19-starter-kits.md) |
| **App Content** | Everyone but Guests | In [Decks and Themes](14-decks-and-themes.md#the-app-content-page) |
| **Library** | Everyone but Guests | Below |
| **Tags** | Everyone but Guests | In [Metrics](10-metrics.md) |
| **Changes** | Everyone | [Actions and Changes](15-actions.md#the-changes-page) |
| **Usage** | Owners and Admins | Below |
| **Audit log** | Owners and Admins | Below |
| **Workspace Export** | The Owner | Below |

**Feeds**, **Webhooks**, **Release Lists** and the Workspace's **Access Keys** are under [Connections](#connections). **New Feed** on the Feeds page is one form with one **Create Feed** button: name, what sends the numbers, the Metrics with their figures, how often it runs and a key, see [Making a Feed in one go](04-connecting.md#feeds-numbers-from-other-systems). Your own Access Keys are under **Your settings**. Each Feed has a field, **How often it runs** (every hour, every day, every few days or on chosen weekdays, at a time and in a time zone; once a day at 06:00 until you change it), and a checkbox, **Feed wins over other channels**, on by default: see [When a person and a Feed disagree](04-connecting.md#feeds-numbers-from-other-systems).

On a phone these pages are listed under **More** in the bar at the bottom, and the Ziffr wordmark at the top leads home.

A Guest sees only what is shared with them, and never who else is in the Workspace: other people's names, emails and Slack handles do not appear anywhere. Whoever owns, edits, approves or comments on what is shared with them reads as "Someone", **Who can see this** shows them only their own line ("Viewer", or "Viewer through" a Group they are in), and search finds only themselves. A Version history of a Theme is not open to them. Their **Connections** page shows only their own linking panels (or "No chat app is set up for you here" when none is set up for them) and only the **Channels** and **Going out** tabs, their **Workflows** are those of the Metrics shared with them (the page still opens from a link), and **Changes** lists changes to what they may see.

The settings area has a side list in three groups, showing only the pages your role can use: **Workspace** (**General** and, for the Owner, **Workspace Export**), **Design and content** (**App Content**, **Library**, **Tags**, and **Starter Kits** for those who have no **Starter Kits** row in the sidebar) and **Records** (**Changes**, and **Usage** and **Audit log** for Owners and Admins). The default **Retention** is a section of **General**, for Owners and Admins. **App Content** leads to the **Content** tab of the [Appearance page](17-your-settings.md#appearance), which takes the whole width and has no side list; **Back** and the trail above it lead to the other settings. On a phone the side list becomes one **Section** menu at the top that always names the page you are on, and each checkbox on these pages has its own line; the bar at the top keeps the ? button next to the Ziffr wordmark. Each of these pages is a narrow column of cards (Limits and Announcements too), one for each matter, with its title, a line saying what it changes and, for a matter you can change, its own **Save** at the foot of the card; where you may only look, the card shows the setting as plain text without **Save**. Deleting or revoking something on these pages, such as a Webhook or a Feed, asks once in a small window before it happens. Your own pages (**My schedule**, **Profile**, **Appearance**, **Deliveries**, **Alerts** and **Connected assistants**, see [Signing in and your own settings](17-your-settings.md)) open from your menu at the bottom of the sidebar (on a phone, in **More**).

### In the sidebar

In the sidebar (see [Signing in and your own settings](17-your-settings.md#the-sidebar)) the **Workspace** row opens **Members and Groups**, **Content** (**My content** for a Member, see [Content](#content)), **Workflows**, **Connections** (with the tabs **Channels**, **Coming in** and **Going out**), **Starter Kits** (for those who have it, see [Starter Kits](#starter-kits)) and **Settings**. Guests have no Workspace row. **Settings** is one page with its own list (see above), shown beside whichever of its pages is open. Your own pages are not in that list: they are in your own menu at the bottom of the sidebar, and **My schedule** is the **Schedule** row. The count of what is waiting for you sits on **Schedule**. The **?** button at the right of the bar above every page (**Help for this screen**) opens the part of this guide that describes the screen you are on, with a search over every chapter, beside the page, and **Help** at the bottom of the sidebar opens the same panel at the list of chapters (on a phone the top bar holds a small button with your Workspace's name in place of the **?**, which switches Workspace, and Help is in **More**); guide pages are read in the panel, which can be made wider, and only **Open full page** leaves the screen (see [Help beside the page](17-your-settings.md#help-beside-the-page)). On hosted Ziffr (ziffr.net) your own menu also has **Send feedback**, which opens a form beside the page; see [Send feedback](17-your-settings.md#send-feedback). In the central version (ziffr.net), the link in a notice that the Ziffr team answered your feedback opens **My feedback** in a Slide-over beside the page you land on.

## Starting a Workspace

A public demo (a Ziffr that is only a demo) has no sign-in, takes no new Workspaces and has no invitations: **Start a workspace** and invitation pages are never shown there, and a leftover sign-in in your browser is ignored and removed.

After you sign in for the first time and belong to no Workspace yet, Ziffr opens [First Steps](07-getting-started.md#first-steps), whose first step makes your Workspace.

- On **Set up your Workspace**, type the **Name**, such as your name, your team or your company, and choose **Create Workspace**. You become its Owner. A message says why when the Workspace could not be made.
- If a colleague already uses Ziffr, it is better to ask them to invite you, so you join their Workspace instead of starting a second one.
- Then First Steps goes on to your first numbers. You can leave it with **Finish later** and come back, see [Leaving and coming back](07-getting-started.md#leaving-and-coming-back).

In your own Practice Workspace the **Inbox** page ends with a **Show me** row: **Give me a Task**, **Ask me a Question**, **Send me a value to approve**, **Tell me someone submitted** and **Fire an Alert**. A made-up person does it, and it arrives in your Inbox; asking a made-up person something yourself gets a ready-made answer after a moment. The same five buttons are in the **Practice Workspace** section of **Your settings**.

You can start another Workspace at any time from the Workspace switcher at the top of the sidebar, with **New workspace**, which opens First Steps again. While your Practice Workspace is still being made, the switcher lists it as "Being set up, a few moments"; choosing another Workspace shows "Opening <name>…" while it opens. Everything in one Workspace stays in it; nothing is shared between Workspaces. On ziffr.net, before you name it, the page says which Organisation the new Workspace joins: a line ("This starts a new Organisation for you." or "In <name>."), or, if you administer more than one Organisation, **Which Organisation?** with each name (the oldest is chosen for you). Only Organisations where you may add a Workspace and that have room are listed; one that holds only your Practice Workspace is left out when you have another, and when just one is left the question is not asked and the line "In <name>." tells you. A Workspace never moves to another Organisation later. If your plan already holds all the Workspaces it allows, the page says so and links to your plan instead of asking for a name. When you belong to more than one Organisation that holds a real Workspace, the switcher shows each Organisation's name above its Workspaces; your Practice Workspace (**Nordwind Demo**) is listed last without a name above it, and the personal Organisation it sits in is never shown for its sake alone.

### From a Workspace Export

On a phone these pages say that the import is easier on a larger screen, as the file is usually on a computer; see [Screens made for a larger screen](07-getting-started.md#screens-made-for-a-larger-screen).

On a Ziffr that you or your company run (not on hosted Ziffr, where a new Workspace is a trial), **Set up your Workspace** in First Steps also has the link **Coming from another Ziffr? Start from a Workspace Export**. Owners find the same page under Settings, Workspace, **Import a Workspace**, next to **Workspace Export**. Choose the file the Owner of the other Workspace downloaded and select **Continue**. The page then lists everything the file holds by name, and nothing is written yet: **Dashboards**, **Decks**, **Workflows**, **Metrics** (grouped by Tag, each with its number of values and its newest period, or **No data yet**), **Themes** and **People (held as invitations)**. It chooses like the export does: every item has a box, all ticked to start; each list folds and still says how many are chosen; **Select all**, **Select none** and the search box work as there; and a ticked dashboard, deck or Workflow brings the Metrics it shows, marked **needed by** its name. Untick what you do not want and select **Check your choice**. What cannot stand without something you unticked goes with it and the report says why: a dashboard, deck or Workflow that shows an unticked Metric, a Total with a part left out, or a computed Metric whose formula uses one. An unticked Theme only takes the Theme off the decks that used it, and an unticked person is not invited, nor named as an owner or in a Share. A very long part of the file (more than 5,000 of one kind) is not listed and comes in whole. A narrowed import cannot be continued once it has stopped; start it again from the file. The report then shows what the new Workspace would make, and nothing is written yet: how many of each kind, the sum of all values, the Contacts with their email addresses (chat links never travel), and what is left out and why. Tick **I have read this and want to import it** and select **Import this file**; a file of version 4 starts nothing without that. The import sends no mail, asks no Prompts, delivers no Alerts and fires no Webhooks, and your Plan's limits apply whatever the file says. Value Notes arrive under your name with the writer's name quoted, Locks are set, your own Alerts arrive paused, and Contacts arrive with a name and an address only. Approvals, Threads, Snapshots, Retentions and Stand-ins are left out for now. After the import the page compares the values per Metric with the report, and a difference deletes what was made. The file becomes a **new** Workspace and you are its Owner; nothing is merged into a Workspace you already have.

Ziffr first checks the whole file and writes nothing. If anything is wrong, such as a line that is not allowed, a number that is too large, a name the file never listed, a time zone this Ziffr does not know, or more Metrics than this Ziffr's Workspace Limit allows, the page says which line and why, and no Workspace is made. Only when the file is sound does it create the Workspace and fill it, with a progress bar that you can leave and come back to. If the import stops half-way, for any reason, the half-made Workspace is deleted together with its key. You can only run one import at a time.

The new Workspace has its own key: everything private in it is sealed again under that key, whatever it was sealed with before. What arrives: the Workspace's name, time zone and year start, Groups, Themes, Metrics with their Tags, Target Ranges, Target Series and Projections, [Totals](10-metrics.md#adding-up-metrics-a-total) with what they add up (closed, also where one was open), every value with its Breakdown and the day it was recorded, dashboards, drawn decks, Workflows and Shares. Values come in as imports, so they count as history. Things to know:

- **You own every Metric.** The people who owned them get them when they join.
- **People are not invited yet.** They are on the **Members and Groups** page as invitations that are on hold, with the name, address and role the file gave. Nothing is sent. Change a person's role with the list beside their name if the old one no longer fits, then choose **Invite everyone** when you are ready, within this Ziffr's sending limits; each person's Groups, Shares, the Metrics they owned and the Metrics they send values for are applied when they join. You are not invited yourself: if your own address is in the file, you are the person it names.
- **Workflows** ask the Owner to approve until people join, since the file holds how many Approvers there are, never who.
- **Decks** are laid out when you first open each one, from today's values, as a deck made from a Deck Template. A Deck Template for each also appears in the Workspace.
- **Computed Metrics** (Derived Metrics) arrive with their formulas but no values: Ziffr computes them again.
- **Forecasts** (see [Forecasts](10-metrics.md#forecasts-values-for-periods-still-to-come)) arrive as forecasts. Any other value of a period that has not begun is left out and counted.
- **Who sent a value** stays as a name and shows in the history as "Ana (imported)".

An Installation can lower or raise the size the import accepts with `ZIFFR_IMPORT_MAX_FILE_MB` (200 by default, the size of the file) and `ZIFFR_IMPORT_MAX_TEXT_MB` (1,024 by default, the size once unpacked).

### Moving a customer

Moving a customer means taking a whole Workspace, or an Organisation of several, from one Ziffr to another, for example from a Ziffr you run to hosted Ziffr or the other way. A file comes out of the old Ziffr and is imported into the new one. Nothing is switched off by the move, so choose a quiet moment and keep the old Ziffr until you have checked the new one.

**What you can move.** Everything a [Workspace Export](#workspace-export) holds, as [From a Workspace Export](#from-a-workspace-export) lists it, and with version 4 also notes on a period, Locks, Alerts (paused), Contacts, Stand-ins and the days a Workflow asks. An Organisation Export is one file for each Workspace and a list; its import makes the Organisation, all its Workspaces and the Offers between them, or nothing at all.

**What stays behind.** Sign-ins and passwords, Access Keys, Feed Keys, Webhooks and the connections to Slack, Teams, Telegram or WhatsApp, the Workspace's key, the Model Key of Ask Ziffr, the Outbox and the Audit Log, and the chat links of Contacts. Someone connects those again. What a particular file leaves out, and why, is in the report the page shows before you import.

**The file is not encrypted.** Anyone who holds it can read every value. Keep it as private as the Workspace, send it only to someone who is to have it, and delete it once the import is done. It is not a backup either: Ziffr keeps no copy.

**What to check afterwards.** Open the new Workspace and compare the counts in the report with what you see on the Metrics, Team and dashboards pages. Open a Metric that matters to you and compare a few values and its history. Then: set the people's roles and choose **Invite everyone**; look at the paused Alerts and switch on the ones you want; connect Slack, Teams, Telegram, email and Webhooks again; give each Feed a new key; open each deck once. The import itself sends nothing, so nobody has had a message from the new Ziffr yet. Switch off the old Workspace only after this.

**How long it takes.** A small Workspace is ready in a minute. One with millions of values takes longer; the page shows how many lines it has read, and you can leave and come back.

**"The import stopped".** This is not a fault in the file: the server was restarted or the job ran out of time. What was written is kept, with a checkpoint that says where it stopped. The same file, given again, continues from there and ends as an uninterrupted import would, with no value twice. This works for **6 hours**; after that the half-made Workspace is deleted with its key and you start again with the file. A different file is refused. Today the page shows that the import stopped and why, and the Installation's own tools continue it; there is no button for it yet. An import that failed because of the file or a limit says so, keeps nothing and is not continued.

**An Organisation import never stops half-way.** If anything fails, every Workspace and the Organisation it made are deleted again, and you start again.

### On a Ziffr that offers trials

Hosted Ziffr offers **Trial Workspaces** instead; a Ziffr that somebody else runs has none, and every Workspace made there is an ordinary one. What the page then says works in a trial, email first, follows what this Ziffr is set up with, also on its [Installation settings](18-installation-settings.md) page. The sign-in page then says, in one line under its heading, that a new address gets an account from the same link; the demo, where it is offered, is a **Try the demo** button under the form. On a wide screen a panel with example screens of Ziffr, all with made-up figures, sits beside the form; on a phone the form comes first and the panel follows below. **User guide**, **Imprint**, **Privacy notice** and **Terms** are at the foot of the form. Where the Ziffr has set it up, a short check against bots by Cloudflare sits above **Send me a sign-in link**; the button works once it has passed. After signing in, First Steps makes one Trial Workspace for you alone. It starts empty, and First Steps leads you to your first metric, or to a ready-made set; nothing in it is made up, so the first value is yours. Add the Metrics you really track as in any Workspace; once you have recorded a value of your own, you can invite colleagues by email (see below), nothing is sent to a Contact for real, and, where this Ziffr deletes trials, the trial is deleted after the number of days the page names (where it keeps them, it stays as an ordinary Workspace).

A new trial starts with [First Steps](07-getting-started.md#first-steps), the same as every new Workspace. What is different in a trial: invitations, and choosing a colleague to send the values, stay closed until your first value has arrived, and the line above the page, the trial's own, has **Try it** and **Download your values** (for the person with the [Upgrade box](07-getting-started.md#the-upgrade-box), on a wide screen these are on the [Plan](#plan) page instead). **Try it**, under its **Feeds** card, offers the trial's Owner **A key for n8n** once the trial has [the example](#the-example-in-a-trial): a page that makes a Feed for Cups of coffee, named "n8n (from the Trial guide)", and a Feed Key that works until the trial ends. It shows the key once with **Copy**, the settings of n8n's HTTP Request node, the same call for a terminal and a ready n8n workflow filled in with this Ziffr's address, Cups of coffee and the key: **Download the n8n workflow** or **Copy it**, then in n8n open a new workflow, paste it (Ctrl/Cmd+V) or import the file, and press Execute workflow; a number from 1 to 5 arrives in Ziffr. The key sits in the workflow's request so it works at once; for real use it belongs in an n8n credential (Header Auth). Pressing it again makes no second Feed: it says a key already works, and **Replace the key** stops the old one and shows a new one. The address for connecting Claude is on **Connected assistants**, and Webhooks are on **Webhooks**, both within the trial's limits.

#### Three Workspaces in a trial

One trial may hold **three Workspaces**. As the Owner of a running trial, choose **New workspace** in the Workspace switcher to make a second or third one, for example for a Starter Kit you want to look at on its own. All of them end on the same day as your first: a new one gives no extra time. Each has its own Trial limits and reaches only what a trial reaches. The page says so before you name it, or says why you cannot make one: your trial already holds three, you belong to a Workspace without owning a running trial (you were invited, or you are a Member of a full Workspace), your trial has ended, or this Ziffr takes no more trials just now. Deleting one frees its place, and the end day stays. What it had sent (invitation emails and messages of the last 24 hours, and that day's Webhook sends) still counts for the other Workspaces of the trial and for a new one, until that time has passed. When you own more than one, ending one deletes only that Workspace; you stay signed in, and your account goes with your last one.

#### The example in a trial

The example is the Test Metric **Cups of coffee** (a whole number of cups, asked of you once a day, answered by hand, without history), a Workflow named **Ask me each day** and a small dashboard, **Your coffee**. Ziffr makes it only when you, the trial's Owner, choose **Try the example** on [Where would you like to start?](07-getting-started.md#where-would-you-like-to-start). It is made once. Making it sends nothing; the first request comes when you press **Ask me now**, or from the Workflow from the next day on.

The dashboard says above it that it is an example. Its owner, who also owns the Metric, can press **Remove** there, and Ziffr asks first:

- **With no value recorded**, the dashboard, the Metric and its daily request go: the Workflow too, if no other Metric uses it. This cannot be undone.
- **With a value recorded**, only the dashboard goes. The Metric and its values stay and Ziffr keeps asking for it; to delete them, open the Metric and choose **Delete** in its **⋯** menu.
- A Metric that something else shows (another dashboard, a deck, a saved widget or a View Link) is kept, and Ziffr says why. A dashboard with Snapshots or with a View Link that still works is not removed.

A key you made for n8n stays on the Feeds page after the Metric is gone, and has no Metric to send to. Trials made before this change have the example already: as long as it is untouched, Home asks where to start.

**Colleagues in a trial.** The Team page invites by email as in any Workspace, with three differences. Invitations open only after you, the Owner, have recorded a value of your own (a value that came in through a Feed or an Import does not count): before that, the fields under **Invite** are greyed out, and they open by themselves once your value is in (see [Invitations that are not open yet](#invitations-that-are-not-open-yet)). A trial holds at most 5 people (Members, Admins and Guests, you and the invitations that are still open included; hosted Ziffr may set another number); with every place taken the fields are greyed out and say so, and revoking an open invitation or removing a person makes room. A trial sends at most 10 invitation emails a day, resends included, and all trials together send a limited number too; an invitation the day's number could not email stays on the Team page as a link you send yourself, and says why. An address has one open invitation at a time. There are no invite links and no Domain Joining in a trial, and the invitation works for its address only. The email says it is a trial, who invited the person, the day it ends and what follows (it becomes a subscription or is closed and its data deleted; where this Ziffr keeps trials, the Workspace stays), and it ends with a **Do not invite me again** link: whoever uses it gets no more invitation emails from any Workspace on this Ziffr. An invitation that could not be emailed, for this or any other reason the day's limits give, stays on the Team page as a link you can send yourself.

**Who a trial reaches.** Once someone has accepted their invitation (signing in proves their address), every Connection reaches them as in any Workspace: Prompts, reminders, tasks and Alerts go by email, Slack or Telegram, whichever each person chose. Anything meant for an invitation that is still open, or for a **Contact**, stays in the Outbox with the reason, because nobody has proved those details. The trial sends at most 100 messages a day to everyone together (hosted Ziffr may set another number). **View Links** and **Webhooks** work in a trial within its limits (see the Trial limits on the Try it page): a View Link ends on the trial's last day at the latest, whatever date you pick, and gets the date you picked back if you subscribe.

**Your trial's limits.** The line above the page, and **Try it** below the cards, show Owners and Admins what the trial has used: "3 of 5 people, 4 of 10 invitation emails today, 12 of 25 Metrics", and, when one is reached, what it means and when more invitation emails can go. The person with the [Upgrade box](07-getting-started.md#the-upgrade-box) gets, on a wide screen, a line only when a limit is reached. Members and Guests see no counts: their line above the page says whose trial it is (a Guest is not told the name), the day it ends and what follows, in the words of the invitation.

**Try it** stays as the reference: one card per way values and messages travel (email, replies by email, Slack, Telegram, the web form, the API, AI assistants, Feeds, WhatsApp). Each says whether it is **Real**, **Simulated** or **Off** on this Ziffr and why, and, for the real ones, how to try it in a sentence with a link. A card is ticked once a value really arrived that way. Below the cards, **What a trial never does** lists what to not wait for.

**Slack and the `/workspace` command.** Slack added before the `/workspace` command existed needs to be added to Slack again once. The Slack panel on **Connections** says so, and an Owner or Admin sees a **Reconnect Slack** button there; everyone else is told who can do it. After that, people in several Workspaces can type `/workspace` in their direct message with Ziffr to see and change where their numbers go.

While the trial runs, a line above the page says how many days it has left, with **Try it** and **Download your values** (a CSV file of every Metric's values, written in the Workspace's Number Style without group marks and with a plain "-" before a negative value, so a spreadsheet reads it as a number; when the decimal mark is a comma, the fields are separated by ";" so a spreadsheet set to that style opens it right away). Ziffr reminds you three days before the end, one day before and as it ends. Each reminder names the two ways on and the day the trial is deleted: **subscribe** to a Plan (choose **Change plan** on the [Plan](#plan) page), and everything stays as it is, colleagues included, or take the **Workspace Export** (the link in the reminder, **Workspace Export** in the line above the page, and in the Workspace's settings) and run Ziffr yourself. Where a Ziffr keeps trials instead, none of this deletion happens: at its end the Workspace goes on as an ordinary one, everything kept, within that Ziffr's limits for an Organisation without a paid plan. Nobody is removed; only another Metric, person or Workspace waits. There the trial's Owner gets two emails, three days before the end and on the last day: they say that the Workspace stays and nothing is deleted, how many Workspaces, Metrics and people it holds from then on, and have a button to the Plan page, where you can **Change plan**. A Workspace of a paying Organisation gets neither. Without a paid plan you can there start only as many Workspaces, trials included, as that limit lets you keep; **New workspace** says when you have them. Should an ended trial find no room all the same, it is not deleted: nothing is sent or taken and its keys stop, and it opens again when there is room or with a paid plan. What was disconnected is connected again by you. Members whose only Workspace it is get a note the day before the end with the day it is deleted, and that their account goes with it. When it ends, Ziffr shows **This trial has ended** instead of the app: nothing is sent or taken any more and its keys stop working, but you can still download your values, and its Owner the [Workspace Export](#workspace-export). A week later (the days the page names) the trial is deleted with everything in it, and your account with it. Members and Guests of the trial see **This trial has ended** with the name of its Owner, who decides whether it goes on, and nothing to download or delete. Where a Ziffr deletes trials, **End my trial** on the Try it page, or **Delete it now** on the ended screen, deletes it at once after you confirm; where a Ziffr keeps trials, the Try it page has no **End my trial**, and the trial is kept.

**When your Organisation has a paid plan.** Its Trial Workspaces stop being trials: every one stays with everything in it, also one whose trial had already ended and had not been deleted yet, even if there are more than the plan allows (you cannot then add another until you are below the number). Keys and connections that stopped when a trial ended stay stopped: make them again. A Workspace you asked to delete stays on its way unless you cancel that, except where that would leave the plan without a Workspace: then the request ends, the Workspace stays and its Owners are emailed. The same happens when a plan that was going to end is taken up again. New Workspaces there are ordinary ones. If the plan is no longer paid, what exists stays ordinary.

**When you cancel a Plan.** Cancelling a Plan, or a payment that fails for good, ends a Workspace the same way a trial ends: it closes, **This Workspace is closed** replaces the app, nothing is sent or taken, keys and links stop, and the Owner can take the Workspace Export and the values. The Owner gets an email with the day it is deleted, the same number of days later as a trial's (a week). Members whose only Workspace it is are told the day it goes, and that their account goes with it; the others hear nothing. If the Plan is booked again before that day, Ziffr Cloud can open the Workspace again with all its data, and you are told. Keys and the Slack, Telegram and Calendar connections that stopped when it closed stay stopped: make the keys and connect them again. Questions and tasks that were open stay closed. Otherwise take the Workspace Export and run Ziffr yourself.

#### Invitations that are not open yet

A box right above the greyed-out fields, **Invitations are not open yet**, says why (an invitation is an email to an address nobody has confirmed yet, and this keeps automated sign-ups from using a trial to send mail) and what opens them:

- It names one Metric you send values for, with **Ask me now** (then reply to the request) and **Record a value**. Either counts, and so does a reply by your form link; a value from a Feed or an Import does not.
- If you send values for no Metric yet, it offers **Send your first value**, which leads back to [First Steps](07-getting-started.md#your-first-value), and **Make a Metric**. In a Workspace without First Steps it offers **Make a Metric** and **See Metrics**.
- An Admin reads that an Owner has to send in that value.

The fields open by themselves within half a minute of the value arriving, or at once when you close **Record a value** or come back to the page, and the box says **Invitations are open now**. When every place of the trial is taken, the box says how to free one. After the trial has ended, nobody can be invited.

**View Links in a trial and after.** A View Link made in a trial ends on the trial's last day at the latest, whatever date you pick. If you subscribe, the Workspace goes on, and the link gets the end date you picked back. A link made before this change keeps the date the trial gave it. Revoked links stay revoked.

Where a Ziffr allows only one Workspace on its default limit per person, making a second one says so: change the first one's Plan for more room, or ask to be invited to another Workspace.

### Asking to join

If your colleagues' Workspace has **Domain Joining** switched on, and you signed in with a proven address at the same company domain, the page shows **Your colleagues already use Ziffr** above the form. It lists each such Workspace with an **Ask to join** button.

After you ask, the line says "Asked; an owner or admin decides." An Owner or Admin sees your name and address on **Members and Groups** and lets you in or declines. If they let you in, you join as a Member.

Addresses at public mail providers, such as Gmail or Outlook, never count as a company domain.

## Accepting an Invitation

An **Invitation** reaches you as an email or as a link someone sends you. Opening it asks you to sign in first, then shows **Join** followed by the Workspace's name and the role you are invited with, such as "Sara Lind invited you as Member". The name is the one the invitation email shows. It appears only for an invitation sent to an email address, only for the person signed in with that address, only while the invitation still works, and never for a Guest. An invitation link without an address, or an invitation for a Guest, says "You are invited as Member".

- Choose **Join**. You become part of the Workspace with that role, and Ziffr opens it. A message appears under the button only when you could not join.
- An Invitation sent to an email address works only for that address. If you are signed in with another one, the page is headed **This invitation is for another address**, names both addresses and shows nothing of the Workspace. **Sign in as** followed by the invited address signs you out and brings you back to the invitation with that address filled in. **Back to Ziffr** leaves the invitation as it is.
- If that sign-in has just made your account and nothing is in it yet, the page asks whether to create an account for your address anyway; it does not add you to the invited Workspace. **Yes, keep this account** shows what you can do next: sign in as the invited address, ask to be invited at yours, or, if you choose to, make a Workspace of your own, which is separate from the one you were invited to. **No, delete it and sign out** deletes that new account. Ziffr offers this only for an account made just now with nothing tied to it: an account you had before is never deleted or offered for deletion.
- When the Workspace is a trial, the page says so under its title: who invited you, the day the trial ends and what follows (it becomes a subscription or is closed and its data deleted; where this Ziffr keeps trials, the Workspace stays). The invitation email says the same and has a **Do not invite me again** link; with it, nobody can invite your address by email from this Ziffr again. You can still join through a link someone sends you.
- An Invitation works once. If it has ended, was used already or was revoked, the page says "This invitation does not work any more". Ask whoever invited you for a new one.

If you were a **Contact** before, accepting the Invitation keeps your history: the values you sent in stay under your name.

## Plan

**Plan and billing**, in the menu under your name (on a phone, in **More**), shows on one card what the Workspace is on, how much of it is used, who pays, and under **Workspaces you pay for** each Workspace whose Billing Owner you are, with its number of Metrics. Owners and Admins of the Workspace see it; the demo has none. A self-hosted Ziffr shows it in the menu only where the Workspace has a limit on its Metrics. With a bought plan the card names the plan, the most Workspaces, people and Guests it holds, and where the Workspaces share one number of Metrics, that number (the Billing Owner also sees how many are used). When a change is booked it says **Changes to** the other plan **on** the day, or **Ends on** the day. If the last payment did not go through, the card says so at the top, with the day by which the card has to be updated to keep the plan. The Billing Owner updates it under **Billing and invoices**; other Owners and Admins are told to ask the Billing Owner. Older links to this part of **General** lead here.

### Plan and usage

The top of the card names what the Workspace is on under **Current plan**: the Plan, such as "Small", **Free trial** with the days left and the day it ends, **Free** (for the person with the [Upgrade box](07-getting-started.md#the-upgrade-box)), or **No plan**. A price or renewal date is not shown: Ziffr holds neither. Under it a row **Analyses** says which questions the plan includes: **4 questions: heading, Target, usual, moves with** on Free and Founder, **All 16 questions** on Team, Business and in the trial, and under it that Takeaways and Heads-ups are always free (see [Analyze](13-analyze.md#pick-a-question)). Below it is how many Metrics the Workspace holds, Archived Metrics not counted. When the Workspace has a **Workspace Limit**, it shows the count of the limit, such as "38 of 50 Metrics", with a bar; and a coming change, such as "Changes to Team on 1 December 2026", when one is set. On hosted Ziffr a change of how you pay is said too: "Changes to yearly payment on 1 December 2026", or "Changes to Team, paid monthly, on 1 December 2026". When a payment did not go through and the end of the plan is already booked for a later day, one line names both days: the plan ends on the first unless the open payment goes through, in which case it runs until the booked end. In a trial it shows the count of the trial's limit, such as "7 of 25 in the trial", and on hosted Ziffr how many the Workspace holds afterwards on Free. Without a limit, as on most self-hosted Ziffrs, it shows only the count.

On the Business plan and in the trial the card also has **Promotions**, which says that you can try a change in one Workspace and then bring it into another (see [Promotions](25-promotions.md)). On Free, Founder and Team it says that Promotions are included in the Business plan.

Over its limit, the section says since when and until when new Metrics can still be made (14 days, with room for 10 % more), or that they wait now. Everything else keeps working and values keep arriving. Owners and Admins then see a line above the page on every page with the same news and a link here, and every Owner gets one email when the 14 days start and one when they end. Archiving Metrics you no longer track makes room (see the Metrics chapter).

The 14 days come at most once in 90 days. If the Workspace goes over its limit again within 90 days of the day the last 14 days started, new Metrics wait at once, bringing an Archived Metric back included, and Plan and usage says from which day the next 14 days are possible. Archiving down always works.

Near the limit, from 90 % on, everyone who opens **New metric** sees how many Metrics the Workspace holds of how many, such as "48 of 50 Metrics". When new Metrics wait, the page says so before the form is filled in.

**Download your values** saves the values of every Metric you see as a CSV file (in a running trial, its Owner gets the trial's download here, next to **Try it** and **Workspace Export**) (UTF-8 with a byte-order mark, so Excel shows umlauts rightly), written as the trial's download is (with the columns `period_end` and `condensed_from`, empty except on a Condensed Value, which is one line for its span, and `state`, which says **final** or **not approved yet**); the warning before an unused Workspace is deleted links to it.
On hosted Ziffr, the Billing Owner has **Change plan** on the card (**Upgrade** on a trial or on Free). It shows the plans from Ziffr Cloud in place of the card; **Back to your plan** above them, or the browser's Back button, returns to it. Switch between **Monthly** and **Yearly**, choose one and confirm, and the payment page or the billing page opens in place of Ziffr. If the link has run out, a button there reloads the plans; if the plans cannot be shown, **Open the plans** opens them as a page of their own, and **Try again** loads them once more.

On hosted Ziffr, the Billing Owner also sees **Billing and invoices** on the card (not on a trial); other Owners do not, and Admins see the card without it. It and the plans are Ziffr Cloud's, where you book, change or cancel the Plan and see invoices; Ziffr hands you over with a token that works for five minutes and knows only the Workspace, its name and your address. Ziffr never holds payment details. While the Workspace is a trial or on the default limit, the Billing Owner also reaches the plans with **Upgrade** in the menu (see [the Upgrade box](07-getting-started.md#the-upgrade-box)).

After billing moved to you while a paid plan runs, open **Billing and invoices** once: from then on invoices and emails about the plan come to you. The card stays until you change it there.

**To cancel a paid plan**, the Billing Owner presses **Cancel plan** on the card and confirms on the cancel page that opens. The card then says **Ends on** the day, and the button reads **Keep my plan**: it opens the billing page, where you can take the plan up again before that day.

A plan that covers several Workspaces is managed in the one that bought it: only that Workspace's Billing Owner changes or cancels it or opens its billing. In the others the card says **This plan is managed in** that Workspace (or in another Workspace of your Organisation, if you are not in it) and has no buttons for it. If that Workspace is deleted, each Workspace's Billing Owner has the buttons again.
**Make room** opens when a smaller Plan needs fewer Metrics than the Workspace holds, such as when an Owner moves to a smaller Plan on hosted Ziffr. It says how many Metrics the smaller Plan allows, how many the Workspace holds and how many to archive, and lists the Metrics you see with the month of their latest value. The ones whose latest value is oldest, or that have none, are ticked first, as many as needed; change the ticks as you like, and the line below says how many more are needed. **Archive** archives the ticked ones and takes you back here. Metrics not shared with you are only counted: their owners archive them. Owners and Admins only. Opened without a number of Metrics (from a bookmark, say), it explains what it is for and links back to **Plan and usage**.

### The Organisation's Plan page

Where billing is at the Organisation (the Installation setting `ZIFFR_BILLING_AT_ORGANISATION`, off unless the person who runs Ziffr switches it on), the Plan belongs to the Organisation, not to one Workspace. **Plan and billing** in a Workspace then only reads: it names the **Billing Owner** and has no **Change plan**, **Billing and invoices** or **Cancel plan**. An Organisation Admin sees a link there, **Change the plan in the Organisation**, to the Organisation's own **Plan** page (the same page is at `/organisation/plan`). It shows the Organisation's name, its Plan and a coming change, who the Billing Owner is, the Allowances (Workspaces, people and Guests, or "no limit") and how many Metrics all its Workspaces use together against the Metric Pool: numbers only, never a Workspace's name, a Metric or a value. **Change plan**, **Billing and invoices** and **Cancel plan** hand an Organisation Admin over to Ziffr Cloud, as on the Workspace page; the Billing Owner who is not an Organisation Admin sees the Plan's name, **Billing and invoices** and nothing else, and no one else sees the page. A Workspace of an Organisation that is only the Workspace's own keeps the Workspace's **Plan and billing** as described above. If the Installation switches back, the person who runs it can write each Organisation's Billing Owner back to the Workspaces they Own (see Self-hosting, "Billing at the Organisation").

### Activating your plan

After a payment or trial start, **Activating your plan** asks every 2 seconds for a minute, then says "Your Plan is active" or "Your 14-day trial is active". If a minute passes, an email follows.

### Billing

The card says who the Billing Owner is, to Owners and Admins. The **Billing Owner** is the one Owner whose account pays for the Workspace's features; only they can change or cancel the Plan or open Billing and invoices. A new Workspace starts with the Owner who made it as Billing Owner. Making someone an Owner, or transferring ownership, never moves it.

Owners also see whether billing is offered to someone. It moves only by consent: the Billing Owner presses **Hand over billing**, chooses another Owner under **Offer billing to another Owner** and presses **Offer billing**; that Owner presses **Accept billing** (or **Decline**). **Withdraw the offer** takes an open offer back. If the Billing Owner stops being an Owner, the Workspace has no Billing Owner and features that need a plan are off; any Owner then presses **Take over billing**, which is an offer to yourself that you accept in the same step. If the Billing Owner cannot be reached, another Owner changes their role under **Workspace → Members and Groups**; they then stop being an Owner, and any Owner takes billing over as above. Nobody becomes Billing Owner without pressing a button themselves.

Members and Guests do not have the page. Who sets a limit: see the Installation settings chapter.

## General

**Workspace → General** holds the Workspace's name, **About your business** (its Workspace Profile) right after it, its time, its fiscal year, its Number Style, its Answer Languages, **Quick add** and its limits. Owners and Admins change them. Everyone else sees them, with the note "Only Owners and Admins change these."

### Stage

A Workspace may carry a **Stage**: **Build**, **Test** or **Live**, or none, which is how every Workspace starts. It says what the Workspace is for, for example where you try a change and where the real numbers are. It is a label only: it forbids nothing and changes nothing about who sees what.

Only an Owner chooses it, under **Stage** on **General**, and then chooses **Save**; everyone else reads it there. A Workspace with a Stage shows it as a small mark at the top of every page, in the Workspace switcher and, on a phone, in **More**. Giving a Stage is part of **Promotion**, which is in the Business plan and the trial; on a self-hosted Ziffr it is always there. When a plan ends, a Stage you gave stays, and you can still take it away with **No Stage**. The change shows in the Audit log.

A Workspace Export carries the Stage as a label, and an import applies it where the new Workspace's plan has Promotion. The demo has no Stages.

### Hold what goes out

While you build or test, you can keep a Workspace from sending anything to people. An Owner turns on **Hold what goes out** on **General**; Ziffr suggests it when the Stage is Build or Test. It is part of **Promotion** (the Business plan and the trial; always there on a self-hosted Ziffr). Turning it off, and removing made-up numbers, always works.

While it is on:

- Messages by email, Slack, Teams, Telegram and WhatsApp wait in the Outbox unless the person who would receive them is a **tester**. An Owner picks the testers among the Members.
- Webhooks (and with them the automations that listen to them), Release Lists, chat Round-ups, Offered Metrics to other Workspaces, View Links, calendar and spreadsheet links of people who are not testers, scheduled exports and import links are all kept back. Offers already made show nothing to the other Workspace meanwhile and serve again when you turn it off; until then you cannot make a new Offer or widen one.
- Nobody new gets in: an invitation cannot be accepted and a request to join cannot be approved.
- Ziffr's own account emails, billing and your Members' own reading of the Workspace are not affected.

Turning it off asks you to confirm and lists what would now be sent or opened again. **Nothing that was held is sent afterwards.**

You can fill chosen Metrics with **made-up numbers** for past periods that have no value. A Metric with such numbers says so on its page, and **Remove made-up numbers** takes them out again, also while the hold is off or your plan no longer has Promotion. A made-up number that somebody changes is an ordinary value from then on and stays; undoing the change marks it as made up again. A Workspace Export leaves them out, and an import of a held Workspace starts held.

Metrics in a held Workspace do not count toward your plan's Metric limit, as long as there are no more of them than your plan allows.

### Name

The **Workspace name** is what everyone sees in the Workspace switcher and in Invitations. Type a new one (up to 80 characters) and choose **Save**.

### Organisation

Organisation Admins (on a self-hosted Ziffr, also the Installation Admin) see an **Organisation** card under **Name**. Type a name of up to 80 characters and choose **Save**. Under the field the card says which Admin renamed it last and on which day; only the people who see the card see that.

A new Organisation is called "<your name>'s Organisation". While nobody has renamed it, it becomes "Your Organisation" when the person it is named after stops being its Admin or deletes their account.

Where the Organisation Admin screens are on (hosted Ziffr, for an Organisation whose plan includes them), the card also has **See the people in your Organisation**. It opens **People**: everyone who works in the Organisation's Workspaces, with the Workspaces and roles they have there and how many Metrics they own in each. You see numbers only, never a Metric's name or a value, and nothing from another Organisation. Search finds a person by name or email. Under the list are the invitations still waiting, with the Workspace, the role and who invited, and how much of the People, Guests and Workspaces Allowances is used ("3 of 10", or "no limit"). Demo, Practice and Trial Workspaces are left out, as they are in the Allowances.

On a person's row, **Make Organisation Admin** makes them an Organisation Admin: they must already work in one of your Workspaces as an Owner, Admin or Member, and a Guest cannot be one. They get one email saying what it lets them do (see who works there and ask for people to be added or removed, never read what is in the Workspaces), and the other Organisation Admins are told by name. On your own row, **Step down** ends your own role; the last Organisation Admin cannot step down, so make someone else one first. Both are written to the Organisation Log.

**Block and Unblock.** On another person's row, **Block** pauses their access to every Workspace of your Organisation at once, after you confirm and, if you like, leave a note that the Owners read. It never ends their account, their other Organisations or what they made, and nothing is handed over. You cannot block an Organisation Admin, yourself, or the last Owner of a Workspace who is not blocked (the message names the Workspace). The person and the Owners get a plain message, and each Workspace's Audit Log says who did it. A blocked person who signs in sees **Your access is paused**, whom to ask, and **Ask the Admins to look again** (once a day), with **Download my data** and **Sign out** below. Their keys and Personal Webhooks stop and start again when you press **Unblock**; an Owner cannot lift a block. Blocked people are not counted in the People or Guest Allowance, so **Unblock** is refused when there is no room for them.

**Ask to add people** (a second link on the Organisation card) is where an Organisation Admin asks for people to be added. Enter up to 20 email addresses, pick one of your Workspaces and Guest, Member or Admin, and choose **Ask to add them**. Owner is not offered: only a Workspace's Owner makes another Owner. You cannot read the Workspace, so adding someone is always a request: the Workspace's Owners and Admins are told and decide, and nothing happens until one of them says yes. Where you are already an Owner or Admin of that Workspace, it goes through at once and the invitations come from you. You cannot ask to add yourself. The page lists your requests with the Workspace's name, the role and how many people, and says whether each is waiting, approved or declined; never an address, and never who decided. A waiting request can be withdrawn. After 14 days the Owners and Admins are reminded once.

**Remove** on a person's row asks the Owners of the Workspaces you pick to remove that person. You choose which of your Workspaces, or all of them; nothing changes until an Owner decides. Each Owner is told, and the request shows how many Metrics, dashboards, decks and Workflows the person looks after and how many open Tasks they have (numbers only). The Owner chooses who takes over, with the longest-serving other Owner pre-selected, and says **Remove** or **Not now**. Your Requests page lists each one as waiting, removed or not now, and a waiting request can be withdrawn. A person who is the only Owner of a Workspace cannot be removed. Tick **Remove now, without asking the Owners** when it cannot wait: the person is removed at once, what they looked after goes to the Owner who has been there longest, and every Owner is told with the counts and the name of who took over. You never get access to anything yourself, and a removal made now cannot be withdrawn; you can remove at most 20 people an hour this way. Each step is written to the Organisation Log and to the Workspace's own audit log.

**Organisation Log** (a third link on the Organisation card) is for Organisation Admins only. It lists, newest first and one plain sentence each, what Admins did and what was done to your people: someone made or stepped down as Admin, blocked or unblocked, each request to add people, filed, approved, declined or withdrawn, and each request to remove someone (filed, answered, withdrawn) and each removal made now. It shows who, what, whom and when, with a Workspace's name or a number where that helps, and never anything from inside a Workspace. Pick a kind or search for a person by name or address, and use **Previous** and **Next** to page. A person whose account was erased shows as "a former person". Owners do not see this page.

**Billing** (a link on the Organisation card, **Billing Owner**) shows who pays for the Organisation. The Billing Owner sees **Change** and picks a colleague from the people who work in the Organisation's Workspaces (search by name); **Ask to take over** sends the offer, and nothing changes until that person says yes. While an offer waits, the card says who it is waiting for and has **Withdraw**. The person offered finds the question on **Home** ("<name> asks you to take over billing for <Organisation>") with **Accept** and **Decline**. Other Organisation Admins see who the Billing Owner is and that only the Billing Owner hands billing over. Everyone else gets the plain "page not found", the same as for an Organisation that does not exist.

**Organisation Requests** (under **Settings**, for Owners and Admins of a Workspace) is the inbox: each waiting request shows who asks, the role and the addresses. **Say yes** sends each person the ordinary invitation from you, so your Workspace's limits and checks apply and a person who is already there is simply not invited twice; if nobody could be invited the request stays and you are told why. **Say no** sends nothing and drops the addresses. A request to remove a person (Owners only) shows the numbers of what they look after, a choice of who takes over, **Remove** and **Not now**. Both are written to the Organisation Log.

At the top of that page, **Owners** (not Admins) see one switch: **Organisation Admins may add people here without asking**. It is off. Switched on, an Organisation Admin's request to add a Member or a Guest to your Workspace is carried out at once, as an invitation from you, under all the usual checks and limits. The text next to it says what that means: the people added can read everything in the Workspace, and an Organisation Admin could add a second address of their own, so switch it on only if you trust everyone who administers the Organisation. Requests for an Owner or an Admin still wait for you. Each time it is used you get a message naming who added how many people and in which role. Switch it off at any time and it stops at once. Switching it on or off is written to this Workspace's Audit Log and to the Organisation Log.

### Quiet hours

On the same page as the Workspace's time, Owners and Admins can set the default **Quiet hours** for everyone who has set none of their own: the hours (such as 19:00 until 07:00) and the whole days (such as Saturday and Sunday) when Ziffr sends no request for numbers, reminder, Alert or Heads-up message. They wait and go out when the quiet hours end. The default is read in the Workspace's time zone; people can set their own, in their own time zone, under **Your channels**. **Remove** takes the default away. It is recorded in the **Audit Log**.

The **Audit Log** also notes the calculated Metrics built on offered numbers (see [Offered Metrics](21-offered-metrics.md)): in the Workspace that offers, how many stopped when an Offer ended; in the Workspace that receives, when one was made, worked out again or stopped, and when a Share of it was refused. Counts and Metric ids only, never a value.

### Workspace time

Ziffr counts days, working days and Due Dates in the Workspace's own time. So is the day, week, month, quarter or year a value is for: a value sent just after midnight here counts for the new day, a period that has not begun here is refused as in the future, and "yesterday" in a reply means the day before this Workspace's today. This is the same for everyone in the Workspace, wherever they are. An assistant connected to Ziffr can read the time zone, the hour Ziffr asks at and the first day of the week, so that "ask me at 1 pm" means 13:00 here.

| Option | What it does |
| --- | --- |
| **Time zone** | Which day it is for this team. A value that is due "on the 3rd working day" is due by that day here. |
| **Workflows run at** | The hour of the morning, in that time zone, at which Workflows ask for values, remind and escalate. |
| **Week starts on** | Monday (the default) or Sunday: the first day of the week in the **Schedule**'s week and month views and the week it opens on. Metric periods do not move: a weekly value still covers Monday to Sunday and is named by its Monday. |

Choose **Save** after changing any of them. Members and Guests see a single line, such as "Europe/Berlin, Workflows run at 07:00, weeks start on Monday".

### Fiscal year

**Year starts in** sets the month the Workspace's **Fiscal Year** begins. It decides where quarters, half-years and years start everywhere in Ziffr: for quarterly and yearly Metrics, their Prompts and Due Dates, in Comparisons such as QoQ and HoH, in a widget's **Show by**, and in Snapshots of a quarter, half-year or year. Programs read it through the API (`GET /api/v1/workspace`). It is January unless an Owner or Admin picks another month.

With January, quarters and years have their calendar names: "Q3 2026", "H2 2026", "2026". With any other month, a year is named by both calendar years it spans, so it cannot be mistaken for a calendar year: a year that starts in April 2026 is "FY 2026/27", and its first quarter, April to June, is "Q1 FY 2026/27". Months, weeks and days keep their calendar names. Under the list, the page shows what this year and this quarter are called with the month you picked.

Some months may be greyed out. What Ziffr has already kept per quarter, half-year or year, such as the values of a quarterly Metric or a Snapshot of a quarter, stays tied to the months it was kept for. A month that would split those periods cannot be picked, and the page says why. For example, with a Snapshot of Q2 2026, the year can start in January, April, July or October, and the Snapshot is then called by its new name, such as "Q1 FY 2026/27". Comparisons are always worked out afresh, so they follow a change at once.

Choose **Save** after picking a month. The change shows in the Audit Log. Members and Guests see a single line, such as "Year starts in April".

### Number style

**Numbers look like** sets the Workspace's **Number Style**. It is one of four: 1,234.5, 1.234,5, 1 234,5 and 1'234.5. Each choice shows a percentage too, such as "1.234,5 (12,5 %)". The style says which mark groups the digits and which mark is the decimal. Ziffr writes every value in it: on every page, in charts, in replies by Slack, Telegram and email, and in decks. A negative number is written with the minus sign "−", values and changes alike, such as "−1.200 €" or "−3,5 %". Files and programs get a plain "-": the CSV download, the API and the MCP Server. Ziffr reads either sign when you type or send a number. It will also use it to read a number that could mean two things, such as 1.500 sent by Slack or email.

Until an Owner or Admin picks a style, it follows the country in the Workspace Profile. A Workspace in Germany writes 1.234,5, in France 1 234,5 and in Switzerland 1'234.5. Without a country it is 1,234.5. The page says where the style comes from. Once you pick one and choose **Save**, it stays, even if the country changes later. The change shows in the Audit Log. Members and Guests see a single line, such as "Numbers look like 1.234,5 (12,5 %)".

### Answer languages

People often answer a Prompt in a sentence, such as "letzte Woche 2" or "la semaine dernière 2". **Answer languages** says which languages' words Ziffr understands there. Ziffr reads those words as the period, never as the value (see [How Ziffr reads a number you send](04-connecting.md#how-ziffr-reads-a-number-you-send)). Tick the languages your people answer in: English, German, French, Spanish, Italian and Dutch. Ziffr tries only the ticked ones, so a word that means one thing in one language and another elsewhere never gets in the way.

Until an Owner or Admin picks languages, the Workspace reads English plus the languages of the country in its Workspace Profile. That is English and German in Germany, and English, German, French and Italian in Switzerland. Without a country, it is English alone. The country also decides how a date such as 11/12 is read: month first in the United States, day first everywhere else. Once you pick languages and choose **Save**, they stay, even if the country changes later. The change shows in the Audit Log. Members and Guests see a single line, such as "Answers are read in English, German".

A word in a language that is not ticked is simply not understood. The rules still hold: if exactly one number is left, it counts for the Prompt's period. If there are several, Ziffr asks back.

### Quick add

**Let people send values without being asked** is ticked until an Owner or Admin unticks it and chooses **Save**. Unticked, nobody sends a value unasked (**Quick add**) by chat, by email or on the **Send a value** page; replies to requests and the API work as before. A choice or **Yes, create it** button under an earlier answer in Telegram, Slack or Teams then records and creates nothing; **Undo** still takes a value back.

### Ask Ziffr

Owners and Admins see **Ask Ziffr** on this page. Asking "how are we doing" in your chat app is free and needs no key. For other open questions you can add your own key from your model provider (Anthropic first); your provider bills your account, and Ziffr adds nothing and states no prices. Using the key is part of the Team and Business plans and of the Trial. A plan without it shows that it is not included, and no key field. Members and Guests do not see this section; they only ask in their chat app.

**Adding the key.** Paste the key into **Anthropic key**; the eye button beside it shows or hides what you pasted, and a line under the field counts its characters and says why it looks wrong (a key from Anthropic is about 100 characters and starts with `sk-ant-`; a key's name or id is not the key). Then tick the box that says where your questions go, and choose **Save key**. **Save key** stays off until the box is ticked. The box says: "Your questions, and the numbers and words needed to answer them, are sent to Anthropic under your own account. So that follow-up questions work, the last 10 questions and answers of each person are kept by Ziffr, sealed, for 24 hours, and sent to Anthropic with the next question; a person can delete theirs, and the last 24 hours of the question log, by writing "forget this". A sealed log of each question is kept for 30 days to check use and cost. Ziffr does not see your provider's answer except to show it to the person who asked. Check your provider's terms for how long they keep it." (The time is the one chosen under **Memory**; with Memory off, the sentence about kept conversations is left out.) Ziffr tests the key with one small call: a refused key is not saved, and the page says "Your provider refused this key." or "Your provider says this account is out of credit." After saving, the page shows only the last four characters and the day it was set, never the key. **Replace key** takes a new one; **Remove key** (with a confirmation) deletes it. The Audit Log shows who switched Ask Ziffr on or off, set or removed the key and ticked the box, never the key and never a question.

**What goes to your provider.** The question the person typed and the figures, Metric names and descriptions and Takeaways needed to answer it, and nothing else: no email address, no phone number, no chat account name and no list of people. The assistant sees only what the person asking may see, so it never reads a Metric that person cannot open. It reaches only your own Workspace, never another one. On Ziffr Cloud, the provider you chose is your own service provider under your instruction; it is not a sub-processor of Ziffr. Ziffr passes the data on at your instruction and keeps no copy at the provider.

**What the answer looks like.** The figures and the links are put in by Ziffr itself, copied from what it read for this question, and a Takeaway keeps Ziffr's own wording. The assistant may add a short reading under the fixed label "My reading (the assistant's words, not Ziffr's):". Ziffr checks that every number in it was among the figures it read, removes links and formatting, and drops a sentence it cannot check and says, once and at the end of the answer, "Part of this I could not check, so please look at it in Ziffr before relying on it." It never says what caused a change: it may say "this fits", not "this was caused by". An answer that hits a limit of steps, size or time says so and gives what was found.

**What it will not do.** It is read only: it never records a value, asks a person for one, shares or changes anything. It answers only in a direct message with the chat app, never in a channel. For changes, use a Prompt reply or [Quick add](#quick-add). If you would rather ask your own assistant, a person can do that over [MCP](../guides/mcp.md) with their own Access Key.

**What Ziffr keeps.** One entry for each question, sealed with the Workspace's key: when, who, in which chat app, the question and the answer, the steps used and the tokens. The question and the answer are deleted after 30 days. The counts and the outcome stay, so the limits and **Last 30 days** keep working; nothing deletes the counts. When someone's account is erased, their questions and answers go and their counts become anonymous.

**Switch off** stops Ask Ziffr for the whole Workspace in one tap; the key stays, and open questions get the usual reply. Removing the key does the same. The operator of a self-hosted Installation has one more switch for everyone ([Installation settings](18-installation-settings.md)). Two **Daily limits** cap the questions one person (30 to begin with) and the whole Workspace (300) may ask in a day; an Owner or Admin changes them and chooses **Save limits**. A person who has used the day's questions is told so and that it resets at midnight. **Last 30 days** lists questions and tokens by person and day, never the questions themselves; with none, it says "No questions yet."

**Memory** says how long Ask Ziffr remembers a conversation, so that a follow-up such as "and last month?" works: **Off**, **1 hour**, **24 hours** or **7 days**. Ziffr keeps the last 10 questions and answers of each person for that time, sealed. Only the person who asked can see them, never other people and never Owners or Admins, and they are sent to your provider with the next question. A person can write "forget this" in the chat to delete their remembered conversation and the last 24 hours of the question log at once. Separately, a sealed log of each question and answer stays 30 days to check use and cost; no screen shows it, and **Last 30 days** below lists only counts. **Off** remembers no conversation, deletes the remembered ones (after you confirm) and makes every question stand alone; the 30-day log still applies. Keys added before Memory existed stay on **Off** until an Owner or Admin chooses a time and **Save Memory** once; a note above the choices says so. The box you tick when adding a key names the time chosen. **Model quality** is **Fast and cheap** (to begin with) or **Better**, which answers harder questions but costs more on your provider account; choose **Save quality**. The Audit Log shows who changed either, never any text.

**Chat writes** is a switch of its own, **off to begin with** even where Ask Ziffr is on: "Ask Ziffr may prepare changes for people to confirm in the chat. Off: it only answers." An Owner or Admin switches it on with **Switch Chat writes on**, which needs Ask Ziffr on and a key. Even then Ask Ziffr only shows a change, and nothing is recorded until the person who asked presses Yes. A day allows 20 prepared changes and 30 values for one person, and 200 changes and 300 values for the Workspace; a person who has used them is told so and that it resets at midnight. Switching Ask Ziffr off, or Chat writes off, also stops a change that is waiting. **Last 30 days** adds the prepared changes and values of each person and day.

### Attainment

**Attainment is computed** sets how the percentage of target is worked out for every Metric that has no method of its own. **By ratio** divides the value by the target, or the target by the value when lower is better. **By distance** counts the distance to the target in steps of the target's size. They agree for "higher is better" with a target above 0, and differ for "lower is better" and around 0: 5 against a target of at most 10 is 200 % by ratio and 150 % by distance. [Metrics](10-metrics.md#comparisons) explains both.

Every Workspace computes by ratio until an Owner or Admin changes it. A Metric can still choose its own method under **Edit details…**. Snapshots and frozen View Links keep the method they were made with, so their numbers do not change. Choose **Save** after picking one. The change shows in the Audit Log. Members and Guests see a single line, such as "Attainment is computed by ratio".

### Retention

**Retention** sets the **default** for new Metrics: keep values for 2, 3, 5, 7 or 10 years (or a number of months, at least 13), then condense them into longer periods or delete them. Without one, every value is kept. Only Owners set it, since it decides what every Metric made afterwards starts with and deleting cannot be undone; Admins see it, Members and Guests do not see the section. The demo has none.

The default is **copied** into a new Metric when it is made, with no link back: changing it later changes no Metric that exists. A Metric it does not fit (a rate cannot be condensed) gets none, and the copy waits 7 days like any confirmed Retention, so it can be cancelled on the Metric's page. Choose **Save as the default**.

**Apply to existing Metrics…** shows what the setting would do to every Metric you may see that has no Retention yet, in counts: how many Metrics get it, how many periods and values would be condensed or deleted, and which Metrics are left out and why. **Turn on for N Metrics…** repeats the counts; for a delete you type "delete". If the numbers changed since you looked, Ziffr refuses with "The numbers changed; look again." and you show them again. Each Metric then waits 7 days, and its owner gets a message now and one the day before. See [A Metric's Retention](10-metrics.md#retention) for what a Retention does. The Audit Log records the default and each Metric it was applied to.

### Limits

For Owners and Admins, a section **Limits** lists five values the Workspace may set for itself, each within the range its Installation allows. Under each field it says what is **In effect** and the range **Allowed**; leave the field empty to follow the Installation, and press **Save** to set or clear it.

- **Alerts per person** (1 up to the Installation's ceiling; normal 20): the most Alerts one person may hold in this Workspace.
- **Alert messages per person per day** (1 up to the Installation's ceiling; normal 20): after it, Alerts still fire into the list and only the messages wait for tomorrow. Each person may lower it further for themselves under [Your profile](17-your-settings.md#your-limits).
- **Longest life of a View Link** (1 to 90 days; normal 90): the furthest end date a new View Link may have. Links that exist keep their end date.
- **Share of the daily emails Alerts may use** (10 to 50 %; normal 40): the rest of the Workspace's emails per day is kept for requests for values and tasks.
- **Days after which a Metric counts as unused** (30 to 365; normal 90): the Usage page and its monthly email list Metrics, dashboards and decks not opened for that long. It is only a suggestion.

Alerts per person, Alert messages per person per day and the View Link life can only go lower than the Installation allows, never higher. Lowering a limit never deletes or stops what exists: a person who holds more Alerts than you now allow keeps them and only cannot add new ones. Every change is written to the Audit Log. In the demo the section is not shown.

### About your business

**About your business**, which sits right after the Name, holds the **Workspace Profile**: what kind of business this is, so Ziffr can suggest the Metrics and Starter Kits such teams use. Each part is picked from a list; **Not set** leaves it open. [First Steps](07-getting-started.md#the-questions) offers the industry when a Workspace is made; change any part here at any time.

What you answer here stays in this Workspace. It is not sent to Ziffr's makers or to anyone else. It is used only inside this Workspace, to suggest Metrics, Starter Kits and settings that fit and who is asked for what. Owners and Admins of this Workspace see your function; other members do not. The section says so under its heading.

| Option | What you pick |
| --- | --- |
| **Industry** | For example Software and SaaS, E-commerce, Manufacturing, Health and care, or Something else |
| **Customers** | Businesses (B2B), Consumers (B2C), Businesses and their customers (B2B2C), Public sector or Non-profit |
| **Country** | Where the business is based. Picking a country proposes its currency. |
| **Currency** | The currency the Workspace counts in |
| **People** | How many people work there, from 1 to 10 up to More than 1,000 |
| **Revenue a year** | From Under 1 million to Over 1 billion, in the Workspace currency |

Choose **Save** when you are done. Teams within your company, such as Sales or Finance, are not part of the profile: make them Groups on **Members and Groups**.

### Announcements

Owners and Admins see an **Announcements** section on the General page, below Retention and Limits. An **Announcement** is one plain line above every screen for the people of this Workspace, for a change in how you work or anything else they should read. It reaches Owners, Admins and Members; Guests do not see it, and neither does anyone in another Workspace. The section lists them, a warning first, with their words, level, window and where they stand: **On**, **Scheduled** (not started yet), **Ended** or **Off**.

**Add an Announcement** opens a panel at the side with these fields:

- **Words**: plain text, at most 280 characters; the panel counts what is left. No markup.
- **Link** and **Words for the link** (optional): the address must start with `https://`, and the words say what it is. It is never opened by itself.
- **Level**: info, or warning. A warning is shown before an info.
- **Starts** and **Ends** (optional): so that one can be written ahead and goes by itself. The times are in your browser's time zone, which the panel names beside them. Without a start it shows at once; without an end it stays until you switch it off.
- **Cannot be dismissed**: people see no Dismiss button, so keep it for what must be read.
- **Switched on**.

Under the fields, a **Preview** shows the line as people will see it. **Change** on a row opens the same panel. **Switch off** keeps an Announcement for later and **Switch on** brings it back; **Delete** asks first and removes it for good. At most 10 can be on at once and a Workspace keeps at most 50; a refusal says so in the panel. People see them below the Installation's own lines (see [Announcements](17-your-settings.md#announcements)), three at once with the rest behind **+N more** (on a phone, one line at a time: see [Announcements](17-your-settings.md#announcements)). Each change is in the Audit log, with the words as they were. The demo has no Workspace Announcements.

### Encryption

Owners see one line at the end of the page: **Encrypted with a key of its own. Deleting this Workspace destroys it.** The Workspace's words and numbers (Thread replies, questions and tasks, Contacts' details, Metric names, values, notes on a period, the Outbox, the Audit Log and the Slack connection's token) are encrypted with that key as they are written, and what was written before is encrypted as Ziffr gets to it, so a copy of the database alone does not show what is already encrypted. Ziffr itself still reads them to do its work: this is not end-to-end encryption. When a Workspace is deleted (today: a trial), its key goes first, so what is left of it can no longer be opened; backups made before then become unreadable once their retention period is over.

### Workspace Export

Only the Workspace's Owner sees **Workspace Export** under **Settings**, in the Workspace group. It downloads what you may see in the Workspace as one file, to keep or for another Ziffr to read as a new Workspace. The record of [Set ups from Starter Kits](19-starter-kits.md#set-up-with-positions) is not in it; what a Set up made is. The page takes you through three steps. **Choose** lists every dashboard, deck, Workflow and Metric by name, each with a box, all ticked to start. Each list folds and unfolds, and still says how many are chosen when folded. Beside each Metric the page says how many values it has, the newest period and how long ago that value was loaded, or **No data yet** when it has none. Metrics are grouped by Tag, and each Tag folds on its own; a Tag with more than eight Metrics starts folded and says how many of its Metrics are chosen. The buttons **All**, **With data** and **No data yet** above the Metrics only change which Metrics are listed, never which are ticked. A long list shows 50 Metrics at a time, with **Show 50 more** below. **Select all** and **Select none** work for the whole page and, for a list, for the Metrics the buttons and the search currently match; the search box finds a name and opens the Tags that hold a match. A ticked dashboard or deck brings the Metrics it shows, marked **needed by** its name, and those stay ticked while it is. A box you untick leaves that item out, with its values, Targets and Shares. A dashboard or deck that shows an unticked Metric is left out too, and **Check** says so. Themes and the people to invite always go in. **Check** says what the file will hold (how many Metrics, dashboards, decks, Workflows, Themes, Groups, Shares and people to invite), what you left out with **Add it back** for each, and what cannot travel, with the reason for each. **Download** has the download and, in plain steps, how to bring the file into the other Ziffr (**New Workspace**, **From a Workspace Export**) and what to make again afterwards (Feed Keys and Connection links). With everything ticked the file is the whole Workspace. With every Metric come its description, its **Calculation Note**, its other names, its values, Target Series and Projections. A Metric with a Calculation Note is written in the newer format `ziffr.metric/2`, so a Ziffr from before it cannot import that file and says which formats it reads. A [Total](10-metrics.md#adding-up-metrics-a-total) is in the file only with every Metric it adds up; a file that holds one is `ziffr.workspace-export/2`, which a Ziffr from before Totals does not import.

The file holds every value in the clear, so keep it as private as the Workspace. Ziffr makes it while you download it. The file is deleted when the download ends or is cut off; if the server stops in the middle, at its next start. The file is not encrypted and carries a check number, so another Ziffr notices if it was damaged or cut off (the number does not show who wrote it or that nobody edited it); the download is gzipped. People are in it as invitations: name, email address, Workspace Role and Groups, and nothing is sent to them when someone imports it. It holds no Access Key, Feed Key, Webhook address or secret and no Connection link: make those again where you run it. A Metric nobody shared with you is not in it. Picked fonts go along; an older Ziffr refuses a file with them. The file does not judge what is readable: a Metric with many Tags, a dashboard with many Slots or widgets and a Total of many Metrics all go in whole, up to a size that only protects the Ziffr that reads the file. A file with more than 12 Tags on a Metric, more than 12 Slots on a dashboard or deck, more than 40 widgets on a dashboard, more than 50 Metrics in a Slot or a Total of more than 50 Metrics is the newer format `ziffr.workspace-export/5`, so a Ziffr from before it cannot import that file and says which formats it reads. Nothing is cut short: what the file cannot carry, such as a deck that Ziffr made, a free layout, a Note widget, a Theme's logo, or a text longer than the file allows, stays out and is listed on the page. The details are in [the format](../reference/workspace-export.md).

A Workspace Export asks for a sign-in from the last 10 minutes. If you signed in earlier, the page shows **Sign in again to download**: it signs you out and brings you back to the page after you sign in, where **Download the Workspace Export** is ready. Starting and ending a download are in the Audit log, with the size and never what the file holds; a Workspace starts at most five an hour. Admins and Members do not see the page, and the demo cannot be exported.

When a trial has ended, **This trial has ended** has the same button for its Owner, before the Workspace is deleted.

**Organisation Export.** A person who is an Organisation Admin and also an Owner of every Workspace in the Organisation sees a second part on the same page, **Organisation Export**. **Download the Organisation Export** gives one archive (a `.tar` file) with a Workspace Export for each Workspace of the Organisation, and a list of them, `manifest.json`, written last: it names each Workspace, its file, size and check number, how many Metrics, dashboards and so on it holds, and what was left out and why. It holds no value, note or address of its own, and each file holds only what you may see in that Workspace, so a file can be partial and the list says so. Like the Workspace Export it is made while you download it, is not encrypted, is not stored and asks for a sign-in from the last 10 minutes; each file counts toward that Workspace's five exports an hour. If you are an Organisation Admin but not an Owner of every Workspace, the page names the Workspaces you are not an Owner of and offers no download; ask an Owner of each to make you one.

### Content

**Content** lists everything people made in the Workspace. Each Dashboard, Deck and Deck Template is one row, newest change first, 50 to a page. Its Findings, Snapshots and View Links sit under it: the first two show, the rest open with a line such as "3 more: 2 Snapshots, 1 Finding". A small sketch beside each row shows the kind of thing, for a Dashboard the layout and chart types; it carries no value and no name. The tabs **All**, **Dashboards**, **Decks** and **Deck Templates** say how many rows match.

A row names what the thing is, who owns it, who it is shared with ("Only the owner", "3 people", "View Link") and when it last changed. A Dashboard with no change on record says when it was created. A whole row opens the thing; a part opens its own page. Search looks in names, also in the names of the parts, and a part that matches brings its row with it. **Filters** opens a sheet with the kinds to show, the owner, whether it is shared, how long it has not changed (30 days to a year) and whether it has a View Link; each choice stays on the page as a chip you can remove, and the address can be sent to someone.

### Who sees what in Content

Content gives nobody more to see. Owners and Admins see what they may see by Shares and Groups. What they may not see is counted per owner, for example "Private items of Ben: 3", never named. A View Link you made on something you can no longer see has a row of its own that says nothing about it. A Member opens **My content**, only what they made, from the **Workspace** row; a Guest has no page. The demo shows its own things and can be searched and filtered.

### Making View Links in bulk

As an Owner or Admin, tick Dashboards and Decks and choose **Make View Links…**. The sheet says that anyone with an address can read; then each of your own items gets a live link for 30 days, and the addresses are shown to copy. Items that are not yours are reported as such, never named. With no View Link ticked, **Revoke View Links…** is not shown.

### Revoking View Links in bulk

Owners and Admins can tick live **View Links** and choose **Revoke View Links…**: confirm, and up to 50 stop working at once. Any that could not be revoked are named. Revoking cannot be undone, so make a new link.

### Handing over in bulk

Tick Dashboards and Decks and choose **Hand over…**, or use **Hand over everything…** on a "Private items" line to hand over all of one person's things. Only an Owner can hand over an Owner's things.

### Deleting Decks and Deck Templates

Tick Decks and Deck Templates and choose **Delete…**. A Member can delete only their own; an Owner or Admin can delete what they may see, but only an Owner deletes an Owner's. The sheet lists what can go and what stays, with the reason. Optionally also revoke the View Links that show a deck, since a deleted deck cannot be shown. Then **Download the record**, one ZIP file of everything Ziffr keeps of them; **Delete** unlocks only after that, and only while nothing has changed since. Type the name it asks for and confirm. What you delete goes for good; Snapshots keep their copy. Each deletion is written in the Audit Log. Other kinds cannot be deleted here, and archiving comes later.

### Deleting a Workspace

An Owner can delete the Workspace under **Settings**, **Workspace**, **Delete this Workspace**. The section first points to the Workspace Export, so you can keep a copy. It shows the Workspace's name with a **Copy** button. **Delete this Workspace** opens one dialog, **Delete this Workspace?**. It says what goes (the Metrics, values, dashboards and decks, and the key, so nothing can be read again) and points to the Workspace Export. Type the Workspace name exactly; Ziffr allows five wrong names an hour. Then choose one of three answers: **Cancel**, **Delete on** a day, or **Delete now**. **Delete on** a day waits seven days, and every Owner is emailed the day, how to take the Workspace Export, and how to cancel. The day before, they are emailed again. While it waits, Owners and Admins see **Will be deleted on** the day on every page, Owners with **Cancel deletion**, and in this section; only an Owner sees the button, and nothing is deleted when one cancels. On the day Ziffr checks again and then deletes the Workspace and destroys its key. Everything in the Workspace is deleted. People keep their own accounts and can delete them in their profile. **Delete now** (also while the Workspace waits, from the same section) deletes it at once. It cannot be cancelled or undone, and the other Owners are emailed that the Workspace was deleted. You then land in another of your Workspaces, or on the welcome page if you have none. Only an Owner can do this, not an Admin and not an Installation Admin. A Practice Workspace, the demo and a Workspace with a Plan paid through Ziffr Cloud are not deleted either way. Nor is the last Workspace of an Organisation with a running paid plan: the Organisation would go with it, and with it the way to **Plan and billing**. The section says so and links there. The Billing Owner cancels the plan first. Once the cancellation is booked, and **Plan and billing** says **Ends on** a day, the Workspace can be deleted; the warning says that the rest of the paid time is lost. Taking the plan up again before then ends a waiting request. Meanwhile other Workspaces of the Organisation can be deleted at any time. A request made before the plan was bought deletes nothing of that last Workspace. An Installation Admin can ask for the same deletion, with the name typed, and never receives an export.

### In the demo

The demo's sidebar has the same user menu at the bottom as any Workspace: **My schedule**, **Profile**, **Your channels**, **Emails** and **Alerts** open from it, so a visitor does not have to find them in the side list. Under **Dashboards** the demo's sidebar shows a few pinned dashboards (where the demo is read-only, pinning is off there, so they stay as they are; where visitors may change it, pins and your main dashboard are kept in your own browser). A change the demo refuses says "The demo can't be changed." with **Try it with a trial of your own** beside it.

In the demo nobody changes these settings, also where visitors may change the rest of it (they would change what every visitor sees): the page shows them without the controls and says "The demo can't be changed." The demo has no Workspace time: its date is the pretend date on the Workflows page. Its year starts in January, it writes numbers as 1,234.5, and it computes Attainment by ratio.

## Promotions

An Owner of two Workspaces in the same Organisation can carry definitions from one into the other: Metrics, Tags, Hierarchies, Workflows, Dashboards, Decks and more. Values are never copied. This is **Promotion**, part of the Business plan of the Workspace you promote into.

1. In the Workspace that has the changes, open **Settings**, then **Promotions**, and choose the Workspace under **Promote into**.
2. Tick what to bring over. What a part needs is ticked with it. Each part says whether it is **New**, **Changed**, the **Same** or **Changed in both**, and **What differs** shows the old and new value of each field.
3. Where something was changed only in the other Workspace, it stays unless you tick **Also replace what was changed**. A change that can break numbers needs a tick of its own.
4. Where both Workspaces have a part of the same name, **Pair** them if they are the same thing. **Unpair** takes that back.
5. Choose who owns the new parts, then **Apply**. Everything is applied or nothing is. The result says what still needs you there.

**History** on the same page lists earlier Promotions. In the Workspace that received one, **Undo** puts the definitions back. A new Metric that has values by then is archived, not deleted, and anything changed since is left alone. Undo works without the plan.

You can also choose **Promote…** on a Metric, a Dashboard, a Deck or a Workflow you have open: the page opens with that one part ticked.

A link to a comparison, for instance one a program gives you, says which Workspace it promotes from. While you are in another one, the page shows no comparison and offers **Switch to** that Workspace.

## Members and Groups

The tabs, selects, checkboxes and tables on this page, on the Audit Log and on the Connections pages are the same ones as everywhere else in Ziffr. On a phone a select opens the phone's own picker, and a row you tap is at least 44 pixels high.

**Workspace → Members and Groups** has three tabs: **People** (the first), **Groups** and **Contacts**. The open tab is in the address (`?tab=groups`), so a link opens it and Back returns to the one before. Owners, Admins and Members see the page; only Owners and Admins see the buttons that change people and Groups. A Guest sees only what is shared with them, so the page shows them none of this.

**People** has one row per person: name and job, role, their Groups as small tags and, only when it applies, "Away" with the dates. Search by name or email, or filter by role or Group. Choose a row to open the person beside the page (see [Members and their roles](#members-and-their-roles)). Owners and Admins also see **Works in** in that panel: the **Business Function** each person chose under **Your profile → In this Workspace** (Sales, Finance and so on, or a dash when they gave none). Ziffr shows it to no one else: Members and Guests do not see it, and it is in no Export, View Link, Snapshot or answer to a program. See [In this Workspace](17-your-settings.md#in-this-workspace).

**Mail that does not arrive.** Where Ziffr learns of bounces and spam reports ([Installation settings](18-installation-settings.md#mail-that-does-not-arrive)) and a mail of your Workspace caused one, Owners and Admins see "Mail to this address does not arrive. An Installation Admin can lift this." beside a person or a Contact, and an invitation to such an address says that it was not mailed.

### Members and their roles

The list shows each person with their role. Choose a person and a panel opens beside the page with their role (Owners and Admins get a menu to change it), their Groups, their Away dates and, for Owners and Admins, **Remove…** at the bottom. An Owner also finds [Transfer ownership](#transfer-ownership) there. When someone said "This wasn't me" about a link in an email, an Owner also finds **Links by email** in their panel, which says the links are off for them, with **Allow again** (the person can also allow them again themselves, see [Actions](15-actions.md)).

| Role | What the person may do |
| --- | --- |
| **Owner** | Everything, including billing and making or removing Owners |
| **Admin** | Manages settings, Themes, Groups and members, but not billing, and does not make or remove Owners |
| **Member** | Creates and shares Metrics, dashboards and decks, and sends in values; cannot manage settings or people |
| **Guest** | Sees only what is shared with them, answers questions and sends in values; creates nothing. Pages and lists show no buttons for what they cannot do (no **New metric**, **Paste values**, **New deck** or **Create dashboard**), and an empty list says "Nothing has been shared with you yet. Ask whoever invited you." |

Pick another role and it changes at once. Only an Owner can make someone an Owner or change an Owner's role. The last Owner cannot step down: make someone else Owner first.

### Transfer ownership

An Owner can hand their own role to someone else in one step. Choose an Admin or a Member in the list, choose **Transfer ownership…** in their panel and confirm with **Transfer ownership**. That person becomes an **Owner** and you become an **Admin**.

- Billing and making or removing Owners go with the role: afterwards you can do neither, and only an Owner can make you an Owner again.
- Other Owners keep their role.
- Open [invitations](#inviting-people) you made for the Owner role are revoked: their links stop working.
- In a trial, invitations stay open: a value an Owner or an Admin sent in themself counts.
- What each of you owns, such as Metrics, dashboards and decks, does not move.
- Both of you are emailed, if email is set up, and the [Audit Log](#audit-log) records the transfer.

Only an Owner can do this, for their own role: not an Admin, and no key, so no program or assistant. A Guest or a Contact cannot be picked. The demo and a Practice Workspace do not offer it. To change the roles of other people one at a time, use the menu in their panel.

### Removing someone and handing over

A person who owns Metrics cannot be changed to Guest: hand the Metrics over first (see Handing a Metric over in the Metrics chapter), or remove them and pick who takes over.

Choose **Remove…** at the bottom of the person's panel. Ziffr asks who takes over their Metrics and everything else, and offers an Owner first: keep that choice or pick another person (not a Guest), then choose **Remove**, or **Cancel** to stop.

When you remove someone:

- Everything they own, such as their Metrics, dashboards, decks, Workflows, Themes and saved templates, goes to the person who takes over. Nothing others built on is deleted, and the handover shows in each item's Version history.
- Their Tokens, Stand-in roles, Shares, Group memberships, Access Keys and Calendar Link end at once.
- A dashboard that took **Snapshots** by itself stops doing so, so the new owner can choose again.

You cannot remove yourself: ask another Owner or Admin. Only an Owner can remove an Owner. In the demo nobody can be removed.

### Inviting people

Owners and Admins choose **Invite** at the top of **People**; the form opens beside the page.

| Option | What it does |
| --- | --- |
| **Invite by email** | The address of the person you invite |
| **as** | The role they get: Member, Guest or Admin, and Owner if you are an Owner yourself |
| **Contact** | The outside person this invitation is for, someone who sends in values without a login. Shown when the Workspace has Contacts. Pick one if the person you invite is that Contact, so they keep their history. Leave it at **nobody yet** otherwise. |
| **Invite** | Makes the Invitation. If this Ziffr sends email, it emails the link too. That follows the mail server set up for this Ziffr, also when it was set on the [Installation settings](18-installation-settings.md) page. |
| **Link for Members** | Makes a link that anyone who has it can use to join as a Member |

After either, the page shows the link so you can send it yourself, for example in a chat. The message says what really happened: "Invitation emailed to …" when the email went out, "Invitation made: copy the link and send it yourself, email is not set up" when this Ziffr sends no email, and a note that the email could not be sent when mail is set up but the send failed.

- An Invitation can also carry one Share. **Invite and share** in the Share panel of a Metric, dashboard or deck (see [Who sees a Metric: all the ways](10-metrics.md#who-sees-a-metric-all-the-ways)) makes the Invitation and the Share in one step; the Share takes effect when the person accepts, only if you still own the thing and may share it, and a Guest only ever gets a view. The mail names what you shared, nothing more. Revoking the Invitation, or letting it run out, drops the Share. This page's **Invite** never carries a Share.
- An email Invitation works for 14 days, once, and only for that address.
- A link works for 7 days, for anyone who has it, until it ends or you revoke it.
- A plan may limit how many people (Owners, Admins and Members) and how many Guests your organisation holds, across all its Workspaces. Each person counts once; someone who is an Owner, Admin or Member in one Workspace and a Guest in another counts as a person, not as a Guest. Contacts and open Invitations are not counted. When there is no room, the form says so, for example "No room for another Guest (10 of 10)", and so does accepting an Invitation or changing a role. Nobody is removed; only adding someone waits.

Open Invitations are listed in **People** after the people. An email one shows its name and address, its role and "invited, open until" its day; a link shows "Invite link for" its role, "made" the day it was made and "open until" its day. Where Ziffr sends email, each line also says whether it was emailed, or why not. **Resend** emails it again; an Invitation can be emailed at most three times. The bin icon revokes it.

People from an imported Workspace Export are listed here too, with "not invited yet" instead of a day: they are on hold and cannot accept anything. **Invite everyone**, shown to the Owner above the list on **People**, releases all of them for 14 days and emails each the link where Ziffr sends email. Pressing it again does nothing for people already released.

There are no Invitations in the demo.

### Requests to join

When someone asks to join through Domain Joining, their name and address appear with "asks to join". Choose **Let in** to make them a Member, or **Decline**.

### Domain Joining

Owners see a checkbox such as "Let people with an address at example.com ask to join". It uses the domain of the address you signed in with, so your address must be proven. Once it is on, the line reads "People with an address at example.com may ask to join", and anyone signing in with an address at that domain sees your Workspace on their welcome page. Nobody gets in by themselves: an Owner or Admin lets each one in.

Domain Joining is off by default and does not work for public mail providers.

### Groups and Away dates

A **Group** is a named set of people, such as Management or Sales. You share things with a Group, or limit a question's Thread to one, and whoever joins the Group later gets the same.

**Away.** The dates a person is not available, from and to. While someone is **Away**, Prompts meant for them go to their **Stand-in**, and [Approvals move to someone else](11-workflows.md#when-the-approver-is-not-there). Each person sets their own dates in their panel on **People** or under **Your channels**, and Ziffr saves them as soon as both dates are picked. Owners and Admins can set them for anyone. **Clear** removes them. The person's row shows "Away" with the dates while they apply.

**Groups tab.** It lists each Group with the number of people in it. **Everyone in the workspace** comes first and is fixed: all members except Guests, kept up to date by Ziffr. Choose a Group to open its people beside the page. Owners and Admins:

- add a Group with **New group**, typing its name, such as "Finance", and choosing **Add**;
- rename a Group in its panel;
- put people in with **Add people** (search by name or email) and take them out with the cross beside their name;
- delete a Group with **Delete group…** at the bottom of its panel. Ziffr asks first: whatever was shared with the Group stops being shared, and Threads limited to it become readable by everyone.

A person's own panel also has a tick for each Group, as a quicker way to put them in several. Everyone else sees the Groups and who is in them, without the buttons.

### Contacts

The **Contacts** tab is for people who are not members. A **Contact** is someone without a login, such as a field worker or an outside bookkeeper. They send in values by Slack, by email or with their form link, and the values are recorded under their name. They see nothing in Ziffr.

Owners and Admins add a Contact with **Name** and at least one of **Email**, **Slack handle** (such as @cleo) or **Phone**, then **Add contact**. The address or handle must not belong to anyone else in the Workspace. Owners and Admins also see each Contact's details, and the bin icon removes a Contact. A Workspace keeps 1,000 Contacts unless the person who runs this Ziffr has set another number under **Sending limits**. Their values stay; their form link stops working and they can no longer send in values.

To give a Contact a login later, invite them by email and pick them under **who is the Contact**.

In the demo, adding a Contact says "The demo can't be changed."

## Anonymous views

Only an Owner of a fund on the Portfolio plan sees **Anonymous views** here, or any Owner while a published view still exists so it can be withdrawn. It publishes to one company where it stands among peers, without naming anyone; see [Offered Metrics](21-offered-metrics.md#where-a-company-stands-without-naming-anyone).

## Connections

[Workspace → Connections](app:/connectors) shows how Ziffr reaches people and how numbers come in and go out. Everyone sees it. See [Connecting Ziffr](04-connecting.md) for the bigger picture. It has three tabs, **Channels**, **Coming in** and **Going out**: each is one list of rows, and a row opens its own page. A Guest has no **Coming in**. Old addresses lead to the new places. On a phone only **Who gets what** says it is easier on a larger screen (see [Screens made for a larger screen](07-getting-started.md#screens-made-for-a-larger-screen)).

### Channels

**Channels** ("Where Ziffr reaches you and your team") has a row each for **Email**, **Slack**, **Microsoft Teams** (where offered), **Telegram** and **WhatsApp**, with **Connected** or **Not set up** and **Manage** or **Set up**. Under the list, **Connected assistants** leads to the page for AI assistants, which are not a channel. Each Workspace sets up its own chat apps, and the page behind a row names the one you are looking at. In an Organisation on hosted Ziffr, an Organisation Admin connects Slack once for all of them, and each Workspace's Owner or Admin chooses **Use Slack in this Workspace** for their own; only then does Slack work there. If the Workspace that connected Slack closes or is deleted, the connection moves to another Workspace of the Organisation that uses Slack, and ends (the token revoked at Slack) where there is none. Those pages are built the same way:

- the name, and **Connected** or **Not set up**;
- one sentence on what it does;
- **This Workspace**: how it is set up, and what Owners and Admins can do about it;
- **You**: your own account there. A link to your chat account counts for this Workspace only.

Where a chat app cannot be set up from here, the row says why and links to **How to set up**; whoever runs this Ziffr also gets a link to [Installation settings](18-installation-settings.md). In a **Trial Workspace** that line also says the limit that applies.

### Email

Nothing to set up per Workspace. Messages go to the address you sign in with. Whoever runs this Ziffr sets up its mail server, in the server's settings or on the [Installation settings](18-installation-settings.md) page; until then Ziffr keeps what it would send in the Outbox. If you stopped requests and reminders by email, **Get them by email again** is under **You**.

### Slack

The Slack row can be used when this Ziffr is set up for Slack (never in the demo).

| Option | Who | What it does |
| --- | --- | --- |
| **Add to Slack** | Owners and Admins | Takes you to Slack to connect one Slack workspace. Back in Ziffr, a line says whether it worked. If Ziffr refuses before sending you there, the reason shows below the button. |
| **Reconnect Slack** | Owners and Admins | Shown only while the connection was made without Slack's permission to send under the Workspace's own name and logo (`chat:write.customize`), and says so above the button. It takes you to Slack again; once granted, messages carry the Workspace's name and its Theme logo instead of the Ziffr app's. If Slack still does not grant it, whoever runs this Ziffr adds the scope to the Slack app first. Nothing is sent wrongly meanwhile: messages keep the app's name and icon. |
| **Disconnect Slack** | Owners and Admins | After asking, stops all messages there. Who was found on Slack is forgotten. |
| **Link my Slack account** | Everyone not yet linked | Gives you a short code. Send the Ziffr app on Slack the message "link" and the code within ten minutes. |
| **Link another account** | Everyone who is linked | The same code, to put another Slack account in place of the one Ziffr has. |
| **Disconnect my Slack account** | Everyone who is linked, also Guests | After asking, ends only your own link: Ziffr no longer reaches you on Slack, a code you had waiting stops working, and what you sent to Ziffr from Slack is no longer answered or kept. Nobody else's account and not the Slack connection are touched. Ziffr does not look for you on Slack by your email address again until you press **Link my Slack account** and send the code yourself. Shown next to **Link another account**. |
| **Get them on Slack again** | Whoever stopped them | Shown if you pressed "Stop these on Slack" under a Prompt or reminder there |

Once Slack is connected, the row says how Slack knows you: by your email address, or because you linked your account. If your Slack address differs from the one you sign in with, link your account.

A Slack workspace can be connected to one Ziffr Workspace only.

When a Slack or Telegram account becomes yours, Ziffr tells you by email: see [When an account is connected to you](#when-an-account-is-connected-to-you).

### Telegram

The Telegram row can be used when this Ziffr has a Telegram bot (never in the demo). Whoever runs this Ziffr sets the bot up, in the server's settings or on the [Installation settings](18-installation-settings.md) page; if Telegram does not accept its token, the row says so and points them there. It says whether Telegram is on in this Workspace and then names the bot, such as @acme_ziffr_bot. It is off until an Owner or Admin turns it on.

| Option | Who sees it | What it does |
| --- | --- | --- |
| **Turn on** | Owners and Admins | Lets Ziffr send messages by Telegram in this Workspace, to everyone who connects their own Telegram. |
| **Turn off** | Owners and Admins | After asking, stops messages there. Who connected their Telegram stays connected, so turning it on again needs nothing from them. |
| **Connect Telegram** | Everyone, while Telegram is on | Gives you a link that opens Ziffr's bot in Telegram, valid for ten minutes. Tap **Start** there to connect your Telegram account to this Workspace. |
| **Disconnect** | Everyone who is connected | Ziffr no longer reaches you on Telegram in this Workspace. |
| **Get them on Telegram again** | Whoever stopped them | Shown if you pressed "Stop these on Telegram" under a Prompt or reminder there |

A bot cannot find anyone by email or phone number, so everyone connects their own Telegram, once per Workspace. Contacts without a login connect it on their [personal form](10-metrics.md#the-personal-form-link) and confirm it from an email to the address the Workspace keeps for them, so a Contact needs an email address for this. To stop everything from Ziffr in Telegram, send the bot `/stop`, or block it.

Telegram can read what its bots send and receive, so numbers and questions sent this way pass through Telegram's servers. The row says so as well.

### WhatsApp

Where your Organisation has several Workspaces, an Organisation Admin connects one Meta app and one number once; each Workspace then shows "Use WhatsApp in this Workspace", which its Owner or Admin switches on or off. Only the Organisation Admin disconnects it, sets the monthly cap or allows marketing templates. Where a Workspace stands alone, its Owner or Admin connects it as before.

WhatsApp is a **preview**: it can be set up only where whoever runs this Ziffr switched it on, never in the demo. Your Workspace brings its own Meta account and number, and **Meta charges your WhatsApp Business account**; Ziffr adds nothing and states no prices. Steps at Meta, and what is not yet tried with a real account: the [WhatsApp guide](../guides/whatsapp.md).

An Owner or Admin pastes the **App ID**, the **App secret** and the **System user access token** from Meta under **Set up WhatsApp** and chooses **Connect WhatsApp**. Once connected, the options below are under **WhatsApp setup**. Ziffr may also ask for the **WhatsApp Business Account ID**, the **Number to use** and a six-digit **PIN**. An app and a number serve one Workspace here.

| Option | Who sees it | What it does |
| --- | --- | --- |
| **Checklist** | Owners and Admins | Shows what is done and what is left: Meta accepts the app and the token, the number, Meta sends answers to Ziffr, the message templates, the last message sent. Each open item says what to do. |
| **Message templates** | Owners and Admins | The three messages Ziffr asks Meta to approve (a Prompt, a reminder, news about a question, task or reply), each approved, waiting for Meta or needing attention. **Submit again** sends them again. |
| **Allow templates Meta classes as marketing** | Owners and Admins | Off by default. Meta charges more for these, so Ziffr does not use one until you allow it. |
| **Messages a month at most** | Owners and Admins | The most messages Ziffr sends by WhatsApp in a calendar month, 500 at first. Every message counts, hints and confirmations too. At the cap messages wait in the Outbox and the Owners and Admins are emailed once. |
| **Disconnect WhatsApp** | Owners and Admins | After asking, deletes the credentials Ziffr kept, and queued WhatsApp messages fail with "WhatsApp is not connected". People's links are kept for the same number. |
| **Connect WhatsApp** (under **You**) | Everyone, once connected | Opens a chat with the Workspace's number with a one-time code typed; send it within ten minutes and reload. |
| **Disconnect** | Everyone who is connected | Ziffr no longer reaches you on WhatsApp in this Workspace. Sending `STOP ALL` in the chat does the same. |

WhatsApp is never a fallback: only people who chose it get messages there. Outside 24 hours after someone last wrote, only templates Meta approved can be sent, so a message may wait. Approvals are decided in Ziffr. Meta can read the messages.

### Microsoft Teams

Teams can be used only where whoever runs this Ziffr set up a Teams bot. Owners and Admins set it up, and once an organisation is connected every member sees their own part of it (never in the demo or a Practice Workspace).

Owners and Admins set it up under **Set up Teams** (once connected: **Teams setup**).

1. **Add Ziffr to Teams.** **Download the app file** and upload it in Teams (**Apps**, **Manage your apps**, **Upload an app**). If Teams does not let you, your Teams administrator uploads it in the Teams admin center and installs it for the people concerned. It can take some minutes to appear. Upload it again only when the row shows a new version.
2. **Connect it.** **Open Teams and send** opens your chat with the Ziffr app with a `connect` message typed: press send within ten minutes. Under **Teams didn't open?** you can copy the message instead. A code works once, and only while you are still an Owner or Admin.
3. The page updates by itself and says who connected and when. Connecting also links your own Teams account when the account that sent the message has the address you sign in with, unless you had already linked one with a code; **You** names the account, and **Not me** removes it. Otherwise connecting only connects the organisation, and each person links their own account. Sending someone else's code never links the sender. One Teams organisation can be connected to several Workspaces, each with a code of its own.

When the app is added to a chat, and to `help` or a greeting, it says what it can and cannot do: it collects numbers and is no chat assistant. To an account it does not know it says how to link, in the same words whether or not the organisation is connected. These answers name no workspace, person or number, and one chat gets at most three an hour. A message without a number that it cannot use gets "I didn't understand that."

**Disconnect Teams** makes the Workspace forget the organisation, everyone's links and any waiting code, and fails what still waits to go by Teams; the app stays until your administrator removes it.

#### What Ziffr sends by Teams

Once connected, Teams is a way to pick for your messages, usually after Slack and before Telegram. Each message is a card from the app, one for each number asked. The **Outbox** shows each as waiting, sent or failed, also when Ziffr finds nobody in Teams. One person gets at most 20 an hour and causes at most 300 a day.

##### Answering in Teams

You answer in your private chat with the Ziffr app. Ziffr takes an answer only from the account it sent the card to, for 30 days, and at most 20 answers for one card.

- **A number.** Type it in the card's field and send it. The card then shows what was recorded. A card that asks for several numbers at once has a text field: write your answer as the card says. It is replaced once every number is in. A card whose number came in another way is changed to say so.
- **A typed number.** While exactly one request in Teams is waiting for you, in all your workspaces together, you can type the number to the app as a message. The answer names the workspace, the Metric and the period. With none or several waiting, the number is a value you send unasked (below), where you may send one; otherwise nothing is recorded and the app asks you to use the card (at most ten times a minute).
- **A value sent unasked.** Any other message in your private chat with the app, such as "Calories 900", goes to [Quick add](10-metrics.md#sending-a-value-unasked): the app says what it recorded, with **Undo**, asks with buttons when unsure, and may offer to create a new Metric. It also answers your own open request for that period. A message with a file, a card or a quoted or forwarded message, or one that starts with "/", is not taken, and neither is anything written in a team or group chat. A button stays under its message after you press it; pressing it again changes nothing.
- **A reply or a Correction.** On a card about a question or a task, write in its field. Your words go into the Thread. A line such as `Correction: 1,234` proposes a Correction.
- **An approval.** The approver's card has **Approve**. Pressing it approves, and the card says so. What you write in its field goes into the Thread and decides nothing; to send a value back, open the link.
- **Stop these in Teams.** On a card asking for a number or reminding you, this stops requests and reminders by Teams from that workspace, for you only. Its Owners are told. To start them again, open **Connections**, find Microsoft Teams and choose **Turn them on again**.

An answer on a card gets a short reply from the app, or the card changes. The Teams app asks no follow-up questions about a note and offers no further numbers.

#### Who is who in Teams

Ziffr looks for a person only among the people of the connected organisation who have the Ziffr app: a member by the address they sign in with, a Contact by the address the Workspace keeps, compared with the sign-in name Teams gives. The email address Teams gives counts too, but only when it ends in the same domain as the sign-in name, because an administrator can set it to any address. Someone Ziffr does not find this way links their account with a code. Nobody can link another person's account, Owners and Admins included.

- **Your address in Teams differs.** Under **You** in the Microsoft Teams row, choose **Open Teams and send** (or **Link another account** where Ziffr found another account by your address): Teams opens with a `link` message typed. Send it from your own account within ten minutes. A code works once. This link counts before any match by address. A code does not work from an account someone else in the workspace already linked with a code. **Not me** removes it; Ziffr may then find you by your address again.
- **A Contact's address differs.** The Contact makes a code on their [personal form](10-metrics.md#the-personal-form-link) with **Link my Teams account**, sends it to the app, and receives an email at the address the Workspace keeps. Nothing is connected until they open its link, type the four-digit number the app showed in their chat, and press **Confirm**, within 30 minutes. Three wrong numbers end the request, and at most three such emails go out in an hour and five in a day. Removing the Ziffr app in Teams disconnects them.

Your Teams administrators can change addresses and take over accounts of the organisation. Connecting it means trusting them with that, as with Slack.

### When an account is connected to you

Ziffr emails a Member when a Telegram, Slack or Teams account becomes theirs in a Workspace. The email names the service, the account, the Workspace and the time (in the Workspace's time zone), and goes to the address you sign in with.

| How the account became yours | What the email offers if it was not you |
| --- | --- |
| By your own link (**Connect Telegram**) or code (**Link my Slack account** or **Link another account**) | A **Not you? Disconnect it** button. It opens a page, without signing in, that asks first; **Disconnect** there ends that connection and any link or code still waiting. The button works for that one connection only. After you disconnect Slack there, Ziffr may find your own Slack account again by your email address; if you do not want that, use **Disconnect my Slack account** under Slack in Connections, which Ziffr then keeps. |
| Slack found it by your email address | How to put your own in its place: **Open Connections**, choose **Link another account** under Slack and send the code from your own Slack account. Press **Disconnect my Slack account** there to end it for good; an Owner or Admin can disconnect Slack for everyone. |

Either way, also tell an Owner or Admin. Where this Ziffr has no secrets key (`ZIFFR_SECRETS_KEY`), there is no **Not you? Disconnect it** button: the email points you to **Connections** instead.

If an account that is yours in a Workspace is connected to someone else there, Ziffr emails you that it is not yours any more, without saying whose it is now. A Contact gets this email too, at the address the Workspace keeps for them. Nothing is sent when you connect the account you already have.

When an email goes:

- About an account you have not been emailed about in the last day, it goes.
- About one you were told about already, at most five an hour and twenty a day go in a Workspace.
- Beyond twenty emails an hour or sixty a day, one email, **Several account connections in Ziffr**, goes in their place, at most once an hour. It asks you to check **Connections** and to tell an Owner or Admin.

An email that could not be sent does not count. Where this Ziffr sends no email, they wait in the **Outbox**.

### Claude and other AI assistants

How to connect an AI assistant through the **MCP Server** is on **Connected assistants** under **Your settings** (see [Connecting an assistant](17-your-settings.md#connecting-an-assistant)), filled in with this Ziffr's address; the **Connected assistants** link under the list on **Channels** leads there. It is not shown to Guests or in the demo, which has no Access Keys. Assistants that use an **Access Key** need one made first (see [Access Keys](#access-keys)).

### Going out

[Connections → Going out](app:/connectors/going-out) holds what leaves Ziffr. You see only the rows you may use; a Guest has **Messages to people** alone.

| Row | What is there | Who has it |
| --- | --- | --- |
| **Messages to people** | **Who gets what** and the **Outbox**, below | Everyone; Guests the **Outbox** only |
| **Release Lists** | [Release Lists](20-release-lists.md) | Owners, where the feature is on |
| **Scheduled Exports** | [Scheduled Exports](#scheduled-exports) | Owners and Admins |
| **Webhooks** | [Webhooks](#webhooks) | Owners and Admins |
| **Your Webhooks** | [Your own](17-your-settings.md#your-webhooks) | Members, where allowed |
| **Access Keys** | [Every key of the Workspace](#the-list-of-keys) | Owners and Admins |
| **Links that show data** | [Calendar Links](#calendar-links) and [Spreadsheet Links](#spreadsheet-links) | Owners and Admins |

### Scheduled Exports

[Connections → Going out → Scheduled Exports](app:/connectors/going-out/exports), for Owners and Admins, has Ziffr write chosen Metrics to files on a schedule, for a BI tool or warehouse to load. Each time is a **run**, numbered, with a full copy of the recorded values, so corrections and deletions come through.

**New Scheduled Export** asks for:

- **Name**.
- **Metrics** and **Tags**. Only Metrics every Member sees are offered: share a Metric with Everyone to have it here. A chosen Tag takes the Metrics that carry it at the time of each run. A Metric that not every Member sees any more, or that is archived, is left out of the run and named in its manifest.
- **Format**: CSV or JSON.
- **Runs**, **At** and **Time zone**: every hour, every day, every few days or on chosen weekdays. The time zones are grouped by region. The Metric list shows all its rows on the page, with no inner scroll box, and after **Create Feed** the page changes to the ready view at once (no pop-up covers the Download buttons).
- **Webhook**, optional: one of the Workspace's [Webhooks](#webhooks), told when a run is ready or failed. The message holds ids, counts, sizes and the address to fetch from, never a value or a name. Tick **An export is ready** and **An export failed** on that Webhook; the form says when it lacks them.

Below the Metrics the page estimates how large one run is, and says when it is more than one run may hold. Such a run fails; nothing is cut short.

The page of one Scheduled Export has:

- **Run now**, a run outside the schedule.
- **Runs**: the time, whether the files are ready or why it failed, the size, rows and number of Metrics, how many were left out, until when the files are kept (48 hours unless whoever runs this Ziffr set another time), whether a program fetched them and whether they reached your storage. If a run expired without ever being fetched, a warning says so here and in the list.
- **What it writes**: the same fields as above, to change.
- **Fetching with a program**: the id of the Scheduled Export and where to make its key. A program needs an [Access Key](#making-a-key) with **Fetch a Scheduled Export** for this one export, made under [your own Access Keys](app:/settings/keys). The files are fetched through the API, not downloaded from this page.
- **Send to your storage**: S3-compatible storage (such as AWS S3, Cloudflare R2 or MinIO) or an SFTP server, so no program has to ask. Each run gets a folder of its own, and `manifest.json` is written last: when you see it, the run is complete. Ziffr only writes there; **Test connection** writes one small test object. For SFTP, Ziffr shows the server's fingerprint and sends files only after you compared it and pressed **It matches: confirm**. The login is stored sealed and never shown again: to change the storage, type it again.
- **Delete Scheduled Export**, which also deletes the files Ziffr keeps. What already arrived in your storage stays there.

The files Ziffr keeps are sealed; what you fetch or receive is plain CSV or JSON. They are also deleted at once when a Metric in them is deleted, archived or may no longer be seen. Scheduled Exports cannot be made in the demo or a [Practice Workspace](#the-inbox-of-a-practice-workspace), and are not part of a [Workspace Export](#workspace-export). Whoever runs this Ziffr can set [their limits](18-installation-settings.md#scheduled-exports).

### Who gets what, where

**Who gets what** is a table of **Delivery Preferences**: one row per person and one column each for **Questions**, **Tasks**, **Prompts and reminders** and **Replies and updates**.

On a phone each person is a card, with the four choices under their name.

- The first row, **Team default**, covers everyone who leaves a column open. Only Owners and Admins change it. Without a team default, Ziffr uses email.
- Your own row is marked "you". Change it here or under **Your channels**. Everyone else's row is greyed out.
- Under **Prompts and reminders** a person can pick up to three ways, in order: the first select is the first way, the others are **Also by**. A Prompt goes by every way in the list at once and the first answer counts; reminders go by the first way only. The team default can be a list too. Where there is neither, the column reads "Default: every way you've connected".
- A Prompt goes by your choice only where the Metric accepts answers: its **Values arrive by** list decides. Otherwise it goes by the first way both allow where you can be reached, in the order Slack, Telegram, email, and nothing is sent elsewhere if none reaches you: the Prompt waits in the **Outbox** as "Not sent" and the Metric's owner is told once. The Metric page shows where each person's next Prompt goes ("By Slack and email").
- Replies about a question or task stay where it started, so a ticket collects its comments. Whoever asks a question can pick another way for that one message.

### Outbox

The **Outbox** lists every **Delivery** you may see, newest first, drawn the way it looks on the other side. The newest 20 come first; **Show older** adds 20 more at a time, and says how many are left. Each one shows the Connection, who it went to, when, whether it was answered or closed, and **Open thread** for a question or task. A **Test** mark shows a Test Message you sent yourself to check a way (see [Send yourself a test message](04-connecting.md#send-yourself-a-test-message)); it asks for nothing and cannot be answered.

A Delivery that never left Ziffr is marked **Simulated, not sent**, or with the reason it was kept back, such as "Kept in the Outbox: a trial never sends to a Contact". For email, Slack and Telegram, a small label says whether it really went out: **Waiting to send**, **Sending**, **Emailed**, **Sent on Slack**, **Sent on Telegram** or **Not sent** with the reason, such as "Not connected to Telegram" for someone who has not connected theirs. A Prompt you have not answered yet may offer **Open the form as** you, which opens your form. A Prompt that went by several ways shows one Delivery per way, each marked **One request, 3 ways**; once it is answered they all read **Answered on** and the way the answer came by, and one that was still waiting (for quiet hours, say) is not sent any more.

You see Deliveries about Threads you may read, and Prompts and notices you sent or received. The form link in someone else's Prompt is hidden.

**Run now** (Owners and Admins only, folded away): Ziffr does this by itself every morning. Use it when the schedule did not run, or right after adding people.

- **Ask for missing values now** asks everyone whose value for the current period is missing. Requests for people who stopped them are counted apart and named as not sent.
- **Send due reminders now** reminds people of tasks due in the next two days.

### In the demo

The two **Run now** buttons sit in a dashed **Demo controls** box; using them says "The demo can't be changed." Under each Delivery you can play the recipient: **Answer as** the person, then **Send in** the Connection, or **Close ticket as** the person for a ticket. Ziffr then says what would happen, such as that the answer would land in the thread or that the value would be recorded, and saves nothing. Where visitors may change the demo, the answer is recorded instead, as the Connection would do it ("Recorded in the demo"), the two **Run now** buttons make their requests in the Outbox (the demo takes one run of the Workflows a minute), and nothing is sent. **Try sending a value** on the Email and Slack pages leads to **Replies from people**.

### The Inbox of a Practice Workspace

In a [Practice Workspace](18-installation-settings.md#practice-workspace) nothing is sent and no chat app is connected. Everything it would have sent you arrives in its **Inbox** (reached from **Connections**), with **Email** and **Chat** apart and the number of unread messages on each tab.

- **Email:** pick a message in the list and read it. Type an answer in **Reply** (for a Prompt, the number) and choose **Reply**; Ziffr answers as it would to a real reply, and what it says back appears under the message. Nothing is sent to a real address.
- **Chat:** write to Ziffr in **Write to Ziffr**, for example `how are we doing`; the answer comes into the chat.
- Under the messages are **Send me a sample Prompt**, **Send me a Round-up**, **Send me an Alert** and the **Show me** buttons. Each puts one message into your Inbox.

Only you see your Inbox. In any other Workspace, messages go out as before.

## Coming in

[Connections → Coming in](app:/connectors/coming-in) shows where values come from. Guests have no such tab. It names only the Metrics you can see.

| Row | What is there |
| --- | --- |
| **Replies from people** | The Metrics that take replies |
| **Your form links** | Your own form links |
| **Feeds** | [Feeds](#feeds), for Owners and Admins, not in the demo |
| **Send values with a Feed** | Examples to copy |
| **What arrived** | The latest values you sent |

### Replies from people

**Replies from people** lists the Metrics you can see that take an answer by mail or in a chat app; each opens its Metric. In the demo, a **Demo controls** box shows two pretend inboxes, one for Slack and one for email, both marked "simulated". They go through the same checks as real ones, but save nothing: each message you send shows what would happen, and stays on the page, marked "not saved", until you leave it.

- Pick who sends the message, including an unknown sender, type a message such as "Deals closed 2", and send it. A sender with several Metrics names one in full, or by an Other Name.
- Under a Prompt from Ziffr, choose **Reply** to answer it as its recipient.
- Each message shows what happened, or for one you sent, what would happen ("Would be: Recorded"), such as **Recorded**, **Overwritten**, **Added up**, **Kept both**, or why it was rejected: a duplicate, a sender who may not submit this Metric, an unknown sender, no number, an unclear Metric, the wrong Source, a Derived Metric, an Archived Metric, or a period that was condensed ("Rejected: period condensed": "This period was condensed on 3 December 2026."). When the message holds several numbers, or names a period that is not the Prompt's or not one the Metric counts in, it says **Asked back** and what it asked.

### Your form links

Everyone who sends in a Metric has a form link for it. The link itself is the permission, so nobody needs to sign in and you keep it to yourself. You see your own links here, and opening one shows the form for that Metric.

### What arrived

The latest 20 values you sent, by any way, newest first: when and how, the Metric, what was sent, and what happened. A value from a [paste](10-metrics.md#paste-values-from-a-spreadsheet) is marked "pasted", or "pasted as history" when it was recorded as history. You see only your own, except in the demo. A Metric's History says who sent each value.

### Send values with a Feed

[Send values with a Feed](app:/connectors/coming-in/send) is the third step of setting up a Feed: **1. Name it**, **2. Make a key**, **3. Send values**. The [Feeds](app:/connectors/coming-in/feeds) page shows the three steps with the current one marked. After you name a Feed it goes straight on to making its Feed Key; the key is shown **once**, with a **Copy** button, and a button **Send values** takes you here with that Feed's key chosen. On this page pick a **Metric** and a **Key** by their names; the code underneath follows your choice, in curl, JavaScript, Python and n8n or Zapier, with a **Copy** button. The place after `Bearer` holds a placeholder that carries the key's name, for example `zk_<key name: CRM sync>`: the page holds no key (a key's value is shown only when it was made) and sends nothing. If no Metric takes values from a Feed yet, the page says so and offers **Make a Metric take a Feed** (New metric, **Who sends it**, **A Feed**). On the n8n / Zapier tab, Owners and Admins find **Templates**: a panel that slides in from the right with the ready n8n workflows. Tick the Metrics, choose the Feed, optionally make a new Feed Key (shown once, never in the file) and press **Download**. **More** holds what the answers 200, 400, 401, 409, 422 and 429 mean and the retry rule. Besides Feed Keys, the Key list offers your own Access Keys with the scope **Submit values**. The full list of answers and codes is in the [Feeds guide](../guides/feeds.md). For a step-by-step with n8n, Zapier, Make, Power Automate, a scheduled script or a system that only sends webhooks, see [Connect any system to Ziffr](../guides/connect-any-system.md). On that page **Templates** opens a panel with a switch for n8n, Make and Zapier ([how it works](04-connecting.md#feeds-numbers-from-other-systems)): the first Metric is ticked for you and a line says what is missing when a button cannot be used yet.

## Library

**Workspace → Library** keeps what people build with: **View Designs** (the Workspace's own, and the built-in ones drawn with Sample Data), **Analysis Recipes** (the built-in ones) and the **Playground** where a design or recipe is written and checked. Everyone but Guests sees the designs and recipes they may see. Owners and Admins add and remove designs, and only they are shown **Open the Playground** (and **Write your own method** at the end of **Pick a question** on Analyze). Placing a design on a dashboard is still done in the widget picker, under **The Workspace's View Designs**. The page also points on to Themes and Starter Kits. On a phone the Playground says at the top that it is easier on a larger screen. The chapter [Analyze](13-analyze.md#view-designs) describes it in full.

## Starter Kits

Starter Kits, ready-made Metric Catalog entries, templates, designs and Themes, have a chapter of their own: [Starter Kits](19-starter-kits.md). Owners and Admins, and Members while My Starter Kits is switched on, open them with **Starter Kits** in the sidebar's **Workspace** group, between **Connections** and **Settings** (on a phone, in the Workspace part of **More**); other Members with **Workspace → Settings → Starter Kits**.

## Tags

**Workspace → Tags** lists the Workspace's **Tags**, the free words people put on Metrics, each with how many Metrics carry it; the count links to the Metrics list filtered by that Tag. You see a Tag, and count its Metrics, only through Metrics you may see: a Tag that only Metrics out of your sight carry is not listed to you. Members see the list and change nothing. Guests have no Tags page.

Owners and Admins change the words for the whole Workspace:

- **Rename** changes a Tag's spelling on every Metric. If another Tag you can see already has the name, Ziffr asks you to merge the two instead.
- **Merge into…** moves every Metric of a Tag to another Tag and removes the first. A Metric that carries both keeps one.
- **Delete** removes the Tag from every Metric. The confirmation says from how many Metrics you can see it goes, and "and any you cannot" when Metrics out of your sight carry it too. The Metrics themselves stay.

Each of these is written to the **Audit log** (`tag.renamed`, `tag.merged`, `tag.deleted`). They are not available to programs or AI assistants. Adding a Tag to a Metric is done on the Metric's page (see [The Metrics screens](10-metrics.md#description)).

## Access Keys

[Your settings → Access Keys](app:/settings/keys), in the menu under your name, is where you make an **Access Key**: a secret that lets a program or an AI assistant work in this Workspace on your behalf. A key sees no more than you do, and it stops working when it ends, when it is revoked, or when you leave the Workspace. The page lists only your own keys. Owners and Admins find every key of the Workspace under [Connections → Going out → Access Keys](app:/connectors/going-out/keys).

An assistant connected by Ziffr's address, such as Claude.ai, is listed with the keys too, marked **Connected assistant** and named as it named itself (see [Connected assistants](17-your-settings.md#connected-assistants)). Revoking it disconnects it. Owners and Admins see every connection with its recent calls, and Owners can end anyone's.

In a **Trial Workspace**, at most two Access Keys work at a time, and none works past the trial's last day: a later end date is shortened to it. The same holds for Feeds: at most two, with at most two keys each.

### Making a key

| Option | What it does |
| --- | --- |
| **Name** | So you recognise the key later, such as "Shop export" |
| **Read metrics** | The program may read the Metrics you may see |
| **Submit values** | It may send in values where you may |
| **Create metrics** | It may create Metrics owned by you, and delete a Metric you own. Not offered to Guests. |
| **Change metrics** | It may change the Target Range, Target Series, Projections, Sources and Submitters of the Metrics you own or edit, and the Unusual Value check of the Workflows you own. Not offered to Guests. |
| **Read dashboards** | It may read the dashboards you may see, and their Snapshots |
| **Build dashboards** | It may build dashboards as you and take Snapshots of those you own or edit. Not offered to Guests. |
| **Read decks** | It may list the decks Ziffr made that you may open, read their slides with current numbers and get one as PowerPoint or PDF. The file holds what you may see and can be passed on. Never ticked for you, never changes a deck, and not offered to Guests. See [Getting a deck through an assistant or a program](14-decks-and-themes.md#getting-a-deck-through-an-assistant-or-a-program). |
| **Send decks** | It may prepare a mail of a deck to one address, which you send in Ziffr, and send it itself only to an address you approved there. Needs **Read decks** too. Never ticked for you, and not offered to Guests. See [Sending a deck by mail](14-decks-and-themes.md#sending-a-deck-by-mail). |
| **Manage alerts** | It may make, change and remove your own Alerts, and needs Read metrics too. Only for you, never for anyone else. |
| **Propose sharing** | It can propose a share for you to confirm, and needs Read dashboards too; it never shares by itself. A proposal waits in your Actions until you confirm it. |
| **Read questions and tasks** | The program may list the Questions and Tasks waiting for you and those you asked. |
| **Answer questions and tasks** | It may reply in their Threads, close or reopen the ones you asked and mark your Tasks done, as you. |
| **Set and clear my Away dates** | It may set and clear your own [Away dates](17-your-settings.md), and no one else's; while you are away, what you are asked for goes to your Stand-in. Reading the dates needs **Read questions and tasks**. Never ticked for you, and keys made before it do not have it. |
| **Approve values** | It may approve a value waiting for you, or send it back, as you. Never ticked for you: tick it only for a program you trust with that. Not offered to assistants, and never for your own values. |
| **Manage View Links** | It may make, list and revoke View Links to the dashboards you own, which show them to people outside the Workspace. Never ticked for you: tick it only for a program you trust with that. Not offered to assistants or Guests. The address of a new link is shown once, to the program that made it. |
| **Read usage figures** | Only for Owners and Admins. It may read counts of how the Workspace is used: views of dashboards, decks and Metrics per day, values by Source, and how many Metrics, dashboards and Submitters go unused. Never a name, an id or a value, and never who looked. Not offered to assistants. The [Usage Feed](#usage) can send them into the Workspace as Metrics. |
| **Fetch a Scheduled Export** | Only for Owners and Admins, only for a program's key, never for an assistant. It may fetch the files of **one** Scheduled Export, which you choose under **Which Scheduled Export**; make another key for another export. The box shows once the Workspace has a Scheduled Export. A file holds what every Member may see. The key stops working when you are no longer an Owner or Admin, and the export being deleted ends it too. Every file fetched is written in the Audit Log. See [Fetching by API](../guides/api.md#scheduled-exports). |
| **Prepare Promotions** | It can compare two Workspaces you own in the same Organisation and give you the page where you apply the Promotion; it never applies or undoes one. Needs Read metrics, Read dashboards and Read decks too, in both Workspaces. |
| **Build workflows** | It may make, change and delete **your own Workflows** and their steps (reminders, escalation, the Unusual Value check, publishing, the asking schedule). Needs Read metrics too. |
| **Name who approves and who is told** | On top of Build workflows: it may choose the Approvers of a Workflow and who a Tell step tells. Never ticked for you: tick it only for a program you trust with that. Not offered to assistants. |
| **Share and answer access requests** | It may share what you own with people and Groups, take Shares away, and answer requests for access to your things. Not offered to Guests. |
| **Manage groups** | It may create, rename and delete Groups and put people in and out of them. Only for Owners and Admins. |
| **Rename and merge Tags** | It may rename a Tag and merge one Tag into another, as you. Only Owners and Admins can tick it, and only for a program's key, never for an assistant. |
| **Create, rename and delete Feeds** | It may make a Feed, rename it and delete it, as you. A Feed it makes has no key: you make its Feed Key yourself under **Connections → Coming in → Feeds**. Only Owners and Admins can tick it, and only for a program's key, never for an assistant. |
| **Run Workflows now** | It may run one of your Workflows that has its own schedule at once, as you. That **sends** the Prompts and reminders the Workflow would send, to the people it asks, at most once a day. Only Owners and Admins can tick it, and only for a program's key, never for an assistant. |
| **Invite and remove people** | It may invite people, make invite links, change roles, add and remove Contacts and members, and answer requests to join. Only for Owners and Admins. |
| **Until** | The last day the key works, through the end of that day in UTC. At most a year ahead. |
| **Create key** | Makes the key |

The last three change who sees what, so only a key you make here can hold them: a connected assistant is never offered them. The secret is shown once: copy it now, it is not shown again. Give a key only what its program needs, one key per program. Keep it secret, and revoke it if in doubt.

### The list of keys

Each key shows its name, what it may do, the day it ends (or "revoked") and, for someone else's key, who made it.

- **Recent calls** opens the key's **Access Log**: when the program called, what it asked for, and the result. A failed call shows in red.
- The bin icon revokes the key at once.

| Role | Sees | Revokes |
| --- | --- | --- |
| Owner | Their own keys; every key of the Workspace under **Going out**, with its Access Log | Any key |
| Admin | Their own keys; every key of the Workspace under **Going out**, with its Access Log | Their own keys |
| Member | Their own keys | Their own keys |

A Guest has no Access Keys. Someone who becomes a Guest has theirs revoked.

The demo has no Access Keys, because a key there would act as a made-up person for anyone.

### View Links of the Workspace

Owners and Admins see every working **View Link** of the Workspace under **Connections → Going out → Links that show data**: what it shows, who made it and when it ends. The address itself is never shown. A dashboard or deck that is not shared with you appears only as **A dashboard** or **A deck**, and a link's own name is shown only if you made the link or own what it shows.

The bin icon revokes a link after you confirm: it stops working at once, for good. Owners can revoke any link; Admins any except those on an Owner's dashboard or deck.

### Calendar Links

Under [Connections → Going out → Links that show data](app:/connectors/going-out/links), Owners and Admins see who has a **Calendar Link**: a secret address that shows a person's schedule in their calendar app (see [My schedule and your calendar](17-your-settings.md#the-schedule-and-your-calendar)). Each line shows the person's name, when they made it, and when a calendar last fetched it. The address itself is never shown. The bin icon revokes the link at once, and it then answers "not found". Its person can make a new one. A Calendar Link also ends when its person leaves the Workspace.

### Spreadsheet Links

Below them on the same page are the Workspace's **Spreadsheet Links**: private addresses that give a person's spreadsheet the values of Metrics they picked (see [Use in a spreadsheet](10-metrics.md#use-in-a-spreadsheet)). Each line shows the person's name, when they made it and when it was last read, never the address, its name or its Metrics. The bin icon revokes it at once.

An Owner decides with **Allow Spreadsheet Links in this Workspace** whether people may have them. It is on at first. Switching it off ends every address for good, and the button leaves the Metrics list.

## Feeds

[Connections → Coming in → Feeds](app:/connectors/coming-in/feeds) is for Owners and Admins only. Others see a note to ask an Owner or Admin. The demo has no Feeds.

A **Feed** brings in values from another system, such as a CRM or a data warehouse. It runs outside Ziffr, with a **Feed Key** that can only record values for the Metrics that take the Feed as a Submitter, never read them. It belongs to the Workspace and keeps working when the person who set it up leaves. See [Connecting Ziffr](04-connecting.md#feeds-numbers-from-other-systems) for how Feeds work, and [Connect any system to Ziffr](../guides/connect-any-system.md) for the steps with your own system.

### Making a Feed

Under **New Feed**, type a name, ideally the system it brings values from, such as "HubSpot", and choose **Create Feed**. Then choose the Feed as a Submitter on each Metric's **Description** tab.

### Each Feed

| What you see | What it means |
| --- | --- |
| The name | Click it to rename the Feed, then **Save** or **Cancel** |
| **last call** | When the Feed last called Ziffr with any of its keys, or "no calls yet", and what that call came to: **unchanged** (every set was the one the Feed sent before, so nothing was written), **changed** (something was recorded, waits for Approval or went to the Metric Owner as a Correction) or **refused**. Words only: the page never shows a value |
| **last 24 hours** | How many values it recorded and, in red, how many were refused |
| **Submits to** | The Metrics that take this Feed as a Submitter, or a reminder that it submits to none yet |
| The bin icon | Deletes the Feed after asking. Its keys stop at once; its values stay, with its name. |

### Feed Keys

Each Feed lists its keys with name, the start of the key, and the day it ends or "revoked". **Recent calls** opens its Access Log; the bin icon revokes it.

To make a key, type a **Key name** (such as "Nightly run"; if you leave it empty, Ziffr names it after the Feed), pick **Until** (at most a year ahead) and choose **Create Feed Key**. The secret is shown once. Copy it and give it to whoever runs the Feed. Keep a Feed Key secret, and revoke it if in doubt.

Only Owners and Admins see Feed Keys and their Access Logs.

To fill Metrics from a sheet or another system without writing a Feed, use **Fill from n8n** on the page after [Choose parts yourself](19-starter-kits.md#set-up-with-positions): it makes the Feed and its key for you and downloads the n8n workflow. The file arrives preconfigured: Ziffr's address and, on each step that talks to Ziffr, an empty credential named for the Feed (**Ziffr Feed Key:** and the Feed's name), plus a note called **Start here** with the three things left (paste the Feed Key into that credential once, connect the other system, press **Execute workflow**). It holds no list of Metrics and never the key.

## Webhooks

[Connections → Going out → Webhooks](app:/connectors/going-out/webhooks) is for Owners and Admins only. Others see a note to ask an Owner or Admin. The demo has no Webhooks. A trial may add Webhooks within smaller limits, which are Trial Limits (by default 2 Webhooks and 200 sends a day; the Try it guide shows the number in force, and offers none where trials may have no Webhooks), and only to public addresses (the private hosts an operator allows for other Workspaces never apply to a trial). Whoever runs this Ziffr can switch Webhooks off for trials (Installation settings, Trials); then a trial cannot add one and those it has send nothing.

In the app this list is headed **Workspace Webhooks**. A **Webhook** is an address outside Ziffr that gets a signed message when something happens here, such as a task given or done. A program at that address, such as n8n, passes it on to another system. It belongs to the Workspace and keeps working when the person who set it up leaves. A Workspace can have five Webhooks and they send at most 10,000 messages a day, unless the person who runs this Ziffr has set other numbers under **Sending limits** in the [Installation settings](18-installation-settings.md); the page shows the numbers in force. Lowering them never removes a Webhook that exists.

Messages leave Ziffr in **clear text over TLS**. Workspace Keys seal data in the database, not on its way out, and the receiving system keeps what it gets as it sees fit. This is not end-to-end encryption, and the page says so above the list. A message holds only what everyone in the Workspace may see; other things reach the Webhook with their words left out. A task or question it hears in full also names the value and Target of its period, the periods before it, the latest comment in its Thread with its author's name, and the Workspace.

### Adding a Webhook

Type a **name**, ideally the system it feeds, such as "Microsoft To Do", and the **address**, which must start with `https://` and may not hold a user name, a password or a `#`. Tick the **events** it gets, then choose **Add Webhook**. Ziffr refuses an address inside its own network.

The **secret** appears once, in a box above the list. Copy it before you choose **I have copied it**: Ziffr cannot show it again. The receiver uses it to check each message's signature.

### Each Webhook

| What you see | What it means |
| --- | --- |
| The name and the address | The address is shown as its start only, since many tools put a secret in its path |
| **Webhook id** | Names this Webhook when the receiver sends something back, as the [Automation Templates](../automations/README.md) ask. **Copy** takes it. It is not a secret. |
| **Gets** | The events it receives. **Name and events** changes them. |
| **Send test event** | Sends a `ping` with nothing of the Workspace in it, at most once a minute |
| **Replace secret** | Makes a new secret, shown once. The old one keeps signing for 24 hours, so the receiver can switch without a gap. |
| **Switch off** / **Switch on** | A switched-off Webhook gets nothing. Switching on again resends nothing. |
| The bin icon | Deletes the Webhook after asking |

### Alerts to a Webhook

The event **A Tell step fires** (`alert.fired`) is sent only when a Workflow's **Tell** step names the Webhook (see [Workflows](11-workflows.md)), once per crossing. The message holds the Metric, its period, the value and target as the Alert message writes them, the condition that became true and a link, and nothing else. It goes out only for a Metric shared with Everyone, and Ziffr checks that again at the moment of sending, so a Metric made private meanwhile, a value sent back for Approval or a Workflow whose owner is no longer an Owner or Admin sends nothing. A person's own Alerts never reach a Workspace Webhook; they may go to that person's own Personal Webhook. Changing which Webhooks a Tell step names is written into the Audit Log.

A Webhook that fails 20 sends in a row, or has had no success for three days, is switched off by Ziffr, and every Owner gets an email. One whose address answers "gone" (410) is switched off at once.

### The log

Under each Webhook, **Log** lists its sends of the last 14 days: when, the event, what it is about (a task's reference such as ZIF-12, or a Metric's number), the state (waiting, will try again, delivered, failed, not sent), the answer's status and how many tries it took. It holds no message text and no answer. A failed send has **Send again**.

Every change to a Webhook is in the [Audit log](#audit-log), and the other Owners get an email.


### Personal Webhooks

Below the Workspace's own Webhooks, **Connections → Going out → Webhooks** has a second list, **Personal Webhooks**, and the switch **People may add their own Webhooks**. A **Personal Webhook** is an address that one person adds for themselves under **You → Your Webhooks** (see [Signing in and your own settings](17-your-settings.md#your-webhooks)). It hears only what that person may see at the moment it is sent, and it acts as them.

The switch is **off** until an Owner or Admin switches it on, for every Workspace. Switching it off **pauses** every Personal Webhook: nothing is sent to them, what happens in the meantime is not sent later, and each person's page says why. Switching it on again resumes them. Both are in the [Audit log](#audit-log).

The list shows every Personal Webhook of the Workspace: whose it is, its name, the address as its host only (the rest may be a secret, and is the person's), what it hears, whether it is on, and when it last sent. Under each, **Log** shows the statuses and times of its sends, never the messages: what was sent is the person's. **Remove** deletes one after asking; its person is told, naming who removed it, and the Audit log records it. A Personal Webhook also ends when its person leaves the Workspace.

## Usage

**Workspace → Usage** is for Owners and Admins; Members and Guests do not see it, and the demo has none, because it counts nothing. It shows what could be tidied up, as lists with the reason beside each name:

- **Dashboards, decks and Metrics not opened for 90 days.** A Metric counts as opened when its own page was opened or when it is on a dashboard or deck that was. A Metric that only a program reads, such as an assistant, is listed apart as **Only read by a program** and never suggested for archiving. Anything made less than 90 days ago is not listed.
- **Metrics without values:** none ever, or none for 90 days or for the last two periods of the Metric's rhythm, whichever is longer, so a yearly Metric is not stale after three months. Derived Metrics have no values of their own and are not listed; a Metric with only a Projection is listed apart.
- **Submitters without values:** each person, Contact or Feed asked for Metrics who has sent no value for 90 days, with those Metrics and who owns them.
- **Values entered by others:** each person with values in the last 90 days that someone else filled in for them (a Stand-in while they were Away, or a Metric's or Workflow's owner after the Due Date), with how many values they have and how many of those were entered by others ("3 values, 2 entered by others"). A value entered for someone counts as the submitter's, so they are not listed under *Submitters without values*; this list shows who keeps needing help. It counts only Metrics you can see.
- **Most looked at:** the ten dashboards and ten Metrics opened most in the last 30 days, as numbers.

Ziffr counts how often a dashboard, deck or Metric is opened per day, as a number and never by whom, and only for what you see. In a very small Workspace a count of one or two can still tell who it was. The page says "Counting since …": nothing is called not opened before 90 days of counting, and until then the page says when the lists fill in.

Under the Metrics not opened, **Archive these Metrics?** lists the ones that are safe to archive, all ticked. Left out, with the reason, are Metrics that have a Target or that something still depends on, such as a Derived Metric, a Comparison or an Analysis. Untick any you want to keep, press **Archive**, and confirm. The Metrics are archived all or none, with each recorded in the Audit log, and they can be brought back (see [Metrics](10-metrics.md)). Nothing is ever archived or deleted by itself.

**Metrics that could keep less** lists Metrics with a lot of old values that nobody opened for 90 days: a daily or weekly Metric whose values can be condensed (never a rate, never a Derived Metric), with a Retention neither in force nor waiting and at least a year of values older than two years. The Metrics with the most such values come first, with how many. **Set a Retention** next to one opens the Metric's Retention box with the suggestion filled in (keep two years, then condense days into months or weeks into quarters) and the counts of what it would do already shown. Usage sets nothing by itself: you still turn it on there, after the preview, and it waits its 7 days. Only what you may see is listed, and a Metric that a program reads is left out, as it is for archiving.

### Your Usage as Metrics

At the foot of the Usage page, **Set up Workspace usage** makes these figures Metrics of their own, with a dashboard, in the current Workspace, and fills them every night. Installation Admins also see **Set up Ziffr operations**, the same for the totals of the whole Installation (see [With one button](../guides/usage.md#with-one-button)). Only you see the Metrics until you share them, and nothing is sent to anyone. Once set up, the card shows **Open the dashboard**. To stop the filling, delete the Feed of the same name under Connections.

To run it yourself instead, with a program, install the **Workspace usage** Starter Kit (**Starter Kits → Find a Starter Kit**, or **Import from file** with `packs/workspace-usage.pack.json`) and set it up with [Use this Starter Kit](19-starter-kits.md#use-this-starter-kit). A program then sends the figures: make an Access Key with **Read usage figures** and a Feed with a Feed Key, and run the Usage Feed with `--workspace` (see the [Usage guide](../guides/usage.md#your-own-workspaces-figures)). They are ordinary Metrics: the Starter Kit has 18 of them, they count towards the Workspace Limit, and everyone who sees them sees the numbers, so while fewer than three people are in the Workspace the values, views and Submitters without values stay out. They count only what the key's creator sees (a Workspace Role grants no Metric), so a Metric that is private to someone else is not in them.

### The monthly email

Owners (not Admins) get one plain-text email a month about the same lists, in the first days of the month, only when something is unused. It says how many dashboards, decks and Metrics were not opened for 90 days, how many Metrics have no values and how many Submitters have sent none, names at most five of each ("and 3 more") and links to this page. It holds no values, no counts per item and no answers, and it names only what that Owner sees on the page. It is never sent for the demo, for a trial, for a workspace still within its first 90 days of counting, or when nothing is unused, and never twice in a month. Each Owner can switch it off under **Emails** (one setting for all their workspaces, see [Your settings](17-your-settings.md)) or with the unsubscribe link in the email, which needs no sign-in. Where Ziffr sends no email, nothing is sent. Self-hosters with Docker Compose get it from the clock; others call `POST /api/jobs/usage-digest` daily ([jobs](../guides/jobs.md)).

## Audit log

**Workspace → Audit log** is for Owners and Admins only. It is the **Audit Log**: who changed who may see or do what, and the decisions taken on numbers. Nothing in it can be changed or removed, and events are kept for two years, or for the days the Installation Admin has set (the page says how long). Times are shown in the Workspace's time zone.

On a phone each event is a small card (when, who, what, details) instead of a table row.

On a phone the filter (**Person**, **What happened**, **From**, **To**, **Show**) stacks one field under the other, and the **Section** menu above it names the Settings page you are on. Pick a first and a last day, then press **Show**; both days are included. The bar at the bottom of the screen fits even a phone 320 px wide.

It records role changes, transfers of ownership and removals, Invitations, requests to join, Domain Joining, Contacts, Shares, Groups, View Links, Access Keys, Feeds and Feed Keys, Webhooks (added, changed, given a new secret, switched on or off, deleted), new dashboards, new, deleted, archived and brought back Metrics, a Metric's Workflow, each person added to or removed from a Metric's Submitters after it was made (who, and whether a first request was made for them), a Metric's Retention (set or cancelled) and the Workspace's default Retention, Locks, Workflow runs, Approvals (and values counted without one because nobody else could approve them), Self-checks, Corrections, each Filled-in Value (who filled in a value, for whom, for which period and as whom: the Stand-in, the Metric's owner or the Workflow's owner, and who set the Away that opened it; never the value), the Workspace's name, time, fiscal year and profile, each person's Business Function (the old and the new choice), the steps of the Setup Guide a Member skipped (step names only), each Test Message a person sends themselves (the way and whether it was sent, never an address), Starter Kits installed from Ziffr's own Starter Kits, its Workspace Limit (old and new, and who set it), Slack, each Slack or Telegram account disconnected with the button in [the email about it](#when-an-account-is-connected-to-you) (whose, and which of the two), Snapshots taken, shown and deleted, exports, sign-ins, and each time an Owner or Admin reads a teammate's Schedule through the API or an assistant (whose, and for which days). When an Access Key (also an assistant's) changes a Metric's name, description, unit, format, period or In-period Aggregation, the event names the key and the fields, never the new words.

Each event names the person, what happened, what it was about (as it was named then), the time and a few details, such as the old and new role. It never holds a value or a message. A Metric, dashboard or deck you may not see appears without its name, as "a Metric you do not see".

A [download of chosen Metrics' values](10-metrics.md#download-values) shows as **downloaded the values of chosen Metrics**, with how many Metrics and values the file held, never which Metrics or what numbers.

The demo keeps no Audit Log.

### Filters

| Option | What it does |
| --- | --- |
| **Person** | Only what one person did, or **Everyone** |
| **What happened** | One kind of event, or a whole group such as "All shares", or **Everything** |
| **From** and **To** | Only events between these days |
| **Show** | Applies the filter |
| **Clear** | Removes it |

Click a person's name in the list to see only their events. Click what an event was about to see only events about that one thing; **Show all** goes back. A filtered view is a link you can keep. **Older events** shows the next page.

### Download CSV

**Download CSV** saves the events of the current filter as a spreadsheet file (UTF-8 with a byte-order mark, so Excel shows umlauts rightly), at most 50,000 at a time; pick dates for more. Each download is itself recorded in the Audit Log, and a Workspace can download it at most ten times an hour.

In the demo, where visitors may change it, the pins in the sidebar are your own, kept in your browser.
