# Methods

Look up what a Method does, what it needs and when to trust it. Read this before you act on a result, or when Ziffr gives a refusal instead of a number.

A **Method** is one calculation in Ziffr's library, such as a correlation or a forecast. You meet most Methods as questions on [Analyze](https://app.ziffr.net/analyze).

## Run a Method

1. Open [Analyze](https://app.ziffr.net/analyze).
2. Choose **Add a Metric** and press **+** beside each Metric you want to ask about.
3. Choose **Pick a question** and choose the question. One that does not fit what is on the canvas is greyed and says why.
4. Choose the Metric or Metrics in the fields, fill in any value the question asks for, and choose **Work it out**.
5. Read the answer under the canvas. **Show the numbers** lists what it rests on; **Save as widget** keeps it.

**Example.** In the Nordwind Demo, add Revenue and Orders and choose **Does A move with B?** (it reads "Does Revenue move with Orders?"). Ziffr answers "Yes, they move together", "Not very sure", and says Revenue and Orders tend to move together over 41 months (strong). The demo's values move with the calendar, so your numbers may differ.

| Plan | Questions on Analyze |
| --- | --- |
| Team | **Where is it heading?**, **Will we reach the Target?**, **What is usual for it?**, **Does A move with B?** |
| Business and the Trial | All sixteen |
| Free and Founder | None |

## Find a Method

| You want to know | Read | Question on Analyze |
| --- | --- | --- |
| Do two numbers move together? | [Correlation](#correlation) | Does A move with B? |
| Which pairs among several move together? | [Correlation matrix](#correlation-matrix) | How do these Metrics move together? |
| Which numbers move with this one? | [Drivers](#drivers) | Drivers widget |
| Do they move in the same order, even with far-off values? | [Rank correlation](#rank-correlation) | Do A and B rise and fall in step, whatever their size? |
| Do they still move together with a third held the same? | [Partial correlation](#partial-correlation) | Do A and B still move together when C is held the same? |
| Does one move some periods after the other? | [Lagged correlation](#lagged-correlation) | Does A come before B? By how long? |
| What is usual for this number? | [Quantiles and the usual range](#quantiles-and-the-usual-range) | What is usual for it? Is this value unusual? |
| How much do the largest rows make up? | [Share of the largest rows and Pareto](#share-of-the-largest-rows-and-pareto) | How much do the biggest rows make up? / Which few rows make up most of it? |
| What made up the difference between two values? | [Bridge](#bridge) | Why did it change from last period? |
| Where is it heading? | [Seasonal forecast (Holt-Winters)](#seasonal-forecast-holt-winters) | Where is it heading? |
| How well did earlier forecasts do? | [Track record](#track-record) | Part of the forecast |
| What is the chance of reaching a Target? | [Reach chance](#reach-chance) | Will we reach the Target? |
| Which numbers together move this one? | [Multiple fit (What moves B?)](#multiple-fit-what-moves-b) | What moves B? |
| Which of them counts most? | [Importance](#importance) | No question of its own |
| What would it be at these values? | [Predict](#predict) | No question of its own |
| What would the others need to be? | [Needs (What does B need?)](#needs-what-does-b-need) | What does B need to reach a value? |
| What if one number changes? | [What-if chain (What if A changes?)](#what-if-chain-what-if-a-changes) | What if A changes? |
| Has a link started or stopped? | [Heads-ups: moving together and stopped moving together](#heads-ups-moving-together-and-stopped-moving-together) | Heads-ups |
| Has one number changed direction, or is it unusual? | [Heads-ups about one Metric: change of direction, Target out of reach, unusual for the season](#heads-ups-about-one-metric-change-of-direction-target-out-of-reach-unusual-for-the-season) | Heads-ups |
| Did it change after something we did? | [Before and after](#before-and-after) | Did it work? |
| When did the numbers change? | [Change point](#change-point) | Did something change, and when? |
| Do the ups and downs carry over? | [Ups and downs that carry over](#ups-and-downs-that-carry-over) | A caution on other results |
| Where do we stand among others? | [Where does each stand? (Peer standing)](#where-does-each-stand-peer-standing) | Where does each stand? |

Each entry starts with **In everyday words**, then says how the Method is worked out, when to use it, its minimums, a worked example and the reference it is checked against. More on the screen is in the [Analyze chapter](../user-guide/19-analyze.md).

## Rules every Method follows

Every Method runs the [suitability checks](#the-suitability-checks) on the series it is given, every time. It gives a number, a number with a plain line above it (a caution), a different Method chosen by a written rule, or a refusal in words. It never gives a quiet number, and it never removes, smooths or fills in a value.

The footer "This shows what has gone together, not what caused what." is on the Takeaways about two Metrics together (correlation, rank, partial and lagged correlation, Drivers). The usual range, share, Pareto and bridge say nothing about what goes together and carry none. The Heads-ups about one Metric carry the footer of their own kind: a change of direction the change point's line, a Target out of reach the forecast's, and a value unusual for its season "This compares the value with the earlier ones at this time of year; it does not show what made it differ." The change point has its own line, "This shows when the numbers changed, not what made them change.", and before and after has its own line, since it compares a Metric with where its trend pointed: "This compares what happened with where the earlier trend pointed; it does not show what made the difference."

## How Ziffr judges your numbers

Ziffr's statistics are opinionated: one setting for everybody, and it is careful. It prefers "can't tell" to a false alarm, and it pays for that with missed small or recent changes on a short history. Two measured examples (made-up series, seeded): the change point needs a step of 7 times the usual ups and downs to find it in 4 series of 5 at 24 periods, and 5 times at 36 (the table below), and Did it work claims a change on a Metric that did not change about 1 time in 20. The measured tables are the source for these numbers; when a Method improves, the numbers here and in the [Analyze chapter](../user-guide/19-analyze.md#how-ziffr-judges-your-numbers) move with them.

What that means for a claim, in the order a person reads it:

- **Result state.** "Yes, something changed" when the check cleared its bar; "Nothing stands out" when it did not and could see a clear step (one of 5 times the usual ups and downs, seen in at least 4 series in 5: from 36 periods for the change point) at this history length; "Too early to tell" when it did not and could not. The rule is computed by `judge` in `packages/core/src/takeaways/judging.ts`, one function for all Methods. The bar for "can see" and the cut points below are set in [How small a step Ziffr can see](#how-small-a-step-ziffr-can-see).
- **Sureness.** Three steps, "Quite sure", "Fairly sure", "Not very sure". For a claim, how many times past its bar the result is (change point from 1.25 times its bar "fairly", from 1.6 times "quite"; a link from 1.19 and 1.47 times; a gap from 1.19 and 1.46 times with many periods, more with few; the table below says why); for "Nothing stands out", how well the check could have seen a step that matters; "Too early to tell" is always the lowest step; a result with a caution is never the top step. It says whether to believe the thing is there, never why.
- **What would help.** Worked out in the core, and not written on a Takeaway: what the check can see with the person's own periods, and where a number can be worked out, how many further periods would let a result of this size clear its bar. Capped: above 24 further periods, or when the result is too small to ever clear, the line says so and gives no number.

The texts hold no statistics words (a test checks every Takeaway text and the plain-words parts of the guides), and say "looks like", "points to" or "can't tell from these numbers" for anything short of a clear yes. A reader's version of all this is in [Reading a Takeaway](reading-a-takeaway.md).

## How small a step Ziffr can see

Three things are fixed here, each by a seeded simulation of the Method itself (`packages/core/src/test/reference/detectability-simulation.ts`): the bar for "can see", the cut points of "how sure", and the functions behind "what would help". "Seen" always means in at least 4 series of 5.

**The change point: one table.** Made-up series with independent ups and downs of 1 and a step in the middle, 500 series for each number of periods and each step (steps from 1 to 12 in halves, seed 1000 plus the number of periods). The smallest step found in 4 series of 5, in times the usual ups and downs, kept so that it never rises with more periods (`takeaways/detectability-table.ts`):

| Periods | 8 | 10 | 12 | 16 | 20 | 24 | 30 | 36 | 48 | 60 | 72 | 96 | 120 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Smallest step seen | 8 | 8 | 8 | 7.5 | 7.5 | 7 | 5.5 | 5 | 4 | 3 | 3 | 2.5 | 2 |

The change point is slow on a short history because it tries every date and pays for it in its bar. A history of 24 months therefore reads "Too early to tell" for the change point, and the line says how many months more would help.

**Did it work: a closed form.** A gap passes the bar t(97.5 %) · s · √(1/m + 1/n + reach² ÷ Sxx) with `n` periods behind the trend, `m` since the date, reach = (n + m) ÷ 2 and Sxx = n(n² − 1) ÷ 12. The gap seen 4 times in 5 is that bar plus the point t(80 %) of Student's t curve (n − 2 degrees of freedom) times the same width: `gapSeenStep` in units of the usual ups and downs. The ratio of the seen gap to the bar is 1 + t(80 %) ÷ t(97.5 %): 1.31 at 3 degrees of freedom, 1.40 at 10, up to 1.4294 for many (the normal curve's, the careful side where it is not known).

**A link (correlation, rank, partial, lagged, a driver): a closed form.** Fisher's z, atanh|r| · √(n − 3), passes the bar 1.96 for one look (higher for the best of several); a link is seen 4 times in 5 where it is the bar plus 0.84 (`linkSeenR`: |r| 0.5 from 29 pairs, 0.7 from 14). Never under 0.2, the weakest link that has a word.

**The "clear step" bar.** A clear step is **5 times the usual ups and downs** for a change over time (at 3 the change point sees it only from about 60 periods, so nearly every monthly history would read "Too early", and "Nothing stands out" would almost never show). A clear link is |r| 0.7. "Nothing stands out" is "Quite sure" where the check sees a step of 3 (60 periods for the change point) or a link of |r| 0.5.

**Cut points of "how sure" for a result that was found.** Set where a series with nothing in it is found less often: "Fairly sure" where that is at most 2 in 100, "Quite sure" at most 4 in 1000. For the change point this was measured on four kinds of series with nothing in them (flat with a gentle trend, a random walk, carry-over of 0.8 and of 0.5, at 12, 24, 36 and 48 periods, 2,000 series a cell): the worst false alarm was 6.8 % at the bar, 2.0 % at 1.20 times it, 1.5 % at 1.25, 0.5 % at 1.50 and 0.3 % at 1.55 to 1.60, so **1.25 times the bar is "Fairly sure" and 1.6 times is "Quite sure"**. For a link and a gap they are the normal and Student's t points that leave 1 % and 0.2 % in each tail, over the 97.5 % point (1.19 and 1.47 for the normal curve).

**The usual range.** A range of the middle 80 % is "fairly" sure where it holds between 65 and 95 of every 100 further values in 4 histories of 5, and "quite" sure at 9 in 10, the worse of a normal and a skewed Metric: 21 values and 32 values (0.802 and 0.906 in 10,000 histories each). The product answers from 12 values (about 0.6) on purpose, at the lowest sureness, says "fairly sure" from 21 and "quite sure" from 24 (about 0.85): it answers early and [Reading a Takeaway](reading-a-takeaway.md#how-much-history-it-takes-and-where-ziffr-is-still-weak) says how exact that is. Fewer than 12 values: "Too early" for a value inside the range.

**A forecast.** Its own record, the range of 4 in 5 holding in `held` of `tested` periods, against a range that holds no better than a coin: "Quite sure" where a coin would do so well in at most 1 case in 20, "Fairly sure" at most 1 in 5 (`forecastRecordStep`). A what-if is as sure as its weakest row (the link's own sureness).

**What would help.** `changePointMore`, `gapMore` and `linkMore` (`takeaways/detectability.ts`): the further periods after which the same result would be seen, never larger for more periods of the same statistics, 0 where it is enough, and above 24 further periods (or for a result that can never clear: a link under |r| 0.2, a change under 2 usual ups and downs) the line gives no number and says the change is too small to show. Where no function exists, the line says "More months will help." and no number.

**Held to it.** A fast test checks the table, the closed forms and the false-alarm bands against small seeded runs (`detectability.test.ts`); the Methods nightly checks every night, with a new seed, that the suggested periods clear the bar in at least 4 of 5 runs (`nightly/detectability.nightly.ts`). To make the table again after a change to the change point's bar: `changePointTable(500, 1000)`.

## The picture above each answer

On the Analysis Canvas every answer that has numbers to draw has a chart above its Takeaway. A chart only reshapes numbers its Method already holds for the sentence: the forecast's points with the very band the sentence states (`withTakeawayBand`), the pairs a correlation was worked out on, the fit's own expected values, the delay's correlations, the two lines a change point fitted, the levels before and after compares, the usual range's ends, the rows of a bridge or Breakdown, the peers of a standing by place. It adds no calculation, and a test for each Method holds the chart's numbers to the result's (checked another way: a plain correlation, ranks, least squares by the normal equations, the quantile by its definition). A period with no value is a gap. A long run is thinned only for drawing: above 200 periods each line keeps its first and last periods, its lowest and highest value in every stretch and the start of every gap, and every value drawn is a value the result holds (156 weekly periods are all drawn). Methods that cannot be drawn honestly show no chart: a partial correlation draws the two Metrics over time but no scatter, since the link with the others held the same is not the link a scatter shows.

## Correlation

**In everyday words.**

- **What it tells you:** Do my two numbers go up and down together?
- **For example:** You count visits and revenue each month and want to see whether busy months are also good months.
- **Not when:** You have fewer than 6 periods where both have a value.
- **Not when:** One of the two hardly changes.
- **Not when:** Many periods have no value.
- **It cannot tell you:** Whether one made the other happen. It only shows what has gone together.
- **It can be wrong:** Numbers go up and down by themselves, so two of them can look linked by accident. A few unusual periods can also pull the result.

Function: `correlate` in `packages/core/src/correlation.ts`; its Takeaway is `correlationTakeaway` in `packages/core/src/takeaways/takeaway.ts`.

**What it answers.** Do these two Metrics move together?

**How it is worked out.** Both Metrics are put on their Common Period (the shorter one combined by its Aggregation) and only complete periods count. Where both series have a trend (a straight line through each explains more than half of its variance, or, where they have no yearly pattern to take out (below), a slope beyond chance: Student's t on n − 2 degrees at 1 %), each is turned into its change from the period before ("growth removed"); otherwise the values are used. Pearson's r is then worked out on exact fractions of the values' text: r² = Sxy² ÷ (Sxx · Syy), and r is the square root of the nearest double of r², with the sign of Sxy. The strength word comes from |r| and the number of pairs (see [Reading a Takeaway](reading-a-takeaway.md)).

**Use it when.** You want to know whether two Metrics have gone up and down together over a stretch of time, and a straight-line link is a fair picture.

**Don't use it when.**

- The Metrics have hardly changed, or have too few different values: Ziffr refuses and says which. Where they are compared by change, it says that one changes by almost the same steps every period.
- Many periods have no value: more than a fifth of the window, or three in a row, is a refusal; fewer is a caution that names how many were left out.
- A few periods are far from the rest and pull the result: Ziffr gives the result and says what it reads without them.
- The link bends (a curve): Ziffr cautions that a straight-line reading is rough.
- The link was different in the first half of the history: Ziffr cautions and says what the latest half reads.
- One is calculated from the other: they are never compared.

**Minimums and checks.** At least 6 pairs of periods (one fewer than the periods when compared by change). Checks that apply: enough periods, enough that vary, gaps, far-off values, skew and ties, changing relationship.

**Worked example.** Revenue (100, 104, 103, 110, 108, 115, 119, 121) and Visits (50, 53, 50, 56, 57, 60, 63, 62), one value a month from January 2025. Both grow in a nearly straight line (a line explains 94 % and 89 % of their variance), so they are compared by change. Revenue's changes are 4, −1, 7, −2, 7, 4, 2 and Visits' are 3, −3, 6, 1, 3, 3, −1: 7 pairs. Then n · Sxy = 350, n · Sxx = 532 and n · Syy = 374, so r² = 350² ÷ (532 · 374) = 4375/7106 and r = 0.78. With 7 pairs, atanh(0.78) · √4 = 2.11 is above 1.96, so the link clears chance, and 0.78 is above 0.7: **strong**. Ziffr says "Revenue and Visits tend to move together over 7 months (strong)." and, under Show the numbers, r = 0.78, 7 pairs of periods, "compared by change, growth removed".

**Reference.** `referencePearson` in `packages/core/src/test/reference/analyses.ts` and `referenceBasis` in `basis.ts` work the same answer out another way. r equals the reference exactly up to the final square root. The basis choice is checked against NumPy and SciPy (`fixtures/basis.py`), the strength thresholds and the chance rule against the normal curve's 97.5 % point from SciPy (`fixtures/suitability.py`).

### Correlation and monthly Metrics: why the number of months can count for less

A Metric that is high this month is usually high next month too, so 36 months of it are not 36 separate looks. Fisher's z, which decides whether a correlation is clear of chance, counts every pair as a separate look. For two Metrics that each follow their own past it counts too many, and "moving together" came too easily. In a simulation of 2,000 pairs of Metrics with nothing to do with each other for each case (`takeaways/strength-simulation.test.ts`, through the same path as the Metric page), 5 % of white-noise pairs were called a strength, as the rule means, but 16 % to 34 % of pairs with a month-to-month carry-over of 0.8 over 12 to 60 months, 16 % to 53 % at a carry-over of 0.95, 18 % to 51 % of random walks and 56 % to 84 % of Metrics with a yearly season.

Ziffr now judges the chance rule on the effective number of months: n ÷ (1 + 2 · Σ ρx(k) · ρy(k)) (Bartlett's rule), where ρ(k) is how closely each Metric follows itself k months before, over the first third of the months (the count the Heads-ups use, there up to 12 delays). The strength word still goes by the size of r alone (above 0.7 strong, above 0.4 moderate, above 0.2 weak); what the count changes is only whether it is clear of chance. The sentence and the basis say the real number of months. Where the count changed the word, the Takeaway says so and **Show the numbers** holds the effective number of months. Below 4, nothing is claimed.

Rank, partial and lagged correlation and the fit's drivers use the same rule. Before, with the raw number of months, 20 % to 52 % of independent pairs of random walks or of Metrics with a carry-over of 0.8 were given a strength at 24 and 36 months by those four; now 1.5 % to 6.5 %, and a real link between two such Metrics is still found strong or moderate in 94 % to 98 % of cases at 36 months (`takeaways/chance-rule-simulation.test.ts`). Measured again, 3 % to 6 % of independent pairs are given a strength at 12 to 60 months for white noise, carry-over of 0.5, 0.8 and 0.95, and random walks (5 % to 6 %), as for white noise. One limit remains for Metrics that both have a yearly season, and it is dealt with in the next section. And the correction only judges chance; it does not say that two Metrics are linked.

### Correlation, rank, partial and lagged: a shared season and trend

Two Metrics that both rise and fall with the time of year and both grow look alike whether or not they have anything to do with each other, and the count of separate months above cannot allow for it: a yearly pattern does not fade the way a carry-over does. In a simulation of pairs of unrelated Metrics, each with a yearly season of random timing and a trend (`takeaways/season-simulation.test.ts`), 23 % (24 months), 24 % (36) and 12 % (60) were given a strength by plain correlation, 12 % to 22 % by rank, 15 % to 27 % by partial and 7 % to 57 % by lagged correlation; where both Metrics shared the same season and nothing else, 92 %, 68 % and 31 % by plain correlation.

For monthly and quarterly Metrics with at least two years of periods in common, where both Metrics show a yearly pattern (the share of the variation the months of the year explain beyond a straight-line trend passes the 5 % point of the F curve), these four Methods now compare what is left of each Metric after its own straight-line trend and its own average for each month (for quarters, each quarter) are taken out, found by least squares. The count of separate periods is the effective count of what is left, less the numbers taken out (12 for months, 4 for quarters). The sentence, the chart and the number of periods still describe the Metrics as they are; the basis says "compared after taking out each Metric's yearly pattern and trend", and a note says that the Metrics both follow the time of year. Where two Metrics are alike only in their year, the answer is that they do not clearly move together. Measured as above (200 pairs for each case), 0 % to 6 % of unrelated pairs (1.5 % to 3.5 % in a second measurement at 36 and 60 months) and up to about 10 % of same-season pairs (36 months: plain 9 %, rank 7.5 %; 60 months: 2 % to 6 %) are now given a strength by all four Methods. Where one of the two is nothing but its yearly pattern and trend (a budget line), so that nothing is left once both are taken out (a leftover of at most 1e-9 of the size of its values), or where the values are too large to work out, all four Methods say so ("nothing is left once the yearly pattern and trend are taken out"; "too large") instead of giving a strength. The cost is power: taking out 12 numbers leaves less to find a link in, so a real shared driver on top of the season (the link left once the season is gone is about 0.8) is found less often at 24 months (plain 33 % to 16 %, rank 29 % to 13 %, partial 33 % to 15 %), as often at 36 months for plain correlation (43 % to 42 %) and less for rank (38 % to 34 %), partial (39 % to 31 %) and lagged (60 % to 18 %, most of which was false claims), and more often at 60 months (plain 44 % to 53 %, rank 42 % to 50 %, partial 27 % to 78 %; lagged 53 % to 43 %). Weekly and daily Metrics, other series with no clear yearly pattern, and the fit's drivers are not adjusted; the fit's drivers still read the count of separate periods only. The adjusted numbers are worked out in doubles (the residuals are rounded to 12 significant digits before the exact arithmetic of rank and partial correlation reads them), so on this path the strength is exact only up to that rounding.


### Correlation: a trend and nothing else in common

Two unrelated Metrics that both grow look alike by their growth alone. Compared on their values, 11 % (24 months), 15 % (36) and 15 % (60) of such pairs (each Metric a straight line of random steepness under noise, 1,000 pairs per size, seeded; `takeaways/strength-simulation.test.ts`, family "trend only") were given a strength word by plain correlation, because the basis choice turned to change only where the line explained more than half of each Metric's variance, and a gentle slope under noise explains less. Now a trend also counts where its slope is beyond chance (Student's t at 1 %, at least 6 values; a Metric that follows its own past strongly, with month-to-month carry-over r above one half in what is left after its line, counts only n · (1 − r) ÷ (1 + r) values, because such a Metric wanders into slopes by itself; the count is the one Bayley and Hammersley described in 1946 and Santer and colleagues used for trends in 2000, and a missing month is treated as the month next to it when the carry-over is estimated; a gentler carry-over counts every value, because a real steady slope would otherwise be missed), for monthly, quarterly, weekly and daily Metrics alike: both Metrics then are compared by how each changed from the period before, and the result says "compared by change, growth removed". The one half is an engineering choice, picked by measuring on these same simulations; 0.45 and 0.55 each break one limit, so the margins are thin, and a Metric on the edge can change basis when one more month arrives. On short series (12 to 24 months) the carry-over is estimated too low, so this correction rarely applies there. A pair that has a yearly pattern is not changed by this: it is read after its own trend and pattern are taken out, as above. Measured the same way, 4.8 %, 5.1 % and 4.9 % of the trend-only pairs are now given a strength word, the 5 % the chance rule aims at. Where each Metric also follows its own past (a slope of 0.1 to 0.3 a month under month-to-month carry-over of 0.5, 2,000 pairs per size), 4.8 % (12 months), 4.0 % (24), 7.4 % (36) and 7.5 % (60) of the unrelated pairs are given a strength word, against 4.8 %, 3.9 %, 5.1 % and 4.6 % (12, 24, 36, 60 months) before the carry-over count, within the 8 % limit; counting fewer values for every carry-over, not only a strong one, would have given 9.7 % (36) and 9.3 % (60), because a real slope then is no longer beyond chance and the pair is compared on its values. In the lagged comparison with a real shared driver that carries over 0.8 (500 pairs, 36 months), 86.8 % are still found strong or moderate (82.2 % if only a carry-over above 0.6 counted). The cost is the usual one of reading changes: a real link between two Metrics that only slowly follow a shared drift is a little harder to see, and a pair of steady trends with a real link on top is compared on what changed, as before.
## Correlation matrix

**In everyday words.**

- **What it tells you:** Which of my numbers go up and down together?
- **For example:** You follow visits, orders, returns and costs and want to find the pairs worth a closer look.
- **Not when:** You care about one pair only: ask about that pair.
- **Not when:** You have fewer than 3 Metrics.
- **Not when:** Your history is shorter than 6 periods.
- **It cannot tell you:** Whether one made another happen.
- **It can be wrong:** It compares many pairs, so some can look linked by accident. Treat a surprising pair as a place to look.

Function: `correlate` in `packages/core/src/correlation.ts` for every pair; its Takeaway is `matrixTakeaway` in `packages/core/src/takeaways/matrix-takeaway.ts`.

**What it answers.** How do these Metrics move together?

**How it is worked out.** Each pair of the Metrics given (3 to 12, so at most 66 pairs) is worked out and worded as the Correlation of that pair is: the same basis rule, the same checks, the same strength word. The sentence is the one of the pair that moved together most closely, by the size of r, among the pairs that stand out, and of all pairs where none does. Under Show the numbers every pair is listed with its r, its strength word and what it was compared on, and a pair that cannot be compared is listed with its reason. The cautions of any pair are given, each naming its Metrics. 

*Many pairs.* One thing differs from the pair on its own. With 15 pairs of unrelated series, judging each at 5 % names a linked pair in about half of all matrices (31 to 68 in 100 in simulation). So the chances of all the pairs compared (from r and the effective count, by Student's t) are taken together by Holm's rule (`holm` in `methods/false-discovery.ts`): the smallest must be at most 0.05 ÷ m, the next at most 0.05 ÷ (m − 1), and so on up to the first that is not. A pair that does not get through is "can't tell", whatever it would say on its own, and a note says how many pairs were looked at. This keeps the chance of naming any pair of unrelated series at about 5 in 100 or less, whatever the other pairs show. The price, with six series and one real link among them: at r = 0.8 the link is found in 35 of 100 matrices over 12 periods (85 judged alone) and in 96 over 24 (100 alone); at r = 0.6 over 24 periods in 47 (87 alone). With three series (3 pairs) the price is smaller: over 12 periods 70 (87 alone) at r = 0.8 and 28 (49 alone) at r = 0.6; over 24 periods 98 and 73 (87 alone at r = 0.6).

**Use it when.** You have three or more Metrics and want to see which of them have gone up and down together, over a stretch of time.

**Don't use it when.**

- You want to know whether one named pair moves together: use Correlation for that pair, with its own sentence.
- You want to know what moves one Metric when the others are held the same: use What moves B?
- Some of the Metrics have hardly changed or have too few values: their pairs are listed with the reason, and the sentence is about the pairs that could be compared.

**Minimums and checks.** At least 3 Metrics; each pair needs what Correlation needs (6 pairs of periods). The checks are Correlation's.

**Worked example.** The Revenue and Visits of the Correlation example, with a third Metric, make three pairs; the sentence is the one of the pair with the largest r, and each pair's r equals what Correlation gives for it.

**Reference.** The same as Correlation: each pair is `correlate`, so its r equals that reference.

## Drivers

**In everyday words.**

- **What it tells you:** Which of my other numbers moved most like this one?
- **For example:** Your costs rose and you want a short list of where to look first.
- **Not when:** You want to know what happens if you change one of them.
- **Not when:** Your history is shorter than 6 periods.
- **It cannot tell you:** What made your number move. It is a list of places to look.
- **It can be wrong:** With many Metrics, some look linked by accident.

Function: `rankCorrelations` in `packages/core/src/correlation.ts`; its Takeaway is `driversTakeaway`.

**What it answers.** Which other Metrics move most with this one?

**Where you find it.** The Drivers widget on a dashboard. It is not a question on Analyze; there, **What moves B?** answers it with the other Metrics held the same.

**How it is worked out.** Each other Metric you may see is correlated with the target as above, on its own basis, and the Metrics are ranked by |r|. The Takeaway names up to three whose strength is above "can't tell from these numbers", and gives each Metric its own strength word and cautions. A Metric whose own checks refuse is listed with the reason and no number.

**Use it when.** You have a Metric you care about and want a short list of where to look first.

**Don't use it when.** You want to know what would happen if one Metric changed, or what drives what: Drivers only shows what has gone together. It is a ranking of pairs, so with many Metrics some will look related only by accident; the Takeaway says "can't tell from these numbers" where the data cannot rule that out.

**Minimums and checks.** As for Correlation, for each pair.

**Worked example.** Add the **Drivers** widget from the **Analyses** group of **Add widget** on a dashboard, for Revenue. It names up to three Metrics that moved most with Revenue, each with its own strength word, and lists the rest. Each pair's r equals what Correlation gives for it.

**Reference.** As for Correlation.

## Rank correlation

**In everyday words.**

- **What it tells you:** When one is higher, is the other usually higher too?
- **For example:** You count orders and support tickets, and a few very big months would otherwise decide the result.
- **Not when:** You want to know how much one changes when the other does: this looks only at which value is higher.
- **Not when:** Your history is shorter than 6 periods.
- **It cannot tell you:** How big the change is, or whether one made the other happen.
- **It can be wrong:** Numbers go up and down by themselves, so two of them can look linked by accident.

Function: `spearman` in `packages/core/src/methods/spearman.ts`; its Takeaway is `spearmanTakeaway`.

**What it answers.** Do these two Metrics rise and fall together, by the order of their values rather than their size?

**How it is worked out.** Each series is turned into ranks (the smallest value is rank 1; values that tie share the mean of the ranks they cover), and Pearson's r is worked out on the ranks. The sums of products about the means are exact fractions of the ranks (held as twice the rank, so they stay whole numbers), so r² = Sxy² ÷ (Sxx · Syy) is exact and r is the square root of the double nearest to it, with the sign of Sxy. This is the same code the suitability checks use for "spread that grows" (`rankAssociation`), so there is one implementation. A rank correlation scatters a little more than Pearson's r when there is no link (a variance of 1.06 ÷ (n − 3) against 1 ÷ (n − 3), Fieller, Hartley and Pearson), so the Takeaway reads the "can't tell from these numbers" rule on 3 + (n − 3) ÷ 1.06 pairs, and, as for plain correlation (see the effective number of months above), on the effective number of months of the two series of ranks when they follow their own past (so on 3 + (eff − 3) ÷ 1.06). Where that count changed the word, the Takeaway says so.

**Use it when.** The values are skewed or have a few very large ones, many values repeat, or the link is a steady rise or fall that is not a straight line. It is the Method the checks switch to for skewed values.

**Don't use it when.**

- You want to know how much one changes when the other does (it only knows the order, not the size).
- Many values repeat in both series, so most ranks tie: it still gives a number, but the checks caution about ties.
- The series have hardly changed, too many periods have no value, or a link changed between the halves of the history: refusal or caution as for Correlation.

**Minimums and checks.** At least 6 pairs of periods. Checks that apply: enough periods, enough that vary, gaps, far-off values, changing relationship. Skew and ties do not apply: ranks are not pulled by them.

**Worked example.** Six months of Visits 1, 2, 3, 4, 5, 6 and Revenue 2, 1, 4, 3, 6, 5. The ranks are the values, and every rank differs from its partner by 1, so ρ = 1 − 6 · 6 ÷ (6 · 35) = 29/35 = 0.83. With 6 pairs the rule reads 3 + 3 ÷ 1.06 = 5.83 pairs, and atanh(0.83) · √2.83 = 1.99 is just above 1.96, so the link clears chance, and 0.83 is above 0.7: Ziffr says "Visits and Revenue tend to move together over 6 months (strong)." Under Show the numbers: rank correlation 0.83, 6 pairs of periods, "compared by rank of value". Six pairs is the least it works with.

**Reference.** `referenceSpearman` in `packages/core/src/test/reference/suitability.ts` counts the ranks by comparing every value with every other and works out r² on the ranks as the textbook says. r equals it exactly up to the final square root. SciPy's `spearmanr` (`fixtures/methods.py`: Anscombe's three sets, ties, perfect and reversed curves, a far-off value) agrees to a relative 1e-9.

## Partial correlation

**In everyday words.**

- **What it tells you:** Do two numbers still move together when I hold a third one the same?
- **For example:** Visits and revenue rise together, and you wonder whether a price change is behind both.
- **Not when:** The Metrics held the same move almost exactly together.
- **Not when:** Your history is short for the number of Metrics. Ziffr then says so.
- **It cannot tell you:** Whether one made the other happen. It can only hold the same what you record in Ziffr.
- **It can be wrong:** Something you do not record can still move both.

Function: `partialCorrelation` in `packages/core/src/methods/partial-correlation.ts`; its Takeaway is `partialTakeaway`.

**What it answers.** Do these two Metrics still move together once one to four other Metrics are held the same?

**How it is worked out.** What is left of each Metric after the straight-line share of the others is taken out is compared. With S the sums of products about the means, what is left between x and y is S_xy·C = S_xy − S_xC · S_CC⁻¹ · S_Cy, where S_CC⁻¹ is found by Gauss-Jordan elimination on exact fractions. Then r² = S_ab·C² ÷ (S_aa·C · S_bb·C), with the sign of S_ab·C, and r is the root of the double nearest to r². If the Metrics held the same are a mix of each other, there is no inverse and Ziffr says they cannot be told apart. If one Metric is explained completely by them, nothing is left to compare and Ziffr says so.

**Use it when.** Two Metrics look related and you suspect a third explains both ("Visits and Revenue move together, but do they still, with Price held the same?").

**Don't use it when.**

- You want to know what causes what: it shows what is left to go together, not why.
- The Metrics held the same move so closely together that they cannot be told apart: refusal.
- You have more Metrics than the history can carry (one per 6 periods, at most 6 including the pair): refusal.

**Minimums and checks.** The Metrics are weighed as in a fit: 8 periods plus 4 for each Metric weighed, counting one more than the number held the same. You may hold 1 to 4 Metrics, and at most one Metric is weighed per 6 periods. So you need this many common periods:

| Metrics held the same | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- |
| Common periods needed | 16 | 20 | 24 | 30 |

Checks that apply: enough periods, enough that vary, gaps, far-off values, too many Metrics. The chance rule is read on the effective number of months of the two Metrics (Bartlett's rule, as for plain correlation), less the Metrics held the same.

**Worked example.** Eight months, z = 1 to 8, a = 2, 1, 4, 3, 6, 5, 8, 7 and b = 1, 3, 2, 5, 4, 7, 6, 8. About their means (4.5): Sab = 29, Saa = Sbb = Szz = 42, Sza = 38, Szb = 39. The part left of a and b after z is S_ab·z = 29 − 38 · 39 ÷ 42 = −264/42, S_aa·z = 42 − 38² ÷ 42 = 320/42, S_bb·z = 42 − 39² ÷ 42 = 243/42. r² = 264² ÷ (320 · 243) = 121/135 and r = −0.95: with z held the same, a and b move in opposite directions. (Eight months is under Ziffr's minimum of 16 for a Takeaway; the arithmetic is the same.)

**Reference.** `referencePartial` in `packages/core/src/test/reference/methods.ts` fits each Metric on the others by least squares (the normal equations solved by Cramer's rule) and takes Pearson's r of what is left: a different route to the same number. r equals it exactly up to the root, and so does which refusal it is. NumPy's least squares with SciPy's `pearsonr` (`fixtures/methods.py`, checked there against the textbook formula from the inverse of the matrix of correlations) agree to a relative 1e-9.

## Lagged correlation

**In everyday words.**

- **What it tells you:** Does one number tend to move first, and the other later?
- **For example:** You want to know whether a rise in support tickets is followed by more customers leaving.
- **Not when:** You have fewer than 12 periods.
- **Not when:** You think the second one moves first: swap the two.
- **It cannot tell you:** That the first one made the second move.
- **It can be wrong:** It tries several delays, so one of them can look right by accident.

Function: `laggedCorrelation` in `packages/core/src/methods/lagged-correlation.ts`; its Takeaway is `laggedTakeaway`.

**What it answers.** Does one Metric tend to move some periods before another? By how many?

**How it is worked out.** Only one direction is tried: the first Metric before the second (the Takeaway says "moves before", never "no delay between"). For each delay from 0 to 6 periods, the first Metric's value in a period is paired with the second's value that many periods later, and Pearson's r is worked out exactly on the pairs (a delay with fewer than 6 pairs is left out). The best delay has the largest |r| (the shorter delay on a tie). Because seven delays are tried, the best of them is likelier to look strong by chance than a single look: the Takeaway reads "can't tell from these numbers" at a higher bar for the number of delays tried (the normal curve's 1 − 0.025 ÷ tries point: 1.96 for one, 2.69 for seven), and says how many it looked at under Show the numbers. The pairs of the best delay are also counted as effective months (Bartlett's rule, as for plain correlation): a Metric that follows its own past is worth fewer separate months, and the seven-delay bar is read on that count.

**Use it when.** You think one Metric leads another ("do Support tickets rise before Churn does?").

**Don't use it when.**

- You have fewer than 12 periods: refusal.
- Both Metrics rise or fall steadily: Ziffr then compares how each changed from the period before, because otherwise the delay found would only be the delay of the two trends.
- You want to say what causes what: a lead is not a cause. The Takeaway says "tends to move before".

**Minimums and checks.** 12 periods the two Metrics share. Checks that apply (all but the first on the pairs of the best delay): enough periods, enough that vary, gaps, far-off values (the best delay's r without them), skew and ties (a caution), changing relationship.

**Worked example.** Tickets 1, 3, 2, 5, 4, 8, 6, 9 and Churn 0, 1, 3, 2, 5, 4, 8, 6. At delay 0 (8 pairs): n · Sxy = 8 · 173 − 38 · 29 = 282, n · Sxx = 8 · 236 − 38² = 444, n · Syy = 8 · 155 − 29² = 399, so r² = 282² ÷ (444 · 399) and r = 0.67. At delay 1 the 7 pairs are the same numbers on both sides and r = 1: Tickets move one month before Churn does.

**Reference.** `referenceLagged` in `packages/core/src/test/reference/methods.ts` pairs by position in a list instead of by period and takes Pearson's r of each delay's pairs. r equals it exactly up to the root; SciPy's `pearsonr` on each shifted pair (`fixtures/methods.py`, including a perfect delay of 2) agrees to a relative 1e-9; the chance bars are SciPy's `norm.ppf`.

## Quantiles and the usual range

**In everyday words.**

- **What it tells you:** What is normal for this number, and is this value unusual?
- **For example:** Your shop had 80 orders this week and you want to know whether that is low.
- **Not when:** You have fewer than 8 values.
- **Not when:** The number has been rising or falling for a long time: old values then say little about today.
- **It cannot tell you:** Why a value is high or low.
- **It can be wrong:** With only a few values, the usual range is rough. Ziffr then says it is too early to tell.

Functions: `quantile`, `usualRange`, `standing` in `packages/core/src/methods/quantiles.ts`; the Takeaway is `usualRangeTakeaway`. The arithmetic of `quantile` is the Extension `ziffr/quantile` in `extensions/ziffr/quantile/`, which `quantiles.ts` reads through the registry (`packages/core/src/extensions.ts`).

**What it answers.** What is normal for this Metric? Is this value far from it?

**How it is worked out.** The p-quantile is the value at position (n − 1) · p among the n sorted values (counted from 0), or between the two values around it in proportion (Hyndman and Fan's type 7, the default of NumPy and R), worked out exactly on the values' text. The usual range is the middle 80 % of the Metric's own history: the 10th to the 90th percentile, with the median and the quartiles beside it. With a season (12 for months in a year) and a period, only the values at the same place in the season are used. A value is below, within or above the range.

**Use it when.** You want "usually between …" for a Metric, or to ask whether a value is outside what the Metric has been.

**Don't use it when.**

- The Metric has a trend or a step in level: its history is not one population. A step of 3 typical misses or more is found, and only the values since it are used when at least 8 remain (and Ziffr says so), else a caution.
- You want to judge a value by its season but have only two seasons: each place in the season then has two values, and the range is just those; the Takeaway says how many it rests on.

**Minimums and checks.** 8 periods. Checks that apply: enough periods, enough that vary, gaps, level shifts. Give the history without the value you ask about, so it does not judge itself.

**Worked example.** Eleven months of 1 to 11 (in any order): the 10th percentile is at position 1, the value 2; the quartiles are at 2.5 and 7.5, so 3.5 and 8.5; the median is 6; the 90th percentile is 10. Ziffr says "usually between 2 and 10"; a 12 is above that. By season it says "at this place in the season, going by 3 values".

**Reference.** `referenceQuantile` in `packages/core/src/test/reference/methods.ts` is the textbook form, (1 − g) · x[j] + g · x[j + 1] with positions counted from 1, on exact fractions: the result equals it exactly. NumPy's `quantile` and SciPy's `mquantiles` (`fixtures/methods.py`, which checks the two against each other) agree to a relative 1e-12. The Extension's own `reference.ts` is a second textbook form, on fractions, and the Extension Kit holds the Extension to it and to its hand-worked cases (`cases.ts`). One thing differs from the Method as a person sees it: the Extension refuses a single value and values that are all the same, as the Kit asks of every Method, and the core answers for those itself (the quantile of equal values is that value).

## Share of the largest rows and Pareto

**In everyday words.**

- **What it tells you:** Is most of the total in just a few rows?
- **For example:** You record revenue by customer and want to know how much depends on your three largest.
- **Not when:** The rows do not add up to one total, such as averages or percentages.
- **Not when:** A row is below zero, or there is only one row.
- **It cannot tell you:** Whether depending on a few rows is good or bad for you.
- **It can be wrong:** It looks at the latest Breakdown only. The next one can differ.

Functions: `topShare` and `pareto` in `packages/core/src/methods/concentration.ts`; the Takeaways are `topShareTakeaway` and `paretoTakeaway`. The arithmetic of `topShare` is the Extension `ziffr/top-share` in `extensions/ziffr/top-share/`, which `concentration.ts` reads through the registry (`packages/core/src/extensions.ts`).

**What it answers.** How much of the whole is in a few rows? How few rows make most of it?

**How it is worked out.** The rows are put in order, largest first (the order given on a tie), and the sums are worked out on the rows' text, exactly. The share is the double nearest to the exact part ÷ whole. A Pareto is the fewest rows whose share reaches the share asked for (80 % unless told); "reaches" is decided exactly, so rows that add up to exactly 80 % count. It is arithmetic, not an estimate, and the Takeaway says "worked out". Where a row of the same size as the last one named is left out, Ziffr says which of those rows is named is arbitrary (the count is not).

**Use it when.** The rows are the parts of one whole that adds up (a Breakdown that sums, such as revenue by customer).

**Don't use it when.**

- A row is below zero, or not a number, or the rows add up to nothing: refusal (a row is never dropped or mended).
- There is one row: refusal; a share of everything is 100 %.
- The rows are not parts of one whole (averages, percentages, rates): the Takeaway cannot know it, but a share of an average is not meaningful.

**Minimums and checks.** At least 2 rows. The checks for series do not apply to rows; the refusals above are this Method's checks.

**Worked example.** Eight customers: 40, 25, 12, 8, 6, 5, 3, 1 (total 100). The three largest make up 77 %; the fewest rows that reach 80 % are four (85 %). Ziffr says "Worked out: the 3 largest of 8 rows make up 77.0 %" and "4 of 8 rows make up 85.0 % …, the fewest that reach 80.0 %".

**Reference.** `referenceTopShare` and `referenceParetoCount` in `packages/core/src/test/reference/methods.ts` try every choice of rows, and take the largest sum of n rows, and the fewest rows of which some choice reaches the share: no sorting. The code equals it exactly. NumPy's sort and cumulative sum (`fixtures/methods.py`) agree to a relative 1e-12 where no share is on the line. The Extension's own `reference.ts` picks the largest row n times, on a fraction for each row, and the Extension Kit holds the Extension to it and to its hand-worked cases (`cases.ts`).

## Bridge

**In everyday words.**

- **What it tells you:** Which parts made the change since last period?
- **For example:** Total revenue fell this month and you want to see which product added and which took away.
- **Not when:** The Metric has no Breakdown with two periods in a row.
- **Not when:** The number is worked out by multiplying or dividing, such as price times amount.
- **It cannot tell you:** Why a part went up or down.
- **It can be wrong:** It splits the change exactly. It is only as good as the rows you record.

Function: `bridge` in `packages/core/src/methods/bridge.ts`; its Takeaway is `bridgeTakeaway`.

**What it answers.** Why did this Metric change from one period to the other: what did each part contribute?

**How it is worked out.** Each part's contribution is its weight (1, or −1 for a part that counts against the whole, such as Cost in Revenue − Cost) times its value after minus its value before, worked out exactly on the values' text. The parts add up to the change exactly (as exact numbers; each is then the double nearest to its exact value). A part with no value on one side counts as 0 there and is named. Where the whole's own change is given it is the change the sentence names (not the parts' sum), and the rest is said as "not in these rows". Decimals are added until no change that is not 0 reads as 0. Largest contribution first.

**Use it when.** The Metric is the sum of its Breakdown rows, or a Derived Metric that adds and subtracts its inputs.

**Don't use it when.** The Derived Metric multiplies or divides its inputs (a price times a volume): how the change splits between the two depends on the order, so Ziffr does not offer one.

**Minimums and checks.** At least 1 part. A value that is not a number, or a weight that is not 1 or −1, is refused.

**Worked example.** Revenue in Germany 120 → 85, Austria 40 → 31, France 22 → 24: −35, −9 and +2, a change of −42. Ziffr says "Worked out: Revenue fell by 42 €: Germany −35 €, Austria −9 €, France +2 €." In doubles 0.3 − 0.1 is 0.19999999999999998; here 0.1 → 0.3 is exactly 0.2.

**Reference.** `referenceBridge` in `packages/core/src/test/reference/methods.ts` works out the whole change another way, as the later values summed less the earlier ones, and the code's parts add up to it exactly. NumPy's differences (`fixtures/methods.py`) agree to a relative 1e-12.
## Seasonal forecast (Holt-Winters)

**In everyday words.**

- **What it tells you:** Where is this number heading if things go on as before?
- **For example:** You want to know what your monthly revenue may look like in three months.
- **Not when:** You have fewer than 4 values.
- **Not when:** The number has just jumped to a new level.
- **Not when:** You are planning a big change: the forecast knows nothing of it.
- **It cannot tell you:** What will happen. It is not a promise.
- **It can be wrong:** A new event or plan can take the number outside the range.

Functions: `holtWinters`, `fitHoltWinters` in `packages/core/src/methods/holt-winters.ts`; the choice is `chooseMethod` and `bestForecast`; its Takeaway is `forecastTakeaway` in `packages/core/src/takeaways/forecast.ts`.

**What it answers.** Where is this Metric heading, with its yearly (for daily Metrics, weekly) pattern?

**How it is worked out.** Holt-Winters, additive, as Hyndman and Athanasopoulos write it (section 8.3): a level, a trend and a pattern, each updated after every value from what the last prediction missed by. The smoothing is fixed (level 1/2, trend 1/10, pattern 3/10), not fitted: with two seasons to learn from a fit would learn the noise, and the same series always gives the same numbers. It starts from the first two seasons (their means give the level and trend, the first season's distance to its straight line gives the pattern), so a series that is exactly a line plus a repeating pattern is recovered with no miss. Everything is exact on the values' text except the square root of the spread. The spread h periods ahead is the root of the mean squared one-step miss times 1 + Σ c(i)², with c(i) = α(1 + iβ), plus γ where i is a whole number of seasons. "Likely between" is the value plus and minus 1.2816 spreads (an 80 % range). That spread is not the model's own: the model's spread is right only for noise that is the same size each period, and it was measured to hold about 9 in 10 on a trend with noise or heavy tails and about 7 in 10 on a random walk. So from the third season on, the Method is run again at every earlier point, forecast h periods ahead from what was known then and set against what came; the miss that 4 in 5 of those stay within (the ⌈4(m+1)/5⌉-th smallest of m, split-conformal) divided by 1.2816 is the spread, never smaller than for fewer periods ahead (the model's own spread counts too, so a range never narrows). Where every miss is 0 but the model's spread is not (a jump after a flat run), the model's spread is used, never a range of nothing. Measured on made-up series (400 per case, a fixed seed, 6 kinds of series, 24, 36 and 60 values, 1, 3 and 6 periods ahead; sampling error about 2 points) the range holds 74 to 93 times in 100, and in all but 3 of the 54 cells 77 to 88: the lowest are a random walk 24 values 3 ahead (76) and carry-over series of 36 values 3 ahead (74), and the highest is the seasonal Method at 36 values (87, 87 and 93 at 1, 3 and 6 ahead; 82 to 85 at 60 values). The cause of the high one is that with 8 misses or fewer the rule takes the largest miss, which aims at m/(m+1), 83 to 89 in 100 or more. With fewer than 4 such misses (a series of little more than two seasons, or far ahead) the model's spread is used, and that can hold far less as well as more: on seasonal data of 12 to 14 values, where the plain trend is the only Method, it held 48 to 65 in 100 at 3 and 6 ahead (400 series each: 54 and 52 at 12 values, 65 and 48 at 13, 85 and 53 at 14), and 73 or more from 15 values. A period without a value is not filled in: the level moves on by the trend and no miss is counted. Known limitation: the one-step spread includes the misses of the second season, on which the start was also built, so for a series of little more than two seasons the model's spread, which is used there, is a little small. The track record shows how the range held. The plain trend's spread h periods ahead is its own model's, the one-step spread times √(1 + Σ α²(1 + jβ)²), not √h.

**Which Method is used.** Holt-Winters only with two full seasons, and only if on the last third of the series its typical miss is smaller than the plain trend's on the same periods (and at least 3 periods can be compared); otherwise the plain trend (Holt), and the Takeaway says why. A pattern that did not repeat between the first and second half rules it out. This is a written rule, not a search.

**Use it when.** You want to know where a Metric is heading, with the range it is likely to land in. With two years of values (a Metric that repeats a pattern every year) Ziffr also reads that pattern; with fewer it uses a plain trend and says so.

**Don't use it when.** You have fewer than 4 values, or the level jumped (the checks caution). A forecast can be wrong in ways its range does not show: the track record says how often the range held on the past.

**Where the range goes past 0 or 100.** A Metric has no setting for what it cannot be, and "no recorded value was ever below 0" does not mean none can be (profit, margins and growth rates go negative; a growth rate passes 100 %). So the range is never cut and the forecast is never refused for it. Where the "likely between" range goes below 0 and no recorded value ever did (or, for a percentage, above 100 and none ever did), a line says so: "The range goes below 0. Profit has never been below 0." (`rangeCrossings` in `forecast-choice.ts`.)

**Minimums and checks.** Two seasons (24 months, 8 quarters, 14 days, 104 weeks); to be chosen over the plain trend, 3 more periods. Checks: enough periods, enough that vary, gaps, far-off values (the forecast without them is run again), seasonality that does not repeat.

**Worked example.** Two values per season, 10, 20, 12, 24, 14, 28. Means 15 and 18, trend starts at 1.5, level at 15.75, pattern −4.25 and +4.25. The misses are −1, 1.55, −1.9525 and 2.328875; the level ends at 22.1205625, the trend at 1.54631875, the pattern at −5.13575 and 5.4136625. One ahead is 22.1205625 + 1.54631875 − 5.13575 = 18.53113125. The spread is √(12.638415015625 ÷ 4) = 1.7777; two ahead it is √(4.1153838894628906) because 1 + 0.55² = 1.3025.

**Reference.** `referenceSeasonal` in `test/reference/forecast.ts` runs the error-correction form (level += α·miss) where the code uses the component form; the spread factor is worked out by running one shock through the recurrences. Python's fractions (`fixtures/forecast.py`) are a third way, NumPy's floats a fourth. Equal exactly (the nearest double), NumPy to 1e-9. A simulation checks that the 80 % range one period ahead holds for 74 to 86 % of 600 simulated series (measured 81 % and 84 %).

## Track record

**In everyday words.**

- **What it tells you:** How often was such a forecast right in the past?
- **For example:** Before you plan with a forecast, you want to know how far to trust it.
- **Not when:** You want a promise about the next periods.
- **It cannot tell you:** Whether the next forecast will be right.
- **It can be wrong:** The future can behave differently from the past.

Function: `backtest` in `packages/core/src/methods/track-record.ts`; the rule that picks the forecast is `chooseMethod` in the same file.

**What it answers.** How often would this forecast have been right on the periods we already know?

**How it is worked out.** Each of the last 12 periods is forecast from the values before it only, one period ahead, as if it were the day before. The answer is how many of those 12 fell inside that one-period-ahead "likely between" range ("the model's own range for the next month would have held 10 of 12 times") and the typical miss, the mean size of the misses, exact on the values' text. The same record decides between the plain trend and the seasonal forecast: the one with the smaller typical miss on the last third of the series.

**Use it when.** You want to know how far to trust a forecast.

**Don't use it when.** You take it for a promise: a test cannot show that a forecast will come true, and the past is not the future.

**Minimums and checks.** The plain trend needs 4 values before the first period tested, the seasonal forecast two full seasons; only a period whose period before has a value counts. Fewer periods can be tested than 12 where the series is short, and the Takeaway says how many.

**Worked example.** Twenty months of Revenue, one a month: 100, 104, 103, 109, 112, 111, 118, 121, 120, 127, 131, 130, 136, 140, 139, 146, 149, 150, 156, 160. Each of the last 12 months is forecast from the months before it. The range held for 10 of the 12 and the typical miss is 2.28: Ziffr says "Over the last 12 months, the model's own range for the next month would have held 10 of 12 times."

**Reference.** The reference forecasts every prefix again from scratch; the code does it in one pass; they agree exactly. The example above is run by `methods-guide-examples.test.ts`.

## Reach chance

**In everyday words.**

- **What it tells you:** Are we likely to reach the Target at the present pace?
- **For example:** Your Target is 100 new customers in June and you want to know whether you are on the way.
- **Not when:** The Metric has no Target Range.
- **Not when:** You have fewer than 4 values.
- **Not when:** You are about to change how you work: the past pace then says little.
- **It cannot tell you:** Whether you will reach it. It is not a promise.
- **It can be wrong:** It is only as good as the forecast. It can sound too sure when the past followed an even line.

Function: `reachChance` in `packages/core/src/methods/reach-chance.ts`.

**What it answers.** How likely is the forecast to land where the Target wants it?

**How it is worked out.** The forecast value is read as a normal curve with the forecast's spread (the spread the "likely between" range is made of), and the chance is the share of that curve between the Target's ends: at least the lower end where higher is better, at most the upper end where lower is better, both ends for closer to target. It is shown in tenths ("about 7 in 10"), "under 1 in 20" below 5 % and "at least 19 in 20" from 95 %.

**Use it when.** You want a sense of whether a Target is within reach at the present pace.

**Don't use it when.** You read it as how likely the Metric really is to get there: it is as good as the track record says. A past that fitted with no miss at all gives exactly 1 or 0, and the Takeaway says the likelihood may be too sure. A Metric with no Target Range has nothing to reach.

**Minimums and checks.** As the forecast it comes from; at least one end of the Target.

**Worked example.** A forecast of 100 with a spread of 10 against a Target of at least 110: the Target is one spread above the forecast, the curve has 15.87 % above that point, so Ziffr says "about 2 in 10".

**Reference.** SciPy's `norm.cdf` and a 150-digit series, to a relative 1e-9. The example above is run by `methods-guide-examples.test.ts`.

## Multiple fit (What moves B?)

**In everyday words.**

- **What it tells you:** Which of my other numbers matter most for this one?
- **For example:** You want to see whether ad spend, price or visits moves most with your revenue.
- **Not when:** Your history is short: you need at least 12 periods, and 4 more for each further Metric.
- **Not when:** One Metric is calculated from another.
- **It cannot tell you:** What made the number move, or what happens if you change one.
- **It can be wrong:** Something you do not record can be behind the link. With many Metrics, one can look important by accident.

Functions: `fit`, `fitNumbers`, `fitBasis` and `importance` in `packages/core/src/methods/fit.ts`; the t quantile is `tQuantile` in `packages/core/src/methods/distributions.ts`; the Takeaway is `movesTakeaway` and the Recipe `whatMoves` in `packages/core/src/takeaways/fit-takeaway.ts`.

**What it answers.** Which of several Metrics have gone with B, with the others held the same, and how much of what moved does each account for?

**How it is worked out.** B and its drivers (1 to 6 other Metrics) are put on their Common Period. Where B and at least one driver have a clear trend, each is turned into its change from the period before ("growth removed"); otherwise the values are used. At most the latest 120 periods that all of them have are used, and a period any of them lacks is a gap that is counted and said, never filled. A straight line through all of them is fitted by least squares: the normal equations (sums about the means, their inverse, the effects, the sum of squared misses) are worked out on fractions of the values' text, so they are exact, and only the last step to a double, a square root and the t quantile are not. Each driver's effect is its change in B per one unit of the driver with the other drivers held the same, and its range is the effect plus and minus t times its standard error, t being the 90 % point of the t curve with n − k − 1 degrees of freedom: that is the 80 % range, called "likely between". Each driver's share of what the line explains is found by averaging, over every order in which the drivers can join, how much the explained share rises when that driver joins (LMG); the shares add up to exactly 1. The strength word is read from the driver's partial correlation (its link to B with the others held fixed) over n − k + 1 periods. Effects are said per a power of ten at or below the driver's own spread ("per 1,000 Visits"), always written to at least two significant digits, so that a number above 0 is never written as 0.

**Use it when.** Several Metrics may move B together and you want to know which matter most and by how much, with the others taken into account.

**Don't use it when.**

- You want to know what causes B: a fit only shows what has gone together, and the footer says so.
- The history is short: it needs at least 8 periods plus 4 more for every Metric that might move B (with 3 such Metrics, 20 periods), and no more than one such Metric for every 6 periods, up to 6. Ziffr refuses and says how many periods it has and needs.
- Two drivers move so closely together that the fit cannot tell them apart (almost the same line, or exactly in step): Ziffr treats them as one, leaves out the one with the weaker link to B (on a tie the Metric with the lower id, so the order they are listed in changes nothing), and says so and whose unit the effect is in. Where a group of three or more drivers is crowded together but no pair is, the fit is kept when the crowding is moderate and the Takeaway names the crowded drivers, with a caution that their separate effects are less certain (the ranges show how much) and nothing is called strong; when it is heavy, or one driver is exactly the others added up, the fit is refused, naming every driver involved. A crowded driver is never called strong.
- More Metrics than the history can carry (one for every 6 periods, at most 6): the Recipes first keep the ones whose changes follow B most closely, looked at one Metric at a time, so a Metric that only shows beside another can be missed (ties go by Metric id, then name), and say how many there were, how many were kept and which were left out. A fit given more drivers directly is refused in words.
- Metrics of different periods are all compared by the longest period among them, the others combined by their Aggregation; the Takeaway says which were combined. Where a value is missing and the fit compares changes, it names the months with no value (up to four, then how many more) and says the changes into and out of them were left out.
- The link bends, the misses grow with the level, a few periods are far from the rest, the values are very uneven, or the link was different in the first half of the history: Ziffr gives the answer with a plain line above it, the effect without the far-off periods quoted, and never calls it strong.
- A Metric has Aggregation none beside another period, or one is calculated from another: a refusal naming them.

**Minimums and checks.** 8 + 4 per driver periods. Checks that apply: enough periods, enough that vary, gaps, mixed periods, far-off values, skew and ties (a caution), not a straight line, changing relationship, spread that grows, too many Metrics.

**Worked example.** Twelve months, the Metric B = 2·x + (−1)^x for x = 1 to 12 and one driver x. With n = 12, Sxx = 143 and Sxy = 292, the effect is 292/143 = 2.04, the intercept 13 − 6.5 · 292/143 = −3/11, the sum of squared misses 608 − 292²/143 = 1680/143, and 5329/5434 = 98.1 % of what moved is explained. The typical miss is √(1680/1430) = 1.08, and with 10 degrees of freedom t = 1.372, so the effect is likely between 1.92 and 2.17 per unit.

**Reference.** `packages/core/src/test/reference/fit.ts` works the same answer out another way: the design has a column of ones and no centring, the normal equations are solved by Cramer's rule with every determinant by Laplace expansion, the sum of squared misses is the sum of the squared residuals, every driver's LMG share is the mean over all k! orders, and the inflation (how well the other drivers account for a driver; 1 is not at all) and the partial link come from fits of their own. Effects, intercept, explained share, shares, inflation and partial links equal the exact fractions' nearest double (the partial link and the typical miss up to their final root); ranges agree to a relative 1e-9 with the reference's t quantile, which integrates the curve's density numerically. NumPy and SciPy fixtures (`fixtures/fit.py`, a test fails when the fixture is not from the script's current text) hold Anscombe's four data sets (intercept 3.0, effect 0.5, 66.7 % explained), a Longley-style set whose GNP and Population are nearly one Metric, an exact relation, and random sets with 1 to 6 drivers, to a relative 1e-9; the t quantile equals SciPy's `t.ppf` for 240 pairs of degrees of freedom and share. An exact linear relation gives its effects back exactly with a range of no width. A simulation of 800 series checks that the 80 % ranges hold the true effect and a new period's value about 80 % of the time.

## Importance

**In everyday words.**

- **What it tells you:** Which of these numbers goes with most of the movement?
- **For example:** You picked price and visits for revenue and want to see which counts for more.
- **Not when:** Your history is too short for What moves B?
- **It cannot tell you:** Which one made revenue move.
- **It can be wrong:** It shares out only what the chosen Metrics explain. The rest stays unexplained.

Function: `importance` in `packages/core/src/methods/fit.ts`.

**What it answers.** Which drivers account for most of what moved B?

**How it is worked out.** As the fit above, returning only each driver's share (LMG) and how much the drivers explain together. The explained share of every subset of the drivers is worked out exactly; a driver's share is the mean, over every order of adding the drivers, of the rise when it joins; the shares are divided by what is explained, so they add up to 1. For two drivers with explained shares a, b and a + b together (ab): the first's share is (a + (ab − b)) ÷ 2.

**Use it when.** You want a ranking of drivers that does not depend on the order they are listed in.

**Don't use it when.** As the fit; the shares are of what the line explains, not of B.

**Minimums and checks.** As the fit.

**Worked example.** One driver alone explains 50 % of B, another alone 30 %, and together 70 %. The first's LMG is (0.5 + (0.7 − 0.3)) ÷ 2 = 0.45 and the second's (0.3 + (0.7 − 0.5)) ÷ 2 = 0.25; together 0.70, so the shares of what is explained are 9/14 (64 %) and 5/14 (36 %).

**Reference.** As the fit: the reference averages over all k! orders by listing them. A test checks the two-driver formula above on generated data.

## Predict

**In everyday words.**

- **What it tells you:** What would this number be, going by the values I give for the others?
- **For example:** You expect 5,000 visits next month and want a rough idea of revenue.
- **Not when:** Your values are far outside anything you have recorded.
- **It cannot tell you:** What will happen. It is not a promise.
- **It can be wrong:** The link in the past may not hold next time.

Function: `predict` in `packages/core/src/methods/fit.ts`; the Takeaway is `predictTakeaway`.

**What it answers.** What is B likely to be if the drivers are these values?

**How it is worked out.** The fit is worked out again exactly from its periods, then ŷ = ȳ + Σ b·(x − x̄) at the values given, exact. The 80 % range is for a single period, ŷ plus and minus t·σ·√(1 + h), with h = 1/n + (x − x̄)ᵀ·Sxx⁻¹·(x − x̄) the leverage of the values: it widens away from what the drivers have been. Where the fit compared changes, a driver value counts from its latest level and B from its latest level. A value outside what its driver has been gets no range, only the point, and the Takeaway says "treat it as a guess".

**Use it when.** You want to read B off the line for values inside what the drivers have been.

**Don't use it when.**

- The values are outside what the drivers have been: the point is a guess and is said to be one.
- The link looks curved: a straight-line reading is rough, and outside what was seen Ziffr refuses.
- The values are not numbers, or the model is not one `fit` made: a refusal in words.

**Minimums and checks.** As the fit; the lines of its checks that still hold for a value (gaps, a curve, spread that grows) are carried to the answer.

**Worked example.** With the fit above (x from 1 to 12), x = 11 gives −3/11 + 11 · 292/143 = 22.19, and h = 1/12 + 4.5²/143 = 0.225, so the range is 22.19 plus and minus 1.372 · √(1680/1430 · 1.225) = 1.65: likely between 20.54 and 23.83. x = 13 is above the 12 seen: 26.27 as a point, no range.

**Reference.** `referenceValue` and `referenceBandSquared` in `test/reference/fit.ts` take h from the cofactor inverse of the uncentred normal matrix with the intercept in the design; the value equals the nearest double of the exact fraction and the range agrees to a relative 1e-9 with the reference's t. SciPy fixtures hold a value and its range for each data set.

## Needs (What does B need?)

**In everyday words.**

- **What it tells you:** What would another number have to be for this one to reach a value?
- **For example:** You want 50,000 in revenue and ask how many visits went with that.
- **Not when:** The other Metric has not clearly moved with this one.
- **Not when:** The value you want is far beyond anything so far: treat it as a guess.
- **It cannot tell you:** That reaching that value will get you there. It reads the past.
- **It can be wrong:** The other Metrics are held at their latest values. In real life they move too.

Function: `needs` in `packages/core/src/methods/fit.ts`; the Takeaway is `needsTakeaway` and the Recipe `whatNeeds`.

**What it answers.** B has to reach a value wanted: what would one driver need to be, with the others at their latest values?

**How it is worked out.** `predict` turned round for one driver: the value that gives the value wanted is exact, x̄ⱼ + (value wanted − ȳ − Σ of the others' b·(x − x̄)) ÷ bⱼ. Its range is the set of driver values whose range for a single period holds the value wanted; that is a quadratic in the driver value, bounded only where the driver's effect is clear (bⱼ² above t²σ²·(Sxx⁻¹)ⱼⱼ). Where it is not clear, or the value is outside what the driver has been, only the point is given and the Takeaway says "treat it as a guess". A value wanted more than 1,000 times the largest value B has had is not worked out. `predict` at the answer gives the value wanted.

**Use it when.** You have a value wanted for B and want to know what to work on, and the driver's effect has been clear.

**Don't use it when.**

- The effect cannot be told from these numbers, or is exactly 0: only a point, or a refusal ("has not moved with it at all").
- The value is higher or lower than the driver has ever been: the point is a guess, and with a curved link Ziffr refuses.
- You expect the other drivers to change: they are held at their latest values unless you give others.

**Minimums and checks.** As the fit.

**Worked example.** With the fit above, B = 20 needs x = (20 + 3/11) · 143/292 = 9.93, likely between 9.15 and 10.73, inside the 1 to 12 seen. B = 30 would need x = 14.8, above the 12 seen: the point only, "treat it as a guess".

**Reference.** `referenceNeedsRange` finds the ends of the range by halving the band's edge on fractions, from the answer outwards, which shares no step with the quadratic; the ends agree to a relative 1e-9 of the range's size. SciPy's `brentq` on the band's edge gives the fixtures' ends to 1e-7. Generated value wanteds check that `predict` at the answer gives the value wanted, and an exact relation gives a driver value back exactly.


## What-if chain (What if A changes?)

**In everyday words.**

- **What it tells you:** If this number were different, what has usually gone with that?
- **For example:** You ask what usually came with 10 % more visits.
- **Not when:** The change is bigger than anything you have seen.
- **Not when:** Your history is short. Ziffr then says so.
- **It cannot tell you:** What will happen if you really make the change. It reads what has gone together.
- **It can be wrong:** Each further step is less sure than the one before.

Function: `whatIf` in `packages/core/src/methods/what-if.ts`; the Takeaway is `whatIfTakeaway` and the Recipe `whatIfRecipe`.

**What it answers.** If A changes by this much, what happens to B, and then to C, which B has gone with?

**How it is worked out.** Every step is a link that is already worked out. A link from a Derived Metric's formula (one that reads no earlier period and no target; such a Metric is left out and named) is **worked out**: B(after) − B(before) is calculated on the values' text, so it has no range and the Takeaway says "worked out from its formula". A link from a fit is **estimated**: a change of x in the driver goes with a change of b·x in the target with the others held the same, and it has a "likely between" range. Each Metric reached is worked out once, from the changes of every Metric that drives it, and that change is the one shown and the one used further on; so the effect of a chain is the sum over its paths of the product of the effects along the path, exact. At most 2 steps and 12 Metrics (the one changed included) are followed, and at most 120 links looked through. Links that drive each other, or that run more than 2 steps from the Metric changed, are refused in words, not cut short. A fit handed over is checked against its own rows (the lowest and highest each driver has been, the strength word of each, the shape of its lines); the cautions it carries are taken as `fit` gave them, so hand over only fits that `fit` made.

*The range.* The links of a chain are estimated from the same periods, so their errors are not independent, and Ziffr does not assume they are. A Metric that rests on M estimated effects has each effect's range cut so that it fails at most 1 time in 5·M (the share 1 − 1 ÷ (10·M) of the t curve: the fit's own 80 % range for M = 1, the 95 % point for M = 2). Then all M effects are inside their ranges at once at least 4 times in 5 whatever their dependence, and the range of the chain, those ranges multiplied and added as ranges, holds the true effect whenever each effect is inside its own. The price is a wider range for a longer chain, which the numbers show (how many effects each Metric rests on). This holds for the links as they are given. The Recipe picks its links because they stood out from chance (and leaves out a driver that could not be told from these numbers, then fits again), which tends to make their effects look larger than they are and the ranges cover less often than they say; the Takeaway says so, and the range is a first look. Where a formula follows an estimated link, the formula is worked out on the range of the change. A Metric reached through both a link from A and one through B is the sum of the two paths.

**Use it when.** You want to read what a change in one Metric has gone with in others, and what that goes with in turn, in the Metrics' own units.

**Don't use it when.**

- You want a promise or a cause: a what-if reads what has gone together, said so in the footer; everything not named is taken as staying where it was.
- The change would take the driver beyond what it has been: the point is given with "treat it as a guess" and no range, and where the link looks curved Ziffr refuses for that Metric.
- Which of two Metrics that move together comes first matters: that cannot be told from the numbers. Ziffr reads the one that moves more closely with A as coming first, and says so.
- Values go to more decimal places, or span more orders of magnitude, than the work bound allows (`work-bound.ts`: a series, a level, the change), or the exact work is more than a Method may spend: refused in words before or while it is done, as for the fit (`work-bound.ts`). A link into the Metric changed is refused too: the change would come back on itself.
- The change is 0, is not a number, is too large to work with, or is a percent of a latest value of 0: refused in words. A percent counts from the size of the latest value, so "up 10 %" is up even where the value is below 0.
- No Metric has the 12 periods in common with A that the smallest fit needs: the Recipe says how many periods there are and how many are needed, not that nothing moves with A.
- A fit treated drivers as one (a driver moving too closely with another): the what-if says so, and the effect it uses is the one the fit gave the driver that stayed.
- The links were picked from many Metrics because they looked clear. The ranges are for each effect as estimated from its own periods; a link chosen out of many for how clear it looks tends to be overstated, so read a Recipe's answer as a first look and not as a measurement.

**Minimums and checks.** As each fit that is a link (8 + 4 per driver periods, variation, gaps, mixed periods, a straight line, spread). Fits counted by different periods are refused. The cautions of the fits that still hold (gaps, a curve, spread that grows, crowded drivers) are carried; a result with one is never strong, and the strength word is that of the weakest link it rests on.

**Worked example.** B = 3A + a small miss and C = 2B + a small miss over 12 months, with A between 1 and 12 and 7 the latest. The fit of B on A has the effect 422/143 = 2.951 (its standard error is 0.123 on 10 degrees of freedom) and the fit of C on B the effect 2545/1267 = 2.009 (standard error 0.043). If A goes up by 2: B goes up by 2 · 422/143 = 5.90, likely between 5.56 and 6.24 (2.951 plus and minus 1.372 · 0.123, each times 2: the 90 % point of the t curve, one effect), and C goes up by 2 · 422/143 · 2545/1267 = 11.86. C rests on two effects, so each is cut at the 95 % point (1.812): the effect of B on A is between 2.728 and 3.174, that of C on B between 1.930 and 2.087, and the range for C is between 2 · 2.728 · 1.930 = 10.53 and 2 · 3.174 · 2.087 = 13.25.

**Reference.** `referenceWhatIf` in `test/reference/what-if.ts` takes the effects and their standard errors from the uncentred normal equations by Cramer's rule, lists the paths one by one, and tries every corner of the box of the effects' ranges for the lowest and highest result (the change is a sum of products in which each estimated effect stands once, so its extremes are at the corners), with the t quantile from the numerical integration; the effect is the double nearest to the exact sum and the range agrees to a relative 1e-9. NumPy and SciPy fixtures (`what-if.py`) hold chains of one, two and three links. A formula worked out on ranges is held to `referenceEvaluate` at every corner. A simulation of 200 or more seeded worlds checks that the one-link range holds the true effect about 4 times in 5 and the chain's at least that often.


## Heads-ups: moving together and stopped moving together

**In everyday words.**

- **What it tells you:** Have two of my numbers started or stopped moving together?
- **For example:** Without asking, you hear that returns now rise a month after orders do.
- **Not when:** You want to check one pair yourself: ask about that pair.
- **It cannot tell you:** Whether one made the other happen.
- **It can be wrong:** Two numbers with the same yearly pattern can look linked.

Functions: `pValueOfR` in `packages/core/src/methods/p-value.ts`; `benjaminiHochberg` and `adjustedChances` in `false-discovery.ts`; `scanPair`, `scanPairs`, `effectiveCount`, `autocorrelations`, `strongInBoth` and `exactAtLeast` in `pair-scan.ts`; `headsUpsFrom` in `heads-up.ts`. The job that fills the pair table and the one function that reads it for a person are `scanWorkspace`, `headsUpJob` and `listHeadsUps` in `packages/core/src/heads-ups.ts` (not a calculation module: it reads and writes, it does not calculate).

**What it answers.** Which pairs of Metrics have started moving together, and which have stopped, with nothing said when nothing stands out?

**How it is worked out.** For every pair of a Workspace's Metrics on their Common Period (the same Period, or one step apart), always on how each Metric changed from the period before (growth removed), over the latest 120 periods:

1. *Delays.* For each delay from 3 periods either way to none (7 in all, the first Metric moving first for a positive delay) the pairs are "the leader's change that many periods before the follower's"; a delay needs at least 12 pairs and both series changing. r is Pearson's r in two passes over the centred values.
2. *Pairs that count.* A Metric that follows its own past (a running total, a moving average) makes pairs of changes worth fewer than they look. Bartlett's rule gives the effective count: n ÷ (1 + 2·Σ ρx(k)·ρy(k)) over the first n ÷ 3 delays (at most 12), the autocorrelations ρ read from each whole series, never more than n.
3. *The chance by luck* of r over that many pairs is the two-sided chance of Student's t with count − 2 degrees of freedom, worked out as the regularized incomplete beta function I at x = 1 − r² (`pValueOfR`). The best delay has the smallest chance; the pair's chance after the delays is that chance times the number of delays looked at, at most 1 (`pDelays`).
4. *Both halves.* The pairs of the best delay in time order are cut in two. The pair's chance `p` is the largest of `pDelays` and the chance of each half on its own: a link is only as sure as its weaker half. This is what the correction reads.
5. *Conditions.* A pair "meets" the conditions that do not depend on the other pairs when its `p` is at most 10 %, |r| is at least 0.7 over all the pairs and in each half, all on the same side of 0 (decided exactly, on the values' text, wherever a pair comes near 0.7), and every suitability check of a lag passes with nothing to say: a pair with a gap, a far-off value or very uneven values is left out, not shown with a caution.
6. *The history before.* The same is worked out for the history before the last 6 periods (it needs 12 pairs again), and the correlation at that delay over the last 6 periods, with the chance that the link dropped: the drop of Fisher's z against the spread of both (one-sided, the normal curve).
7. *The correction for the number of pairs looked at* is Benjamini and Hochberg's step-up rule at 10 %: with m chances sorted, find the largest rank k whose chance is at most 0.1·k ÷ m and report everything at or below it. **m is the number of rows the person may see**, not the Workspace's (see below). A pair is reported as moving together when it meets the conditions, is reported by the correction and its strength word is not "can't tell from these numbers"; as stopped when its history before would have been reported, its last 6 periods have |r| under 0.3 and the chance that the link dropped is reported by the same rule among the pairs that had been moving together. A pair that stopped is not also reported as moving together. Pairs a scan did not get to (see below) are not pairs looked at: each is counted as a test with a chance of 1 in all three corrections (moving together, the earlier history of a pair that stopped, and its drop), so the bar for the others is never lower than a full scan's, and the Takeaway's numbers say how many pairs were looked at and how many were not scanned.

**Use it when.** You want Ziffr to say, without being asked, that two Metrics have started or stopped moving together.

**Don't use it when.**

- You want to know whether two Metrics you picked move together: that is a correlation, which answers for any two Metrics and any history of 6 periods or more.
- A Metric has seasons the other shares: the changes of two Metrics with the same yearly pattern correlate, and that is true and not new. Ziffr reports it as moving together.
- You want what causes what: a Heads-up says what has gone together. The footer says so.

**Minimums and checks.** 12 pairs of changes at a delay; both series changing; the two series end no more than 3 periods apart and the pair's last period is no more than 6 periods before today; at most 200 Metrics and 20,000 pairs a scan. The Heads-up needs a link of at least 0.7, so a weaker one is never reported however sure.

**What is not the person's to see.** The pair table is computed once per Workspace and nobody but the core reads it. A person's Heads-ups read only the rows whose two Metrics they may see, and the correction counts only those rows: the same pair is reported or not whatever the person cannot see, and a Metric hidden, archived or deleted is gone at once. Nothing in a sentence, a count, the order or the chance under Show the numbers depends on a Metric they may not see: which pairs are related (a Derived Metric and what it is worked out from) is judged over the Metrics they see, and in a Workspace with more than 200 Metrics their pairs are scanned over their own Metrics, so the cap cannot drop a pair of theirs for another person's Metric.

**Worked example.** (1) Over 4 pairs with r = 0.9 the chance by luck is exactly 1 − 0.9 = 0.1 (with 2 degrees of freedom the chance is 1 − |r|), and over 3 pairs r = 0.5 gives 2/3. (2) Twelve pairs of two series that each have ρ1 = 0.5 and nothing at the other delays are worth 12 ÷ (1 + 2 · 0.25) = 8 pairs. (3) The chances 0.005, 0.01, 0.03 and 0.04 at 10 % have the bounds 0.025, 0.05, 0.075 and 0.1, and all four are reported; 0.03 and 0.2 have the bounds 0.05 and 0.1, so only 0.03 is; 0.06 and 0.07 have the same bounds, the first is over its own bound and the second is within its, and a later rank rescues an earlier one, so both are reported.

**Reference.** `test/reference/heads-up.ts`: the chance by the integral of cos^(ν−1) over the angle with sin = |r| (Gauss-Legendre, Stirling for ln Γ), the closed finite sums of Abramowitz and Stegun for whole degrees of freedom, and the cases above worked by hand; Benjamini and Hochberg's rule decided on exact fractions; the effective count from exact autocorrelations; each delay's pairs by position in a list and r from the exact r². SciPy and NumPy (`fixtures/heads-up.py`: Student t, `pearsonr`, `false_discovery_control`, `np.correlate`, `np.corrcoef`) agree to a relative 1e-9, and the whole scan of a pair is written out again in the script and agrees on every delay, chance, half and drop. `heads-up-simulation.test.ts`: 150 Metrics of independent noise, of trends and random walks, and of noise that follows its own past (autoregressive, moving averages up to 12 months, running totals of running totals) give no Heads-up in at least 99 of 100 runs each, and, in `heads-up-pair-simulation.test.ts`, a planted pair is found at every delay from 3 either way, and a pair that carries on is not said to have stopped.
## Heads-ups about one Metric: change of direction, Target out of reach, unusual for the season

**In everyday words.**

- **What it tells you:** Did one of my numbers turn around, miss its Target or look odd for the time of year?
- **For example:** Without asking, you hear that sign-ups started to fall in January.
- **Not when:** You want to know what made it happen: Ziffr does not say.
- **It cannot tell you:** Why it happened.
- **It can be wrong:** Numbers go up and down by themselves, so a Heads-up can be a false alarm.

Functions in `packages/core/src/methods/heads-up-single.ts`: `singleHeadsUpsFrom` (the Heads-ups), `changeChance` and `shiftChance` (a change of direction), `lineAt`, `lineBelow`, `lineAbove`, `driftBelow`, `driftAbove` and `reaches` (a Target), `newValueChance` (a season), `recentDate`, `turned`, `farApart`, `unlikelyToReach`, `onTheSide` (the conditions), `twoLinesMisses` and `targetHeadsUp`. They read the Method of the change point (`change-point.ts`), the forecast and its reach chance (`takeaways/forecast.ts`, `reach-chance.ts`), the usual range (`quantiles.ts`) and the correction of the pairs (`false-discovery.ts`). `listHeadsUps` in `heads-ups.ts` gives each person the Heads-ups of all kinds.

**What it answers.** Has one Metric done something that stands out, with nothing said when nothing does? Each Metric is judged on its own values, in its own Period, and only on values that are final (nothing waiting for Approval or sent back: `value-state.ts`, the rule Alerts read too).

**How it is worked out.**

1. *Change of direction.* The change point of the latest 120 periods is at one of the last 3 dates it can try (the later part has 4, 5 or 6 values), the trend turned (one slope up and the other down), the two straight lines are at least 2 typical misses apart at the latest period, every suitability check of a change point passes with nothing to say, and the misses of the two lines do not carry over from one period to the next. Its chance by luck is the larger of two: the change point's own (the F ratio of two lines against one, `(SSE₁ ÷ SSE₀)^((n − 4) ÷ 2)`, times the dates tried, with the periods worth n · (1 − ρ) ÷ (1 + ρ) where the misses follow their own past with first autocorrelation ρ), and the chance that the mean change from one period to the next differs before and after the date (Student's t, pooled variance, exact on the values' text, times the dates tried). The first holds for a Metric around a line, the second for one that wanders, a running total, which a straight line's misses cannot tell from a change.
2. *Target out of reach.* The Metric has a Target Range (higher is better: at least the lower end; lower is better: at most the upper; closer to target: both). The forecast of the Takeaway (a plain trend or the trend with the yearly pattern, by the rule of `forecast-choice.ts`, with no caution) gives a reach chance under 20 % for the period the forecast looks ahead to by default (14 days, 6 weeks, 3 months, 2 quarters, 2 half years, 1 year), with 2 or more periods left, or with fewer where one period ago the straight line without the latest value met the Target. The straight line through the latest 24 periods (at least 8), read at the same period, is below the Target's end by more than the line's own uncertainty allows: its chance is Student's t with n − 2 degrees of freedom at (line − end) ÷ √(s² · (1/n + (x₀ − x̄)² ÷ Sxx)), where the misses follow their own past the variance is (1 + ρ) ÷ (1 − ρ) times larger and the degrees of freedom are n · (1 − ρ) ÷ (1 + ρ) − 2, rounded down; where the line's chance is not the one that counts: the Target's chance is the larger of the line's and the chance read from the changes alone, Student's t with changes − 1 degrees of freedom at (mean change − (end − last value) ÷ periods ahead) ÷ (s ÷ √changes), which is the one that holds for a series that wanders (a line's misses are not independent there, a series' changes are). For a Target with both ends it is twice the smaller of the two. A line whose misses carry over, or follow their own past by more than 0.2 (first autocorrelation), is not used, and neither is a Target period that is already over.
3. *Unusual for the season.* The latest value is outside the usual range (10th to 90th percentile) of the earlier values at the same place in the season (12 for months, 4 quarters, 7 days, 52 weeks, 2 half years; not for yearly Metrics), at least 2 of them, on the side of their mean that "high" or "low" says, and the checks of the usual range (periods, variation, gaps, level shift) pass with nothing to say. Its chance by luck is the two-sided chance of Student's t with k − 1 degrees of freedom at |latest − mean| ÷ (s · √(1 + 1/k)) over the k earlier values.
4. *The correction.* The conditions about the Metric alone (all of the above except the chance) are applied first: a Metric that does not meet them has a chance of 1 and still counts. The chances of all Metrics and all three kinds are then corrected together with Benjamini and Hochberg's step-up rule at **1 %**, not the 10 % of the pairs: these kinds look at every Metric on its own, and Ziffr must stay quiet on noise (at 10 % a Workspace of noise would give a false Heads-up about one run in ten). m is the number of tests worked out for the Metrics the person may see.
5. *Said once.* A change of direction and a Target out of reach and a value unusual for its season carry the key of the kind and the Metric alone (a key names Metrics only): each is told once until it has ended and returned. The Heads-ups are kept for 10 minutes at most, matched against the Metrics the person sees, their names and Targets, today's period and a fingerprint of their values, so a value that changed, was approved or sent back is never answered from an older result.

**Use it when.** You want Ziffr to say, without being asked, that a Metric turned around, that its Target is likely out of reach, or that its latest value is unusual for the time of year.

**Don't use it when.**

- You want to know about one Metric you picked: use the change point, the Recipe "Will we reach the Target?" or the usual range, which answer for any Metric and a shorter history.
- You want the latest value judged against what is normal for the Metric as a whole, ignoring the season: that is the usual range without a season.
- You want what made it turn: the footer says it shows when, not why. A Target Heads-up says it carries the past forward and is no promise. The Heads-up about a season says it compares the value with the earlier ones and not what made it differ (a message needs a footer).

**Known limit.** A yearly Metric has one period left at the forecast's default horizon, so a Target out of reach is only told for it through the rarely met "was on pace a period ago" branch; it needs a straight line that was on the Target without the latest value and is clearly below it with it. In practice a yearly Metric's Target is not told about.

**Minimums and checks.** A change of direction needs 8 periods (the change point), a Target 8 periods and a Target Range, a season at least 2 earlier values at the latest value's place in the season (so 2 years of months before the latest, 3 in all) and 8 periods in all. The latest period must be no more than 6 periods before today. The chances and the thresholds make the smaller Heads-ups mostly quiet in a big Workspace, as intended: for a value to be unusual for its season with the correction over m checks, its distance from the earlier values at the place, in their sample deviations, must be at least

| earlier values | m = 1 | m = 10 | m = 100 | m = 450 |
| --- | --- | --- | --- | --- |
| 2 | 78 | 780 | 7,800 | 35,000 |
| 3 | 11.5 | 36 | 116 | 245 |
| 5 | 5.0 | 9.4 | 17 | 25 |
| 8 | 3.7 | 5.7 | 8.4 | 10.5 |
| 12 | 3.2 | 4.6 | 6.2 | 7.3 |

(for the best of the checks; the others need more). So with 2 or 3 earlier years a spike has to be far outside to be told; with 5 or more years it is a few deviations. Quiet is a result.

**What is not the person's to see.** Nothing is kept: a person's Heads-ups of these kinds are worked out when they are asked for, from the final values of the Metrics they may see and in use, and the correction counts only those Metrics' tests. No Metric they may not see, its values, its name, or the number of Metrics in the Workspace, goes into a sentence, a count, the order or a chance under Show the numbers. A Metric hidden, archived or deleted is gone at once.

**Worked example.** A line through 1, 3, 2, 4 at the places 0 to 3 has the slope 4/5; its sum of squared misses is 9/5, so s² = 9/10; read at place 4 its value is 4.5 and its variance 9/10 · (1/4 + (5/2)² ÷ 5) = 27/20. Earlier values 10 and 12 and a latest value 20 are 9 ÷ (√2 · √(3/2)) = 3√3 sample deviations out: with 1 degree of freedom the chance is 1 − (2/π) · atan(3√3) = 0.121, far above 1 %.

**Reference.** `test/reference/heads-up-single.ts`: a line by the normal equations on exact fractions with no centring, Student's t from the density (Gauss-Legendre, `heads-up.ts`), the two-sample chance from the definition, and every date of a change point tried by the normal equations. SciPy and NumPy (`fixtures/heads-up-single.py`: `np.polyfit`, `scipy.stats.t.cdf` (the line and the changes) and `t.sf`, `scipy.stats.f.sf` for the change point's F ratio, `scipy.stats.ttest_ind`) agree to a relative 1e-9 (1e-8 for the chances of a change). `heads-up-single-simulation-a` to `-f` (`.test.ts`, run in parallel): 150 Metrics where nothing happens (independent noise, trends and random walks, noise that follows its own past, a steady yearly pattern), each with a Target it meets about as often as not, give none of these Heads-ups in at least 99 of 100 runs; a planted turn, a Target missed and a spike are found and named alone.

## Before and after

**In everyday words.**

- **What it tells you:** We changed something on a day. Did the number then leave its old path?
- **For example:** You started a new price on 1 November. Ziffr compares the numbers after that date with where the earlier numbers were heading.
- **Not when:** You have fewer than 6 periods before the day.
- **Not when:** Something else changed on the same day: the two cannot be told apart.
- **It cannot tell you:** Whether your change made the difference.
- **It can be wrong:** Numbers go up and down by themselves. When nothing changed, Ziffr still says it did about 1 time in 20, or more often if each value follows the one before. It can also miss a small change.

Functions: `afterDate` in `packages/core/src/methods/before-after.ts`; its Takeaway is `afterDateTakeaway`; the t curve it reads is `tQuantile` in `packages/core/src/methods/t-curve.ts`.

**What it answers.** Did this Metric run above or below where its own trend pointed after a date, and by how much? ("Did the March campaign work?") With a second Metric that should not have been touched, the same question for it, beside.

**How it is worked out.** In short: Ziffr draws a straight line through the periods before the date, carries it on, and compares the periods after with it. It claims a change only when the gap is clearly larger than the usual ups and downs.

**The line and the gap.** The trend is the least-squares straight line through the periods before the date, by their place in the calendar (a period without a value leaves a longer step and is never filled in). The periods that start on or after the date are "after"; the one period that began before the date and runs past it holds both and is left out of both, and the Takeaway says so. The gap is the mean of the values after, less the mean of the line's values there. Sums, means and the line are exact on the values' text; the gap is the double nearest to its exact value.

**The range.** The range is the textbook range for the mean of m new values about a line fitted to n: the gap ± t · s · √(1/m + 1/n + (x̄ₐ − x̄)² ÷ Sxx), with s² the squared misses of the line before the date ÷ (n − 2) and t the point of Student's t curve with n − 2 degrees of freedom below which 90 % lie (so that the range holds 80 %); year on year the noise is worked out from the weights of the values, not from n − 2 rows.

**The range, year on year.** Let σ² be the noise of one value (a yearly pattern that stays the same is gone from the changes). A change is c = D v, with D one row per change (+1 at its value, −1 at the value a season before); the line fitted to the k changes has the residual matrix M = I − H (H the hat matrix of the places), so its squared misses are SSE = cᵀ M c and E[SSE] = σ² · tr(MC), with C = D Dᵀ (2 on the diagonal, −1 for two changes that share a value). So σ̂² = SSE ÷ tr(MC) is unbiased (for a plain line C is the identity and tr(M) = k − 2, the usual divisor). The gap is the mean of the m periods since, less the mean of the values a season before them, less the line read at the mean place, which is the noise of the periods since plus a weighted sum a of the values before the date, so its variance is exactly σ² · (1/m + aᵀa). That counts that a value a season before a period since also sits in a change before the date, which the first rule (independent changes) left out: its range was too small by a factor of 1.26 to 1.44 at 36 months. SSE is a sum of squares with the eigenvalues of M C as weights, so Satterthwaite's degrees of freedom are tr(MC)² ÷ tr(MCMC), rounded down (for a plain line k − 2). The first rule, ⌊2(n − 2) ÷ 3⌋, was right only for a long history. The gap and SSE are not exactly independent here (they are for a plain line), which is why the rate of wrong claims is measured below and not taken from this.

**As a share.** Where the trend points above 0 the gap and its range are said as a share of it, with the range of the share counting the uncertainty of the level it is a share of: Fieller's interval for the ratio ρ of the mean after to the line's level there, the ρ with (Y − ρE)² ≤ t²s²(1/m + ρ²q), q = 1/n + (x̄ₐ − x̄)² ÷ Sxx, which holds zero exactly where the range of the gap does and is wider and lopsided where the level is not far above 0; where it is not clearly above 0 no share is said, and the gap is in the Metric's unit.

**When a change is claimed.** The latest 120 periods before the date and the first 120 since it are used, and the Takeaway says when more were given. The 80 % range is printed to read the size by, but a claim is made on a stricter bar: the sentence says a change only where the gap is further from 0 than t · s · √(1/m + 1/n + (x̄ₐ − x̄)² ÷ Sxx) with t the point of the curve below which 97.5 % lie (the half-width of the 95 % range, `CLAIM` and `bar`), and then says "a Metric with no change would be told this in about 1 case in 20". Otherwise it says the numbers "can't tell a change from its usual ups and downs, so no change is claimed", even where the printed 80 % range leaves out zero. Why two levels: a range that is wide enough to claim on would hide the size, and a range that shows the size is wrong 1 time in 5 as a claim, and a claim is acted on.

**How often a claim is wrong.** The rate was measured on seeded simulations of a Metric with no change, 1,000 runs for each cell (`before-after-claim-rate.test.ts`): monthly 24, 36 and 48 values before the date with 6 and 12 since, quarterly 12 and 16 with 1 and 2 since, weekly 60 and 64 with 2 since (60 also with 6), daily 15 with 7 since, each with no season and with a season of amplitude 2, 3, 4 and 6 whose peak falls in a random period of the year, and with a season of 3 on a trend, against noise of 2 on a level of 100. A Metric with no change was told it changed in 0.9 to 5.5 % of runs (the test holds it at 6 %), where the 80 % range said it in 11 to 32 %. A faint season (amplitude 2 to 4 against noise of 2) is too faint to read year on year and too faint for a plain line to follow, and before a claim also needed the year-on-year reading to point the same way (`backed`) a Metric with no change was told it changed in 8 to 20 % of runs there (monthly 24 with 6 since and amplitude 2: 10.8 %, weekly 60 with 6 since: 19.8 %). This holds where the ups and downs do not carry over from one period to the next, which is why the sentence says "a Metric with no change, whose ups and downs do not carry over from one period to the next, would be told this in about 1 case in 20". Where each miss is half the one before (carry-over 0.5) the Method sees it in about half of the runs and makes no claim, and a claim used to be made in up to about 1 in 4. **A short history that cannot rule out carry-over** now gets no claim either (`cannotRuleOutCarry`): under 36 periods where r₁ is above 0.1; read year on year, under 48 changes where r₁ is above -0.3 (under 10 changes), -0.2 (under 18), 0.1 (under 36) or 0.2 (under 48). With it, a Metric with no change and a carry-over of 0.5 or 0.8, or a random walk, is told it changed in at most 7 % of runs (the test holds it there for monthly 24, 36 and 48 values, quarterly 8, 12 and 16, weekly 60 and 104 and daily 15, each with no season and seasons of 3 and 6). The price, on a real step: 16 quarters with a 10 % step, 66 % of runs instead of 80 %; a seasonal monthly Metric with a 10 % step, 2 years 39 % instead of about 80 %, 3 years 80 % and 4 years 74 % instead of over 90 %; a daily Metric (15 days) with a 10 % step, 56 % instead of 65 %.

**What the bar costs.** What the bar costs, in the share of runs that find a real step (1,000 runs per cell, noise of 2 on a level of 100, so a step of 5 % is 2.5 times the noise):

| Values before the date, since | No season, step 5 % | No season, step 10 % | Season of 6, step 5 % | Season of 6, step 10 % |
|---|---|---|---|---|
| Monthly 24, 6 since | 53 % | 70 % | 20 % | 36 % |
| Monthly 36, 6 since | 78 % | 92 % | 54 % | 83 % |
| Quarterly 12, 1 since | 19 % | 53 % | 6 % | 23 % |
| Quarterly 16, 2 since | 35 % | 66 % | 12 % | 32 % |
| Weekly 60, 2 since | 43 % | 78 % | 11 % | 29 % |
| Daily 15, 7 since | 22 % | 55 % | 7 % | 22 % |

Before a short history had to rule out carry-over, the same cells (same order of columns) were: monthly 24, 63, 86, 44 and 85 %; monthly 36, 78, 92, 65 and 99 %; quarterly 12, 26, 68, 14 and 50 %; quarterly 16, 46, 82, 30 and 83 %; weekly 60, 44, 80, 24 and 61 %. The lower rates are accepted on purpose: Ziffr would rather say nothing than call a drift a change.

Where a season is read year on year the history before the date is used twice, so the bar is higher and a small step is found less often.

**Small steps and a second Metric.** A step too small for the bar is said as it is: the numbers can't tell it from the usual ups and downs, and the printed range still shows how large it may be. A Metric set beside it that also ran further from its own trend than its earlier ups and downs account for gets a line saying so, with the same bar: one Metric with no change does that in about 1 case in 20, and two whose ups and downs are not linked do it together in about 1 case in 400, so something else may have moved both. No strength word is given: it is a range, not a verdict. Where the misses of the line before the date carry over from one period to the next (below), or lie exactly on a line (the bar is then 0), no change is claimed and the sentence says why.

**The past misses.** That formula trusts the line, which a Metric that drifts does not follow. So on the straight path the same kind of line is also tried on the past, over the latest 120 values before the date: from every origin with k values, k from half of them on (at least four origins where the values allow it, never fewer than 4 values), the line on the first k values is carried over the next m, and |gap| is divided by the standard deviation the formula gives that gap, taken with σ = 1. The size that at least 4 in 5 of one more would stay within (rank ⌈4(j + 1) ÷ 5⌉ of j sizes, the largest where j is too small; a line with no miss at all gives no size) takes the place of the t point where it is at least 1.25 times that point: the past origins overlap and are few, so a smaller difference is noise. The range then widens, the share's range with it, and the claim bar becomes the larger of the 95 % half-width and the widened 80 % one. With fewer than 4 sizes (fewer than m + 7 values before the date) no range is said, only the gap. The year-on-year path is unchanged. Measured (made-up series, seeded, 300 per case, 12 to 57 values before the date, 3 or 6 since), runs that get a range: on drifting series it held 62 to 84 in 100 (before 27 to 54), not the 72 to 88 aimed for, and 33 to 78 in the runs without the carry-over caution (before 11 to 52); on a steady series 82 to 88 (before 78 to 84); on a season with a trend and 18 values before 98 to 100, far wider than needed. A claim at any step is made about as often as before; on a steady series under 36 values a real step of 10 % is called fairly or quite sure in 47 to 50 runs of 100 (before 70 to 82), because the test for values that run on fires there too.

**A yearly pattern (like with like).** A straight line knows nothing of seasons: a Metric that is flat but peaks every December has a December after the date that the line calls a change (a simulation of a flat level with a December peak and nothing changed said "ran about 18 % above where its trend pointed" and that its range left out zero in 200 of 200 runs). So where the Metric has a season (a month has 12 periods, a week 52, a quarter 4, a day 7, a half 2; a year has none) and it holds the same period a year before for at least 8 periods before the date and for one since, the periods are set against the same period a year before, which takes any pattern that stays the same out of the comparison: the change of each period is its value less its value a season earlier (that earlier value must lie before the date), the straight line, the gap and the range of the one above are worked out for those changes, and the levels are put back by the mean of the values a year before the periods since.

**Why year on year.** This is chosen over refusing the Metric because a refusal would leave a Metric with a real pattern and a real change with no answer, and over a seasonal forecast of the trend because it needs no more than one earlier year and no pattern to fit. It is used where the straight line of the changes misses clearly less than the straight line of the values: twice the squared miss of the changes (SSE ÷ (n − 2), exactly) is less than that of the values (`YEARLY_BAR`). With no pattern the changes are about twice as uneven as the values (each holds two ups and downs), so that bar is passed only where the pattern is at least three times the unevenness it hides in.

**Smaller patterns.** A smaller pattern is told another way, from the values before the date alone: the misses of their straight line, sorted by their place in the year (the month, say), differ between places 5 times as much as within one (the ratio of two mean squares, each over its degrees of freedom, exactly; at least 8 degrees of freedom within; `SEASON_BAR`). With no pattern that is passed in 2 % of runs at 2 years of months and in none at 3 or 4; a pattern of amplitude 4 on noise of 2 passes it in 86 % of runs, one of 3 in 45 %. A fainter one still (the ratio is 2, `SEASON_MAYBE`, passed in some runs with no pattern: the cost is only a caution and no claim there) is not read year on year, as it would double the unevenness for little: the straight line stands, with a caution that a yearly pattern may be there and no claim of a change (the sentence says the gap and its range and that the pattern may be the whole reason). Where a pattern is too faint to be read year on year, the plain line is used and a claim also needs the year-on-year reading, where it can be worked out, to point the same way and to be further from 0 than the half-width of its own 80 % range (`backed`): a plain line through a year and a bit of a faint wave points wrongly by about the height of the wave, which the noise it measures does not cover, and the year-on-year reading is exact for any pattern that stays the same. This is what keeps the rate at 1 in 20 for a faint season; it costs power where there is no season at all (a step of 5 % in 36 months with 6 since is found in 78 % of runs, not 92 %). A period since the date with no value a year before (before the date) is left out, and the Takeaway says so; no share of where the trend pointed is said (a share of a year-on-year change has no meaning), the gap and its range are in the Metric's unit, and the sentence, the basis and the assumption say what the gap is measured against: the periods since the date minus the same periods a year before is compared with where the change from a year before had been heading (the straight line of the changes, carried on), so "ran about 10.0 above where its change from a year before pointed" and not "above the year before": a Metric that grows by 12 a year with nothing changed is 12 above the year before and on the line of the changes. A daily Metric has its pattern through the week, not the year, and is set against the same day a week before, in those words.

**Measured.** In a simulation of 200 runs of 2, 3 and 4 years of months (a level of 100, a December peak of 40, noise of 2) nothing changed is said to have moved in 18, 24 and 19 % of runs (the 1 in 5 of the 80 % range, which was the bar for a claim then and which a Metric with no season has too; before: 100 %; with the bar above, it is under 8 %), and a level that rose by 10 % from 1 November was found in 97, 99 and 100 % of runs (before: 100 %, by the same peak, whatever the change). Moderate patterns (a December peak of amplitude 3 or 4 on noise of 2, 3 years, date 1 November, 200 seeded runs): nothing changed was said to have moved in 56.5 and 61.0 % of runs before the fix (the straight line, 17.5 % with no pattern), and in 11.0 and 17.5 % after (16.5 % with no pattern); with amplitudes 6, 10 and 20, 31.0, 20.0 and 20.0 before and 20.0 after.

**Too little history.** Too little history cannot tell a season from a change (a Metric with a season never makes a claim before it has at least 8 periods before the date with a value a season earlier: 20 months of values before the date if monthly, 12 quarters, 60 weeks, 15 days or 10 half-years, and none where no period since the date has a value a season before). With 3 changes the false claims measured 7.8 to 14 % even with the exact noise above, because the line is fitted to too few changes and the choice between the two readings is made on the same few values; from 8 it is 5.4 % or less. The cost is plain: Did it work needs about 20 months of history before the date on a monthly Metric, 12 quarters on a quarterly one and 60 weeks on a weekly one, and until then says so and makes no claim: the straight line stands, and the Takeaway cautions ("too little history to separate a yearly pattern from a change") and makes no claim, whatever the line's misses look like (14 months before the date and a December peak of 20: a claim in 27.0 % of 200 runs before, none after, all with the caution). An earlier version held the claim back only where the misses of the line carry over from one period to the next, as a hump of a season does; for a weekly Metric (a season of 52 periods) seen over 24 to 36 weeks that test almost never fired (4 or fewer of 600 runs at 24 weeks), and a flat level with a yearly hump of amplitude 6 was called a change in 77.7 % of runs (6 weeks since the date; amplitude 3 with a random peak: 40.5 % at 36 weeks; the 1 in 5 of the old bar). Weekly cells (600 seeded runs each, 24 and 36 weeks, amplitude 0, 3, 6, the peak right after the date or random, 2 and 6 weeks since) now claim a change in none of the runs and say the caution in all of them. The cost: with so little history a real change is not called one either (a level up 10 % is called a change in 0 % of these runs, where before it was 87 to 100 % when the hump was small and 12 to 23 % at 36 weeks and amplitude 6). Ziffr says so and waits for more history.

**Use it when.** You know when something started and want to see whether the Metric ran away from its own path afterwards, and by how much.

**Don't use it when.**

- You have fewer than 6 periods before the date: refusal, with how many there are.
- The Metric has a strong pattern through the year and less than a year and 8 periods of history before the date (20 months, monthly): the line knows nothing of seasons, so the ups and downs of the season count as spread (the range grows) or, if the periods after fall in another part of the year, can look like a change. With more history the periods are set against the same period a year before (see A yearly pattern). A caution says there is too little history and no claim is made. This holds with or without a pattern, for every Metric that has a season: a daily one with under 15 days before the date, a weekly one under 60 weeks, a monthly one under 20 months, a quarterly one under 12 quarters, a half-yearly one under 10 half-years (only a yearly Metric has none).
- Something else changed on the same date: the Takeaway says it compares with the earlier trend and does not show what made the difference; a Metric set beside it, which the change should not have touched, helps, and a caution says when it moved too.
- The values before the date lie exactly on a line (year on year: the changes do): the range has no spread to go by, so no change is claimed and the sentence says the check cannot judge the gap.
- The ups and downs carry over from one period to the next (a slow wave, a run of good months): the range counts each period as independent, so it is too narrow. The Takeaway says it assumes they do not. Where the misses of the line before the date carry over (r₁ above 2 spreads, see Ups and downs that carry over) no change is claimed and the sentence says why; the test sees a carry-over of 0.5 in about half of the runs, and on a short history no claim is made where that carry-over cannot be ruled out (How often a claim is wrong, above), so a claim is wrong in at most about 1 in 14 in the cases measured.

**Minimums and checks.** 6 periods before the date (the periods the line is fitted to, counted the same in the sentence, the basis and Show the numbers). Checks that apply: enough periods, enough that vary and gaps (on the whole series, the values before, the period that holds the date and those after); a Method has no far-off or level-shift check, since a step is what it looks for. A date that is not a day, nothing after it, numbers too large to work out a range from, and a difference too small to write out are refusals in words.

**Worked example.** Values 1, 3, 2, 5 before and 8, 9 after, one a month (the Takeaway needs 6 before; the arithmetic is the same). The line is 1.1 + 1.1 · position (positions 0 to 3). The periods after are at 4 and 5, mean 4.5, where the line points to 6.05; they average 8.5, so the gap is 2.45. The line misses by −0.1, 0.8, −1.3 and 0.6: squared 0.01 + 0.64 + 1.69 + 0.36 = 2.7, so s² = 1.35. 1/m + 1/n + (4.5 − 1.5)² ÷ 5 = 0.5 + 0.25 + 1.8 = 2.55. With 2 degrees of freedom the 90 % point is 1.8856, so the range is 2.45 ± 1.8856 · √(1.35 · 2.55) = 2.45 ± 3.50, between −1.05 and 5.95: the periods after are not clearly away from the trend.

**Reference.** `referenceShareRange` finds the ends of the share's range by bisection on the inequality itself, where the code solves the quadratic; `referenceAfter` in `packages/core/src/test/reference/before-after.ts` solves the normal equations by Cramer's rule and sums the misses from the residuals, and gets the variance of the gap from the covariance matrix of the fit, c'(X'X)⁻¹c with c = (1, mean position after), where the code uses the closed form above; the t point is the incomplete beta function by Lentz's continued fraction and bisection, where the code uses the finite sums of Abramowitz and Stegun 26.7.3 and 26.7.4. `referenceYearOnYear` takes the changes of every period by position, fits them from scratch and decides the bar by cross-multiplying the two squared misses; `referenceYearlyNoise` builds the change matrix D, the hat matrix and the products M·C as dense matrices and takes the traces, and the Method's divisor, spread of the gap and degrees of freedom are held to it, and to a simulation of 40,000 runs that uses neither (`before-after-noise.test.ts`); the code equals it exactly in the gap, the levels and the count left out. The code equals the reference exactly in the line, the means and the gap (the double nearest to the exact value) and to a relative 1e-12 in the range. NumPy's `lstsq` and `linalg.inv`, SciPy's `linregress` and `t.ppf` (`fixtures/before-after.py`, with Anscombe's first set, a perfect line, gaps, one period after, a falling trend below 0, tiny values and 60 periods) agree to a relative 1e-9.

## Change point

**In everyday words.**

- **What it tells you:** Did this number change at some point, and when?
- **For example:** Sign-ups feel different lately and you do not know since when.
- **Not when:** You have fewer than 8 periods.
- **Not when:** You know the day: ask Did it work?
- **Not when:** The number has a yearly pattern, which can look like a change.
- **It cannot tell you:** What made it change.
- **It can be wrong:** It finds one date only. When nothing changed, it still says so about 1 time in 20. A small or recent change can be missed.

Functions: `changePoint` in `packages/core/src/methods/change-point.ts`; its Takeaway is `changePointTakeaway`.

**What it answers.** Did something change in this Metric, and when? The one date at which its level or its trend most likely changed, with how it went before and since, or "nothing stands out".

**How it is worked out.** Every date that leaves at least 4 values each side is tried (n − 7 dates for n values). For each, a straight line is fitted to the values before it and another to the values from it on, by their place in the calendar, and the date whose two lines leave the smallest sum of squared misses wins (the earliest on a tie). Sums and lines are exact on the values' text. The step at the date is the later line's value at the date less the earlier line's value there. Whether the best date is a change or only the luckiest of those tried is the chance rule. Two lines against one are four numbers to fit against two, so the gain is judged by the F ratio with (2, n − 4) degrees of freedom, whose chance of being exceeded has a closed form for two degrees of freedom: (SSE₀ ÷ SSE₁)^(−(n − 4)/2), with SSE₀ the misses of one line through everything and SSE₁ the misses of the two lines. Because many dates were looked at, the chance rule is shared among them: the change is called real when that chance is below 1 in 20 divided by the number of dates tried, that is, when (SSE₀ ÷ SSE₁)^(n − 4) > (20 · dates)². This is decided exactly on whole numbers, so a ratio exactly at the bar is not called a change. Where the ups and downs carry over from one period to the next, a change is also asked to clear the same bar on fewer periods (the allowance): the first autocorrelation ρ of the misses is read as 0.8 times that of the one line through everything plus 0.2 times that of the two lines of the best date (a negative one is 0, at most 1), the n − 4 periods the lines leave free are worth (n − 4) · (1 − ρ) ÷ (1 + ρ), and the date is a change only when ln(SSE₀ ÷ SSE₁) · (that worth) > 2 · ln(20 · dates); with no carry-over the plain rule stands as it is, and the new rule is never looser than it. No misses at all with two lines (and some with one) is a change; none with one line is not. The Takeaway reads "up 5 € a month before, down 3 € a month since", and "its level was 80 € higher than the earlier trend would have given" for the step; it says the date is the one that fits best, that nearby dates may fit almost as well, and that one change only is looked for. The latest 120 periods are used, and the Takeaway says when more were given. No strength word is given. Its footer is "This shows when the numbers changed, not what made them change." Two slopes or a step that differ are written with digits that tell them apart, in the sentence and under Show the numbers.

**Use it when.** You do not know the date, and want to know whether, and when, a Metric's level or trend changed.

**Don't use it when.**

- You have fewer than 8 periods (4 each side): refusal.
- You already know the date: use before and after.
- The Metric changed more than once (it finds the one best date, not several), or has a pattern through the year that is not a change (a season looks like a change in trend).
- One far-off value stands behind the change: the check below asks whether the change is still there without it.
- The ups and downs carry over from one period to the next: a slow wave then looks like a change. Before the allowance the chance rule called a change in 24 periods of series with no change in 3 % of white noise, 34 % at a carry-over of 0.5, 67 % at 0.8, 79 % of random walks and 94 % of series with a yearly season and a trend. The rule now counts each period as worth less when they carry over (below), and calls a change in up to 4 % of those at 24 periods and up to 7 % at 12 (table below; each is the upper end of the measured range, rounded up to a whole percent). The price is in the changes that are there, above all a turn in trend in a short series: see the cost of the allowance, below. A caution still marks the changes whose misses carry over.

The cost of the allowance. Measured on 2,000 seeded series for each cell (the share found, in %, with its 95 % range of uncertainty; the "plain" figure is the rule before the allowance, on the same series). Series with no change in them, where lower is better:

| Series | 12 periods | 24 | 36 | 60 |
|---|---|---|---|---|
| White noise, gentle trend | 1.6 ± 0.5 (plain 4.3) | 1.4 ± 0.5 (3.1) | 1.0 ± 0.4 (2.4) | 0.9 ± 0.4 (2.2) |
| Random walk | 5.9 ± 1.0 (39) | 2.9 ± 0.7 (79) | 2.1 ± 0.6 (92) | 1.2 ± 0.5 (99) |
| Carry-over 0.5 | 3.5 ± 0.8 (18) | 2.3 ± 0.7 (34) | 1.3 ± 0.5 (40) | 0.5 ± 0.3 (47) |
| Carry-over 0.8 | 5.2 ± 1.0 (33) | 2.2 ± 0.6 (67) | 0.8 ± 0.4 (80) | 0.7 ± 0.4 (91) |
| Season of 12 with a trend | 0.2 ± 0.2 (29) | 0.0 (94) | 0.0 (12) | 0.0 (0.5) |
| Carry-over held up by a floor at zero | 3.5 ± 0.8 (23) | 1.7 ± 0.6 (44) | 1.2 ± 0.5 (53) | 0.5 ± 0.3 (65) |

Series with a change in them, where higher is better (a step is in typical misses, a turn is a new slope of 0.8 typical misses a period, half way through):

| Change | 12 periods | 24 | 36 | 60 |
|---|---|---|---|---|
| Step of 5 | 40.4 ± 2.2 (plain 62) | 59.9 ± 2.1 (98) | 85.8 ± 1.5 (100) | 99.8 ± 0.2 (100) |
| Step of 8 | 82.3 ± 1.7 (98) | 91.0 ± 1.3 (100) | 98.7 ± 0.5 (100) | 100 (100) |
| Turn of 0.8 a period | 7.0 ± 1.1 (28) | **43.4 ± 2.2 (100)** | 91.5 ± 1.2 (100) | 100 (100) |

So the rule is never looser than the old one, a random walk of 12 periods is still called a change in about 6 of 100 series (a little more than the 5 in 100 the rule is set to), and small steps in short series are found less often. The turn is the weak spot, and the cost is plain: in 24 periods a real turn in trend is found in only about 43 of 100 series, where the old rule found it every time. The one line through a bend leaves misses that form one long swing, and the estimate of carry-over takes that swing for the series' own past. The weight of 0.8 that mixes the two readings of carry-over (above) is a fitted heuristic, not derived. Tried at 0.5 it finds a random walk of 12 periods in 25 of 100, a step of 5 at 24 periods in 89 and a turn in 93; at 1.0 it finds 1, 28 and 1. A better estimate of carry-over is a follow-up issue; until then read a "nothing stands out" for a short series as "not shown", not as "no change".

**Minimums and checks.** 8 periods. Checks that apply: enough periods, enough that vary, gaps (a caution below the limit: the periods without a value are left out, and the dates are counted on the values that remain), far-off values. The far-off check is asked of the change point itself: what it reads without the 1 to 3 most extreme values (the change in slope, against 1/5 of its own range, and whether the change is still found at all), and it says so: "without them it reads no change at all" or "a change around January 2025". Nothing is removed. A series so large or with numbers so large that a range cannot be worked out, and a slope or step too small to write out, are refusals in words.

**Worked example.** 2, 2, 2, 2, 10, 11, 12, 13. One line through all 8: SSE₀ = 185.5 − 81² ÷ 42 = 29.29. At the fifth value the two lines are exact (the first is flat at 2, the second goes 10 to 13, one a month): SSE₁ = 0, so it is a change at the fifth period, flat before, up 1 a month since, and the later line is at 10 where the earlier would have given 2: the level was 8 higher. With noise, say 24 values: 17 dates were tried, so the improvement must beat (20 · 17)² = 115,600 as a power of 20 of the ratio of misses, a ratio above 1.79; one date alone would have needed 1.35.

**Reference.** `referenceChange` in `test/reference/before-after.ts` tries every date from scratch, solving each line by Cramer's rule and summing residuals, and applies the chance rule through the F ratio of the improvement; the code works from running sums of x, y, x², xy and y². They agree exactly in the date, the slopes, the step and the verdict. NumPy's `polyfit` and SciPy's `f.sf` and `t.ppf` (`fixtures/before-after.py`: a step in level, a turn, a speed-up, noise only, a straight line, two perfect lines, the least number of values, gaps) agree to a relative 1e-9, the closed form of the F chance against `f.sf` is asserted in the script itself, and a pair of series that differ only in the loudness of their noise stand just either side of the bar (chance ÷ bar 0.96 and 1.04) and are called as SciPy says. `referenceCarry` in `test/reference/change-point-carry.ts` works the allowance for carry-over out again on exact fractions. A simulation of seeded series with no change finds a change in up to 4 % at 24 periods and up to 7 % at 12 (the upper end of the measured range, rounded up; a random walk is the highest; the table under The cost of the allowance has every cell with its uncertainty, and the test's ceiling for each cell is that cell's upper end rounded up) for white noise, random walks, carry-over of 0.5 and 0.8, a season of 12 with a trend and a carry-over held up by a floor at zero (`change-point-false-alarm.test.ts`; the plain bar found 3 % to 94 % of those at 24). A step of 8 typical misses over 24 periods is found in 91 of 100 with the allowance (100 of 100 by the plain bar), and a turn of 0.8 typical misses a period in 43 of 100 (100 of 100 by the plain bar; the test pins both). Values with heavy tails (many far-off values) are still called a change in about 9 % of series of 60, a separate cause the far-off check speaks to.

## Ups and downs that carry over

Function: `carriesOver` in `packages/core/src/methods/carry-over.ts`. The range of before and after takes each period's miss as independent of the one before. **How it is worked out.** The first-order autocorrelation of the misses of a fit, r₁ = Σ eₜ·eₜ₊₁ ÷ Σ eₜ², over the pairs of periods that follow one another in the calendar (a gap breaks a pair; nothing is filled in), exact on fractions. Under independence r₁ is about 0 with a spread of 1 ÷ √m for m pairs; the check is r₁ > 0 and m · r₁² > 4 (above 2 spreads). For before and after the misses are those of the line before the date; for the change point they are those of the one line through everything (two lines would take a slow wave up into themselves and read it as white: about 2 to 8 % of the false changes would be marked, against 60 to 85 %). **Use it** as a caution for before and after, and as the caution for the change point, whose chance rule also counts the periods as worth fewer when they carry over (see Change point); it changes no other number. **Under 36 periods** before and after holds back further: where r₁ is above 0 at all and there are fewer than 36 periods before the date, a claim is never more than "not very sure", and a caution says why. So few periods cannot show whether a series drifts, and the ordinary check above misses most that do. Where r₁ is above 0.1 no claim is made at all (Before and after, A short history that cannot rule out carry-over).

## Student's t curve

Function: `tQuantile` (and `tCdf`) in `packages/core/src/methods/t-curve.ts`. The 80 % range of before and after and the far-off check of the change point read the point of Student's t curve below which 90 % lie, for a whole number of degrees of freedom from 1 to 100,000. For a whole number of degrees of freedom the chance of a value within ±t has a finite closed form (Abramowitz and Stegun 26.7.3 for an even and 26.7.4 for an odd number), all of whose terms are positive; the point is found by bisection. The lower tail is worked out directly (½ · I_x(ν/2, ½), x = ν ÷ (ν + t²), the incomplete beta function by Lentz's continued fraction), not as 0.5 less half of what lies within, which loses every digit far below 0 (t = −50 at 30 degrees of freedom is 9.4e-31, not 5.6e-17). Accurate to a relative 1e-9 in the quantile for chances from 0.001 to 0.999 and in the chance, tails included (against SciPy to a relative 1.3e-12, and the two tails of a point add to 1 within 1e-13); outside that, NaN. Checked against SciPy's `t.ppf` and `t.cdf` at 17 chances and 18 degrees of freedom from 1 to 2000, and every degree of freedom from 1 to 200 for the 90 % point, and against a reference by the incomplete beta function (the chance within ±t, and for a tail its power series, a different route from the continued fraction).

## Where does each stand? (Peer standing)

**In everyday words.**

- **What it tells you:** Who is where, among units that report the same number?
- **For example:** Five shops record their margin and you want to see which are above the middle.
- **Not when:** You have fewer than 3 units.
- **Not when:** The units count the number in different ways.
- **It cannot tell you:** Why one unit is ahead.
- **It can be wrong:** A small unit and a large one count the same.

Functions: `peerStandingOf` (the arithmetic), `peerStanding` (the same, behind the gate of Feature Access) and `standingTakeaway` (the words and the picture) in `ee/peer-standing/src/`. This is a paid feature: the first 3 peers are free, more need a grant of `peer_standing_peers`. The quartile is the Extension `ziffr/quantile`, read through the registry as `usualRange` reads it.

**What it answers.** Where does each of several units stand against the others right now? For example, which company is weakest on net revenue retention this quarter, and how far from the middle?

**How it is worked out.** The peers are 3 to 50 Metrics that measure the same thing, for one period they share. The value of each is the final value of that period (nothing waiting for Approval). The middle is the median and the middle half runs from the first to the third quartile of the peers' values (Hyndman and Fan's type 7, as in the quantile entry above), worked out exactly on the values' text. A peer's place is 1 plus the number of peers that are better, so peers with the same value share a place. Best follows the Metrics' own direction (higher or lower is better). The middle half is given from 5 peers with a value; below that only the lowest, the highest, the middle and the places. It stores nothing: it is worked out on each read from the values the person may see.

**What the Takeaway says, and does not.** "In Q3 2026, NRR runs from 94 % (Beta) to 118 % (Acme). The middle is 105 %; the middle half lies between 100 % and 111 %. Acme is 1st of 5; Beta is 5th of 5." It is arithmetic, not an estimate: it has no strength word and no range. Its footer says what it does not show: "This compares what was reported. It does not show that the numbers are defined the same way." Its assumptions say which side is better and that size is not taken into account. A middle or quarter that is not a whole number in the Metric's unit is written with the decimals it needs (up to 2 more than the values have), never rounded into one. A peer with no value is named, left out and never filled in; ties are said; a peer far from the rest (more than 4 median absolute deviations from the middle) is a caution that gives the middle without it, when that moves the middle by more than a fifth of the range or across zero. The picture above it shows the peers by place, a line at the middle and, from 5 peers, the middle half shaded; it carries only names, values and places.

**Use it when.** Several units report the same Metric (every company's NRR, every shop's margin) and you want to see who is where.

**Don't use it when.**

- The numbers are not defined the same way across the peers: the Method cannot know; the footer says so.
- The peers are very different in size and the Metric is a rate: a percentage of a tiny base counts like one of a large base.
- The Metrics aim for a range rather than a side (polarity target), or disagree on which side is better: refusal, with the reason.
- The Metrics have different units, currencies or periods: refusal, never converted.

**Minimums and checks.** At least 3 peers with a value in the period: a refusal in words below that, no number. The far-off, tie and small-group cases above are the checks that apply; the checks for series do not.

**Worked example.** Five peers in Q3 2026: Beta 94, Cora 100, Dune 105, Eris 111, Acme 118 (higher is better). The positions of the sorted values are counted from 0: the middle is at position 2, the value 105; the first quartile at position 1 (n − 1 = 4, times 0.25), the value 100; the third at position 3, the value 111. Acme has no better peer so it is 1st; Beta has four, so it is 5th. Ziffr says the sentence above. With one more peer, Fay at 130, the six sorted values give a middle at position 2.5, between 105 and 111: 108 %.

**Reference.** `peerStandingOf` is checked against a second implementation in `ee/peer-standing/src/standing.test.ts` (whole numbers of hundredths and a count of better peers, no sorting), and the quartile is held to NumPy's `quantile` through the quantile entry above. `takeaway.test.ts` there holds the sentence, each case and the picture to hand-worked numbers.

## The suitability checks

Every Method calls `checkSuitability(method, inputs)` in `packages/core/src/suitability.ts`. The thresholds are one table, `SUITABILITY`, tested one step either side. The checks, in the order they are run; a refusal ends the run, since thin data cannot be judged further:

| Check | Fails when | Result |
| --- | --- | --- |
| Enough periods | fewer than the Method's minimum (fit 8 + 4 per driver, seasonal forecast two full seasons, lag 12, correlation 6, before a date 6, change point 8, usual range 8) | Refusal with how many it has and needs |
| Enough that vary | a series has fewer than 4 different values, or fewer than half its steps change | Refusal |
| Gaps | more than 1/5 of the window has no value, or 3 periods in a row | Refusal; fewer is a caution. Gaps are never filled in. |
| Mixed units or periods | a Metric with Aggregation none beside another period; an input built from another input | Refusal naming them |
| Far-off values | a value is more than 4 median absolute deviations from the median, and leaving out the 1 to 3 most extreme moves the result by more than 1/5 of its range or flips its sign | Caution with the result without them; nothing is removed |
| Skew and ties | skewness above 2, or more than half the values repeat | Ranks instead of values where the Method can, else a caution |
| Not a straight line | the misses, ordered by the fitted value, change sign too rarely (runs test at 5 %) | Caution |
| Changing relationship | the link in the first and last half differs: a flip, or a drop below half | Caution naming the latest half |
| Level shifts | a step in level of 3 typical misses or more, and larger than the last digit the values are written to | The data after it where the Method can and its minimum remains, else a caution |
| Seasonality that does not repeat | the yearly patterns of the two halves differ by more than half of their size | A plain trend where the Method can, else a caution |
| Spread that grows | rank correlation of level and size of miss above 1/2 | Ranges as a share of the level where positive, else a caution |
| Too many Metrics for the history | more than one driver per 6 periods, or 6 | A first pass where the Method has one, else a refusal |
| Values it can work out exactly | a series needs more than 40 decimal places (1.5e-40 has 41, 1e-40 has 40), or its largest size is more than 10^30 times its smallest size that is not 0 (exactly 10^30 is allowed), decided exactly on the values' text | Refusal naming the series; run first by the Methods' checks, so nothing is computed on such values there |

**Values it can work out exactly.** Methods work exactly on the values as written (no rounding on the way), and the work grows with how many digits the values need. Values with more than 40 decimal places or spanning more than 30 orders of magnitude (the largest size more than 10^30 times the smallest that is not 0) are refused in words, since working them out exactly would keep the server busy for seconds; a value, a Feed or a key that sends 1e-300 beside 9e14 cannot slow anyone else's view down. The bounds are far outside what people keep and what programs compute from it: money to the cent up to a trillion, unit prices to 8 decimals, values near a million to 8 decimals, averages of cents, counts with one 1e9 among zeros, a rate of 1e-7 and a conversion rate of 3e-5 written as the doubles they are (17 digits) are all inside them, and every Method is tested on each. The multiple fit, the forecast, before and after, the change point, and partial, lagged and rank correlation, the usual range and the ranking of Metrics by correlation also count the digit work they do, and refuse with "These values need too much exact work to finish in reasonable time: round the values, or use fewer Metrics where several are used" when it would take about three seconds of a laptop under load: six Metrics on 120 periods of any of the series above are worked out with a margin of three. A fit of six Metrics on values of widely varying size written with 17 significant digits (sizes from 1e-9 to 1e8, or a share beside values a hundred million times smaller) can be refused by that allowance, in the words above: round the values, or use fewer Metrics where several are used; a refusal is the safe outcome, never a different number. The fit judges only the periods it uses (the latest 120 the Metrics have in common), so one old odd value in a long history does not refuse it. Where there is no forecast because the values are too fine or too wide, a widget and the Metric page say so. The Heads-ups about one Metric look at each Metric under an allowance of its own and at all of a Workspace's Metrics under one for the scan; a Metric that is not looked at still counts for the correction, as a test with a chance of 1 (for both kinds of Heads-up), so it never makes a Heads-up and never lowers the bar for the others. The ranking of Metrics compares as many as the allowance lets it and says that the others were not compared; the widgets of one Dashboard share one allowance for their correlation work, in the order they are drawn (a widget is charged once for its Metrics, settings and basis, however often it is drawn again, and keeps its answer), and the ones after it is spent say "Too much analysis on this Dashboard to work out at once: open the widget on its own.". The pair scan of a Workspace has one allowance for the whole scan: pairs it did not get to are not Heads-ups, are not counted as pairs looked at (the Takeaway says how many were not scanned) though they count in the correction as tests of chance 1, and make the scan a capped one. The pairs are taken in the order of the Metrics' ids and a pair that needs exact work is skipped once the allowance is spent, but a pair that needs none (screened in doubles) is still scanned, so what is scanned is a subset of what a full scan scans, not a prefix in the order of ids, and each pair scanned has exactly the row a full scan gives it. Partial, lagged and rank correlation and the usual range look at the latest 120 periods they have in common and say so ("Only the latest 120 months with a value in common are used."), as the forecast, before and after and the change point do. Share, Pareto, bridge, partial and lagged correlation check the same bounds before they start; a page that draws a forecast draws none for values outside them, and the forecast Takeaway says why. The reference is `packages/core/src/test/reference/work-bound.ts`, the module `packages/core/src/work-bound.ts`, and the recipes hold the same two limits (`recipe-run.ts` reads them from it).

A Method says which other Methods it can switch to (`canSwitchTo`); where it cannot, the check is a caution (or, for too many drivers, a refusal). A result with a caution is never shown as strong. Every Method that works on a series runs its checks: correlation, rank, partial and lagged correlation, the usual range, the forecast, the multiple fit with predict, needs and the what-if, before and after, and the change point (which asks the far-off check about the change itself). The share, Pareto and bridge Methods work on rows, not series, and have the refusals written under their entries.

**Reference.** `packages/core/src/test/reference/suitability.ts` works each check out another way: medians and deviations by sorting, skewness from central moments, the runs test by listing every arrangement of the signs, Spearman's r from counted ranks, the step in level from the normal equations by Cramer's rule, the yearly pattern and gaps by walking the series. SciPy and NumPy fixtures (`fixtures/suitability.py`, a test fails when the fixture is not from the script's current text) hold skewness, median and deviation, Spearman's r, the runs tail and the step fit to 1e-9; the decisions themselves are exact. A simulation of 1,000 straight lines with normal noise and no gaps checks that the checks are not too eager.

## The entry format

Every Method has an entry in this file with these parts, in this order. A Method's pull request adds its entry.

| Part | What it says |
| --- | --- |
| **What it answers** | The question, in the words a person would ask it. |
| **How it is worked out** | One paragraph: the steps, what is exact and what is not. |
| **In everyday words** | The same for a person who knows nothing about statistics, first in every entry. The picker shows these lines. |
| **Use it when** | The situations it suits. |
| **Don't use it when** | The situations it does not suit, and what Ziffr does about each (refuse, caution, use another Method). |
| **Minimums and checks** | How many periods it needs, and which suitability checks apply to it. |
| **Worked example** | A small example with real numbers that you can redo by hand. The numbers are what the code gives: `packages/core/src/methods-guide-examples.test.ts` runs the examples and fails when one drifts; the what-if's and the multiple fit's are held by their own tests. |
| **Reference** | The independent calculation and the outside tool it is held to, and the tolerance. |

## Related

- [Analyze](../user-guide/19-analyze.md): the screen, the canvas and the plans.
- [Reading a Takeaway](reading-a-takeaway.md): what the words of a result mean.
- [The Calculation Catalogue](../reference/calculations.md): the code and tests behind each calculation.
- [How we know the numbers are right](how-we-know-the-numbers-are-right.md).
