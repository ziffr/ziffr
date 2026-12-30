# 0111 Move a customer between Installations

> **2026-12-29:** the owner removed every "signed in recently" requirement, together with the second factor. The current session is enough; where this spec asks for a recent sign-in or a code, read that. Role checks, typed names, rate limits and audit lines stay.

**Status:** accepted 2026-12-12 (the owner answered every question that blocked building; see [Questions and answers](#questions-and-answers)). **Tracking issue:** #2622 (Move a customer: export and import at three layers). Nothing is built. No security review yet; the tickets marked Opus below are the review list.

Owner yes, 2026-12-11: the purpose is **moving a customer from one Installation to another**. It is not a backup.

## Problem

A customer of Ziffr may have to change Installation: from a self-hosted one to ziffr.net, from ziffr.net back to a self-hosted one, or from one hosted Installation to another (a region, a merger, a company that was set up on a trial instance). Today we can move exactly one thing, one way:

- A **Workspace Export** (spec 0040, `docs/reference/workspace-export.md`) holds one Workspace as its Owner may see it. It is imported as a new Workspace, and only on an Installation that is **not** hosted Ziffr.
- Everything above and around one Workspace stays behind: the Organisation, its other Workspaces, the Offers between them, the Offered Metrics pool, and the people with their Roles.
- Much inside the Workspace stays behind too: Value Notes, Threads, Approvals, Snapshots, Alerts, Prompts and more (list below).
- "Into hosted Ziffr" does not exist at all. Spec 0040 left it out on purpose, because a new Workspace there is a trial.

So a customer with one Workspace can leave hosted Ziffr and cannot come back, and a customer with an Organisation of three Workspaces cannot move at all without losing the Offers between them.

## What we decide in this spec

Three layers, each a file that can be moved on its own, from smallest to largest. Each larger one is made of the smaller one repeated, never of a second format.

| Layer | What it moves | Who may export | Who may import |
| --- | --- | --- | --- |
| **1. Workspace** (exists, grows) | One Workspace with its content and people. | An Owner of the Workspace. | Anyone who may make a Workspace there; on hosted Ziffr only as in "Direction" below. |
| **2. Person** (new, small; the issue's "Account") | What one person has that belongs to no Workspace: their Delivery Preferences, Alerts, Personal Webhooks' names, Pack Drafts, and which Workspaces and Roles they hold in a move. | The person, for themselves. | The same person, after signing in on the target. |
| **3. Organisation** (new) | The Organisation: its name, Organisation Admins, all its Workspaces as layer 1 files, and the Offers between them. | An Organisation Admin who is also an Owner of every Workspace in it (see "Who"). | An Installation Admin of the target, or a person who may make an Organisation there. |

**Name check against `GLOSSARY.md`.** The glossary says the word "account" means a person's sign-in and details and never a Workspace, and lists "account" and "customer" as words to avoid for Workspace and Organisation. So this spec says **Person Move** for layer 2 and keeps "customer" only in the title and in this paragraph. The owner confirmed on 2026-12-12 that layer 2 is what the issue meant by "Account" (Q1). New glossary terms, added with the first ticket: **Organisation Export** and **Move** (the act, across Installations; not a Workspace moving between Organisations, which is never allowed).

## Why not just "backup and restore"

A restore puts the same database back under the same keys, at the same address. A move changes everything underneath:

- ADR 0012: each Workspace has its own Workspace Key, stored wrapped by a key derived from the Installation's `ZIFFR_SECRETS_KEY`. A target Installation has another one. So **nothing sealed can cross as it is**. The file carries values in the clear, and the import seals them again under a new Workspace Key, as spec 0040 already says. No ciphertext, wrapped key or key id is in a file.
- Ids change. Every id in a file is a label, replaced by a new one on import (rule 4 of AGENTS: data from files is untrusted).
- Logins live outside the file. A person signs in again on the target.
- Billing and Plan belong to the Installation that sells them (hosted Ziffr and Ziffr Cloud), never to the file.

## Carry, rebuild or leave out

The issue asks for a decision for each item. Proposed answers (owner to confirm; the starred ones are the real choices).

| Item | Layer | Decision | Why |
| --- | --- | --- | --- |
| Metrics, values, Targets, Projections, Breakdowns, Totals, dashboards, decks, Workflows, Themes, Groups, Shares | 1 | **Carry** (exists) | Version 1 to 3 of the format. |
| Allowed range of a Metric (spec 0107) | 1 | **Carry** (exists) | Set after the values, nothing held against it; the import reports how many restored values lie outside. |
| Value Notes and their history* | 1 | **Carry**, new record `note` | A note is part of what a number means (Glossary: Value Note). Seen by whoever sees the value, so the export carries only the notes the exporting Owner may see. Authors as names. |
| Superseded and replaced values, Corrections* | 1 | **Carry the current value; carry the history of a Correction as one record per change** | The audit of how a number became what it is should survive a move. Large for old Workspaces; counted in the size limits. |
| Locks (locked periods) | 1 | **Carry**, new record `lock`; unlocking stays with the owner | A locked period must still be locked after the move, or the move reopens closed books. A `lock` is written after its values, so the import is not blocked by its own lock. |
| Approvals: open tasks and decisions* | 1 | **Carry**, new records `approval` and `decision`, including range-hold decisions and markers (#2611, range-hold decisions) | A value held for Approval must still be held. People named as Approvers become the same people when they join; until then the importing Owner is Approver (as Workflows are today). |
| Threads (comments) | 1 | **Carry**, new record `thread` | Discussion is part of the record. Authors as names, text under the plain-text rules. |
| Snapshots | 1 | **Carry**, new record `snapshot`, as the fixed numbers they were | A Snapshot is a dashboard's fixed week and must not be rebuilt from today's values. |
| Alerts, Prompts and their history, Retentions, Delivery Preferences | 1 and 2 | **Carry the rule, rebuild the history**: Alerts and Retentions as settings; Prompts as the Workflow's schedule; sent history left out and said | History of mail sent is not a figure. A Prompt that is carried must not send on the target before the Owner says so (see "Order and checks"). |
| Personal Webhooks, Feeds and Connector settings | 1 | **Leave out the secret, carry the shape**: a Feed's name and the Metrics it submits to; a Webhook's name and events; no address, no secret, no key | Rule: no secret in a file. The import page lists the names so they can be made again. |
| Contacts* | 1 | **Carry name, Workspace Role "Contact" and the Metrics they submit; the address is carried, the sealed Telegram/Slack link is not** | Without the address a Contact cannot be asked again. An address is personal data: the Contact list is shown on the dry run so the importing Owner sees it before anything is made (Q4, owner answered yes 2026-12-12). |
| Workspace settings beyond the listed kinds (Ask for a note, Submission Rule, Sending Limit, Plan-related limits) | 1 | **Carry the ones an Owner chose; never a limit a Plan or an Installation Admin set** | A limit belongs to the target's Plan. |
| Audit Log | 1 | **Leave out**; each side writes its own entry (see "Who") | The Audit Log is evidence on the Installation that wrote it. |
| Access Keys, Feed Keys, Showcase Keys | 1 | **Never carried; Feed Keys are re-issued** after the import, one button per Feed, and the old key stops on the source when the source is deleted | A key is a secret. |
| Guests and Stand-ins* | 1 | **Guests as invitations with the Shares they had; Stand-ins as invitations, switched off until both people have joined** | A Stand-in must not act before the person it stands in for exists on the target. |
| People and logins | 1, 3 | **Invitations with Role and Groups, never accounts** (as today). On layer 3 the roster of Organisation Admins is also invitations. | Sign-in methods (a password, a passkey, an SSO link) belong to the Installation and its identity provider. |
| Connector links (Slack, Telegram, WhatsApp, Teams) | 1 | **Never carried**; the import page lists which Connectors were on | They are tokens issued to the source Installation. |
| Offers made and received between Workspaces of the same Organisation* | 3 | **Carry as Offers by Workspace and Metric label**, made again live only when both Workspaces are in the same file and complete | On layer 1 an Offer stays a name only (version 3 today). On layer 3 both ends are in the file, so the Offer can be rebuilt without a value, and an Offered Metric is still read live, never copied. |
| Organisation's Offered Metrics pool, Workspace Allowance, name | 3 | **Carry the name and the rules the Organisation set; never the pool's numbers or a Plan** | The pool counts Metrics of the target's Plan. |
| Billing, Plan, Billing Owner, Stripe data | all | **Never** | Billing stays with the Installation that sells it. |
| Showcase links (View Links, Showcase Visits) | all | **Never**; View Links are re-made on the target | A View Link is a secret in an address. |
| Showcases (made-up Organisations) | none | **Not movable**; a Showcase is built from its Showcase File on any Installation | They hold no real data. |

### As built (#3087)

Where the build differs from the table above, this is what happens today. Each is open until it is built or the owner drops it.

- **Written to the file, left out by the import** (the report names them): Offers in a single Workspace file, `thread`, `retention`, `standin`. `approval`, `decision` and `snapshot` are imported (#3181): a held value waits again with a task for the importing Owner, a value sent back or rejected stays left out of every number (format version 10), a decision is a closed task of theirs that names the decider in words, and a Snapshot keeps the file's figures.
- **Contacts** carry name and address only, not the Metrics they submit. **Feeds and Webhooks** have no record kind, not even their names. **Alerts** are only the exporter's own, paused. The days a Workflow asks on are not carried.
- **Organisation Admins:** the manifest has no roster; the person the Organisation is imported for is its only Organisation Admin.
- **No page** reads an Organisation archive, for the customer or an operator; both are core operations.
- **Archived Metrics** travel and arrive as ordinary active Metrics: the file has no word for "archived".
- **Outside effects:** a Workspace still marked importing (also one of an Organisation not yet complete, or a failed one awaiting resume) is skipped by the scheduled run.

## Direction

Today import is refused on hosted Ziffr. This spec lifts that in two steps, not at once.

1. **Hosted to anywhere, and self-hosted to self-hosted:** a layer 1 or layer 3 file imports on any Installation that is not hosted Ziffr (works for layer 1 today; layer 3 is new).
2. **Into hosted Ziffr:** only for a **Workspace or Organisation that is paid**, imported by an operator of Ziffr Cloud on behalf of a customer, never by the customer as a self-service button. Trials stay for trying. The reason: a self-service import into a trial would let one person load millions of values into a free Workspace. An operator checks the Plan and the Workspace Limit first, sets the Plan, then runs the import. If the owner wants a self-service version later ("import after subscribing"), that is one more ticket after this spec.

## Order and checks on import

The import is a **job with a progress page**, as spec 0040 has it, and has four stages. The first two write nothing.

1. **Read and check the file** (no database). Format and version (`ziffr.workspace-export/N`, `ziffr.organisation-export/1`); size and line limits before unzipping; every record against its schema; every reference resolves to an earlier record. A newer file is refused with the names of the record kinds this Installation does not read, never partly read.
2. **Dry run, with a report.** Ask the target what only it knows and report, without writing: name clashes (a Workspace or Organisation of that name exists, a Metric Name that is already used where names must be unique, a Group or Theme with the same name), the time zone, the number of Metrics against the Workspace Limit and the Workspace Allowance (refused up front, never over by grace), the number of people against the People Allowance and Guests against the Guest Allowance, Allowed ranges and how many values lie outside, Locks and open Approvals carried, Offers rebuilt and Offers that cannot be (one end missing), the Connectors that were on, the Feeds and Webhooks to re-make, and the Contacts' addresses. The report is a page and a file the person can keep. **The person must confirm the report** before stage 3; there is no "run it anyway" for a limit.
3. **Make** a new Organisation (layer 3) and its Workspaces, each marked importing and invisible to its Owner until complete, each with its own new Workspace Key. Write in the order of the file through the core's ordinary operations, so every rule of the app applies and every sensitive column is sealed under the new key (rule 2 of AGENTS). Outside effects are **off until the end**: no Prompt, reminder, Delivery, Alert, Workflow escalation or Webhook is sent or scheduled while the import runs. Locks and Allowed ranges are applied after the values.
4. **Verify and open.** Compare counts by record kind with the file's `end` record, and for each Metric the count of values, their sum and their latest period. Mismatch: the import fails, deletes what it made (key destroyed) and says which Metric. Match: the Workspaces become visible, the importing Owner is Owner, the report is stored in the Workspace as an Audit Log entry and as a page, and the people are open invitations that send nothing until **Invite everyone** is pressed.

**Name clashes:** an import never merges into an existing Workspace or Organisation. If the name is taken the dry run proposes a new one the person edits; nothing is renamed silently. (Merging is out of scope, as in spec 0040.)

**Allowed ranges, Locks and Approvals are state, not history:** they are carried so the target behaves as the source did on the day of export. A value that was outside its range and held stays held; one that was accepted before the range was set stays accepted. The import holds no value against a range (spec 0107).

## What happens to the source

**Nothing.** A move is a copy. The source stays untouched and live until its Owner deletes it with the ordinary Workspace Deletion Request. The export page says so in plain words and says what that means for a customer: the numbers now exist in two places and **both** keep collecting values until one is closed, which the customer's people must be told to do. Ziffr does not turn the source off for them, because a failed import then loses a customer. After the target is verified, the Owner closes the source with the usual request and its seven days (Settings, Workspace; the export page has no **Close this Workspace** button of its own yet). On a hosted source, a Plan and subscription are ended by the customer or an operator, never by the file.

## Who may do it, and the file as a secret

- **Layer 1:** an Owner of the Workspace, signed in within the last 10 minutes (as today). An Admin or Member cannot.
- **Layer 2:** the person, for themselves; their own sign-in within 10 minutes; nothing about anyone else.
- **Layer 3:** an **Organisation Admin** and an Owner of every Workspace in it. Rationale: an Organisation Admin sees no Metric (Glossary), so by itself it must not read all values into a file, and an Owner of a Workspace sees only what they may see. Where nobody holds both, the export is refused and names the Workspaces without such an Owner so they can be given one first. Only what the exporting person may see goes in, per Workspace: a layer 3 file may therefore be **partial** and says so in its header and in the report.
- **Operator-level move across Installations:** an Installation Admin of Ziffr Cloud (an operator) may import for a customer, never export a customer's content (an Installation Admin sees no content, Glossary). It needs its own permission, **both sides write an Audit Log entry** (who, when, which Organisation, counts, size, the digest of the file; never content), and the customer is emailed on both sides.

**The file is sensitive.** It holds every value, every note and every Contact address in the clear. Rules:

- **Not encrypted by default** (owner answered 2026-12-12, question 2: no). The file is readable by anyone who holds it, so the page says so in plain words and says to keep it private and delete it after the import. Spec 0040 stays as it is: it says a passphrase is out of scope, and this spec does not reverse that.
- **Room for an optional passphrase later, without a new file version.** The file header carries a `protection` field that says `none` today. A later ticket may add a passphrase (a standard, audited construction with a memory-hard key derivation; chosen and reviewed then) by filling in this field and its parameters. Old readers refuse a file whose `protection` they do not know, with a clear message. This is our design choice, not an owner decision.
- **Never stored by Ziffr:** built while it downloads. The download has a digest the person can compare after import.
- The page says what the file is, says to delete it after the import, and says it is not a backup.
- Import **checks the digest before it reads any record** and refuses a file that was changed.
- **Untrusted input** (AGENTS rule 4): every limit below is checked before reading; no query is built from a string; a field named like a key, secret, token or sealed data is refused in words; the import never follows a web address in a file.

## Size limits, failure and resume

- Per file: 200 MB compressed and 1 GB of text for layer 1 (as spec 0040). Layer 3 is a **set of files**, one per Workspace plus a small manifest, so no file is bigger than the Workspace limit and one big Workspace does not block the rest.
- A Workspace with millions of values is read as a stream, written in batches of a fixed size, and **checkpointed**. The checkpoint is the last completed batch (`kind`, Metric label, period). It is kept on the importing Workspace itself.
- **Failure:** any failure in stage 3 or 4 deletes everything the import made (Workspace marked importing, its key destroyed), so nothing half-made is left, and says where it stopped.
- **Resume:** a stop that is not a fault in the file (the server restarted, the job timed out) **resumes from the checkpoint** when the same file (same digest) is given again, so a 10-million-value import is not restarted from zero. A resumed import re-checks the count of the last batch. A failure caused by the file or a limit is not resumed: it is deleted.
- Outside effects stay off until stage 4 also after a resume.

## Security and review

New code that decides who can see or change things and handles outside input. Review with Opus: ticket 2 (file header and optional passphrase slot), ticket 5 (Organisation export, who may), ticket 8 (operator import and Audit Log both sides), and ticket 7 (import of outside effects staying off). Sonnet pass on the rest; none for layout and text.

Threat model entries to add: a stolen export file (mitigation: never stored, digest, the page's plain warning; the file is not encrypted by default, an optional passphrase can be added later); a forged Organisation file that names a Workspace of another Installation (every id is a label); an import used to load a free Workspace (mitigation: no self-service import into hosted); a resumed import with a different file (mitigation: digest); an operator reading content (an operator may import and never export content).

## Test plan

- **Round trip equality of figures:** export a seeded Workspace and an Organisation of three Workspaces with Offers between them, import into a second stack, and compare **every** Metric's values, Targets, Projections, Totals, notes, Locks, Allowed ranges, held Approvals and dashboards value for value; ids and Workspace Keys differ, and the old key never opens the new data. The test fails on a single changed digit.
- **Extreme Workspaces:** 2,000 Metrics; 5 million values; a Metric with the maximum number of Breakdown rows; names of the maximum length with every plain-text rule at its edge; an Organisation with the Workspace Allowance reached; one Workspace without an Owner who sees everything (partial export).
- **Refusals:** a damaged or cut-off file (digest), a file whose `protection` is not understood, a newer format, a file too big, an unknown reference, a label that names a row of another Workspace, a field called `token`, an import over the Workspace Limit (nothing made), a name clash, a Member's try to export.
- **Failure and resume:** kill the job in the middle of a batch; resume from the checkpoint with the same file and get the same result as an uninterrupted one; a changed file does not resume; a fault leaves no Workspace behind.
- **Outside effects off:** no mail, Prompt, Alert, Webhook or Delivery leaves the target during or just after an import until the Owner opens it (the Outbox shows none).
- **Visibility:** no Metric, note or Contact the exporting person may not see is in the file; a file of an Admin is not larger than what the Admin sees.
- **Both Audit Logs:** an operator import writes an entry on each side, with no content.

Tests against the database (`*.db.test.ts`) for every new core operation, per AGENTS rule 2.

## Out of scope

Merging into an existing Workspace or Organisation; moving a Workspace between Organisations (never allowed, Glossary); self-service import into hosted Ziffr; a live sync between two Installations; moving Billing, a Plan or a subscription; an export that is a backup or a restore; Showcases.

## Questions and answers

Question numbers are those of the decision sheet. Answered by the owner on 2026-12-12 unless marked open.

| Q | Question | Answer |
| --- | --- | --- |
| 1 | Is "Account" in the issue the person's own things (Person Move)? | **Yes (decided 2026-12-12).** Layer 2, the Person Move, is what the ticket called "Account"; the operator move is ticket 8. |
| 2 | Encrypt the file with a passphrase by default? | **No.** Owner answered. The export file is not passphrase-encrypted by default and spec 0040 stays. The header leaves room for an optional passphrase later without a new file version (our design choice). |
| 3 | Import into hosted Ziffr only by an operator for a paying customer? | **Yes (decided 2026-12-12).** Import into hosted Ziffr only by an operator, for a paid customer: a self-service import into a trial would let one person load millions of values for free. |
| 4 | Carry Contacts' email addresses (chat links are not carried)? | **Yes.** Owner answered. The dry run shows the list before anything is made. |
| 5 | Carry Value Notes, Threads and Snapshots, all three? | **Yes.** Owner answered. |
| 6 | Who exports an Organisation? | **Only an Organisation Admin who is also Owner of every Workspace in it.** Owner answered. |
| 7 | Keep the source live and offer "Close this Workspace", no read-only freeze? | **Yes (decided 2026-12-12).** The source Workspace stays live during a Move, with no read-only freeze; the export page says so and offers "Close this Workspace". |
| 8 | Guests and Stand-ins? | **Yes.** Guests as invitations with their Shares; Stand-ins as invitations switched off until both people have joined. Owner answered. |
| 9 | A new Organisation file format and version 4 of the Workspace file? | **Yes.** Owner answered. |

No blocking question is left.

## Tickets

Estimates are for Claude Code agent time, from measured throughput on similar pull requests, calendar time with one agent building and CI running. They are not developer days.

| # | Ticket | After | Agent time |
| --- | --- | --- | --- |
| 1 | Glossary and docs: Organisation Export, Move, Person Move; reference page for the new records | none | 1 hour |
| 2 | **File header and optional passphrase slot:** the header with the `protection` field (`none` today), digest, check before reading; no encryption is built (Opus review) | 1 | 2 hours |
| 3 | Workspace Export version 4: records `note`, `lock`, `approval`, `decision`, `thread`, `snapshot`, Alerts, Retentions, Prompt rules, Contacts, Stand-ins, Guests; export side | 1 | 6 hours |
| 4 | Workspace import of version 4: dry-run report with clashes and limits, stage 3 and 4 checks, outside effects off | 3 | 6 hours |
| 5 | **Organisation Export** (a manifest and one file per Workspace, partial where the person sees less); who may (Opus review) | 3 | 4 hours |
| 6 | Organisation import: Organisation, Workspaces and Offers made again, Allowance checks | 4, 5 | 5 hours |
| 7 | Resumable import: checkpoint, resume with the same digest, big-Workspace test (5 million values) | 4 | 4 hours |
| 8 | Operator import into hosted Ziffr with a Plan check, Audit Log on both sides and both emails (Opus review). **Built (#2818):** core only in `operator-import.ts` and `operator-plan.ts`, no screen. Core has no operator Plan setter for a customer who has no Workspace yet, so the operation only checks and answers "set the Plan first" (Ziffr Cloud sets the Plan). Runbook: sign in as an Installation Admin with a fresh code, call `previewOperatorImport` (or `previewOperatorOrganisationImport`) with the customer's account id and the file, read the counts, then `operatorImportWorkspace` (or `operatorImportOrganisation`) with the report's confirmation. A run that stops half way can only be resumed by the customer, who does not have the file, so the sweep undoes it: import again. | 6 | 4 hours |
| 9 | Person Move (small): export and import of a person's own settings | 4 | 2 hours |
| 10 | The round trip and extreme tests, threat model entries, the user guide chapter and the self-hosting guide | 6, 7, 8 | 4 hours |

About 40 agent hours of building in total, in about 5 to 6 calendar days with two builders at a time and the review waits. Tickets 4 and 5 can be built at the same time; 7 can follow 4 alone.

## Documentation to change with it

`GLOSSARY.md` (new terms and a changed **Workspace Export**), `docs/reference/workspace-export.md` and its schema, a new reference page for the Organisation Export, `docs/security/threat-model.md`, the self-hosting guide (moving to and from hosted), and the user guide chapter on settings and export.
