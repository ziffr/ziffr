# 0092 Spreadsheet Link: your numbers in Google Sheets and Excel

**Status:** tickets 1 (the address) and 2 (the screens) built; the look at 390 and 320 wide, light and dark, and the hand test in Google Sheets and Excel are still to do. Ticket 3 (the Tip) is open.

## Problem

Many people work out of a spreadsheet. Today they get their values there with a Values Download (spec 0056), by hand, each time, or with an Access Key and a program of their own. Only a Release List Recipient has an address a spreadsheet can read (the Import Link, spec 0081), and that is a paid feature for people outside the Workspace.

## Solution

A **Spreadsheet Link** is a secret address, a person's own, that returns the values of the Metrics they picked as plain CSV. Free for everyone, in the open core.

1. **Pick.** In the Metrics list the person ticks up to 50 Metrics they may see, presses **Use in a spreadsheet** and gives the address a name ("Board sheet").
2. **Copy once.** The address is shown once, with the two ways to use it: `=IMPORTDATA("address")` in Google Sheets, and Data, Get Data, From Web (Power Query) in Excel.
3. **Read only.** The address reads those Metrics and does nothing else.
4. **Only what they may see, at every read.** The address holds no access of its own.
5. **Theirs to end.** The person sees their addresses (name, Metrics, made, last read) and revokes any of them. An Owner can switch Spreadsheet Links off for the Workspace.

Ziffr promises no live numbers. The spreadsheet decides when it reads: Google rarely, Excel when refreshed, in bursts of several requests. The screen says "Your spreadsheet fetches the numbers now and then, not the moment they change."

## User stories

1. As a person who reports in a spreadsheet, I want my numbers to arrive there without copying them.
2. As that person, I want to revoke an address I shared by mistake, and have it stop at once.
3. As an Owner, I want to decide that values of this Workspace are not read this way.
4. As a person who lost access to a Metric, left a Workspace or was blocked, nothing of it keeps reaching my spreadsheet, and I need not do anything for that.

## What the address returns

A header and one row for each Metric and period: `metric`, `unit`, `period` (week, month, …), `period_start`, `value`, `status`.

- `period_start` is a full date, the first day of the period (`2026-11-01`), because Google Sheets turns `2026-11` into a number.
- `value` is the period's value as the Metric's page shows it to this person: plain digits, a point for decimals, no thousands separator. Columns are separated by commas, whatever the Workspace's Number Style.
- `status` says whether the value is final, in the words of the Values Download.
- The newest 120 periods of each Metric, in the order picked, oldest period first.
- No notes, comments, targets, Projections, Breakdowns, Sources or names of people.
- A calculated Metric or a Total whose value this person may not see has no rows. A Metric they may no longer see, or a deleted one, is left out without a word. If none is left, only the header comes back.
- Offered Metrics cannot be picked in this version.

## When it stops

Every read checks all of this again, as the person, with their role now.

| What happened | The address |
| --- | --- |
| They may no longer see a Metric | leaves it out |
| They became a Guest | shows only what is shared with them |
| They left or were removed from the Workspace | ends for good |
| They were blocked, or their account was erased | ends for good |
| Their account waits to be deleted, or the Workspace does | shows nothing meanwhile |
| The Workspace is closed | shows nothing until it is reopened |
| A Trial Workspace ended | shows nothing; ends with the trial's other links |
| They revoked it, or an Owner switched the feature off | ends for good |

An address that is unknown, ended or showing nothing for one of these reasons answers the same "not found", so it tells nothing. A new membership or an unblock brings no old address back.

## Not an Access Key

An Access Key (GLOSSARY) lets a program use the API, has scopes and an end date, and a Guest has none. A Spreadsheet Link reads one fixed choice of Metrics as CSV and is not accepted anywhere else. That is why a Guest may have one: it gives them nothing their Values Download does not. No Access Key, assistant or Feed can make, list or change a Spreadsheet Link, so a key that ends cannot leave a lasting door behind.

## Demo, trials, Practice Workspaces

- **Demo:** no Spreadsheet Links. Its made-up people are shared by every visitor. The new table is classified for the demo.
- **Trial Workspaces:** they work, within the table above. Nothing new goes into the Trial Limits.
- **Practice Workspaces:** allowed, as Calendar Links are; named as a way out of its own.

## Open core and paid

| Moves to or lives in the open core | Stays in `ee/release-lists` |
| --- | --- |
| The CSV cell rules (`textCell`, `valueCell`), now imported by the Import Link too | Import Links, their table, route and screens |
| Making and checking a secret and its hash | Recipients, Releases and their cutoff rules |
| The pattern of the hourly counter (a table and function of its own) | Fixed and latest links, versions, "withdrawn", "unmaintained" |
| The full-date period rule | The label of which program read a link (`readerOf`) |

The open core never imports from `ee/`. The Import Link behaves as before.

## Words

**Spreadsheet Link** goes into `GLOSSARY.md` with ticket 1: not an Import Link (a Recipient's, on a Release List), not a View Link (a dashboard or deck), not a Calendar Link (a Schedule), not an Access Key. _Avoid_: feed URL, data link, API key, export link.

## Implementation decisions

- **Address:** `/api/spreadsheet/<secret>.csv`, a secret of 32 random bytes. Only its SHA-256 is stored.
- **Core.** Making, listing, revoking, switching and reading are core functions. Reading builds an Actor from the person's membership at that moment and uses the same visibility rules as the screens. A check that cannot be made refuses the read.
- **Choice is fixed.** Metrics are not added to an existing address, so a leaked one can never grow. To change the choice, make a new address.
- **Limits:** 5 addresses for each person in a Workspace; 120 reads an hour for each address, which leaves room for Excel's bursts. Over it, a plain sentence with "try again in an hour" (429).
- **Stored:** name, picked Metrics, whose, made, last read, and the hourly count. No User-Agent, network address or read history. Download my data lists them; erasing removes them.
- **Audit Log:** made, revoked (and by whom) and the Workspace switch, with counts, never the address. Reads are not logged.
- **Switch:** on by default; only an Owner changes it. Off hides the button and ends every address of the Workspace.
- **Headers:** `text/csv`, `no-store`, `nosniff`, `no-referrer`, `noindex`. `GET` only.
- **User-Agent** is never read, neither to allow nor to refuse.

## Safety

The address reads without sign-in. Whoever has it sees what it shows, until it ends.

| Threat | Answer |
| --- | --- |
| Someone guesses an address | 32 random bytes; all failures answer alike |
| The database leaks | only hashes are stored |
| The address travels with a shared spreadsheet: editors see the formula or query | said where it is made: "Anyone who can open your spreadsheet may be able to read this address, and the numbers." Revoke is one press |
| The address lands in a web server's or proxy's log | Ziffr writes it to no log of its own; the self-hosting guide says to treat these paths as secrets |
| Values pass through Google or Microsoft | said where it is made; the Owner's switch stops it for the Workspace |
| Access outlives the person's right | nothing is cached; every read checks again |
| Heavy reading | the hourly limit, 50 Metrics and 120 periods |
| **Formula injection:** a Metric name or unit such as `=IMPORTXML(…)` sends other cells away when imported | every text cell is quoted, and one that begins with `=`, `+`, `-`, `@`, a tab or a line break (after any spaces) gets a leading `'`. Numbers are written by Ziffr from numbers. The same rule must hold for any text column added later, notes above all |

The address's secret is outside input: its shape is checked before any look-up. Metric ids from the browser are checked on the server against what the person may see. The pull requests of tickets 1 and 2 get a security review.

## Out of scope

- Writing values from a spreadsheet; the way in stays pasting or dropping a file.
- Excel's `WEBSERVICE` formula, which Excel for the web does not run.
- Add-ons for Google Sheets or Excel.
- Choosing columns, date ranges or a layout with one column for each Metric.
- Offered Metrics, and one address across several Workspaces.

## Tickets

1. **The address.** Glossary entry, the shared CSV rules, the table, the core functions, the route, the Owner's switch and every ending in the table above. Done when database tests show each row of that table, a Guest reading only what is shared, a hostile Metric name arriving as text, the limit answering 429, and the Import Link's tests still passing.
2. **The screens.** **Use in a spreadsheet** in the Metrics list, the address shown once, the person's list with Revoke, the Owner's switch, the user guide, the release note. Needs 1. Done when it is seen at 390 and 320 wide, light and dark, and the address is tried by hand in Google Sheets and Excel, each also set to German, with decimals and dates arriving as numbers and dates.
3. **The Tip.** One more Tip at the end of the list (spec 0091), with its picture: "Your numbers in your own spreadsheet". Can use it when they may see a Metric and the Workspace has Spreadsheet Links on; has used it when they have one. Needs 2. Done when database tests choose it for such a person and for nobody else.

## For the owner

Each has a recommendation, which the text above already assumes.

1. **Which Metrics?** Every Metric the person may see, not only those they are Metric Owner of. It matches the Values Download.
2. **May Guests have one?** Yes: they can download the same values today, and the Owner's switch covers it.
3. **On or off by default?** On, as "free for everyone" means. Switching off ends all addresses, so that "off" after a mistake cannot be undone into the same leak.
4. **Should Owners and Admins see who has one?** Yes, as for Calendar Links: whose, made, last read and Revoke, never the address or the Metrics' names. In ticket 2.
5. **Should an unused address end by itself?** Yes, after 180 days without a read. A forgotten address is the likeliest leak. In ticket 1.
6. **Notes in the file?** Not now. They are free text, often about people, and leave Ziffr with the address.
7. **A comma-decimal spreadsheet** may read `1234.5` wrongly; this is not yet tested. Keep the point, and if the hand test of ticket 2 fails, add a comma form of the address before release.
