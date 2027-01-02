# Ziffr

The record of your numbers. Define any number you care about. Ziffr asks people for its values when they are due, or people and systems send them in on their own. Every value is kept with its history and the discussion about it, so people and AI assistants can look it up, share it and discuss it over time. For one person, a team or a business.

## Language

### Metrics

**Metric**:
A named, fully described number tracked over time. It must be defined before any value can be recorded for it.
_Avoid_: Number, KPI, measure, series

**Hierarchy**: A named tree of Hierarchy Items, such as a sales organisation by region or a product range, that changes from a month on while earlier months keep their place (spec 0131). It knows nothing about what is counted. Owners and Admins see and change it; others see the items they have Item Access on. A Business feature. A Starter Kit may bring one as names and settings only, made at Set up on a Business Workspace and left out elsewhere.
_Avoid_: tree (as the name of the object), org chart, taxonomy, dimension

**Hierarchy Item**: One entry of a Hierarchy, with a name, one Owner (its lead when it has items below) and, in any month, at most one parent item. It is added, moved or ended from a month on.
_Avoid_: node, level, branch, child

**Hierarchy Number**: A number attached to a Hierarchy (at most 10), with its unit, period and rule: added up from the items below, or each item's own value only. An added-up number also says, from a period on, which figure the level above adds up: what is below (default), or each item's own figure where given (stored beside the added-up one, never in its place). The added-up figure is stored per upper item and period with how many of the items at the bottom are in it, is shown only to someone who may see all of them, and reads as updating until a change has been worked in.
_Avoid_: rollup metric, KPI, measure

**Item Access**: Access given to a person or Group on a Hierarchy Item. It shows every number at that item and below, nothing above or beside it, and follows the Hierarchy as it stands this month.
_Avoid_: Share (of a cell), row-level access, subtree permission

**Hierarchy cell**:
A Metric that is one number of one Hierarchy Item (spec 0131). It has the item's owner, counts against no Metric limit and is shared only through the Hierarchy. Lists, Search, Home and programs leave it out unless asked for; loaded by its id or name it is a Metric like any other.
_Avoid_: sub-metric, leaf metric

**Check-in**:
How a Rating is asked for: the Prompt asks "How is this going, and what changed?" and offers the Scale's Steps in order (Not applicable last, where the Scale has it); the person picks one and may add a Value Note, and both are recorded together as one value. Paid with the Rating (`goals_ratings`): after a lapse no Prompt is sent and no new check-in is taken. Weekly is the default How often when making a Rating.
_Avoid_: Survey, poll, pulse

**Goal tile**:
The Widget that shows a Rating (the Goals overview and What changed and Then and now below hold many; later ones are listed here when built): its title, the Metric Owner's name, the latest Step with a colour dot (from the Step's place on the Scale and the Metric's Polarity, by Design Tokens), the Scale as a bar with the latest Step ringed and both ends named (or, by the widget's setting "Show the Scale as", as a gauge: a semicircle of one segment per Step with a needle on the latest, from three Steps up), the first sentence of the latest Value Note and a small trend of the last periods. Holds exactly one Rating; paid feature (`goals_ratings`). In a View Link or Snapshot it carries only the Step, its colour and the note extract.

**Goals overview**:
A Widget that shows many Ratings in one glance (spec 0124): a bar split by the tone of each Goal's latest Step with the counts ("3 good, 3 middling, 1 bad"), then the Goals worst first, each with its Step in words, opening the Rating's Metric page. Not applicable and "no check-in yet" are left out of the counts and said so. When every counted Goal is on one Scale (and Polarity), a line rolls the answers up: the average with the nearest Step for a numeric Scale, the count of each answer and the share of Yes for a Yes Scale. Ratings of different Scales are counted by tone only, never averaged. It holds chosen Ratings or "all Ratings I may see", which is read for each viewer when it is drawn and kept in no list. The first of the Widgets of many Ratings (the Goal tile holds exactly one); paid feature (`goals_ratings`); left out of saved Dashboard Templates, like the Goal tile; a Starter Kit carries it, bound to the kit's own Goals.
_Avoid_: Scoreboard (that is another View), Goals dashboard, KPI summary

**What changed**:
A Widget of many Ratings (spec 0124), labelled "Goals: what changed" in the picker to tell it from What changed (Metrics), that lists the Goals whose latest Step moved since the previous check-in on the same Scale: the ones that went down first, then those that went up, each with its name (opening the Metric page), "<from> to <to>" in Step words, an arrow with the word "down" or "up" (colour and arrow are never the only signal) and the first sentence of the latest Value Note, as far as the person may see that note. Below, "n unchanged" as a count only. A change from or to Not applicable, or from no check-in, is told in words ("new", "now not applicable") and is neither down nor up. Holds chosen Ratings or "all Ratings I may see", read for each viewer when it is drawn; paid feature (`goals_ratings`); left out of saved Dashboard Templates, View Links (for "all") and Snapshots like the Goals overview; a Starter Kit carries it with chosen Goals of its own. Not the Changes page (the log of what was changed in Ziffr) and not the "What changed?" questions of the Analysis Canvas.
_Avoid_: Diff, Movers, Change log

**Check-in status**:
A Widget that shows, for many Ratings, who has checked in (spec 0124): a progress line ("5 of 7 checked in this period"), then each Goal with who is expected and the state in words ("Done Tue", "Due today", "3 days late", "no schedule"; never by colour alone). It reads the schedule that exists: the Goal's Workflow (the last period that ended, its Due Date) and the Metric's Submitters, and invents none; a Goal with no Workflow is "no schedule". It names people, so it follows the strictest rule: a Rating the viewer may not see is as if it did not exist, and a person is named only to someone who may see them (a Guest sees no one but themselves; a Stand-in is not named). It is never carried into a View Link, and a Snapshot keeps only the counts. Paid with the Rating (`goals_ratings`).
_Avoid_: Check-in tracker, Compliance board, Late list

**Below target**:
A Widget of many Ratings (spec 0124, like the Goals overview) that lists only the Goals that have a Target and whose latest Step has not reached it, worst first by the Steps short (counted on the Scale, turned round for the Polarity, never a percentage). Each row names the Goal, says "2 Steps short", tells the Target and the Step now in words, and draws the Scale as a small bar with the target Step ticked and today's Step ringed. A line counts, and never names, the Goals with no Target and the ones that met it; Not applicable and "no check-in yet" are left out and said. The same words, "Below target", are also the verdict of one Rating on its own page (see Rating). Holds chosen Ratings or "all Ratings I may see", read for each viewer when it is drawn; paid feature (`goals_ratings`); left out of saved Dashboard Templates; a Starter Kit carries it, bound to the kit's own Goals.
_Avoid_: Missed goals, Off track list, Misses

**Then and now**:
A Widget that compares the Goals of ONE Scale between the start of the quarter and now (spec 0124): a slope chart with the Steps in words on the side, one line per Goal in the tone of where it ended, and under it a list "<name>: <Step> to <Step>" that opens the Rating's Metric page. The left column is the latest answer on or before the quarter start (the first one after it when there is none, said in words); the right is the latest answer. Goals with one answer, or Not applicable at an end, are listed in words and not drawn. Ratings are on the same Scale only when their Steps (words and numbers) and Polarity are identical; other Scales are never put on one axis. Holds chosen Ratings or "all Ratings I may see with this Scale", read for each viewer when drawn; at most 24; paid feature (`goals_ratings`); left out of saved Dashboard Templates and, as "all", of Snapshots and View Links, like the Goals overview; a Starter Kit carries it with chosen Goals of its own.
_Avoid_: Before and after, Trend chart, Progress chart
**Goals heatmap**:
A Widget that shows many Ratings over time (spec 0124): one row for each Goal, one column for each of the last 8 periods of ONE cadence (week, month or quarter, chosen by a setting), each cell in the tone of that period's Step with the Step written in it (the number, or Y, M, N). A dashed empty cell means no check-in; a grey "n/a" cell means Not applicable. Goals that check in at another cadence are not drawn and are counted in a line, so weekly and monthly never share a grid. Each row shows the Scale in small words and opens the Rating's Metric page. Like the Goals overview it holds chosen Ratings or "all Ratings I may see" (read for each viewer when drawn, up to 24 rows); paid feature (`goals_ratings`); left out of saved Dashboard Templates; a Starter Kit carries it, bound to the kit's own Goals.
_Avoid_: Matrix, Heat grid (the Heatmap View shows one Metric; this shows many Ratings), Goals calendar

**Rating**:
A Metric of the kind "rating" (the other kind is the default, a number): its value is one Step of a fixed Scale, such as 1 to 5 or Yes, Maybe, No, instead of a free number. Paid feature (`goals_ratings`); an existing Rating stays readable, exportable and shown after a lapse, but takes no new value. The Scale and the kind cannot be changed after creation; a wrong Scale means "Create a copy with a different Scale", and history is not converted. A Rating's Target Range is a Step number to reach (`target_min` where higher is better, `target_max` where lower is; never Not applicable, never for "closer to target"; no Target Series), judged by words: "Target met" or "Below target". Rolled up it is the average, shown as the nearest Step (the lower on a tie). A Scale's own Steps are never negative; Not applicable, where the Scale has it, is stored as the reserved number -1: it counts as an answer (no reminder) but is left out of every average, trend, forecast and Heads-up, and a chart leaves a gap. An API reader of a Rating's values sees -1 for it.
_Avoid_: Score, survey question, poll

**Scale**:
The ordered list of Steps of a Rating, fixed when the Rating is made: a preset (1 to 10, 1 to 5, 1 to 4, 1 to 4 status, Yes/Maybe/No, Yes/No) or a custom one of at most 12 Steps, each label at most 40 characters, with rising numbers between -1000 and 1000 and at least two of them numbered.
_Avoid_: Rubric, options list

**Step**:
One entry of a Scale: a label and a number, or a label with no number ("Not applicable"; at most one per Scale, left out of averages and trends). A value of a Rating is the number of one Step.
_Avoid_: Level, grade, choice

**Metric Description**:
Everything that defines a metric: name, Other Names, description, Calculation Note, unit and which side of the number it stands on, format, period, submission rule, sources, target range, its **Allowed range** (lowest and highest value it can hold, set by its owner alone; a derived metric has none), polarity, how its Attainment is computed (or the Workspace's way), owner, its Tags, when it asks for a Value Note (**Ask for a note**: always, which is the default, only when off target or unusual, or never; not for a derived metric) and, for a derived metric, its formula.
_Avoid_: Settings, config, schema

**Calculation Note**:
How a Metric is calculated, in words; screens call it **How it is defined** (the word stays Calculation Note in code, the API and MCP; the formula of a Derived Metric is asked as "How is it calculated?"): exactly what counts and what does not, where the figure comes from and which adjustments are made (for annual recurring revenue: one-off fees, discounts, contracts not yet started), while the Metric's description says what the number is and why it matters. It is part of the Metric Description: its owner and Editors change it, each change is a Version that says so, it is sealed with the Workspace Key, and it is shown to nobody who may not see the Metric, never on a View Link, a Snapshot shown outside the Workspace or the form link. A Derived Metric's formula stands beside it and is not it.
_Avoid_: Methodology, counting rules, business logic

**Other Name**:
Another word a Metric is known by, such as "kcal" or "Kalorien" for a Metric named "Calories"; screens call them **Other names**. A Metric has at most 10, each at most 60 characters, in any language and script. They are part of the Metric Description: its owner and Editors change them, each change is a Version, they are sealed with the Workspace Key, a Workspace Export carries them, and they are given to nobody who may not see the Metric, and never on a View Link or in a Snapshot. A Workspace's own Other Names never go out in a Starter Kit either: only the words a Starter Kit's author wrote for an entry travel in it, public like the entry's description. A Metric made from that entry takes them like a person would add them, except a word another Metric of the Workspace already answers to, which is left out and said so, never taken over. An Other Name is shared by everyone who sees the Metric; it renames nothing and does not stand in the Metric's address.
_Avoid_: Alias, synonym, nickname, abbreviation, keyword

**Value Note**:
Words about one period's value of a Metric saying what is behind it, written by who sent the value or by who looks after the Metric. It never changes a number and is seen by whoever sees the value. Where a person sends only a number by a reply or a form, Ziffr may ask once, inside the confirmation, whether anything is behind it, as the Metric's **Ask for a note** says. It sends no message of its own for that and gives no reason; whoever may not see the Metric, or types into a form without signing in, is asked every time unless the setting is never. Not the Calculation Note (how a Metric is calculated) and not a Thread.
_Avoid_: comment, annotation, remark, commentary

**Period**:
How often a Metric has a value: a day, week, month, quarter or year. Weeks run Monday to Sunday, and a week counts in the month holding most of its days (its Thursday's); quarters and years are those of the Fiscal Year. A period is named by its first day ("Week of 9 Nov 2026", "October 2026", "Q3 2026", "FY 2026/27"). Which one is running follows the day in the Workspace's time zone, never the server's. A program may name the period of a value by a **Period Word** instead (`current`, `last`, `today`, `last_week` and the like), which Ziffr resolves by that same day and Fiscal Year; a word of another unit than the Metric's Period is refused.
_Avoid_: Frequency, interval

**Fiscal Year**:
The year a workspace reports in, starting in the month it sets (January unless set); its quarters, half-years and years are the ones Ziffr uses everywhere. One that does not start in January is named by both calendar years it spans, such as "FY 2026/27".
_Avoid_: Financial year, business year

**Derived Metric**:
A metric computed by a formula from other metrics. It never receives observations directly. Its inputs share one period, its own or a shorter one (spec 0108): over a shorter one each input is first combined into the Derived Metric's period by its own Aggregation (which is then not none), a period counts once at least half of its input periods have values, a period not yet over has no value, a week counts in the month holding most of its days, and `prev` and `change` are refused; inputs counted by a longer period are refused; a formula Ziffr cannot read whole is refused. It is made from a Starter Kit, in the new-Metric flow ("Calculated from other Metrics") or by a program, only from Metrics its maker owns or edits, since it shows their values to whoever it is shared with; while its owner may not share one of them, it shows no values. A formula may reach one period back: `prev({x})` is the input's value in the period before, `change({x})` this period's value minus that one. Such a Derived Metric is shown by its own period only. It may also read an input's target: `target({x})` is x's Target Series value for the period, else the number of its Target Range where that holds one number (one bound, or two equal ones), else nothing, and only where x has a value in the period too. A changed target changes the results at once, past periods included; a Snapshot keeps what it showed. From an Offered Metric whose Offer allows it, a Derived Metric of the target may use it as an input (spec 0104); its values are then the target's own, kept per period, and it is shown to the target's members only unless every Offer behind it has Beyond members. It can be offered like any Metric, and then only its values leave, never its formula or the names of its inputs; one that uses an Offered Metric, one that reads a Total and one whose owner may no longer share an input are never offered on. It has no Alert.
_Avoid_: Calculated field, formula metric

**Total**:
A Derived Metric that adds up a list of Metrics it keeps, its parts, such as the Commit of every salesperson. Parts are added and ended on the Total, never by editing a formula; each counts from a first period and, once ended, up to a last one. A period has a value only when every part counting in it has one, and it is shown only to people who may see all of those parts, unless the Total's owner opens it. Not a formula, not an Aggregation (which combines one Metric's own periods) and not a Running total.
_Avoid_: Roll-up, consolidation, group sum

**Aggregation**:
How a metric's values combine into a longer period, shown in the Metric form as **How periods add up**: summed (revenue, deals), averaged (a score), the last value (a balance), or not at all (a rate). An average is the plain average of the periods' figures, not weighted: a month with 100 readings counts the same as one with 3 (an "average of averages"). Not the In-period Aggregation (how one period's value is made).
_Avoid_: Roll-up, rollup method, combine rule

**Display Period**:
The period a widget shows a Metric by: its own, or a longer one, with the Metric's values combined by its Aggregation.
_Avoid_: Granularity, grain, bucket, roll-up

**Target Series**:
Target values for individual periods, such as a monthly budget, uploaded like observations. Where a period has none, the metric's target range applies. Everything that judges a value of that period (its status label and colour, Attainment, mails, chat, an analysis about reaching the Target) uses the period's own target. On the Targets tab it is the section "Targets for single periods".
_Avoid_: Budget, plan

**Running total**:
A Metric that adds up (its Aggregation is sum) added up from the start of its Fiscal Year, restarting each year, drawn against the running total of its Target Series (or of a one-sided target range, each period) and against last year's.

**Projection**:
A value for a future period, from an outside forecast or Ziffr's own, uploaded like an observation and always shown as a projection, never as an observation. On screen it is called **Planned values** ("use this for numbers you expect for future periods"), a section of the Targets tab apart from the targets, and drawn on the Metric's Overview chart as a dashed line after the last actual value, with the legend entry "Planned values". It is never judged green or red.
_Avoid_: Forecast value, estimate, prediction

**Forecast** (a given value):
A Metric's own value for a period that had not begun when it was given, which only a Metric set to **accept future periods** takes, up to 8 periods ahead. It is stored like any value, can be replaced, and is marked "Forecast" until an actual value replaces it, also once its period is over: it is no actual, so it is not judged against the target, starts no Workflow, check or Alert (only one outside the Allowed range waits for Approval), goes into no dashboard figure or Derived Metric, and the period is still asked for. A **Projection** is a different thing: Planned values kept beside the Metric, which never become its values. The **Forecast** Ziffr calculates from the history, on a Metric's chart, is a third: nobody gives it, and it is not stored.
_Avoid_: Estimate, prediction

**Polarity**:
Which direction is good for a metric: higher is better, lower is better, or closer to target is better.
_Avoid_: Direction, trend preference

**At this rate**:
A line of the View "Against target" for a Metric that adds up over the year, drawn only where the Metric has no Projections for the rest of it: the finished values so far plus the forecast of each period left, as a line to the year's end with its 80 % range, worded "At this rate: about 93 k (85 k to 101 k, from past months)". It is the same forecast the Heads-up about a Target out of reach reads, so the chart and the Heads-up never give two methods for one question. It is drawn, never stored, never a Projection and never called a forecast in the widget; it reads final values only, needs six finished periods and says why when it is hidden. Colour on the card still means only on or off target.
_Avoid_: Forecast value, Estimate, Prediction

**Bullet chart**:
The View "Against the Target": one row per Metric (at most 12) with its latest value as a bar from 0, its Target Range as a lighter band behind it (a short line for a one-sided target) and the end of its forecast as a diamond with its period and value written. Added beside the Progress against target View, which stays the usual choice. Without a Target Range it draws the bar alone and says "No Target Range"; without enough values it says why there is no forecast. Colour says only on or off target and the words say it too.
_Avoid_: Gauge row, thermometer

**Target Range**:
The band of values a metric should stay within. Equal ends are one exact target, which the app asks for as **Target value** next to From and Up to (shown as "= 100"); the Target Series stays the way to give single periods their own figure. On screen it is "Target": what the owner wants, judged green or red, never to be mixed up with the Allowed range or Planned values.
_Avoid_: Threshold, limits, expected range

**Allowed range**:
The lowest and the highest value a Metric can hold: two optional numbers the Metric Owner sets (spec 0107). A value outside them is recorded as waiting for Approval with the reason "outside the allowed range"; nothing already recorded changes. It is what the Metric can hold, where a Target Range is what its owner wants. On screen it is called **Accepted values** ("use this to catch typing mistakes"), with Lowest accepted and Highest accepted; a Target Range may not lie outside it. A Derived Metric has none.
_Avoid_: Limit, bounds, threshold, valid range

**Metric Owner**:
The Member responsible for a Metric's description and for accepting Corrections to its observations; the Corrections, unlocking a Lock, Retention notices and the Escalation that "tells the Metric Owner" all follow whoever owns it now. Whoever creates a Metric owns it first. The Metric Owner can hand it over to another Member who already sees it, and an Owner or Admin can hand any Metric to any Member who can own things: never to a Guest, a Contact or an Access Key, and never by a program. The new owner is told through their Delivery Preference, after Quiet Hours; the previous owner stays on as Editor (told too, when an Owner or Admin did it), so they keep seeing and filling in the Metric until its new owner changes that, and if that Share ends their Derived Metrics, Alerts and Personal Webhooks on it stop; the Metric's Workflow stays with the Workflow's owner, and the open Questions waiting on the old owner as owner move to the new one; the Audit Log records from, to and by whom. A Metric never stays with someone who is no longer a Member: removing someone hands everything they own to the person picked in the removal screen (the Workspace's Owner is offered first), and a Member who owns Metrics cannot be made a Guest before they are handed over.
_Avoid_: Admin, maintainer

**Metric Catalog**:
A library of predefined metric descriptions: the entries every Workspace has, and the Workspace's own part, from the Starter Kits it installed. Picking one copies its description into a new metric of your own, with no link back to the catalog.
_Avoid_: Template library, presets

**Origin**:
Where a Metric came from, as the Metrics list shows and filters it: the installed Starter Kit whose Metric Catalog entry it was made from, or **made here** for every other Metric, among them duplicates, imports, Metrics a program made and those whose Starter Kit was uninstalled. A person is told it only for Metrics they see and only when they see the installed Starter Kits, so never a Guest or an Access Key. Not a Source, which is how values arrive, and not Comes From, which says where a Starter Kit's numbers come from.
_Avoid_: Provenance, source (for this)

**Tag**:
A free word of a Workspace that people put on Metrics to find and group them, such as "finance" or "weekly review". Anyone who may change a Metric's description adds Tags to it; Owners and Admins rename, merge and delete them. Tags filter the Metrics list, Search and what programs read, and a widget that takes several Metrics may take all those tagged with one. A person is shown a Tag only through a Metric they may see, and a Tag never shares anything. Not a Group, which is a set of people; not an industry or segment key, which Ziffr sets on Metric Catalog entries; not a Breakdown's labels, which split one value.
_Avoid_: Label, category, folder, hashtag, keyword

**Archived Metric**:
A Metric kept with its description, values and history that asks for nothing and takes no values, shown only under Archived. It does not count towards the Workspace Limit; bringing it back counts again. Not a Snapshot, which keeps what a dashboard showed; that is why "archive" belongs to Metrics and a Snapshot is never called an archived copy.
_Avoid_: Deleted metric, inactive metric; for a Metric left out of lists but still in use, see Hidden Metric

**Archived Dashboard**:
A Dashboard or Deck left out of lists, still opening by its address and View Links. It takes and sends no Snapshot by itself.
_Avoid_: Deleted or hidden dashboard

**Hidden Metric**:
A Metric with the switch Hide from lists on. It is left out of the places where people choose something to look at (the main Metrics list, Search, the pickers for widgets, decks, analyses and Alerts, the lists programs read, automatic Heads-ups and Takeaways, the Offer picker), and still takes values, keeps its Workflow and history, counts towards the Workspace Limit, and can be an input of a Derived Metric. Only the Metric Owner and the Workspace Owners set the switch, and they still see it in the list under Hidden. It is a display setting, never a permission: it shows no more and no less than Shares and Groups allow, so it cannot be switched on while the Metric is shared, drawn on a dashboard or deck, or offered. A Derived Metric over a Hidden Metric is listed and shared by its own rules. Not an Archived Metric, which takes no values and asks for nothing.
_Avoid_: Private metric, secret metric, helper metric, inactive metric

**Retention**:
How long a Metric's values are kept, set per Metric with a default for the Workspace: none (the default, so nothing is ever lost unasked), or after a number of months either condensed into a Condensed Value or deleted. Condensing needs an Aggregation other than none. A confirmed Retention starts after 7 days that can be used to cancel it; then a daily job does it in small steps, never takes more than the counts the person confirmed, checks each Condensed Value against the original values before deleting them, and leaves periods that open work holds. Only Owners set the Workspace's default, which is copied into new Metrics. Snapshots, decks and View Links keep what they showed; the Audit Log has its own keeping. The Usage page suggests one for Metrics with many old values nobody opens, which only fills in the form; the API and the MCP Server read it, never set it. Not archiving, which sets a whole Metric aside.
_Avoid_: Expiry, TTL, clean-up, purge, archiving

**Condensed Value**:
The one value, with its target, that stands for a longer period (a month for its days) after the periods inside it were condensed by the Metric's Aggregation. It keeps the exact sum and count, so any longer period still comes out as it did before, and is shown as "condensed from daily values". It takes no more values.
_Avoid_: Roll-up, summary value, compaction, downsampled value

**Observation**:
One value of a metric for one period.
_Avoid_: Number, entry, data point, upload

**Breakdown**:
Labelled values that split one observation, such as revenue by country for October, uploaded with it. Labels are free text; the observation's value stays the metric's number even when the rows do not add up to it. A row may name another row of the same Breakdown as its parent, by its label (a part of it, such as a city of a country: at most 4 levels down and 200 rows, every label used once, no cycles), which makes the Breakdown a tree; without parents it stays a flat list. A row's number is its own, as it was given, and its parts may add up to another number. Whoever may see the Metric sees every row, parts included; a flat chart reads only the rows at the top, so no row is counted twice.
_Avoid_: Dimension, segment, table, drill-down

### Comparing

**Comparison**:
A metric's latest value against an earlier span: the previous period, or the same span one day, week, month, quarter, half-year or year earlier (DoD, WoW, MoM, QoQ, HoH, YoY), as an absolute and a relative change. Spans longer than the metric's period compare to date against the same span before, unless a widget asks for full periods.
_Avoid_: Delta, variance (the **Variance table** is a different thing), period over period

**Appearance**:
How Ziffr's own screens are drawn for one person: System (light or dark as the device is set), Light, Dark, or High contrast (black on white, or white on black when the device is set to dark, with strong outlines). It is a personal choice, kept with the person so it follows them to every device and Workspace, and chosen in the account menu (under More on a phone) or the search. It does not change a Theme, but a Theme may follow it: a dashboard or deck in a Theme that follows the viewer's Appearance is drawn in the Theme's dark variant while the viewer's Appearance is dark. Snapshots, View Links, exports and what a Theme says is "always as designed" keep the look of their Theme.
_Avoid_: Dark mode (as the name of the setting), skin, colour scheme

**App Look**:
The colours, fonts, corner sizes and shadows of Ziffr's own screens, written as Tailwind's theme variables (such as `--color-primary`, `--font-sans`, `--radius-card`, `--shadow-card`) from a fixed list of allowed names. It is data, never a stylesheet: every value is checked on the server (a colour in a known notation, a font from Ziffr's fixed list, a size in a range) and only the checked variables reach the browser. Colours have a light and a dark value; a missing dark value is worked out from the light one, as a Theme's dark variant is. Text on its surface, text on the accent fill, the focus ring and good and bad on their ground must keep the contrast (4.5 : 1 for text, 3 : 1 for outlines and large text) and a look that fails is refused with the reason, never adjusted. Ziffr's own look is the default; High contrast ignores an App Look. The Workspace brand (its accent, fonts and logo in the side bar and top bar) is part of the App Look. A Workspace keeps **saved looks**, at most 20, each with a name; one of them, or Ziffr's own, is its **team default**, which everyone wears who has not chosen otherwise. Loading or editing a look that is not the team default changes nothing for anyone who has not picked it. Owners and Admins manage the list, and each person chooses, per Workspace, the team default (following it when it changes), Ziffr's or any saved one. It is not a Theme: a Theme dresses content (dashboards, decks, Snapshots, emails), an App Look dresses the app itself; the two are chosen separately.
_Avoid_: Skin, app theme, white label, custom CSS

**Attainment**:
How far a value reaches its target, as a percentage where higher is always better, whichever way the metric's polarity runs. It is computed one of two ways. **By ratio**: value ÷ target, or target ÷ value when lower is better, as Ziffr did up to 0.9.0; it has no percentage for a target at or below zero, or a value at or below zero when lower is better. **By distance**: 100 % plus the distance to the target in steps of the target's size, so 100 % is on target also for targets below zero; a target of 0 has no percentage. Where there is no percentage, or the percentage would be below 0 %, the difference to the target is shown instead. The Workspace sets the default method, a Metric may choose its own in its Metric Description, and Snapshots and frozen View Links keep the method they were made with.
_Avoid_: Achievement, target fulfilment, performance

### Input

**Connection**:
A link between Ziffr and an outside system, such as Slack, email, Telegram, WhatsApp or the web form, and what it can do there: receive values, send reminders, send questions and tasks, bring replies back, keep a task's status in step. Some, such as Slack, are connected per Workspace by an Owner or Admin, to one workspace of that system, and reach a person only once they are found there by their proven address or link themselves; Telegram, turned on per Workspace, reaches only those who linked their own account. WhatsApp is a preview, offered only where the Installation switched it on: each Workspace connects its own Meta account and number, Meta charges that account, Ziffr adds nothing and never turns to WhatsApp when another way fails, and it reaches only those who linked their own number. A Microsoft Teams organisation is connected to a Workspace by an Owner or Admin who sends the Installation's bot a one-time code, and one organisation may be connected to several Workspaces; there a person is found by their proven address, or links their own account with a code (a Contact confirms it by email), and nobody links another person; Teams is offered only where the Installation set up a bot, and nothing typed into its cards is read yet. A Member is emailed when an account of Slack, Telegram or Teams becomes theirs, and whoever such an account moves away from is emailed too. People see only "Connection"; "connector kit" stays the word for the code Ziffr provides to link another system (a Feed kit, a program, the `connectors/` folder of the core).
_Avoid_: Connector, integration, plugin, channel (for the link itself; see Channel)

**Channel**:
One way Ziffr reaches a person, as they read it on Your channels: email, Slack, Telegram, Microsoft Teams or WhatsApp, each connected, to be connected, or not set up in the Workspace. It is a Connection seen from the person's side; only a connected one can be chosen in a Delivery Preference.
_Avoid_: Integration, way (in a heading or a list of them)

**Source**:
A Connection used to receive observations, such as mail, a messenger (Telegram, WhatsApp), Slack or a web form. Programs with an Access Key and Feeds use the API Source, which a metric turns on separately from the personal form link. A value read by a Spreadsheet Source is not from a Source a Metric turns on: it is named "Spreadsheet file".
_Avoid_: Input, integration

**Metric File**:
A CSV file an Owner or Admin uses to create many Metrics at once, one row per Metric, checked and shown in a preview before anything is made (spec 0115). Each Metric is made the way the New metric form makes one, so every limit and rule still applies; a Metric whose name exists is skipped, and a row with no Member as Metric Owner is owned by the person who uploaded it. It names no Workflow, Approver or Share and sends no invitation or message.
_Avoid_: Metric Import (Import means a Feed's history), bulk upload

**Submitter**:
A person allowed to record observations for a given metric: a Member, a Guest, a Contact without a login, or a Feed. A person who submits a Metric sees it, so its owner adds anyone, and an Editor adds only people who see it already.
_Avoid_: Reporter, contributor

**Waiting Submitter**:
A person a trial's Owner or Admin named as a Submitter of a Metric whom Ziffr may not write to yet: written down and sent nothing, then invited once the Owner has recorded a first value. A colleague at the Owner's company domain does not wait, and joins as a Member; anyone else named joins as a Guest.
_Avoid_: Queued invite, pending user

**Feedback Prompt**:
A small card in the corner of the app that asks a signed-in person "Enjoying Ziffr?". A yes opens the Ziffr repository on GitHub in a new tab, where they star it themselves: Ziffr cannot star for anyone and tells GitHub nothing. A no asks "What is missing?", and the words are kept without the person's name and read only by Installation Admins. It appears only to Owners, Admins and Members after they have submitted values on at least 3 different days, never in the demo, for Guests, Contacts or on View Links; at most 3 times (after 30 days, then 60), and never again after a star or "Don't ask again". Whether it is asked is an Installation Setting: on for hosted Ziffr, off elsewhere. Not a Prompt, which asks a submitter for a value.
_Avoid_: Popup, survey, rating, nag

**Feedback**:
A message from a signed-in person to the Ziffr team, on hosted Ziffr only: a kind (a problem, an idea or a question), their words, and the page and app version it was sent from, kept with a status (waiting for review, open, answered, closed) and its own conversation. It lives outside every Workspace, is never added to a Workspace Export, carries no Metric name, value or other Workspace data, and is seen only by the person who sent it (My feedback) and by the Ziffr team. Feedback is posted directly (the default) or, when an Installation Admin of the central version sets review first, waits in the review queue: they approve it, edit its words (the person is told) or reject it with a reason the person reads. Not a Finding (an observation about numbers), a Question or a Task (asked of a person in their Workspace), nor the Feedback Prompt (the card that asks whether people like Ziffr).
_Avoid_: Ticket, support request, report, review

**Feed**:
A program outside Ziffr that brings in values for some metrics from another system, such as a CRM or a data warehouse. It belongs to the Workspace, not to a person, and only Owners and Admins create one. It is a Submitter of its own, uses a Feed Key, is never sent Prompts, and keeps working when the person who created it leaves. Ziffr never runs its code or holds its credentials for the other system. An n8n or Zapier flow that sends values is an automation, never a Workflow. A Feed has a **schedule** (how often its automation sends: every hour, every day, every few days or on chosen weekdays, at a time and in a time zone; once a day at 06:00 until set), written into the file an Automation Template downloads.
_Avoid_: Integration, sync, pipeline, connector, workflow

**Import**:
Values recorded for past periods that had none yet, by a Feed (such as two years of history when it is first connected) or by a paste that its Metric Owner, or an Owner or Admin, chose to record as history. They skip the Unusual Value check and are marked as imported in the metric's history.
_Avoid_: Backfill, migration, sync

**Token**:
The standing permission that links one submitter to one metric. A person has one of their own on a Metric and, while they are asked as a Stand-in, one more for each person they stand in for, which records that person's value and ends by itself. Every incoming value is checked against a token, which is usually invisible and implied by who sent the value and where. On the personal form link, which needs no sign-in, it records the current period or one that was asked for from it.
_Avoid_: Key, code, credential

**Raw Record allowance**:
How many live Raw Records a Workspace may hold at once (spec 0110, ticket 11): its own number if an Installation Admin set one, else 100,000, or 2,000 for each Metric of its plan's Workspace Limit when that is more. A safeguard against a runaway Feed, never a product limit (price stays per Metric). A write that would take the Workspace over it is refused whole with the code `raw_allowance`, nothing is deleted, the Owners are told once for each allowance number, and raising the allowance or the plan lifts it.
_Avoid_: Quota, storage limit

**Raw Record**:
One submitted value of a period, kept as it came (spec 0110). The Period Figure is worked out from a period's live Raw Records by the Metric's In-period Aggregation. A Raw Record is live, superseded, voided or folded; only live ones count. While a period is open, Ziffr folds older ones into one summary so the figure stays exact; a folded Raw Record cannot be taken back on its own, a Correction is the way back.
_Avoid_: Row, entry, submission

**Period Figure**:
The number a period holds for a Metric, made from the period's live Raw Records by the Metric's In-period Aggregation. It is what charts, comparisons and Widgets show. A Value is a Period Figure as one person or Feed sent it; "Period Figure" is the word when the figure is meant, whichever Raw Records it came from. Not a longer period's figure, which the Aggregation makes from Period Figures.
_Avoid_: Result, period value

**In-period Aggregation**:
How a Metric's live Raw Records become the Period Figure, shown in the Metric form as **How a period's value is made**: Last (the newer value replaces the older), First (a second value is refused), Sum (all values are added up), Average (the average of all values), Min (the lowest), Max (the highest) or Last with every value kept. Average, Min and Max keep every value too, and a Rating offers only Last and First. It replaces the Submission Rule, whose four settings are its special cases (overwrite and keep both become Last, add up becomes Sum, reject becomes First). With Sum and a Workflow, a period's value is a **running total**, shown **so far**, until it becomes final after its Due Date: only then is it checked, approved, published and locked; **Close the period** finishes the total of an ended period sooner. Not the Aggregation between periods (**How periods add up**).
_Avoid_: Submission Rule, Update mode, combine rule, Dedup rule, overwrite policy

**Submission Rule** (retired):
Now **In-period Aggregation**. Kept here only so old text finds its way.
_Avoid_: use In-period Aggregation instead

**Prompt**:
A scheduled message asking a submitter for a metric's value for the current period, e.g. "How many deals today?" Ziffr sends none on its own for a fed metric (one with a Feed among its Submitters, or made to take its numbers from a spreadsheet or a system, until someone adds a Submitter to it by hand); only a person asking for it does. It goes out through the submitter's Connections: one Delivery for each way they chose (up to three, in order, all at once), but only ways the Metric accepts answers by (its Sources). Otherwise it goes by the first way both allow where the person can be reached (Slack, Teams, Telegram, then email), and never with a form link for a Metric that refuses the Web form. Where a way receives values, answering it records the value, elsewhere it carries the personal form link. The first accepted value on any way closes the Prompt: the other Deliveries are updated where their way allows ("Answered on Telegram: 3"), and a later answer follows the In-period Aggregation and is never dropped silently. A reminder goes only by the first way. While a Prompt for an earlier period is unanswered and its value still due, the personal form link starts at that period. When no allowed way reaches the person it waits in the Outbox as "Not sent" and the Metric's owner is told once. A person may stop Prompts by a way (**unsubscribed**, by email): nothing is then asked of them that way, the owners of the Metrics concerned are told who is still asked, and only the person switches it on again (in Ziffr, by Undo right after unsubscribing, or by confirming the one email the Metric's owner may have sent to them). Say what stops as "asked for numbers", never only "reminders", which are follow-ups.
_Avoid_: Reminder, nudge

**Run now**:
Ziffr calling a Feed's automation at once instead of waiting for its schedule. Owners and Admins press it on the Feed; an Update Request does it for a Metric a Feed sends. A Feed is run at most once in 10 minutes, and what it then brings for a running period is a Provisional value.
_Avoid_: Trigger, sync now, pull, refresh

**Update Request**:
One person's request, "Get today's numbers", for where the running period of a dashboard's Metrics, or of one Metric, stands today. The people who send the Metrics are asked once, all their Metrics in one Combined Prompt, with no reminder and no Escalation, and it ends at the end of the next working day. A Metric is asked for once a day. It never changes when the period is asked for in the ordinary way.
_Avoid_: Poll, ad-hoc Prompt, status check, chaser

**Provisional value**:
A value for a period that has not ended, given in answer to an Update Request, with the day it stands for. It is kept apart from the recorded values: it is in no comparison, total, Alert, Approval, publication, Lock or Snapshot, and the period is still asked for. The first ordinary value of the period replaces it. A Metric that adds up its values records such a number as an ordinary value.
_Avoid_: Draft value, estimate, interim value, forecast (a forecast is for a period still to come)

**Combined Prompt**:
One message that carries several Prompts to one person, with one form for all of them. Each value still answers its own Prompt. One run of asking (the Workspace's run, running Workflows by hand, Ask for missing values or one Set up from a Starter Kit) puts what it asks one person by one way into one, new numbers and, in a reminder, those still missing. Its words are written when it is sent, from the numbers still open that the person is still asked for. One number is asked as an ordinary Prompt. Its link opens the **combined form**: one page, without sign-in, with a field for each number the message listed, for 30 days. That link is no Token: every number is still checked against its own. On Slack the message also has **Enter all**, a window with a number and a note for each (up to 40). The owner says "one request"; screens may say "your numbers". A text reply answers it with one line for each number ("1: 45").
_Avoid_: Digest, batch, bundle, summary

**Workflow**:
A named, reusable path a metric's value takes each period: ask the submitter, remind, escalate, check, approve, tell, publish and lock, with Checklist Items for what is not a number and a Send Snapshot step once the period is finished. Several metrics can share one, such as "Monthly finance close". Its owner can close a period for all of them at once, and can give it an Asking Schedule of its own days and hour.
_Avoid_: Process, pipeline, flow

**Asking Schedule**:
When a Workflow runs by itself: the time of day (a whole hour) and the days (every day, weekdays, chosen weekdays, every n-th day from a starting day, or a day of the month), in the Workspace's time zone. Without one, a Workflow runs with the Workspace's daily run. It decides only when Ziffr asks, reminds and escalates: a Due Date never moves with it, and a step that falls on a day the Workflow does not run goes out on the next run day. A run asks for the last period that ended, so a schedule sparser than a Metric's period skips the periods in between. Not the **Schedule** (what one person has to do), not a Metric's Period, and not carried by Workflow Templates or Starter Kits.
_Avoid_: Cron, recurrence, frequency, timer

**Checklist Item**:
A Workflow step its owner writes as a short text, of one of two kinds. For information: sent on its working day after the period ends to named people and Groups, through each person's Delivery Preference and waiting out their Quiet Hours; it asks nothing and cannot be answered. To tick off: each period it gives its Assignee a Task about the Workflow's period (no Metric), due a number of working days after the period ends, given to the item's Stand-in while the Assignee is Away, reminded and escalated by the Workflow's Remind and Escalate steps, counted in the period's progress and ticked off with an optional note. Its words are read by everyone who may look at the Workflow, unless kept to a Group; a Guest sees only what is given or sent to them. A Workflow holds at most 20. Not a Tell, which waits for a value to cross a level, nor an Action someone asks by hand.
_Avoid_: To-do, note, instruction, manual step, reminder

**Finished Period**:
A Workflow's period once every value it asks for is published and locked and every Task its Checklist Items gave for it is done. It is what a Send Snapshot step waits for. Not a period that is over or complete (a Snapshot's word for one that has ended), nor "Close the period", which locks values only.
_Avoid_: Complete period, closed period, signed off, done

**Send Snapshot**:
A Workflow step that, once a period is finished, takes and shows the period's Snapshot of one dashboard in the Workflow owner's name (or uses the one already shown) and sends a link to it to named people and Groups, once per period. Only people who may open the dashboard get it, each sees in it only the Metrics they may see, and the message holds no value or Metric name; the others are skipped and the owner is told. It never shares the dashboard or makes a View Link. Only the Workflow's owner adds it, for a dashboard they own or edit and fully see, and only when the Publish step locks. It goes as soon as everything is in, or on a set weekday and time. With something still missing it goes on a set working day after the period ends and says what is missing, or it waits and tells the Workflow's owner. What it sends is the period's Closing Snapshot, never an interim one.
_Avoid_: Pack, board pack, report, distribution, mailing

**Period Timeline**:
What happened in one period of a Workflow, in order: who was asked and reminded, which values came in (marked when someone entered one for its submitter) and which Checklist Items were sent, given and ticked off ("5 of 6 in" counts values and those Tasks together), Approvals and Actions, what published and locked, when the period finished, and the Snapshots made and sent. A value with a Value Note is marked "with a note", never with its words. It records nothing of its own and shows each person only what they may see: a Metric they cannot see is only a count ("1 value"), and a Thread's words appear only as first words, for a Thread they may read. On the Workflow page, and as the `period_status` tool.
_Avoid_: Activity feed, audit trail, history

**Workflow Template**:
A starting point for a new Workflow: its steps, Due Date and reminders, Checklist Items and a Send Snapshot step, with the people (and the dashboard to send) left open to be picked when it is used. A Workflow made from one is an independent copy.
_Avoid_: Preset, blueprint, process template

**Due Date**:
When a period's value must be in, counted in working days after the period ends, e.g. the 3rd working day. A running total takes values for the period until then and becomes final after it (see In-period Aggregation).
_Avoid_: Deadline, cut-off

**Schedule**:
What one person has to do in a Workspace, day by day (the Days view of the Schedule page, which also has Asked by me and a Timeline): values to submit by their Due Dates, Approvals waiting for them, and Tasks (a Checklist Item's among them) and Questions assigned to them, upcoming and overdue. It holds only their own duties, and only about Metrics they may see; while someone is Away, what they are asked for is in their Stand-in's Schedule.
_Avoid_: Agenda, to-do list, inbox, calendar

**Stand-in**:
The person asked instead of a submitter who is Away, or who has not answered by the Due Date. Also whoever a Checklist Task is given to while its Assignee is Away, and whom an Escalation hands it to. Also the person a Workflow's owner names in the Approve step for an Approver: while that Approver is Away, their Approval goes to the Stand-in. Naming one shows them nothing: only someone who sees every Metric on the Workflow can be named, and they never pass it to a Stand-in of their own. Their answer to a Prompt asked in the submitter's place is a Filled-in Value for that submitter, only for the periods they were asked about, and never through an Access Key. A Guest cannot be one.
_Avoid_: Deputy, backup, substitute

**Away**:
The dates a person is not available. While someone is away, Prompts meant for them go to their Stand-in.
_Avoid_: Absence, out of office, leave

**Filled-in Value**:
A value one person enters for a Submitter who has not sent it: their Stand-in answering the Prompt asked in their place, or, in the app, the Metric's owner or the owner of its Workflow. Only once the period's Due Date has passed or while the Submitter is Away, only for a period with no value that is not locked, only for a Metric that keeps one value per period, never for a Feed, never by a Guest or an Access Key. It is recorded and counted as the Submitter's (Schedule, progress, reports) and always marked with who entered it ("Entered by Ben for Sara") on the value, the Period Record, the Period Timeline and in the Audit Log. The Submitter is told, and can replace it with their own until the period locks; it then stays as a Superseded Value. It is checked and approved like any value, never by who entered it nor by the Submitter.
_Avoid_: Proxy value, on-behalf value, delegated value, substitute value, override, estimate, backfill, placeholder

**Quiet Hours**:
The hours of the day and the whole days when Ziffr sends a person no Prompt, reminder, Alert or Workflow message (a Checklist Item for information, a sent Snapshot), nor word that a value was entered for them, in their time zone. A person sets their own; Owners and Admins set the Workspace's default for everyone who has set none (an empty set of their own opts out of it). A message that falls inside waits and goes out when the Quiet Hours end, and is never dropped; they delay only the message, never a Due Date or an Approval's deadline, and not other messages such as a question someone asks. Not Away, which hands a person's Prompts to their Stand-in for whole dates.
_Avoid_: Do not disturb, silent hours, mute

**Escalation**:
A Workflow step that, when a value is still missing, asks the Stand-in or tells the metric owner.
_Avoid_: Warning. Not an Alert, which a person sets for themselves and which asks nobody for anything

**Unusual Value**:
A value that changes more than a set share against the period before, or falls outside the target. Only unusual values need Approval. An Import is not checked.
_Avoid_: Outlier, anomaly

**Usual Change**:
The median of a Metric's absolute changes between consecutive periods over a set number of periods: what an Edition measures a change against. Not an Unusual Value.
_Avoid_: Volatility, typical deviation

**Approval**:
Confirming a value before it counts, by each Approver in order: an Unusual Value, or every value where the Workflow's Approve step says so. An Import of a Feed's history does not wait for it. An approver can approve it, send it back to the submitter with a comment, or correct it. Until it is approved the value shows, marked as not approved yet, and counts in no number: on a Metric whose Workflow has an Approve step, every value, new or corrected, is held from the write that stores it until the Workflow passes it. The Approval's task shows the period's Value Notes, and its message quotes the newest as it leaves. Each run tells an Approver once, in one message, which values wait for them, and a reply decides only the numbered lines it names, never one that changed since. Nobody approves their own value, nor a Filled-in Value they entered or that was entered for them: when nobody else could, the Approve step says whether a Self-check takes its place or the value counts without Approval, with a note saying so. A waiting Approval can move to someone else: by itself while its Approver is Away (to their Stand-in, else the Metric Owner, else the Workflow's owner), or because the step's own Approver, the Workflow's owner, an Owner or an Admin hands it over, never to themselves. Someone it was moved to cannot hand it on, unless their role lets them. The old task then decides nothing, the previous Approver is told, and nobody takes it who has another part in that value.
_Avoid_: Sign-off, review, verification

**Self-check**:
The submitter checking their own value when an Approval is needed but nobody else could give it, as in a Workspace of one person: they confirm it or correct it. For a Filled-in Value it is the submitter it is for, never who entered it. It is recorded as confirmed by the submitter, never as an Approval, and it is the Approve step's default for that case. As soon as someone else could approve, Approval applies again.
_Avoid_: Self-approval, own approval

**Period Record**:
One Metric's page for one period (`/metrics/churn-rate/2026-03-01`): its value and state, every step the value went through in order (submitted, entered by someone for its submitter, replaced, Correction proposed and decided, approved, sent back, published, locked, unlocked with its reason) with person, channel and date, the Threads about it that the person may read, and its Value Notes with their history, which are written and corrected there. Only for people who see the Metric.
_Avoid_: Value page, audit trail, timeline (a Workflow's timeline lists many periods)

**Search**:
Finding things from the sidebar's Search field (⌘K or Ctrl+K): a Metric (also by its Tags), dashboard, deck, Workflow, person, Group or page by name (and by a few plain words for pages: "invite" finds Members and Groups), a Metric's value for a period by words such as "churn march 2026" (the period words are read like replies, in the Workspace's Answer Languages, and lead to the Period Record), and commands such as New metric, Invite someone, Record a value for a Metric the person submits, Switch Workspace and Toggle sidebar. Opened empty it lists recent items (kept in the browser, per person) and the commands. It only finds what the person may see and do, in their own Workspace: a Guest finds only themselves, their own Groups and the Workflows of what is shared with them; Archived Metrics are marked. Programs use the MCP tool `find` and `GET /api/v1/find`, which return Metrics and periods only.
_Avoid_: Global search, omnibox, command palette

**Lock**:
A period of a metric that takes no more values; no period locks before it has ended. A late value or a correction becomes a proposed Correction that the metric owner accepts or declines; only the metric owner unlocks it, with a reason.
_Avoid_: Freeze, finalize, close

### Presentation

**View**:
A way of drawing a metric, such as a number with sparkline, a line chart, bars, a gauge or a history table. Ziffr ships its own Views; more can be added to a Workspace as View Designs.
_Avoid_: Chart type, visualization plugin

**Slide-over**:
A panel that opens on the right over the current page (on a phone it covers the screen, and a short one such as Share or Alert me… is a bottom sheet that leaves the top of the page in view) for one job: Share, Version history, Alert me…, a Dashboard status or a Metric's Quick look. It has its own address (`?panel=…`), keeps the keys inside it, and Escape closes it. One host in the app shell shows it (`useSlideOver`), and the ? button opens Help in it: the user guide chapter for the screen, with a search that runs in the browser; when to use one and when a modal is in `docs/guides/side-panel.md`. Specs and tickets also call it the side panel; in code and screen text it is the Slide-over.
_Avoid_: Drawer, side panel, modal, dialog (a dialog is a small window for a decision, such as a confirmation)

**Quick look**:
A Slide-over with a Metric's latest value, target, trend and owner, opened without leaving the page: beside the Metric's name in the Metrics list, or with **Quick look** in the ⋯ menu of a Widget or of a pinned card on Home. Below them its **Timeline** holds what is about the Metric: the Questions and Tasks still open first, then its periods, newest first, each with its value, its Questions and Tasks and its notes. _Avoid_: Peek, Details; feed, activity (for the Timeline)

**Dashboard status**:
A Slide-over that lists every Metric on a Dashboard the person may see, with how each stands: in, late since a day, missing, not due yet, waiting for Approval or so far, its latest period, when that value was written, its next Due Date and its open Questions, Tasks and Threads with replies. Metrics needing attention come first, and one opens its Quick look with a way back. It gives states, dates and counts, no values; View Links and Snapshots have none. The button and the panel say **Status**.
_Avoid_: Health check, Traffic light, Overview (for this list)

**View Design**:
A View written as a file: its Slots, its marks and what each shows, and its Theme colours. Ziffr checks it and draws it with its own renderer; it holds no code. Every built-in View that draws Metrics or an Analysis is one; Findings are drawn by code of their own.
_Avoid_: Chart plugin, visualization plugin, custom widget

**Finding**:
A widget set as an editorial graphic: a frame of kicker, headline stating the finding, subline, footnotes and source, around one or more panels. Findings sit on dashboards, where they read like the sections of an article in the Read view, and on slides.
_Avoid_: Story widget, infographic, chart card, editorial chart

**Panel**:
One chart inside a Finding, such as ranked bars, period bars, a bridge or an annotated line, showing one measure of one or more metrics. Several metrics in one panel are drawn side by side as small multiples.
_Avoid_: Chart, subplot, facet

**Measure**:
What a panel draws from a metric: its value, a comparison, its attainment or a share of a breakdown.
_Avoid_: Field, calculation, KPI

**Annotation**:
A callout, highlight ring or note in a panel, attached to what it is about (the highest bar, the last period, the France row) rather than to a position, so it follows the data or disappears when its target is gone.
_Avoid_: Label, comment, sticker, markup

**Bridge**:
A panel that walks from a start value through signed steps to an end value, either from one breakdown's rows or from the change between two periods, row by row.
_Avoid_: Waterfall, walk, cascade

**Histogram**:
A View (shown as "What is usual?") that sorts one Metric's values into equal bins from the lowest to the highest and draws one bar per bin with its count, marks the bin of the latest value in words and brackets the usual range. It needs at least 8 periods of values and says so instead of drawing less; an empty bin stays an empty slot, so the shape is true.
_Avoid_: Distribution chart, bell curve

**Widget Template**:
A starting point for a new widget or Finding: a view, its settings and, when the team saved it, its words and annotations, with the metrics left open as Slots. Ziffr ships built-in templates; anyone can save a widget as a team template, which only its creator edits. A Starter Kit may bring some, which are offered under the Starter Kit's name wherever a widget is added; as a file it is `ziffr.widget-template/1`. If none is chosen, the default template is used.
_Avoid_: Preset, widget type, blueprint

**Dashboard Template**:
A starting point for a new dashboard: its widgets with their views, settings, words and layout, with the metrics left open as Slots. One Slot can fill several widgets. Ziffr ships built-in ones; anyone who may change a dashboard and sees every metric on it can save it as a team template, which only its creator changes. A dashboard made from one is an independent copy. "Template" alone is never used in UI text without what it is a template of: Widget, Dashboard, Deck or Workflow.
_Avoid_: Preset, blueprint, starter dashboard

**Content**:
Everything people made in a Workspace, seen in one list on the Content page (Dashboards, Decks, View Links, Snapshots, Deck Templates, Findings), one row per dashboard, deck or Deck Template with its Findings, Snapshots and View Links under it, with bulk changes: revoke View Links, hand over, delete Decks and Deck Templates after downloading a record first. It gives nobody more to see: what the person may not see is only counted per owner. A Member opens "My content", only their own. Not a file store, and not Metrics.
_Avoid_: Assets, library items, objects

**Deck Template**:
A starting point for a new deck, with the metrics left open as Slots: a list of Slide Types with the Slots each slide reads, from which Ziffr makes the deck and writes its Deck Description. One saved from a deck of the old editor holds drawn slides; Ziffr makes its own slides about its Slots' Metrics and leaves the drawing out. A deck made from one is an independent copy.
_Avoid_: Preset, blueprint, master

**Slot**:
A place in a Widget Template, Dashboard Template or Deck Template that is filled with a metric when the template is used. A slot takes exactly one metric, or one or more for small multiples.
_Avoid_: Variable, parameter, input

**Placeholder**:
A word in braces in a text that is filled in from the data, such as the metric's name, the latest period or the change against last year. It works in a Finding's words, a widget's title, and the texts of a View Design, is filled each time the words are shown, and shows only what the viewer may see.
_Avoid_: Token, variable, merge field

**Widget**:
One metric drawn with a view and its settings, such as time window, target band, visible history or, for a number with sparkline, the Calm look (the value and one line). A saved widget can be reused; placing it on a dashboard places an independent copy.
_Avoid_: Tile, card, panel, chart

**Maximise**:
The entry in every Widget's ⋯ menu that opens the same Widget over the whole screen, drawn at that size, with the same numbers and nothing more; Widgets seen through a View Link have it too, in a ⋯ menu that holds only this, and left out of print and Present mode. An Analysis chart has a **Full screen** button that does the same for one answer on Analyze. Not Present mode, which steps through a Dashboard.
_Avoid_: Expand, zoom, enlarge

**Note Widget**:
A widget that holds a person's own words instead of drawing a Metric, to explain the numbers beside it: an optional heading and plain text with line breaks and simple lists, plain or highlighted as a callout. A dashboard's owner and Editors write it on the dashboard; whoever sees the dashboard reads it, also in a Snapshot (as it was kept) and through a View Link. It reads no Metric, takes no number by itself, and is never markup or a link. Templates and Starter Kits keep none. It belongs to its place on a canvas; a Value Note belongs to one period's value of a Metric and is another thing, so "note" never stands alone where either could be meant.
_Avoid_: Text widget, text box (a box of words on a slide), comment, annotation, sticky note, Value Note (for this)

**Section**:
A Widget that is a thin bar across the whole Dashboard with a heading; the widgets below it, down to the next Section, are its cards. They belong to it by their place alone: nothing is assigned, and widgets above the first Section have no heading. Moving a Section moves its cards, removing it leaves them. Anyone can fold it to hide its cards, which is never stored and never holds in print, Present or a deck; its settings say whether it starts folded. Beside the heading stands one line, worked out from the cards' values without AI: its problems (how many are off target, how many values are late), one or two picked Metrics, the maker's own words, or nothing. It counts and names only what the reader may see, and a pick lets nobody see a Metric. In running text about a guide or a deck, "section" in small letters means a part of that text.
_Avoid_: Group (that is a set of people), folder, divider, row, header, tab

**Free Layout**:
A widget made with the old slide editor, which held widgets, text, arrows, shapes and drawings on an artboard of its own. Ziffr no longer draws it: those already made are kept as stored, say so, and can be moved or removed, never added, copied or changed.
_Avoid_: Canvas, drawing, board, freeform widget

**Pool**:
The panel that holds everything a user can put on a canvas: the metrics they can see, their saved widgets and the Widget Templates. On the Analysis Canvas it is the list of Metrics that **Add a Metric** opens at the side; on a dashboard it opens with **Add widget** and shows them as cards drawn with a Metric, as the Gallery does, with the Note Widget beside them.
_Avoid_: Library, palette, sidebar

**Preview**:
A Widget Template, Dashboard Template, saved widget or metric drawn small before it is placed, without its menus. A template's Preview draws Sample Data; a saved widget's draws the viewer's own data. A metric's Preview is a small card from the viewer's own data: what it counts (period, unit, description), its latest value and a sparkline.
_Avoid_: Thumbnail, mock-up

**Sample Data**:
Made-up metrics and values that a template's Preview draws, because a template has no metrics of its own; in a Starter Kit's Preview, its Dashboard Templates are drawn under the Starter Kit's own Metric names. The same for everyone and never a workspace's data.
_Avoid_: Dummy data, fake data, demo data

**Dashboard**:
A canvas of widgets that a user arranges and can share, to watch numbers as they come in. It has a name and may have an introduction, and reads two ways: *Grid*, as arranged, and *Read*, the introduction and then its widgets one below the other in reading order, for a phone or to explain what happened. Dashboards opens on a person's Main dashboard, which they choose.
_Avoid_: Board, report, page, story

**Metric Set**:
The Metrics a Dashboard holds as the starting list for its new Widgets of many Metrics, chosen by its owner and Editors. A Widget added with it keeps a list of its own, so changing the set changes no Widget; "Add to every widget" is the one step that does. It grants no sight: each person sees only the Metrics they may see.
_Avoid_: canvas, base set, Slot

**Home**:
The screen Ziffr opens on: first the person's Key Metrics, then what waits for them, things worth a look and, while getting started, the next step. Key Metrics are the person's Pinned Metrics, at most six; with no pin, the Metrics they own, else those updated last (numbers only, no Rating). Each card is the Widget a dashboard shows, a bit smaller and without its menus (a pinned card has a menu of its own, see **Pinned Metric**): "Is it unusual?" (a line over its usual range) once there is enough history, else a line; bars for values that add up; a gauge with its comparisons for a percentage with a Target; a Rating's Goal tile; the first pinned Rating checked in weekly draws **Goals by week** instead, its weeks and those of up to two other weekly Goals the person may see. Which view a Metric gets is worked out each time, unless its person chose one for the pinned card. What waits for them (the Schedule's open items, counted as items, not rows) is one line on a phone, and on a wide screen at most three rows with their actions and a link to the Schedule. The count in the menu sits on Schedule.
_Avoid_: start page

**Pinned Metric**:
A Metric, a Rating among them, a person chose as one of the Key Metrics on their Home ("Pin to Home" on the Metric's page; a Rating where the plan includes Goals). Pins are the person's own, per Workspace, at most six, in the order pinned. The pinned card's menu has **Show as** (Automatic, or a view that fits the Metric: Number, a line, bars, a gauge where there is a Target, "Is it unusual?" with enough history), Open Metric and Unpin; the choice is that person's alone and is dropped with the pin. A pin never gives sight: a Metric the person may no longer see drops out without a word. In the demo nothing can be pinned, and a Guest has no Home.
_Avoid_: Favorite, bookmark, starred, watched

**Main dashboard**:
The dashboard a person chooses to open when they enter Dashboards: set with "Set as main dashboard" in a dashboard's More menu. It was called the Home dashboard; since release 0.24 ([spec 0080](docs/specs/0080-home-the-count-and-getting-started.md)) Home is a screen of its own.
_Avoid_: Default dashboard, Home dashboard

**Dashboard Design**:
A way of reading a dashboard besides Grid and Read, which each viewer picks for themselves, written as a file: the rules that score its Metrics, the places they go to, and the charts each place draws. Its words are Ziffr's sentence patterns, never the file's. So far only its rules exist, those of *Front page*; no screen shows one yet.
_Avoid_: Layout, page template, front page as the general name (*Front page* is one Dashboard Design)

**Edition**:
What a Dashboard Design shows for one period and one viewer, worked out from the values that viewer may see. A value not approved yet is not scored. A Snapshot keeps its Edition as taken.
_Avoid_: Issue, version

**Prominence**:
How far a Metric stands out in an Edition, by its Dashboard Design's rules.
_Avoid_: Score in the UI, importance, news value

**Placement**:
Where an Edition puts a Metric: lead, story, brief, table or awaited.
_Avoid_: Slot, position, rank

**Pinned Analysis**:
A Widget that keeps only the recipe of an analysis result (the Method, the Metrics it ran over, own or offered, and its settings) and works the answer out again whenever it is shown, drawn like the result on the Analysis Canvas. At most 12 offered Metrics per Widget, 60 per Dashboard and 50 inputs. If an Offer ends, the Metric drops out and the Widget says how many inputs remain; a Guest, a View Link or a key sees "Not available". Not a Finding, which keeps words and cannot hold offered numbers.
_Avoid_: Frozen analysis, snapshot of an analysis (a Snapshot is a dashboard kept by date); not a Kept result

**Kept result**:
What an Analysis result saved from Analyze keeps beside a Pinned Analysis of a paid question over the person's own Metrics: its Takeaway as it was, with the day it was saved and who saved it (spec 0116, decision 4). While the plan allows, nobody sees it, because the Widget is worked out again for each viewer. After the plan lapses it is shown, dated and not worked out again, only to the person who saved it and only while they still see every Metric in it; a View Link, a Snapshot, a deck and everyone else get the plan sentence. It is the one "saved result" a person has.
_Avoid_: Cached result, saved answer

**Pinned Dashboard**:
A Dashboard a person keeps in the sidebar under Dashboards, for the ones they open every day. Pins are the person's own, per Workspace, at most eight, in the order they chose (by drag, or Move up and Move down). A pin never gives sight: a Dashboard that is no longer shared with the person drops out of their sidebar without a word. In the demo nothing can be pinned, except where visitors may change it: there a pin is kept in the visitor's own browser.
_Avoid_: Favorite, bookmark, starred

**Analysis Canvas**:
The Metrics a person has set up to ask questions of, on the **Analyze** page. The page shows one thing at a time: pick a Metric, pick a question, read the answer (a headline, how strong it is where the result says so, and a chart of the very values behind it). It offers only the questions that fit the picked Metrics and that the plan includes. An Offered Metric a person takes in is kept on their Analysis Canvas. Not a Target Range: that word is only for the range a Metric aims for.
_Avoid_: Workbench, lab

**Developer tools**:
A switch each person sets for themselves in their profile (not Guests; off by default) that adds **Developer** to their menu: **Connect your assistant** (first: why to connect one, the MCP Server and the public skills), Design (the Playground), Packs (their own Pack Drafts; only where the person may have them) and Test (checking a Pack file without writing anything, and the way to try it in a new Workspace). It only shows or hides and grants nothing.
_Avoid_: Developer mode, developer role

**Playground**:
The page under **Developer → Design** where a View Design or an Analysis Recipe is pasted or uploaded, checked as it is typed, with every mistake named by its line, and drawn at once with Sample Data or with the person's own Metrics. Nothing typed there is kept unless an Owner or Admin adds it to the Workspace. Not the Analysis Canvas, where Metrics are analysed.
_Avoid_: Editor, sandbox, studio

**Earlier answers**:
The questions a person asked on the Analyze page, kept per person and Workspace: the question, the Metrics and the inputs, never the answer. Opening one works the answer out again with the values of today and the same checks; one that names a Metric the person no longer sees is not shown at all. Leaving the Workspace or erasing the account removes them; the demo keeps them only while the page is open.
_Avoid_: history, saved analyses (a Saved Analysis is something else), log

**Analysis**:
A statistical method run on one or more metrics, such as forecast, correlation, drivers or which periods look alike. Its result can be saved as a widget. Ziffr ships its own Analyses; more can be written as Analysis Recipes. Which questions a person can ask follows the plan (spec 0116): Business and the Trial have all sixteen and Analysis Recipes; Team has the four everyday ones (**Where is it heading?**, **Will we reach the Target?**, **What is usual for it?** and **Does A move with B?**); Free and Founder have no analysis. The forecast, correlation, drivers and matrix Widgets are those questions too. Takeaways and Heads-ups that Ziffr sends on its own are free in every plan, the demo has everything, and a result saved while the plan allowed it stays readable.
_Avoid_: Stats, model, insight

**Method**:
One statistical calculation in Ziffr's library, such as a rank correlation, a usual range or a bridge. Used in documents and code; a person sees Analyses, Recipes and Takeaways. Each Method runs its suitability checks on every call, is worked out exactly on the values' text where arithmetic allows, and has an entry in the Methods guide with when to use it and when not.
_Avoid_: Algorithm, model, test

**Method picker**:
The list in the side panel opened by **Pick a question** on the Analysis Canvas, where a person who knows what they want picks a Method by what they want to know (where it is heading, what moves with what, what changed). It shows the questions as titles; choosing one opens it in place with its plain sentence, when to use it and when not (the Methods guide's words) and its fields, and a title is greyed with its reason when the Method cannot work on what is on the canvas. The answer appears under the canvas, not in the panel. A picked Method runs through the same Takeaway layer as its Recipe, with the Slots and settings asked in words, and sees only Metrics the person may see.
_Avoid_: Wizard, analysis chooser

**Extension**:
A Method, or later a mark that draws one kind of View Design, written by someone other than Ziffr as a folder of a fixed shape under `extensions/<author>/<name>`: a manifest, one pure file that Ziffr reads in full, a second implementation worked out another way, hand-worked cases, its entry for the Calculation Catalogue, its Takeaway wording and a LICENSE of its own. It is never loaded at run time. It is submitted as a pull request, read, checked and shipped inside a Ziffr release, and the registry lists the Extensions built into that release. Ziffr's own `quantile` and `topShare` are built in the same shape. It is not a Starter Kit, which holds no code.
_Avoid_: Plugin, add-on, integration, script, module

**Extension Kit**:
The MIT package `@ziffr/extension-kit`, which an author writes an Extension against and checks it with on their own computer: its shape, its static rules, and then, by running it in a process of its own, determinism, a time and memory budget, refusals, its comparison with its reference, coverage and a mutation check. CI runs the same checks.
_Avoid_: Plugin framework, SDK (the SDK is for programs that talk to Ziffr)

**Takeaway**:
The result of an Analysis as Ziffr says it: one sentence in the Metrics' own words and units, a strength in four words (strong, moderate, weak, "can't tell from these numbers"), what it was compared on, and one footer line of its kind ("This shows what has gone together, not what caused what." for a link between Metrics, "This carries the past forward; it is not a promise." for a forecast, "This compares what happened with where the earlier trend pointed; it does not show what made the difference." for a before-and-after look, "This shows when the numbers changed, not what made them change." for a change point) Where the data does not suit the Method it carries one plain line above the sentence (a caution; a result with one is never strong) or, with too little data, is a refusal in words with no number. **Show the values** opens the values behind it. Every place a result is shown writes the same Takeaway. A forecast's Takeaway says where the Metric is expected to be with a "likely between" range (an 80 % range), with a Target how likely it is to be reached (in tenths), which Method worked it out and how its range for the next period would have held on the periods already known (its track record). A Takeaway about one Metric's own values, or a sum worked out exactly, makes no claim about what goes together and carries none. A Takeaway that claims something names its **Result state**, says how sure it is (**Sureness**) and says **What would help**; Ziffr states once, in **How Ziffr judges**, how careful it is and what that costs on a short history.
_Avoid_: Answer (an Answer is what someone replies to a Prompt), insight, verdict

**Result state**:
One of the three fixed phrases a Takeaway that claims something carries: "Yes, something changed" (for a link between Metrics "Yes, they move together", for a spread "Yes, one stands out"), "Nothing stands out" (the history is long enough for the check to see a clear step, and none is there) or "Too early to tell" (the history is too short for that). "Nothing stands out" never means that nothing happened: a smaller step than the check can see may be there. A forecast and a what-if make no yes or no claim and carry no state.
_Avoid_: Verdict, conclusion, finding, status (a status is what a Workflow step has)

**Sureness**:
The three-step plain scale that says how far to trust a result: "Quite sure" (three dots), "Fairly sure" (two), "Not very sure" (one), the same words and one colour everywhere, never a percentage. It says how far to believe the thing is there, never why it happened; a result with a caution under it is never "Quite sure", and "Too early to tell" is always "Not very sure". It is not a strength word: "strong", "moderate" and "weak" say how close a link is, and a weak link over many months can be "Quite sure".
_Avoid_: Confidence, certainty, reliability, score, rating

**What would help**:
The line of a Takeaway that says what would make a result clearer: what the check can see with the person's own months ("With your 36 months, Ziffr sees a step of about 40 tickets or more most of the time") and, where Ziffr can work one out, how many further periods to wait ("Check again after 6 more months."). Where it cannot, it says "More months will help." and never an invented number.
_Avoid_: Recommendation, next step (a next step belongs to the Set it up screen)

**How Ziffr judges**:
The one fixed statement of the care Ziffr takes with a person's numbers and what it costs: one careful setting for everybody, which prefers "can't tell" to a false alarm and so can miss a small or recent change on a short history. It is said once overall (the Analyze chapter and the top of the Methods guide) and, on each result, in the person's own terms in the "How sure are we?" line.
_Avoid_: Methodology, disclaimer, assumptions (a Takeaway's assumptions line stays as it is)

**Likely between**:
The range a Takeaway gives for a number that has doubt: it holds the true number about four times in five (an 80 % range, so about one time in five it is outside; a forecast's is read from its own past misses and measured, not assumed), and is worked out by the Method, never as a statistical level a person must choose. A number outside what its driver has been has no range, only the number and "treat it as a guess".
_Avoid_: Confidence interval, margin of error, error bars

**What-if**:
A Takeaway about what a change in one Metric has gone with in others: "If Visits goes up by 1,000: Signups is estimated to go up by about 20 (likely between 17 and 22). Revenue is estimated to go up by about 960 € (likely between 700 € and 1,200 €), through Signups.". It follows at most two steps and 12 Metrics, and keeps two kinds of number apart: **worked out** (a Derived Metric's formula, exact, no range) and **estimated** (from what has gone together, with a "likely between" range that is cut wider the more estimated effects it rests on, so that, for links as given, it holds without assuming they are independent; links picked for standing out from chance tend to be overstated). A value beyond what a Metric has been is only a point to "treat as a guess". It reads what has gone together, never a promise or what would be caused.
_Avoid_: Scenario, simulation, forecast (a forecast carries the past forward in time), what-if analysis

**Driver**:
A Metric that moved with another in an Analysis (the Metric it is compared with is the target). A fit says what each Driver's share of the movement was and what an effect has been "with the others held the same"; Drivers that move so closely that they cannot be told apart are "treated as one".
_Avoid_: Cause, factor, predictor, independent variable

**Lag**:
How many periods one Metric follows another, between 0 and 6, as the question "Does A lead B? By how long?" and a Heads-up that two Metrics have started moving together say it ("when tickets rise, churn follows two months later"). It says what went together and when, never what caused it.
_Avoid_: Delay, offset, time shift

**Streak**:
A Widget (spec 0126) that, for each chosen Metric with a Target, draws the last 12 finished periods as marks (a tick for on target, a dash for close, a cross for off target, an empty ring for no value or no Target), the run of periods on target that ends at the latest verdict ("5 in a row on target") and the longest run with the year it ended in. Each period is judged by the Target in effect for that period, so a Target that changed on the way judges each period by what was asked then. Close means off target but still reading 100 % Attainment as the screens write it, by the Metric's own method; there is no threshold of its own. A period with no value, or with a value and no Target, is no verdict: it neither ends a run nor counts as a miss, and a line says how many there are. Only final values count (no value awaiting Approval, no period under way), and a Snapshot or frozen View Link reads its own day. A Dashboard Template and a Starter Kit can hold it. Holds chosen Metrics only, never "all I may see", so it is carried like any Metric widget and shows only Metrics the viewer may see. A mark is a symbol and a word for a screen reader as well as a colour.
_Avoid_: Winning run, score streak

**Variance table**:
A Widget (spec 0126) with one row per chosen Metric for one finished period: the Actual, the Target in effect for that period, the variance and the Actual of the period before. The variance is how far the Actual is from the Target in the Metric's own unit, written with a sign and a word ("6.5 pts below target") and a word for the verdict by Polarity ("better", "worse", "on target"), so a rising Churn reads as worse; the tone is never the only signal. A Metric without a Target shows "no target" and no variance, never 0; where the Target is a range, the variance is the distance to the nearest bound and the row says so; an empty period shows "no value", never 0. The period is a setting of the widget (the latest finished one, or up to eleven before it, each Metric in its own period) and so are the columns, so a Deck or Snapshot shows the same table; only final values count and a Snapshot or frozen View Link reads its own day. A Dashboard Template and a Starter Kit can hold it and keep its columns, not the period it looked back to. Holds chosen Metrics only, never "all I may see". Not a Comparison, which sets one Metric's latest value against an earlier span.
_Avoid_: Budget vs actual, forecast variance

**What changed (Metrics)**:
A Widget (spec 0126) that ranks the Metrics a person may see by how far their final value in a window moved outside that Metric's own usual range, never by raw size, biggest first. Each row has the name (opening the Metric page), an arrow and the word "up" or "down" besides the Polarity tone, the value, a short phrase ("highest in 14 months") and a small trend; below, "n are steady" as the viewer's own count. The window (this week, this month, since a date) is a setting of the widget and nothing is stored about when someone last looked. Holds chosen Metrics or "all Metrics I may see", read for each viewer when it is drawn, so a hidden Metric has no name, no count and no gap; a move a Heads-up already told this person is not repeated as news. It never says why. Left out of Dashboard Templates, Starter Kits, View Links and Snapshots when it reads "all". Not the Goals widget **What changed** above, which lists Ratings.

**Overdue board**:
A Widget (spec 0126) that lists the values that are late, due today or due in the next 7 days, in three groups, for the Metrics a person may see that have a Workflow (a Metric without one is not on it). Each row has the Metric's name (opening it), how many days late or until it is due, and the owner and the people still asked, named only where the viewer may already see them. The one action on a row is "Ask again", the Workflow's reminder, open to the Metric's owner and to Admins and Owners; it sends nothing new. The day is the Workspace's own, never the browser's. Because it names people it is never carried by a View Link, and a Snapshot or deck keeps only a count.
_Avoid_: Late list, Chase list, Nag board

**Heads-up**:
Something Ziffr noticed in Metrics a person may see and tells that person, once, without being asked about that Metric: two Metrics that have started moving together ("Support tickets and Churn have started moving together: when tickets rise, churn follows two months later (strong, over 18 months)") or have stopped ("Visits and Revenue used to move together. Over the last 6 months, they have not."), or one Metric whose trend turned around ("Signups turned around in October: up 20 € a month before, down 11 € a month since."), whose Target is likely out of reach ("Revenue is unlikely to reach 600 € or more in March 2023 (about 2 in 10).") or whose latest value is unusual for its season ("Visits's 120 € in October 2028 is high for this time of year: it is usually between 78 € and 84 €."). It is worked out from final values only (nothing waiting for Approval), judged against everything that was looked at (every pair, or every Metric and kind) so that Ziffr stays quiet when nothing stands out, and it says what went together or what the Metric did, never what caused it. A person's Heads-ups are made only from Metrics they may see: one about two Metrics exists only for people who may see both, the count of what was looked at is their own, and a Metric hidden, archived or deleted is gone from them at once. The **pair table** that the Heads-up job fills once per Workspace is derived data that nobody but the core reads. A person sees them in the list called Heads-ups, which opens in the side panel from a one-line hint under the title of the Analyze page, can mark one **Not useful** or mute a Metric, and may switch on being told by message (by their Delivery Preference, at most 3 in 7 days, each once). A Heads-up never asks anyone to approve anything and never changes a value. Not an Alert (a person's own standing request on one Metric), nor an Unusual Value (a value that needs Approval).
_Avoid_: Insight, notification, alert, anomaly
**Change point**:
The one date at which a Metric's level or its trend most likely changed, found by trying every date that leaves at least four values each side, with how the Metric went before and since and the step in level at that date. It is called a change only when it beats what the dates tried would give by luck (the chance rule is shared among them); otherwise the Takeaway says "Nothing stands out", or "Too early to tell" where the history is too short for the check to see a clear step. Used for the question "did something change, and when?". A "before and after" look is the same question with the date given: it compares the periods after a date with where the Metric's own trend pointed, and gives a range, not a verdict.
_Avoid_: Breakpoint, inflection, anomaly, outlier
**Control chart**:
The widget "Is it unusual?" (spec 0117): one Metric's values as a line, its usual range as a band, each value outside that range as a larger ring with a triangle (up above, down below) and its period and value written beside it, and the stretch since the change point shaded where Ziffr finds one. It marks nothing else: no run rules. It needs at least 8 periods of values that are not all the same and few gaps, says so on its setup and in its own note, and with fewer values draws nothing and says why.
_Avoid_: SPC chart, Shewhart chart, outlier chart
**Funnel**:
The widget "Step by step" (spec 0117): an ordered list of 2 to 8 existing Metrics, one per step, picked in order when the widget is placed (it keeps no table of its own). It draws one bar under the other, each from 0 on one scale, with the step's value for the latest period every step has, its share of the first step and the drop from the step before ("-35 %, 120 lost"). Every step must use the same Unit and Period and each Metric may appear once; otherwise it says why and draws nothing, and the same restrictions are listed on its setup. A step larger than the one before is said to be so and gets no drop. A step the viewer may not see is left out and shown only as "not available to you", with no name or value, and no drop is worked out to or from it.
_Avoid_: Conversion chart, pipeline chart, waterfall
**Cohort Grid**:
The widget "By start period" (spec 0117): one Metric's Breakdown whose rows are start periods ("2026-01": how many of those who started then are counted in this period), drawn as start period (rows) by periods since start (columns, 0 is the start period itself). It reads only a Breakdown whose labels are periods of the Metric's own kind (a first day, "2026-01", "2026-Q1" or "2026"); where a label is not, it names it and draws nothing, it never guesses (a Metric File or a Connection must write such rows; Ziffr builds none from Customers or events). Each cell is the row's value as it was given and, after the first, its share of the row's first value (not for a unit in %); a start with no row in a period stays blank, never 0; a period still running is marked. It draws the latest 12 starts and 12 periods and says how many were not drawn, and needs at least 2 of each. Lighter and darker mean only lower and higher; every value is written. "Cohort" is the word of this chart only (the decision of spec 0117); it stays under Avoid for Look-alike and Peers.
_Avoid_: Retention table, retention chart, triangle
**Look-alike**:
The Analysis "Which months look alike?" (in the Period's own word: weeks, quarters): it puts the periods in which 2 to 6 Metrics all have a value (the latest 60) into 2 to 4 **kinds** by how the Metrics stood in them, each Metric on its own scale and, where it clearly trends, read for its distance from its trend. It uses Ward's method, which has no random start and a written rule for ties, so the same values always give the same kinds, and a kind is only made of at least a sixth of the periods (at least 3). The person picks 2, 3 or 4 kinds, or leaves it to Ziffr, which takes the count whose kinds stand furthest apart and says so. A **kind** (of period) is one of the sets of periods it puts together ("months with high Returns and high Support tickets"), numbered by its earliest period and named by at most two Metrics on which its periods lie clearly above or below the other periods (Cliff's count: how often a period of the kind is higher than one outside it, less how often lower), or "close to the usual on every Metric". A kind that keeps to the same time of year says so. The **gap** between kinds is how far apart two kinds stand: the distance between their middles, counted in the typical spread of their periods along the line that joins the middles (a bell-shaped cloud of noise cut in two has a gap of about 2.65); it is worked out exactly and used in documents and **Show the values**. A later step checks whether the kinds are clearer than shuffled Metrics would give; it describes which periods look alike, never why.
_Avoid_: Clustering, segmentation, cluster analysis (for kind: cluster, group, segment, class, cohort, bucket)

**Analysis Recipe**:
An Analysis written as steps of Ziffr's verified functions over the Metrics in its Slots. It holds no code, so every number it gives is verified. In format `ziffr.analysis/2` a step may also give a table (rows with a label and a number) or what a fit holds, and an output may be a Takeaway, written by the Method's own words: a recipe's author writes no sentence about statistics. Format `/1` is read for ever. Writing, adding, running and importing Recipes is a paid feature (Founder, Team, Business and the Trial); a Recipe already in a Workspace stays readable when the plan ends but does not run.
_Avoid_: Script, model, custom analysis, formula

**Formula Tree**:
The formula of a Derived Metric drawn as boxes by a View Design's `tree` mark: the Metric's value for its own newest period at the top, and under it each part of the formula (the terms of a sum, the factors of a product or a ratio, a bracket as a box with parts of its own), every box an exact number. The parts of a sum share the width of their box by size, a part taken away is hatched, and the factors of a product are laid side by side, equal and not to scale. It is drawn only from inputs the person may see; with one hidden, the whole tree is refused, never drawn with a rest.
_Avoid_: Driver tree (a Driver is a Metric that moved with another, which a formula's parts do not say), decision tree, treemap

**Where used**:
A Metric's chart of where its numbers come from and everything that uses it, shown as "Where it comes from and where it goes": each way values really came through (a channel, a Feed, an Access Key or assistant, an Import; "People are asked" while nobody has answered) or which Metrics it is calculated from, the Metric, the Metrics calculated from it, where those are shown (Dashboards, saved and pinned analyses, your own Alerts, Heads-ups) and the Decks and Offers that carry them on, across the Workspaces of its Organisation and at most four calculated steps either way. It is worked out on each look and never stored. Each person gets it cut to what they may see: anything else is a box with its kind and a count, no name and no link. Another person's Alerts and Analysis Canvas are left out altogether, and so are your own Alerts in another Workspace. An Organisation Admin may ask for the structure without names: every box by kind, Workspace name and count, after a fresh sign-in, noted in the Organisation Log. Not Comes From (what a Starter Kit says), not a Source (the way a value arrives) and not the Formula Tree (a number drawn as the parts of its formula). For a Hierarchy cell it also shows the Hierarchy, item and number, the Added-up figures above and the Hierarchy Items directly below.
_Avoid_: Lineage, provenance, dependency graph, data flow

**Common Period**:
The period two Metrics are compared on in an Analysis: the longer of their own periods, the shorter Metric combined to it by its Aggregation ("compared by month"). A Metric whose Aggregation is none has no Common Period with Metrics of another period.
_Avoid_: Shared grain, joint period

**Recipe**:
Screens, the user guide and the Library use "Recipe" for an Analysis Recipe: an analysis a person writes or adds to the Workspace and runs, which is a paid feature (Business and the Trial). The built-in questions of the Method picker, such as "What moves Revenue?", are Analyses, not Recipes; the older sense of a ready-made one-click setup is no longer used.
_Avoid_: Preset analysis, template

### Decks

**Deck**:
An ordered set of slides about Metrics. Ziffr **makes** it from them, **shows** it and lets people **download** it: a person chooses and answers, and does not draw. What Ziffr stores of such a deck, its deck description, says what each slide shows and holds no numbers and no positions; the numbers are filled in for whoever looks. A deck **made with the old editor**, drawn by hand before Ziffr removed that editor, is kept as stored: it shows only the words typed on it, as far as the reader may see the Metrics of each slide, and offers to make the slides again as a new deck.
_Avoid_: Presentation, slideshow, report

**Own PowerPoint**:
The `.pptx` file a person uploads for Ziffr to fill, with its Fill Spots. It is theirs alone: nobody else lists, reads, fills or deletes it, an Owner included, and it goes when their membership of the Workspace ends. An Owner, Admin or Member may keep a few where their plan has it; a Guest and an Access Key have none. It is not a Deck: Ziffr neither makes nor draws it.
_Avoid_: Template, master, Deck

**Fill Spot**:
One place in an Own PowerPoint mapped to a Metric and a Period Rule.
_Avoid_: Placeholder, tag, binding, link

**Period Rule**:
Which figure a Fill Spot takes, relative to the chosen Period.
_Avoid_: Formula, offset

**Filled Copy**:
The file made from an Own PowerPoint when it is downloaded, with the person's figures in it.
_Avoid_: Export, report, Snapshot

**Slide**:
One 16:9 page of a deck. In a deck Ziffr makes, each slide has a Slide Type, and the slides stand in the order of the deck description's list. Its headline is a person's own or Ziffr's, which proposes up to three from the slide's numbers, best first: they say what the numbers say, in a Takeaway's wording and Number Style, and never a cause or a recommendation; where there is nothing to say, a plain title names the Metrics.
_Avoid_: Page, frame, board

**Slide Type**:
What a slide of a deck Ziffr makes shows, such as the cover, a chart, a gap table, questions, or **About these slides**, which Ziffr writes and which is always the last slide. It fixes how many Metrics the slide reads and what a person may set; the slide reads only the Metrics it lists. On a chart or summary slide a person may choose how the chart is drawn (automatic, columns or a line), over how many periods and whether the target shows; left automatic, Ziffr picks columns for amounts that add up over periods and a line for levels, rates, percentages and long histories.
_Avoid_: Slide Layout, slide template, slide kind

**Deck Design**:
Where things stand on every slide of a deck Ziffr makes: **band** (a headline band), **column** (a side column at the left), **column-right** (that column at the right), **takeaway-bar** (a progress strip of the sections at the top, and a bar at the bottom for the so-what), **editorial** (a large headline between rules, with the slide's section named at the top right), **open** (no panel, the so-what in columns under the content, round badges), **compact** (small headlines and narrow margins, the sections as tabs across the top, the so-what under the content above a rule; its slides also write out more of the same figures, never through a View Link) or **big-number** (one figure large in the left third: the slide's main figure, or how many of the Metrics it shows are on target; a slide with neither and no so-what uses the width, and the cover writes the period large). It names no colour and no font; the Theme says those, with the logo and the footer's words, and a Font Set may say other fonts. A deck's **emphasis** says how loud the design's coloured area is (in editorial the rule across the top, in open the rule above the foot, in big-number the rule above the figure, in compact the rule above the foot): **strong** (the Theme's cover colour) or **quiet** (a pale ground).
_Avoid_: Layout, master, slide template, deck theme

**Slide Element**:
A part of a drawn slide of the old editor that named what it showed: words, a box, a figure, a column chart, a gap table, a metric table, definitions, a numbered list, a logo place or cover art. Ziffr no longer draws it; it is still read in stored decks, Deck Templates and Starter Kits, for its words and the Metrics it names.
_Avoid_: Block, component, shape (for this)

**Snapshot Part**:
One part of a dashboard's shown Snapshot on a deck's slide: one Widget as the Snapshot kept it, or the **opening part**. The deck stores only which Snapshot and which part; each person sees it only if the Snapshot itself would show it to them, so a deck's Share opens nothing through it, and View Links leave it out. On a deck Ziffr makes, a part is a slide of its own, of the Slide Type for a Snapshot, and **keeps numbers**: it draws that Snapshot's, lists no Metric, and a person who may not see it does not get the slide; the opening part is not carried. On a deck made with the old editor Ziffr no longer draws parts and adds none; the words of a slide that holds one are listed only to the deck's owner and Editors.
_Avoid_: Embed, frozen widget, imported slide

**Theme**:
A named look for everything that shows numbers (on screen it is called **App Content**, next to the App Look of Ziffr's own screens): colours for text, surfaces, data, good, bad and the target band, the fonts for headlines, text and figures (its default, in whose place a Font Set may be picked), how cards are drawn, and what every slide shows (logo, footer, slide number, background image, type sizes). The team has one default theme; a dashboard or deck may use another, and a deck may set its own footer. A slide may hide the logo, footer and number. Ziffr's own screens are drawn by the person's Appearance, not by a Theme. Owners and Admins change Themes. The team default Theme also dresses what Ziffr sends and shows outside the app: emails, the form link, View Link pages and the side bar of Slack messages show its logo (or the Workspace's name), accent, footer and fonts, with every colour checked for contrast. A Theme can be written as a file and read back from one; a Theme in a Starter Kit may use the Starter Kit's logo. Every Theme has a **dark variant**, the colours it wears when the viewer's Appearance is dark: a Standard Theme carries a designed one and a Theme file may too, any other Theme gets one worked out from its own colours and checked for contrast (WCAG AA), falling back to Ziffr Dark's colours if that fails; a Theme that is dark already has none. Its setting **In a dark Appearance** is "Follows the viewer's Appearance" (the default) or "Always as designed", for brand decks and anything that must look the same for everyone. Fonts, corners and cards are the same in both. Owners and Admins edit it in a side panel (at the bottom on a phone) over real Widgets and a sample slide, the same panel as the App Look editor: the preview changes as they edit, a calm line names a colour that makes text hard to read and offers Undo and **Fix it for me**, colours can be kept in step, and a colour set by hand stays put. The contrast help only advises, a Theme still saves as written.
_Avoid_: Master, skin, style, brand kit, palette

**Design Token**:
One named value of how Ziffr itself looks (a colour, a font, a size, a corner radius, a shadow, a motion time), kept in one file from which the styles of the app, the look of emails, the Standard Themes Ziffr Light and Ziffr Dark and the brand guide's swatches are generated. It has nothing to do with a Token.
_Avoid_: Token (alone), style variable, theme variable

**Font Set**:
A named choice of fonts for headlines, text and figures, picked apart from the colours of a Theme, in a field labelled **Fonts**. Ziffr ships a fixed list: IBM Plex, Libre Franklin, Inter, Editorial, Office, Classic, Survey and Front page. A dashboard or a deck may have one of its own (whoever may change its Theme picks it) and the team a default one (Owners and Admins). The fonts drawn are the first of: the dashboard's or deck's own, the team default, the Theme's. The team default is picked on the Themes screen and also dresses emails and the form link, in headlines and text. A dashboard or a deck is drawn in them on screen, when presented and in print; a deck's downloads follow too, except that a made deck's PowerPoint or Keynote file uses Arial and Georgia, so there a Font Set changes only serif or sans. A View Link shows the fonts picked now (a frozen one those of its making); neither pick is sent along, nor to whoever may only view a deck. A deck's Versions keep its own pick, as a dashboard's do. A Snapshot keeps the name of the dashboard's own pick, as it keeps the Theme; without one it follows the team default of the day it is read. A saved Dashboard or Deck Template and a Workspace Export keep the pick; a Starter Kit does not.
_Avoid_: Font pairing, typography, typeface, font theme

**Personal Data Download**:
One JSON file with what the Installation keeps about one person, across every Workspace, that only that person gets, signed in as themself; screens call it **Download my data**. It holds Workspace content only as far as they may see it on that day, and nothing about other people. Not a Workspace Export, which is a whole Workspace and only its Owner's.
_Avoid_: GDPR export, account export, data dump, takeout

**Standard Theme**:
One of the Themes Ziffr delivers (Ziffr Light, Ziffr Dark, Quiet, Oslo, Print), each with a designed dark variant unless it is dark already (Ziffr Dark). It is part of Ziffr, not of a Workspace: an Owner or Admin looks at it on the Themes page and adds it, or picks it in the Theme picker of a dashboard or deck, which adds it once, and either way there is then a Theme of the Workspace's own that can be changed like any other. Ziffr changing a Standard Theme later never changes a Theme already added.
_Avoid_: Preset, built-in theme, template theme

**Snapshot**:
What something showed, fixed so it never changes when observations do. A dashboard's Snapshot keeps the dashboard as it stood for one week, month, quarter, half-year or year (quarters, half-years and years of the Fiscal Year, such as "Q1 FY 2026/27", "H2 2026" or "2026"): its layout, its Theme, the name of its own Font Set, and the values of every Metric period complete by the period's last day. Its numbers never change, and a value corrected since is shown with a note of what it is now; its words (the introduction, each Finding's headline and sentences) are written after it is taken, and every change is a Version. It is a draft for the dashboard's owner and Editors until one of them shows it; then whoever may open the dashboard may open it, and sees in it only the Metrics they may see now. A Metric deleted since stays in it, marked as deleted, for the Members and Guests who saw it when it was deleted, and never in a View Link to it. Its owner may have the dashboard take one of every week, month, quarter, half-year or year by itself, once all its values are in (the rule of the Closing Snapshot) or a set number of days after it ends, also where that is longer than the period itself. It takes the newest period that is ready and the latest one whose days have passed, and fills in none further back. It is the period's Closing Snapshot or, before the period is closed, an Interim Snapshot. A Workflow's Send Snapshot step takes and shows the Closing one. A deck's Snapshot is the values its widgets show at the moment it is exported, stamped with that date. It also keeps each shown period's Value Notes as they were, for those who see the Metric there.
_Avoid_: Copy, freeze, archived copy, export data

**Closing Snapshot**:
A dashboard's one Snapshot of a period that is closed, labelled "October 2026, closed 6 Nov 2026". Ziffr takes it, or a person does: once all values are in for the period (each Metric with a Workflow is Locked for each of its periods inside it, for a year of a monthly Metric all twelve months; each without one has a value that counts for each; a Derived Metric or Total once all it is calculated from is in; an Archived Metric never holds it up), once its closing day has passed (the dashboard's number of days after the period ends, 5 unless changed), or at once with "Close period now". It keeps what was missing on that day: the values and who was asked for them, the Tasks not done and the open Questions. A value that arrives later is noted below it and changes nothing. A Snapshot taken before this distinction existed counts as one.
_Avoid_: Final Snapshot, official Snapshot

**Interim Snapshot**:
A dashboard's Snapshot taken by hand after a period ends and before it is closed, labelled "Interim, as of 2 Nov 2026". There is one at most; taking it again replaces it. No Workflow sends it and it never stands in the way of the Closing Snapshot, which removes it unless it was shown to others; then it stays listed below the Closing one.
_Avoid_: Preliminary Snapshot, draft (a draft is any Snapshot not shown yet)

### Sharing

**Workspace**:
One team's own space in Ziffr, with its people, metrics, dashboards, decks, themes and connections. A person can belong to several and switches between them; nothing is shared across workspaces, except what an Owner of another Workspace of the same Organisation has offered it as an Offer (an Offered Metric, read-only and never a copy). The word "account" means a person's sign-in and details, never a Workspace.
_Avoid_: Tenant, account, company

**Organisation**:
What owns Workspaces: every Workspace belongs to exactly one Organisation at a time, and only a **Workspace Transfer** changes which. One person with one Workspace is the normal case; nothing marks it as "personal". On a hosted Installation an Organisation is made on the spot with the first Workspace of someone who has none, and goes with its last one. It is a roster and a rule-setter, never a reader: it holds no Metric, value, note, comment, dashboard or Thread, and no content is shared across its Workspaces except an Offered Metric, which one Workspace offers another by an Offer and which stays in its source. It has its Organisation Admins. A self-hosted Installation has one implicit Organisation for everything, and its operator (an Installation Admin) is that Organisation's Admin. An Organisation Admin renames it (a new one is called "<person>'s Organisation", and while nobody has renamed it, it becomes "Your Organisation" when that person is no longer its Admin or is erased); the implicit one is renamed on a self-hosted Installation only. Which Admin renamed it last is shown to its Organisation Admins only. Not a Microsoft Teams organisation (a tenant of that system), and not a company or a customer: the word names the grouping of Workspaces in Ziffr, nothing about who the people are.
_Avoid_: Company, tenant, account, team, customer, group

**Partner Code**:
The code in a sign-up link that credits a partner for a new Organisation (`?partner=CODE`, 4 to 40 letters, digits and hyphens). Hosted Ziffr only. It is shown to the person at sign-up, noted once on a new Organisation (under a week old, with one Workspace) as its Workspace is made, never changed, and read on that Organisation only by Ziffr Cloud. It gives the partner no role and no access to the Organisation.
_Avoid_: Referral code, affiliate link

**Organisation Admin**:
A person who administers an Organisation, above its Workspaces and not in them: being one makes nobody an Owner, Admin or Member of a Workspace and shows no Metric, value, note, comment, dashboard or Thread in any of them. There can be several; on a hosted Installation the first is whoever made the Organisation (the first Owner of its first Workspace), and the last one cannot leave. A Workspace Owner is not thereby an Organisation Admin. An Organisation Admin may appoint another (the person must already hold a role other than Guest in one of its Workspaces) and step down (not the last one). It is not the Billing Owner, which is still recorded per Workspace until billing moves to the Organisation, where the Organisation Admin is Billing Owner by default and may name another person by that person's consent.
_Avoid_: Owner, Org Owner, super admin

**Organisation Block**:
An Organisation Admin's block of one person for one Organisation (spec 0114): the person cannot use that Organisation's Workspaces, and nothing acts as them there (Access Keys, Personal Webhooks, replies, links), until it is lifted. Their sign-in, their other Organisations and their history are untouched, what they made and own stays in place and shows as blocked, nothing is sent to them from there, and they are not counted in the People Allowance or Guest Allowance. Unblocking brings it all back. The block outlasts the account: it applies to a later account that proves the same address. Nobody blocks themself or an Organisation Admin, and a Workspace keeps one Owner who is not blocked. Not a Blocked User, which an Installation Admin sets for a whole account.
_Avoid_: Ban, suspend, deactivate, disable

**Organisation Request**:
What an Organisation Admin files for a Workspace's Owners and Admins to answer (spec 0114): to add people (e-mail addresses, one Workspace, a role) or to remove a person. It changes nothing until one of them approves; the approver's own invitation or removal then runs under every ordinary rule. The Admin sees only waiting, approved or declined and the Workspace names, never content. An add never runs without an Owner: only the Owners' approval of each request, or their own per-Workspace switch (off by default, Member and Guest only), lets it. A removal the Admin files with "remove now" runs at once, logged and told to the Owners, with what the person owned handed to the Owners. Not an Approval, which is something else.
_Avoid_: Ticket, order

**Removal Request**:
The kind of Organisation Request that asks the Owners of each Workspace where a person has a role to remove them (spec 0114). Each Owner answers with the existing removal and its hand-over, or not now; unless the Admin set "remove now", which runs it at once, logged and told to the Owners.
_Avoid_: Offboarding order

**Organisation Log**:
The record of what Organisation Admins did (people added, blocked, unblocked, removal requests, Plan and Billing Owner changes, and looks at the structure of where a Metric is used): who, what and when, never content. Only Organisation Admins see it. Not the Audit Log, which is a Workspace's.
_Avoid_: Audit trail

**Offer**:
The act, by the Metric Owner (or an Owner of the source Workspace, or an Admin for a Metric they own), of letting one other Workspace of the same Organisation use a Metric. It names one Metric and one target, can be withdrawn at any time, and is in the Audit Log of both Workspaces. Not Quick add's "offer" of a Metric to make when a name matches none (`metric-offer.ts`, `fill-in-offer.ts`): that is an offer in the everyday sense and is not a Workspace letting another use its Metric. An Offer's switch for **Beyond members** is off by default: the Offered Metric then reaches only the target's non-Guest members, never View Links, Deck shares, Guests, Access Keys or Personal Webhooks.
_Avoid_: Publish, link, copy, import, sync

**Offered Metric**:
A Metric as it appears in the Workspace it was offered to: its name, unit, values and history, its Metric Owner's name and the source Workspace's name, read-only and never a copy. It has a read-only page of its own in the target (`/metrics/offered/<id>`, marked "Offered by <Workspace>", for members only) but no Workflow, Submitters or Findings there, and the source's Threads stay in the source. Counts once, in the source. It can be drawn in widgets, in Decks and in analyses (also when an analysis is pinned as a widget), read live each time. It can be an input of a Derived Metric of the target only where the Offer has "Allow use in calculated Metrics" on (spec 0104); it is not a Correction, a Total or a Workflow input, and nowhere else. The target's members can write Value Notes and Threads of their own on it (stored in the target, never sent to the source or to anyone outside the target's members, and hidden while the Offer is withdrawn).
_Avoid_: Shared Metric, linked Metric, imported Metric, copied Metric

**Allow use in calculated Metrics**:
An Offer's switch, off by default, set by whoever may make the Offer: it lets the target keep numbers of the Offered Metric inside a Derived Metric of its own (spec 0104). A calculation over one number is an exact copy, and what the target kept stays with it when the Offer ends or the switch goes off. Not Beyond members (who may see the numbers) and not a right to offer on: an Offered Metric, and a Derived Metric that uses one, is never offered on.
_Avoid_: Allow copying, sync

**Source withdrawn**:
The mark on a Derived Metric that uses an Offered Metric, once its Offer has ended or its switch has gone off: it keeps every value it has, takes no new ones, and its Metric Owner is told. It is resumed by its Metric Owner once the number is offered again. The source sees only how many values are kept, never whose.
_Avoid_: Disconnected, broken link

**Accepts Offers**:
A setting of a Workspace, switched on by an Owner of it and **off by default** everywhere, self-hosted included. A Workspace that does not accept Offers cannot be offered anything; turning it off ends every Offer to it.
_Avoid_: Open Workspace, allow sharing

**Trial Workspace**:
A Workspace on hosted Ziffr that a person or a team makes to try Ziffr for a set number of days; only an Installation with Ziffr Cloud offers them. Its Owner may invite colleagues within the Trial Limits, and every Connection reaches those who accepted, but Contacts stay simulated. While it runs it has Release Lists with few Recipients (a Trial Limit); once it has ended they send nothing. At its end it is subscribed to (a Plan, everything kept) or closed, its Owner takes a Workspace Export, and it is deleted after a set number of days; an Installation may instead keep it as an ordinary Workspace under the limits of an Organisation without a paid plan. In an Organisation that Ziffr Cloud says has a paid plan, no Workspace is a Trial Workspace: the trials it holds become ordinary Workspaces, all kept, and a new one is ordinary. It starts without any Metric or dashboard; its Owner makes a Metric, installs a Starter Kit or tries the example (the Test Metric): nothing made up, so its first value is the Owner's own. One trial may hold three Trial Workspaces: its Owner makes two more with **New workspace**, all three end at the same moment, each has its own Trial Limits, and deleting one frees its place without moving the end or giving back what it had already sent that day.
Screens may call its time the **Free trial**.
_Avoid_: Sandbox, test workspace

**Trial Limit**:
One of the numbers that bound every Trial Workspace: people, invitation emails a day, Metrics, messages a day, keys, Feeds, assistants, Webhooks, View Links, Recipients of Release Lists, and the days a trial lasts and its data stays. Ziffr Cloud or an Installation Admin of hosted Ziffr sets them, each within a range, and a change applies to running trials at once. Lowering one never deletes or stops what a trial has: only what is new waits. Not a Workspace Limit, which counts Metrics of an ordinary Workspace, nor a Sending Limit, which is the same for every Workspace.
_Avoid_: Plan limit, quota, entitlement

**Nordwind Workspace**:
A private Workspace made for every person (a Guest, a Rating-only visitor and the demo excepted) at their first sign-in, to try Ziffr on made-up numbers (spec 0063), on any plan and on a self-hosted Installation too. They are its Owner and its only real person; they can open it, **Start over** and delete it under Your profile, and a deleted one is not made again by itself, only by **Make a Nordwind Workspace**; the others are Made-up People. Nothing leaves it: no email, chat message, Access Key, Token or Webhook reaches anything outside Ziffr, and no chat app is connected to it (spec 0129); every message to the person arrives in its **Inbox**. They may make View Links and Calendar Links, nobody can be invited or added as a Contact, and no Starter Kit is published from it. It is named **Nordwind Demo** when it is made (its Owner may rename it); in the Workspace switcher it is listed last, with no Organisation name above it, and the shared demo is not listed there. Which Workspace is one is set when it is made and never changes. It has no Workspace Limit, no usage digest and is never deleted as unused. It never counts for the trial rule: holding one takes away nobody's Trial Workspace. Not the demo (shared, and visitors look around it), not a Trial Workspace (on hosted Ziffr, to try Ziffr with real numbers and real colleagues).
_Avoid_: Practice Workspace, Sandbox, test workspace, playground, demo copy

**Made-up Person**:
A person of a Nordwind Workspace who does not exist: a member with a name, a Workspace Role and whatever is shared with them or asked of them, no way to sign in and an address ending in `.invalid`, which can never be routed. They belong to that Workspace alone. In a Nordwind Workspace they respond: asked a Question or given a Task by the person, they answer after a moment with a ready-made reply, and a **Show me** button makes one give the person a Task, Question, value to approve or notice, or fires an Alert; nowhere else do they act. Not a Contact (a real person without an account) and not one of the demo's people, though a Nordwind Workspace's first ones are named after them.
_Avoid_: Fake user, test user, dummy, bot

**Stage**:
A label on a Workspace that says what it is for in its Organisation's chain of set-up: **Build**, **Test** or **Live**, or none. It changes no rights and no numbers.
_Avoid_: Environment, tier, instance

**Promotion**:
Moving what changed in the set-up of one Workspace (Metric Descriptions, Workflows, dashboards, decks, templates, Themes) into another Workspace of the same Organisation, after a preview. It never moves values, people, secrets or anything that sends. Not a **Move**, which goes between Installations. Each one is recorded in both Workspaces, and the Owner of the Workspace it went into may undo any of the last 20; values stay.
_Avoid_: Deployment, release, sync, transport, publish

**Pair** (promotion):
Two parts, one in each of two Workspaces, that a person has confirmed are the same one (they then share a **Lineage id**). A preview proposes pairs by kind and name; nothing is paired on the name alone, and a pair can be undone.
_Avoid_: Mapping, link, match

**Hold what goes out**:
A Workspace setting that keeps everything the Workspace would send out from being sent, so that it can be tried without reaching anyone.
_Avoid_: Sandbox mode, mute, test mode

**Lineage id**:
An id a movable part keeps in every Workspace it is promoted to, so that a renamed part is updated and not made twice. Never shown, never read from a file, never crosses Organisations (ADR 0026).
_Avoid_: External id, sync id, global id

**Workspace Export**:
The file a Workspace's Owner downloads that holds the Workspace as the Owner may see it (its Metrics and their values, dashboards, decks, Workflows, Themes, Groups, Shares and people as invitations, but no secret, key or Connection link), so that another Installation can import it as a new Workspace (a Workspace made by an import is marked importing, and invisible to its Owner, until it is complete: a failed import deletes it with its key). It is made while it downloads and is never stored. What its format cannot carry is left out and said, never cut short. The people in it become invitations on hold, sent only when the new Owner presses Invite everyone. Its header says how the file is protected (`protection`): `none` today, so anyone who holds the file can read it, and the download page says to keep it private and delete it after the import. The importing side chooses too: after the check the page lists everything the file holds by name and the person ticks what comes in, by its place among the records of its kind; a choice only narrows the file, and whatever cannot stand without something left out (a dashboard, deck or Workflow showing it, a Total adding it up, a formula using it) is left out and named with the reason. It is the file of a **Move**, never a backup. Not an Archived Metric, nor a Starter Kit, which holds no values.
_Avoid_: Backup, dump, archive

**Organisation Export**:
The files an Organisation's move needs: one small manifest and one Workspace Export for each Workspace, with the Organisation's name, its Organisation Admins as invitations, the rules it set and the Offers between its Workspaces (spec 0111). Only an Organisation Admin who is also an Owner of every Workspace in it may download it; where nobody is both, it is refused and names the Workspaces that lack such an Owner. It holds only what that person may see, so it can be **partial**, and says so in its header and its report. The Offered Metrics' numbers are never in it: an Offered Metric is read live and is made again as an Offer. Never a Plan, Billing or a Workspace's Allowance. Not stored by Ziffr, not encrypted by default, and not a backup.
_Avoid_: Organisation backup, company export, tenant export, account export

**Move**:
Copying a Workspace, an Organisation or a person's own settings from one Installation to another by a file, so that a team can change where it uses Ziffr (from a self-hosted Installation to hosted Ziffr, back again, or between two hosted ones). A Move is a copy: the source stays as it was and keeps working until its Owner deletes it with a Workspace Deletion Request, and the import makes new Workspaces with new ids and new Workspace Keys, so nothing sealed crosses. The import checks the file and reports what it will make and what it cannot carry before it writes anything, and no Prompt, reminder, Alert or Webhook leaves the new Workspace until its Owner opens it. Into hosted Ziffr only an operator of Ziffr Cloud may import, and only for a paid Workspace or Organisation (spec 0111 question 3). The source stays live during a Move; there is no read-only freeze. Not a **Workspace Transfer**, which changes which Organisation a Workspace belongs to on one Installation, and not a backup or a restore.
_Avoid_: Backup, restore, migration, sync, transfer, switch

**Workspace Transfer**:
A Workspace passing from one Organisation to another on the same Installation (spec 0114): its Owner, signed in, offers it by the e-mail address of an Organisation Admin, and that person, and nobody else, accepts or declines within 30 days; the Owner may withdraw. Nothing inside the Workspace changes, and neither do its Plan and billing; from then on the new Organisation's blocks, removals and Allowances apply. The Admin sees only its name, its people with their roles and counts, gains no role, and the offer never tells the sender whether an address is an Admin's. Not a **Move** (a copy to another Installation) and not an **Offer** (of a Metric). Demo, Nordwind and Showcase Workspaces cannot be transferred.
_Avoid_: Move, migration, hand-over

**Person Move**:
The small file of what one person has that belongs to no Workspace: their Delivery Preferences, Alerts, the names of their Personal Webhooks, their Starter Kit Drafts and which Workspaces and Roles they hold in a Move. Only that person downloads it, for themselves, and only the same person reads it back, after signing in on the other Installation. It has no sign-in method, secret or address of a Personal Webhook. Not a Personal Data Download, which is for the person to keep, and not a Workspace Export.
_Avoid_: Account move, account export, profile export

**Workspace Deletion Request**:
The request, made by an Owner of the Workspace (typing its name) or by an Installation Admin, to delete the Workspace. It waits seven days, which the request never shortens; an Owner who will not wait may instead choose **Delete now** (typing the name; before a request or while one waits, an Installation Admin's too). In Workspace settings both answers sit in one dialog, **Delete this Workspace?**, with Cancel, **Delete on** the day and **Delete now**, which deletes at once with the same refusals and emails the other Owners that it is gone. An Admin, an Access Key and an Installation Admin cannot. While a request waits, every Owner is emailed at once and the day before, with how to take the Workspace Export and a way to cancel, and any Owner may cancel (an Admin sees the day, not the button). On the day the job decides again (still requested, not the demo or a Nordwind Workspace, no Plan paid through Ziffr Cloud, and, unless an Installation Admin asked, not the last Workspace of an Organisation with a running paid plan, which a person cannot delete until the plan has ended or Ziffr Cloud has said it is going to end) and then destroys the Workspace Key first and deletes the Workspace and its memberships; every member's own account stays, and they can delete it in their profile. The Installation's audit keeps its id, never its name. The operator receives no export.
_Avoid_: Close account, remove company

**Values Download**:
The CSV file of the values of the Metrics a person ticked in the Metrics list (or of one Metric, from its History tab): one row per value, written in the Workspace's Number Style as the Workspace's own download is. Any signed-in person gets it for the Metrics they may see, a Guest for what is shared with them; a Metric they may not see is left out as if it did not exist, at most 50 Metrics and 250,000 rows go in one file, and each download is written in the Audit Log in counts. Never for an Access Key, a View Link or the demo. Not a Workspace Export (the Owner's file for another Ziffr to read), and not the Workspace's download of every Metric for Owners and Admins (spec 0056).
_Avoid_: Bulk export, data dump

**Scheduled Export**:
A Workspace's standing instruction, set by an Owner or Admin, to write chosen Metrics and their values to files on a schedule, push them to the team's own storage, offer them to a program through the API and tell a Webhook when a run is ready or failed. It holds only what every Member may see. Not a Feed (values coming in), a Values Download (by hand) or a Workspace Export.
_Avoid_: Sync, pipeline, BI feed, outbound feed

**Export Run**:
One execution of a Scheduled Export: a numbered, complete and unchanging set of files with a manifest, kept a limited time (48 hours unless the Installation says otherwise). Not a Delivery.
_Avoid_: Job, dump, batch

**Metric Record**:
The ZIP file of everything Ziffr keeps about some Metrics, which their Metric Owner downloads before deleting them in the app: for each its Metric Description and settings, values with their history, Breakdowns, Target Series, Projections, and the Questions, Tasks and replies about it, as CSV files. Only the Metric Owner gets it, holding only what they may see. Deleting unlocks once the record of exactly the Metrics to be deleted, as they are then, was downloaded within the last 24 hours; the download is written in the Audit Log. A program deleting a Metric through the API with its Access Key is not asked for it. An assistant deletes no Metric: its Metric Owner does that in the app. Not a Values Download (values only, for anyone who sees the Metrics), not a Period Record, and Ziffr never reads it back in.
_Avoid_: Backup, dump, archive, full export

**First Steps**:
The guided start of a new Workspace (specs 0067, 0093, 0151): after a plan screen, four chapters (About you, your Workspace, your first Metric, your first Dashboard), ending with the Owner's first Dashboard and a last screen that says where new Metrics and Dashboards are made and, in a Trial Workspace, what follows the trial. It belongs to the Owners of the Workspace it made, at first the one who answered it. Someone who joins a Workspace, by Invitation or otherwise, gets a shorter start of their own, About them and what they may do there. Not the section "First steps" of a Starter Kit Guide.
_Avoid_: Wizard, onboarding, tour

**Setup Reminder**:
A friendly nudge to finish the Setup Guide: a line on Home and a small card, from day 2 after signing up, at most three times in all, never in a visit that asks for feedback; and two emails after 2 and 7 days. Each person has one record of it, in no Workspace. "Don't remind me" or the link in an email stops all of it; finishing the steps stops the emails. Never for a Guest, a Contact, a made-up person or the demo, and only for people who signed up after it was switched on.
_Avoid_: nag, drip campaign, onboarding email

**Setup Guide**:
One list of steps for every role (not a Guest or the demo): About you, Ways in and out and Connect a chat app (Slack, Teams, WhatsApp, Telegram), and for the Owner of a new Workspace first the First Steps' numbers. Opened by itself at no one's first sign-in, but reachable from Help, the Next step card or the Setup line at the top of each page. Each step ticks from what the person has set, never from a flag a click sets, and each can be skipped (the First Steps' step cannot). Hiding it is the person's own. What a person answers in it stays in the Workspace and is sent nowhere.
_Avoid_: Wizard, onboarding, tour, checklist

**Business Function**:
The part of a business a person works in, picked by that person from a fixed list (sales, marketing, finance, operations, customer support, people and HR, product and engineering, management, something else). Set per Workspace, optional, and seen only by the person and the Workspace's Owners and Admins. Ziffr uses it to suggest Starter Kits and who is asked for what.
_Avoid_: Department, team (that is a Group), role (that is a Workspace Role), job title

**Screen Link**:
A Delivery a person asks Ziffr to email to themselves from their phone: the address of a screen that is made for building, such as a Workflow, to open on a larger screen. It holds fixed words and that address, goes only to the person's own email address and counts in the same limit as Test Messages.
_Avoid_: Magic link, share link, handoff

**Test Message**:
A Delivery a person sends to themselves through one Connection (email, Slack or Telegram) to see that it reaches them. It asks for nothing, cannot be answered (except as a **Channel Test**, which asks for a reply), and never goes to anyone else.
_Avoid_: Ping, test notification

**Channel Test**:
A Test Message that asks the person to reply, sent from the row of a channel on Connections or Your channels. When the person's own reply arrives on that channel, the row shows a check mark: Ziffr reaches the person there and hears back. The reply is used only for the test and is never taken as a number. It ends after 24 hours.
_Avoid_: Ping, verification message, confirmation message

**Test Metric**:
The Metric of a Trial Workspace's example, made only when its Owner chooses to try the example: Cups of coffee, asked of the Owner daily, answered by hand and without history, so the first value it holds is the Owner's own. With it come the Workflow Ask me each day and the dashboard Your coffee, which its owner may remove while saying what happens to recorded values.
_Avoid_: Demo metric, sample metric

**Installation**:
One running Ziffr: its app, its database and its keys, reached at one address. It can hold many workspaces, and whoever runs it decides its settings, such as whether it offers the demo. Only hosted Ziffr offers Trial Workspaces.
_Avoid_: Instance, deployment, server, tenant

**Minimum Version**:
The oldest Ziffr release whose app still works with an **Installation**'s database, recorded in the database. A release that removes something raises it before the removal. An older release started on a newer database changes nothing and runs when the Minimum Version allows it; otherwise it refuses.
_Avoid_: Compatibility floor, schema version

**Installation Admin**:
A person who runs an Installation as a whole: they open its Installation Settings and add or remove other Installation Admins, never the last one. It is not a Workspace Role: an Owner of every Workspace is not one, and being one shows nothing a Workspace holds (no Metric name, value, note, comment, dashboard or Contact) and gives no way to sign in as someone else. They do see its Users and, of each Workspace, its name, Owners, kind, limit and counts. The first one claims the Installation with a one-time setup code that Ziffr writes to its server log while it has none; the server's settings can also name them by address.
_Avoid_: Superadmin, root, system administrator

**Console Sign-in**:
Ziffr vouching for a signed-in person to a management console that runs on the same server, so they need no second sign-in: a signed-in Owner or Admin of a Workspace gets a one-time code, which the console trades for their address. Off unless the server's settings name the console. What the person may do there is the console's to decide.
_Avoid_: single sign-on, SSO, impersonation

**Server Section**:
The pages inside Ziffr about the machine a managed Installation runs on: what runs on it, its logs and backups, when it is updated, who has access, and the logins of the systems its automations read. Only where the Installation has a management console on the same machine. The console decides what each person may see and do, and records it.
_Avoid_: admin panel, control panel, hosting page

**Installation Settings**:
What an Installation talks to, such as its mail server, set by an Installation Admin on a page of its own instead of in the server's environment. A value set in the environment wins and is shown as set on the server; secret values are sealed and never shown again. The same menu item opens the Installation's panel, whose other pages are Users, Workspaces and Health. Settings of a Workspace are not Installation Settings.
_Avoid_: Admin settings, system settings, global config

**Update Notice**:
What tells the people of a self-hosted Installation that a newer release of Ziffr is out: an **Update available** entry at the bottom of the menu that stays until the Installation is updated. An Installation Admin reads the command that updates it; everyone else is asked to ask their administrator. Ziffr asks GitHub for the newest release at most once a day. GitHub sees this server's IP address, as with any request; no Ziffr address, version or data is sent. Hosted Ziffr shows none, and the Installation Setting **Check for updates** switches it off.
_Avoid_: Update popup, upgrade banner, update alert, auto-update

**Admin Address**:
An address of its own that whoever runs the server may give the Installation's panel (`ZIFFR_ADMIN_URL`), such as `https://admin.example.com`, so the network can restrict who reaches it. Where one is set, the panel answers only there, and that address serves only signing in and the panel. A server setting, never on a page. It adds to the check of the Installation Admin and never replaces it.
_Avoid_: Admin domain, admin subdomain, back office

**Sign-in Code**:
The 6-digit number Ziffr makes for a sign-in email, next to its link, typed on the page where the email was asked for. It works once and for an hour; using the code or the link ends both.
_Avoid_: OTP, PIN, one-time password (in words people read)

**User**:
Someone who signed up at an Installation, as its Installation Admins see them: name, email address, when they signed up and last signed in, whether they are blocked, and how many Workspaces they belong to. Not a Contact (who never signs in), not a Made-up Person, and not a Workspace Role, which says what a person may do in one Workspace.
_Avoid_: Customer, subscriber, login

**Blocked User**:
A User an Installation Admin has blocked: they cannot sign in, every session of theirs ended, nothing acts as them (replies, form links) and nothing is sent to them, until they are unblocked. What they made or hold is revoked for good, in all their Workspaces: View Links, Access Keys and connected assistants, Feed Keys and the keys of Feeds they made, Webhooks they made (switched off), their Personal Webhooks, Calendar Links and open links in messages. Unblocking does not bring these back. Workspaces, Metrics, Shares and Feeds themselves carry on. Nobody blocks themself or an Installation Admin. Not an Organisation Block, which one Organisation's Admin sets for that Organisation only.
_Avoid_: Banned, suspended, deactivated, disabled user

**Mail Block**:
An address Ziffr sends no more mail to, because mail to it bounced for good or was reported as spam (only where an Installation receives its mail provider's reports from Amazon SES). It holds for every Workspace and is kept as a one-way fingerprint, never as the address. Sign-in links and codes a person asks for still go. An Owner or Admin reads at most that mail to a person or Contact of their Workspace does not arrive, and only where a mail of that Workspace caused the block, never why or since when; to any other Workspace a send looks ordinary and nothing is handed over. Only an Installation Admin lifts it. Temporary bounces make none. Not a Blocked User, and not a person's own unsubscribe.
_Avoid_: Suppression, blacklist, blocklist, bounce list

**Closed Workspace**:
A Workspace an Installation Admin has closed: nobody can sign in to it, and nothing acts for it (its Access Keys, Feeds, View Links, form links, Webhooks and mail), until it is reopened. Everything in it is kept. Its members read "This Workspace is closed. Ask" and the contact the Installation Admin wrote. Not a Trial Workspace that ended or one closed because its Plan was cancelled: those are deleted after their days, a Closed Workspace is not deleted for being unused.
_Avoid_: Suspended Workspace, disabled Workspace, locked Workspace

**Installation Health**:
What an Installation Admin reads on the Health page to see whether the Installation does its own work: its release, the messages that wait or failed, and when each background job last recorded a run. Counts and times only, from what Ziffr records anyway.
_Avoid_: Monitoring, status page, diagnostics

**Sending Limit**:
One of the abuse safeguards of an Installation that an Installation Admin may move within a range, as an Installation Setting named `ZIFFR_LIMIT_*`: emails, chat messages, Alerts, values, calls, Webhooks, sign-in links, Contacts and Snapshots per day, hour or minute. None can be switched off; they are the same for every Workspace whatever its Plan, and Ziffr Cloud never sets them. Lowering one never deletes or stops what exists: only what is new waits. Not a Workspace Limit, which counts Metrics.
_Avoid_: Rate limit setting, quota

**Settable Limit**:
A value with a range that is set one level at a time, each level only going down from the level above: the Installation (its range, and for the two Alert limits the ceiling an Installation Admin sets as a Sending Limit), then the Workspace (set by its Owners and Admins), then a person for themselves where it concerns them. The value in effect is the lowest of the three. The Workspace sets how many Alerts and Alert messages a person gets, how long a View Link may live, the share of daily emails Alerts may use and when a Metric counts as unused; a person sets their own Alert messages a day, how far back the overdue list reaches and the window of their Calendar Link. Lowering one never deletes or stops what exists: only what is new waits. Not a Sending Limit, which only an Installation Admin moves, nor a Workspace Limit, which counts Metrics.
_Avoid_: Quota, preference, cap

**Workspace Limit**:
The most Metrics a Workspace may hold, Archived Metrics not counted, set for it by an Installation Admin or by Ziffr Cloud (with a Plan or a Feature Access value, where -1 means no limit), or else the Installation's default; without any there is no limit, as on most self-hosted Installations. A limit Ziffr Cloud grants replaces one it set on the Workspace before; one an Installation Admin sets can only lower it. A Workspace over it keeps everything working and keeps collecting values; only new Metrics wait, after 14 days with room for 10 % more; those 14 days come at most once in 90 days.
_Avoid_: Quota, cap (for the number of Workspaces or people say Workspace Allowance or People Allowance)

**Plan**:
What a Workspace on hosted Ziffr is booked for, named by how many Metrics it may hold: such as Team or Business, or larger on request, and the **Founder** Plan, which holds 3 Workspaces and has no analysis (spec 0116). There is no Free Plan: what an Organisation without a paid plan may hold is the Installation's own setting, not a Plan. Screens say **Free** for a Workspace on hosted Ziffr that has no Plan, is not a Trial Workspace and is held to the Installation's default Workspace Limit. Every Plan has any number of members and every feature, except those Feature Access names. In Ziffr itself a Plan is a Workspace Limit with a name; its price is known only to Ziffr Cloud.
_Avoid_: Size (the word screens used before; code, the Cloud API and the database still say `size`), tier, package, edition, subscription

**Billing Owner**:
The one Owner whose account pays for a Workspace's Feature Access. It is recorded, starts as the person who created the Workspace (for an older Workspace, its earliest Owner) and moves only by consent: the Billing Owner offers it to another Owner, who accepts. Transferring ownership or changing a role never moves it. When the Billing Owner is no longer an Owner, features that need Feature Access are off until an Owner takes billing over the same way. A bought plan is changed, cancelled and billed only by the Billing Owner of the Workspace that bought it. Not an organisation: a shared pool of several Workspaces is a later spec.
Per Organisation (spec 0114a, read by Feature Access and told to the other Organisation Admins by email when the Installation setting "Billing at the Organisation" is on; off by default): one person per Organisation, recorded apart from the Workspaces' Billing Owners. It is the first Organisation Admin until someone is named; the first Organisation Admin who buys a Plan while none is named and none is paid becomes the Billing Owner; after that it changes only by consent (the holder offers, the person offered accepts; an Organisation Admin cannot take it from a holder who is still there). When the holder no longer holds a role in the Organisation, is blocked or is erased, the first Organisation Admin holds it again, and unblocking gives nothing back. A Billing Owner who is not an Organisation Admin sees invoices and the payment method but does not change the Plan. Only the Organisation's Admins and the Billing Owner see who holds it. The Organisation's own Plan page (ticket #3035) shows its Plan, Allowances and Metric Pool use to Organisation Admins, and to the Billing Owner who is no Admin only the Plan's name and the way to billing and invoices; the Workspace's Plan and billing page then only reads and names the Billing Owner.
_Avoid_: Payer, billing contact

**Feature Access**:
What an account may use of a feature that is not in every Plan, kept as keys that are either on or off, or a number (such as the Recipients it may tell). Ziffr Cloud sets it for each Plan and, with a reason and an end date, for one account, and pushes it to every Installation; where an account has an override, the override replaces the Plan's value. It is checked for the account that owns the Workspace, so every Workspace of that account shares it. When access is missing or has lapsed, what already exists keeps working and only what adds reach or updates something waits. Not a Workspace Limit, which counts Metrics, nor a Trial Limit, nor a Role, which says what a person may do inside a Workspace.
_Avoid_: Entitlement, tier, permission ("licence" is the same word as License, spelled the other way, not a second term)

**Catalogue**:
Everything Ziffr sells or gives, as Catalogue Entries, with one version number that rises with every change. The free part is in the open code (the free defaults of Feature Access); the paid part is kept by Ziffr Cloud. Spelled with "ue", like the Calculation Catalogue, never "catalog" (that is the Metric Catalog).
_Avoid_: Price list, product list, plan list

**Catalogue Entry**:
One thing in the Catalogue: a code, a name, who it is for (a hosted Organisation, an Installation, or both), the Feature Access values it gives, optional Starter Kits, and who sells it. A Plan is a Catalogue Entry that also sets the Workspace Limit.
_Avoid_: Package, edition, bundle

**License**:
A signed file that tells one Installation which Catalogue Entries it has and until when. Spelled "license", US. It carries Feature Access values and an end date, never a price or a person. An operator License is one Ziffr gives its own hosted Installations: pushed Feature Access values from Ziffr Cloud count only while one is live. A License that ended still counts for 14 days. Installation Admins read it, and upload a new one, on the License page.
_Avoid_: Subscription, key, serial

**Installation ID**:
A random identifier an Installation makes once, so a License can name it. It names no person, company or address. It lives in the database, so a restore keeps it, and only Installation Admins are shown it. It is never sent to the Marketplace.
_Avoid_: Customer ID, license key, Device ID, tracking ID

**Count Number**:
The number the daily message to the Marketplace carries so servers can be counted: derived one-way from the Installation ID with a key only this server has, so it cannot be matched to a License.
_Avoid_: Installation ID (that one a License names), Device ID, tracking ID

**Workspace Allowance**:
The most Workspaces an Organisation (on a self-hosted Installation: the Installation) may hold. Not a Workspace Limit, which counts Metrics. Lowering it never removes a Workspace; only adding one waits. A hosted Installation may set one for Organisations without a paid plan.
_Avoid_: Workspace quota, Workspace cap

**People Allowance**:
The most people an Organisation (on a self-hosted Installation: the Installation) may hold, counting Owners, Admins and Members once each, however many Workspaces they are in; Guests (see Guest Allowance), invitations not yet accepted, and the demo, Nordwind and Trial Workspaces are not counted. Not a Trial Limit, which bounds a Trial Workspace. Lowering it never removes anyone; only adding one waits. A hosted Installation may set one for Organisations without a paid plan.
_Avoid_: Seats, users, licences

**Guest Allowance**:
The most Guests an Organisation (on a self-hosted Installation: the Installation) may hold, each counted once, however many Workspaces they are in. Someone who is also an Owner, Admin or Member in the Organisation counts in the People Allowance instead; Contacts, invitations not yet accepted, and the demo, Nordwind and Trial Workspaces are not counted. Lowering it never removes anyone; only adding one waits. A hosted Installation may set one for Organisations without a paid plan.
_Avoid_: Guest seats, viewer licences

**Metric Pool**:
The most Metrics all Workspaces of one Organisation may hold together, in place of a Workspace Limit for each. Archived Metrics, the demo, Nordwind Workspaces and Trial Workspaces are not counted. Over it, nothing is removed; only new Metrics wait.
_Avoid_: Metric Allowance, quota

**Anonymous standing**:
A fund's answer, in a company's own Workspace, to "where do we stand among peers?" with no peer named and no peer's number shown (spec 0097 Part B): the company sees its own value, how many companies as a range, a band (top, upper middle, lower middle or bottom quarter) and, from 7 companies a rounded middle and from 10 the middle half. What is shown is fixed at the first read and changes only when the fund publishes again. It needs at least 5 companies that switched on "May count in the fund's anonymous view" on their Offer, counted afresh at every read; below that it says "Not available". The fund's Owner publishes and withdraws it.
_Avoid_: benchmark, league table

**Peers**:
The Metrics of one Peer standing: the same figure of several units (every company's net revenue retention, every shop's margin), in one Unit and agreeing on which side is better. Three to 50. A Metric the person may not see is never one of them. Not a Group (a set of people).
_Avoid_: cohort, benchmark set

**Place**:
Where a peer's value stands among the Peers in one period, best first, by each Metric's own direction: "4th of 12". Equal values share a place and say so. Not a rank across other customers: only Peers the person may see.
_Avoid_: rank, percentile, league position

**Middle**:
The value in the middle of the Peers in one period: half are above, half below. Written "the middle" in every result.
_Avoid_: median, average

**Middle half**:
The stretch of values in which the middle half of the Peers lie, from the first to the third quarter mark. Given from 5 Peers; with fewer, only the lowest, the highest and the middle are.
_Avoid_: interquartile range, quartiles

**Peer standing**:
The paid Analysis "Where does each stand?" (spec 0097): it compares the same Metric of several units (the peers) in one period and says where each stands, the middle and the middle half. It is worked out on each read from what the person may see and stores nothing. Part of the full analysis (Business and the Trial): up to 3 peers, more with Feature Access (`peer_standing_peers`, up to 50); it is the read that is gated, so a saved widget with more peers shows "Needs more" when a grant ends. It can be kept as a **saved widget** (an analysis widget whose recipe is the peers and an optional day, never the result), worked out on the server for the signed-in person only; links, decks, slides and Snapshots show "Not available", and one with offered peers marks its Snapshot "includes offered numbers" and is never kept as a Finding. Not a benchmark across other customers: only Metrics the person may already see.
_Avoid_: benchmark, percentile rank, league table, leaderboard

**Release List**:
A list of Metrics, in a fixed order, that an Owner tells named Recipients about. One Metric may be in several. It is separate from a dashboard, so a layout change never changes who is told. A new list has no Recipients, and adding a Metric to a list that has some shows who would gain access and asks first. Needs Feature Access. A list whose Owner was erased is **ended**: it keeps its Releases, publishes and tells nobody more, and Recipients see "This list has ended"; another Owner of the Workspace may still read it and withdraw a Release.
_Avoid_: Subscription, mailing list, channel, feed

**Release**:
The Owner's act of telling a Release List's Recipients that a number is new or changed, with a reason. Only the Owner makes one: a value that is submitted, imported or changed never reaches a Recipient until then. Each Release stays in the record and cannot be edited. Not a Ziffr release, which is a new version of the software.
_Avoid_: Publication, update, broadcast

**Release Reminder**:
A message to the Owner of a Release List, and to nobody else, that it is time to look at the list and publish a Release. The Owner chooses, for each list, off (the default), every week (the seven days from the Workspace's first day of the week, in its time zone), month, quarter, half year or year, and how many working days after the period ends (0 to 20, 0 to 4 for a week; 3 to start with); the reminder then goes once per list and period, on that day at the Workspace's run hour, through the Owner's Delivery Preference and Quiet Hours and the ordinary Sending Limit. It says how many Metrics have new final values since their last Release and names those the Owner sees, never a number, and links to the list. Nothing goes when none has, and it stops when Feature Access lapses, the list has ended, or the person is no longer an Owner. It publishes nothing and tells no Recipient: a list is never refreshed by itself. Not a Notice, which tells Recipients of a Release, nor a reminder of a Prompt.
_Avoid_: Auto-publish, schedule, subscription

**Notice**:
The one email a Recipient gets when an Owner publishes a Release: it says "from acme.com, verified" (an international domain in its plain form), names the list and the period and links to the Recipient's page, and holds no number, no sign-in link and no confirm link (a confirm is a button on that page). One per Recipient per Release, never a second on a retry, sent only to a Recipient who has signed in and whose invitation mail was really sent, and with a one-click link that stops it for the address. It is not tracked in any way. Notices have a daily budget of their own, worked out from the Owner's Recipients and counted in a record that erasing never resets; the Workspace's Sending Limit does not apply to them. One address gets at most 5 notices a day in all, from every Owner together (a shared allowance). A notice that a limit holds is shown to the Owner as waiting. An Owner whose Feature Access lapsed, or whose Publisher Domain is no longer verified, sends none and is told so.
_Avoid_: Alert, heads-up, newsletter, broadcast

**Import Link**:
A secret address a Recipient puts into a spreadsheet (Google Sheets `=IMPORTDATA`, Excel Get Data from the web) to read one Release List's numbers as plain CSV: a header and a row per number with its unit, the period as a full date (the first day, 2026-11-01), the value, the version, a status and the day it was released. It is the Recipient's own, up to 5 a list, shown once when made and kept only as a hash, and stopped by the Recipient. It gives no access of its own: it shows only what that Recipient may see at the moment of each read, so a revoked Recipient's link stops at the cutoff and an erased one's shows nothing, and it never shows a draft, a reason, a Metric or anyone else. Two kinds: **fixed** (the default) keeps each number as it was when the link was made and marks a newer one as "newer available", **latest** follows the newest and says "unmaintained" when the Owner's Feature Access lapsed; a withdrawn number has no value and says "withdrawn". Reads are limited per hour, and the Owner's Audit Log notes that one was made or stopped, never its address. Not a View Link (a dashboard or deck, made by a person of the Workspace) and not a Calendar Link.
_Avoid_: Subscription link, feed URL, API key

**Publisher Domain**:
The domain an Owner proves they control, by adding a DNS TXT record Ziffr gives them (`_ziffr-verify.<domain>`, value `ziffr-verify=<challenge>`), so that notices can say "from acme.com, verified". The Owner's own sign-in address must be on exactly that domain, and a free mail provider's domain cannot be claimed. A domain is verified by one Workspace at a time. Until it is verified nobody can be invited to a Release List. Needs Feature Access to claim and verify.
_Avoid_: Sender domain, custom domain, DKIM domain

**Recipient**:
A person invited by email to a Release List, who is not a Member of the Workspace. A Recipient signs in with a link sent to that address, sees only the lists they were invited to, may press a button to confirm a Release, and can never change anything. One Recipient never sees another. When their access ends they keep the view they had up to that moment, unless the Owner chose to hide everything. Pays nothing.
_Avoid_: Subscriber, follower, guest, customer, reader

**Ziffr Cloud**:
The private service that runs hosted Ziffr's billing: Plans, prices, payments, invoices and the Marketplace. It sets Workspace Limits and Trial Limits through an API of its own, which can read a Workspace's count of Metrics and nothing of its data.
_Avoid_: Billing service, SaaS, hosted edition

**Starter Kit**:
A file of things to add to a Workspace, with no code (the file format, its extension `pack.json` and the package `@ziffr/pack` keep the name Pack; not a **Starter**, a ready-made request of the MCP Server): Metric Catalog entries, Dashboard, Widget and Deck Templates, View Designs, Analysis Recipes, Workflow Templates, Themes and App Looks (which are added to the saved looks and never applied by installing), with its name, version, author, license and optionally a logo. Installing one copies each thing into the Workspace, marked with the Starter Kit and version; it makes no Metric until a person sets it up. New versions are offered, never applied by themselves, and uninstalling removes what nobody changed. Setting up from it keeps a record of what was made and who fills its Positions, which decides nothing and goes when the Starter Kit is uninstalled. Ziffr's own Starter Kits (the fifteen of the `packs` folder) come with each release and are installed from the Starter Kits page by an Owner or Admin with no download and no Marketplace; they are recorded as installed from Ziffr's own Starter Kits. While the Marketplace connection is on, they are not offered there: Starter Kits come from the Marketplace or a file, and those installed from Ziffr's own Starter Kits take their new versions from the Marketplace. It may say whom it is for (its Starter Kit Audience), which ranks it in the Setup Guide. It may declare what its set-up shows and asks, in short plain text only: a line, what happens and what is needed, a question for each Position and Repeat, and numbers to be written as targets. It brings no screen, markup or code for it. Its author writes these when exporting it, as its set-up questions, and may try the set-up with made-up people, which writes nothing. **Use this Starter Kit** installs it where needed and sets it up one question at a time (the guided set-up), with nothing sent; **Add to my Workspace** installs a Starter Kit with no Dashboard, Deck or Workflow Template; **Choose parts yourself** picks each part by hand.
_Avoid_: Pack (in anything people read), template (for the whole), plugin, add-on, integration, app, bundle

**Kit Workspace**:
One of the Workspaces a Starter Kit of several sets up (`workspaces` in a `ziffr.pack/8` file): its name, its things and its Positions, which are the roles people fill. An item of it names only items of the same one; what joins two is an **Offer** of a Metric. Ziffr installs such a file as a **Kit Solution**.
_Avoid_: Sub-kit, module, bundle

**Kit Solution**:
A Starter Kit of several Workspaces once installed: the Workspaces it created in the Organisation, recorded together with the Workspace it was installed from. It installs all or nothing and is removed as a whole, by an Owner of all of them. A person put into a role joins only that role's Workspace.
_Avoid_: Bundle, package, suite, instance

**Kit Price**:
What a Starter Kit's publisher says it costs: an amount with a currency, once or per month or year, or on request, with a few words explaining it and the days of trial (30 unless stated). A Starter Kit without one is free. Shown to people; Ziffr never charges it.
_Avoid_: Fee, license fee, subscription (for the price)

**Partner Lead**:
A person's name and email address, sent to the partner who published a Starter Kit in the Marketplace, only when the person ticked that box as they added it; a priced Starter Kit from the Marketplace is added, or a free one updated to a priced one, only with that tick (a Practice Workspace and a Showcase send none and need none). It holds nothing else of them or their Workspace but the Starter Kit and, for a priced one, the day its trial ends.
_Avoid_: Sign-up, contact request, referral

**Kit Trial**:
The free days a Starter Kit with a Kit Price has from its install: as many as its file says, else 30. An Organisation gets the trial of one kit once.
_Avoid_: Demo period, grace period

**Locked Kit**:
A Starter Kit with a Kit Price whose Kit Trial, or whose Unlock Code's last day, is over and that has no code that holds. Nothing it made can be changed, its Metrics show no value, and its Dashboards, Decks and Workflows are closed; exporting its numbers, removing the kit and entering an Unlock Code stay open. What a customer made outside the kit is not touched.
_Avoid_: Expired kit, blocked kit, suspended

**Partner Link**:
A link a Starter Kit carries to something of its publisher's own, such as a course: a title, one line, an https address and whether it opens in the trial or only after unlock. Ziffr never fetches it.
_Avoid_: Upsell, ad

**Kit Folder**:
A Starter Kit kept in a repository of its own with what belongs beside it: made-up numbers in `demo.json`, a guide and n8n flows (spec 0005). Its **kit check** (`ziffr-pack check-kit`) refuses secrets, real addresses and credentials. A flow of a kit is an n8n workflow without credentials (not a Ziffr Workflow). It holds no value of a real Workspace and no person. Not a Showcase File (a whole made-up company) and not a Workspace Export.
_Avoid_: Bundle

**Unlock Number**:
The number of one installed priced partner solution, one per kit and the Workspaces it spans (such as `ZF-2345-6789-ABCD-EFGH`). The customer's Owner or Admin gives it to the partner after the deal. It is no secret and unlocks nothing by itself.
_Avoid_: license number, serial number, installation id

**Unlock Code**:
The code a partner gets for one Unlock Number and kit, signed by Ziffr's service, with or without a last day. The customer's Owner or Admin types it in; Ziffr checks it with a public key that comes in the release, with no connection to anyone, so it works on every server. A code with a last day cannot be withdrawn early. Not a License (that is for an Installation's paid features) and not an Access Key.
_Avoid_: license key, activation key, voucher

**Kit Offer**:
One Starter Kit file offered to a Workspace by a repository, with an Access Key that only offers kits (`kits:offer`). Sending one needs no paid feature. It waits until the Workspace's Owner or Admin accepts it, which installs the Starter Kit, or updates it where it was installed from a file or a key's offer (never one that came from elsewhere; no id starting `ziffr/` is offered), or declines it. It may carry the kit's flows, which are accepted together with it: whoever accepts sees each one's name, node types and web hosts, and only accepted flows are installed, switched off, into the Workspace's own n8n. Installing them from a release job needs the Feature Access key **Kit Tools**. Ziffr keeps the hashes of what was installed, never a key to that n8n. Nothing applies itself, and the sender sees only what became of it. The Workspace's Owners and Admins get a notice when an offer arrives and find offers under **Kit offers**. A program may list its key's offers; none accepts one.
_Avoid_: Push, deployment, proposal

**Feed Proposal**:
A Feed an assistant or program only proposes: a new Feed or one the Workspace has, the Metrics it sends to, the template, the schedule and the key's end date. It makes nothing. Only the person it was proposed for confirms it, signed in, as an Owner or Admin, within 7 days. Their stack helper then claims the template, without a key, and the Feed Key once, with a code that works for 10 minutes and a proof only the helper holds. The assistant never sees a code or a key. Not a Share Proposal, which is about who may see, nor an Assistant Proposal, which the assistant confirms after a yes.
_Avoid_: Feed request, draft Feed, pending Feed

**Set-up File**:
One file that says everything about setting up a Workspace (format `ziffr.setup/1`, JSON, at most 1 MiB, an unknown field refused): Workspace settings, one Starter Kit, unchanged, and what a Starter Kit cannot hold, since it names people: who is invited or added as a Contact, who holds each Position and submits what, Groups, Shares, past values and targets. An Owner or Admin, or their assistant, can check it; checking changes nothing. It cannot be run yet. Not a Starter Kit, which names no person, and not a Workspace Export.
_Avoid_: plan (what a Workspace pays for), setup script, blueprint, manifest

**Starter Kit Audience**:
The optional part of a Starter Kit's manifest that says whom the Starter Kit is for: industries, segments, Business Functions, employee bands, revenue bands and countries, each from Ziffr's fixed lists. For Business Functions, industries, employee bands and segments a creator answers with values or **Any** (it fits every value) before publishing; a file that says neither is **Unclassified**, which only older files are. Ziffr ranks Starter Kits by it and never hides one for it; a filter a person chooses for a search narrows the list.
_Avoid_: Target group, persona, category

**Favourite Starter Kit**:
A Starter Kit a person marked with the heart to find it again, listed under Favourites on the Starter Kits page. The person's own, in every Workspace of theirs, at most 200; it installs nothing and nobody else sees which ones are theirs. A marketplace account keeps its own on the Marketplace's site. The Marketplace counts favourites without names. A Guest has none. (A pinned Metric is a Pinned Metric, not a favourite.)
_Avoid_: Bookmark, starred, watched, wishlist

**Starter Kit Rating**:
One to five stars a marketplace account gives a listed Starter Kit, one per account, changeable and removable, never by its publisher. Listed as an average with their number, or “No ratings yet”. Not the Rating that is a kind of Metric.
_Avoid_: Review, score, vote

**Starter Kit Comment**:
Plain text a marketplace account writes on a Starter Kit's page. Its publisher may answer with a **Reply**. It appears at once; anyone may report it, and a moderator may hide and restore it. Its writer may delete it.
_Avoid_: Review, post, feedback

**Signal**:
The anonymous word of a Ziffr server to the Marketplace that a Starter Kit was installed, favourited or unfavourited: the Starter Kit's id and which of the three, nothing about a person, a Workspace or the server.
_Avoid_: Tracking, telemetry, event, ping

**Contains**:
What a Starter Kit holds, by kind (Metrics, Dashboards, Decks, Workflows, Widgets, View Designs, Analysis Recipes, Themes, App Looks, Hierarchies, Automation Templates, Workspaces, Offers). Read from the file, never typed by the creator; a filter on the Starter Kits page and a line on the card.
_Avoid_: Tags (a Starter Kit Tag is the creator's own word), content type

**Works With**:
The systems a Starter Kit's numbers can come from, read from the file: its Automation Templates, and the system a Metric names where no template fills it. A filter and a line on the card; it promises no connection.
_Avoid_: Integrations, connectors, compatible with

**Starter Kit Draft**:
A Starter Kit a person is making, kept in the Workspace until and after it is published: the Starter Kit's file as it stands. It is that person's own: nobody else reads or changes it, an Owner included. Owners, Admins and Members may have drafts, Guests none, and no Access Key reaches one; each is at most 1 MiB, and a person has at most 20. It holds no value and no person, is deleted with its creator's account, with the Workspace and when its creator's membership of the Workspace ends (a change to Guest keeps it, hidden until they may have drafts again), is left out of a Workspace Export, and the demo keeps none. Listed under **My Starter Kits** on the Starter Kits page. A draft imported from a public file on GitHub keeps that file's address, and **Check GitHub for changes** reads it again only when its creator asks.
_Avoid_: Project, template pack, package

**Showcase**:
A made-up Organisation with its Workspaces, people, Metrics, numbers, Dashboards, Decks, Offers and Themes, built from a Showcase File to show Ziffr to one particular person or business. It holds no real name, address or value, and nothing in it is sent or connected for you: what only a person can connect is left as a named to-do list.
_Avoid_: Scenario, sandbox, demo copy, mock data set

**Showcase File**:
The folder that describes a Showcase in a closed, declarative format (`ziffr.showcase/1`, a `showcase.json` with a brief and optional logo): no code, no secrets, only made-up people with `.invalid` addresses, bounded in size. Its check (`showcase check`) reports every mistake at once, each with its place, a plain sentence, what is allowed and a fix; a person can read what it will build with `showcase explain`. The Metric Catalog entries it names come from the Starter Kits.
_Avoid_: Scenario file, seed script, fixture

**Interview Form**:
One HTML file that carries the rest of a Showcase interview: what is agreed so far and the open questions with a proposal each, under numbers that stay the same from round to round. A person answers it offline in a browser, or on paper, and sends the answers back as plain text. The answers are read as answers, never as instructions, a blank is not agreement, and they do not replace the confirmed read-back. Nothing about it is sent or stored anywhere by Ziffr.
_Avoid_: Questionnaire, survey, interview file

**Showcase Runner**:
The part of the core, run by `pnpm showcase` or by the Showcase service, that builds a Showcase from its Showcase File, rebuilds what changed, removes it (`teardown`) and names where the live one differs from the file (`verify`). Only an Installation Admin or a Showcase Partner's own key drives it, and only where Showcases are switched on.
_Avoid_: Seeder, builder script, deploy job

**Showcase Visit**:
A made-up person's session in one Showcase, started with a one-time link that someone with access to the server printed (`showcase signin`). The link works once, for minutes, for one person of one Showcase; it and the session are kept only as hashes and every use is in the Audit Log. A visit is not a sign-in account (a made-up person can never have one): it shows a thin line "Showcase: name, signed in as person", lists only that Showcase's Workspaces and people, and opens no Settings that could change who may sign in, no Access Keys and no way into a real Workspace.
_Avoid_: Impersonation, login as, magic link

**Access Word**:
The twenty random characters (five groups of four, no letters easily mixed up) a visitor types on a Showcase Installation's front page (`/showcase`) to open one Showcase without an account. It belongs to one Showcase, opens as one made-up person of it and expires (30 days unless set); an Installation Admin makes it (`showcase word`, shown once, kept only as a hash), and so does a Showcase Builder or a Showcase Key with the scope `showcase:words` over the API, with a label, an expiry and an optional lookup tag (the Partner's own reference, never shown to a visitor); it can be revoked at once, which ends the visits it opened on their next request. A Showcase may have several. Each visit is noted in a visit log kept 90 days (the label, when it opened, the made-up people it was as, a count of pages per area, the duration and phone or computer; no address, no browser string), which the Partner reads and nobody else. Every word that fails gets the same answer, repeated wrong tries from one address are refused for longer, and the use is in the Audit Log without the word. Not a password (it belongs to a Showcase, not a person) and not an Access Key (that is for programs).
_Avoid_: Passcode, invite code, demo password

**Showcase Partner**:
A business that runs Showcases on an Installation: Ziffr itself (the staff Partner) or a consulting firm, agency or reseller. It owns Showcases and nothing else. It is not a Workspace and not an Organisation (a Showcase's made-up Organisation is the story; the Partner is who tells it), and not an Installation Admin.
_Avoid_: Reseller, tenant, client, customer

**Showcase Admin**:
A person who manages one Showcase Partner: adds and removes its Showcase Builders, makes and revokes their Showcase Keys and sees every Showcase of the Partner. One person may be both Showcase Admin and Showcase Builder.
_Avoid_: Partner admin, admin key, Installation Admin (that runs the whole Installation)

**Showcase Builder**:
A person who builds and runs a Showcase Partner's Showcases with a Showcase Key. A Builder sees all Showcases of the Partner but cannot manage keys or other Builders.
_Avoid_: Demo maker, sandbox user, seller

**Showcase Key**:
The secret a Showcase Builder's program (the command, a script, a CI job) sends to the Showcase service. It is shown once, kept only as a hash, limited to what its scopes allow and bound to one Partner. It is not an Access Key (that is bound to a Workspace and acts inside one) and never the database service key.
_Avoid_: Admin key, API token, demo key

**Showcase Version**:
One stored, applied state of a Showcase: the bundle (while it is kept), where it came from (repository, commit, branch, who), its digest, when and how it was applied, and what `verify` and `explain` said. Not a Version of a dashboard or widget (those are saved states of things people build in a Workspace; the glossary keeps both, and the Showcase Version says "Showcase" every time).
_Avoid_: Release (that is Ziffr's own tag on `main`, ADR 0014), revision, snapshot (that is a dashboard's fixed week), deployment, backup

**Showcase KPI Record**:
What a Showcase's interview proposed as key numbers beside what was built: for each, the industry, what the Showcase is for, name, unit, direction and whether it was kept, changed, removed or added by the person. Kept only for a Showcase Partner that records (off until switched on), with no company or person names; a rebuild replaces it and it goes with its Showcase. Nothing shows it yet.
_Avoid_: Tracking data, telemetry, analytics, interview log

**Showcase Trust**:
The Showcase Partner's statement that one repository, from named branches and one named workflow, may update one Showcase, and by which proof (a short-lived token from the CI system, or a Showcase Key). It is set by a Showcase Admin, not by a Showcase Builder. Not a Share, not a Connection.
_Avoid_: Link, integration, deploy key, webhook

**Preview Showcase**:
A temporary Showcase made for one pull request, with a short expiry and its own Access Word, torn down when the pull request closes. Not a Nordwind Workspace, not a Trial Workspace.
_Avoid_: Staging, preview environment, test Showcase

**Linked Showcase**:
A Showcase that has a Showcase Trust. Its file comes from the repository, and a push from anywhere else is refused until a Showcase Admin unlinks it.
_Avoid_: Connected Showcase, synced Showcase, GitOps

**Showcase-only Installation**:
An Installation that holds Showcases and nothing else (`ZIFFR_SHOWCASE_ONLY`), like the demo-only Installation of ADR 0016. It has no sign-up and no trial, makes no Workspace except through the Showcase Runner, sends every mail to the Outbox and makes no call to the outside.
_Avoid_: Demo server, sandbox, staging

**Position**:
A named place in a Starter Kit that people fill when it is set up, such as "Sales lead" or "Salesperson": who submits, approves, stands in, ticks off a Checklist Task, is told, gets a Snapshot or is shared with. It grants nothing by itself: filling it writes the people into those ordinary places. Not a Workspace Role, not a Viewer or Editor, not a Group, not a Business Function, and not a Slot, which takes a Metric. It stays Position in the file and here; a screen for making a Starter Kit may call it a "role" where "Position" would confuse.
_Avoid_: Role (except so on such a screen), seat, persona, job title

**Repeat**:
A named part of a Starter Kit that Set up makes once for each entry of a list a person types, such as each salesperson, site or company: its own Metrics, and its own Positions, Workflow or dashboard where the Starter Kit says so. It stays Repeat in the file and here; a screen for making a Starter Kit may call it a "list" where "Repeat" would confuse.
_Avoid_: Instance, copy, segment, dimension

**Total**:
A Derived Metric that adds up a list of Metrics it keeps, its parts, such as the Commit of every salesperson. Parts are added and ended on the Total, never by editing a formula; each counts from a first period and, once ended, up to a last one. A period has a value only when every part counting in it has one, and it is shown only to people who may see all of those parts, unless the Total's owner opens it. A Starter Kit may name one, over the Metrics of a Repeat or a list of its entries, and cannot open it; Ziffr does not make Totals yet (spec 0058). Not a formula, not an Aggregation (which combines one Metric's own periods) and not a Running total.
_Avoid_: Roll-up, consolidation, group sum

**Starter Kit Guide**:
What a Starter Kit's creator tells people about it, in five set sections whose titles Ziffr writes: What it's for, What you need, First steps, Each part, and Questions. Headings, paragraphs, lists and bold words only; read before installing and, with the installed Starter Kit, in Help. Not the user guide, which is Ziffr's own, not the Setup Guide, and not the summary of one or two sentences.
_Avoid_: Readme, manual, documentation, tutorial

**Starter Kit Tag**:
One of up to five words a publisher gives a Starter Kit so people can find it, in the Starter Kit's manifest. A stranger's words: shown as plain text and never trusted. Not a Tag, which a Workspace puts on its Metrics.
_Avoid_: Category, label, keyword, hashtag

**Version Note**:
Shown as **What's new in this version**: the publisher's short plain-text note on what changed in one version of a Starter Kit (the manifest's `whatsNew`, at most 500 characters, no markup or web address; needs Ziffr 0.56). Typed at publishing an update, never for a first version and never carried over to the next; shown before an update is accepted and in the Marketplace's version history. Not a release note of Ziffr itself.
_Avoid_: changelog, release notes

**Made For**:
The sizes of screen a Starter Kit was made for, desktop, phone or both, as its publisher says in the Starter Kit's manifest after looking at them. Always the publisher's statement, never Ziffr's: nothing tests it. Shown before installing as "Checked by the publisher on desktop and phone". Not a Route Tier, which says how one of Ziffr's own screens works on a phone.
_Avoid_: Mobile-ready, responsive, compatible, certified, supported devices

**Featured Starter Kit**:
A Starter Kit the Marketplace's moderator puts at the top of Find a Starter Kit, with one line saying why; at most three at a time, never a withdrawn one. Never paid for.
_Avoid_: Pinned, promoted, sponsored, spotlight

**Marketplace**:
Ziffr's catalogue of Starter Kits, checked before they are listed, and of programs outside Ziffr that work with it, such as Feeds. Starter Kits are installed from it into a Workspace; programs outside Ziffr are only listed, and their creators bill for them themselves.
_Avoid_: Store, app store, gallery, hub

**Signed Statement**:
What a Marketplace signs about one file of one version of a Starter Kit: its id, its version, a fingerprint of the file (SHA-256), the key used, the time and whether a moderator looked. Ziffr takes a file from a Marketplace only when the statement of a trusted Marketplace Key holds for it. It says where a file came from, not that the Starter Kit is safe. A Marketplace signs a statement too when it withdraws a Starter Kit or takes that back, numbered so that an older one never replaces a newer one.
_Avoid_: Certificate, stamp, seal

**Marketplace Key**:
A public key whose Signed Statements Ziffr trusts, with its part: the signing key signs them; the reserve key stays unused until it takes the signing key out of use with a revocation, which Ziffr keeps.
_Avoid_: Publisher key, master key, certificate

**New creator**:
A Marketplace creator in the first days after their first publish, or after a report against them was upheld. Their Starter Kits say so wherever they are listed; it changes their limits, never what a Starter Kit may hold.
_Avoid_: Unverified, rookie, untrusted

**Withdrawn Starter Kit**:
A Starter Kit its Marketplace no longer offers: no new installs and no updates. Workspaces that installed it are told why in one line and keep everything they installed. A Marketplace withdraws a Starter Kit, and takes that back, only with a Signed Statement; Ziffr believes the newest it has seen.
_Avoid_: Banned, removed, recalled, deleted Starter Kit

**Hand-over**:
A person's browser giving one Starter Kit file to a Marketplace to be published, from a page into a window of the Marketplace's own (Ziffr uses a tab that holds only this). It carries no sign-in of Ziffr's and publishes nothing by itself: the person reads what arrived and confirms with a code on the Marketplace's page. One nobody confirms is dropped after an hour.
_Avoid_: Submission, upload, push, sync

**Status Key**:
What a Marketplace's window gives back for one Hand-over, so that Ziffr can ask where it stands and why a version is held or refused. It reads that one Hand-over and allows nothing else: it publishes, changes and withdraws nothing. Ziffr keeps it with the Starter Kit Draft, sealed, on the server.
_Avoid_: Token, API key, publisher key, session

**Webhook**:
An address that a Workspace's Owner or Admin sets so that Ziffr sends it signed messages about what happens there, such as a task given, a task done or an Export Run ready, or a step along a number's journey (asked, sent in, approved, published, locked, missing), for a program to pass on to another system. A Workspace Webhook may be narrowed to some Workflows and Metrics. It belongs to the Workspace, like a Feed, and sees only what every Member sees; other things reach it with their words left out. It can mark a task done, reply to a thread or answer a question, as the Webhook, but only for tasks that were sent to it, and it can say which task in the other system an Action is (an _external id_, kept per Webhook, with an optional link shown on the Action as "Also in"). Not a Connection, which reaches a person. The app heads these **Workspace Webhooks** where it also lists Personal Webhooks; "Webhook" alone means this kind. A Workflow's "Call a Webhook" step calls the Webhooks its owner picked at a set moment. An Owner or Admin can also let a Workspace Webhook start a Workflow by a signed call, which does what Run now does, once a day; off until then.
_Avoid_: Callback, trigger, integration, subscription

**Personal Webhook**:
A Webhook that one person adds for themselves in one Workspace, once an Owner or Admin allows it, and that acts as that person: it hears the Tasks and Questions given to or asked by them, the values of Metrics they pick and their own Alerts, each in full and only if they may see it at the moment it is sent, and it can mark their tasks done as them. It ends when they leave the Workspace. Not a Delivery Preference way, which reaches the person, not a program (spec 0037).
_Avoid_: My webhook, user webhook, private webhook

**Comes From**:
What a Starter Kit says of each of its numbers (a person is asked for it, another system sends it, or it is a target someone sets), with what Ziffr works out from the Starter Kit: that it calculates a number, by which ways a number it says nothing of can arrive, which Automation Templates are delivered and what the installer still needs. Shown as "Where the numbers come from". Not a Source (the way a value arrives) and not a thing's origin.
_Avoid_: Provenance, data source, lineage

**Automation**:
The optional automation tool of the Docker self-install, switched on beside Ziffr for the operator's own organisation. It runs on n8n, under n8n's own licence, on an address of its own. A flow in it is an automation, never a Workflow; Ziffr never runs those flows or holds their credentials. The Automation Templates and Fill from n8n work with any n8n, this one included.
_Avoid_: Workflow engine, n8n (as the name of the Ziffr service)

**Automation Template**:
An importable file for an automation tool such as n8n or Make that joins Ziffr to another system, in one direction or the other: out, from a Webhook to Microsoft To Do, Google Tasks, Slack, Asana or Todoist; or in, from a system such as Google Sheets, Stripe or HubSpot through a Feed, to fill Metrics. It lives in the repository; Ziffr never runs it or holds the other system's credentials. A person may download one from Ziffr with their Ziffr's address and their Metrics already in it, and with a new Feed Key when they ask for one (on by default): whoever has that file can send values until the key is revoked. Every n8n one can also be started by a call to its webhook, with Ziffr's Webhook signature or with the file's own **start key**, a secret made for each download.
_Avoid_: Recipe (that is an Analysis Recipe), plugin, integration, flow

**Stack Helper**:
The small program on a developer's own machine (`@ziffr/stack-helper`) that moves an automation from one n8n to another creates its credentials and sets up a Feed a person confirmed in Ziffr, run by an assistant or by commands. It holds the stacks' n8n keys; Ziffr never sees them. It keeps what belongs to the target: Settings values, credentials, schedule, on or off.
_Avoid_: Agent, sync tool, deployer

**Link File**:
The Stack Helper's file for one target that says which development Metric and automation is which there. It holds no key, value or sign-in, and may be kept in a repository.
_Avoid_: Mapping file, state file

**Workspace Key**:
The key a Workspace's sensitive data is encrypted with in the database: its values, the words people write and its Contacts' details. Each Workspace has its own, kept only wrapped by the Installation's key, and deleting the Workspace destroys it, so what is left of the Workspace can no longer be read. It is not end-to-end encryption: the Installation reads the data to check, combine and send it. The demo has none. Data written before a Workspace had a key is sealed by a job, which Installation Admins can follow on the Installation Settings page: they see how far it is and which key versions each Workspace has, never a key. An Installation Admin can change a Workspace's key, after an incident or when an Owner asks: a new key version takes over, and the old one is destroyed once nothing is sealed under it.
_Avoid_: Tenant key, encryption key, data key, customer key

**Installed app**:
Ziffr added to a phone's home screen or a computer's dock from the browser, so it opens in a window of its own. It is the same Ziffr as in the browser, needs a connection and keeps no Workspace data on the device; there is no native app. Not an Installation, which is a running Ziffr on a server.
_Avoid_: PWA, native app, mobile app, offline mode

**Route Tier**:
How much a phone has to do well on one page of Ziffr. *Phone-first* pages are made for a thumb and checked at phone widths with every change, *Phone-OK* pages let everything be read and the common change be made, and *Desktop-first* pages are made for a pointer and a large screen. A tier never hides a page or changes who may see it.

**Workspace Profile**:
What kind of business a Workspace belongs to: its industry, who it sells to (B2B, B2C, B2B2C, public sector, non-profit), its country and currency, and how many people and how much revenue it has, each picked from a fixed list. Ziffr uses it to suggest Metrics; teams within a workspace are Groups, not part of it. It is asked in the Setup Guide's About you step; it stays in the Workspace and is sent nowhere.
_Avoid_: Classification, company profile, firmographics, tenant settings

**Number Style**:
How a Workspace writes numbers: how digits are grouped and which mark is the decimal, such as 1,234.5 or 1.234,5. It also settles how an ambiguous number such as 1.500 is read.
_Avoid_: Locale, number format, regional settings

**Answer Language**:
A language whose words Ziffr understands in an answer, such as "last week" or "letzte Woche" naming the period. A Workspace reads answers in the ones it chooses: English and its country's languages unless an Owner or Admin picks others.
_Avoid_: Locale, input language

**Workspace Role**:
What a person may do in a Workspace as a whole. A Workspace Owner manages settings, themes, groups, members and billing; a Workspace Admin does the same except billing and removing owners; a Member creates and shares metrics, dashboards and decks; a Guest only sees what is shared with them, answers questions and submits values, and creates nothing. A Guest never sees who else is in the Workspace: no names, emails, handles or Groups of other people, in pages, search, Versions, Threads, the API or MCP; they read as "Someone". A workspace can have several owners. An Owner can **transfer ownership**: the Admin or Member they pick becomes an Owner and they become an Admin, in one step; other Owners keep their role, and what each of them owns does not move. No key can do it.
_Avoid_: Permission level, admin rights

**Invitation**:
An offer to join a Workspace with a Workspace Role, made by an Owner or Admin. One sent to an email address is accepted once, by that address; a link works for anyone who has it until it ends or is revoked. Inviting a Contact makes them a member who keeps their history. In a Trial Workspace the email and the accept page say it is a trial, until when and what follows. Every invitation email has a one-click **Do not invite me again** link that stops invitation emails to that address from every Workspace on the Installation. One made through an assistant may have figures and a Task waiting, which leave only once the invited address has accepted.
_Avoid_: Invite code, access grant

**Domain Joining**:
A Workspace setting, off by default, that lets people with a verified address at the company's domain ask to join; an Owner or Admin lets each one in.
_Avoid_: Auto-join, SSO

**Contact**:
A person known to a Workspace who has no login, such as a field worker or an outside bookkeeper who submits values by Slack, email or the form. A Contact who connects Telegram on their personal form confirms it from an email to the address the Workspace keeps for them; until then nothing goes to or comes from that account. A contact can be invited later and then becomes a Member or Guest.
_Avoid_: External user, anonymous submitter

**Deleted person**:
What stays of a person who was erased because they deleted their account, where something still refers to them, such as a value, a Thread, an approval or the version history: no sign-in, no address and no name, only the name "Deleted person". A person nothing refers to is deleted entirely. The Audit Log keeps the name until its entries expire, and text that copied it, such as a typed sentence or a Snapshot, stays as written. A Deleted person joins no Workspace; the same address may sign up again, as a new person. Not a Contact, and not a person who only left a Workspace. "Account" in "delete your account" means a person's sign-in and details, never a Workspace; a person who owns a Workspace hands it over or deletes it first, and Ziffr never picks a new Owner. An Installation Admin may also ask for a person's account to be deleted (with the person's address typed); it is the same request, on the same seven days that nothing shortens and the same job, the person is emailed at once and the day before and may choose Keep my account, which cancels it, and it is refused for any Installation Admin, for a person who owns a Workspace and when the person cannot be told by email.
_Avoid_: Anonymised user, deactivated user, former user

**Delete account only / Delete account and its Workspaces**:
The two choices of an Installation Admin deleting a person's account (7-day wait, reason). "Delete account only" is the default and is refused while the person owns a Workspace. "Delete account and its Workspaces" also deletes the Workspaces where the person is the only Owner; a Workspace with another Owner is only left. The plan is stored with the request and recomputed on the day. Everyone else in those Workspaces is told at once and may download what they own there.
_Avoid_: Wipe, purge, close account

**Access Key**:
A secret a person creates so a program can use the API on their behalf, limited to some actions (reading metrics, submitting values, creating metrics owned by that person, changing the Target Range, Target Series, Projections, Sources and Submitters of the metrics that person owns or edits and the Unusual Value check of the Workflows they own, asking a person a Question or Task about a Metric they can see (only when ticked on purpose), reading dashboards, building dashboards and taking Snapshots as that person, and, only for a program's key and never an assistant's, approving values making View Links to that person's dashboards, sharing what that person owns, managing Groups, inviting or removing people as that person's role allows and deleting a Metric that person owns; and changing Workspace settings as that person, only for Owners and Admins, never ticked for them, and only while their role still allows it; or, alone on a key of an Owner or Admin, offering Starter Kits to the Workspace and reading what became of them), bound to one Workspace and ending on a set date. A Guest has none, and no connected assistant: becoming a Guest revokes them. Owners can see and revoke every access key in their workspace; Admins can see every key and its Access Log. An assistant that connects by address, such as Claude.ai, holds an access key of the kind assistant: made when a person approves it on Ziffr's consent screen, and used through short-lived OAuth tokens instead of a secret anyone sees; disconnecting it revokes the key, or, for an Assistant Connection, one key per Workspace. An assistant may also hold the scope to propose sharing, which only prepares a Share Proposal, and the scope to send decks, which prepares a Deck Mail and, for an Approved Address only, sends it. Not to be confused with a Token, which lets a submitter record values for one metric.
_Avoid_: API token, personal access token, credential

**Assistants act after a yes**:
The Workspace setting that lets connected assistants do the few things their person has allowed them to do after that person says yes: create a Workspace, invite a Member or Guest, share, send figures, or send to a new address. Each needs a permission the person ticks themselves, never set by "Select all". An Owner or Admin switches the setting; it is off in every Workspace until this is offered.
_Avoid_: Auto-approve, voice mode, headless setting

**Assistant Connection**:
One assistant, such as Claude.ai, that a person connected once and that works in several of their Workspaces: a parent record with one Access Key of the kind assistant per Workspace they ticked on the consent screen (at most ten), each with the scopes that person's Workspace Role allows there, and one end date. Where acting after a yes is offered, someone with no Workspace (their own Practice Workspace not counted) may connect one that has no key yet and can only create their first Workspace. Everything is checked per key as for any Access Key (membership, role, trial, revocation, end date). Only the person can add a Workspace, widen what it may do or change the Default Workspace, signed in, never an assistant. One exception adds a Workspace: where acting after a yes is offered (spec 0134), an assistant with Create Workspaces that creates one after the person's yes adds it to the connection, with only the scopes the person ticked beforehand under In Workspaces this assistant creates. Disconnecting ends all of its keys at once; an Owner ending the key in their Workspace ends only that Workspace. An Owner sees only the key in their own Workspace, never the other Workspaces. A connection made before this stays a connection with one key. Not a Connection, which is how Ziffr reaches people.
_Avoid_: Multi-workspace key, account link

**Default Workspace**:
The Workspace of an Assistant Connection that a read uses when the assistant names none. Set by the person on the consent screen and later under Connected assistants; it must be one where the connection still works, and it is empty when that Workspace's key ends.
_Avoid_: Home workspace, main workspace

**Chat Connection**:
One person's account in one chat app (a Slack user, a Telegram account, a WhatsApp number) linked to their Ziffr person once, serving the Workspaces where they are a member and that use the app. Membership is read at every message, never remembered, so leaving a Workspace takes it away at once. A person can end their own at any time (Slack: "Disconnect my Slack account"); Ziffr then does not find them again by email address until they link one themselves. Planned (spec 0112): until it is built, a chat link is still made per Workspace. It also serves Ask Ziffr: the chat account says who is asking.
_Avoid_: Session, integration, account link

**Ask Ziffr** (spec 0119):
Asking Ziffr a question in a direct message of Slack, Telegram or Teams (WhatsApp is a preview, not yet): how we are doing (a short Home), what is waiting for you with a few ways to act on it (Task done, reply, close, approve, send back), a Round-up, a Metric's figure for a period, your week, who has not answered, help and undo it answers by itself, free and without a model; a question is never recorded as a value. For open questions it answers with the Workspace's own Model Key, on the plans that include it (Team, Business, Trial). Read only, only in a direct message and only what the asker may see.
_Avoid_: Chatbot, AI assistant (the program a person connects over MCP), copilot, bot answers

**Chat Proposal** (proposed, spec 0123):
A change Ask Ziffr has prepared for one person: the exact action, written out in plain words by Ziffr (never by the model), shown in a chat app with Yes and No (in WhatsApp, which has no buttons, a typed yes or no that quotes the message). It records a value, takes one back, or changes many Metrics at once (spec 0138, listing every Metric), nothing else. It does nothing until that person confirms it in the same conversation, on the same message, within 10 minutes; one is open per person; it is run once, as that person. Its exact arguments are sealed with the Workspace Key and it is kept 30 days at most.
_Avoid_: Command, pending action, draft (a Share Proposal is a sharing prepared for confirmation in the app, and a Prompt is Ziffr's own question)

**Chat writes** (proposed, spec 0123):
The Workspace setting, off by default, under which Ask Ziffr may prepare Chat Proposals for the Workspace's people. Set by an Owner or Admin.
_Avoid_: Write mode, actions

**Chat Memory** (spec 0128):
The last 10 questions and answers of one person with Ask Ziffr in one chat app and Workspace, kept sealed for the time the Workspace chose (Off, 1 hour, 24 hours, 7 days) so a follow-up question works. Never another person's, never a tool result. Sent to the model with the next question as earlier words, never as a source of figures: a number is read again each turn, and a turn about a Metric the person can no longer see is left out. Also kept for a question a rule answered (a Round-up, a Metric's figure). Erased by the person writing "forget this" (or "vergiss das"), which also deletes their last 24 hours of the Ask log, with the person, and by the sweep after its time. An Owner or Admin sets the time (and the Model quality, Fast and cheap or Better); until they have saved it once the memory stays Off.
_Avoid_: chat history, context, conversation log (the log of questions is Ask Ziffr's own)

**Round-up**:
The one message Ziffr builds for the asker from the Metrics they may see (the core's `roundupFor` returns it as data; a chat app only draws it): what moved against the period before with its Attainment, what is missing, what is unusual, Heads-ups and Takeaways, with links. No model, no cost, nothing sent to anyone else.
_Avoid_: Digest, summary, report, briefing

**Model Key** (spec 0119):
The key a Workspace's Owner or Admin adds from their own model provider so Ask Ziffr can answer open questions. Kept sealed per Workspace, shown only by its last four characters, never returned; set on Workspace settings with a box ticked about where the questions go. Ziffr adds no price; the provider bills the Workspace, and is the Workspace's own processor, not Ziffr's.
_Avoid_: API key (an Access Key is the secret a program uses to reach Ziffr), bring your own key, LLM key

**Current Workspace**:
The Workspace the next value sent without being asked goes to from a Chat Connection; kept per person and chat app (for Slack also per Slack team) and changed with `/workspace`. A reply in a thread, card or conversation always goes to the Workspace that asked, whatever this is. Not the Default Workspace of an Assistant Connection, which an assistant uses when it names none.
_Avoid_: Active Workspace, context

**Connected assistants**:
The page under You where a person sees the assistants they connected to Ziffr by its address, what each may do in each Workspace, when it was last used and until when, and disconnects them.

**Feed Check**:
A panel on a Feed in Connections, Coming in, Feeds, called "Check my setup", for Owners and Admins. It says in plain words whether the Feed is ready: which Metrics it should fill and which it does (a Metric not linked, not open to the API, or Derived says what to open and change), which figure each has, which Feed Keys it has and when each was last used, how the last call ended (a refused batch is replayed for 24 hours), and when its automation should run. The person may paste a whole Feed Key to learn whether it is one of this Feed's keys; the key is compared once and kept nowhere, and any key that is not this Feed's gets the same answer. It reads and sends no value, shows no Metric the person may not change by name, and is limited to 30 checks a minute per person, with a stricter limit on wrong keys.
_Avoid_: Test connection, Diagnose, Health check

**Feed figure**:
A short text a person sets on a Feed's row under Who submits, for one Metric: 1 to 80 characters from letters, digits and `: = . _ -`. The Feed reads it back from `GET /api/v1/feed` as `figure` (or `null`) for its own Metrics only, so one program can bring in many Metrics and learn which figure belongs to which, for example a CRM filter. Ziffr never reads it as an instruction. It can be set on the form that makes the Feed, with the Metrics it fills.
_Avoid_: Mapping, field mapping, selector

**Next steps**:
The numbered list in plain words that Ziffr shows after a person downloads an Automation Template, and sends by email on request ("Email me these steps"). It holds the person's own values (the Ziffr address, the slugs of the Metrics, the name of the Feed and of its credential), what is left to do in the other tool, what to watch on the first run, a line that says honestly whether that template was ever tried against a real account, and last the link to Check my setup. It never holds a Feed Key. The words are written once, in `docs/automations/template-steps.json`, and copied into each template's guide.
_Avoid_: Wizard, Onboarding checklist, Instructions

**Feed Key**:
An Access Key that acts for a Feed instead of a person. It can only record values for the metrics that Feed submits to, and see their descriptions and which periods already have a value, never the values themselves or the workspace's people. Owners and Admins create and revoke it.
_Avoid_: Service account, bot token, connector key

**MCP Server**:
The program that lets an AI assistant read a workspace's metrics, submit values, change targets and Projections and build dashboards through the API, with an access key. It deletes no Metric: asked to, it says what deleting would do and where the person deletes it. It runs on the person's own computer, or at the Installation's own address `/mcp` for assistants that connect over the internet, and sees no more than the key does. An assistant connected for several Workspaces (an Assistant Connection) names the Workspace of every change with the `workspace` argument, reads its Default Workspace when it names none, and has the tools `list_workspaces` and `set_workspace`.
_Avoid_: AI integration, plugin, connector (a Connection is how Ziffr reaches people)

**Starter**:
A ready-made request the MCP Server offers an assistant, which a person picks instead of writing it themselves, such as a weekly review of the Metrics, recording values from a sentence, or proposing a dashboard or sharing numbers. An assistant can fetch one too, to follow its steps when the person asked in their own words. It is only words for the assistant: it reaches Ziffr through the same tools and access key, so it can do nothing the person could not ask for. MCP calls it a prompt. Not a Dashboard Template, which a dashboard is built from. Not a Starter Kit, which is a file of things to add to a Workspace; the name stays because MCP and `get_starter` use it. The fixed words Ask Ziffr understands in a chat app are not Starters either.
_Avoid_: Prompt (a Prompt asks a submitter for a value), template, preset, recipe

**Access Log**:
The record of every call a program made with an access key: when, what it asked for, and whether it worked. Owners and Admins see it for every key in their workspace, a person for their own keys.
_Avoid_: Audit trail, request log, API history

**Demo Mode**:
A visit to the demo workspace: a made-up company anyone can look around without an account, switching between its made-up people to see each one's view. Where this Ziffr is a public demo and nothing else, and its setting allows it, visitors may also try the everyday work (values, dashboards, decks, Snapshots, Metrics, Threads, sharing among the made-up people); what they change is seen by every visitor, held to limits, and gone at the next Demo Reset, and the demo's own examples and the words it came with stay as they are. Nothing is ever sent, and nothing reaches outside the demo: what would is refused with one sentence that points to a Trial Workspace. Elsewhere, and until that setting is on, the demo is read-only. It sits next to real workspaces and never reaches them, and an installation can switch it off. Its Connections are all simulated and it has no Access Keys; trying them for real is what a Trial Workspace is for.
_Avoid_: Sandbox, test mode

**Demo Reset**:
The demo returning to its seed as one step: every 15 minutes when a visitor changed it, and once a day (nightly where visitors may not change it) so that its periods reach up to today. What visitors made or changed is gone, and a page open at the time follows the demo's own dashboards and decks to their new versions. The screens say "starts fresh" ("the demo starts fresh at 14:25"), which is this term in plain words, not a second term.
_Avoid_: Wipe, refresh, restore (a Version is restored), starting over

**Announcement**:
A line of plain words above every screen of the app for the current visit, until the person dismisses it with its Dismiss button; it comes back with every new sign-in and every new demo visit, because a dismissal is kept only for the browser tab and visit it was made in. It is decided on the server from the Installation alone and carries nothing private, since it reaches every visitor's browser. Several show at once (a warning before an info; the demo's own first where visitors may change the demo), at most three with the rest behind "more", and each is dismissed on its own unless it cannot be dismissed. The demo's is built in: it cannot be edited or deleted, shows whenever the demo is on, and says that the demo is shared and starts fresh every 15 minutes after a change (or, where visitors may not change it, that it saves nothing), with the countdown of the Demo Reset at its end. An Installation Admin writes the others in the Installation settings (spec 0054): the words (plain text, at most 280 characters), an optional https link with a few words for it, a level (info or a warning), an optional start and end so that it comes and goes by itself, who sees it (everyone, or the demo only), whether the sign-in page shows it too (only a line for everyone can be), and whether a person may dismiss it (one that cannot be is for a running maintenance). At most 20 can be on at once, and every change is in the Installation's audit with who made it. The sign-in page shows only the words, the link and the level of the public ones that are on now. An Owner or Admin of a Workspace writes the Workspace's own in its settings, with the same fields except who sees it and the sign-in page: they show only to the Members and Admins of that Workspace (never a Guest), below the Installation's, at most 10 can be on at once, and every change is in that Workspace's Audit Log; an Admin of one Workspace can neither read nor change another's. Not a Heads-up (found in a person's own Metrics), not an Alert (a person's own standing request on one Metric), and not the Trial bar or the Setup line, which are about a Workspace.
_Avoid_: Banner, notification (a message sent through a Delivery Preference), toast

**Tip**:
A short mail about one thing Ziffr can do that the person has not used yet: a heading, a few sentences, mostly a moving picture, and one button that opens the right screen (spec 0091). Only a person who said yes gets Tips, and only they can say yes, except where the Installation has Tips on by default for trials: there an Owner, Admin or Member who joined a running Trial Workspace since that was first so has them on, also on a paid plan afterwards, until they say no or stop Ziffr's other optional emails, and is told so where they sign up or join; a no or a stop outlives the deletion of their account as a hash of their mailbox; one yes or no and one rhythm for a person, however many Workspaces they are in. It is for a person with a sign-in who is an Owner, Admin or Member of a Workspace: never a Contact, a Guest, a demo visitor, a blocked person or one whose account waits to be deleted. Ziffr takes the first Tip of a fixed list that the person can use, has not used and has not had, decided only from what that person may see; the first comes the day after they are switched on, the next four three days apart, then one a week up to the fifteenth, and after that at most one in two weeks. When none fits, nothing is sent. The words are the same for everyone and name no Metric, value, Workspace or person. Not an Announcement (a line above every screen), not a Heads-up (found in a person's own Metrics), not an Alert (a person's own standing request on one Metric) and never a Prompt.
_Avoid_: Newsletter, nudge, campaign, drip

**Emails** (the page):
The person's own page that lists every kind of email Ziffr sends them: a switch for the optional ones (requests for numbers, Heads-ups, Tips, the Usage Digest), links to rules kept elsewhere (Alerts, Quiet Hours) and, for the ones that cannot be stopped, the reason. Notification mails to people who sign in link to it as "Email preferences".
_Avoid_: Notification settings, subscription centre

**Welcome Email**:
One short mail to a person who has just joined, sent once, where the Installation has it switched on (meant for hosted Ziffr): what Ziffr is, the one next step, the user guide, the YouTube channel, Your channels and the Emails page. The Owner of a Trial Workspace also reads the trial's terms; a colleague who joined gets a shorter one. Only for a person who made their sign-in after it was switched on and is an Owner, Admin or Member: never the demo, a Guest, a Contact or a Release List Recipient. Its words are fixed and name no person or Workspace. Not a Tip (which needs the person's yes) and not an Invitation.
_Avoid_: Onboarding mail, welcome message

**Trial Summary**:
One email a day to the Installation Admins about the trials that started since the last one, where the Installation has it switched on (off unless chosen): each new Trial Workspace's name, its Owners' names and email addresses, when it started and ends, newest first and at most 20, and how many trials are running and how many customers (Organisations with a paid plan) there are. Sent only when a trial started; never the demo or a Nordwind Workspace.
_Avoid_: Trial digest, admin report

**Share**:
Giving another user or a Group access to a metric or a dashboard. Sharing a dashboard also gives view access to every metric on it.
Sharing never comes from a Workspace Role; Everyone in the workspace is a Group like any other.
_Avoid_: Invite, publish

**View Link**:
A link that shows one dashboard or deck to someone outside the team, without logging in and without being able to change or ask anything. It expires on a set date (in a Trial Workspace no later than the trial's last day) and can be revoked. It shows live numbers; for a deck, numbers frozen when it was made; for a dashboard, one of its Snapshots once shown, which ends the link when it is deleted. It shows no person's name (owners, submitters, authors, the people of a Snapshot, and any name written in its words, which read "Someone") unless the person who made it ticked **Show names**, which they can change later. The owner of what it shows revokes it. Owners and Admins also see every live View Link of the Workspace under Connections → Going out and can revoke it (one on an Owner's dashboard or deck only an Owner), without seeing more by it: never the address, the dashboard's or deck's name only where they may see it, the link's own name only where they made it or own what it shows. Not through an Access Key. It shows no Value Note unless **Show notes** is ticked for it (a Goal tile's note extract aside).
_Avoid_: Public link, guest access, embed

**Share Proposal**:
A sharing an assistant or program only prepares, which waits in the person's Actions for 7 days until they confirm it in Ziffr with their own sign-in. It names a dashboard the person owns (or one of its shown Snapshots) and either a View Link to an email address with an end date and an optional message, or a Share to a Member or a Group. It shows what the recipient would see, with the address and message in plain words. Only on confirming does Ziffr make the View Link or give the Share, and email the link and message to the address; declining or letting it run out shares and sends nothing. Never confirmed through an assistant's token, and never for people or Approvals. Not a Share, which already gives access, nor a Correction, which proposes a value.
_Avoid_: Draft share, pending share

**Set-up File**:
Proposed (spec 0135). One document that says everything about setting up a Workspace: a Starter Kit for its structure, and what a Starter Kit cannot hold, such as people by address, Groups, past values and Shares. An assistant or program writes it, Ziffr checks it, and nothing in it happens until the person confirms.
_Avoid_: Set-up plan, setup script, import file

**Assistant Proposal**:
One exact change an assistant has prepared, which runs when the person says yes and the assistant confirms it (ADR 0024). It holds the arguments and a fingerprint of what was read back. Its confirm id works once, for ten minutes, for the same Access Key, person and Workspace; one is open per connection, and a confirm in the first five seconds is refused. Confirming checks everything again as the person is then and runs it at most once; a repeated confirm gives the first answer. A person makes at most 60 a day. Not a Share Proposal and not a prepared Deck Mail, which the person confirms in Ziffr, and not a Chat Proposal, which is confirmed with a button.
_Avoid_: Pending action, draft, intent, voice command

**Deck Mail**:
One Deck Ziffr made, mailed by Ziffr as a file (PowerPoint or PDF, chosen when it is prepared) to one address, with fixed words, the sending person's name and their address for replies. An assistant or program only prepares it, with the permission "Send decks" (never for a Guest); nothing is sent until the person presses Send in Ziffr with their own sign-in, or the assistant sends it after their spoken yes (for an Approved Address; for any other address only with the permission to send to new addresses, after a 5-minute hold). Bound to its deck, format, address and person, it is sent at most once and only within 24 hours, holds what that person may see at the moment of sending, less any slide with a closed Total the address may not be given (a member: by what they see; anyone else: by what the file itself shows), and afterwards Ziffr tells them what went to whom. Not a Delivery, which Ziffr sends to a person about a Metric, and not a Share, which gives access.
_Avoid_: Deck email, emailed share, send-out

**Approved Address**:
An address one person said a spoken yes is enough for, for Deck Mails in one Workspace. Added only by the tick "Next time, a spoken yes is enough for this address" on that person's own Send screen, never by an assistant or key; the person sees and removes them in Ziffr. Exactly that address, and no other spelling of it. Not a Contact and not a Submitter.
_Avoid_: Whitelist, allowlist, trusted recipient, saved contact

**Assistant Proposal** (proposed, spec 0134):
One exact change an assistant has prepared through the MCP Server and Ziffr has written out for reading aloud: creating a Workspace, inviting someone or sending a Figures Message. It does nothing until the same connection confirms it with its one-time id, within 10 minutes, after the person's spoken yes. Ziffr cannot check that yes, so the connection needs a permission the person ticked, and limits, a notice and undo apply. One is open per connection and it runs at most once. Not a Share Proposal, which can also be confirmed in Ziffr, nor a Chat Proposal, which Ask Ziffr makes in a chat app.
_Avoid_: Command, voice command, pending action

**Figures Message** (proposed, spec 0134):
The figures of up to 10 Metrics, one period each, that a person has Ziffr send to one other person, in Ziffr's fixed words. Someone in the Workspace gets only Metrics they may see, by their Delivery Preference; an address outside gets only Metrics the sender owns, by email, with the stop link and limits of a Deck Mail. The values are read when it leaves. Not a Deck Mail, which carries a file, and not a Share, which gives access.
_Avoid_: Report, digest, figures mail

**Print Pass**:
What lets the optional PDF service open the printed slides of one Deck as one person, once, for under a minute. It is bound to the person, the Workspace and the deck, and gives no sign-in and nothing else: what the slides show is checked again when they are opened. Nobody sees or keeps one. Not an Access Key and not a View Link.
_Avoid_: Render token, print token, magic link

**Calendar Link**:
A secret address that shows one person's Schedule in a calendar app, as all-day entries that link into Ziffr. Anyone with the address sees what it shows, so it can leave out the Metrics' names; it shows only what its person may see now, ends when they leave the Workspace, and can be revoked by them or an Owner or Admin. Not a View Link, which shows a dashboard or deck, and not a Feed, which sends values.
_Avoid_: iCal feed, calendar feed, calendar subscription, ICS link

**Upload Reminder**:
A message "Upload your new file" with a button to the upload page, for a Metric the person's own spreadsheet fills. Sent on the Metric's cadence, to that person only, while their file fills it and the period has no value yet; off unless they switch it on. It asks for no value, so it is not a Prompt; it follows the person's stop, away and delivery settings.
_Avoid_: upload prompt, upload request, nudge

**Expected By**:
The day a Feed's number for a period is expected: a number of days after the period ends (3 unless who may edit the Metric changes it). The Schedule lists such numbers per Metric and period with that day, the day they arrived, or how late they are. It is about the number, never about when the Feed runs. Calculated Metrics have none.
_Avoid_: feed schedule, deadline, run time

**Late Notice**:
One email to a person who switched on "Tell me if it is late" for a Metric, when a period's number has not arrived by its Expected By day; one per Metric and period. Off until switched on; it follows the person's stop, away and delivery settings, and goes only while they see the Metric. It asks for no value, so it is not a Prompt.
_Avoid_: late alert, overdue reminder, feed warning

**Spreadsheet Source**:
One kind of file that comes again and again (the monthly OPEX file, the revenue model), with the Places in it, so that its numbers can be read from each new version. A value is sent only when the reader is sure of it; otherwise it is held with the reason. It belongs to one person in one Workspace (up to 50), who may submit every Metric it has a Place for at that moment; a Place for any other Metric is left alone. It keeps the Places, the names in the file paired with Metrics and the figures the person confirmed, never the file. Values from it are recorded as a typed value is, under the same rules, and wherever Ziffr names where a value came from it says "Spreadsheet file", never the Source or its name. It may have one key, shown once and kept only as a hash, with which a workflow hands a newly saved file over; the key ends after a year, and Owners and Admins may see whose it is and its dates and revoke it, nothing else of the Source; what is held back from such a file is mailed to the person. It goes when they delete it, leave the Workspace or are erased; recorded values stay. Not a Sheet Connect, a Spreadsheet Link (which reads values out) or a Feed.
_Avoid_: template, mapping, file import, spreadsheet reader

**Place in a file**:
Where one Metric's values are in one Spreadsheet Source, and where their dates are. Found again by the words beside it, not only by its cell. "Place" for short where only a Source is meant; not the Place of a value among Peers.
_Avoid_: cell mapping, binding, range

**Spreadsheet Link**:
A secret address a person puts into a spreadsheet (Google Sheets `=IMPORTDATA`, Excel Get Data from the web) to read the values of Metrics they picked, as plain CSV: the Metric, unit, period, its first day, value and status, up to 50 Metrics and the newest 120 periods of each. It is the person's own, up to 5 a Workspace, shown once when made and kept only as a hash; the choice is fixed. It gives no access of its own: each read shows only what its person may see at that moment, a Guest only what is shared with them. It ends when they or an Owner or Admin revoke it, an Owner switches Spreadsheet Links off, the person leaves, is blocked or erased, a Trial ends, or nobody read it for 180 days. Anyone with the address sees what it shows. Not an Import Link (a Release List's numbers, for a Recipient), a View Link, a Calendar Link or an Access Key.
_Avoid_: feed URL, data link, API key, export link

**Action link**:
A secret address in a message that lets one person answer one Question, or approve or send back one Approval, without signing in. Whoever holds it acts as that person for that one thing, once, so it is checked against the live state each time: it ends when the Action closes or moves to someone else, the person leaves or is blocked, the Metric is no longer seen, the Workspace ends, the Approval moves on or is flagged as an Unusual Value, or it expires (3 days for an Approval, 7 for a Question). Approving takes a second, deliberate step, sending back a typed comment, and the person and the Owners are told when it is used. Not a Calendar Link, which shows a Schedule, nor a form link, which records values, nor a View Link, which shows a dashboard.
_Avoid_: Magic link, one-click approval, email approval link

**Group**:
A named set of users, such as Management or Sales, that things are shared with or a Thread is limited to. Whoever joins a group gets what was shared with it. The workspace owner manages groups. Every workspace also has the group Everyone in the workspace: all its members except guests, kept up to date by itself.
_Avoid_: Team, role, department

**Viewer**:
A user a dashboard or metric is shared with who can look at it, inspect history and assign actions, but not change it. Viewer is a role on one shared thing; Guest is a role in the whole Workspace.
_Avoid_: Reader

**Editor**:
A user a dashboard, deck or metric is shared with who can also change it: arrange a dashboard's widgets or a deck's slides, or a metric's targets, description and Sources. Deleting it and sharing it stay with its owner.
_Avoid_: Collaborator, co-owner

### Governance

**Version**:
A saved state of something people build (a widget, dashboard, deck, master, metric description or a Snapshot's words) with its author, time and an optional message or name. Edits by one person within ten minutes form one version; restoring a version creates a new one. A Version keeps how something was built; a Snapshot keeps what a dashboard showed.
_Avoid_: Revision, snapshot, commit, backup

**Superseded Value**:
An earlier value of an observation or breakdown row, kept when an overwrite or correction replaced it, with the time it was replaced and, for a Filled-in Value, who entered it.
_Avoid_: Old value, previous version, overwritten value

**Audit Log**:
The record of who changed who may see or do what in a Workspace, and of the decisions taken on numbers: roles, removals, invitations, joining, Shares, Groups, View Links, Access Keys, Locks, Approvals, Corrections, Filled-in Values, Snapshots taken, shown and deleted, settings, exports and sign-ins. Each event names the person, the kind, the object as it was named then, the time and small details such as the old and new role, never a value or a message. Nothing in it can be changed or removed; it keeps two years. Owners and Admins read and export it. Not the Access Log, which records a program's calls, nor a Version, which keeps what something looked like.
_Avoid_: Audit trail, activity log, event log, history

**Changes**:
The page that lists, newest first, every change to what people build (Widgets, dashboards, decks, Metric Descriptions, Themes, Workflows, the words of a Snapshot) and every value that was replaced, each person seeing only what they may see. Nothing on it can be edited. Not the Audit Log, which records who may see or do what, nor a Version, which keeps what something looked like.
_Avoid_: Activity, activity feed, history

### Collaboration

**Action**:
A question or task about a specific observation or time range of a metric that one user assigns to another, or a Task a Checklist Item gives about a Workflow's period, which has no metric. It moves from open to answered to closed, and can be reopened.
_Avoid_: Ticket, request, to-do

**Schedule views**:
The Schedule is one page with three views, switched at the top. Days is the Schedule itself, what the person has to do, by day with overdue first. Asked by me lists the Questions and Tasks they asked: answered ones waiting for them to close, open ones, and Done (closed, folded, grey and ticked, never red). The Timeline says what happened, newest first, by day: the Period Timelines of the Workflows and the Actions on Metrics no Workflow asks for, each person seeing only what they may see. The old Actions page is no longer a page of its own; Action stays the word for a Question or Task.
_Avoid_: Actions page, Inbox, Kanban, activity feed

**Question**:
An action that is done once the assignee has answered it, e.g. "Why is cost so high this month?"
_Avoid_: Inquiry

**Task**:
An action that is done once the assignee has carried it out, e.g. "Renegotiate the shipping rate", optionally with a due date. A Checklist Item gives one each period, about the Workflow's period, ticked off with an optional note.
_Avoid_: To-do, job

**Assignee**:
The user an action is assigned to.
_Avoid_: Owner, responsible

**Thread**:
The replies between asker and assignee on an action. Everyone who sees its Metric can read it, unless the asker limits it to a Group; the people on it and the Metric's owner can always read it. When a person marks a Task done, reopens or closes an Action, the Thread also gets one line saying so, with the note if one was given; that line is not a reply.
_Avoid_: Conversation, chat, comments

**Correction**:
A change to an observation proposed in an action's thread, which takes effect once the metric owner accepts it. A figure proposed in a Thread replaces the value. A late value for a locked period is such a proposal too; where the In-period Aggregation adds up all values, accepting adds it to the total as it is then (its Breakdown rows per label), where it keeps all values, accepting keeps it beside the others; and under Average, Min and Max accepting counts it as one more value of the period. Only the metric owner is shown what accepting makes of the total.
_Avoid_: Fix, edit, amendment

**Undo** (of a value):
The sender taking back their own latest value for a metric and period within 24 hours, which restores what was there before and closes its open Approval or Self-check; a period it leaves empty is asked for again. Not once the period is locked, someone else has approved the value or a Correction was accepted: that stays a Correction. A value with a Breakdown, an imported value and a Filled-in Value cannot be undone. The undone value stays in the metric's history. Values one person sent together (a bulk upload) are shown as one line with one **Undo all**; each period is still undone, and refused, on its own.
_Avoid_: Retract, revoke, delete a value

**Quick add**:
Sending a value without being asked: a person writes the Metric's name or one of its other names with the value, and Ziffr records it, or asks where it is unsure; it never guesses. Only Metrics they submit to are considered, it gives no new right, and the value follows the Metric's rules like any other; it answers the sender's own open **Prompt** for its period. A person has a limit on how many one way takes from them. One switch of the Workspace, on by default and set by an Owner or Admin, turns it off for chat, email and the home page; what programs and assistants send by the API does not change with it. Not a reply to a Prompt or to another Delivery, which works whether it is on or off.
_Avoid_: Capture (the name of the operation in code only), spontaneous value, ad hoc value

**Mailbox**:
The one ordinary mailbox only for Ziffr, such as ziffr@company.com, that an Installation Admin sets on the Installation settings page (spec 0083): its address, IMAP host, port (993, TLS only), user and password. The password is sealed like the mail server's and never shown again; a value set on the server wins. Where one is set, a reply address is the mailbox's own with a plus and the reply's code before the @. Not the Installation's mail server (which sends), not a **Quick add address** (a person's own).
_Avoid_: inbox, reply account

The two tests on the Installation settings page (spec 0083): **Send a test email** (a message to the Installation Admin's own address through the mail server) and **Receive a test email** (a message to the mailbox with a plus address of its own, read back over IMAP and deleted). Both answer in plain words, record nothing in a Workspace, and allow three a minute; Installation Health keeps the last success and last failure of each. **Receive a test email** also shows the name the mailbox's mail server wrote in `Authentication-Results`; an Installation Admin confirms it with **Confirm this name**, and only then the sender check for replies by mailbox uses it (without one, replies are held). Only the name the latest successful test found can be confirmed, and changing the mailbox host or address clears it.

**Quick add address**:
A person's own secret email address for **Quick add** by email, which they make, replace or remove under **Your channels**. Ziffr shows it once and keeps only its hash. It is a filter, not a proof: a message counts only when it is written to it alone, from the address the Workspace keeps for that person; one the receiving provider does not vouch for waits as a **Held Reply**. Whatever Ziffr writes about it goes to the address on file. Members only, never in the demo or a Nordwind Workspace.
_Avoid_: inbox address, personal alias, magic address

**Remembered Choice**:
Which Metric a person meant by some words of a Quick add that fitted several of their Metrics, such as "run" for the one that counts kilometres; screens call them **Remembered choices**. The next time they write those words it goes there without asking. It is that person's alone, in one Workspace: only they see it and remove it, whatever anyone's Workspace Role. It counts only while they submit to that Metric, and gives no right of its own. The words are the Metric's name or Other Name as they wrote it, or the unit, of at most 100 characters, sealed with the Workspace Key; a bare number is not remembered. A person has at most 100, the oldest going first. They are deleted with the Metric, when the person leaves the Workspace or is erased, and are in no Workspace Export.
_Avoid_: alias, shortcut, preference, rule, learned word

**Kept Message**:
A Quick add that recorded nothing, because no **Metric** its sender submits to fitted it or a choice was still to be made, waiting for its sender for 7 days; screens call them **Kept messages**. Only the sender sees it, finishes it (which sends its words again, under every rule of any value) or discards it, whatever anyone's **Workspace Role**. It goes after 7 days, with the sender's place in the **Workspace** and with the person; at most 50 for one person, the oldest goes first. Its words are sealed with the **Workspace Key**, and it is in no **Workspace Export**. Where it is a short name and one number that fit no Metric, and the sender may create Metrics, they may be offered a new one, private to them; it is made only on their yes, once, and then holds the value. The **Send a value** page and the chat ways make this offer, and the **MCP Server** makes it to its user without keeping a message.
_Avoid_: draft, inbox, queue, pending value, unmatched message

**Held Reply**:
A reply by email, or a value emailed to a **Quick add address**, that no provider vouched for, which changes nothing until the person it belongs to confirms it with a one-time link Ziffr emails to the address the Workspace keeps for them (never the address it came from). The link works once, for 48 hours, and shows the reply and what it would do before its Confirm button takes it, with a field for a note on each value that came without one. Replies a provider vouched for are taken at once. Not an Approval, which is never taken by email unvouched.
_Avoid_: Quarantined reply, pending reply

**Delivery**:
One message Ziffr sends through a Connection to one person: a new question or task, a reminder, a reply, a proposed correction or a closed task. Answers to it come back into the Thread. Nobody gets one about their own doing, except a Question or Task they give themself and its reminders.
_Avoid_: Notification, outbox item, message

**Inbox**:
The page of a Nordwind Workspace where everything it would have sent the person arrives, email and chat apart (spec 0129). The person answers an email from within it, or writes to Ziffr in the chat, and what Ziffr says back comes into the same place. Nothing in it leaves Ziffr, and only the person the Nordwind Workspace was made for sees it. Not the Outbox (every Delivery of any Workspace, as sent), and not Home.
_Avoid_: Mailbox
**Held Sending**:
A Workspace setting, on screen **Hold what goes out**, that an Owner turns on while building or testing (suggested for the Stages Build and Test, spec 0136). While on, messages reach only the Testers, and nothing else leaves the Workspace: no Webhook, export to storage, Release or chat Round-up is sent, no View Link, Offer or invitation can be made, and those made before serve nothing until it is turned off. Turning it off names what would be sent; nothing held is sent afterwards. Its Metrics do not count toward the Metric limit, up to the size of the plan.
_Avoid_: Sandbox mode, test mode, mute
**Tester**:
A Member an Owner picks to keep receiving messages while the Workspace holds what goes out.
**Made-up Value**:
A value Ziffr invents for a past period that has none, in a Workspace that holds what goes out, so things can be tried. It is marked as made up and can be removed again; once someone changes it, it is a value like any other.
_Avoid_: Fake data, dummy value

**Outbox**:
Every Delivery, newest first, with what it said and where it went. An email, Slack, Teams, Telegram or WhatsApp one also shows whether it was really sent, is waiting or failed; the other Connections only record it.
_Avoid_: Sent items, log

**Tell**:
A Workflow step, set by the Workflow's owner, that tells named people and Groups when a Metric of the Workflow reaches a share of its target, reaches or falls below a value, or changes more than a share against the period before, or simply when a value arrives or when all values are in. It works like an Alert for a team: once per crossing (the last two: once per period, for each Metric or for the Workflow), only for published or approved values, never for an Import, each person told through their Delivery Preference and only if they can see the Metric at that moment, the rest skipped silently. A Group is expanded to its people, never a channel. An Owner or Admin may also name a Webhook, which gets `alert.fired` (Metric, period, value, target, condition, link) only for a Metric Everyone sees; a personal Alert never reaches one (it may name its person's own Personal Webhook instead). A Workflow holds at most three Tell steps, each tells at most 20 people, and each person can stop it for a Workflow ("stop telling me"). Not an Alert, which is a person's own request, nor an Escalation, which acts on a missing value; its messages cannot be answered.
_Avoid_: Notify, notification

**Alert**:
A person's own standing request, on one Metric they may see, to be told through their Delivery Preference when its latest value reaches a share of its target, reaches or falls below a value, changes more than a share against the period before, or is still missing after its Due Date. It fires once per crossing, only about values that are published or approved (unless the person includes the rest), never for an Import, and stops silently when the person can no longer see the Metric. It can also be sent to one of the person's own Personal Webhooks. It asks nobody for anything and cannot be answered. Not an Unusual Value, which needs Approval, nor an Escalation, which acts on a missing value for the people responsible. A team is told by a Workflow's Tell step, never by Alerts set for others.
_Avoid_: Notification, subscription, trigger, watch, threshold

**Delivery Preference**:
Where a person wants to get questions, tasks, reminders and replies. A person's own choice applies in all their Workspaces, existing and future (it is account-wide, kept with no Workspace); in one Workspace they may make it different, which is only used there until they go back to their usual choice. A way a Workspace cannot send by, or that does not reach the person there, is skipped, so the message goes by the next choice and then email. Where the person has chosen nothing the team's default applies; the team sets it, and whoever sends may choose another for one message. For Prompts it is an ordered list of up to three ways, used all at once; every other kind has one way. The ticket system cannot be chosen, and a choice of it made earlier counts as not set.
_Avoid_: Notification settings, routing

**Usage**:
What a Workspace or an Installation is used for, as counts: what is looked at, which Metrics have values, what arrives by which Source. It never says who looked. A Workspace's Owners and Admins see theirs on the Usage page; of Usage, an Installation Admin sees only totals across all Workspaces.
_Avoid_: Analytics, telemetry, tracking, statistics, activity

**Page View Script**:
The counter of an Installation's own analytics service, loaded into its pages only when the person who runs it sets one. It is told the origin and path of a page opened, never a query string or a fragment, and nothing of a page whose address holds a secret. Not the View Count, which Ziffr keeps itself, and not Usage.
_Avoid_: Tracking script, tracker, tracking pixel

**Usage Digest**:
The monthly email to a Workspace's Owners that says how many dashboards, decks, Metrics and Submitters are unused, with at most five names a list and a link to the Usage page. It holds no values, goes only when something is unused, and each Owner can switch it off for all their Workspaces.
_Avoid_: Newsletter, report, alert

**View Count**:
How many times a dashboard, deck or Metric was opened on one day, kept only as a number per day: never by whom, and nothing in the demo. It is what lets the Usage page say a dashboard was not opened for 90 days.
_Avoid_: Page views, hits, visitors, tracking

**Usage Key**:
A secret an Installation Admin makes on the Installation Settings page. It reads the Installation's Usage totals and nothing else: no Workspace, Metric or person, and it is not an Access Key.
_Avoid_: Admin key, telemetry key, API token

**Usage Feed**:
The Feed, in Ziffr's own repository, that reads an Installation's Usage totals and records them as Metrics in the operator's own Workspace. It runs outside Ziffr, from the Docker clock or any cron, only when its keys are set. With `--workspace` it reads one Workspace's own figures with an Access Key that has "Read usage figures" (an Owner's or Admin's, a program's only) and records them in that Workspace, as the Workspace usage Starter Kit lays them out. **Set up Ziffr operations** and **Set up Workspace usage** on the Usage page do the same without the program: a Feed without a Feed Key, filled by the nightly job while the person who pressed still may. Ziffr operations is offered to Installation Admins only.
_Avoid_: Telemetry, phone-home, reporting job

**Operations Workspace**:
An Installation Admin's own Workspace, named **Your Ziffr**, that **Set up Ziffr operations** (the button, or the server's set-up command) makes or takes up for the Installation's figures. It does not count towards a Workspace Allowance, and the Metrics the set-up fills there count towards no Workspace Limit, Organisation pool or price; Metrics a person adds count as usual. Only that set-up marks a Workspace as one; its name alone marks nothing. It stops being one when none of its Owners is an Installation Admin: it and its Metrics stay, they count again, and only new ones are refused while over a limit. A Metric there that passes to someone who is no Installation Admin loses its figures and counts. Setting up again takes up the Metrics that are already there.
_Avoid_: Admin Workspace, system Workspace, free Workspace
