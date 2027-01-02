<!-- part: Present and understand -->
<!-- screens: apps/web/src/app/page.tsx, apps/web/src/app/dashboards/*, apps/web/src/app/dashboards/[id]/page.tsx, apps/web/src/app/gallery/**, apps/web/src/app/stories/**, apps/web/src/views/**, apps/web/src/components/dashboard-*.tsx, apps/web/src/components/pool.tsx, apps/web/src/components/note-editor.tsx, apps/web/src/components/add-widget.tsx, apps/web/src/components/dashboard-add.tsx, apps/web/src/components/view-cards.tsx, apps/web/src/components/preview.tsx, apps/web/src/components/widget-frame.tsx, apps/web/src/components/template-*.tsx, apps/web/src/components/slot-dialog.tsx, apps/web/src/components/save-template-dialog.tsx, apps/web/src/components/new-dashboard-dialog.tsx, apps/web/src/components/read-only-frame.tsx, apps/web/src/components/object-toolbar.tsx -->
<!-- covers: packages/core/src/dashboards.ts, packages/core/src/dashboard-*.ts, packages/core/src/widget-*.ts; terms: Dashboard, Widget -->
# Dashboards

A **Dashboard** shows your Metrics side by side, so you can watch how they move. Use one for the numbers you check together, such as Northwind's "Monthly overview" with revenue, margin, cost and support tickets.

This chapter covers finding and opening dashboards, building them, and their **Widgets** (the tiles on them). [Findings, sharing and Snapshots](18-findings-and-sharing.md) covers presenting, sharing, View Links, Snapshots and Versions.

| Who | What they may do |
| --- | --- |
| Owners, Admins, Members | Open their own dashboards and those shared with them. Create dashboards. |
| Guests | Look at the dashboards shared with them. They create none. |

A Guest is never shown who else is in the Workspace. Names of owners, Submitters and authors read as "Someone", and a dashboard that is not shared with them says to ask "the owner".

Dashboards show actual values only. A [forecast](10-metrics.md#forecasts-values-for-periods-still-to-come) that no actual value has replaced is not counted or drawn. In a list of history it is marked "(forecast)".

## Open a dashboard

1. Choose [**Dashboards**](app:/dashboards) in the sidebar.
2. If you have a Main dashboard, it opens straight away. Choose **All dashboards** to see the list.
3. In the list, press a dashboard.

After you [connect a GitHub repository](23-starter-kits.md), the dashboards stay empty for a few minutes. Until the first numbers arrive, Owners and Admins see a short notice above them with a link to the connect page.

The dashboard shows its name as a heading, then whose it is ("Yours", or "Anna shared this with you as Editor" or "as Viewer"), then its introduction if it has one.

**Example.** Open **Monthly overview**. Revenue reads 140,351 € for November 2026, "On target". Cost reads 111,249 € and "Too high", 23 % above its target. Open any Widget to see where the number comes from.

To jump to another dashboard, press the dashboard's name. The switcher has:

- **Find a dashboard**: type part of a name.
- **Mine** and **Shared with me**: the Main dashboard has a house mark, shared ones show their owner. Pinned ones are marked too.
- **New dashboard**, if you may create.
- **All dashboards**.

### The Dashboards list

The list has two groups. **Mine** holds the dashboards you made ("Yours"). **Shared with me** holds those a colleague shared, with who it is from and whether you "can edit it" or "can look at it".

Two buttons above the list switch between **Cards** (the usual view) and **List**, which shows one compact row per dashboard. A row says the same as a card and has the same pin button; only the picture is left out, and the introduction is cut to one line. Your browser remembers the choice on that device.

Each card shows a small picture of the layout (one block per Widget, coloured by what it shows, no numbers or names), the first lines of the introduction and the number of Widgets, such as "6 widgets". A long dashboard is shown only as far as its first rows. Your Main dashboard carries a **Main dashboard** mark. Each card has a button to pin it to the sidebar.

Below the list, **Browse the Gallery** opens the [Gallery](#gallery).

With no dashboard yet, the list says "No dashboards yet" and suggests starting from a Starter Kit, building one, or asking a colleague. A Guest sees no **New dashboard** and reads "Nothing has been shared with you yet. Ask whoever invited you."

A new Workspace starts with [First steps](02-getting-started.md#first-steps), not with this list.

### Your Main dashboard

The first screen Ziffr opens is [Home](02-getting-started.md#home), not a dashboard. Home leads with your **Key Metrics**, up to six that you can [pin yourself](10-metrics.md#pin-to-home), and shows what is **Worth a look**.

To choose your Main dashboard:

1. Open the dashboard.
2. Open the **⋯** menu above it.
3. Choose **Set as main dashboard**.

The entry shows a tick, and **Dashboards** now opens this one. You cannot untick it: choose another dashboard instead. If you have not chosen one, or it is no longer shared with you, the list opens.

A trial's example dashboard, **Your coffee**, says what it is on a line above it. Its owner can **Remove** it there; see [The example in a trial](25-workspace-settings.md#the-example-in-a-trial).

### Pinning a dashboard

Pin the dashboards you open every day.

1. Open the dashboard's **⋯** menu and choose **Pin to sidebar**, or press the pin on its card or row in the list.
2. It appears in the sidebar under **Dashboards**, in the order you pinned them.
3. To unpin, choose the same entry again, or **Unpin** on the pin's row.

- You can pin up to eight. With eight pinned, Ziffr asks you to unpin one first.
- To reorder, drag a pin, or open the **⋯** menu on its row and choose **Move up** or **Move down**.
- A shrunk sidebar shows each pin as a tile with its first letter. Point at it to see the name.
- On a phone, pinned dashboards are the first thing under **More**.
- Pins are yours alone, in each Workspace. If a pinned dashboard stops being shared with you, it leaves your sidebar silently and returns if it is shared again and you are within the eight.
- In a demo that visitors may change, pins stay in your browser for the person you view as. In a read-only demo the entry is off and says "Pinning is off in the demo". The demo's pinned examples cannot be moved.

### A dashboard you may not open

A link to a dashboard that is not shared with you says "This dashboard isn't shared with you" and offers **Ask Anna for access** (with the owner's name). The owner can grant you Viewer access or decline under **Who can see this**. You hear back either way. The dashboard's name stays hidden until then.

## Create a dashboard

### Creating a dashboard

1. Choose [**Dashboards**](app:/dashboards) and press **New dashboard**. (The switcher has it too.)
2. Under **Start with**, choose **Empty**, **A template** or **From a Starter Kit…**.
3. Type a **Name** (required, up to 120 characters).
4. Press **Create dashboard**.

The new dashboard opens.

**Example.** Create an empty dashboard named "Northwind Monday", then add Revenue and Cost as described in [Add a Widget](#adding-a-widget).

| Start with | What you get and do |
| --- | --- |
| **Empty** (add widgets yourself) | A blank dashboard. |
| **A template** (our layouts with your numbers) | Pick a [Dashboard Template](07-templates.md#dashboard-templates) and fill its Slots. |
| **From a Starter Kit…** (ready-made, with its numbers) | Pick one of up to six [Starter Kits](23-starter-kits.md) and press **Set it up**. Its own set-up opens: press **Use this Starter Kit**, say who provides the numbers, press **Continue**, check what it makes and press **Set it up**. Nothing is written before that; then **Open the dashboard**. |

Starting from a template:

- Each template shows a Preview drawn with sample data, a description and its number of Widgets. "from Ziffr" marks the built-in eight: Overview, One metric in depth, Two metrics side by side, Scorecard, Trends board, Target tracker, Weekly check-in and Board pack.
- Below the templates, choose a Metric for each **Slot** (**Choose a metric**). A Slot marked "one or more" shows tick boxes. A "one or more" Slot used only for that may instead take **All Metrics tagged …**, so it [follows the Tag](#metrics-by-tag).
- One Slot can fill several Widgets, so you choose each Metric once. The template's original Metric is preselected if you can see it.
- The lists offer only Metrics you can see. If you see none, the panel says so. Owners and Admins can then choose **From a Starter Kit…** instead.
- The new dashboard is yours. Changing the template later does not change it. A deck made from a Deck Template asks for its Slots the same way (see [Decks and Themes](20-decks-and-themes.md#the-decks-page)).

Starter Kits:

- Only Owners and Admins have this choice, and the demo does not offer it. A Starter Kit with a Theme is offered to Owners only until your Workspace has it.
- A Starter Kit you already have is marked **Installed** and listed last. **All Starter Kits** opens the whole page.
- They come from the [Marketplace](23-starter-kits.md) while it is connected, otherwise from Ziffr. If the Marketplace cannot be reached, the panel says so; the other two ways still work.

If Ziffr refuses, for example because your role may no longer create, the panel says why.

## Add a Widget

A **Widget** is one tile: a number, a chart, a table or your own words.

### Adding a widget

1. Open the dashboard. Its owner and Editors press **Edit** (it then reads **Done**).
2. Press **Add widget**. While there are fewer than four Widgets, you can also press the dashed **+ Add widget** card ("Show your first number" on an empty dashboard, then "Show another number").
3. Under **Show:**, pick the Metric the cards are drawn with. It starts with the first Metric the dashboard does not show yet; Metrics with the same name show their owner, or their period and unit. The buttons above it are Metrics you used last.
4. Drag a card onto the dashboard, or press **+** on it to take the next free place.
5. Press **Done**.

**Example.** On Monthly overview, press **Edit**, **Add widget**, choose **Revenue** under **Show:** and add **Line chart**. A line of Revenue appears.

| Section | What is in it |
| --- | --- |
| **My widgets** | Widgets you [saved](#saving-a-widget), with your own values. The bin deletes one from the list without asking; placed copies stay. |
| **Your words** | The [Note widget](#note-widget) and the [Section](#sections). |
| **Views** | Ways to draw one Metric. |
| **Analyses** | Forecast, correlation, comparisons of several Metrics. Forecast and correlation need the Team or Business plan or the Trial, drivers and the matrix Business or the Trial; other plans do not list them. A dashboard made from a template or a Starter Kit leaves out what your plan lacks and says which. A forecast or correlation you already have keeps its last result, with its date, if your plan ends. |
| **Findings** | [Ready-made stories](18-findings-and-sharing.md#findings) about one Metric. |
| **Goals** | Widgets about [Ratings](#goals-widgets) (paid plans). |
| **Metrics** | Every Metric you can see, except Archived Metrics, then the [widgets about many Metrics](#widgets-about-many-metrics). A derived Metric has a Σ mark. **ⓘ** describes it: unit, owner, where values come from, latest value and a small trend. With none, the panel links to **Describe your first one**. |
| **The team's templates** | Widget Templates colleagues saved, drawn with sample data. |
| **From the Starter Kit “…”** | Templates an installed [Starter Kit](23-starter-kits.md) brought. |
| **View Designs** | Those your Owners or Admins [added](19-analyze.md#view-designs). |

- **Search** narrows everything by name. Only matching sections open, with counts such as "3 of 11".
- Sections fold. When the panel opens, only **My widgets** is open (**Views** if you saved none).
- A card your Metric cannot fill is drawn with **Sample Data**; point at it (on a phone, read under it) to see why.
- On a team template, **⋯** offers **Versions…** to everyone, and **Rename…** and **Delete** to the person who saved it. Deleting asks first; placed Widgets stay. A Starter Kit's template that stays after [uninstalling](23-starter-kits.md#uninstalling-a-starter-kit) moves to the team's templates.
- On a wide screen (1024 pixels and more) the panel sits on the right and the dashboard stays usable. Narrower screens cover the page; on a phone it rises from the bottom and closes when you tap a card. Close it with **×** or Escape. With the keyboard, move to a card's **+** and press Enter.

What happens when you add:

- A style for one Metric (such as **Line chart** or **Gauge vs. target**) is placed at once.
- A style that needs more (such as **Correlation** or **Scoreboard**), a team template or a View Design asks for Slots first.
- A Metric on its own becomes a **Number**, or **Number + sparkline** once it has at least two values.
- A saved Widget lands as an independent copy.

The built-in templates are listed in [Templates](07-templates.md#widget-templates). [Analyze](19-analyze.md#putting-metrics-on-the-canvas) picks Metrics with a search of its own.

A Widget showing an Archived Metric keeps drawing its history and is marked **Archived**. You can no longer add it anew.

### Filling a Widget Template's Slots

A panel named after the template asks for each Slot, such as "Metric with a breakdown", "First metric" or "Metrics, one or more". A team template also says which Metrics it was made with, as far as you see them. When every Slot is filled, a Preview appears. Press **Add** (built-in) or **Use template** (team), or **Cancel**. Escape and **Close** place nothing.

## Edit a dashboard

1. Press **Edit** (owner and Editors, in Grid).
2. Change the **Name** or the **Introduction** (up to 4,000 characters), then press **Save name and introduction**.
3. Drag a Widget by its title bar to move it. Drag its lower right corner to resize it (at least 2 columns by 3 rows, of 12 columns).
4. Press **Done**.

Layout changes are saved as you let go, for everyone, and each change is recorded as a [Version](18-findings-and-sharing.md#versions). On a wide screen you can move and resize while **Add widget** is open.

To remove a Widget, open its **⋯** menu in edit mode and choose **Remove from dashboard**. It goes at once; Versions keep it.

On a phone the dashboard is one column (top to bottom, left to right) and Widgets cannot be moved. The toolbar has **Share** and **⋯**, which opens a sheet with **Present**, **Make a deck**, **Edit** and the menu entries. In edit mode the sheet has **Add widget** and **Done**. Edit mode shows a note that it is easier on a larger screen, with **Send me the link** and **Look at it** (see [Screens made for a larger screen](02-getting-started.md#screens-made-for-a-larger-screen)). A Widget's title may take two lines, with its status and buttons underneath.

## The toolbar and the ⋯ menu

| Button | Who sees it | What it does |
| --- | --- | --- |
| **Present** | Everyone | [Shows the dashboard on the whole screen](18-findings-and-sharing.md#presenting). |
| **Make a deck** | Everyone who may create | Makes a [deck](20-decks-and-themes.md#from-a-dashboard) with live numbers. |
| **Edit** | Owner and Editors, in Grid | Switches edit mode on. |
| **Share** | Owner | [Opens sharing](18-findings-and-sharing.md#sharing). |
| **⋯** (More for this dashboard) | Everyone | The menu below. |

| Menu entry | Who sees it | What it does |
| --- | --- | --- |
| **Grid** and **Read** | Everyone | [Two ways to read](#grid-and-read). |
| **Snapshots** | Everyone once there is one; owner and Editors always | [The dashboard as it stood for a past period](18-findings-and-sharing.md#snapshots). See also [how a period is closed](31-how-your-numbers-are-kept.md#how-a-period-is-closed). |
| **Make a deck…** | Everyone who may create | As above. |
| **Metric set** | Owner and Editors | [The Metrics the dashboard is about](#the-metric-set). |
| **Set as main dashboard** | Everyone | See [Your Main dashboard](#your-main-dashboard). |
| **Pin to sidebar** | Everyone | See [Pinning](#pinning-a-dashboard). |
| **Save as template** | Owner and Editors, once there are Widgets | [Saves a team Dashboard Template](18-findings-and-sharing.md#saving-a-dashboard-as-a-dashboard-template). |
| **Who can see this** | Everyone | [Lists everyone with access and why](18-findings-and-sharing.md#sharing). |
| **View links…** | Owner | [Links for people outside the team](18-findings-and-sharing.md#view-links). |
| **App Content…** | Owner and Editors | Picks the Theme and **Fonts**. |
| **Versions** | Everyone | [History](18-findings-and-sharing.md#versions). |
| **Delete dashboard…** | Owner; not in the demo | [Deletes it](18-findings-and-sharing.md#deleting-a-dashboard) after you type its name. |

A deck's **⋯** menu has **Who can see this** and **View links…** too.

**App Content…** offers a Theme list, with the team default first and marked "(team default)". A Theme changes colours and fonts, also when presenting and on View Links. A Theme with a Starter Kit's logo asks once before using it. Under **Fonts**, **From the Theme (…)** keeps the Theme's fonts; any other choice is a Font Set, kept in Versions. The Theme list links to the App Content page. Ziffr's own screens keep their look. A frozen View Link keeps the fonts it was made with; Snapshots keep the dashboard's own choice. When your Appearance is dark, the Theme's dark variant shows unless the Theme is "Always as designed" (see [Decks and Themes](20-decks-and-themes.md#in-a-dark-appearance)).

### Grid and Read

Choose **Grid** or **Read** in the **⋯** menu.

- **Grid** shows the Widgets as arranged. This is where you edit.
- **Read** shows the name, the introduction, then every Widget at full width, one below the other. Nothing can be changed there. An address ending in `?view=read` opens it.
- **Front page** appears only where your Installation offers it. It reads the dashboard like a newspaper front page: a lead and stories, **In brief**, **Also on this dashboard**, a table of figures and what is still to come. Every sentence follows from your values by fixed rules. It states no cause and no opinion. Each viewer picks it for themselves; on a phone the menu then lists **Dashboard** and **Front page**.

On a phone the dashboard is always one column, so the menu does not list **Grid** and **Read**. Old story addresses open the dashboard in its Read view, and the old stories list opens the Dashboards list.

## Status of a dashboard

Choose **Status** at the top of a dashboard to see how every Metric on it stands, without opening them one by one. A panel opens on the right (on a phone it covers the screen).

The Metrics that need attention come first: late, missing, then waiting for Approval, then those with an open Question or Task. Each shows:

- its state in words: **Late since** a day (a value past the Workflow's [Due Date](13-workflows.md)), **Missing**, **Not due yet**, **Waiting for Approval**, **So far** (a running total), **In** or **No value yet**;
- the period of its latest value and when that value was written;
- the next Due Date, for a Metric with a Workflow;
- how many open Questions, open Tasks and Threads with replies it has.

Choose a Metric to open its quick look, and **Back to the status list** to return. You see only the Metrics you may see. The panel is part of the dashboard for people who are signed in: View Links and Snapshots have none. Metrics that only a **Changed**, streak, gap-to-target or overdue Widget set to **all** draws are not listed, and Metrics another Workspace offers to you are listed by name and period only.

### Get today's numbers

**Metrics a Feed sends.** "Get today's numbers" also runs the Feed, where Ziffr knows its address. What the Feed then brings for the running week or month is kept as today's standing, not as the final number. An Owner or Admin can run a Feed at any time: open it under **Connections → Coming in → Feeds** (or its Metric's page) and press **Run now**. If an automation file may have reached the wrong hands, choose **Replace the secret** there (revoking one of the Feed's keys does it too), then download the file again and use it in place of the old one. To set the address, download the automation file after making the Feed, then paste the address of its "Ziffr asks" step and choose **Save and test**. Where the Stack Helper set the Feed up, the address it suggests waits there instead: read it and choose **Accept address** or **Dismiss**. A Feed is run at most once in 10 minutes. If a Feed's schedule is too slow for one of its Metrics, its panel says so.

A number for a week or month usually arrives after it has ended. When you need to know where it stands now, choose **Get today's numbers** in the Status panel, or **Get today's number** in a Metric's quick look. The dashboard's owner and Editors can ask for a dashboard; for a single Metric, its owner and the Workspace's Owners and Admins. Guests, Contacts and View Links cannot.

Nothing is sent until you have seen who is asked. The preview lists the Metrics that **will be asked**, those whose **Feed will be run**, those **already in** (you choose how many days a value counts as fresh), those **worked out from others** and those that **cannot be asked**, with the reason. Untick what you do not need, add a short note and choose **Ask for**. Each person gets one message with all their Metrics. No reminders follow, the request ends at the end of the next working day, and a Metric is asked this way at most once a day.

If the period already has a value, the preview says so: a reply is then handled the ordinary way, like any new value.

A program or an assistant can only prepare this: it gets the preview and a link, and you look and send it on screen.

An answer for a period that is not over yet is kept as **today's number**. It does not count as the period's value: the person is still asked for the final one, and Alerts, Approval, comparisons and Snapshots leave it out. A Metric that adds up its values records the answer as usual.

Wherever a today's number is shown, it says **Provisional** and the day it held: on a Widget, on the Metric's page and in its quick look, and through a live View Link. Under the dashboard's title a line says how many of its Metrics include one; **Show final numbers only** leaves them out until you choose **Show provisional numbers**. Downloads list it on a line of its own, marked in the state column, and programs and assistants receive it marked. Snapshots and frozen View Links hold final numbers only. Slides and PowerPoint files name it in words with its day, chat answers carry it in the line, and a number worked out from a today's number is Provisional too. A Total that rests on today's numbers shows them only on screens where you may read it: View Links and Deck Mails leave them out.

The panel shows how many answers are in and who has not answered, and you can cancel your own request. That takes it out of people's Tasks. A reply that still comes while the week or month is running is kept as today's number, also after the request has ended, never as the final one. You are told once, when all numbers are in or the request has ended.

## Print a dashboard

Use your browser's Print command (**Ctrl+P**, or **Cmd+P** on a Mac) on a dashboard or on a Snapshot. The paper shows the name, the Workspace, the date and the Widgets in reading order, in light colours, without the menus and buttons. A card is not split across pages. It works for A4 and Letter, upright or sideways, and **Save as PDF** gives you a file.

## Use a Widget

Every Widget has a **⋯** button (right-click opens the same menu). **Maximise** in that menu opens the Widget over the whole screen (**Escape** or **Close** returns). Widgets on View Links have a **⋯** menu with **Maximise** too; neither shows in print or Present. Until you have opened a Widget menu once, a line under the dashboard's name reminds you of it. An entry that asks for or shows more, such as **History**, **Title…** or **Takeaway…**, opens in a panel on the right (on a phone, over the screen or from the bottom), and so do **Edit section…**, **App Content…** and the Snapshot windows.

| Entry | Who sees it | What it does |
| --- | --- | --- |
| **History** | Everyone | [The Metric's history](#history). |
| **Ask a question…** and **Assign a task…** | Everyone | [Ask someone about a value](#asking-a-question-or-assigning-a-task). |
| **Change view** | Owner and Editors, edit mode; not for Analyses | [Draws it another way](#change-view). |
| **Comparisons** | Owner and Editors, in Grid | [Which comparisons show](#comparisons). |
| **Show by** | Owner and Editors, edit mode | [A longer period](#show-by). |
| **Metrics…** | Owner and Editors, edit mode | [Which Metrics it shows](#changing-which-metrics-a-widget-shows). |
| **Edit words…** | Owner and Editors, edit mode | For a [Note widget](#note-widget). |
| **Title…** | Owner and Editors, edit mode | [Your own title](#words-in-a-widgets-title). |
| **Edit Finding…** | Owner and Editors, edit mode | For [Findings](18-findings-and-sharing.md#findings). |
| **Versions…** | Everyone | The Widget's history of changes. |
| **Takeaway…** | Everyone, where the Widget says something about its numbers | The sentence, how it was worked out, cautions, how it did on the past, that it is no promise or cause, and **Show the values**. View Links, presenting and Previews show no Takeaway. |
| **Add to…** | Everyone | Copies it to another **Dashboard** (one you may change) or a **Deck…** (not Guests; you must see every Metric on it). |
| **Save as…** | Everyone | **Widget** (not Guests), **Template…** (owner and Editors), **View Design** and **Download View Design file**. |
| **Open metric** | Everyone | Opens the Metric. With several, one **Open** entry each. |
| **Quick look** | Everyone | A panel with latest value, target, trend, owner, the [Timeline](10-metrics.md#take-a-quick-look-without-leaving-the-list) of questions, tasks and notes, and **Open the Metric**. |
| **Remove from dashboard** | Owner and Editors, edit mode | Takes it off. |

If a Widget draws a Metric you may not see, it says "No access to this metric. Ask its owner to share it."

A Widget's title bar holds its title and the **⋯** menu; everything you can do with the Widget is in that menu, which a right click opens too. A speech bubble joins them only when there are open questions or tasks, or notes on its values, that you may see; its number counts both (of each metric's newest 100 periods with a note). Click it (or press Enter) to read them and to open one; the panel lists the newest 100 notes and says when there are more. A number or gauge Widget with a target (the period's own planned figure, else the Target Range) shows **On target**, **Too low** or **Too high**. Without a target a gauge shows a plain dial, with no good or bad. Status-coloured bar charts draw met periods green and missed ones red, in the Theme's (or on Home your App Look's) colours; without a target, bars keep the first chart colour.

Add to a dashboard also works from a Metric's page: **⋯** > **Add to dashboard**, ending with **New dashboard with this Metric** (not Guests).

For **View Design** under **Save as…**: it downloads the design with this Widget's settings as defaults, and a Sample Data file. **Download View Design file** downloads the design as it is. Neither is offered for Findings, Note widgets or free layouts.

### What Widgets show

- Numbers use the Workspace's **Number Style** and each Metric's unit, such as "118.941 €" or "$1,200". Axes step by round numbers. Large values shorten from 10,000 on ("12.3k", "1.2M"), changes read "+4.2 %", negatives "−1.200 €". An axis reaches the Metric's target.
- A value waiting for **Approval** is marked "not approved yet" ("unapproved" in a table). A locked period shows a lock. A [running total](10-metrics.md#when-a-running-total-counts) that is not final says "so far".
- With no values, a Widget says so. If you submit its Metric on the web form, it says for example "The line appears after your first value." with **Record today's value** (**Record a value** for a Metric that is not daily), which opens the form. Otherwise it says "No values to show yet." The button is only in the grid; Read, presenting, View Links, Snapshots and decks show words only. A [Total](12-managing-metrics.md#adding-up-metrics-a-total) without a number says why.
- A Starter Kit Metric filled by a Feed with no value yet shows Owners and Admins **Waiting for the first run**.
- People who may only look see "This dashboard is empty." on an empty one.

### A value's details

Point at a point or bar (tap on a phone), or at the trend line under a number, to see the period, value, target status, Approval, lock or "so far", Source, who submitted it and open Threads. With the keyboard, Tab to the chart, use the arrow keys, Escape closes. You see names and Threads only where you may. View Links and Snapshots show period, value, target and Approval only.

### History

**History** opens in a panel on the right (on a phone it covers the screen) and scrolls inside; close it with the close button or **Escape**. It holds the number of periods on record, a small chart with marks for questions, **Notes** (newest [Value Notes](10-metrics.md#value-notes) of up to four periods), a table of Comparisons, **Questions and tasks**, **Superseded values** and every value with its period, how it came in and who sent it. A value entered for someone else says "entered by" (not shown to Guests).

### Asking a question or assigning a task

1. Open the Widget's **⋯** menu and choose **Ask a question…** or **Assign a task…**. (Right-clicking a bar or point first picks its period or Breakdown row.) The form opens in a panel on the right (on a phone, from the bottom). A Metric with no value yet is asked about for the current period.
2. Fill in the form.
3. Press **Send question** or **Assign task**.

A note says "Question put to …" or "Task put to …" with **Open thread**. Whether a message went out is shown in the Outbox. See [Actions](14-actions.md).

| Field | What it does |
| --- | --- |
| **About** | The period, with its value. |
| **Ask** / **Assign to** | Starts with the Submitter, else the owner. **Me** [asks yourself](14-actions.md#asking-yourself). |
| The text | A draft question you can change. |
| **Due** | Tasks only, optional. |
| **Who can read** | **Everyone** or one Group. |
| **Send via** | The person's own choice or one Connection just this time (not Teams yet). |

### Comparisons

Views show a strip of comparisons under the value.

1. In the Grid, open the Widget's **⋯** menu and choose **Comparisons** (not in Read or on a maximised Widget).
2. Tick what to show.

It is saved at once for everyone and recorded as a Version. In a demo visitors may not change, it is offered only in edit mode, where the change is refused.

| Choice | Meaning |
| --- | --- |
| **Target** | The **Attainment**, first in the strip. Ticked by default, independent of the others. |
| **vs previous period**, **DoD**, **WoW**, **MoM**, **QoQ**, **HoH**, **YoY** | Those that make sense for the Metric's period. Quarters and half-years follow your fiscal year. **vs previous period** and **YoY** by default. |
| **Full periods instead of to date** | Longer spans are normally compared to date against the same stretch before; tick to compare whole periods. |

With nothing ticked, there is no strip. Attainment reads "92 % of target", or, where lower is better, a distance such as "64 % below target". Without a sensible percentage it shows the gap ("6.5 pts below target"). Point at it for the target and method (by ratio or distance, see [Metrics](10-metrics.md#comparisons)). History shows the same figure; a Snapshot keeps its method.

### Show by

**Show by** draws a Metric by a longer **Display Period**: week, month, quarter, half-year or year. A monthly Metric offers **Month (its own)**, **Quarter**, **Half-year** and **Year**. It is offered in edit mode for Number + sparkline, Line chart, Bars per period, History table and Forecast. **(its own)** goes back.

| Topic | Rule |
| --- | --- |
| Combining | By the Metric's **Aggregation** (added, averaged, last). Derived Metrics are computed from their inputs' quarters. An input with Aggregation none keeps its own period, and the Widget says why. |
| Gaps | A quarter shows once half its months have values; a past one lacking some is marked ("only 2 of 3 months"), hatched or dashed. A week belongs to the month it starts in. |
| Current span | Marked **to date**, such as "Q4 26, 2 of 3 months". |
| Condensed periods | With Retention, a condensed span shows as one point ("condensed from 31 days") with a note. No days are invented. |
| Count | As many periods as before, such as the last 12 quarters. |
| Targets | If every month has a target in the **Target Series**, they are combined into a grey line. Otherwise the target range applies to averaged or last values; summed Metrics have none. A line says which. |
| Forecast | Computed on the longer periods, but its words (method, track record, chance of target) are left out. |
| Rates | A Metric set to **Does not combine** cannot be grouped. Change **How periods add up** on the Metric's **Settings** tab (**Edit** on **How it is shown and judged**) if that is wrong. |

A [target-reading formula](12-managing-metrics.md#reading-a-target) may stay empty for a longer span; a Widget with no value at all says which Metric needs a target. View Links and Snapshots without the needed inputs or target Metric show the derived Metric by its own period. **Change view** keeps the setting. The Widget looks the same on slides, View Links, Snapshots and PowerPoint. A Snapshot keeps "to date" as of its period.

### Change view

In edit mode, open a Widget's **⋯** menu and choose **Change view**. A tick marks the current choice; pointing at one previews it with your Metric. It offers the Views, the Findings (ranked bars, part of the whole and 7 in 10 only with a **Breakdown**) and team templates (with "…", they ask for Slots).

- For **Line chart** and **Bars per period**: **Show target band** (on by default) draws the **Target Range**; **Show notes** marks [Value Notes](10-metrics.md#value-notes): **On hover** (default), **On the chart** or **Off**. View Links, Snapshots and decks carry no marks.
- For **Line chart** only: **Show forecast** adds the projection with its uncertainty band (Team or Business plan, or the Trial; otherwise the entry is not offered).
- For **Number + sparkline** only, the **Look**: **With trend** (default: value, period, status and a small trend line) or **Calm**, the value and one line. With a Target that line names it, such as "✓ Target 95 %", in the on-target or off-target colour with a tick or a cross. Without one it shows the change since the period before, such as "▲ 60", coloured where the Metric says whether higher or lower is better; with no earlier value there is no line. Notes such as "not approved yet" or "2 of 3 months" stay, and the Comparison strip is not shown.
- Periods shown are fixed by the template: last 12 for Number + sparkline, Line chart and Bars per period, last 6 for History table.

### The built-in Views and Analyses

| Name | What it shows |
| --- | --- |
| **Number**, **Number + sparkline** | Latest value, with a small trend for the second. |
| **Line chart**, **Bars per period** | Values over time, coloured by target for bars. |
| **Gauge vs. target** | Latest value against the target. |
| **History table** | The last values as a list. |
| **Stacked bars over time** | A Breakdown per period (12 by default). Top 5 rows keep colours, the rest are **Other**. Needs a Breakdown; negative rows are not drawn. |
| **Pareto** | Breakdown rows largest first (10 at most, then **Other**), a running share and a line at 80 %. Needs positive rows. |
| **Slope chart** | Who rose and who fell between two moments: rows of one Breakdown, or 2 to 12 Metrics of one unit. Choose under **Compare** in its menu. |
| **Against target** | A summing Metric as the running total from 1 January, with a dashed target and lighter last year; others show the latest value and distance to target. Without **Projections** a summing Metric gets a dotted **At this rate** line with an 80 % range after six finished periods; Projections draw as **Expected**. Titled "<Metric name> vs target". Without a target: "No target set". |
| **Against the Target** | A bullet row per Metric (up to 12): value bar, Target Range band, forecast diamond. Says "No Target Range", "No value yet" or "No forecast: needs at least 4 values". Not offered to other Workspaces as an Offered Metric view. |
| **Bump chart** | Rank of each Breakdown row per period (1 is highest, not best), at most 8 rows; the biggest climber is highlighted. |
| **Heatmap** | Shade by value per day, week or month (darker is higher, not better). Empty outline means no value. Set **Weeks (by day) or years** for how far back. No quarter or year Metrics. |
| **What is usual?** | Histogram of values with the latest marked and the usual range. Needs 8 periods of one unit and period. "Every range in words" lists it. |
| **Is it unusual?** | A control chart: line, usual range, median; outliers ringed and written; the stretch since a change shaded. Needs 8 periods, not all equal, few gaps. |
| **Step by step** | A funnel of 2 to 8 Metrics of one unit and period, each used once, with share of the first step and drop. Steps you may not see are marked "not available to you". |
| **By start period** | A Cohort Grid from a Breakdown whose rows are start periods (such as `2026-01`): at least 2 starts and 2 periods, latest 12 by 12 drawn. |
| **Forecast** | A few periods ahead, saying the method in plain words; technical names under **Show the values**. With a Target and **Show target band** on, it also says how likely the Target is to be reached. |
| **Correlation**, **Correlation matrix**, **Drivers** | Which numbers move together. Metrics counted at different periods are compared on the longer one, and the result says so. Each says what it compared and has a Takeaway; **Show the values** gives r and lets you compare raw values. Drivers asks for the Metric and the Metrics to compare. Unsure results say what your history can show. |
| **Scoreboard**, **Progress against target** | Several Metrics with latest value, change and status. |

A [View Design](19-analyze.md#view-designs) of your Workspace can also draw polar and radar plots (3 to 12 periods or Metrics, each radar spoke with its own scale), trees of a Breakdown, Formula Trees of a calculated Metric and [Analysis Recipes](19-analyze.md#analysis-recipes). A Formula Tree shows none of the parts if one is not shared with you or missing from a View Link or Snapshot.

A Forecast is computed from the latest 120 periods. "No forecast: the values are too fine or too wide to work out exactly." means the numbers cannot be computed exactly. Correlation Widgets on one dashboard share a work limit; later ones say "Too much analysis on this Dashboard to work out at once: open the widget on its own."

An answer kept with **Keep on a Dashboard** on [Analyze](19-analyze.md#the-answer) keeps only its question and Metrics and is worked out again each time. At most 12 offered Metrics per Widget and 60 per dashboard. When an Offer ends, members see "n of m inputs used" or "Not available". With offered Metrics its title is the general question; Guests, View Links and keys see none of it, Snapshots of it are for members only and decks say "Offered numbers, may be withdrawn". "Where does each stand?" is computed for the viewer, so it reads "Not available" in View Links, decks and Snapshots. Saving or pinning one of the twelve paid questions needs the Team or Business plan (or the Trial); an already saved one stays with its date and is not recomputed until the plan returns.

### Words in a widget's title

1. In edit mode, open the Widget's **⋯** menu and choose **Title…**.
2. Type a title, with **Placeholders** if you like, such as "{metric}: {latest} ({change yoy})". The preview shows how it will read.
3. Press **Save title**. An empty field brings back the default.

The title follows the values: "Revenue: 120 € (up 20.0 %)". The list **Words that fill themselves in** explains each Placeholder; {metric 2} is the second Metric. A Placeholder of a Metric the viewer may not see stays empty; an unknown word in braces stays as written. Titles keep working in Snapshots, on View Links, when presenting and on slides. A View Design can use Placeholders in its own texts. Titles can also be written when you **Write** a Snapshot, and through the API or an assistant. Note widgets and free layouts have no title option.

### Changing which Metrics a widget shows

In edit mode, open the menu of a Widget that shows several Metrics (scoreboard, ranking) and choose **Metrics…**.

- The list holds the Widget's Metrics and the [Metric set](#the-metric-set). Add to the set to offer more.
- **New Metric** [creates one right there](07-templates.md#create-a-metric-while-you-choose) and adds it to the set.
- A ranking needs at least three Metrics of one unit, none a total of the others.
- Metrics you may not see stay on the Widget; you cannot change an analysis that holds one.
- A Widget following a Tag has no list.
- If more people would then see a Metric, you are asked first.

### The Metric set

A **Metric set** is the list of Metrics a dashboard is about, such as your regions.

1. Open the dashboard's **⋯** menu and choose **Metric set** (owner and Editors).
2. Add or remove Metrics.

New multi-Metric Widgets start with the set ticked (not rankings made in Analyze). Existing Widgets keep their own lists. **Add to every widget** puts one Metric into every Widget that takes many, after saying how many change. Widgets that need one Metric per place are left alone, and a ranking does not take a total of its other Metrics or a different unit. Widgets with offered numbers are left alone too. Offered numbers cannot be in the set. You see only Metrics you may see; the others stay in the set. A [Workspace Export](25-workspace-settings.md#workspace-export) carries it.

### Metrics by Tag

A Widget that takes a list can show all Metrics with one Tag.

1. In edit mode, open its menu and choose **Metrics by Tag**.
2. Choose **All Metrics tagged …**.

New tagged Metrics appear by themselves; renamed and merged Tags are followed. While it follows a Tag, **Metrics…** is not in the menu. Below the Widget it says "Metrics tagged …", with "and N more" past 50.

Everyone sees only the tagged Metrics they may see themselves: sharing the dashboard does not open a Metric through a Tag, and nobody learns how many they cannot see. With none, it says "No Metric tagged … that you can see." A removed Tag is reported to owner and Editors.

Under **Metrics by Tag**, **Keep today's Metrics, stop following the Tag** makes a fixed list and asks first (**Stop following the Tag**), because everyone the dashboard is shared with then sees those Metrics. Decks and Snapshots record what you see at that moment; copying to another dashboard keeps the Tag.

### Saving a widget

1. Open the Widget's **⋯** menu, choose **Save as…** > **Widget**.
2. Type a name ("Save to your widgets as:").

Ziffr says "Saved to My Widgets". The copy appears under **My widgets**, for any dashboard or a deck's Pool. Each placement is a copy.

To share a design with the team, choose **Save as…** > **Template…**, fill in the panel and press **Save template**. Only you can change it later.

| Field | What it does |
| --- | --- |
| **Save as** | When you have templates: **A new template** or **Replace "…" (keeps its versions)**. |
| **Name** | Required. |
| **What it is for** | One line. |
| **Slots** | Each Metric becomes a named Slot; its name in text becomes {metric}. |
| Notes tied to one period or row | A callout fixed to "March" or "France" needs a rule (**Latest period**, **Highest value**, **Lowest value**, **Biggest change**, **First period shown**; **Largest row**, **Smallest row**) or **Leave out**. |

The template appears under **The team's templates**, under **Templates** in a deck's Pool and in **Change view**. Decks have a similar panel (see [Saving a made deck](20-decks-and-themes.md#saving-a-made-deck-as-a-deck-template)).

## Note widget

A **Note widget** holds your own words beside the numbers, such as why a month dipped. It is not a note on a value.

1. In edit mode, open **Add widget** and add **Note widget** under **Your words**.
2. Press **Write something**. To change it later, choose **Edit words…** in its **⋯** menu.
3. Write a **Heading** (optional, up to 120 characters) and **Your words** (up to 2,000 characters and 100 lines). Lines starting `-` make a list, `1.` a numbered list, a blank line a new paragraph.
4. Tick **Highlight** to draw it as a callout.
5. Press **Save** or **Cancel** (Ctrl or ⌘ with Enter saves, Escape cancels).

**Example.** Add a Note widget to Monthly overview headed "November": "A shipping invoice raised Cost. Check again in December."

Only the owner and Editors write it; everyone who sees the dashboard reads it, also when presenting, in Snapshots, View Links and on slides. Text is plain: no links, formatting or Placeholders. Long words scroll in the Grid. It moves, copies, saves and restores like any Widget. Snapshot words can be corrected under **Write**. Dashboard Templates, slide layouts, Starter Kits and Workspace Exports leave notes out, and say so. Programs and assistants can read but not change them.

## Sections

A **Section** is a thin bar with a heading across the dashboard. Every widget below it, down to the next Section, belongs to it. Widgets above the first Section have no heading.

1. In edit mode, open **Add widget** and add **Section** under **Your words**.
2. Drag the bar by its heading to its place. Its widgets go along when you let go.
3. Open its **⋯** menu.

| Menu entry | What it does |
|---|---|
| **Edit section…** | The heading, what stands beside it, and **Starts folded**. |
| **Move up**, **Move down** | Moves the Section with its widgets past the next one. The first Section can also move up past the widgets that have no heading; they then stand under it. Works on a phone and with the keyboard. |
| **Remove the bar, keep its cards** | Removes only the bar. |

The arrow before the heading hides the Section's widgets and moves what is below up. Anyone can use it; it changes nothing for others and is forgotten when the page is left. Present, print, decks and slides always show everything.

**Beside the heading** stands one line that follows the values:

| Setting | Example |
|---|---|
| **Problems** (default) | "2 of 4 below target · 1 value late", or "All on target". Nothing where there is nothing to judge. |
| **One or two numbers** | "Net result €84k, up €12k on last month". Choose from the Metrics on the Section's widgets. Two long ones leave the change out. |
| **My own words** | A fixed text. |
| **Nothing** | Only the heading. |

Green and red appear only where a Target or the Polarity says what is good, always with a sign. The line counts only the Metrics you may see, so two people can have different lines. Where a View Link, a Snapshot or a program leaves out a widget of the Section for a reader, **My own words** are not shown to them, because they were written about all of it; they see the problems instead. A widget that shows "everything you may see" or a Tag instead of chosen Metrics is not counted, and neither is a running total that is not final.

**Example.** Put a Section "Sales" above three sales widgets and "Costs" above the rest. In the morning, fold what says "All on target".

View Links and Snapshots show Sections too, and there they can also be folded. A View Link never says that values are late. A dashboard template keeps them; a number picked for the line stays only if a widget of the template shows it.

## Gallery

The [**Gallery**](app:/gallery) shows every built-in View, Analysis and Finding drawn with your own Metrics, so you can see what is possible before you build.

1. Press **Browse the Gallery** below the dashboard list.
2. Pick a Metric under **Show them with**, or **Sample data**.
3. Press **Use this…** on a card, choose the Metric or Metrics, then a dashboard you may change or **A new dashboard with it**.

A copy lands there, as with Add widget. Comparisons of several Metrics are drawn with your Metrics that share the most months. A view your Metric cannot fill is drawn with sample data and says so. In a demo that may not change, adding is refused ("The demo can't be changed").

## Goals widgets

These show **Ratings** (check-ins on a Goal) and are under **Goals** in the panel (paid plans). Choose **all my Ratings** (worked out again each time, so only what you may see) or tick up to 24 and add **the ticked Ratings**. If a window asks for Ratings when you add an **all my Ratings** card, tick any one and press **Add**: the Widget still shows every Rating you can see. Saved Dashboard Templates leave them out; a [Starter Kit](23-starter-kits.md#goals-in-a-starter-kit) takes them along when you picked the Goals on them. **All my Ratings** versions are not in Starter Kits, View Links or Snapshots.

### A Goal tile

One Rating: title, Owner, latest Step, the Scale as a row of Steps with the latest ringed, the previous Step and the first sentence of the newest note. "No check-in yet" before the first. With a target, a tick marks its Step and the tile says "Target: On track or better" with **Target met** or **Below target**. A Snapshot or frozen View Link keeps its target. Open the Rating to read what each Step means.

### A Goals overview

Counts of good, middling and bad Goals with bars, then every Goal, worst first. When every counted Goal is on the same Scale, one line also rolls the answers up: the average and the nearest Step for a numbered Scale ("3.6 of 5, nearest Ahead"), or the count of each answer and the share of Yes for a Yes Scale ("3 Yes, 1 Maybe, 1 No (60% Yes)"). Ratings with different Scales are counted by colour only, never averaged. Press a row to open it. Not applicable and no check-in are left out and counted. **Metrics…** in its menu changes which Goals it shows. A ticked one is shown in View Links and Snapshots.

### A Check-in status

Who has checked in: "5 of 7 checked in this period", then each Goal with those expected and "Done Tue", "Due today", "Due tomorrow", "3 days late" or "no schedule". It uses the Rating's existing schedule. People are named only if you may see them; a Guest sees nothing. A value waiting for approval is not counted. It is never in a View Link, deck slide or free layout; a Snapshot keeps only the count.

### A Below target widget

Only Goals with a Target that have not reached it, furthest first, with "2 Steps short", target and current Step. A line counts Goals with no Target and those that met it. Goals marked Not applicable or with no check-in are left out and counted.

### What changed

**Goals: what changed** lists Goals whose Step moved since the last check-in: **down** first, then **up**, plus **new** and **now not applicable**, with the note's first sentence if you may see it. Below: how many are unchanged.

### Then and now

A slope chart from the start of the quarter to now, one line per Goal in the colour of where it ended, with a list in words below. The start is the latest check-in on or before the quarter began (or the first after, and it says so). Goals without enough to draw are listed with the reason. One chart holds Ratings of one Scale; add one per Scale with **all Ratings on** a Scale, or tick up to 24.

### A Goals heatmap

**Goals heatmap** (titled by its rhythm, such as "Goals by week") shows the last 8 periods, a row per Goal, each cell coloured and labelled with its Step (a number, or Y, M, N). Dashed means nobody checked in, "n/a" not applicable. One heatmap draws one rhythm: **all my weekly Ratings**, **all my monthly Ratings** or ticked ones; change it with **Show Goals checked in** in its menu. Goals with another rhythm are not shown, and a line says how many. On a phone the periods scroll inside the Widget.

## Widgets about many Metrics

These are at the end of the **Metrics** section of **Add widget**. Scroll down to reach them.

1. In edit mode, open **Add widget** and open **Metrics**.
2. Press **+** on **Streak**, **Variance table**, **What changed this week** (or the same for this month) or **Overdue board**.
3. Tick the Metrics and press **Add**. **What changed** and **Overdue board** start with all your Metrics that you may see. To narrow either one, use **Metrics…** in its menu.

A Streak and a Variance table can be part of a Dashboard Template and a Starter Kit; a Variance table keeps its columns there, not the period you were looking back to. The other two, like the Goals widgets, are left out. The Finance Starter Kit’s monthly dashboard places a Variance table, a Streak and an Against target widget (which shows At this rate).

**Example.** Add **Variance table** and tick Revenue and Cost. It reads "Revenue, 7,545 € below target (worse)" with the actual, the Target and the period before.

### What changed (Metrics)

The Metrics that moved furthest outside their usual range this week or month (**Look at** in its menu), biggest first, with **up** or **down**, a phrase such as "highest in 14 months" and a small trend; then "n are steady". It never says why, and skips moves a Heads-up already told you about. With no move it says "Nothing has moved in this time."

### Streak

For each chosen Metric with a Target, the last 12 finished periods as marks: tick (on target), dash (close), cross (off), empty ring (no value or target), plus the current and longest run. A missing value neither ends a run nor counts as a miss. Close means off target but still 100 % once rounded.

### Variance table

**Actual** against **Target** for one finished period: difference, **better**, **worse** or **on target** by Polarity (rising Churn is worse) and the previous Actual. "no target" and "no value" are never shown as 0; a range target measures to the nearest bound. **Period** in its menu picks **Latest finished period** or up to five before it. **Columns** turns **Target**, **Variance** and **Period before** on or off. Both are kept in decks and Snapshots. Press a row to open the Metric.

### Overdue board

Values in three groups (late, due today, due in the next 7 days) for Metrics with a Workflow, such as "due in 6 days, Week of 21 Dec 2026", with owner and who is still asked (if you may see them). With none it says "Nothing is late or due in the next week." If you own the Metric or are Admin or Owner, **Ask again** sends the reminder; twice a day asks once. Days follow the Workspace's day. It is never in a View Link; Snapshots and decks keep only a count.

Streak, Variance table and Overdue board use finished periods (the board uses due dates), and a Snapshot keeps its day.

## Numbers offered by another Workspace

Where [Offers](16-offered-metrics.md) are on and your Workspace accepts them, the **Add widget** panel has a section for each Workspace that offers you a number, such as "From Northwind Finance". Select **Add Revenue** there. The number is read live, never copied, and the Widget says "Offered by" with the name. Members can follow the name to the number's [read-only page](16-offered-metrics.md#its-page). Only some views can draw them; the panel says so.

- When an Offer ends, members read "No longer available" (several Metrics: the rest are drawn, and how many "are not available").
- A Guest, View Link or Access Key sees "Not available" unless the Offer covers people beyond members.
- On the **Front page**, an offered number is listed under **Also on this dashboard**, not as the lead or a story.
- A [calculated Metric](12-managing-metrics.md#calculated-from-other-metrics) using offered numbers is drawn like your own. After the Offer ends it keeps its values and says "Source withdrawn".

## Free layout

Ziffr no longer draws free layouts (an artboard of Widgets, text and shapes). Existing ones are kept and say "Ziffr no longer draws free layouts. This one is kept as it is." You can move and remove them, not add, copy or change. Use a [Note widget](#note-widget) for words.

## Related

- [Findings, sharing and Snapshots](18-findings-and-sharing.md)
- [Templates](07-templates.md)
- [Metrics](10-metrics.md)
- [Decks and Themes](20-decks-and-themes.md)
