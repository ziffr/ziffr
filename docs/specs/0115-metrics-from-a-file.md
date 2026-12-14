# 0115: Create many Metrics from a CSV file

**Status:** draft. Owner decisions of 2026-12-14 are in as decided (section "Decided"); they are not reopened here. Read against the code at `origin/main`, 2026-12-14.

## Why

A business that moves to Ziffr often holds its list of numbers already: forty KPIs in a spreadsheet, each with a unit, a period and a person responsible. Making them one by one in the New metric form (`/metrics/new`) takes a few minutes each. An Owner or Admin should be able to hand Ziffr that list as a CSV file, look at what would be made, and confirm.

## User story and screen

As an Owner or Admin of a Workspace, I want to create many Metrics from one file, see what will happen to each row before anything is made, and be told afterwards which Metrics still need a Metric Owner, so that I can set up a Workspace in minutes without the New metric form forty times.

**The page** `Create Metrics from a file` (route `/metrics/new/from-file`, linked from the New metric page and from the Metrics list, only for an Owner or Admin; for anyone else the page is not found, as `/metrics/new` is for a Guest):

1. **Choose file.** One CSV file, `.csv` only (no workbooks in this version). The browser reads it as text (the CSV branch of `paste-values/read-file.ts`) and sends the text; the server never receives a file or a zip.
2. **Template.** A button `Download a template` beside the file box, and a plain-words table explaining each column (section "The columns").
3. **Preview.** Nothing is made yet. Every row of the file is listed with one of three states and a short reason in plain words:
   - **Will be made** (the row is fine and its Owner is found);
   - **Needs an owner** (the row is fine, but its Owner email is empty or matches nobody who is a Member of this Workspace: you will own it, and it is listed afterwards);
   - **Problem** (the row cannot be made: what is wrong and in which column; skipped rows include a name that matches an existing Metric, see "Running it twice").
   Above the list, one count line: "12 will be made, 3 of them need an owner, 2 have a problem, 1 already exists." If the Workspace Limit would stop the list part-way, the preview says so before the button: "This Workspace may hold 8 more Metrics. The first 8 rows that can be made will be made; the rest wait."
4. **Confirm.** One button, `Create 12 Metrics`. Until it is pressed nothing is written, not even an Audit Log line. The preview is a pure read: it creates nothing and sends nothing.
5. **Result.** The same list again, per row: `Made`, `Made, needs an owner`, `Skipped: already exists`, `Not made: <reason>`, `Not made: limit reached`. A short block `These Metrics need an owner` lists the names that fell back to you, with a link to each, and says that you can hand each over on its page as today (Metric Owner hand-over). A button `Download this list` gives the result as a CSV (names and states, written with the cell rule of `csv-cells.ts`).

**Why a preview and a second step:** a file of 200 rows is a mistake that is expensive to undo (Metrics have Tokens, Versions and a count against the Plan; deleting needs the Metric's name typed). The preview is computed again on the server when the button is pressed, from the same text, so a Metric made in between is not made twice (section "Running it twice").

## Decided (owner, 2026-12-14)

1. **Admin only.** The person uploading must be an **Owner or Admin** of the Workspace (the Workspace Roles `owner` and `admin`). A Member may create a Metric by hand, but may not create many from a file; a Guest and every Access Key (`actor.key`) are refused, and the demo refuses it (see "Demo and trial"). An **Organisation Admin** never reads content: being one gives no way into this page, and the file is processed only in the Workspace the person is in as Owner or Admin. Hosted and self-hosted behave the same.
2. **Owner column.** Each row has an email for the Metric Owner. If it is empty, or names nobody who is a Member of this Workspace who may own things (never a Guest or a Contact), the **uploading admin becomes the Metric Owner** and the result lists the Metric under `These Metrics need an owner`. The admin can hand it over later in the app as today. **The import never sends an invitation or any email, and never creates a person from a CSV row.** An email that matches no Member is treated exactly like an empty one, and the result says so per row ("`lena@example.com` is not a Member of this Workspace, so you own it"). Emails are matched by exact case-insensitive equality on the Members' addresses, read by the core for the actor's Workspace only; the result never reveals whether the address belongs to a person elsewhere on the Installation.
3. **Fields: everything the New metric form sets by hand,** except a Target that varies by period (the Target Series stays app-only); the form has one plain Target Range (target from, target to) and that is in. See "The columns".
4. **Template download from the same screen,** with a header row, one filled example row and a notes row, following `paste-values/template-download.tsx`: the core makes the file for this person, the browser only saves it, nothing is recorded.

## The columns

One header row (required, matched by its words, in any order; an unknown column is ignored and named in the preview so a typo is noticed; a missing `Name` column refuses the file). The column names are plain words, taken from the labels the form shows. Values are the form's own words (case and surrounding spaces ignored); an empty cell takes the form's default.

| Column | What to write | If empty |
|---|---|---|
| **Name** | The Metric's name, up to 120 characters. Required. | Row has a problem. |
| **Description** | What it is and why it matters, up to 2,000 characters. | None. |
| **Owner email** | The email of the Member who owns it. | You own it; listed in the result. |
| **How often** | Daily, Weekly, Monthly, Quarterly or Yearly. | Monthly |
| **Number style** | Number, Currency or Percent. | Number |
| **Unit** | The word or sign shown with the number, up to 20 characters, such as `deals` or `EUR`. | The Workspace's currency for Currency, `%` for Percent, else none (as the form proposes) |
| **Unit position** | Before or After the number. | After |
| **Decimals** | 0 to 6 (the form's `maxDecimals` is 4; the core accepts up to 6: the file follows the form, 0 to 4). | 0 |
| **Which way is good** | Higher is better, Lower is better, or Closer to target is better. | Higher is better |
| **Target from** / **Target to** | A plain number each (the Target Range). No series by period. | No Target |
| **Periods add up as** | Sum, Average, Last value or Does not combine (the form's "Periods add up" choice, `aggregation`). | Sum |
| **If a period gets several values** | First, Last, Sum or Last (keep all) (the form's `submission_rule`). | Last: the newer value replaces the older |
| **Who submits** | Emails of Members or Contacts, separated by `;`. | You, as the form proposes |
| **Ways to send values** | Source names (Web form, Email, Slack, Teams, Telegram, WhatsApp, API) separated by `;`. | Every Source offered here |
| **Ask for a note** | Always, Only when off target or unusual, or Never (the Value Note setting, spec 0064). | Always |
| **How progress is judged** | By ratio, By distance, or Workspace default. | Workspace default |
| **How it is calculated** | The calculation note, up to the note's limit (`calculation-note.ts`). | None |
| **Other names** | Other Names (spec 0077), separated by `;`, within the existing limits (`other-names.ts`). | None |

**Things that name other people or other objects.** Taken from what the form sets, no more:

- **Submitters:** the form has a "Who submits" choice, so there is a column; a person who is not a Member or Contact of this Workspace is left out and named in the row's note. **The import sends no first Prompt** (it passes `createMetric` an effects object whose `promptSubmitter` does nothing), so forty Metrics do not send forty requests at once; people are asked at the next regular request, and the result says "No requests were sent; the first one goes out in the usual round." This is the one place the file differs from the form, on purpose.
- **Approvers, Workflows, Shares, Groups, Tags, a Catalog entry, a Starter Kit entry, a duplicate source:** the form (for a new Metric) does not set them (a Workflow only when duplicating), so they are left out. The page says so under the column table: "Workflows, Approvers and Shares are set in the app afterwards." Calculated Metrics and Totals are not in the file (they name other Metrics).
- **Metric Owner:** the one case where the file names a person who is not the creator; rules in Decided 2.

## Running it twice (no duplicates)

A row whose **name matches an existing Metric of this Workspace** (Archived ones too, compared by the Metric Name as people read it: trimmed, case-insensitive, after the same normalisation the Other Names check uses, `other-names.ts`) is **skipped and reported**: `Skipped: a Metric with this name already exists`, never updated, never duplicated. Two rows with the same name inside one file: the first is made, later ones are skipped with `Same name as row 3`. Re-uploading the same file therefore creates nothing the second time and lists every row as skipped. **Change made while building (#3040):** the comparison covers the Metrics the uploader may see (Archived ones too), not every Metric of the Workspace. An Owner or Admin does not see every Metric, and "already exists" for a hidden one would tell them it is there (AGENTS.md rule 3). A row that matches only a hidden Metric is made; the slug is de-duplicated by `createMetric`. This is the whole idempotency rule: there is no key column and no "update from file" in this version. The comparison reads names for the actor's Workspace through the core (names are sealed at rest and opened for the actor's Workspace only, `sealRow`/`openOne`).

**All or nothing, or row by row:** **row by row**, as `bulkCreateViewLinks` does. One bad row never hides the others, and a Workspace with a limit would otherwise refuse the whole file for one extra row. Each row is made by the same single-create path, so it is either made completely or not at all (as one Metric is today). Per-row results use the shape `{ row, ok, state, message, metricId? }` and the call returns `{ made, skipped, failed, needOwner, results }`. A failure that is not a refusal (a database fault) is said as "Could not be made. Try again." for that row and is retried by uploading again, which skips the rows already made.

## Validation and untrusted input (AGENTS.md rule 4)

- **Size.** At most **256 KB** of text (`PASTE_LIMITS.bytes`, the same limit as a paste) and at most **200 data rows** per file; more is refused before parsing with "That file has more than 200 rows. Split it." (A Workspace's Metric limit is the real ceiling; 200 keeps one request short and the result readable.) At most 20 columns, each cell at most 2,100 characters.
- **Encoding and delimiter.** UTF-8 (a leading BOM is dropped, as `paste-reader.ts` does); anything that is not valid UTF-8 is refused with a plain message ("Save the file as CSV UTF-8"). The delimiter is read from the header row: comma, semicolon or tab, whichever the header row contains (the paste reader's order), with double-quote quoting and doubled quotes inside; a line break inside a quoted cell is allowed. One shared parser in `packages/core` is used by the preview and by the confirm step; the browser sends text only.
- **Every cell is text until checked.** Each value is checked against what Ziffr knows (the form's lists, numbers by `Number()` with a finite check, lengths cut or refused), never passed through; this is what `createMetric` does already with `pick`, `numOrNull` and its sealed fields, and the row parser refuses rather than guesses. A number written with a decimal comma in a semicolon file is read as the file's own style is read in a paste; anything else is `Problem: "Target from" is not a number`.
- **No filters from strings.** Emails and names are looked up by whole values handed to the database as parameters (`.in(...)` over the distinct, lower-cased list, `.eq` per value), never inserted into a filter string, `or()` expression or `ilike` pattern. Names are compared in code after the core opens them.
- **Spreadsheet formulas.** The file may hold cells that start with `=`, `+`, `-` or `@`: a Metric may legitimately be called "-1 day churn"; the import stores the text as given (Ziffr never evaluates a cell). The guard sits where text leaves Ziffr: every CSV Ziffr writes (this feature's template and result list, the Values Download, the Spreadsheet Link) writes text cells with `textCell` of `csv-cells.ts` (always quoted, a leading apostrophe where a spreadsheet could read a formula, full-width forms included). A test makes a Metric named `=HYPERLINK("http://x","y")` through the file and checks the exports write it with the apostrophe. The template's own example row and notes row go through `textCell` too.
- **Row, preview and confirm use the same text.** The confirm step takes the file text again, not the preview's result, so the browser cannot claim a row "will be made" and have the server believe it; the server decides every row itself.

## The operation: `createMetricsFromRows(actor, input)`

In `packages/core/src/metrics-from-file.ts` (module header names the glossary term **Metric File**), taking the Actor first:

- `previewMetricsFromFile(actor, { text })` returns the per-row preview and writes nothing.
- `createMetricsFromRows(actor, { text })` re-checks and makes them.

Both refuse first: `refuseInDemo(actor)`, an Access Key or no person, any role but `owner`/`admin` (`Forbidden`), then the size limits. Then, for each row in file order:

1. Parse into a `MetricInput` (the field names of `MetricInput` in `metrics.ts`); a row that cannot be parsed is `Problem`.
2. Resolve the Owner email and the Submitter emails with **one read** of the Workspace's memberships and Contacts for the whole file (not one per row); Guests and Contacts cannot own.
3. Call **the same single-create path**, `createMetric(actor, input, effects, { ownerId })`. `createMetric` gains one optional `ownerId` in its `origin` argument, valid only when the caller is the import (the core checks the person is a Member of the Workspace who is not a Guest, and the call from `createMetricsFromRows` is the only one that passes it). It is set when the row is inserted, so there is no hand-over, no Editor Share left for the admin, and no per-Metric notice to the new owner. Every other rule of `createMetric` stays: the text rules, name and unit lengths, allowed lists, the Workspace Limit trigger and the trial limit, the Organisation's granted limits, the default Retention, the first Version (`Created from a file`), the sealed name and Target, the Audit Log line `metric.created`. A rule is changed in one place, so the file and the form cannot drift.
4. A row that cannot be made returns its reason in plain words (`Forbidden` and `Refused` messages as they are; anything else: "Could not be made. Try again.").

Per-row work is sequential, in file order (each insert takes the Workspace's lock for the limit check, so the count stays right).

## Plan limit behaviour

The Plan's Workspace Limit (spec 0029; `newMetricRefusal`, `limitReachedFrom`, the trigger `ZF441`) applies to every row because every row goes through `createMetric`. **The import stops at the limit:** the first row refused for the limit ends the run; it and every later row that would have been made are reported `Not made: limit reached` and the summary says "8 of 12 were made. Your Workspace holds 50 of 50 Metrics on the Small Plan. Archive Metrics, or ask an Owner to change the Plan." (the message `LimitReached` already gives; on a Workspace over its limit in the 14-day grace the existing room rules apply row by row). The preview calls `newMetricRefusal` and the room left (read-only) so the person is told before pressing the button. Skipped and problem rows do not count against it. The trial limit (`ZF430`) is handled the same way.

## Audit Log

- **One `metric.created` line per Metric made,** exactly as today (the Metric's name as sealed in the Audit Log as elsewhere), with `details.from_file: true` added to its existing details. Nothing about a row that was not made is written.
- **One summary line** after the run, kind `metrics.created_from_file` (added to `audit-kinds`, its test and the Audit Log's page words): object `{ type: "workspace", id }`, details **counts only**: `asked`, `made`, `skipped`, `failed`, `need_owner`, `stopped_at_limit` (boolean). **No names, no emails, no file text, no file name** in the summary. As `bulkCreateViewLinks` does, a failed summary write is logged without data and never throws the results away.
- The preview writes nothing.

## Demo and trial

- **Demo:** `refuseInDemo(actor)` first (the demo is read-only for the shared demo Workspace). In a visit of the interactive demo (spec 0051) the page is not offered: `inDemoVisit` refuses with the demo's plain words, as `createMetric` does for a Workflow, because a visitor must not create 200 Metrics.
- **Trial:** a Trial Workspace may use it; its Metric limit (25) applies row by row as above, and the preview shows the room left.
- **Self-hosted:** same, with the Installation's default limit or none.

## MCP and API

Out of scope. The API has `createMetricWithKey` (one Metric per call, an Access Key's daily limit) and that stays the way for programs. No file endpoint, no MCP tool, no Access Key scope: a person at the screen does this, as for the hand-over of a Metric (`handOverMetric` is also never by a program).

## Phone screens (`docs/guides/phone-screens.md`)

- **Route Tier:** `/metrics/new/from-file` is `desktop-first` (a long list to check, like `/paste-values`), added to `apps/web/src/lib/route-tiers.ts` (a test fails until it is). It must still work on a phone: no sideways page scroll at 390 and 320 wide, light and dark.
- The preview is a **stack of cards on a phone**, one per row (name, state, reason), not a wide table; buttons and the file choice are 44 px tall (`PHONE_BUTTON_SM` as in `template-download.tsx`); fields 16 px; the confirm button stays reachable (sticky at the bottom of the viewport on a phone). The column explanations are a closed `details` on a phone.
- Plain words, the Glossary's terms, no jargon in reasons ("Pick Monthly, Weekly..." not "invalid enum").

## Words

New term **Metric File** in `GLOSSARY.md` (added in this change): the CSV an Owner or Admin uses to create many Metrics at once. _Avoid_: Metric Import (Import means a Feed's history and an Import Link is another thing), bulk upload. The screen says "Create Metrics from a file". Public text says Starter Kit, never Pack.

## Tests to write

- `metrics-from-file.test.ts` (pure parser): comma, semicolon and tab files; quoted cells with commas, doubled quotes and line breaks; BOM; header words in any order; unknown column named; missing `Name` refused; each column's good and bad values; defaults; 200-row and 256 KB limits; invalid UTF-8; a cell of `=cmd|' /C calc'!A0` kept as text.
- `metrics-from-file.db.test.ts`: an Owner and an Admin may, a Member, Guest and Access Key may not; an Organisation Admin without a role in the Workspace may not; the demo refuses; Owner email matching a Member, one that matches nobody (the uploader owns it, listed), a Guest's address (uploader owns it), upper-case address, a Member of another Workspace (same as no match, no leak); no invitation, mail or message is sent and no person is created (check `memberships`, `profiles`, the outbox); a row with a duplicate name is skipped, a re-upload makes nothing; the Plan limit stops the run at the right row and reports the rest; the trial limit; the preview writes nothing (no Metric, no Audit Log line); per-row failure does not stop the others; one `metric.created` per Metric plus one summary line with counts only (no name or email in it); the sealed name opens only for the Workspace; a Metric made from a file equals one made by the form with the same fields (one comparison test, so the paths cannot drift).
- Export: a Metric named from a formula-looking cell is written with `textCell` in the Values Download, the Spreadsheet Link and the result list.
- `page` tests: `route-tiers`, the guide screens test, a Playwright look at 390 and 320 wide, light and dark, once.

## Ticket split (small, in this order)

1. **Parser and the check of one row** (`packages/core`, pure, tested): header words, delimiter, limits, per-field values, the plain-words reasons. No database.
2. **Core operation** (`previewMetricsFromFile`, `createMetricsFromRows`, `ownerId` in `createMetric`'s origin, the summary Audit Log kind and its words, `*.db.test.ts`, the "same as the form" test). Blocked by 1.
3. **The screen** (`/metrics/new/from-file`: choose file, preview, confirm, result, links from New metric and the Metrics list, Route Tier, phone layout, server actions that only call the core). Blocked by 2.
4. **Template and the guide chapter** (the template file made by the core with `textCell`, the Download button and column explanations, `docs/user-guide/10-metrics.md`, glossary entry, release note). Blocked by 3.

Tracking issue `Spec 0115: Create many Metrics from a CSV file` with the label `tracking`; tickets as sub-issues labelled `spec:0115`.

## Not in scope

An "update existing Metrics from a file" or a re-sync; a file of Observations (values: that is Paste values and the Spreadsheet Link); Calculated Metrics and Totals; a Target Series; Workflows, Approvers, Shares, Groups, Tags and Starter Kit entries; workbooks (`.xlsx`, `.ods`); a link to a sheet instead of a file; API, MCP and Access Keys; creating or inviting people; sending any message about the import; per-Workspace default values that are not the form's; an undo of a whole import (delete is by Metric, with its name typed, as today).

## Open questions only the owner can decide

1. **Should a new Metric Owner be told?** The import sends nothing at all, so someone named in the file finds Metrics in their list without notice. Recommendation: no message in this version; the result list shows who owns what, and the uploader tells people. A single summary notice per new owner can come later, through their Delivery Preference and never by email without one.
2. **First request to Submitters.** The import sends no first Prompt; people are asked at the next regular round. Recommendation: keep it so (200 requests at once is worse than a short wait); add an optional `Ask now` checkbox on the confirm step later if people ask.
3. **Row limit.** 200 rows per file, 256 KB. Recommendation: keep 200; a larger Workspace uploads two files, and the name check makes that safe.
4. **A Member may create many Metrics?** Decided admin only. Recommendation: keep it for this version, and revisit when a Workspace asks for a Member who owns a team's Metrics to do it.
5. **Matching an existing name: skip, or offer to update?** Recommendation: skip and report only (the whole of this version); updating Metrics from a file touches owners, history and Shares and deserves its own spec if wanted.
