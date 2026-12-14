# 0117: Six new chart types: control chart, histogram, bullet, bridge, funnel and Cohort Grid

**Status:** accepted, 2026-12-14 (owner decisions recorded in [Decisions](#decisions-owner-2026-12-14)). Owner decision of 2026-12-14: yes to all six. Builds on spec 0024 (View Designs), spec 0041 (the Method picker) and spec 0116 (free and paid Analyses). Docs only: no code in this change.

## Why

Ziffr draws a Metric as a number, a line, bars, a gauge and a few more. Four questions people ask of their numbers have no chart that answers them in one look: "Is this value unusual?", "What is usual for it?", "Are we on the way to the Target?" and "Where do we lose people between steps?". A fifth, "Why did it change?", has a chart (the Bridge) that is only reachable from the picker. This spec adds what is missing and says honestly what the data can give today.

## The six, one by one

All six follow the rules below. Each is a View Design (a file, spec 0024) drawn by Ziffr's own renderer; the core works out every figure and word, the web file only places them.

**1. Control chart.** Question: "Is this value unusual?" and "Did something change?" Reads one Metric's values for its Period and its usual range (the `usualRange` Method behind "usual"; at least 8 periods). Draws the line, the usual range as a band, and each value outside it as a larger ring with a symbol and its period and value written beside it (never colour alone). The stretch the `changePoint` Method finds is shaded; where it finds none, nothing is shaded. Nothing else is marked: no classic run rules, the chart never adds a rule of its own. No new maths.

**2. Histogram.** Question: "What is usual for it?" Reads the same series (at least 8 values), sorts it into equal bins (one rule in the core sets the number; the text alternative names it), draws one bar per bin with its count, marks the bin that holds the latest value ("latest: 412") and brackets the usual range. An empty bin is drawn as an empty slot, so the shape is true. No new maths beyond counting.

**3. Bullet chart.** Question: "Will we reach the Target?" and, in a row, "Where does each stand?" One bar per Metric: the latest value as the bar, the Target Range as a band behind it, the forecast end (if the Metric has a forecast) as a labelled tick. Reads a Metric, its Target Range or Target Series and optionally the forecast, as the `progress` mark does today, but with the range, the forecast and the scale. Without a Target Range it draws the bar alone and says "No Target Range". It is **added** as another scoreboard row design next to the existing `progress` design, which stays and stays the default (decision 4).

**4. Bridge (the owner's "waterfall").** Checked: the `bridge` mark (`apps/web/src/views/design-bridge.tsx`, figures from `packages/core/src/mark-figures.ts`) already draws a true waterfall: a start level, one floating step per row going up (solid) or down (hatched, with its minus), a "rest" step for what the rows leave out, and an end level, drawn to scale from 0. It is not plain bars. What is missing is the way in: no Widget Template draws it (`widget: null` for `bridge` in `packages/core/src/method-picker.ts`), so it is seen only as the result of "Why did it change from last period?". The work is a template (a Metric with a Breakdown, this period against the one before) and a phone and colour-blind check. The word stays **Bridge** everywhere: the glossary lists "Waterfall" under Avoid.

**5. Funnel.** Question: "How many are left at each step, and where do we lose most?" Smallest model that works today: **an ordered list of Metrics** in one Slot ("several, in order"), in one Unit and one Period, each step's value for the chosen period (default: the latest period all of them have). The order is the Slot's order, set by the person; Ziffr never guesses it. A Breakdown cannot do it: its rows are unordered labels of one observation (they may have parents, but no order). Draws one bar per step with its value, its share of the first step and the drop to the next ("-35 %, 120 lost"). A step larger than the one before is not a funnel: the chart says so ("Won is larger than Deals") and draws no drop. The Metrics are picked in order when the widget is placed. **Restrictions are listed with the chart**, not hidden in docs: the widget setup says "Steps must use the same unit and period", and when a step does not fit the chart's own footer names it and why. **New concept:** a **Funnel** (an ordered list of Metrics in one Unit and Period, shown step by step); the ticket that builds the chart adds its glossary term. No new table; the order lives in the design's Slot and the widget's settings.

**6. Cohort Grid.** Question: "Of those who started in January, how many are still here in March?" Smallest model: **a Breakdown whose labels are start periods.** One Metric ("Active customers"), one observation per period, and in each observation a Breakdown with one row per start period (label "2026-01", value: how many of that start are active in this period). The data model holds this today. The grid is rows (start period) by columns (period); each cell is the value or, by choice, its share of the row's first cell. A missing cell stays empty. **Not there today:** a check that the labels are periods, and anything that builds the rows from Customers or events; the chart only reads what a Breakdown holds, so a Metric File or a Connector must put the rows there. **Restrictions are listed with the chart:** it needs a Breakdown whose labels are periods; when the labels are not, the chart says so ("Needs a Breakdown whose rows are start periods, like 2026-01") instead of guessing. **New concept:** a **Cohort Grid** (the name is decision 2; the ticket that builds the chart adds the glossary term). The glossary lists "cohort" under Avoid for Look-alike and Peers; those stay.

## Rules for every chart

- **Only what the numbers say.** Every figure and word is made in the core (like `heatmap-grid.ts` and `progress-bars.ts`). No smoothing, no invented bins, bars start at 0.
- **Method suitability.** Too few values: the chart is not drawn and says why in one plain line, as the Methods do ("Needs at least 8 periods of values; Visits has 5"). Control chart and histogram: 8 (the `usualRange` minimum); funnel: 2 steps with a value; Cohort Grid: 2 start periods and 2 periods; bullet: one value; Bridge: a Breakdown for the latest period and the one before.
- **Not by colour alone.** Out-of-range values are rings with text; Bridge falls are hatched (already so); the funnel's drop is written; every cohort cell writes its value and lightness means only "higher", like `design-heatmap.tsx`; the bullet's forecast is a tick with a label. Colours come from Theme tokens, so light and dark both work; each chart is checked in both.
- **Text alternative.** One sentence with every number on the picture (`role="img"` and `aria-label`), as the Bridge has.
- **Restrictions are shown with the chart.** What a chart needs (same unit and period for a Funnel, a Breakdown of period labels for a Cohort Grid, at least 8 periods for the control chart and histogram) is written on the widget's setup and in the chart's own note when something does not fit, never only in documentation.
- **Visibility.** A chart reaches only the Metrics in its own Slots, which the person may see; a value that may not be shown reads "not available".

## On a phone (390 and 320 wide)

Per `docs/guides/phone-screens.md`: no sideways page scroll, plain words, nothing only on hover (every value is written; a tap on a bar or cell opens its words in a panel with 44 px taps).
- Control chart and histogram: a full-width card; the line keeps at most 24 points and says where earlier values are; histogram bins at most 12 at 390 and 8 at 320 (one function of the width).
- Bullet: one row per Metric, label above, bar full width, values under it; the list scrolls the page.
- Bridge: at most 8 steps, more grouped into "others" by the existing rule; names break into 3 lines (`label-fit.ts`).
- Funnel: full-width bars one under the other, the drop written beside each; nothing is cut.
- Cohort Grid: the one chart wider than the screen. It scrolls sideways **inside its own card**, first column (start period) fixed, cells 44 px, with the line "Swipe for later periods". The page never scrolls sideways.

## Where each plugs in

| Chart | View Design (in `packages/core/src/view-designs/`) | Widget Template | Analysis entry |
|---|---|---|---|
| Control chart | `control.json`, new mark `control` | "Is it unusual?" | `usual`, `change-point` |
| Histogram | `histogram.json`, new mark `histogram` | "What is usual?" | `usual` |
| Bullet | `bullet.json`, new mark `bullet` | "Against the Target", scoreboard row | `reach-target`, the scoreboard |
| Bridge | `bridge.json` (the mark exists) | "What changed?" | `bridge` |
| Funnel | `funnel.json`, new mark `funnel` | "Step by step" | none |
| Cohort Grid | `cohort.json`, new mark `cohort` | "By start period" | none |

A new mark is an addition to the View Design format (files made before it still load) with a checker test per wrong shape, as the existing marks have in `view-design.test.ts`. Each chart works wherever a widget does: dashboards, Snapshots, View Links, decks and the PowerPoint export.

## Free and paid

The chart types are View Designs and Widget Templates and are **free everywhere**: nobody needs a plan to put any of the six on a dashboard from their own Metrics. A chart drawn **as the result of one of the twelve paid Analyses** (`change-point`, `bridge`) follows that Analysis's gate (`analyses_paid`, spec 0116); the free `usual` and `reach-target` draw theirs free. **No new gate.** Note for the 0116 work: the drawing files stay in the open `apps/web/src/views/` because a free template uses them; only the Analysis run moves into `ee/analyses/`.

## Build order and tickets

Small tickets, one pull request each. **A** = touches Analyze files (`packages/core/src/method-picker.ts`, `analysis-picker.ts`, `apps/web/src/views/takeaway-host.tsx`, the picker UI): the session that owns Analyze should take these. **P** = needs a look on a phone in a real browser (390 and 320, light and dark).
1. Control chart core: figures and suitability from `usualRange`, tests.
2. Control chart mark, design, template, golden drawings. **P**
3. Histogram core: bins, counts, words.
4. Histogram mark, design, template, drawings. **P**
5. **A.** Plug the control chart and histogram into `usual` and `change-point` (the `widget` field and the Takeaway card).
6. Bullet: core figures, mark, design, template, drawings, added as a scoreboard row design beside `progress` (which stays the default). **P**
7. **A.** Plug the bullet into `reach-target` (today `widget: "forecast"`).
8. Bridge template for a Metric with a Breakdown, and the phone and colour-blind check of the existing drawing. **P** **A** for the `bridge` entry.
9. Funnel: glossary term, mark, design, template, step order in the Slot, the restrictions on the setup and in the footer. **P**
10. Cohort Grid: glossary term, figures from a Breakdown, mark, design, template, the Breakdown-shape message. **P**

Control chart and histogram first: the same data as today, no new maths. Then bullet and the Bridge check. Funnel and Cohort Grid last, since each brings a concept. **No security review is needed** for any ticket: every chart reads only the Metrics in its Slots through the existing core loaders and adds no way to see or change anything. A ticket that changed what a chart may read would need one.

## Tests

- **Golden drawings** in `apps/web/src/views/__drawings__/`, each case added to `drawings.test.tsx`: `control`, `control-none-outside`, `control-short`; `histogram`, `histogram-one-bin`, `histogram-short`; `bullet`, `bullet-no-target`, `bullet-many`; `bridge`, `bridge-down`, `bridge-zero-step`; `funnel`, `funnel-larger-step`, `funnel-one-step`; `cohort`, `cohort-gap`, `cohort-share` (each a `.txt` file).
- **Suitability:** per chart, too few values draw the plain line and no picture; a test that the minimum equals `minimumPeriods("usualRange")` for the first two.
- **Core:** a unit test per figures file (bins add up to the number of values; a drop is the true difference; a cell equals its Breakdown row). Database tests only where a loader changes.
- **Checker:** a wrong-shape case per new mark in `view-design.test.ts`. **Phone:** both widths, light and dark, by hand in each **P** ticket.

## NOT in scope

Box plots, scatter with a fitted line, sankey, maps, any new Method or maths, a chart editor with free axes, building cohorts from Customers or events (the grid reads a Breakdown only), changing which Analyses are paid, a funnel read from a Breakdown's parent rows.

## Decisions (owner, 2026-12-14)

**Decided 2026-12-14**, each as recommended except where noted:

1. **Funnel data.** A Funnel is an ordered list of existing Metrics, one per step, picked in order when the widget is placed. No new table. Every step must share unit and period; these restrictions are listed with the chart (on the widget setup and in the chart's own footer or note when something does not fit), not hidden in docs.
2. **The name.** The chart is called **Cohort Grid**. No plainer alternative name is used. The glossary term is added by the ticket that builds the chart, and the Avoid lines for Look-alike and Peers stay.
3. **Where cohort rows come from.** Only from a Breakdown whose labels are periods. A Metric File may learn to write one later. The restrictions (the shape of Breakdown it needs) are listed with the chart, and the chart says so instead of guessing.
4. **Bullet versus `progress`.** Changed from the recommendation: the bullet is **added** as another scoreboard row design alongside `progress`, which stays. The default is unchanged.
5. **Control-chart rules.** The chart marks only values outside the usual range (a dot plus a symbol, not colour alone) and shades the stretch the `changePoint` Method finds. No classic run rules.
