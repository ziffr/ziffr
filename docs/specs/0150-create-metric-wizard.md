# 0150: New metric in three steps

Status: built

## Why

Making a Metric had three doors on the Metrics list ("New metric", "Calculated", "From a file"), a separate form for a Rating, and one long page with folded parts. A newcomer could not tell how a number would arrive, and the ways to connect a spreadsheet or a system were hidden.

## What

One button, **New metric**, opens one page with three steps. It is one form: **Back** keeps everything typed, and nothing is saved before step 3.

1. **Measure.** Name (with suggestions), format (including Rating), unit, how often, which way is good, targets. Under it, "Start from:" an example, a Starter Kit (only who may), or a file with many Metrics (only who may, not in the demo).
2. **Describe.** Description, how it is defined, other names.
3. **Get numbers.** Four ways: someone sends it; from a spreadsheet; from a system; calculated from other Metrics (a formula or a total). More options and "Hide from lists" are folded here. A Rating offers only "someone sends it", because the core refuses a Feed, a Total and a formula for it.

Deep links (`?copy`, `?catalog`, `?scratch`, `?derived=1`, `?add=1`, `?rating=1&name=`) preselect the format or the way. Limit notes and the Guest refusal are unchanged. Server actions and core are unchanged, and the "once" keys still prevent a double creation.

## Part 1: the steps

The page above. For a spreadsheet the person is made the Submitter; for a system the existing Feed choice and templates are used (Owners and Admins make a Feed; Members choose one or ask; never in the demo). Both then go to the Metric's page as before.

Done when: every way can be submitted, the old forms and buttons are gone, and the user guide describes the steps.

## Part 2: connecting inside step 3

After **Create and connect**, the person stays in step 3 and connects there: the spreadsheet (Excel file or Google Sheet) or the system, using the connection screens that exist. The Metric already exists at that point, so leaving keeps it.

Built as follows. **A file** reuses the spreadsheet reader for this one Metric; **A live Google Sheet** reuses the Google Sheet set-up (Owners and Admins). For a system, Owners and Admins pick a Feed or name a new one, and the key, the template downloads and the **Send values** code are on the spot; Members choose an existing Feed or are told to ask. A Metric that was meant for a spreadsheet or system and has no value shows **Connect it** on its page. This needs one column, `metrics.connect_way`, because the intent cannot be derived.

Done when: a person can go from **New metric** to a first value from a spreadsheet or system without leaving the page, checked on a phone at 390 and 320 wide, light and dark.
