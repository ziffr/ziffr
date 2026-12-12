# Organisation Export and the records of a Move

A **Move** copies a Workspace, an Organisation or a person's own settings from one Installation to another by a file. It is a copy, never a backup. This page is the reference for the new record kinds and the new format of a Move (spec 0111, [Move a customer between Installations](../specs/0111-move-a-customer.md)). The format of one Workspace is in [Workspace Export format](workspace-export.md); this page adds to it and does not repeat it.

Status: the format below is decided and **not built yet**. Each section says which ticket of spec 0111 builds it. Questions the owner answered are recorded in the spec.

## What a Move is, and is not

- The source stays as it was and keeps working. The numbers exist in two places until the source's Owner closes it with a Workspace Deletion Request. Ziffr never turns the source off for the person.
- Nothing sealed crosses. Each Workspace has its own Workspace Key, kept under a key of its Installation, so a file holds every value in the clear and the import seals it again under a new Workspace Key. A file holds no ciphertext, wrapped key or key id.
- Every id in a file is a label. The import replaces it with a new id, so a file cannot name a row of another Workspace or Installation.
- People are invitations with a Role and Groups, never accounts. A person signs in again on the target.
- Billing, a Plan, a subscription, Access Keys, Feed Keys, View Links, Connector links, an Audit Log and any limit a Plan or an Installation Admin set are never in a file.

## The file header and `protection`

Every file of a Move starts with a header that now carries a `protection` field. Today it is `none`: the file is **not encrypted**, so anyone who holds it can read every value, note and Contact address in it. The download page says so in plain words, says to keep the file private and to delete it after the import, and says it is not a backup. The file is built while it downloads and held in a temporary file only until it has been sent. The file is deleted when the download ends or is cut off; if the server stops in the middle, at its next start. The header holds a digest, and the import checks it before it reads any record and refuses a damaged or cut-off file. The digest does not prove who wrote the file or that nobody edited it: anyone can write a new digest or leave it out, and an old file without one still imports.

A later ticket may add a passphrase by filling in `protection` and its settings, without a new file version. A reader that does not know the `protection` of a file refuses it with a clear message. Built by ticket 2.

## New records of version 4 of the Workspace file

Version 4 of `ziffr.workspace-export` adds these kinds to the Workspace file. A reader that does not know a kind refuses the file and names the kinds it does not read; it never reads it in part. Ticket 3 builds the export side of the kinds below (as built, in [Workspace Export format](workspace-export.md)); the import side is ticket 4.

| `kind` | What it holds | Names |
| --- | --- | --- |
| `note` | A Value Note as it stands now (not the history of its changes), with its author as a name. Only the notes the exporting Owner may see. | `metric` |
| `lock` | A locked period of a Metric. Written after the values, so the import is not stopped by its own lock. | `metric` |
| `approval` | An open Approval task (with `heldForRange` for a held value). People named as Approvers become the same people when they join; until then the importing Owner is the Approver. | `metric`, `person` |
| `decision` | A decided Approval, including range-hold decisions. | `metric` |
| `thread` | A Thread: its comments as plain text, with authors as names. | `metric` |
| `snapshot` | A Snapshot, as the fixed numbers it was, never rebuilt from today's values. | `dashboard`, `deck` |
| `alert` | The exporting Owner's own Alerts only, without the history of what was sent. A Retention is its own `retention` record, and a Prompt is the optional `asking` field of a `workflow` record. | `metric`, `person` |
| `contact` | A Contact: name, Workspace email address and the Metrics they submit. The chat link and the phone number are never carried. | `metric` |
| `standin` | A Stand-in as an invitation, switched off until both people have joined. | `person` |

Other changes in version 4:

- A `person` of Role `guest` keeps the Shares they had, as invitations.
- A Correction is carried as the current value and one record for each change, counted in the size limits.
- Allowed ranges and Locks are state, not history: they are applied after the values, and a value held against a range stays held. The import holds no value against a range.
- A Feed or a Personal Webhook is carried as its name and what it submits to or listens for, with no address, secret or key. The import page lists them so they can be made again, and Feed Keys are issued again by the person.
- Which Connectors were on is listed in the import report and never carried.

## The Organisation Export

An **Organisation Export** is a set of files, downloaded as one tar archive: `workspaces/<number>[-<up to four plain words of the name>].jsonl.gz`, one Workspace Export for each Workspace, then `manifest.json` named `ziffr.organisation-export/1` as the **last** entry (it holds each file's size and digest, known only once the file is made, so a download cut off has no manifest and is refused). Checked by `checkOrganisationExportManifest` in `@ziffr/pack`. Download: `POST /settings/export/organisation/download`, for the Organisation of the current Workspace. The manifest as built by ticket 5 holds the Organisation's name, `partial`, and for each Workspace a label, its name (plain text, 80 characters at most, no angle brackets), file, size, digest, counts and what was left out (the kind of thing and a count, with one fixed sentence as the reason; never a name of a Metric, Tag or Dashboard and no text written from data); the Organisation Admins, the rules and the Offers follow with the import (ticket 6). So no file is bigger than one Workspace allows and one large Workspace does not block the rest. Built by tickets 5 and 6.

Ziffr checks the manifest with `checkOrganisationExportManifest` before the first byte and refuses at once, naming nothing of yours, when it would not pass. One Organisation Export runs at a time for each Organisation, and a download is cut off after 30 minutes like a Workspace Export. It is for a signed-in person only, never for an Access Key, Token or View Link.

The manifest holds:

- the Organisation's name and the rules it set (never a Plan, a Workspace Allowance, or the numbers of the Offered Metrics pool);
- its Organisation Admins as invitations;
- the Workspaces, each with its file's name and digest;
- the Offers between the Workspaces of the file, by Workspace and Metric label;
- `partial`, which is true when the person who exported may see less than everything in a Workspace, and the Workspaces it concerns.

An Offer is made again, without a value, only when both of its Workspaces are in the set and complete. An Offered Metric is read live from its source and is never copied. An Offer with one end missing is listed in the import report as one that cannot be made.

### Who may export

Only an Organisation Admin who is also an Owner of every Workspace in the Organisation. An Organisation Admin sees no Metric, so on their own they must not read all values into a file, and an Owner sees only what they may see. Where nobody is both, the export is refused and names the Workspaces without such an Owner so that one can be given. Each file carries only what the exporting person may see. The sign-in must be from the last 10 minutes.

## What the import does

The import is a job with a progress page, in four stages, and the first two write nothing: read and check the file; a dry run with a report; make; verify and open. The person must confirm the report before anything is made, and there is no way to go on past a limit. An import never merges into an existing Workspace or Organisation. If a name is taken, the report offers another name that the person edits.

A new Workspace stays hidden from its Owner until it is complete. If the import fails after the first writes, it deletes what it made, with the key, and says where it stopped. A stop that is not a fault of the file, such as a restart of the server, resumes from the last finished batch when the same file is given again (same digest). No Prompt, reminder, Delivery, Alert, Workflow escalation or Webhook is sent or scheduled by the import, and the people stay open invitations until **Invite everyone** is pressed.

Into hosted Ziffr, an import by an operator of Ziffr Cloud for a paid Workspace or Organisation, with a Plan check and an Audit Log entry on both sides: decided (spec 0111 question 3, ticket 8). The operator may import and may never export a customer's content.

## The Person Move

The **Person Move** is a small file for one person: their Delivery Preferences, Alerts, the names of their Personal Webhooks, their Pack Drafts, and which Workspaces and Roles they hold in a Move. Only that person downloads it and reads it back, after signing in on the target. It holds no sign-in method, secret or address. The name is decided (spec 0111 question 1). Built by ticket 9.

## Limits

- A Workspace file is at most 200 MB compressed and 1 GB of text, as for the Workspace Export.
- Every limit is checked before a record is read. A field named like a key, secret, token or sealed data is refused in words, and the import never follows a web address in a file.
- A problem names its line, the field and the reason, as the Workspace Export checker does.

## Reading it back (Organisation import)

`previewOrganisationImport` and `importOrganisation` in `packages/core/src/organisation-import.ts` read an archive made by the export. The dry run checks the tar strictly (names, sizes, a digest per file against the manifest), runs the Workspace import's own dry run on every file and writes nothing; the confirm step needs the digest of that report. It makes the Organisation where the Installation can have more than one (the importer becomes its only Admin and the Owner of every Workspace), imports each file through the Workspace import, then makes the Offers again, and only then opens the Workspaces. If anything fails, every Workspace and the Organisation made by the import are removed.

The manifest carries no Offers, no other Organisation Admins and no Organisation rules, so only the importer is made Admin, and Offers are rebuilt from the `offer` records of the Workspace files (made and live, matched by Metric name and the other Workspace's name, both in the archive); each target Workspace then accepts Offers. Offers that cannot be matched are listed in the report.
