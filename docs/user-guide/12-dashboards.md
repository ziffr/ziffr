<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/page.tsx, apps/web/src/app/dashboards/**, apps/web/src/app/gallery/**, apps/web/src/app/stories/**, apps/web/src/app/v/**, apps/web/src/views/**, apps/web/src/components/dashboard-*.tsx, apps/web/src/components/pool.tsx, apps/web/src/components/note-editor.tsx, apps/web/src/components/add-widget.tsx, apps/web/src/components/dashboard-add.tsx, apps/web/src/components/view-cards.tsx, apps/web/src/components/preview.tsx, apps/web/src/components/widget-frame.tsx, apps/web/src/components/panel-editor.tsx, apps/web/src/components/story-editor.tsx, apps/web/src/components/template-*.tsx, apps/web/src/components/slot-dialog.tsx, apps/web/src/components/save-*.tsx, apps/web/src/components/new-dashboard-dialog.tsx, apps/web/src/components/snapshot-menu.tsx, apps/web/src/components/present-dashboard.tsx, apps/web/src/components/read-only-frame.tsx, apps/web/src/components/share-sheet.tsx, apps/web/src/components/view-links.tsx, apps/web/src/components/who-can-see.tsx, apps/web/src/components/versions-*.tsx, apps/web/src/components/object-toolbar.tsx -->
<!-- covers: packages/core/src/dashboards.ts, packages/core/src/dashboard-*.ts, packages/core/src/snapshots.ts, packages/core/src/widget-*.ts; terms: Dashboard, Widget, Snapshot -->
# Dashboards and Findings

A **Dashboard** is where you watch your Metrics as their values come in. This chapter goes through every screen and option that belongs to dashboards: the list of dashboards, building one, the menus of each Widget, Findings, presenting, sharing, View Links, Snapshots and Versions.

Everyone in a Workspace can open the dashboards they own and those shared with them. Members, Admins and Owners can also create dashboards. A Guest only looks at the dashboards shared with them and creates none. A Guest is never shown who else is in the Workspace: in a dashboard or a Snapshot, owners, Submitters and authors read as "Someone", and a dashboard that is not shared with them says to ask "the owner" without a name. Who may change what is said for each option below.

Dashboards show actual values only: a [forecast](10-metrics.md#forecasts-values-for-periods-still-to-come) that no actual value has replaced is not counted or drawn. In a widget's list of history it is marked "(forecast)".

## The Dashboards list

Choose **Dashboards** in the sidebar to see every dashboard you may open, in two groups:

- **Mine**: the dashboards you made. Each says "Yours".
- **Shared with me**: dashboards a colleague shared with you. Each says who it is from and whether you "can edit it" or "can look at it".

Each card shows a small picture of the dashboard's layout: one block for each widget where it sits, coloured by what it shows (big numbers, charts, lists and tables, Goals, text), without any numbers or names. Under the name come the first lines of the dashboard's introduction, if it has one, and how many widgets it holds ("6 widgets"). A long dashboard is shown only as far as its first rows.

Your Main dashboard carries a small **Main dashboard** mark. Each card has a **Pin** button at its right: it pins the dashboard to the sidebar (see [Pinning a dashboard](#pinning-a-dashboard)).

Your dashboards come first. If you may create dashboards, one **New dashboard** button at the top opens a window with the three ways to start: **Empty** (name it, then fill it), **A template** and **From a Starter Kit…** (see [Creating a dashboard](#creating-a-dashboard)). If Ziffr refuses, for example because your role may no longer create, the reason shows in the window. Below the list (and in the empty list), the button **Browse the Gallery** leads to the [Gallery](#gallery) of ideas.

If there is no dashboard yet, the list says "No dashboards yet" and suggests naming one or asking a colleague to share theirs. A Guest sees no **New dashboard** or **Create dashboard**, and the empty list says "Nothing has been shared with you yet. Ask whoever invited you." Whoever may use a Starter Kit finds **From a Starter Kit…** in the **New dashboard** window, which opens [Starter Kits](19-starter-kits.md).

### Your Main dashboard

The first screen Ziffr opens on is [Home](07-getting-started.md#home), not a dashboard; Home leads with your **Key numbers**, up to six that you can [pin yourself](10-metrics.md#pin-to-home), and shows what is **Worth a look** at (see its section there). Choosing **Dashboards** in the sidebar or the tabs opens your Main dashboard straight away (the entry's own address is the dashboard's), with its name and the link **All dashboards** beside it. You choose it yourself: open the dashboard, open its **⋯** menu and choose **Set as main dashboard**. The entry then shows a tick until you choose another. If you have not chosen one, or it is no longer shared with you, the list of dashboards opens instead; **All dashboards** always leads to it. Whoever makes a new Workspace, a trial included, goes through [First Steps](07-getting-started.md#first-steps) first.

While you have no dashboard (or only a trial's untouched example that you did not choose as your Main dashboard) and see no other Metric, **Dashboards** asks [Where would you like to start?](07-getting-started.md#where-would-you-like-to-start) instead.

A trial's example dashboard, **Your coffee**, has a line above it that says what it is. Its owner can **Remove** it there; see [The example in a trial](16-workspace-settings.md#the-example-in-a-trial).

### A new Workspace

A new Workspace starts with First Steps, not with an empty dashboard list; see [Getting started](07-getting-started.md#first-steps). Until you make or are shown a dashboard, the list says "No dashboards yet", and **Dashboards** offers [where to start](07-getting-started.md#where-would-you-like-to-start).

Saving or pinning a result of one of the twelve paid questions as a widget needs the Founder, Team or Business plan (or the Trial). A result you saved while your plan allowed it stays on the Dashboard with its date and is not worked out again until the plan returns.

## Opening a dashboard

A dashboard shows its name as a large heading. Below it, a line says whose it is: "Yours", or "Anna shared this with you as Editor" (or "as Viewer"). If the dashboard has an introduction, it follows.

Every Widget writes its values in the Workspace's **Number Style** with each Metric's unit, such as "118.941 €" or "$1,200". Chart axes step by round numbers (1, 2, 2.5 or 5 times a power of ten) and write all their labels one way, all shortened or all in full; a chart of a single value starts at 0. Axes and labels shorten values from 10,000 on, such as "12.3k", "126k €", "1.2M" or "1.1bn" (billions), and changes read like "+4.2 %". A unit longer than three characters, such as "rides per hour", is written once above a chart's axis instead of on every label, and small beside the large figure of a number Widget; signs such as "%" or "€" stay on each. An axis reaches the Metric's target, also when every value lies far from it. A negative value or change has the minus sign "−" in front, the unit too: "−1.200 €", "−$12.3k", "−3.5 %". Snapshots, View Links and Previews write numbers the same way, in the style the Workspace has now.

### Pinning a dashboard

For the dashboards you open every day, choose **Pin to sidebar** in the ⋯ menu above a dashboard, or press the pin on its card in the list. The entry then shows a tick; choose it again to unpin. Pinned dashboards appear in the sidebar under **Dashboards**, in the order you pinned them. You can pin up to eight; with eight pinned, Ziffr says so and asks you to unpin one first.

- **Order**: drag a pinned dashboard up or down in the sidebar. Without a mouse, open the **⋯** menu on its row and choose **Move up** or **Move down**; **Unpin** is there too.
- **A shrunk sidebar** shows each pin as a small tile with its first letter; hover or focus it to see the name.
- **On a phone**, the pinned dashboards are the first thing **More** lists.
- Pins are yours alone, in each Workspace. If a pinned dashboard stops being shared with you, it leaves your sidebar without a message, and it comes back if it is shared with you again and you are still within the eight.
- Where visitors may change the demo, a pin is yours: it is kept in your own browser for the person you view as, works as a real one and stays when the demo starts fresh as long as the dashboard is still there. Where the demo is read-only, pins are kept in your own browser and never saved, so the **Pinned** entry in the ⋯ menu (and the Pin button on the list of dashboards) shows as off and says "Pinning is off in the demo" when you hover or tap it. The demo's sidebar already has a few pinned dashboards, so you can see what pinning does; they cannot be moved or unpinned there.

### Switching dashboards

The dashboard's name is also a button, and a long name wraps onto more lines rather than being cut off. Press it to open the switcher:

- **Find a dashboard**: type part of a name to narrow the list.
- **Mine** and **Shared with me**: the same two groups as on the list. The Main dashboard has a house mark; shared ones show their owner's name.
- **New dashboard** (if you may create): opens the New dashboard window.
- **All dashboards**: goes to the Dashboards list.

### A dashboard you may not open

If you follow a link to a dashboard that is not shared with you, Ziffr says "This dashboard isn't shared with you" and offers **Ask Anna for access** (with the owner's name). Ziffr tells the owner, who can grant you Viewer access or decline under **Who can see this**. You hear back either way. The dashboard's name stays hidden until then.

### The toolbar

Next to the name is the link **All dashboards**. The buttons to the right of the name are:

| Button | Who sees it | What it does |
| --- | --- | --- |
| **Share** | The owner | Opens the Share panel beside the dashboard. |
| **Present** | Everyone | Shows the dashboard on the whole screen (see [Presenting](#presenting)). |
| **Make a deck** | Everyone who may create | Beside **Present**, outside edit mode: the same as **Make a deck…** in the **⋯** menu below. On a phone it is the second entry of the **⋯** sheet, under **Present**. |
| **Edit** | The owner and Editors, in Grid | Switches edit mode on. In edit mode the buttons are **Add widget**, which opens the panel with everything you can put on the dashboard (see [Adding a widget](#adding-a-widget)), and **Done**. |
| **⋯** (More for this dashboard) | Everyone | The menu below. |

The **⋯** menu holds, in this order, what you may use:

| Option | Who sees it | What it does |
| --- | --- | --- |
| **Grid** and **Read** | Everyone | Each has a tick while it is on (see [Grid and Read](#grid-and-read)). **Front page** is listed with them only where the server offers it. |
| **Snapshots** | Everyone once there is a Snapshot; the owner and Editors always | The dashboard as it stood for a past period (see [Snapshots](#snapshots)). |
| **Make a deck…** | Everyone who may create | Ziffr makes slides from the dashboard's Metrics, with live numbers, and opens the new Deck. See [Decks and Themes](14-decks-and-themes.md#from-a-dashboard). On a phone the sheet has it as a button under **Present** instead. |
| **Set as main dashboard** | Everyone | Makes this your Main dashboard, with a tick while it is. It cannot be switched off here: choose another dashboard as your Main dashboard instead. |
| **Pin to sidebar** | Everyone | Puts the dashboard in the sidebar or takes it out, with a tick while it is pinned. In the demo it shows as off and says "Pinning is off in the demo". The switcher's list shows both marks too. |
| **Save as template** | The owner and Editors, once there are Widgets | Saves the dashboard as a team Dashboard Template (see [Saving as a template](#saving-a-dashboard-as-a-dashboard-template)). |
| **Who can see this** | Everyone | Lists everyone with access and why (see [Sharing](#sharing)). |
| **View links…** | The owner | Links for people outside the team (see [View Links](#view-links)). |
| **App Content…** | The owner and Editors | Picks the dashboard's App Content and **Fonts**. |
| **Versions** | Everyone | The dashboard's history in a panel beside it (see [Versions](#versions)). |
| **Delete dashboard…** | The owner only, last in the menu, in red; not in the demo | Deletes the dashboard at once, after you type its name (see [Deleting a dashboard](#deleting-a-dashboard)). |

A deck's **⋯** menu has the same **Who can see this** and **View links…** entries, with the same panels (see [Decks](14-decks-and-themes.md)).

**App Content…** opens a small window. In the Theme list the team's default comes first, marked "(team default)". The **App Content** link leads to the App Content page. A Theme that shows a Starter Kit's logo asks once before it is used, naming whose logo it is. A Theme changes the dashboard's colours and fonts, also when presenting and through View Links. Under **Fonts**, **From the Theme (…)** keeps the Theme's fonts; any other choice is a Font Set. It redraws the dashboard at once, also when presenting and on View Links, and Versions keep it. A frozen View Link keeps the fonts it was made with; a Snapshot keeps the dashboard's own choice. When your Appearance is dark, the dashboard shows the Theme's dark variant, unless the Theme is set to "Always as designed" (see [Decks and Themes](14-decks-and-themes.md#in-a-dark-appearance)); Snapshots and View Links keep the look they were made or shared with. Ziffr's own screens keep their look.

## Gallery

**Gallery** (the **Browse the Gallery** link below the list on the Dashboards page) shows the ways to draw a Metric, so you can see what is possible before you build anything. It lists every built-in view in groups (**Views**, **Analyses**, **Findings**), each drawn with one of your own Metrics: pick it under **Show them with**, or choose **Sample data** to see made-up numbers. Views that compare Metrics (a correlation, a matrix, Drivers, a Scoreboard) use your other Metrics that share the most months with the one you picked. A view your Metric cannot fill, such as a Finding that needs a breakdown it does not have, is drawn with sample data and says so under the card. On a phone each view is drawn as wide as the screen, as a dashboard there draws it, so its labels can be read (a Scoreboard is made a little smaller so every column shows), and **Use this…** sits under the description.

Two ways in lead to the same cards. Start from a Metric: pick it at the top and see every view drawn with it. Start from a view: press **Use this…** on a card, choose the Metric (or Metrics) in the dialog, then choose where it goes: one of the dashboards you may change, or **A new dashboard with it**. The widget lands as an independent copy, like one added with [Add widget](#adding-a-widget), which draws the same cards. Only Metrics you can see are offered. In the demo adding works only where visitors may change it (see Trying dashboards in the demo); otherwise it is refused ("The demo can't be changed").

## Creating a dashboard

**New dashboard** in the switcher, **From a template…** on the list, and **Create dashboard** on an empty start screen all open the **New dashboard** window.

The window offers three ways to **Start with**, side by side (one below the other on a phone). **Empty** is chosen when it opens, with the cursor in the **Name** field; opened with **From a template…**, it has **A template** chosen instead. Only the chosen way's content is shown. The buttons stay at the bottom while the content scrolls; for a template and an empty dashboard the **Name** field stays there with them.

| Start with | What you do |
| --- | --- |
| **Empty** (add widgets yourself) | Give the dashboard a **Name** and press **Create dashboard**, then add Widgets with [Add widget](#adding-a-widget). |
| **A template** (our layouts with your numbers) | Pick a Dashboard Template, fill its Slots, give the dashboard a **Name** and press **Create dashboard**. |
| **A Starter Kit** (ready-made, with its numbers) | Pick one of up to six [Starter Kits](19-starter-kits.md) that make a dashboard, each with a picture drawn with **Sample Data**, and press **Set it up**. That opens the Starter Kit's own set-up, which names what it makes; nothing is written before you finish there. A Starter Kit your Workspace has already is marked **Installed** and listed last. **All Starter Kits** opens the Starter Kits page. Only Owners and Admins have this way, and the demo does not offer it. A Starter Kit that holds a Theme is offered to Owners only, until your Workspace has it. |

The Starter Kits come from where the Starter Kits page gets them: from the [Marketplace](19-starter-kits.md) while the connection is on, otherwise from Ziffr's own Starter Kits. If the Marketplace cannot be reached, the window says so; **Empty** and **A template** still work.

A **Name** is required and holds up to 120 characters.

Each **Dashboard Template** shows a **Preview** drawn with **Sample Data**, its description and how many Widgets it has; "from Ziffr" marks the built-in ones. (A [Starter Kit's Preview](19-starter-kits.md#ziffrs-own-starter-kits), before you install it, draws the Starter Kit's Dashboard Templates under the Starter Kit's own Metric names. On a phone the first of them shows its first three Widgets, one below the other.) Ziffr ships eight (Overview, One metric in depth, Two metrics side by side, Scorecard, Trends board, Target tracker, Weekly check-in and Board pack), described in [Templates](05-templates.md#dashboard-templates). Charts inside a small Preview, such as a Finding's period bars, are drawn like the rest.

When you pick a template, it asks below the templates for its **Slots**: one list per Slot, such as "Metric", reading **Choose a metric**. A Slot marked "one or more" shows tick boxes instead, for small multiples. A "one or more" Slot that only a Widget of that kind uses can also be filled by choosing **All Metrics tagged …** instead of ticking Metrics; the new Widget then follows the Tag (see [Metrics by Tag](#metrics-by-tag)). One Slot can fill several Widgets, so you choose each Metric only once. If you can see the Metric the template was made with, it is chosen already.

The new dashboard is yours and independent of the template: changing the template later does not change it. The lists offer only Metrics you can see. If you see none, the window says so, and to Owners and Admins also that they can choose **From a Starter Kit…** instead. A new deck from a Deck Template asks for its Slots the same way (see [Decks and Themes](14-decks-and-themes.md#the-decks-page)).

## Viewing and editing

A dashboard opens for looking. Its owner and Editors add to it with [**Add widget**](#adding-a-widget), and switch into editing on purpose with **Edit**; the button then reads **Done**.

While a dashboard has fewer than four Widgets, someone who may change it also sees an empty card with a dashed edge, **+ Add widget**, in the next free place of the grid ("Show your first number" on an empty one, then "Show another number"). It opens the same panel as the button. People who may only look never see it, nor does anyone in **Read**, when presenting, in a Snapshot or on a View Link; an empty dashboard says "This dashboard is empty." to someone who may only look.

A value that waits for **Approval** shows, marked "not approved yet" next to it, or "unapproved" in a table row; a locked period shows a lock. The Metric's own page marks such a value the same way. A [running total](10-metrics.md#when-a-running-total-counts) that is not final yet is marked "so far" instead.

A Widget with no values to draw says so in words in place of an empty chart. If you submit its Metric on the web form, it says what will appear, such as "The line appears after your first value.", with **Record today's value** under it (**Record a value** for a Metric that is not daily), which opens the same form as on the [Metric's page](10-metrics.md#the-buttons-at-the-top). Otherwise it says "No values to show yet." The button is in the grid only: the **Read** view, a Widget opened large, presenting, [View Links](#view-links), [Snapshots](#snapshots) and decks show the words alone. The words are the same whether there are no values or none that you may see. A [Total](10-metrics.md#adding-up-metrics-a-total) with no number still says why, and a View that explains itself (a row per Metric, or "has no breakdown yet.") keeps its own words. A Widget you have just added offers the button after the page is next loaded. Where a Metric is filled by the Feed of a [Starter Kit](19-starter-kits.md) and has no value yet, Owners and Admins read **Waiting for the first run** in the grid instead.

### What edit mode adds

- **Name** and **Introduction** fields appear under the heading. The introduction says what the dashboard tells, in a sentence or two, up to 4,000 characters. It is shown above the dashboard and first in its Read view. Once you change either field, a **Save name and introduction** button appears.
- **Widgets can be moved and resized.** Drag a Widget by its title bar (a grip appears when you point at it). Drag its lower right corner to resize it. A Widget is at least 2 columns wide and 3 rows high, out of 12 columns. The new layout is saved as soon as you let go. On a wide screen you can move and resize Widgets while **Add widget** is open too.

Changes are saved for everyone who opens the dashboard. Each one is recorded as a Version.

On a narrow screen, such as a phone, the dashboard becomes one column in reading order, top to bottom and left to right. Widgets cannot be moved there. The toolbar is one row there, also on the smallest phones, with **Share** and **⋯**; **⋯** opens a sheet from the bottom with the rest (**Present**, **Edit**, **Add widget** while editing, and the entries of the ⋯ menu). A widget's title may take two lines; its status (such as **Too low**), the quick look and the comments button sit under it, and every button is at least 44 pixels to tap.

On a phone, edit mode shows a note at the top that this is easier on a larger screen, with **Send me the link** and **Look at it**, which leaves editing; see [Screens made for a larger screen](07-getting-started.md#screens-made-for-a-larger-screen). Adding a Widget shows no such note.

### Adding a widget

**Add widget** (in the toolbar, or the empty card on the grid) opens a panel with everything you can put on the dashboard, drawn as cards like those in the [Gallery](#gallery). On a wide screen (1024 pixels and more) the panel stands on the right and the dashboard stays in view and usable beside it; where that leaves little room, the dashboard keeps its arrangement and is drawn smaller while the panel is open. On a narrower screen the panel opens over the page; on a phone it rises from the bottom as a sheet. Close it with **×** or Escape. [Analyze](13-analyze.md#putting-metrics-on-the-canvas) adds Metrics to its canvas the same way.

- **Search**, at the top, narrows everything in the panel by name. While you type, only the sections with a match are open, each shows how many of its cards match ("3 of 11"), and the matching letters are marked.
- **Show:** picks the Metric the cards are drawn with. It starts with the first Metric by name that the dashboard does not show yet. Metrics that share a name show their owner (or, for one owner, the period and unit) next to the name. Above it, a row of the Metrics you used last is a faster way to set it: tap one. The row scrolls sideways inside itself.
- The rest of the panel is sections that fold: tap a section's title to open or close it. Only **My widgets** is open when the panel opens (**Views** if you saved none yet); the folding is remembered only while the panel is open. The sections are, in this order:
- **Your words**: the [Note widget](#note-widget), for your own words beside the numbers.
- **Views**, **Analyses** and **Findings** are the built-in **Widget Templates**, each drawn with the picked Metric. A card that your Metric cannot fill is drawn with **Sample Data**; on a phone the reason is written under it, on a wider screen it shows when you point at the card.
- **Metrics**: every Metric you can see, except **Archived Metrics**, to add on its own. A derived Metric has a Σ mark. **ⓘ** shows what a Metric is before you add it, as [on Analyze](13-analyze.md): its description, how often it is counted and in which unit, its owner and where its values come from, as far as you may see them, then its latest value with the period and a small line of its recent values. If you see no Metric yet, the panel links to **Describe your first one**.
- **My widgets**, first: the Widgets you saved (see [Saving a widget](#saving-a-widget)), drawn with your own values. The bin on a card deletes it from your saved Widgets, without asking; Widgets already placed from it stay.
- **The team's templates**: Widget Templates colleagues saved, drawn with Sample Data. Each has its own **⋯** menu. Everyone sees **Versions…**, which opens the versions in a panel beside the page. Only the person who saved it sees **Rename…** (its name and "What it is for") and **Delete**. Deleting asks first; Widgets made from it stay as they are.
- **From the Starter Kit “…”**: the Widget Templates an installed [Starter Kit](19-starter-kits.md) brought, in a group of their own for each Starter Kit, under the Starter Kit's name. They work like the team's templates. One that stays when the Starter Kit is [uninstalled](19-starter-kits.md#uninstalling-a-starter-kit) moves to the team's templates.
- **The Workspace's View Designs**, when Owners or Admins added some (see [View Designs](13-analyze.md#view-designs)).

The full list of built-in templates is in [Templates](05-templates.md#widget-templates). An Analysis on a dashboard reads as it does in [Analyze](13-analyze.md#reading-the-results): Metrics counted at different periods are compared on the longer one, and the result says so.

To add something, **drag** its card onto the place on the dashboard where you want it, or press **+** on it: it then lands in the next free place, and the page scrolls to it. Where the panel covers the page, as on a phone, tap the card; the panel closes and the dashboard shows the new Widget. With a keyboard, move to a card's **+** and press Enter.

- **A style for one Metric** (such as **Line chart** or **Gauge**) asks nothing: it lands with the picked Metric.
- **A style that needs more** (such as **Correlation** or **Scoreboard**), a team template and a View Design ask for their Slots first (see below), starting from the picked Metric.
- **A Metric** on its own lands as a plain **Number** when it has fewer than two values, and as **Number + sparkline** once it has a trend. The sparkline keeps a small, fixed height, also in a tall card on a phone, so small dips do not look dramatic. You can change that afterwards with **Change view**.
- **A saved Widget** lands as a copy. Changing the copy does not change your saved Widget, nor the other way round.

A widget that shows an **Archived Metric** keeps drawing its history and is marked **Archived** next to its title; the panel, a deck's Pool, a template's Slots and a panel's list of Metrics no longer offer it (a panel keeps one it already shows, so you can take it out).

### A Goal tile

A **Goal tile** shows one Rating: its title, its Owner, the latest Step with a coloured dot and the whole Scale as a bar, worst to best, with the latest Step ringed and the names of both ends beneath. Under it the tile says which Step came before ("Last <period>: <Step>") and the first sentence of the latest note. Before the first check-in the bar is empty and the tile says "No check-in yet". Where the Rating has a target, a small tick marks that Step on the bar and the tile says "Target: On track or better" with **Target met** or **Below target** for the latest check-in. A Snapshot or frozen View Link keeps the target it was made with. The tile does not spell out what each Step means: open the Rating for that.

A Goal tile always shows the Scale as a row of Steps, worst to best, with the latest Step ringed, a small tick above the Target's Step and the words of both ends underneath. A Rating has fixed Steps, not a continuous measure, so there is no dial; a tile saved earlier with the gauge setting now shows the same Step bar.

### A Goals overview

A **Goals overview** shows many Ratings in one glance. At the top three rows say how many Goals are good, middling and bad ("Good 2", "Middling 1", "Bad 2"), each with its own bar; the bars share one scale, so a longer bar is more Goals. Then every Goal is listed, worst first, with a coloured dot and its latest Step in words. Press a row to open that Rating's page. Ratings with a check-in of Not applicable and Ratings with no check-in yet are not counted, and a line under the rows says how many. Ratings with different Scales are counted by colour only, never averaged. On a phone long names wrap, so the Step stays visible.

Add it from the widget panel under **Goals** (paid plans, like the Goal tile). Each Goals widget there, and in the Gallery, is a card with a small picture drawn with made-up Goals, and only your Ratings are offered to choose from, also under **Metrics…** in the widget's menu. **all my Ratings** shows every Rating you can see, and is worked out again each time it is drawn, so a Rating shared with you later appears and one you lose sight of is gone, with no trace of it in the names or counts. Or tick up to 24 Ratings and add **the ticked Ratings**; one you may not see is left out for you. A Goals overview is left out when a Dashboard is saved as a template or a Starter Kit, and the window lists it. A Goals overview of **all my Ratings** is not shown in a View Link or a Snapshot, because they carry only the Ratings they were made with; one with ticked Ratings is shown as usual.

### A Check-in status

A **Check-in status** shows who has checked in on your Ratings. At the top a line says how many are done ("5 of 7 checked in this period"). Below, every Goal is listed with the people expected to answer and where it stands, in words: "Done Tue", "Due today", "Due tomorrow", "3 days late". A Goal with no schedule says "no schedule". Press a row to open that Rating's page. On a phone the words sit under the name.

Add it from the widget panel under **Goals** (paid plans, like the Goals overview): **all my Ratings** or **the ticked Ratings** (up to 24). It uses the schedule the Rating already has (its Workflow and its Submitters); nothing new to set up. A Rating you may not see is not in the list or the count. A person is named only if you may see them, and a Guest sees nothing in it at all. A value that is waiting for approval does not count as checked in yet. A Check-in status is never shown in a View Link, a deck slide or a free layout, and a Snapshot keeps only the count, not who is late. It is left out when a Dashboard is saved as a template or a Starter Kit.

### A Below target widget

A **Below target** widget lists only the Goals that have a Target and have not reached it, the furthest away first. Each row shows the Goal's name (press it to open its page), how many Steps short it is ("2 Steps short"; Steps on its Scale, never a percentage), the Target and where it is now ("Target: On track or better · now Off track"), and a small bar of the Scale with a short tick above the Target's Step and a ring around today's Step. A line under the list says how many Goals have no Target ("3 Goals have no target") and how many with a Target have met it; Goals marked Not applicable or with no check-in yet are left out and counted. On a phone the "Steps short" words move under the name. Add it from the widget panel under **Goals** (paid plans): **all my Ratings** or the ticked Ratings, as for the Goals overview; it shows only Ratings you can see, and is left out of templates, Starter Kits and (for **all my Ratings**) View Links and Snapshots, as the overview is.

### What changed

**Goals: what changed** (the label in the picker; the Metrics one is **What changed**) lists the Goals whose latest Step moved since the previous check-in on the same Scale: first the ones that went down, then those that went up. Each row has the Goal's name (press it to open the Rating's page), the move in words ("On track to At risk"), the word **down** or **up** next to an arrow, so it reads without colour, and the first sentence of the note left with the latest check-in, if you may see that note. A Goal that has just had its first Step is marked **new**, and one that answered Not applicable after a Step is marked **now not applicable**; neither counts as down or up. Below the list a line says how many Goals stayed the same (**4 unchanged**), as a number only. On a phone it is one column; long names and notes wrap.

Add it from the widget panel under **Goals** (paid plans, like the Goal tile): **all my Ratings** takes every Rating you can see, worked out again each time it is drawn, so a Rating you may not see leaves no trace in the list or the count. Or tick up to 24 Ratings and add **the ticked Ratings**. It is left out of a template or a Starter Kit like the Goals overview, and **all my Ratings** is not shown in a View Link or a Snapshot.

### Then and now

**Then and now** shows how your Goals moved this quarter. A slope chart has the start of the quarter on the left and now on the right, with the Steps of the Scale in words down the side. Each Goal is one line, in the colour of where it ended (good, middling or bad), with a dot at both ends. Under the chart a list says the same in words ("Delivery: At risk to On track"); press a row to open that Rating's page. On a phone the chart fits the width, and on the narrowest phones the Step words beside it are dropped because the list carries the meaning.

The start of the quarter is the latest check-in on or before the day the quarter began, in your Workspace's own quarters. A Goal that had none then starts from its first check-in after it, and the list says so. A Goal with only one check-in, with nothing new since the quarter began, or with Not applicable at either end is not drawn; it is listed in words with the reason.

One chart holds Ratings of one Scale only, because lines on one axis must mean the same thing. Ratings with other Steps, other words or the other direction (Polarity) are never drawn on it; add one Then and now for each Scale. Add it from the widget panel under **Goals** (paid plans, like the Goal tile): **all Ratings on** a Scale shows every Rating you can see with that Scale, worked out again each time it is drawn, so one you lose sight of is gone with no trace in the names; or tick up to 24 Ratings of one Scale and add **the ticked Ratings**. Then and now is left out when a Dashboard is saved as a template or a Starter Kit. One of **all Ratings** is not shown in a View Link or a Snapshot, because they carry only the Ratings they were made with.
### What changed (Metrics)

The **What changed** widget for Metrics lists the ones that moved furthest outside their own usual range in a time you choose, this week or this month (change it in the widget's menu): biggest first, each with an arrow and the word **up** or **down**, its value, a short phrase such as "highest in 14 months" and a small trend. Below, "n are steady" counts the others you can see. It never says why a number moved, and it shows only Metrics you may see. A move a Heads-up already told you about is not shown again. Add it from the widget panel under **What changed**: all my Metrics this week or this month, or ticked Metrics.

### Streak

The **Streak** widget shows, for each Metric you choose that has a Target, the last 12 finished periods as marks: a tick for on target, a dash for close, a cross for off target and an empty ring where there is no value or no Target. Above them it says how many periods in a row the Metric has been on target ("5 in a row on target"); below, the longest run and the year it ended in. A period without a value does not end a run and is not counted as a miss; a line says how many there are. Close means off target but still at 100 % of target once rounded, by the Metric's own Attainment method. On a phone the marks sit in two rows of six. Only finished periods with a final value count, and a Snapshot keeps the day it was taken.

### Variance table

The **Variance table** sets, for the Metrics you choose, the **Actual** of one finished period against its **Target**: the Target in effect for that period, how far apart they are (with a sign and a word such as "6.5 pts below target") and whether that is **better**, **worse** or **on target** by the Metric's Polarity, so a Churn that rises reads as worse. The Actual of the period before sits beside it. A Metric without a Target says "no target" and a period without a value says "no value"; neither is shown as 0. Where the Target is a range, the variance is the distance to its nearest bound and the row says so. In the widget's menu, choose **Period** (the latest finished one by default, or an earlier one) and **Columns**; both are kept in the widget, so a Deck or a Snapshot shows the same table. On a phone each row has two lines: the name with its variance, then "Actual of Target · last period". Tap a row to open the Metric. Only finished periods with a final value count, and a Snapshot keeps the day it was taken.

### Overdue board

The **Overdue board** lists the values that are late, due today or due in the next 7 days, in three groups, for your Metrics that have a Workflow (a Metric without one is not on it). Each row says how late it is in words ("3 days late", "due today", "due in 2 days") next to a sign, so it reads without colour, who owns the Metric and who is still asked, as far as you may see those people. If you own the Metric, or are an Admin or Owner, **Ask again** sends the Workflow's reminder to those who still owe the value; pressing it twice in a day does not ask twice. The days are counted by your Workspace's own day. The board is never in a View Link, and a Snapshot or deck keeps only a count. On a phone it is one column.

### A Goals heatmap

A **Goals heatmap** shows how many Ratings went over the last 8 periods. Every row is a Goal, every column a period, and each cell has the colour of that period's Step with the Step written in it (the number, or Y, M or N for Yes, Maybe and No), so colour is never the only sign. A dashed empty cell means nobody checked in; a grey "n/a" means Not applicable. Under each Goal's name its Scale is written in small words, and pressing the row opens that Rating's page.

One heatmap draws one rhythm, weekly or monthly, so Goals that check in at another rhythm are not shown and a line says how many. Add it from the widget panel under **Goals** (paid plans, like the Goal tile): **all my weekly Ratings**, **all my monthly Ratings**, or tick up to 24 Ratings and add **the ticked Ratings**. To change the rhythm later open the widget's menu and choose **Show Goals checked in**. All my Ratings is worked out again each time it is drawn, so a Rating you may not see leaves no trace. On a phone the names stay in view while the periods scroll sideways inside the widget, opening on the latest ones; the page itself never scrolls sideways. A Goals heatmap is left out of templates and Starter Kits, and one of **all my Ratings** is not shown in a View Link or a Snapshot.

### Filling a Widget Template's Slots

When a style or template that needs Metrics is added, a panel beside the page, named after it, asks for each Slot, such as "Metric", "Metric with a breakdown", "First metric" and "Second metric", or "Metrics, one or more". A team template also says which Metrics it was made with ("In the original: …"), as far as you can see them. Once every Slot is filled, a Preview shows the Widget with your Metrics, drawn as wide as the panel allows, also on a narrow screen. Press **Add** (built-in templates) or **Use template** (team templates), or **Cancel**; Escape and **Close** cancel too, and nothing is placed.

### Changing which Metrics a widget shows

While you edit a dashboard, open the widget's menu and choose **Metrics…** to switch Metrics on or off for that one widget. Its owner and Editors of the dashboard see the entry, on a widget that shows several Metrics, such as a scoreboard, or a pinned analysis such as a ranking.

- The list holds the widget's Metrics and the dashboard's [Metric set](#the-metric-set). To offer another Metric, add it to the set first.
- An analysis keeps its question's limits: a ranking needs at least three Metrics of one unit, none of them a total of the others.
- Metrics you may not see are not listed and stay on the widget. An analysis that holds one cannot be changed by you.
- A widget that shows a Tag has no list; change the Tag or fix the list first.
- When more people would then see a Metric, you are asked before it is saved.

### The Metric set

A dashboard can hold a **Metric set**: the Metrics it is about, such as your regions. Its owner and Editors open **Metric set** in the dashboard's More menu and add or remove Metrics there.

- A new widget on this dashboard that shows several Metrics starts with the set ticked. Untick what you do not want before you add it. A ranking made in Analyze does not start from the set yet.
- A widget keeps its own list. Changing the set changes no widget that is already there.
- **Add to every widget** puts one Metric of the set into every widget on the dashboard that takes many Metrics. It says first how many widgets will change. Widgets that already have it, or that need exactly one Metric per place, are left alone. A ranking does not take a Metric that is a total of the others in it, or one of a different unit.
- Offered numbers cannot be part of the set yet, and widgets that hold one are left alone.
- You only see the Metrics of the set that you may see. The others are left out, and stay in the set when you change it.
- A [Workspace Export](16-workspace-settings.md#workspace-export) carries the set, with the Metrics that are in the file.

### Numbers offered by another Workspace

In a widget that shows an offered number, its name is a link for members: it opens the number's [own read-only page](21-offered-metrics.md#its-page).

Where [Offers](21-offered-metrics.md) are on and your Workspace accepts them, the **Show** picker in the Add widget panel also lists the Metrics another Workspace of your Organisation offers to you, grouped under the Workspace that owns them. A widget can draw one or several of them, alone or beside your own Metrics, in every view that can show them. The widget says "Offered by" and the name of that Workspace. They are read live and never copied.

- When the Offer ends, the widget says "No longer available" to the members of your Workspace. In a widget of several Metrics, the ones still offered are drawn and the widget says how many "are not available", never which.
- A Guest, a View Link or an Access Key sees "Not available" and nothing else, unless the Offer was switched on for people beyond the members.
- A calculated Metric that uses offered numbers is an ordinary Metric of your Workspace, so a widget draws it like any other and does not say "Offered by". Its own page says which Workspaces it uses; see [Calculated from other Metrics](10-metrics.md#calculated-from-other-metrics). After the Offer ends it keeps drawing the values it has and says "Source withdrawn".
- Only some views can draw an offered Metric. If you pick one that cannot, the panel says so in words.

### Words in a widget's title

A Widget's **title** can use the same **Placeholders** as a Finding's words, such as "{metric}: {latest} ({change yoy})". The title then reads "Revenue: 120 € (up 20.0 %)" and stays right when the values move on. This works for every Widget, built-in Views and View Designs alike, on a dashboard, in a Snapshot (as of its day), on a View Link, when presenting and on a slide. You write a title with **Title…** in the Widget's menu (in edit mode), in **Write** of a Snapshot and through the API or an assistant; the list under **Words that fill themselves in** (also in the Finding editor) says what each Placeholder becomes. {metric 2} is the Widget's second Metric. A Placeholder of a Metric the viewer may not see is left empty, so a shared page never shows a name or value they could not see otherwise; a word in braces that is not a Placeholder stays as written. A View Design can use Placeholders in its own texts too (see the View Design guide).

## A widget's menu

Every **Widget** has a **⋯** button in its title bar. Right-clicking the Widget opens the same menu. A line under the dashboard's name reminds you of this until you have opened a Widget's menu once.

Next to **⋯**, every Widget has a **Maximise** button (four arrows): it opens the same Widget over the whole screen, drawn at that size, with the same numbers and nothing more; **Escape** or **Close** brings you back to the dashboard. It is also on Widgets seen through a View Link, and is left out of print and of Present mode.

If a Widget's Metric has open questions or tasks, its title bar shows a speech bubble with how many are open (point at it for the words). It is a button: click it, or reach it with the keyboard and press **Enter**, and the open questions and tasks about the Widget's Metrics open in a panel beside the dashboard, each with its Metric, period and who it waits for. Click one to open it and answer. You see only the ones you may read. A number or gauge Widget whose Metric has a Target Range also shows its status, **On target**, **Too low** or **Too high**, beside the title when the card is wide enough for it; in a narrower card the status stays under the value, so the title keeps its room.  The reminder is remembered in your browser and is not shown on an empty dashboard.

A bar chart coloured by status shows each period in green where the Metric met its Target Range and in red where it missed it, as gauges, progress bars and Ratings do. A Metric without a target keeps the first chart colour. The colours come from the Theme of the dashboard (its **Data colours** and **Highlight and status**) and, on Home, from your App Look (**Status** and **Charts**).

| Option | Who sees it | What it does |
| --- | --- | --- |
| **History** | Everyone | The Metric's history (see below). |
| **Ask a question…** | Everyone | Ask someone about a value, right here. |
| **Assign a task…** | Everyone | Give someone a task about a value. |
| **Change view** | The owner and Editors, in edit mode | Draws the Widget another way (see below). Not offered for Analyses. |
| **Comparisons** | The owner and Editors, in Grid (also outside edit mode), for Views | Which Comparisons the Widget shows (see below). |
| **Show by** | The owner and Editors, in edit mode, for Number + sparkline, Line chart, Bars per period, History table and Forecast | Shows the Metric by a longer period, such as quarters or years (see below). |
| **Edit words…** | The owner and Editors, in edit mode, for a Note widget | Turns the Widget into the form for its heading and words (see [Note widget](#note-widget)). |
| **Title…** | The owner and Editors, in edit mode | Opens the Widget's title in a panel beside it: the field shows the default title greyed, and under it the title as it will read, with the Placeholders filled in. Leave it empty to get the default back. **Save title** keeps it. Not for a Free layout or a Note widget. |
| **Edit Finding…** | The owner and Editors, in edit mode, for Findings | Opens the Finding editor (see [Findings](#findings)). |
| **Versions…** | Everyone | The Widget's own history of changes. |
| **Takeaway…** | Everyone, for a Widget that says something about its numbers (a forecast, drivers, a link between two Metrics) | Opens the Takeaway in a panel: the sentence first, then how it was worked out, any plain line of caution about the data, how it did on the past, the line that it is not a promise or not a cause, and **Show the numbers**. The Widget itself shows only the chart and its footer line; View Links, Present, Previews and a Snapshot's dashboard show no Takeaway. A Metric's page and a deck's slides keep the words under the chart. |
| **Add to…** | Everyone | Opens a submenu of the places a copy of the Widget can go: **Dashboard**, below. |
| **Save as…** | Everyone | Opens a submenu of the ways to keep the Widget: **Widget**, **Template…** and **View Design**, below. |

Under **Add to…**:

| Option | Who sees it | What it does |
| --- | --- | --- |
| **Dashboard** | When you may change another dashboard | Lists your other dashboards; choose one to place a copy on it. |
| **Deck…** | Everyone except Guests | Puts the Widget on a new slide at the end of a deck you own or may edit, or of a new deck named after the Widget: a panel beside the page lets you pick, and the deck opens (see [Changing a made deck](14-decks-and-themes.md#changing-a-made-deck)). You need to see every Metric of the Widget, and this Widget stays as it is. Also on a Finding of a story. |

On a Metric's page, **⋯** → **Add to dashboard** lists your dashboards the same way and ends with **New dashboard with this Metric**, which makes a dashboard named for the Metric, puts the Metric on it and opens it (not offered to Guests).

Under **Save as…**:

| Option | Who sees it | What it does |
| --- | --- | --- |
| **Widget** | Everyone except Guests | Saves a copy to your Pool. |
| **Template…** | The owner and Editors | Saves the Widget as a team Widget Template, in a panel beside the page. Not offered for a Free layout or a Note widget. |
| **View Design** | For a Widget drawn with a View Design (not Findings, Note widgets and Free layouts) | Downloads a View Design file and a Sample Data file to try it with, with this Widget's settings (how many periods, target band, forecast) as the design's defaults, named after the Widget. |
| **Download View Design file** | The same | Downloads the View Design the Widget is drawn with, as it is, and a Sample Data file to try it with. |

| Option | Who sees it | What it does |
| --- | --- | --- |
| **Open metric** | Everyone | Opens the Metric's page. With several Metrics, there is one **Open** entry per Metric, with its name. |
| **Quick look** | Everyone | Opens the Widget's Metric in a panel on the right: its latest value with its newest [Value Note](10-metrics.md#value-notes), target, trend and owner, with **Open the Metric** at the bottom. A Widget with one Metric also shows a small button for it beside its title. |
| **Remove from dashboard** | The owner and Editors, in edit mode | Takes the Widget off the dashboard, at once. **Versions** of the dashboard keep it. |

If a Widget draws a Metric you may not see, it shows "No access to this metric. Ask its owner to share it." instead.

### History

**History** opens beside the Widget: the Metric's name and how many periods are on record, a small chart of its values (with marks where questions were asked), under **Notes** the newest [Value Note](10-metrics.md#value-notes) of up to four recent periods that have one (each leads to the period's page), a table of its Comparisons, its **Questions and tasks** (an Approval reads as a plain question, without the chat words "Reply approve"; a row opens its Thread in place, [as on the Metric's page](10-metrics.md)), any **Superseded values** (with when they were replaced or removed), and every value with its period, how it came in and who sent it. A value that someone entered for the person who should have sent it says "entered by" and that name beneath theirs; a Guest is not told that.

### Asking a question or assigning a task

**Ask a question…** and **Assign a task…** open the same small form, with **Question** and **Task** to switch between them:

| Field | What it does |
| --- | --- |
| **About** | The period the question is about, with its value. Right-clicking a bar, point or row first picks that period, or that row of a Breakdown. |
| **Ask** / **Assign to** | Who you ask. It starts with whoever submits the Metric, else its owner. **Me** asks yourself (see [Asking yourself](15-actions.md#asking-yourself)). |
| The text | A draft question, such as "Why is cost so high in March?" when the value is off target. Change it as you like. |
| **Due** | For a task only: an optional due date. |
| **Who can read** | **Everyone**, or one Group only. |
| **Send via** | The person's own choice, or one Connection just for this time (not Teams yet). |

Press **Send question** or **Assign task**. A note says "Question put to …" or "Task put to …", with **Open thread**; it does not say whether the message went out, which the Outbox shows. What happens next is in [Actions](15-actions.md).

### Change view

**Change view** lists the ways this Widget can be drawn. A tick marks the current one. Pointing at a choice shows a Preview of this Widget drawn that way, with its own Metric.

- The **Views** (Number, Number + sparkline, Line chart, Bars per period, Gauge vs. target, History table).
- The **Findings**. Ranked bars, Part of the whole and 7 in 10 are offered only when the Metric has a **Breakdown**.
- The team's Widget Templates, each with "…". Choosing one asks for its Slots, starting with this Widget's Metrics, and then turns the Widget into that template. Its Preview uses Sample Data.
- For **Line chart** and **Bars per period**: **Show target band**, on by default, draws the Metric's **Target Range** behind the values. For **Line chart** only: **Show forecast** adds Ziffr's projection of the next few periods, with a band of how far it may be off. It is the same forecast the Metric page shows.

- For **Line chart** and **Bars per period**: **Show notes** marks the points that have a [Value Note](10-metrics.md#value-notes). **On hover** (the default) shows a small square that opens the note; **On the chart** adds short labels and numbers (numbers only on a narrow screen); **Off** shows none. View Links, Snapshots and decks carry no marks.

How many periods a View shows comes with its Widget Template: the last 12 periods for Number + sparkline, Line chart and Bars per period, and the last 6 values for History table. There is no setting to change it.

**What is usual?** draws a histogram of one Metric's values: how many periods fall in each range, with the latest value marked by a triangle and the words "latest", and the usual range as a bracket. It needs at least 8 periods of values in one unit and one period; with fewer it says so instead of drawing, and the card names what it needs. The number of bars follows the width of the card, and "Every range in words" lists them for a screen reader.

**Step by step** draws a funnel: 2 to 8 Metrics in the order you pick them, one bar under the other, each with its value for the latest period all of them have, its share of the first step and the drop from the step before ("-35 %, 120 lost"). The Metrics must use the same unit and period and each can be used once; the widget setup lists this, and the chart says why it draws nothing when something does not fit. A step larger than the one before is said to be so and gets no drop. A step you may not see is left out and marked "not available to you", with no name or value, and no drop is worked out to or from it.

**By start period** draws a Cohort Grid from one Metric's Breakdown whose rows are start periods, such as `2026-01`: each row is the people who started then, each column a period since the start (0 is the start period itself), each cell the value and, after the first, its part of the row's first value (not for a unit in %). A start with no row in a period stays blank, never 0, and a period that is still running is marked. It draws the latest 12 starts and 12 periods and says how many it left out. The widget setup lists what it needs: a Breakdown whose rows are start periods, at least 2 starts and 2 periods. If the Breakdown's labels are not periods, the chart names them and draws nothing. Ziffr does not build these rows from customers or events: they come from a Breakdown a person, a Metric File or a Connection wrote. On a phone the grid scrolls sideways inside its own card with the start period fixed at the left.

Each of these Views, and the Analyses (Forecast, Correlation, Correlation matrix, Drivers, Scoreboard, Progress against target), is a **View Design**: a file that says what the View draws, which Ziffr draws with one renderer of its own. They look as they always did, except that Drivers, Correlation and the Correlation matrix now say what they compared ("Compared by change, growth removed" where both Metrics grow, otherwise "Compared by value") and have a **Takeaway** (a sentence, a strength word, a plain line when the data makes the reading rough, and one footer) with **Show the numbers**, which gives r and the periods and switches to comparing the values as they are. The Drivers template now asks for two Slots when you place it: the Metric, and the Metrics to compare it with. A Forecast says in plain words how it was worked out ("Worked out with a plain trend, over 24 months" or "with the trend and the yearly pattern"); the technical names are under **Show the numbers**. A View Design of the Workspace can also draw an Analysis Recipe: its results show as lines, bars, a line across the chart or numbers in its words, and in the tooltip (see [Analysis Recipes](13-analyze.md#analysis-recipes)); a recipe in either of its formats draws its series and single values, and its tables and Takeaways are not drawn yet. A design can also draw a **polar plot** (a Metric's periods around a circle, the distance from the centre being the value, 0 at the centre: for a pattern that repeats, such as the months of a year; 3 to 12 periods, it starts at the first period with a value, a missing period is left as a gap, a period still running is written but not placed, and a value below 0 is refused in words) or a **radar** (3 to 12 Metrics as spokes in the order of the design's Slots, the period before as a dashed shape if the design asks for it). On a radar each spoke has its own scale, from the Metric's lowest value of the periods shown, on a small inner ring, to its highest at the rim (further out means a higher value, not a better one), as the Metrics are not counted in the same unit: it shows where each value sits in its own range, and says so under the chart. Both are drawn the same on a dashboard, in a Snapshot, on a View Link and in a deck, and their text alternative gives every value in order. The **Stacked bars over time** View draws a Metric's **Breakdown** across its periods (12 by default): one bar per period, stacked from that period's rows. The largest rows of the newest period (up to 5) keep their place and colour in every bar, every other row is one grey **Other** segment, and a legend names each row with its newest value. A bar's height is the sum of its rows, and the View says when that differs from the Metric's value; a period without a Breakdown is left out and counted, and a Breakdown with a negative row is not drawn, with a sentence that says why. It is offered only for a Metric that has a Breakdown. **Pareto** draws the rows of a Metric's latest Breakdown as bars from largest to smallest, ten at most and the rest in one muted "Other" bar, with a line of the running share of the total and a reference at 80 %; its caption says how many rows make up 80 % ("3 of 12 rows make up 80 %"). It needs a Metric with a Breakdown and says "Pareto needs positive rows" when a row is below 0. A **Slope chart** (an Analysis) puts two moments side by side on two vertical axes, one line per row, so you see who rose and who fell. It compares the rows of one Metric's Breakdown in the latest period with the period before or the same period a year earlier, or two to twelve Metrics counted in one unit, each against its own previous period; choose which under **Compare** in the widget's menu. A row in only one of the two moments is marked new or gone. Both sides share one scale, which does not start at 0, and the chart says so. Every line has the same colour: the largest rise and the largest fall are drawn stronger and say so in their labels, and each end is labelled with its value and, on the right, the change. **Against target** is titled "<Metric name> vs target" unless you give the widget a title of your own, and follows the Metric's Aggregation ("How periods add up"). A Metric that adds up (sum, by day, week, month or quarter) is drawn as the total since the start of the year, restarting each year, with a dashed line for the target and a lighter one for last year; the end of the lines says how the year stands in words ("ahead of target by 1,200 €", "92 % of target, 800 € behind"). The target is the running total of the Metric's Target Series; without one, of its target when it has a single bound (each period). A period without a value is named under the chart and left a gap, not counted as 0; a period still running is drawn but the comparison is made at the one before. Every other Metric shows its latest value large, with its target and how far it is from it ("17 % below target", "within target"; a percentage in points), and both over time: each period has its own Target Series value, or the Metric's target, a range being two lines. With no target it says "No target set". For a Metric that adds up and has no **Projections** for the rest of the year, a dotted line **At this rate** runs from the last finished period to the end of the year, with a pale band for its 80 % range and one sentence under the chart ("At this rate: about 93 k (85 k to 101 k, from past months)", and how that stands against the year's target). It comes from the same forecast as the Heads-up about a Target out of reach, uses finished values only, is drawn but never saved and is never a Projection, and it stays hidden until six finished periods exist, saying so in a line under the chart. Its colour does not mean on or off target; the words do. **Projections** (set under Targets on the Metric's page) for periods after the last value are drawn as a dashed line named **Expected**, and the target line is then dotted; they never count as values. For a Metric that adds up, "Expected to end 4 % below target" is said only when every value so far, every remaining Projection and every target of the year is there; otherwise, as for any other Metric, one period's Projection is compared with that period's target ("Expected in Nov 26: 5 % below target"). The **Against the Target** View (a bullet chart, offered beside **Progress against target**, which stays the usual choice) draws one row per Metric, up to 12: the latest value as a bar from 0, the Target Range as a dashed band (a short line when it has one limit), and the end of the Metric's forecast as a diamond with its value in words. A bar is green inside the Target Range and red outside it, and each row says so in words as well, so colour is never the only cue; a Metric with no Target Range says "No Target Range", one with no value "No value yet", and one with fewer than 4 values "No forecast: needs at least 4 values". It is not offered to other Workspaces as an Offered Metric view. A design can also draw a **bump chart**, the built-in View **Bump chart** (offered for a Metric that has a Breakdown): one line per row of the Breakdown across its periods, the height of a line being the row's **rank** in each period (1 at the top is the highest value, not the best), with a dot per period and the row's name, latest rank and latest value at the right end of its line. At most 8 rows are drawn, the ones with the best average rank, and the caption says how many were left out; rows with the same value share the better rank; a row a period does not have has no dot and a gap in its line (never a last place), and a period without a Breakdown is left out and counted. The row that gained the most places from the first period to the last is coloured and says so in words ("up 3 places"); the others are muted. A **Heatmap** shows one Metric by day, week or month as a grid of squares shaded by value, to show patterns a line hides: for a daily Metric the weeks are columns and the weekdays rows, for a weekly one the years are rows and the weeks of the year columns, for a monthly one the years are rows and the months columns. Darker is a higher value, also where lower is better: it never means on or off target. An empty outline is a period with no value (never a 0), the legend under the grid gives the lowest and highest value in the Metric's own format, and hovering a square gives its period and value. A Metric by quarter or year cannot be drawn and the Heatmap says so; the Gallery shows sample data for one. Under **Weeks (by day) or years** you choose how far back it goes. **Is it unusual?** (a **Control chart**) draws one Metric as a line with its usual range as a band and the median dashed. Each value outside the range gets a ring and a triangle (up above the range, down below it) and its period and value in words, never colour alone; where Ziffr finds a change point, the stretch since then is shaded. With more than three such values they are listed under the chart. It needs at least 8 periods of values that are not all the same and few periods without a value, and the widget's setup and its note under the chart say so; with fewer values it draws nothing and says how many it has of how many it needs. It marks nothing else: there are no run rules. A design can also draw the rows of a Metric's **Breakdown** as a tree (the `tree` mark with `show: breakdown`): the Metric's value for the period of its newest Breakdown as the first box, and under it the rows, each row under the row it is a part of (see **Breakdown** in the Metrics chapter). A row's number is its own, as it was given; where its parts add up to another number, the box has a small mark in its corner, the text under the drawing gives both numbers, and no box stands for the difference. A negative row is hatched and counted by its size, and past 24 boxes the smallest rows of a row are grouped as **Other rows**, which the text version still names one by one. It shows only the Breakdown of a Metric you may see, all of its rows. A design can also draw a **Formula Tree** of a Metric that is calculated from other Metrics (a Derived Metric): its value for the newest period as the first box, and under it the parts of its formula, each box an exact number. The parts of a sum share the width of the box above them by their size (a part that is taken away, such as a cost in revenue minus cost, is hatched, carries a minus sign and counts by its size); the factors of a product or a ratio, such as visits times conversion times price, are laid side by side, equal and marked "not to scale", since a product is not the sum of its factors. A part with no value is a dashed gap, never a 0, and a period still running is marked. It is drawn only from Metrics you may see: if one of the parts is not shared with you, or the tree is on a View Link or a Snapshot that does not carry all of them (they carry only the Metrics on the dashboard's or deck's widgets), it says that the parts are not shared and shows none of them, and no "other parts" box either, as that box would give away the Metric you may not see. A Correlation that is not **Quite sure** also says, under its sentence, what the check can see with your history and what would help, as on [Analyze](13-analyze.md).

### A value's details

Point at a point or bar of a line, bars or forecast chart (tap it on a touch screen), or at the trend line under a number once its Widget has room, to see that value's details beside it: the period, the value, whether it is on target ("On target", "Too high"), whether it waits for Approval, is a total "so far" or is locked, its Source, who submitted it and how many open Threads there are about it. With the keyboard, move to the chart with Tab, step between points with the arrow keys, and close the details with Escape. You see a submitter's name only where you may see that person (a Guest sees only their own), and only the Threads you may read. View Links and Snapshots show the period, value, target and Approval only.

When a Widget has room and shows a number alone (no trend line yet), the number sits in the middle of the Widget.

### Comparisons

Views show a strip of **Comparisons** under the value. **Comparisons** in the Widget's menu lets you choose which. The owner and Editors find it in the Grid, while looking at the dashboard as well as in edit mode; it is not in the **Read** view or on a Widget opened large. What you choose is saved at once for everyone who opens the dashboard and recorded as a Version. In a demo that visitors may not change, it is offered only in edit mode, where the change is refused. You can choose:

- **Target**, listed first where the Metric has a target: the **Attainment** at the start of the strip (see below). It is ticked unless you untick it, and it does not depend on the other ticks: with every period unticked, the strip shows the target alone. With nothing ticked, the Widget has no strip.
- **vs previous period**, and **DoD**, **WoW**, **MoM**, **QoQ**, **HoH** and **YoY**, as far as they make sense for the Metric's period (a monthly Metric has no DoD or WoW). Quarters and half-years start from the Workspace's fiscal year. A tick marks each one shown. By default a Widget shows **vs previous period** and **YoY**.
- **Full periods instead of to date**: for spans longer than the Metric's period, Ziffr normally compares the span so far with the same stretch before (month to date against the same days last month). Tick this to compare whole periods instead.

When the Metric has a target and **Target** is ticked, the strip starts with its **Attainment**, such as "92 % of target" (where lower is better, the distance to the limit, such as "64 % below target", see [Metrics](10-metrics.md#comparisons)). Where there is no percentage, or it would be below 0 % (a margin of −6.5 % against a target of 13 %, by distance), the strip shows the gap instead, such as "6.5 pts below target" or "8,000 € below target". Point at it to see the target and the method it is computed with, by ratio or by distance (see [Metrics](10-metrics.md#comparisons)). The table in **History** shows the same number. A Snapshot keeps the method it was taken with.

### Show by

A Widget shows a Metric in its own period: a monthly Metric as months. **Show by** shows it by a longer **Display Period** instead: week, month, quarter, half-year or year, as far as it is longer than the Metric's own. A monthly Metric can be shown by quarter, half-year or year; a daily one also by week or month. A tick marks the current choice; **(its own)** goes back to the Metric's period.

- **How values combine.** Each quarter's (or year's) value is the Metric's values in it, combined by its **Aggregation**: added up, averaged or the last one. A Derived Metric is computed from its inputs' quarters: revenue minus cost per quarter, not the sum of its monthly results. If one of its inputs is set to Aggregation none, it has no quarters either: the Widget shows it by its own period and says why. The Comparisons strip combines the same way, so a quarter has the same value in the chart, the table and the strip.
- **Formulas that read a target.** A Derived Metric with `target( )` takes each period's, quarter's or year's target by [the rules for reading a target](10-metrics.md#reading-a-target), so a span may stay empty where its Metric's target is not one number. A Widget of such a Metric with no value at all says which Metric needs a target. A View Link or a Snapshot that does not carry the Metric whose target is read shows the Derived Metric by its own period only.
- **Gaps.** A quarter is shown once at least half of its months have values. A past quarter that lacks some of them is marked with how many it holds ("Q2 2026, only 2 of 3 months"). It is hatched in bars, an open dashed point in a line, and the History table gives the count. Its sum would otherwise read as a drop. A week belongs to the month it starts in.
- **To date.** The quarter you are in is not over yet. It is marked **to date**, with how many of its periods it holds ("Q4 26, 2 of 3 months"): hatched in bars, dotted in a line, "to date" in the History table. Its value counts only the months so far.
- **Condensed.** Once a Retention has condensed old periods, a chart or table shows each condensed span as one point, named for what it was made from ("October 2023, condensed from 31 days", or "condensed from 20 of 31 days" when some had no value), with the note under the widget: "Before November 2023 shown by month, condensed from daily values." Shown by that period or a longer one, the numbers are the same as before; shown by a shorter one, the condensed points stay as they are and no days are invented.
- **How many.** The Widget shows as many Display Periods as it showed periods before, such as the last 12 quarters.
- **Targets.** Where every month of a quarter has a value in the Metric's **Target Series**, the quarter's target is those values combined the same way, drawn as a thin grey line. Otherwise the Metric's target range applies if its values are averaged or a last value; a summed Metric has no target by quarter, as a monthly range says nothing exact about three months. A line under the chart says which applies.
- **Forecast.** A forecast is computed on the quarters, a few of them ahead, from the last complete one. Under it, a forecast widget says where the Metric is expected to be, which Method worked it out (a plain trend, or the trend with the yearly pattern), how that Method did on the periods already known, and, when the Metric has a Target and **Show target band** is on, how likely the Target is to be reached. It is worked out in the Metric's own period from its latest 120 periods, so a widget shown by a longer period (**Show by**) draws the forecast but leaves these words out. Where the values are too fine or too wide to work out exactly, the widget says "No forecast: the values are too fine or too wide to work out exactly." A dashboard's correlation widgets (a link between two Metrics, Drivers, the matrix) share one allowance of exact work, in the order they are drawn; a widget is charged once, however often the Dashboard is drawn again, and keeps its answer; the widgets after it is spent say "Too much analysis on this Dashboard to work out at once: open the widget on its own." The same forecast chart, with its range and Target Range, is drawn above the answer on Analyze, and **Save as widget** there keeps the widget as it is here (see [the chart above the words](13-analyze.md#the-results)).
- **Pinned analysis.** A result saved with **Save as widget** on Analyze (any Method, over your own Metrics, Metrics offered by another Workspace or both) keeps only its question and its Metrics and works the answer out again each time the dashboard is drawn. At most 12 offered Metrics fit one widget and 60 one dashboard. If an Offer ends, a member sees the widget without that Metric and "n of m inputs used" (never naming the one that went), or "Not available" when it cannot be answered without it. Its title is always the general question, such as "What moves B?", whenever it uses an offered Metric, whatever you type. Guests, View Links and keys get nothing of a pinned analysis over offered Metrics (a Guest's frame reads "Not available"), and a Snapshot of one opens for members only. In a deck or a PDF or PowerPoint file made from it, the slide says "Offered numbers, may be withdrawn" (see [Offered Metrics](21-offered-metrics.md)). "Where does each stand?" is kept the same way, with its peers and optional day; it is worked out for whoever has the dashboard open, so a View Link, deck or Snapshot shows "Not available" in its place.
- **Rates.** A Metric whose Aggregation is **Does not combine**, such as a rate, cannot be shown by a longer period. **Show by** then greys out the longer periods and says why. If its values can in fact be added up, averaged or taken last, change the Aggregation under **Edit details…** on the Metric's page.

Quarters, half-years and years start from the Workspace's fiscal year. **Change view** to another of these views keeps the setting.

The Widget looks the same wherever it goes: on a deck's slides, through a View Link, in a Snapshot and in the PowerPoint export. A Snapshot keeps what the Widget showed when its period ended: in a Snapshot of October, the fourth quarter stays "to date, 1 of 3 months", however long after you open it. A frozen View Link counts to date from the day it was made. Through a View Link or in a Snapshot, a Derived Metric whose inputs are not on the dashboard is shown by its own period, with a note, since its quarters are computed from those inputs.

### Metrics by Tag

A Widget that takes a list of Metrics, such as the Correlation matrix, can show **all Metrics tagged** with one Tag instead of a list you pick. In edit mode open its menu, then **Metrics by Tag**, and choose **All Metrics tagged …**; the Tags offered are the ones you see on Metrics you may see. A Metric tagged later appears by itself, and a Tag that is renamed is followed. When two Tags are merged the Widget follows the one that is left. Below the Widget a line says "Metrics tagged …" and, when you see more Metrics than it draws (at most 50, by name), links "and N more" to the Metrics list filtered by that Tag.

**Everyone sees only the tagged Metrics they may see themselves.** The dashboard's Share does not open a Metric through a Tag: if you tag a private Metric, the people the dashboard is shared with still do not see it, and two people may see different Metrics in the same Widget. Nobody is told how many they cannot see. Without any, the Widget says "No Metric tagged … that you can see." If the Tag was removed, the owner and Editors are told so, and the Widget keeps its place until its Tag is changed.

**Keep today's Metrics, stop following the Tag** in the same menu turns the Widget back into a fixed list of the Metrics shown now, and asks first in a window of Ziffr's own (**Stop following the Tag** goes ahead), because those Metrics are then shown to everyone the dashboard is shared with (**Fix the list** in the View links window says the same). Adding such a Widget to a deck, taking a Snapshot and starting a deck from the dashboard record the Metrics you see at that moment, and do not follow the Tag afterwards. Copying the Widget to another dashboard keeps the Tag.

### Saving a widget

**Save as…** → **Widget** asks for a name ("Save to your widgets as:") and keeps a copy in **My widgets**. From there you can add it to any dashboard with [Add widget](#adding-a-widget), or drag it onto a slide from a deck's Pool. Each placement is an independent copy.

**Save as…** → **Template…** saves the Widget as a team Widget Template that everyone in the Workspace can use with their own Metrics. Only you can change it later. The panel asks:

| Field | What it does |
| --- | --- |
| **Save as** | Shown when you have saved templates before: **A new template**, or **Replace "…" (keeps its versions)**. |
| **Name** | Required. |
| **What it is for** | One line, shown when someone uses it. |
| **Slots** | Each Metric becomes a Slot, filled in when the template is used. Give each a name; the line says whether it takes one Metric or one or more, and which Metric it holds now. The Metric's name in the text becomes the Placeholder {metric}. |
| **Notes tied to one period or row** | A callout or Annotation fixed to "March" or "France" would not fit another Metric. For each, choose a rule it follows instead (**Latest period**, **Highest value**, **Lowest value**, **Biggest change**, **First period shown**; for rows **Largest row**, **Smallest row**), or **Leave out**. |

Press **Save template**. You find it under **The team's templates** in **Add widget**, under **Templates** in a deck's Pool, and in **Change view**. Widget Templates from a Starter Kit are listed beside them, under the Starter Kit's name.

A deck Ziffr made has a panel like it for saving it as a Deck Template, where the typed words are headlines, and numbers and names in the other words (see [Saving a made deck](14-decks-and-themes.md#saving-a-made-deck-as-a-deck-template)).

## Findings

A **Finding** is a Widget set as an editorial graphic: a headline that states what happened, a short line under it, the chart, and a source line. Findings read like the sections of an article in a dashboard's Read view, and work well on slides. You add one from the **Findings** group in [Add widget](#adding-a-widget):

| Finding | What it draws |
| --- | --- |
| **Finding: ranked bars** | One period's Breakdown, largest first, with one row highlighted. |
| **Finding: part of the whole** | How one period's Breakdown divides the total. |
| **Finding: 7 in 10** | The largest share as ten figures. |
| **Finding: annotated line** | The trend with callouts at the moments that matter. |
| **Finding: composed** | A frame around one or more Panels. |

What each Finding needs:

- **Ranked bars, Part of the whole and 7 in 10** need a Metric with a Breakdown. They are offered only for such a Metric; if the Breakdown goes away, the Finding says how to send one in: paste rows on the Metric's web form, or send label and value lines.
- **Annotated line** takes any one Metric.
- **Composed** has a Metric for each Panel, chosen in the editor; a Panel without a Metric, or whose data does not fit its chart, says so in words.

### The Finding editor

**Edit Finding…** opens the editor beside the Widget. Every field you leave empty falls back to a suggestion drawn from the data, shown greyed in the field. **Apply** saves your changes.

| Field | Shown for | What it does |
| --- | --- | --- |
| **Kicker** | Composed | A short line above the headline, such as the topic and the period. |
| **Headline** | All | States the finding. Words in braces fill themselves in (see below). |
| **Subline** | All | A short line under the headline. |
| **Panels** | Composed | The charts inside the frame (see below). |
| **Breakdown of** | Ranked bars, Part of the whole, 7 in 10 | Which period's Breakdown is drawn. **Latest** is the default and moves on with new values. |
| **Highlight** | Ranked bars, Part of the whole, 7 in 10 | Which row stands out. **Largest** is the default. |
| **Callouts** | Annotated line | A short note at a moment that matters. **Add callout**, then choose where: one that **Follows the data** (Latest period, Highest value, Lowest value, Biggest change, First period shown) or **One period**. The **×** removes one. |
| **Footnotes** | Composed | Small print at the bottom. |
| **Source line** | All | Where the values come from. The suggestion names the Metric and how its values came in. |

**Words that fill themselves in** lists the **Placeholders** you can write in braces:

| Placeholder | Becomes |
| --- | --- |
| {metric} | The Metric's name |
| {metrics} | All the Finding's Metrics, as a list |
| {period} | The latest period |
| {latest} | The latest value |
| {change yoy} | The change on the year before, in % |
| {change prev} | The change on the period before, in % |
| {top row} | The largest row of the latest Breakdown |
| {target} | The target for the latest period |
| {calculation note} | How the Metric is calculated, its **Calculation Note**. It is filled each time the words are drawn, in a widget's or Finding's words, and never written into a deck. Where none is written a widget keeps the braces; a View Link or a Snapshot shows nothing in its place |

Add a number for another Metric of the Finding, such as {metric 2}. A headline such as "{metric} rose {change yoy} on last year" stays right when the values move on, and when someone uses the Finding as a template with another Metric.

### Panels

A **Panel** is one chart inside a composed Finding. **Add panel** adds one (period bars of the change against the previous year, over 6 periods, for the same Metrics as the panel before). The bin button removes one. For each Panel:

| Option | What it does |
| --- | --- |
| Panel type | **Period bars**, **Bridge**, **Annotated line**, **Ranked bars (breakdown)**, **Part of the whole (breakdown)** or **7 in 10 (breakdown)**. |
| **Choose metrics** | Tick the Metrics it draws. Several Metrics are drawn side by side as small multiples, one small chart each. When period bars are too narrow for every label, as on a phone, the highlighted bars keep their values and the others only where there is room; the periods underneath are named every second or third bar, always the last. |
| **Measure** | For period bars and annotated lines: the **Measure** drawn: **Value**, **Change vs previous period, %**, **Change vs previous year, %** or **Attainment of target, %** (by the Metric's method, as in the strip). |
| Periods | For period bars and annotated lines: how many periods to show, from 2 to 36. |
| **Highlight the last period** / **Highlight projections** | For period bars: which bars stand out. |
| **Include projections** | For period bars: also draws **Projections** after the last actual period. |

When a row of period bars shows projections, one line under the whole row says that the highlighted bars after the last actual are projections, so every chart in the row keeps the same height. Switching between **Grid** and **Read** and back keeps the grid at the width of the page.
| **One scale for all metrics** | For period bars with several Metrics: draws all small multiples on the same scale, so their heights compare. |
| Reference line | For period bars and Bridges: **No reference line**, **Target**, **Average** or **A fixed value** (then type the value). |

A **Bridge** walks from a start value through signed steps to an end value. It has two kinds:

- **Rows of one breakdown**: from the first row to the total. Choose the period, or **Latest breakdown**.
- **Change between two periods**: how each row changed between two Breakdowns. Choose the later period and, under **From**, the earlier one (**From the breakdown before** by default).

### Annotations

Period bars, Bridges, ranked bars and annotated lines can carry **Annotations**. **Add annotation**, then choose:

- **Kind**: **Callout** (text with an optional **Arrow**), **Ring** (a highlight around it, no text) or **Note** (quiet text).
- **Attached to**: what it is about. Under **Follows the data**: the highest, the lowest, the last, the first, or the largest step (Bridges only). Or one period, or one row of a Breakdown.
- The text, for a callout or note, such as "Booking error, corrected".

An Annotation stays with what it is about, not with a place in the chart. "The highest" moves when a new record comes in, and an Annotation on a row disappears when that row is gone.

## Note widget

A **Note widget** holds your own words, to say what is behind the numbers beside it: why a month dipped, what changes next, what to look at first. It draws no Metric and takes no number by itself. It is not the note on a value of a Metric: its words belong to the dashboard.

1. Open [**Add widget**](#adding-a-widget) and add **Note widget** under **Your words**: drag it to its place, press **+**, or tap it on a phone.
2. Press **Write something** on the new Widget. To change the words later, switch to **Edit** and press the pencil on the Widget, or choose **Edit words…** in its menu.
3. Write a **Heading** if you want one (up to 120 characters) and **Your words** (up to 2,000 characters and 100 lines). A line that starts with `-` is a point of a list, one that starts with `1.` of a numbered list; a blank line starts a new paragraph.
4. Tick **Highlight** to draw it as a callout, washed with the Theme's accent colour.
5. Press **Save**, or **Cancel**. On a keyboard, Ctrl or ⌘ with Enter saves and Escape cancels.

Only the dashboard's owner and its Editors write it; everyone who sees the dashboard reads it, in Grid and Read, when presenting, in a Snapshot, on a View Link and on a deck's slide you add it to. The words are shown exactly as written, as plain text: nothing in them becomes a link or formatting, and Placeholders such as {latest} are not filled in. Where the words are longer than the Widget, it scrolls; in the Read view and in a phone's one column it is as tall as its words need.

A Snapshot keeps the note as it was; its owner and Editors can correct the words under **Write**, like any words of a Snapshot. A Note widget is moved, resized, copied (**Add to…**), saved to **My widgets** and restored from **Versions** like any other. Templates keep no notes: saving a dashboard as a Dashboard Template, or a slide with a note as a layout, leaves the note out and says so, so no Starter Kit carries one either. The Workspace Export does not carry Note widgets and lists the dashboards that lose them. A program or assistant reads a note with the dashboard and neither adds nor changes one.

## Free layout

Ziffr no longer draws free layouts: the Widget that held other Widgets, text, arrows and shapes on one artboard. Those already on a dashboard are kept as they are stored. In their place stands "Ziffr no longer draws free layouts. This one is kept as it is."; they can still be moved and removed, and nobody can add, copy or change one. For words beside your numbers, use a [Note widget](#note-widget).

## Grid and Read

A dashboard reads two ways, and a third where the server offers it. Switch with **Grid** and **Read** in the ⋯ menu. On a phone the dashboard is always one column in reading order, so the ⋯ sheet does not list **Grid** and **Read**; where the Front page is offered it lists **Dashboard** and **Front page** instead. An address ending in `?view=read` still opens.

- **Grid** shows the Widgets as arranged, side by side. This is where you edit.
- **Read** shows the name, the introduction, and then every Widget one below the other at full width, in reading order (top to bottom, left to right). It suits a phone, or a dashboard written to explain what happened, where Findings read like the sections of an article. Nothing can be changed in Read; switch to Grid and press **Edit**.
- **Front page** reads the dashboard like the front page of a newspaper: a lead and stories, **In brief**, **Also on this dashboard**, a table of the figures and what is still to come. It is one Dashboard Design, drawn from your values by fixed rules, and every sentence follows from the values: it states no cause and no opinion. Each viewer picks it for themselves, and nothing can be changed in it. It is listed in the ⋯ menu only where the server has it switched on; elsewhere the menu shows **Grid** and **Read** alone.

## Presenting

**Present** shows the dashboard in its Theme on the whole screen, without panels or menus.

Printing a dashboard's page from the browser offers the PDF under the dashboard's name.

| Option | What it does |
| --- | --- |
| **Overview** | The whole dashboard as arranged, fitted to the screen. When it has so few rows that its Widgets would be stretched far taller than wide on a big screen, the Widgets keep a sensible shape instead and more of them sit in each row. On a narrow screen it stacks in reading order. Click or tap a Widget to show it alone. |
| **One at a time** | One Widget at a time, as large as the screen allows, with **Previous**, **Next** and a count such as "3 / 8". |
| **Full screen** / **Leave full screen** | Uses the whole screen, without the browser around it. |
| **Close** | Goes back to the dashboard. |

On a phone, **Overview**, **One at a time**, **Full screen** and **Close** show as icons, each large enough to tap with a thumb.

A Widget grows with the space it has: when it is large on a dashboard, and when presenting, its value, the gauge, the table rows, the chart axes and the line under it get larger, so a Widget shown on a big screen reads from across the room. Its parts share the room: the small trend line under a number grows into the free height and, from about Overview size on, names its first and last period, marks the latest value with a dot, labels its highest and lowest value and shows the target as a faint band or dashed line (a target far from the values is named at the edge instead), a table spreads its rows, and what does not grow sits in the middle rather than in a corner. Widgets of the usual size and phones show it at its normal size.

Outside Edit mode you can also click or tap a Widget on the dashboard itself, outside its ⋯ menu, links, controls and the points of a chart (which show their value), to open it large, as **One at a time** does. Press **Enter** on a Widget you have reached with the keyboard to do the same. The Widget's **⋯** menu works in the large view too, on a phone as on a wide screen: its menu and the panels and dialogs it opens show in front of the large Widget. **Back**, **Close** and **Escape** return to the dashboard where you were. Scrolling on a touch screen opens nothing. In Edit mode a click selects or drags the Widget as before.

To step through Widgets, use the arrow keys, the space bar, Page Up and Page Down, or swipe. **Home** and **End** jump to the first and last. **Escape** closes presenting (or first leaves full screen).

## Saving a dashboard as a Dashboard Template

**Save as template** in the dashboard's **⋯** menu makes a team Dashboard Template, so the next dashboard can start from this one. You can do this when you may change the dashboard and see every Metric on it; otherwise the panel says so. It opens beside the dashboard.

| Field | What it does |
| --- | --- |
| **Name** | Required; starts with the dashboard's name. |
| **What it is for** | One line, such as "The monthly numbers for one region". |
| **Places to fill** | One Slot for each Metric, however many Widgets show it; a Widget of all Metrics tagged X becomes one "one or more" Slot called "Tagged Metrics" (rename it if you like, but everyone in the Workspace reads the name), since a template names no Tag. "Now:" says which Metric it holds. Give each a name, such as "Revenue metric"; an empty one is called "Metric 1", "Metric 2" and so on. The whole Workspace reads these names, also people who cannot see the Metrics, so the fields start empty. |

A Widget whose Tag you cannot see is left out as well. Note widgets, Goal tiles, Goals overviews, Below target widgets, What changed widgets, Streak widgets, Check-in statuses, Then and now charts, Goals heatmaps and Free layouts are left out, and the window lists them. Press **Save template**. Anyone in the Workspace can then pick it under **A template** in the New dashboard window.

## Sharing

Only a dashboard's owner shares it. **Share** opens a panel on the right, over the page, listing the people in the Workspace (not Contacts, who have no login) and every **Group** with its members. For each, choose:

The Share panel has four sections. **Who has access** lists everyone who sees it and where each one's access comes from (owns it, submits it, shared directly, through a Group, on a dashboard or deck); a person can have it in several ways. **Share with a person** lists the people already in the Workspace, each with one menu: **No access**, **Viewer** or **Editor**, with a line saying what each lets them do. **Share with a Group** does the same for each Group, and says that **Everyone in the workspace** is every Member, now and later, and never a Guest. **Good to know** says that being a Member gives nothing by itself, that removing a Share leaves the other ways, and how to show something to someone without an account. When you take a Share away and the person still sees it another way, the panel says so. To share with someone who is not in the Workspace yet, Owners and Admins use **Invite and share** at the end of **Share with a person**: address, **Member** or **Guest** (a Guest only gets a view) and the level; the Share takes effect when they accept, and until then they show under **Invited, not joined yet** in **Who has access**, with **Take back**. Others are told to ask an Owner or Admin. All the ways are in [Who sees a Metric: all the ways](10-metrics.md#who-sees-a-metric-all-the-ways).

- **No access**.
- **Viewer**: can look, inspect history and ask questions, but not change the dashboard.
- **Editor**: can also arrange Widgets, edit Findings, change the name, introduction and Theme, and take Snapshots. Sharing, View Links, automatic Snapshots and deleting a Snapshot stay with the owner.

The choice takes effect at once. A Group share also reaches whoever joins the Group later.

**Sharing a dashboard also lets people see every Metric on it.** A Metric on a shared dashboard is seen through it: see [Who sees a Metric](10-metrics.md#who-sees-a-metric-all-the-ways). When that would show someone a Metric they could not see before, the line under their name says so in colour: "They will also see Cost, Margin and 2 more". Check this before you share. A [Total](10-metrics.md#adding-up-metrics-a-total) is held more tightly: sharing it, also through a dashboard, shows its sums only to people who may see every Metric it adds up, unless its owner opened it. For anyone else its widget says "Not shown: you do not see every Metric it adds up." While a period waits for a value, a widget draws the latest period that is complete, and says "Not all in yet." where none is.

At the bottom of the panel, **Who can see this** and, for the owner, **View links for outsiders** open those panels on top of it; **Back** returns to Share.

### Who can see this

**Who can see this** (in the **⋯** menu, for everyone who can open the dashboard) opens a panel on the right that lists every person in the Workspace and why they have access: "owner", "shared as Viewer", "Editor through Management", or "No access". A Guest sees only what is shared with them, so people outside it show as "Someone", there and wherever the dashboard names people.

The owner of a dashboard sees every Metric on it, also one an Editor added. So when an Editor adds a Metric that someone would newly see (the owner, or anyone the dashboard is shared with, a Guest too), Ziffr first asks: "3 people will also see this Metric: Ben, Sara, including Ana. Add it?" The names are only those the Editor may see; **Add** adds it and **Cancel** adds nothing. Nothing is asked when nobody would newly see it. The same question appears when a widget is changed to draw another Metric, and a Version or a template that would show a Metric to someone new is not applied until it is added by hand.

When someone asked for access, the owner sees them first, under **Asking for access**, with **Grant as Viewer** and **Decline**.

## View Links

A **View Link** shows one dashboard to someone outside the team, such as a board member or an investor, without a login. They see this dashboard and nothing else, and cannot change or ask anything. Only the dashboard's owner makes View Links, Guests make none, and the demo makes none.

Opening a View Link changes the address in the browser's address bar to one that stands for this link in this browser only. Reloading works for 12 hours; after that, or in another browser, open the link that was sent. To pass a View Link on, pass on that link, not the address bar's. The browser needs to allow cookies.

**View links…** in the **⋯** menu opens a panel on the right, over the page, so the dashboard stays in view. It says at the top that anyone with a link can read it, without signing in, until it ends. Revoking a link or hiding its names takes effect at once. Where the dashboard holds numbers offered by other Workspaces, the panel says how many, without naming them (see [Offered Metrics](21-offered-metrics.md)). The panel has:

| Field | What it does |
| --- | --- |
| **For** | Who the link is for, such as "Advisory board, Q4", so you recognise it later. |
| **Works until** | The last day it works: 30 days from today unless you change it, at most 90 days. In a trial it is never later than the trial's last day, and a later date you pick is shortened to it, and it keeps that date if you subscribe: give the link a new end by making a new one. |
| **Freeze today's numbers** | The link keeps the values of today. Otherwise it shows live values until it ends. |
| **Show names** | Off by default. Without it the link shows no one's name: owners, submitters, authors and the people of a Snapshot are left out, and a name written in a title or an introduction reads "Someone". Tick it for an internal link. |

The page a View Link opens is drawn in the dashboard's Theme and says whose numbers they are: a strip with the Theme's logo (or the Workspace's name) under a bar in its accent colour, and the Theme's footer line. A deck that Ziffr makes opens as its presented slides (see [Sharing a deck](14-decks-and-themes.md#sharing-a-deck)). Only the Workspace's name goes along with what the link already showed. A logo larger than 256 KB or 512 pixels on a side is not drawn; the Workspace's name stands in its place.

**Make link and copy it** makes the link and puts it on your clipboard. Below, every link of this dashboard is listed with its name, "Live numbers" or "Frozen numbers", and until when it works. Ziffr keeps only a scrambled form of the link, so it can show the address only once, when you make it: if you lose it, revoke the link and make a new one. **Revoke** ends a link at once. Ended and revoked links are crossed out. **Show names** and **Hide names** switch the names of a link that is already made, which takes effect the next time it is opened; a link made before this option existed has names off.

A dashboard with a Widget of all Metrics tagged X needs its list fixed first: the window says so and offers **Fix the list**, which turns each such Widget into a fixed list of the Metrics you see now, which then no longer follows the Tag. A link shows a list its maker chose, never what a Tag collects for each viewer. A link to a shown Snapshot needs no fixing.

A live link shows only what the dashboard held when the link was made: Widgets added later, and Metrics added later, stay out. A Widget that draws a Metric the owner can no longer see is left out whole.

A [Total](10-metrics.md#adding-up-metrics-a-total) goes out with its numbers only while it is open, or where the link also shows every Metric it adds up, frozen links included: closing a Total empties it in links already made. Where a link would show one with no number, the panel names it before you make the link ("Shown with no number: …"). The same holds for a formula that reads a Total.

An outside visitor sees this:

- A dashboard with an introduction opens in its Read view: the name, the introduction and the Widgets top to bottom.
- A dashboard without one opens as when presenting, with **Overview** and **One at a time**, but without **Close**.
- Every Widget shows its values and nothing else: no menus, no history, no way to ask.
- A line says "Numbers as of" the date the values are from.
- People's names appear where a Widget shows them, never their email address or phone.
- When the link has ended or was revoked, the visitor sees "This link does not work any more" and is asked to get a new one from whoever sent it.

Search engines are asked not to list these pages.

## Deleting a dashboard

**Delete dashboard…** is the last entry of the **⋯** menu, in red, for the dashboard's owner only: not for Editors, Admins or Owners of the Workspace who do not own it. It asks you to type the dashboard's name, exactly, and then deletes it at once. There is no list to bring it back from. Ziffr takes you to **All dashboards** and says "Dashboard deleted".

- **Goes with it:** its Widgets and Findings, its Snapshots and their words, its Versions, who it was shared with, its View Links (they stop working), its pins and the main-dashboard choice of anyone who had it, its Metric set and its automatic Snapshots.
- **Stays:** your Metrics and their values, Widgets you saved, templates, and decks. A deck that drew a Snapshot of the dashboard shows that the Snapshot is not available.
- **Not possible:** with an Access Key, and in the demo.

The Audit Log records who deleted it and its name, nothing of what it showed.

## Snapshots

How Snapshots, Locks and corrections fit together: [How your numbers are kept](08-how-your-numbers-are-kept.md).

A **Snapshot** keeps what the dashboard showed for one week, month, quarter, half-year or year (quarters, half-years and years of the Workspace's fiscal year, such as "Q1 FY 2026/27" when the year starts in April, or "H2 2026" and "2026" when it starts in January): its layout and the values of every Metric period complete by the period's last day. Its values never change, even when someone corrects one later. Its words (the introduction and each Finding's headline and lines) you write afterwards, such as "What happened in October".

### The Snapshots menu

**Snapshots** in the ⋯ menu lists the dashboard's Snapshots, newest period first (of periods that end on the same day, the longer first: "2026", "H2 2026", "Q4 2026", "December 2026"), under "The dashboard as it stood for a period". A Snapshot still in draft is marked "(draft)". Choose one to open it.

The owner and Editors also see:

- **Take a Snapshot…** (not Guests).
- For the owner only: **Take one by itself…**, or **Takes one every month…** once set (see [Automatic Snapshots](#automatic-snapshots)).

### Taking a Snapshot

**Take a Snapshot…** asks:

- **Period**: **Month**, **Quarter**, **Half-year**, **Year** or **Week**.
- **Which**: one of the last complete periods, the most recent first. Only a period that is over can be taken; whether it is over follows today in the Workspace's time zone, not your device's. A period with no value for any Metric on the dashboard is marked **(no values)**, and one that has a Snapshot already is marked **(taken)**; neither can be chosen. The most recent period that is free and has values is chosen for you. A period has values when a value of it, or of any time before it, is recorded: the Snapshot keeps those earlier values.

A period holds only one Snapshot, and nothing is overwritten: the dialog says "One Snapshot per period. To take it again, delete the old one first." **Open the Snapshot of …** opens the most recent one of the kind you chose.

When no finished period of the kind you chose can be taken, **Take Snapshot** cannot be pressed. If none has values yet, the dialog says from which day the first one can be taken, for example "Your first weekly Snapshot can be taken from Monday 30 November"; if all with values are taken, it says so. It also names another **Period** that has one you can take, if there is one. On a dashboard without Metrics, such as one of Notes only, no period is ruled out for want of values.

Press **Take Snapshot**. Ziffr keeps the dashboard as it is now, with the values up to the end of that period, and opens the Snapshot so you can write it up. To take one, you must see every Metric on the dashboard. A dashboard has at most one Snapshot per period, at most 500 in all unless your Installation sets another limit, going back at most ten years.

### Reading and writing a Snapshot

A band at the top of a Snapshot says which period it is, when and by whom it was taken ("by Ziffr for" the owner when it was taken automatically), and **Draft: only the dashboard's owner and Editors see it** while it is a draft. **See it live** goes to the dashboard as it is today (on a phone it is large enough to tap with a thumb). Below, the dashboard reads top to bottom, drawn from the values it kept.

- If you may not see some of its Metrics, the band says how many parts are not shown.
- If a value was corrected or removed since, the band lists it under "Corrected since this Snapshot was taken; it keeps the values it had", with the value then and what it is now.
- If a Metric it shows was [deleted](10-metrics.md#deleting-a-metric) since, the band names it. The Snapshot keeps its numbers, marked **(deleted)**, for the people who could see the Metric when it was deleted; for others its parts are not shown. A View Link to the Snapshot shows nothing of it: the **View links** panel says what is **Left out of the link** before you make one.
- Once its words were changed after it was shown, the band says when.

The owner and Editors have these buttons:

| Button | What it does |
| --- | --- |
| **Write** / **Done** | Opens the words to write: the **Introduction** ("What happened in this period, in a sentence or two"), then each part: a **Title** (which may use Placeholders), or for a Finding its **Kicker**, **Headline**, **Subline**, **Footnote** and **Source**, or for a Note widget its **Heading** and words. Empty fields fall back to what the data says. **Save words** keeps them. Only the words change; the values, charts and layout stay as they were. |
| **Show to everyone with access** | Ends the draft. From then on, whoever may open the dashboard may open the Snapshot, and sees in it only the Metrics they may see now. |
| **Versions** | Every change to its words (see [Versions](#versions)). Everyone who can open it sees this. |
| **Delete** | The owner only. Asks first; the Snapshot's values and words go for good, the dashboard and its values stay. A Snapshot is kept only while its dashboard stays: [deleting the dashboard](#deleting-a-dashboard) deletes its Snapshots too. |

### Example: the annual review

A dashboard "Annual review" shows Revenue by month. In January 2027 its owner opens **Snapshots ▸ Take a Snapshot…**, chooses **Year** and **2026**, and presses **Take Snapshot**. The Snapshot "2026" keeps Revenue's twelve months of 2026 and those before, not January 2027. The owner writes the introduction ("Revenue grew by a quarter; the second half carried it") and shows it. In the Snapshots menu it comes first, above "H2 2026", "Q4 2026" and "December 2026". To show the board these numbers, the owner presents the Snapshot.

To have it taken by itself next year, choose **Take one by itself…** ▸ **Every year**. The Snapshot "2027" is then taken as soon as every Metric on the dashboard is Locked for all twelve months of 2027, or the set number of days after 31 December.

### Sent by a Workflow

A Workflow can take, show and send a dashboard's Snapshot too, with its **Send Snapshot** step (see [Workflows and approvals](11-workflows.md)): once the Workflow's period is finished, it takes the period's Snapshot in the Workflow owner's name (the owner must still own or edit the dashboard and see every Metric on it), shows it, and sends the people it names, who may open the dashboard, a link to it. The Audit Log says the Snapshot was taken and shown "via workflow". The message carries no value; whoever opens the link sees only the Metrics they may see.

### Automatic Snapshots

The dashboard's owner can have it take a Snapshot by itself. Choose **Take one by itself…**:

- **Take one**: **Only by hand**, **Every month**, **Every quarter**, **Every half-year**, **Every year** or **Every week**.
- **Wait at most (days)**: from 0 to 60, 5 by default.

Each period's Snapshot is then taken in the owner's name as soon as every Metric on the dashboard is **Locked** for every one of its periods in it (for a year of a monthly Metric, all twelve months), or that many days after the period ends, whichever comes first. Ziffr tells the owner it is ready to write up. It stays a draft until someone shows it. A Snapshot deleted is not taken again.

## Versions

A **Version** is a saved state of something you build, with who made it and when. Dashboards, single Widgets, team Widget Templates, Decks and a Snapshot's words all keep Versions. Edits by one person within ten minutes form one Version.

**Versions** opens a panel on the right with the list, newest first. Each shows its number (such as "v12"), its name or "Current" or "Edited", who made it and when, and what changed.

If you may change the thing (its owner and Editors), you also see:

- **Name this state** and **Save**: names the current state, such as "Board pack Q3, final", so you can find it again.
- **Name** / **Rename** on each Version.
- **Restore** on each earlier Version. Restoring writes the old state back as a new Version, so nothing is lost. If a restore cannot be saved, the dashboard stays as it was and keeps its widgets.

Viewers see the list but cannot restore or name.

A Version keeps how something was built; a Snapshot keeps what a dashboard showed.

## Old story addresses

Earlier, Ziffr had stories as a screen of their own. They are now dashboards with an introduction, read in the Read view. An old address of a story opens that dashboard in its Read view, and the old stories list opens the Dashboards list.

## Panels have their own address

Share, Who can see this, View links, Versions and a Metric's quick look open as panels on the right, over the page. On a phone, Versions and a Metric's quick look fill the screen, while the short panels (Share, Who can see this, View links and **Alert me…**) open from the bottom: the top of the page stays in view, a long list scrolls inside the panel, and the **×** at its top right or a tap above it closes it. No panel is wider than the screen: long words and addresses go onto a second line, and the page behind stays where it is. A Widget's History, Versions and question boxes fit the screen too; a wide comparison table scrolls inside its own box. Typing in a field on a phone does not zoom the page. The address of the page then ends in `?panel=share` (Who can see this and View links have no address of their own: they open from Share or the **⋯** menu, and **Back** in the panel returns to Share), `?panel=versions` or `?panel=metric-` and the Metric's short name, so you can send the link and whoever opens it sees the page with the panel open. While a panel is open the keys stay inside it; **Esc** or **Close** closes it and puts you back where you were.

In the demo, where visitors may change it, a dashboard that the demo started fresh without sends you to its new copy, and the pins and the main dashboard you choose are remembered in your own browser, not shared with other visitors.

## Trying dashboards in the demo

Where the demo lets visitors change it (a Ziffr that is a demo and nothing else, with the setting **Visitors may change the demo** on), you can make dashboards of your own, also from a template, rename them and write their introduction, place, move and remove widgets, save widgets to your Pool, give a dashboard a Theme and Fonts, name and restore its Versions, and save a widget or a dashboard as a template. They belong to the made-up person you are looking as, so every visitor who looks as that person sees them, and they are gone when the demo starts fresh, which the line at the top of the page says. Write plain words only: the demo refuses web addresses, email addresses, markup and long texts. The dashboards, words and Themes the demo came with keep their names and, for the ones the landing page points at, their widgets ("Everyone sees this one as it is. Make your own to change it."); you may still move and resize the widgets of the others. The demo holds a limited number of dashboards, widgets and the like at once; past the limit it says so and when it starts fresh. Sharing, View Links, invitations and uploads stay off: "The demo can't be changed." Where the setting is off the demo saves nothing, as before.

In the same demo you may take a **Snapshot** of a dashboard of your own, write its introduction and words, show it and delete it. Taking one freezes a whole dashboard, so only one is taken at a time in the whole demo: if another visitor is taking one, the demo says "Another visitor is taking a Snapshot. Try again in a moment.", and a visit may take three in a while. A Snapshot of a dashboard the demo came with, and the Snapshots it came with, are kept as they are, and a Snapshot is not taken automatically in the demo.
