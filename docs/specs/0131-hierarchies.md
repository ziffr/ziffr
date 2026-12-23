# 0131 Hierarchies: numbers that roll up, level by level

**Status:** draft. **Tracking:** #3498.

## Why

Organisations ask how much happened where, and how it breaks down: revenue and forecast by region, defects by plant, churned customers by product line. Ziffr today stacks about one level: a Total adds up Metrics that take values (not other Totals), a formula reads no other Derived Metric, and a Breakdown nests 4 levels but its rows have no owner, target or history of their own.

## What

A **Hierarchy** is a named tree of **Hierarchy Items** (regions, products, plants, teams: anything). It knows nothing about what is counted.

**Numbers** are attached to a Hierarchy (Revenue, Forecast, Defects). Each item and number is a **cell**, and a cell is a Metric: it has an owner, a target, comments and history.

Plan for 250 leaves and 10 levels, unbalanced.

### The two figures of a cell

| Cell | Added-up figure (Ziffr works it out, nobody types it) | Own figure (a person or a Feed gives it) |
| --- | --- | --- |
| Leaf | none | required: this is where the numbers come in |
| Upper, number added up | always | optional: the lead's own view |
| Upper, number not rolled up | none | the only figure |

An upper level is never only one Metric typed by hand in place of the sum: the two are stored apart, and an own figure never overwrites the added-up one. A number whose upper levels take no own figure simply asks nobody there.

### Asking the lead, with the sum in front of them

The lead of an upper item can be asked for their own figure, and the question says what is below: "DACH, Q1 revenue: your teams add up to €1.11m (3 of 3 in). What is your number?" They answer as any question is answered (email, Slack, Teams and the other ways the number accepts).

- It goes out when everything below is in, or on its due day at the latest, then with the count of what is still missing.
- The sum is put only in a message to someone who may see the item. A Submitter given no access to it is asked without the sum.
- Only the person's answer is recorded. Ziffr never fills in the sum as their figure.
- A sum that changes after the answer changes no own figure.

### Future periods

A number may be set to **accept future periods** (a forecast). People and programs can then give a value for a period that has not begun, up to 8 periods ahead, and replace it later; earlier ones stay in its history. Such a value is marked as a forecast wherever it shows and is never counted as an actual value or judged against the target, also after its period has ended; only a real value does that. Sums work per period as for any value. Off by default; every other number keeps refusing future periods. This changes the value intake itself, so it works for a Metric outside a Hierarchy too.

Forecasts are stored apart from actual values, in their own table: `observations` holds no forecast and no flag, so code that reads actual values cannot see one unless it asks for forecasts by name. A forecast is refused outside the Allowed range, keeps no Value Note and cannot be entered for someone else. Once an actual value exists the forecast is no longer shown.

### How a number reaches the next level

| Rule | Upper levels | Example | When |
| --- | --- | --- | --- |
| Added up | the sum of the items directly below | revenue, defects, churned customers | first version |
| Not rolled up | their own value, typed or sent | a number that cannot be added | first version |
| Calculated per item | a formula over other numbers **of the same item** | churn rate = churned / customers | later, the design leaves room |

The tree only says who belongs under whom. Up the tree is always a rule of the number; across numbers is always a formula within one item. A rate is never added or averaged.

An added-up number has one unit and period through the whole Hierarchy. A Rating or a Metric with Aggregation none cannot be added up.

### Own number on an upper level

An upper cell shows the **added-up** figure and may also take the lead's **own** number ("my teams add up to 1.2m, I commit to 1.0m"). Both are shown, never merged.

**Which one rolls up** is a setting of each number on the Hierarchy, the same for every item:

| Setting | The level above adds up |
| --- | --- |
| What is below (default) | each item's added-up figure; own figures are shown only |
| Own figure where given | each item's own figure, else its added-up one |

With the second, an item's own figure counts as complete for the levels above, even while cells below it are missing; the item itself still shows its count. A change of the setting applies from a period, as a change to the tree does, and is written in the Audit Log.

The own figure is an ordinary value of the cell's Metric: who gave it, when, its history, notes and approval all work as for any value. It is not a Projection (Planned values), which is for periods still to come and is never judged, nor a Target Range.

### Missing values

An upper cell shows the figure so far with its count: "4.2m, 231 of 250 in". It is final only when all are in. Tapping the count lists the missing cells: where (the path), who, when it was due, and Remind. A leaf nobody is asked for says so. A value waiting for approval, or rejected, is in no sum and counts as missing (spec 0107).

### Who sees what

Access is given on a Hierarchy Item and flows down: it shows every number at that item and below, nothing above or beside it. So no sum can be shown to someone who lacks one of its parts, and nobody can subtract their way to a hidden number. Cells are shared only through the Hierarchy, never one by one.

### Changes to the tree

An item moved, added or ended applies **from a period**. Earlier periods keep their old sums.

### Drill-down

One table: the current item and the items directly below it, numbers as columns (added up, own, target, gap). Tapping a row makes it the current item; breadcrumbs lead back. An item has a link of its own. It works at 320 px wide.

### Getting numbers in

1. The tree: one file (item, parent, owner), shown as a preview before anything is made, as a Metric File is (spec 0115). The cells are made for the leaves and upper items.
2. Values: asked, sent by a Feed, or a file with a row per leaf and number. Only cells that take values accept them. A person who looks after several cells gets one request (spec 0064).

## Performance and storage

These are requirements, not hopes. Ziffr stays a record database: it adds up, it is no spreadsheet.

1. **Sums are stored, not worked out on each view.** When a value changes, only its ancestors are worked out again (at most the number of levels), each from the items directly below it.
2. **A screen reads one item and its children.** It never loads the whole tree or every cell's history. This works because access flows down: a stored sum is the same for everyone who may see it.
3. **Many values at once are combined.** A file or Feed marks items as out of date; a job works out each item once, within a time budget, and the screen says "Updating" meanwhile.
4. **Cells stay out of the ordinary lists.** Today one read loads every Metric of a Workspace and opens each description. With 1,300 cells that would slow every page. Lists, Search, Home and programs must load cells only when asked. This is the biggest risk and the first ticket.
5. **Hard limits**, refused in plain words: 12 levels, 1,000 items in a Hierarchy, 10 numbers on it.
6. **Storage grows with values, not with views.** A sum is one row per upper item, number and period, replaced when it changes; it has no version history.

Estimate (not measured) for 250 leaves, 80 upper items and 4 numbers: about 16,000 rows a year monthly, about 70,000 weekly, tens of megabytes at most.

### Budgets, measured before release

On a seeded Hierarchy of 1,000 items, 12 levels, 4 numbers and 3 years of weekly values:

| What | At most |
| --- | --- |
| Open any item's table | 500 ms on the server |
| One value changes, sums up to date | 10 s |
| A file of 4,000 values, sums up to date | 2 min |
| Any other page of the same Workspace | no slower than before by more than 10 % |

## Plans

Hierarchies are a Business feature (code in `ee/`), with no limit on the number of Metrics. The hard limits above still hold, as protection for the service.

## Not in this spec

Crossing two Hierarchies (product by region), converting currencies, weighted averages, rules such as last or highest value, a diagram of boxes.

## Tickets (in order: #3499, #3500, #3501, #3502, #3503, #3504, #3505, #3506, #3507, #3508, #3509)

1. Seed a large Workspace, measure, and keep cells out of ordinary reads.
2. Hierarchy, items and their periods; the tree file with preview.
3. Numbers on a Hierarchy, the cells, and access on an item (security review).
4. Stored sums, the job, and the budgets as a test.
5. The drill-down table with breadcrumbs.
6. The count, the missing list and Remind.
7. Own number beside the sum, and the roll-up setting.
8. The question to a lead that shows the sum below (security review: sends numbers).
9. Numbers that accept future periods (security review: value intake).
10. Value file for leaves, Feed, API and MCP.
11. Glossary, user guide, release note; an ADR for stored sums.

## Open questions

None. Decided on 2026-12-22: which figure rolls up is a setting, the hard limits above are enough, and forecasts accept future periods.

## Measuring a large Workspace

`packages/core/src/large-workspace.timing.db.test.ts` seeds a Workspace with 100 ordinary Metrics and 1,300 cells (3 years of weekly values) and prints the main reads before and after the cells. It is skipped in CI; run it against a local database with `ZIFFR_TIMING=1 pnpm --filter @ziffr/core test:db src/large-workspace.timing.db.test.ts` (`ZIFFR_TIMING_CELLS=4000` for 1,000 items with 4 numbers).
