<!-- part: Start here -->
<!-- covers: packages/core/src/templates.ts, packages/core/src/packs.ts, packages/core/src/pack.ts, packages/core/src/workflow-templates.ts, packages/core/src/dashboard-templates.ts, packages/core/src/deck-templates.ts, packages/core/src/widget-templates.ts, packages/core/src/standard-themes.ts; terms: Starter Kit, Slot, Placeholder, Recipe, Theme -->
# Templates: starting points

Here you find the ready-made starting points for Metrics, widgets, dashboards, decks and Workflows. Use one when you do not want to begin with an empty page.

You always get your own copy. Changing or deleting the starting point later does not change what you already made.

| You want to | Use | Where |
| --- | --- | --- |
| Add a set of things for your kind of work | A **Starter Kit** | **From a Starter Kit…** |
| Describe a common number | The **Metric Catalog** | New metric, **an example** |
| Draw one number | A **Widget Template** | A dashboard you are editing |
| Build a whole dashboard | A **Dashboard Template** | New dashboard, **A template** |
| Start a deck | A **Deck Template** | Decks page, **From a Deck Template** |
| Set up asking and checking | A **Workflow Template** | Workflows page, **New from a template** |

## Add a Starter Kit

A **Starter Kit** is a file of ready-made things for a Workspace. It can hold Metric Catalog entries, Dashboard, Widget and Deck Templates, View Designs, Analysis Recipes, Workflow Templates and looks. It holds no code.

1. Open [Workspace, Settings, Starter Kits](app:/settings/starter-kits). Owners and Admins also find it where they make a Metric (**a Starter Kit**), a dashboard, a deck or a Workflow (**From a Starter Kit**, or **Start from a Starter Kit** on an empty page).
2. Find a Starter Kit for your work, for example **Sales forecast**. You can preview it with made-up numbers first.
3. Choose **Use this Starter Kit** and follow the steps. Nothing is sent to anyone until you confirm.

Adding a Starter Kit copies its things into the Workspace. It makes no Metric until you set one up. Owners and Admins add Starter Kits. See [Starter Kits](23-starter-kits.md).

## Start a Metric from the catalog

The **Metric Catalog** is a list of ready-made Metric descriptions, grouped by area: Finance, Sales, Customers, Marketing, Product, Operations, Support, People and E-commerce, with a second tab for personal numbers. Each entry says what the number means, its unit, how often it is counted and whether higher or lower is better. Many also come with a target range.

1. Open [Metrics](app:/metrics) and choose **New metric**.
2. Type a name, or choose **an example** under "Start from:".
3. Pick an entry, for example "Monthly recurring revenue".
4. Change anything you like, press **Next** twice and choose **Save and send**.

The new Metric is yours and has no link back to the catalog. Ziffr uses your **Workspace Profile** (industry, who you sell to) to offer the entries written for your kind of business.

## Widget Templates

A **Widget Template** is a starting point for one widget: a way of drawing a number, its settings, and an open place for the Metric. Open a dashboard, choose **Edit**, then **Add widget**, and pick one of the templates.

Ziffr ships these.

| Group | Widget Template | Shows |
| --- | --- | --- |
| Numbers | Number | The latest value and its period, no trend |
| | Number + sparkline | The latest value, its change and a small trend |
| | Line chart | The trend with its target band and, if you like, a forecast |
| | Bars per period | One bar per period, coloured by target |
| | Gauge vs. target | Where the latest value sits against the target |
| | History table | The last values as a list |
| | Stacked bars over time | One stacked bar per period, showing how a Breakdown changes |
| | Pareto | A Breakdown's rows from largest to smallest, with the running share |
| | Bump chart | How the order of a Breakdown's rows changes over time |
| | Heatmap | A grid of periods shaded by value, for weekdays and seasons |
| | What is usual? (histogram) | How many periods fall in each range of values, where the latest one sits and what is usual |
| | Is it unusual? | A line with its usual range as a band |
| | Step by step (funnel) | Two to eight Metrics as bars under each other, in the order you pick them |
| | By start period (Cohort Grid) | A grid: start period down the side, periods since the start across |
| Analyses | Forecast | The trend a few periods ahead |
| | Correlation | Whether two Metrics move together |
| | Correlation matrix | Every pair of several Metrics at once |
| | Drivers | Which Metrics move most with this one |
| | Progress against target | Each Metric's latest value against its target, one compact bar each. The default for a list of Metrics |
| | Against the Target | A bullet chart: each Metric a row, its latest value as a bar, its Target Range as a band and the end of its forecast as a diamond with period and value. Choose it over Progress against target when the forecast matters |
| | Scoreboard | Several Metrics in one table: latest value, change, status and a small trend |
| | Slope chart | Who rose and who fell between two moments |
| | Against target | A Metric against its target: added up over the year where it adds up, else the latest value |
| Findings | Ranked bars | A Breakdown, largest first, one row highlighted |
| | Part of the whole | How a Breakdown divides the total |
| | 7 in 10 | The largest share as ten figures |
| | Annotated line | The trend with callouts at moments that matter |
| | Composed | One or more panels in a frame: period bars, bridges, small multiples |
| View Designs | View Design | A View your Workspace or a Starter Kit added, drawn the way its design says. Offered where the Workspace has one |

Templates marked for a Breakdown are offered only for a Metric that has one. Some need more data:

| Template | Needs |
| --- | --- |
| What is usual? | At least 8 periods of values in one unit and one period. With fewer it says so. A note says how many bins and by which rule, and **Every range in words** lists each |
| Is it unusual? | One Metric with at least 8 periods of values that are not all the same and have few gaps. Values outside the band get a ring and a triangle with period and value. The stretch since a change Ziffr finds is shaded |
| Step by step | Metrics with the same unit and period, each used once. Every bar shows the value for the latest period they all have, its share of the first step and the drop from the step before. The Metrics can each be used once; otherwise it says why and draws nothing. A step you may not see is left out and marked "not available to you", without name or value |
| By start period | A Breakdown with one row for each start period, labelled like 2026-01 or 2026-Q1. Each cell shows its value and, after the first, its share of the row's first value. A start with no row in a period stays blank, never 0. If the labels are not periods, it names them and draws nothing. It scrolls sideways inside its card on a phone |
| Against the Target | A Target Range draws a band. Without one the bar stands alone and says "No Target Range". With fewer than 4 values it has no forecast. Status against a target in Scoreboard uses the Target Series, else the Target Range |

A dashboard also offers the [Note widget](17-dashboards.md#note-widget) for your own words. It is not a template, and templates keep no notes.

### Save a widget as your team's template

1. Open a dashboard, for example "Monthly overview", and choose **Edit**.
2. Open the **⋯** menu of the widget, for example Revenue, and choose **Save as…**, then **Template…**.
3. Give it a name, such as "Revenue headline". The words and annotations of the widget are kept. Each Metric becomes an open place (a Slot) that the next person fills.
4. Choose **Save template**. You find it under **The team’s templates** in **Add widget**.

Everyone in the team can use it. Only the person who saved it can change it.

## Dashboard Templates

A **Dashboard Template** is a whole dashboard with its widgets, layout and words, and the Metrics left open.

1. Open [Dashboards](app:/dashboards) and start a new dashboard.
2. Choose **A template** and pick one, for example **Weekly check-in**.
3. Pick a Metric for each open place, once. For the Northwind "Sales monthly" example that could be Revenue, Gross margin, New customers and Churn rate. If the Metric does not exist yet, choose **New Metric** under that place (see below).
4. Name the dashboard and choose **Create dashboard**.

The preview in the list is drawn with made-up numbers. Ziffr ships eight templates.

| Template | Gives you |
| --- | --- |
| Overview | Four numbers at a glance, the first two also as trends against their targets |
| One metric in depth | The latest value, its target, trend, periods, history and a forecast |
| Two metrics side by side | Two Metrics next to each other, and whether they move together |
| Scorecard | Six Metrics as gauges against their targets |
| Trends board | Four trends against their targets, and the first one forecast. For a weekly or monthly review |
| Target tracker | Three Metrics, each as its latest value and its periods coloured by whether they were on target |
| Weekly check-in | Four numbers with their change since last period, and the last values of the first two |
| Board pack | A written Finding on the first Metric (change on last year) and an annotated trend for the second |

### Create a Metric while you choose

Under each open place there is **New Metric**, so you can start without a single Metric.

1. Choose **New Metric**, type its name and press Enter or **Create Metric**.
2. The new Metric is chosen in that place. Your template, the name you typed and your other choices stay.

Only the name is asked. Everything else is as for any new Metric: monthly, no unit. Nobody is asked for its numbers until you say who, on the Metric. The same button is in the window for using a widget template, in a widget's **Metrics…** (the new Metric also joins the [Metric set](17-dashboards.md#the-metric-set)) and in **From a Deck Template**. It is not there for a Guest or in the demo, nor where only Ratings or only Metrics with a breakdown fit.

### Save a dashboard as a template

You can do this when you may change the dashboard and you see every Metric on it.

1. Open the dashboard, for example "Monthly overview".
2. Open the dashboard's **⋯** menu and choose **Save as template**.
3. Name it and name each open place, so others know which number goes in.
4. Choose **Save template**. Anyone in the Workspace can start a dashboard from it.

In the demo, where visitors may change it, you can start from templates and save your own with a short name and plain words. Every visitor sees what you save, and it is gone when the demo starts fresh.

## Deck Templates

A **Deck Template** is a whole deck with the Metrics left open. It lists the slides that [Ziffr makes](20-decks-and-themes.md#making-a-deck). You get one from a Starter Kit, or you save a deck as one.

### Start a deck from a Deck Template

1. Open [Decks](app:/decks) and choose **From a Deck Template**. The button appears once a template exists.
2. Pick a template and a Metric for each of its places. One choice fills every slide that needs it.
3. Name the deck and choose **Create deck**. If Ziffr had to leave a slide out, it tells you which and why.

### Save a deck as a Deck Template

1. Open the deck, open its **Export** menu and choose **Save as Deck Template…**. The deck must be saved.
2. Name the template and its places. You can keep your headlines and the numbers and names typed into the words. Answers are never kept.
3. Save the Deck Template. Everyone in the team reads the names of the places.

Templates saved from decks of the old slide editor stay usable: Ziffr makes its own slides about the Metrics you pick. In the demo you may start a deck from a template but not save one. See [Saving a made deck](20-decks-and-themes.md#saving-a-made-deck-as-a-deck-template).

## Workflow Templates

A **Workflow Template** holds a Workflow's Due Date, steps and reminders, with the people left open.

### Save a Workflow as a template

1. Open [Workflows](app:/workflows) and open the Workflow, for example "Monthly finance close".
2. Choose **Save as template…** and name it.
3. Choose **Save Workflow Template**. Only you can change it, and everyone on the team can use it.

It keeps the words of checklist items with their day and Due Date. It does not keep Approvers, the people a checklist item goes to, the Group that reads it or the person who ticks it off. Items you may not read, and items kept to a Group, stay behind.

### Start a Workflow from a template

1. On the Workflows page, choose **New from a template**. It appears once a template exists.
2. Pick the template, give a name, and choose each Approver. You can also name a Stand-in for when they are Away.
3. Choose **Create Workflow**, then check the people in the checklist items.

Workflow Templates are not available in the demo. See [Workflows and approvals](13-workflows.md).

## How places and words get filled

A template never contains your numbers.

- **Slots** are the open places you fill with a Metric. One Slot can fill several widgets, so picking "Revenue" once puts it everywhere it is needed.
- **Placeholders** are words filled from your data, such as the Metric's name, the latest period or the change against last year. A headline like "Revenue rose 12% against last year" stays correct for the Metric you choose.
- A **Preview** of a template uses **Sample Data**: made-up numbers, the same for everyone, never from your Workspace. The Preview of a saved widget or a Metric shows your own data.

## Recipes

A **Recipe**, or Analysis Recipe, is an analysis that a person writes or adds to the Workspace and then runs. The ready-made questions on the Analyze screen, such as "What moves Revenue?", are analyses, not Recipes. Recipes are kept under [Workspace, Library](app:/settings/library). Owners and Admins write them in the Playground there.

Writing, adding, running and importing Recipes, and saving or pinning one of the twelve further questions as a widget, needs the Business plan or the Trial. Forecast and correlation Widgets need the Team or Business plan, or the Trial; drivers and matrix Widgets need Business or the Trial. After a plan ends, a Recipe or saved result stays readable (a saved result with its date) and runs again when the plan returns. See [Analyze](19-analyze.md#analysis-recipes).

## Looks

A **Theme** is not a template, but it decides how everything with numbers looks: colours, fonts, cards, and the logo, footer and slide numbers on slides. On screen it is called **App Content**. The team has one default, and a dashboard or deck can use another. Owners and Admins change it under [Appearance](app:/themes). See [Decks and Themes](20-decks-and-themes.md#the-app-content-page).

Related: [Starter Kits](23-starter-kits.md), [Dashboards](17-dashboards.md), [Decks and Themes](20-decks-and-themes.md), [Workflows and approvals](13-workflows.md).
