# Writing an Analysis Recipe

You can make your own analysis, such as a three-month average or a list of unusual periods, and place it on a dashboard. Do this when the built-in questions and Widgets do not show what you need.

An **Analysis Recipe** is an Analysis written as steps of Ziffr's verified functions over the Metrics in its Slots. It holds no code, so every number it gives is one Ziffr computed and verified. You edit a short text file (JSON) and watch the drawing change; you write no program.

A recipe travels inside a **View Design**, the file that says how a widget is drawn. The exact formats are the JSON Schemas [`ziffr.analysis/1`](../reference/analysis-recipe.schema.json) and [`ziffr.analysis/2`](../reference/analysis-recipe-2.schema.json), and every function is in the [Calculation Catalogue](../reference/calculations.md#analysis-recipes) with its rule, reference implementation and tests.

## Who can do this

| Who | What |
| --- | --- |
| Owners and Admins | Add a recipe to the Workspace. |
| Plan at ziffr.net | Founder, Team, Business and the Trial include Analysis Recipes. Without one, a recipe stays in the Workspace and runs again when the plan includes it. |

## Add a ready-made recipe

This adds growth of Revenue in the Northwind demo.

1. Open the [Playground](https://app.ziffr.net/settings/library/playground).
2. In **Start from**, choose **Growth** under **Analysis Recipes**. You get a complete View Design with the recipe under `analysis`, and a drawing with Sample Data.
3. Change the text if you like. Each mistake is listed with its line; the drawing keeps the last version that passed.
4. Under **Drawn**, choose **My Metrics**, then **Revenue** under **Metric**. The widget shows Revenue, its growth and the average growth.
5. Choose **Add to the Workspace**. Ziffr says "Added to the Workspace" and everyone finds it in the Pool, ready to put on a dashboard.

**Start from** also offers moving average, linear trend, seasonality, unusual periods (z-score), correlation and share of a total.

## Write your own

1. In the Playground, start from **Growth** (step 2 above).
2. Replace the whole text with the design below, or edit it. It smooths a Metric over three periods and shows how the average grows. You can also save it as a file and choose **Upload**.
3. Check that it says "“Smoothed growth” passes the checks." Then draw it with your Metric and add it as above.

```json
{
  "format": "ziffr.view/1",
  "name": "Smoothed growth",
  "description": "Three-month average and its growth.",
  "kind": "metric",
  "slots": [{ "label": "Metric", "metrics": "one" }],
  "size": { "w": 6, "h": 6 },
  "analysis": {
    "format": "ziffr.analysis/1",
    "name": "Smoothed growth",
    "slots": [{ "label": "Metric" }],
    "steps": [
      { "id": "smooth", "fn": "movingAverage", "of": "slot1", "window": 3 },
      { "id": "grow", "fn": "growth", "of": "smooth" },
      { "id": "typical", "fn": "mean", "of": "grow" }
    ],
    "outputs": [
      { "step": "smooth", "label": "Three-month average", "unit": "metric" },
      { "step": "grow", "label": "Growth of the average", "unit": "percent" },
      { "step": "typical", "label": "Average growth", "unit": "percent" }
    ]
  },
  "parts": [
    {
      "mark": "plot",
      "axes": "regular",
      "marks": [
        { "mark": "line", "show": "values", "tone": "data" },
        { "mark": "line", "show": "recipe.smooth", "tone": "muted", "dash": true }
      ]
    },
    {
      "mark": "plot",
      "axes": "regular",
      "marks": [
        { "mark": "line", "show": "recipe.grow", "tone": "data" },
        { "mark": "rule", "show": "recipe.typical" }
      ]
    },
    { "mark": "text", "content": ["Average growth ", { "show": "recipe.typical" }] }
  ]
}
```

What the parts of the recipe mean:

- **`slots`**: up to four. A recipe reads them as `slot1` to `slot4` and nothing else: it cannot name a Metric.
- **`steps`**: up to twelve, in order. Each has an `id` (a letter, then letters and digits), a function `fn`, what it works on (`of`: a Slot or an earlier step), a second series (`with`) where the function takes one, and its parameter.
- **`outputs`**: up to six steps to show, each with a `label` and a `unit`: `metric` (the Metric's unit and decimals), `percent`, or `number` (two decimals).

## Draw it

The recipe's Slots are the design's first Metrics, in order, each as the widget shows it: by quarter when it is shown by quarter, as of its day in a Snapshot. Refer to an output as `recipe.` and the step id.

- Lines, bars and rules go inside a `plot` mark, which needs `axes`. A series can be a line or bars; one value can be a rule.
- A `text` mark writes a value in words (a series shows its latest value). A `polar` mark draws a series around a circle.
- A table from `bridge` is drawn by a `bridge` mark (the start, each part up or down, the end); a table from `effects` by a `range` mark (a bar from low to high with its middle value).
- Any other table, and a Takeaway, has no mark yet.

## The functions

| Function | Gives | Rule |
|---|---|---|
| `movingAverage` (`window` 2 to 60) | a series | The mean of the last n values, from the n-th on. |
| `difference` | a series | Each value minus the one before. |
| `growth` | a series | The change on the one before in %, none from 0. |
| `share` (`with`) | a series | The first series ÷ the second × 100, on the periods both have. |
| `linearTrend` | a series | The least-squares line through the values, at each period. |
| `slope` | a value | How much that line rises per period. |
| `mean` | a value | The mean of the values. |
| `standardDeviation` | a value | The sample standard deviation (n − 1). |
| `zScore` | a series | How many standard deviations each value lies from the mean. |
| `seasonalIndex` (`season` 2 to 53) | a series | Each value's place in the season against the mean of all, in %; needs two full seasons. |
| `correlation` (`with`) | a value | Pearson's r on the periods both have, at least six. |

Every function is exact on the values as they were sent: 0.1 + 0.2 is 0.3. A standard deviation or z-score is the square root of the double nearest to the exact square. A step that gives one value cannot feed a step that needs a series; the checks say so.

New functions come only with Ziffr itself, each with its row in the Calculation Catalogue, an independent reference and generated tests. A recipe can never add one.

## Format /2

`ziffr.analysis/2` is the format for recipes that use the newer Methods. Ziffr reads `/1` for ever, unchanged, and a recipe that needs nothing new may stay in `/1`; write `/2` when a recipe uses a function that only it has. A file in `/1` that names one of those functions is refused, and says which functions `/1` has.

What a step gives is one of four kinds, and each function says which kind it takes:

- a **series**: values by period;
- one **value**;
- a **table**: rows, each with a label and a number;
- a **fit**: what a fit step holds. A recipe cannot show a fit itself; it can only pass it to `importance`, or show its Takeaway.

```json
{
  "format": "ziffr.analysis/2",
  "name": "What goes with revenue",
  "slots": [{ "label": "Metric" }, { "label": "Compared with" }, { "label": "Held the same" }],
  "steps": [
    { "id": "lags", "fn": "laggedCorrelation", "of": "slot1", "with": "slot2", "maxLag": 3 },
    { "id": "usual", "fn": "usualRange", "of": "slot1" },
    { "id": "model", "fn": "fit", "of": "slot1", "drivers": ["slot2", "slot3"] },
    { "id": "shares", "fn": "importance", "of": "model" },
    { "id": "push", "fn": "effects", "of": "model" }
  ],
  "outputs": [
    { "step": "lags", "label": "By delay", "shows": "table" },
    { "step": "shares", "label": "Shares", "shows": "table" },
    { "step": "push", "label": "Effects", "shows": "table" },
    { "step": "usual", "label": "Usual", "shows": "takeaway", "title": "What is usual" },
    { "step": "model", "label": "What moves it", "shows": "takeaway", "note": "Worked out from the history." }
  ]
}
```

To draw it, put it under `analysis` in a design with three `slots` and `{ "mark": "range", "show": "recipe.push" }` as a part. With Revenue, Marketing spend and New customers it draws each driver's effect with its range. All its Metrics must be kept by the same period; otherwise the widget says that they are "kept by different periods" and asks you to show them by the same period first.

The functions of `/1` are all there, and these are new:

| Function | Takes | Gives | Rule |
|---|---|---|---|
| `changes` | a series | a series | Each value's change on the period before. |
| `detrended` | a series | a series | Each value less the series' own straight-line trend. |
| `quantile` (`percent` 1 to 99) | a series | a value | The percentile, by interpolating between neighbours (type 7). |
| `spearman` (`with`) | two series | a value | Rank correlation; none without six pairs or for a series that does not change. |
| `partialCorrelation` (`with`, `controls` 1 to 4) | series | a value | The link of the first two with the others held the same. |
| `laggedCorrelation` (`with`, `maxLag` 0 to 6) | two series | a table | A row for each delay: "Same month", "1 month later", …, each with its r. |
| `usualRange` | a series | a table | Usual low, lower quartile, median, upper quartile, usual high. |
| `fit` (`drivers` 1 to 6) | series | a fit | The target (`of`) and its drivers, each effect with the others held the same. |
| `importance` | a fit | a table | Each driver's share of what the fit explains; the shares add up to 1. |
| `effects` | a fit | a table | Each driver's effect with its 80 % range ("likely between"), as the fit gives them. |
| `bridge` (`parts` 1 to 6) | a Slot and Slots | a table | What each part contributed to the change of the whole from its second latest period to its latest, exact: the start, each part by size, what the parts leave out, and the end. The whole and the parts must be Slots; two periods that do not follow one another give no bridge, in words. |

Each is the Method of the same name in the [Methods guide](methods.md), with its minimums and its refusals: where a Method has no answer for the data, a value is empty, a table has no rows, and a Takeaway says in words what is missing. A change too large to be a number is left out of a series, as everywhere in the library.

**Outputs.** Each output says what it `shows`: `series`, `value`, `table` or `takeaway`. A series or a value also names its `unit` (as in `/1`); a table or a Takeaway has none. A Takeaway can be asked for from `spearman`, `partialCorrelation`, `laggedCorrelation`, `usualRange` and `fit`, and is the Method's own: its sentence, strength, range, cautions and footer are written by Ziffr, in the same words as in the Analysis Canvas, and a recipe adds only a `title` and a `note` in plain text. A Takeaway names Metrics and their units, so it is worked out from Slots, not from another step. A Takeaway always uses the Method's own settings (a lagged correlation Takeaway looks at all six delays, so it needs `maxLag` 6), and compares two Metrics that both grow by their changes, as everywhere.

## Limits

| What | At most |
| --- | --- |
| Slots, steps, outputs | 4, 12, 6 |
| Controls, drivers, parts | 4, 6, 6 |
| Inputs named across all steps, fits | 40, 2 |
| File size, depth | 32 KiB, 6 levels |
| Title, note | 60 and 200 characters, plain text |
| Values read of each Slot | the latest 120 |

- Metrics of different periods are not compared: every output says to show them by the same period.
- A series with more than 40 decimal places, or a value above 100,000,000,000,000,000,000, is not worked out, and neither is a series that spreads more than 1e30 between its largest value and its smallest that is not 0. This holds for a Slot's values and for what a step makes of them; every output that depends on it says so in words.
- A run has a fixed work budget, counted from the steps and the length and width of the series (never the clock), so the same recipe on the same data stops at the same step everywhere; later steps, and any Takeaway, say that the recipe asks for too much. A long series, several drivers and Takeaways cost the most. A recipe's budget is 12,000 units; all recipes drawn on one page share 50,000. Once the page has spent its share, later widgets say "Too much analysis on this Dashboard to work out at once: open the widget on its own."

## What a step costs

A step is charged in work units. A unit is about 10 microseconds of one core.

 At 120 values of 6 digits or fewer at one scale (the numbers are exact, so wider numbers cost more: the work grows with (digits ÷ 6)², and a step made of a wide series is charged at its width). Measured on a laptop under load, so the times are on the high side; a calibration check (`recipe-calibration.test.ts`, run with `RECIPE_CALIBRATION=1`, not part of the normal run because wall-clock times are noisy) fails if any kind takes more than three times the median microseconds per unit; run it when a step or the budget changes.

| Kind | Units charged (n values) | Measured |
|---|---|---|
| `changes`, `movingAverage`, `quantile`, `bridge`, `effects`, and every other step of `/1` | n | about 1 ms |
| `detrended` | 5n | about 5 ms |
| `spearman` | 2n | about 1.5 ms |
| `laggedCorrelation` | n × (delays + 2) | about 6 ms at 6 delays |
| `partialCorrelation` | 1.5n × (controls + 2) | 2 to 6 ms at 2 to 4 controls |
| `fit` | 1.5n × (drivers + 1)² | 6 ms with 1 driver, 15 ms with 3, 65 to 85 ms with 6 (importance included) |
| Takeaway of `spearman` | 5n | about 4 ms |
| Takeaway of `laggedCorrelation` | 55n | about 65 ms |
| Takeaway of `partialCorrelation` | 9n × (controls + 1)² | about 85 ms at 2 controls, about 200 ms at 4 |
| Takeaway of `usualRange` | 83n | about 100 ms |
| Takeaway of `fit` | 10n | about 14 ms |

## Comparing two series

`spearman` and `laggedCorrelation` compare two series by their changes where both grow, and by value otherwise, the same rule as their Takeaway; the output names the basis ("compared by change, growth removed"). `partialCorrelation` compares by value, as its own Takeaway says. Two series that grow by exactly the same step each month have no change to compare, and say so.

## What a Takeaway or table may show

A table's rows and a Takeaway's `title` and `note` come from the recipe's author, so they are shown in a plainly separate note style, never beside or in place of Ziffr's own sentence, strength word or footer. A `bridge` or `range` mark draws the output's label as a small muted caption apart from the figures Ziffr writes. A table that cannot be drawn honestly (a low end above its high end, a middle value outside its range, a value that is not a number, more than 12 rows, no start or end) is refused in words, never drawn.

## What Ziffr refuses

Everything a View Design's checks refuse, and also: a function the library does not have, a missing or extra parameter, a step that reads a later step or a Slot the recipe does not have, two steps with one name or a step named like a Slot, a value where a series belongs, and an output of no step. A recipe file is at most 32 KiB.

In `/2` also: an input of the wrong kind (a value where a series belongs, a table where a fit does), a list with a name twice, an output that does not match what its step gives, a Takeaway of a function that has none or of one that works on another step, a `unit` on a table or a Takeaway or none on a series, and more than 40 inputs or 2 fits.

## From the method picker

A result of some questions on the Analysis Canvas can be downloaded as a recipe with its Slots left open: rank correlation (**Do A and B rise and fall in step, whatever their size?**), partial correlation, lagged correlation, the usual range and **What moves B?**.

1. On [Analyze](https://app.ziffr.net/analyze), add Revenue, choose **Pick a question**, then _What is usual for Revenue? Is this value unusual?_, then **Work it out**.
2. Choose **Download as Analysis Recipe**. You get a file such as `usual.analysis.json`: a format /2 recipe with one step and one Takeaway output.
3. The file is the recipe only, and the Playground takes a View Design. Start from **Growth**, replace the whole `analysis` object with the file's content, give the design the same number of `slots`, and let `parts` draw what it can (a plot of `values`, say).
4. When the design passes the checks, choose **Add to the Workspace**. A design does not draw a Takeaway yet, so the widget shows what its `parts` draw.

## Forecast and correlation

The **Correlation** recipe is the same Pearson's r the Correlation Analysis computes. The Correlation, Correlation matrix and Drivers widgets stay built in: before computing r, they combine a Metric of a shorter period to the other's longer period by its Aggregation, which is not a step on a series. The **Forecast** stays built in too: Holt's method smooths each value into the next, which no composition of these functions writes exactly.

## Related

- [Ask your numbers a question](../user-guide/22-ask-your-numbers-a-question.md)
- [Methods guide](methods.md)
