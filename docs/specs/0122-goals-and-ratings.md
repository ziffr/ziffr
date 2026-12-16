# 0122: Goals and Ratings: qualitative goals as a kind of Metric

**Status:** draft, 2026-12-16. Nothing is built; no tickets yet. Questions for the owner are at the end. The number 0122 is the next after the highest on `metric-settings` (0121); two drafts carry 0119, so check for a clash before the tracking issue is opened.

## Why

Not every goal is a number. "Customers trust us", "the team is healthy", "the launch is on track" are goals people have and check on every week or quarter, usually with a rating and a sentence. Today they live in a slide, a spreadsheet or someone's head, outside the record of numbers Ziffr keeps. A person who runs a business with OKR-like goals should be able to keep them in Ziffr beside the numbers, ask for them on a schedule, share them, put them on a Dashboard and in a Deck, and see how they moved.

The owner's bar is one system, not a second one. So a qualitative goal is a **Metric of a new kind, a Rating**, and everything a Metric already has (history, Shares, Prompts, Approval, Dashboards, Snapshots, export) works for it.

## What exists

- **Metric**: a named number over time, with unit, period, Polarity, Allowed range, Target Range, Target Series, a Metric Owner, Submitters and a Workflow. Today every Metric holds a number.
- **Polarity**: which end is good (higher, lower, closer to target). It already drives colour.
- **Allowed range** and **Target Range**: the values a Metric can hold, and the band it should stay in. A value outside the Allowed range waits for Approval.
- **Value Note**: words about one period's value, who sent it, what is behind it. It never changes a number. **Ask for a note** says when Ziffr asks.
- **How Ziffr asks for values**: a **Prompt** goes through the submitter's Connectors, or a personal form link; the answer is a value, and may carry a Value Note.
- **Charts, Comparisons and Analyses** read values as plain numbers: axes, Attainment, trends, forecasts, Heads-ups, Takeaways.
- **Dashboard**, **Snapshot** and **Deck** show Metrics through widgets that expect a number and a unit.
- `GLOSSARY.md` lists "goal" as an **Avoid** word for Target Range and for Target Series ("goal series"). That is the word this spec needs.

## The name: Goal

The domain-modeling check, against the glossary:

- **Goal** is what people say for "something we want to reach, in words or numbers". The glossary kept it out of Target Range so that "target" meant one thing: a band of values, judged green or red. That reason still holds for the band, and the screen already says "Target". Nobody has asked for "goal" in that place.
- **Objective** is the word of OKR, but it is a term of one method and sounds like a document. **Ambition** is warm but vague, and does not read as something one checks.
- Proposal: **Goal** is the thing a person states in words and rates. **Target Range** stays, with `Avoid: goal` replaced by `Avoid: threshold, limits, expected range` (the glossary line keeps its other words). **Target Series** loses "goal series" from its Avoid list, it was never used.
- Two terms, kept apart:
  - **Rating**: the kind of Metric whose values are steps on a scale, not numbers. It is what the first slices build.
  - **Goal**: in the first slices, what a person calls a Rating Metric on a Dashboard tile (the **Goal tile**). In the later slice 4, a Goal becomes its own object with Key Results. Until slice 4 there is no Goal object; the glossary says so.
- Glossary changes in slice 1: new **Rating**, **Scale**, **Step**, **Goal** (and **Goal tile** in slice 3); `_Avoid_` lines of Target Range and Target Series adjusted so "goal" is free; the Metric entry mentions the Rating kind. `pnpm precheck` checks the glossary names.

## Decisions (owner, 2026-12-16)

1. **Build on Metrics, not a second system.** A qualitative goal is a Metric of a new kind, a Rating, so history, sharing, reminders, Approval, Dashboards and Snapshots all work.
2. **The Scale is fixed once set.** It is chosen at creation. No adding, relabelling or renumbering of steps, ever. A wrong scale means archive the Metric and "Create a copy with a different scale"; history is not converted. The form says in one plain line: "The scale can't be changed later."
3. **Preset scales:** 1 to 10, 1 to 5, 1 to 4 (optionally labelled, for example Off track, At risk, On track, Done), Yes / Maybe / No / Not applicable, Yes / No; plus a custom ordered list of labelled steps. A Scale is ordered Steps, each with a label and a number. **Not applicable** has no number: it counts as answered but is left out of averages and trends. Polarity says which end is good and drives colour.
4. **The Value Note carries the reason in words.** A check-in question per period asks the owner "How is this going, and what changed?", the rating plus text, reusing the way Ziffr already asks people for values.
5. **A Goal tile** on Dashboards (title, owner, rating label with a dot, the latest check-in sentence, a small trend), usable in Decks and Snapshots, beside normal Metric tiles.
6. **Later, separate spec:** a Goal object with linked Key Results (Metrics) and Actions, progress rolled up from the Metrics' Attainment, and a Metric linked as a Key Result.

## The proposal

A Metric has a **kind**: Number (today, the default for every existing Metric) or Rating. A Rating Metric has a Scale; its values are Steps of that Scale.

**Steps are numbers underneath.** Each Step has a number (1 to n in order, or the number the custom scale gives it) and a label. Everything that assumes a plain number keeps working on the Step's number: charts, trends, averages, Attainment, comparison to a previous period, forecasts. Where a person reads a value, Ziffr shows the label ("On track"), and a chart's value axis shows the labels at the Step positions instead of 0, 1, 2. The label is for reading, the number for working.

**Not applicable** is a Step with no number. It is a recorded answer (the period counts as answered, no reminder follows), but it is left out of averages, trends, forecasts and Heads-ups, and a chart leaves a gap.

**Colour comes from Polarity.** Higher is better means the top Step is good and the bottom is bad, with the steps between graded; lower is better turns it round. For a Yes / No scale the Yes end is good under "higher is better". "Closer to target is better" needs a Target Range, which is a question below.

**The check-in.** A Rating's Prompt asks one question per period: "How is this going, and what changed?", with the Steps as the answer choices and a text box for the reason. On a phone and in a chat Connector the Steps are tappable buttons or a numbered reply; the text is optional by default and follows **Ask for a note**. The answer records the Step as the value and the text as the Value Note, in one go. A Rating with no text is allowed and the note is asked once, as today.

**Goal tile.** A Dashboard widget showing one Rating Metric: title, Metric Owner's name, the latest Step label with a colour dot, the latest Value Note's first sentence (a short extract; the full note on the Metric's page), and a small trend of the last periods as a row of dots or a thin line on the Step positions. It sits beside normal Metric tiles and is a View of the Metric, so it follows the same visibility. In a Deck and a Snapshot it appears as a normal widget does: a Snapshot keeps the Step, label and note as they were (the Scale cannot change, so a frozen tile never disagrees with the live Metric).

## Data model sketch

- The Metric gets a `kind` (`number` | `rating`, default `number`) and, for a Rating, a `scale`: an ordered list of Steps, each `{label, value}` where `value` is a number or null (null only for Not applicable, at most one such Step). The scale is stored on the Metric row and travels with it.
- **Immutable.** A database rule (a trigger, as the existing guards) refuses an update of `kind` or `scale` after the Metric has been created, for everyone, including Owners and the API. Not even an empty Rating can be given a different scale; "Create a copy with a different scale" makes a new Metric with the same description and Share settings, and leaves history behind. This is the one new rule that a person might find strict, and the spec accepts it for one reason: no past value ever changes meaning.
- A value of a Rating is the Step's number, or a marker for Not applicable. It is validated on the server to be one of the Scale's Steps. The label is never stored with the value; it is read from the Scale. (Decision 2 makes that safe.)
- **Limits:** at most 12 Steps, each label at most 40 characters, the labels unique within a Scale, numbers distinct and in increasing order, finite, between -1000 and 1000, at most one Step with no number. The scale as a whole at most 1 KB.
- **Untrusted text.** Labels are typed by people and come in by forms, the API, a Pack or an import. They are validated on the server for shape and size, rendered as text only everywhere (never as HTML, a link, or part of a query filter or a formula), and stripped of control characters. AGENTS.md rules 3 and 4.
- Allowed range of a Rating is the Scale itself; the field is not offered. A Rating has no formula and cannot be a Derived Metric input in the first slices (see Questions).

## Permissions

Nothing new. A Rating is a Metric: the same Shares, Groups, Tokens, Stand-ins, View Links, Approval and Workflow rules decide who sees it, who may send a value and who may change it. The Goal tile shows only what the person may see of the Metric, and a View Link carries only the Step label, colour and the note extract, not the rest of the Metric. The Value Note keeps its visibility. Operations stay in `packages/core` and take an Actor first (rule 2).

## API, MCP, export, import, Pack

- **API and MCP:** a Rating Metric lists with `kind: "rating"` and its `scale`; values are sent as the Step's number (or `null` with `not_applicable: true`), optionally with a label that must match. An unknown Step is refused with the allowed ones listed. `create_metric` takes a kind and a scale; there is no way to update either afterwards, and the tool says so.
- **Export (CSV, Workspace Export, record download):** a Rating's value column carries the label and the number side by side; the Scale is in the Metric's description file. The export format version rises by one, as each such change does.
- **Import and Packs:** the Scale travels with the Metric in a Pack and in a Workspace Export; `@ziffr/pack` validates it with the limits above. A Pack that includes a Rating needs the new format version.
- **Older Ziffrs:** an Installation that does not know the Rating kind must refuse such a file with a clear sentence ("This file has a Rating Metric; update Ziffr to import it"), never import it as a number. The feed and the API for programs return `kind` so older clients can ignore a kind they do not know; an unknown kind is never shown as a plain number.
- **Feeds and Workflows** that send values to a Rating must send Steps; a Feed template for this is not part of the first slices.

## Free or paid

Proposed: **free**. Qualitative check-ins are a way into Ziffr for people who do not yet have numbers, and a Rating costs the same as a Metric to keep, which is already inside the free limits (a Rating counts as one Metric against the plan's Metric limit). No entry in the paid registry in `packages/core/src/feature-access.ts`. Flagged as an owner question.

## Phone

The Scale picker in the form, the check-in answer, and the Goal tile follow `docs/guides/phone-screens.md`. Steps in a check-in are buttons of 44 px at least, wrapping to two columns on 320 wide, in the order of the Scale. The text box is 16 px. The Goal tile reads in the single column of a phone Dashboard: title and label on one line, the note extract on up to two lines, no sideways scroll. A new page does not appear; the check-in form is the existing value form. Checked in a real browser at 390 and 320 wide, light and dark.

## Order of work

Four slices; the first three are small tickets, the fourth is its own later spec.

1. **Rating kind and Scales.** Glossary change (frees "goal"; new terms). Core: kind and scale, the immutability rule (migration, add-only), validation and limits, Step value validation, chart axis labels, Not applicable handling in averages and trends, "Create a copy with a different scale". The form: kind, preset Scales, custom Steps, the line "The scale can't be changed later." API, MCP, export, Pack validation, format version. DB tests for immutability and validation. Careful work (outside input, a rule over data): a security review of the diff.
2. **The check-in and Value Note.** Rating Prompt wording and answer choices in the web form and each chat Connector; the answer records Step and note together; reminders follow the Metric's cadence. DB test for the single operation.
3. **Goal tile.** The Dashboard widget, its use in Decks and Snapshots, the View Link rendering with only what is needed, phone check. Needs slice 1 and 2.
4. **Goals with Key Results.** Its own spec: a Goal object, linked Key Results (Metrics) and Actions, roll-up of Attainment, a Metric linked as a Key Result. Not started until the owner has used slices 1 to 3.

Each slice is one or two pull requests, a user guide chapter update (Metrics, Dashboards) and a release note.

## Risks

- **Averages over labelled steps are opinions.** The mean of "Off track" and "Done" is not a Step. We show averages as a number with the nearest label, and say so; roll-up in slice 4 needs a rule (Questions).
- **The fixed Scale will annoy someone** who picked the wrong labels. That is the price of history that never changes meaning; the "copy with a different scale" button and the plain line on the form are the answer. The owner chose this; we revisit only if support shows a pattern.
- **Features that assume numbers** (Alerts, forecasts, Analyses, Unusual Value check, Derived Metrics) may produce nonsense on Steps. Slice 1 lists each and either supports it on the Step numbers or switches it off for Ratings with a plain reason; nothing silently treats a Rating as a measured quantity.
- **Untrusted labels** in a chart, a Deck, a chat message and an email: text only, escaped in every one; one test per place a label is drawn.
- **Older Ziffrs and Packs:** a file with a Rating must not degrade into numbers. Covered above, and tested with a file of the new version.
- **Naming drift:** "Goal" is used for the tile now and an object later. The glossary entry says which, and slice 4 renames nothing already shipped.

## Questions left

1. **Name.** Goal (recommended), Objective or Ambition? The glossary change in slice 1 depends on it.
2. **Free or paid?** Proposed free, a Rating counting as a Metric against the plan's limit.
3. **May a Rating have a Target Range?** Proposed yes, as a Step to reach ("On track or better"), which is what "closer to target" and Attainment need; it must be one of the Steps, set in the form, and is not a fixed part of the Scale (the Target can change, the Scale cannot). The alternative is no Target for Ratings in the first slices.
4. **Roll-up of labelled scales.** When slice 4 averages Key Results, or a Dashboard summarises several Ratings: average of Step numbers with the nearest label (proposed), or a count per Step ("3 on track, 1 at risk")? Different scales cannot be averaged together; proposed that mixed scales show counts only.
5. **Reminder cadence.** Does a Rating default to a quarterly check-in (OKR habit), or to the Workspace's usual period as any Metric? Proposed: the form offers weekly, monthly and quarterly, monthly preselected, and the existing Prompt rules do the rest.
