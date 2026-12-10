# 0103: Time-boxed programmes (a Pack installed for a while, then closed)

Status: draft (idea captured 2026-12-10; nothing is built, nothing is scheduled)

## Why

A company that already has a Workspace often runs something with a known end: a six-month quality programme after scrap rose on a machine line, a roll-out, an audit year, a cost-cutting push. It defines a few KPIs, asks the line owners for numbers every week, reviews them, and when the programme ends the numbers should stop asking for anything, the story should be kept, and the one or two KPIs that proved useful should carry on.

Ziffr can do the first half today with a Pack (Metrics, Dashboards, Workflows, Decks, set-up steps, Positions). What is missing is the end: nothing says "this ends on 30 June", and closing it is a dozen manual steps (archive the Metrics, pause the Workflows, take a last Snapshot, tell the owners).

This is **not** a Showcase. A Showcase builds a made-up Organisation and refuses real sending; a programme runs in the customer's own Workspace with their people and their data.

## What exists (from the docs and glossary, not tried in the app)

- Packs install into an existing Workspace, with keyed items that update and uninstall cleanly; the Packs page shows what will change before and after; set-up asks who fills each Position.
- Archived Metrics keep description, values and history, ask for nothing, and do not count towards the Workspace Limit.
- Snapshots keep their numbers even if Metrics change later; a Workflow's Send Snapshot step sends one when a period is complete.
- A Workflow runs on a schedule (days and times) and has Due Dates.

## Gaps

1. No end date on a Pack installation or on a Workflow schedule.
2. No "close the programme" action (final Snapshot and Deck, archive Metrics, pause Workflows, tell owners).
3. Uninstall removes items; there is no "retire": keep history, stop asking.
4. No view of everything one programme added (its Metrics, Workflows, Dashboards, Decks, owners, end date).
5. No "keep this KPI": detach one Metric from the programme so it outlives it (unknown whether it exists).
6. No quality-programme Pack yet (authoring it needs none of the above and also makes a good Showcase).

## Proposal (to be decided, smallest useful step first)

- An optional **end date** on a Pack installation, chosen at set-up and changeable by the Workspace Owner.
- A **Close** action (by hand, or on the end date after a warning to the owners): takes a final Snapshot and Deck of the programme's Dashboards, archives its Metrics, pauses its Workflows, sends one plain summary to its owners. Nothing is deleted. A closed programme can be **reopened** with a new end date.
- A **programme page** listing what the Pack added, who owns each part, the end date and a Close button.
- **Keep this KPI** on a Metric: detaches it from the Pack so Close leaves it alone.

## Questions for the owner (nothing decided)

1. Does Close happen by itself on the end date, or only after an owner confirms? (Leaning: warn 14 days before, then ask; never silently.)
2. Who may close: the Workspace Owner only, or the Position that owns the programme?
3. Do the closing Snapshot and Deck go to the owners by mail, or wait on the programme page?
4. Does a programme count towards the Workspace Limit while live? (Archived Metrics do not.)
5. Is this a Pack feature only, or also for a hand-built group of Metrics (a "programme" without a Pack)?
6. Does it belong in the free plan or in a paid Plan?

## Not in this spec

- Showcases and the Runner (specs 0098, 0101, 0102): a Showcase of a finished programme is a good sales asset built from the same Pack, but is separate work.
- Recurring programmes or templates for the next run (follow-up once the first Close works).

## Tickets

Not written yet. This spec only keeps the idea; no work starts until the owner says so.
