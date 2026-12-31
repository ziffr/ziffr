<!-- part: Present and understand -->
<!-- screens: apps/web/src/app/dashboards/[id]/present/**, apps/web/src/app/dashboards/[id]/snapshots/**, apps/web/src/app/v/**, apps/web/src/components/panel-editor.tsx, apps/web/src/components/story-editor.tsx, apps/web/src/components/save-dashboard-template-dialog.tsx, apps/web/src/components/snapshot-menu.tsx, apps/web/src/components/present-dashboard.tsx, apps/web/src/components/share-sheet.tsx, apps/web/src/components/view-links.tsx, apps/web/src/components/who-can-see.tsx, apps/web/src/components/versions-*.tsx -->
<!-- covers: packages/core/src/snapshot*.ts, packages/core/src/view-links.ts, packages/core/src/versions.ts, packages/core/src/version-history.ts, packages/core/src/share-proposals.ts, packages/core/src/dashboard-templates.ts, packages/core/src/dashboard-deletion.ts; terms: Finding, Dashboard Template, Share, View Link, Snapshot, Version -->
# Findings, sharing and Snapshots

Here you say what a dashboard shows (a **Finding**), present it, share it and keep how it stood (a **Snapshot**). Use these when your numbers are ready for other people, such as Northwind's monthly review.

[Dashboards](17-dashboards.md) covers building one.

## Sharing

Only a dashboard's owner shares it.

1. Open the dashboard and press **Share**.
2. Under **Share with a person**, find the person and choose **Viewer** or **Editor** in their menu. Under **Share with a Group** you do the same for a whole Group.
3. Press **Close**.

The choice takes effect at once. A Group share also reaches people who join the Group later.

**Example.** On Monthly overview, set Ben Okafor to **Editor** and Greta Lund to **Viewer**. Under **Who has access**, both appear with where their access comes from.

| Level | What they may do |
| --- | --- |
| **No access** | No Share from this entry. |
| **Viewer** | Look, see history and ask questions. |
| **Editor** | Also arrange Widgets, edit Findings, change the name, introduction and Theme, and take Snapshots. |

Sharing, View Links, automatic Snapshots and deleting a Snapshot stay with the owner.

**Sharing a dashboard also lets people see every Metric on it.** A line under each name lists the Metrics they see through this dashboard and would not see on their own, such as "They will also see Orders, Online revenue, Conversion rate and 3 more". It stays there after you share. Check it before you share. See [Who sees a Metric](12-managing-metrics.md#who-sees-a-metric-all-the-ways).

A [Total](12-managing-metrics.md#adding-up-metrics-a-total) is held more tightly: its sums show only to people who may see every Metric it adds up, unless its owner opened it. Others read "Not shown: you do not see every Metric it adds up." While a period waits for a value, the Widget draws the latest complete period, and says "Not all in yet." if there is none.

The panel has four parts:

- **Who has access**: everyone who sees it, and why (owns it, submits it, shared directly, through a Group, on a dashboard or deck). One person can have it in several ways. Taking a Share away leaves the other ways, and the panel says so.
- **Share with a person**: the people of the Workspace (not Contacts, who have no login).
- **Share with a Group**: **Everyone in the workspace** means every Member, now and later, never a Guest.
- **Good to know**: being a Member gives no dashboard by itself.

At the bottom, **Who can see this** and **View links for outsiders** open those panels; **Back** returns to Share.

### Invite someone and share

Owners and Admins can share with someone who is not in the Workspace yet.

1. In the Share panel, find **Invite someone new and share this**.
2. Type the **Email address**, choose their place (**Member** or **Guest**) and what they may do (**Viewer** or **Editor**). A Guest gets view access only.
3. Press **Invite and share**.

If no email can be sent, the panel says "Not emailed. Send this link yourself:" and shows the invitation link. Send it to them.

The person accepts like this:

1. They open the invitation link.
2. They sign in with the invited email address.
3. They press **Join**.

They see the dashboard once they accept. Until then they are listed under **Invited, not joined yet**, with **Take back**. Everyone else is told to ask an Owner or Admin.

**Example.** Invite greta@northwind.example as **Guest**. After she joins, she sees only the dashboards and decks shared with her.

### Who can see this

Anyone who can open the dashboard chooses **Who can see this** in the **⋯** menu. Each person is listed with the reason: "owner", "shared as Viewer", "Editor through Management" or "No access". A Guest sees only their own line, under "How this is shared with you.", and reads other people's names as "Someone" elsewhere, such as on a Snapshot. On a Metric, only its Metric Owner and the Workspace Owners can open this list; it also shows Guests, Alerts, Release List Recipients and the Workspaces the Metric is offered to (see [Metrics](10-metrics.md)).

### Ask for access

If you open a dashboard or deck that is not shared with you, you see "This dashboard isn't shared with you" (for a deck, the matching line).

1. Press **Ask … for access**. The button names the owner, or "the owner".
2. You see "Asked. The owner gets a message." The owner gets an email such as "Ben asks to see Sales review".

For a dashboard, the owner answers it:

1. Open **⋯** > **Who can see this**.
2. Under **Asking for access**, press **Grant as Viewer** or **Decline**.

After **Decline**, you get an email "Your request was declined". You may ask again.

For a deck, the owner answers by pressing **Share** on the deck and choosing **Viewer** for you. A deck has no **Who can see this**.

**Example.** Ben opens Greta's dashboard and asks. Greta presses **Grant as Viewer**, and Ben can see it.

The owner of a dashboard sees every Metric on it, including ones an Editor added. So when an Editor adds or switches to a Metric that someone would newly see, Ziffr asks first, with "Show this to more people?", such as "2 people will also see this Metric: … One of them is a Guest. Add it?". The question names only people the Editor may see. **Add** adds it, **Cancel** adds nothing. Nothing is asked when nobody would newly see it. A Version or template that would show a Metric to someone new is not applied until it is added by hand.

## View Links

A **View Link** shows one dashboard to someone outside the team, such as a board member, without a login. They see only this dashboard and cannot change or ask anything. Only the owner makes View Links. Guests and the demo make none.

1. Open the dashboard's **⋯** menu and choose **View links…**.
2. Type who it is **For**, such as "Advisory board, Q4".
3. Set **Works until** (30 days from today unless changed, at most 90 days).
4. Under **Shows**, keep **Live numbers, until the link ends** or choose a shown [Snapshot](#snapshots).
5. Tick **Show names** only for an internal link; **Show notes** adds notes.
6. Press **Make link and copy it**.

The link is on your clipboard. The list below shows each link's name, "Live numbers" or "Frozen numbers", and until when it works. Ziffr keeps only a scrambled form, so it shows the address once. If you lose it, press **Revoke** and make a new one.

| Topic | Rule |
| --- | --- |
| Who can read | Anyone with the link, without signing in, until it ends. |
| Frozen numbers | Take and show a Snapshot, then pick it under **Shows**. |
| Names | Off by default. Owners, Submitters, authors and Snapshot people are left out; a name in a title or introduction reads "Someone". **Show names** and **Hide names** change an existing link from the next time it is opened. |
| Notes | Off by default, a Goal tile's note line included. |
| Revoking | **Revoke** ends a link at once. Ended and revoked links are crossed out. |
| Trial | A link ends no later than the trial's last day, and keeps that date if you subscribe. |
| Contents of a live link | Only what the dashboard held when you made it. Later Widgets and Metrics stay out. A Widget with a Metric you can no longer see is left out whole. |
| Offered numbers | The panel says how many numbers other Workspaces offered, without naming them ([Offered Metrics](16-offered-metrics.md)). |
| Totals | Shows numbers only if the Total is open or the link also shows every Metric it adds up. Closing a Total empties it in existing links. Before making a link, the panel names what will have no number ("Shown with no number: …"). The same holds for formulas reading a Total. |

A dashboard with a [Metrics by Tag](17-dashboards.md#metrics-by-tag) Widget needs **Fix the list** first, which turns it into a fixed list of the Metrics you see now. A link to a shown Snapshot does not need this.

**Opening a link.** The browser's address changes to one that works in that browser only, for 12 hours of reloading. After that, or in another browser, open the link you were sent, and pass that one on. Cookies must be allowed.

**What the visitor sees:**

- The page in the dashboard's Theme, with a strip naming the Workspace (Theme logo, accent bar, footer line). A logo over 256 KB or 512 pixels on a side is replaced by the Workspace's name.
- With an introduction, the Read view (name, introduction, Widgets top to bottom); otherwise **Overview** and **One at a time** as when presenting, without **Close**.
- Values only: no menus, history or questions. A line says "Numbers as of" with the date. Names may appear where a Widget shows them, never email addresses or phone numbers.
- An ended or revoked link says "This link does not work any more" and asks the visitor to get a new one from whoever sent it.

Search engines are asked not to list these pages. A deck made by Ziffr opens as its slides ([Sharing a deck](20-decks-and-themes.md#sharing-a-deck)). A deck's View Link has a **Freeze today's numbers** choice.

## Snapshots

A **Snapshot** keeps what the dashboard showed for a week, month, quarter, half-year or year. Its numbers never change, even if a value is corrected later. You write its words afterwards.  See also [How your numbers are kept](31-how-your-numbers-are-kept.md).

### Taking a Snapshot

The owner and Editors can take one (not Guests), if they see every Metric on the dashboard.

1. Open the **⋯** menu, choose **Snapshots**, then **Take a Snapshot…**. A panel opens on the right.
2. Choose **Period** (**Month**, **Quarter**, **Half-year**, **Year** or **Week**).
3. Choose **Which**, one of the last complete periods.
4. Press **Take Snapshot**.

The Snapshot opens as a draft. Only you and the dashboard's Editors see it until you show it.

**Example.** In December 2026, take the **Month** Snapshot "November 2026" of Monthly overview. It keeps Revenue at 140,351 € and the earlier months.

| Rule | Detail |
| --- | --- |
| Which periods | Only finished ones, by today in the Workspace's time zone. A period with no values is marked **(no values)** (values from earlier periods count, and the Snapshot keeps them); one already taken is marked **(taken)**. The latest free period with values is preselected. |
| One per period | One Closing Snapshot, which is never overwritten: delete it to take it again. Before the period is closed you can take an [interim one](#interim-and-closing-snapshots). **Open the Closing Snapshot of …** opens the latest one. |
| Nothing to take | **Take Snapshot** is off. The panel says when the first can be taken, or that all are taken, and suggests another period. A dashboard without Metrics can be taken for any finished period. |
| Contents | The layout and every Metric period complete by the period's last day, with its notes. |
| Fiscal year | Quarters, half-years and years follow it, such as "Q1 FY 2026/27". |
| Limits | 500 per dashboard unless your Installation sets another limit, at most ten years back. |

### Interim and Closing Snapshots

A period is closed for a dashboard once all values are in for the period (as for [Automatic Snapshots](#automatic-snapshots); no Workflow is needed), or once its closing day has passed: 5 days after the period ends, or the number of days the owner set under **Take one by itself…**.

| | **Interim Snapshot** | **Closing Snapshot** |
| --- | --- | --- |
| When | You take it by hand before the period is closed. | Ziffr takes it, you take one after the period is closed, or you press **Close period now…**. |
| Label | "Interim, as of 2 Nov 2026" | "October 2026, closed 6 Nov 2026" |
| How many | One. Taking it again replaces it, if you may. | Exactly one per period. |
| Sent by a Workflow | Never | Yes, with a [Send Snapshot step](13-workflows.md#send-a-snapshot) |

An interim one never stands in the way of the Closing one. When the Closing one appears, an interim one that was shown to others stays listed below it; otherwise it goes. If Ziffr or a Workflow takes the Closing one by itself, a draft that someone wrote words in stays too. An Editor can replace only an interim draft they took themselves and nobody wrote in; the owner can replace any. Snapshots from before this distinction count as Closing.

**What was missing.** A Closing Snapshot taken with gaps says so in a box, and on its last slide: values that were not in and who was asked, checklist tasks not done, and open Questions. The list is fixed on the day it was taken. Values that come in later appear below it as "Arrived since", and the Snapshot stays unchanged. You see only the entries about things you may see; Guests and people with a View Link see less or nothing.

**View as slides** shows the Snapshot's kept numbers full screen, one part per slide.

### Reading and writing a Snapshot

A band at the top says the period, who took it and when ("by Ziffr for" the owner if automatic) and, for a draft, that only the owner and Editors see it. **See it live** opens the dashboard as it is today.

To write it up:

1. Press **Write**.
2. Fill the **Introduction** and each part's title (Findings have Kicker, Headline, Subline, Footnote and Source; Note widgets have Heading and words). Empty fields fall back to what the data says. Titles may use Placeholders.
3. Press **Save words**, then **Done**.
4. Press **Show to everyone with access**.

Now everyone who may open the dashboard can open it, and sees only the Metrics they may see now. Only the words change; values, charts and layout stay.

| Button | Who | What it does |
| --- | --- | --- |
| **Write** / **Done** | Owner and Editors | Edit the words. |
| **Show to everyone with access** | Owner and Editors | Ends the draft. |
| **View as slides** | Everyone who can open it | Shows the kept numbers as slides. |
| **Make a deck…** | Owner and Editors | A [deck](20-decks-and-themes.md) from the Snapshot. |
| **Add to a deck…**, **View link** | Appear once shown | Use it in a deck or make a [View Link](#view-links). |
| **Versions** | Everyone who can open it | [Changes to its words](#versions). |
| **Delete** | Owner | Asks first. Its values and words are gone; the dashboard stays. |

The band also tells you:

- how many parts are hidden because you may not see their Metrics;
- values corrected or removed since, with old and new value ("Corrected since this Snapshot was taken; it keeps the values it had");
- Metrics [deleted](12-managing-metrics.md#deleting-a-metric) since, such as "Deleted since: Gift vouchers sold. This Snapshot keeps its numbers." People who could see them then keep the numbers, marked **(deleted)**; others do not, and a View Link shows nothing of them (the **View links** panel says what is **Left out of the link**);
- when words were changed after it was shown.

A [Section](17-dashboards.md#sections)'s line is worked out from the kept numbers. In the Snapshot's words you can change its heading and, where it says your own words, those too.

### The Snapshots menu

**⋯** > **Snapshots** lists them, newest period first ("2026" above "H2 2026", "Q4 2026" and "December 2026" when they end the same day), with "(draft)" on drafts. Owner and Editors also see **Take a Snapshot…**; the owner sees **Take one by itself…** (or **Takes one every month…** once set).

### Automatic Snapshots

The owner can have a dashboard take its own.

1. Open **⋯** > **Snapshots** > **Take one by itself…**. A panel opens on the right.
2. Under **Take one**, choose **Every week**, **Every month**, **Every quarter**, **Every half-year** or **Every year** (**Only by hand** turns it off).
3. Set **Wait at most (days)** (0 to 60, 5 by default).
4. Press **Save**.

Each Snapshot is taken in the owner's name once all values are in, at the latest after that many days past the end. No Workflow is needed: without one the Snapshot is taken when all values are in.

| On the dashboard | It is in when |
| --- | --- |
| A Metric with a Workflow | Every period of it inside the Snapshot's period is **Locked**. With **Every year**, a monthly Metric needs all twelve months. |
| A Metric without a Workflow | Every such period has a value, and none waits for approval or was sent back. |
| A calculated Metric or a total | All the Metrics it is calculated from are in, whether or not they are on the dashboard. |
| An archived Metric | It never holds up the Snapshot. |

A number [offered by another Workspace](31-how-your-numbers-are-kept.md) inside a calculation cannot be judged, so such a period waits for the days to pass.

The number of days may be longer than the period, such as 10 days for **Every week**: each week is then taken 10 days after it ends. When you first turn this on, or after an outage, Ziffr takes only the latest period whose days have passed, not the whole history. The owner is told it is ready to write up. It stays a draft until shown. A deleted one is not taken again.

### Sent by a Workflow

A [Workflow](13-workflows.md) can send each finished period's Snapshot to people.

1. Open the Workflow and choose **Add step** > **Send Snapshot**.
2. Pick the **Dashboard**.
3. Under **Send to**, add people or a Group.
4. Press **Save workflow**.

**Example.** On Northwind's monthly Workflow, send Monthly overview to Ben Okafor.

| Rule | Detail |
| --- | --- |
| When | Once the period is finished: every value locked and every checklist task done. The step keeps "lock the period once published" on. |
| What happens | It takes the period's Snapshot in the Workflow owner's name, shows it and sends a link, once per period. |
| Who must see it | The owner must own or edit the dashboard and see every Metric on it. |
| Who gets it | Members with a sign-in who may open the dashboard. Others are skipped and you are told who. Each person can stop it in **Your settings**. |
| In the message | No value and no Metric name. |

The Audit Log records "via workflow".

To print a Snapshot or save it as a PDF, use your browser's Print command; see [Print a dashboard](17-dashboards.md#print-a-dashboard).

## Presenting

**Present** shows the dashboard in its Theme on the whole screen, without menus or panels.

1. Press **Present**.
2. Choose **Overview** (the whole dashboard) or **One at a time**.
3. Press **Full screen** if you want. Press **Close** to return.

[Sections](17-dashboards.md#sections) keep their heading and line, and none is folded: every Widget is shown. In **One at a time** the bar has no step of its own.

**Example.** For Monday's meeting, present Monthly overview and step through the four Widgets with the arrow keys.

| Control | What it does |
| --- | --- |
| **Overview** | Fits the dashboard to the screen; on a narrow screen it stacks. Click or tap a Widget to show it alone. |
| **One at a time** | One large Widget with **Previous**, **Next** and a count such as "3 / 8". |
| Keys | Arrows, space, Page Up and Down, or swipe step through; **Home** and **End** jump; **Escape** leaves full screen, then closes. |

A dashboard with very few rows is not stretched tall: more Widgets sit in each row. On a phone the buttons are icons. Widgets grow to fill the space, so numbers can be read across a room; large trend lines name their first and last period, high, low, latest value and target.

Outside Edit mode you can also click or tap a Widget on the dashboard to open it large (or press **Enter** on it), except on its menu, links, controls or chart points. Scrolling on a touch screen opens nothing. Its **⋯** menu works there, and what it opens shows in front. **Back**, **Close** or **Escape** return. Printing a dashboard from the browser offers a PDF named after it.

## Findings

A **Finding** is a Widget laid out like an article graphic: a headline that states what happened, a subline, the chart and a source line. It reads well in the Read view and on slides.

1. Press **Edit**, then **Add widget**, open **Findings** and add one (for example **Finding: annotated line**).
2. Open its **⋯** menu and choose **Edit Finding…** (shown only in Edit mode). The form opens in a panel on the right.
3. Write a **Headline**. Empty fields use a suggestion drawn from your data, shown in grey.
4. Press **Apply**.

**Example.** Add **Finding: annotated line** for Average delivery time. The suggestion reads like "Average delivery time rose 19 % in 11 months". Replace it with your own headline.

| Finding | What it draws | Needs |
| --- | --- | --- |
| **Finding: ranked bars** | One Breakdown, largest first, one row highlighted | A Metric with a Breakdown |
| **Finding: part of the whole** | How a Breakdown divides the total | A Metric with a Breakdown |
| **Finding: 7 in 10** | The largest share as ten figures | A Metric with a Breakdown |
| **Finding: annotated line** | The trend with callouts | Any Metric |
| **Finding: composed** | A frame around Panels | A Metric per Panel |

A Finding never draws past its card. Ranked bars and the part-of-the-whole legend show as many rows as fit and count the others in a last row, such as **9 more**, with their sum where the rows add up to the total. Point at that row to read their names. A long name is shortened in the middle; point at it to read it in full. A Bridge with more steps than fit adds its smallest steps into one. Make the card larger to see more.

Breakdown Findings are offered only for such Metrics. If the Breakdown goes away, the Finding says how to send one (paste rows on the web form, or label and value lines). A Panel without a Metric, or whose data does not fit, says so.

### The Finding editor

| Field | For | What it does |
| --- | --- | --- |
| **Kicker** | Composed | Short line above the headline, such as topic and period. |
| **Headline**, **Subline** | All | What it finds, and a line below. |
| **Panels** | Composed | The charts. |
| **Breakdown of** | Ranked bars, Part of the whole, 7 in 10 | Which period (**Latest** by default, moves on). |
| **Highlight** | Same three | Which row stands out (**Largest** by default). |
| **Callouts** | Annotated line | **Add callout**, then **Follows the data** (Latest period, Highest value, Lowest value, Biggest change, First period shown) or **One period**. **×** removes it. |
| **Footnotes** | Composed | Small print. |
| **Source line** | All | Where values come from; the suggestion names the Metric and how its values came in. |

**Words that fill themselves in** lists the **Placeholders**:

| Placeholder | Becomes |
| --- | --- |
| {metric}, {metrics} | The Metric's name, or all the Finding's Metrics |
| {period}, {latest} | Latest period and value |
| {change yoy}, {change prev} | Change on a year or period before, in % |
| {top row} | Largest row of the latest Breakdown |
| {target} | Target for the latest period |
| {calculation note} | The Metric's **Calculation Note**, filled each time it is drawn, never written into a deck. With none written, the braces stay (a View Link or Snapshot shows nothing) |

{metric 2} means the second Metric. "{metric} rose {change yoy} on last year" stays right as values move, and when the Finding is used as a template with another Metric.

### Panels

A **Panel** is one chart in a composed Finding. **Add panel** adds one (period bars of the change against the previous year, over 6 periods, for the same Metrics as the Panel before; tick the Metrics for the first one). The bin removes it.

| Option | What it does |
| --- | --- |
| Type | **Period bars**, **Bridge**, **Annotated line**, **Ranked bars (breakdown)**, **Part of the whole (breakdown)** or **7 in 10 (breakdown)**. |
| **Choose metrics** | Several draw side by side as small charts. Where period bars are too narrow, as on a phone, highlighted bars keep their values, others show only where there is room, and periods are named every second or third bar, always the last. |
| **Measure** | For bars and lines: **Value**, **Change vs previous period, %**, **Change vs previous year, %** or **Attainment of target, %**. |
| Periods | For bars and lines: 2 to 36. |
| **Highlight the last period** / **Highlight projections** | Which bars stand out. |
| **Include projections** | Draws **Projections** after the last actual period. |
| **One scale for all metrics** | Same scale for several Metrics' bars. |
| Reference line | For bars and Bridges: **No reference line**, **Target**, **Average** or **A fixed value**. |

When bars include projections, a line under the row says so.

A **Bridge** walks from a start value through signed steps to an end value: **Rows of one breakdown** (choose a period or **Latest breakdown**), or **Change between two periods** (choose the later one and, under **From**, the earlier one; **From the breakdown before** by default).

### Annotations

Period bars, Bridges, ranked bars and annotated lines can carry **Annotations**. Once a Metric is chosen, press **Add annotation** and choose a **Kind** (**Callout** with optional **Arrow**, **Ring**, or **Note**), then **Attached to**: highest, lowest, last, first, largest step (Bridges), one period or one Breakdown row. Type the text, such as "Booking error, corrected". An Annotation follows its subject: "the highest" moves with a new record, and one on a removed row disappears.

## Saving a dashboard as a Dashboard Template

Use this so the next dashboard starts from this one.

1. Open the **⋯** menu and choose **Save as template**.
2. Give a **Name** (starts as the dashboard's) and, if you like, **What it is for**.
3. Under **Places to fill**, name each place, such as "Revenue metric". "Now:" shows the current Metric.
4. Press **Save template**.

Everyone in the Workspace can then pick it under **A template** in the New dashboard panel.

- You need to be able to change the dashboard and see every Metric on it.
- There is one place (Slot) per Metric, however many Widgets show it; an unnamed one is called "Metric" if it is the only one, otherwise "Metric 1", "Metric 2". A Widget following a Tag becomes one "one or more" place called "Tagged Metrics", since a template names no Tag. Everyone reads the names, also people who cannot see the Metrics, so fields start empty.
- Left out, and listed in the window: Note widgets, Goal tiles, Goals overviews, Below target widgets, What changed widgets, Streak widgets, Check-in statuses, Then and now charts, Goals heatmaps, Variance tables, Overdue boards, saved analyses, slides, free layouts, and Widgets whose Tag you cannot see.

## Deleting a dashboard

Only the dashboard's owner can, not Editors, Admins or other Owners.

1. Open the **⋯** menu and choose **Delete dashboard…** (in red).
2. Type the dashboard's name exactly.
3. Press **Delete dashboard**.

It is gone at once and cannot be brought back. You see **All dashboards** and "Dashboard deleted".

| Goes with it | Stays |
| --- | --- |
| Widgets and Findings, Snapshots, Versions, sharing, View Links, pins and Main dashboard choices, Metric set, automatic Snapshots | Metrics and values, saved Widgets, templates, decks (a slide of its Snapshot says it is not available) |

Deleting is not possible with an Access Key or in the demo. The Audit Log records who deleted it and its name, nothing of what it showed.

## Versions

A **Version** is a saved state of something you build, with who made it and when. Dashboards, Widgets, team Widget Templates, decks and a Snapshot's words keep them. One person's edits within ten minutes make one Version.

1. Open **⋯** > **Versions**.
2. To name the current state, type it in **Version name** ("Name this state", such as "Board pack Q3, final") and press **Save**. **Name** or **Rename** names another.
3. Press **Restore** on an earlier Version to go back.

The list is newest first: each Version shows its number (such as "v12"), its name or "Current" or "Edited", who made it, when and what changed. Restoring writes the old state as a new Version, so nothing is lost; if it cannot be saved, nothing changes. Only owner and Editors name and restore; Viewers see the list. A Version keeps how something was built; a Snapshot keeps what it showed.

## Panels have their own address

**Share**, **Who can see this**, **View links**, **Versions** and a Metric's quick look open beside the page. On a phone, Versions and quick look fill the screen; the others, and **Alert me…**, rise from the bottom (close with **×** or by tapping above).

The address ends in `?panel=share`, `?panel=versions` or `?panel=metric-` and the Metric's short name, so you can send it and the page opens with the panel. **Who can see this** and **View links** have no address of their own. **Esc** or **Close** closes a panel and puts you back where you were.

## Trying dashboards in the demo

Where the demo lets visitors change it, you can:

- make your own dashboards (also from a template), rename them, write their introduction, and place, move and remove Widgets;
- save Widgets to your Pool, save a Widget or dashboard as a template, give a dashboard a Theme and Fonts, and name and restore Versions;
- take a Snapshot of your own dashboard, write, show and delete it.

Your changes belong to the made-up person you look as, so every visitor looking as that person sees them. They vanish when the demo starts fresh (the line at the top says when). A dashboard the demo started without sends you to its new copy, and your pins and Main dashboard stay in your browser.

Limits: write plain words only (no web or email addresses, markup or long texts). Built-in dashboards, words and Themes keep their names, and those the landing page shows keep their Widgets ("Everyone sees this one as it is. Make your own to change it."); you can still move and resize others. The demo holds a limited number of items. Sharing, View Links, invitations and uploads are off ("The demo can't be changed."). Only one Snapshot is taken at a time across the demo ("Another visitor is taking a Snapshot. Try again in a moment."), and a visit may take three in a while. A Snapshot of a dashboard the demo came with, and the Snapshots it came with, are kept as they are. None is taken automatically. Where the setting is off, nothing is saved.

## Related

- [Dashboards](17-dashboards.md)
- [Decks and Themes](20-decks-and-themes.md)
- [How your numbers are kept](31-how-your-numbers-are-kept.md)
