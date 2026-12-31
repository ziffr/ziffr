<!-- part: Run your Workspace -->
<!-- screens: apps/web/src/app/settings/starter-kits/**, apps/web/src/app/connect-github/**, apps/web/src/app/connect-google-sheet/**, apps/web/src/app/connect-excel/** -->
<!-- covers: packages/core/src/pack*.ts; terms: Starter Kit, Slot, Placeholder -->
# Starter Kits

A **Starter Kit** is a file of ready-made things for a Workspace: Metric Catalog entries, Dashboard and Deck Templates, Workflow Templates, View Designs, Analysis Recipes and Themes, and no code. Here you set one up to get a working dashboard, deck and Workflow in a few minutes, or make your own to give to other people. What the Starter Kits are changes over time: each one's preview and guide say what is in it. The [Marketplace guide](../guides/marketplace-guide.md) explains the kinds there are and how to share one.

Open **Starter Kits** at the foot of the sidebar, above **Help**. On a phone it is under **More**, above **Help**. The Workspace menu (the Workspace's name, at the top) also has **Browse Starter Kits**, next to **New workspace**.

| Who | What they can do |
| --- | --- |
| Owners and Admins | Find, set up, update and uninstall Starter Kits. A Starter Kit that holds a Theme needs an Owner. |
| Members | See the installed Starter Kits and read their guides. Where [My Starter Kits](#my-starter-kits) is switched on, they also make their own. |
| Guests | No access. |

Where the sidebar has no entry of its own for you (a Member while My Starter Kits is off, or anyone looking at the demo), open **Workspace → Settings → Starter Kits**, or **Browse Starter Kits** in the Workspace menu. The demo installs and opens no Starter Kits, and its empty pages offer none.

## The views of the Starter Kits page

While this page is open, the sidebar shows it instead of its usual menu: **‹ Workspace** to go back, the search field **Kit or system**, the views below and, under **Filter**, the [filters](#browse-starter-kits). On a phone, and where you have shrunk the sidebar to icons, the views are tabs above the list and the search field and **Filter** button stand with the list.

At the top of the page are the number of kits shown, **Sort by** and, for Owners and Admins, **Import from file** and **From PowerPoint or PDF?**.

| View | Who has it | What is there |
| --- | --- | --- |
| **All** | Owners and Admins. It opens first. | Every Starter Kit: [from the Marketplace](#from-the-marketplace), or [Ziffr's own](#ziffrs-own-starter-kits) while the Marketplace connection is off. A line names each installed Starter Kit that was withdrawn or has a newer version, with **See Installed**. |
| **Favourites** | Everyone but Guests; not in the demo. | The Starter Kits you marked with the heart. |
| **Installed** | Everyone but Guests. The number says how many there are. | [The installed Starter Kits](#the-installed-starter-kits), new versions offered and, where My Starter Kits is off, [Export as Starter Kit](#export-as-starter-kit). |
| **Made by us** | Owners, Admins and Members, where [My Starter Kits](#my-starter-kits) is switched on. | The installed Starter Kits you published, and a way to your Starter Kit Drafts (**My Starter Kits**, under **Developer → Starter Kits**). |

Someone with only one view sees its content without a choice of views.

Owners and Admins are also led here from empty pages: an empty Dashboards, Metrics, Decks or Workflows page shows **Start from a Starter Kit**, and making a Metric offers **a Starter Kit**, a deck or Workflow **From a Starter Kit**. On the New metric page, **From a Starter Kit** instead [picks single Metrics](10-metrics.md) of installed Starter Kits. The [New dashboard panel](17-dashboards.md#creating-a-dashboard) offers **A Starter Kit**: **Set it up** opens that Starter Kit's set-up, and **All Starter Kits** opens this page.

## Browse Starter Kits

Each Starter Kit is a card with a screenshot (where the publisher added none, a quiet box that says **No screenshot**, with its logo, else a package icon, or Ziffr's mark for its kits), its name, who made it (with a check mark for Ziffr and partners), one line, its tags, its price unless free, and whether it is installed or has an update. Its rating, what it contains and which systems it works with are on its page. The heart marks it as a **Favourite**; only you see your Favourites.

Type in **Kit or system** to find a kit by its name or by a system it works with; with the Marketplace connection on, the Marketplace searches. Filter with the groups in the sidebar, which fold open and closed (on a phone, **Filter**): **Business function**, **Works with**, **Industry**, **Contains**, **Created by** (From Ziffr, Partner, Community) and **Price**. Each value shows how many Starter Kits it leaves. A group shows five values; **More** shows the rest. **Unclassified** is for Starter Kits whose maker gave no answer. You can tick several values: within a group any of them fits, across groups all must. **Clear filters** unticks everything. Sort by **Suggested**, **A to Z**, **Newest**, **Most favourited**, **Most downloaded** (by installs) or **Best rated**. The last three appear only where the Marketplace gives the counts. **Best rated** pulls a kit with few ratings towards the middle, so one 5-star rating does not lead; unrated kits come last. The same filters and search stay as you change views.

A Starter Kit from the Marketplace shows Partner and its date only where the Marketplace says them. **Works with** among the filters offers systems Ziffr has an Automation Template for, and systems that at least two publishers name.

### Ratings, comments and counts

A Starter Kit from the Marketplace shows its average rating as stars with the number of ratings, or **No ratings yet**, and how often it was installed and favourited. Its page also shows the comments people wrote on the Marketplace, with their replies, 20 at a time (**Show older comments**). The publisher's answers are marked **Publisher**. They are other people's words, shown as plain text: links in them cannot be clicked. To rate, comment or report, use **Rate, comment or report on the Marketplace** under the comments; you write on the Marketplace, not in Ziffr.

### Anonymous counts

When the Marketplace connection is on, your server tells the Marketplace that a Starter Kit was installed, favourited or unfavourited, so that the counts are right. It sends the Starter Kit's name on the Marketplace (publisher and name) and which of the three happened, and nothing else: no person, no Workspace, no server identity and no Ziffr version. As with any request, the Marketplace sees your server's network address; it keeps no record of it beyond a scrambled value for the current day, used to stop inflated counts. A preview, a set-up you do not finish, an update and a file you import send nothing, and neither does a demo or a Practice Workspace. An Installation Admin turns this off with [**Anonymous counts**](29-installation-settings.md#marketplace).

## Use this Starter Kit

This sets up a Starter Kit one question at a time. Owners and Admins can do it. It makes one dashboard (one for each Repeat); the last screens name the others, which you add with [Choose parts yourself](#set-up-with-positions). Nothing is made and nobody is asked before you press the last button. The one exception is a Starter Kit from a file, which is installed on its preview.

For example, Sara Lindqvist, founder of Northwind, sets up a Starter Kit for her weekly sales meeting. Which questions come up depends on the Starter Kit.

Before a Starter Kit is set up, an Owner or Admin is asked **Where should it go?**

- **A new Workspace** (chosen for you): it takes the kit's name, which you can change. The line below says how many more Workspaces you can have, and, where the new Workspace would join another Organisation than the current one, which. **Create Workspace and continue** makes it, moves you there and goes on with the set-up.
- **This Workspace**: the set-up goes on where you are.

Nothing is made until you press the button. With no Workspace left, only **This Workspace** can be chosen; **See plans** shows how to get more. You are not asked from First Steps, for a Starter Kit that is already installed here, for one that makes its own Workspaces, or in the demo. The answer counts for the Workspace you gave it in: after switching to another, you are asked again, and a set-up page left open there adds nothing until you reload it.

1. Open **Starter Kits**. Under **All**, find the one you want and choose **Use this Starter Kit**.
2. Look at the preview: the name, a sentence about it, its first dashboard with Sample Data, what happens and what to have ready. Choose **Use this Starter Kit** again.
3. Where it asks for a list, such as your salespeople, give one line each: a name and email address, or someone already here. **+ Add another** adds a line, or paste a list.
4. Where it asks who takes a place, such as who approves, choose **I do**, **Someone already here**, or **Someone else** by name and email address.
5. Where it asks a number, such as a quota, enter it or choose **Add later**.
6. Where asked where the numbers come from, choose whether people type them or your system or a spreadsheet sends them.
7. On **Ready to start?** check who does what, who is asked and when, what is made and the proposed Shares.
8. Choose **Set it up**, or **Set up and ask {name}** where you may ask people.

You see who was asked and what became of it, or who is asked and when, with a button to open the dashboard or slides.

**Back** and a step count such as "Step 2 of 4" stand above each question; **Start over** and **Finish later** stand under it. The set-up runs inside the app: the sidebar (the bottom bar on a phone) stays, with **Home** marked when you came from First Steps. **Back** on the first question shows the preview again. Your answers stay in this browser tab while you look at other pages. **Finish later** leaves; the installed Starter Kit then offers **Finish setting up**.

| Screen | When you see it | What it asks |
| --- | --- | --- |
| Preview | First, for one of Ziffr's own that is not installed. For a Marketplace Starter Kit, its page under **All** is the preview. For a file, its [preview](#installing-from-a-file) comes first. | Nothing |
| A list, such as your sales team | For each Repeat | A name and email address for each line, or someone already here |
| A place, such as who approves | For each other Position that is used | **I do**, **Someone already here** or **Someone else** |
| **Who provides these numbers?** | When no Position submits them and no system sends them | **I do**, other people (up to 5) or **Nobody for now** |
| A number, such as a quota | When the Starter Kit asks one | A figure for each line, or one. It becomes the Metric's target |
| **Where do the numbers come from?** | When a number can come from a system | People type them, or your system or a spreadsheet |
| **Ready to start?** | Last | A check of everything, and anything you have to confirm |

Rules that apply to every set-up:

- A Nordwind Workspace takes no new people: you choose **I do** or **Someone already here**.
- In a Workspace of one you are filled in. A name is never filled in from a person's name.
- A new person is added as a Contact. Where their place needs a role, such as approving, you hold it until they have joined.
- If the set-up stops on the way, it says what was made. **Try again** makes only what is missing.
- A Marketplace Starter Kit is installed when you press **Set it up**. Ziffr fetches the file again and checks it once more. If the Marketplace cannot be reached, no longer offers that version or gives another file than you looked at, nothing is installed and Ziffr says why.
- A Starter Kit with nothing to set up (no Dashboard, Deck or Workflow Template) offers **Add to my Workspace** instead. It then says what was added and where it is. One that holds only Hierarchies offers **Add and set up**: it makes them as it adds the kit, and you own every Item. If the kit is added already and they are missing, its set-up page offers **Set it up**. You can press it again while some are still missing. A kit that brings Hierarchies and also a Dashboard, Deck or Workflow says so before you start, and makes them as it is set up.

**Set up and ask.** Where people will submit numbers and you may ask them, the last button reads **Set up and ask {name}** (or **Set up and ask 3 people**), with **Send me a test of {name}'s email first** ticked. Pressing it sets everything up and sends the first request for the current period. Without it, the set-up itself sends nothing. The test copy goes to your own address only; untick it to skip it. Pressing twice, or two people pressing, sends one request. Someone who stopped requests by email is not sent one, and the last screen says so. In a trial where you have sent no value yet, invitations are locked: the button reads **Set it up**, nobody is asked, and the last screen asks for your first number, which opens invitations.

### When a Starter Kit does not fit

The preview says which limit is too small before you answer anything, for example "Your Free plan holds 25 Metrics and you have 20. This Starter Kit needs 18." It names the Organisation's shared number of Metrics where that is the smaller one (how much room is left is shown only to Organisation Admins, and to the Workspace's Billing Owner where billing is not at the Organisation; others are told on the preview only when none is left, and otherwise when a Metric that does not fit is being made), and calls a limit without a Plan name "the limit". Under it you find **See plans**, which opens [Plan and usage](25-workspace-settings.md#plan-and-usage). If you cannot change the plan yourself, it says who can. Where the limit is set by whoever runs this Ziffr, there is no **See plans**: ask them to raise it. A Starter Kit that makes several Workspaces says in the same way how many more you may have. Analysis Recipes and Hierarchies that your plan does not include are named on the preview, with the plans that have them, before you add or update the Starter Kit.

**The Theme.** A dashboard made by a set-up takes the Theme that the Starter Kit's decks name. If they name none, or different ones, it follows the team default. Dashboards you already have keep their look. A Theme that shows the Starter Kit's logo shows it when the dashboard is presented or opened from a View Link. A Theme that shows the Starter Kit author's logo is not applied by itself: choose it in the dashboard's theme picker, which asks first. You can change the Theme there at any time.

**Later,** on the installed Starter Kit (its card's main link, or its page), you see only what applies: **Set it up**, **Open dashboard**, **Choose who provides them** (for numbers a system sends that nothing fills yet: **Have someone type them for now**), **Add a** line, set the numbers for a new quarter, **Change who approves**, **Invite the people from this set-up** and [Choose parts yourself](#set-up-with-positions).

### To finish, do this

Some Starter Kits end with steps you do outside Ziffr, such as adding a workflow to GitHub. They show on the last screen under **To finish, do this** (such as adding a workflow or pasting a setting), with the line "These steps come from the Starter Kit's author."

1. Open the link, which is written out in full and opens only when you click it.
2. Use **Copy** for a text to paste elsewhere. Ziffr never runs or sends it.
3. Where the Starter Kit gets numbers from a system, an Owner or Admin can press **Create my Feed Key**. It makes one Feed and key with your own permission, and shows the key once in a field of its own. The key is not saved in the Starter Kit. There is one such Feed per installed Starter Kit: opening the step again names the Feed instead of making another. If you no longer have it, make a new one under **Connections → Coming in → Feeds**. Where a Metric was waiting for someone to provide it, connecting a Feed can put it on the Starter Kit's Workflow. Ziffr then names the Workflow, and the Approvers there can see the Metric's values. A Feed proposal says so before you confirm.

Ziffr fills in your Workspace's name and the address numbers are sent to. The preview shows these steps before anything is installed, and names any web address in a text to copy that is not your own Ziffr. On a dashboard, an empty view of a Metric this Feed fills reads **Waiting for the first run** to Owners and Admins until the first value arrives.

### The GitHub repository Starter Kit

**Connect your repository** on **GitHub repository** opens **Connect your GitHub repository** instead of the question screens. The button is on the kit's card and on its page, for Owners and Admins, also after the kit has been added.

1. Paste your repository's address and press **1 · Add the file on GitHub**. In the installed app, press **Get your file ready**, then **1 · Add the file on GitHub**.
2. On GitHub press **2 · Commit changes…**, then **Commit changes**.
3. Come back. The page changes by itself and shows your numbers and a link to the dashboard.

The first numbers take a few minutes, and the dashboard is empty until then. Meanwhile Owners and Admins see a short notice on the dashboards with a link back to this page. It goes away by itself when the numbers arrive, and is not shown while sending is switched off.

You copy no key and no password. **Choose other numbers** adds more, among them **Public copies** (other public repositories that hold your commits). If GitHub shows **404**, sign in to GitHub with the account that can see the repository, or open Ziffr in your browser for this step. The details are in the [GitHub Feed guide](../guides/github-feed.md).

## Goals in a Starter Kit

A Starter Kit can bring Goals (Ratings), each with its Scale, and dashboards with Goal tiles and Goals widgets. Its card and screen say **Goals** under what it contains. Setting it up asks who owns each Goal and who checks in, as for any Metric.

Most of Ziffr's own Starter Kits bring one, such as **Enough cash for the months ahead** in the finance kit, on the main dashboard. The GitHub repository, Workspace usage and Ziffr operations kits have none, since no person is asked for anything there.

Ratings and Goals are part of a paid plan. On a plan without them, the set-up makes everything else and names the Goals it left out, with their tiles and widgets and any heading that stood over them only. A dashboard that shows nothing else is not made.

When you create or export a Starter Kit, the Goals you pick travel with it. A Goals widget goes along only when every Goal on it is in the kit; one set to **all my Ratings** is left out and named. A kit with a Goal needs Ziffr 0.61 or later.

## Numbers that live in a spreadsheet

A Starter Kit that is filled from a Google Sheet or an Excel workbook has **Connect your Google Sheet** or **Connect your Excel workbook** on its own page, for Owners and Admins. The same pages are under **Connections**, **Coming in**, **Feeds**, with or without a Starter Kit. A Feed you have made yourself can be connected too: press **Set up** beside **Google Sheet** or **Excel workbook** under its key, or under **Templates** on the screen for sending values. The page then uses that Feed, ticks what it already sends and makes a new key for the file. Keys you made yourself keep working. Your numbers are fetched by n8n, a separate tool: n8n Cloud or your company's own.

Put your numbers on a tab named `Ziffr` in your file, with the columns Name, Period and Value (or names down and months across). On the page, tick the numbers to send and paste the file's link, from Google Sheets, Excel, OneDrive, SharePoint or Teams. A name in the tab that Ziffr does not know is listed in n8n and not sent. Downloading again ends the key of your earlier file: an older workflow stops until you import the new one.

Press **Download my workflow** and follow the steps on the page: bring the file into n8n, sign in to Google or Microsoft there, try it and publish it. The file holds your Ziffr key, so keep it to yourself; you can revoke the key on the Feed. The page changes when the first numbers arrive. The pages make no dashboard or deck of their own. The details are in the [spreadsheets guide](../guides/spreadsheets.md#with-n8n).

## Made-up numbers in a Nordwind Workspace

In a [Nordwind Workspace](29-installation-settings.md#nordwind-workspace), such as "Nordwind Demo", and only there, you can fill a set-up with made-up numbers so its dashboards and slides have something to show.

1. Set a Starter Kit up as above.
2. On **Installed**, open the Starter Kit's card and choose **Fill with made-up numbers**. When you set up with [Choose parts yourself](#set-up-with-positions), the result offers it too.

It fills the Metrics your set-ups made, a few at a time, and says how far it is. A file of your own that only borrows a `ziffr/` name gets general numbers, not the matched ones.

- **Values** cover every period from the start of the previous Fiscal Year, at least 13 months (8 quarters or 3 years for quarterly and yearly Metrics). They follow a mild trend and season and are marked as imports.
- **A Metric with a Submitter** keeps its latest two periods empty (the last ended and the running one), so you can try the Workflow with **Run today's steps now**. A period already asked for is left alone, and an open request to follow it up is closed.
- **A Metric with no Submitter** is filled up to the period that ended last; the running period stays empty. Where it follows a Workflow, that last value counts as through it (published, and locked where the Workflow locks). To send such a figure yourself, [add a Submitter](12-managing-metrics.md#adding-and-removing-a-person) before you fill.
- Made-up numbers start no Approval, task or message.
- In Ziffr's own Starter Kits the numbers belong together: a part is never more than its whole.
- **Targets:** a Metric where higher or lower is better gets a Target Series for the previous and the current Fiscal Year. A target you typed at set-up stays and gives the other periods of its time span the same one. A Metric with a Target Range or a Target Series keeps it, and a period that has a value or target keeps it. Calculated Metrics and Totals keep their Target Range as their only target.
- Nothing already there is replaced. Calculated Metrics and Totals work themselves out. No Metric gets a Breakdown.

## Ziffr's own Starter Kits

Where a usual target exists, such as for a return rate or a response time, the Metric comes with it. Targets only you can know, such as revenue or headcount, are asked at set-up; you may leave them for later and set them on the Metric. Dashboards are grouped under headings. Where growth says something, the kit has a growth dashboard of its own; set-up makes the first dashboard, so you add the growth one with [Choose parts yourself](#set-up-with-positions). Plans without analyses leave it out and set up everything else.

While the Marketplace connection is off, **All** says so and what it would add (an Installation Admin finds a link to the switch there), and lists the Starter Kits that come with your version of Ziffr. Nothing is downloaded and nothing leaves your server, also on a self-hosted Installation with no Marketplace. The most common kinds of work come first.

1. Look at a card: a small picture of its first dashboard and first slide, its name and one line. **What's inside** says how many Metrics, dashboards, decks and Workflows it brings.
2. Open **What's inside** for the full description, the other counts, the version and whether only an Owner can install it.
3. Choose **Use this Starter Kit** to see it and [set it up](#use-this-starter-kit). **Finish later** leads back and installs nothing.

A Starter Kit that holds a Theme needs an Owner. An installed one shows its version instead of a preview. These need no confirmation about where they came from, and the Audit Log says they were installed from Ziffr's own Starter Kits.

A Starter Kit with nothing to set up offers **Preview with Sample Data** instead. It opens beside the list (on a phone over the whole screen); **Back to the list**, the close button or Escape close it without adding anything.

Their files are also in the `packs` folder of Ziffr's code. [First Steps](02-getting-started.md#a-ready-made-set-or-a-single-number) offers them to someone who makes a Workspace. Those for usage figures can also be [set up with one button](26-members-and-access.md#your-usage-as-metrics).

The preview of a Starter Kit shows, from the top:

1. Name, version, one sentence, author and who vouches for them.
2. Its first dashboard with Sample Data under the Starter Kit's Metric names, never your own values. A Repeat is drawn for three made-up lines, such as "Salesperson A". On a phone, the first three widgets and how many more there are.
3. **Use this Starter Kit** or **Add to my Workspace**, with anything to confirm, the license and links.
4. **How it works**, the [guide](#a-starter-kits-guide), closed until you choose it.
5. **What it brings**: how many items, [where the numbers come from](#where-a-starter-kits-numbers-come-from), who does what, and every item.

Under each Metric you find its description and, where given, **How it is defined** (what counts, where the figure comes from, adjustments) and **Other names** that Quick add finds it by. A word another Metric of your Workspace already answers to is left out, and the page says so. A Metric made from the Starter Kit gets these texts, and they are yours to change.

When a newer Ziffr brings a newer version of a Starter Kit you installed, it shows **Version … comes with this Ziffr…**, which lists what an update changes before it is done. It is never applied by itself. Once you update such a Starter Kit from the Marketplace, it counts as a Marketplace Starter Kit. While the Marketplace connection is on, it shows **Version … on the Marketplace…** instead.

A Metric the Starter Kit starts hidden from lists says so in the preview; you find it under **Hidden**.

## From the Marketplace

While the Marketplace connection is on, which it is unless an Installation Admin or the server [switched it off](29-installation-settings.md#marketplace), **All** shows the Marketplace's Starter Kits instead of those that come with Ziffr. Most are free. One from a partner may have a price: its card and preview show the price, the words about it and the days you can try it free. Ziffr charges nothing; after the trial it [needs an Unlock Code](#a-starter-kit-with-a-price) from the publisher. Before you add a priced one, or update to a version that adds or changes its price, you tick **I have read the price and the free trial.** The price and days shown there come from the checked Starter Kit file itself. If your Organisation had this kit's trial before, no new one starts: you see the last day it stays open, or that your trial has ended and the kit locks at once.

**Flows.** A Starter Kit can bring [flows for n8n](33-kit-offers.md#flows-that-come-with-a-kit), shown before you add it.

For a partner's Starter Kit you see the tick **Send my name and email address to …** as you add it, so the partner can contact you. It is not ticked for you. A free Starter Kit is added either way. A priced one is added only with the tick, and so is an update that puts a price on a free one. Only your name, email address, which Starter Kit and, for a priced one, the day the trial ends are sent. A Practice Workspace and a Showcase send nothing, so the tick is not there and a priced Starter Kit is added without it. A file you upload and a Kit Offer do not ask. A Starter Kit of several Workspaces shows who published it, whether a moderator looked at it and a link to report it, as a single one does.

1. Choose a card or a line to open the Starter Kit's page.
2. Read what happens, what you need and, under **What it adds**, every item.
3. Choose **Use this Starter Kit** to [set it up](#use-this-starter-kit) (added when you press **Set it up**), or **Add to my Workspace** to add it at once.

What the page shows:

With **Suggested** order, up to three Starter Kits that fit your [Workspace Profile](25-workspace-settings.md) and the Business Functions of those who manage the Workspace come first, each with the reason, such as **Matches your industry**. Suggestions leave out installed ones.

A click anywhere on a card opens its page. The newest Starter Kits are there as soon as the page opens.

**Installed** marks one you have already, also one that came with Ziffr or from a file. A Community card names the author and says **New creator** while that creator published only recently (or a report against them was upheld). When there are more than these, the page says it shows the first 50.

The Starter Kit's page is laid out like its page on the Marketplace. From the top: logo, name, who published it, rating and price, and one sentence; how it was checked and texts aimed at AI assistants, if any; the button with the heart; the screenshots. Then the tabs **Overview** (**What happens**, **What you need**, the first part of its dashboard with **Show the whole dashboard**, and how it works), **What's included** (every item and where the numbers come from), **Ratings and comments** and **Version history**. A column beside them (below them on a phone) shows what it includes, the systems it works with, details, the publisher, tags, **Download the file on the Marketplace** (its page there), a link to its own page and **Report this Starter Kit**. **Version history** shows the current version, its date and what is new; earlier versions are on the Marketplace. Ziffr first checks that the Marketplace signed exactly that file. A Starter Kit that cannot be added here says why. One from Ziffr shows no warning.

Texts aimed at assistants need the tick **I read the words aimed at assistants.** before **Add to my Workspace**. With **Use this Starter Kit** you tick it once in the set-up.

If your server cannot reach the Marketplace, or it has not admitted your Ziffr yet, the page says **The Marketplace is not reachable at the moment. Please check back later.** with **Check again**. **Import from file** and **Installed** work as before. Ziffr's built-in Starter Kits are not offered meanwhile; whoever runs the Installation can switch the connection off to get them back.

**What is sent.** Opening a page asks the Marketplace for the newest Starter Kits and says which Ziffr version you run. A search also sends the words, filters and tag you chose. Your server fetches the screenshots and logos of the Starter Kits shown (for Owners and Admins) and serves them from your own address, so your browser never contacts the Marketplace for them. It fetches each shown file without a screenshot to draw its card and keeps the drawing for up to an hour. A Starter Kit's page fetches the named version, and so does each check during the set-up and **Set it up**. Nothing about your Workspace, your profile or you is sent; suggestions are worked out on your server. Opening a Starter Kit's page also asks for its comments, and an install or a favourite sends one [anonymous count](#anonymous-counts). Once a day Ziffr asks which installed Starter Kits from the Marketplace, or that came with Ziffr, have newer versions.

## Search and tags

1. Type in **Search**: it looks at names, sentences, authors and tags, and runs after a short pause.
2. Press a tag on a Starter Kit's page to see the Starter Kits with it; press it again to remove it.
3. **Clear** takes away words and tag.

Search, tags and [the filters](#browse-starter-kits) work together. Their number stands above the cards.

## Installing from a file

Do this for a Starter Kit someone sent you, such as one Anna Weber, Northwind's head of sales, made for the sales team. Owners and Admins can; a Starter Kit with a Theme needs an Owner. To make such a file from slides, see [Turn a PowerPoint into a Starter Kit](../guides/powerpoint-to-pack.md), linked on the page as **From PowerPoint or PDF?**. On a phone the page says it is easier on a larger screen ([Screens made for a larger screen](02-getting-started.md#screens-made-for-a-larger-screen)).

1. On **Starter Kits**, choose **Import from file** and pick the file (at most 1 MiB). Ziffr checks all of it first. If something is wrong, it lists every problem with its line and installs nothing.
2. Read the preview, laid out as for [Ziffr's own](#ziffrs-own-starter-kits): name, version, sentence, author with logo, then its Themes with their colours (a Theme with a logo says so) and its Dashboard Templates, Widget Templates and View Designs drawn with Sample Data. The preview sends nothing and changes nothing. It says **Uploaded file. The Marketplace did not check it.**
3. Tick **I add a file the Marketplace did not check.**
4. If some text reads like an instruction to an AI assistant, such as "ignore your instructions", Ziffr lists it. Read it and tick **I read the words aimed at assistants.** Assistants read Metric descriptions, but can only do what their key allows.
5. Choose **Use this Starter Kit** to go on to the [set-up](#use-this-starter-kit). A Starter Kit with nothing to set up offers **Add to my Workspace** instead.

The Starter Kit is installed whole or not at all, and the Audit Log records it. Installing alone makes no Metric, Workflow, dashboard or deck and sends nothing. Its Metric Catalog entries appear under **New metric** (a Derived Metric's entry only through setting the Starter Kit up), its templates where you start a dashboard, deck or Workflow, its View Designs under **Workspace → Library** (an Analysis Recipe as a View Design that draws it), and its Themes on the Themes page. Widget Templates are listed under the Starter Kit's name where you [add a widget](17-dashboards.md#adding-a-widget), in a deck's Pool and in **Change view**.

- A Starter Kit already installed is not installed again: [update it](#updating-a-starter-kit).
- Two Starter Kits may describe the same Metric; the Metric Catalog lists each under its Starter Kit.
- Where the Starter Kit says what it is made for, the preview says **Checked by the publisher on desktop and phone** (or one of them). Ziffr does not check this.
- Analysis Recipes are part of the Founder, Team, Business and Trial plans. In other plans, installing leaves out the Recipes and what draws them.
- A calculated Metric may have a longer period than its inputs, such as a weekly average of a daily Mood. Each day is first combined into the week by its own Aggregation, then the formula is worked out, and a week has no value until it is over. The period may not be shorter, and an input with Aggregation none cannot be combined; Ziffr then refuses the file and says which entry, with **A Metric cannot be split into shorter periods**. The rules are those of the [new-Metric form](12-managing-metrics.md#calculated-from-other-metrics), and setting it up makes both Metrics. It counts as one Metric for the plan.

## The installed Starter Kits

Open **Installed**. Each Starter Kit is a card, as on **All**: picture or logo, name, publisher and mark, one line, its tags, **Installed**, the version and **Update available** when a newer one waits. A file the Marketplace did not check says **Uploaded file, not checked by the Marketplace**. **Favourites** and **Made by us** show the same cards, and a Starter Kit of several Workspaces has a card too.

1. Press the card's main link: **Set it up**, **Finish setting up** or **Open dashboard** for Owners and Admins; otherwise **Read its guide** (or **What it needs**), or **What it added**.
2. Click anywhere else on the card to open the Starter Kit's page, which holds everything else. For an Owner or Admin, a Starter Kit from the Marketplace opens the same [page as from **All**](#from-the-marketplace), with these actions on it.

| On its page | What it does |
| --- | --- |
| **What it added** | The sentence, license, whether it is Ziffr's or from the Marketplace, when and by whom it was installed, and every entry, template, design and Theme |
| **Read its guide**, **Who does what** | See [guide](#a-starter-kits-guide) and [Who does what](#who-does-what-in-a-starter-kit) |
| **Choose parts yourself**, **Add a** line, **Fill with made-up numbers** | See [Choose parts yourself](#set-up-with-positions) and [Add a line](#add-a-line) |
| **Its page**, **Help** | Plain links, when the Starter Kit has them. For a file, the link names its site and says the Marketplace did not check it |
| **Update from a file…**, **Report this Starter Kit**, **Uninstall…** | See below |

**Who vouches for it.** Read the line under the author's name; there is no badge.

| Line | Meaning |
| --- | --- |
| **From Ziffr.** | Comes with Ziffr. Shown with Ziffr's mark |
| **Published through the Marketplace as @handle. Checked by program. No person reviewed it.** | From the Marketplace. Under `ziffr/`, shown with Ziffr's mark |
| **Published through the Marketplace as @handle. Checked by program.** | The Marketplace signed that a person looked at that version |
| **Uploaded file. The Marketplace did not check it. Its name and logo are what the file says about itself.** (**Its name is** where no logo is shown) | Installed from a file. The id is shown as the file writes it; one that begins with `ziffr/` adds **This file says it is from Ziffr. It is not signed by the Marketplace.** and shows no picture |

The signature shows where a file came from; the checks Ziffr runs on every Starter Kit are the protection. A logo shows only here, in the preview and on the update page.

## Who does what in a Starter Kit

A Starter Kit may name **Positions**, such as "Sales lead", which people fill at set-up, and **Repeats**, parts made once for each line of a list, such as each salesperson. It names no person.

See it in the preview, or later on the installed Starter Kit's page, under **Who does what**:

| Section | What it shows |
| --- | --- |
| **Made once for each line of a list (Repeats)** | Each Repeat, the most lines it takes, and the Metrics, dashboards and Workflows each line gets |
| **Who does what (Positions)** | Each Position, whether one person or several fill it, and what it does: submits or stands in for Metrics, approves, is told or ticks off Checklist Items, gets a Snapshot |
| **Shares it proposes** | Each Position proposed as Viewer or Editor. Installing shares and sends nothing |

An item you removed after installing is left out.

## Set up with Positions

To pick each part yourself instead of being asked question by question, use **Choose parts yourself** (Owners and Admins).

1. On **Installed**, open the Starter Kit's card and choose **Choose parts yourself**.
2. The form opens with every Metric ticked. A dashboard and a Workflow are picked when there is exactly one of each. You are the Approver when you are the only member and the step asks for just one. Otherwise, with other members, the Approvers start empty. Untick or change what you do not want.
3. Choose the **Set up** button at the end; it says how many Metrics it makes. No request for values is sent unless you tick **Send the first requests now**.

| Control | What it does |
| --- | --- |
| **Metrics to make** | One box per Metric Catalog entry. Ticking a Derived Metric or a [Total](12-managing-metrics.md#adding-up-metrics-a-total) also ticks what it needs |
| Tags on an entry | Up to 5 Tags an entry brings. They are matched by name with yours, so `finance` and `Finance` are one. At the limit (10 per Metric, 200 per Workspace) the Metric is still made and you are told which Tags stayed off |
| **Make me the Submitter of their values** | Makes you the Submitter of the Metrics that take values. Sends nothing. Untick it to add people later under **Who submits** |
| **Values come from the Feed** | When the Workspace has a Feed (only Feeds of this Workspace): that Feed becomes the Submitter, the API Source is turned on and nobody is asked, so a program such as the [Usage Feed](../guides/usage.md) fills them |
| **Dashboard** | One Dashboard Template, or none. A Slot is filled by the Metric made from its suggested entry; if you do not make that entry, you pick one of your Metrics |
| **Workflow** | One Workflow Template, or none. Pick its Approvers, who are members. The Metrics that take values follow it (daily ones do not follow a Workflow that sends a Snapshot, so nobody approves those). In a Workspace of one you are the Approver |
| **Send the first requests now** | Starts unticked and says how many messages go to whom: one per Metric and Submitter, for the period that ended last. Unticked, the Workflow asks at its next run, [for periods not already overdue](13-workflows.md). For example, "13 messages to you". The result page says how many went out, and names Metrics nothing asks for. A first run sent this way is not asked a second time. Without a Workflow nothing asks by itself: use **Ask me now** on a Metric |
| **How many Metrics it makes** | For example "Makes 18 Metrics: 20 of 50 left in the Small plan afterwards." Over the plan but within its room, it says by how many and that the 14 days over the limit start. If it does not fit, **Set up** waits: untick entries, archive Metrics or follow **See plans** to [Plan and usage](25-workspace-settings.md#plan-and-usage). Which limit is too small is named, as [below](#when-a-starter-kit-does-not-fit). A limit with no Plan name, such as a trial's 25 or one set by the Installation Admin, is called "the limit" |
| **Set up** | Makes it all. If anything cannot be made, nothing is made and you are told why |

For a Starter Kit with Positions or Repeats, the form also has:

1. **Lists.** **List each …** takes one line per salesperson, site or company: a name such as "Munich" and the people for its Positions. **Add a line** adds one; **Paste a list of names** (or pasting a column into a name box) adds many. A Position that several people fill lets you tick several. A line's name is part of its Metrics' names ("Incidents, Munich"), which everyone who sees them reads, Guests included. At most 50 lines, fewer when the Starter Kit says so.
2. **Dashboard** and **Workflow**, once for the whole set and once **for each** line. A line's Metrics follow its line's Workflow, else the set's. A dashboard for the whole set takes every line's Metric and shows all of them to whoever it is shared with.
3. **Who does what.** One question per Position, such as **Who is the Sales lead?** Only people who may fill every place are offered; **Why is someone missing?** says why. A Contact cannot approve, be told or be shared with; a Guest cannot stand in. Invite people on the Members page first: set-up invites nobody and changes no role.
4. **Check before you set up.** How many things are made, **Who will see what** (each person's Metrics and why), and the **Shares the Starter Kit proposes**, each with a box. A Share that would show more, or lets someone change something, starts unticked, except that a Viewer Share for someone's own Position, where they are not asked for the number, starts ticked. Only ticked Shares are made.
5. **Messages.** The check names who is not asked for which number, and why. A Contact not asked for a number sees nothing of it.

Rules for the result:

- A **Total** is made over the Metrics of every line, with the target the Starter Kit names. It takes no values and is never open: a Share of it shows its sums only to someone who also sees every Metric it adds up. Only its owner can open it. **Who will see what** then says "no sums".
- Its Metrics count from the first period one of them has a value, also history you paste later.
- A Send Snapshot step gets its dashboard when both are made in the same go. What was set up stays as it is, whatever happens to the Starter Kit later.
- An empty Position leaves the place open ("nobody yet" on a Task). A Workflow with an Approve step is not made while an Approver is empty. Nobody approves their own value. A Snapshot recipient the dashboard is not shared with gets nothing, and the form says so.
- **Large sets.** One set-up makes at most 200 Metrics, checked against the Workspace's limit before anything is made. It makes them a few at a time, with dashboards and Shares last; keep the page open. If it stops, what was made stays: archive or delete what you do not want, or set up the missing lines again.
- Afterwards everything is ordinary and yours to change. Each Metric counts towards the limit and is in the Audit Log. Uninstalling deletes Ziffr's record of the set-up, and a Workspace Export leaves it out. A Metric remembers the entry it came from, as does a Metric started from an entry under **New metric** (which gets the entry's Tags; the Metric's page says if a limit kept some off).

When Metrics that take values were made, the result page offers **Fill from n8n** and **Fill from Zapier** ([copy blocks](12-managing-metrics.md#who-submits) instead of a file). Each has one button per template. The n8n download covers all those Metrics, with a starter sheet naming each slug; Metrics computed from others are left out. Where the Starter Kit says which template fills which entry, the page says so, with the template chosen.

## Add a line

Once part of a Repeat was set up, add one more salesperson or site. Sara Lindqvist adds a new salesperson to Northwind's forecast:

1. Open **Installed**, then the Starter Kit's card.
2. Choose **Add a …** in the Repeat's own word, such as **Add a Salesperson** or **Add a Site**.
3. Give a name no other line has and pick the people. The other Positions keep the people of your last set-up; change any.
4. Under **Add to what is set up**, tick what the new Metrics should join. Only this one line is made, and what the other lines got is chosen for you. Each widget says who would newly see the Metrics.
5. Check **Who will see what** and confirm.

| Box under **Add to what is set up** | Starts |
| --- | --- |
| The Workflow made for the whole set, when it is yours | Ticked |
| Widgets that show most lines' Metrics, on dashboards you may change | Unticked where anyone would newly see the Metrics, or where the dashboard is shared with a Group |
| A Total you own, counted from **A day in the first period it counts** (today to begin with) | Ticked. Earlier totals stay; from then on a period is shown only to people who also see the new Metric |
| An open Total | Unticked: ticking puts the new numbers inside sums others can read. If a Total is opened while you look, your tick is dropped |

**Left to do by hand** lists what Ziffr does not change, such as someone else's Workflow, dashboard or Total, a Workflow step that names the new person's Position, or a Share of something made before. Removing a line is not automated: archive its Metrics (for one a Total counts, you are asked up to which period it counts).

## Where a Starter Kit's numbers come from

The preview shows a table **Where the numbers come from** under **What it brings** (**What it adds** on a Marketplace page). Metrics with the same answer share a row, and the creator may add a note. Where nothing is said, the row names the ways the Metric accepts. A number reaches Ziffr either by asking a person or from another system through a [Feed](27-connections-and-data.md#feeds).

| The row says | What it means |
| --- | --- |
| **Ask a person** | Ziffr asks by the ways named under it, such as web form, email, Slack or Telegram |
| **Ask a person, or another system sends it** | Your choice. A system sends it with n8n, a SQL Feed or another program |
| **Ask a person, or fill it from** a system **(template included)** | An n8n template comes with the Starter Kit, which you connect |
| **Another system sends it** | A person cannot send it. The kind of system, such as CRM, may follow |
| **Ziffr calculates it** from other Metrics | Nothing to do |
| **The target** of another Metric | Set it on that Metric's **Targets** tab |
| **The targets** of each Metric named, **added up** | A Total's target: set targets on each Metric it adds up |

**Included** lists what installing brings, including Workflows with what each does and the templates delivered, and **What you still need** what you provide: people, connections, targets, Approvers, Snapshot recipients and an Owner where there is a Theme. Both are also in Help once installed, and in **Choose parts yourself**.

Nobody is asked for a number another system sends or one set as a target: **Make me the Submitter of their values** covers only the others. **Ask me also for …** makes you the Submitter of those too. You can add Submitters later; whoever holds a Position submits only those numbers. A Starter Kit installed before Ziffr kept this shows it after an update.

## A Starter Kit's guide

A **Starter Kit Guide** is what the creator tells you about the Starter Kit.

1. Before installing, open **How it works** in the preview.
2. After installing, choose **Read its guide** on its card or its page, or open Help, where **Guides from your Starter Kits** lists them.

It has up to five sections: **What it's for**, **What you need**, **First steps**, **Each part** and **Questions**; only filled ones show, and **What it's for** and **First steps** open first. Ziffr's own each have a short one: what it is for, what you need and up to three questions. The message that says a Starter Kit is installed offers **Read its guide**. In Help it is at the top on the Starter Kits screen and chapter list, further down on other screens. Ziffr refuses a file whose guide has a link, picture or code before it shows anything. It is headings, paragraphs, lists and bold words only, with no links, pictures or code; text aimed at assistants is listed with the others.

Owners, Admins and Members read guides, not Guests. A guide changes no rights and is never part of a Snapshot, View Link or message. Updating replaces it, uninstalling removes it, and a Workspace Export does not hold it. A Starter Kit installed before Ziffr kept guides gets one when updated.

## Reporting a Starter Kit

While the Marketplace connection is on, a Marketplace Starter Kit can be reported, for content that is illegal, uses someone else's work or name, is harmful or misleading, or is spam.

1. Choose **Report this Starter Kit** on its page.
2. Fill in the Marketplace's form in the new tab. It opens with the Starter Kit and version filled in, and what you write goes from your browser.

Your Ziffr sends nothing and the Marketplace is not told which page you came from. Reporting changes nothing; to remove a Starter Kit, uninstall it.

## A withdrawn Starter Kit

A Marketplace can withdraw a Starter Kit, for example if it copied someone's work. When an Owner or Admin opens the page, Ziffr asks once a day; the row then says **Withdrawn from the Marketplace**, the reason and **What you installed stays as it is.** Nothing is removed or changed, no update is offered and it cannot be installed from the Marketplace again. Everyone who sees installed Starter Kits sees the line, and Owners and Admins see it under **Find a Starter Kit** too. Use **Uninstall…** if you no longer want it. Ziffr believes a withdrawal, and taking it back, only when the Marketplace signed it.

## Updating a Starter Kit

A newer version that is offered to you is accepted under [Kit offers](33-kit-offers.md#accept-or-decline-an-offer).

Owners and Admins (an Owner, if it holds Themes) update from a newer file:

1. On **Installed**, open the Starter Kit's card and choose **Update from a file…**.
2. Pick the file. Its version must be higher than the installed one. For a file, tick **I install a file the Marketplace did not check.**
3. Read **What’s new in this version**, if the publisher wrote it, and what happens to every item (added, changed, removed or the same), confirm the same warnings as when installing, and choose **Update to …**.

| Item | What happens |
| --- | --- |
| Unchanged by you | Replaced by the new version |
| Changed by you (a renamed template, an edited Theme) | Stays yours; the new version is offered beside it |
| Dropped by the new version | Removed, or kept and no longer marked as from the Starter Kit if you changed or use it |
| Removed by you | Not added again |

The update happens whole or not at all and is in the Audit Log. A new major version, such as 2.0.0, warns that things may look or work differently. A changed or removed logo shows as **The logo changed**, old and new side by side; a logo you set or removed is never replaced. A Theme nobody changed gets the new logo. Things made from the Starter Kit never change.

**New versions offered**, at the top of **Installed**, lists changed items with a newer version waiting. **Take the new version** replaces yours; yours stays in its **Versions**.

For Ziffr's own and Marketplace Starter Kits, **Version … comes with this Ziffr…** or **Version … on the Marketplace…** does the same without a file.

## A Starter Kit with a price

Some Starter Kits have a price. Such a kit has a free trial from the day you install it. The top of the Starter Kits page shows each one with the days left, the price in the seller's words and the seller's links.

When the trial is over, or the last day of your unlock code has passed, the kit is locked: what it made can no longer be changed, its Metrics show no value, and its Dashboards, Decks and Workflows are closed. Your numbers are kept. You can still export them and uninstall the kit, and what you made yourself is not touched. The owner of a locked Dashboard or Deck can still delete it from its closed page, and a Metric Owner can still delete the kit's Metrics.

A [Workspace Export](../reference/workspace-export.md) keeps the trial and the lock: a Workspace moved to another Ziffr is locked on the same day there.

To unlock it, an Owner or Admin gives the **unlock number** shown on that page to the seller, and enters the **unlock code** they get back. The code works without any connection to the seller.

## Uninstalling a Starter Kit

1. On **Installed**, open the Starter Kit's card and choose **Uninstall…**.
2. Read what goes and what stays, and confirm.

Unchanged, unused items are removed. Items you changed and Themes in use stay, no longer marked as from the Starter Kit. Metrics and everything else made from it stay. If a kept Theme still shows the Starter Kit's logo, **Also remove the author's logo from this Theme** is ticked for you; a logo you chose stays. The Audit Log records it, with how many Themes lost the logo. Themes that a dashboard, deck or Workspace default uses are kept.

## My Starter Kits

**My Starter Kits** is off unless whoever runs the Installation switches it on ([Installation settings](29-installation-settings.md#my-starter-kits)). It is then under **Developer → Starter Kits** for Owners, Admins and Members (not Guests or the demo), listing your **Starter Kit Drafts** with their number; **My Starter Kits** under the **Made by us** view of the Starter Kits page leads there. With [Developer tools](02-getting-started.md) switched on, **Developer → Test** checks a draft or a file for mistakes and shows what it brings, without changing anything, and lets you try a draft in your Nordwind Workspace. Only you see your drafts, not even an Owner. A new one says **Draft** until it is published. As a Guest you do not see them; they are back when you are a Member again.

Each row shows its name, version and [where it stands](#publish), and one main button: **Continue**, **Update** (once a version is published) or **Finish publishing** (while the Marketplace waits for you). **More** (⋯) holds the rest, and **Create a Starter Kit** and **Import** are at the top. Open a draft from its row (**Workspace → Starter Kits → draft name**). **Delete** removes a draft for good and changes nothing else. Your drafts are deleted if you are removed from the Workspace.

## Create a Starter Kit

1. Under **Developer → Starter Kits**, choose **Create a Starter Kit**.
2. In **What's in it**, tick things in the tabs **Dashboards**, **Decks**, **Workflows**, **Widgets**, **Themes** and **Metrics**. One thing is enough.
3. Give it a name and choose **Save the draft**, then **Open the draft**. Ziffr asks for no id or version and never fills in your name. You need not save anything as a template first.

**Where the numbers come from.** Below the draft's contents, **What's in it** has a section for this:

- **A Feed.** Owners and Admins choose one of the Workspace's Feeds and the Feed template that fits your system, then **Add the Feed**. The Metrics the Feed fills join the draft, and whoever adds the Starter Kit is offered that template under "Where the numbers come from". The Feed's name and Feed Key are not put in the file.
- **An n8n workflow.** Upload the file n8n exports, as it is. Ziffr removes webhook ids, credentials, the Feed Key and the other secrets it recognises, the column list of a sheet or table, the time zone and the details of your n8n, and lists what it removed. The kept file is named after the workflow inside it, not after the file you uploaded. A header or query value is emptied unless its name is a plain one such as Accept, Content-Type or limit. A document, sheet or channel you picked from your own account is emptied, so whoever installs picks their own. **Remove** takes a workflow out again.
- **What is written into the workflow.** Ziffr cannot recognise every secret, so it lists the workflow's name, each step's name and note, and everything typed into a step, such as addresses, code, test numbers and references that name something in quotes, grouped by step. All of it is published as it stands. Change or empty what is yours, then choose **Confirm and keep**. Until you do, a changed value is marked as not kept: publishing stays closed and leaving the page asks first. Names of steps and columns are changed in n8n: rename there and upload again. A draft with a workflow that is not confirmed cannot be published, and any change to its workflows asks you again. A workflow name that still holds “ · ” gets a note: Ziffr puts Metric and Workspace names after it in downloads, so check that yours names none.

The workflows stay with the draft and are published with each version. Their names are shown in the Marketplace.

The draft is version 1.0.0, with an id beginning `unpublished/` and license CC-BY-4.0. A computer is the better place.

- The Metrics a picked dashboard, deck or widget shows come along, with those their formulas read; the window names them.
- Offered: dashboards you may change and see every Metric on (not stories), your own decks (made or from the old editor; typed words are left out of [a made deck](20-decks-and-themes.md#saving-a-made-deck-as-a-deck-template)), Metrics you see, and Workflows and Themes.
- A [Total](12-managing-metrics.md#adding-up-metrics-a-total) goes in with the Metrics it counts today, so tick them too: where one is missing, the whole Total is left out and listed. Set up makes it again over the new Metrics. A Total that came from another Starter Kit and adds up one Metric per line of a list (one per salesperson, say) goes in once you set it up and ticked the Metric each line gets. A new version of a Starter Kit does not change the Total you already have.
- **Hierarchies** (a Business feature) go in as their name, the Items with their places today and the numbers attached to them: no Owners, access or values. Set up lists them under **Hierarchies to make**; you become their Owner. A Hierarchy of the same name stays as it is, also with a newer version of the Starter Kit. Without the feature, Hierarchies are left out, and Ziffr says so.
- A deck goes in only if a slide shows a Metric. No values and no people go in, and notes tied to one period or row stay out. Widgets that look alike are listed by their numbers. Whoever installs finds a widget under the Starter Kit's name. What stays out is listed with the reason.
- **Widgets** lists your team's Widget Templates and widgets on dashboards you may change. Not listed: other Starter Kits' templates, widgets without a Metric, notes, free layouts and Tag widgets. Ziffr writes **widget** and the View beside an untitled one, such as **(widget, Line)**. A Starter Kit with a widget needs Ziffr 0.22.

To change a draft, choose **Continue** (or **Update**). **Add more to the Starter Kit** adds things. **Take it again** copies one thing from your Workspace again, shows **Was** and **Now** and saves when you confirm. **Remove** takes one thing out, first naming what else goes; something used elsewhere in the draft cannot be removed first. Removing also takes the Metrics and View Designs only that thing needed, unless you ticked them yourself; a Theme stays until you remove it. If something cannot be removed or the checks fail, the window says why. **Take it again** keeps what its step has no field for, such as Positions, Repeats, Totals, the guide and set-up questions, and is not offered for a thing that did not come from your Workspace. A draft keeps at least one thing. If the result would fail the checks, or the draft changed meanwhile, nothing is saved.

## Tell people

A draft has five steps above it: **What's in it**, **Tell people**, **Set-up questions**, **Preview** and **Publish**. You can go to any.

1. Open **Tell people**.
2. Under **Its card in the list**, enter the **Name**, one sentence and the **Author** (your name, team or company; everyone who sees the Starter Kit reads it). A logo and tags are optional.
3. Under **What they should know before adding it**, say where each number comes from and choose the license. Under **Help they get after adding it**, write the guide if you like.
4. Choose **Save and stay here**, or **Save and go to step 3: Set-up questions**.

Beside the fields, **What your users see** shows the card, the kit's page and the guide as you type. Each field has a number, and the same number marks where it shows; the spot of the field you are in is highlighted. On a narrow screen, choose **See what they see**. A screenshot and a square Icon are not part of the draft: you add them on the Marketplace after publishing.

Sentence and Author start empty; [Publish](#publish) waits for both. The license is **CC BY 4.0** (anyone may use and share it, naming you) or **MIT**. A file that names another keeps it. The rest is as in [Describe your Starter Kit](#describe-your-starter-kit). Under its links each step says what to do now and next, and the main button names where it takes you. What stops a save is listed above the buttons.

## Preview

1. Open **Preview**: it shows your Starter Kit as an installer sees it, with Sample Data and **Try it**.
2. Fix what is listed first, such as a missing sentence. Nothing here installs or publishes anything. Flows for n8n that the Starter Kit brings are listed below the preview.
3. Switch **Desktop** and **Phone** (a 390 pixel frame; a phone shows only the first widgets, and decks and Workflows only listed). A line above the frame names what to look at on a phone. For the desktop size, open the draft on a computer.
4. Under **Made for**, choose **Desktop**, **Phone** or **Both**, tick **I looked at these sizes**, and choose **Go to step 5: Publish**.

Both choices are needed to publish. Changing the size, contents, guide, questions, roles or lists removes the tick. A file you upload keeps what it says it is made for, but still needs your tick. Whoever installs reads your choice as your statement.

## Publish

Publishing puts your Starter Kit on the Marketplace. It works while the [Marketplace connection](#from-the-marketplace) is on, for your own drafts, not in the demo or a Nordwind Workspace. Have your email inbox and an authenticator app ready. It takes about 3 minutes.

**Whom it is for** is at the top of the Publish step. For **Business Function** and **Industry**, tick one or more values or **Any**, then **Save**. Both need an answer; in the app people [filter](#browse-starter-kits) by them. Until then the step says so and the publish button stays off.

1. Open **Publish**. It shows **Your last try** and asks the Marketplace when you open the step and when you come back to the tab. **What will happen** lists the steps. Put right everything under **Still missing** (also any email address, phone number or bank account number in a text).
2. Choose **Open the publishing tab**. It is a second tab so the Marketplace can never reach the tab you work in.
3. There, check the workflows that go with this version: they are the ones kept under **What's in it**, and you see what people will see before they accept them. A version with workflows needs Ziffr 0.59 or later. Then choose **Open the Marketplace window**. Allow pop-ups if asked and press again.
4. In the window, enter your email address and then the code mailed to you (skipped if signed in).
5. The first time, choose your publisher name, set up your authenticator app and keep the backup codes.
6. Tick that you may publish it, enter the code from your app and press **Publish**.

When you publish an update, the new tab has **What’s new in this version**. It is optional, but a short note helps people decide to update: they read it before they accept, and in the Starter Kit’s version history on the Marketplace. It is plain text of up to 500 characters, with no web addresses. A version with a note needs Ziffr 0.56 or later. The field starts empty each time, and a first version has none.

Keep both windows open until the Ziffr tab says **Published**, **Not listed yet** (with reasons), **Refused: nothing was published** (with what was found), confirmed and waiting, or that a window closed early. If the file was not taken, close the window, fix what it names and open it again. Nothing is published until you confirm, and a file nobody confirms is dropped after an hour. A window closed early leaves the button to open it again. Your Marketplace sign-in never passes through Ziffr, and Ziffr stores no Marketplace password.

**What the Marketplace gets:** the file (with the Author and every text in it, including names you typed), your Ziffr's address and your browser's network address. Later your Ziffr asks where your Starter Kit stands. No values are sent. Each opening of the window is in the [Audit Log](26-members-and-access.md#audit-log), with name and version.

**Id and version** are set for you. The draft takes your publisher name once it is live; until then its id begins `unpublished/`. The first version is 1.0.0; then the first number goes up when something was removed, the second when something was added, the last for other changes. Removed means a Metric, template, design, Theme, Position or list.

**Developer → Starter Kits** shows where each draft stands; **Check status** under **More** asks again (**Check again** on the Publish step).

| It says | What it means |
| --- | --- |
| **Draft** | Not handed over |
| **Waiting for you** | The Marketplace has the file. Confirm it with your code |
| **Waiting** | Confirmed, not signed yet |
| **Waiting for release** | For `ziffr/` kits: a release on GitHub is still needed; check there that name, version and fingerprint match |
| **Taking a closer look** | Not listed yet; reasons are shown |
| **Refused** | Not published; change the draft and publish again |
| **Live** | Listed |
| **Withdrawn** | Taken off, with the reason |
| **Expired** | Not confirmed in time; open the window again from step 2 |

The status is about the file you sent last, not about later changes. Over plain `http` (except `localhost`) the Marketplace takes no file from your Ziffr: use **Download JSON** and upload it on the Marketplace.

## A draft's file

A draft is a Starter Kit's JSON file that you can change with any editor or AI assistant: at most 1 MiB, and at most 20 drafts. [Add a role to a Starter Kit file](../guides/add-a-role.md) shows how to add an approver and a list.

1. On a draft, choose **More**, then **Download JSON**, and change the file.
2. Choose **More**, then **Upload changed JSON**.
3. Read what the file does to your draft: what it **Removes**, **Changes** and **Adds** (Metrics, templates, View Designs, Analysis Recipes, Themes, Positions, Repeats and the guide; a changed item that loses something besides its description says so). Then choose **Replace my draft** (or **Keep my draft**). An older file takes newer work out. If the draft changed after the list was shown, upload again.

To start from a file, choose **Import**, then **From a JSON file**. From a public repository choose **Import**, then **From GitHub**, and paste the address from github.com, such as `https://github.com/owner/repository/blob/main/my.pack.json`, with nothing after `?` or `#`. No GitHub account or token is stored. For a private file, download it and upload it instead. If Ziffr cannot read the file or reach GitHub, it says no more than that; a refused address's reason stays under the field. **Check GitHub for changes** under **More** reads it again and publishes nothing. Limits: 30 reads an hour for you, 500 for the whole Installation.

A file with a problem changes nothing and each problem is named with its line. A file with another id cannot replace the draft; **Add as a new draft** keeps both. In a draft made with **Create a Starter Kit**, items you changed or removed in the file no longer match your Workspace's and have no **Take it again**. Adding such a thing again puts a copy beside what you wrote.

## Export as Starter Kit

Make a file of things from your Workspace to share or keep. Everyone but Guests can. Where My Starter Kits is on, its draft steps replace this.

Anna Weber exports Northwind's sales Metrics and dashboard so the next office can use them:

1. On **Starter Kits**, open **Installed** and choose **Export as Starter Kit…**.
2. Tick Metrics, Metric Catalog entries from Starter Kits, Dashboard, Deck and Workflow Templates, View Designs and Themes. Under **Dashboards**, **Decks** and **Workflows** you can also tick the ones you use: they go in as templates, with the Metrics they show.
3. Enter the name, an id such as `northwind/saas-metrics`, the version, summary, author and license.
4. Choose **Next: describe it**.
5. Where people or Groups submit, approve, stand in, are told or have a Share on what you picked, **Who does what** comes first: see below.
6. Fill what you like in [Describe your Starter Kit](#describe-your-starter-kit), then choose **Download Starter Kit**.

The file holds descriptions and layouts, never a value or a person, and only Metrics you see. You can pick a dashboard you may change, your own decks and the Workspace's Workflows. Shares are offered only for what you own; a Checklist item kept to a Group stays out.

**Who does what.** Each line shows one person or Group, or several who hold the same places, and what those places are, such as "submits Revenue; approves Weekly close". Type a Position name, such as *Finance lead*, or leave it empty. The same name on two lines makes them one Position. The names you see on this screen never go into the file, and Ziffr never fills a Position name from a person's or Group's name. Position names of an installed Starter Kit you picked from are suggested.

**Check the words.** Before the download, every text of the file is searched for the names, email addresses, handles and phone numbers of everyone in the Workspace (former members and Contacts too), for Group names and for the line names of a Set up. Each find is shown with where it is. Change the text for this file, or tick that the word is not about a person (a month called *May*, say). The download waits until nothing is left; your Workspace is not changed.

| Goes in | Stays out (and is listed) |
| --- | --- |
| Tags of picked Metrics, up to 5 per entry, only those you see (untick **Carry the Tags of the Metrics you pick**) | Your own other names for Metrics |
| **How it is defined**, up to 1,000 characters, one line (a Starter Kit with it is read only by a newer Ziffr) | A longer definition, or one with a web address, left out whole and listed (the Metric still goes in) |
| The chosen **Logo**, shown in a box in the window | A Theme's own logo where you chose another (the window says so), other logos, drawings on slides, picked fonts, texts with web addresses |
| Offered Metrics in widgets only while the Offer has **Beyond members** on | A Metric [calculated from offered numbers](16-offered-metrics.md) |

A Slot suggests the entry of the Metric the template was made with, if that Metric is in the file; a Derived Metric goes in only with its inputs. Things a Starter Kit installed keep their keys.

- **Tags**: up to five words to find the Starter Kit by, comma separated, 2 to 24 letters, digits, spaces or hyphens. Needs Ziffr 0.22.
- **Author** starts as your name; it is the publisher shown.
- **Logo (optional)**: a Theme's logo or an upload (PNG, JPEG or plain SVG, at most 128 KB and 512 pixels a side). Use only a logo you may share: the license does not cover it. The square **Icon** of a Marketplace listing is a separate picture, added on the Marketplace after publishing.

See [Writing a Starter Kit](../guides/packs.md), [For creators](../guides/pack-creators.md) and, since an export writes no roles or lists, [Add a role to a Starter Kit file](../guides/add-a-role.md).

## Describe your Starter Kit

This second step asks **Where the numbers come from** and writes the [guide](#a-starter-kits-guide).

1. For each number that takes values choose **Ask a person**, **Another system sends it** (with the **Kind of system**, such as CRM) or **Set once as a target**. Add a short note if it helps. Calculated numbers are not asked.
2. Fill the guide fields **What it's for**, **What you need**, **First steps**, **Each part** and **Questions**. Each is optional. **Each part** starts with the names of what goes into the file.
3. Tick **Put this guide into the Starter Kit** (it ticks itself when you type).

| You write | The guide shows |
| --- | --- |
| A line | A paragraph |
| `- ` before a line | A list entry; an empty line starts a new list |
| `1. `, `2. ` before lines | Numbered steps; `1.` after an empty line starts anew |
| `# ` before a line | A heading, at most 80 characters |
| `**` before and after words | **Bold** |

Limits: no links, addresses, images, HTML or code; 600 characters per paragraph or entry, 20 entries per list, 60 blocks per section, 32,768 bytes in all. **Download Starter Kit** names what does not fit. A field left empty leaves its section out; without the tick, or with all fields empty, there is no guide. **Each part** follows changes to the list unless you changed the field. **Ask a person** is chosen to begin with, or what an installed Starter Kit said. Where you picked from an installed Starter Kit with a guide, **Use its guide** fills the fields; take the words only if you may, as they are the author's. Starter Kits with Metrics or a guide need a Ziffr that knows the newer format.

## Set-up questions and Try it

Write what whoever gets your Starter Kit is asked at set-up, one question per screen. All of it is optional; where you write nothing, Ziffr uses its own words. Plain text only, no links, markup or email addresses. In a draft it is the **Set-up questions** step; in an export it is at the end of **Describe your Starter Kit**.

In a draft, **What your users see** shows the screens those words make, numbered like the fields, and says what each answer changes: your sentence also replaces the one from **Tell people** on the card and the kit's page, and a number asked becomes that Metric's target. On a narrow screen, choose **See what they see**.

| Field | What it is |
| --- | --- |
| **In one sentence, what does this Starter Kit do for them?** | Under the name on the first screen, up to 120 characters |
| **What happens once it is set up?** | 1 to 4 lines of 90 characters |
| **What should they have ready?** | Up to 4 lines of 90 characters |
| **Questions about people** | A question per place and list. Shown only when the file has any |
| **Ask a number at set-up** | For a number that is sent, not calculated: tick **Ask for a target for …**, write the question (90) and a short field name (40), and say whether one answer holds for a month, quarter or year. At most 3 |

Every field says how long it may be, and fields start empty. Only times at least as long as the Metric's period are offered. A Starter Kit with a set-up question is a newer format that an older Ziffr does not install. If you fill any of the first three, write the sentence and at least one line of what happens. The number typed becomes the target for every period in that time, as typed, not divided. In a draft without roles or lists, open **Roles and lists are added in the draft's file** and use **Download JSON** and **Upload changed JSON**. **Use its set-up questions** copies another Starter Kit's words; take them only if you may.

1. Choose **Try it** to walk through the set-up with made-up people. It checks the file as **Download Starter Kit** would, and works in every Workspace. Nothing is saved, made or sent.
2. Choose **Set it up** to end the try and see who would be asked.
3. Choose **Close** to return.

A Starter Kit may also list one to five steps to finish outside Ziffr, in `setUp.next`; see [Writing a Starter Kit](../guides/packs.md#steps-to-finish-outside-ziffr-ziffrpack5).

## A kit that brings a flow

A Starter Kit can bring a flow for n8n. When you add it, the last screen of the set-up and the kit's page point to **Connect n8n**, under **Flows you accepted** on [Kit offers](33-kit-offers.md#connect-n8n). There Ziffr makes what the flow uses, a new Feed and its key or a Webhook, and gives you the flow filled in, switched off.

## Offers from a kit's own repository

This needs Kit Tools. If your Starter Kit lives in a repository of your own (on GitHub, say), that repository can send each new version to your Workspace as a **Kit Offer**:

1. As an Owner or Admin, open [Access Keys](app:/settings/keys), tick **Offer Starter Kits to this Workspace** and create the key. It goes with no other permission. The box shows only when the Workspace has Kit Tools.
2. Store the key as a secret of the repository; the [API guide](../guides/api.md#offering-a-starter-kit-from-a-repository) has the call.

The repository can only offer kits and ask what became of its offers: it reads nothing else. Nothing is installed or updated until an Owner or Admin accepts the offer under [Kit offers](33-kit-offers.md#accept-or-decline-an-offer), where it is named after the key. **Look at it** says the offer was sent by your Access Key and shows its flows with their warnings; **Cancel** leaves it waiting. Revoke the key to stop it.

## Related

- [Marketplace guide](../guides/marketplace-guide.md)
- [Writing a Starter Kit](../guides/packs.md)
- [Templates](07-templates.md)

## App Looks in a Starter Kit

A Starter Kit can carry several App Looks. Its preview shows each one with its colours. Installing adds them to the Workspace's saved looks and **applies none**: each person picks a look on the Appearance page, and an Owner or Admin can apply one for everyone.

- A look whose colours are too hard to read is left out, with the reason; the rest of the Starter Kit installs.
- A Workspace keeps at most 20 saved looks. Looks that do not fit are named in the preview; delete one and take the next version to get them.
- A name already in use gets a number, such as "Harbour 2".
- An update replaces the looks you have not changed, except the applied one, which stays as it is so that nobody's screens change unannounced. Uninstalling removes them, except the applied look and looks you changed or renamed.

To put your own saved looks into a Starter Kit, pick them under **App Looks** when you export or create one.

## A Starter Kit with its own Workspaces

Some Starter Kits create several new Workspaces in your Organisation. Owners and Admins install one with **Import from file** or from a Kit Offer. Before anything is made, Ziffr shows:

- how many Workspaces it creates and what each is for;
- who fills each role. A role you leave empty is yours. A person you pick joins only the Workspace of that role;
- what each role gets to do there, such as submit values, approve, stand in or tick off Tasks. Approvers read the values they approve;
- where a Workspace has several Dashboard or Workflow Templates for the same thing, which one to make, or none;
- what would be shared with whom. Only what you tick is shared;
- the price words and the titles of the links that come with it;
- which numbers the new Workspaces pass to each other.

If the kit has things that are made once for each name you list, such as regions, list at least one.

What is made once for each line of a list, and what is computed from it, is left out when you list no line. The Audit Log of each new Workspace names every person added.

You are the Owner of every new Workspace. If one step fails, nothing is added. A Starter Kit of this kind can be installed once. If Ziffr stops in the middle of installing one, it removes what was made after half an hour; then you can try again. If the kit is unlocked with a code, its Workspaces share one Unlock Number, so a code typed in one unlocks all of them.

To remove it, open **Starter Kits**, then **Installed**, press **Manage** on its card, choose **Remove** and type the name of each Workspace it made. This deletes those Workspaces and everything in them. The Workspace you installed it from, and people's accounts, are kept. Only an Owner of all of them can remove it.
