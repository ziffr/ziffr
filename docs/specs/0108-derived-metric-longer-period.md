# 0108 A Derived Metric over a longer period

**Status:** draft. **Tracking issue:** #2511 (Packs can carry a Derived Metric over a longer period). It builds nothing. No security review yet: the build tickets below that touch what a Derived Metric shows are the review list.

Written after the finding in #2511: the Daily check-in starter kit wants "Mood, weekly average" next to the daily Mood, and the starter kit check refuses it. The issue asked first whether the app itself supports it; this spec is the answer and the plan.

## What the code does today (read on `main`, 2026-12-10, nothing run)

**The app does not support it. The starter kit check only repeats the app's rule.**

- `inputsProblem` in `packages/core/src/formula.ts` refuses a Derived Metric whose inputs are counted by another period than its own: "Its inputs are counted by day, it by week. Give it the period of its inputs." `checkFormula` (the new-Metric flow "Calculated from other Metrics", the API, the MCP) calls it, so the flow refuses too. `checkPackFormula` in `packages/pack/src/formula-check.ts` is a copy of the same rules for a starter kit file, and says the same words.
- It also refuses a Derived Metric among the inputs (one level deep) except a Total (spec 0058).
- `derivedSeries` in `packages/core/src/series.ts` returns no series when `inputsProblem` finds anything, and otherwise evaluates the formula for each period that every input has a value in. It has no notion of combining a day's values into a week first.
- What exists is the other direction: **showing** a Metric by a longer Display Period (`seriesBy`, `valueOver` in `display-periods.ts`). A daily Derived Metric shown by week is computed from its inputs' combined values (a margin of sums). That is display only: the Metric still has one value per day, nothing is stored or targeted by week, and a Target Range or Alert cannot be set on the weekly number.
- `inputsProblem` is read in at least eight places that all assume one period for the Metric and its inputs: `series.ts`, `display-periods.ts`, `front-page.ts`, `formula-tree.ts`, `takeaways/what-if-takeaway.ts`, `workspace-export.ts` (core and pack), the Metric page and `widget-body.tsx`. A change at one place only would give wrong numbers at the others.
- A Derived Metric already counts toward the Workspace Limit (`workspace_metric_count` counts every Metric that is not archived). The starter kit preview (`pack-setup-install.ts`) counts planned Metrics against `metricCount`; whether its sentence says "including calculated ones" is to be checked in the build ticket.

So the answer to the issue's step 1 is: no, not elsewhere either. Step 2 (a monthly total of a daily Metric as its own Metric with its own Target) is the same feature with a sum.

## The idea

A Derived Metric may name a period **longer** than its inputs' period (day to week, day or week to month, and so on up to year). Each input is first combined into the Derived Metric's period by **the input's own Aggregation** (average for a score, sum for a count, last value for a balance), then the formula is worked out on those combined values. This is what `valueOver` already does for display, so "weekly sales per order" is a margin of sums, never a sum of margins. The Derived Metric then has real values by its own period: it can have a Target, an Alert and a Display Period like any Metric.

### Rules (the same in the app, the API, the MCP and the starter kit check)

1. All inputs share one period, as today. It may be **shorter than or equal to** the Derived Metric's own; never longer ("A week's value cannot be split into days").
2. When shorter, every input must have an Aggregation other than none (the check that already exists for Display Periods), and the formula may not use `prev` or `change` (they read the period before; mixing is refused to keep one meaning).
3. A span counts once at least half of its input periods have values, as for Display Periods (`combined` in `display-periods.ts`), so that a week with one daily value is not a weekly average. One function decides this for both uses; no second copy of the half rule.
4. A period still running has no value until it is over (a weekly average of three days would be a number nobody asked for). Decided by the owner on 2026-12-10: yes.
5. Year starts: a quarter or year depends on the Workspace's Fiscal Year start, so `buildSeries` needs it passed in (today it has none).
6. A Derived Metric stays one level deep: a weekly Derived Metric cannot be an input of another (`inputsProblem` already says so).
7. A week that crosses a month end belongs to the month that contains most of its days (four or more of its seven). A week cannot split evenly, so there are no ties for weeks; for any other span that could tie, the month of its first day wins. Decided by the owner on 2026-12-10. The build ticket checks whether the Display Period rule already does this and, if it counts by the first day, changes both together so there is one rule.
8. A starter kit may not carry anything the new-Metric form refuses, and the form may not offer anything the kit check refuses. Both call ONE validation function in the core, so they cannot disagree. A test fails if a kit can carry something the form refuses, or the other way round. Decided by the owner on 2026-12-10.

### Visibility (unchanged, to be tested)

A Derived Metric shows values only to people who may see all its inputs, and only while its owner may still share them (`inputs_withheld`). Combining into a longer period changes nothing here: the same inputs, the same gate. A starter kit installs the Derived Metric only from entries in the same starter kit that the installer owns, as today.

### Starter kit format

Add-only: no new field. The entry already has `period` and `formula`; only the check relaxes (`checkPackFormula`: the period of the entry must not be shorter than its inputs'; Aggregation none refused as today). Untrusted input: the formula length, operation and digit bounds stay; the number of entries stays bounded as today. Ziffr checks again against the Workspace's Metrics at install. The generated schema is regenerated if the description text of `period` changes. The user guide chapter that names the refusal is updated.

The plain-words refusal replaces the current one: "Its inputs are counted by week, it by day. A Metric cannot be split into shorter periods: give it the period of its inputs or a longer one."

## Build tickets (proposed, each one pull request)

1. **Core rule and series.** Relax `inputsProblem` and `checkFormula` as above, add the combining step in `derivedSeries` (pass the Fiscal Year start into `buildSeries`), reuse `combined`. Unit tests in `derived.test.ts` and `formula.test.ts` (weekly average of daily values, sum, last, half rule, a running week, none refused, shorter refused, `prev` refused). This is a calculation: Stryker on the changed lines (95 %). Needs the glossary entry "Derived Metric" changed in the same change.
2. **Every reader.** Check each of the eight readers listed above against the new rule (Front page, formula tree, What-if, export, Metric page, widgets, Display Periods of a weekly Derived Metric, stored Calculated values over offered numbers, spec 0104). Tests per reader; a visibility test that a Derived Metric still shows values only to those who may see its inputs. Opus review.
3. **Longer period in the new-Metric form.** When a person creates a Derived Metric, the form lets them choose a period longer than the inputs' and how to combine them (for example add up or average, taken from each input's own Aggregation), with the same rules and the same plain-words refusals as the starter kit check. Uses the one shared check from rule 8. Follows `docs/guides/phone-screens.md` (Route Tier, 390 and 320 wide, light and dark, 44 px taps, 16 px fields); plain words, no jargon. Blocked by 1; ships before any starter kit uses the feature. Guide chapter and a release note.
4. **Starter kit check and install.** `checkPackFormula` and the export check in `packages/pack`, install in `packages/core`, the preview sentence with the Metric count including calculated ones (Workspace Limit), a database test that installs a weekly Derived Metric from a daily one, one that the check refuses a shorter period and one with Aggregation none. Regenerate the schema. Guide chapter and a release note.
5. **Daily check-in starter kit.** Add the weekly averages of Mood, Energy, Stress, Sleep and Exercise (five daily and five weekly is ten Metrics, the Free plan's limit); move Water, Weight and "Something good happened" out of the default into an optional starter kit. Blocked by 1 to 4.

## Decisions of the owner (2026-12-10)

1. A running week (a period not yet over) shows no value until it is over. Display Periods keep saying "to date"; a stored Metric value does not.
2. A starter kit may not allow a setting the normal new-Metric form does not. So the form offers the longer period and how to combine, in the same release (build ticket 3), under one shared check (rule 8).
3. A week that crosses a month end belongs to the month that contains most of its days; if a span ties, the month of its first day (rule 7).

No open points remain.
