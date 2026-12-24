# Organisation Export and the records of a Move

A **Move** copies a Workspace, an Organisation or a person's own settings from one Installation to another by a file. Read this page to download an Organisation Export or move your own settings, or to see what such files hold.

A Move is a copy, never a backup. The format of one Workspace is in [Workspace Export format](workspace-export.md); this page adds to it. The design is spec 0111, [Move a customer between Installations](../specs/0111-move-a-customer.md).

## What you can do today

| What | Where | Who |
| --- | --- | --- |
| Export one Workspace and import it | [Workspace Export format](workspace-export.md) | The Workspace's Owner downloads it |
| Export an Organisation | [Settings, Workspace Export](https://app.ziffr.net/settings/export) | An Organisation Admin who is also an Owner of every Workspace |
| Move your own settings | [Your profile](https://app.ziffr.net/settings/profile), **Move your settings** | You, for yourself |
| Import an Organisation archive | No page. It is an operation of the core. | See [Reading it back](#reading-it-back-organisation-import) |

## Download an Organisation Export

1. Open [Settings, Workspace Export](https://app.ziffr.net/settings/export). Only an Organisation Admin who is an Owner sees the **Organisation Export** section, below the Workspace Export. It shows the Organisation and how many Workspaces it has.
2. If it names Workspaces you do not own, ask an Owner of each to make you an Owner.
3. Choose **Download the Organisation Export**. Each file holds only what you may see in that Workspace, so it can be partial, and the list in the archive says so. If you signed in more than 10 minutes ago, choose **Sign in again to download** first.

You get one tar archive: one Workspace Export for each Workspace, then `manifest.json`. It is not encrypted. Keep it as private as the Workspaces and delete it after use.

## Move your own settings

1. On the old Installation, open [Your profile](https://app.ziffr.net/settings/profile). Under **Move your settings**, choose **Download my settings**. It asks for a sign-in from the last 10 minutes (**Sign in again to move your settings**).
2. Sign in on the new Installation and open **Your profile** there.
3. Under **Read a file back here**, pick the file and choose **Check the file**. You see what would be read for each Workspace of the same name. Nothing has changed yet.
4. Choose **Read it into my account**.

The file holds your delivery choices, your Alerts, the names of your Personal Webhooks and Starter Kit Drafts, and your Role in each Workspace. It holds no sign-in method, secret, address or value. Alerts arrive paused and nothing is sent. Connect Slack, Telegram, Teams or WhatsApp first, then choose them again. Make your Personal Webhooks and Starter Kit Drafts again by hand. The file may be at most 1 MB, and you can start three Person Moves an hour.

## What a Move is, and is not

- The source stays as it was and keeps working. The numbers exist in two places until the source's Owner closes it with a Workspace Deletion Request. Ziffr never turns the source off for you.
- Nothing sealed crosses. A file holds every value in the clear, and the import seals it again under a new Workspace Key. A file holds no ciphertext, wrapped key or key id.
- Every id in a file is a label. The import replaces it with a new id, so a file cannot name a row of another Workspace or Installation.
- People are invitations with a Role and Groups, never accounts. They sign in again on the target.
- Billing, a Plan, a subscription, Access Keys, Feed Keys, View Links, Connector links, an Audit Log and limits set by a Plan or an Installation Admin are never in a file.

## The file header and `protection`

Every file of a Move starts with a header that carries a `protection` field. Today it is `none`: the file is **not encrypted**, so anyone who holds it can read every value, note and Contact address in it. The header holds a digest, and the import checks it before it reads any record and refuses a damaged or cut-off file. The digest does not prove who wrote the file or that nobody edited it: anyone can write a new digest or leave it out, and an old file without one still imports. A reader that does not know the `protection` of a file refuses it with a clear message, so a passphrase can be added later without a new file version.

The file is built while it downloads and held in a temporary file on the server only until it has been sent. It is deleted when the download ends or is cut off, or at the next start of the server.

## Records of version 4 of the Workspace file

Version 4 of `ziffr.workspace-export` adds these kinds. A reader that does not know a kind refuses the file and names it; it never reads a file in part. The export writes all of them. The import brings in `note`, `lock`, `alert` and `contact`; it names the others in its report and leaves them out.

| `kind` | What it holds | Names |
| --- | --- | --- |
| `note` | A Value Note as it stands now (not its history), with its author as a name. Only notes the exporting person may see. | `metric` |
| `lock` | A locked period of a Metric. Written after the values. | `metric` |
| `approval` | An open Approval, with `heldForRange` for a held value. | `metric`, `assignee`, `asker` |
| `decision` | A decided Approval, including decisions on range holds. | `metric` |
| `thread` | A Thread: its comments as plain text, with authors as names. | `metric` |
| `snapshot` | A Snapshot, as the fixed numbers it was, never rebuilt from today's values. | `dashboard`, `metric` |
| `alert` | The exporting person's own Alerts only, without the history of what was sent. They arrive paused. | `metric`, `person` |
| `retention` | A confirmed Retention of a Metric or of the Workspace. | `metric` (optional) |
| `contact` | A Contact: name, email address and the Metrics they submit. The chat link and phone number are never carried. The import keeps name and address only. | `submits` |
| `standin` | A Stand-in, as two people of the file. | `metric`, `submitter`, `standIn` |

A `workflow` record may also carry `asking` (its own asking days and hour); the import reports it as left out. A `person` of Role `guest` keeps their Shares.

Feeds and Webhooks have no record kind, so make them again after an import, with new keys. Archived Metrics travel and arrive as active Metrics. A value held against an Allowed range arrives without its hold.

## The Organisation Export

An **Organisation Export** is a tar archive with `workspaces/<number>[-<up to eight plain words of the name>].jsonl.gz`, one for each Workspace, and `manifest.json`, named `ziffr.organisation-export/1`, as the last entry. A download that was cut off has no manifest and is refused. `checkOrganisationExportManifest` in `@ziffr/pack` checks the manifest.

The manifest holds the Organisation's name, `partial`, and for each Workspace a label, its name (at most 80 characters, no angle brackets), its file, size, digest, counts and what was left out (the kind of thing and a count with a fixed reason, never the name of a Metric, Tag or dashboard). It holds no Admins, rules or Offers.

`partial` is true when the person who exported may see less than everything in a Workspace.

One Organisation Export runs at a time for each Organisation, and a download is cut off after 30 minutes. It is for a signed-in person only, never an Access Key, Token or View Link. Only an Organisation Admin who is also an Owner of every Workspace may make it, after a sign-in from the last 10 minutes: an Organisation Admin sees no Metric, and an Owner sees only what they may see. Where nobody is both, the export names the Workspaces that have no such Owner.

The route is `POST /settings/export/organisation/download`, for the Organisation of the current Workspace.

## What the import does

A Workspace import has four stages, and the first two write nothing: read and check the file, a dry run with a report, make, then verify and open. You confirm the report before anything is made, and there is no way to go past a limit. An import never merges into an existing Workspace or Organisation.

A new Workspace stays hidden until it is complete. If the import fails after its first writes, it deletes what it made, with the key, and says where it stopped. If a restart of the server stops it, start the import again with the same file. The import sends and schedules nothing: no Prompt, reminder, Delivery, Alert, Workflow escalation or Webhook. People stay open invitations until **Invite everyone** is pressed.

Import is for Installations that are not hosted Ziffr. An import into hosted Ziffr is run by an operator for a paid Workspace or Organisation, with a Plan check, an Audit Log entry and an email on both sides. An operator may import a customer's content and never export it.

## Reading it back (Organisation import)

`previewOrganisationImport` and `importOrganisation` in `packages/core/src/organisation-import.ts` read an archive made by the export. No page does this yet.

1. The dry run checks the tar strictly (names, sizes, a digest for each file against the manifest), runs the Workspace import's dry run on every file and writes nothing.
2. The confirm step needs the digest of that report.
3. It makes the Organisation where the Installation can have more than one (the importer becomes its only Admin and the Owner of every Workspace), imports each file through the Workspace import, makes the Offers again and only then opens the Workspaces.

If anything fails, every Workspace and the Organisation made by the import are removed. Offers are rebuilt from the `offer` records of the Workspace files: made and live ones, matched by Metric name and the other Workspace's name, both in the archive. Each target Workspace then accepts Offers. An Offered Metric is read live from its source and is never copied. Offers that cannot be matched are listed in the report.

## Limits

- A Workspace file is at most 200 MB compressed and 1 GB of text. A manifest lists at most 200 Workspaces.
- Every limit is checked before a record is read. A field named like a key, secret, token or sealed data is refused in words, and the import never follows a web address in a file.
- A problem names its line, the field and the reason.

## Related

- [Workspace Export format](workspace-export.md)
- [Spec 0111, Move a customer between Installations](../specs/0111-move-a-customer.md)
