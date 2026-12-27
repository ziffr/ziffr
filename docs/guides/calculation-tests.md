# How Ziffr's calculations are tested

Use this guide to run the calculation tests, to deal with a failure or a surviving mutant, and to add a case or a calculation. Read it before you change how Ziffr works out a number.

Every calculation on values is held to an independent reference, not to a few examples (spec 0022, "Verification is the first requirement"). The [Calculation Catalogue](../reference/calculations.md) lists each calculation with its rule, code, reference and tests. For the nightly checks beyond the references, and what nobody checks, see [How we know the numbers are right](how-we-know-the-numbers-are-right.md).

## Run the tests

1. In the repository, run the quick run:

```sh skip="runs the whole test suite of this repository"
pnpm test
```

2. Before a change to a calculation, also run full strength, which uses 1,000 cases per combination and a new seed:

```sh skip="a long test run of this repository"
pnpm --filter @ziffr/core test:numbers
```

3. To test the tests themselves, run mutation testing. It takes hours for all modules, so run one (see [When a mutant survives](#when-a-mutant-survives)).

```sh skip="the run takes hours"
pnpm --filter @ziffr/core test:mutation
```

| Setting | What it sets | Default |
|---|---|---|
| `NUMBERS_RUNS` | generated cases per combination | 200 (`pnpm test`), 1,000 (`test:numbers`), 30 (mutation) |
| `NUMBERS_SEED` | the seed | 115 (`pnpm test`), new each run (`test:numbers`) |

For example, `NUMBERS_RUNS=5000 pnpm --filter @ziffr/core test:numbers`. Mutation testing uses 30 cases because hand-made cases and references kill most mutants, and every mutant runs the tests again.

## When a test fails

1. Read the failure. It names the combination ("week by quarter, average, year from month 4, today 2026-05-13"), the difference ("span 2026-04-01: 0.30000000000000004 is not the double nearest to 0.3"), fast-check's seed and the shrunk counterexample.
2. Run it again with that seed, for example:

```sh skip="needs a seed from a failure"
NUMBERS_SEED=1234 NUMBERS_RUNS=1000 pnpm --filter @ziffr/core exec vitest run src/aggregations-generated-week.test.ts
```

3. Decide which side is wrong. If the code is, fix the code. If the reference is, check its rule against the spec and the glossary first: a reference changed to match the code proves nothing.
4. If the rule was unclear, write the rule you chose into the spec in the same pull request. Never make a test weaker to make it pass.

## When a mutant survives

Mutation testing (Stryker) changes a calculation module on purpose (a `<` into `<=`, a `+` into `-`) and runs the tests that cover the change. A change no test notices survives. The score must be at least 95 %.

1. Run one module:

```sh skip="a long mutation run of this repository"
pnpm --filter @ziffr/core exec stryker run --mutate src/compare.ts
```

2. Read the "Survived" lines, or `packages/core/reports/mutation/mutation.json`. Each shows the change and the tests that ran it.
3. Fix it:

| Why it survived | What to do |
|---|---|
| A test is missing (the usual case) | Add the case that tells the two apart, by hand or generated, and check it against the reference. |
| The code has a branch that changes nothing | Simplify the code. |
| The change cannot alter any result, such as `n < 0 ? -n : n` for a BigInt, where `<=` gives the same for 0 | Put `// Stryker disable next-line <Mutator>: <why it cannot matter>` above the line, and a line under "Mutants that cannot matter" in the catalogue. The catalogue's test checks both. |

If your change is under the arithmetic every calculation builds on (`exact.ts`), thousands of mutants run again. Run Stryker on each changed file, one at a time, before you open the pull request, and put the result per file (survivors open or justified) in it.

## Add a case

1. For an edge case that every combination must pass, add it to `cases()` in `cases.ts`, with a name that says what it is about. Build its periods with the reference calendar (`starts`, `periodsOfSpan`), never with `periods.ts`.
2. Where the case pins a rule (half the periods, week 53), also write the outcome in `aggregations.test.ts`, so the reference is held to it too.
3. For a new kind of generated value, add it to `valueText` in `check.ts`; for a new shape of series, to `series()`.
4. For a new rule, change the reference and add a hand-worked test for it first. Then make the code follow.

## Add a calculation

1. Write it in a pure module of the core. Add the module to `packages/core/calculation-modules.json` and its path to `.github/calculation-paths.txt`.
2. Write its rule into the catalogue, with a row for every function the module exports.
3. Write a reference in `packages/core/src/test/reference/`, with a few results worked out by hand, and a test that holds the code to it on hand-made and generated cases.
4. Run `pnpm test` (coverage must be 100 %) and `pnpm --filter @ziffr/core exec stryker run --mutate <the module>` (at least 95 %).

A calculation that others may also write is built as an Extension instead (spec 0042):

1. Make a folder `extensions/<author>/<name>/` with its own reference, hand-worked cases and catalogue entry.
2. Run `node scripts/generate-extensions.mjs` to put it in the registry (`packages/core/src/extensions.ts`). `extensions.test.ts` fails when a folder is missing from it, or it names one that is not there.
3. The Extension Kit's checks run it, compare it with the reference, require every branch to run and run a mutation check. The core reads the Method through the registry and keeps its own tests of the whole Method.

## The parts

### References

The references in `packages/core/src/test/reference/` work a result out a second way, as plainly as possible. They share nothing with the code they check except types. The main ones:

| File | What it works out |
|---|---|
| `calendar.ts` | Counts days from 1 January 1970 and finds a week, month, quarter, half-year or year by walking back day by day, for each month a Fiscal Year can start in. No `date-fns`, no `periods.ts`. |
| `exact.ts` | Reads a value from its text as a fraction of two BigInts; adds, subtracts and divides without loss; rounds half away from zero; checks that a double is the nearest one to an exact value. |
| `combine.ts` | The rules for combining as the spec and glossary write them: a series by Display Period, a span's value for a Comparison, a combined Target Series, what a Snapshot keeps. |
| `change.ts` | A Comparison's change and percentage, target status, health, the Unusual Value check. |
| `attainment.ts` | Attainment by ratio and by distance. |
| `formula.ts` | A formula read by the shunting-yard method and worked out on exact fractions (`target()` is an input of its own). |
| `derived.ts` | A Derived Metric per period and over a longer span. |
| `write.ts` | A value written digit by digit in a Number Style, with unit, percentage change and short value, with "−" for people and "-" without group marks for files. |
| `analyses.ts` | Pearson's r and Holt's forecast, from their textbook definitions. |

`reference.test.ts`, `attainment.test.ts` and the tests named "the reference gives what was worked out by hand" check the references themselves.

### Cases

- **Hand-made** (`cases.ts`): an empty series, one value, exactly half and one short of half of a span, week 53, weeks across a month, quarter and year, 29 February, the current span to date, a Comparison point mid-span, a period given twice, unsorted input, negative values and zeros. The `aggregations*.test.ts` files run every case for every source Period, Display Period, Aggregation and Fiscal Year start.
- **Generated** (fast-check): series with random gaps, negative values, zeros, up to six decimals, values from 0.000001 to 10^15, values chosen to break floating point, periods given twice and any order (`generated.ts`, `check.ts`). Also formula trees over 1 to 4 inputs, also broken on purpose (`derived.test.ts`); pairs of values for changes, Attainment and the Unusual Value check (`changes.test.ts`); writing and reading back values (`writing.test.ts`, `numbers.test.ts`); series for forecast and correlation, and export values (`analyses.test.ts`).

### What "equal" means

- The same spans, with the same first day, cut, number of periods held and counted, and "to date".
- A value that is the double nearest to the exact result.
- At the Metric's decimals, the same text as the exact result rounded, wherever a double can carry it (`valueMismatch` in `check.ts`).

Where a result has a square root (r, the forecast's band), it is exact up to that root: the root is taken of the double nearest to the exact square.

### Other checks

| Check | What it does |
|---|---|
| Same number everywhere (`same-number.db.test.ts`, core and web app) | One Workspace read through a widget, a Snapshot, View Links, a Comparison, deck and CSV exports, the API and the MCP Server, each against the reference. |
| Coverage (`pnpm test`, `@vitest/coverage-v8`) | Fails unless every line and branch of the modules in `packages/core/calculation-modules.json` ran. Coverage is the floor; the references show the results are right. |
| Catalogue (`catalogue.test.ts`) | Fails when an exported function of a calculation module has no row in the catalogue, or a skipped mutant has no reason written there. |

## When they run

| Where | Full strength | Mutation testing |
|---|---|---|
| `pnpm test`: CI's `check` job (pull request, merge queue, push), `pnpm ci:local`, the hook before an agent finishes | fixed seed 115, 200 cases | no |
| CI's `numbers` job, on a change that touches a **calculation path** | 250 cases with seed 115 on a pull request; 1,000 with a new seed on a push to `main` | the touched modules, starting from the nightly results (at most three days old), otherwise the changed lines. After 20 minutes the step warns and does not hold the pull request. |
| Every night (`.github/workflows/numbers.yml`) | 1,000 with a new seed | every module, one job each, a slow one in several. A night that fails or does not finish opens the issue "The nightly Numbers run failed". |
| `pnpm ci:local` | when a calculation path changed against `origin/main` | the touched modules, from an earlier local run's results when there are any; not with `--quick` |

The pass mark of 95 % holds for all modules together. The nightly run's `score` job puts the results together (`.github/scripts/mutation-merge.mjs`) and fails below it, or when a module has no results. A module too slow for one job is listed in `PARTS` there; each job tests its share (`packages/core/mutation-part-checker.mjs`). The `score` job keeps the results in the Actions cache (`reports/stryker-incremental.json`) for pull requests to start from.

## Calculation paths

`.github/calculation-paths.txt` lists them once, one regular expression per line: the calculation modules, where values are stored and read, Snapshots, exports, the views that draw values, the references and these tests. A migration counts when it names `observations`, `series_values` or `breakdowns`. To ask whether your change touches one, run:

```sh skip="exits 1 when no calculation path changed"
.github/scripts/calculation-paths-touched.sh origin/main
```

It lists the changed calculation paths, and CI's `numbers` job and `pnpm ci:local` use the same script.

## Related

- [How we know the numbers are right](how-we-know-the-numbers-are-right.md)
- [Calculation Catalogue](../reference/calculations.md)
- [Methods](methods.md)
