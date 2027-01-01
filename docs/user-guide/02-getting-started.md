<!-- part: Start here -->
<!-- screens: apps/web/src/app/first-steps/**, apps/web/src/app/setup/**, apps/web/src/components/privacy-statement.tsx, apps/web/src/components/setup-line.tsx, apps/web/src/components/setup-panel.tsx, apps/web/src/components/home-screen-hint.tsx, apps/web/src/app/page.tsx, apps/web/src/app/home-parts/**, apps/web/src/lib/demo-tour-steps.ts -->
<!-- covers: packages/core/src/workspace-profile.ts, packages/core/src/pack-start.ts; terms: Workspace, Starter Kit -->
# Getting started

Here you start your own Workspace, send your first number and find your way around. Read it when you are new, or when you set up a Workspace for your team.

## Where to start

- **Look:** [the demo](https://demo.ziffr.net) needs no account and no installation. For a Workspace of your own, [app.ziffr.net](https://app.ziffr.net) has a 14-day trial.
- **Build for Ziffr:** one command sets up a [developer stack](../guides/self-hosting.md#developer-stack-or-compose-install) with Docker.
- **Run it on your own servers:** [Running Ziffr yourself](../guides/self-hosting.md).

The sections below are for when you have a Ziffr to sign in to.

## Sign in and name your Workspace

1. On the sign-in page, enter your work email.
2. Ziffr emails you a sign-in link. The page shows the address and says **Type the code from your email** (or **Check your email** where the email carries no code). **Use another address** takes you back.
3. Open the link, or type the 6-digit code on that page if the email carries one. A new person lands on [First Steps](#first-steps), which greets you by name and shows its four chapters. Choose **Let's start**, or **Later** (it signs you out; come back whenever you like).
4. **About you:** check your name. You may say what you do, your company and its industry. Ziffr uses this to suggest numbers that fit you, and you can change it later.
5. **Your Workspace** keeps everything together: Metrics, Dashboards, Workflows, Decks and who may see what. You can have more than one, for example one per company or team. Type a **Workspace name**. For example: Northwind.
6. Check the time zone, currency, week start and country under the field. Ziffr reads them from your browser. **Change** lets you pick others, and **Done** closes the choice.
7. Choose **Create Workspace**. You are its Owner and can invite others later.

If a colleague already uses Ziffr, ask them to invite you, so you join their Workspace.

### If you were invited

After you join a Workspace (by invitation, because colleagues at your company's domain let you in, or because someone added you), Ziffr says hello, names the Workspace and asks your name and what you do (a Guest is asked only the name). Then it takes you only as far as your role allows:

1. **Your first value.** If values are asked of you, you can type them in right there (up to six; leave the rest empty). If none is asked and your role may create Metrics, you get the same **New metric** steps as the Owner.
2. **Your first Dashboard.** If your role may create one, you choose how to see your Metric and Ziffr makes a Dashboard that is yours.

Otherwise you can look at the Dashboards shared with you. **Later**, **Finish later** or **Go to Ziffr** ends it, and it is not shown again.

Good to know:

- On hosted Ziffr, a new account starts a trial of its own: the sign-in page says "New here? The same link creates your account." A Ziffr that somebody else runs has no trial.
- Moving from another Ziffr? **Coming from another Ziffr?** starts from a [Workspace Export](25-workspace-settings.md#from-a-workspace-export) (on a Ziffr you run yourself).
- A trial says after how many days it ends, and whether it is then deleted or kept.
- On hosted Ziffr, the form says which [Organisation](25-workspace-settings.md#organisation) the Workspace joins. It asks **Which Organisation?** only if you can choose between two or more. If colleagues at your company's domain already have a Workspace you may join, you also see **Ask to join** (see [Asking to join](25-workspace-settings.md#asking-to-join)).
- On hosted Ziffr you get one email, **Welcome to Ziffr**, shortly after you join: your next step, where to find help, links to your channels and email preferences and, for the Owner of a trial, its length, limits and end. A colleague who joins by invitation gets a shorter one. Guests get none.

### A partner's sign-up link

On hosted Ziffr, a partner may give you a sign-up link with their code in it. The sign-in page and **Your Workspace** then say which code you came through. When you press **Create Workspace**, the code is noted once on your new Organisation, so the partner is credited. It cannot be changed later, it is only added to a new Organisation, and it gives the partner no access to your Workspace or your numbers. The partner sees the day you signed up and whether you have a paid plan, not your name. The code is noted only if you create the Workspace within a week of your first sign-in, and it travels in the address: if you left **Your Workspace** before creating it, sign out and open the partner's link again. If you would rather not have it noted, open Ziffr without the code before you sign up.

## First Steps

First Steps is the guided start of a new Workspace, in four chapters, about two minutes, also on a phone. A bar above each screen shows where you are. A finished **About you** or **Your Workspace** can be opened again from the bar.

If you signed up without a name (with an email address only), one screen asks first what to call you. It is saved to your profile, and **About you** does not ask again. If your sign-in brought a name, **About you** shows it so you can correct it. People who are invited see the same screen.

| Chapter | What you do |
| --- | --- |
| 1 **About you** | Your name (unless just asked) and, if you like, what you do, your company and its industry |
| 2 **Your Workspace** | Name it and create it |
| 3 **Your first Metric** | Create it, choose where its numbers come from, and send the first one if that is you |
| 4 **Your first Dashboard** | Choose how to see your number and get your Dashboard |

Someone who starts one more Workspace begins at chapter 2.

Before the Workspace exists, your answers are kept in this browser only. Reloading brings them back; another device starts again. What you answer stays in your Workspace and is sent to nobody else.

**Start it with your assistant instead.** Where assistants may act after your yes, you can connect an assistant before you have a Workspace of your own (your Nordwind Workspace does not count, and no assistant reaches it). The screen it opens says so: tick **Create Workspaces**, choose what it may do in the Workspace it makes, and select **Connect**. Until then it can do one thing: read back a Workspace, and make it after your yes. You are its Owner and get an email. This works only while you belong to no other Workspace. First Steps lists the waiting assistant, and **Disconnect** there ends it.

If you are the only Organisation Admin of an Organisation and have no Workspace of your own, a line above First Steps says so, with **Name another Admin**. It leads to **Download my data**, where you can do that. See [Your settings](28-your-settings.md).

First Steps sits inside Ziffr's usual frame: the [sidebar](28-your-settings.md#the-sidebar) on a computer, the bar at the bottom on a phone. Until your Workspace exists you cannot open the entries. **Help** opens the user guide, and your own menu (on a phone, **More**) has **Sign out** and [**Download my data**](28-your-settings.md#download-my-data).

### Your first Metric

A Metric is one number you follow over time. This chapter is the same three steps as **New metric** ([Metrics](03-metrics.md)): **Measure**, **Describe** and **Get numbers**. Only calculated Metrics are left out, as there is nothing to calculate from yet.

Under **Or start from a suggestion** the numbers and sets fit what you said under **About you**; if you left that empty, they are general ones. Choose a ready-made number such as **Revenue**, or take a whole set. A set is a [Starter Kit](23-starter-kits.md): choose it, look at the preview, **Use this set**, and follow its [guided set-up](23-starter-kits.md#use-this-starter-kit). Nothing is installed before you confirm.

In **Get numbers** you say where the values come from:

- **Someone sends it.** Pick who is asked. If that is you, you can type **This period's value** right there, so your Dashboard has something to show. Leave it empty to send it later. You can also add people who have no account yet, by name and email (Owners and Admins, **Add another person**): under each, a line says what happens to them when you save, and whether they [join as a Member or a Guest](10-metrics.md#who-joins-as-what).
- **From a spreadsheet.** An Excel file or a live Google Sheet.
- **From a system.** A Feed, with its key, a template or code, and a check that the first number arrives.

Each way to connect can be left for **Later**. **Not now**, before there is a Metric, leaves First Steps.

### Your first Dashboard

Ziffr greets you and shows your number three ways: **Big number**, **Line over time** and **Bars**. Choose one and select **Create my Dashboard**. It takes the Metrics you own or are asked for (up to six), is named after your Workspace and is yours; you can change it and add to it at any time. With values in three or more periods, all three draw your own numbers. With one or two, **Big number** shows yours and the others show example figures; with none, all three do. Examples are grey and marked "Example, not your numbers". They are only a picture on your screen: Ziffr does not save them, and your Dashboard shows your numbers only.

If you send the Metric yourself, **Add earlier months** (or weeks, quarters, years or days, as the Metric is) lets you type a few past values, or paste a column from a spreadsheet into the first field, and select **Save these values**. They are checked like values from [Paste history](11-adding-values.md) and the previews redraw with them.

That finishes First Steps. Chat apps and email come afterwards, from the [Setup Guide](#the-setup-guide).

### From here on

However you finish First Steps, or leave them once there is a Workspace with one of their buttons, a last screen comes first. It says that you add new numbers under **Metrics** and new dashboards under **Dashboards**: in the menu on the left on a computer, in the bar at the bottom on a phone. Its button goes on to where you were heading.

In a trial it is also the one place in First Steps that speaks of it: that you are on a free Business trial, how many days it lasts and the day it ends, how many Metrics, people and messages a day it holds, what is included (with [Release Lists](21-release-lists.md), if the trial has them), and what follows. It also says that someone outside your company's email domain whom you name to send values is written down, and asked once you have sent one value of your own, so that trials are not used to send unwanted mail. You can continue on a paid Business plan and keep all features, or, where the Workspace is kept, on Free. Where it is not kept, the screen says until when you can download your numbers before it is deleted. **Compare plans** opens in a new tab: the plans inside Ziffr if you may buy one, else the plans shown on ziffr.net. The trial's line and the [Upgrade box](#the-upgrade-box) are not shown while you are in First Steps.

Someone who [was invited](#if-you-were-invited) and may add numbers sees the screen too, without anything about a trial or plans.

### Leaving and coming back

- **Not now**, while there is no Metric yet, and **Finish later** afterwards show the last screen ([From here on](#from-here-on)) and then open Ziffr. Choosing a place in the sidebar or the bar at the bottom opens it directly.
- If you closed First Steps without doing either, Home leads you to it once.
- While it is open, Home shows it in the **Next step** card, with **Continue**, and a small button that hides the card. No other page repeats it.
- Coming back once there is a Metric opens **Your first Dashboard**; before that, the step you were on.
- After you connect a GitHub repository, Home says that its values are on their way until the first ones arrive (Owners and Admins).
- **Continue setting up** in **Help** brings you back, also after you hid the card.

### Who gets First Steps

| Who you are | What you see |
| --- | --- |
| Someone who makes a Workspace, the first or one more (**New workspace**) | First Steps, one for each Workspace. **Back to Home** under the screen takes you back. |
| Someone who becomes an Owner of that Workspace while a step is still open | The same, and Home leads them to it once. |
| An Admin | Home, with the [Setup Guide](#the-setup-guide) one tap away in the **Next step** card. |
| Owners and Admins of a Workspace made before First Steps, or imported from a Workspace Export | Nothing. |
| Someone who joins a Workspace, by invitation, company domain or otherwise | The short start under [If you were invited](#if-you-were-invited), once. |
| The demo and a Nordwind Workspace | Never. |

In a trial, **New workspace** first says whether you can make another. One trial holds [three Workspaces](25-workspace-settings.md#three-workspaces-in-a-trial): the page names the day the new one ends, or says why you cannot make one, with **Back to Home** (with no Workspace yet, use **Sign out** in your own menu) and any Workspace you may ask to join.

## Your Nordwind Workspace

A **Nordwind Workspace** is a private Workspace of your own to try things in before doing them for real. It is named **Nordwind Demo** and holds a copy of the demo company, Northwind: Metrics with their history, dashboards such as **Weekly numbers**, decks and made-up people. Nothing leaves it, and it does not count towards any limit.

Ziffr makes it at your first sign-in, in the background. To open it:

1. Open your own menu at the bottom of the sidebar and choose **Your settings**.
2. Choose **Profile**, then **Practice with example data**.
3. Choose **Open it**. You land on its Home. You can also pick it in the Workspace switcher.

If the section shows **Make a Nordwind Workspace** (you deleted yours, or none was made), choose it. **Start over** gives you a fresh copy, and **Delete** removes it. Both ask you to confirm.

What would be an email or a chat message arrives in its [Inbox](app:/inbox), with the tabs **Email** and **Chat**. On that page, **Show me** buttons such as **Give me a Task** or **Ask me a Question** make a made-up person do something so you see it arrive. [Nordwind Workspace](29-installation-settings.md#nordwind-workspace) says what else differs.

If your only Workspace is your Nordwind Workspace, First Steps also offers **Try Ziffr first in your Nordwind Workspace**.

## Home

**Home** is the page Ziffr opens on, for every role. It answers one question: what needs me now. Your main dashboard opens from **Dashboards**.

To give a value or close a task from Home:

1. Look under **Waiting for you**, or tap the "waiting for you" line under the heading.
2. Choose the button on the row, for example **Reply** or **Mark done**.
3. Type your answer or value and send it. The row says what happened, then leaves the list.

To choose your numbers: **Choose numbers** opens **Metrics**; open a Metric and pin it ([Pin to Home](10-metrics.md#pin-to-home)).

What is on the page:

- **Next step.** While you are getting started, a card names the one thing to do next. In the demo it leads through the guided tour: **Open** goes to the step's page, **Done, next step** ticks it off, and **All steps** lists them. Your browser remembers which steps you ticked. The card is gone when everything is done.
- **Before there is any Metric**, Home greets you, asks what your Workspace should keep an eye on and offers one next step: **Add your first Metric**. Choose an example tile (**Revenue**, **New customers**, **Open tickets**) to open the form with that name filled in, or **Take a ready-made set** (a Starter Kit, for those who may add one). A drawing shows what Home looks like once values arrive, marked **Example**, with no numbers in it. Below, Home says what comes next: you or a colleague send the value. A Guest sees that no Metric is shared with them yet. There is no **Choose which Metrics show here** and no link to the Schedule until there is something to choose or see.
- **Waiting for GitHub** shows while a repository you connected has sent nothing yet, with **Show me how**. It goes away when the first values arrive.
- **Key Metrics** come first: up to six cards (two Ratings share one), three to a row on a wide screen, two on a medium one and one on a phone. They are the same widgets as on a [dashboard](17-dashboards.md), a little smaller and without the menus (a pinned card has a short [menu of its own](10-metrics.md#pin-to-home), and a speech bubble where there are open questions, tasks or notes you may see), and Home picks the view for each Metric: [Is it unusual?](17-dashboards.md) (a line over its usual range) once a number has at least 8 periods of values, else a line; bars for a number whose values add up (such as revenue); a gauge with its comparisons and target for a percentage with a target; and a Goal tile for a Rating. The first pinned Rating that is checked in weekly shows **Progress against target** instead: one bar for it and one for the next pinned Rating, each its latest value against its target. Line and usual-range cards show the last 12 periods. The cards say little: a bar or usual-range card writes the latest value above its chart, an Is it unusual? card writes one line under it (such as "Usual 45–52 € · since Aug 26", the month from which the level or trend changed), and the explanations stay on the Metric's page. Click a card to open the Metric; the Progress against target card opens the first Rating. They are the Metrics you pinned ([Pin to Home](10-metrics.md#pin-to-home)). Without a pin they are the Metrics you own, most recently updated first; if you own none, the section is headed **Recently updated** and shows the six Metrics you may see that were updated last. A Metric shows before its first value too. **Choose which Metrics show here**, under the cards, opens the Metrics list, where you open a Metric and pin it; it is there once there is a Metric to choose. Home shows only Metrics you may see.
- A line under the heading says how many things are **waiting for you**, how many of them are **late**, and how many are **worth a look**. On a phone that line is all Home says about them: tap it to open the [Schedule](14-actions.md), where you do them.
- On a wide screen **Waiting for you** follows Key Metrics with the three most urgent rows and **See all** (a link to the Schedule). The Schedule shows every row above its days, with the same buttons; the number beside **Schedule** in the menu is this count. It holds values due today or late (values for days still ahead are not waiting, and are not counted), approvals, Tasks and Questions given to you, and answers to your Questions waiting for you to close. Values due together for the same period are one row ("2 numbers for October 2026") that counts as that many things, and its numbers are links to each form. Each row has one button. On a row of one number you have your own form link for ("Give it") or two or more ("Give both", "Give 3") it opens a form below the row with only that row's numbers, without leaving the page: type a value in each field you can give now and press **Send**; a number that is refused stays with its reason, and the others are kept. The answer ("Recorded 5 for …") stays on the row with **Undo** for 12 seconds before the row leaves the list. On an approval, **Approve** first says which Metric, period and value you are about to approve, who submitted it and why it waits; **Approve this value** then approves it, and **Cancel** leaves it. **Send back** on the row opens a box, **What should they check?**, right there: write what looks wrong and choose **Send back**, and the submitter gets your words. **Correct the value** opens the Approval page. Ziffr checks again that the Approval is yours and that the value is not your own, and an approval cannot be undone. A Task given to you has **Mark done**, and a Question given to you has **Reply**, which opens a box right there: write your answer and choose **Send reply**. An answer to a Question you asked has **Close**, to close it, and **Reply**, to answer again. Each of these rows also has **Open**, which opens the Action page; its back link returns here. Ziffr checks again that the item is yours and that it may be closed by hand (an approval is decided with its own buttons), and says on the row when it refuses. Two or more held values of one Metric are one row with their count and who sent each; **Approve all** and **Reject all** decide the values shown, and a value that changed meanwhile is left and said so. Every other row opens the screen where it is done. While someone is Away, their items are on their Stand-in's Home, marked "standing in for". You see only your own items, and only about Metrics you may see.
- **Tips.** Where whoever runs this Ziffr has switched [Tips](29-installation-settings.md#tips) on, Home asks you once, after your first value, under Waiting for you: "Want a few short tips on what else Ziffr can do?" **Yes, send me tips** or **No thanks**: either answer puts the card away for good, and you can change it under [Emails](28-your-settings.md#tips-by-email). Tips come by email, more at first and fewer later. Owners, Admins and Members are asked, never Guests, and the demo asks nobody. Where whoever runs this Ziffr has Tips on by default in trials, as ziffr.net may, the people of a running trial are not asked: the sign-in page, the invitation page and First Steps say that tips will come, and you can stop them at any time.
- **Stuck with others** is for Owners and Admins only, under the line "On numbers you are responsible for". It lists who is late with, or owes today, a number of a Metric you own yourself, and how late ("Ben Weber, Win rate, 12 days late"), most late first, five at most. **Ask again** sends the request once more by the way that person asked to be reached, with the usual limits and stops; then the row says **Asked just now** and the button waits ten minutes. A person who stopped requests for numbers is not asked, and the row says so. It is not counted. **See all in Schedule** appears after five rows. Members and Guests do not get this section, and in the read-only demo the button is left out.
- **Worth a look** is not counted and asks nothing of you. It shows, at most three of each, a Metric you own that missed its target in its latest period, an Alert of your own that fired, and your Heads-ups. **Look** opens the Metric; for a Heads-up it opens [Analyze](19-analyze.md#heads-ups) with its question answered (on a phone, a Heads-up about one Metric opens that Metric instead). **Dismiss** takes a missed target or an Alert off your own Home only; nobody else sees that you did, and a new miss or a new firing shows again. A Heads-up has **Not useful** instead, which says it is not wanted. In the read-only demo only **Look** is offered. On a phone it shows the first item, and **N more** opens the rest. The section is left out when there is nothing to show, and it shows only Metrics you may see.
- When a colleague asks you to take over billing for an Organisation, Home shows a card at the top with that question and **Accept** and **Decline**. Nothing changes until you answer.
- When nothing waits, the line under the heading says **Nothing needs you now** and links to the Schedule, where the days ahead and everything else you were asked are.

## The Upgrade box

On hosted Ziffr, the Billing Owner of a Workspace sees a small box at the foot of the menu, above **Help**; on a phone it is the first row under **More**. On a trial it says **Free trial** and how many days are left; on a Workspace without a Plan, on the limit every such Workspace has, it says **Free** and how many of its Metrics are used. **Upgrade** opens the plans inside Ziffr, the ones **Change plan** shows under [Plan and usage](25-workspace-settings.md#plan-and-usage). Nobody else sees the box, and it is gone once the Workspace has a Plan or the Organisation has a paid plan.

On a trial the box takes the place of the trial's line above the page: on a wide screen that line comes back only to say that one of the trial's limits is reached, and **Try it**, **Download your values** and **Workspace Export** are on the [Plan](25-workspace-settings.md#plan) page. On a phone, where the box is inside **More**, the short line stays.

## Update available

On a Ziffr your company runs itself, **Update available** shows at the bottom of the menu (above **Help**; on a phone under **More**) when a newer version is out. Choose it to see **What's new**. An Installation Admin also gets the command that updates; everyone else is asked to ask their administrator. It stays until Ziffr is updated. ziffr.net never shows it.

## The Setup Guide

The **Setup Guide** is one short list of steps for an Owner, Admin or Member (not a Guest):

| Step | What you do | Who |
| --- | --- | --- |
| **Your first Metrics** | [First Steps](#first-steps). It cannot be skipped. | The Owner of a new Workspace |
| **About you** | See what the Workspace says about the business, and answer **What do you do here?** | Everyone listed |
| **Ways in and out** | See how numbers reach Ziffr and choose how you are asked. | Everyone listed |
| **Connect a chat app** | Link Slack, Teams, WhatsApp or Telegram. Optional. | Everyone listed |

It lives on the page **Set up your account** ([open it](app:/setup)). Each step shows **Done**, **Skipped**, **To do** or **Comes next**. **Go to Ziffr** leaves at any time; the guide never blocks the app. A step is ticked from what you have really set, never from a box. Skipping is the only thing a click stores, and your skips are your own.

On a phone, the bar is one line with one part per step; tap a part to open it. The first time, one short note says Ziffr was written with the desktop in mind and Dashboards are tuned for phones. **Continue to set up** and **Skip** both go on, and that browser does not show it again.

### About you

1. Choose your answer under **What do you do here?** (or leave **Skip this question**).
2. Choose **Save and go on**, or **Skip** to skip the step.

Your answer is your **Business Function**, so Ziffr can suggest Starter Kits and who is asked for what. It stays in this Workspace and is not sent to Ziffr's makers or anyone else. Owners and Admins see your function; other members do not. (On hosted Ziffr, ziffr.net runs the database.) Change it later under **Your settings → Profile**.

### Ways in and out

**How can you send numbers?** shows one card per way, with its state:

| Way | What the card says | What you can press |
| --- | --- | --- |
| **Web form** | Every request carries a personal link that works without signing in. Always ready. | Nothing to set up |
| **Email** | Ready where this Ziffr has a mail server, and whether replying with the number works too. | **Send me a test** |
| **Slack** | Ready once an Owner or Admin connected a Slack workspace; until then it says whom to ask. | **Link my Slack account** (if your Slack address differs), **Send me a test** |
| **Telegram** | Off until an Owner or Admin turns it on, then ready once you connect your own. | **Connect my Telegram**, **Send me a test** |
| **Paste** | Paste rows from a spreadsheet. | **Try it** opens [Paste values](11-adding-values.md#paste-values-from-a-spreadsheet) |

**Send me a test** sends one [Test Message](06-connecting.md#send-yourself-a-test-message) to you, and the card says whether it was sent, is waiting, or stayed in the **Outbox** and why. Over a limit, it says when to try again. A way that cannot work here says so, with a link to how to add it, and has no button. **More ways** links to Access Keys, connected assistants, Feeds, sending values and Webhooks.

**How should you be asked?** is your own choice: **Ask me by** takes up to three of the ways that work here, in order. The step ticks once you saved a way that works, or a test was sent. **Skip** and **Go on** move on.

Owners and Admins connect the chat apps and other ways for the whole Workspace under **Workspace → Connections** (see [Connections](27-connections-and-data.md#connections)).

### Connect a chat app

**Link my chat app** opens your own channels. **Set up chat apps for the team** opens **Connections**. **Skip for now** skips the step.

### The Setup line and opening by itself

The guide does not open by itself. Someone who joins a Workspace lands on Home, and the **Next step** card leads to the guide. An invitation that knows how many numbers you are asked for says so ("You are asked for 7 numbers."), never which ones.

While steps are left, a thin line above every page says how far you are, for example "Setup: 1 of 4 done. Next: About you."

- **Continue** opens the steps beside the page, with **Skip** next to those still open. Choose a step's name, or **Open the Setup Guide**, for the full page.
- **Hide the Setup Guide** puts the line away, for you and in this Workspace only.
- To bring it back, choose **Setup Guide** in **Help** (on a phone, **Help** is in **More**).

The line goes by itself once every step is done or skipped. A skipped step counts as done for the line, but is not ticked. What **About you** in First Steps or in your start after joining already asked is not asked again: if you left **What do you do?** empty there, the step counts as skipped.

### Reminders to finish

If steps are left, Ziffr reminds you at most three times in all: from the second day after you signed up, a line on Home and a small card, with **Continue**. The card never comes in a visit where Ziffr asks whether you like it. On hosted Ziffr, two friendly emails follow after 2 and 7 days, each with a one-click stop link. **Don't remind me** stops every reminder, in the app and by email, and finishing stops the emails. Guests, Contacts and the demo get none, and neither does anyone who signed up before reminders were switched on. On a self-hosted Ziffr the emails follow the same switch as the Welcome email and need working mail.

### Where to start when there is nothing yet

While there is nothing to look at yet, each page offers its own first step:

| Page | What you can choose |
| --- | --- |
| **Home** | The **Next step** card, **Choose what to track**, with **Continue** and **Hide** |
| **Metrics** | **New metric**, **Start from a Starter Kit** |
| **Dashboards** | **New dashboard**, **Browse the Gallery** |

A Guest with nothing shared sees "Nothing has been shared with you yet".

### In a trial, in the demo and on a Ziffr you run

- **A trial** on hosted Ziffr starts with the same First Steps, within its limits. See [Starting a Workspace](25-workspace-settings.md#on-a-ziffr-that-offers-trials).
- **The demo** has no First Steps, guide, line or redirect. Its guided tour is its own.
- **On a Ziffr you run yourself**, First Steps is the same and needs nothing hosted: Ziffr's own Starter Kits come with it, and the ways follow this Ziffr's settings (see [Installation settings](29-installation-settings.md) and the [self-hosting guide](../guides/self-hosting.md)). Without a mail server you type your first value in.

## Look around the demo first

No account is needed.

1. On the sign-in page, choose **Or try the demo first**. It opens a made-up online shop with nine people. Its numbers move with today's date.
2. Use **Viewing as** in the sidebar's footer (on a phone, in the bar at the top; **Leave the demo** is under **More**) to see Ziffr as a different person, such as the Owner, an Admin or the Guest. Each sees different numbers, and the Guest has no buttons for creating anything. Most people open on a dashboard of their own job: Sara the founder (board meeting), Anna (sales), Mia (finance), Ben (operations), Tom, Lena and Jonas (customer support) and Priya (People).
3. Follow the **guided tour**, the card at the top of [Home](#home): a dashboard, what each person sees, an analysis, a deck, then sending a value and describing a Metric.
4. When you are done, choose **Leave the demo**.

The monthly numbers go back three and a half years and the weekly ones three years, with a December peak and links worth finding (support tickets before refunds, a campaign that lifted new leads), so every analysis shows a real result. Every Metric has Tags and a description, and some are calculated from others.

On most Ziffrs the demo is read-only: nothing is saved and nothing is sent. A line above the page says "This demo is read-only: look around as anyone. Nothing you do is saved and nothing is sent." On a phone it is one line: choose the arrow to read all of it, and "+N more announcements" for any others. The cross at its end hides it for this visit. Where something would change, Ziffr says "The demo can't be changed." Where this Ziffr offers trials (only hosted Ziffr), that line and each refusal link to one of your own, where email, Slack, Telegram, the API and assistants work for real (see [Starting a Workspace](25-workspace-settings.md#on-a-ziffr-that-offers-trials)).

A public demo has no sign-in at all. It may also be set up so that you can try the work yourself; the line above the page then says it is a shared demo that anyone can change.

### When the demo lets you change things

Only a Ziffr that is a demo and nothing else can do this, and only where the person who runs it switched on **Visitors may change the demo** (off by default; see [Installation settings](29-installation-settings.md)). A demo that sits beside real Workspaces, such as the one on app.ziffr.net or on a company's own Ziffr, is always read-only, so that nobody ever writes into a database that holds real numbers.

- **It is shared.** Everyone in the demo uses the same made-up company. What you change, every other visitor sees, and what they change, you see. So do not type anything private or anything you would not want a stranger to read, and know that everyone viewing as Sara is the same Sara.
- **It starts fresh every 15 minutes after a change.** Every quarter of an hour (at 10, 25, 40 and 55 past) the demo goes back to how it started, but only if somebody changed it since the last time; a demo nobody touched is left alone and starts fresh once a day. What anyone made or changed is then gone. The announcement above every page ("This is a shared demo that anyone can change. It resets every 15 minutes after a change, so what you make here disappears. Nothing you enter leaves this demo.") ends with a countdown ("Resets in 9 min."), says "Starting fresh." right after, and a dashboard or deck of the demo's own that you had open follows you to its new version. If you were looking at something a visitor made, it is gone: go back to the list.
- **Nothing is sent and nothing leaves the demo.** No email, Slack or Telegram message goes out, no Webhook is called, no page is published and nothing reaches a real Workspace. What would be sent waits in the **Outbox**.
- **The demo's own examples stay as they are.** The Monthly overview dashboard, October in short, the latest weeks of Weekly numbers, the demo's decks and the examples on the sign-in page cannot be changed ("Everyone sees this one as it is. Make your own to change it."). You may change the numbers, layout and settings of other things the demo came with, but not their names and descriptions ("Everyone sees this one's words as they are. Make your own to name it.").
- **Words you write are plain.** Names, descriptions, questions and replies are short plain text: no web or email addresses, no markup and no hidden characters. Every other visitor sees them as you wrote them until the demo starts fresh.
- **There are limits.** The demo holds only so many things of each kind, and each visit, each network address and the whole demo may make only so many changes before the next fresh start. When you meet one the demo says why and when it starts fresh ("You are going fast. Try again in a minute.", "You have made a lot of changes. Try again when the demo starts fresh.", "The demo is busy. Try again in a few minutes.", "The demo is full for now. Try again when it starts fresh."). Looking around is never limited.
- **Still refused.** Settings of the Workspace (its name, year, clock, number style, roles and people), Contacts and invitations, View Links, Calendar Links, Access Keys, Feeds and Webhooks, connecting Slack or Telegram, Starter Kits and every upload, Alerts, Retention, deleting a Metric or a Workflow and handing a Metric over, and Workflows of your own. These say "The demo can't be changed." The pins and main dashboard you choose are yours and stay in your browser.

### Trying values in a demo that can be changed

A public demo may let visitors try the work around a value. Then the line above every page says what you change is shared with every visitor and gone when the demo starts fresh, with the time to the next fresh start, and nothing is sent. You can type a value on a Metric's page, use a form link, paste from a spreadsheet, fill in for someone, ask yourself for a value with **Ask me now**, answer a Prompt as the person it went to (in the **Outbox** or the simulators under **Replies from people**), approve, send back, confirm or correct a value, propose a Correction and accept it, lock or reopen a period, close a Workflow's period, run the Workflows as of a day, choose a Stand-in and set someone's Away dates. A message you send or an answer you give is recorded and shows in the Outbox; nothing leaves the demo, no email, Slack or Telegram message and no Webhook. It all stays short and plain: a value goes in for the last two years up to the current period, a paste holds at most 100 values, Away runs at most 30 days from today, and a text may not hold a web address. The demo may say "You have made a lot of changes" or "Another visitor just ran the Workflows" when a limit is reached, and when it is full it says when it starts fresh. A few things, such as the Monthly overview dashboard, October in short and the latest weeks of Weekly numbers, always stay as they are: "Everyone sees this one as it is." Dashboards are in [Dashboards](18-findings-and-sharing.md#trying-dashboards-in-the-demo), decks and Snapshots in [Decks and themes](20-decks-and-themes.md), Metrics and sharing in the next section. The last step of the tour, defining a Metric, works: the Metric is saved and everyone in the demo sees it until the demo starts fresh.

### Trying Metrics, questions and sharing in a demo that can be changed

In the same demo you can also **define a Metric** (from the catalog, from scratch, as a copy or calculated from other Metrics), change its description, Sources, targets and projections, put Tags on it, and archive it and bring it back. You can ask a Question or give a Task to one of the demo's people, reply as that person, close it or mark it done, share a Metric or dashboard of yours with a person or a Group, ask for access to something and grant it as its owner, make a Group of your own and choose who is in it, and set a person's way of being asked (an email, Slack or Telegram message goes to the Outbox, nothing is sent). A Metric, Tag, Group or Share of your own is yours to change; what the demo started with keeps its names and descriptions ("Everyone sees this one's words as they are. Make your own to name it."), cannot be archived, deleted or shared by you, and a Group the demo started with keeps its members. A formula in the demo has at most 200 characters, 5 Metrics and 20 operations, and the demo holds only a few calculated Metrics at once; a Metric you make gets an address of its own with a short code at the end, is not added to a Workflow, and asks only the demo's people. Handing a Metric over, deleting one, Workflows, Contacts, invitations, keys, Feeds, Webhooks and uploads stay refused.

In that demo the line above the page ends with a countdown, "Resets in 9 min.", and says "Starting fresh." right after the demo starts fresh. A dashboard or deck open at that moment follows you to its new version. Pins and your main dashboard are kept in your own browser, not shared with other visitors, and stay when the demo starts fresh as long as the dashboard is still there.

## What comes after First Steps

First Steps gets one Metric asking and answering. What follows is the routine.

### Describe more Metrics

Go to **Metrics** and choose **New metric** (First Steps may have made the first ones already). The easiest start is the Metric Catalog: pick a number you already track, such as "Revenue" or "Customer satisfaction". Ziffr fills in its description, and you check:

- **Name and description**: would a new colleague understand exactly what is counted?
- **Period**: daily, weekly, monthly, quarterly or yearly. A number reported once a quarter, such as a survey score or board figures, is quarterly: Ziffr then asks for it once a quarter.
- **Target Range and Polarity**: what a good value is, and whether higher or lower is better.
- **Who submits it**: yourself, a colleague, a Contact without a login, or a Feed.

Start with three to five Metrics in all that matter most. You can always add more.

### Invite more people, and set the time later

Under **Workspace → Members and Groups**, invite colleagues by email or with a link and choose their role:

- **Member** for people who build dashboards and describe Metrics,
- **Guest** for people who only look at what you share with them and send in their numbers,
- **Admin** for someone who helps you manage the Workspace.

People who only send in a number, such as an outside bookkeeper, can be added as **Contacts**. They need no login and use their form link, email or Slack. Create **Groups** such as "Management" or "Sales" so you can share with many people at once.

Your time zone, the hour at which Ziffr asks for values and sends reminders each day, and the month your year starts in are changed under **Workspace → General**. Ziffr counts working days and Due Dates in this time zone, and it decides which day, week, month, quarter or year a value is for.

### Let Ziffr ask for the numbers

Under **Workspace → Workflows**, create a Workflow such as "Monthly numbers": when to ask, when to remind, on which working day a value is due, who is asked when it is late, what counts as unusual, and who approves. Then assign it to your Metrics.

From now on, Ziffr sends the Prompts by itself. Each person chooses under **Your settings → Channels** (their own menu at the bottom of the sidebar) whether they get them by email, on Slack or on Telegram, and enters the dates they are Away.

### Build a dashboard

Go to **Dashboards** and choose **New dashboard**. Start from a Dashboard Template, such as **Overview**, and fill its Slots with your Metrics, or start empty and press **Add widget**: pick a Metric and drag the way of showing it that tells its story best onto the dashboard, or press **+**.

Give the dashboard an introduction, then **Share** it with a Group. Everyone you share it with can see the Metrics on it. Choose your **Home** dashboard, the one Ziffr opens on.

### Ask about a number

When a value looks odd, open it and assign a **Question** to the person who knows: "Why did returns double in March?" They answer in the Thread, by email, on Slack or by Telegram, and the answer stays with the March value for anyone who looks later.

### Close the month

At the end of each period, check the Unusual Values waiting for Approval, then lock the period. If your dashboard should keep what it showed, take a **Snapshot**, or let the dashboard take one by itself once every Metric on it is locked. Need slides for the board? Choose **Make a deck…** on the dashboard: Ziffr [makes the slides](20-decks-and-themes.md#making-a-deck), which you present or download for PowerPoint.

## Put Ziffr on your phone or desktop

Ziffr installs as an app from the browser: it then opens from your home screen or dock in a window of its own, without the browser's address bar. There is nothing to download from an app store.

- **iPhone and iPad (Safari):** open Ziffr, choose the Share button, then **Add to Home Screen**.
- **Android (Chrome):** open Ziffr, choose the menu (⋮), then **Add to Home screen** or **Install app**.
- **Computer (Chrome or Edge):** open Ziffr and choose the install icon at the right of the address bar, or **Install Ziffr** in the browser's menu. On a Mac, Safari offers **File → Add to Dock**.

The installed app is the same Ziffr as in the browser and needs a connection: your numbers stay on the server, never on the device. Without a connection it shows a page saying so. Signing out in the app signs you out there, as in the browser. The phone's status bar takes the colour of your [Appearance](28-your-settings.md).

After you sign in on a phone, a short hint titled **Add Ziffr to your home screen** says this once, on your Main dashboard, Dashboards, Metrics or Schedule. **Got it** closes it, and so does opening another page. It does not come back in that browser. While the Setup Guide, or the line at the top about [First Steps](#first-steps) or the guide, is there, the hint waits until a later time you open Ziffr. It never shows in the installed app, on a larger screen or in the demo.

## Screens made for a larger screen

A phone is good for looking at numbers and for quick answers; building is easier with a larger screen. On a phone these screens show a note at the top that says "This is easier on a larger screen." and why: editing a dashboard, Workflows, **Who gets what** under Connections, Starter Kits, the Playground, Installation settings, Analyze and the import of a Workspace Export. Nothing is switched off: the screen is below the note and you may use it. From 640 pixels wide, such as on a laptop, the note is not shown.

**Developer tools.** In [Your settings](app:/settings/profile), under **Tools for developers**, you can tick **Developer tools**. **Developer** then appears above your name in the menu (on a phone, under **More**), with the pages for changing how widgets look, building Starter Kits, checking them before you try them in a new Workspace, and connecting Claude. It only shows or hides these pages and changes nobody's rights. See the [Developer guide](https://docs.ziffr.net/packs-and-themes/test-your-pack/).

The note offers up to two things:

- **Send me the link** emails the address of this screen to you, and to nobody else, so you can open it at your desk. The email names the screen and the Workspace, not the dashboard, deck or Metric on it. Ziffr says what became of it: **Sent. Look in your email.**, that it is on its way, or why it was not emailed (for example because this Ziffr has no mail server yet); it then stays in your Outbox. These emails and the emails of **Send me a test** count together: at most 3 in 10 minutes and 20 a day (5 in a trial). Guests are not offered the button, nor is the demo, which sends nothing.
- **Look at it** is there where the screen can also be only looked at: it leaves editing on a dashboard, presents a deck, and goes to a Workflow's steps.

### Why can't I open this on my phone?

Some pages, such as building dashboards, Workflows and Starter Kits, need room and a pointer, so on a phone Ziffr shows "This page needs a larger screen. Open it on a computer." instead of the page. Choose **Copy link** and open it on a computer; nothing is lost and nobody's rights change.

This happens only where the person who runs this Ziffr has switched it on. Dashboards, Metrics, recording a value, the Schedule, Settings and the rest open on a phone as before, and a computer or a tablet never sees the notice.

## What to do next

- **Bring in numbers from other systems.** Ask whoever looks after your systems to set up a Feed for numbers that already live in your CRM, shop or data warehouse. See [Connecting Ziffr](06-connecting.md).
- **Connect Slack.** If your team works in Slack, an Owner or Admin connects it under [Connections → Channels](app:/connectors).
- **Show the numbers outside.** Send investors or advisors a View Link to a dashboard.
- **Set up your look.** Owners and Admins add your logo, colours and fonts as a Theme.

## Quick help

| I want to… | Go to |
| --- | --- |
| See what is waiting for me | **Home** in the sidebar |
| Find a Metric | **Metrics** |
| Build or open a dashboard | **Dashboards** |
| Make slides | **Decks** |
| Find out what drives a number | **Analyze** |
| Invite someone | [Workspace → Members and Groups](app:/team) |
| Connect a chat app | [Connections → Channels](app:/connectors) |
| Bring numbers in from a program | [Connections → Coming in](app:/connectors/coming-in) |
| Make a key for a program of mine | Your own menu → [Your settings → Access Keys](app:/settings/keys) (not for Guests) |
| See what Ziffr sent | [Connections → Going out](app:/connectors/going-out) |
| Choose how Ziffr reaches me, or say I am away | Your own menu in the sidebar → [Your settings → Channels](app:/settings/deliveries) |
| Change my name | Your own menu in the sidebar → [Your settings → Profile](app:/settings/profile) |
| See who changed access | **Workspace → Audit log** (Owners and Admins) |
