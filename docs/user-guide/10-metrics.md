<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/metrics/**, apps/web/src/app/paste-values/**, apps/web/src/app/send/**, apps/web/src/app/metric-values/**, apps/web/src/components/metric-export-bar.tsx, apps/web/src/app/submit/**, apps/web/src/components/target-chip.tsx, apps/web/src/components/metric-quick-look.tsx, apps/web/src/components/compare-strip.tsx, apps/web/src/components/compare-table.tsx, apps/web/src/components/status.tsx, apps/web/src/components/tag-chips.tsx, apps/web/src/lib/tag-filter.ts -->
<!-- covers: packages/core/src/metrics.ts, packages/core/src/metric-*.ts, packages/core/src/value-notes.ts, packages/core/src/feeds.ts; terms: Metric, Period, Feed, Submitter -->
# The Metrics screens

Every number your team tracks is a **Metric**. This chapter walks through every screen about Metrics: the list, describing a new one, a Metric's own page with its tabs, and the small form a Submitter opens to send in a value. Open them with **Metrics** in the sidebar.

Not everyone sees the same Metrics. You see a Metric when you own it, when it is shared with you or with one of your **Groups**, when it is on a dashboard or deck shared with you, or when you send in its values. Being an Owner or Admin of the Workspace does not show you every Metric by itself.

## How colours and arrows work

The same rule holds on every Metric screen, and on dashboards too:

- **Green and red only say whether a value is on target.** A small label next to a value reads "On target" (green) or, when it is off target (red), what is wrong: "Too high" for a Metric where lower is better, "Too low" where higher is better, and "Above target" or "Below target" for a target range with no better side. When a Metric has no target, there is no label. A Widget that shows a Metric by quarter or year judges each quarter against that quarter's target; point at the label to see which target applies (see **Show by** in the Dashboards chapter).
- **Arrows and signs show which way a value changed**, such as ↗ +4.2 %. They are never coloured, because a rise is good for revenue and bad for cost.

The Metrics list repeats this in one line above the table when a listed Metric has a target. Under a widget on a dashboard, the same comparisons appear as a short line: the **Attainment** ("92 % of target"; where lower is better, "64 % below target", see below), then for example "vs prev. ↗ +4.2 %" and "YoY ↘ −1.0 %", or "n/a" when a comparison cannot be made. Point at an entry to see both values it compares. On a large Widget, and when presenting, this line and the label grow with the Widget (see Presenting in the Dashboards chapter). Every percentage change in Ziffr is written this one way: one decimal, a sign, a space and "%".

Every value is written in the Workspace's **Number Style** (see the Workspace settings chapter), with its Metric's unit on the side the Metric says: "118,941 €" in a Workspace that writes 1,234.5, "118.941 €" in one that writes 1.234,5, "$1,200" for a Metric whose unit stands before the number. A negative value has the minus sign in front, the unit too: "−$1,200", "−3.5 %". Chart labels shorten values from 10,000 on, such as "12.3k", "126k €", "$1.2M" or "1.1bn €" (billions).

## The Metrics list

If your fund has shown your company where it stands among its other companies, a card **Where you stand among peers** sits above the list: your own number, your place in one of four steps and, from 7 companies, a rounded middle. It names no other company and shows none of their numbers; if it cannot be shown safely it says only "Not available". How it is made is in [Offered Metrics](21-offered-metrics.md#where-a-company-stands-without-naming-anyone).

The list shows every Metric you may see, one row each.

| Column | What it shows |
| --- | --- |
| **Metric** | Its name, how often it is counted (Daily, Weekly, Monthly, Quarterly or Yearly) and how its values arrive, such as "via Web form or Mail". A **Derived Metric** has a sum sign beside its name and says "calculated" instead. A Metric made from a Starter Kit also names it, such as "From People and HR". |
| **Latest** | The most recent value, its period and its on-target label, marked "not approved yet" while it waits for **Approval**. "No values yet" when nothing has arrived. |
| **Change** | The change against the period before, as an arrow and a percentage. |
| **Trend** | A small line of the last 30 periods, on wider screens. |
| **Target** | The target that counts for the latest value's period (without a value, the current period): that period's value in the **Target Series** if it has one, such as "≤ 150 €", else the **Target Range**, such as "≥ 80,000 €", "≤ 5 %" or "40 – 60". "Set for other periods" means only other periods have a target; "No target" means there is none. The on-target label and the colour of the trend line follow the same target, here and in the quick look. |
| **Owner** | The **Metric Owner**, on wide screens. |

When Ziffr is waiting for a value from you, the Metric's row says so with the day, such as "Your value is due 4 Dec", or "Your value is late since 4 Dec" once that day has passed. The list shows first and these marks fill in a moment later. If you are the Metric's **Metric Owner**, or an Owner or Admin, a value that somebody else owes and that is due or late shows too, with their first name: "Waiting for Anna · due 4 Dec", "Waiting for Anna and 2 others · due 4 Dec" (the day is the earliest one, and the name is who owes it), or in red "Waiting for Anna · late since 4 Dec". Where Ziffr may not name the person it says "another person". These are the people the Metric's page lists under **Who submits**. Other Members and Guests never see it. A Question or Task a colleague addressed to you, and that waits for you, reads "Anna asks you" (or "Anna and 2 others ask you"); Guests see it in the count instead. Beside these, "2 open actions" counts the other Questions and Tasks still open on that Metric, only those you may read, on Metrics you may see.

Under a Metric's name, its **Tags** show as small chips, at most three and then "+2". Above the list, the **Tag** row offers the Tags of the Metrics you may see, each with how many Metrics of this view carry it (Archived Metrics count under **Archived** only). Click a Tag to show only the Metrics that carry it; click a second one to narrow further, so "finance" and "monthly" show the Metrics that carry both. **Clear** shows all again. The picked Tags are in the page address, so a filtered list can be bookmarked or sent to someone, who sees only the Metrics they may see themselves. You are offered a Tag only through a Metric you may see; a Tag that only Metrics out of your sight carry is not in the row.

**Create metric** above the list is a group of three buttons, each opening its own page: **Singular** (a Metric people report), **Calculated** (worked out from other Metrics) and **Import** (many from a file; for Owners and Admins). On a phone only their icons show. Owners and Admins also find **Hierarchies** there, a tree of items with owners, and so does anyone with access on an item of one; see [Hierarchies](24-hierarchies.md).

Beside the search, a pill for each filter opens its list of choices: **Tags**, **Kind**, **Updated** (the start of the Metric's latest period: **Last 7 days**, **Last 30 days**, **Last 90 days**, **Older than 90 days** or **No value yet**) and, where there is more than one, **Origin**. A number on a pill says how many of its choices are on. What is on shows in a line under the search, each as a chip with a cross that takes it off, and **Clear all** takes every one off, search included. On a phone the pills are behind **Filters**.

**Search Metrics** above the list finds Metrics by name, description, other names or Tag: type one or more words (all must be found, capital letters do not matter) and press Enter. Words are matched as plain text, up to 100 characters. The search is in the page address (`?q=`), so it can be bookmarked or sent, and it works together with the Tag, Origin, Kind, **Archived** and **Sort** choices. It only looks through Metrics you may see. When nothing matches, the list says “No Metrics match …” with a **Clear** link; **Clear all** beside the filters takes the search and every filter away.

Under the search (from 768 px wide), and on a phone behind the **Filters** button, **Origin** (**Made here**, or a Starter Kit) and **Kind** (**Takes values** or **Calculated**) narrow the list further, together with the Tags. Each shows only when there is more than one choice; click a picked one again to drop it. A Guest is shown no Starter Kit and no **Origin**. On a phone **Filters** opens a sheet with the Tags, **Origin**, **Kind** and **Sort**; a number on the button counts the filters that are on, which also show as small chips under the search, each with a cross that takes it off. The small **i** beside the search says what the green and red colours mean.

A Metric you set to **Hide from lists** (see [Hiding a Metric from lists](#hiding-a-metric-from-lists)) is not in the list. Its Metric Owner and the Workspace Owners see a collapsed block **Hidden (n)** under the list instead, and a **Hidden** entry with the same number in the **Tag** row above the list; the entry opens the block, and each row there opens the Metric's page. The numbers beside the Tags do not count hidden Metrics. Everyone else sees no sign of it: no block, no **Hidden** entry, and Tag numbers without hidden Metrics.

**Sort**, beside the search (on a phone in the **Filters** sheet), sets the order: **Newest first** (the Metric made last on top, and what you see until you choose), **Oldest first**, **Name**, **Last updated** (the Metric with the latest value first, those without a value last), **Due date** (**Late** first, then the soonest, those with nothing due last) and **Off target first**. On a computer you can also click the column heads **Metric**, **Latest** and **Target** to sort by them; click the same head again to reverse the order, and an arrow marks the current one. The order is in the page address like the filters, so a link keeps it, and it only reorders the Metrics you already see.

On a phone (under 640 px wide) each Metric is a small card instead of a table row, value first: its name with the quick-look button, then the latest value large, the change as an arrow and a signed percentage, and its period with how often it is counted, such as "1 Dec · daily". A small line under them appears only when something is off: **Off target** (such as "Too high"), **Due today**, "Due" with the date (such as "Due 7 Dec") or **Late**. Nothing shows for the normal case. How values arrive, the target, Tags and the Starter Kit are on the Metric's page and in the quick look. Nothing is cut off at the side, text is at least 14 px, and the whole card is one tap. In the **Metric Catalog** on **New metric**, the category chips are one row that scrolls sideways, so the first entries stay on screen. **Paste values** is made for a computer: with the phone block on, a phone says it needs a larger screen. Click a row to open the Metric's page. **New metric** (top right) starts a new one. **Fill past periods** in a Metric's three-dot menu opens a page that records many values at once from a spreadsheet (see [Paste values from a spreadsheet](#paste-values-from-a-spreadsheet)). With no Metrics yet, the list says "No metrics yet" and offers **New metric**.

Each row also has a **Quick look** button beside the Metric's name (it shows on hover or keyboard focus, and always on a phone). It opens a panel on the right, over the list, with the latest value and its on-target label, the change, that value's newest [Value Note](#value-notes) if it has one, a trend line, the **Target** and **Owner**, **How it is defined** where it is written down (closed until you open it; for a Derived Metric with its formula) and the latest six values, with **Open the Metric** at the bottom. For a Metric you submit, the panel also has **Record a value**, the same form as on the Metric's page (see below). The same button sits beside a Widget's title on a dashboard. **Esc** or **Close** closes it and you are back where you were; while it is open the keys stay inside it, and on a phone it fills the screen, with a long owner name or address wrapping onto a second line. The page address ends in `?panel=metric-` and the Metric's short name, so a link to it opens the panel.

### Download values

Each row has a checkbox (on a phone, in the card's top right corner). Tick the Metrics you want and a bar appears at the foot of the screen (on a phone, a card above the tab bar: the count and **Clear** on top, then **Download values**, **Ask for a note…** and **Delete…** in equal-sized buttons) with how many are selected, **Ask for a note…** (not for a Guest; see [Asking for a note](#asking-for-a-note)), **Delete…** (not for a Guest; see [Deleting a Metric](#deleting-a-metric)), **Download values** and **Clear**. **Download values** gives you one CSV file with every value of those Metrics, one row per value, oldest first for each Metric. The box at the head of the table (on a phone, **Select all** in the bar) ticks every Metric the list shows, after the Tag and Archived filters; under **Archived** you can download Archived Metrics, whose values are kept. One file holds at most 50 Metrics and 250,000 values; over that, Ziffr says so, you download them in parts, and nothing is cut short.

The columns are `metric` (the Metric's slug), `name`, `period`, `period_start`, `value`, `unit`, `source`, `recorded_at`, `period_end`, `condensed_from` and `state`; `period_end` and `condensed_from` are filled only for a [Condensed Value](#retention), which is one row for its span. Numbers are written in your Workspace's **Number Style** without group marks, and where that style writes a decimal comma the columns are separated by semicolons, as a spreadsheet there expects. The file is UTF-8 and starts with a byte-order mark, as every CSV file Ziffr gives you does, so Excel shows umlauts and other letters rightly; a program of your own that reads it should skip that mark. `state` says **final** or **not approved yet**: a value that waits for **Approval**, or was sent back to its Submitter, is in the file and reads **not approved yet**, as does every other value of that period. Filter on **final** to work with final values only. A Metric without a **Workflow** has final values. Where a Metric keeps both values of a period, both are rows; of a corrected value only the corrected number is in the file. A Derived Metric has no values of its own and adds no rows, and the bar says so when one is ticked.

Anyone who signs in can download the values of the Metrics they may see, a Guest those shared with them; a Metric you may not see is never in the file. The History tab of a single Metric has **Download values** beside **Paste history** for that Metric alone. Each download is written in the [Audit Log](16-workspace-settings.md) as a count of Metrics and values, never their names or numbers. The demo does not offer it, and programs read values through the API instead.

### Use in a spreadsheet

A **Spreadsheet Link** gives your own spreadsheet the values of Metrics you pick, so you do not copy them by hand. Tick up to 50 Metrics, press **Use in a spreadsheet**, give the address a name such as "Board sheet" and press **Make the address**.

The address is shown once. **Copy** it, then:

- **Google Sheets:** click an empty cell, paste `=IMPORTDATA("address"; ","; "en_US")` and press Enter. **Copy formula** gives you that line with your address in it. Keep the `"en_US"` at the end: the file writes decimals with a point, and without it a sheet set to German or another language with a decimal comma turns 7.25 into text and 3.12 into a date. If your formula has only the address, add `; ","; "en_US"` before the closing bracket; the address stays the same. A cell that still shows a date afterwards keeps the date format: choose **Format**, **Number**, **Automatic**.
- **Excel:** choose **Data**, **Get Data**, **From Web**, paste the address, press **OK**, then **Load**. If Excel asks how to sign in, choose **Anonymous**. **Refresh All** fetches the numbers again.

Your spreadsheet fetches the numbers now and then, not the moment they change. Each line has the Metric, its unit, the period, the period's first day, the value and its status, for the newest 120 periods of each Metric. The value has all the decimals it was recorded with, also where the Metric shows fewer. Notes, comments and targets are not in it.

The address can only read, and shows only what you may see at that moment. Anyone who can open your spreadsheet may be able to read the address and the numbers, and the values pass through Google or Microsoft. You can have 5 addresses in a Workspace; the Metrics of one cannot be changed, so make a new one instead. Revoke an address on [Your profile](17-your-settings.md#your-spreadsheet-links). One that nobody read for 180 days ends by itself. The demo has none, and an Owner can [switch them off](16-workspace-settings.md#spreadsheet-links).

Where [Offers](21-offered-metrics.md) are on, numbers other Workspaces of your Organisation offer you are listed below the table under **Offered to this Workspace**, each under the name of the Workspace that offers it. Pressing one opens its [read-only page](21-offered-metrics.md#its-page).

## Create Metrics from a file

Owners and Admins can make many Metrics at once. **Import** in the **Create metric** group of the Metrics list (and **Many at once? Create them from a file** on **New metric**) opens a page where you press **Download a template**, fill in one row per Metric in your spreadsheet, save it as CSV and choose it. The template has a header row, one example row (**Weekly sign-ups**, with a made-up owner address) and a row of help that starts with "Notes, not read:"; Ziffr skips the help row, so you can leave it in. Under **What each column means** the page says in one line per column what to write and which words it takes; an empty cell takes the same choice as the New metric form. **Workflows, Approvers and Shares are set in the app afterwards.** Ziffr then shows every row with what would happen to it: will be made, needs an owner, already exists or has a problem, each with the reason in plain words. Nothing is made until you press **Create N Metrics**. Afterwards the page lists each row and, under **These Metrics need an owner**, the Metrics that you own for now because the owner's email was empty or is not a Member; hand each over on its own page. A file may have up to 200 rows and 256 KB. The file itself is read for that one step and not stored. Members and Guests do not see the button. The page is made for a computer.

## Paste values from a spreadsheet

**Fill past periods** in a Metric's three-dot menu, or **Paste history** on a Metric's History tab, opens a page for values you already keep in a spreadsheet. Copy the cells in Excel, Google Sheets, LibreOffice or Numbers and press Ctrl+V (⌘V on a Mac) anywhere on the page, or paste them into the text box. Ziffr reads only the cells' text: no add-on and no connection to Microsoft or Google is needed.

Nothing is recorded until you confirm. Ziffr first shows what each value would do.

**Watch out.** Only people named under **Who submits** on a Metric can paste values for it, Owners too. If a Metric you expect is missing from the list, type its name: the page says why it is left out and, if you may change it, links to its settings, where you add yourself under **Who submits**. Metrics that get their values from a Feed or another source, and Derived Metrics, never appear.

### From a file

Instead of pasting, drop a file on the box or choose **Or choose a file**: a CSV file (.csv, .tsv or .txt), an Excel workbook (.xlsx, .xls) or an OpenDocument one (.ods). The file is read in your browser, and only its cells are sent, exactly as if you had pasted them, so the preview and the limits are the same. A workbook's first sheet is read, cells as they are shown (a cell formatted as 2.5 % reads as 2.5 %); with several sheets, pick another under **sheet**. A CSV file may hold at most 256 KB and a workbook at most 10 MB.

### A template to fill in

Under the box, **Download a template** saves a CSV file that already names your Metrics, so you only type the numbers. Pick one of three:

- **One value per row**: the columns `metric`, `period` and `value`, one row for each Metric you may paste for, with its own current period filled in.
- **Metrics down, periods across**: your Metrics of one period length (the most common one, or pick another next to it) and the last 12 periods as columns, oldest first.
- **One Metric's periods without a value**: two columns, `period` and `value`, listing the periods in the last two years that have no value yet. Choose the Metric next to it.

Metrics are named by their slug, so two Metrics with one name cannot be mixed up, and periods are written as days (`2026-10-01`) so Excel does not turn them into numbers. Where your Workspace writes numbers with a decimal comma, the columns are separated by semicolons, as a spreadsheet there expects. Open the file, fill in the `value` cells, and drop it back on the page or paste its cells: Ziffr reads it like any other paste and shows what each value would do. Downloading it records nothing.

### The layouts

Ziffr recognises three layouts and says above the preview which one it read, such as "Metrics as rows, periods as columns: 2 Metrics × 3 periods". When a paste fits two layouts, a link offers the other reading.

- **Metrics as rows, periods as columns**, or the other way round. The first cell may be empty:

  |  | Aug 2026 | Sep 2026 | Oct 2026 |
  | --- | --- | --- | --- |
  | Revenue | 1,200 | 1,350 | 1,410 |
  | Signups | 12 | 14 | 15 |

- **One value per row**, with its Metric, period and value in any order of columns. A header row such as "Metric, Period, Value" is skipped. A column between them that is empty everywhere is fine:

  | Metric | Period | Value |
  | --- | --- | --- |
  | Revenue | 2026-09 | 1,350 |
  | Signups | 2026-09 | 14 |

- **Two columns, period and value**, for one Metric. **Paste history** opens the page with its Metric chosen; on the other page, choose **Only a period and a value? Choose the Metric** and search for it by name. The search lists only Metrics you can paste into. When what you type matches a Metric you can see but not paste into, one sentence says why: it gets its values from a Feed or Slack, it is archived or derived, or you are not named to send values for it (with a link to its settings).

A cell names a Metric by its name or its slug, without regard to capitals or extra spaces. When two Metrics you see share a name, the preview asks you to write the slug of the one you mean.

### How periods and numbers are read

- **Periods** are read the way Ziffr reads an answer to a Prompt: "2026-10", "Oct-26", "Oct 26", "October 2026", "Q3 2026", "KW 46", "2026-W46", or a date such as "2026-10-15", "15.10.2026" or "10/15/2026" in the order your Workspace writes dates. A date inside a period counts as that period, so "2026-10-15" is October for a monthly Metric. A period of another length than the Metric's (a month for a weekly Metric) is refused, and so is a period that has not begun yet. A spreadsheet's date number such as "46296" is never guessed. "Jan 25" is January 2025 for a Metric counted monthly; for one counted in days or weeks it could also be 25 January, so it is refused and asks for the full date.
- **Rows Ziffr cannot read** do not stop the rest. A period it cannot read is listed with its row (or column) number and text. A total, such as a row headed "Total", "Sum" or "Summe", is skipped and said so. Nothing is recorded before you confirm the preview. A paste in which most periods cannot be read is refused whole, and the message names the first such row.
- **Numbers** are read in the Workspace's **Number Style**, as everywhere else. A currency sign or code is taken off when it is the Metric's unit ("€1,200" for a Metric in €), and a percent sign for a percent Metric. A "%" on a Metric whose unit is not a percent is refused, never divided by 100. "(1,200)" in brackets is −1,200. An empty cell is skipped. A spreadsheet error such as "#N/A" or "#DIV/0!" is refused by name.

### The preview

The preview lists every value, grouped by Metric: its cell (such as C7), the period, the value as Ziffr will store it, the outcome, and why. Above it, a summary says how many values would be recorded and how many would not, such as "118 to record (4 of them unusual), 2 locked, 6 refused". The summary is also read out to screen readers.

| Outcome | What it means |
| --- | --- |
| **to record** | The value will be recorded as it stands. The result then says **recorded**. |
| **replaces** | The Metric adds the newer value over the one there (Last); the value there now is shown. |
| **unchanged** | You sent this number yourself, on the web form or by pasting, and the period (Last) already holds it, so nothing is written. Uploading the same file again changes nothing, and **Undo all** of the first upload stays. |
| **adds up**, **kept beside** | The Metric adds it to the value there (Sum), or keeps both (Last, every value kept). |
| **unusual** | It is recorded, and the Metric's Workflow asks for **Approval**, with the reasons. **needs approval** means the Workflow approves every value. |
| **locked** | The period is Locked, so the value goes to the Metric Owner as a proposed Correction. |
| **duplicate** | The period has a value and the Metric refuses a second one (First), or the paste holds two values for the same Metric and period. Both are refused, never one picked. |
| **refused** | With the reason, such as "not a Metric you submit for", a Derived Metric, a Metric that does not take values from the web form, a period in the future, or "not a number". A Metric you cannot see is named in the same words whether it exists or not. |
| **skipped** | A total, such as a "Summe" row. It is not recorded. |
| **as history** | Will be recorded as history (below). |

In the demo, the personal form link of a Metric the demo came with opens only in a demo visit; a Metric you made there has none to open for anyone else.

You record values only for Metrics you submit for, through the same rules as the personal form link: the In-period Aggregation, Locks, the Unusual Value check and Approvals. Pasting is filling in the web form, so a Metric that has turned the web form off takes no pasted values. While you stand in for someone who is Away, you may paste for their Metrics too.

Untick a value to leave it out, or the box beside a Metric's name to leave out all of its values. A line under the summary says when values would ask someone for Approval, such as "14 values would ask Ana for Approval".

### Record as history

The Metric Owner, and an Owner or Admin who submits for the Metric, see **Record as history** for that Metric: "No Unusual Value check, marked as imported". It applies only to past periods that have no value yet. Those values become an **Import**: they skip the Unusual Value check and its Approvals and are marked as imported in the Metric's history. A period that already has a value, the current period, and a Locked period are handled as usual. Nobody else gets the choice, and asking for it any other way changes nothing. With several such Metrics in the paste, **All … Metrics below** ticks or unticks them in one step; it never includes a Metric you could not tick on its own.

### Recording

**Record … values** records them one after the other, per Metric in period order, so each month is checked against the one before as the paste left it. If something changed since the preview (a colleague recorded a value, a period was Locked), a value gets the outcome it gets now, marked "changed since the preview". The result lists what became of each value, with a link to each Metric. **Paste more** starts again.

### Limits

A paste holds at most 256 KB of text and 2,000 values, and you may paste at most 10,000 values in 24 hours, across all your Workspaces. In the demo, where every visitor acts as the same made-up people, the day's limit is 500. A paste over a limit is refused whole, never cut. The result says how many values you may still paste today.

The list shows the Metrics in use. Once a Metric you may see is archived, two filters appear above the list: **In use** and **Archived** with their number. **Archived** lists only the **Archived Metrics** (see below).

## New metric

New metric works on a phone: one column, large fields and buttons, the same steps as on a computer.

**New metric** opens on the form itself, with nothing to choose first. It makes a Metric people report. To make one worked out from others, use **Calculated** in the **Create metric** group of the Metrics list (see [Calculated from other Metrics](#calculated-from-other-metrics)). You can change everything afterwards.

Under the **Name** field a quiet row says **Start from:**.

- **Examples** opens the **Metric Catalog** beside the page (on a phone, rising from the bottom): a library of ready-made descriptions with search and categories, in two tabs: **Business** and **Personal** (sleep, steps, mood, money at home and the like, for following your own life; the Target Range stays yours to set). Search works inside the tab you are on. See [Finding a Metric in the catalog](#finding-a-metric-in-the-catalog). Choosing one fills the form in and closes the panel. The Metric is yours from then on and does not follow later changes to the catalog. Besides the entries every Workspace has, the catalog holds those of the Starter Kits your Workspace installed, under each entry's category or the Starter Kit's name (see [Starter Kits](19-starter-kits.md)). A Starter Kit's entry may say how it is defined, which fills in **How it is defined** in the form. It may also carry Tags, shown as small chips on its card; the Metric you make from it gets them, and if a Tag limit kept some off, the Metric's page says which right after you create it.
- **A Starter Kit…** (Owners and Admins; nobody else sees it): tick Metrics of an added [Starter Kit](19-starter-kits.md) and press **Make Metrics**. Only those, and what a calculated one needs, are made. One you already have says **Already made**, and you are asked before a second one is made. Other names that a Starter Kit gives a Metric are taken unless another Metric in this Workspace already uses them; the ones left out are listed under the result, as "Some other names were left out…". An empty Metrics list has **Start from a Starter Kit**, which opens Starter Kits.

**Suggestions as you type.** Once you have typed two letters of the name, up to five suggestions appear under it, in up to three groups: **You already have** (Metrics you can see whose name fits: choosing one opens it, so you do not make it twice; making another stays possible, just keep typing and press **Create metric**), **From the catalog** (choosing one fills the form in, as **Examples** does), and, for Owners and Admins, **In a Starter Kit you have added** (choosing one opens that Starter Kit's page with the Metric ticked; nothing is made until you press **Make Metrics**). Short forms work: "cust sat" and "csat" find Customer satisfaction, and "mrr", "nps", "churn" find theirs; case and accents do not matter. Use the arrow keys and **Enter** to choose, **Escape** to close the list. A suggestion is only used when you choose it; **Enter** with none chosen saves the form as before. Nothing is sent to Ziffr while you type.

Owners, Admins and Members create Metrics. Guests create nothing: they see no **New metric**, **Paste values** or Examples, and the Metrics list says "Nothing has been shared with you yet" when nothing is. When the Workspace has a **Workspace Limit** and holds as many Metrics as it allows (see [Installation settings](18-installation-settings.md)), the form says so at the top, such as "This Workspace holds 50 Metrics, as many as its plan Small allows. Archive a Metric, or ask an Owner to change the Plan.", and creating waits until a Metric is archived or the limit is raised. Values keep arriving for every Metric meanwhile. From 90 % of the limit on, the page shows how many Metrics the Workspace holds of how many, such as "This Workspace holds 48 of 50 Metrics." Guests see neither.

### Finding a Metric in the catalog

| Option | What it does |
| --- | --- |
| **Search** | Finds catalog Metrics by words in their name, description, **Calculation Note** or unit, such as "churn", "margin" or "tickets". |
| **For** your industry | Shows only the Metrics written for your kind of business. It appears once your Workspace has a **Workspace Profile** with an industry (see [Workspace settings](16-workspace-settings.md)). |
| **All** | Shows the whole catalog. |
| A category, such as Finance | Shows only that category. Click it again to show all. |

The category chips are buttons: the one that is pressed is filled. Each card shows the Metric's name, what it counts, its period, which way is good and its target. Click or tap a card to fill the form in and close the panel. If nothing matches, try another word or close the panel and write your own. On the pages for **Calculated** and **A Starter Kit…**, a path at the top (**New metric**, then the page) takes you back one step. On a phone, each comparison on a Metric's Overview tab keeps its name, such as "vs previous period", on its own line, clear of its change.

### The form

The form is short: the first part holds the name, unit, how often, which way is good and an optional target; below it, **Who sends it**, **Description** and **More options** are folded, and each says its current setting beside its title. The panel on the right says that you become the **Owner**: "The owner keeps the description up to date and accepts corrections to its values." **Create metric** saves it; **Cancel** goes back to the list.

**What do you want to follow?**

| Field | What it does |
| --- | --- |
| **Name** | What everyone will call it, such as "Customer satisfaction". Required. |
| **Description** | What the number is and why it matters. Would a new colleague understand it? |
| **How it is defined** | The **Calculation Note**: exactly what counts and what does not, where the figure comes from and which adjustments are made. For annual recurring revenue, say what happens to one-off fees, discounts and contracts that have not started. Optional, up to 2,000 characters; line breaks are kept. |
| **Other names** | The other words people use for this Metric, such as "kcal" or "Kalorien", in any language. Choose **Add other names** to show the field, then write one per line: at most 10, each at most 60 characters. A name listed twice, or the same as the Metric's own name, is kept once or left out. Optional. They are part of the Metric Description: only people who may see the Metric can get them, each change is in the Metric's **Versions**, and they are never on a View Link, in a Snapshot or in a Starter Kit. **Duplicate** and the Metric Catalog do not bring any. |
| **Format** | **Number**, **Money** or **Percent**. Choosing **Money** fills in the unit of the Workspace Profile's currency: "€" after the number for euros, "$" before it for dollars, otherwise the currency's code before it, such as "CHF ". You can change it. A Percent Metric's values are numbers such as 12.5, not 0.125. |
| **Unit** | What stands next to the number, such as "€", "$", "d", "pc" or "%". Any text up to 20 characters; leave it empty for plain numbers. |

**How often, and who sends it** (the second is folded)

| Field | What it does |
| --- | --- |
| **How often** (the Period) | **Daily**, **Weekly**, **Monthly**, **Quarterly** or **Yearly**: one value per period. Quarters and years start from the Workspace's fiscal year (**Workspace → General**), so with a year that starts in April, Q1 is April to June. The period cannot change once the Metric has values, or targets or projections on its Targets tab. |
| **Who submits** | **Who sends it** opens with a choice, **People** or **A Feed**. Under **People**, the people who send in its values, members and Contacts alike, show as small chips with a cross to remove them; **Add people** opens a search field over everyone else, so it works with five people or five hundred. Each one gets a personal form link for this Metric and a first request for the value. You are chosen to start with; a copy starts with the original's Submitters. Under **A Feed**, choose one of the Workspace's [Feeds](#who-submits): it sends through the API, which this turns on, and is never asked for a value. With no Feed yet, the card says so and, for an Owner or Admin, links to Connections → Coming in → Feeds; others are told an Owner or Admin must set one up. The n8n and Zapier files need the Metric to exist first. |

**Which way is good and the target** (in the first part)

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
| **Sources** | The ways values may arrive: **Slack**, **Mail**, **Telegram**, **Web form** and **API and Feeds**, and **Teams** where [Microsoft Teams](16-workspace-settings.md#microsoft-teams) is set up and **WhatsApp** in the [WhatsApp preview](16-workspace-settings.md#whatsapp). All are ticked for a new Metric, so each Submitter can use what suits them. A value that arrives another way is refused. In the demo, Slack and Mail are marked "(played in the demo)": nothing is really sent. |
| **Attainment** | How the percentage of target is computed: **As the workspace** (the default, set on **Workspace → General**), **By ratio** or **By distance**. See [Comparisons](#comparisons). |
| **Ask for a note** | When Ziffr asks whoever sent only a number what is behind it: **Always** (the default), **Only when off target or unusual** or **Never**. See [Asking for a note](#asking-for-a-note). |

Defaults: the unit stands where its sign suggests (before a "$", after a "%" or "d"), **Decimals** 0, **How a period's value is made** is Last (the newer value replaces the older), **How periods add up** is Sum, all **Sources** are ticked, **Attainment** follows the Workspace, and **Ask for a note** is **Always**.

#### Two different questions

Two settings sound alike and answer two different questions. Do not mix them up.

**1. How is a period's value made?** That is **How a period's value is made**, the **In-period Aggregation**. It works inside one period. Every value that arrives is kept as a **Raw Record**; the number the period then holds is its **Period Figure**. Example: Revenue is counted by the month, and a second value for March arrives.

- **Last** (the newer value replaces the older): March shows the newer one.
- **Sum** (all values are added up): "three deals", then "two more": March shows 5.
- **First** (a second value is refused): March keeps the first one.
- **Last, every value kept**: both are stored, and March shows the newest one.

**2. How do the periods add up into a longer period?** That is **How periods add up**, the **Aggregation**. It works across periods and never looks inside one. Example: the quarter that Jan, Feb and Mar belong to.

- **Sum** (Revenue): the quarter is Jan + Feb + Mar.
- **Average** (a score): the quarter is the average of the three months.
- **Last value** (headcount): the quarter is March's value.
- **Does not combine** (a rate): there is no quarter figure.

So keeping every value does **not** average or add the values of a period, and **How periods add up** does not decide what a period's value is. Each period has one figure first (by **How a period's value is made**); only then do the periods combine.

#### Average of averages

When **How periods add up** is **Average**, the quarter is the plain average of the three monthly figures. A month with 100 readings counts the same as a month with 3: Ziffr does not weight them, so it is not a weighted average. If that is wrong for the Metric, choose **Sum** and add a count Metric, or make a Derived Metric. The form says this under the field.

#### Folding while a period is open

So that a period with very many readings stays fast, Ziffr keeps its newest readings and folds the older ones into one summary (their sum, count, lowest, highest, first and last), so the figure stays exact. The trade-off: a folded reading cannot be taken back on its own. Undo works on a reading that is not folded; after that, a wrong figure is put right with a **Correction**. The form says this under the field.

The four choices for **How a period's value is made** (they are the four settings Ziffr always had, in the words of the two levels):

| Choice | What happens to a second value | Good for |
| --- | --- | --- |
| **First: a second value is refused** | It is refused; the first value is final. | Numbers that must not change once given. |
| **Last: the newer value replaces the older** | It replaces the first. The first is kept as a **Superseded Value**. | Figures reported again in full, where the latest report wins. |
| **Sum: all values are added up** | It is added to the first. Values that arrive at the same moment all count. | Counts reported in pieces: "3 deals", then "2 more". |
| **Last: every value is kept, the newest shows** | It is stored as one more value for the period. The period's figure, on every chart, comparison and Widget, is the **newest** one; the older ones are not averaged or added in. They stay in the record: **Download values** has a row for each, and so does a Widget's History panel. | When you want a full record of every report, and the newest one is the answer: for example, a status that is reported several times in a month. If you want the pieces to count together, use **Sum**. |

#### When a running total counts

With **Sum** and a [Workflow](11-workflows.md), a period's value is a running total, and it **becomes final after its Due Date**.

- Until then values add up and the total is shown as **so far**: there is no check, Approval, publishing or lock yet.
- Between the period's end and the Due Date the period still takes values that name it or answer its request. A value that names no period counts in the running one.
- The first run of the Workflow after the Due Date takes the total onward: it is checked, approved where needed, published, and locked where the Publish step locks. This never happens before the first run after the period has ended.
- Once the period has ended, **Close the period** [finishes it sooner](11-workflows.md#close-the-period).
- The Submitter is not asked again once a value is in.
- A value added after the total is final, to a period that stays open, adds to the total, which is checked again.

An [Alert](#a-metrics-page) that a total **reaches** a value or a share of its target tells you at once. **Falls below** and **changes more than** wait for the final total.

Where the Workflow has a **Check** or **Approve** step, a total so far is not approved yet, so fewer people hear of it early: the Metric Owner, the Workflow's Approvers, and, for a message in Ziffr, anyone who ticked **Include values not approved yet** on the Alert. A Personal Webhook hears early only for the Metric Owner and the Approvers. Everyone else is told once the total is final, if it still reaches the value.

A Metric with no Workflow has no Due Date: each value counts as it arrives.

What is replaced, kept and undone is on one page: [How your numbers are kept](08-how-your-numbers-are-kept.md).

After **Create metric**, the Metric's page opens with the note "Metric created. It has no values yet." Under it, one sentence says what really happened: who got a form link and a first request and by which way ("Ana got a form link and a first request by email."); that nobody submits it yet, with where to add Submitters; or, when this Ziffr sends no email, that nothing was sent and the request waits in the Outbox. Only the Metric's owner, who made it, sees who was asked. In the demo, where nothing is really sent, the note ends with **Go to Replies**, which opens **Replies from people** under **Connections**, **Coming in**, so you can answer the request there.

The round **i** beside the Metric's name opens a read-only panel at the side, on every tab. Right after you made the Metric it opens by itself as **What you set up**; later it is titled **About this Metric**. It holds **How it is defined** and says in plain sentences how the Metric works: how often it is counted, what a second value for the same period does (a newer value replaces the older one, the first one stays, every value is kept, or several are added up, and then the total reads **so far** until the period is closed), who may send values and by which way, when it is asked for, who sees it, its unit and decimals, its target, your Alerts and its Workflow, or "No target, Alert or Workflow yet" with **Add a target**. The panel is there for everyone who sees the Metric. It says only what you may see: **who is asked** is told to the Metric's owner alone, and people appear only as in **Who can see this**. An assistant that makes a Metric for you passes on the same sentences.

### A Rating: Steps instead of a number

On **New metric**, choose **Rating** in the **Format** list: the form changes to the Rating fields (choose **Number** again to go back; the name you typed stays). A Duplicate has no such choice. The form asks **Who submits** as for a Number, with you ticked to start with: only those people get the **Check in** button and the weekly question, so add someone later under **Who submits** on the Metric's Settings if nobody was ticked. A Rating is a Metric whose value is one Step of a Scale, such as 1 to 5, "Off track, At risk, On track, Done" or Yes, Maybe, No, Not applicable. Pick one of the six ready Scales or **Your own list of Steps**: two to twelve Steps, each with a label and a number that rises from one Step to the next. A Step with no number is "Not applicable"; it never counts in an average. (Recording "Not applicable" as an answer is not possible yet.) A Rating takes one check-in per period (a newer one replaces the older, or a second one is refused), and has no unit, forecast, formula or Alert.

The Scale can't be changed later. On a Rating's page, **Create a copy with a different Scale** makes a new Rating with the same description and no values; the original stays as it is. Ratings are part of paid plans: without one, the choice is still there, the page says so with a link to the plans, and **Create rating** is off. A Rating shows on its own page and on a **Goal tile**. Add the tile from the widget panel under **Goals** (it lists only Ratings, and only on a paid plan; without one the panel says so and links to the plans). The tile shows the title, the Owner's name, the latest Step with a coloured dot (green is the good end of the Scale, red the other, orange the Steps in between, following the Rating's direction; the Step's name is always written beside it), the whole Scale as a bar with the latest Step ringed and the names of its two ends beneath, "Last <period>: <Step>" for the check-in before, the first sentence of the latest note and a small trend of the last periods. It works on Dashboards, in decks and in Snapshots, and a View Link shows only the Step, its colour and the note's first sentence. A Snapshot and a frozen View Link keep the Step, its label and the period of the note, never the note's words: a person opening a Snapshot reads the note of that period as it stands now, with what they may see of it (so a note deleted for good is gone there too), and a frozen View Link shows none. A Snapshot taken for an earlier period shows no note of a later one. A Goal tile is left out when a Dashboard is saved as a template. A Goal tile holds one Rating; Number views can't hold a Rating. On a phone the title and Step sit on one line and the note takes at most two lines.

### What a Rating's page shows

A Rating's page leads with its latest check-in, not with a number. **Latest** names the Step in words with its coloured dot (on a long Scale such as 1 to 10, "7 of 10"), then the whole Scale as a bar with that Step ringed and the names of its two ends beneath. **The Scale** lists every Step with what it means and marks the one that is current (a long Scale lists only its two ends, "1 = Not at all"). A latest answer of **Not applicable** says so and rings nothing. Under the Step, "Was On track in Week 49" names the check-in before. With no check-in yet the bar is empty and the page says "No check-in yet."; whoever submits the Rating sees a **Check in** button there. Further down, **Check-ins** lists the last eight periods with their Step and the first sentence of the note, only the periods and notes you may see. **Over time** shows the last twelve periods as one dot each, at the height of the Step and in its colour; a period where Not applicable was answered is an empty circle on its own row beneath, and a period with no check-in is a gap. A Rating has no number chart and no figure to add up, no Breakdown and no Comparisons, so none of those is shown on its page. Its one Target is described under **A Rating's target** below. On the **Settings** tab the Scale is shown as it is (it can't be changed), and a **Target** row ("On track or better", or "No target"), and the rows that only mean something for a number (format, decimals, how progress is measured, Aggregation, accepted values and the Unusual Value check) are left out; keeping values for a time can only keep or delete them, never condense them. In **Metrics** a Rating shows its Step in words, without a change in percent or a line.

### A Rating's target

A Rating may have a target: one Step of its Scale to reach, such as "On track or better". Open the **Targets** tab and pick the Step from the list (it names each Step of the Scale; **No target** takes it away), then **Save target**. Where lower is better the list reads "or lower". The Scale stays as it is; the target can change or go any time, by whoever may edit the Metric. Not applicable can't be the target, and "closer to target is better" has none. There is no target for single periods.

With a target, the page's **Latest** shows "Target: On track or better" and, for the latest check-in, **Target met** or **Below target** in words, with a green or red dot. The bar marks the target Step with a small tick above it, the list says "target" beside it, and **Over time** draws a faint band from the target Step up. A check-in of Not applicable is not judged. The Goal tile shows the same tick and words. A Snapshot and a frozen View Link keep the target as it was when they were made; a later change shows only on the live page. The API and the assistant set it as the Step number, `target_min` where higher is better and `target_max` where lower is.

### Checking in on a Rating

A Rating asks "How is this going, and what changed?" once a week unless you chose another time. In the message or on the form you pick one Step and may write a note; both are saved together as that period's value. The whole Scale is always in view, worst to best: a line above the Steps says which end is better, each Step is a card with a coloured dot, its name and, on the ready Scales, a line saying what it means (on a long Scale such as 1 to 10 a numbered row with only the two ends named, and the number you picked spelled out, "7 of 10"). A Scale you wrote yourself shows its labels. Where there is an earlier answer, "Latest check-in" shows it above the Steps, with the first sentence of the note you left with it; on a form link that is only your own note, and none for a value still waiting for approval. A Scale with **Not applicable** has it in a dashed box of its own below the Steps, which says it counts as an answer, so nobody is reminded, but is left out of averages, trends and charts. **Check in** stays off until you have picked a Step or Not applicable. If your plan no longer includes Ratings, no new question goes out and no new check-in is taken; what is recorded stays.

## A Metric's page

The top of the page shows the Metric's name, a **Derived** badge if it is calculated from other Metrics (**Total** if it [adds up a list of them](#adding-up-metrics-a-total)), and its description, with [the buttons](#the-buttons-at-the-top) beside them. Under it, **How it is defined** opens the Metric's **Calculation Note** and, for a Derived Metric, its formula written with the names of the Metrics it uses; it is not shown when there is neither. If the formula uses a Metric that is not shared with you, the page says so instead of writing the formula.

Then come five tabs: **Overview**, **Targets**, **History**, **Where used** and **Settings** (a Guest sees no **Where used**). On a phone they do not all fit: swipe them sideways, a fade at the edge shows where more are, and the open tab is brought into view.

A Metric with no values says so where its chart would be. If you submit it on the web form, the page says "The line appears after your first value." and offers **Record today's value** (**Record a value** for a Metric that is not daily).

### Handing a Metric over

Next to **Owner** in a Metric's Description, the Metric's owner, Owners and Admins see **Hand over…**. Pick the Member who takes it over, then **Hand over**. The Metric's owner can pick only people who already see the Metric (share it first otherwise); Owners and Admins can hand any Metric to any Member. Guests, Contacts and Access Keys never take a Metric over or hand one over: a program cannot change who owns a Metric.

Handing over a [Total](#adding-up-metrics-a-total) closes it: its new owner decides anew whether to open it. The new owner is told through their way of being reached, and not during their Quiet Hours. The previous owner stays on as **Editor**, so they still see the Metric and can fill in values until the new owner takes that away. Corrections, unlocking, Retention notices and Escalations now go to the new owner, and so do the open Questions that waited on the old owner as the Metric's owner. When an Owner or Admin hands a Metric over, the previous owner is told too. If the previous owner's Share is later taken away, their Derived Metrics, Alerts and Personal Webhooks on the Metric stop. The Metric stays on its Workflow, which stays with the Workflow's owner: the new owner can choose another Workflow, or ask that owner to hand theirs over. A Member who owns Metrics can't be made a Guest, and a Guest can't be given one. The Audit Log records who handed which Metric from whom to whom.

If a Metric is not shared with you, its address answers exactly as for a Metric that does not exist: the same "not found" page, with no name and no hint that the Metric is there. Ask its owner to share it with you.

### The buttons at the top

A Metric's page has one main button, **Record a value** for whoever submits the Metric, then **Edit** for those who may change the Metric, **Share** for its owner, and the rest in the **⋯** menu. On a phone, **Record a value** is a wide button at the foot of the screen, above the tab bar, and stays there while you scroll.

| Button | What it does | Who sees it |
| --- | --- | --- |
| **Record a value** | Opens a form (a slide-over) to type this Metric's value for the current period, or for one of the eleven before it, optionally with a **Breakdown** (**Add a breakdown**). While a request of yours waits, such as last week's, the form starts at the oldest such period among those, marked **asked for**; else it starts at the current one. It goes the way a value sent by your form link does: the Metric's **In-period Aggregation**, **Locks**, **Workflow** (checks and **Approvals**) and **Retention** apply, and the answer is written in plain words, such as "Replaced 100 with 120" or that the period is locked and the value went to the Metric Owner as a proposed correction. The period shows what it already holds. Under the answer, **Undo** takes the value back where it can be (see [Undoing a value](#undoing-a-value)). **Add a note** saves a few words with the value, saying what is behind it. The same form opens from the box above a closed invite form in a trial; closing it there reads again whether invitations are open ([Invitations that are not open yet](16-workspace-settings.md#invitations-that-are-not-open-yet)). | Whoever submits the Metric (holds a form link for it, or stands in for someone who does) while it takes values on the web form; not for a Derived Metric or an Archived one. Nobody else sees it, Owners and Admins included. In the demo it says so and records nothing |
| **Check in** | On a Rating, the same button says **Check in**. It opens the same slide-over with the period (the current one, or one of the eleven before it, with what it already holds), the question "How is this going, and what changed?", the Scale with a line saying which end is better and each Step (with what it means, on the ready Scales; **Not applicable** apart below, where the Scale has it) and, where notes are offered, the note. The Step and the note are saved together as that period's value, by the same rules as the form link: a period that already has an answer shows it, and the Metric's rule says whether a newer one replaces it or is refused. On a plan without Ratings the slide-over says that no new check-in is taken, and the button stays. |
| **Share** | Gives people or Groups access (see below). | The Metric Owner |
| **Edit** | Opens the **Settings** tab with the form of **Edit details…** open (see [Description](#description)). On a phone it is **⋯** → **Edit**. | The Metric Owner and Editors |
| **⋯** → **Ask me now** | Sends you this period's **Prompt** for the Metric at once, by your own Connection (such as email or Slack), instead of waiting for the Workflow. A message says where it went ("Sent to you on Slack", with a note when that is not your usual way because the Metric does not accept values that way), why it stayed in the Outbox, or why it could not ask now, such as when it already asked in the last ten minutes. At most once every ten minutes per Metric. A number that is already in for the period is never asked for again: nothing is sent, and a message that was waiting is dropped. | The Metric's owner, when they submit it too |
| **⋯** → **Alert me…** | Opens a panel on the right (on a phone, from the bottom) with your Alerts on this Metric and a form to set another: Ziffr tells you once when the latest value **reaches a share of its target**, **reaches a value** (at or above), **falls below a value**, **changes more than a share** against the period before, or **has no value the day after its Due Date**. Choose a way to be told (your usual way, email, Slack or Telegram) and whether to **Include values not approved yet**; off, you hear only about published or approved values. A kind the Metric cannot give is greyed out with the reason: a share needs a target with a percentage, the Due Date needs a Workflow. The dialog says how many Alerts you hold against the limits (20 in a Workspace, 5 on one Metric) before you hit them. Each Alert can be paused, edited or deleted there. With the preview layout on, it opens as a panel on the right instead of a dialog, with the same content. Not shown in the demo, and not for an Archived Metric. | Everyone with a sign-in who sees the Metric If you have a Personal Webhook, the form also offers **Also send to** with your Webhooks, so a ticked one gets an `alert.fired` message each time the Alert fires (see [Your Alerts](17-your-settings.md#your-alerts)). |
| **⋯** → **Fill past periods…** | Opens one list of the ways to bring a Metric's past values in, easiest first: **Paste or upload a spreadsheet** (opens Paste history for this Metric), **Fill in a template** (downloads a file that lists the periods without a value, to fill in and bring back to Paste history), **Ask my assistant** (the text described next) and **Send from another system** (opens Connections → Coming in → Send values with a Feed). Paste and template are offered when the Metric takes the web form and you submit it; the assistant and the other system when you submit it at all. | Everyone who submits the Metric |
| **Ask my assistant** (in the list above) | Opens a text to copy into your own assistant (one connected to Ziffr that can read where your numbers are) that fills in the Metric's last 12 periods once, from the place you name. It tells the assistant to look at which periods already have a value and never record over one, to show you a table of what it found before it records anything, to record each value through Ziffr's tools, and to stop and ask when a number looks off. It is not a schedule: use [Fill from n8n](#who-submits) for numbers that keep coming. Ziffr does not run the text, sends it nowhere and gives the assistant no key; what it records is recorded as you, by the Metric's own rules (an unusual value may wait for Approval). The Metric's name, description and **Calculation Note** are in the text as quoted data, which the text tells the assistant never to obey. | Everyone who submits the Metric |
| **⋯** → **Analyze** | Opens the Metric on an **Analysis Canvas** (see [Analyze](13-analyze.md)). | Everyone who sees the Metric |
| **⋯** → **Duplicate** | Starts a new Metric with the same description (see below). | Owners, Admins and Members; not for a Derived Metric |
| **⋯** → **Add to dashboard** | Places the Metric on one of your dashboards as a widget drawn with the default **Widget Template** (a Rating goes on as a Goal tile). Lists the dashboards you own or may edit, and, below them, **New dashboard with this Metric**: it makes a dashboard named for the Metric, puts the Metric on it and opens it (rename it there). | Everyone who may make dashboards (not Guests); a Guest sees the list only, and nothing when they have no such dashboard |
| **⋯** → **Archive…** | Puts the Metric aside, keeping its values and history (see below). | Owners, Admins and the Metric Owner, outside the demo; in a demo that visitors may change, for a Metric a visitor made |
| **⋯** → **Bring back** | On an Archived Metric: makes it a Metric in use again (see below). | Owners, Admins and the Metric Owner, outside the demo; in a demo that visitors may change, for a Metric a visitor made |
| **⋯** → **Delete…** | Deletes the Metric (see below). | The Metric Owner, outside the demo |
| **⋯** → **Who can see this** | Opens a panel on the right that lists everyone with access and why: owner, a Share, a Group, a shared dashboard, or sending in values. For a Guest, people outside what is shared with them show as "Someone". | Everyone who sees the Metric |
| **⋯** → **Versions** | Shows earlier states of the description and of how it is defined (see below). | Everyone who sees the Metric |

On [Analyze](13-analyze.md), **Add earlier values** under a question with too little history opens the same dialog with the ways that take pasted or uploaded values; the paste page then has **Back to Analyze** at the top.

On a phone, **⋯** stays beside the Metric's name when you may neither change nor share the Metric. The **Fill past periods** dialogs fit the screen: the title and **Close** stay where they are, the rest scrolls inside the dialog, and each button sits under its text.

On the **Settings** tab, an **Accepted values** block shows the range in words to everyone who sees the Metric, how many recorded values are outside it ("3 recorded values are outside the allowed range") and, to the Metric Owner, a note when nobody else could approve a value they send outside it. A Guest does not see the range. Programs read it as `allowed_range` through the API, with the numbers only for a key that may read values.

## Forecasts: values for periods still to come

A Metric takes values only up to the period running now. On the **Settings** tab, or in **Edit details**, tick **Accepts forecasts for future periods** to let people and programs give a value for a period that has not begun, up to 8 periods ahead. It is off unless you turn it on, and a calculated Metric or a Total does not have it.

A value for a later period is a **forecast**:

- You give it as you give any value: in the app, through a Feed, the API or an assistant, or by naming the period in a reply or on a form link. Give it again to replace it; the earlier one stays in the history.
- It is marked **Forecast** on the Metric's chart (a dotted line, "Given forecast" in the legend), in the list of latest values, on the period's page and in downloads.
- It is never an actual: it is not judged against the target and does not count in dashboards or calculations, also once its period is over. You are still asked for the period's value as usual.
- A forecast starts no Workflow, check, Alert, Tell step or Webhook and is never published or locked. Those follow the actual.
- A forecast outside the **Allowed range** is not refused: it waits for approval and shows as no forecast until then. When you change the range, the next daily run checks the forecasts of periods that have not ended; those of ended periods stay as they are. The Metric's page says so; approved it appears, sent back it is deleted and the one before it stands again. The approver decides it in Ziffr or by replying to the Approvals message; there is no one-click link for it. Once somebody approved it, its sender can no longer undo it. Guests are not told the waiting figure or the range.
- A note given with a forecast stays with it, shown under its value. You can also enter a forecast for the person who submits the Metric, as a filled-in value.
- The first value you give once the period has begun, also after it has ended, replaces the forecast, whatever the Metric does with a second value. A locked period stays locked.
- A period that only has a forecast still counts as missing its value: it is asked for and reminded, and a missing-value Alert applies. Feeds and the file for pasting history still ask for it.
- A forecast that is never replaced stays marked **Forecast** and counts nowhere.
- A Question, a Correction or a corrected value can name a later period only where forecasts are accepted, and no more than 8 periods ahead.
- A Workspace Export marks forecasts, and an import restores them as forecasts. It leaves out, and counts, any other value of a period that has not begun.
- The form opened from a link does not show a forecast as the period's value.

This is not the same as **Planned values** on the Targets tab, which stay plans and never become the Metric's values.

## Pin to Home

On a Metric's page, **Pin to Home** (on a phone, in the **⋯** menu) makes the number one of the [Key numbers](07-getting-started.md#home) on your own Home; **Unpin from Home** takes it off again. Home shows up to six cards; you can pin up to seven Metrics in each Workspace when two of them are Ratings (the first checked in weekly and the next one share a card). With six cards, Ziffr asks you to unpin one first. Pins are yours alone and give nobody sight of anything: a Metric you may no longer see leaves your Home without a message. A Rating can be pinned where your plan includes Goals; a Rating you pinned earlier stays on Home if the plan changes. Archived Metrics, Guests and the demo have no pin button (the demo shows a set of pins already, which you cannot change).

## The Overview tab

The tab is one column: the numbers that matter (the latest value, the change against the period before, and the target with how far you are from it, or **Set a target** where there is none), the open questions and tasks when there are any, the chart with its forecast, the Comparisons, and the Breakdown. Before there is anything to compare, a figure says what it waits for, such as "Shows from the second value." The full list of values is on the History tab.

### The latest numbers

Three figures, in one box:

- **Latest**: the most recent value with its period, "unapproved" while it waits for **Approval**, and its on-target label.
- **Change vs. …**: an arrow and a percentage against the period before, and the difference in the Metric's own unit.
- **Target**: which way is good, and the target that counts for the latest value's period (without a value, the current period). If that period has its own value in the **Target Series**, the box shows it and says so; other periods use the Target Range. "Set for other periods" means this one has no target but others do. The **Target** line on the **Description** tab says the same. Under it stands the [Attainment](#comparisons) of the latest value.

Under the figures stands the newest [Value Note](#value-notes) of the latest value, if it has one, with a link to the period's page; if it has none and you may write one, a link in the **Latest** figure reads **Add note on …**.

### The chart

The chart draws the Metric's values over time. It opens on the **last 12 months** of a monthly or weekly Metric and on the **last 90 days** of a daily one; where there is older history, **All** above the chart shows every value, and **12 months** or **90 days** goes back. A quarterly or yearly Metric shows all its values. The shaded band is the Target Range, a dashed line is Ziffr's forecast, and a ringed point marks a period that has a question or task.

Where the Metric has [Planned values](#the-targets-tab) for periods after its last value, the chart draws them as a dashed line that continues from the last value, with the legend entry "Planned values" (the Forecast, which Ziffr works out itself, is a separate dashed line in grey). They are not judged against the target.

**Click (on a phone, tap) a point to ask someone about it.** On a phone the same words sit under the chart: "Tap a point on the chart to ask someone about it". A small box opens, "New Action about" that period, with the value. It always scrolls fully into view, above the tab bar on a phone, and the cursor is already in the question; **Esc** closes it:

| Option | What it does |
| --- | --- |
| **Assign to** | The colleague who should answer, or **Me** for yourself (see [Asking yourself](15-actions.md#asking-yourself)). Contacts are not listed. The first other person is suggested. |
| The question | Filled in for you, such as "Why is cost so high in March?" when the value is off target. Change it as you like. |
| **Assign Action** | Sends the **Question** and opens its page, where the **Thread** continues. |

See [Actions](15-actions.md) for what happens next; the Questions and Tasks you asked also show on your Schedule under **Asked by me**, where finished ones are grey with a tick, never red. On a Metric's page and its period page, an Approval in the list of Actions reads as a plain question ("Approve Revenue for Oct 2026: 118,941 €, below target."), without the chat words "Reply approve"; opening it shows the buttons. With no values yet, the chart is replaced by a note saying how values arrive, with a link to see who submits.

### Comparisons

The **Comparisons** box sets the latest value against earlier spans.

**Attainment** says how far the value reaches its target (the screens write it "92 % of target" or **Of target**), as a percentage where higher is always better. It stands under the target [at the top of the tab](#the-latest-numbers), green when on target and red when off it. It is computed one of two ways, set for the Workspace on **Workspace → General** and changed for one Metric under **Edit details…**. Point at the Attainment to see which:

- **By ratio** divides the value by the target, or the target by the value when lower is better. With a target of at least 10, a value of 5 is 50 %; with a target of at most 10, a value of 5 is 200 %. A ratio means nothing for a target at or below 0, or for a value at or below 0 when lower is better, so there the difference to the target is shown instead, such as "3 € above target", or "6.5 pts below target" for a percentage. This is how Ziffr computed Attainment up to version 0.9.0, and what every Workspace uses until an Owner or Admin changes it.
- **By distance** counts the distance to the target in steps of the target's size. With a target of at least 10, a value of 5 is 50 %; with a target of at most 10, a value of 5 is 150 %; with a target of at least −10, a value of −5 is 150 %. Only a target of 0 has no percentage.

For "higher is better" with a target above 0, the two give the same number.

**Where lower is better** and the target is an upper limit above 0, a share of the target would read the wrong way round (1 against at most 2.75 is 275 % by ratio). So the screens say how far the value is from the limit instead: "64 % below target", "12 % above target", or "on target" when equal. The percentage is the difference divided by the target, whichever method is set, and green or red is as before. You read this under a Widget, at the top of the Metric's tab, in the comparison table, in **Progress against target** and in **Against target**. Attainment itself does not change: charts of **Attainment of target, %**, Alerts on a share of target, the API and the assistant connection still use the percentage computed by the method.

A Widget on a dashboard shows the same Attainment in the strip under its value. **Target** in the Widget's **Comparisons** menu shows or hides it there, apart from the periods (see [Dashboards](12-dashboards.md#comparisons)).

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

## Analyzing a Metric

**Analyze**, beside **Edit** and **Share** at the top of a Metric's page (on a phone, in the **...** menu), opens the Analysis Canvas with this Metric already on it as the one to explain. There you pick a question (where is it heading, what moves it, what would it take to reach a value, what if it changed) and the answer appears under the canvas with its chart and Takeaway; see [Analyze](13-analyze.md). A Metric you cannot see is ignored.

To keep an answer that has a widget of its own (the forecast and the link between two Metrics), use **Save as widget** on it: it goes to **My Widgets**, and **Add widget** on any Dashboard puts it there. An old link to the Analysis tab (`?tab=analysis`) opens the canvas in the same way.

## The Targets tab

Three things on a Metric sound alike and are kept apart on the screen:

- **Target** (in **Edit details**): what you want. Give one exact **Target value**, or a lowest (**From**) and a highest (**Up to**). Values inside it show green, outside it red. An exact target is shown as "= 100"; a value of exactly 100 is "On target", anything else is off target and its Attainment is measured against 100.
- **Accepted values** (in **Edit details**, for the Metric Owner): use this to catch typing mistakes. A value outside **Lowest accepted** and **Highest accepted** waits for an Approval first. It is not a target and judges nothing.
- **Planned values** (this tab): numbers you expect for future periods. They never count as real values, are never judged green or red, and are drawn on the Overview chart as a dashed line after the last value, with the legend entry "Planned values".

On this tab there are two cards, one under the other, each with its own title and a count beside it ("12 periods" or "None yet"). Click a card's title to fold or open it; a card with rows is open, and an empty **Planned values** card starts folded. Unsaved edits stay when you fold a card. **Targets for single periods** is for a period with a target of its own, such as a monthly budget: the Metric's **Target Series**, which replaces the Target for that period. **Planned values** is for the plan or forecast you expect for the future: the Metric's **Projections**.

The Metric Owner and the Metric's **Editors** change this tab. Everyone else sees a plain table of periods and values in each card. A Derived Metric has no Target Series of its own. A formula can read the targets set here: see [Reading a target](#reading-a-target).

Each card has the same controls, in a row above its table:

| Option | What it does |
| --- | --- |
| **Add row** | Adds a row for the next period. Choose the month, the day, or for a quarterly or yearly Metric the quarter or year by its name ("Q3 2026"), then type the value. Numbers are read as everywhere in Ziffr, with your Workspace's Number Style settling `1.500` ([How Ziffr reads a number you send](04-connecting.md#how-ziffr-reads-a-number-you-send)). |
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
| **Value** | The value. A corrected value shows the earlier one struck through, marked "corrected". A value marked "pasted by …" came from [a paste](#paste-values-from-a-spreadsheet), and the name says who pasted it. A value marked "imported" is an **Import**: a **Feed**'s value for a past period, or a pasted one recorded as history, without the Unusual Value check. It counts at once, unless the Workflow approves every value and it is for the period being closed or later. |
| **From** | The Source it arrived through, such as Web form or Slack. For a value from a program, also the name of the **Access Key** or **Feed Key** it used. |
| **Submitted by** | The person, Contact or Feed who sent it. A value that someone else entered for them (see [Filling in a value for someone](#filling-in-a-value-for-someone)) says "entered by" and the name of who typed it; a Guest is not told that someone entered it. A value that came in with a [Workspace Export](16-workspace-settings.md#from-a-workspace-export) shows the name the file gave, with "(imported)" after it, and the name of who entered it, if the file had one; Guests do not see these names. |

Where one of these periods has a [Value Note](#value-notes), the table has a **Note** column (on a narrower screen the note stands under its value) with the newest note cut to a few lines; **Read in full**, or **2 more**, leads to the period's page.

A Derived Metric and a [Total](#adding-up-metrics-a-total) have no values sent to them, so they have no such table. Where a period of theirs has a note, or you may write one, **Latest values** lists the last 12 periods with their value and note instead. If you submit values for the Metric on the web form, **Paste history** beside the heading opens [Paste values](#paste-values-from-a-spreadsheet) for this Metric.

**Questions and tasks** lists every **Action** on this Metric that you may read, with its status (**Open**, **Answered**, **Done** for a finished task, or **Closed**), its period and its **Assignee**. Click a row (or move to it with Tab and press Enter) to open its Thread right there: who asked whom, every reply with its author and time, "via" and a name where it came through a Webhook or a key, and any proposed figure. If you asked, are the Assignee or own the Metric, you can reply in the same place while the question or task is not closed. **Open the question page** (for a task, **Open the task page**) under it leads to everything else, such as accepting a proposed figure, marking a task done or closing. With none yet, the tab reminds you to click a point on the chart.

### A period's page

Click a period on the History tab, or **Open this period** after clicking a point on the chart, to open one Metric's page for one period, such as `/metrics/churn-rate/2026-03-01` (a month may also be written `2026-03`). The Metric's name on it leads to the Metric, and on a phone it is large enough to tap with a thumb. The page shows:

- the Metric, the period and its state (for example **Locked** or **Waiting for Approval**), with the value in large figures; after a Correction, the value it was submitted as is struck through;
- **History**: every step of that period's value in order, with the person, the channel and the date: submitted, entered by someone for the person ("Entered 42 by Ben for Sara"), replaced by a newer value, changed (a figure that further values were added into shows what it became, and who added where Ziffr still knows it), a Correction proposed, accepted or declined, approved, sent back, published, locked, unlocked with its reason, and [undone](#undoing-a-value), with who undid it and when. A replaced value is struck through, and a value entered for someone that they replaced stays in the list with who entered it;
- **Fill in for …** under the value, for those who may (see [Filling in a value for someone](#filling-in-a-value-for-someone));
- **Notes**: the period's [Value Notes](#value-notes), where they are written and changed;
- **Consolidate readings**, for the Metric's owner, Admins and Owners, when the period still holds loose readings: it says, for example, "31 readings in December become 1 figure: average 80.3", what stays readable (first, last, lowest, highest, how many readings, their sum) and, for a period that is not over, that later readings start counting again from the figure. **Consolidate…** asks once and then folds the readings; the figure does not change, nothing is sent to anyone, and the Audit Log records it. A folded reading cannot be taken back on its own, so Undo is no longer offered for it: if the figure is wrong afterwards, propose a Correction. It is not offered while the period waits for Approval or after its value was rejected, and a reading that arrives after you looked is not folded unseen (you are asked to look again);
- **Threads**: the Questions and tasks about the period that you may read, each with its first message and how many replies follow. Click one to open and answer it.

You see the page only for a Metric you see. A Thread you may not read, and the Corrections proposed in it, are left out, as if there were none.

### Value Notes

A **Value Note** says what is behind one period's value, such as "Two trade fairs fell into October." It never changes the number. Everyone who sees the value can read it, and nobody else; a Guest reads no names in it, neither of whoever wrote it nor inside the words. It is not the Calculation Note (how a Metric is calculated) and not a Thread (a Question or Task and its replies).

On the period's page, under **Notes**:

| Control | Who has it | What it does |
| --- | --- | --- |
| **Add a note** | Who sent or entered a value of the period; the Metric Owner and Editors on any period | Opens a field of at most 1,000 characters, then **Save note** |
| **Correct** | Its author, the Metric Owner and Editors | Replaces the words; the earlier ones stay in the history |
| **Remove** | Its author, the Metric Owner and Editors | Hides the words; the history says who removed the note |
| **Delete the words for good** | The Metric Owner | For something that should never have been written: every version is emptied. Messages and files already sent keep the words |

- Each line says who wrote the note and when, "corrected by …" after a correction, and "added later" for one written after the value was approved or its period locked. A note added later starts no new Approval.
- When the value is replaced, its notes leave the current view and stay under **History of the notes**, with the number they were said of. Where the values of several people are added up or all kept, each one's note stays.
- A Derived Metric and a Total have only the notes written on them by their owner and Editors, never those of the Metrics they are calculated from. Once the number differs, a note says "written when it showed" and the number then; for a Total, and a Metric calculated from one, only its owner is told that earlier number, because it may have counted a Metric you never saw. Where a Total shows you no number, it shows you no note.
- Where the values of several people are added up, the one shared value belongs to whoever sent first: someone who adds to it later cannot write a note here afterwards, unless they are the Metric's owner or an Editor.
- Nobody writes a note on an Archived Metric or on a value that was condensed by Retention, and the demo takes no notes.

#### Notes on charts

A point on a line or columns chart that has a note carries a small filled square, on the Metric's page and on a dashboard Widget. Point at it, or tap it or reach it with the Tab key, to read the newest note with its author and date; **Open this period** leads to the period's page, where earlier notes and Threads are. The square is not the dashed ring that marks an Action. A Widget's **⋯** menu has **Show notes** under **Change view**: **On hover** (the default), **On the chart** (short labels on the latest notes and the one at the largest change, numbers on the others; numbers only on a narrow screen) or **Off**. Columns that add up several periods, such as quarters of months, mark no notes. View Links, Snapshots and decks carry no marks.

### Asking for a note

When only a number comes in, Ziffr can ask once whether anything is behind it: "Anything behind it? Reply with a few words, or leave it. Everyone who sees this Metric can read them." The question is part of the confirmation you get anyway, so it never costs a further message, it is never repeated as a reminder, and leaving it is fine. The setting is only about that question: when you record a value yourself, the note field is always there, and always optional.

**Ask for a note** is set for each Metric, by its owner and Editors: under **More options** on **New metric**, with **Edit details…** on the Settings tab, or for several at once: tick them in the Metrics list and choose **Ask for a note…**. Those you may not change, and calculated ones, are left as they are and counted. Each change is a [Version](#versions).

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

## The Where used tab

**Where used** shows one chart, **Where it comes from and where it goes**, so you can see what depends on a number before you change, hide, archive or delete it. Read it from left to right:

1. **Where its numbers come from:** how values arrive (people are asked, a Feed, a Connection, an Import, an Access Key, a Workflow) and, for a calculated Metric, the Metrics it is calculated from. **Show its inputs** under one of them goes a step further back.
2. The Metric itself.
3. The Metrics calculated from it, up to four steps on.
4. Where it is shown: Dashboards with the widgets that draw it, analyses (pinned ones, and your own saved ones in My Widgets; other people's are not there), your Alerts and your Analysis Canvas, Heads-ups. Of the Alerts, only your own in this Workspace are there: not other people's, and not yours in another Workspace.
5. Decks that draw it, and Offers to other Workspaces.

**A Metric in a Hierarchy.** For a figure of a [Hierarchy](24-hierarchies.md) the chart also shows, for the number's last ended period:

- the **Hierarchy**, with the item and number this figure belongs to, and what the items below add up to;
- after the Metric, each **added-up figure** above that it goes into, level by level up to the top;
- before the Metric, the **items directly below** that add up into it.

Each box opens the item's page in the Hierarchy. An item you may not see is not named and not counted, and the way up stops at the first one. An added-up figure is shown only when you may see every part of it. Where the number counts own figures for the level above (see the Hierarchy's numbers), the box says so, and the line stops where a level above takes an own figure instead. A number that is not added up shows only the Hierarchy.

Click a box to open it. On a phone the same chart is a list from top to bottom, indented step by step; a box further on says what it is fed by.

You see names only for what you may see. Anything else stays as a grey box with its kind (and how many there are), so the path is never broken; it says "in another Workspace" where that applies. Where something in another Workspace uses both a number whose Offer you know of and one whose Offer you do not, it is drawn as separate boxes, one for each, and so is everything that follows from them. Where one of your Workspace's numbers feeds another of your Workspace's numbers only through another Workspace, by an Offer you do not know of, that way is not shown, whether you look from the first number or the second. Steps are counted over the ways shown. A Metric that is hidden from lists is marked **Hidden**. The chart stops at 4 steps either way and at 200 boxes. Under it, **And 37 more. Show the list** opens exactly what was left out, with the same names, links and grey boxes as the chart. Where the search itself stops early, a line says that not everything is shown or listed. You can open the tab 30 times a minute; after that it asks you to slow down a little.

**From a refusal.** Where Ziffr will not delete, hide or archive a Metric, **See what depends on it** opens this tab.

**The whole picture, without names.** An Organisation Admin who opens **Where used** on a Metric they can open gets a second card under the chart. It is there for Metrics of an Organisation they administer (on a self-hosted Ziffr, the Installation Admin administers only the Installation's own Organisation). **Show the structure** draws a chart with boxes by kind, Workspace name and count, and nothing else: no name, value or link of anything. It needs a sign-in from the last 10 minutes, so it may ask you to **Sign in again**. Every look is written to the Organisation Log.

**For programs and assistants.** `GET /api/v1/metrics/{slug}/flow` and the MCP tool `metric_flow` give the chart as the Access Key's creator sees it, within what the key may read: dashboards are named only with the scope to read dashboards, decks with the scope to read decks, Alerts with the scope to manage them. A key is never told the names of Access Keys, the numbers offered by another Workspace or the Workspaces an Offer goes to; those boxes show only a kind and a count. Each key may ask 30 times a minute. Guests, View Links and Personal Webhooks get nothing.

## The Settings tab

The Settings tab has four boxes: the Metric Description, the Retention, the Workflow, and who submits. A Derived Metric shows only its description.

### Description

The box, titled **Details**, lists the **Metric Description**: owner, Tags, **Other names** (everyone who sees the Metric sees them; the row is left out when there are none), **Name in Feeds and the API** (the Metric's slug, read only, with a **Copy** button: the name a Feed, a workflow or a program uses for the Metric, such as `pipeline-value`), **How it is defined** (the formula of a Derived Metric, written with the names of the Metrics it uses, and the **Calculation Note**; if the formula reads a Metric that is not shared with you, a line says so instead of naming it; "Not written down yet." when there is neither), period, format and decimals, which way is good and target. For other than Derived Metrics it also shows how values arrive and what happens to a second value.

On the Settings tab the Description card is grouped under **About**, **Numbers**, **Where values come from** and, at the bottom, **Archive and delete**; on a phone each label stands above its value. **Archive and delete** holds **Archive this Metric…** (**Bring this Metric back** when it is archived) and **Delete this Metric…**, each with one sentence on what it does. They are the ⋯ menu's **Archive…**, **Bring back** and **Delete…** and open the same dialogs, so each shows for the same people and not in the demo where the menu does not offer it (see [Archiving a Metric](#archiving-a-metric) and [Deleting a Metric](#deleting-a-metric)). It writes the Polarity as **Better when** (Higher, Lower or Closer to target) and the Attainment method as **How progress to the target is measured**, with "(Workspace default)" where the Metric follows the Workspace.

**Values arrive by** can be changed right here by the owner and Editors: tick or untick **Web form**, **Mail**, **Slack**, **Telegram** and **API and Feeds** (and **Teams** where it is set up, or **WhatsApp** where its preview is on), then **Save**. At least one must stay ticked. From then on, values arriving another way are refused. The note under it says it is about the ways an answer is accepted: a request for a value goes only by one of them, and which of them a person gets is their own choice under **Who gets what, where**.

**Tags** are free words such as `finance` or `weekly review` that group Metrics. The Metric Owner and Editors add them in the **Tags** row of this box: type a word and press **Enter** or **Add** (several words may be separated by commas); the Tags of the Workspace that you can see are offered as you type, and a new word is accepted as it is. Click the **×** on a chip to take a Tag off. A Metric has at most 10 Tags and a Workspace at most 200, and the page says what to do when a limit is reached. A Guest who is an Editor uses only Tags they can already see. People who may not change the Metric see its Tags as chips. A Tag is shown to you only through a Metric you may see and never shares anything or changes who sees a Metric. Adding or removing a Tag is a change in the Metric's **Versions**. Owners and Admins rename, merge and delete Tags under **Workspace → Tags** (see [Workspace settings](16-workspace-settings.md#tags)).

**Edit details…** opens the description as a form, for the Metric Owner and Editors. **Edit** at the top of the Metric's page (on a phone, **⋯** → **Edit**) opens the same form from any tab, on the Settings tab:

When you name a new Metric, or rename one, and a Metric you can see already has that name, a note appears once you leave the field: "There is already a Metric called … owned by …: open it, or use another name." It is a warning only: you can keep the name.

| Field | Notes |
| --- | --- |
| **Name**, **Description**, **How it is defined** | As on the new metric form. Links to the Metric keep working when its name changes. A change of how it is defined is named in the Metric's **Versions**, so everyone can see when it changed. |
| **Other names** | As on the new metric form. The field is open when the Metric has names; otherwise choose **Add other names**. Empty it to take them all away. |
| **Format**, **Unit**, **Stands**, **Decimals** | As on the new metric form; decimals here go up to 6. |
| **Period** | **Daily**, **Weekly**, **Monthly**, **Quarterly** or **Yearly**, the same list as on the new metric form. Fixed once the Metric has values (the box still shows the one it has): "duplicate the Metric for another period". |
| **Which way is good** | The Polarity. |
| **Aggregation** | Sum, Average, Last value or Does not combine. |
| **Target value**, **From**, **Up to** | The **Target** (the Target Range), for every period without its own target. **Target value** is one exact number (both ends equal); use **From** and **Up to** for a band, or one of them for "at least" or "at most". Fill in either **Target value** or the other two. The lower end may not be above the upper one. A value Ziffr cannot read as a number is not saved, and Ziffr says so. |
| **Lowest accepted**, **Highest accepted** | The **Accepted values** (the Allowed range), shown under "Use this to catch typing mistakes": the lowest and highest value this Metric can hold. Only the Metric Owner sees these two boxes (not for a calculated Metric or a Total). A value outside the range is not refused and not lost: it waits for an [Approval](15-actions.md#approving-a-value), and nothing on the charts is hidden. Widening the range lets the values that waited in; narrowing it leaves recorded values alone. Leave a box empty for no limit on that side. If nobody else can approve (no other person sees the Metric), the form says so: share the Metric with someone who can. |
| **Attainment** | **As the workspace**, **By ratio** or **By distance**. Snapshots taken earlier keep the method they were taken with. |
| **How a period's value is made** | The In-period Aggregation. Not shown for a Derived Metric. |
| **Ask for a note** | When it [asks for a note](#asking-for-a-note). Changed with **Edit details…** by the owner and Editors. Not shown for a Derived Metric or a Total. |
| **In lists** | The switch **Hide from lists**, at the end of the form, only for the Metric Owner and the Workspace Owners (see [Hiding a Metric from lists](#hiding-a-metric-from-lists)). It works as on the Settings tab: it applies at once and does not wait for **Save**; if Ziffr refuses, the reason shows under the switch. |

**Save** keeps the change as a new **Version**.

A Derived Metric's formula is shown here, but not edited: to change it, make a new Derived Metric (see below).

### Hiding a Metric from lists

A Metric that only feeds a calculation, such as a raw count you never look at yourself, can be hidden. On its page, under **Details**, the **In lists** row has a switch **Hide from lists**: the Metric then stays out of lists and pickers and can still be used in calculated Metrics. Only the Metric Owner and the Workspace Owners see the switch. It hides nothing from anyone's permissions: whoever may see the Metric still opens it by its address and sees it where it is already drawn. The same switch, **Hide from lists** under **In lists**, is on the **New metric** form, for a Metric you report and for a calculated one, so a Metric you make only as an intermediate step can be hidden from the start. A duplicate starts shown. Metrics of the demo cannot be hidden. Programs only read the state: the API and MCP lists leave hidden Metrics out and say how many in `hidden_left_out`, `include_hidden` lists them again (only those the key's person may see anyway), every Metric carries a read-only `hidden`, and a key cannot set it. A Workspace Export carries the switch and an import sets it again.

### Calculated from other Metrics

A **Derived Metric** is a number worked out from other Metrics, such as a margin, or the kilometres driven per day from a weekly odometer reading. Nobody is asked for it: it has a value in each period in which the Metrics it is made of have one.

To make one, choose **Calculated** in the **Create metric** group above the Metrics list (or **New metric**, then **Calculated** at the top). One row at the top holds the choice **Formula** or **Total** (see [Adding up Metrics](#adding-up-metrics-a-total)), **Create metric** and **Cancel**; a line under it says what the chosen way is for, and what you typed stays when you switch:

1. Give it a **Name**, and if you like a **Description**.
2. Build the **Formula**: press **Metrics** above the formula: a list of your Metrics slides in beside the form, with a **Find a Metric** field. Click a Metric in it to put it into the formula (it is written as its slug in curly brackets, such as `{revenue}`), and type `+ - * /`, brackets and numbers between them. What you pick goes in where the cursor stands, and Undo takes it out again. The field grows with a long formula and may run over several lines. **Enlarge** makes it bigger and keeps it and the function buttons in view: beside the Metrics on a wide screen, above them on a phone, where the Metrics scroll under it. **Make smaller** puts it back. Under the field, the buttons **+**, **−**, **×**, **÷**, **(** and **)** put the sign into the formula at the cursor (written as `+ - * /`), the same way. A line under the field says **The formula can be read** or, in red, why it cannot, as you type; Ziffr checks it again when you save. The buttons **change( )**, **prev( )** and **target( )** are explained below. For example `({revenue} - {cost}) / {revenue} * 100`.
   With the name, **Description**, **How it is defined** (the Metric's Calculation Note: what the formula cannot say, such as what its inputs leave out) and **Add other names** (the other words people use for it) are the same three fields as for any Metric, and a Total has them too.
3. Under **How is it shown?**, set a **Unit**, **Decimals**, **Period**, **Which way is good** or a **Target from** and **Target up to** (the Target Range), or leave them empty: Ziffr takes the period of the Metrics it is calculated from, their unit where a sum or difference keeps it, and two decimals where the formula divides. The page of the new Metric says nothing of this; the Description box shows what was chosen, and **Edit details...** changes it.
4. **Create metric**.

**A longer period.** In **Period** you may choose a longer one than the Metrics it is calculated from, such as a week for daily values: the list offers only the period of those Metrics or a longer one. Under the list Ziffr says in words what that means: each Metric's days are first combined into the week the way that Metric is set to combine (added up, averaged or the last value), and then the formula is worked out. A week that is not over yet has no value, and a week counts once at least half of its days have one. To change how a Metric combines, change it on the Metric. A Metric set not to combine at all (none) cannot be combined, and `change( )` and `prev( )` cannot be used with a longer period; the form says so under the list. A Starter Kit may carry exactly what this form allows, and nothing more.

You can only pick Metrics you own or edit. Someone who is only shown a Metric cannot calculate from it, because a calculated Metric shows its inputs' values to whoever it is shared with: ask its owner to make you an Editor, or to make the Metric. If you later lose the right to edit one of its Metrics, the calculated Metric shows no values ("Its owner can no longer share one of the Metrics it is calculated from") until you may again. An Editor who changes its formula may use only Metrics its owner may share as well. A formula that names a Metric you may not use is refused, as if it did not exist when you cannot see it at all. Ziffr refuses a formula with Metrics counted by different periods, or by a longer period than the Metric's own (a week cannot be split into days), with a Derived Metric among them, or with an input set to Aggregation none (except in the two functions below), and says why; nothing is made then.

**Numbers offered by another Workspace.** Where [Offers](21-offered-metrics.md) are on, a formula may also use a number another Workspace of your Organisation offers you, but only when its Offer has **Allow use in calculated Metrics** switched on. Ziffr then keeps the worked-out values as your Workspace's own: they stay when the Offer ends and nothing is added after. The Metric's page says "Calculated from offered numbers. Uses numbers offered by" and names the Workspace, and after an end it says **Source withdrawn**, with **Resume** for its owner once the number is offered again. Only members of your Workspace see it, unless every offered number it uses reaches beyond the members. It cannot be offered on, has no Alert and is left out of a Starter Kit. See [Offered Metrics](21-offered-metrics.md#who-in-the-target-can-see-it).

**Compared with the period before.** Two functions reach back one period:

| Write | It means | Example |
|---|---|---|
| `change({odometer})` | this period's value minus the previous period's | `change({odometer}) / 7`: kilometres per day from a weekly odometer reading |
| `prev({odometer})` | the previous period's value | `{sales} - prev({sales})` is the same as `change({sales})` |

Press **change( )** or **prev( )** in the form, then pick the Metric to put it inside. The previous period is the one right before, counted by the Metric's own period. If the previous period has no value, there is no value for this one either: Ziffr never works out a change across a gap. The first period has no change yet. A Derived Metric that uses `change` or `prev` is shown by its own period only: by month, quarter or year it says "Shown by its own period" and why, because "the previous quarter" of a monthly Metric would be a different number than the one you asked for. It also has no Comparison to date (MoM, QoQ) but the previous period and the year before work.

#### Reading a target

`target({commit})` is the target of another Metric for the period, so a number you have set once need not be sent in again. For example `target({commit}) - {commit}` is what is still missing, and `{commit} / target({commit}) * 100` the share reached. Press **target( )** in the form, then pick the Metric.

| The Metric has, for the period | `target( )` gives |
|---|---|
| a value in its **Target Series** | that value |
| no value there, and a Target Range with one bound ("at least 500" or "at most 40") | that number |
| no value there, and a range whose two ends are the same number | that number |
| no value there, and a range with two different ends | nothing: Ziffr picks neither end and no middle |
| neither | nothing |

Where `target( )` gives nothing, the period stays empty, never 0. A Metric page and its Widgets say so when no period at all can be worked out. The Metric needs a **value** in the period too, as every Metric in a formula does: a week without a Commit has no gap, even though its target is known.

**Keep a target that changes in the Target Series.** A Derived Metric is worked out afresh each time it is shown, so changing a Target Range changes the results of **past** periods as well: a new quarter's quota typed into the range rewrites last quarter's gap. Give each period its own value on [the Targets tab](#the-targets-tab) (paste a column for the whole quarter), and every period keeps the target that was true for it. A Lock holds values, not targets. A Snapshot keeps what it showed.

**By month, quarter or year** the target is the one the chart shows for that span: the Target Series combined by the Metric's Aggregation when every period counted has a value. If only some of them have one, there is nothing for that span. If none has, the Target Range's number counts for an average or a last value, and not for a sum, since "at least 100 a month" is not a number for a quarter. A span that holds [values condensed](#retention) by a Retention has none.

The same rights apply as for values: you can read only the target of a Metric you own or edit, and a Derived Metric shows what it works out to whoever it is shared with. The Metric you read a target of cannot be deleted while the formula names it. **What if** does not follow a formula that reads a target.

A formula is read whole or not at all. It may hold `+ - * /`, brackets, numbers such as `12` or `0.5`, other Metrics, and `change( )`, `prev( )` and `target( )` of one Metric. Ziffr refuses a formula with anything else, such as `^`, `%`, `1e3`, `.5` or two values without a sign between them, rather than compute a number from the part it could read. It also refuses inputs counted by different periods, or by a longer period than the Derived Metric (a week's number cannot be split into days), and inputs set to Aggregation none. A Derived Metric may have a longer period than its inputs (a week from days): each input is first combined into that period by its own Aggregation, a period counts once at least half of its days or weeks have values, a period that is not over has no value yet, a week counts in the month that holds most of its days, and `change` and `prev` are refused. If a Derived Metric's inputs are changed later so that they no longer fit, its page and its Widgets say why ("Its inputs are counted by different periods") instead of showing an empty chart.

### Adding up Metrics (a Total)

A **Total** is a sum over a list of Metrics it keeps, such as the Commit of every salesperson. Unlike a formula it does not name its Metrics in writing: you add and end them on its page, and past totals stay as they were.

To make one, choose **New metric**, then **Calculated**, then **Total**:

1. Give it a **Name**.
2. Tick the Metrics under **Which Metrics does it add up?** You can add up 1 to 50 Metrics that you own or edit, that take values and that share a period, unit, number format and **Aggregation**. A Metric with Aggregation **Does not combine** (a rate) cannot be added up. Once you tick one, those that do not go with it are greyed out. The Total takes all four from them.
3. **Count them from**: the first period they count in. Left at **First period with a value**, they count from the first period one of them has a value, also a value that comes later: history you paste or that a Feed sends after you made the Total is counted. A period still has a sum only when every Metric counted in it has a value. The Total's page then reads **Counted from its first value**.
4. **Target**: either **Its own target**, such as the team's quota, or **The targets of its Metrics, added up**. Added up, a period has a target only when every Metric counted in it has one target number for it (see [Reading a target](#reading-a-target)).
5. **Create metric**.

A period has a sum only when **every Metric counted in it has a value**. Ziffr never shows a smaller sum in its place and never counts a missing value as 0: someone with nothing sends 0. A sum in which a value still waits for Approval, or was sent back, is marked **Not approved** until each is final. A formula may read a Total, `target( )` of it included. Over a month, quarter or year a Total combines its own periods by its Aggregation, like any Metric.

#### Who sees its numbers

A part of a total is often one person's number, so a Total's numbers are held more tightly than a calculated Metric's:

- A period is shown only to a person who may see **every Metric counted in it**. Anyone else you share the Total with sees its name, description and own target, and for the period "Not shown: you do not see every Metric it adds up." A formula that reads it shows them nothing for that period either.
- Its owner must own or edit every Metric it adds up. If they no longer do, it shows no values to anyone.
- Which Metrics it adds up is listed to each person only as far as they may see them.

Its owner can open it: **Also show this total to people who do not see every Metric…** on its page first lists what it adds up, who will newly see its numbers, whether one of them can then work out a single Metric's numbers, and the View Links, Snapshots and formulas that show it. After **Show it to them**, everyone who sees the Total sees its sums, past periods included, and reads the [Value Notes](#value-notes) written on the Total, though never a name or value of a Metric they do not see. Where the Total takes its target from its Metrics (**Its Metrics’ targets added up**), they also learn the sum of those targets, future periods included, and whoever can work out a single Metric's numbers can work out its target too. For a Metric counted **from its first value**, as those of a Total set up from a Starter Kit are, that includes history pasted or sent later for earlier periods, also periods before the Total was made. If one of those lists changed in the meantime, Ziffr shows them again. **Stop showing it to them** closes it at once; files already made cannot be taken back. Only the owner opens a Total, in the app: not an Editor, not an Admin, no program or assistant, and not in the demo. Handing it over closes it. The Audit Log records both.

The same rule holds everywhere, judged at the time of reading:

- A **Snapshot** keeps with each period which Metrics it counted. Whoever opens it gets a period if they may see every one of those now, or the Total is open now. So closing a Total also hides it in older Snapshots.
- A **View Link** shows a Total's numbers only while it is open, or where the link itself shows every Metric counted. Frozen links too. Before you make a link, the panel says which numbers would stay empty.
- An **Alert** about a Total works with the numbers you may see, and waits until every value counted is approved, also if it asks for values not approved yet. A **Heads-up** about one Metric does the same, in the app only: none is sent to you as a message. Heads-ups that compare two Metrics leave Totals out. A message already waiting to be sent, such as during your Quiet Hours, is not sent if a Total it quotes has been closed to you meanwhile.
- The **API** and the **MCP Server** give a program the periods its key's creator may see, and say that a Total is open and whether periods are left out. No program makes, changes, opens or closes one.

#### Changing what it adds up

Under **What it adds up** on the Total's page, its owner and Editors:

- see how the latest periods stand: the sum, or how many of its values are in ("4 of 5 in", for someone who sees every one counted). Where it counts from the first value, periods before the values you see are not listed, apart from the one before the running period;
- **add** a Metric, counted from a period they pick (they need to own or edit it, and so must the Total's owner). Totals of earlier periods stay as they were, also when they only come in later, unless you pick an earlier period;
- **end** one with **Up to …**: it counts up to that period and no longer after; **Counts from now on** takes the end away;
- **remove** one altogether, which changes past totals too;
- choose its **Target**.

While a Total is open, only its owner changes the list, and confirms that those who see it learn the change, and through it a single Metric's numbers.

A Metric that a Total adds up cannot be deleted, and its period, unit, number format and Aggregation stay until it is removed from the Total. A Total takes no values and has no Breakdown, Sources, Workflow or Retention of its own. A [Workspace Export](16-workspace-settings.md) carries a Total where it holds every Metric the Total adds up; imported, it is closed. A Starter Kit can bring a Total, which [Set up](19-starter-kits.md#set-up-with-positions) makes over every line; **Export as Starter Kit** leaves Totals out, and **Download values** leaves them out as it leaves out calculated numbers.

### Retention

A **Retention** says how long the Metric keeps its values, and what then happens to older ones. The box shows what is in force ("none: values are kept" until someone sets one). Nothing is ever condensed or deleted unless a person turns it on here.

The Metric Owner, Owners and Admins see the form. Choose **Keep values for** 2, 3, 5, 7 or 10 years (or **Other**, in months, at least 13 so that a comparison with last year always has its whole span), and **Then**:

- **Nothing: keep every value**, which turns a Retention off.
- **Condense into longer periods**: values older than the keep time become one **Condensed Value** per week, month, quarter or year (the choice depends on the Metric's period), made with the Metric's Aggregation. Widgets that show the longer period, or any longer one, show the same numbers as before; only the detail below it goes. Quarters and years are those of the fiscal year. A Metric with Aggregation none cannot be condensed, and the form says why; it can be deleted or kept.
- **Delete**: values older than the keep time are deleted with their history.

**Show what it would do** counts what the setting would do today, without changing anything: how many periods and values, how many Condensed Values would be made, from which period to which, the Breakdown rows, earlier values (Superseded Values), Targets and Projections of those periods, the forecasts of past periods (also of periods that never got a value), locked periods, and how many Snapshots and frozen View Links already show them (named where you may open them). A period that an open question, task, Correction or approval still holds is left alone and counted as held back. Snapshots, decks and View Links keep what they showed, also after a delete; delete those first if they must go too. Ziffr refuses a delete while another Metric is derived from this one, and a condensing into a longer period than a Derived Metric reads by.

**Turn on…** is enabled once the numbers are shown. Turning it on, keeping values for less time, condensing into another period, or going from condensing to deleting needs this confirmation: a dialog repeats the counts, and for a delete you type the Metric's name. If the numbers changed since you looked (new open work, a Lock), Ziffr refuses with "The numbers changed; look again." and you show them again. Making the keep time longer, going from deleting to condensing, and turning it off need no confirmation and take effect at once.

A confirmed Retention does not start at once. It starts on the 8th day, and the box says so, such as "Values before 1 November 2024 will be condensed into months from 28 November 2026." Until then anyone who may set it can press **Cancel**, and nothing has been changed. The Metric's owner and the person who set it get a message when it is scheduled and one the day before. Cancelling and every setting are written in the Audit Log.

#### What the daily run does

Once it has started, a job does the work once a day, in small steps (at most 5,000 values a day for each Metric), so a first run over many years of values takes several days. The box says when it last looked. It holds to these rules:

- **It takes no more than you confirmed.** If more old values have arrived since you looked (an import of old history, say), it does nothing and the box says so: look at the numbers again and confirm again. Values that grow old as time passes are not more than you confirmed; that is what "keep for N months" means.
- **It checks before it deletes.** To condense a span it first makes the Condensed Value, then works out every longer period again from the original values and compares the numbers, and the Targets, exactly. Only when they are the same does it delete the originals. If they differ, the span is left as it is, nothing is lost, and the box says which span.
- **It leaves open work alone.** A period an open question, task, a Correction waiting for a decision (also when its task was closed) or an approval holds is not touched, and is condensed or deleted the day after the work is closed.
- **It stops when it keeps failing.** After three failed runs in a row it stops for that Metric and the box says so. Nothing is lost by a failed run. Confirm the Retention again once the cause is fixed: with the same setting shown, the button reads **Confirm again…**, and the Retention waits its 7 days anew.
- **A delete offers a download first.** In the confirmation, **Download these values** gives a CSV of exactly what would be deleted: the values, the earlier values they replaced, the Breakdown rows and the Targets. The download is written in the Audit Log. Locked periods that are deleted take their Lock with them.

Each run that did something is written in the Audit Log as the Retention run of the Metric, with counts and never a value; a span left alone and a Metric held back or stopped are written too. A Projection of a past period older than the keep time is deleted in both modes: it was never a value. Condensed periods take no more values. When days are condensed into months, a week that starts in one month and ends in the next is left as days. A value that arrives later for a period that was deleted is not refused; it is held to what you confirmed, so the box asks you to look at the numbers again before more is taken. If you change from months to quarters, months condensed already are left as they are. The download before a delete holds every Breakdown row of those values, also the ones replaced since.

A Workspace can have a default Retention, copied into each new Metric when it is made (see [Workspace settings](16-workspace-settings.md#retention)); it waits its 7 days too, and can be cancelled here. The Retention cannot be set through the API or an assistant: they can only read it, with the Metric (`retention`, and `retention_pending` with its first day while it waits), and a Condensed Value in the Metric's values says how many periods it stands for (`condensed_from`). The Usage page suggests a Retention for Metrics with many old values nobody opens (see [Workspace settings](16-workspace-settings.md#usage)); following the suggestion fills this box in and shows its counts, and sets nothing. Not available in the demo. A Derived Metric has none: it stores no values.

### Workflow

A **Workflow** is the path the Metric's value takes each period: who is asked, when they are reminded, who steps in, which values need **Approval**, and when the period locks. This box is described in detail in [Workflows and approvals](11-workflows.md#a-metrics-workflow-box). In short:

- The **Workflow** menu chooses one of the Workspace's Workflows, or **None: values publish as they come**. Only the Metric Owner changes it.
- With a Workflow, the box shows the last period that has ended, its **Due Date**, and where its value is, such as "asked, waiting for the value" or "published and locked", with a link to open the Workflow.
- **Lock** or **Unlock** the last period, for the Metric Owner.
- **Stand-ins**: for each Submitter, who is asked instead when they are **Away** or have not answered. Only the Metric Owner chooses. A Guest cannot be chosen as a Stand-in; one chosen before keeps being asked, and the list says "A Guest cannot fill in for Sara: choose another Stand-in."
- **Fill in for …**, for the Metric Owner and the Workflow's owner (see [Filling in a value for someone](#filling-in-a-value-for-someone)).

### Who submits

The **Submitters** of this Metric: who may send values for it. Ziffr recognises them by their Slack name or mail address, or by their personal form link. Each row shows the person and either **Open form link** (when the Web form is one of the Sources) or the link's code. A Stand-in who has been asked to step in is listed too, with a form link of their own.

Under each person a line says where their next **Prompt** will go and why, for example "Next request: by Slack", or "Can't reach: link Slack" when none of the ways this Metric accepts reaches them. The owner and Editors see it for everyone; anyone else who submits sees their own line. On your own line the fix is a link: **Link Slack** or **Connect Telegram** on **Connections**, or **Add an email address** in your profile. A request goes only by a way the Metric accepts values by (see **Values arrive by**) and that reaches the person: if your usual way is not one, the line names the way it goes instead and why. When nothing reaches the person the request waits in the **Outbox** as "Not sent: …", is never sent by email or anywhere else instead, and the owner gets one message about it.

A Feed is listed with the word "Feed". The owner and Editors see **Remove** next to it; after you confirm, that Feed can no longer send values for the Metric. The values it already sent stay.

The owner and Editors also see a **Figure** field under a Feed, with **Save**: a short text for this Feed and this Metric (1 to 80 characters: small letters, digits and `: = . _ -`) that the Feed reads back with the list of its Metrics, so one Feed that brings in many Metrics knows which is which. A figure for one person, with a part such as `owner=…`, can be chosen only by an Owner or Admin; for anyone else the field says so and Save stays off. Empty the field and save to clear it. It goes away when the Feed is removed here.

A Metric's Who submits has no n8n or Zapier buttons. To have n8n or Zapier send values, use **Fill from n8n** or **Fill from Zapier** on the page after [Set up](19-starter-kits.md#set-up-with-positions): they make the Feed and its key and give you the workflow or the copy blocks. The Feed then appears here, and you add or remove it like any other.

**Values from a Feed** (for the owner and Editors) adds one of the Workspace's Feeds as a Submitter: pick it and choose **Add**. Its values arrive through the API, so the **API and Feeds** Source is turned on by itself. Owners and Admins create Feeds (see [Connecting Ziffr](04-connecting.md#feeds-numbers-from-other-systems)); a Feed is never sent Prompts. With no Feed left to add, the choice gives way to **Create a Feed…** for an Owner or Admin: name it, and it is made and added to this Metric at once; its key is made next under Connections, Coming in, Feeds. Everyone else is told to ask an Owner or Admin to make a Feed. With Feeds left, **Create a Feed…** sits beside **Add**.

**Add a person** works the same way: with nobody left to add, an Owner or Admin sees **Invite someone…**, which opens Members and Groups, where Members and Guests are invited; once they have joined, come back and add them here. Others are told to ask an Owner or Admin. In a Practice Workspace, a Showcase Workspace or the demo nobody can be invited and no Feed can be made, and the box says so.

#### When someone unsubscribes

A Submitter who unsubscribes from requests by email (or stops them on Slack or Telegram) is no longer asked that way. The owner of each Metric concerned gets one message, such as **Sara is no longer asked for numbers by email**. It lists only the Metrics that owner owns, says who is still asked and whether Ziffr still asks the person another way, and names the numbers nobody else is asked for, which will stay empty. Its button, **Choose someone else**, opens **Who submits**. Ziffr sends such a message at most once a day for one person.

The Metric shows it too, to its owner, its Editors and the person themselves, and to nobody else:

- Under the person in **Who submits**: **Not asked by email (unsubscribed)** in place of the next request, or beside it when another way still reaches them.
- Above the numbers, for the owner and Editors, when nobody is left to ask: **Nobody is asked for this number, so it will stay empty**, with **Choose someone else**.
- Above the numbers, for the person: **You are not asked for this number by email**, with **Get them by email again**; **Ask me now** says nothing was sent and leads to [Emails](17-your-settings.md#emails).

Under the person, **Copy a link to send …** copies their personal form link, for those who may open it (the owner, Owners and Admins), when the Metric takes values by **Web form**: send it to them and they can still enter the number. The owner also has **Ask whether they want the emails again**: Ziffr sends the person one email, and nothing changes unless they confirm. It can be sent once in 30 days, only to the address they unsubscribed from, and the owner never sees its link. If a Contact's address was changed since, it is not sent.

Where Ziffr offers to ask by email now (**Ask me now**, adding a Submitter, **Ask for missing values now**, setting up from a Starter Kit), it says that the person unsubscribed instead of reporting a request as sent.

#### Adding and removing a person

People are chosen as Submitters when the Metric is created or duplicated, and the Metric's owner and its Editors can change them here at any time. Neither is offered in the demo, and a Derived Metric or a Total takes no Submitters.

Who you can add depends on who you are, because a Submitter sees the Metric:

| You are | You can add |
| --- | --- |
| The **Metric Owner** | Any member, Guest or Contact of the Workspace |
| An **Editor** | Only people who see the Metric already, for instance through a **Share** or a dashboard shared with them. For anyone else, ask the owner to add them: "Only the owner can add someone who does not see this Metric yet." |

The same holds through the API and assistants. An Editor who removes someone who then no longer sees the Metric cannot add them again; the box says so before you confirm.

**Add a person** lists the people you can add who do not submit this Metric yet. Pick one and choose **Add…**. A box says what will happen before anything does:

- A member or Guest will see the Metric, with its values and history, and can send in its values. You do not have to share it with them as well. A Contact does not sign in: their personal form link shows the Metric's name and description and the current value, and takes theirs.
- Ziffr makes them a form link for this Metric (usable when it takes values by **Web form**).
- **Ask them for the current value now** is ticked: a **Prompt** goes out at once, by a way that reaches them. Ziffr makes at most one such first request a day for a person and a Metric: someone asked for it in the last day, for instance removed and added again, is added without a new one, and the message says so. Untick it to send nothing now. They are then asked when the Metric's Workflow next asks or reminds; a Metric without a Workflow asks nobody by itself. A Contact receives their form link only with a request. An archived Metric asks nobody.

Choose **Add as Submitter**. The message that follows says what was sent, or that the request waits in the **Outbox** and why.

**Remove** is next to each person. After you confirm:

- Their own form link for this Metric stops working. Requests to it that wait to go out or are kept in the **Outbox** are not sent. The values they sent stay.
- Their **Stand-in** for this Metric ends, and the Stand-in's form link for them stops working too. If the person removed stands in for someone else here, they stay that person's Stand-in until the Metric's owner chooses another.
- Unless they own the Metric, it is shared with them, or it reaches them another way (such as a dashboard shared with them, or as a Stand-in), they no longer see it.
- If nobody else submits it, nobody is asked for its values any more.

Questions and Tasks already open stay as they are: a removed person goes on reading the Threads they are on, and Tasks and the **Approver** steps of a Workflow that name them stay until somebody changes them.

Each person added or removed later, here or through the API, is written in the [Audit Log](16-workspace-settings.md#audit-log), with whether a first request was made for them.

#### Fill from a data warehouse

If your numbers sit in BigQuery or Snowflake, there are two ways to fill a Metric from them, and neither gives Ziffr your warehouse login ([ADR 0006](../adr/0006-feeds-run-outside-ziffr.md)): the query runs where you put it, with an identity you own, and only the figures it returns are sent.

| You want | Use |
| --- | --- |
| A command-line Feed in a file you keep in git, run by cron, a container or a scheduled job; a query for each Metric, with an optional Breakdown | The SQL Feed, below |
| To run nothing yourself, and you already use n8n | **Fill from n8n** with the **BigQuery** or **Snowflake** template, one query for all your Metrics, once a month ([BigQuery](../automations/bigquery-feed.md), [Snowflake](../automations/snowflake-feed.md)) |

For the SQL Feed, an Owner or Admin first makes a Feed and a Feed Key under [Connections → Coming in → Feeds](app:/connectors/coming-in/feeds), and each Metric's owner adds the Feed under **Who submits**. You install the warehouse's own package next to the Feed yourself (`npm install @google-cloud/bigquery` or `npm install snowflake-sdk`); Ziffr does not ship them, and a file that asks for one that is missing stops with a message naming it. The file holds one query per Metric slug. Write `:period_start` (the period's first day) and `:period_end` (the day after its last); the Feed turns them into the warehouse's own bound parameters, so nothing is pasted into the query. A query returns one row whose first column is the value; no row, or null, means no value yet. Only a single `select` (or `with ... select`) is accepted.

**BigQuery.** Save this as `warehouse.yaml`:

```yaml
name: Warehouse
dialect: bigquery
project: my-company-data
max_bytes_billed: 10737418240 # optional; 10 GB is the default
metrics:
  monthly-revenue:
    value: |
      select sum(amount) from `my-company-data.sales.orders`
      where order_date >= :period_start and order_date < :period_end
```

The Feed signs in with the Google Cloud application default credentials of the machine that runs it, so set `GOOGLE_APPLICATION_CREDENTIALS` to a service account's key file (or run it as an identity the machine already has). The project can instead come from `GOOGLE_CLOUD_PROJECT`.

```sh skip="needs a Feed Key and a BigQuery project"
export ZIFFR_URL=https://ziffr.example.com ZIFFR_FEED_KEY=zk_...
export GOOGLE_APPLICATION_CREDENTIALS=/secure/ziffr-feed.json
npx @ziffr/feed-sql run warehouse.yaml --dry-run
npx @ziffr/feed-sql run warehouse.yaml --backfill 24
```

`--dry-run` runs the queries and shows what would be sent without sending anything; `--backfill 24` also fills the 24 periods before the current one that have no value yet (the first run). To keep it going, schedule `npx @ziffr/feed-sql run warehouse.yaml` once a month with cron, a GitHub Action or any scheduled job, with the same environment variables ([the Feeds guide](../guides/feeds.md) has an example).

- **The role:** give the service account BigQuery Data Viewer on the datasets it reads and BigQuery Job User on the project, nothing that can write.
- **The cost cap:** BigQuery bills by bytes scanned. Every query is dry-run first; if the estimate is above `max_bytes_billed` (10 GB unless you set it) the Feed stops with a message naming the estimate and the limit, and otherwise runs the job with the same limit. Filter on the table's partition column, as the example does, to stay far below it. The cap is a safety stop, not your bill: Ziffr does not know your prices.

**Snowflake.** Save this as `warehouse.yaml`:

```yaml
name: Warehouse
dialect: snowflake
warehouse: FEED_WH
role: ZIFFR_FEED_RO
database: ANALYTICS
metrics:
  monthly-revenue:
    value: select sum(amount) from orders where paid_at >= :period_start and paid_at < :period_end
```

Login is by key pair and comes from the environment only; the file names the warehouse, role, database and schema, never a secret. Create the key with `openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out ziffr_feed.p8` and attach its public half to the Snowflake user with `alter user ZIFFR_FEED set rsa_public_key=...`.

```sh skip="needs a Feed Key and a Snowflake account"
export ZIFFR_URL=https://ziffr.example.com ZIFFR_FEED_KEY=zk_...
export SNOWFLAKE_ACCOUNT=myorg-myaccount SNOWFLAKE_USER=ZIFFR_FEED
export SNOWFLAKE_PRIVATE_KEY_PATH=/secure/ziffr_feed.p8
npx @ziffr/feed-sql run warehouse.yaml --dry-run
npx @ziffr/feed-sql run warehouse.yaml --backfill 24
```

Use `SNOWFLAKE_PRIVATE_KEY` for the key's text instead of a path, and `SNOWFLAKE_PRIVATE_KEY_PASSPHRASE` if the key is encrypted. The two options and the schedule work as for BigQuery.

- **The role is the real control:** give the user a role that may only read, for example `usage` on the warehouse and the database and `select` on the tables it needs. The Feed's own check (one `select` statement, no batches) is a backup, not a substitute.
- **Warehouse size:** point the Feed at an X-Small warehouse with auto-suspend, so a monthly run costs little.
- **Timeout:** each query stops after 30 seconds unless you set `statement_timeout_ms` in the file.

The Feed's [README](../../packages/feed-sql/README.md) has every setting of the file.

## Sharing a Metric

**Share** belongs to the Metric Owner. For each person, and for each Group, choose **No access**, **Viewer** or **Editor**.

The Share panel has four sections. **Who has access** lists everyone who sees it and where each one's access comes from (owns it, submits it, shared directly, through a Group, on a dashboard or deck); a person can have it in several ways. **Share with a person** lists the people already in the Workspace, each with one menu: **No access**, **Viewer** or **Editor**, with a line saying what each lets them do. **Share with a Group** does the same for each Group, and says that **Everyone in the workspace** is every Member, now and later, and never a Guest. **Good to know** says that being a Member gives nothing by itself, that removing a Share leaves the other ways, and how to show something to someone without an account. When you take a Share away and the person still sees it another way, the panel says so. Your own Metric can still sit on a dashboard or deck you cannot see (the person who owns it, or who has it shared, sees what is on it). When it does, the panel says how many and offers **Take it off dashboards and decks I can't see**: one press takes the Metric off each of them, and only the owner of the Metric sees it. Each one gets a Version saying "1 Metric taken off", never which Metric, and slides that keep a Snapshot's numbers stay as they are. To share with someone who is not in the Workspace yet, Owners and Admins use **Invite and share** at the end of **Share with a person**: type the address, choose **Member** or **Guest** (a Guest only ever gets a view) and the level for this thing. The invitation mail names what you shared, and the Share takes effect only when they accept; until then they show under **Invited, not joined yet** in **Who has access**, with **Take back** to withdraw the Share (the invitation stays). If you lose the right to share it in the meantime, they join but get nothing. Others are told to ask an Owner or Admin. All the ways are in [Who sees a Metric: all the ways](10-metrics.md#who-sees-a-metric-all-the-ways).

| Role | What they can do |
| --- | --- |
| **Viewer** | See the Metric, its history and comparisons, use it on their own dashboards and analyses, and assign questions and tasks about it. |
| **Editor** | Everything a Viewer can, and change its description, its Sources, its Target Series and Projections, and [who submits it](#who-submits): which Feeds, and people who see the Metric already. A Guest is never an Editor of a Metric. |

Deleting the Metric, sharing it, choosing its Workflow and Stand-ins, locking periods, accepting **Corrections** and restoring Versions stay with the Metric Owner. Sharing a dashboard also lets everyone on that Share see the Metrics on it (see [The Dashboard screens](12-dashboards.md)).

### Who sees a Metric: all the ways

A person sees a Metric when **any one** of these holds:

1. They **own** it.
2. They **submit** it (they are its Submitter).
3. A **Share** names them, or names a Group they are in. That includes the built-in Group **Everyone in the workspace**: every Member, now and later, never a Guest.
4. It is on a **dashboard or deck** shared with them, or on one they **own**. They see it through that dashboard or deck. An Editor who adds a Metric to a dashboard is first asked when someone would newly see it, the dashboard's owner included: "3 people will also see this Metric. Add it?"

An **invitation** that carries a Share (**Invite and share**) gives nothing until it is accepted; then it is a Share like any other (way 3). Being a Member of the Workspace, or an Owner or Admin of it, gives **no Metric by itself**: a Workspace Role grants no Metric. **Everyone in the workspace** is a Group like any other, so it only counts where a Share names it. When two Shares give different roles, the stronger one wins (**Editor** over **Viewer**). Removing one way leaves the others open.

A **View Link** is not one of these ways: it exists only for a dashboard or deck, never for one Metric.

**A Member** (the Metric is not theirs, they do not submit it, and it is on no shared dashboard or deck):

| Share with the person | Share with Everyone in the workspace | Do they see it? |
| --- | --- | --- |
| none | No access | No (being a Member grants nothing) |
| Viewer | No access | Yes (directly) |
| none | Viewer | Yes (through Everyone) |
| Viewer | Viewer | Yes (the stronger role wins) |
| removed | Viewer stays | Yes (still through Everyone) |
| Viewer stays | removed | Yes (still directly) |
| removed | removed | No |

**A Guest** (a Guest is not in Everyone in the workspace):

| Share with the person, or a Group they are in | Share with Everyone in the workspace | Do they see it? |
| --- | --- | --- |
| none | Viewer | No (Everyone leaves Guests out) |
| Viewer | any | Yes |
| removed | any | No |

**Doors that stay open when you remove a Share:**

- The person **submits** the Metric.
- The Metric is on a **dashboard or deck shared** with them, or on one they **own** (the owner of a dashboard or deck sees every Metric on it, whoever added it).
- The person **owns** it.

## Versions

**⋯** → **Versions** opens a panel on the right that lists the Metric's description as it was after each change, newest first: who changed it, when, and what changed, such as "Changed its description", "Changed how it is defined" or "Takes values from the Feed …". A change of how the Metric is calculated is always a Version of its own, so you can see when the number began to mean something else and what it said before. Changes by one person within ten minutes form one Version.

The Metric Owner can:

- **Restore** an earlier Version. Restoring adds a new Version, so nothing is lost.
- **Name** a Version, or name the current state, such as "Board pack Q3, final", to find it again later.

Versions keep the description only. Values are never changed by restoring; replaced values live on as Superseded Values.

## Duplicating a Metric

**Duplicate** opens the new metric form, filled in from this Metric, titled "Duplicate …". The name gets "(copy)" added. The duplicate is a new Metric of yours with the same description, Sources and people who submit, and, if the original has one, a ticked **Workflow** box to keep the same Workflow. Values, Shares, Target Series and history stay with the original. Feeds are not copied: choose them again on the new Metric. Confirm with **Create duplicate**.

Duplicating is also the way to count a number in a different period, since a Metric's period is fixed once it has values.

## Archiving a Metric

**Archive…** puts aside a Metric you no longer track, without deleting anything. Confirm with **Archive the Metric**. If a [Total](#adding-up-metrics-a-total) you may change adds it up, the same dialog asks up to which period it counts there (proposed: the last one it has a value for). An **Archived Metric**:

- keeps its description, values, history and Versions, and its page stays readable, marked **Archived** with the day it was archived;
- asks for nothing: its Workflow skips it, so no Prompt, reminder or Escalation goes out for it, and **Ask me now** is gone;
- takes no values: a value sent for it by the form link, email, Slack, Telegram, the API or a Feed is refused with "This Metric is archived". A Feed that also submits to other Metrics keeps working for them;
- is listed only under **Archived** on the Metrics list, not in the Pool or in the lists you pick Metrics from;
- keeps being drawn in the widgets and decks that show it, marked **Archived**;
- does not count towards the Workspace's Metrics when it has a limit.

**Bring back** on its page makes it a Metric in use again: it is asked for and takes values from then on. The **Audit Log** keeps who archived it and who brought it back.

## Deleting a Metric

Only the **Metric Owner** deletes a Metric. Deleting is for good: its values and their history, Breakdowns, targets, Projections, questions, tasks and form links go with it. If you only want the requests to stop, [archive it](#archiving-a-metric) instead; **Archive instead** is in the same window.

Open the Metric and choose **⋯** → **Delete…**. To delete several at once, tick them in the Metrics list and choose **Delete…** in the bar beside **Download values** (at most 50 at once).

**1. Look at what can be deleted.** The window lists the Metrics that can go and those that stay, each with the reason:

- you are not its Metric Owner;
- another Metric is calculated from it, or a [Total](#adding-up-metrics-a-total) adds it up. Tick that Metric too, and Ziffr deletes them in the right order. Otherwise change the formula, or remove it from the Total, first;
- it is on a dashboard or in a deck you cannot change, or in someone else's saved widgets;
- a **View Link** that still works shows it and only someone else can revoke it.

Dashboards, decks and Metrics you may not see are counted, never named.

**2. Tick the changes Ziffr may make for you.** Nothing is ticked at first, and each tick lists what it changes:

- **Take them off dashboards**: a widget that shows one list of Metrics keeps the others; any other widget that shows a picked Metric is removed, with everything in it. Your saved widgets are changed the same way.
- **Take them out of decks**: a deck that Ziffr made loses every slide that lists a picked Metric, whole, with its answers. A [deck made with the old editor](14-decks-and-themes.md#decks-made-with-the-old-editor) loses what drew the picked Metrics from its stored slides.
- **Revoke these View Links**: each listed link stops working as a whole, not only for these Metrics.

Dashboards and decks keep their Versions, but a Version that showed a deleted Metric cannot bring its numbers back.

**3. Download the record.** **Download the record** saves a ZIP file with one folder per Metric: `definition.csv` (what it is, how it is defined, its owner and settings), `values.csv`, `value-history.csv`, `forecasts.csv` (values given ahead for periods that had not begun, with their notes, parts and whether they were approved), `breakdowns.csv`, `breakdown-history.csv`, `targets.csv`, `projections.csv`, `questions-and-tasks.csv` and, for a calculated Metric or a Total, `calculated-values.csv` with its numbers as you see them. The files are written like [Download values](#download-values): numbers in the Workspace's Number Style, semicolons where it writes a decimal comma, UTF-8 with a byte-order mark, and a text that starts like a formula gets an apostrophe. Ziffr cannot read the file back in. One record holds at most 500,000 values, earlier values included; over that, delete in parts. The download is written in the **Audit Log**.

**4. Confirm.** Delete unlocks once you have downloaded the record of exactly the Metrics that can be deleted. Type the Metric's name, or for several the words shown, such as `delete 3 Metrics`, and choose **Delete … for good**. If something changed in between, such as a new value or reply, Ziffr deletes nothing and asks you to download the record again. The download unlocks deleting for 24 hours. The **Audit Log** keeps that you deleted each Metric.

**Past Snapshots keep their numbers.** A [Snapshot](12-dashboards.md#snapshots) that showed a deleted Metric still shows it, marked **(deleted)**, to the people who could see the Metric when it was deleted and may still open the Snapshot; also on slides that show its Snapshot Parts. Nobody else gets it, and someone who leaves the Workspace loses it. A View Link that shows a Metric has to be revoked before the Metric goes, and a View Link to a Snapshot made afterwards shows nothing of it: every widget that draws it is left out, and Ziffr says so before you make the link. Metrics deleted before this version of Ziffr are not shown in Snapshots.

A program that deletes a Metric through the API with its own Access Key is not asked for the record, and is refused while anything uses the Metric. An AI assistant cannot delete a Metric: asked to, it tells you what deleting would do or what stands in the way, and gives you the link to the Metric's page, where you delete it as above.

The demo's Metrics cannot be deleted: the demo can't be changed. Where visitors may change the demo, they can define Metrics of their own, change their details, Sources, targets and projections, tag, archive and bring them back, but not delete or hand them over, and not change the names and descriptions of the Metrics the demo started with (see [Trying Metrics, questions and sharing in a demo that can be changed](07-getting-started.md#trying-metrics-questions-and-sharing-in-a-demo-that-can-be-changed)).

## Undoing a value

You can take back your latest value for a period for 24 hours after sending it. On the Metric's page a line says what you sent and for which period, with **Undo**; the answer after **Record a value** offers the same button. Ziffr asks once before it undoes anything. On a phone it is one line, "You sent 12 values in the last 24 hours · Undo", that opens a sheet with each line and its own button. Lines are ordered by period, newest first. From 768 px wide the first two lines show and the rest sit under "N more values you sent in the last 24 hours".

Values you sent together, such as 13 at once from a program or an assistant, are one line: "You sent 13 values for 20 Nov to 2 Dec 2026. You can undo them for 24 hours after sending." with one button, **Undo all**, followed by the count, and one question. Values you recorded for the Metric within a few seconds of each other count as one upload. Ziffr undoes each period on its own checks, then says how many were undone and how many were not and why, for instance that a period is locked. Up to 50 periods are listed at a time; when you recorded more, the page says "and N more you sent in the last 24 hours, not listed here".

- What was there before comes back. If there was nothing, the period is empty again and still to be sent. On a Metric that adds up values, only your latest addition is taken off.
- A question to approve or check that value is closed. Where the earlier value comes back, it is checked again as the Metric's **Workflow** says.
- A [running total](#when-a-running-total-counts) that is not final yet stays **so far** after an Undo, also when its Due Date is over: the next run of the Workflow, or **Close the period**, takes it onward.
- The value stays in the **History** of the [period's page](#a-periods-page), struck through and marked **Undone**.

**Undo** is shown only where it works. It is not offered when:

- someone else's value, or a newer one of yours, has arrived for that period;
- the value changed nothing, such as 0 added, or the number already there sent again;
- the period is locked, someone else has approved the value, or a **Correction** was made for the period;
- the value has a **Breakdown**, was imported, or was entered for someone else;
- you no longer submit values for the Metric, or the Metric is archived.

In those cases propose a Correction instead (see [Locks and corrections](#locks-and-corrections-on-a-metric)).

A program or an assistant with **Submit values** can undo what it sent itself in the same way: its own latest value for a period, for 24 hours. It does not reach a value you sent here or through another key.

## Filling in a value for someone

When a Submitter has not sent a value, the **Metric Owner** or the owner of the Metric's **Workflow** can enter it for them. The value is recorded as the Submitter's, counts for them in their Schedule, the period's progress and the reports, and always shows who typed it: "Entered by Ben for Sara".

**Fill in for …** appears under the value on the [period's page](#a-periods-page) and in the Workflow box of the Metric's page, for the period the box shows, and on the Workflows page, under each Metric in **Metrics on it**, for the period the Workflow is working on. It is there only for someone who may fill in, and only for a Submitter who holds a Token for the Metric. Before the **Due Date** it is greyed out, with the reason beside it; it opens after the Due Date has passed, or at any time while the Submitter is **Away**. A Metric without a Workflow has no Due Date, so it can be filled in only while the Submitter is Away. It is not offered for a Guest, a Feed, a period that already has a value, a locked or condensed period, a Derived or archived Metric, or a Metric whose In-period Aggregation adds up or keeps both values.

**Fill in for …** opens a form with the person (when there are several), the value, an optional **Breakdown** and note (the note is yours, as who entered the value), as on **Record a value**. When a note cannot be saved, the form stays open and says so. The Metric's checks and Workflow apply as to any value: an Unusual Value is flagged, and nobody approves a value they entered or one entered for them. The Submitter is told by their Delivery Preference and can replace the value with their own until the period is locked: they send a value as usual (their form link, **Record a value**, a reply), and the value entered for them stays in the history, struck through, with who entered it. In a locked period their value becomes a proposed Correction.

A **Stand-in** who is asked for a value in someone's place does not use **Fill in for …**: they answer the request, and the answer is the Submitter's value entered by the Stand-in. Their form link says so ("You answer in place of Sara"), and works only for the periods they were asked about.

Guests never fill in for anyone, and are not told that a value was entered for someone: it reads as the submitter's own. View Links and Snapshots show no names at all. Each Filled-in Value is in the [Audit Log](16-workspace-settings.md#audit-log).

## Locks and corrections on a Metric

For a worked example, see [How your numbers are kept](08-how-your-numbers-are-kept.md#one-week-step-by-step).

A **Lock**ed period takes no more values. When someone sends a value for it anyway, it is not recorded. Instead the Metric Owner gets a question, "… is locked. … sent … late: accept it as a correction?", with **Accept** and **Decline**. The sender sees that their value went to the Metric Owner as a proposed Correction.

What **Accept** does with a late value follows the Metric's **In-period Aggregation**:

| How a period's value is made | Accepting the late value |
|---|---|
| **Sum** | Adds it to the total as it is at that moment, so two late values accepted one after the other both count. Breakdown rows sent with it are added per label, as for a value sent in time. The question reads "… sent … late: add it to the value?", and the Metric Owner reads under it what accepting does, such as "Accepting adds it: 1,233 becomes 1,633." |
| **Keep all values** | Keeps it beside the other values: "… sent … late: keep it beside the other values?" |
| Any other | Replaces the value. |

The total is shown to the Metric Owner only. It is not written into the Thread or into any message, because the sender may not be allowed to see it. For the same reason the sender is not asked to approve or check the new total themselves: where they are the only Approver of the Metric's Workflow, the Metric Owner is asked to approve it. If the In-period Aggregation has changed since the value was sent, it cannot be accepted: **Decline** it and propose a new figure in the Thread.

Anyone answering a question or task about a value can also propose a Correction in its Thread. It takes effect only when the Metric Owner accepts it, and replaces the value, also on a Metric that adds up or keeps all values. The earlier value is then kept and shown struck through, and the corrected value goes through the Metric's Workflow again. A locked period is then no longer locked, unless the Workflow's Publish step locks it again. See [Workflows and approvals](11-workflows.md#locks).

There are two exceptions. On a Metric that keeps all values, a figure proposed in the Thread of a late value is kept as one more value, beside the others. On a Metric that adds up all values, a late value sent before Ziffr added such values to the total cannot be accepted, because it would replace the total: **Decline** it and propose a new figure in the Thread.

## Several numbers in one request

When Ziffr asks you for more than one number at the same time, by the same way, it sends **one message** that lists them, numbered, with each period and Due Date. This is a **Combined Prompt**. It comes from a day's Workflow run, **Run workflows**, **Ask for missing values now** or a set-up from a Starter Kit. **Ask me now**, a new Metric and a newly added Submitter still ask for one number in a message of its own. A reminder lists everything that is still missing, and its subject says so ("Reminder: 3 numbers due 4 Dec for Acme Sales"); when new numbers are due at the same time, one message holds both, as **New** and **Still missing**. Numbers you answer for someone as their **Stand-in** are marked "for Sara". A message holds at most 50 numbers; on Slack and Telegram it lists the first 20 and says how many more are on the form. A number answered another way is marked in your Slack or Telegram message ("Answered on email"); an email cannot be changed.

You can answer by replying (see [Answering by reply](#answering-by-reply)) or on **one page for all of them**, the link in the message. That page opens without signing in, for 30 days: anyone who has the link can enter these numbers, so keep it to yourself. It shows for each number what its own form link shows (name, description, period, the value already there and the In-period Aggregation), a field for the number, **Add a note** and a **Breakdown** behind a button, and one **Submit**. Rows you leave empty are skipped, each row says what became of it, and you can open the page again for the rest. Once everything you sent was recorded, a **Thank you** screen takes the list's place, with what was recorded and **You can close this tab.**; **Change it** brings the list back. If something was refused, the list stays with what you typed. On Slack the message also has **Enter all**: a window with a number and a note for each (up to 40; the rest are on the page), whose results Ziffr posts in the message's thread. Each value goes its own Metric's way: In-period Aggregation, Lock, Workflow and Approval.

## Answering by reply

Reply to the email, in the thread of the Slack message, or to the Telegram message.

**One number.** Send the number, such as "45". Lines under it are its **Value Note**: words saying what is behind the number, which everyone who sees the Metric can read. So are words on the same line that you label, as in "42. Note: includes one big order". In an email, the note ends at the first empty line, at a closing such as "Best regards", or at your signature; quoted text is left out. A note has at most 1,000 characters; a longer one is cut, and Ziffr says so. Words with no number record nothing. Where a sentence holds a number but does not clearly give it as the value, Ziffr records nothing and asks "Did you mean 42?": reply "yes", or send the number alone ([how Ziffr reads a number](04-connecting.md#how-ziffr-reads-a-number-you-send)).

**Several numbers.** Send one line for each, with its number from the message or the Metric's full name: "1: 45". Words under a line are that number's note. Numbers without "1:" are taken in order only when there is exactly one for every number the message listed, also those answered meanwhile or no longer asked: their lines are skipped, and Ziffr says so. With any other count, also a single number while one is still open, nothing is recorded and Ziffr asks which number is which. Ziffr answers with what it recorded and what is still open. Where only a number came, the answer may end with [a question for a note](#asking-for-a-note).

**Replying again,** once your value for that period is in, by whichever way you sent it:

| Your reply | What Ziffr does |
| --- | --- |
| A number alone ("47", "47 €", "October: 47", "1: 47", "Correction: 47"), or a Breakdown | Records it as a new value, by the Metric's **In-period Aggregation**. Lines under it are its note |
| "thanks", "no" or "-" alone | Saves nothing |
| Anything else, also words with numbers in them ("actually 47") | Saves it as your note; your value stays. A second note takes the place of the first. Ziffr confirms it and quotes your note: "Saved as your note: “…”." By email the answer also names the Metric and period |
| Words that could mean several of the numbers | Saves nothing and asks which: put its number in front, such as "2: late order" |

**The offer.** When such a note holds exactly one other number, Ziffr cannot know whether it corrects the value or explains it, so it asks: "Saved as your note: “actually 47, one order came in late.” Your value is still 45. To change it to 47, reply yes." Reply **yes** (or "ja", and the like in your Workspace's Answer Languages) in the same place as your next reply, and 47 is recorded with your words as its note. Where the Metric adds values up or keeps both, the words say "to add 47" or "to record 47 as well"; in a locked period, "to propose 47 as a correction". Where a second value is refused there is no offer, and with several numbers Ziffr says "To change the value, send the number alone." The offer ends with any other reply, when the value is changed some other way, or when the note is removed. "ok" and "thanks" are not a yes, and a yes never approves anything.

**A reply from another address.** If an email reply to a question or task comes from an address other than the one Ziffr wrote to, nothing is recorded. The question or task then says, to the person asked and to whoever asked, "A reply came by email from another address and was not recorded" (the person asked sees their own address there; nobody else's address is shown). Ziffr also emails the address it wrote to, once a day at most for each message, with the subject "Your reply was not recorded" and a link to answer in Ziffr. It never writes to the address the reply came from, and never repeats what the reply said.

Replies are taken for 30 days, only from the person the message went to, and only while they are still asked. Ziffr takes up to 20 replies to one message (2 more for each number of a combined one, at most 60). Automatic replies such as out-of-office notes are never read. A reply by email that nobody vouched for is [held until you confirm it](15-actions.md#replying-from-outside-ziffr): the page lists what it would record and the note it would save, and an offered change is a second button.

## Sending a value unasked

You can send a value at any time, without waiting to be asked (**Quick add**): a Metric's name or Other Name and the value, such as "Calories 900". You can do so in your private chat with the Telegram bot, in your direct message with the Ziffr app on Slack (not in a thread), in your private chat with the Ziffr app in [Microsoft Teams](16-workspace-settings.md#answering-in-teams), by email to your own address, and on the **Send a value** page. If you submit to that Metric and it takes values that way, Ziffr records it, says what it recorded, with **Undo**, and when unsure asks which you mean. It also answers your own open request for that period.

**In Telegram, Slack and Teams** the answer shows the new total where you may see it, and the choices are buttons. Each takes up to 10 a minute and 200 a day from you. Nothing is taken from a group or channel, a forwarded or shared message, a message with a file, or a command, and on Telegram and Teams none where your account is connected in two Workspaces that could take it.

**In Teams**, a number alone still answers your request when exactly one request in Teams is waiting for you; every other message is a value you send unasked.

**By email.** With your own address from [Your channels](17-your-settings.md#send-a-value-by-email), write the name and the value in a new email. The Metric must take email. Ziffr answers at the address it has for you, with the new total where you may see it, and a link to the Metric where you can undo. An email has no buttons: where Ziffr is unsure it names the choices, and you send the value again. It takes up to 10 a minute and 200 a day from you.

**A new Metric for it.** When a short name and one number, such as "Weight 75", fit no Metric and you may create Metrics, the Telegram bot, the Slack app, the Teams app and the **Send a value** page also offer to create one and say what it would be: daily, a plain number without a unit, owned by you, shared with nobody, with you as its only Submitter, and a later value for the same day replaces the earlier one. Nothing is made until you press **Yes, create it**. Then Ziffr creates the Metric, records the value for today and answers as above, with **Undo**. Undo takes the value back; the Metric stays until you delete it. You can change anything about it on its page.

There is no offer for a Guest or a Contact, after a trial or at the Metric limit of a trial or of the Workspace's Plan, or when your words name a Metric you submit to or can see. A unit ("75 kg"), a day ("yesterday"), a second number or a longer sentence gets no offer either: create such a Metric in Ziffr. The offer is a button on a **Kept message**, so it works once and only for you, for as long as the message is kept. Typing "yes" does nothing. On **Send a value** the button is under the answer, and **Finish** on a Kept message shows it again. Email makes no such offer.

**Through your assistant.** An assistant connected to Ziffr is offered the same new Metric when your words fit none of yours, if its access has **Create metrics** besides **Read metrics** and **Submit values**. It asks you first and creates it only after you say yes. The new Metric has no schedule, so Ziffr sends you no message about it. The same holds for any Metric your assistant creates for you without a schedule, and when it adds you as Submitter of one: you can enter values, and nothing asks you for them. There is no offer for a value with a period, a note or a Breakdown.

**The Send a value page** (`/send`; a button on the **Schedule**, a shortcut of the installed app) has one field. **Your Metrics** lists those you send by web form.

A message that records nothing, because no Metric fits or a choice is missing, is kept for you alone for 7 days (at most 50), whichever way you sent it. It waits on that page under **Kept messages**, until you **Finish** or **Discard** it. Once part of it was sent, write only the rest. Under **Remembered choices**, **Remove** makes Ziffr ask again.

## Say it instead of typing it

You can speak a number instead of typing it, in any of the ways above, with the microphone on your phone's keyboard (dictation; iPhone: the mic key, Android: the mic on Gboard). The phone turns your words into text and Ziffr reads that text like anything you typed. The hold-to-record voice message button in WhatsApp, Telegram, Slack or Teams sends a sound clip instead, and Ziffr does not read sound clips; neither does it read a recording attached to an email.

What Ziffr reads from dictated text:

- **Digits, not number words.** "Flowers 450" works. "Flowers four hundred fifty" does not: Ziffr finds no number and says so, and nothing is recorded. Phones often write digits for you; read the text before you send, and say the digits if they did not.
- **Decimals.** "12,50" and "12.50" are both read as twelve and a half. Only a mark followed by exactly three digits ("1,500") depends on your Workspace's Number Style.
- **A full stop at the end and a capital first letter** change nothing.
- **Currency.** In an answer to a Prompt, "euros", "dollars" and "about" beside the number are ignored. Sent unasked, a word Ziffr cannot place, such as "euros" when the Metric's unit is "€", is asked about and nothing is recorded: leave the word out.
- **Several values in one message**, such as "mood 4, energy 3", up to ten, each with its own number. Put the Metric's name before each number. If the phone leaves out the commas, "mood 4 energy 3" still works: Ziffr cuts the message where each Metric's name starts and answers for each value on its own. It does this only when every Metric is named once, no period such as "yesterday" is in the message and each name has exactly one number; a number written with a comma, like `4,5`, needs a comma or a line break between values. Where Ziffr cannot tell which number belongs where, it records nothing and asks.

Ziffr answers with what it recorded and **Undo**; a value it could not read is never guessed. An Apple Shortcut or Siri phrase for this is not part of Ziffr yet.

## The personal form link

Every Submitter who is a person or a Contact has a personal form link for each Metric they submit. It arrives with the first request and with every **Prompt**, and it opens without signing in: the link itself says who is sending. Keep it to yourself: anyone with it can submit.

The page is drawn in the look of the Workspace's team default Theme: a header row inside the form's card with its logo and the Workspace's name above an accent line, its colours and fonts (or the team default [Fonts](14-decks-and-themes.md#the-app-content-page)), and its footer line at the bottom. If the Theme's accent is too pale to read on its cards, Ziffr uses a darker shade of it. Only that look reaches the page, never the Theme itself.

The form shows:

- "Hi …, please report", then the Metric's name and description. **How it is defined** is not on the form link: it is for the people the Metric is shared with.
- **For** the period the value will be recorded for. With no request waiting, it is the period running today in the Workspace's time zone. While Ziffr's request for an earlier period is unanswered, **For** is a list that starts at that period, marked **asked for** (see [While a request waits](#while-a-request-waits)). If the period shown already has a value, the form says so and says in plain words what a new value does (replaces it, is added to it, is kept next to it, or is not taken), such as "already has 84,000 · a new value replaces it".
- When the request for the running period went by several ways and was already answered on Slack, Telegram or email, a note says **Already answered on** that way while the running period is picked. A new value here still follows the In-period Aggregation.
- The value, labelled with the Metric's name. Type it as you would write it.
- **Add a breakdown (optional)**: opens the **Breakdown** field, which then stays open. Paste two columns from a spreadsheet, one row per line, such as country and revenue, or choose **Load a CSV file**. Add a third column headed **Parent** (or **Eltern**) with the name of another row, and the row is a part of it (leave the cell empty for a row at the top; without that heading a third cell is read as it always was); a CSV file may use commas for the three columns. Ziffr says how many rows it read, reading each number the way your Workspace writes them. If you leave the value empty, it becomes the sum of the rows. If you fill in both and they differ, the value you typed counts.
- **Add a note**: a few words saying what is behind the number (a **Value Note**), saved with the value. A note that cannot be saved never undoes the value; the form says so and keeps your words.
- **Submit**: sends the value. Once something was recorded, a **Thank you** screen takes the form's place and says what happened, for example that the value was recorded, added up, replaced, refused because the period already has one, or sent to the Metric Owner because the period is locked. If the Metric has a Workflow, it also says what the Workflow does next, such as asking for Approval, without giving a reason or saying who is asked. It also shows the note, if one was saved, and **You can close this tab.** **Change it** brings the form back; what you send then follows the In-period Aggregation. After a value for an earlier period that the form no longer offers, the button reads **Send another value**. The form shows only what Ziffr answered to your own submission: reloading the page or opening a link with extra words in its address shows the empty form again.

When Ziffr cannot read the value, the reason appears under the field, such as "Type a number, such as 88 or 1,250." (the example follows your Workspace's number style). What you typed stays in the field and the cursor returns to it, so you can correct it and submit again. The field is emptied only after a value was recorded. A refusal never leads to the **Thank you** screen.

At the bottom, **Open metric** leads to the Metric's page, for those who may sign in and see it.

### While a request waits

A form link records the current period or one you were asked for. A Workflow usually asks for the period that has just ended. As long as you have not answered, your form link records that period, as a reply to the request does.

- **For** lists every period you were asked for that still waits, newest first, and the running period, marked such as **this week**. It starts at the newest period asked for. Pick another one before you press **Submit**. If only the running period was asked for, there is no list, and **For** says "(asked for)".
- A period waits while Ziffr asked you (this link) for it, you have not answered, and its value is still due: no value is in for it, from you or anyone else who submits the Metric (a value sent back at **Approval** counts as in), and it is not too old. Too old means a Due Date more than 90 days ago or, for a Metric without a Workflow, a period before the one that ended last.
- A waiting period is never shown with a value. A **Locked** one is listed too, and what you send for it goes to the Metric Owner as a proposed Correction.
- After you record a value for a waiting period and bring the form back, **For** moves to the next one that waits, or back to the running period. Check it before you send another value.
- The form records the period shown under **For** only. If what you type names another period, such as "September 5", nothing is recorded and the form says so. With no list, no earlier period waits, so a value that names one is not recorded either.
- If a period stopped waiting while the form was open, for example because you answered on Slack in the meantime, nothing is recorded and the form asks you to check **For**.
- A Stand-in's form link lists the periods the Stand-in was asked for in that person's place.
- For any other period, sign in and use **Record a value** on the Metric's page.

### On a phone

On a phone (under 640 px wide) the same link opens a shorter screen: the Metric's name, the period, one large number field and **Submit**.

If you are also signed in, and the link is your own, the screen adds what the link alone does not show:

- **Last value**, with its period: the newest value before the period picked under **For**, if one of the periods Record a value lists has one.
- On the **Thank you** screen, **Next: …** with the Metric and the period of your next value that is due (the most overdue first, from your **Schedule**), or "No other value of yours is due now." It opens that value's screen for that period, and **For** names it, or starts at it when it is a list; a period named this way that no request waits for, such as one that already has a value, is added to your list. A value saved for a period named this way is recorded as with **Record a value** on the Metric's page. The address of that screen keeps the period, so it shows the same period on a larger screen.

Someone who has the link but is not signed in as you sees and can do only what the form above offers. This needs the Workspace you have open to be the one the link belongs to.

Where the Workspace has Telegram on, the form also offers **Connect Telegram** to a Contact. Members do not see it: they connect Telegram signed in, on the Connections page. Connecting takes three steps:

1. Choose **Connect Telegram**, then **Open Telegram**: the link opens Ziffr's Telegram bot and is valid for ten minutes. Tap **Start** there.
2. The bot answers with a four-digit number. Ziffr sends an email, **Confirm Telegram for Ziffr**, to the address the Workspace keeps for you, with the name of the Telegram account. The number is not in the email.
3. If you started this yourself, open the link in the email, type the number your own Telegram chat shows and choose **Confirm** within 30 minutes. Never type a number someone else gave you. If you did not start it, ignore the email: nothing is connected.

Until you confirm, Ziffr sends that Telegram account nothing and takes no answer from it. Once you have, requests for numbers reach you in Telegram as well, the form says that you are connected, and Ziffr emails you that it is done. The link works once. After three wrong numbers it stops working. Starting again ends the link before, and Ziffr sends at most three of these emails in an hour and five in a day. You get this email also if you have stopped requests for numbers by email, because you ask for it. When Ziffr cannot send it, the bot says so, with who can help.

The form cannot connect Telegram, and says so with who can help, when the Workspace has no email address for you, when this Ziffr sends no email, or in a trial, which sends nothing to Contacts.

To stop, send `/stop` to the bot in Telegram; only then can the form connect another Telegram account. A form cannot disconnect.

Where the Workspace has Microsoft Teams connected (see [Microsoft Teams](16-workspace-settings.md#microsoft-teams)), the form also offers **Link my Teams account** to a Contact: send the Ziffr app the `link` message shown, then confirm from the email Ziffr sends, with the number the app shows. Removing the Ziffr app in Teams disconnects the account.

A Stand-in's form link works only while they stand in, and for the periods they were asked about; its page says whom they answer for. A Feed has no form link; it sends values with its Feed Key. The form only works when the Web form is one of the Metric's Sources.

Where a Metric is offered to another Workspace, its **Offers** card says how many calculated Metrics there use it ("used in 2 calculated Metrics"), a count only; see [Offered Metrics](21-offered-metrics.md).

## Made-up numbers

A Metric whose values were partly made up, to try a Workspace out while it holds what goes out, says so above its figures. These numbers are not real, and an Owner can remove them under **Settings > Workspace** (see [Hold what goes out](16-workspace-settings.md#hold-what-goes-out)).
