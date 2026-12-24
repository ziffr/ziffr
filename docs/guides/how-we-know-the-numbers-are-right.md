# How we know the numbers are right

Use this page to see what is checked behind the numbers and sentences Ziffr shows you, and what nobody checks. Read it before you rely on a forecast or a "moves together", or when a check of the night failed.

Ziffr tells you that two Metrics move together, that a line is likely to land between two values, or that a change happened. For how the tests are built, see [How Ziffr's calculations are tested](calculation-tests.md). For each Method, see [Methods](methods.md).

## At a glance

| When | What runs | It fails when |
|---|---|---|
| Every pull request | references, wording, mutation testing of the changed lines | a reference disagrees, or a test misses a change to the code |
| Every night | the numbers run | a reference disagrees, the score is below 95 %, or a job does not finish |
| Every night | the Methods run | a Method says more, or less, than it should |
| Every night | the Period Figure soak | a stored figure differs from the model |

Each night uses a new seed and prints it, so you can run a failure again.

## What every pull request checks

- **The arithmetic.** Every calculation is held to a second, independent way of working it out, on exact fractions. Some are also held to SciPy and NumPy answers kept in the repository.
- **Mutation testing.** The code is changed on purpose in the lines the pull request touches (a `<` into `<=`) and the tests run. A change no test notices fails the pull request. If this takes more than 20 minutes, the step only warns, and the night checks it.
- **The wording.** No word you would have to look up, and each Takeaway says what the numbers say, not what caused them.

## What every night checks

### The numbers run

`numbers.yml` runs the references at full strength and mutation testing of every calculation module. Each module has a job of its own. The score of all of them together must be at least 95 %.

### The Methods run

`methods-nightly.yml` asks what the references cannot: is the Method right when your data is not what it was made for?

| Check | What it does |
|---|---|
| Wrong data | Runs each Method on made-up series: random walks, series that carry over 80 % of last month, a season with a trend, heavy-tailed noise, and series that cannot go below zero, each with 12, 24, 36 and 60 periods. |
| No link | For two Metrics that have nothing to do with each other, a Method may say "there is something here" in at most 7 of 100 cases. The rule is 5 in 100; the extra 2 is room for chance. |
| Ranges | A range called "likely between" must hold the real value about four times in five. The forecast's range is measured on every kind of series, by how far ahead it looks. |
| Enough periods | When Ziffr says how many periods would let a check see a step, a step of that size must then be found in about 4 of 5 runs. |
| Reach chance | The chance of reaching a Target is compared with how often made series from a known model did reach it. |
| R | Fixed monthly series go to R (`cor.test`, `ppcor::pcor.test`, `forecast::ets`) and to Ziffr. Correlations must agree to nine decimals. Forecasts start from different values, so they must agree within half of R's typical miss. |
| Demo story | The demo Workspace has links planted in three years of history. Each must be found, in the right direction, with at least the word "moderate". Unplanted pairs must rarely get a word, and each figure a sentence prints is worked out again by plain arithmetic. |
| Allowed range | A Metric may have a lowest and highest value it can hold. That never cuts or moves a forecast, What-if or usual range; it only adds a note when a number lies outside. The night checks exactly that. |

### The Period Figure soak

`soak-nightly.yml` compares a model of a period's figure with the real database, through the core. It makes thousands of random runs of 20 to 60 steps (values, Undo, Lock, restarts, decisions on Corrections) for up to 12 minutes. After every step the stored figure must equal the model's.

Pull requests run a shorter form of the same check, with 200 short runs.

## Run a failed soak again

1. Start the database with `supabase start`.
2. Take the seed from the job summary.
3. Run:

```sh skip="needs a seed from a failed night and a database"
SOAK_SEED=<seed> SOAK_RUNS=1 pnpm --filter @ziffr/core test:soak
```

4. Read the output. It names the shortest sequence of steps that still differs from the model.

You can also give the seed as input of the workflow.

| Setting | What it sets | Default |
|---|---|---|
| `SOAK_SEED` | the seed of the first sequence | from the date |
| `SOAK_RUNS` | the most sequences | 3000 |
| `SOAK_MINUTES` | the time for the sequences | 12 |
| `SOAK_STEPS` | steps per sequence, as `<min>-<max>` | 20-60 |

The steps left out on purpose are named in `SKIPPED_FINDINGS` in `packages/core/src/test/period-figure-harness.ts`.

## When a night is red

A red night opens an issue, or adds to the open one. Whoever maintains Ziffr reads the failing job, fixes the cause in a pull request and closes the issue after a green night.

| Run | Issue title | What to read |
|---|---|---|
| Numbers | "The nightly Numbers run failed" | the failing job. A job that did not finish counts as failed: it has proven nothing. |
| Methods | "The nightly Methods run failed" | the table in the job summary: Method, kind of series, length and rate. Run it again with `NIGHTLY_SEED=<seed>`. |
| Soak | "The nightly soak of the Period Figure failed" | the seed and the shortest sequence |

A known fault of a Method is listed with its issue number in `packages/core/src/nightly/known-faults.ts`. The night also fails when a known fault stops showing (unless it is marked borderline), so the entry goes in the pull request that fixes it.

## What is not checked

- **Wrong records.** If someone types 1,000 where they meant 100, every Method works correctly on the wrong number. The Unusual Value check finds some of these; nobody checks the rest.
- **Thin data.** With few periods, a Method says "not enough" or gives a wide range. That the words are honest is checked; that the data would have been enough is not.
- **Causes.** No test can say that one Metric makes another move.
- **Real data.** Every series above is made up, by a seed or by hand. The demo is made up too and has few Metrics: it shows that the Methods find planted links, not how often they raise a false alarm.

## Related

- [How Ziffr's calculations are tested](calculation-tests.md)
- [Methods](methods.md)
- [Calculation Catalogue](../reference/calculations.md)
