<!-- part: Understanding Ziffr -->
<!-- covers: packages/core/src/templates.ts, packages/core/src/packs.ts, packages/core/src/pack.ts, packages/core/src/workflow-templates.ts, packages/core/src/dashboard-templates.ts, packages/core/src/deck-templates.ts, packages/core/src/widget-templates.ts, packages/core/src/standard-themes.ts; terms: Starter Kit, Slot, Placeholder, Recipe, Theme -->
# Templates: starting points

You rarely have to start from an empty page in Ziffr. Several kinds of starting points help you describe Metrics, draw them and build dashboards. All of them are copied when you use them: changing the starting point later does not change what you already made.

## Starter Kits

A **Starter Kit** is a file of ready-made things to add to a Workspace: Metric Catalog entries, Dashboard, Widget and Deck Templates, View Designs, Analysis Recipes, Workflow Templates and Themes. It holds no code. Installing one copies its things into the Workspace and makes no Metric until a person sets it up. Where you make a Metric, a dashboard or a Workflow, Owners and Admins also find **From a Starter Kit…** (on an empty page, **Start from a Starter Kit**), which opens [Starter Kits](19-starter-kits.md).

## The Metric Catalog

The **Metric Catalog** is a library of ready-made Metric descriptions, grouped by area: Finance, Sales, Customers, Marketing, Product, Operations, Support and People. Each one already says what the number means, its unit, how often it is counted, whether higher or lower is better, and a sensible target range.

Picking "Monthly recurring revenue" from the catalog copies its description into a new Metric of your own. From then on it is yours: change anything you like, there is no link back to the catalog. Ziffr also uses your **Workspace Profile** (your industry, who you sell to, your size) to suggest the Metrics that fit your kind of business.

## Widget Templates

A **Widget Template** is a starting point for one Widget: a way of drawing a number, with its settings, and an open place for the Metric. Ziffr ships these:

| Group | Widget Template | Shows |
| --- | --- | --- |
| Numbers | Number | Only the latest value and its period, no trend |
| | Number + sparkline | The latest value, its change and a small trend |
| | Line chart | The trend with its target band and, if you like, a forecast |
| | Bars per period | One bar per period, coloured by target |
| | Gauge vs. target | Where the latest value sits against the target |
| | History table | The last values as a list |
| | Stacked bars over time | How a Breakdown changes period by period: one stacked bar each. Offered for a Metric that has a Breakdown |
| | Pareto | A Breakdown's rows from largest to smallest, with the running share that shows which few make most of it |
| | Bump chart | How the order of a Breakdown's rows changes from period to period (offered for a Metric that has a Breakdown) |
| | Heatmap | A grid of periods shaded by value: weekdays, seasons and quiet spells at a glance |
| | What is usual? (histogram) | How many periods fall in each range of values, where the latest one sits and what is usual. Needs at least 8 periods of values, in one unit and one period; with fewer it says so instead of drawing. The note under it says how many bins and by which rule, and "Every range in words" lists each bin |
| | Is it unusual? | One Metric as a line with its usual range as a band. Values outside it get a ring and a triangle with their period and value written, and the stretch since a change Ziffr finds is shaded. Needs one Metric with at least 8 periods of values that are not all the same and few gaps; with fewer, the widget says so instead of drawing |
| | Step by step (funnel) | Two to eight Metrics in the order you pick them, one bar under the other, each with its value for the latest period they all have, its share of the first step and the drop from the step before. The Metrics must use the same unit and period and each can be used once; otherwise it says why and draws nothing. A step you may not see is left out and marked "not available to you", without its name or value. |
| | By start period (Cohort Grid) | One Metric whose Breakdown has a row for each start period (labels like 2026-01 or 2026-Q1), as a grid: start period down the side, periods since start across, each cell its value and, after the first, its share of the row's first value. A start with no row in a period stays blank, never 0. If the Breakdown's labels are not periods it names them and draws nothing. It scrolls sideways inside its own card on a phone. |
| Analyses | Forecast | The trend projected a few periods ahead |
| | Correlation | Whether two Metrics move together |
| | Correlation matrix | Every pair of several Metrics at once |
| | Drivers | Which Metrics move most with this one |
| | Progress against target | Each Metric's latest value against its target, one compact bar each (the usual choice for a list of Metrics) |
| | Against the Target | A bullet chart: each Metric a row with its latest value as a bar, its Target Range as a band behind it and the end of its forecast as a diamond with its period and value written. A Metric without a Target Range shows the bar alone and says "No Target Range"; one with fewer than 4 values says it has no forecast. Choose it instead of Progress against target when the forecast matters; Progress stays the default |
| | Scoreboard | Several Metrics in one table: latest value, change, status against the target for that value’s period (the **Target Series**, else the **Target Range**) and a small trend |
| | Slope chart | Two moments side by side: who rose and who fell between them |
| | Against target | A Metric against its target: added up over the year where it adds up, else the latest value |
| Findings | Ranked bars | A Breakdown, largest first, one row highlighted |
| | Part of the whole | How a Breakdown divides the total |
| | 7 in 10 | The largest share as ten figures |
| | Annotated line | The trend with callouts at moments that matter |
| | Composed | A frame around one or more panels: period bars, bridges, small multiples |
| View Designs | View Design | A View your Workspace or a Starter Kit added as a View Design, drawn the way its design says. Offered where the Workspace has one |

A dashboard also offers the [Note widget](12-dashboards.md#note-widget), your own words beside the numbers. It is no template: templates keep no notes.

Anyone can save a Widget they made, with its words and annotations, as a team Widget Template. Only the person who saved it can change it; everyone else can use it.

## Dashboard Templates

A **Dashboard Template** is a starting point for a whole dashboard: its Widgets, their layout and their words, with the Metrics left open. Ziffr ships eight:

- **Overview**: four numbers at a glance, the first two also as trends against their targets.
- **One metric in depth**: one Metric from every side: its latest value, where it sits against the target, its trend, its periods, its history and a forecast.
- **Two metrics side by side**: two Metrics next to each other, and whether they move together.
- **Scorecard**: six Metrics as gauges against their targets: what is on track and what is not, at a glance.
- **Trends board**: four trends side by side against their targets, and the first one forecast. For a weekly or monthly review.
- **Target tracker**: three Metrics, each as its latest value and its periods coloured by whether they were on target, so you see how often it was on track.
- **Weekly check-in**: four numbers with their change since the last period, and the last values of the first two: a glance to start the week.
- **Board pack**: a written Finding on the first Metric (its change on last year, in period bars) and an annotated trend for the second, with the numbers behind them.

When you have built a dashboard the team likes, such as "Monthly board pack", you can save it as a team Dashboard Template, so the next one starts from it. You can do this when you may change the dashboard and see every Metric on it.

In the demo, where visitors may change it, you may make a dashboard from a template and save a widget or a dashboard as a template of your own, with a short name and plain words. What you save is seen by every visitor and gone when the demo starts fresh.

## Deck Templates and Workflow Templates

A **Deck Template** is a starting point for a whole deck, with the Metrics left open as Slots. It lists the slides that [Ziffr makes](14-decks-and-themes.md#making-a-deck). It comes with a Starter Kit, or you save a deck as one with **Save as Deck Template…** (see [Saving a made deck](14-decks-and-themes.md#saving-a-made-deck-as-a-deck-template)). Templates saved from decks drawn in the old slide editor stay usable: Ziffr makes its own slides about the Metrics you pick. Start a deck on the Decks page with **From a Deck Template** (Decks and Themes). In the demo, where visitors may change it, you may start a deck from a Deck Template, but not save a deck as one; Workflow Templates stay off.

A **Workflow Template** is a starting point for a Workflow: its Due Date, steps and reminders, with the people left open. Its **checklist items** come along with their words, day and Due Date, but never the people they go to, the Group that reads them or the person who ticks them off: you pick those in the editor after you start a Workflow from it. Save a Workflow as one with **Save as template…**, and start one with **New from a template** on the Workflows page (Workflows and approvals).

## Slots and Placeholders

A template never contains your numbers. Instead it has:

- **Slots**: the open places that you fill with a Metric when you use the template. One Slot can fill several Widgets, so choosing "Revenue" once puts it into every Widget that needs it.
- **Placeholders**: words in a template's text that are filled in from the data, such as the Metric's name, the latest period or the change against last year. A headline like "Revenue rose 12% against last year" then stays correct for whatever Metric you choose.

## Previews

Before you place a template, Ziffr draws a small **Preview**. Because a template has no Metrics of its own, its Preview uses **Sample Data**: made-up numbers that are the same for everyone and never come from your Workspace. A saved Widget's or a Metric's Preview shows your own data.

## Recipes

A **Recipe** is a ready-made analysis that runs with one click on the Analysis Canvas, such as "What drives Cost?". It picks the right method and settings for you.

Adding, running and importing Recipes, and saving or pinning one of the twelve paid questions as a widget, is part of the Founder, Team and Business plans and the Trial; a Recipe or saved result already in your Workspace stays readable (a saved result with its date) when the plan ends, and runs again when the plan returns.

## Themes

A **Theme** is not a starting point, but it decides how everything with numbers looks: colours, fonts, how cards are drawn, and what every slide shows, such as your logo, a footer and slide numbers. The team has one default Theme; a dashboard or deck can use another. Owners and Admins change Themes.
