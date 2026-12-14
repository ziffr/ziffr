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

## The flow, in plain words

1. **Upload** a `.pptx`. Ziffr checks it, then lists, slide by slide, every number it can fill and every thing it cannot (pictures, SmartArt, and so on).
2. **Map once.** For each number the person picks a Metric and which period: the chosen period, the one before, the same one a year before, the change against either (as a difference or in percent), or its Target. For a date word ("November 2026") they say it follows the period. For a chart they pick a Metric per series, and the periods are as many as the chart has, ending at the chosen one. Ziffr reads the number's shape from what was there ("€ 4.2m": millions, one decimal, sign before) and shows it for correction. A number can be left as typed.
3. **Each period**, open the file, pick the period (the last one that has ended is proposed), and **check** a list: old value, new value, and every warning. There is no picture preview, because Ziffr cannot draw someone else's slides.
4. **Download.** The file is made at that moment from the stored upload.

When the person changes their slides, they upload the new version. Mappings carry over where slide, shape and old text still match; the rest are listed to map again.

## What is filled, left or refused

**Filled:** a number or date word in a text box, placeholder or table cell on a slide, grouped or not; classic native charts (column, bar, line, area, pie, doughnut and combinations) that carry their own workbook with plain values.

**Left as it was, and listed on the check screen:** pictures; SmartArt; think-cell and other embedded objects; newer chart kinds; scatter and bubble charts; a chart whose workbook calculates its values with formulas; speaker notes; text on slide layouts and masters; automatic fields (date, slide number); every number the person did not map.

**Warned, per place:** longer than before (may wrap); outside a fixed chart axis; coloured red or green, or beside an arrow (Ziffr does not change colours or arrows); differing formats among the digits; a typed chart label, which Ziffr replaces with the automatic label so it cannot show an old figure; a chart's link to an outside workbook, which Ziffr removes in the filled copy.

**No value to put:** a mapped place whose value is missing, not approved, or not visible to the person gets `n/a` (in a chart, a gap). Never the old number, never the period before. The screen says "no value you can use" for all three, so it does not tell a hidden Metric from an empty one.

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

- At most 20 MiB; at most 2,000 entries; at most 200 MiB unpacked and 10 MiB for any XML part, counted while unpacking and not believed from the ZIP's headers; a part over 1 MiB that unpacks more than 100 times is refused. These numbers are a proposal, to be measured against real decks in ticket 1.
- Refused: not a `.pptx`; password-protected; macros (`vbaProject`, `.pptm` content types) or ActiveX; duplicate or path-like entry names; any XML with a `DOCTYPE` (so no entities); XML nested deeper than a set limit. The same limits apply to the workbooks inside.
- Ziffr runs nothing and **fetches nothing** the file points to. External links are never followed. Text in the file is data only; no model reads it.
- Entries are never written to disk under their own names. Cells are written as numbers or plain text, never formulas.
- One upload or fill at a time per person, with a time limit and a rate limit.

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
| 1 | **Gate:** fill text, table and classic chart places in a pure core module, with made-up fixtures; the owner opens the results and 3 to 5 of their real decks in PowerPoint (Windows, Mac, web). Stop or narrow the spec if PowerPoint asks to repair a file | | 2 h |
| 2 | Safe opening: the limits and refusals above, with a hostile file for each | 1 | 1.5 h |
| 3 | List every fillable place and every left one, per slide, with its number's shape | 1 | 1.5 h |
| 4 | Charts in full: rolled window, workbook tables, typed labels, outside links, axis warning | 1 | 2 h |
| 5 | Migration and core operations: upload, list, replace, delete, sealing, account and membership deletion, Audit Log, glossary | 2 | 2 h |
| 6 | Fill Spots and Period Rules: save, read values as the person, `n/a` cases; database tests for visibility and held values | 3, 5 | 2 h |
| 7 | Upload and map screen (phone rules apply; mapping is allowed to be easier on a wide screen) | 6 | 2 h |
| 8 | Check and download screen | 4, 7 | 1.5 h |
| 9 | New version of the file keeps its mappings | 6 | 1 h |
| 10 | User guide, threat model, release note, security review, switch on | 8 | 1 h |

About 16.5 hours of agent time.

**Done when** a person uploads a deck with text, table and chart numbers, maps it once, and next period downloads a copy that opens in PowerPoint without a repair message, looks the same except for the numbers, and the check screen had named every place not filled.

## Not in this version

API and MCP; sharing an Own PowerPoint; sending or scheduling; Keynote or Google Slides files; adding or removing slides, rows or series; changing colours or arrows; writing commentary; a picture preview; a model that guesses the mapping.

## Open questions for the owner

1. **Who may use one file?** Recommendation: only its uploader. A shared file needs someone to vouch for the old figures in it; decide after use.
2. **A place with no value: `n/a`, or keep the old number?** Recommendation: `n/a`. An old number that looks current is the worst outcome.
3. **Mark left places inside the file?** Recommendation: no, list them on the check screen; the file should look like theirs.
4. **Paid or in every Plan?** Recommendation: a Feature Access key, on in Team, Business and the Trial. Settle the `ee/` question (AGENTS.md rule 9) before ticket 5.
5. **think-cell.** Common in board decks and not filled here. Recommendation: leave it out, and count on the real decks of ticket 1 how often it appears.
6. **Refuse a chart linked to an outside workbook instead of removing the link in the copy?** Recommendation: remove the link and say so.
7. **Which real decks may ticket 1 use?** Recommendation: the owner's own, with made-up figures, kept out of the repository.
