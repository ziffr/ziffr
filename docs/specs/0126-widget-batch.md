# 0126: Seven new widgets and a better "Against target"

**Status:** draft, 2026-12-19. Nothing is built; no tickets yet. **Tracking issue:** to be opened with the first ticket. The owner reviewed ten proposals on a board of mock-ups on 2026-12-19 (a private design canvas, sample data, desktop and phone: https://claude.ai/artifact/HT3bVPgzNH4cXLtD8ngs43) and decided: approved P1, P2, P3, P5, P6, P9, P10; **P4 is not a widget but a change to the existing "Against target" view**; P7 (season lines) is on hold; P8 (blocks by size) is rejected. Rating widgets are spec 0124 and the Impact Map is spec 0125; neither is part of this one. The mock-ups are sketches to judge, so builders match their look unless a rule below says otherwise.

## Why

Ziffr draws one Metric well and a few Metrics together less well. People keep asking the same plain questions of their numbers: who is late, what moved, how far from target, will I make it, how long have we been on target, which days were weak, what was said about this. Each is answered today only by opening Metrics one by one. These widgets answer them in one place and on a phone.

## What exists

- **Attainment** (by ratio or by distance, with Polarity) judges any value against its Target; a Rating gives the same through its Step (spec 0122).
- **Against target** (the cumulative mark, `design-cumulative.tsx`, `againstTarget` in `running-total.ts`): the running total of a Metric that adds up, its Target, and **Projections** ("Planned values") as a dashed "expected" line. It words the gap to the target. A Projection is a number someone uploads for a future period, never computed by Ziffr.
- **Heads-ups** already estimate "Target unlikely to be reached (about 2 in 10)" (`heads-up-canvas.ts` and the single-Metric simulation in `methods/`), and "latest value unusual for its season".
- **Value Notes, Findings, Corrections** exist on Metrics and periods.
- **Workflow due dates** and the asking schedule know which values are late.
- **Hide from lists** (spec 0119) and visibility by Shares are the model for what a widget may show.

## Words

`GLOSSARY.md` gets one entry per widget in its ticket, in its own words, and none of the Avoid words (Roll-up, Forecast value, Estimate, Prediction, Driver). Proposed names, to be settled with the glossary: **Overdue board**, **What changed**, **Variance table**, **Streak**, **Calendar year**, **Story timeline**, **Headline**. "At this rate" is a line of Against target, not a Projection and not a "forecast".

## Rules for every widget here

1. **Only what the viewer may see.** Each widget is drawn from a list of Metrics the person may see, read when drawn. A Metric they may not see leaves no name, no count, no "and 1 more", no hatched gap. Counts such as "12 more are steady" are the viewer's own.
2. **A Snapshot, a Deck and a View Link carry only what is needed**, drawn from the Metric as it was, so a frozen widget never disagrees with its numbers. Text that belongs to a note follows the rules of that note. The one exception is the Headline in a Deck, which is live (see the owner's decisions at the end).
3. **Colour is never the only signal.** Every status has a word and a sign or shape beside it. Tones come from the one rule the Goal tile uses (`stepTone`, Polarity and Design Tokens); nothing invents colours.
4. **A missing value is never 0.** An empty period is blank or an empty ring, never counted as a miss and never the lightest shade.
5. **A phone is a first-class card** (`docs/guides/phone-screens.md`): its own reflow, 44 px taps, no sideways page scroll, looked at in a real browser at 390 and 320 wide, light and dark. Large and wall-screen cards grow through the widget scale.
6. **Ziffr stays a record database:** no calculation of new business figures. Everything shown is a stored value, a stored Target, or a plain ranking or run-rate of stored values, worded as that.

## The widgets

### 1. What changed (mock-up P2)

One list for many Metrics: the largest moves since the viewer last looked (or since a chosen date), each with its value, a short phrase ("highest in 14 months"), a small trend line and a tone by Polarity. It ends with "12 more are steady · show all".
- **Ranked by size against the Metric's own history** (how far outside its usual range), never by raw size, and the card says so. It never says why something moved.
- Reads final values only. Shares its ranking with Heads-ups where they overlap, so one move is not described two ways. A Heads-up already sent is not repeated here as news.
- Choice of Metrics: picked, or "all I may see" (read at draw time).

### 2. Overdue board (P1)

Metrics whose value for a finished period is late: name, owner, days late, grouped "overdue / due today / due soon". One action per row, **Ask again**, which uses the existing reminder and sends nothing new.
- Due dates come from the Metric's Workflow; a Metric without one is not on the board.
- Owner and submitter names are shown only where the viewer may already see them on the Metric.
- A Snapshot keeps the board as it was; a View Link does not carry it (it names people).

### 3. Variance table (P3)

Rows of Metrics with Actual, Target, Variance and against last period, one period at a time (a selector, default the latest finished one). The variance word and sign carry the verdict; the tone follows Polarity (Churn up reads as worse).
- A Metric without a Target shows "no target", never 0. Where a Target is a range, the variance is the distance to the nearest bound and says so.
- Phone: each row becomes two lines (name and variance, then "Actual of Target · last period"), tap for the Metric.
- Columns and the period are saved in the widget, so a Deck shows the same table.

### 4. "At this rate" in Against target (P4)

Not a new widget. For a Metric that adds up within a period, and where **no Projections** exist for the period, Against target may draw an **At this rate** line and range from today to the period's end. It is off for a Metric with Projections, which win and are shown as today, so the two never compete.
- **Same calculation as the Heads-up** "Target unlikely to be reached": the chart's range and the Heads-up's odds come from one function, extracted from the Heads-up code. Two methods for one question would make people distrust both.
- Worded "At this rate: about 93 k (85 k to 101 k, from past months)", never "forecast". It is drawn, never stored, and never a Projection, so nothing downstream reads it as a plan.
- Hidden until at least six past periods exist; says why. Colour still means only on or off target, with words.
- Phone: the chart shrinks and the sentence moves under it.

### 5. Streak (P5)

Per Metric with a Target: the last 12 periods as marks (met ✓, close –, missed ✕, no value as an empty ring), the current run ("5 in a row on target") and the longest run with its year.
- A period with no value does not end a run and does not count as a miss; it is drawn as an empty ring and counted in a line.
- "Close" follows the Metric's Attainment rules; no new threshold.
- Phone: two rows of six.

### 6. Calendar year (P6)

For a Metric with a **daily** period: a grid of weeks (last 26 on a card, last 8 as rows on a phone, scrolling back), darker meaning higher. Offered only for daily Metrics.
- A day without a value is blank with a dashed outline, never the lightest shade. "Darker means higher" is written in the card, and a tap on a day shows the value and any Value Note the viewer may read.
- The scale is the Metric's own range for the shown window, written in the legend; the same Metric in a Deck shows the same scale.

### 7. Story timeline (P9)

A Metric's line with markers for Value Notes (N), Findings (F) and accepted Corrections (C). A tap opens the text in the side panel; on a phone the markers are also a list under the line, newest first.
- **Each marker shows only to people who may read that note or Finding.** Two viewers can see different timelines of one Metric. A Correction shows its amount and who accepted it, never the reason unless the viewer may see it.
- A View Link carries markers only where that note is already allowed on a View Link today. No marker is ever invented, and none is summarised by a model.

### 8. Headline (P10)

One or two sentences about the Metrics in a widget's choice: "Revenue is 3 % above target, the 5th month in a row. Churn is the one to watch: 2.4 %, the highest in 14 months," with counts on target / close / missed.
- Built from **fixed sentence templates** filled with stored numbers, so every figure can be traced to a value. No model writes it.
- Takes its facts from widgets 1, 4 and 5 (the ranking, the verdict and the streak), so it cannot disagree with them. Built after them.
- Names only Metrics the viewer may see; counts are the viewer's own.
- Words go in German and English through the same text system as the rest of the app; a template that cannot be filled (no Target, too little history) is left out, and the widget says nothing rather than guess.

## Not in this spec

- Season lines (P7), on hold; "same point last year" may come first as a line in Against target.
- Blocks by size (P8), rejected.
- A map by country, a grid of 100 dots, a flow between stages: considered, not drawn.
- Anything that stores a computed figure or writes a Projection.

## Tests to write

- Each widget for a viewer who sees only some of its Metrics: no name, no count, no gap; in the app, a Snapshot, a Deck, a View Link, the API and MCP where they read it.
- Ranking: a Metric with history and one without; a move that a Heads-up already told; ties; Polarity both ways.
- Overdue: due today, a locked period, a Metric without a Workflow, a Metric whose owner may not be shown.
- Variance: no Target, a Target Range, a Target Series; an empty period.
- At this rate: with and without Projections, under six periods, a period just started, a period over; the chart and the Heads-up returning the same range.
- Streak and Calendar: an empty period, a Metric that changed Target during the run, a leap day.
- Story timeline: a note the viewer may not read, a Correction without a visible reason.
- Headline: a template that cannot be filled, a hidden Metric, both languages.
- Phone layouts at 390 and 320 wide, light and dark, with the 44 px taps.
- Glossary check, doc comment on every export, `*.db.test.ts` for each core operation.

## Order of tickets (to be opened)

1. **What changed**: the shared ranking in core (also read by Heads-ups and, later, the Headline), then the widget.
2. **At this rate**: extract the Heads-up's reach estimate into one function; the Against target line.
3. **Streak**.
4. **Variance table**.
5. **Overdue board**.
6. **Calendar year**.
7. **Story timeline**.
8. **Headline** (after 1, 2 and 3).
9. User guide chapters and one Starter Kit that places a few of them, with the glossary entries inside each ticket.

Tickets 3 to 7 do not depend on one another and can be built in parallel.

## Decisions by the owner (2026-12-19)

1. **What changed** uses a fixed window the viewer chooses (this week, this month, since a date). Ziffr stores nothing about when someone last looked.
2. **The Overdue board is never carried by a View Link**, because it names people.
3. **A Headline in a Deck is live:** it is worded again from the stored values each time the Deck is opened, by the same rules and for the viewer's own visibility. A Snapshot stays frozen, as a Snapshot always is: its Headline is the sentence as it was. This is the one exception to rule 2, and it is why a Deck's Headline never names a Metric the person opening it may not see.

No open questions remain.
