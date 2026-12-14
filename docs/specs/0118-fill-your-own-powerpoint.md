# 0118 Fill your own PowerPoint

**Status:** draft. **Tracking issue:** opened when the spec is accepted; tickets carry `spec:0118`.

## Why

Many teams already have the slides their board knows. Today Ziffr offers two ways: a [Deck](../../GLOSSARY.md) Ziffr makes, in Ziffr's layout, or the [PowerPoint to Starter Kit](../guides/powerpoint-to-pack.md) prompt, which rebuilds the content and says plainly that layout does not come along. Neither gives them their own file back.

The owner's goal: a customer uploads their own PowerPoint once, and each period Ziffr puts current numbers into it and returns it, looking exactly like theirs.

## The promise, and its limit

Ziffr changes only the places a person mapped and leaves the rest of the file as it was. It cannot promise that every number in any file can be filled. What it cannot fill it names before the download, so no old number passes as current without the person having been told.

## Feasibility (tested before this spec, 2026-12-14)

A throwaway script, outside the repository, unzipped a `.pptx`, changed text, cached chart values and embedded workbook cells, and zipped it again.

**How it was tested.** All files were made up, by two libraries (`python-pptx` and Ziffr's own `pptxgenjs`). Results were read back with `python-pptx` and `openpyxl` and looked at with macOS Quick Look, which is a weak renderer (it did not draw the `pptxgenjs` chart at all, before or after). **No file was opened in PowerPoint, Keynote, LibreOffice or Google Slides**: none of the desktop programs is on the build machine. No file a customer made was used. Nothing was checked against the Office schemas.

| Case | Result |
|---|---|
| Number in a text box, its own run | Worked; size, colour and weight kept |
| Number split across several runs, with a smaller unit in another run | Worked: the digits went into their first run, unit runs untouched |
| Digits formatted differently from each other (small decimals) | The formatting of the first digit wins: a known loss |
| Table cells, shapes inside a group inside a group | Worked |
| Native column, line and pie chart: categories, values, window rolled by one month, one point added | Values, cache and embedded workbook agreed when read back |
| Combo chart from `pptxgenjs` | Failed first (categories stored a different way), worked after handling it. Its workbook has a table whose range must be rewritten when rows are added; the script did not |
| Chart label typed by hand ("130 (record)") | **Stays, and is now wrong** |
| Chart axis with a fixed maximum | The new value is **cut off** |
| Much longer number in a narrow box | **Wraps into three lines** |
| Chart linked to a workbook on someone's computer | No embedded workbook; only the cache could be changed, and PowerPoint may overwrite it from the link |
| Speaker notes with figures | Stay as typed |
| Picture of a chart | Cannot be filled |
| SmartArt, think-cell and other embedded objects, newer chart kinds (waterfall, funnel, treemap) | **Not tested**: no way to make realistic ones here |

**Verdict:** feasible for numbers in text and tables, and very likely for the classic native charts, if a test in real PowerPoint confirms it. That test is the gate (ticket 1); nothing else is built before it passes.

## Tested on real decks (2026-12-14)

A second throwaway script (Python standard library, editing the XML in place) filled eight public files nobody here made. Every number in slide text and tables was changed (every tenth to `n/a`, years and automatic fields left), and every classic chart got new cached values and workbook cells with one gap. This stresses the file format; the product changes only mapped places. The decks are not in the repository.

| Deck, source and licence | What is in it | Result |
|---|---|---|
| 1 [Survey results](https://open.canada.ca/data/dataset/8a202496-f0b3-4c36-b1e6-ee9385f0e79a/resource/cfb3e193-4be2-4349-bf21-114c2371f6f3/download/accessible-23001-ssd-questionnaire-results-2022-en-opengov.pptx), Government of Canada, Open Government Licence - Canada | 8 slides, 4 charts, one linked to an outside workbook with labels read from cells, groups | Passed the checks. The labels kept the old percentages until they were made automatic. **The linked chart is not drawn** by Quick Look |
| 2 [Annex D findings](https://open.canada.ca/data/dataset/088e3c8f-7e59-4b9f-a335-694ff6984e08/resource/334876bd-15e6-452b-bf99-8eb262c78acd/download/2019-2020-findings-from-the-organizational-reporting-regarding-annex-d-adai-moc.pptx), same licence | 22 slides, pie and bar charts, 4 tables, a number split across runs | Passed: 132 text numbers, 3 charts, cache equals workbook |
| 3 [Monthly risk report](https://open.canada.ca/data/dataset/ce5d7832-7132-4a45-bb56-253e86bca26b/resource/3229a89f-aefe-4a0c-b204-237f7d9e2220/download/2025-06-18-may-2025-monthly-report-enterprise-risk-and-issues-management.pptx), same licence | 7 slides, a pivot chart linked to SharePoint with no workbook of its own, 4 tables | Passed the checks. **The chart is not drawn** by Quick Look after the link is removed; with a workbook put back into a copy it is |
| 4 [Executive dashboard](https://open.canada.ca/data/dataset/ce5d7832-7132-4a45-bb56-253e86bca26b/resource/74d8f371-fd8c-432f-9b64-a15faa8fec97/download/2025-02-12-dashboard-hcm-portfolio-executive-dashboard.pptx), same licence | 78 slides, 82 tables, 5.8 MB, no native charts | Passed: 737 numbers. Many are dates, counters and names, not figures |
| 5 [think-cell template](https://github.com/duarteocarmo/think-cell/blob/HEAD/examples/complex-template.pptx), MIT | 3 think-cell charts with workbooks | All left, as decided. Its labels are automatic fields, also left |
| 6 [Waterfall](https://github.com/singerla/pptx-automizer/blob/HEAD/__tests__/pptx-templates/ChartWaterfall.pptx), MIT | Newer chart kind | Left by the rule. An experiment filled it and passed the checks, but the slide also holds a **picture of the old chart** for older viewers, which Quick Look shows |
| 7 [Many charts](https://github.com/ShapeCrawler/ShapeCrawler/blob/HEAD/ShapeCrawler.Tests/Assets/025_chart.pptx), MIT | 4 slides, 8 charts: bar, line, pie, doughnut, scatter, one linked | 7 filled, scatter left. The linked chart is not drawn by Quick Look |
| 8 [Promotion rate study](https://open.canada.ca/data/dataset/7974d7e0-4014-4a4a-800d-513bcf4ba985/resource/68823a7a-a9a9-4b11-af5f-46f66b64aa46/download/ee-promotion-rate-study-deck-en-.docx.pptx), Open Government Licence - Canada | 12 slides, tables with merged cells | Passed: 51 numbers |

**The checks**, on all eight: every XML part well formed; every relationship target present and every part with a content type; no element added and point indexes in order; each file opens with `python-pptx`, and cached values equal the workbook cells.

**Not checked:** nothing was opened in PowerPoint, Keynote, LibreOffice or Google Slides, or validated against the Office schemas. Quick Look draws some slides only and seems to ignore where a gap is (it moves the later points up), so **a gap in a chart is unverified**. No real deck with a combination chart or embedded fonts was found; SmartArt and a file near 20 MiB were not tried.

**Limits found**, and the rule each leads to:

- A linked chart needs a new workbook holding its filled values, not only the removal of the link. Without one the person also cannot edit the chart's data.
- Labels read from cells, and typed labels, keep old text: they become automatic labels.
- A pivot chart's link to its pivot table is removed; the pivot cache inside a workbook still holds old figures.
- A workbook also keeps every cell and sheet the chart does not show. The check screen says the copy still carries them.
- The file's preview picture shows the old first slide: it is removed. Empty `[trash]` entries are dropped.
- Newer chart kinds and embedded objects carry a fallback picture. Whoever fills them later must replace it.
- In a large deck most numbers are not figures. The map screen starts with nothing mapped and needs to work slide by slide.

**Opened by the owner, 2026-12-14.** All four filled copies sent (decks 1, 2, 3 and 6) looked right in Google Slides, which does not report file errors. Deck 3, with linked charts, opened in PowerPoint on the web without a problem, with the new numbers. Not yet seen: the other decks in PowerPoint, any deck in PowerPoint on Windows or Mac, and **Edit data** on a chart.

Later on 2026-12-14 the owner opened a filled deck with an emptied chart (a pie or stack with a part missing) in real PowerPoint: no repair message.

## The flow, in plain words

1. **Upload** a `.pptx`. Ziffr checks it, then lists, slide by slide, every number it can fill and every thing it cannot (pictures, SmartArt, and so on).
2. **Map once.** For each number the person picks a Metric and which period: the chosen period, the one before, the same one a year before, the change against either (as a difference or in percent), or its Target. For a date word ("November 2026") they say it follows the period. For a chart they pick a Metric per series, and the periods are as many as the chart has, ending at the chosen one. Ziffr reads the number's shape from what was there ("€ 4.2m": millions, one decimal, sign before) and shows it for correction. A number can be left as typed.
3. **Each period**, open the file, pick the period (the last one that has ended is proposed), and **check** a list: old value, new value, and every warning. There is no picture preview, because Ziffr cannot draw someone else's slides.
4. **Download.** The file is made at that moment from the stored upload.

When the person changes their slides, they upload the new version. Mappings carry over where slide, shape and old text still match, and also where only the number itself changed (same slide, sentence around it, table row and column headings and position; the screen lists these as "number changed, choice kept", old and new number); the rest are listed to map again. The match is strict, so that no choice lands on another number: a slide is the same only when all its words are, numbers in them included ("Store 12" is not "Store 15"; only paragraphs of bare figures and date words may differ, and the date words must keep their earlier and later order; a table's heading rows keep their other numbers, its first column below them also its dates), and a place on it only with the same shape, cell, paragraph, order in the paragraph and old text. A number (not a date word) may differ where it is surely a figure: nothing but figures in its paragraph, or a unit, currency or grouped thousands, or no capitalised word right before it ("Store 12" stays a name); its sign may change with it. Its choice is dropped all the same where another paragraph of its shape or cell reads alike, or its table row or column heading is not the only one of its kind; a chart needs the same title (dates aside) and series names, unnamed series the same data; slides that cannot be told apart carry nothing. What this cannot see: bare numbers used as headings outside a table's heading rows (loose text boxes headed "1" and "2" that change places), which look like figures. It drops too much for quarters or months without a year that wrap round (Q3, Q4 becoming Q4, Q1).

## What is filled, left or refused

**Filled:** a number or date word in a text box, placeholder or table cell on a slide, grouped or not; classic native charts (column, bar, line, area, pie, doughnut and combinations) that carry their own workbook with plain values.

**Left as it was, and listed on the check screen:** pictures; SmartArt; think-cell and other embedded objects; newer chart kinds; scatter and bubble charts; a chart whose workbook calculates its values with formulas; speaker notes; text on slide layouts and masters; automatic fields (date, slide number); every number the person did not map.

**Warned, per place:** clearly longer than before, by three characters or more (may wrap); outside a fixed chart axis; coloured red or green, or beside an arrow (Ziffr does not change colours or arrows); differing formats among the digits; a typed chart label or one read from cells, which Ziffr replaces with the automatic label so it cannot show an old figure; a chart's link to an outside workbook, which Ziffr removes in the filled copy, giving the chart a workbook of its own with the filled values; workbook cells the chart does not show, which stay in the copy.

**Also removed from every copy:** the file's preview picture and `[trash]` entries.

**No value to put:** a mapped place whose value is missing, not approved, or not visible to the person gets `n/a` (in a chart, a gap, or the whole chart cleared, see below). Never the old number, never the period before. The screen says "no value you can use" for all three, so it does not tell a hidden Metric from an empty one.

- **In text and tables a missing value reads just `n/a`.** The sign, arrow, currency and unit that belonged to the number go with it ("+12 %" and "€ 4.2m" become `n/a`), also when they are formatted apart from the digits. Words, brackets and footnote stars stay, and so does an arrow or sign that stands between two numbers. A unit written as a word ("days") is removed only when it is part of the number's shape. A sign or arrow in another shape, cell or paragraph is not touched.
- **A pie, doughnut, pie-of-pie or stacked chart (100 % included) with any part missing is not drawn from the rest**, which would pass for the whole. All its values are cleared, in the chart and in its workbook, its title says `n/a`, and the check screen lists it. Other charts keep the gap.

## Screens are desktop only

Owner decision 2026-12-14: uploading and mapping is work at a computer, where the file is. The pages are Desktop-first (spec 0055): no phone layout is designed or tested, and a phone shows the note that this is easier on a larger screen. The check and download screen (ticket 8) is the same.

## Who may see what

- **The stored upload is its uploader's own**, like a Starter Kit Draft: nobody else lists, reads, fills or deletes it, an Owner or Organisation Admin included. It holds old figures, notes, hidden slides and workbook columns that Ziffr cannot filter by visibility, so sharing it in Ziffr would defeat Shares.
- Owners, Admins and Members may use it. **Guests** may not, and no **Access Key** (API, MCP) reaches it in this version. The demo refuses the upload before any work.
- Values come from the same core loading as a Deck download, for the signed-in person at that moment (`Actor` first). Held and unapproved values are never written. Numbers offered by another Workspace cannot be mapped in this version.
- A Metric the person may no longer see disappears from the map screen's names, and its places give `n/a`.
- **Filled copies are never stored**, and each is made from the original upload, so no figure from an earlier fill stays behind.
- Once downloaded, the file is outside Ziffr. The screen says that whoever gets it sees everything in it.
- The Audit Log records upload, download and deletion, without names of Metrics or any value.

## The upload is untrusted (AGENTS.md rule 4)

Checked on the server, before anything is stored, and again on each read:

- At most 10 MiB (20 MiB until ticket 6: saving a larger file could pass Postgres's 8 s statement timeout); at most 2,000 entries; at most 200 MiB unpacked and 10 MiB for any XML part, counted while unpacking and not believed from the ZIP's headers; a part over 1 MiB that unpacks more than 100 times is refused. The public decks above stay well inside these numbers; all of them are opened.
- Refused: not a `.pptx`; password-protected; macros (`vbaProject`, `.pptm` content types), Excel 4 macro sheets, ActiveX or web add-ins; XML that is not UTF-8 or UTF-16; duplicate or path-like entry names; any XML with a `DOCTYPE` (so no entities); XML nested deeper than a set limit. The same limits apply to the workbooks inside.
- How ticket 2 reads this: 2,000 entries per package, and 10,000 and 200 MiB for the file and everything inside it together; the XML depth limit is 100; a stated size that is not the real one, ZIP64 and entries that share bytes are refused; a `.pptx`, `.xlsx` or other Office package inside is opened the same way, to two levels, and one that cannot be opened refuses the file. Pictures (SVG among them) are not read as XML, and VML, which Office writes loosely, is only searched for a `DOCTYPE`. An older OLE object or `.xls` is never opened: it is left as it is, unless its directory shows VBA macros (in any case of letters) or encryption; what is packed inside it, an Excel 4 macro sheet in an old `.xls` included, is not looked for.
- Also refused: web add-ins (`webextension` and `taskpane` parts, content types and relationships); an XML encoding declaration or byte order mark that is not UTF-8 or UTF-16; a package whose header beside an entry states another method or size than its directory. An XML part holds at most 500,000 elements, attributes and pieces of text, and all parts together, packages inside counted, at most 3,000,000. Each workbook is unpacked once, under the same total as the file.
- These limits bound memory, not time: a file within them can still keep a fill busy for long. **The caller (ticket 5) must run opening and filling in a worker with a time limit and a memory limit.**
- Ziffr runs nothing and **fetches nothing** the file points to. External links are never followed. Text in the file is data only; no model reads it.
- Entries are never written to disk under their own names. Cells are written as numbers or plain text, never formulas.
- One upload or fill at a time per person, with a time limit and a rate limit.
- How ticket 5 does this: an upload keeps its place (one per person, two at once) until the row is written, and its worker unpacks at most 100 MiB, not 200, because unpacked parts are not counted by the worker's memory limit. These limits, and the 30 uploads an hour, hold **per server process**. **The upload route must cap the size of the request body** (about 10 MiB) before it reads it. The route reads the body only after the person, their plan and the limits have passed. Receiving has places of its own (one per person, four per server process), held for the body read only and cut off after 60 seconds; the place for reading the file is taken once the bytes are in memory. An upload counts in the hour when receiving starts.

## Where the file lives

In the database, as one row per upload, its bytes and its mappings sealed with the **Workspace Key** (spec 0028), so deleting the Workspace makes it unreadable in backups too. An Installation without `ZIFFR_SECRETS_KEY` stores it unsealed, as it does values. The upload takes its own route, as the Workspace import does, since server actions stop at 4 MB.

**Deletion:** by its uploader at once; with their account or erasure; when their membership of the Workspace ends; with the Workspace. **Retention:** kept until deleted; a new version replaces the old bytes and no history is kept. At most 10 files per person. It is not part of a Workspace Export (the Owner may not see it).

## How it relates to what exists

- **Deck:** not one. A Deck is made and drawn by Ziffr and stores no numbers; this is the person's file, which Ziffr neither shows nor draws. It gets its own list beside Decks. No Theme, Share or View Link applies.
- **Starter Kits:** never carry such a file (it holds real figures). The PowerPoint to Starter Kit guide stays the way to set up the Metrics; a later step could offer to map a file right after.
- **Send Snapshot and Deck Mail:** nothing is sent in this version. Sending a filled copy by mail, or filling it when a period finishes, would need stored copies or a recipient's own visibility and is a spec of its own.
- **Snapshot:** filling from a Snapshot's fixed numbers is not in this version; a fill reads today's values for the chosen period.

## Words (proposed; added to `GLOSSARY.md` with ticket 5)

- **Own PowerPoint:** the `.pptx` a person uploads for Ziffr to fill, with its Fill Spots; theirs alone. _Avoid_: template, master, Deck.
- **Fill Spot:** one place in an Own PowerPoint mapped to a Metric and a Period Rule. _Avoid_: placeholder, tag, binding, link.
- **Period Rule:** which figure a Fill Spot takes, relative to the chosen Period. _Avoid_: formula, offset.
- **Filled Copy:** the file made at download. _Avoid_: export, report, Snapshot.

## Third-party code

| Library | Use | License |
|---|---|---|
| `fflate` (0.8.x, already in the web app) | unzip and zip | MIT |
| `saxes` 6.0.0 (new; depends on `xmlchars`) | read XML and find where each text stands | ISC (`xmlchars`: MIT) |

Ziffr edits by replacing only those stretches of text in the original XML, not by writing the document out again, so everything else stays byte for byte. No library that models PowerPoint is needed. The vendored spreadsheet library is not used here: writing a workbook again through it would drop formatting. The spike used `python-pptx`, `openpyxl` and `lxml`; none of them ships.

## Tickets

Sizes are agent time for building, without review or waiting for the owner.

| # | Ticket | Needs | Size |
|---|---|---|---|
| 1 | **Gate:** first the owner opens the eight filled public decks above in PowerPoint; then fill text, table and classic chart places in a pure core module, with made-up fixtures, and check the same decks again (Windows, Mac, web). Stop or narrow the spec if PowerPoint asks to repair a file | | 2 h |
| 2 | Safe opening: the limits and refusals above, with a hostile file for each | 1 | 1.5 h |
| 3 | List every fillable place and every left one, per slide, with its number's shape | 1 | 1.5 h |
| 4 | Charts in full: rolled window, gaps, workbook tables, combination charts, typed and cell-read labels, pivot links, axis warning | 1 | 2 h |
| 4a | A workbook of its own for a chart that was linked to an outside one | 4 | 1 h |
| 5 | Migration and core operations: upload, list, replace, delete, sealing, account and membership deletion, Audit Log, glossary | 2 | 2 h |
| 6 | Fill Spots and Period Rules: save, read values as the person, `n/a` cases; database tests for visibility and held values | 3, 5 | 2 h |
| 7 | Upload and map screen (desktop only: a phone shows the desktop-only note) | 6 | 2 h |
| 8 | Check and download screen (desktop only, as ticket 7); remove the preview picture and `[trash]` entries | 4a, 7 | 1.5 h |
| 9 | New version of the file keeps its mappings | 6 | 1 h |
| 10 | User guide, threat model, release note, security review, switch on | 8 | 1 h |

About 17.5 hours of agent time.

**Done when** a person uploads a deck with text, table and chart numbers, maps it once, and next period downloads a copy that opens in PowerPoint without a repair message, looks the same except for the numbers, and the check screen had named every place not filled.

## Not in this version

API and MCP; sharing an Own PowerPoint; sending or scheduling; Keynote or Google Slides files; adding or removing slides, rows or series; changing colours or arrows; writing commentary; a picture preview; a model that guesses the mapping.

## Owner decisions (2026-12-14)

All recommendations were accepted.

1. **Who may use one file:** only its uploader.
2. **A place with no value:** `n/a` (a gap in a chart), never the old number.
3. **Left places:** listed on the check screen, not marked in the file.
4. **Plans:** a Feature Access key, on in Team, Business and the Trial. It is a paid feature (AGENTS.md rule 9, owner's decision 2026-12-14): storage and its operations are in `ee/own-powerpoint/`, and the filling rules and screens of later tickets go in `ee/` too. Reading and filling a `.pptx` stays open in `packages/core/src/pptx`, and the Feature Access gate stays in `feature-access.ts`.
5. **think-cell:** left out.
6. **A chart linked to an outside workbook:** not refused; the link is removed in the returned copy.
7. **Test decks:** found by us, from public sources.

Still pending: a person opens the filled decks in real PowerPoint (ticket 1).

The mapping screen shows no names from inside the file: a place is named by its kind and position ("Text box 1", "Table, row 2 (Revenue), column 3 (November)"; a table's first column and first row give the words in brackets, where they hold words), the number is highlighted in its sentence, and places are grouped under their slide's title.
