# How we know the numbers are right

Ziffr tells people things about their numbers: that two Metrics move together, that a line is likely to land between two values, that a change happened. This page says in plain words what is checked, how often, what a red night means, and what nobody checks. For the parts and how to add a case, see [How Ziffr's calculations are tested](calculation-tests.md); for each Method, see [Methods](methods.md).

## On every pull request

- **The arithmetic** of every calculation is held to a second, independent way of working it out, on exact fractions, and to SciPy and NumPy answers kept in the repository.
- **Mutation testing** changes the code on purpose in the lines a pull request touches (a `<` into `<=`) and runs the tests: a change no test notices fails the pull request.
- **The wording** is checked: no word a non-analyst would have to look up, and each Takeaway says what the numbers say, not what caused them.

## Every night

Two runs, each with a new random seed that is printed, so a failure can be run again.

1. **The numbers run** (`numbers.yml`): the references at full strength, and mutation testing of every calculation module.
2. **The Methods run** (`methods-nightly.yml`), which asks the questions the references cannot: is the Method right when the data is not what it was made for?
   - **Wrong-model simulations.** Each Method is run on many made-up series: random walks, series that carry over 80 % of last month, a season with a trend, heavy-tailed noise, and series that cannot go below zero, at 12, 24, 36 and 60 periods. For two Metrics that have nothing to do with each other, a Method may say "there is something here" in at most 7 of 100 cases (the rule is 5 in 100; the extra 2 is room for chance in the count). A range that is called "likely between" must hold the real value about four times in five (the room around that number is printed beside it); the forecast's range is measured on every kind of series above, by how far ahead it looks.
   - **Reach chance.** Many series are made from a known model, the Method is asked for its chance of reaching a Target, and the chances are compared, tenth by tenth, with how often the Target was reached.
   - **R.** Fixed monthly series are given to R (`cor.test`, `ppcor::pcor.test`, `forecast::ets`) and to Ziffr. The correlations must agree to nine decimals; the forecasts, whose start values differ by design, within half of R's typical miss.
   - **The demo's story.** The demo Workspace's three years of history have relations planted on purpose. Each must be found, with the right direction and at least a "moderate" word; pairs that were not planted must rarely get a word; forecasts must stay inside their bounds; and the figure a sentence prints is worked out again by plain arithmetic.
   - **The allowed range.** A Metric may have an allowed range, the lowest and highest value it can hold. A forecast, a What-if and a usual range are never cut or moved because of it; they only say, in a plain note, that a number lies outside it. On made-up series, with and without a range, the night checks that a Metric with no range gives output byte for byte as before, that a range no recorded value touches changes nothing, that any range changes only the notes, and that a forecast (or an end of its range) outside the range carries the note, one inside never does, and the note names the end as printed.

## What a red night means

A table in the job summary names the Method, the kind of series, the length and the rate that was out of tolerance, and an issue is opened. It means a Method says more, or less, than it should on that kind of data. Run it again with the printed seed. A fault that is known has its issue number in `packages/core/src/nightly/known-faults.ts`; at full size the night still fails if a known fault stops showing (one marked borderline excepted), so the entry is removed in the pull request that fixes it.

## What is not checked

- **Bad records.** If a person types 1,000 where they meant 100, every Method works correctly on the wrong number. The Unusual Value check looks for some of these; nobody checks the rest.
- **Thin data.** With few periods, a Method says so ("not enough") or gives a wide range. That the words are honest is checked; that the data would have been enough is not.
- **Causes.** No test can say that one Metric makes another move.
- **Real-world data.** Every series above is made up, by a seed or by hand. The demo is made up too, and has few Metrics, so it shows that the Methods find planted structure on realistic shapes; it cannot give a false-alarm rate.
