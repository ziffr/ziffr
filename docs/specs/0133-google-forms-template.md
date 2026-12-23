# 0133 Google Forms Automation Template: survey answers into Ziffr

**Status:** accepted (decided by the owner in chat, 2026-12-23). **Ticket:** tracking issue #3579 (Google Forms template). Left out on purpose: #3580 (other survey tools).

## Problem Statement

People run short surveys with Google Forms (satisfaction, would you recommend us, how many people came) and want the result as a Metric over time, without copying numbers by hand. Google Forms keeps its answers in a Google Sheet in a special shape: one row for each response, the first row the questions, the first column `Timestamp`, a tick-box answer joined with commas, a skipped question an empty cell.

## Solution

An Automation Template for n8n, `google-forms`, in the style of the five CRM templates (spec 0130). It reads the response sheet, gives each answer to a period, adds the answers up for each Metric the Feed may fill and sends one value for each Metric and ended, still empty period. It follows the Feed's schedule and period (`GET /api/v1/feed`, `usesFeedSchedule`), and has a Google Sheets credential slot and the usual Feed Key slot.

## User Stories

1. As a team lead, I want the number of answers of my form for each month as a Metric.
2. As a team lead, I want the average of a 1 to 5 question and the share who answered "Yes" to another.
3. As a team lead, I want a form that asks the person to type a period (`2026-11`, `November 2026`, `Q4 2026`) to fill the Metric of that period.
4. As an owner, I want an answer I cannot read left out, counted and named, never guessed.
5. As an owner, I want a second run with nothing new to end quietly.

## Implementation Decisions

- **No new endpoint and no server change.** Everything is the template and the shared period helper.
- **Figure text.** A figure is written in small letters only (`FEED_FIGURE`), so the question is its header written in small letters with hyphens (`Satisfaction score` is `satisfaction-score`). The figures: `count`, `count:<question>` (answers given), `avg:`, `sum:`, `min:`, `max:` and `share:<question>=<answer>` (the percent of the people who answered that question who gave that answer; a tick-box answer counts when any ticked item is it). A figure with `=` narrows a Metric, so only an Owner or Admin can set it (as for the CRM templates). Two headers that become the same word skip that Metric with the reason.
- **Helper change.** `parseFigure` in `helpers/periods.js` takes, besides `name:key=value`, an entry with `rest`: a pattern of everything after the `:`, kept as `args.rest`. Backward compatible.
- **Period of an answer.** From the period column (Settings `periodColumn`, default `Timestamp`). Read: ISO date and date-time, US and German dates (`12/22/2026 14:03:11`, `22.12.2026 14:03:11`), a sheet serial number, `2026-11`, `11/2026`, `11.2026`, month names in English and German (`November 2026`, `Nov. 2026`, `März 2026`), calendar quarters (`Q4 2026`, `2026 Q4`), a bare year, ISO weeks (`2026-W48`, `KW 48 2026`). A slash date with a number above 12 is read by it; otherwise the Setting `dateOrder` (`month-first` default). Dots are always day first. An answer counts for a Metric when its period lies inside the Metric's period (a month answer counts for a quarter Metric; a quarter answer does not count for a month Metric).
- **Unreadable period.** An empty or unreadable period leaves the answer out of every figure. The run says so plainly ("3 answers skipped, not a period (rows 4, 7, 9)"). When every answer is unreadable the run fails with that, because the column is wrong.
- **Numbers.** `1.234,5` and `1,234.5` are both read (Setting `numberFormat`: `auto`, `us`, `european`). In `auto` the last separator is the decimal one when both appear; one separator followed by exactly three digits (and not a leading 0) is a thousands separator. Currency signs, spaces and `%` are dropped; an answer that is no number is left out of that figure, and a Metric with no number at all is skipped with the reason.
- **No answer, no value.** A period with no answer gets no value, not 0: Ziffr cannot tell an empty month from a wrong column. This is no failure.
- **Duplicates.** Every row counts. The same person answering twice counts twice (Google Forms can limit it to one answer).
- **Time and late filing.** The figures are read for the period itself (each answer carries its own time), so they are exact however late they are filed. So the closing window and the "Approximate: filed N days late" Value Note of the snapshot figures do not apply: there is no snapshot figure. `closingDays` stays unused.
- **Idempotent and honest.** A run whose Metrics all have their ended periods ends quietly before reading anything into figures. A run that has no answer for a period, or an empty sheet, ends quietly. A wrong column, a missing question, a figure that is no number or a sheet too large (more than 50,000 answers or 200 columns) stops the run with the reason and sends nothing.
- **Trials.** "Not yet tried" (`trials.json`): no real Google Form was available. Tested against recorded sheets only.

## Testing Decisions

`packages/core/src/forms-feed-template.test.ts` runs the real Code nodes in n8n's sandbox against fixtures: each figure, each period spelling, skipped rows, both number formats, duplicates, an empty sheet, the size bounds and a second run. The generic template tests (`automation-templates.test.ts`) cover the shape of the file.

## Out of Scope

Survey tools that are not Google Forms (SurveyMonkey, Typeform, Microsoft Forms and its Excel workbook), see #3580 (other survey tools).

## Who may choose a figure (security)

Any figure that names a question (`avg:`, `sum:`, `min:`, `max:`, `count:<question>`, `share:<question>=<answer>`) picks which column of the sheet flows into a Metric, so it needs an Owner or an Admin, like a figure for one person. The server rule is `figureNarrows` (any `:` or `=` in the figure) in `packages/core/src/feeds.ts`, used by `setFeedFigure` and `createFeedWithSetup`; the Metric page says so before Save. A plain `count` stays open to whoever may set figures. The run never prints what a person answered: the notes give counts, row numbers, the column name and, for numbers that cannot be read, a masked shape (letters `a`, digits `9`).
