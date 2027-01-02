<!-- part: Numbers -->
<!-- screens: apps/web/src/app/metrics/**, apps/web/src/app/metric-values/**, apps/web/src/components/metric-export-bar.tsx, apps/web/src/components/target-chip.tsx, apps/web/src/components/metric-quick-look.tsx, apps/web/src/components/compare-strip.tsx, apps/web/src/components/compare-table.tsx, apps/web/src/components/status.tsx, apps/web/src/components/tag-chips.tsx, apps/web/src/lib/tag-filter.ts -->
<!-- covers: packages/core/src/metrics.ts, packages/core/src/metric-*.ts, packages/core/src/value-notes.ts, packages/core/src/feeds.ts; terms: Metric, Period, Feed, Submitter -->
# The Metrics screens

Here you see every number your team tracks, each one a **Metric**: how it is doing, where it came from and who sends it. You use these screens to find a number, read it, set a target and add a new Metric.

Open them with **Metrics** in the sidebar. To send numbers, see [Getting values in](11-adding-values.md). To change a Metric's settings, share it or delete it, see [Managing a Metric](12-managing-metrics.md).

Not everyone sees the same Metrics. You see a Metric when you own it, when it is shared with you or with one of your **Groups**, when it is on a dashboard or deck shared with you, or when you send in its values. Being an Owner or Admin of the Workspace does not show you every Metric by itself.

## The Metrics list

### Find a Metric

1. Open [Metrics](app:/metrics).
2. Type a word in **Search Metrics** and press Enter. Ziffr looks in names, descriptions, other names and Tags.
3. Or press **Tags**, **Kind** or **Updated** and tick the choices you want.
4. Click a Metric's name to open its page.

You see the matching Metrics, one row each. Each filter that is on shows as a chip under the search. Press its cross to take it off, or **Clear all** to take every filter and the search off.

The list shows 50 Metrics at a time. **Next** and **Previous** below it turn the page; search, filters and the order cover all of them.

Example: Northwind's Sara types "revenue" and presses Enter. She sees **Revenue** and Revenue growth, with their latest values.

### Take a quick look without leaving the list

1. Press **Quick look** beside a Metric's name. It shows when you point at the row, and always on a phone.
2. Read the panel on the right: latest value, change, trend line, **Target**, **Owner** and the **Timeline**.
3. Press **Open the Metric** for the full page, or **Close** (or Esc) to go back to the list.

If the panel does not load, press **Try again**. After an update of Ziffr it says **Ziffr was updated. Reload the page.**: press **Reload**, and the panel opens again.

The **Timeline** shows what was asked, done and noted about the Metric:

- **Open** comes first: every question and task that still waits, however old.
- Below it are the periods, newest first, each with its value, its answered and closed questions and tasks, and its [Value Notes](#value-notes) in full. A note on a forecast shows too. Press a period to open its page.
- Press a question or task to read its replies and answer there. **Mark done** shows on a task that is yours; words in the reply box go with it as a note. **Close** and **Reopen** show on what you asked.
- **All**, **Questions**, **Tasks** and **Notes** choose what is listed.
- **Add** writes a note, asks a question or assigns a task about one of the periods shown (on a Metric with no value yet, about the period that is running). It offers only what you may do: a note goes on a value of your own, or on any value if you own or edit the Metric.
- **Show earlier** adds older periods.

You see only the questions and tasks you may read, as on the Metric's page.

Example: on Sprint goal met the panel shows the latest answer, the target and the Owner Anna Weber. Under **Open** is her question about last week's answer; below are the last six check-ins, one with the note "Two people were ill."

The panel also shows **How it is defined** where it is written down, and **Record a value** if you send in this Metric. The same button sits beside a Widget's title on a dashboard. The page address ends in `?panel=metric-` and the Metric's short name, so a link opens the panel.

A dashboard's [status list](17-dashboards.md#status-of-a-dashboard) opens the same quick look, with **Back to the status list** at the top.

### Download values

1. Tick the Metrics you want in the list (on a phone, the box at the top right of a card). The box at the head of the table (on a phone, **Select all**) ticks every Metric on this page of the list. Turning the page takes the ticks off, so finish one page first.
2. In the bar above the list, press **Download values**. It takes the place of the **New metric** button and stays at the top while you scroll; on a phone, and for a Guest, it is at the foot of the screen. The same bar has **Change…** (see [Change many Metrics at once](#change-many-metrics-at-once)).

You get one CSV file with every value of those Metrics, one row per value, oldest first for each Metric.

Example: tick **Revenue** and **Cost**, then **Download values**. The file holds both Metrics' values, month by month.

The bar also has **Use in a spreadsheet**, **Ask for a note…** (see [Asking for a note](#asking-for-a-note)), **Delete…** (see [Deleting a Metric](12-managing-metrics.md#deleting-a-metric)) and **Clear**. Guests see neither **Ask for a note…** nor **Delete…**.

- **Who.** Anyone who signs in can download the Metrics they may see. A Metric you may not see is never in the file. Under **Archived** you can download Archived Metrics.
- **Limits.** One file holds at most 50 Metrics and 250,000 values. Over that, Ziffr says so and you download in parts. Nothing is cut short.
- **Columns:** `metric` (the Metric's short name), `name`, `period`, `period_start`, `value`, `unit`, `source`, `recorded_at`, `period_end`, `condensed_from` and `state`. `period_end` and `condensed_from` are filled only for a [Condensed Value](12-managing-metrics.md#retention).
- **Numbers** use your Workspace's **Number Style** without group marks. Where that style writes a decimal comma, columns are split by semicolons. The file is UTF-8 with a byte-order mark, so Excel shows umlauts.
- **`state`** is **final** or **not approved yet** (a value waiting for **Approval** or sent back, and every other value of that period). Filter on **final** to work with final values only. A Metric without a **Workflow** has final values.
- Where a Metric keeps both values of a period, both are rows. A corrected value shows only the corrected number. A Derived Metric has no values of its own and adds no rows.

The History tab of a Metric has its own **Download values**. Each download is written in the [Audit Log](26-members-and-access.md#audit-log) as a count, never names or numbers. The demo does not offer downloads; programs read values through the API.

### Change many Metrics at once

Tick the Metrics and press **Change…** in the bar above the list (on a phone, at the foot of the screen). Guests and the demo have no **Change…**.

- **Tags…** adds Tags to all of them or takes Tags off; their other Tags stay (owner or Editor).
- **Owner…** hands them to another member. You stay on as Editor. The new owner is told once, and the confirmation names the Metrics they do not see yet. Unless you are an Owner or Admin, you cannot undo giving away your own Metric.
- **Submitters…** adds someone to who submits them, or takes them off (owner or Editor). **Ask them now** is off; tick it to send one message listing all of them. Added up numbers of a Hierarchy are not asked at once but at the next scheduled ask, and the result says so; so are numbers a Feed sends, which are named and not asked for. If nobody can be reached, each owner is told once.
- **Access…** gives a person or Group access as Viewer or Editor, or takes it away (the Metric's owner). It never turns an Editor into a Viewer. Taking a Submitter off also drops their Stand-ins there, which Undo does not bring back.
- **Workflow…** gives them one **Workflow** or takes theirs off (the Metric's owner). Taking it off publishes running totals that wait for their Due Date and ends the wait for a **Lock**; **Undo** does not bring those back.
- **Period…** sets how often they have a value (owner or Editor). A Metric with values, or with targets or planned values by period, keeps its Period.
- **Collecting…** sets how these Metrics take values (owner or Editor): **How a period's value is made** (First, Last, Sum, Average, Min, Max, or every value kept), **Ask for a note** (**Always**, **Only when off target or unusual**, **Never**) and **Accepts forecasts for future periods**. A calculated Metric takes no values and is left as it is.
- **Unit and format…** (also decimals, which way is good and Aggregation), **Target…** and **Allowed range…** change only the fields you set; where the Metrics differ, a field left alone stays as each has it (owner or Editor; the Allowed range only the owner). Changing the unit, format or which way is good for Metrics with values asks for one yes.
- **Hide or show…** does what "Hide from lists" does on the Metric's page.
- **Retention…** sets how long values are kept. Removing values asks for one yes (for deleting, type `delete`), starts after 7 days and can be undone only until then: condensed or deleted values never come back. The sheet lists for each Metric everything that goes, with **Download these values** for a delete, and you and each Metric Owner get one notice for all of them.
- **Archive…** is for Owners, Admins and the Metric's owner. Under **Archived** there is only **Restore…**.

A field you leave as it is stays as it is on each Metric; **Mixed** means they differ now. No message is sent for each Metric.

**What happens** says first how many will change and which cannot, and why; those are left as they are. One go takes at most 200 Metrics.

Adding a Submitter or access asks you first and names the Metrics.

Then you can **Undo** your last change (⌘Z or Ctrl+Z) and **Redo** it, until you close the message or leave the list. A Metric changed since is left alone, as is a Submitter someone else has added again meanwhile. The Audit Log holds archiving, restoring, hiding, Retention and Allowed range changes. Undo cannot put a stricter Retention back without your yes: set it again. The same holds for a Retention that was still waiting and that your change replaced: the message names those Metrics.

#### Ask an assistant to do it

You can also say it in words, in [Ask Ziffr](06-connecting.md#ask-ziffr-in-chat) in chat or in [your own assistant](28-your-settings.md#connected-assistants). For example: "add Anna as Submitter to Revenue and Cost", "set the target of Revenue and Orders to at least 100" or "archive all Metrics tagged Events". Ask Ziffr does every kind of change above except handing over an owner. Your own assistant does the same except changing who has access. Either shows the same **What happens** list first. Nothing changes until you say yes. There is no **Undo** after it: to take it back, ask for the opposite change.

In Ask Ziffr:

- Name each Metric in full, or say "all" or a Tag's name. The list shows every Metric by name, so check it before you say yes.
- Name a person in full. A first name is enough only if one person has it.
- Editor access and **Ask them now** happen only if your message asks for them.
- A change that would start or end a Workflow's **Approve** or **Tell** step, or publish totals that wait, is left to you in Ziffr.
- Where Ziffr is not sure what you mean, it asks and changes nothing.

### Use in a spreadsheet

A **Spreadsheet Link** lets your own spreadsheet fetch the values of Metrics you pick.

1. Tick up to 50 Metrics.
2. Press **Use in a spreadsheet**.
3. Give the address a name, such as "Board sheet", and press **Make the address**.
4. **Copy** the address. It is shown once.
5. In Google Sheets, click an empty cell, paste `=IMPORTDATA("address"; ","; "en_US")` and press Enter (**Copy formula** gives you this line with your address). In Excel, choose **Data**, **Get Data**, **From Web**, paste the address, press **OK**, then **Load**. If Excel asks how to sign in, choose **Anonymous**. **Refresh All** fetches again.

Keep the `"en_US"` at the end of the Google Sheets formula. The file writes decimals with a point, and without it a sheet set to German or another language with a decimal comma turns 7.25 into text and 3.12 into a date. If your formula has only the address, add `; ","; "en_US"` before the closing bracket; the address stays the same. A cell that still shows a date afterwards keeps the date format: choose **Format**, **Number**, **Automatic**.

Each line has the Metric, its unit, the period, the period's first day, the value and its status, for the newest 120 periods of each Metric. The value has all the decimals it was recorded with, also where the Metric shows fewer. Notes, comments and targets are not in it. The spreadsheet fetches now and then, not the moment a number changes.

| Rule | Detail |
| --- | --- |
| Access | The address only reads, and shows what you may see at that moment |
| Care | Anyone who can open your spreadsheet may read the address and the numbers, and the values pass through Google or Microsoft |
| Limit | 5 addresses per Workspace. The Metrics of an address cannot be changed; make a new one instead |
| End | Revoke it under [Spreadsheet connections](28-your-settings.md#your-spreadsheet-links). One nobody read for 180 days ends by itself |
| Not available | In the demo, or where an Owner [switched it off](27-connections-and-data.md#spreadsheet-links) |

### What each row shows
| Column | What it shows |
| --- | --- |
| **Metric** | Its name, how often it is counted (Daily, Weekly, Monthly, Quarterly or Yearly) and how its values arrive, such as "via Web form or Mail". A **Derived Metric** has a sum sign beside its name and says "calculated" instead. A Metric made from a Starter Kit also names it, such as "From People and HR". |
| **Latest** | The most recent value, its period and its on-target label, marked "not approved yet" while it waits for **Approval**. "No values yet" when nothing has arrived. |
| **Change** | The change against the period before, as an arrow and a percentage. |
| **Trend** | A small line of the last 30 periods, on wider screens. |
| **Target** | The target that counts for the latest value's period (without a value, the current period): that period's value in the **Target Series** if it has one, such as "≤ 150 €", else the **Target Range**, such as "≥ 80,000 €", "≤ 5 %" or "40 – 60". "Set for other periods" means only other periods have a target; "No target" means there is none. The on-target label and the colour of the trend line follow the same target, here and in the quick look. |
| **Owner** | The **Metric Owner**, on wide screens. |

**Waiting for a value.** When Ziffr waits for a value from you, the row says "Your value is due 4 Dec", or "Your value is late since 4 Dec" after that day. If you are the **Metric Owner**, an Owner or an Admin, a value someone else owes shows too, such as "Waiting for Anna · due 4 Dec" or "Waiting for Anna and 2 others · due 4 Dec" (red "late since" once overdue). Where Ziffr may not name the person it says "another person". Other Members and Guests never see it. A Question or Task addressed to you reads "Anna asks you" (Guests see a count). "2 open actions" counts other open Questions and Tasks you may read.

**Tags.** Under a name show up to three **Tags**, then "+2". **Tags** above the list offers only Tags of Metrics you may see, each with its count (Archived Metrics count under **Archived** only). Picking two shows Metrics that carry both.

**Search and filters.** The search takes one or more words (all must be found, capital letters do not matter), as plain text up to 100 characters. **Kind** is **Takes values** or **Calculated**. **Updated** is the start of the latest period: **Last 7 days**, **Last 30 days**, **Last 90 days**, **Older than 90 days** or **No value yet**. **Origin** (**Made here** or a Starter Kit) appears only when there is more than one choice; a Guest sees no Starter Kit and no **Origin**. The small **i** beside the search says what the colours mean. Search, filters and sort are in the page address, so you can bookmark or send a filtered list; the other person sees only what they may see.

**Sort** orders the list: **Newest first** (the default), **Oldest first**, **Name**, **Last updated**, **Due date** (late first, then soonest) and **Off target first**. On a computer you can also click the column heads **Metric**, **Latest** and **Target**; click again to reverse.

**Hidden Metrics.** A Metric set to **Hide from lists** (see [Hiding a Metric from lists](12-managing-metrics.md#hiding-a-metric-from-lists)) is not in the list. Its Metric Owner and Workspace Owners see a collapsed block **Hidden (n)** under the list and a **Hidden** entry in the **Tags** choices. Nobody else sees any sign of it.

**On a phone** (under 640 px) each Metric is a card: name, latest value large, change, period and how often. A line appears only when something is off: such as "Too high", **Due today**, "Due 7 Dec" or **Late**. Filters and **Sort** are in a **Filters** sheet; a number on the button counts the filters that are on. The whole card is one tap. **Paste values** is made for a computer; where the phone block is on, a phone says it needs a larger screen.

With no Metrics yet the list says "No metrics yet" and offers **New metric**, **Add numbers from Excel** (drop a workbook with a Ziffr tab, see [Adding values](11-adding-values.md#add-your-numbers-from-excel)) and **Start from a Starter Kit**.

**Above the list** you find **New metric**. It opens one page with three steps, for every kind of Metric: a number people report, a Rating, one worked out from others, or many from a file (see [New metric](#new-metric)). Owners and Admins, and anyone with access to an item, also find **Hierarchies** there (see [Hierarchies](15-hierarchies.md)).
If your fund has shown your company where it stands among its other companies, a card **Where you stand among peers** sits above the list: your own number, your place in one of four steps and, from 7 companies, a rounded middle. It names no other company and shows none of their numbers; if it cannot be shown safely it says only "Not available". How it is made is in [Offered Metrics](16-offered-metrics.md#where-a-company-stands-without-naming-anyone).
Where [Offers](16-offered-metrics.md) are on, numbers other Workspaces of your Organisation offer you are listed below the table under **Offered to this Workspace**, each under the name of the Workspace that offers it. Pressing one opens its [read-only page](16-offered-metrics.md#its-page).

## How colours and arrows work

The same rule holds on every Metric screen, and on dashboards too:

- **Green and red only say whether a value is on target.** A small label next to a value reads "On target" (green) or, when it is off target (red), what is wrong: "Too high" for a Metric where lower is better, "Too low" where higher is better, and "Above target" or "Below target" for a target range with no better side. When a Metric has no target, there is no label. A period with a planned figure of its own (**Targets for single periods**, such as a monthly budget) is judged against that figure everywhere, so the label, the colour and "% of target" agree; other periods are judged against the Target Range. A Widget that shows a Metric by quarter or year judges each quarter against that quarter's target; point at the label to see which target applies (see **Show by** in the Dashboards chapter).
- **Arrows and signs show which way a value changed**, such as ↗ +4.2 %. They are never coloured, because a rise is good for revenue and bad for cost.

The Metrics list repeats this in one line above the table when a listed Metric has a target. Under a widget on a dashboard, the same comparisons appear as a short line: the **Attainment** ("92 % of target"; where lower is better, "64 % below target", see below), then for example "vs prev. ↗ +4.2 %" and "YoY ↘ −1.0 %", or "n/a" when a comparison cannot be made. Point at an entry to see both values it compares. On a large Widget, and when presenting, this line and the label grow with the Widget (see Presenting in the Dashboards chapter). Every percentage change in Ziffr is written this one way: one decimal, a sign, a space and "%".

Every value is written in the Workspace's **Number Style** (see the Workspace settings chapter), with its Metric's unit on the side the Metric says: "118,941 €" in a Workspace that writes 1,234.5, "118.941 €" in one that writes 1.234,5, "$1,200" for a Metric whose unit stands before the number. A negative value has the minus sign in front, the unit too: "−$1,200", "−3.5 %". Chart labels shorten values from 10,000 on, such as "12.3k", "126k €", "$1.2M" or "1.1bn €" (billions).

## A Metric's page

### Read a Metric

1. Open [Metrics](app:/metrics) and click a name, such as **Revenue**.
2. Read the top: the name, its description and its **Tags**. **How it is defined** opens the **Calculation Note**.
3. Read **Overview** for the latest number, the chart, **Comparisons** and **Breakdown**.
4. Use the tabs **Targets**, **History**, **Where used** and **Settings** for more. A Guest sees no **Where used**.

Example: Revenue for November 2026 is 140,351 €, +15.6 % against October 2026. The target from the series is at least 147,896 €, so it shows "Too low" and "94.9 % of target".

A **Derived** badge marks a calculated Metric (**Total** if it [adds up a list of them](12-managing-metrics.md#adding-up-metrics-a-total)). For a Derived Metric, **How it is defined** also writes its formula; if it uses a Metric not shared with you, the page says so instead. On a phone the tabs do not all fit: swipe them sideways. A Metric with no values says so where its chart would be; if you send it in on the web form, the page offers **Record today's value** (**Record a value** for other periods).

If a Metric is not shared with you, its address says "not found", the same as for a Metric that does not exist. Ask its owner to share it.

The round **i** beside the name (**About** and the name) opens a panel with **How it is defined** and plain sentences: how often it is counted, what a second value does, who sends it and when it is asked for, who sees it, unit and decimals, target, your Alerts and Workflow, or "No target, Alert or Workflow yet" with **Add a target**. Right after you make a Metric it opens by itself as **What you set up**. Who is asked is told to the Metric's owner only. Who else sees it is named only to the Metric Owner and the Workspace Owners; everyone else reads that it is shared with them.

A Metric whose values were partly made up, to try a Workspace out while it [holds what goes out](25-workspace-settings.md#hold-what-goes-out), says so above its figures. These numbers are not real, and an Owner can remove them under **Settings > Workspace**.

### The buttons at the top

A Metric's page has one main button, **Record a value** for whoever submits the Metric, then **Pin to Home**, **Analyze**, **Edit** for those who may change the Metric, **Share** for its owner, and the rest in the **⋯** menu. On a phone, **Edit**, **Analyze** and **Pin to Home** are in **⋯** too. On a phone, **Record a value** is a wide button at the foot of the screen, above the tab bar, and stays there while you scroll.

| Button | What it does | Who sees it |
| --- | --- | --- |
| **Record a value** | Opens a form (a slide-over) to type this Metric's value for the current period, or for one of the eleven before it, optionally with a **Breakdown** (**Add a breakdown**). While a request of yours waits, such as last week's, the form starts at the oldest such period among those, marked **asked for**; else it starts at the current one. It goes the way a value sent by your form link does: the Metric's **In-period Aggregation**, **Locks**, **Workflow** (checks and **Approvals**) and **Retention** apply, and the answer is written in plain words, such as "Replaced 100 with 120" or that the period is locked and the value went to the Metric Owner as a proposed correction. The period shows what it already holds. Under the answer, **Undo** takes the value back where it can be (see [Undoing a value](11-adding-values.md#undoing-a-value)). **Note (optional)** saves a few words with the value, saying what is behind it. The same form opens from the box above a closed invite form in a trial; closing it there reads again whether invitations are open ([Invitations that are not open yet](25-workspace-settings.md#invitations-that-are-not-open-yet)). | Whoever submits the Metric (holds a form link for it, or stands in for someone who does) while it takes values on the web form; not for a Derived Metric or an Archived one. Nobody else sees it, Owners and Admins included. In the demo it says so and records nothing |
| **Check in** | On a Rating, the same button says **Check in**. It opens the same slide-over with the period (the current one, or one of the eleven before it, with what it already holds), the question "How is this going, and what changed?", the Scale with a line saying which end is better and each Step (with what it means, on the ready Scales; **Not applicable** apart below, where the Scale has it) and, where notes are offered, the note. The Step and the note are saved together as that period's value, by the same rules as the form link: a period that already has an answer shows it, and the Metric's rule says whether a newer one replaces it or is refused. On a plan without Ratings the slide-over says that no new check-in is taken, and the button stays. |
| **Share** | Gives people or Groups access (see below). | The Metric Owner |
| **Edit** | Opens the **Settings** tab with the **About this Metric** form open (see [the Settings tab](12-managing-metrics.md#the-settings-tab)). On a phone it is **⋯** → **Edit**. | The Metric Owner and Editors |
| **⋯** → **Ask me now** | Sends you this period's **Prompt** for the Metric at once, by your own Connection (such as email or Slack), instead of waiting for the Workflow. A message says where it went ("Sent to you on Slack", with a note when that is not your usual way because the Metric does not accept values that way), why it stayed in the Outbox, or why it could not ask now, such as when it already asked in the last ten minutes. At most once every ten minutes per Metric. A number that is already in for the period is never asked for again: nothing is sent, and the message says "Not sent: the number is already in". | The Metric's owner, when they submit it too |
| **⋯** → **Alert me…** | Opens a panel on the right (on a phone, from the bottom) with your Alerts on this Metric and a form to set another: Ziffr tells you once when the latest value **reaches a share of its target**, **reaches a value** (at or above), **falls below a value**, **changes more than a share** against the period before, or **has no value the day after its Due Date**. Choose a way to be told (your usual way, email, Slack or Telegram) and whether to **Include values not approved yet**; off, you hear only about published or approved values. A kind the Metric cannot give is greyed out with the reason: a share needs a target with a percentage, the Due Date needs a Workflow. The dialog says how many Alerts you hold against the limits (20 in a Workspace, 5 on one Metric) before you hit them. Each Alert can be paused, edited or deleted there. With the preview layout on, it opens as a panel on the right instead of a dialog, with the same content. Not shown in the demo, and not for an Archived Metric. If you have a Personal Webhook, the form also offers **Also send to** with your Webhooks, so a ticked one gets an `alert.fired` message each time the Alert fires (see [Your Alerts](28-your-settings.md#your-alerts)). | Everyone with a sign-in who sees the Metric |
| **⋯** → **Fill past periods…** | Opens one list of the ways to bring a Metric's past values in, easiest first: **Paste or upload a spreadsheet** (opens Paste history for this Metric), **Fill in a template** (downloads a file that lists the periods without a value, to fill in and bring back to Paste history), **Ask my assistant** (the text described next) and **Send from another system** (opens Connections → Coming in → Feeds). Paste and template are offered when the Metric takes the web form and you submit it; the assistant when you submit it at all; the other system also only to Owners and Admins, not in the demo. | Everyone who submits the Metric |
| **Ask my assistant** (in the list above) | Opens a text to copy into your own assistant (one connected to Ziffr that can read where your numbers are) that fills in the Metric's last 12 periods once, from the place you name. It tells the assistant to look at which periods already have a value and never record over one, to show you a table of what it found before it records anything, to record each value through Ziffr's tools, and to stop and ask when a number looks off. It is not a schedule: use [Fill from n8n](12-managing-metrics.md#who-sends-the-numbers) for numbers that keep coming. Ziffr does not run the text, sends it nowhere and gives the assistant no key; what it records is recorded as you, by the Metric's own rules (an unusual value may wait for Approval). The Metric's name, description and **Calculation Note** are in the text as quoted data, which the text tells the assistant never to obey. | Everyone who submits the Metric |
| **Analyze** | Opens the Metric on an **Analysis Canvas** (see [Analyze](19-analyze.md)). | Everyone who sees the Metric |
| **⋯** → **Duplicate** | Starts a new Metric with the same description ([how it works](12-managing-metrics.md#duplicating-a-metric)). | Owners, Admins and Members; not for a Derived Metric |
| **⋯** → **Add to dashboard** | Places the Metric on one of your dashboards as a widget drawn with the default **Widget Template** (a Rating goes on as a Goal tile). Lists the dashboards you own or may edit, and, below them, **New dashboard with this Metric**: it makes a dashboard named for the Metric, puts the Metric on it and opens it (rename it there). | Everyone who may make dashboards (not Guests); a Guest sees the list only, and nothing when they have no such dashboard |
| **⋯** → **Archive…** | Puts the Metric aside, keeping its values and history ([how it works](12-managing-metrics.md#archiving-a-metric)). | Owners, Admins and the Metric Owner, outside the demo; in a demo that visitors may change, for a Metric a visitor made |
| **⋯** → **Bring back** | On an Archived Metric: makes it a Metric in use again ([how it works](12-managing-metrics.md#archiving-a-metric)). | Owners, Admins and the Metric Owner, outside the demo; in a demo that visitors may change, for a Metric a visitor made |
| **⋯** → **Delete…** | Deletes the Metric ([how it works](12-managing-metrics.md#deleting-a-metric)). | The Metric Owner, outside the demo |
| **⋯** → **Who can see this** | Opens a panel on the right that lists everyone who has access, with why: owner, a Share, a Group, a shared dashboard or deck, or sending in values, and who is a Guest or gets an Alert. Below it, the outside recipients of your Release Lists by address (recipients on another Owner's list only as a number) and the Workspaces the Metric is offered to, by name. It shows who has access, not who looked, and it does not list who opens a View Link. | The Metric Owner and the Workspace Owners who see the Metric |
| **⋯** → **Versions** | Shows earlier states of the description and of how it is defined ([how it works](12-managing-metrics.md#versions)). | Everyone who sees the Metric |

**A Feed and a ready-made template.** Owners and Admins can set this up as they create a Metric: in the last step choose **From a system**, then an existing Feed or **A new Feed…**, name it, and, at **Ready-made template**, press **Choose…** if one fits. The panel lists the templates in groups (spreadsheets and tables, CRM, shop and billing, data warehouse, anything else), says what each reads and needs, and searches names and descriptions. **Change** and **Remove** follow once one is chosen. While you have not picked **How often** yourself, choosing a template sets it to what the template needs, and says so; once you have, templates that do not fit stand at the bottom, greyed, with the reason. After **Create**, the download opens. A Metric with no Feed offers the same under **Who submits**, and **Templates** there opens the download again. With **Make a new Feed Key** ticked the file holds the key: do not share it. A template for another period than the Metric's cannot be chosen for it. Not in the demo. If connecting the Feed puts a Metric on a [Starter Kit's](23-starter-kits.md) Workflow, Ziffr names the Workflow; the Approvers there can see the Metric's values.

On [Analyze](19-analyze.md), **Add earlier values** under a question with too little history opens the same dialog with the ways that take pasted or uploaded values.

On a phone, **⋯** stays beside the Metric's name when you may neither change nor share the Metric. The **Fill past periods** dialogs fit the screen: the title and **Close** stay where they are, the rest scrolls inside the dialog, and each button sits under its text.

On the **Settings** tab, an **Accepted values** block shows the range in words to everyone who sees the Metric, how many recorded values are outside it ("3 recorded values are outside the allowed range") and, to the Metric Owner, a note when nobody else could approve a value they send outside it. A Guest does not see the range. Programs read it as `allowed_range` through the API, with the numbers only for a key that may read values.

### Record a value

1. On a Metric you send in, press **Record a value**.
2. Keep the period the form suggests (the oldest one asked for, else the current one) or pick one of the eleven before it.
3. Type the number. **Add a breakdown** and **Note (optional)** are optional.
4. Press **Record the value**.

The answer says what happened in plain words, such as "Replaced 100 with 120", and **Undo** takes it back where it can (see [Undoing a value](11-adding-values.md#undoing-a-value)).

Example: Sara records Revenue for the current month and adds the note "Holiday campaign started."

### Handing a Metric over

Give a Metric to another Member when someone else should look after it.

1. Open the Metric's **Settings** tab.
2. Next to **Owner**, press **Hand over…**.
3. In **Who takes over?**, pick the Member.
4. Press **Hand over**. The page now names the new owner.

| Who | May hand over to |
| --- | --- |
| The Metric's owner | A Member who already sees the Metric (share it first otherwise) |
| Owners and Admins | Any Member |

Guests, Contacts and Access Keys never take a Metric over or hand one over: a program cannot change who owns a Metric. A Member who owns Metrics can't be made a Guest.

What changes:

- The new owner is told through their way of being reached, and not during their Quiet Hours. When an Owner or Admin hands a Metric over, the previous owner is told too.
- The previous owner stays on as **Editor**, so they still see the Metric and can fill in values until the new owner takes that away. If that Share is later taken away, their Derived Metrics, Alerts and Personal Webhooks on the Metric stop.
- Corrections, unlocking, Retention notices and Escalations go to the new owner, and so do the open Questions that waited on the old owner as the Metric's owner.
- Handing over a [Total](12-managing-metrics.md#adding-up-metrics-a-total) closes it: its new owner decides anew whether to open it.
- The Metric stays on its Workflow, which stays with the Workflow's owner. The new owner can choose another Workflow, or ask that owner to hand theirs over.
- The Audit Log records who handed which Metric from whom to whom.

A Metric that a [Feed](06-connecting.md#feeds-numbers-from-other-systems) sends to also has **Expected within** and **Tell me if it is late** on its Settings; see [Add a Feed](12-managing-metrics.md#add-a-feed).

## The Overview tab

The tab is one column: the numbers that matter (the latest value, the change against the period before, and the target with how far you are from it, or **Set a target** where there is none), the open questions and tasks when there are any, the chart with its forecast, the Comparisons, and the Breakdown. Before there is anything to compare, a figure says what it waits for, such as "Shows from the second value." The full list of values is on the History tab.

### The latest numbers

Three figures, in one box:

- **Latest**: the most recent value with its period, "unapproved" while it waits for **Approval**, and its on-target label.
- **Change vs. …**: an arrow and a percentage against the period before, and the difference in the Metric's own unit.
- **Target**: which way is good, and the target that counts for the latest value's period (without a value, the current period). If that period has its own value in the **Target Series**, the box shows it and says so; other periods use the Target Range. "Set for other periods" means this one has no target but others do. Under it stands the [Attainment](#comparisons) of the latest value.

Under the figures stands the newest [Value Note](#value-notes) of the latest value, if it has one, with a link to the period's page; if it has none and you may write one, a link in the **Latest** figure reads **Add note on …**.

### The chart

The chart draws the values over time. A monthly or weekly Metric opens on the **last 12 months**, a daily one on the **last 90 days**; **All** shows every value, and **12 months** or **90 days** goes back. Quarterly and yearly Metrics show everything. The shaded band is the Target Range, a dashed grey line is Ziffr's forecast (drawn where your plan includes the forecast question), a ringed point has a question or task, and [Planned values](#the-targets-tab) after the last value draw as their own dashed line (not judged against the target).

### Ask someone about a value

1. Click a point on the chart (on a phone, tap it).
2. In the box "New Action about" that period, choose **Assign to**: a colleague, or **Me** (see [Asking yourself](14-actions.md#asking-yourself)). Contacts are not listed.
3. Change the suggested question, such as "Why is cost so high in March?"
4. Press **Assign Action**.

If the Metric has a value waiting for Approval, its entry reads as a plain question ("Approve Revenue for Oct 2026: 118,941 €, below target.") and opening it shows the buttons.

The **Question** opens on its own page, where the **Thread** continues (see [Actions](14-actions.md)). Esc closes the box. What you ask also shows on your Schedule under **Asked by me**.

Example: Sara taps November on Cost and asks Mia Hartmann why it went up.

### Comparisons

The **Comparisons** box sets the latest value against earlier spans.

**Attainment** says how far the value reaches its target (the screens write it "92 % of target" or **Of target**), as a percentage where higher is always better. It stands under the target [at the top of the tab](#the-latest-numbers), green when on target and red when off it. It is computed one of two ways, set for the Workspace on **Workspace → General** and changed for one Metric under **Edit details…**. Point at the Attainment to see which:

- **By ratio** divides the value by the target, or the target by the value when lower is better. With a target of at least 10, a value of 5 is 50 %; with a target of at most 10, a value of 5 is 200 %. A ratio means nothing for a target at or below 0, or for a value at or below 0 when lower is better, so there the difference to the target is shown instead, such as "3 € above target", or "6.5 pts below target" for a percentage. This is how Ziffr computed Attainment up to version 0.9.0, and what every Workspace uses until an Owner or Admin changes it.
- **By distance** counts the distance to the target in steps of the target's size. With a target of at least 10, a value of 5 is 50 %; with a target of at most 10, a value of 5 is 150 %; with a target of at least −10, a value of −5 is 150 %. Only a target of 0 has no percentage.

For "higher is better" with a target above 0, the two give the same number.

**Where lower is better** and the target is an upper limit above 0, a share of the target would read the wrong way round (1 against at most 2.75 is 275 % by ratio). So the screens say how far the value is from the limit instead: "64 % below target", "12 % above target", or "on target" when equal. The percentage is the difference divided by the target, whichever method is set, and green or red is as before. You read this under a Widget, at the top of the Metric's tab, in the comparison table, in **Progress against target** and in **Against target**. Attainment itself does not change: charts of **Attainment of target, %**, Alerts on a share of target, the API and the assistant connection still use the percentage computed by the method.

A Widget on a dashboard shows the same Attainment in the strip under its value. **Target** in the Widget's **Comparisons** menu shows or hides it there, apart from the periods (see [Dashboards](17-dashboards.md#comparisons)).

Below is one row per **Comparison** that fits the Metric's period: written out: "vs previous period", "vs yesterday", "vs last week", "vs last month", "vs last quarter", "vs last half-year" and "vs last year" (a monthly Metric has no day or week row, a quarterly one has the previous period, last quarter, last half-year and last year, and a yearly one only last year, which is its previous period). The short forms DoD, WoW, MoM, QoQ, HoH and YoY stay in the Comparisons menu of a widget and in exports. Quarters and half-years start from the Workspace's fiscal year (**Workspace → General**), so with a year that starts in April, QoQ in May compares April and May with January and February. Each row shows the two periods compared (headed **Periods compared** on a wide screen) with their values, the change, and the change in percent; each figure stays on one line, and on a phone the two spans stand under the comparison's name and its change. When a comparison cannot be made, the row says why, such as "No values for the earlier span", or that the Metric does not combine into longer periods (its Aggregation is "Does not combine").

Two buttons choose how spans longer than the Metric's period are compared:

| Option | What it does |
| --- | --- |
| **To date** | The current span so far against the same span before. A monthly Metric in mid-quarter compares this quarter's months so far with the same months of last quarter. |
| **Full periods** | The last complete span against the one before. |

### Breakdown

A **Breakdown** splits one value into labelled rows, such as revenue by country. The box shows the rows of the latest period that has one, largest first, each with a bar measured against the largest. Buttons above it switch between the last six periods with a Breakdown.

When the rows add up to the total, each row also shows its share of it. When they do not, a note says so: the total stays the Metric's value. Rates, for example, never add up. With no Breakdown yet, the box explains how to send one: add rows on the form, or send one line per row, such as "Germany 61,200".

A row can be a **part** of another row of the same Breakdown, such as a city of a country: paste a third column headed **Parent** with the name of the row it belongs to (see **Breakdown (optional)** below), or send `parent` with the row through the API. A Breakdown may go down 4 levels and hold 200 rows, every name is used once, and a row cannot be a part of itself or of its own parts; Ziffr refuses a list that breaks one of these and says which row is the problem. This box shows the rows at the top, which are the ones that add up to the value; a View Design's **tree** mark (see **Dashboards**) draws every level.

## Pin to Home

1. Open a Metric.
2. Press **Pin to Home** (on a phone, in the **⋯** menu).

The Metric joins your [Key Metrics](02-getting-started.md#home) on Home. **Unpin from Home** takes it off.

A pinned card on Home has its own **⋯** menu:

- **Show as** changes how that card draws the number. **Automatic**, the usual choice, lets Home pick. The other choices are the views that fit the Metric: a number, a line, bars, a gauge (where the Metric has a target) and **Is it unusual?** (once there is enough history). If your choice stops fitting, for example because the target was removed, the card draws as Automatic. The choice is yours alone, is the same on your phone and computer, and goes when you unpin. A Goal has only its Goal tile, so there is nothing to choose.
- **Open Metric** opens its page, as a click on the card does.
- **Quick look** opens the Metric's [quick look](#take-a-quick-look-without-leaving-the-list) beside Home.
- **Unpin** takes the card off your Home. On the card two Goals share, the menu names each one.

Example: pin **Revenue** and it shows on your Home with its trend.

- Home shows up to six cards. You can pin up to seven Metrics per Workspace when two of them are Ratings (the first Rating checked in weekly and the next share a card). With six cards, Ziffr asks you to unpin one first.
- Pins are yours only and give nobody sight of anything. A Metric you may no longer see leaves your Home.
- A Rating can be pinned where your plan includes Goals; one pinned earlier stays.
- No pin button on Archived Metrics, for Guests or in the demo (the demo shows fixed pins, without the card menu).

## New metric

### Create a Metric

1. Open [Metrics](app:/metrics) and press **New metric**.
2. **1 Measure.** Type the **Name** (when you came from one of the examples on an empty Home, it is already filled in). Choose **Format**, **Unit**, **How often**, **Which way is good** and, if you like, a target. Press **Next**.
3. **2 Describe.** Say what the number is and how it is counted, if you like. Press **Next**.
4. **3 Get numbers.** Keep **Someone sends it** (you are chosen to start with) or choose another of the four ways. Open **More options** only if you need them.
5. Press **Save and send** (or **Save** when nothing is to be sent) for **Someone sends it**, **Create and connect** for a system, or **Next** for a spreadsheet (see [From a spreadsheet file](#from-a-spreadsheet-file)). When people send the value, a box is ticked: **Ask me every month** (the word follows the period; when others send it too, it names them). Under it: the first request goes now, then on the named day and time, and by which way when you are the only sender. That first request is for the period that just ended; it is not asked for again, and the named day is for the next one. Saving puts the Metric on a plain Workflow of your own for that period, made if you have none; **Change** opens it. Untick it and nobody is asked and no Workflow is made; values can still be entered on the Metric's page. The people named still get their invitation, but no request, also when they join later, until the Metric follows a Workflow. If you may not make a Workflow, or a limit stops it, the Metric is still saved and its page says nobody will be asked. A Workflow you choose under **More options** wins: the box is then **Ask me now, when I save**, which only decides whether you are asked at creation. A spreadsheet, a system or a Feed, and a calculated Metric, have no box: Ziffr never asks anyone on its own for their values, neither when you save nor on a Workflow's days, and sends no reminder. You can still ask yourself with **Ask me now**, or send an Update Request. Where only your own connected spreadsheet fills the Metric and others submit it too, you alone are not asked; they still are.

**Back** keeps everything you typed. Nothing is saved until you press the button in step 3. If a required field is missing, Ziffr takes you to its step.

### Connect a spreadsheet or a system

### From a spreadsheet file

Choose **From a spreadsheet** and press **Next**. Nothing is saved yet.

1. **Choose the file.** Drop an Excel, CSV or OpenDocument file, or press **Choose a file**. It stays on your computer.
2. **Show the number.** Ziffr asks **Is this your <name>?** and marks what it found. If it is wrong, click the cell with the newest value in the table above. If the row also holds months that are not over, say which to take. **Something looks wrong?** holds the settings you rarely need.
3. **Check and save.** You see every value with its period. **Save metric and N values** creates the Metric and records them. **Back** goes one step back, and leaving saves nothing.

**No file yet? Save the metric and add the file later** makes the Metric without values. **Use a live Google Sheet instead** is for Owners and Admins.

### Connect a system, or a spreadsheet later

After **Create and connect** you stay on the page: it says that your Metric is created, and you connect it there. The Metric is kept even if you leave.

- **From a spreadsheet, A file.** The same three steps as above.
- **From a spreadsheet, A live Google Sheet.** Owners and Admins connect a Google Sheet (not in the demo).
- **From a system.** Owners and Admins choose a Feed or name a new one. The key is shown once, next to the template downloads and the **Send values** code. Members choose an existing Feed, or ask an Owner or Admin. The page says **Waiting for the first number …** and changes when it arrives; **Check** looks at once.

**Later** and **Open the metric** leave. Until the first value arrives, the Metric's page shows **Connect it** to those who may connect it.

| Step 3 choice | What happens |
| --- | --- |
| **Someone sends it** | The people you pick get a form link and a request for each period. |
| **From a spreadsheet** | The Metric is made with you as its Submitter, so an Excel file or Google Sheet can then send its values. |
| **From a system** | A Feed sends the values: a CRM, a workflow tool or a database. Owners and Admins can make the Feed here; Members choose an existing one, or ask an Owner or Admin. Not in the demo. |
| **Calculated from other Metrics** | A [formula](12-managing-metrics.md#calculated-from-other-metrics) or the total of a group. Nobody is asked. The name, unit, period and description you typed are used. |

The Metric's page opens with "Metric created. It has no values yet." and one sentence saying what happened: who got a form link and a first request and how, that nobody submits it yet, or that nothing was sent because this Ziffr sends no email. In the demo the note ends with **Go to Replies**.

Example: Northwind wants to count complaints. Sara types the name "Complaints", keeps **Number**, chooses **Lower is better**, sets **Target to** to 5, presses **Next** twice and then **Save and send**.

You can change everything afterwards, except the period once there are values or targets.

### A Metric fed by a spreadsheet file

Its page leads with **Upload a new file** instead of **Record a value**. Drop the new file: Ziffr finds the place again and shows the check. Where a period already has a value and the file holds another, you see the old and the new number side by side before anything is replaced. To type one figure yourself, choose **Correct a value by hand** in the ⋯ menu. A Metric fed by a Google Sheet or a system has no upload button; its page says who sends the values, and the same menu entry corrects one.

### Start from an example

1. In step 1 of **New metric**, press **an example** under **Start from:**.
2. Search, pick a category or the **Business** or **Personal** tab, then click a card.
3. Check the filled-in steps and press **Save and send** (or **Save**) in the last one.

The Metric is yours and does not follow later changes to the catalog.

The catalog also holds the entries of the Starter Kits your Workspace added. Such an entry can fill in **How it is defined** and can carry Tags, shown as small chips on its card; the Metric gets them. If a Tag limit kept some off, the Metric's page says so.

Owners and Admins also see **a Starter Kit** under **Start from:**, and **a file with many Metrics** (see [Create many from a file](11-adding-values.md)). Tick Metrics of an added [Starter Kit](23-starter-kits.md) and press **Make Metrics**. Only those, and what a calculated one needs, are made. One you have says **Already made** and you are asked before a second is made. Other names that a Starter Kit gives are skipped where another Metric uses them ("Some other names were left out…").

**Suggestions as you type.** After two letters, up to five suggestions show under the name: **You already have** (opens it, so you do not make it twice), **From the catalog** (fills the form) and, for Owners and Admins, **In a Starter Kit you have added** (opens the kit with the Metric ticked). Short forms work: "csat", "cust sat", "mrr", "nps", "churn", and capitals and accents do not matter. Use the arrow keys and Enter; Escape closes the list. Enter with nothing chosen saves as usual.

**Who can create.** Owners, Admins and Members. Guests create nothing; with nothing shared, their list says "Nothing has been shared with you yet". Where the Workspace has a **Workspace Limit** (see [Installation settings](29-installation-settings.md)), from 90 % the form shows "This Workspace holds 48 of 50 Metrics." At the limit, creating waits until a Metric is archived or the limit rises; values keep arriving. Guests see neither, and no **New metric** or **Paste values**.

### Finding a Metric in the catalog

| Option | What it does |
| --- | --- |
| **Search** | Finds catalog Metrics by words in their name, description, **Calculation Note** or unit, such as "churn", "margin" or "tickets". |
| **For** your industry | Shows only the Metrics written for your kind of business. It appears once your Workspace has a **Workspace Profile** with an industry (see [Workspace settings](25-workspace-settings.md)). |
| **All** | Shows the whole catalog. |
| A category, such as Finance | Shows only that category. Click it again to show all. |

The category chips are buttons: the one that is pressed is filled. Each card shows the Metric's name, what it counts, its period, which way is good and its target. Click or tap a card to fill the form in and close the panel. If nothing matches, try another word or close the panel and write your own. On the page for a Starter Kit, a path at the top (**New metric**, then the page) takes you back one step.

### The form

The page has three steps, shown at the top: **1 Measure** (name, format, unit, how often, which way is good and an optional target), **2 Describe** (**Description**, **How it is defined** and **Other names**) and **3 Get numbers** (the four ways, with **More options** folded). The panel on the right says that you become the **Owner**: "The owner keeps the description up to date and accepts corrections to its values." **Cancel** goes back to the list. Under **In lists** in **More options**, **Hide from lists** keeps the Metric out of lists and pickers while calculations can still use it (see [Hiding a Metric from lists](12-managing-metrics.md#hiding-a-metric-from-lists)). It is ticked already when the Metric Catalog entry you picked comes from a Starter Kit that hides it.

**What do you want to follow?**

| Field | What it does |
| --- | --- |
| **Name** | What everyone will call it, such as "Customer satisfaction". Required. |
| **Description** | What the number is and why it matters. Would a new colleague understand it? |
| **How it is defined** | The **Calculation Note**: exactly what counts and what does not, where the figure comes from and which adjustments are made. For annual recurring revenue, say what happens to one-off fees, discounts and contracts that have not started. Optional, up to 2,000 characters; line breaks are kept. |
| **Other names** | The other words people use for this Metric, such as "kcal" or "Kalorien", in any language. In step 2, write one per line: at most 10, each at most 60 characters. A name listed twice, or the same as the Metric's own name, is kept once or left out. Optional. They are part of the Metric Description: only people who may see the Metric can get them, each change is in the Metric's **Versions**, and they are never on a View Link, in a Snapshot or in a Starter Kit. **Duplicate** and the Metric Catalog do not bring any. |
| **Format** | **Number**, **Money** or **Percent**. Choosing **Money** fills in the unit of the Workspace Profile's currency: "€" after the number for euros, "$" before it for dollars, otherwise the currency's code before it, such as "CHF ". You can change it. A Percent Metric's values are numbers such as 12.5, not 0.125. |
| **Unit** | What stands next to the number, such as "€", "$", "d", "pc" or "%". Any text up to 20 characters; leave it empty for plain numbers. |

**How often** (step 1) **and who sends it** (step 3)

| Field | What it does |
| --- | --- |
| **How often** (the Period) | **Daily**, **Weekly**, **Monthly**, **Quarterly** or **Yearly**: one value per period. Quarters and years start from the Workspace's fiscal year (**Workspace → General**), so with a year that starts in April, Q1 is April to June. The period cannot change once the Metric has values, or targets or projections on its Targets tab. |
| **Who submits** | In step 3, choose **Someone sends it** or **From a system**. Under **Someone sends it**, the people who send in its values, members and Contacts alike, show as small chips with a cross to remove them; **Add people** opens a search field over everyone else, so it works with five people or five hundred. Each one gets a personal form link for this Metric and a first request for the value (nobody with the **Ask me every …** box unticked; with a Workflow chosen, you only with **Ask me now, when I save** ticked). Owners and Admins can also add new people by name and email (**Add another person** for more); a line under each says what happens when you save: asked, invited, or written down and asked later. Who is not asked yet shows on the Metric's page under **Who submits**, to its owner and Editors, and the confirmation after saving says why. You are chosen to start with; a copy starts with the original's Submitters. Under **From a system**, choose one of the Workspace's [Feeds](12-managing-metrics.md#who-sends-the-numbers): it sends through the API, which this turns on, and is never asked for a value. Once a Metric has a Feed or a connected spreadsheet, or was made for a spreadsheet or a system, adding a person asks nobody either. With no Feed yet, the card says so and, for an Owner or Admin, links to Connections → Coming in → Feeds; others are told an Owner or Admin must set one up. The n8n and Zapier files need the Metric to exist first. |

### Who joins as what

Someone you add by name and email is invited to the Workspace. A colleague, with an address at the company domain of the Owner's proven sign-in address (never a free-mail domain), joins as a [Member](26-members-and-access.md). Anyone else joins as a Guest. The line under each person says which ("Ben will join as a Guest"), and so does the confirmation after you save. Outside a trial they are asked at once through their own form link, whether or not they have accepted. In a [trial](25-workspace-settings.md#on-a-ziffr-that-offers-trials), a person who is not a colleague is invited once the Owner's first value is there. If an invitation could not be emailed, the confirmation says so; send it again under **Members and Groups**.

**Which way is good and the target** (step 1)

| Field | What it does |
| --- | --- |
| **Which way is good** | The **Polarity**: **Higher is better**, **Lower is better** or **Closer to target is better**. |
| **Target from (optional)** | The lower end of the Target Range. Leave it empty for no lower end. |
| **Target to (optional)** | The upper end. Leave it empty for no upper end. |

**More options**

A folded section below Target. Opening it shows the fields below; leave it closed and Ziffr uses the defaults named in the table, which is what the form always used. While it is closed, its heading names every value that is not the default, such as "2 decimals · Aggregation: Average". It opens by itself when a Metric you duplicate, or one from the Catalog, has values that are not the defaults, and when a value in it is not valid.

| Field | What it does |
| --- | --- |
| **Stands** | Whether the unit stands **after** the number ("1.200 €", "12 d", with a space) or **before** it ("$1,200", without one; a unit such as "CHF " keeps the space it ends with). |
| **Decimals** | How many digits after the decimal point, from 0 to 4. A line under Format and Unit shows how a value will read, in the Workspace's Number Style. |
| **How a period's value is made** | What the period shows when more than one value arrives for it (the **In-period Aggregation**). See [Two different questions](#two-different-questions). |
| **How periods add up** | How the periods of a Metric combine into a **longer period** (the **Aggregation**), for comparisons such as QoQ or YoY and for Widgets shown by quarter or year (**Show by**, see the Dashboards chapter): **Sum** (counts and amounts, such as revenue or deals), **Average** (levels, such as a score or a delivery time), **Last value** (stocks, such as a balance or headcount) or **Does not combine** (rates and ratios). It never looks inside one period: that is **How a period's value is made**, see [Two different questions](#two-different-questions). With **Average**, read [Average of averages](#average-of-averages). |
| **Sources** | The ways values may arrive: **Slack**, **Mail**, **Telegram**, **Web form** and **API and Feeds**, and **Teams** where [Microsoft Teams](27-connections-and-data.md#microsoft-teams) is set up and **WhatsApp** in the [WhatsApp preview](27-connections-and-data.md#whatsapp). All are ticked for a new Metric, so each Submitter can use what suits them. A value that arrives another way is refused. In the demo, Slack and Mail are marked "(played in the demo)": nothing is really sent. |
| **Attainment** | How the percentage of target is computed: **As the workspace** (the default, set on **Workspace → General**), **By ratio** or **By distance**. See [Comparisons](#comparisons). |
| **Ask for a note** | When Ziffr asks whoever sent only a number what is behind it: **Always** (the default), **Only when off target or unusual** or **Never**. See [Asking for a note](#asking-for-a-note). |

Defaults: the unit stands where its sign suggests (before a "$", after a "%" or "d"), **Decimals** 0, **How a period's value is made** is Last (the newer value replaces the older), **How periods add up** is Sum, all **Sources** are ticked, **Attainment** follows the Workspace, and **Ask for a note** is **Always**.

**Everything else from the Metric's page.** Below these, **More options** also holds what you would otherwise set after creating the Metric. All of it is optional, and each follows the same rules as on its page.

| Field | What it does |
| --- | --- |
| **Target value (exact)** | One number as the Target. Fill in this, or **Target from** and **Target to**, not both. |
| **Lowest accepted** and **Highest accepted** | The Allowed range: a value outside it waits for approval first. |
| **Tags** | Separate them with commas. |
| **Accepts forecasts for future periods** | Lets values be sent for periods still to come. |
| **Workflow** | The path values take each period. It also decides which values count as unusual. |
| **Stand-in for …** | Who answers for a Submitter who is away, one choice for each person who sends values. |
| **Figure the Feed … brings** | Which figure of a Feed this Metric takes, when the Feed brings several. |
| **Targets and planned values by period** | Paste one period and number on each line. |
| **Who can see it** | Share with people and Groups, to view or to edit. |
| **Offer to other Workspaces** | Where your Organisation allows it, with the same three switches as on the page. |
| **How long values are kept** | Retention. A choice that deletes asks you to type the Metric's name. |
| **For you** | **Pin to Home**, **Add to dashboard** and **Alert me**. |
| **Owner** | Hand the new Metric to someone else; you stay on as Editor. |

It is all or nothing: if one of these is refused, the form says why, keeps what you typed, and no Metric is created and nobody is asked for a value. Everything is in place before the first request for a value goes out.

A calculated Metric, a Total and a Rating have their own **More options** in step 3, with the settings that apply to them:

- **Calculated**: also **Unit goes**, **How periods add up** and **Attainment**.
- **Total**: also **Decimals**, **Attainment** and **Hide from lists**. Its unit, format and **How periods add up** come from the Metrics it adds up.
- **Rating**: also **Values arrive by**, **How a period's value is made**, **Ask for a note** and **Hide from lists**.

Nobody sends values to a Calculated Metric or a Total, so they have no Workflow, Stand-in, Feed figure, Allowed range or forecasts. A Rating has no exact target, offers or Alert.

#### Two different questions

Two settings sound alike and answer two different questions. Do not mix them up.

**1. How is a period's value made?** That is **How a period's value is made**, the **In-period Aggregation**. It works inside one period. Every value that arrives is kept as a **Raw Record**; the number the period then holds is its **Period Figure**. Example: Revenue is counted by the month, and a second value for March arrives.

- **Last** (the newer value replaces the older): March shows the newer one.
- **Sum** (all values are added up): "three deals", then "two more": March shows 5.
- **Average**, **Min** or **Max**: March shows the average, the lowest or the highest of all the values.
- **First** (a second value is refused): March keeps the first one.
- **Last, every value kept**: both are stored, and March shows the newest one.

**2. How do the periods add up into a longer period?** That is **How periods add up**, the **Aggregation**. It works across periods and never looks inside one. Example: the quarter that Jan, Feb and Mar belong to.

- **Sum** (Revenue): the quarter is Jan + Feb + Mar.
- **Average** (a score): the quarter is the average of the three months.
- **Last value** (headcount): the quarter is March's value.
- **Does not combine** (a rate): there is no quarter figure.

So keeping every value with **Last** does **not** average or add the values of a period, and **How periods add up** does not decide what a period's value is. Each period has one figure first (by **How a period's value is made**); only then do the periods combine.

#### Average of averages

When **How periods add up** is **Average**, the quarter is the plain average of the three monthly figures. A month with 100 readings counts the same as a month with 3: Ziffr does not weight them, so it is not a weighted average. If that is wrong for the Metric, choose **Sum** and add a count Metric, or make a Derived Metric. The form says this under the field.

#### Folding while a period is open

So that a period with very many readings stays fast, Ziffr keeps its newest readings and folds the older ones into one summary (their sum, count, lowest, highest, first and last), so the figure stays exact. The trade-off: a folded reading cannot be taken back on its own. Undo works on a reading that is not folded; after that, a wrong figure is put right with a **Correction**. The form says this under the field.

The choices for **How a period's value is made**:

| Choice | What happens to a second value | Good for |
| --- | --- | --- |
| **First: a second value is refused** | It is refused; the first value is final. | Numbers that must not change once given. |
| **Last: the newer value replaces the older** | It replaces the first. The first is kept as a **Superseded Value**. | Figures reported again in full, where the latest report wins. |
| **Sum: all values are added up** | It is added to the first. Values that arrive at the same moment all count. | Counts reported in pieces: "3 deals", then "2 more". |
| **Average: the average of all values** | It is kept, and the period shows the plain average of all its values. | Readings of the same thing, such as a temperature or a daily score. |
| **Min: the lowest of all values** | It is kept, and the period shows the lowest one. | A floor, such as the lowest stock level. |
| **Max: the highest of all values** | It is kept, and the period shows the highest one. | A peak, such as the most visitors at once. |
| **Last: every value is kept, the newest shows** | It is stored as one more value for the period. The period's figure, on every chart, comparison and Widget, is the **newest** one; the older ones are not averaged or added in. They stay in the record: **Download values** has a row for each, and so does a Widget's History panel. | When you want a full record of every report, and the newest one is the answer: for example, a status that is reported several times in a month. If you want the pieces to count together, use **Sum**. |

A Rating offers only **First** and **Last: the newer value replaces the older**, one check-in per period.

**After a Correction, Average, Min and Max start from the corrected figure.** A [Correction](11-adding-values.md#locks-and-corrections-on-a-metric) replaces the period's figure, and from then on that figure counts as one value, not as all the values it was made from. Example with **Average**: a period gets 10 and 20, so it shows 15. A Correction sets it to 18. A later value of 30 gives 24, the average of 18 and 30, not 22, the average that would count 18 twice. **Min** and **Max** work the same way: the values from before the Correction no longer count.

You can change the choice later. Every figure already recorded stays as it is, locked and approved ones too. From the next value on the new way applies, and in a period that already has a figure, that figure counts as one value.

#### When a running total counts

A running total adds up the pieces of one period before it is final. It happens with **Sum** and a [Workflow](13-workflows.md).

1. Choose **Sum** under **How a period's value is made**, and attach a Workflow on the **Settings** tab.
2. Record a value. The answer says it was "added to the total so far; it becomes final after" a date.
3. The period page shows **So far, not final yet**, and the History tab marks the period **so far**. **Latest** on the Overview tab and the Metrics list stay empty of it until it is final.
4. Once the period has ended, you can [close it](13-workflows.md#close-the-period) to finish sooner.

Example: Northwind counts orders as they come in. "Orders taken" is a Sum with a monthly Workflow. Orders recorded in December show as so far until the run after the Due Date.

| Rule | What happens |
| --- | --- |
| Before the Due Date | Values add up. There is no check, Approval, publishing or lock yet. The Submitter is not asked again once a value is in |
| After the period ends | It still takes values that name it or answer its request. A value that names no period counts in the running one |
| First run after the Due Date | The total is checked, approved where needed, published, and locked where the Publish step locks. This never happens before the first run after the period has ended |
| A value added after that | It adds to the total, which is checked again |
| Alerts | An [Alert](#a-metrics-page) that a total **reaches** a value or a share of its target tells you at once. **Falls below** and **changes more than** wait for the final total |

Where the Workflow has a **Check** or **Approve** step, fewer people hear of a total early: the Metric Owner, the Workflow's Approvers and, for a message in Ziffr, anyone who ticked **Include values not approved yet** on the Alert. A Personal Webhook hears early only for the Metric Owner and the Approvers. Everyone else is told once the total is final, if it still reaches the value.

A Metric with no Workflow has no Due Date: each value counts as it arrives.

What is replaced, kept and undone is on one page: [How your numbers are kept](31-how-your-numbers-are-kept.md).

## Forecasts: values for periods still to come

A forecast is a value for a period that has not begun. Turn it on per Metric, for example when your sales lead gives next month's expected orders.

### Allow forecasts

1. Open the Metric's **Settings** tab and press **Change** next to **Forecasts**.
2. Tick **Accepts forecasts for future periods**.
3. Save.

It is off unless you turn it on. A calculated Metric or a Total does not have it.

### Give a forecast

1. Press **Record a value**.
2. Under **Period**, pick a period marked "(forecast)". You can go up to 8 periods ahead.
3. Type the number and press **Record the value**.

The answer says it was recorded "(a forecast)". The History tab and the period page mark it **Forecast**. Give it again to replace it; the earlier one stays in the history.

You can also give one through a Feed, the API or an assistant, or by naming the period in a reply or on a form link. You can enter one for the person who submits the Metric, as a filled-in value. A note given with a forecast stays with it, shown under its value.

### What a forecast is not

| Question | Answer |
| --- | --- |
| Is it judged against the target? | No. It does not count in dashboards or calculations, also once its period is over |
| Are you still asked for the period? | Yes. A period with only a forecast still counts as missing its value: it is asked for and reminded, a missing-value Alert applies, and Feeds and the file for pasting history still ask for it |
| Does it start anything? | No Workflow, check, Alert, Tell step or Webhook. It is never published or locked. Those follow the actual |
| What replaces it? | The first value you give once the period has begun, also after it has ended, whatever the Metric does with a second value. A locked period stays locked |
| Never replaced? | It stays marked **Forecast** and counts nowhere |

- On the chart it is a dotted line, "Given forecast" in the legend. With no actual values yet, the chart does not draw.
- A forecast outside the **Allowed range** is not refused: it waits for approval and shows as no forecast until then. When you change the range, the next daily run checks forecasts of periods that have not ended; ended ones stay as they are. The Metric's page says so. Approved, it appears; sent back, it is deleted and the one before it stands again. The approver decides in Ziffr or by replying to the Approvals message; there is no one-click link. Once somebody approved it, its sender can no longer undo it. Guests are not told the waiting figure or the range.
- A Question, a Correction or a corrected value can name a later period only where forecasts are accepted, and no more than 8 periods ahead.
- Downloads mark forecasts. A Workspace Export marks them too, and an import restores them as forecasts. It leaves out, and counts, any other value of a period that has not begun.
- The form opened from a link does not show a forecast as the period's value.

This is not the same as **Planned values** on the Targets tab, which stay plans and never become the Metric's values.

## The Targets tab

Three things on a Metric sound alike and are kept apart on the screen:

- **Target** (**Settings**, **How it is shown and judged**, **Edit**): what you want. Give one exact **Target value**, or a lowest (**From**) and a highest (**Up to**). Values inside it show green, outside it red. An exact target is shown as "= 100"; a value of exactly 100 is "On target", anything else is off target and its Attainment is measured against 100.
- **Accepted values** (**Settings**, **Accepted values**, **Set** or **Change**; for the Metric Owner): use this to catch typing mistakes. A value outside **Lowest accepted** and **Highest accepted** waits for an Approval first. It is not a target and judges nothing.
- **Planned values** (this tab): numbers you expect for future periods. They never count as real values, are never judged green or red, and are drawn on the Overview chart as a dashed line after the last value, with the legend entry "Planned values".

On this tab there are two cards, one under the other, each with its own title and a count beside it ("12 periods" or "None yet"). Click a card's title to fold or open it; a card with rows is open, and an empty **Planned values** card starts folded. Unsaved edits stay when you fold a card. **Targets for single periods** is for a period with a target of its own, such as a monthly budget: the Metric's **Target Series**, which replaces the Target for that period. **Planned values** is for the plan or forecast you expect for the future: the Metric's **Projections**.

The Metric Owner and the Metric's **Editors** change this tab. Everyone else sees a plain table of periods and values in each card. A Derived Metric has no Target Series of its own. A formula can read the targets set here: see [Reading a target](12-managing-metrics.md#reading-a-target).

Each card has the same controls, in a row above its table:

| Option | What it does |
| --- | --- |
| **Add row** | Adds a row for the next period. Choose the month, the day, or for a quarterly or yearly Metric the quarter or year by its name ("Q3 2026"), then type the value. Numbers are read as everywhere in Ziffr, with your Workspace's Number Style settling `1.500` ([How Ziffr reads a number you send](06-connecting.md#how-ziffr-reads-a-number-you-send)). |
| **Paste from a spreadsheet** | Opens a box for two columns copied from a spreadsheet: period and value. Ziffr shows how many rows it read and which lines it skipped. **Add … to the table** puts them in the table; a row for a period already there replaces it. |
| **✕** on a row | Removes the row. A saved one is removed after you confirm. |
| **Save … changes** | At the right end of that row. Saves the changed rows. Rows without a period or a number are pointed out and not saved. |

### Open questions and tasks

**Open questions and tasks** lists up to three Actions that are still open, newest period first, each with who it is assigned to; it is not shown when none is open. **All questions and tasks** opens the History tab.

## The History tab

**Latest values** lists the last 12 values, oldest on top:

| Column | What it shows |
| --- | --- |
| **Period** | The period the value is for, marked "unapproved" while its value waits for **Approval**. Click it to open the [period's page](#a-periods-page). |
| **Value** | The value. A corrected value shows the earlier one struck through, marked "corrected". A value marked "pasted by …" came from [a paste](11-adding-values.md#paste-values-from-a-spreadsheet), and the name says who pasted it. A value marked "imported" is an **Import**: a **Feed**'s value for a past period, or a pasted one recorded as history, without the Unusual Value check. It counts at once, unless the Workflow approves every value and it is for the period being closed or later. |
| **From** | The Source it arrived through, such as Web form or Slack. For a value from a program, also the name of the **Access Key** or **Feed Key** it used. |
| **Submitted by** | The person, Contact or Feed who sent it. A value that someone else entered for them (see [Filling in a value for someone](11-adding-values.md#filling-in-a-value-for-someone)) says "entered by" and the name of who typed it; a Guest is not told that someone entered it. A value that came in with a [Workspace Export](25-workspace-settings.md#from-a-workspace-export) shows the name the file gave, with "(imported)" after it, and the name of who entered it, if the file had one; Guests do not see these names. |

Where one of these periods has a [Value Note](#value-notes), the table has a **Note** column (on a narrower screen the note stands under its value) with the newest note cut to a few lines; **Read in full**, or **2 more**, leads to the period's page.

A Derived Metric and a [Total](12-managing-metrics.md#adding-up-metrics-a-total) have no values sent to them, so they have no such table. Where a period of theirs has a note, or you may write one, **Latest values** lists the last 12 periods with their value and note instead. If you submit values for the Metric on the web form, **Paste history** beside the heading opens [Paste values](11-adding-values.md#paste-values-from-a-spreadsheet) for this Metric.

**Questions and tasks** lists every **Action** on this Metric that you may read, with its status (**Open**, **Answered**, **Done** for a finished task, or **Closed**), its period and its **Assignee**. Click a row (or move to it with Tab and press Enter) to open its Thread right there: who asked whom, every reply with its author and time, "via" and a name where it came through a Webhook or a key, and any proposed figure. If you asked, are the Assignee or own the Metric, you can reply in the same place while the question or task is not closed. **Open the question page** (for a task, **Open the task page**) under it leads to everything else, such as accepting a proposed figure, marking a task done or closing. With none yet, the tab reminds you to click a point on the chart.

### A period's page

Click a period on the History tab, or **Open this period** after clicking a point on the chart, to open one Metric's page for one period, such as `/metrics/churn-rate/2026-03-01` (a month may also be written `2026-03`). The Metric's name on it leads to the Metric, and on a phone it is large enough to tap with a thumb. The page shows:

- the Metric, the period and its state (for example **Locked** or **Waiting for Approval**), with the value in large figures; after a Correction, the value it was submitted as is struck through;
- **History**: every step of that period's value in order, with the person, the channel and the date: submitted, entered by someone for the person ("Entered 42 by Ben for Sara"), replaced by a newer value, changed (a figure that further values were added into shows what it became, and who added where Ziffr still knows it), a Correction proposed, accepted or declined, approved, sent back, published, locked, unlocked with its reason, and [undone](11-adding-values.md#undoing-a-value), with who undid it and when. A replaced value is struck through, and a value entered for someone that they replaced stays in the list with who entered it;
- **Fill in for …** under the value, for those who may (see [Filling in a value for someone](11-adding-values.md#filling-in-a-value-for-someone));
- **Notes**: the period's [Value Notes](#value-notes), where they are written and changed;
- **Consolidate readings**, for the Metric's owner, Admins and Owners, when the period still holds loose readings: it says, for example, "31 readings in December become 1 figure: average 80.3", what stays readable (first, last, lowest, highest, how many readings, their sum) and, for a period that is not over, that later readings start counting again from the figure. **Consolidate…** asks once and then folds the readings; the figure does not change, nothing is sent to anyone, and the Audit Log records it. A folded reading cannot be taken back on its own, so Undo is no longer offered for it: if the figure is wrong afterwards, propose a Correction. It is not offered while the period waits for Approval or after its value was rejected, and a reading that arrives after you looked is not folded unseen (you are asked to look again);
- **Threads**: the Questions and tasks about the period that you may read, each with its first message and how many replies follow. Click one to open and answer it.

You see the page only for a Metric you see. A Thread you may not read, and the Corrections proposed in it, are left out, as if there were none.

### Value Notes

A **Value Note** says what is behind one period's value, such as "Two trade fairs fell into October." It never changes the number. Everyone who sees the value can read it, and nobody else; a Guest reads no names in it, neither of whoever wrote it nor inside the words. It is not the Calculation Note (how a Metric is calculated) and not a Thread (a Question or Task and its replies).

**Write a note**

1. Open the period's page.
2. Under **Notes**, press **Add a note**.
3. Type up to 1,000 characters and press **Save note**.

The note shows with your name and the date. A small filled square marks its point on the chart.

**Change or take away a note**

1. Press **Correct** to replace the words. The line then says "corrected by" and the earlier words move to **History of the notes**.
2. Press **Remove**, then **Remove note**, to hide the words. The history says who removed it.
3. Press **Delete the words for good**, then **Delete for good**, to empty every version.

Example: Northwind records two complaints for December and adds "Two late deliveries."

| Control | Who has it | What it does |
| --- | --- | --- |
| **Add a note** | Who sent or entered a value of the period; the Metric Owner and Editors on any period | Opens a field, then **Save note** |
| **Correct** | Its author, the Metric Owner and Editors | Replaces the words; the earlier ones stay in the history |
| **Remove** | Its author, the Metric Owner and Editors | Hides the words; the history says who removed the note |
| **Delete the words for good** | The Metric Owner | For something that should never have been written: every version is emptied. Messages and files already sent keep the words |

- Each line says who wrote the note and when, "corrected by …" after a correction, and "added later" for one written after the value was approved or its period locked. A note added later starts no new Approval.
- When the value is replaced, its notes leave the current view and stay under **History of the notes**, with the number they were said of. Where the values of several people are added up or all kept, each one's note stays.
- A Derived Metric and a Total have only the notes written on them by their owner and Editors, never those of the Metrics they are calculated from. Once the number differs, a note says "written when it showed" and the number then; for a Total, and a Metric calculated from one, only its owner is told that earlier number, because it may have counted a Metric you never saw. Where a Total shows you no number, it shows you no note.
- Where the values of several people are added up, the one shared value belongs to whoever sent first: someone who adds to it later cannot write a note here afterwards, unless they are the Metric's owner or an Editor.
- Nobody writes a note on an Archived Metric or on a value that was condensed by Retention, and the demo takes no notes.
- A question an approver asks about a value held for its **Accepted values**, and the sender's answer, are kept as notes beside the value. The held number is not copied onto them. The reason given when a value is approved or sent back stays in the Thread and is not a note.

#### Notes on charts

A point on a line or columns chart that has a note carries a small filled square, on the Metric's page and on a dashboard Widget. Point at it, or tap it or reach it with the Tab key, to read the newest note with its author and date; **Open this period** leads to the period's page, where earlier notes and Threads are. The square is not the dashed ring that marks an Action. A Widget's **⋯** menu has **Show notes** under **Change view**: **On hover** (the default), **On the chart** (short labels on the latest notes and the one at the largest change, numbers on the others; numbers only on a narrow screen) or **Off**. Columns that add up several periods, such as quarters of months, mark no notes. View Links, Snapshots and decks carry no marks.

### Asking for a note

When only a number comes in, Ziffr can ask once whether anything is behind it: "Anything behind it? Reply with a few words, or leave it. Everyone who sees this Metric can read them." The question is part of the confirmation you get anyway, so it never costs a further message, it is never repeated as a reminder, and leaving it is fine. The setting is only about that question: when you record a value yourself, the note field is always there, and always optional.

To change when Ziffr asks, you need to own or edit the Metric:

1. Open the Metric's **Settings** tab and press **Edit** on **How it is shown and judged** (on **New metric**, open **More options** in step 3).
2. Choose under **Ask for a note**.
3. Save.

To change several at once, tick them in the Metrics list and choose **Ask for a note…**. Those you may not change, and calculated ones, are left as they are and counted. Each change is a [Version](12-managing-metrics.md#versions). The setting goes with the Metric in a copy, a Metric file, a Starter Kit and a [move](30-moving-to-another-installation.md); notes never go with a Metric.

| Choice | When Ziffr asks |
| --- | --- |
| **Always** (the default) | Whenever only a number came in |
| **Only when off target or unusual** | When the value is off its target for that period (its own target first, else the Target Range) or unusual (the Workflow's check, or without one a change of more than 100 % on the period before). Someone who may not see the Metric, such as a Contact, and anyone typing into a form without signing in, is asked every time, so that being asked tells them nothing |
| **Never** | Never. A note can still be sent, and forms still offer the field |

The question never says why it is asked.

| Where the number came from | Where the question stands | How you answer |
| --- | --- | --- |
| A reply by email | At the end of the "Recorded" email | Reply with a few words. Ziffr confirms with a short email that quotes your note. Where Ziffr cannot receive replies, it does not ask |
| A reply that has to be confirmed first | On the confirmation page, with a field above **Confirm** | Type into the field, then **Confirm** |
| Slack | At the end of the answer in the thread, with **Add a note** and **No note** | Reply in the thread, or use the window **Add a note** opens |
| Telegram | At the end of the confirmation, which opens your reply box | Reply to it, or to the request |
| A personal form link, the one page for several numbers | Under the result, as a note field | Type, then **Save note** |
| **Record a value**, **Fill in for …** | Under the result, in the panel | Type, then **Save note** |

A message with several numbers asks one question for all of them: reply "1: your words" with the number of the one you mean. "no", "thanks" or "-" alone saves nothing and closes the question. The field under a form's result takes one note, for a day, on the value just sent; if that value has been replaced meanwhile, your words are filed in the history under it. For a locked period your words travel with the proposed Correction and become the note only if it is accepted. Programs, Feeds and pasted values are never asked.

## A Rating: Steps instead of a number

A **Rating** is a Metric whose value is one Step of a **Scale**, such as 1 to 5, "Off track, At risk, On track, Done" or "Yes, Maybe, No". Use it for things you judge rather than count, such as how confident you are in a release. Ratings are part of paid plans.

### Create a Rating

1. In step 1 of **New metric**, choose **Rating** in **Format** (choose **Number** to go back).
2. Type the **Name**. Choose **How often** (**Weekly** to start with) and **Which is better** (**A higher Step** or **A lower Step**). Under **Steps**, pick a ready Scale or **Your own list of Steps**.
3. Press **Next**, describe it if you like, and press **Next** again.
4. A Rating is always sent by people: under **Who submits**, keep yourself ticked or tick others (or **Select all**). Only these people get **Check in** and the question.
5. Press **Create rating**.

Example: Northwind asks each week how the release is going. "Release confidence" is a Rating with the Scale "Off track, At risk, On track, Done".

| Rule | Detail |
| --- | --- |
| Ready Scales | "1 to 10", "1 to 5", "1 to 4", "Off track, At risk, On track, Done", "Yes, Maybe, No, Not applicable", "Yes or No" |
| Your own Scale | Two to twelve Steps, each with a label and a number that rises. A Step with no number is "Not applicable" and never counts in an average |
| Per period | One check-in; a newer one replaces the older, or a second is refused |
| Not available | Unit, forecast, formula, Alert |
| Changing the Scale | Not possible. **Create a copy with a different Scale** on the page makes a new Rating with no values. A Duplicate has no choice of format |
| Plans | Without a paid plan the page says so, links to the plans, and **Create rating** is off. If your plan no longer includes Ratings, no new question goes out and no new check-in is taken; what is recorded stays |

### Checking in on a Rating

A Rating asks "How is this going, and what changed?" once a week unless you chose another time.

1. Press **Check in** on the Rating, or answer the message or form link.
2. Pick the period (the suggested one, or one of the eleven before it).
3. Pick one Step. **Check in** stays off until you have.
4. Write a note if you like.
5. Press **Check in**.

The answer says what was recorded, and **Undo** takes it back where it can. The Step and the note are saved together as that period's value.

What you see while picking:

- A line above the Steps says which end is better. Each Step is a card with a coloured dot, its name and, on the ready Scales, what it means. A long Scale such as 1 to 10 is a numbered row with the ends named, and your pick spelled out ("7 of 10").
- "Latest check-in" shows the earlier answer and the first sentence of its note. On a form link it is only your own note, and none for a value waiting for approval.
- **Not applicable**, where the Scale has it, sits in a dashed box below. It counts as an answer, so nobody is reminded, but is left out of averages, trends and charts.

### A Rating's target

A target is one Step to reach.

1. Open the Rating's **Targets** tab.
2. Choose a Step under **Step to reach** (**No target** takes it away).
3. Press **Save target**.

The page then reads "Target: On track or better" (where lower is better, "or lower"). Each check-in is marked **Target met** or **Below target**, with a green or red dot. The bar ticks the target Step, the list says "target" beside it and **Over time** draws a faint band from it up.

- Whoever may edit the Metric can change or remove the target at any time. Not applicable can't be the target and is not judged. "Closer to target is better" has none. There is no target for single periods.
- A Snapshot and a frozen View Link keep the target as it was when made. The API and the assistant set it as the Step number: `target_min` where higher is better, `target_max` where lower is.

### What a Rating's page shows

A Rating's page leads with its latest check-in, not with a number.

| Part | What it shows |
| --- | --- |
| **Latest** | The Step in words with its coloured dot (on a long Scale, "7 of 10"), the whole Scale as a bar with that Step ringed, and "Was On track in Week 49" for the check-in before. "Not applicable" rings nothing. With none yet: "No check-in yet." and, for whoever submits, **Check in** |
| **The Scale** | Every Step with what it means; the current one is marked (a long Scale lists only its two ends) |
| **Check-ins** | The last eight periods with Step and first sentence of the note, only what you may see |
| **Over time** | The last twelve periods as one dot each, at the Step's height and colour. Not applicable is an empty circle on a row beneath; no check-in is a gap |
| **Settings** tab | The Scale as it is, and a **Target** row. Rows that only mean something for a number are left out. Retention can only keep or delete values, never condense them |

A Rating has no number chart, total, Breakdown or Comparisons. In **Metrics** it shows its Step in words, without a change in percent or a line.

### A Goal tile

Put a Rating on a Dashboard as a Goal tile.

1. On the Rating, open **⋯** → **Add to dashboard** and pick a Dashboard, or **New dashboard with this Metric**.
2. Or, on a Dashboard, press **Add widget**, open **Goals** and add the tile there. Only Ratings are listed, on a paid plan.

The tile shows the title, Owner, latest Step with a coloured dot (green good end, red the other, orange between; the name is always written), the Scale with the ends named, the first sentence of the latest note and a small trend. It holds one Rating. Number views can't hold a Rating.

- It works on Dashboards, decks and Snapshots. A View Link shows only the Step and its colour, plus the note's first sentence if **Show notes** is ticked.
- A Snapshot and a frozen View Link keep the Step and label as they were when made. A Snapshot opened in Ziffr keeps the note too, until **Delete for good** empties it. A View Link to a copy shows the note only while it still stands: remove the note to take its words off a link (correcting it does not change the copy). A View Link with **Show notes** off sends no note, and a Snapshot for an earlier period shows no later note.
- A Goal tile is left out when a Dashboard is saved as a template.

## Analyzing a Metric

**Analyze**, beside **Edit** and **Share** at the top of a Metric's page (on a phone, in the **...** menu), opens Analyze with this Metric already picked. There you pick a question (where is it heading, what moves it, what would it take to reach a value, what if it changed) and the answer appears under the canvas with its chart and Takeaway; see [Analyze](19-analyze.md). A Metric you cannot see is ignored.

To keep an answer that has a widget of its own (the forecast and the link between two Metrics), use **Save as widget** on it: it goes to **My Widgets**, and **Add widget** on any Dashboard puts it there. An old link to the Analysis tab (`?tab=analysis`) opens the canvas in the same way.

## The Where used tab

**Where used** shows what depends on a number, so you can look before you change, hide, archive or delete it.

1. Open the Metric and its **Where used** tab.
2. Read the chart, **Where it comes from and where it goes**, from left to right.
3. Click a box to open it.

Example: on "Tickets per 100 orders", Northwind sees that Support tickets and Orders feed it.

The chart shows, in order:

1. **Where its numbers come from:** one box for each way values really came through (Web form, Mail, Slack, Telegram, Teams, WhatsApp, API, each a **Channel**; a **Feed**, an **Access Key** or a connected **Assistant** by name; **Imported** values, which are counted only there), a **Spreadsheet file** for values read from somebody's spreadsheet (never the file's name or whose it is; shown before the first value where the Metric is set up that way), a Workflow, **People are asked** while none of them has answered yet, and, for a calculated Metric, the Metrics it is calculated from. **Show its inputs** under one of them goes a step further back.
2. The Metric itself.
3. The Metrics calculated from it, up to four steps on.
4. Where it is shown: Dashboards with the widgets that draw it, analyses (pinned ones, and your own saved ones in My Widgets; other people's are not there), your Alerts and your Analysis Canvas, Heads-ups. Of the Alerts, only your own in this Workspace are there: not other people's, and not yours in another Workspace.
5. Decks that draw it, and Offers to other Workspaces.

**A Metric in a Hierarchy.** For a figure of a [Hierarchy](15-hierarchies.md) the chart also shows, for the number's last ended period:

- the **Hierarchy**, with the item and number this figure belongs to, and what the items below add up to;
- after the Metric, each **added-up figure** above that it goes into, level by level up to the top;
- before the Metric, the **items directly below** that add up into it.

Each box opens the item's page in the Hierarchy. An item you may not see is not named and not counted, and the way up stops at the first one. An added-up figure is shown only when you may see every part of it. Where the number counts own figures for the level above (see the Hierarchy's numbers), the box says so, and the line stops where a level above takes an own figure instead. A number that is not added up shows only the Hierarchy.

On a phone the same chart is a list from top to bottom, indented step by step; a box further on says what it is fed by.

You see names only for what you may see. Anything else stays as a grey box with its kind (and how many there are), so the path is never broken; it says "in another Workspace" where that applies. Where something in another Workspace uses both a number whose Offer you know of and one whose Offer you do not, it is drawn as separate boxes, one for each, and so is everything that follows from them. Where one of your Workspace's numbers feeds another of your Workspace's numbers only through another Workspace, by an Offer you do not know of, that way is not shown, whether you look from the first number or the second. Steps are counted over the ways shown. A Metric that is hidden from lists is marked **Hidden**. The chart stops at 4 steps either way and at 200 boxes. Under it, **And 37 more. Show the list** opens exactly what was left out, with the same names, links and grey boxes as the chart. Where the search itself stops early, a line says that not everything is shown or listed. You can open the tab 30 times a minute; after that it asks you to slow down a little.

**From a refusal.** Where Ziffr will not delete, hide or archive a Metric, **See what depends on it** opens this tab.

**The whole picture, without names.** An Organisation Admin who opens **Where used** on a Metric they can open gets a second card under the chart. It is there for Metrics of an Organisation they administer (on a self-hosted Ziffr, the Installation Admin administers only the Installation's own Organisation). **Show the structure** draws a chart with boxes by kind, Workspace name and count, and nothing else: no name, value or link of anything. Every look is written to the Organisation Log.

**For programs and assistants.** `GET /api/v1/metrics/{slug}/flow` and the MCP tool `metric_flow` give the chart as the Access Key's creator sees it, within what the key may read: dashboards are named only with the scope to read dashboards, decks with the scope to read decks, Alerts with the scope to manage them. A key is never told the names of Access Keys, the numbers offered by another Workspace or the Workspaces an Offer goes to; those boxes show only a kind and a count. Each key may ask 30 times a minute. Guests, View Links and Personal Webhooks get nothing.

## Related

- [Getting values in](11-adding-values.md)
- [Managing a Metric](12-managing-metrics.md)
- [Actions](14-actions.md)
- [Dashboards](17-dashboards.md)
- [How your numbers are kept](31-how-your-numbers-are-kept.md)
