# Workspace Export format

A **Workspace Export** is one file that holds a whole Workspace, so that another Installation can import it as a new Workspace. Use it to keep your own copy of your numbers or to move a Workspace to another Ziffr; this page shows how to do both and then describes the file.

## Download a Workspace Export

Only the Workspace's Owner can do this. The demo cannot be exported.

1. Open [Settings, Workspace Export](https://app.ziffr.net/settings/export).
2. Under **Choose**, everything is ticked. Untick what should stay out (a dashboard or deck brings the Metrics it uses). Choose **Continue**.
3. Under **Check**, read what the file will hold and **What cannot travel, and why**. **Add it back** ticks something you left out. Choose **Continue to the download**.
4. Choose **Download the Workspace Export**.

You get one gzipped file (`.jsonl.gz`). After an import elsewhere, make again the things a file never holds, such as Access Keys, Feed Keys, Webhooks and chat connections. Keep it private: it holds every value in the clear. Ziffr does not keep a copy.

## Import a Workspace Export

Import works on an Installation that is not hosted Ziffr (a new Workspace on hosted Ziffr is a trial).

1. Choose your Workspace's name at the top of the sidebar, then **New workspace**. On the page that opens, choose **Coming from another Ziffr? Start from a Workspace Export**. An Owner can also open [Settings, Import a Workspace](https://app.ziffr.net/welcome/import).
2. Under **From a Workspace Export**, choose **Choose the file**, then **Continue**.
3. If offered, untick what should stay out under **Choose what comes in**, then choose **Check your choice**.
4. Read **What this file would make**. It shows counts, the sum of all values, the Contacts with their email addresses and what is left out. Nothing has been written yet.
5. Tick **I have read this and want to import it.** and choose **Import this file**.
6. When it says **Your Workspace is ready**, the page counts what came in. Choose **Open the Workspace**. You are its Owner. The people of the file are invitations that have not been sent.

Moving an Organisation or your own settings is described in [Organisation Export and the records of a Move](organisation-export.md).

## Limits and the server

- One export per Workspace at a time, at most six on a server. A further one is told to try again in a few minutes (HTTP 429).
- A download that nothing reads for two minutes, or that lasts more than 30 minutes, is cut off.
- The file may be at most 200 MB and its unzipped text 1 GB.
- The file is built while it downloads and held in a temporary file on the server until it has been sent. That file is deleted when the download ends or is cut off, or at the next start of the server.
- A very large Workspace sends nothing until the file is ready, so a reverse proxy's read timeout (Nginx `proxy_read_timeout`, 60 s by default) can cut the download. Raise it for `/settings/export/download`, for example `proxy_read_timeout 600s;`.

## The format

The versions are `ziffr.workspace-export/1`, `/2` (version 1 with the `total` record), `/3` (version 2 with the `offer` record), `/4` (version 3 with what lives inside the Workspace: notes, locks, Approvals, Threads, Snapshots, Alerts, Retentions, Contacts and Stand-ins) `/5` (version 4 with room for more Tags, Slots, widgets and Metrics) `/6` (version 5 with a `lineage` label) `/7` (version 6 with `app_look` records), `/8` (version 7 with `kit` records) and `/9` (version 8 with when a Metric asks for a note, where that is not always, as a `ziffr.metric/5` document, and a Value Note's earlier words in `history` and `replaced`; a removed or deleted note never travels). The checks are in [`@ziffr/pack`](../../packages/pack/README.md) (MIT), beside the Pack format they reuse. The JSON Schema of one line is [`workspace-export.schema.json`](workspace-export.schema.json), generated from the definition the checks run and never edited by hand.

## The file

JSON Lines in UTF-8: one record per line, each a JSON object with a `kind`. The file may be gzipped (it then starts with the gzip mark; the usual name is `.jsonl.gz`). A line is at most 640 KiB and an object is nested at most 20 levels deep.

The first line is the **header**, the last is the **end** record, and in between the records come in this order: `group` and `theme`, then `person`, then `metric` and `total`, then `dashboard`, `deck` and `workflow`, then `share` and `offer`, then `target`, `projection` and `value`. Within one step any order is fine (except that `target` records and `projection` records are each sorted, below); the file never goes back a step. A record may name only records read before it, so a reader checks every reference while it streams and holds only the labels of what it has read, never the values.

```text
{"kind":"header","format":"ziffr.workspace-export/1","ziffr":"0.40.0","exportedAt":"2026-11-22T10:00:00Z","workspace":{"name":"Acme"}}
{"kind":"group","id":"g1","name":"Sales team"}
{"kind":"person","id":"p1","name":"Ada Lovelace","email":"ada@example.com","role":"admin","groups":["g1"]}
{"kind":"metric","id":"m1","key":"orders","metric":{"format":"ziffr.metric/1","name":"Orders","period":"month","aggregation":"sum","polarity":"higher"},"owner":"p1"}
{"kind":"value","metric":"m1","period":"2026-01-01","value":14,"submittedBy":"Ada Lovelace","enteredBy":"Ben Fischer","source":"web_form"}
{"kind":"end","counts":{"group":1,"theme":0,"person":1,"metric":1,"dashboard":0,"deck":0,"workflow":0,"share":0,"target":0,"projection":0,"value":1}}
```

## The records

Every `id` is a **label** of up to 64 letters, digits, dashes and underscores that stands for one record of this file only. An import replaces every label with a new id of its own, so a file cannot name a row of another Workspace. Documents inside a record are the formats of the [Pack](../guides/packs.md), checked by their own schemas.

| `kind` | What it holds | Names |
| --- | --- | --- |
| `header` | The format, the Ziffr release that wrote it, the moment, its `protection` (`none`: the file is not encrypted; a reader refuses any other word, so a passphrase can be added later without a new file version) and its `digest` (`sha256:` and the SHA-256 of all the text after the header line, checked before any record is read; it notices a damaged or cut-off file, it does not prove who wrote it, and a file without one still imports), and the Workspace's `name`, `timeZone`, `language`, `yearStart` (the month the Workspace's year starts in) and `attainmentMethod`. | |
| `group` | A Group's name. | |
| `theme` | A Theme, as a `ziffr.theme/1`, `/2` or `/3` document. | |
| `app_look` | A saved App Look of the Workspace: its `name`, the look document (`look`) and `applied` on the one the Workspace wears. An import validates the look again. People's own choices are not carried. Version 7. | |
| `kit` | A priced Starter Kit: its name, price and Partner Links, the last day of its trial (`trialLastDay`), its Unlock Number and Unlock Code (`unlockNumber`, `unlockCode`), when it has them, and which Metrics, Dashboards, Decks and Workflows of the file it made. Version 8. | `metric`, `dashboard`, `deck`, `workflow` |
| `person` | A person as an **invitation**: name, email address, Workspace Role (`admin`, `member` or `guest`) and Groups. The old Owner is an `admin`: whoever imports becomes the Owner. | `group` |
| `metric` | A Metric's `ziffr.metric/1` document (`ziffr.metric/2` when it has a Calculation Note), its `key` (how a Derived Metric's formula names it), its Other Names (`otherNames`, only when it has some), Tags, owner and Submitters. | `person` |
| `total` | What makes a Metric of the file a **Total**: whether its target is its own or its Metrics' added up (`targets`), whether its owner had opened it (`open`), and the Metrics it adds up (`parts`), each with the first period it counts in (`first`) and, once it has left, the last (`last`). The Total's `metric` record then has no formula and no Sources. | `metric` |
| `dashboard` | A `ziffr.dashboard-template/1` document, the Metrics that fill its Slots and, where it has one, its Metric Set (`metricSet`). An archived one carries `archived`, as an archived `deck` does. | `metric` |
| `deck` | A `ziffr.deck-template/1` document, the Metrics that fill its Slots and its Theme. | `metric`, `theme` |
| `workflow` | A `ziffr.workflow-template/1` document and the Metrics it asks for. | `metric` |
| `share` | A dashboard, deck or Metric shown to a Group or a person. | `dashboard`, `deck`, `metric`, `group`, `person` |
| `note` | A Value Note: the Metric, the period, its words, who wrote it as a name (never an id) and when; its earlier words in `history`, and `replaced` when its value has since been replaced (both version 9). A note since removed or deleted stays behind, with all its words. Version 4. | `metric` |
| `lock` | A locked period of a Metric. Written after the values. Version 4. | `metric` |
| `value` with `provisional` | A Provisional value still shown: an early number for a period that was running, with the day it stands for (`asOf`). An import keeps it apart from values. Update Requests do not travel, like Prompts. Version 11. | `metric` |
| `approval` | An open Approval: the period, who is asked and who asked (as people of the file) and the words of the task; `heldForRange` when the value is held outside its Allowed range; `leftOut` (version 10) when it is not waiting but left out of every number until a new value comes, with the note as its words. Every held period has a record, with or without a task. Version 4. | `metric`, `assignee`, `asker` |
| `decision` | A decided Approval: the period, who decided as a name, when, and `hold` when it concerned a value held outside its Allowed range, and `outcome` (`approved` or `sent_back`, version 10) where known. Version 4. | `metric` |
| `thread` | The question or task of an Action about a period of a Metric and its replies, as names and plain text. A reply's proposed Correction is not carried. Version 4. | `metric` |
| `snapshot` | A Snapshot of a dashboard of the file: its period, words and the fixed numbers it kept of the Metrics of the file. A figure resting on Totals points into `rests` (version 10): each Total it read and the Metrics counted then; an import leaves the figure out without it, or when one of those Metrics is not in the file. Version 4. | `dashboard`, `metric` in `figures` and `rests` |
| `alert` | One of the exporting Owner's own Alerts (the condition, its level, the Delivery Preference, whether unapproved values count, whether it is paused). Never another person's, and no Webhook. Version 4. | `metric`, `person` |
| `retention` | A confirmed Retention of a Metric, or of the Workspace when `metric` is left out. A Retention still waiting for its first day stays behind. Version 4. | `metric` (optional) |
| `contact` | A Contact who submits a Metric of the file: name, email address when there is one, and the Metrics. No chat link and no phone number. Version 4. | `submits` |
| `standin` | The person named to stand in for a submitter of a Metric, as two people of the file. The Token's code never travels. Version 4. | `metric`, `submitter`, `standIn` |
| `offer` | An Offer (`direction` `made` or `received`) of a Metric between this Workspace and another of its Organisation: the Metric's `name`, the other Workspace's name (`workspace`), `state` (`live`, `paused` or `ended`), when it was made (`madeAt`) and ended (`endedAt`), and for a made one the label of its Metric and whether its switch for Beyond members is on. Never a value. An import leaves Offers behind: they are made again in the app. | `metric` (made only) |
| `target` | The Target Range of one period of a Metric (a Target Series entry). | `metric` |
| `projection` | A value for a future period. | `metric` |
| `value` | One observation: period, number, when it was recorded, its Source, who submitted it **as a name**, and its Breakdown. | `metric` |
| `end` | How many records of each kind the file holds, so a file cut off is noticed. | |

A period is the first day of the period as `YYYY-MM-DD`: a Monday for a weekly Metric, and for a monthly, quarterly or yearly Metric the first day of one, quarters and years counted from `yearStart`. `target` records are listed by Metric label and then period, and so are `projection` records, each pair once. Numbers are finite, at most 10^15 in size (the most the core keeps) and have at most eight decimals. Moments are in UTC (`...Z`). Years run from 1900 to 2200.

## What is never carried

Access Keys, Feed Keys, Webhook addresses and secrets, Connector links (Slack, Telegram), chat links and phone numbers of Contacts, anything sealed in the form it has in the database, the Workspace Key, the Audit Log, Delivery history, the Outbox and Pack Drafts (each is one person's own). Every record is closed: a field the schema does not list is refused, and a field whose name says it is a key, secret, token, link to another system or sealed data is refused in words. Where a sealed value had to travel (a Webhook's secret) it does not: the import page lists the names so they can be made again.

Findings and people's Delivery Preferences are not carried. Each new kind of record comes with a new version number. A reader of an older version refuses a record kind it does not know rather than skip it.

**Version 2** adds the `total` record. A file is written as version 2 only when it holds one, so an older Ziffr reads every other file and refuses this one by naming its format.

**Version 3** adds the `offer` record, for the same reason: a file is written as version 3 only when it holds one (and then it may hold Totals too). A Metric offered to this Workspace is not one of its Metrics: the file holds no number of it, only its name, and only when the person who exports sees it.

**Version 4** adds the kinds `note`, `lock`, `approval`, `decision`, `thread`, `snapshot`, `alert`, `retention`, `contact` and `standin`, and the optional field `asking` of a `workflow` record (its own asking days and hour, the Prompt rule). A file is written as version 4 only when it holds one of them, and then it may hold Totals and Offers too. They come after the numbers (step 7), and the end record counts each kind only where the file holds one. An older Ziffr reads every other file and refuses this one by its format name, with the words "This file is in format ziffr.workspace-export/4; this Ziffr reads ...". Each kind is read by the rule of its own screen: only what the person who exports may see. Guests need no record of their own: a Guest is a `person` of role `guest`, and what they were shared is in the `share` records. Never carried: any key, token, Webhook address, chat link, phone number, password hash, session or sealed value as stored. What Ziffr holds to run a Feed (its run address, signing secret, a suggested address and when it was last run; the table `feed_runs`) is never carried, not even the address: after a move, download the automation file again and set the address anew. Ziffr's import checks all of these and brings in Value Notes, locks, your own Alerts (paused) and Contacts; the rest is named in its report and left out.

**Version 5** lifts the content limits of the older versions, which the export no longer holds a Workspace to: a Metric may carry up to 1,000 Tags (it was 12), a dashboard or deck up to 100 Slots (12) and a dashboard up to 400 widgets (40), a Slot up to 1,000 Metrics (50) and a Total adds up to 1,000 Metrics (50). What is left are size limits that protect the reader: a line, the file, the depth and the number of records. A file is written as version 5 only when something is over the older limits, and then it may hold everything the older versions do; an older Ziffr reads every other file and refuses this one by its format name. A file whose header says an older version and goes over those limits is refused, naming version 5. (A dashboard's Metric Set still holds the 50 Metrics a Metric Set holds in Ziffr.)

**Version 6** adds `lineage` to the `theme`, `metric`, `dashboard`, `deck` and `workflow` records: a label of 32 hex digits for a part that has a counterpart in another Workspace of the Organisation. Equal labels mark parts that belong together, so that the pair survives an Organisation's move. The label is not an id: an import gives equal labels one new lineage id of its own, the same across the files of one Organisation import, so nothing in a file can pair with a Workspace that already exists. A file without pairs is written as an older version.

**Version 7** adds the `app_look` record: the Workspace's saved App Looks, at most 20, with the applied one marked. It comes with the Groups and Themes (step 1). A file is written as version 7 only when the Workspace has a saved look, and an older Ziffr refuses it by its format name. An import adds each look to the new Workspace and applies the marked one; a look this Ziffr does not accept refuses the whole file before anything is written.

**Version 8** adds the `kit` record: the priced Starter Kits of the Workspace and what each made, at most 100 (step 5). A file is written as version 8 only when the Workspace has one, and an older Ziffr refuses it by its format name. An import keeps the trial and the lock: after the day it names, nothing the kit made can be changed until an unlock code is entered. An Organisation that had the trial of a kit before keeps the earlier last day.

The `otherNames` field of a `metric` record came later, in both versions. A file holds it only for a Metric that has Other Names; a Ziffr from before it refuses such a file as holding a field it does not know.

The `allowedMin` and `allowedMax` fields of a `metric` record (the Metric's Allowed range, the lowest and highest value it can hold) came later too, in every version. A file holds them only for a Metric that has a range; a Derived Metric has none. An import sets the range after the targets and values are in and holds no value against it: it reports how many restored values lie outside. A Ziffr from before them refuses such a file as holding a field it does not know.

The same goes for `fontSet`, the key of a picked Font Set: on the header's `workspace` (the team default), a `dashboard` and a `deck`. A file holds it only where one is picked. An import leaves out a key it does not list, and takes the rest of the file.

The header's `workspace` may also name its `stage` (`build`, `test` or `live`), the Workspace's Stage, which is a label only. An import applies it where the new Workspace's plan has Promotion and leaves it out otherwise.

The header's `workspace` may also carry `holdSending: true`: the Workspace held what goes out, and an import turns the hold on in the new Workspace. Testers are not carried. Made-up values are left out of the file.

A `dashboard` may carry `metricSet`, the labels of the Metrics of its Metric Set in order, at most 50. It is written for the dashboard's owner and Editors, and names only Metrics that are in the file: Offered Metrics and Metrics the person cannot see stay out without a word. A file with this field is read by a Ziffr that knows Metric Sets.

A writer lists `target` and `projection` records sorted by Metric label and then period, comparing labels by JavaScript code units (in SQL, `COLLATE "C"`), so “m10” comes before “m9”.

Names, descriptions, Tags, Groups, people and Breakdown labels hold whatever a person typed in Ziffr (markup and web addresses are data here, never rendered or followed as such): only control characters, line and paragraph separators, characters that reverse the direction of text and invisible characters (zero-width spaces, soft hyphens, tag characters) are refused. A Metric's description may have 2,000 characters. The text inside the documents of dashboards, decks, Workflows and Themes follows the same rule, so no dashboard is lost for a title typed in Ziffr; a Pack file keeps the Pack's plain-text rules. A writer never truncates silently: text over a limit is an error it reports. A file's text may reach 1 GB and the file 200 MB (a reader may set other limits): Ziffr's writer gzips by default and refuses to write a file over the limits, so what it writes is always read.

## What Ziffr's writer carries

`exportWorkspace` in the core writes the file for a Workspace's Owner, as the Owner reads it: their Metrics, dashboards and decks, as everywhere in Ziffr (a Workspace Role grants no Metric), and the Workspace's Groups, Themes, Workflows and people. The Metrics it does not carry are counted and said. Where the format has less than the app stores, the writer says what stays out and never cuts it short:

- A dashboard or deck is written as a template whose Slots are filled with the Metrics it draws; words that name a Metric become Placeholders, and a note tied to one period or row follows a rule instead or stays out. Free layouts, stories, images, arrows, lines, notes and drawings, a dashboard's introduction and a Theme's logo and background image stay behind.
- A Workflow keeps its Due Date, reminders, escalations, check and publish steps, and how many Approvers there are; who approves, its Tell steps, its own asking days and its lock summary stay behind. A Workflow no Metric uses has no record.
- A Share is of a dashboard, deck or Metric with a person or Group of the file; editing rights become viewing, and Shares with Everyone, or with someone or something not in the file, stay out.
- An Offer is listed only while the Installation has Offers on: the ones this Workspace made for Metrics in the file, and the ones made to it for Metrics the person sees now (by name only, no value). An import makes none.
- A Target Series point is one number: the upper end of the range for a Metric where lower is better, the lower end otherwise. Condensed Values, the archived state of an Archived Metric, period states and Findings stay behind.
- A Contact and a person without an email address are no invitation, so a Metric's Submitters are only the people of the file; an owner or Submitter who is a Guest is a `guest` person, for the importer to decide.
- Text keeps what was typed but control and direction characters, which are removed, and line breaks become spaces. Text longer than a field allows, a value with more than eight decimals or of 10^15 or more, or a period that starts no period of its Metric leaves that item out and is counted; a Breakdown that does not fit leaves only the Breakdown off its value.

Metric keys are the Metric's slug, or `metric-` and a number when the slug is not a key of the format; a formula names Metrics by them. A Derived Metric whose formula or inputs are not in the file is left out with them, and so is a Total unless every Metric it adds up, past ones too, is in the file. Targets, projections and values are written Metric by Metric, in the order of their labels as text.

## Checks on an untrusted file

A reader checks, in this order and while it reads:

- the size of the file and of its unzipped text, against limits it sets (Ziffr's defaults are 200 MB and 1 GB), while reading, so a zip bomb stops at the limit;
- the length of each line, nesting depth, and the number of records (at most 10,000,000 lines, and per kind: 1,000 Groups, 200 Themes, 5,000 people, 10,000 Metrics, 10,000 Totals, 2,000 dashboards, 2,000 decks, 1,000 Workflows, 100,000 Shares, 20,000 Offers, 1,000,000 Value Notes, 1,000,000 Locks, 100,000 Approvals, 1,000,000 decisions, 100,000 Threads, 20,000 Snapshots, 100,000 Alerts, 10,001 Retentions, 5,000 Contacts, 100,000 Stand-ins, 1,000,000 targets, 1,000,000 projections, 8,000,000 values);
- that each line is JSON with no repeated field, and that `__proto__` and its like are data, never a prototype;
- the record against its schema: types, lengths, patterns, finite numbers within range, real dates and moments;
- text by the Pack's plain-text rules: no markup, templates, web addresses or control characters;
- references: each names a record already read; labels, Metric keys, email addresses and Groups of one person are unique; a Slot is filled by as many Metrics as it takes; a Derived Metric's formula names only Metrics of the file; a Total adds up at most 1,000 Metrics of the file (50 in versions 1 to 4) that take values and share its period, unit, number format and Aggregation;
- the documents inside against their own formats, with no Pack item named (a file is not a Pack);
- that the file has its end record and the counts in it are true.

A problem names its line, the field and the reason, as the Pack checker does:

```text
export.jsonl:3: email must be an email address, such as “ada@example.com”.
```

No query is built from a string of the file. Checking creates nothing: a program that writes as it reads (an import) must be ready to throw its work away at the first problem.

## Reading and writing

In a program, `import { checkWorkspaceExport, WorkspaceExportChecker } from "@ziffr/pack/workspace-export"`: `WorkspaceExportChecker.line(text)` checks one line at a time and `finish()` the whole, and `checkWorkspaceExport(text)` does both for a small file. Ziffr's own reader and writer, `readWorkspaceExport` and `writeWorkspaceExport` in the core, add the byte level (gzip, size limits, line splitting) on top and have no database.

## What Ziffr's import does

On an Installation that is not hosted Ziffr, the import reads a file in two passes. The first checks every line with the checks above, writes nothing, and adds what only this Installation knows: the time zone against its database, the number of Metrics against its Workspace Limit, the number of Themes and people against its limits. The second makes a new Workspace marked as importing, with its own Workspace Key, and writes the records in the order of the file through the core's ordinary operations, so every rule of the app applies. A label is replaced through a table of what it became; a label the file never listed stops the import and is never used as an id. At the first problem, or when the job stops, the Workspace is deleted with its key.

What the import makes of each record: Groups and Themes as they are; Metrics owned by whoever imports (the owner and Submitters the file names are applied when those people join); Derived Metrics with their formulas by the new Metrics' slugs and no values; Totals with their lists, closed, whatever `open` says; dashboards from their templates with every Slot filled; decks as an empty deck with its Deck Template and fills, laid out when first opened; Workflows with the importer as every Approver; Shares with Groups at once and with people when they join; values as imports, sealed for their row, with their Breakdown, recording time and the submitter's name (sealed, shown as "(imported)"). People become invitations on hold: they cannot be accepted and send nothing until the new Owner presses **Invite everyone**; the importer's own address is never invited. The sizes the byte reader accepts are `ZIFFR_IMPORT_MAX_FILE_MB` (default 200) and `ZIFFR_IMPORT_MAX_TEXT_MB` (default 1,024).

The import first answers with a dry-run report that writes nothing: counts and sums per kind and per Metric, the Contacts' list with their addresses, and what it leaves out and why; its `confirmation` is a digest of the report, and the import starts only when it is handed back with the same file. It then writes Value Notes (under the importing Owner, the writer's name quoted), Locks, the Owner's own Alerts (always paused) and Contacts (name and address, no Metric to submit, so no Prompt). Approvals, decided Approvals, Threads, Snapshots, Retentions and Stand-ins, and a Workflow's `asking` days, are reported as left out and not written. Afterwards it compares each Metric's values and sum with the report and undoes the import on a difference. A limit of the Plan is never changed by a file.

## Related

- [Organisation Export and the records of a Move](organisation-export.md)
- [Workspace settings in the user guide](../user-guide/25-workspace-settings.md)
