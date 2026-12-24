<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/settings/appearance/**, apps/web/src/app/login/**, apps/web/src/app/demo/**, apps/web/src/app/settings/schedule/**, apps/web/src/app/schedule/**, apps/web/src/app/settings/profile/**, apps/web/src/app/my-data/**, apps/web/src/components/my-data-download.tsx, apps/web/src/components/person-move.tsx, apps/web/src/app/settings/deliveries/**, apps/web/src/app/settings/emails/**, apps/web/src/app/settings/alerts/**, apps/web/src/components/alerts.tsx, apps/web/src/app/settings/assistants/**, apps/web/src/app/settings/your-webhooks/**, apps/web/src/app/oauth/authorize/**, apps/web/src/components/app-shell.tsx, apps/web/src/components/nav-parts.tsx, apps/web/src/components/view-as.tsx, apps/web/src/components/demo-controls.tsx, apps/web/src/app/home-parts/demo-tour-card.tsx, apps/web/src/lib/demo-tour-steps.ts, apps/web/src/components/legal-footer.tsx -->
<!-- covers: packages/core/src/appearance.ts, packages/core/src/profile.ts, packages/core/src/deliveries.ts, packages/core/src/schedule.ts; terms: Delivery, Prompt -->
# Signing in and your own settings

This chapter covers what is yours rather than the team's: signing in, the demo, the sidebar, and your own pages: **My schedule**, **Your profile**, **Appearance**, **Your channels**, **Emails** and **Your Alerts**. Everyone has them, whatever their role. All but **My schedule** are under [Your settings](#your-settings). The team's pages are in [Workspace settings](16-workspace-settings.md).

## Signing in

The page **Sign in to Ziffr** opens whenever you are not signed in, with **Try the demo** below the form where your Ziffr offers it. It follows your Appearance.

On hosted Ziffr, **Try the demo** is a button under the form, and **User guide** and the legal links are at the foot of the form. On a wide screen a dark panel beside the form shows what Ziffr does, with a dashboard, a slide and a question with its reply, all with made-up figures; on a phone the form comes first and the panel follows below. A Ziffr that someone runs themselves, and the demo, show no panel.

Where the Ziffr has set it up, a short check against bots by Cloudflare sits above the button; the email link and any other way to sign in work once it has passed. If the check fails or Cloudflare cannot be reached, no link is sent, and a new check appears for the next try.

On a Ziffr that offers **Trial Workspaces**, the page is the same, with one line under the heading: a new address gets an account from the same link, and after signing in you start your trial (see [On a Ziffr that offers trials](16-workspace-settings.md#on-a-ziffr-that-offers-trials)). While all new trials are taken, the page says so instead, and whoever has a trial still signs in to it. A Ziffr without trials has no such line.

On a Ziffr that is only a public demo, the page is called **Try Ziffr**. It has no sign-in, only **Try the demo** and a link to run Ziffr yourself. Everyone there shares the demo. Where its operator lets visitors change it, what you change is seen by every visitor and gone when the demo starts fresh, every 15 minutes after a change; otherwise nothing anyone does there is saved.

| Option | What it does |
| --- | --- |
| **Work email** | The address you sign in with |
| **Send me a sign-in link** | Ziffr emails you a link. Open it, or choose the **Sign in to Ziffr** button in the email, to sign in. It works once, for an hour. | Once the link is sent, the page shows only **Check your email** with the address it went to.
| **Continue with** Google, Microsoft, GitHub or LinkedIn | Shown only for the ways of signing in your Ziffr has set up. Signs you in with that account. |
| **Try the demo** | Opens the demo without an account, where your Ziffr offers it |

Whether the page offers the demo, Trial Workspaces and the check against bots is up to whoever runs your Ziffr, on its [Installation settings](18-installation-settings.md) page; a change there shows here at once.

If the link cannot be sent, the page says why under the button, such as **The link could not be sent. Try again.** or that the check against bots did not pass.

If your account is a [Blocked User](18-installation-settings.md#users)'s, you are signed out everywhere and cannot sign in; ask whoever runs your Ziffr. Where the Ziffr has an [Admin Address](18-installation-settings.md#an-address-of-its-own), its Installation Admins sign in there separately; that page offers no demo, and **Installation settings** in their menu leads to it.

After you ask for a link, the page says "Check your email". For a link that was used or does not work, it says to ask for a new one. After many requests in a short time, Ziffr asks you to wait a minute.

Your address counts as proven when you signed in with the email link or a provider that proves it, such as Google. A proven address is what an email Invitation and Domain Joining check.

After signing in for the first time, you start a Workspace or join one; see [Workspace settings](16-workspace-settings.md#starting-a-workspace).

## Announcements

Whoever runs your Ziffr can put a short line of plain words above every page, for example that Ziffr will be down tomorrow evening for maintenance. It has a small icon, and a warning begins with the word "Warning:". It may end with a link, which opens in a new tab. Choose the cross at its end to dismiss it for this visit; it comes back the next time you sign in, or when its words are changed. A line that is for a running maintenance has no cross: it stays until it is over. If there are more than three, the first three show and **+2 more announcements** (for two more) shows the rest. On a phone a line is cut to one, with an arrow to read all of it, and **+N more announcements** opens the others. In the demo, its own notice (see [The demo](#the-demo)) comes first where visitors may change the demo.

An Owner or Admin of your Workspace can also put a line above every page for the people of the Workspace (see [Announcements](16-workspace-settings.md#announcements)). It looks and is dismissed the same way. The lines of whoever runs your Ziffr always come first, and within each group a warning comes before an info. Guests do not see a Workspace's lines.

A line the operator marked as public is also on the sign-in page, above the form, so that you can read it before you are signed in. There it shows only the words, the link and the level, and has no cross.

## Imprint, Privacy notice and Terms

On hosted Ziffr (the Ziffr you reach at ziffr.net) four links sit at the foot of every page: **Imprint**, **Privacy notice**, **Terms** and **Source code**. They are on the sign-in page, in the app, in the demo and on View Link pages, and each opens in a new tab: the first three Ziffr's own pages, the last Ziffr's source on GitHub. Next to them the footer names the release this Ziffr runs, as "Ziffr" and its number, and links the notes of that release. Where an account can be created, the sign-in page also says "By signing up you agree to the Terms and the Privacy notice." under the button. A Ziffr that someone runs themselves shows none of this and has no setting for it.

## The demo

**Demo Mode** is a visit to a made-up online shop with its own made-up people. Every visitor shares it, and nothing done there reaches a real Workspace. Mostly it is read-only; on a demo that lets visitors change it, what you change is shared and goes when the demo starts fresh (see [Getting started](07-getting-started.md#when-the-demo-lets-you-change-things)). It is the place to look around before you start; see also [Getting started](07-getting-started.md).

### Opening the demo

Choose **Try the demo** on the sign-in page. If you are already signed in, Ziffr first asks **Open the demo?**: nothing you do there is saved, so your own numbers belong in your own Workspace. (A signed-in person only sees this on a Ziffr that is not a demo and nothing else, where the demo is always read-only.) Choose **Open the demo**, or **Stay in my workspace**.

While you are in the demo, the footer of the sidebar shows your menu with **View the demo as**, **Your settings** and **Leave the demo**.

| Control | What it does |
| --- | --- |
| **View the demo as** | The menu's trigger reads "Viewing as" and the Workspace Role you look at, such as "Viewing as admin". Pick one of the made-up people. The demo has an Owner (Sara), an Admin (Ben), Members and a Guest (Greta, an outside bookkeeper who sees only two Metrics and a dashboard shared with her). Ziffr then shows exactly what that person sees and lets you act as them. |
| **Leave the demo** | Ends the visit. You go back to signing in, or to your own Workspace if you are signed in. |

### Demo controls

Some pages have a dashed box marked **Demo controls**. Its buttons show what would happen by itself in a real Workspace, such as answering as the recipient of a message or starting the morning's Prompts by hand. You never see them outside the demo.

### Nothing is saved

This section is about a demo that is read-only, which is most of them. A demo that lets visitors change it says so in the line above every page and is described in [Getting started](07-getting-started.md#when-the-demo-lets-you-change-things): what you change is shared and goes when it starts fresh. In a read-only demo you can open every page, switch between the people and try every button and form, but the demo can't be changed: where something would be saved, Ziffr says "The demo can't be changed." Where this Ziffr offers trials, it adds a link, "Try it with a trial of your own." A form with no place of its own for the answer shows it on a screen headed **Nothing was saved**; **Back** returns to the form.

The simulators on **Connections → Coming in → Replies from people** and in the **Outbox** answer with what would happen, such as "Would be: Recorded", and keep nothing. (Where visitors may change the demo, they record the answer instead, as a real Slack, email or ticket system would, and say "Recorded in the demo"; see [Trying values in a demo that can be changed](07-getting-started.md#trying-values-in-a-demo-that-can-be-changed).) What you tried in the simulator under **Replies from people** stays on the page until you leave it, marked "not saved".

The demo's people keep their names and colours, and the demo sends no email (where visitors may change the demo, what would be sent, such as a request for access or a Question, waits in the Outbox). It has no Access Keys, Feeds or Audit Log.

### The guided tour

In the demo, the **Guided tour** is a card at the top of [Home](07-getting-started.md#home). It shows the next step: **Open** goes to its page. On a phone the card is a compact row: the step's name, **Open** and **Done, next step**, with the explanation hidden. **All steps** lists them:

The tour reads first, because a demo is mostly for looking:

1. **Look at a dashboard**, click a number to see its history and open a widget's menu to **Change view**.
2. **See what others see**: switch **View the demo as** to Anna and to the Guest.
3. **Analyze**: run a Recipe, look at what it finds and open a result's menu to **Add to dashboard**.
4. **Open a deck** and click through its slides.
5. **Capture a value** by answering a Slack Prompt, and send a second one to see the In-period Aggregation. Where visitors may change the demo, the answer is recorded and the dashboard moves.
6. **Define a metric** from the catalog. Where visitors may change the demo, it is saved and everyone in the demo sees it until the demo starts fresh; elsewhere the demo won't save it, which is what a trial is for.

A Guest gets a shorter tour of three steps, since they create nothing: **Look at what is shared**, **Submit a value** and **Answer a question**.

**Done, next step** marks a step done; in the list, the circle in front of a step marks it done, and choosing it again takes the mark off. The card shows how many are done, and goes away when all are. Your browser remembers where you are.

## The sidebar

The sidebar is on every page once you are in a Workspace ([First Steps](07-getting-started.md#first-steps) already shows it before that, with its entries not yet open). At its top is the Ziffr wordmark, which leads home (only the Z mark while the sidebar is shrunk to icons), then the Workspace switcher (your Workspaces, with an Organisation name above them only when you belong to more than one Organisation that holds a real Workspace, and your **Nordwind Demo** Practice Workspace last; it does not list the shared demo; a Workspace with a [Stage](16-workspace-settings.md#stage) has it as a small mark beside its name, here and at the top of each page), then a **Search** field (Ctrl+K), [**Home**](07-getting-started.md#home), Dashboards (it opens your main dashboard straight away when you have one, with the dashboards you pinned under it, or in the demo a few already pinned, see [Pinning a dashboard](12-dashboards.md#pinning-a-dashboard); where visitors may change the demo, your pins and main dashboard are kept in your own browser), Metrics, **Schedule** (with the number of things in **Waiting for you**), Decks, Analyze and one **Workspace** row that opens **Members and Groups**, **Workflows**, **Connections**, **Starter Kits** (for Owners and Admins, and for Members while [My Starter Kits](19-starter-kits.md#my-starter-kits) is switched on; not in the demo, where it stays under Settings) and **Settings** (closed unless you are on one of them). Guests have no **Workspace** row at all, and a shorter menu: **Dashboards** and **Decks**, **Schedule** only while something waits for them (a number to send, a value to approve or a task), no **Home**, **Metrics** or **Analyze** (signing in opens Dashboards). This is only the menu: links to a Metric, from a dashboard or a message, still open it, and what a Guest may see does not change. **Help** (it opens the user guide beside the page, see [Help beside the page](#help-beside-the-page)) and your own menu (**Your settings**, **Plan and billing** for Owners and Admins, **Send feedback** on ziffr.net, **Installation settings** for Installation Admins, and **Sign out**; see [Your settings](#your-settings)) sit at its bottom. The page is a card beside it, and in the demo, **View the demo as** sits in the footer where your own menu is (on a phone, in the bar at the top) and **Leave the demo** with it (on a phone, in **More**), with **Your settings** to look at (read-only, as the demo is; there are no Connected assistants and no Webhooks). Ctrl+B (or the button at the top of the card) shrinks the sidebar to icons; hover or focus an icon to see its name. Details open beside the page instead of replacing it: **Details** on a row of the Metrics list, and **Alert me…** on a Metric's page. On a phone, a bar at the bottom has Home, Dashboards, Metrics, Schedule (with the same count) and More (a Guest's has Dashboards, Decks, Schedule while something waits, and More); Search is the magnifier in the bar at the top; **More** lists only what the bar does not, in three parts with an icon on every row: your pinned dashboards; **Work** (Decks, Analyze); **This Workspace** (a row with the name of your current Workspace, which opens the other Workspaces and **New workspace**; then **Workspace settings**, one row that opens the Workspace's pages with Starter Kits among them; and **Help**, which holds the Setup Guide); and **You** (**Your settings**, **Plan and billing** for Owners and Admins, **Installation settings** for Installation Admins, and **Sign out** last). In the demo, **More** has **Your settings** with the same four pages. Where this Ziffr has switched on showing a phone only the pages that work on a phone, the bar, **More**, your own menu and search list nothing that needs a larger screen (Analyze, Workflows and the Installation pages, for example), and a group with nothing left in it is not shown; on a computer nothing is left out. For how search works, see [Search](#search).

Ziffr works best on a phone once you install it: it then opens from the home screen like an app. See [Put Ziffr on your phone or desktop](07-getting-started.md#put-ziffr-on-your-phone-or-desktop).

Owners and Admins also find **Plan and billing** in their own menu at the bottom of the sidebar (on a self-hosted Ziffr only where the Workspace has a limit on its Metrics). It is described in [Workspace settings](16-workspace-settings.md).

## Your settings

**Your settings**, in the menu under your name (on a phone, in **More** under **You**), opens your own pages with one list beside them: **Profile**, **Channels**, **Emails**, **Alerts**, **Appearance**, **Connected assistants**, **Access Keys** and **Webhooks**. It starts on **Profile**. On a phone the list is one **Section** menu above the page. Guests have no **Access Keys** or **Webhooks**, and the demo has only the first five.

## Help beside the page

The **?** button at the right of the bar above every page (**Help for this screen**; on a phone this place holds a small button with the name of your Workspace instead, which switches Workspace, and Help is in **More**) opens a panel on the right with the part of this user guide that describes the screen you are on: its sections, each with **Read this section**. **Help** in the sidebar (on a phone, in **More**) opens the same panel at the list of chapters instead, the one for this screen first and marked "this screen"; in the panel, **All chapters** and **About this screen** switch between the two. For a Member, the list of chapters also has **Setup Guide**, on top while the Setup line is up and at the bottom after, which brings the guide and its line back; an Owner with a step of [First Steps](07-getting-started.md#first-steps) left finds **Continue setting up** there. Above them is a search box, **Search the user guide**, that looks through every chapter and lists what it finds with the chapter and section it is from. The search runs in your browser and what you type goes nowhere else.

Choosing a section, a chapter or a search result shows that page right in the panel, scrolled to the section you chose; nothing in it takes you off the screen you are on. **Back** returns to where you were, with your search still in the box. Links in the page to another chapter or section stay in the panel too, and **Back** steps back through the pages you read; a link to another website opens in a new tab. **Wider** at the top of the panel makes it about twice as broad for reading (**Narrower** makes it narrow again, and the panel keeps your choice until you close the browser tab); on a phone the panel is always the full width and has no such button. **Open full page** above a page, and **Open the full guide** at the bottom of the lists, open the guide itself in a new tab. **Esc** or **Close** closes the panel and puts you back on the button you used.

## Search

Press **⌘K** (on Windows and Linux **Ctrl+K**), or choose the magnifying glass, and type. Ziffr finds the Metrics, dashboards, decks and Workflows whose names fit what you typed, ignoring capitals and accents, and only those you may see in the Workspace you are in. A Metric that is archived is marked **Archived**, and listed after the ones in use. Results are grouped: **Commands**, **Pages**, **Metrics**, **Tags**, **Dashboards**, **Decks**, **Workflows**, **People** and **Groups**.

**Tags.** Type a word that is one of your Metrics' Tags, such as "finance", and Search offers **Tag: finance (7 Metrics)**, which opens the Metrics list filtered by it. Metrics are also found by their Tags, after the ones whose names fit, and say which Tag matched. You only find Tags that sit on Metrics you may see: a word used only on Metrics you cannot see finds nothing, the same as a word nobody uses. **Other names.** Metrics are also found by their Other names, such as "kcal" for "Calories", after the ones found by name or Tag, and the result says which Other name matched; the same rule holds for Metrics you cannot see.

Two Metrics you can see may have the same name. Their results then say whose each is, in brackets, such as "Support tickets (Ben)", with the period and unit added only where the owner is not enough.

Add a period and Ziffr finds that Metric's value for it: "churn march 2026", "revenue Q3", "visits last week" or, in German, "Besuche KW 46". Ziffr reads the period the way it reads replies, in the Workspace's Answer Languages and with its Fiscal Year (see [Workspace settings](16-workspace-settings.md)). The result, marked **Value**, opens the Period Record: that value, how it came to be, and the Threads about it. A period is only found when it is one of the Metric's own periods ("March 2026" for a monthly Metric, not "2026"), and has begun.

**Pages.** Every page you can open is found by its name and by plain words: "invite" finds Members and Groups, "webhook" finds Webhooks, "approval" finds Actions and Workflows, "retention" and "limit" find Plan. You are only offered pages your role can open; a Guest, for example, is not offered Webhooks or the Audit log.

**People and Groups.** Members and Contacts are found by name and lead to Members and Groups. A Guest finds only themselves and the Groups they are in, never other members.

**Commands.** **New metric**, **New dashboard**, **New deck**, **Paste values** (for those who may create), **Invite someone** (for Owners and Admins), **Record a value for** a Metric you submit (it opens your own form; type "record" and part of the Metric's name), **Switch Workspace to** another of your Workspaces, **Open the demo** where your Ziffr offers it, and **Toggle sidebar** in the new layout.

Opened without typing, Search lists your recent items, the last five things you opened from it, and the commands you may use. The recent items are kept in this browser only, for you alone; your own form links are never kept.

Move through the results with the arrow keys, open one with **Enter**, and close the search with **Esc**. Nothing you type is kept.

Your assistant can do the same: ask it for "churn march 2026" and it looks the Metric and period up before it reads the value (see [Working with an assistant](#working-with-an-assistant)).

## On a phone

On a phone the demo's note is one line, the bar at the top keeps the **?** button next to the Ziffr wordmark and puts the demo's controls on their own row, the guided tour is a card on Home, and everything you press is at least 44 px high, the wordmark at the top and small links such as **User guide** and **Try the demo** on the sign-in page included. The Workspace's Settings pages have one **Section** menu that names the page you are on. On those pages and on your own settings, a field's name sits above the field and each checkbox has its own line. The bar at the bottom fits the screen even on the smallest phones (320 px wide), with its labels a little smaller, and never makes the page scroll sideways.

Installed on a phone, Ziffr opens from the home screen like an app. See [Put Ziffr on your phone or desktop](07-getting-started.md#put-ziffr-on-your-phone-or-desktop).
## The Schedule and your calendar

Open the **Schedule** row of the sidebar (with the number of values due). Its address is `/schedule`; the old `/settings/schedule` still lands on it, and the old Actions page, `/actions`, lands on it. The Schedule is a look-ahead grouped by time, with one headline and one button at the top (see [Actions and Changes](15-actions.md#the-schedule)); what you have to do in the current Workspace has a dot and stronger text. **Waiting for your confirmation** lists any Share Proposals an assistant prepared (see [Actions and Changes](15-actions.md#share-proposals-sharing-an-assistant-prepared)):

| Part | What it lists |
| --- | --- |
| **Late** | Everything late from the last 90 days, the most late first, with how many working days late it is (Saturdays and Sundays do not count) |
| **This week**, **Next week**, **Later in** the month, the next month | What falls on each day from today to the end of next month, soonest first; groups with nothing are left out |
| **No date** | Tasks without a due date, and Questions asked of you, pinned under **Late** |

Each line links to where you do it:

| Line | When it falls | Where it takes you |
| --- | --- | --- |
| **Revenue for October 2026 due** | The value's Due Date, set by the Metric's Workflow, such as the 3rd working day after the month ends. It says when Ziffr reminds you, such as "Ziffr reminds you 2 days before", "the day before" or "on the due date". A Metric without a Workflow has no Due Date: only its last ended period without a value is listed, on the first working day after it ends, marked "no Due Date set". | Your form for the Metric, or the Metric's page if you have no form for it |
| **Approve: Cost for October 2026** | The day you were asked. It is overdue from the day after that period's Due Date. | The Approval |
| **Task: …** | The Task's due date, or under **No date**. A checklist item of a Workflow gives you a Task with its Due Date, named by its words, and shows the Workflow and period in place of a Metric (see [Checklist Tasks](15-actions.md#checklist-tasks)); while you are Away it is in your Stand-in's list. | The Task |
| **Question: …** | A Question the Workflow asked because a value is missing (an Escalation) falls on that value's Due Date. Other Questions are under **No date**. Once the Due Date has passed, or while the submitter is Away, an Escalation also has **Fill in the value…**, which opens the period's page, where the Metric Owner can enter the value for the submitter (see [Filling in a value for someone](10-metrics.md#filling-in-a-value-for-someone)). | The Question |

A value due leaves the list as soon as the value is in. While a colleague is Away on a Due Date, their value is in their Stand-in's schedule, marked "standing in for …", and not in theirs. A value that was already due before the Away days stays in theirs; once the Stand-in has been asked for it, it is in the Stand-in's schedule too while the colleague is Away. Only values of Metrics you may see are listed; an Approval, Task or Question you are assigned is listed even on a Metric you do not see. Values a Feed sends are never anyone's to do.

From a line here your form opens for the newest period you were asked for that still waits, and otherwise for the period running today (see [While a request waits](10-metrics.md#while-a-request-waits)). After recording a value on a phone, the form's **Next** button opens your next value that is due for its own period, and **For** names it (see [The personal form link](10-metrics.md#on-a-phone)).

### Quarters

The Schedule shows one calendar quarter at a time, starting today in the current one: move with **Previous quarter** and **Next quarter**, and **Today** (on a phone, the quarter name opens a list of quarters with Today) comes back. There is no week or month calendar; the quarter's lines are grouped by day, and a stretch with nothing says "Nothing until 14 Dec". Something **Overdue** is pinned above today under **Late**, whichever quarter you look at. Tasks without a due date and Questions stay pinned there too. Your Calendar Link is how you see these dates next to your meetings.

Your assistant can read the same list: ask it "What do I have to do in Ziffr this week?" (see [Working with an assistant](#working-with-an-assistant)).

Owners and Admins can read a teammate's Schedule through the API or an assistant, for example to cover for them. It lists only Metrics they may see themselves. A Task or Question whose Thread is kept to a Group they are not in is still listed, with its date and link, but without its words. Each such read is in the Audit Log, naming whose Schedule it was and for which days; reading your own is not.

### In your calendar

At the bottom of the Schedule, the folded **Add to your calendar** holds your **Calendar Link**. A **Calendar Link** puts your schedule in your calendar app, next to your meetings: each date as an all-day entry, such as "Revenue for October 2026 due" or "Approve: Cost for October 2026", from 30 days back to 90 days ahead. Something late stays on its own date, with "(overdue)" in its title. Entries without a date are left out. Each entry links to where you do it in Ziffr, and the link asks you to sign in. Nothing you do in the calendar changes anything in Ziffr.

| Option | What it does |
| --- | --- |
| **Get a calendar link** | Makes the address, once per Workspace. It is shown this once with **Copy**: copy it straight away. Ziffr keeps only a fingerprint of it, so nobody can show it to you again, not even an Owner. |
| **No names** | Entries then say only what and how many, such as "Ziffr: 2 values due" or "Ziffr: 1 Approval", one per kind and day, and link only to My schedule. Choose this if others can see your calendar, such as colleagues or family. You can switch it later; the address stays the same. |
| **Make a new link** | Makes a new address. The old one stops working at once. Use it if the address reached someone it should not have. |
| **Turn off** | Ends the link at once. |

To subscribe, paste the address:

- **Apple Calendar:** File → New Calendar Subscription. Choose to refresh every hour.
- **Google Calendar:** Other calendars → **+** → From URL, then Add calendar.
- **Outlook:** Add calendar → Subscribe from web, then Import.

Ziffr builds the calendar anew whenever your calendar app fetches it, with what you may see at that moment. Your calendar app decides how often that is: Apple Calendar and Outlook every hour or so, Google Calendar sometimes only once a day.

Anyone who has the address sees what it shows, like a View Link. A link ends when you leave the Workspace, and the Workspace's Owners and Admins can revoke it (see [Calendar Links](16-workspace-settings.md#calendar-links)). The demo has no Calendar Links.

## Your profile

Open **Your settings** and choose **Profile**. Your profile is how others see you in every Workspace you belong to: a change shows in all of them.

Your own [Practice Workspace](18-installation-settings.md#practice-workspace) has a card here too: open it, start over or delete it. While it is still being made, the card and the Workspace list say "being set up" with a spinner, and the card shows the buttons by itself once it is ready; if it stays like this for 15 minutes, you can start it over. Someone whose only Workspace is the Practice one also finds "Try Ziffr first in your Practice Workspace" on First Steps. The page has one card for each matter, each with its own **Save** where something can be saved: **Name and colour**, **Email**, **Sign out**, then [In this Workspace](#in-this-workspace) and [Your limits](#your-limits).

| Option | What it does |
| --- | --- |
| **Name** | Your name as others see it, up to 80 characters |
| **Colour** | One of six colours, shown with your initial wherever people are picked, such as when sharing |
| **Save** | Saves your name and colour |
| **Email** | The proven address you signed in with. It cannot be changed here. If you signed in a way that does not prove an address, it says so. |
| **Sign out** | Signs you out |

In the demo, the made-up people keep their names and colours, the address is made up, and the last button is **Leave the demo** instead of **Sign out**.

### In this Workspace

Under the profile, **In this Workspace** asks one question, **What do you do here?**, with the choices Sales, Marketing, Finance, Operations, Customer support, People and HR, Product and engineering, Management and Something else, or **Not said**. Choose **Save** to keep it. This is your **Business Function**: Ziffr uses it to suggest Starter Kits and who is asked for what, so what it suggests fits your work and not only your company. The Setup Guide's **About you** step asks the same question ([Getting started](07-getting-started.md#the-setup-guide)); answer it there or here.

It is optional and it is yours alone: pick the part you mainly work in, and change or clear it whenever you like. It is kept per Workspace, so you can answer differently in each one you belong to. Only you and the Workspace's Owners and Admins see it (Owners and Admins see it on [Members and Groups](16-workspace-settings.md#members-and-groups)). Other Members and Guests never do, it is not sent to programs or put into Exports, View Links or Snapshots, and it goes when you leave the Workspace. Changing it shows in the Workspace's Audit Log as the old and new choice, which Owners and Admins read. Guests are not asked, and the demo has no such question.

### Your limits

Under your profile, **Your limits** lets you choose how much of this Workspace you want, in this Workspace only. Each field shows what is **In effect** and the range **Allowed**; leave it empty to follow the Workspace, and press **Save** to set or clear it. You can only go lower than what the Workspace allows.

- **Alert messages per person per day**: the most Alert messages you are sent in a day (1 up to what the Workspace allows). After it your Alerts still fire into the list.
- **How far back the overdue list reaches** (7 to 90 days; normal 90): overdue entries older than this are left off your Schedule.
- **Calendar Link: days back** (0 to 30; normal 30) and **days ahead** (7 to 90; normal 90): how far your [Calendar Link](#in-your-calendar) shows events.

Your changes show in the Workspace's Audit Log, which Owners and Admins read. The demo has no limits to set.

### Your Spreadsheet Links

Lists your **Spreadsheet Links** in this Workspace: the private addresses you made with [Use in a spreadsheet](10-metrics.md#use-in-a-spreadsheet). Each shows its name, the Metrics you still see, when you made it and when it was last read. **Revoke** ends it at once; the address itself is never shown again. Guests have this too. The section is missing in the demo and where an Owner switched Spreadsheet Links off.

### Download my data

**Download my data** gives you one file (JSON, a text format) with what this Ziffr keeps about you in every Workspace: your profile and contact details, your roles and Groups, your settings, the values, notes, questions and replies you wrote, the messages Ziffr sent you, your Access Keys, connected assistants and Webhooks (never their secrets), and what you did.

It holds nothing about other people. What you cannot see today, such as a Metric no longer shared with you or a Workspace you left, appears only as a date and what you did. The file itself lists what it leaves out and why.

It asks for a sign-in from the last 10 minutes and can be made three times an hour. Nobody else can get it for you, and no key or assistant can. Without a Workspace, or after a trial has ended, use **Download my data** on the screen you see (in First Steps it is in your own menu, on a phone under **More**). Keep the file private.

### Move your settings

**Move your settings** (on **Your profile**) is a small file of your own settings for moving to another Ziffr: your delivery choices, your Alerts, the names of your Personal Webhooks and Starter Kit Drafts, and which Workspaces and Roles you hold. It has no sign-in method, secret, address or value.

Sign in on the other Ziffr, choose the file and press **Check the file**. Ziffr says what it would do and changes nothing yet; press **Read it into my account** to go ahead. Going ahead only works with the very file that was checked: the confirmation is the digest of this file, so a changed file is refused. That is not proof that you read the report, so read it before you go ahead. Alerts arrive paused and nothing is sent. If an Alert could not be paused, Ziffr takes it back, and if that fails too it stops and says so. Only Workspaces of the same name that you are already in are read (a name that two of your Workspaces share is left out of the file and says so in its left-out list, and is never read), and only email delivery choices are set: connect Slack, Telegram, Teams or WhatsApp there first and choose them again. Webhooks and Drafts are listed to make again by hand. It asks for a sign-in from the last 10 minutes; only you can make or read it.

### Delete your account

If an Installation Admin has asked to delete the account of the only Owner of a Workspace you are in, and that Workspace goes with it, you get an email and a notice at the top of the app. **Download what you own** (also under `/my-data/owned`) gives you your Metrics with their whole history and notes, and the dashboards and decks you own, as one file or one CSV per Metric; as a Guest you get only your own values. You must have signed in within the last 10 minutes, and it is limited to 3 times an hour.

At the bottom of your profile, **Delete your account** removes your sign-in and your details. "Account" here is you, never a Workspace. The card first lists each Workspace you are in and what happens: you leave it, and one where nobody else is an Owner, Admin or Member goes with you (a Workspace you are only a Guest in is never deleted; you just leave it). Once the deletion has started running, **Keep my account** no longer works and says so.

- **If you own a Workspace**, you cannot delete your account yet: the card names it and asks you to make another Member an Owner (Transfer ownership, in the Workspace's members list) or delete the Workspace first. Ziffr never picks a new Owner for you.
- If nothing you are in is shared, deleting happens as soon as you confirm. If a Workspace is shared, it happens 7 days after you confirm; until then everything works, and every page shows the day and **Keep my account**.
- **Confirming** takes a code Ziffr emails to your address (six digits, good for 30 minutes, five tries), even in a fresh session. Only you can ask: no Admin and no key.
- **Erased:** your name, address, phone number, chat handles, sign-in, keys and connections. **Stays:** the values, comments and approvals you gave, shown as "Deleted person"; the Audit Log keeps your name for 730 days; text that copied your name, such as Snapshots and messages already sent. If you said no to Tips or stopped Ziffr's other optional emails, a hash of your mailbox is also kept, so that Tips are not switched on for it again.
- **Emails to your own address:** one when you confirm (the day, **Keep my account**, and a reminder to ask the Owner for a Workspace Export of numbers you want to keep), a reminder the day before, a short note if the deletion could not go ahead because you own a Workspace, and a last note once everything is erased. The last note says only that your account and data are deleted and what remains; your address is kept sealed for it alone and removed once it is sent, or after 7 days. A Ziffr without email sends none.
- The only Installation Admin of an Installation other people use must name another first. The demo has no such card.

## Appearance

Open **Your settings** and choose **Appearance**. The page has three tabs. **User** is yours alone. **App** sets the menu, colours, fonts, corners and logo of Ziffr's own screens for everyone in the Workspace. **Content** sets how dashboards, decks, Snapshots, emails and View Links look. Each tab starts with a line that begins **This changes:**. Guests have the **User** tab only.

On the **User** tab, the **Look** card decides how Ziffr's own screens look to you, including the sign-in page. Pick one of four, each shown as a small preview; the page changes at once.

| Choice | What it does |
| --- | --- |
| **System** | Light or dark, as this device is set. It follows the device when that changes. |
| **Light** | Always light |
| **Dark** | Always dark |
| **High contrast** | Black on white, or white on black when the device is set to dark, with strong outlines and the highest contrast for text |

Below it, the **Colours** card chooses between **Your Workspace's look** (the colours and fonts your Owner or an Admin set on the **App** tab; Ziffr's own where none was set) and **Ziffr's look**. It is yours alone, apart from light, dark and high contrast. High contrast ignores both.

For the two other tabs, see [The App tab](14-decks-and-themes.md#the-app-tab) and [The App Content page](14-decks-and-themes.md#the-app-content-page).

The choice is saved to you, so every device and every Workspace you use looks the same. A browser that is not signed in, such as the sign-in page, uses the choice last made in it, and System before any. In the demo nothing is saved, so the choice stays in this browser.

Dashboards and Decks follow your Appearance too: when it is dark, a [Theme](14-decks-and-themes.md) shows its dark variant, unless the Theme is set to **Always as designed**. Snapshots, View Links and exported files keep the look they were made or shared with, so they can show a light page inside a dark screen.

## Your channels

Open **Your settings** and choose **Channels**. It says where Ziffr reaches you, when, and how you send it numbers. How Ziffr reaches you is yours in every Workspace you are in, the ones you join later too; the rest of the page is about the current Workspace. What is sent by email is chosen on [Emails](#emails), which this page links under **What Ziffr sends by email**. You can only change your own.

### Where you get what

A **Delivery** is one message Ziffr sends you through a Connection. Under **How Ziffr reaches you**, **Send everything to** picks one **Channel** for every kind of message, or leaves it to the team (**Team default**). It applies in all your Workspaces. **Choose by type instead** sets your **Delivery Preference** for each kind; it is open already when your choices differ by kind. A change is saved at once.

If you chose a channel that is not connected in the Workspace you are looking at, a line under the setting says so, for example **In Attio Slack is not connected yet, so messages go by email there.** Ziffr never sends by a channel you have no link for; the message goes by the next choice, and your choice stays as it is for your other Workspaces. Under **Different in** this Workspace's name you can set a choice for this Workspace only; **Use my usual choice here** removes it again. That section is open only where such a choice exists.

| Kind | What it covers |
| --- | --- |
| **Requests for numbers** | Prompts asking you for a value (only by ways the Metric accepts values by, otherwise the first of Slack, Teams, Telegram and email that reaches you), and reminders of tasks that are due. This is the one kind you can give up to three ways, see below |
| **Questions** | Questions someone assigns to you |
| **Tasks** | Tasks someone assigns to you |
| **Replies and updates** | Replies in a Thread, proposed Corrections, decisions and tasks that were closed |

Under **Your channels** you see **Email**, **Slack**, **Telegram**, **Teams** (shown only where whoever runs this Ziffr [set up a Teams bot](16-workspace-settings.md#microsoft-teams)) and **WhatsApp**. Each is **Connected**, has **Connect** (it takes you to **Connections**, where you link your own account), or is **Not set up in this workspace**. The list is about this Workspace (**Connected here**). Only channels connected here can be picked; a choice you made earlier stays visible, marked **(not connected here)**. In the demo every channel is shown as an example.

**Other systems** lists your **Personal Webhooks**, with **Manage**, and offers **Set up a webhook** where the Workspace allows them. A Webhook is not one of the choices above. The ticket system is no longer a choice, because it never sent anything: if you had picked it, the team default applies now.

**Requests for numbers** can go by up to three ways at once, for example Slack, Telegram and email. Under **Choose by type instead**, pick the first way, then **Also by** a second and a third. The order matters: a Prompt goes by every way in your list at the same time, and the first answer on any of them counts. The other messages are updated where the app allows it ("Answered on Telegram: 3" on Slack and Telegram; an email's form link says **Already answered**), and an answer that comes later on another way follows the Metric's In-period Aggregation and is never dropped without a word. Reminders of a missing value go by your first way only, so you are not pinged three times. A way the Metric does not accept answers by, or that cannot reach you, is left out of that Prompt, and the rest still go. Quiet Hours hold every way: a message that waits is not sent afterwards if you answered meanwhile.

If you pick nothing and the team has no default for Prompts, the default is **every way you have connected**: Slack, Teams, Telegram and email, in that order, each only where the Metric takes values by it. Connecting Slack or Telegram adds it by itself; once you pick a list of your own, only that list counts.

Whoever asks you a question can still pick another way for that one message. Owners and Admins set the team default on the Connections page. See [Connecting Ziffr](04-connecting.md) for what each Connection does.

### WhatsApp

WhatsApp is a [preview](16-workspace-settings.md#whatsapp), offered once an Owner or Admin connected the Workspace's own Meta account. Choose **Connect WhatsApp** on **Connections**, then **Open WhatsApp** and send the message as it is within ten minutes. Only you can connect your own number. **Disconnect**, or `STOP ALL` in the chat, ends it.

Picking **WhatsApp** here is your choice alone: Ziffr never turns to it when another way fails, because **Meta charges the Workspace's WhatsApp Business account** (Ziffr adds nothing). Answer by replying, or with a number alone when one request waits. **Stop these** stops requests and reminders there only. Approvals are decided in Ziffr, never on WhatsApp: the message about one asks for no reply and ends with the link to approve or send back.

### Quiet hours

Under **When**, **Quiet hours**, you choose the hours of the night and the whole days (the weekend, say) when Ziffr should leave you alone: from 19:00 until 07:00, and all day Saturday and Sunday. Requests for numbers, reminders, Alerts, Heads-ups and checklist items by message that would arrive then wait, and are sent when your quiet hours end; none is dropped. The times are in the time zone you pick there, or in the Workspace's. A Due Date does not move: only the message waits, so something due on Monday morning may be asked for first thing, when your quiet hours end.

If you set nothing, you follow the Workspace's default, if its Owners or Admins set one (the page says so). **Use the Workspace's default** removes your own. To have none even though the Workspace has a default, set the same hour for **From** and **Until** and no days. You cannot choose all seven days. A message already waiting keeps its time if you change your quiet hours afterwards.

### Away

Under **Away**, pick the first and the last day you are **Away**. The page names your **Stand-ins** and the Metrics each one covers (only Metrics you can see; a Guest is told no names). While you are away, Prompts meant for you go to your **Stand-in**, and the Metric Owner and the Workflow's owner may enter a value for you (marked as entered by them; you are told through your Delivery Preference, and Quiet Hours hold the message). You can replace it with your own until the period is locked. An Approval waiting for you [moves to someone else](11-workflows.md#when-the-approver-is-not-there). The dates are saved as soon as both are set; **Clear** removes them. Owners and Admins can also set your Away dates on **Members and Groups**.

You can also set your own Away dates from your chat with Ziffr in Slack or Telegram, without opening the app. Send one of these as the whole message:

| You write | What happens |
| --- | --- |
| `/away` | Shows your Away dates. |
| `/away tomorrow`, `/away until Friday`, `/away 24 Dec to 2 Jan`, "away until 2 Jan" | Sets them. |
| `/back`, "I'm back", "I am back", "back again", "I'm available again", "not away anymore", "I'm in the office again" | Clears them. |

In Slack, write `/ziffr away …` and `/ziffr back` instead of `/away` and `/back`: Slack keeps `/away` for your Slack status and does not pass it on. German words work too (`/away bis Freitag`, "bin wieder da"). The answer names the dates, says whether your Stand-ins are asked meanwhile and names the Metrics that have none, and has an **Undo** button. A message that only contains such words, or a reply to one of Ziffr's messages, is read as before. Dates that are unclear or past change nothing.

An assistant connected to Ziffr can read your own dates if it may **Read your questions and tasks**, and set and clear them only if you also tick **Set and clear my Away dates** for it. That permission is never ticked for you, and connections and Access Keys made earlier do not have it.

### Send a value

Under **Send numbers to Ziffr**, **Send a value** opens the page for sending a value without being asked (see [Sending a value unasked](10-metrics.md#sending-a-value-unasked)). The Schedule has the same button. It appears where the Workspace has **Quick add** on. You can also send a value unasked in your private chat with the Ziffr app in Slack, Telegram or Teams (see [Quick add](16-workspace-settings.md#quick-add)).

### Send a value by email

Members can get an address of their own for sending a value without being asked. You see this where the Workspace sends and receives email and **Quick add** is on.

1. Beside **By email** choose **Make my address**.
2. Save the address in your contacts. Ziffr shows it only once.
3. Write a new email to it, from the address Ziffr has for you, with a Metric's name or Other Name and the value, such as "Calories 900". One value per line works too.

Ziffr answers at the address it has for you: what it recorded, or what it needs to know. If your mail provider's check of the sender does not reach Ziffr, nothing is recorded yet: you get a link, valid for 48 hours, that shows your words and records them when you confirm. At most 3 such messages wait at once.

- Only the new text of the message counts, not the subject, a signature or quoted words. A forwarded or attached message records nothing.
- Write to the address alone, with nobody else in To or Cc. A message from another address, an automatic reply or a message more than 24 hours old is ignored without an answer.
- It takes up to 10 messages a minute and 200 a day.
- Anyone you give the address to can only send to it; it records nothing for them. If it gets out, choose **Replace address**: the old one stops working at once. **Remove address** ends it.

## Send feedback

In the central version of Ziffr (ziffr.net), your own menu at the bottom of the sidebar has **Send feedback**. It opens a panel beside the page, so you can see what you are writing about. Choose what it is (**A problem**, **An idea** or **A question**), write your words (up to 2000 characters, with a counter under the box) and press **Send feedback**. You do not need an account anywhere else.

Read the note above the button before you send. Your words will be public on GitHub. Your name and your Workspace's data (Metric names, values and the like) are never sent. Ziffr adds only the page you are on, shortened to a plain path, and the version of the app. Do not write anything private. Your feedback is then filed on GitHub without your name.

Under the form, **My feedback** lists what you sent, newest first: its kind, the first words, where it stands (**waiting for review**, **open**, **answered** or **closed**) and the day you sent it. Only you see this list. A few feedback a day are allowed for each person and each Workspace; if the limit is reached, the panel says so and you can try again tomorrow. A Ziffr that someone runs themselves has no **Send feedback** and sends nothing anywhere; the people who run it use GitHub directly. A screenshot cannot be added yet.

When the Ziffr team answers the post that was made from your feedback, the answer is added under your feedback as a message from the **Ziffr team**, the feedback's status becomes **answered**, and Ziffr tells you the way it tells you about Tasks and Questions (in your own Connection, within your Quiet Hours, at most once an hour for one feedback). The message only says that there is an answer, and its link opens **My feedback** in the panel. Choose a feedback in the list to read it as a conversation: your words, the answers from **The Ziffr team** and your replies. The answer is shown as plain text, so a link in it is not clickable: check where it leads before you open it. You never see who on the team wrote it, and the team never sees who you are.

If the team closes the post, your feedback shows **closed**; if they open it again, it shows **open** again. A reply you write in the box under the conversation (shown while the feedback is **open** or **answered**, not when it is closed) is posted to the public post as a comment from "A Ziffr user", with no name and nothing else about you, and your words are public like the first ones were. A few replies a day are allowed for each feedback and for each person; if the limit is reached, the panel says so and you can try again tomorrow.

## The question about Ziffr

Now and then, where an Installation Admin has turned it on (hosted Ziffr does), a small card in the corner asks whether you like Ziffr. **Yes** offers a link to the Ziffr repository on GitHub, where you can star it if you want to; Ziffr tells GitHub nothing about you. **Not yet** asks what is missing, and your words go to the people who run this Ziffr without your name. **Not now** closes it, and it comes back after 30 days, then once more after 60; **Don't ask again** ends it. It never appears while you are looking at a form, in the demo, or on a shared View Link.

## Emails

Open **Your settings** and choose **Emails** to see every kind of email Ziffr sends you and to stop the optional ones. Notification emails and Tips link to it at their foot as **Email preferences**, and so does the welcome email; emails to people who do not sign in (Contacts, invited people, Release List Recipients) have only their own stop link. You can only change your own. The demo shows the page and changes nothing.

Under **Set up elsewhere** are the rules kept on other pages: [Your Alerts](#your-alerts) (also the Workflows that tell you) and Quiet hours on **Your channels**.

Under **Always sent** are the emails that cannot be stopped, each with the reason: sign-in; security; your account, Workspace and plan; work that waits for you; answers to what you did; invitations, shares and release notices (invitations and release notices carry their own stop link); and the one welcome email.

If mail to your own address bounced for good or was reported as spam, this page says that it does not arrive: Ziffr then sends you only the sign-in links and codes you ask for, until an Installation Admin lifts this.

### Requests for numbers by email

You stop them with **Unsubscribe from these emails** at the foot of one of these emails, or your mail app's own unsubscribe button. Questions, tasks and replies keep coming. The link opens a page that asks **Stop being asked for numbers by email?**; nothing stops until you press **Stop asking me by email**. The page that follows offers **Undo** for 30 minutes, which needs no sign-in. Using the old email again later never switches anything back on.

The owners of the Metrics you are asked for are told once (see [Metrics](10-metrics.md#when-someone-unsubscribes)). Nobody can switch your emails back on for you. The owner of such a Metric can have Ziffr send you one email that asks whether you want them again, at most once in 30 days: nothing changes unless you open its link and confirm. The link works once, for seven days, and only goes to the address you unsubscribed from.

On **Emails** you also switch them off and on with **Requests for numbers and reminders**, for the current Workspace. While they are stopped, **Your channels** says **You stopped requests for numbers by email**, and every Metric you send values for says so too, with **Get them by email again**.

### Heads-ups

Under **You can stop these** you choose whether Ziffr shows you the [Heads-ups](13-analyze.md#heads-ups) it notices and whether it also tells you by message. **Heads-ups** (shown under Analyze) is on unless you turn it off; turning it off also stops the messages. **Also send me the strongest ones** is off until you turn it on. Then the strongest Heads-ups you were not told yet reach you by your Delivery Preference for replies and updates, at most 3 in any 7 days, each once (one that ended and came back can be sent again). Quiet hours hold them like an Alert, and one is not sent after you lose sight of either of its Metrics. A message cannot be answered; open Ziffr. An email has a link to stop Heads-ups by message. Leaving a Workspace removes these choices. **Metrics you muted** lists the Metrics you muted from a Heads-up, with **Hear about it again**; only Metrics you can still see are listed. Heads-up choices are yours alone and can't be changed in the demo.

Owners also find **Unused items, once a month** here. It is ticked at first. It is the monthly usage email described under Usage in [Workspace settings](16-workspace-settings.md), and it is one setting for all the workspaces you own, not one per workspace. **Unsubscribe from this digest** at the foot of every such email does the same with no sign-in. Admins, Members and Guests never get the email and do not see the box.

### Tips by email

Under **You can stop these**, **Tips by email** says whether you want Tips: now and then, one short mail about something Ziffr can do that you have not used, more at first and fewer later. It is off until you say yes, here or on the card Home shows once, and only you can switch it on. The one exception: where whoever runs this Ziffr has Tips on by default in trials, it is on while you try Ziffr and, if a plan is bought, afterwards, if you joined the trial after that was chosen, unless you said no before (also with an account you have since deleted) or stopped Ziffr's other emails; it shows off when a trial ends without a plan, and you can say yes here. Switch it off and it stays off. It is one choice for you, in all your Workspaces, and does not change how you are asked for numbers. You see it only where whoever runs this Ziffr has switched [Tips](18-installation-settings.md#tips) on, if you are an Owner, Admin or Member of a Workspace; never in the demo.

A Tip is an email, whichever way you are asked for numbers. The first comes the day after Tips are switched on for you, the next ones a few days apart and then at most every second week. It holds your name, a few words, mostly a short moving picture made with made-up data, one button that opens the screen it is about (the one about bringing in a report also links the public instructions), and nothing about your numbers or other people. Your Ziffr serves the picture itself, and the words are complete without it. **Stop these tips** at its foot (or your mail program's own unsubscribe button) switches Tips off without signing in: the link asks first, then stops Tips and nothing else. You can switch them on again here.

## Your Alerts

Open **Your settings** and choose **Alerts**. An **Alert** is your own standing request to be told when a Metric you see reaches a level; you set one with **Alert me…** on the Metric's page (see [The Metrics screens](10-metrics.md#the-buttons-at-the-top)). This page lists every Alert you hold in the current Workspace on a Metric you can still see, with its condition, the way it is delivered, and where it stands: **waiting**, **fired** (quiet until the condition has been false again) and when it last fired. The page says the limits: the Alerts you may hold in a Workspace (20 unless the Workspace or Installation sets fewer), at most 5 on one Metric, and the Alert messages a day (20 unless set lower, which you can do under [Your limits](#your-limits)).

If you have a **Personal Webhook** (your Workspace allows them and you added one under Your Webhooks), the Alert form has **Also send to** with your Webhooks as tick boxes, none ticked at first. You are still told the usual way; a ticked Webhook also gets an `alert.fired` message, once each time the Alert fires, with the Metric, period, value, target, the condition and a link. It is your own Webhook receiving your own Alert, so only a Metric you see is sent, checked again when the message goes out: if you lose sight of the Metric, pause the Alert, take the Webhook off it, switch the Webhook off or delete it, or the value no longer meets the condition by then, nothing is sent and nothing in the log says so. A Webhook must have ticked the event `alert.fired` to be offered (the form says so beside one that has not), and an Alert on "has no value the day after its Due Date" cannot name one, since there is no value to send. Up to 3 Webhooks per Alert. An assistant or program cannot name a Webhook on your Alert; only you can, here. One exception: an Alert waiting for a value that is not in by its Due Date, on a number [offered by another Workspace](21-offered-metrics.md#like-any-other-number), takes no Webhook.

On a Metric's page, **Alert me…** opens the same list and the form for another Alert in a panel on the right, over the page (on a phone it opens from the bottom); its address ends in `?panel=alert`.

Each Alert has three buttons: **Pause** (or **Resume**), **Edit** and **Delete**. Besides your own pause, Ziffr can hold an Alert back and says why: **you cannot see this Metric now**, **the Metric is archived**, **the Metric has no target now** or **the Metric has no Workflow now**. It resumes by itself when the reason ends (except for no target or no Workflow, which you end by editing the condition). An Alert on a Metric you can no longer see is not listed at all, and nothing is sent for it. Alerts are only yours: nobody sets one for you or sees yours. In the demo the page is read-only.

If a Workflow has a **Tell** step that names you, directly or through a Group, and you can see one of its Metrics, a section **Workflows that tell you** lists that Workflow with **Stop telling me**. A **checklist item** that names you, directly or through a Group, lists its Workflow there as well, whether or not you see its Metrics, and waits out your Quiet Hours like an Alert. After you stop it, none of its Tell steps and none of its checklist items tells you again until you press **Tell me again**; the link at the bottom of a Tell email does the same. Nobody is told when you do.

## Connected assistants

**You → Connected assistants** lists the AI assistants you connected to Ziffr by its address, such as Claude.ai, one card for each: the name it gave itself, until when it works and when it was last used. Under the name is one row for each Workspace it may work in, with a plain sentence of what it may do there (**Reads Metrics and dashboards**, **Reads and sends values** or **Reads and makes changes**) and when it was last used there. With two or more Workspaces, one row has a **Default** mark: the Workspace the assistant reads from when it names none; **Make default** on another row moves it.

**Change** on a row opens a sheet with the same boxes as the connect page: tick what the assistant may do in that Workspace and press **Save**, or **Remove from this assistant** to take that Workspace away from it (the others keep working). The default Workspace can be removed only when one other Workspace is left, which then becomes the default; with more, make another one the default first. Only you, signed in, can widen what an assistant may do or add a Workspace: the assistant itself cannot. **Add a workspace** lists your other Workspaces; pick one and what it may do there (reading to begin with) and press **Add workspace**. This also works for an assistant you connected before it could have several Workspaces: it keeps working without connecting it again. **Disconnect everywhere** (just **Disconnect** with one Workspace) asks once and then ends the assistant in all its Workspaces at once. A row that cannot work says why, for example that the end date has passed or the Workspace is closed for now, and has a **Remove** button. A connection also ends on its end date, and an Owner can end it in their Workspace under **Connections → Going out → Access Keys**, where it shows as a **Connected assistant**: that page lists only the one key in that Workspace, never the assistant's other Workspaces.

### Workspaces an assistant creates

Where this is offered, an assistant with **Create Workspaces** can set up a new Workspace after your yes, with you as its Owner. When you connect it and tick that box, a section **In Workspaces this assistant creates** asks what it may do there: reading, sending values and creating and changing Metrics are ticked to begin with. The same section shows when you tick the box later, under **Change** or **Add a workspace**, and you can change it any time with **New workspaces** on the assistant's card; Workspaces it already made do not change. You are told by email, at most one Workspace a day and three in 30 days can be made this way, and only you can delete it: switch to that Workspace, then open Settings, then Workspace. A program's Access Key with this permission can create a Workspace too; you get an email each time, and the key does not reach it.

### What your assistants did

Where an assistant may act after your yes, Connected assistants lists what it did in the last 30 days. Something that goes to an outside address waits 5 minutes: **Stop** keeps it from leaving. **Undo** takes back what can still be taken back for 24 hours, such as an invitation nobody has accepted. **This was not me** stops and undoes what that assistant did and takes away its permission to act after a yes. Someone who has already joined stays in; Ziffr says who, with a link to Members and Groups, where you remove them. A Workspace it created stays too: the assistant loses its access to it, and Ziffr says where you delete it. Something that could not leave within an hour of its time is not sent, and Ziffr tells you.

### Connecting an assistant

**Connected assistants** also shows how to connect one: the address to add in Claude.ai and other assistants on the web, and the lines for Claude Code and Claude Desktop with an Access Key. Connections only points here.

In the assistant, add a connector with your Ziffr's address followed by `/mcp`, such as `https://ziffr.example.com/mcp`. The page shows the exact address. The assistant opens Ziffr's page **Connect an assistant to Ziffr?**, after you sign in if you are not signed in yet:

| Part | What it is |
| --- | --- |
| **says it is "…"** | The name the assistant gave itself. Any program can give itself any name, so check that you started this from that assistant just now. |
| **you go back to …** | Where Ziffr sends you after you answer. For an assistant on your own computer, a note says that any program there could claim its name. |
| **Which Workspaces?** | Each of your Workspaces with a tick: the assistant works in the ones you tick. Only the Workspace you were in is ticked to begin with. **Select all** and **Clear** do what they say; one connection holds at most ten Workspaces. A **Default** button marks the Workspace it reads from when you do not name one. With only one Workspace this question is left out. |
| **What may it do there?** | One list for all ticked Workspaces: read metrics and their values, submit values, create metrics, change metrics (targets, Target Series, Projections, the Unusual Value check, how values come in and who sends them), read dashboards, build dashboards, [read decks](14-decks-and-themes.md#getting-a-deck-through-an-assistant-or-a-program) and the others listed there. Only reading Metrics and dashboards is ticked to begin with; **Read decks** and [Send decks](14-decks-and-themes.md#sending-a-deck-by-mail) are off until you tick them. The addresses you said a spoken yes is enough for are listed on the same page, **Connected assistants**, each with **Remove**. **Select all** and **Clear** tick or untick the list. Guests cannot let it create anything, and a role that may not make an Access Key in a Workspace cannot connect an assistant there. | **Ask questions and tasks of other people** lets the assistant send a Question or Task about a Metric to a person you name, who is told at once; it is never ticked at first, and the person must be able to see the Metric.
| **All chosen** | With two or more Workspaces ticked, each ticked permission applies to all of them. Press **All chosen** beside it to untick some Workspaces for that permission alone; the button then reads for example **1 of 3 Workspaces**. A Workspace you tick later does not get a narrowed permission. |
| **Allows … permissions in … Workspaces** | What **Connect** would allow, and whether some permissions are narrowed. If it cannot connect yet, this line says why. |
| **Until (the end of this day, UTC)** | The last day it works in all of them, 90 days from now unless you pick another, at most a year. Every change the assistant makes names the Workspace it is for. |
| **Connect** / **Cancel** | Connect makes the connection and sends you back to the assistant; Cancel tells the assistant no. |

Without a Workspace of your own, the page says so: start one, then press Connect in the assistant again.

A connection acts as you, with your current Workspace Role in each Workspace, and sees no more than you do. What it does shows in the Access Log on your [Access Keys](app:/settings/keys) page. A Trial Workspace can have one connected assistant at a time, counted for each Workspace. With several Workspaces ticked, see [Several Workspaces in one assistant](#several-workspaces-in-one-assistant). The demo has none.

### Several Workspaces in one assistant

Connect once: on **Connect an assistant to Ziffr?** tick every Workspace the assistant may use, tick what it may do there (reading to begin with), narrow a permission to some of them if you like, and choose the **Default**. You do not add the connector again for each Workspace.

Then say which Workspace you mean, in your own words:

- "How many orders in Sales?" reads from Sales. Without a name, a question uses the Default.
- "Record 5 orders in Finance." The assistant must name the Workspace for anything it changes. If it has not, Ziffr refuses and nothing is recorded; the assistant should then ask you or try again with the Workspace. An assistant can only change things in a Workspace where you ticked more than reading.
- Every answer says which Workspace it comes from. Check the name when you record something.

The assistant cannot add a Workspace or give itself more rights; you do that under [Connected assistants](#connected-assistants). Remove one Workspace from the assistant there, or **Disconnect everywhere**. A tool the assistant already loaded may not show a Workspace you just added until you start a new chat. With an Access Key on your own computer, an assistant has the one Workspace of the key.

### Working with an assistant

Once Ziffr is connected, as in [Connecting an assistant](#connecting-an-assistant) or with an Access Key on your own computer ([An AI assistant](04-connecting.md#an-ai-assistant)), you ask the assistant in your own words. It looks things up in Ziffr and answers.

#### Ready-made requests

Ziffr offers the assistant a few **Starters**, ready-made requests you pick instead of writing them:

| Starter | What the assistant does | Box it needs to change anything |
| --- | --- | --- |
| **What can I do here?** (`what_can_i_do`) | Looks at your Workspace and explains what it can read, record and build for you, with your Metrics as examples. | none, it only reads |
| **What do I have to do this week?** (`my_week`) | Lists what you have to do in Ziffr this week: values due, Approvals waiting for you, your Tasks and Questions, what is overdue first, each with its link. You can also just ask "What do I have to do in Ziffr this week?" or name other days. Owners and Admins can also ask what a teammate has to do, for example to cover for them; the answer lists only Metrics you may see yourself. It only reads. | none, it only reads |
| **Weekly review** (`weekly_review`) | Tells you which Metrics moved notably, which values are still missing for the last period, anything unusual and what Ziffr has noticed (its Heads-ups), and offers to go deeper on the biggest mover. You can name the period, such as "last week". It only reads. | none, it only reads |
| **How did we do?** (`how_did_we_do`) | Tells you how a period, such as "August", went against plan: the numbers against their targets, the period before and a year earlier, what Ziffr says about the ones that moved most or missed, and two or three next steps marked as the assistant's own suggestion. You can name the period. It only reads. | none, it only reads |
| **Why did it change?** (`why_did_it_change`) | For one Metric you name: its values for the period, the period before and a year earlier, what colleagues wrote in the Thread, and what Ziffr says about it, each Takeaway in its own words and strength. It never names a cause that Ziffr or a colleague did not state. It only reads. | none, it only reads |
| **Will we make it?** (`will_we_make_it`) | Goes through the Metrics with a target and says for each, as the assistant's own reading, whether it is on course, at risk, or cannot be told from these numbers, with what Ziffr says underneath. It only reads. | none, it only reads |
| **How is the close going?** (`how_is_the_close_going`) | For one Workflow and period: how many values are in, what is published and locked, and who is late or has not sent anything, one line each with its link. It sends no reminder. It only reads. | none, it only reads |
| **Answer my open questions** (`answer_my_open_questions`) | Goes through the Questions and Tasks waiting for you, writes a draft reply in your voice from the numbers and sends one only after your yes for that one. An Approval or a Self-check it never answers for you: it gives you the link. | Answer questions and tasks |
| **Get me ready for the meeting** (`meeting_prep`) | For a topic you name: finds the Dashboard or Deck, the numbers and Takeaways behind it and what you may be asked. After your yes it can draft a Snapshot, add a Finding to a Dashboard you name (everyone who may see that Dashboard sees it at once; it reads you the words first) and prepare a mail of the Deck; you press Send in Ziffr. | Build dashboards, Send decks |
| **Tidy my Metrics** (`tidy_my_metrics`) | Finds Metrics nobody has filled for a long time, with nearly the same name, or that nobody is asked for, and proposes a short list. After your yes for each it puts a Metric aside (you can bring it back). Tags and deleting stay in Ziffr. | Create metrics, Change metrics |
| **Record values** (`record_values`) | Takes a sentence such as "3 coffees today, 12 signups this week" and records each number that is clear straight away, then tells you where each went. It asks first where a number, its Metric or its period is unclear. | Submit values |
| **Build a dashboard** (`build_dashboard`) | Proposes one dashboard on a topic you name, from your Metrics and the team's Dashboard Templates, and builds it only once you agree. You get its link. | Build dashboards |
| **Explain a Metric** (`explain_metric`) | Explains one Metric: what it measures, its values over time and where it is heading. It only reads. | none, it only reads |
| **Start tracking** (`start_tracking`) | Sets up a new Metric from a few words. It proposes a name, how often, the unit and when you are asked, with sensible defaults, creates it once you agree, and tells you its link, when you are asked next and who is asked. You can change any of it afterwards. | Create metrics, and Change metrics to name who sends values |
| **Set targets** (`set_targets`) | Takes a sentence such as "budget 5000 a month for revenue in 2027", shows which Metric gets which Target Range, Target Series or Projection for which periods, and sets them once you agree. It can also change when a value counts as unusual. | Change metrics |
| **Share these numbers with...** (`share_numbers`) | Prepares sharing a dashboard with someone by email, or with a person or Group in Ziffr, from what you say, such as "the coffee results for the last 4 weeks with jenny@example.com until 5 December". Nothing is shared until you confirm in Ziffr. | none, it only prepares a Share Proposal for you to confirm |
| **Alert me** (`alert_me`) | Takes a sentence such as "tell me when churn goes above 3 %", shows which Metric and condition each Alert would have and how you are told, and makes them once you agree. Only ever your own Alerts. | Manage alerts, and Read metrics |

Where to find them:

- **Claude.ai** and the Claude apps: press **+** in the message box and look under the connector's name, such as **Ziffr**. Pick a Starter, fill in what it asks for if you like, and send. Left empty, the assistant asks you.
- **Claude Code:** type `/` and look for the commands marked **(MCP)**, such as `/ziffr:weekly_review`; you can also type `/mcp__ziffr__weekly_review`. `ziffr` is the name you gave the server when you added it. You can add a one-word answer after a space, such as `/mcp__ziffr__weekly_review 2026-03`. Claude Code reads each word as an answer of its own, so for anything longer, such as the numbers for **Record values** or **Set targets**, start the command without anything after it and tell the assistant when it asks.

You do not have to pick one. When you ask in your own words, or ask where to start, the assistant can fetch a Starter itself and follow it, using what you already said and asking only for what is missing.

A Starter is only words for the assistant. It can do nothing you could not ask for yourself. The ones that set or build show you their plan and wait for your yes; **Record values** records a clear value straight away (see below).

#### What you can ask

You do not need a Starter. Some examples:

- **Reading:** "What was revenue in March?", "Which Metrics are below their target this month?", "How did weekly signups develop over the last quarter, compared with a year ago?"
- **Recording:** "Record 42 orders for this month.", "I sold 3 coffees today and 5 yesterday.", "Start tracking weekly signups; Ann sends them by Slack.", "Let the CRM Feed send in orders too."
- **Targets:** "Revenue should stay between 40,000 and 60,000 a month.", "Flag orders as unusual when they change more than 25 %.", "Our budget for signups is 500 in January, 550 in February and 600 in March.", "Our forecast says 70,000 revenue next quarter: add it as a Projection."
- **Dashboards:** "Make a dashboard for sales from the one-metric template.", "Add a line of churn to my Customers dashboard."

When you say which period a value is for ("today", "last week", "last month"), the assistant passes your words on and Ziffr works out the date, from your Workspace's own day and the start of its year. "Last week" for a Metric that takes one value a month records nothing: the assistant asks you which month you mean. If your assistant talks to an older Ziffr, it may ask you for the date instead.

**Recording needs no second yes.** When you ask the assistant to record a value, and the number, the Metric and the period are clear ("1233 kcal today"), it records it straight away, reads back the number, Metric and period it recorded, and you can ask it to take it back (see [Undoing a value](10-metrics.md#undoing-a-value)). You can name the Metric in your own words, by its name or one of its Other Names, as long as the connection also has **Read metrics**; only Metrics you send values to are searched. If two or more fit, it shows you them and records nothing until you choose. If none fits, it says so and records nothing; it does not make a Metric on its own. It still asks first for anything unclear, for a value that looks impossible, for a value split into a Breakdown (which cannot be taken back this way), for a new Metric, and before sharing or deleting anything. The assistant is asked to behave this way; some apps also ask you before each action, which Ziffr does not control.

When you give several numbers at once ("3 coffees today, 12 signups this week, trade fair week"), the assistant can record the clear ones in one go. What you say about a value is kept with it as a note. Each value follows its Metric's rules, as if sent alone: you hear for each whether it was recorded, waits for approval or was not recorded and why, and the others go through. Each recorded value can be taken back on its own.

#### What the assistant may do, if you let it

- **Submit values:** record values for the Metrics you submit to. A value follows the Metric's rules like yours: it may wait for an Approval, or be refused in a locked period. When you ask, the assistant can also take back its own latest value for 24 hours ([Undoing a value](10-metrics.md#undoing-a-value)).
- **Create metrics:** create Metrics owned by you. Before it creates one, it asks you how the values should come in (the Metric's **Sources**: web form, email, Slack, Telegram or programs) and who sends them (its **Submitters**), unless you already said. It can also delete a Metric you own, with all its values, when you ask and confirm the Metric's name. That cannot be undone, so leave this unticked unless you need it.
- **Change metrics:** change the **Target Range** (the range a value should be in), the Polarity and the Attainment method, the **Target Series** and the **Projections** of the Metrics you own or are an Editor of. A Projection is only for the current period or a later one. It can also change when a value counts as an **Unusual Value**, in the check of a Workflow you own. That Workflow may be shared by several Metrics, and the change applies to all of them: the assistant tells you which Workflow and how many Metrics before it changes anything. It can also change a Metric's Sources and add or remove its Submitters, up to 20 at a time. Each person it adds is asked for the value at once, the way they chose to be asked, so it names them to you first. Nobody is asked this way more than once a day for a Metric, or five times a day in all.
- **Read dashboards** also lets it read a dashboard's Snapshots; **Build dashboards** lets it take one (a draft until you show it).
- **Build dashboards:** make dashboards, and change the dashboards you may change yourself, not only the ones it made. Every change is in the dashboard's history under its name, so you can restore what came before.
- **Read your questions and tasks** and **Answer questions and tasks for you:** list the Questions and Tasks that wait for you, reply in their Threads, close the ones you asked, mark your Tasks done, and confirm or correct your own value in a Self-check when **Submit values** is ticked too.
- **Build workflows:** make, change and delete **your own Workflows** and their steps. The assistant leaves who approves, and who a Tell step tells, as it is.
- **Manage alerts:** set, change and remove **your own Alerts**, on Metrics you may see, such as "tell me when churn goes above 3 %". An Alert tells only you, through your Delivery Preference, and the assistant cannot make one for anyone else. The same limits apply as in the app.
- **Prepare Promotions:** the assistant can compare two Workspaces you own in the same Organisation and give you the page where you apply the Promotion; it never applies or undoes one. It needs **Read metrics**, **Read dashboards** and **Read decks** too, in both.
- **Propose sharing:** the assistant can propose a share of one of your dashboards for you to confirm; it never shares by itself. Nothing is shared or sent until you confirm it in Ziffr, on the Schedule. It needs **Read dashboards** too.

#### What the assistant cannot do

- It cannot approve a value or send it back, and the connection screen does not offer it: Approval is a person's check. Only a program's Access Key can be given that ("Approve values"). The same goes for creating, renaming and deleting Feeds ("Create, rename and delete Feeds"), which are ways in for values, and for running a Workflow now ("Run Workflows now"), which sends messages to people. The same goes for choosing who approves or who a Tell step tells in a Workflow ("Name who approves and who is told"): an assistant with "Build workflows" can make and change your own Workflows, but leaves their Approvers as they are. Renaming and merging Tags ("Rename and merge Tags") is the same: a merge changes what several people see, so only a program's Access Key can be given it, and the connection screen does not offer it.
- It cannot share anything, manage Groups, or invite, remove or change people, and the connection screen does not offer it: these change who sees what, so a message in a Thread must never be able to talk an assistant into them. Only a program's own Access Key can be given them ("Share and answer access requests", "Manage groups", "Invite and remove people"), and only as far as your role allows.
- It sees no more than you do, and only what you let it when you connected it: if you ticked only reading, it cannot record, change or build anything, whatever it tries. A Guest connects no assistant; becoming a Guest disconnects the ones you had in that Workspace.
- It cannot make, list or revoke a View Link, and the connection screen does not offer it ("Manage View Links"): a View Link publishes data outside the Workspace. Only a program's Access Key can be given that.
- It cannot read the Workspace's usage figures ("Read usage figures"); that, too, is only for a program's Access Key made by an Owner or Admin.
- It never shares anything, deletes a dashboard, makes a View Link, changes who may see what, changes a Metric's name, description, period or Workflow, adds or removes a Workflow's steps, or changes settings.
- Everything it does shows in the Access Log.
- It answers from what Ziffr gives it, but it can still misread a number. Check what it says before you pass it on, and ask it to show the values it used.

## Your Webhooks

**Your settings → Webhooks** (the page **Your Webhooks**) lists the **Personal Webhooks** you added for yourself in this Workspace: an address outside Ziffr, such as your own n8n flow, that gets a signed message when something happens. Yours hears only what you may see here, checked at the moment it is sent, and acts as you: ticking a task off in your own list marks it done in Ziffr as you. Without the Workspace's switch the page says "Your Workspace does not allow personal Webhooks; ask an Owner or Admin" and shows none; an Owner or Admin switches it on under **Connections → Going out → Webhooks** ([Workspace settings](16-workspace-settings.md#personal-webhooks)). Owners, Admins and Members have it; Guests and the demo do not.

You can have three, up to 1,000 messages a day (a trial has fewer, and only public addresses). Type a **name** in the **Add a Webhook** card, the **address**, which must start with `https://`, and tick what it hears, none by default:

- the tasks and questions **given to you or asked by you**: given, changed, answered, done;
- **values** recorded or unusual, for the **Metrics you pick**, up to 50, from those you see. A value waiting for approval is carried only if you may see it;
- **your own Alerts** that name this Webhook (**Also send to** on the Alert).

**Add Webhook** shows the **secret** once. Copy it: the receiver uses it to check each message's signature, and it is not shown again. A task or question it hears also carries its whole text, the value (with the day it was last recorded) and Target of its period, the periods before it, the latest comment in its Thread and the Workspace's name, as far as you may see them then. Each Webhook shows its name, its **Webhook id** with **Copy** (the [Automation Templates](../automations/README.md) ask for it), the address masked, what it hears and, for values, the Metrics picked; a picked Metric you no longer see is counted, never named, and nothing is sent for it. If you picked Metrics you can no longer see, the page counts them and offers **Remove the N Metrics you can no longer see**; nothing is sent for them either way, and until you remove them they come back if you see the Metric again. While your Workspace does not allow personal Webhooks, you cannot change one.

| Button | What it does |
| --- | --- |
| **Change** | Changes the name, the events and Metrics, or the address |
| **Send test event** | Sends a `ping` now, at most once a minute |
| **Replace secret** | Makes a new secret, shown once; the old one still signs for 24 hours, so the receiver can switch without a gap |
| **Switch off** / **Switch on** | A switched-off Webhook gets nothing; switching on again resends nothing |
| The bin icon | Deletes it after asking in a small dialog, also while the Workspace's switch is off |

Under each, **Log** lists its sends of the last 14 days: when, the event, what it is about, the state and the answer. A Webhook that keeps failing is switched off by Ziffr and you are told. An Owner or Admin sees that you have a Webhook, whose it is, the address masked and when it last sent, never what it sent, and can remove it; you are then told who did. It ends when you leave the Workspace. Messages leave Ziffr in clear text over TLS and the receiving system keeps them as it sees fit.
