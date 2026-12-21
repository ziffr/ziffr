<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/settings/starter-kits/** -->
<!-- covers: packages/core/src/pack*.ts; terms: Starter Kit, Slot, Placeholder -->
# Starter Kits

A **Starter Kit** is a file of ready-made things for a Workspace: Metric Catalog entries, Dashboard and Deck Templates, Workflow Templates, View Designs, Analysis Recipes and Themes. It holds no code. Open **Starter Kits** in the sidebar's **Workspace** group, between **Connections** and **Settings**; on a phone it is in the Workspace part of **More**. The page shows the path Workspace > Starter Kits. Owners and Admins have it there, and Members while [My Starter Kits](#my-starter-kits) is switched on. Other Members, and anyone looking at the demo, open it under **Workspace → Settings → Starter Kits**. Guests have no way to it.

Owners and Admins are also led here from where something new begins: an empty Dashboards, Metrics, Decks or Workflows page shows **Start from a Starter Kit**, and making a Metric, a deck or a Workflow offers **From a Starter Kit**. Both open this page, except on New metric, where **From a Starter Kit** [picks single Metrics](10-metrics.md) of added Starter Kits. The [New dashboard window](12-dashboards.md#creating-a-dashboard) offers **A Starter Kit** with the Starter Kits that make a dashboard: **Set it up** opens the chosen Starter Kit's own set-up, and **All Starter Kits** opens this page. The demo offers none of these.

## The views of the Starter Kits page

| View | Who has it | What is there |
| --- | --- | --- |
| **Find a Starter Kit** | Owners and Admins. It opens first. | [From the Marketplace](#from-the-marketplace), or [Ziffr's own Starter Kits](#ziffrs-own-starter-kits) while the Marketplace connection is off. **Import from file**, at the top right of the page (under the title on a phone), [adds a Starter Kit from a file](#installing-from-a-file). A line names each installed Starter Kit that was withdrawn or has a newer version, with **See Installed**. |
| **Installed** | Everyone but Guests. The number says how many Starter Kits there are. | [The installed Starter Kits](#the-installed-starter-kits), new versions offered and, where My Starter Kits is off, [Export as Starter Kit](#export-as-starter-kit). |
| **My Starter Kits** | Owners, Admins and Members, where [My Starter Kits](#my-starter-kits) is switched on. | Your own Starter Kit Drafts. |

Someone with only one view, such as a Member where My Starter Kits is off, sees the installed Starter Kits without a choice of views.

## The installed Starter Kits

**Installed** lists one row for each Starter Kit: its name and version, who it is by, what it added as counts (for example "6 Metrics, 1 dashboard, 1 Workflow") and anything that needs attention, such as a newer version or a withdrawal. Owners, Admins and Members see the list; Guests see no Starter Kits.

Each row has one main action. For Owners and Admins that is what comes next with the Starter Kit, such as **Set it up**, **Finish setting up** or **Open dashboard**; where there is nothing of that kind, and for everyone else, it is **Read its guide** (or **What it needs**), and for a Starter Kit with neither, **What it added**. **More** (⋯) holds everything else that applies to the Starter Kit and to you:

- **What it added**: the Starter Kit's sentence, its license, whether it is one of Ziffr's own or from the Marketplace, when and by whom it was installed, and every Metric Catalog entry, template, design and Theme it added.
- **Read its guide** and **Who does what**.
- The other things that come after a set-up, [Choose parts yourself](#set-up-with-positions), [Add a line](#add-a-line) and, in a Practice Workspace, **Fill with made-up numbers**.
- **Its page** and **Help**, as plain links, when the Starter Kit has them; for a Starter Kit that came as a file, not from the Marketplace, the link names its site and says the Marketplace did not check it.
- **Update from a file…**, **Report this Starter Kit** and **Uninstall…**.

Choose **More** again, or press Escape inside it, to close it.

Each Starter Kit shows "by" its author, with a small picture beside the name, and says who vouches for it. A Starter Kit from Ziffr shows Ziffr's mark and one line: **From Ziffr, through the Marketplace.**, or **From Ziffr.** for one that comes with your version of Ziffr. Only a Starter Kit that comes with Ziffr, or one the Marketplace signed under `ziffr/`, is shown so. Every other Starter Kit shows its own logo when it has one, except that a Starter Kit which only says it is from Ziffr shows no picture. Another publisher's Starter Kit installed from the Marketplace says **Published directly by @handle and checked automatically.** Where the Marketplace signed that a person looked at that version, it says **Published through the Marketplace as @handle. Checked by program.** The signature shows where the file came from, and the checks run on every Starter Kit are the protection. A Starter Kit installed from a file says **Uploaded file. The Marketplace did not check it. Its name and logo are what the file says about itself.** (**Its name is** where no logo is shown), shows the id as the file writes it, and, when the id begins with `ziffr/`, adds **This file says it is from Ziffr. It is not signed by the Marketplace.** There is no badge: read the lines. The logo is shown only here, in the install preview and on the update page, never anywhere else in Ziffr.

## Use this Starter Kit

**Use this Starter Kit** sets a Starter Kit up one question at a time. It is on Ziffr's own Starter Kits, on Starter Kits [from the Marketplace](#from-the-marketplace), on the preview of a Starter Kit from a file, and in [First Steps](07-getting-started.md#a-ready-made-set-or-a-single-number). It is for Owners and Admins. A Starter Kit with nothing to set up (no Dashboard, Deck or Workflow Template) has **Add to my Workspace** instead: it adds the Starter Kit and says what was added and where it is.

The set-up runs inside the app: the sidebar (on a phone, the bar at the bottom) stays, and Home is marked when you came from First Steps. Above each question are **Back** and how far you are, such as "Step 2 of 4"; under it are **Start over** and **Finish later**. Your answers stay in this browser tab if you open another page in between.

| Screen | When you see it | What it asks |
| --- | --- | --- |
| **Preview** | First, for one of Ziffr's own Starter Kits that is not installed yet. For a Starter Kit from the Marketplace, its page under **Find a Starter Kit** is the preview, and the set-up opens at the first question; **Back** from there shows this screen | The Starter Kit's name and one sentence, its first dashboard (or first slides) drawn with Sample Data, what happens once it is set up and what to have ready. For a file, its [Preview](#installing-from-a-file) comes first, and the questions follow |
| **A list**, such as your sales team | For each Repeat | A name and email address for each line, or someone already here. **+ Add another**, or paste a list |
| **A place**, such as who approves | For each other Position that is used | **I do**, **Someone already here**, or **Someone else** by name and email address |
| **Who provides these numbers?** | When no Position submits them | **I do**, other people (up to 5), or **Nobody for now** |
| **A number**, such as a quota | When the Starter Kit asks one | A figure for each line, or one, written as the Metric's target. **Add later** skips it |
| **Where do the numbers come from?** | When a number can come from a system | People type them, or from your system or a spreadsheet |
| **Ready to start?** | Last | Who does what, who is asked and when, what is made, the proposed Shares and anything you have to confirm |

**Set it up** makes the Metrics, dashboards, Workflows and decks. Nothing is written before it, except that a Starter Kit from a file is installed on its Preview. A Starter Kit from the Marketplace is installed when you press it: Ziffr fetches the file again and checks its signature and every rule once more. If the Marketplace cannot be reached, no longer offers that version, or now gives another file than the one you looked at, nothing is installed and Ziffr says why. Nothing is sent to anyone by the button's setting-up itself. A new person is added as a Contact; where their place needs a role, such as approving, you hold it until they have joined. If the set-up stops on the way, it says what was made, and **Try again** makes only what is missing. **Finish later** leaves; your answers stay in this browser tab, and the installed Starter Kit offers **Finish setting up**.

**Set up and ask.** Where people will submit numbers and you may ask them, the last button reads **Set up and ask {name}** (or **Set up and ask 3 people**), with **Send me a test of {name}'s email first** ticked. Pressing it sets everything up and then sends the first request for the current period at once. The test copy is a Test Message to your own address only; untick it to skip it. Pressing twice, or two people pressing, sends one request, and someone who stopped requests by email is not sent one (the last screen says so). In a trial where you have sent no value yet, invitations stay locked: the button reads **Set it up**, nobody is asked, and the steps are as below.

**The Theme.** A dashboard made by setting a Starter Kit up, here or with [Choose parts yourself](#set-up-with-positions), takes the Theme that the Starter Kit's decks name. If they name none, or different ones, it follows the team default. Dashboards you already have keep their look, and you can change it in the dashboard's theme picker. If that Theme shows the Starter Kit's logo, the dashboard takes it without asking, as the Starter Kit's decks do: the logo appears when the dashboard is presented or opened from a View Link. A Theme that shows the Starter Kit author's logo is not applied by itself: choose it in the dashboard's theme picker, which asks first.

The last screen says who was asked and what became of it, or who is asked and when, and opens the dashboard or slides. In a trial where you have sent no value yet, it asks for your first number, which opens invitations.

**Later, on the installed Starter Kit** (its main action, or under **More**): **Set it up** (never set up), **Open dashboard**, **Choose who provides them**, **Add a** line, set a number **for a new quarter**, **Change who approves**, **Invite the people from this set-up**, and [Choose parts yourself](#set-up-with-positions), a form where you pick each part. Only what applies to the Starter Kit and to you is shown.

### To finish, do this

Some Starter Kits end with steps you do outside Ziffr, such as adding a workflow to GitHub or pasting a setting. They show on the last screen under **To finish, do this**, with the line "These steps come from the Starter Kit's author." A link is written out in full and opens only when you click it. A text to copy has a **Copy** button; Ziffr never runs it or sends it anywhere. Ziffr fills in the name of your Workspace and the address numbers are sent to. Where the Starter Kit gets numbers from a system, **Create my Feed Key** makes a new Feed and key when you press it, with your own permission (an Owner or Admin), and shows the key once in a field of its own. It is not saved in the Starter Kit. There is one such Feed for each installed Starter Kit: when you open the screen again, Ziffr names the Feed instead of making another. If you no longer have the key, make a new one under **Connections → Coming in → Feeds**.\n\nThe Preview shows these steps before anything is installed. Where a text to copy names a web address other than your Ziffr, Ziffr says which one, so that you can check it first. On a dashboard, an empty view of a Metric that this Feed fills reads **Waiting for the first run** to Owners and Admins until the first value arrives.

## Who does what in a Starter Kit

A Starter Kit may name **Positions**, such as "Sales lead" or "Salesperson": places that people fill when the Starter Kit is set up. It names no person. It may also have **Repeats**: parts that are made once for each line of a list, such as each salesperson or site.

The preview of such a Starter Kit shows this before you install it, and the installed Starter Kit keeps it under **More**, then **Who does what**:

| Section | What it shows |
| --- | --- |
| **Made once for each line of a list (Repeats)** | Each Repeat in the Starter Kit's words, the most lines it takes, and the Metrics, dashboards and Workflows each line gets. |
| **Who does what (Positions)** | Each Position, whether one person or several fill it (also once per line), and what it does: which Metrics it submits or stands in for, where it approves, which Checklist Items it is told or ticks off, and which Snapshot it gets. |
| **Shares it proposes** | Each Position the Starter Kit proposes to share Metrics or dashboards with, as Viewer or Editor. Installing shares nothing and sends nothing. |

An item you removed after installing is left out, and so are the Positions of a Workflow Template kept from another version of the Starter Kit. [Use this Starter Kit](#use-this-starter-kit) asks who fills each Position.

## Ziffr's own Starter Kits

While the [Marketplace connection](#from-the-marketplace) is off, **Ziffr's own Starter Kits**, under **Find a Starter Kit**, lists the fourteen Starter Kits that come with this version of Ziffr, for Owners and Admins. With the connection on, Starter Kits come from the Marketplace instead, Ziffr's own among them. Each is a card: a small picture of its first dashboard drawn with Sample Data and, where it brings a deck, the deck's first slide behind it, then its name, one sentence on what you get, a few of its Metrics (not on a phone) and, beside small icons, how many Metrics, dashboards, decks and Workflows it brings. **What’s inside** opens the full description, the other counts, the version and whether only an Owner can install it. The most common kinds of work come first. It works on any Installation, also a self-hosted one with no Marketplace: nothing is downloaded and nothing leaves your server.

Choose **Use this Starter Kit** to see the Starter Kit and [set it up](#use-this-starter-kit); **Finish later** leads back and installs nothing. A Starter Kit you have not added yet that has nothing to set up offers **Preview with Sample Data** instead: a view of its own beside the list (on a phone it covers the whole screen), which **Back to the list**, the close button or Escape close without adding anything. A Starter Kit's Preview shows, from the top:

1. The Starter Kit's name, version and one sentence about it, with its author and who vouches for them.
2. Its first dashboard, drawn with Sample Data and never your own values. On a phone you see the dashboard's first three widgets, one below the other, and how many more there are.
3. The button, **Use this Starter Kit** or **Add to my Workspace**, with whatever you have to confirm first, the license and the Starter Kit's links.
4. **How it works**, the Starter Kit's [guide](#a-starter-kits-guide). It stays closed until you choose it.
5. **What it brings**: how many items, [where the numbers come from](#where-a-starter-kits-numbers-come-from), who does what, and every item.

Its Dashboard Templates show made-up numbers under the Starter Kit's own Metric names; a Metric made once for each line of a Repeat is drawn for three made-up lines, such as “Commit, Salesperson A”. Under each Metric it shows its description and, where the Starter Kit has one, **How it is defined**: what counts, where the figure comes from and which adjustments are made. A Metric you set up from the Starter Kit gets that text, and it is yours to change. The same goes for **Other names**, the short words the author gave the Metric, such as “flowers” for “Flowers and decoration”: Quick add finds the Metric by them. A word another Metric of your Workspace already answers to is left out, and the page says so. These Starter Kits need no confirmation about where they came from; texts aimed at assistants, if one ever had any, would still be listed and need a tick. One of Ziffr's own Starter Kits is installed when you press **Set it up** (or **Add to my Workspace**), and the Audit log records it as installed from Ziffr's own Starter Kits. A Starter Kit that holds a Theme, such as SaaS metrics, Board meeting and Sales forecast, needs an Owner. A Starter Kit that is installed already shows its version instead of a Preview.

When a newer Ziffr brings a newer version of a Starter Kit you installed, that Starter Kit shows **Version … comes with this Ziffr…**, which shows what an update changes before it is done, as under Updating a Starter Kit. It is never applied by itself. While the Marketplace connection is on, such a Starter Kit takes its newer versions from the Marketplace instead, as **Version … on the Marketplace…**; once updated there it counts as a Starter Kit from the Marketplace.

## Made-up numbers in a Practice Workspace

In a [Practice Workspace](18-installation-settings.md#practice-workspace), a Starter Kit you set up can be filled at once, so its dashboards and slides have something to show. After setting it up choose **Fill with made-up numbers**; the same button stays under **More** on the installed Starter Kit. It fills the Metrics your Set ups made, a few at a time, and says how far it is.

- **Values** for every period from the start of the previous Fiscal Year, and never less than 13 months back (at least 8 quarters and 3 years for quarterly and yearly Metrics), so year on year, year to date against last year and the period before all work. They follow a mild trend and season in the Metric's unit, and are marked as imports.
- **Where a Metric has a Submitter, the latest two periods stay empty:** the one that ended last, which is the one a request asks for, and the running one. So you can try the Workflow: **Run today's steps now** asks for last week's figures, you answer, and the Approver approves. A period a Workflow already asked for is left alone too.
- **A Metric with no Submitter** is filled up to and including the period that ended last, so figures a system would send, such as **Closed this quarter** and **Pipeline value** in the Sales forecast, are not a week behind. The running period stays empty. Where the Metric follows a Workflow, that last value counts as through it (published, and locked where the Workflow locks), and an open request to follow it up is closed. To send such a figure yourself instead, [add a Submitter](10-metrics.md#adding-and-removing-a-person) before you fill.
- Made-up numbers start no Approval, task or message.
- **They belong together** in Ziffr's own Starter Kits (those that come with Ziffr and those the Marketplace signed under `ziffr/`; an uploaded file under such a name gets general numbers): a part is never more than its whole (overdue invoices within open invoices, orders in line with revenue). In the [Sales forecast](#the-sales-forecast-starter-kit) each salesperson's Closed this quarter grows through the quarter and starts again with the next, Closed is never above Commit nor Commit above Best case, every open deal of the Best case is in the Pipeline value, and some salespeople are above their quota and some below.
- **Targets:** a Metric where higher or lower is better gets a Target Series for the previous and the whole current Fiscal Year, periods still to come included, some a little above its values and some below. In the Sales forecast only **Commit** gets targets: the salesperson's quota, the same in every week of a quarter. A quota you set yourself stays and gives the quarter's other weeks the same one.
- Calculated Metrics and Totals work themselves out, and keep their Target Range as their only target. A Metric with a target range to stay inside keeps it, no Metric gets a Breakdown, and **nothing that is there is replaced**: a period with a value keeps it, and a target keeps its week. Outside the Sales forecast's quota, a Metric with a Target Series gets no more targets.

The button is offered only to you, only in your Practice Workspace.

## Whom a Starter Kit is for

Each of Ziffr's own Starter Kits says whom it is for: the industries, the kinds of customers, the Business Functions, the sizes and the countries it was made for. Ziffr uses this to suggest first the Starter Kits that fit what your Workspace and the people who manage it have told it, with the reason ("your industry", "your function"), and for the [filters](#search-filters-and-tags) you choose yourself. Suggesting never hides a Starter Kit: every one stays in the list. A Starter Kit from a file or the Marketplace may say it too. What you answered about your Workspace and your function stays in your Workspace; nothing is sent anywhere to rank Starter Kits.

## Installing from a file

On a phone the Starter Kits page says at the top that it is easier on a larger screen; see [Screens made for a larger screen](07-getting-started.md#screens-made-for-a-larger-screen).

Ziffr makes fourteen starting Starter Kits: SaaS metrics, Online shop, Agency or freelancer, Sports club and a Board meeting deck; five for the functions of a business that any company can use (Sales, Finance, People and HR, Customer support, and Operations and fulfilment); [Sales forecast](#the-sales-forecast-starter-kit), for the weekly forecast meeting; two for Ziffr's own figures (Workspace usage and, offered to Installation Admins only, Ziffr operations; both can be [set up with one button](16-workspace-settings.md#your-usage-as-metrics)); and [GitHub repository](#the-github-repository-starter-kit), which keeps the record of a repository's numbers. Each brings its Metrics, a dashboard and a Workflow, and names the ready n8n templates that can fill them. They come with Ziffr: while the Marketplace connection is off, install one from **Ziffr's own Starter Kits**, above, with no download. Their files are also in the `packs` folder of Ziffr's repository, to read or to install as a file.

**SaaS metrics** is the fullest: 13 Metrics with Tags, a monthly management report (a dashboard and a deck), a quarterly board deck, Workflows for the monthly and the quarterly close, an Analysis Recipe with its View Design, and a Theme that shows the Starter Kit's logo. It holds a Theme, so an Owner installs it. **Choose parts yourself** makes its Metrics, the monthly dashboard and a close Workflow in one go; its decks start from **From a Deck Template** on the Decks page, with the Starter Kit's Theme already chosen.

**Import from file**, at the top right of the Starter Kits page, is for Owners and Admins. A Starter Kit that holds Themes needs an Owner, since only Owners change Themes. The demo installs no Starter Kits and opens none. To make such a file from slides you have, see [Turn a PowerPoint into a Starter Kit](../guides/powerpoint-to-pack.md). The page links to these instructions too, under the button: **From PowerPoint or PDF?**.

1. Choose **Import from file** and pick the Starter Kit's file (at most 1 MiB). Ziffr checks the whole file before it shows anything. If something in it is wrong, it lists every problem with its line under the button, and installs nothing.
2. Ziffr opens the Starter Kit's Preview, laid out as for [Ziffr's own Starter Kits](#ziffrs-own-starter-kits): name, version, summary, author with its logo and who vouches for them, the first dashboard, **Use this Starter Kit** (or **Add to my Workspace**) with the license, **How it works** and, under **What it brings**, every item the Starter Kit adds. A Theme that comes with the Starter Kit's logo says so. Dashboard Templates, Widget Templates and View Designs are drawn with Sample Data, never your own values; Themes show their colours. Where the Starter Kit says what it is made for, the Preview says **Checked by the publisher on desktop and phone** (or the one of them): the publisher's statement, which Ziffr does not check. After installing, a Starter Kit's Widget Templates are listed under the Starter Kit's name where you [add a widget](12-dashboards.md#adding-a-widget), in a deck's Pool and in **Change view**.
3. It says **Uploaded file. The Marketplace did not check it.** Tick **I add a file the Marketplace did not check.**
4. If any text in the Starter Kit reads like an instruction to an AI assistant, such as "ignore your instructions", Ziffr lists each one. Assistants connected to the Workspace read Metric descriptions, but can only do what their key allows. Read them, then tick **I read the words aimed at assistants.**
5. Choose **Use this Starter Kit** or **Add to my Workspace**, which works once you ticked what is asked. The Starter Kit is installed whole or not at all, and the Audit log records it. **Use this Starter Kit** then opens the [guided set-up](#use-this-starter-kit) at its first question; **Add to my Workspace** closes the view and says what was added.

Installing by itself makes no Metric, Workflow, dashboard or deck, sends nothing and changes nothing already in the Workspace. Its Metric Catalog entries appear under **New metric** (a Derived Metric's entry only through setting the Starter Kit up), its templates where you start a dashboard, deck or Workflow, its View Designs under **Workspace → Library** (an Analysis Recipe as a View Design that draws it), and its Themes on the Themes page. Two Starter Kits may describe the same Metric, such as Revenue: the Metric Catalog then lists both, each under its Starter Kit. A Starter Kit that is installed already is not installed again: update it instead.

**A calculated Metric over a longer period.** A Starter Kit may carry a calculated Metric with a longer period than the Metrics it is calculated from, such as "Mood, weekly average" next to a daily Mood. Setting it up makes both. Each day is first combined into the week the way its own Aggregation says (added up, averaged or the last value), and then the formula is worked out; a week has no value until it is over. Ziffr checks the file and checks again at set-up, with the same rules as the [new-Metric form](10-metrics.md#calculated-from-other-metrics): the period may be the same as the inputs' or longer, never shorter ("A Metric cannot be split into shorter periods"), and an input set to Aggregation none cannot be combined, so the kit is refused and nothing is made. A file that breaks one of these says which entry and why. The longer-period Metric counts as one Metric for the Plan, like any other calculated Metric.

[First Steps](07-getting-started.md#a-ready-made-set-or-a-single-number) offers Ziffr's own Starter Kits to someone who makes a Workspace, ranked by what the Workspace says about its business.

## The GitHub repository Starter Kit

For anyone with a GitHub repository. A GitHub Action in the repository reads GitHub once a day and sends counts to your Workspace, so the figures GitHub throws away, such as traffic after 14 days and release downloads, are kept. Ziffr never calls GitHub and holds no GitHub token. It brings 31 Metrics in Popularity, Traffic, Releases, Code, Issues, Pull requests, Builds and Health, four dashboards (an overview with one or two figures for each group, and three with the rest), a deck, Repository review, and a Workflow, Weekly repository snapshot, that sends a Snapshot of the dashboard to the people you choose. Open dependency alerts are not part of it, because a shared dashboard would show them.

The Free plan holds ten Metrics: stars, forks, views, unique visitors, clones, downloads, commits, issues open now, pull requests open now and pull requests merged are a good start. Under **Choose parts yourself**, tick those. The Starter Kit cannot tick them for you yet.

When the set-up is done, the last screen shows **To finish, do this**: make a Feed Key, store it as a repository secret, add the address of your Ziffr as a variable, save the workflow file, and run it once with 52 days of history. [Send a repository's numbers to Ziffr](../guides/github-feed.md) has the file, the optional traffic token and every Metric.

## The Sales forecast Starter Kit

**Sales forecast** is for a team that calls its quarter every week. It is a Starter Kit of its own: the monthly **Sales** Starter Kit stays as it is, and you can have both. It has two [Positions](#who-does-what-in-a-starter-kit), **Sales lead** and **Salesperson**, and a [Repeat](#who-does-what-in-a-starter-kit) of up to 30 salespeople. **Use this Starter Kit** asks you to list each salesperson and to say who the sales lead is, and makes:

| What | What it does |
| --- | --- |
| **Commit** and **Best case**, one for each salesperson | The week's two forecast calls for the quarter, deals already won included. Each salesperson sends their own; the sales lead stands in for them. The target of a salesperson's **Commit** is their quota, one for each week. |
| **Closed this quarter**, **Pipeline value**, one for each salesperson | What they won since the quarter began, and their open deals that can still close in it. A CRM sends them, so nobody is asked unless you choose it. |
| **Team commit**, **Team best case**, **Team closed this quarter**, **Team pipeline value** | [Totals](10-metrics.md#adding-up-metrics-a-total) that add up the figures of all salespeople. Nobody sends them. |
| **Quota** | Worked out, not sent: [the target](10-metrics.md#reading-a-target) of **Team commit** for the week. That is the salespeople's weekly targets on **Commit** added up, unless you give the team a quota of its own. |
| **Commit gap to quota**, **Commit as share of quota** | Team commit minus the quota, and Team commit as a percentage of it. 0 or more, and 100 % or more, cover the quota. |
| **Pipeline coverage** | Team pipeline value divided by what is still missing (the quota minus Team closed this quarter). 3 times means the open deals are worth three times what is missing. |
| The dashboard **Weekly forecast meeting** | This week's call against quota and the change on last week, then the last 13 weeks, and each salesperson's commit against their quota. On a phone the call against quota comes first. |
| The Workflow **Weekly sales forecast** | Asks each salesperson on Monday for the week just ended. The values are due on Tuesday, with a reminder that day; the Metric Owner is told on Wednesday about a value still missing. A change of more than 25 % is marked unusual. The sales lead approves every value, which is then published and locked. Once the week is finished it sends the dashboard's Snapshot to the sales lead. |

That is 4 Metrics for each salesperson and 8 for the team: ten salespeople make 48. All are weekly. The money figures are in euro: for another currency, change the **Unit** with **Edit details…** on each Metric's **Description** tab. Those that people send, and their sums, have the **Aggregation** last value, so a widget shown by quarter shows each quarter's latest figure, never the weeks added up.

**Who sees what.** Each salesperson sees their own figures. The check before you set up proposes to share every figure with the sales lead: choose **Tick all for** them. A team figure is shown only to someone who sees [every salesperson's figure it adds up](10-metrics.md#who-sees-its-numbers); its owner can show it to others on its page.

**Sharing the dashboard** shows its Metrics too. A salesperson you share **Weekly forecast meeting** with sees every salesperson's **Commit** and quota, and with them **Team commit**, **Quota**, the gap and the share of quota. The **Share** panel warns of this, naming what else it shows. Share the dashboard only with people who may see all of that.

**The team's quota.** To begin with it is the salespeople's quotas added up: weekly targets on each salesperson's **Commit**, which is the only place you set them. A week has a team quota only when every salesperson has a target for it.

To give the team a quota of its own instead, such as one with a margin on top (the owner or an Editor of **Team commit**; only the owner while it is open):

1. Open **Team commit** and, on the **Overview** tab, find **What it adds up**.
2. Under **Target**, choose **Its own target**.
3. Open the **Targets** tab. **Add row** for each week, or **Paste from a spreadsheet** with two columns, the week and the quota.
4. Give every week of the quarter the team's quota for the quarter, also past weeks you still read, and press the **Save** button below the rows.

**Quota**, the gap, the share and the coverage then use the team's own quota, on the dashboard and the slides; a week without one has none of these, past weeks too. The slide with the gap by salesperson stays as it was: each row compares a salesperson with their own quota, so the rows need not add up to the team's gap. For one quota that holds in every week, use **Edit details…** on the **Description** tab and **Target from** instead; it keeps no history, so changing it changes past weeks too.

To go back, choose **Its Metrics’ targets added up** under **Target** on the **Overview** tab. This removes a **Target from** or **Target up to** set on **Team commit**. The weekly quotas you entered for it are kept but not used, and count again if you choose **Its own target** later.

**A new salesperson** joins with **Add a Salesperson** under the installed Starter Kit (see [Add a line](#add-a-line)): tick the team figures that should count them, then set their quota. **Someone who leaves:** archive their Metrics, choosing up to which week each team figure counts them; earlier weeks stay.

The Starter Kit also has two Deck Templates named **Weekly forecast meeting**. Set up makes the one whose slides [Ziffr makes](14-decks-and-themes.md#making-a-deck). If you installed the Starter Kit before, update it on the Starter Kits page, then start the deck with **From a Deck Template**. The other one was drawn for the old slide editor: started now, it makes Ziffr's own slides about the Metrics you pick, without its words and layout.

Three Themes come with the Starter Kit, **Forecast Navy** (the decks start with it), **Forecast Coral** and **Forecast Forest**: switch a deck's **Theme** on its page.

**Which week a figure belongs to.** Each week holds the figures as they stood at the end of that week. A reply to Monday's request counts for the week just ended. The form link in it starts at that week while the request is unanswered, and you can pick the running week under **For** instead (see [While a request waits](10-metrics.md#while-a-request-waits)). Once a value is in for the week, the link no longer offers it: to change that figure, also one sent back at **Approval**, sign in, choose **Record a value** and pick the week. In a week that spans two quarters, send the figures of the quarter the week starts in, as Ziffr counts that week to it. Earlier weeks can be brought in with [Paste values](10-metrics.md#paste-values-from-a-spreadsheet), and the team's figures count them: a team figure starts at the first week one of its salespeople has a value, and a week has a sum once everyone counted in it has one.

**Set the quotas.** What Set up made begins with **Next: set the targets**, with a link to each salesperson's [Targets tab](10-metrics.md#the-targets-tab). Give every week of the quarter their quarter's quota (**Paste from a spreadsheet** takes the weeks in one go) and press **Save**. At the start of a new quarter, add its weeks. The targets are changed by a Commit's owner, who is whoever set the Starter Kit up, and its [Editors](10-metrics.md#sharing-a-metric). A sales lead who did not set the Starter Kit up only sees the figures: to let them set quotas, the owner opens each **Commit**, chooses **Share** and makes them **Editor**.

**Pasting earlier weeks.** [Paste values](10-metrics.md#paste-values-from-a-spreadsheet) takes only Metrics you submit values for and refuses the others, even to their owner. First [add yourself](10-metrics.md#adding-and-removing-a-person) under **Who submits** on each of those Metrics, with **Ask them for the current value now** unticked; as their owner, tick **Record as history** so that nobody is asked to approve old weeks; then remove yourself again.

**A set-up made with an earlier version of the Starter Kit** keeps working as it is: its Metrics, formulas and decks are your own. To change to figures for each salesperson, update the Starter Kit and set it up again.

**Empty or below 0.** A team figure has no value in a week while one salesperson's figure is missing: someone with nothing sends 0. A calculated Metric has no value while one of its figures, or the quota it reads, is missing. Pipeline coverage also has none when exactly the quota is closed, and is below 0 when more is closed: then nothing is left to cover. The Starter Kit sets no Target Range for coverage; set your own on the Metric's page with **Edit details…**.

**In a Workspace of one**, nobody else can approve, so every value waits for your own check. Change the Approve step to **Unusual values only** if that is more than you want.

**From your CRM.** Instead of asking people, n8n can send each salesperson's **Closed this quarter** and **Pipeline value** every Monday from HubSpot, Salesforce or Pipedrive, and from the first two also **Commit** and **Best case** if you like. Choose **Fill from n8n** on one of these Metrics and a forecast template, leave its settings for the team's figures empty, since those are Totals and take no values, and give each salesperson a line in its **Owners** node ([what they send and when](../automations/crm-forecast-feeds.md)). A figure that came from the CRM is approved like any other, but its first value is not checked for being unusual. The Starter Kit marks **Closed this quarter** and **Pipeline value** as sent by a CRM, so **Choose parts yourself** asks nobody for them; a salesperson is proposed as their Viewer instead.

**From a spreadsheet.** **Fill from n8n** also offers Google Sheets and Microsoft Excel templates. Any figure of a salesperson can also be typed by whoever submits it.

**Without a CRM** or a sheet, add a person who sends them: open each **Closed this quarter** and **Pipeline value**, go to the **Description** tab and, under [Who submits](10-metrics.md#adding-and-removing-a-person), choose **Add a person**, pick the salesperson and choose **Add…**.

**The Snapshot.** Set up connects the Workflow's **Send Snapshot** step with the dashboard and the sales lead. To send it to others too, open the Workflow, add them in the step (see [The steps](11-workflows.md#the-steps)) and share the dashboard with them, or the link is not sent to them.

## Where a Starter Kit's numbers come from

The preview of a Starter Kit shows, under **What it brings** (**What it adds** on a Marketplace Starter Kit's page), a table **Where the numbers come from**. Metrics with the same answer share a row. A number reaches Ziffr in one of two ways: Ziffr asks a person, or another system sends it through a [Feed](16-workspace-settings.md#feeds).

| The row says | What it means |
| --- | --- |
| **Ask a person** | Ziffr asks by the ways the line under it names, such as web form, email, Slack or Telegram. |
| **Ask a person, or another system sends it** | The Starter Kit leaves the choice to you. A system sends it with n8n, a SQL Feed or another program. |
| **Ask a person, or fill it from** a system **(template included)** | The Starter Kit comes with an n8n template for that system, which you connect. |
| **Another system sends it** | The Metric takes no value from a person. Where the creator named the kind of system, it follows, such as CRM. |
| **Ziffr calculates it** from other Metrics | Nothing to do. |
| **The target** of another Metric | You set it on that Metric's **Targets** tab. |
| **The targets** of each Metric named, **added up** | The number is a [Total](10-metrics.md#adding-up-metrics-a-total)'s target: you set targets on each of the Metrics it adds up, such as each salesperson's quota on their **Commit**. |

The creator may say who or what sends a number and add a note; where they say nothing, the row names the ways the Metric accepts.

Under it, **Included** lists what installing brings, its Workflows with what each does and the templates delivered, and **What you still need** lists what is yours to provide: people to ask, connections to other systems, targets to set, Approvers, who gets a Snapshot, and an Owner where the Starter Kit holds a Theme.

Both are in Help with an installed Starter Kit, also one without a guide (the Starter Kit then shows **What it needs**). **Choose parts yourself** shows the same table and **What you still need**. Nobody is asked for a number another system sends or one set as a target: **Make me the Submitter of their values** covers only the other numbers, and whoever holds a Position submits only those too. **Ask me also for …** makes you the Submitter of the other ones where you would submit them; nobody else is asked for them either way. You can add Submitters later on each Metric's page. A Starter Kit installed before Ziffr kept this shows it after an update to a newer version.

## A Starter Kit's guide

A Starter Kit may carry a **Starter Kit Guide**: what its creator tells you about it. The Preview of a file or of one of Ziffr's own Starter Kits, and a Marketplace Starter Kit's page, hold it under **How it works**, closed until you choose it.

Each of Ziffr's own Starter Kits has a short one: what it is for, what you need and up to three questions. A Starter Kit of one of them installed from an earlier version of Ziffr gets this guide when you update it.

It has up to five sections, always under these titles: **What it's for**, **What you need**, **First steps**, **Each part** and **Questions**. A guide shows only the sections its creator filled. **What it's for** and **First steps** are open when the guide appears (when it has neither, its first section is); choose a title to open or close a section.

The words are the creator's, not Ziffr's. They are headings, paragraphs, lists and bold words only: a guide holds no link, picture or code, and Ziffr refuses a file whose guide has one, before it shows anything. Words in a guide that read like instructions to an AI assistant are listed with the others. A Starter Kit without a guide shows none.

**After installing,** the guide is in Help. The installed Starter Kit offers **Read its guide**, on its row or under **More**, and the message that says a Starter Kit was installed offers the same. In Help, **Guides from your Starter Kits** lists every installed Starter Kit that has one: at the top on the Starter Kits screen and in the list of chapters, further down on other screens. Everyone who sees the installed Starter Kits reads their guides: Owners, Admins and Members, not Guests. A guide changes nobody's rights and is never part of a Snapshot, a View Link or a message. Updating a Starter Kit replaces its guide with the new version's, or removes it when that one has none; uninstalling removes it. A Starter Kit installed before Ziffr kept guides has none until it is updated to a newer version. A Workspace Export does not hold the installed Starter Kits, so it holds no guide.

Installing adds only entries and templates. [Use this Starter Kit](#use-this-starter-kit) turns them into things you use. To pick each part yourself, choose **More** on an installed Starter Kit, then **Choose parts yourself**. It is for Owners and Admins.

The form opens with the whole Starter Kit chosen: every Metric ticked, the dashboard and the Workflow picked when the Starter Kit has exactly one of each, and, when you are the only member of the Workspace, you as the Approver when its Approve step asks for just one. Press **Set up** to take it all, or untick and change what you do not want. Setting up sends no request for values unless you tick **Send the first requests now**. When the Workspace has other members, Approvers start empty: you pick them.

| Control | What it does |
| --- | --- |
| **Metrics to make** | One box per Metric Catalog entry of the Starter Kit. A Derived Metric, such as Average order value, is computed from other entries; ticking it ticks those too, and they are made first. A [Total](10-metrics.md#adding-up-metrics-a-total), such as the team's commit, adds up one entry of every line of a Repeat; ticking it ticks that entry too. |
| **Tags on an entry** | An entry may bring up to 5 Tags, shown under its name. The Metric made from it gets them, matched by name with the Tags the Workspace has (so `finance` and `Finance` are one Tag, in its first spelling) and new ones made. If a limit is reached (10 Tags on a Metric, 200 in the Workspace) the Metric is still made, and the result says which Tags stayed off it: merge or delete Tags you do not need, then add them by hand. |
| **Make me the Submitter of their values** | Makes you the Submitter of the Metrics that take values. It sends nothing by itself. Untick it to add Submitters later under [Who submits](10-metrics.md#who-submits) on each Metric's page. |
| **Values come from the Feed** | Shown when the Workspace has a Feed. Makes that Feed the Submitter of every Metric that takes values and turns on the API Source, so a program such as the [Usage Feed](../guides/usage.md) fills them and nobody is asked. Only Feeds of this Workspace are offered. |
| **Dashboard** | One of the Starter Kit's Dashboard Templates, or none. Each Slot is filled with the Metric made from the entry it suggests; a Slot whose entry you do not make asks you to pick one of your Metrics. |
| **Workflow** | One of the Starter Kit's Workflow Templates, or none. If its Approve step asks for Approvers, pick each one, members of the Workspace. The Metrics that take values follow this Workflow. |
| **Send the first requests now** | Starts unticked, and says how many messages would go to whom, such as "13 messages to you": one for each Metric and Submitter. Ticked, each request asks for the period that ended last (last week for a weekly Metric), as the Workflow's own run does, which then does not ask a second time. Unticked, nothing is sent when you set up: the Metrics' Workflow asks at its next run, [for periods that are not already overdue](11-workflows.md). Without a Workflow nothing asks by itself; open a Metric you submit and choose **Ask me now** in its menu, or give it a Workflow. The result page says how many requests went out and names the Metrics nothing asks for. |
| **How many Metrics it makes** | A line at the top of the form, which changes with every box: "Makes 18 Metrics: 20 of 50 left in plan Small afterwards." The Metrics made for a Derived Metric are counted, also one over a longer period than its inputs. If the set goes past what the Plan holds but within its room, the line says by how many, and that the 14 days over the limit start. If it does not fit at all, the line says how many do, and **Set up** waits: untick some entries, archive Metrics you no longer track, or follow **change the Plan** to [Plan and usage](16-workspace-settings.md#plan-and-usage). Where the limit has no Plan name (a trial's 25, or one your Installation Admin set), the line says "the limit". |
| **Set up** | Makes it all. Ziffr checks everything first: if anything cannot be made, such as more Metrics than the Workspace's limit (see [Plan and usage](16-workspace-settings.md#plan-and-usage)) or a trial's 25, nothing is made and it says why. |

### Set up with Positions

For a Starter Kit that names Positions or Repeats, the form has more parts. A Starter Kit without them looks as above.

1. **Lists.** For each Repeat, **List each …** takes one line per salesperson, site or company: type its name, such as "Munich", and pick the people for its Positions. **Add a line** adds one; **Paste a list of names**, or pasting a column into a name box, adds many at once. A name is never filled in from a person's name. A line's name appears in the names of its Metrics ("Incidents, Munich"), which everyone who sees them reads, Guests included. A Repeat takes at most 50 lines, or fewer when the Starter Kit says so.
2. **Dashboard** and **Workflow** are picked once for the whole set and once **for each** line of a Repeat, one of each. A line's Metrics follow its line's Workflow, else the one for the whole set. A dashboard for the whole set takes every line's Metric in a Slot for several Metrics, and shows all of them to whoever it is shared with.
3. **Who does what.** One question per Position, such as **Who is the Sales lead?**; a Position for several people lets you tick several. Only people who may fill every place the Position takes in what you chose are offered, and **Why is someone missing?** says why: a Contact cannot approve, be told or be shared with, and a Guest cannot stand in. Invite a person on the Members page first; Set up invites nobody and changes no role. In a Workspace of one, you are filled in.
4. **Check before you set up.** How many Metrics, dashboards and Workflows are made; **Who will see what**, with each person's Metrics and why (submits it, shared with them, on a dashboard); and the **Shares the Starter Kit proposes**, each with its own box. A Share that would show someone a Metric they would not see otherwise, or lets them change something, starts unticked. One kind starts ticked although it shows more: where someone's Position submits a number they are not asked for, a Viewer Share lets them see it all the same. Only ticked Shares are made.
5. **Messages.** The check names who is not asked for which number, and why. A Contact who is not asked for a number sees nothing of it, as a Contact cannot be shared with. Nobody, you included, is sent a request when you set up, unless you tick **Send the first requests now**, which starts unticked and says how many messages would go to whom: one for each Metric and Submitter. Otherwise they are asked at the Workflow's next run. A Metric that follows no Workflow asks nobody by itself, and the result page names it.

A **Total** of the Starter Kit, such as the commit of all salespeople, is made over the Metrics of every line, with the target the Starter Kit names for it: its own, or the targets of those Metrics added up. Those Metrics count from the first period one of them has a value, also one that comes later, such as history you paste after setting up or last week's replies. It takes no values, so nobody is asked for it. It is never open: a proposed Share of it shows its sums only to someone who also sees every Metric it adds up, and **Who will see what** says "no sums" for anyone else. Only its owner can open it, on its page.

An empty Position leaves the place open: no Submitter, "nobody yet" on a Task, nobody told. A Workflow with an Approve step is not made while one of its Approvers is empty. Where someone submits values and approves them, the rules of Approval apply: nobody approves their own value. A Send Snapshot step gets its dashboard when that is made in the same go; a recipient the dashboard is not shared with gets nothing from it, and the form says so.

Afterwards everything is ordinary: change who does what on each Metric, Workflow and dashboard. Ziffr keeps a record of what was made; it decides nothing, uninstalling the Starter Kit deletes it, and a Workspace Export leaves it out. **Large sets.** One Set up makes at most 200 Metrics. The whole set is checked against the Workspace's limit before anything is made. It then makes the Metrics a few at a time and says how far it is; keep the page open. The dashboards and Shares come last. If it stops on the way, it says what was made, keeps that, and does not go on: archive or delete what you do not want, or set up the missing lines again.

### Add a line

Once something of a Repeat was set up, **More** on the installed Starter Kit offers **Add a …** in the Repeat's own word, such as **Add a Salesperson** or **Add a Site**. It makes only that one line: give it a name no other line has and pick its people. What each line got so far is chosen, and the people of the other Positions are those of your last Set up; change any of it. The check is the same as for Set up, and also lists:

- **Add to what is set up**, each with its own box: the new Metrics joining the Workflow made for the whole set, when it is yours (ticked), the widgets of several Metrics that show most lines' Metrics, on dashboards you may change, and the Totals of the set that you own. Whoever such a dashboard is shared with sees what a widget shows, so each widget says who would newly see the new Metrics and starts unticked where anyone would, or where the dashboard is shared with a Group, whose later members would see them too. Tick it to add them; **Who will see what** then names those people.
- A ticked **Total** counts the new Metric from the period of **A day in the first period it counts**, today's to begin with. Earlier totals stay as they were. From then on a period of the Total is shown only to people who also see the new Metric.
- An **open** Total starts unticked: ticking it puts the new Metric's numbers inside the sums that people who do not see it can read. If a Total is opened while you look at the check, your tick is dropped and the Total is listed again.
- **Left to do by hand:** what Ziffr does not change, such as a Workflow, dashboard or Total of someone else, a Workflow step that names the new person's Position, or a Share the Starter Kit proposes of something made before.

Nothing else made before changes. Removing a line is not automated: archive its Metrics. For a Metric that a Total counts, archiving asks up to which period it counts, and earlier totals stay.

When Set up has made Metrics that take values, its result page offers **Fill from n8n** for them, and **Fill from Zapier** ([copy blocks](10-metrics.md#who-submits) instead of a file). The n8n one is the same download as under a Metric's **Who submits**, for all those Metrics at once, with a starter sheet naming each Metric's slug. When the Starter Kit says which template fills which of its entries, the page reads "HR Starter Kit says Google Sheets can fill Headcount, Attrition" with the template already chosen, one button per template. Metrics computed from others are left out, since they take no values.

What it makes are ordinary Metrics, a dashboard and a Workflow, as if you made them by hand: each counts towards the limit, is in the Audit Log, and stays as it is whatever happens to the Starter Kit later. A Metric remembers the Starter Kit's entry it came from. The same holds for a Metric you start from a Starter Kit's entry under **New metric**: it gets the entry's Tags, and the Metric's page says if a limit kept some off.

## From the Marketplace

When an Installation Admin turned on the Marketplace connection, **Find a Starter Kit** shows the Marketplace's free Starter Kits to Owners and Admins, in place of the Starter Kits that come with Ziffr. The newest ones are there as soon as the page opens:

- **Suggested for you**: cards for up to three Starter Kits that fit your [Workspace Profile](16-workspace-settings.md) and the Business Functions of those who manage the Workspace, each with the reason, such as **Matches your industry**. A Starter Kit installed already is not suggested.
- **Good to start with**, where nothing is suggested: cards for Sales forecast, Board meeting deck and Finance, as far as the Marketplace lists them and your Workspace does not have them.
- **More Starter Kits** (**All Starter Kits** where there is no card): every other Starter Kit as one line of a list, with its name, one sentence and Business Function, newest first, with Workspace usage and Ziffr operations at the end. Where there are Starter Kits from others, they are in two parts: **From Ziffr**, the Starter Kits published under `ziffr/`, and **Community**, everyone else's. No Starter Kit is listed twice.

Beside its name each card says **Details**. A click anywhere on a card or a line opens the Starter Kit's page. While you search or filter, the Starter Kits are shown as lines only.

When the Marketplace has more Starter Kits than these, the page says it shows the first 50.

If your server cannot reach the Marketplace, or the Marketplace has not admitted your Ziffr yet, the page says **The Marketplace is not reachable at the moment. Please check back later.** with **Check again**. **Import from file** works as before, and so does **Installed**. The Starter Kits that come with Ziffr are not offered meanwhile; whoever runs the Installation can switch the connection off to get them back.

### Search, filters and tags

- **Search** looks at a Starter Kit's name, sentence, author and tags, and runs while you type, after a short pause.
- The **Business Function** buttons narrow to one function. While the page holds every Starter Kit of the Marketplace, they show how many Starter Kits each leaves, and only functions that some Starter Kit names are offered.
- **More filters** (on a phone **Filters**) holds **Industry**, **Company size** and **Kind of customer**.
- You choose one value for each filter, and all you chose have to fit. Starter Kits that name your choice come first. Starter Kits that name no limit follow under **Not limited to your choice**. Starter Kits made for something else are left out.
- A **tag** pressed on a Starter Kit's page shows the Starter Kits with that tag, one tag at a time. Press the tag again, above the Starter Kits, to take it away.
- **Clear** takes away the words, the filters and the tag. Filters always start empty: Ziffr never fills one in from your Workspace Profile.

A card has the tile of one of the Starter Kit's Metrics, as on a dashboard (figure, period, line chart, target and comparisons), its name and one sentence. The tile is drawn with Sample Data from the Starter Kit's own file; the name and the sentence show at once, and the picture follows. A card stays without a picture when the file cannot be fetched or fails a check, when the Starter Kit was withdrawn, when it has nothing to draw, or when Ziffr has fetched many files in the last hour. A card or line says **Installed** when your Workspace has the Starter Kit already, also when it came with Ziffr or from a file. A Community card or line names the author, and says **New creator** while that creator has published only recently (or a report against them was upheld).

Choose a card or a line to open the Starter Kit's page. Ziffr first checks that the Marketplace signed exactly that file; a file that fails is not shown. From the top, the page has:

- The name and one sentence.
- Who published it and how it was checked (**Published directly by @handle and checked automatically.**), and **New creator** where it applies. For a Starter Kit from Ziffr this is the one line **From Ziffr, through the Marketplace.** It needs no warning about where it came from.
- Texts aimed at AI assistants, when the file has any. They are listed. Before **Add to my Workspace** you tick **I read the words aimed at assistants.** A Starter Kit with **Use this Starter Kit** asks for no tick here: you tick it once in the set-up, before **Set it up**.
- **Use this Starter Kit** when the Starter Kit sets something up, otherwise **Add to my Workspace**. **Add to my Workspace** adds it at once. **Use this Starter Kit** adds nothing yet: it opens the first question of [Use this Starter Kit](#use-this-starter-kit), and the Starter Kit is added when you press **Set it up**; **Finish later** leads back and installs nothing. A Starter Kit that cannot be added here says why, and the button stays off.
- **What happens** and **What you need**, when the Starter Kit says so.
- The first part of its dashboard, drawn with Sample Data, with **Show the whole dashboard**.
- **What it adds**, closed until you choose it: the longer description, version, author and license, where the numbers come from, and every item.
- **How it works**, when the Starter Kit has a [Starter Kit Guide](#a-starter-kits-guide), the Starter Kit's tags, a link to its own page and **Report this Starter Kit**.

Opening the page asks the Marketplace for the newest Starter Kits from your server and says which Ziffr version you run, so that each Starter Kit comes in a version you can use; a search also sends the words you typed, and the filters and the tag you chose. To draw the cards your server fetches the file of each Starter Kit shown, which names it and its version, and keeps the drawing for up to an hour; opening a Starter Kit fetches its file again, as does each check while you set it up and **Set it up** itself, until it is installed. Nothing about your Workspace or you is sent. Nor is your Workspace Profile: suggestions are worked out on your server. Once a day Ziffr asks which installed Starter Kits from the Marketplace, or that came with Ziffr, have newer versions; an installed Starter Kit with one shows **Version … on the Marketplace…**, which shows what an update changes before it is done.

## Reporting a Starter Kit

While the Marketplace connection is on, a Starter Kit from the Marketplace shows **Report this Starter Kit**, on its page before you add it and under **More** on its row under **Installed**. It opens the Marketplace's report form in a new tab, with the Starter Kit and version filled in. The Marketplace is not told which page you came from, and your Ziffr server sends nothing: what you write there goes to the Marketplace from your browser. Use it for content that is illegal, that uses someone else's work or name, that is harmful or misleading, or spam. Reporting changes nothing in your Workspace; to remove a Starter Kit, uninstall it.

## A withdrawn Starter Kit

A Marketplace can withdraw a Starter Kit, for example when it copied someone's work or turned out to mislead. Ziffr learns this with its daily question about newer versions, which it asks when an Owner or Admin opens the Starter Kits page. The Starter Kit's row under **Installed** then says **Withdrawn from the Marketplace**, with the reason and **What you installed stays as it is.** Everyone who sees the installed Starter Kits sees the line; Owners and Admins see it under **Find a Starter Kit** too. Nothing is removed or changed: your Metrics, templates and Themes stay. No update is offered, and the Starter Kit cannot be installed from the Marketplace again. If you no longer want it, **Uninstall…** it as any other Starter Kit, under **More**. Ziffr believes a withdrawal only when the Marketplace signed it. The line goes when an answer carries the Marketplace's signed word that it takes the withdrawal back; an answer that merely says nothing about the Starter Kit changes nothing.

## Updating a Starter Kit

Owners and Admins find **Update from a file…** under **More** on each installed Starter Kit (an Owner, when it holds Themes). Choose the newer file: its version must be higher than the one installed. Ziffr checks the whole file and lists every item with what the new version does to it (added, changed, removed or the same) and what happens here:

- an item nobody changed is replaced by the new version;
- an item you changed, such as a renamed Dashboard Template or an edited Theme, stays as you made it, and the new version is offered beside it;
- an item the new version drops is removed, or kept without being marked as from the Starter Kit when you changed it or something uses it;
- an item you removed is not added again.

When the new version has another logo, or none, the update page says **The logo changed** and shows the old and the new one side by side. A Theme nobody changed here gets the new logo with the replacement; one you changed keeps what it has, and a logo you set yourself is never replaced, also when you take the new version. Where you removed the Starter Kit's logo, it stays removed.

A new major version, such as 2.0.0 after 1.4.0, says first that it may change how things look or work. Confirm the same warnings as when installing and choose **Update to …**. The update happens whole or not at all, and the Audit log records it. Metrics, dashboards, decks and Workflows made from the Starter Kit never change.

**New versions offered**, at the top of **Installed**, lists the items you changed that have a newer version waiting. **Take the new version** replaces yours with it; yours stays in its **Versions**, so you can bring it back.

## Uninstalling a Starter Kit

**Uninstall…**, under **More** on the Starter Kit's row, first lists what goes and what stays. It removes every item nobody changed and nothing uses. It keeps, no longer marked as from the Starter Kit, every item you changed and every Theme a dashboard, a deck or the Workspace's default uses. Metrics made from its catalog entries, and everything else made from the Starter Kit, stay as they are. When a kept Theme still shows the Starter Kit's logo, the window says so and offers **Also remove the author's logo from this Theme**, ticked by default: the Starter Kit that brought the logo is gone. A logo you chose yourself always stays. The Audit log records it, with how many Themes lost the logo.
## My Starter Kits

**My Starter Kits** is off unless whoever runs the Installation switches it on by setting `ZIFFR_PACK_DRAFTS=1` (see [Installation settings](18-installation-settings.md#my-starter-kits)). Then it is a view of the Starter Kits page, with the number of your drafts. It lists your own **Starter Kit Drafts**, which are Starter Kits being made, each with its name, version and [where it stands](#publish), **Draft** until you publish it. Owners, Admins and Members have it, Guests and the demo do not. Only you see your drafts, not even an Owner. Each row shows one main action: **Continue**, **Update** once a version was published, or **Finish publishing** while the Marketplace waits for your confirmation. Everything else about a draft is under **More** (⋯). **Create a Starter Kit** and **Import** stand at the top. A draft's pages show the path Workspace > Starter Kits > the draft's name, and **Starter Kits** in it leads back to the list. **Delete** removes a draft for good and changes nothing else in the Workspace. Your drafts are also deleted when you are removed from the Workspace. As a Guest you do not see them, and they are back when you are a Member again.

### Create a Starter Kit

**Create a Starter Kit** on My Starter Kits opens **What's in it**, with a tab each for **Dashboards**, **Decks**, **Workflows**, **Widgets**, **Themes** and **Metrics**. Tick what the Starter Kit takes, give it a name and choose **Save the draft**. One thing is enough. You are asked for no id and no version: a new draft is version 1.0.0 with an id that begins with `unpublished/` and the license CC-BY-4.0. Its sentence and its **Author** are yours to type in [Tell people](#tell-people); Ziffr never fills in your name or your address. You do not need to save anything as a Dashboard, Deck or Workflow Template first, and none is made.

The Metrics that a picked dashboard, deck or widget shows come along, with the Metrics their formulas read, and the window names them. Offered are dashboards you may change and see every Metric on (stories are not offered), your own decks, those made by Ziffr (a made deck goes in as [a Deck Template](14-decks-and-themes.md#saving-a-made-deck-as-a-deck-template) with its typed words left out) and those made with the old editor, the Metrics you see, and the Workspace's Workflows and Themes. A Starter Kit holds no values and no people. A deck goes in only when at least one of its slides shows a Metric, so a deck with only a title slide stays out. What stays out is listed with the reason, for example a Total, a formula that reads one, or the people who approve in a Workflow.

**Widgets** lists the Widget Templates your team saved and the widgets on dashboards you may change, when you see every Metric they show. Widget Templates that came with another Starter Kit are not listed. Nor are widgets without a Metric, notes, free layouts and widgets that show all Metrics with a Tag. One widget is enough for a Starter Kit. Notes tied to one period or row stay out. A widget without a title of its own is called after its Metric, so in what is in the draft Ziffr writes **widget** and its View beside its name, for example **(widget, Line)**, and numbers widgets that would still look alike. Whoever installs the Starter Kit finds the widget under the Starter Kit's name where they add a widget. A Starter Kit with a widget needs Ziffr 0.22 or later.

**Continue** on a draft in **My Starter Kits**, or **Update** once a version of it was published (under **More** while the row offers **Finish publishing**), lists what is in it. Open **Add more to the Starter Kit** below the list to add things. **Take it again** copies one thing from your Workspace anew: it first shows what would change, **Was** and **Now**, and saves only when you confirm. The rest of the Starter Kit stays as it is, including what this step has no field for, such as Positions, Repeats, Totals, the guide and the set-up. If the result no longer passes the checks of a Starter Kit, or the draft or the thing changed since you looked, nothing is saved and you are told why. Something that did not come from your Workspace has no **Take it again**.

**Remove** takes one thing out of the draft; your Workspace stays as it is. It first names what else goes: the Metrics and View Designs that only this thing needed, also ones you had ticked yourself, which you can add again. A Theme stays until you remove it. Something the rest of the Starter Kit uses, such as a Metric on one of its dashboards, cannot be removed before whatever uses it. A Starter Kit holds at least one thing. If it cannot be removed, or the Starter Kit would no longer pass its checks, nothing is saved and the window says why.

A computer is the better place for this step.

### Tell people

A draft has five steps, shown as links above it: **What's in it**, **Tell people**, **Set-up questions**, **Preview** and [**Publish**](#publish). Go to any of them. Under the links each step says what to do now and what comes next, and its main button names where it takes you. **Save and stay here** keeps what you wrote in the draft; **Save and go to step 3: Set-up questions** (or **step 4: Preview**) also opens the next step. When something stops the save, it is listed above the buttons.

**Tell people** asks for the **Name**, one sentence and the **Author**. Under **Logo, Tags, number sources, license and guide**, which you can leave as they are, are a logo, **Tags** (see [Export as Starter Kit](#export-as-starter-kit)), **Where the numbers come from**, the license and [the guide](#a-starter-kits-guide). The **Author** travels with the Starter Kit and everyone who sees it reads it: type your name, your team's or your company's. The sentence and the **Author** start empty in a new draft; you can save without them, but [**Publish**](#publish) waits for both. For the license choose **CC BY 4.0** (anyone may use, change and share it, and names you as its author) or **MIT**. A file that names another license keeps it unless you choose one of the two. The tags, the logo, the numbers and the guide are asked as in [Describe your Starter Kit](#describe-your-starter-kit).

### Set-up questions

The words whoever gets your Starter Kit reads before anything is made, and numbers to ask them for. All of it is optional. A draft with roles or lists also asks their questions; without any, open **Roles and lists are added in the draft's file**: you add them in [the draft's file](#a-drafts-file), with **Download JSON** and **Upload changed JSON** there. **Try it** walks through the installer's screens of what is saved, with made-up people. Nothing is made or sent.

### Preview

**Preview** shows the Starter Kit as whoever installs it sees it, starting with your one sentence about it, drawn with Sample Data, with **Try it**. What is left to finish is listed first, each with a link to its place, for example the sentence and the author a new draft does not have yet, followed by **Go to step 5: Publish**. Nothing here installs or publishes your Starter Kit.

**Desktop** and **Phone** switch the size. **Phone** draws the preview in a frame as wide as a phone (390 pixels), laid out as a screen of that width lays it out. It does not show everything a phone would: of a dashboard only the first widgets, decks and Workflows only listed, and not the set-up under **Try it**. A line above the frame names what to look at on a phone. For the desktop size, open the page on a computer.

Under **Made for**, choose **Desktop**, **Phone** or **Both**, then tick **I looked at these sizes**. Both are needed before you can publish. Choosing another size takes the tick away, and so does changing what the Starter Kit brings, its guide, set-up questions, roles or lists. Whoever installs the Starter Kit reads your choice as your statement. A file you upload keeps what it says it is made for, and still needs your tick.

On every step, only what the step asks about changes; the rest of the file stays as it is. If the result would not pass the checks of a Starter Kit, or the draft was saved elsewhere in the meantime, nothing is saved and you are told why.

### Publish

**Publish** puts your Starter Kit on the Marketplace. It works while the [Marketplace connection](#from-the-marketplace) is on, and only for your own drafts. In the demo and in a Practice Workspace nothing is published.

Have ready your email inbox and your phone with an authenticator app. It takes about 3 minutes.

The step shows, from the top:

- **Your last try**, once you have tried: where it stands in plain words, and what to do now. The step asks the Marketplace when you open it and when you come back to the tab; **Check again** asks once more.
- **Still missing**: everything that stops publishing, each with a link to its place. The button works once nothing is missing. A published Starter Kit holds no email address, phone number or bank account number in any text, so one found in a text is listed here too.
- **Open the publishing tab**, and under **What will happen** the numbered steps.

Publishing goes like this:

1. The button opens a new Ziffr tab. Ziffr uses this extra tab so that the Marketplace can never reach the tab you work in.
2. Press **Open the Marketplace window** there. A small window shows what arrived. Allow pop-ups for your Ziffr if the browser blocks it, and press the button again.
3. In that window, enter your email address and then the code mailed to you. If you are signed in already, you skip this.
4. The first time only: choose your publisher name, set up your authenticator app and keep the backup codes.
5. Tick that you may publish it, enter the code from your authenticator app and press **Publish**.

Keep both windows open until the Ziffr tab says what happened: **Published**, **Held for a person: not listed yet** (with the reasons), **Refused: nothing was published** (with what was found), confirmed and waiting, or a window closed before you finished. A window closed early leaves the button to open it again. If the window says the file was not taken, nothing was handed over: close it, put right what it names, and open it again. Nothing is published until you confirm on the Marketplace, and a file nobody confirms is dropped after an hour. Ziffr stores no Marketplace password, and your Marketplace sign-in never passes through it.

- **What the Marketplace gets:** the Starter Kit's file, the address of your Ziffr and your browser's network address. The file holds the **Author**, which the Marketplace lists the Starter Kit with, and every text in the Starter Kit, so a name you typed in one goes with it. Later your Ziffr asks the Marketplace where your Starter Kit stands, which shows it the server's network address and when it asked. It gets no value.
- **The id and the version** are set for you. The file goes out with an id that begins with `unpublished/`; the Marketplace gives the Starter Kit its name under yours, and the draft takes it once the Starter Kit is live. The first version is 1.0.0. After that the first number goes up when something was removed (a Metric, template, design, Theme, Position or list), the second when something was added, and the last for any other change.
- Each time you open the Marketplace window, it is written to the [Audit Log](16-workspace-settings.md#audit-log), with the Starter Kit's name and version.

**My Starter Kits** shows where each draft stands and asks the Marketplace when you open it. **Check status**, under **More**, asks again.

| It says | What it means |
| --- | --- |
| **Draft** | Not handed over. |
| **Waiting for you** | The Marketplace has the file. Confirm it there with your code. |
| **Waiting** | Confirmed, and not signed yet. |
| **Waiting for release** | For a Starter Kit of Ziffr's own (`ziffr/`): one more step, a release on GitHub. Check there that name, version and fingerprint are the ones shown here. |
| **Taking a closer look** | Not listed yet; the reasons are shown. |
| **Refused** | Not published; what was found is shown. Change the draft and publish again. |
| **Live** | Listed on the Marketplace. |
| **Withdrawn** | Taken off again, with the reason. |
| **Expired** | Nobody confirmed it in time. Open the window again from step 5. |

What is shown is about the file you sent last, not about changes you made since. If your Ziffr is reached over plain `http` (other than on `localhost`), the Marketplace takes no file from it: use **Download JSON**, under **More** on My Starter Kits, and upload the file on the Marketplace.

A computer is the better place for this step.

### A draft's file

A draft is a Starter Kit's JSON file, which you can change with any editor or AI assistant. A draft holds at most 1 MiB, and you have at most 20 drafts. [Add a role to a Starter Kit file](../guides/add-a-role.md) shows how to add someone who approves a number, and a list such as your shops.

- **Download JSON**, under **More** on a draft, saves the draft's file exactly as it is stored.
- **Import**, then **From a JSON file**, makes a new draft of a Starter Kit file.
- **Upload changed JSON**, under **More** on a draft, brings a changed file back. Ziffr checks it first and then lists what it **Removes**, **Changes** and **Adds** against your draft: Metrics, templates, View Designs, Analysis Recipes, Themes, Positions, Repeats and what the Starter Kit says about itself, such as its guide. A changed item that loses something beside its description, such as its Repeat, says so. Nothing happens until you choose **Replace my draft**; **Keep my draft** leaves it as it is. Read the list of what goes: an older file you downloaded earlier takes newer work out.

- **Import**, then **From GitHub**, makes a new draft of a file you keep in a public repository. Open the file on github.com and paste the address your browser shows, such as `https://github.com/owner/repository/blob/main/my.pack.json`, with nothing after a `?` or `#`. Ziffr stores no GitHub account or token, so for a private file, download it and upload it instead.
- **Check GitHub for changes**, under **More** on a draft made that way, reads the file at that address again. It happens only when you choose it and publishes nothing. You get the same list as for **Upload changed JSON**, and nothing happens until you choose **Replace my draft**.

If the file cannot be read, Ziffr says no more than that, and says so too when the Installation cannot reach GitHub. You can have 30 files read from GitHub in an hour. The Installation reads 500 an hour for everyone together, and past that says it cannot reach GitHub.

In a draft made with **Create a Starter Kit**, an item you changed or removed in the file no longer counts as the thing in your Workspace it was copied from. It has no **Take it again**, and adding that thing again puts a copy beside what you wrote.

A file with a problem changes nothing, and each problem is named with its line. If your draft changed after the list was shown, for example in another window, nothing is replaced and you upload the file again. A file with another Starter Kit id does not replace the draft, even when both have the same name: Ziffr shows the file's id and the draft's, and **Add as a new draft** keeps both. When an address typed for **From GitHub** is refused, or its file cannot be read, the reason stays under the field until you change the address.

## Export as Starter Kit

Where [My Starter Kits](#my-starter-kits) is switched on, it takes the place of **Export as Starter Kit**, and the steps of a draft ask the same things.

**Export as Starter Kit…** is for everyone but Guests. Pick Metrics, Metric Catalog entries from Starter Kits, Dashboard, Deck and Workflow Templates, View Designs and Themes; name the Starter Kit, give it an id such as `northwind/saas-metrics`, a version, a summary, an author and a license; then choose **Next: describe it**, and **Download Starter Kit** (see [Describe your Starter Kit](#describe-your-starter-kit)). The file holds descriptions and layouts, never a value or a person, and only Metrics you see. The other names you gave your own Metrics never go in. **How it is defined** goes with each Metric, on one line and up to 1,000 characters; a longer one, or one with a web address, is left out whole and listed, and the Metric still goes in. A Starter Kit with such a text is read only by a Ziffr that knows it; an older one says which formats it reads. Tags of the Metrics you pick go in too, up to 5 per entry and only Tags you see on those Metrics, never a Tag of a Metric you did not pick; untick **Carry the Tags of the Metrics you pick** to leave them out. Anything a Starter Kit may not hold, such as a description with a web address, a drawing on a slide or a template's picked fonts, stays out, and the window lists it with the reason.

Under **Tags** you can give up to five words people can find the Starter Kit by, separated by commas, each 2 to 24 letters, digits, spaces or hyphens. They are the Starter Kit's own and have nothing to do with the Tags on your Metrics. A Starter Kit with tags is read by Ziffr 0.22 or later.

The **Author** starts as your name; change it to your company's if the Starter Kit is theirs. It is the publisher the Starter Kit is shown with. Under **Logo (optional)** you can take the logo of one of your Themes or upload a picture (PNG, JPEG or plain SVG, at most 128 KB and 512 pixels on a side); the window shows it in a box, as the Starter Kits page will. Themes that use that logo carry it into the Starter Kit; a Theme with another logo keeps it out of the file, and the window says so. Use only a logo you may share: it stays yours, and the Starter Kit's license does not cover it. See [Writing a Starter Kit](../guides/packs.md), [For creators](../guides/pack-creators.md) and, since an export writes no roles or lists, [Add a role to a Starter Kit file](../guides/add-a-role.md).

### Describe your Starter Kit

The second step asks **Where the numbers come from** and writes the Starter Kit's [guide](#a-starter-kits-guide); whoever gets the file reads both before installing and afterwards in Help.

For each number that takes values choose **Ask a person** (chosen to begin with, or what the installed Starter Kit it came from said), **Another system sends it**, with the **Kind of system** such as CRM, or **Set once as a target**; add a short note if it helps. [Calculated numbers](#where-a-starter-kits-numbers-come-from) are not asked. A Starter Kit with Metrics is therefore made in the newer format, which older versions of Ziffr do not install.

The guide is optional.

There is a field for each section: **What it's for**, **What you need**, **First steps**, **Each part** and **Questions**. **Each part** starts with the names of what goes into the file, and only those: write beside them what each does, or replace them. A field you leave empty leaves its section out. When you go back and change what goes into the file, the list follows, unless you changed the field.

| You write | The guide shows |
| --- | --- |
| A line | A paragraph |
| `- ` before a line | An entry of a list; an empty line starts a new list |
| `1. `, `2. ` before lines | Numbered steps; `1.` after an empty line starts anew |
| `# ` before a line | A heading, at most 80 characters |
| `**` before and after words | Those words **bold** |

**Put this guide into the Starter Kit** decides whether the guide goes into the file. It ticks itself as soon as you write in a field, and you can tick it to take the list as it is. Without it, or with every field empty, the Starter Kit has no guide. A Starter Kit with a guide, or with Metrics, needs a Ziffr that knows the newer format.

A guide holds no link, web or email address, image, HTML or code, a paragraph or list entry has at most 600 characters, a list 20 entries, a section 60 headings, paragraphs and lists, and the whole guide 32,768 bytes. **Download Starter Kit** names what does not fit under its field, with the line, and makes no file until it is changed.

When what you picked came from an installed Starter Kit that has a guide, or the id you gave is that Starter Kit's, the step offers **Use its guide**: it fills the fields with that guide, for you to change. The words are their author's, so take them over only if you may.

### Set-up questions and Try it

A Starter Kit may also list one to five **steps to finish outside Ziffr**, in `setUp.next`; see [Starter Kits, for authors](../guides/packs.md#steps-to-finish-outside-ziffr-ziffrpack5).

Under **Set-up questions**, at the end of **Describe your Starter Kit**, you write what whoever gets your Starter Kit is asked when they set it up, one question on each screen. Write as you would ask a colleague. Ziffr draws every Starter Kit the same way: you write short plain text only, never a screen, markup, a link or an email address. Everything is optional, and where you write nothing Ziffr uses its own words. Every field says how long it may be.

| Field | What it is |
| --- | --- |
| **In one sentence, what does this Starter Kit do for them?** | The line under the Starter Kit's name on the first screen, up to 120 characters |
| **What happens once it is set up?** | 1 to 4 lines of 90 characters |
| **What should they have ready?** | Up to 4 lines of 90 characters |
| **Questions about people** | A question for each place somebody fills and for each list the Starter Kit asks for, with a line under it where it helps. Shown only when the file has any |
| **Ask a number at set-up** | For a number somebody or something sends, not a calculated one: tick **Ask for a target for …**, write your question (90 characters) and a short name for the field (40), and say whether one answer holds for a month, a quarter or a year. At most 3 in a Starter Kit |

If you write any of the first three, write the sentence and at least one line of what happens. The number a person types becomes the Metric's target for every period in that time, written as typed, not divided. Only times at least as long as the Metric's period are offered. A Starter Kit with any set-up question is written in a newer format, which older versions of Ziffr do not install.

The fields start empty. When what you picked came from an installed Starter Kit with set-up questions, or the id you gave is that Starter Kit's, **Use its set-up questions** takes them over, replacing what you wrote; they are their author's words, so take them over only if you may.

**Try it** checks the file as **Download Starter Kit** would make it and walks you through its set-up as a new person sees it, with made-up people. Nothing is saved, made or sent: no Starter Kit is installed, nobody is added and nobody is asked. **Set it up** ends the try and lists who would be asked. **Close** brings you back to the step with everything you wrote. It works in every Workspace.
