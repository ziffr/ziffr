# 0124: More ways to see Ratings: a gauge and widgets for many Goals

**Status:** built, 2026-12-19 (all seven on `main`; the phone check is the last open step). **Tracking issue:** #3312, tickets #3313 to #3319. Builds on spec 0122 (Goals and Ratings), whose slices 1 to 3 (the Rating kind, the check-in, the Goal tile) are on `main`. The owner asked for it on 2026-12-18 after seeing mock-ups of every widget below and liked them all. **Build order decided: sections 1, 2 and 3 first, then 4 to 7.**

**Mock-ups** (a private design canvas, sample data, light mode): https://claude.ai/artifact/2f1jmMK2djswWhXdJkAK6e. They are sketches to judge, not the final look; the owner called them beautiful, so builders match their look (proportions, tones, the Step written in every coloured cell) unless a rule above says otherwise. The mock-up's own numbering differs from this spec's: its sections 1 and 2 are this spec's section 1, and its sections 3 to 8 are this spec's sections 2 to 7. If the link no longer opens for you, the sketches below are enough to build from.

## Why

Today one widget shows a Rating, the Goal tile: one Rating, with its Scale drawn as a bar. That is right for one Goal and wrong for a business with a dozen. Nobody can answer "how are our Goals doing?" without opening twelve tiles, and nobody can see a Goal slipping week after week. A gauge is also a more familiar picture of "how good, out of how much" than a bar, and it reads well on a phone and on a wall screen.

## What exists

- **Rating, Scale, Step, Goal tile, Check-in** (GLOSSARY): a Rating's value is one Step of a fixed Scale; a Step has a number and a label; Not applicable is stored as -1 and is left out of every average, trend and count.
- **The tone of a Step** comes from one rule (`stepTone` in `packages/core/src/goal-tile.ts`): its place on the Scale and the Metric's Polarity, by Design Tokens. Every screen, Snapshot and deck uses it; nothing new may invent colours.
- **Roll-up rules** (spec 0122, decided): numeric Scales roll up as an average shown with the nearest Step; Yes/Maybe/No and Yes/No as counts and a share; Not applicable is left out; Ratings of different Scales are never averaged together and, across Scales, are counted only by tone ("4 good, 2 middling, 1 bad").
- **Only the Goal tile may hold a Rating** (`template === "goal"`, `GOAL_TEMPLATE`): any other widget draws a placeholder for a Rating (`rating-placeholder.tsx`). A Goal tile cannot be saved as a Dashboard template, and a Pack leaves it out and says so (`templates.ts`, `pack-draft-items.ts`). Since `ziffr.pack/10` a Starter Kit carries Goal tiles bound to its own Goals; a saved Dashboard Template still does not.
- **A semicircle gauge mark** already exists for Number Metrics (`GaugeMark` in `apps/web/src/views/design-view.tsx`), and widgets grow on large cards through the widget scale (`widget-scale.tsx`).
- A Rating Metric may have a Target: a Step to reach, judged "Target met" or "Below target".

## The proposal

Seven additions, in three groups. Each Step is also written as text wherever a colour is used, so colour is never the only signal.

### 1. The Goal tile: show the Scale as a Bar or a Gauge

_Mock-up: section 1 (the gauge in seven states and four sizes) and section 2 (Bar next to Gauge on the same tile). (https://claude.ai/artifact/2f1jmMK2djswWhXdJkAK6e)_

A new setting on the Goal tile, **Show the Scale as: Bar (today) or Gauge**. Bar stays the default; nothing already placed changes. The gauge replaces only the Scale bar:

- A semicircle of one segment per Step, each in the Step's tone, the segments other than the latest drawn lighter. A needle on the latest Step; a tick outside the arc on the target Step, when there is a target. The ends carry the first and last Step's words (or numbers).
- Under the needle the Step in words, and its number where the Scale has no words ("4 of 5"). The tile's other lines stay: title, owner, target verdict, the Step before, the note extract, the trend.
- **Segmented, never smooth.** A Step has no fractions, so the needle sits on a segment. The one exception is a roll-up average (section 2), which may sit between segments and is then written as "3.6 of 5, nearest Step 4".
- **Two-Step Scales (Yes/No) keep the bar**: the gauge is offered from three Steps up, and the setting is not shown for a Yes/No Rating.
- **No check-in yet:** all segments grey, no needle, "No check-in yet". **Not applicable:** the same, with "Not applicable" in words.
- **Sizes:** the normal card; a compact card (title, arc, one line); a phone card of 320 wide where the arc is small and the Step in words stands beside it; large and wall-screen cards grow it through the widget scale. It follows `docs/guides/phone-screens.md`.
- The setting is stored in the widget's settings. In a Snapshot, Deck and View Link the tile is drawn from the Metric as it was (its Steps, Scale and Target), so a frozen gauge never disagrees with its numbers.

### 2. Goals overview

_Mock-up: section 3 (the overview, and the one-gauge alternative that was rejected). (https://claude.ai/artifact/2f1jmMK2djswWhXdJkAK6e)_

One widget for many Goals: a stacked bar of the roll-up by tone ("3 good, 3 middling, 1 bad") with the count of each, and under it the list of the Goals, worst first, each with its tone dot and Step in words. The roll-up rules above decide the counts: Not applicable and "no check-in yet" are left out of them (and said so in a line); Ratings of different Scales are counted by tone only.

- Placed on a Dashboard with a **choice of Ratings** (the ones the person may see, at most a set number, as the widget picks Metrics today) or "all Ratings I may see"; the setting says which, and "all" is read when the widget is drawn, not frozen.
- A Goal the viewer may not see is never in the list, the count or the total: no name, no tone, no "and 1 more". The widget's count is of what this viewer sees.
- A one-gauge version of the same count was drawn and rejected: it gives up the middling and bad counts.

### 3. Goals heatmap

_Mock-up: section 4. (https://claude.ai/artifact/2f1jmMK2djswWhXdJkAK6e)_

Rows are Goals, columns are periods (the last 8 by default, following each Rating's own period), each cell in the Step's tone with the Step written in it (a number, or Y/M/N for Yes/Maybe/No). A dashed empty cell is "no check-in"; a grey cell "n/a" is Not applicable. Each row shows the Rating's Scale in small words. Built for a quarterly review.

- Ratings on different Scales may share the grid, because a cell is a tone, never a number averaged or compared across rows.
- Periods are the union of the Ratings' periods in view; a Rating that is weekly and one that is monthly in one grid is **not** offered (the setting asks for one cadence), because a monthly cell stretched over weeks would say something nobody checked in.
- On a phone it scrolls sideways inside its own box only (the page never scrolls sideways), with the Goal names staying in view.

### 4. What changed

_Mock-up: section 5. (https://claude.ai/artifact/2f1jmMK2djswWhXdJkAK6e)_

The Goals that moved since the previous check-in, down first, then up, with the first sentence of the latest Value Note, and "n unchanged" below as a count. "Moved" is a change of Step on the same Scale; a change from or to Not applicable or from "no check-in" is said in words ("new", "not applicable") and is neither down nor up. The text is the owner's own and is drawn as text only.

### 5. Below target

_Mock-up: section 6. (https://claude.ai/artifact/2f1jmMK2djswWhXdJkAK6e)_

Only Goals with a Target that is not met, worst first (by Steps short), each with its Target in words, the current Step in words and a small bar of the Scale with the target Step marked and today's ringed. "Steps short" counts Steps on the Scale, never a percentage. A Goal with no Target is not in it, and the widget says how many Goals have none ("3 Goals have no target").

### 6. Check-in status

_Mock-up: section 7. (https://claude.ai/artifact/2f1jmMK2djswWhXdJkAK6e)_

A progress line ("5 of 7 checked in this period") and the list: who is expected, and "Done Tue", "Due today", or "3 days late". It reads the Prompt schedule and the latest value's time, so it needs the owner of each Rating and the cadence; a Rating with no Prompt is listed as "no schedule". It names people, so it follows the strictest rule here: see Permissions.

### 7. Then and now

_Mock-up: section 8. (https://claude.ai/artifact/2f1jmMK2djswWhXdJkAK6e)_

A slope chart of the Ratings on **one shared Scale** from the start of the quarter to now, each line in the tone of where it ended, with a list of "from Step to Step" beneath. Ratings on other Scales are not drawn in the same chart; the setting picks one Scale and offers only Ratings that have it. This is the one section that puts different Goals on one axis, and it is allowed only because the Scale is the same.

## Rules that hold for all of them

- **A Rating is a Metric**: nothing here adds a way to see or change one that a Metric does not have. Every widget reads through `packages/core` functions that take the acting person first (AGENTS.md rule 2), and the web widget gets only the facts it needs.
- **Visibility is the product** (rule 3). A hidden Rating is absent, not blurred: no name, no tone, no place in a count, no row in a heatmap. A View Link, Snapshot and Deck carry only Step, tone, Scale words, the note extract and, for Check-in status, nothing about who is late (see Permissions).
- **Untrusted words** (rule 4): Scale labels, Goal names, owner names and notes are typed by people; drawn as text only, never as HTML, a link or part of a query filter; one test per place a label is drawn.
- **Tones come from `stepTone`**, never a second rule; the gauge, the bar, the heatmap cells and the dots read the same function.
- **Not applicable** is left out of every count, average and trend, and shown as grey and in words.
- **Paid** with the Rating (`goals_ratings`): the widgets are listed in the picker only when the feature passes. After a lapse an existing widget stays shown, read-only, as the Goal tile is.
- **Widgets that hold several Ratings** (sections 2 to 7) are not saved into a Dashboard template or a Pack, as the Goal tile is not (`templates.ts`): their Ratings are the Workspace's own. They are added to the same left-out list, with their title told, so a Pack author is not surprised. Since `ziffr.pack/10` a Starter Kit is the exception: it carries these widgets when every Goal on them is its own.
- **Names** (domain-modeling check, each its own ticket): "Goals overview", "Goals heatmap", "What changed", "Below target", "Check-in status" and "Then and now" are checked against `GLOSSARY.md` before use (note: Takeaway and Heads-up are taken; "Gauge row" and "thermometer" are on an Avoid list). The Goal tile's glossary entry changes from "the one Widget that shows a Rating" to naming these. A gauge is a way of drawing the Scale on the Goal tile, not a new widget, so it gets no glossary entry of its own beyond that line.

## Permissions

Nothing new for who sees a Rating (the same Shares, Groups, Tokens, Stand-ins and View Links). Three places need care, and each ticket's pull request gets a security review of the diff:

- The multi-Rating widgets (2 to 7) are the first to **list Ratings by a rule ("all I may see")**; the list must be built from the Ratings the person may see, with no count or name leaking from the rest. A DB test per widget: a person who may not see Rating X gets the same result as if X did not exist.
- **Check-in status names who is late.** It is shown only to people who may see the Rating and its owner, and is **not** carried into a View Link or a Snapshot (a frozen "3 days late" about a named person is stale and not what a link needs). A Snapshot shows the status as of its day only where the viewer could see it live; the simplest rule, decided here, is that the widget does not appear in a View Link, and in a Snapshot shows only the counts, not the names.
- The "all Ratings I may see" setting must not become a way to enumerate Metrics by name: it lists Ratings only, and only the ones the viewer's own access reaches.

## API, MCP, export

No new API or MCP. The widgets are Views of data the API already returns. A Dashboard export and a Workspace Export carry the widget's settings (including the Show-as choice); an older Ziffr that does not know a widget draws "This widget needs a newer Ziffr", never a wrong picture.

## Phone first (a hard requirement, owner 2026-12-18)

**Phone mock-ups, approved by the owner on 2026-12-18:** the artboard "Phone" of the same canvas (https://claude.ai/artifact/2f1jmMK2djswWhXdJkAK6e): a Dashboard column at 390 wide in three screens, and the tightest cases at 320 wide. Builders match it; the rules below say what it shows.

Every widget in this spec must render well on a phone, and a ticket is not done until it does. On a phone a Dashboard is one column, so each widget is as wide as the screen (320 to 430 px) and as tall as its content. The rules of `docs/guides/phone-screens.md` hold (no sideways page scroll, tap targets of 44 px, fields of 16 px, plain words); on top of them, per widget:

- **Goal gauge (1):** at 320 the arc is about 110 px wide and sits **beside** the facts (Step in words, target verdict, last Step) instead of above them; the ends' words are dropped and only the Step in words remains. No text smaller than 12 px. The Bar/Gauge setting is a 44 px control.
- **Goals overview (2):** the stacked bar takes the full width; the legend wraps to two lines; each Goal row is at least 44 px high and opens that Goal's Metric page. Long names wrap, never truncate away the Step.
- **Goals heatmap (3):** the widest one, so it has its own rule. The Goal names stay in view in a column of about 110 px (two lines, wrapping) and the period cells (32 px, the Step written in them) scroll sideways **inside the widget's own box only**, starting at the latest period. At 320 the box opens on the last 5 periods. A cell is a tap target of its own where it has a note; a row opens the Metric page.
- **What changed (4), Below target (5), Check-in status (6):** single-column lists; the right-hand words ("2 Steps short", "3 days late") drop **under** the name at 320. The small Scale bar in Below target flexes its segments to the width, so a 12-Step Scale still fits.
- **Then and now (7):** the chart scales to the width; at 320 the axis words are dropped (the tones and the list underneath carry the meaning) and no label is under 11 px.
- **Everywhere:** light and dark; a View Link, Snapshot and Deck draw the same layout at their size; large and wall-screen cards grow the widget through the widget scale. One browser check per ticket at **390 and 320 wide, light and dark** (screenshots in the pull request), and, where a widget's phone layout is not in the approved Phone artboard, a phone mock-up drawn and approved before it is built.

## Order of work (tickets)

Small, one pull request each, in this order. 1 is independent of 2 and 3; 2 builds the shared pieces the later ones use.

1. **Show the Scale as Bar or Gauge** on the Goal tile (section 1): the gauge drawing, the setting, glossary line, guide chapter, release note. Needs nothing.
2. **Goals overview** (section 2), including the shared groundwork: letting a widget hold several Ratings (the Rating placeholder rule widened to widgets that declare Rating support), listing "all Ratings I may see", and keeping these widgets out of templates and Packs. Security review.
3. **Goals heatmap** (section 3). Needs 2.
4. **What changed** and **Below target** (sections 4 and 5), two small tickets. Need 2.
5. **Check-in status** (section 6). Needs 2 and a look at the Prompt data first. Security review (it names people).
6. **Then and now** (section 7). Needs 2.

Each ticket also carries the phone check above as an acceptance line. Each ticket: the Route Tier is not touched (no new page); the guide chapter that describes Dashboards (and Metrics, for the Rating options) is updated; a release note; a database test where a widget reads by a rule.

## Risks

- **A gauge says more than it knows.** A needle looks precise, but a Step is a word someone chose. The segmented drawing and the "nearest Step" wording for averages are the answer; a smooth arc is refused.
- **Many Goals, one count, hides detail.** The overview counts by tone and lists every Goal beneath, so a "good" count never stands alone.
- **Different Scales in one picture.** Only the heatmap (tones) and the overview (tones) mix Scales, and only by tone; the slope chart does not mix.
- **Leaks through "all".** Covered by the DB test above; this is the part a reviewer should read twice.
- **Late people named in a frozen picture.** Check-in status stays out of View Links and shows only counts in a Snapshot.

## Questions left

None blocking. Two small things to settle with the first ticket that touches them, not before: the largest number of Ratings one widget shows (a number between 12 and 30 looks right), and whether "Below target" should offer a "show all Goals with a target" switch. Both are defaults the builder proposes and the owner can change.
