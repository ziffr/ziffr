# 0147: Numbers where they are

**Status:** accepted

A person keeps their numbers in their own spreadsheets. They show Ziffr once where each number is, and Ziffr finds it there in every later version of the file. Nothing in the file is changed or added.

Builds on [0146](0146-add-your-numbers-from-excel.md) (the `Ziffr` tab, which stays for files where places cannot be found) and changes a decision of [0145](0145-connect-a-spreadsheet.md): "No clicking screen" no longer holds.

## The rule everything serves

**Ziffr sends a value only when it is sure. Otherwise it holds the value and says why.** A missing value costs a minute. A wrong one costs the person's trust. Every test below is judged by this: a wrong value is a failure, a held value is a failure only where the file is unambiguous.

## Words

- **Place:** where one Metric's values are in one kind of file, and where their dates are. In `GLOSSARY.md` it is **Place in a file**, since **Place** already means a rank among Peers.
- **Spreadsheet Source:** one kind of file that comes again and again (the monthly OPEX file, the revenue model), with its Places. One file may hold many Metrics' Places or only one; one Workspace has many Sources.

## Shapes

| Shape | The number | Its date | What identifies it |
| --- | --- | --- | --- |
| Across | a row, one column per period | a header row | tab, section headings above, row label; where those are there twice, also the block title left of the labels, or else the first line of its group |
| Down | a column, one row per period | a date column | tab, table heading, column header |
| Single | one cell, overwritten | a date cell in the file, or a rule: last completed period, or current period | tab, section, the label left of or above it |

A Place also keeps: the period length, the unit's scale (file in thousands), the sign (costs written negative), the number convention of text cells, and how actual figures are told from plan and forecast (a flag row or column, header words, or "up to the last completed period").

## Mapping (once)

1. Drop the workbook. It is read in the browser.
2. Ziffr suggests a Place for each Metric the person may submit (name, Other Names, translations of common finance words). A suggestion is never used unconfirmed.
3. The person confirms, or clicks the right row, column or cell. Before confirming they see the value **as Ziffr would record it**, so a wrong scale, sign or percent is seen.
4. They say which periods are actual.
5. They check all values and send.

## Formulas and typed figures

A cell may hold a typed figure or a formula, and may change from one to the other between versions; both are read the same way, as the value the file saved. Ziffr never evaluates a formula. A formula without a saved result is held. A formula that shows `0` while it points to at least one cell and every cell it points to is empty is held until the person confirms it; any other `0`, typed or calculated, is sent. Whether a period is actual is never decided from "typed or formula" alone.

## Every later version

The file is recognised by what is in it (tabs, labels, headers), never by its name. Each Place is looked up by its anchors. It gives a value only if exactly one row, column or cell matches and its period is unambiguous. Held, with the reason shown: not found, found twice, period missing or ambiguous, broken (`#REF!`, `#N/A`, …), not a number, formula without a saved result, single cell without a date and unchanged. Plan and forecast periods, totals, quarters in a monthly series and variance columns are never read as periods. A changed earlier figure is shown as a correction. The person maps again only the held Places.

## Edge cases

- One broken cell holds that period only, not the whole Place.
- Empty, `-` and `n/a` send nothing and are listed in the check, without being a problem to fix.
- Hidden rows and columns count: a label that is also on a hidden row is "found twice".
- A struck-through value is held until the person confirms it.
- A single cell without a date is sent the first time after the person confirms its period.
- A fiscal year start, and the year of `KW 46` or `M1…M12` where the file does not say it, are asked once at mapping and kept with the Place. A year rolling over that the file does not say is held.
- A link to another workbook is read as its saved value; without one it is held.
- Of two files that both fit, the newest is used if they agree; if they disagree, both are held.

## Names on the Ziffr tab

The `Ziffr` tab names its Metrics in words. **Decided (owner, 2026-12-30):**

- A name matches a Metric by its displayed name or any of its Other Names; case and extra spaces are ignored. Ids and slugs are not offered and do not match: a business user never sees one.
- Once a name in a file has been matched to a Metric, Ziffr remembers the pairing with the Source, so renaming the Metric in Ziffr never breaks the file. A remembered pairing counts only while the person may submit that Metric.
- A name that fits two Metrics (the same name, or the Other Name of one equal to the name of another) sends nothing. Ziffr asks once which one is meant and remembers the answer.

A mapped Place is stored against the Metric itself, never its name.

## Fetching by itself

A downloaded n8n workflow takes the newest file from a OneDrive, SharePoint or Google Drive folder, or exactly one file or Google Sheet there, and hands it to Ziffr. **The workflow only transports**; Ziffr finds the values with the same code as the drop-in. Two files that both fit and disagree are held. What was held goes to whoever looks after the Source.

**Decided (owner, 2027-01-02):** the schedule follows the most frequent period of the Metrics the Source has Places for, as they are when the workflow is downloaded. It looks at 9 (UTC) after each period ends and on some days after: every day; Monday to Friday; the first 7 days of a month, 10 of a quarter, 14 of a year. The pasted link only ever becomes a share token or a Google id; the hosts asked are fixed.

**Decided (owner, 2026-12-30):** the whole file may pass through Ziffr. It is read in memory, only confirmed values are kept, and the file is never stored or logged.

## Safety

- The workbook is untrusted: limits on file size, unpacked size, tabs, rows and columns; formulas are never evaluated; labels are only ever shown as text; no label becomes a key or a query.
- The parse runs apart from the page and the server, in a worker with a time limit (and, on the server, a memory limit that also watches how far the process grows, a smaller limit on what a file unpacks to, one delivery at a time per person and per Workspace, an hourly limit per key and per person, and the key checked again before anything is recorded): what slips past the size check ends the worker, and the file is refused.
- A dropped file: only confirmed values, their periods and the anchor labels of confirmed Places leave the browser.
- Places are written and used through the core with an `Actor`; a Source never lets a person send or learn a Metric they may not submit.

## Built for automated testing

Controls carry stable `data-testid`s; every held reason has a code; nothing depends on the clock without a fixed "today" the tests can set.

## Tests

As for analytics, the expected values come from somewhere other than the code under test: a Python generator writes each workbook **from a truth table** and writes that table beside it (`value, period, metric`, or `held, reason`). The product reads the files with its own library. Generated files are committed; real company files never are.

### A. The corpus (fixed files, each with its truth)

| Id | Trait |
| --- | --- |
| A1 Layout | months across; months down; transposed blocks; several tables on one tab; leading empty rows and columns; two-row headers with the year merged above; merged label cells |
| A2 Scope | one file per single Metric (row, column, cell); one file with 30 Metrics across 12 tabs; Places on hidden tabs; 20+ tabs |
| A3 Labels | the same label under different sections; near-identical labels ("Sales", "Intercompany sales"); trailing spaces, line breaks, footnote marks |
| A4 Dates | real dates, serial numbers, month-end days, "Mär 26", "März 2026", "déc-26", "ene 2026", "gen 2026", "KW 46", "Q3 2026", "FY26 P03", "M1…M12" with the year elsewhere, mixed formats in one header |
| A5 Traps | actual and plan columns for the same month; forecast months already filled; YTD, total, quarter and variance columns between months; a prior-year block |
| A6 Numbers | decimal comma; thousands by dot, comma, space, no-break space, apostrophe; currency signs; percent format (0.12 is 12); negatives as `(1.234)` and `1.234-`; "in TEUR", "Mio."; "-", "n/a", empty; numbers stored as text |
| A7 Broken | `#REF!`, `#DIV/0!`, `#N/A`; formulas without a saved result; links to other workbooks (read as their saved value) |
| A11 Content | typed figures and formulas mixed in one row, column and block; formulas across tabs; shared and array formulas; a formula replaced by a typed figure and back; a formula showing `0` because its source is empty; a typed `0`; a formula that returns text or an empty string |
| A8 Looks | coloured rows and columns, conditional formats, grouped and hidden rows, strikethrough, narrow columns showing `####` |
| A9 Languages | German, English, French, Spanish, Italian, Dutch, Polish labels and month names; mixed in one file |
| A10 Formats | `.xlsx`, `.xlsm`, `.xls`, `.ods`, `.csv` (semicolon, Windows-1252, UTF-8 with BOM), Google Sheets export |

### B. The next month (map on version 1, read version 2)

New file name in a different scheme each time (`v18act_OPEX`, `OPEX final (2)`, `2026-11 Kosten NEU`); a new column or row; rows and columns inserted above and left; rows reordered; tab renamed with the year, tabs reordered; a label renamed (held); a label now twice (held); a section removed (held); forecast became actual; an earlier month corrected; single cell updated, not updated, date cell moved; the year rolls over; a different file that looks similar (refused); two files in the folder that disagree (held).

### C. Properties, on thousands of seeded random workbooks

The generator combines the traits of A and B at random. For every case:

1. **Never wrong:** each value sent equals the truth for that Metric and period.
2. **Looks change nothing:** colours, widths, hiding, grouping. Nor does writing a typed figure as a formula with the same saved result, or the other way round, unless that formula points only to empty cells.
3. **Moves change nothing:** inserted rows and columns, reordered tabs and rows.
4. **Damage only holds:** renaming or breaking one Place holds that one; the others are unchanged.
5. **Same twice:** sending the same file again records nothing new.
6. **Complete where unambiguous:** on clean variants every value is found.

A failing seed is saved as a fixed case of A. A case that sends a wrong value blocks the release.

### D. Screens (Playwright, tag `@spreadsheet`)

| Id | Path |
| --- | --- |
| D1 | first mapping: drop, confirm suggestions, click a missing one, choose actuals, check, send; values appear on the Metrics |
| D2 | next version under another name: no mapping, values sent |
| D3 | renamed label: held with the reason, fixed by one click, others untouched |
| D4 | down, across and single in one file; single without a date: unchanged is held until ticked |
| D5 | scale, sign and percent shown before confirming |
| D6 | plan and forecast never offered to send |
| D7 | what leaves the browser is only confirmed values and labels (network checked) |
| D8 | hostile files: oversized, zip bomb, password protected, markup in labels |
| D9 | permissions: a person sees and sends only Metrics they may submit; another person's Source is not visible |
| D10 | correction of an earlier month goes the usual correction way |
| D11 | 390 and 320 wide, light and dark, no sideways page scroll; keyboard only |
| D12 | A name on the `Ziffr` tab fits two Metrics: nothing is sent, Ziffr asks once, the next version goes without asking |

### E. The automatic way

The workflow run against a stub folder: newest file, odd names, two candidates, no new file (nothing recorded), a locked or half-uploaded file, what is held is reported. Microsoft and Google sign-in are checked by hand once per release of the workflow.

### F. Private files

An optional run reads workbooks from a folder outside the repository, so real files can be tried without ever being committed.

### Which test covers which spec row

Test files are in `apps/web/src/spreadsheet-source/` unless a path says otherwise; how to run them is in its README. The `data-testid` contract of the screens: `apps/web/e2e/spreadsheet.testids.ts`. The reader's contract: `packages/core/src/spreadsheet-source.ts`. The generator: `packages/core/src/test/workbooks/`.

| Row | Test |
| --- | --- |
| A1 | cases `a1-*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts` |
| A2 | cases `a2-*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts` |
| A3 | cases `a3-*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts` |
| A4 | cases `a4-*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts` |
| A5 | cases `a5-*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts` |
| A6 | cases `a6-*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts` |
| A7 | cases `a7-*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts` |
| A8 | cases `a8-*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts` |
| A9 | cases `a9-*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts` |
| A10 | cases `a10-*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts` |
| A11 | cases `a11-*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts` |
| B | cases `b-*`: `corpus.test.ts` (runs today), `reader.test.ts` |
| C1 | `properties.test.ts`: never wrong |
| C2 | `properties.test.ts`: looks change nothing (also a typed figure against a formula) |
| C3 | `properties.test.ts`: moves change nothing |
| C4 | `properties.test.ts`: damage only holds |
| C5 | `properties.test.ts`: same twice |
| C6 | `properties.test.ts`: complete where unambiguous |
| D1 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D1 |
| D2 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D2 |
| D3 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D3 |
| D4 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D4 |
| D5 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D5 |
| D6 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D6 |
| D7 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D7 |
| D8 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D8 |
| D9 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D9 |
| D10 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D10 |
| D11 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D11 |
| E | `fetch.test.ts` |
| F | `private.test.ts` |
| Safety | `safety.test.ts`; D7, D8, D9 |
| Names | `names.test.ts` (match by Other Name, rename after pairing, two Metrics with one name, Other Name equal to another's name, ids and slugs); D12 |
| D12 | `apps/web/e2e/spreadsheet.spec.ts`: the test named D12 |
| Edge cases | cases tagged `EC.*` of the corpus: `corpus.test.ts` (runs today), `reader.test.ts`; two files also `fetch.test.ts`; a single cell's first period also D4 |
| G | `real.test.ts`; which cases to copy: `packages/core/src/test/workbooks/real/README.md`, checked by `corpus.test.ts` (runs today) |

### G. Real applications

The generator's files imitate Excel and Google Sheets. So a selection covering every trait of A is also opened and saved by the real applications: Excel (Microsoft 365) and Google Sheets, with its `.xlsx` export. The saved copies are committed in `packages/core/src/test/workbooks/real/`, beside the generated originals, and read against the same truth. Pivot tables, conditional formats and number styles that only the real application writes are added there by hand, once. This runs when the files are made, not on every build, because it needs a sign-in.

The committed copies are from Google Sheets only; no Excel was at hand. The same run is to be repeated with real Excel, and the hand-made additions (pivot table, conditional format, Accounting style) are still to be made.

## Not covered

Adding up lines (Ziffr records, it does not calculate), pivot tables whose row or column headings change meaning on refresh (read only where their labels match), scanned or PDF reports, password-protected files.

## How we know it is done

All of A to E and G pass, C on 5,000 seeds with no wrong value, and the two private finance files of F map and re-read correctly.
