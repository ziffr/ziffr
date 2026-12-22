# 0132 Scheduled Exports: a selection of Metrics, written as files and sent to a BI system

**Status:** in progress. **Ticket:** tracking issue #3514.

## Problem Statement

Teams want to analyse their numbers further in a BI system or warehouse. Today they download CSV files by hand, or write a program that reads the API one Metric at a time. The receiving side should need no code, and hiccups, outages and "is it ready yet?" must not be its problem.

## Solution

A **Scheduled Export**: an Owner or Admin picks Metrics, a schedule, a format and a destination. At each **Export Run** Ziffr writes the complete files, stores them, pushes them to the team's storage and writes a small "done" file last. The same files can be fetched through the API, and a Webhook can be told.

## User Stories

1. As an Owner, I want chosen Metrics to arrive in our storage every night, so that our BI system loads them without anyone doing anything.
2. As a data engineer, I want a file to be complete whenever I can see its "done" file, so that I never load half a file.
3. As a data engineer, I want Ziffr to retry when our storage is unreachable and to say so when it gives up.
4. As a data engineer with a program, I want to list the runs and fetch the ones I have not loaded.
5. As an Owner, I want to see each run's time, size, rows and result.
6. As a self-hoster, I want the same feature, with retention and size limits I set.
7. As an Owner, I want to be certain no other Workspace can ever get our files.

## Implementation Decisions

### Words

Two new terms (GLOSSARY): **Scheduled Export** and **Export Run**. Not a Feed (values coming in), a Delivery (a message to a person), a Values Download (by hand) or a Workspace Export (to another Ziffr).

### The definition

- It belongs to the Workspace, like a Webhook, and keeps working when its creator leaves. Only Owners and Admins create, change or delete one. Never through an Access Key, never in the demo.
- Metrics: chosen one by one or by Tag (a Tag is resolved at each run).
- Schedule: the choices a Feed schedule has, in a time zone, plus **Run now**.
- One destination. An optional Webhook.
- Changes are written in the Audit Log.

### What a run holds

- **Visibility is the Workspace's:** what every Member may see. An Offered Metric only where the Offer's Beyond members switch is on. An Archived Metric or one that may no longer be seen is left out and named in the manifest.
- Only recorded values; none that is awaiting approval. A full copy each time, so corrections and deletions come through.
- `values`: Metric slug, period start, period end, value, Breakdown, unit, last change time. `metrics`: slug, name, description, unit, period, decimals.
- CSV (UTF-8, comma, decimal point, ISO dates, whatever the Workspace's Number Style) or JSON. Cells that a spreadsheet would read as a formula are escaped as the Values Download does. The columns carry a format version.
- `manifest.json`: format version, export id, run number, run time, row counts, size and SHA-256 per file, Metrics left out. It is the "done" file and is written last.

### Push

- S3-compatible storage (AWS, Cloudflare R2, MinIO) and SFTP. Each run goes into its own folder, named by run time and run number, so nothing is overwritten.
- Write access is enough. Ziffr never reads, lists or deletes there, except the test object **Test connection** writes.
- Retries with growing waits until the files expire, then the run is failed and the Owners are told by email. A later run does not wait for an earlier one.

### Fetch by API

- A new scope `exports:read`. The key names the one Scheduled Export it may read, and holds no other scope.
- `GET /api/v1/exports/{id}/runs` (ready runs, `after=` a run number) and `GET /api/v1/exports/{id}/runs/{run}/files/{name}`. `runs/latest` for the newest.
- The bytes never change between two fetches of a run.

### Webhook

`export.ready` after a run is written and pushed, `export.failed` when it fails: ids, counts, sizes and the API address. No values, no names, no destination.

### Retention and size

- Ziffr's copy is deleted **48 hours after creation**, delivered or not. The run's record stays. A file past its time is refused even before the job has deleted it.
- It is deleted at once when the Scheduled Export is deleted, a Metric in it is deleted, archived or may no longer be seen, or the Workspace is closed or deleted.
- The destination's copy is the team's to clean up.
- Maximum **50 MB** per run, all files together. Over it, the run fails and says why; nothing is ever cut short. The setup screen shows an estimate.
- Files are stored in the database in chunks, sealed with the Workspace Key, so an Installation needs no further service.
- **The sealing is only for Ziffr's stored copy.** Ziffr opens it itself: a pushed or fetched file is plain CSV or JSON and the receiving side never decrypts anything. On the way it is protected by TLS or SFTP; at the destination by the storage's own settings (such as server-side encryption), which readers there do not notice. Ziffr does not encrypt the delivered files.

### Settings

| Who | What |
|---|---|
| Installation Admin | Push allowed (on or off), retention time (default 48 hours), maximum size (default 50 MB), private hosts a destination may name |
| Workspace Owner or Admin | Destination and login, Metrics, schedule, format, Webhook |

### How one customer never gets another's files

1. Every read goes through a core function that takes the Actor first and filters by the Actor's Workspace. An id from a browser or key is only ever looked up inside that Workspace.
2. A key is bound to one Workspace and one Scheduled Export. Anything else answers 404, the same as an id that does not exist.
3. No public or signed file link exists. Every fetch is authenticated and checked again, and written in the Audit Log.
4. Ziffr's stored copy is sealed with its own Workspace's key and bound to its run, so a wrong row cannot be opened as another's. Delivered files are plain (see Retention and size).
5. A destination and its login are set only by that Workspace's Owners and Admins. The login is sealed, never read back and never in a log, export or Webhook.
6. Ziffr never uses the server's own cloud credentials (instance role, environment) for a destination: keys must be given. Otherwise a team could name a bucket the server itself may write to.
7. A destination address goes through the outbound request guard (ADR 0007). SFTP pins the host key confirmed at **Test connection**; a changed key stops the push.

What this does not protect against: someone who holds a team's key or storage login. Keys expire and can be revoked.

### Elsewhere

- A Workspace Export does not carry Scheduled Exports, and says so.
- Trial Workspaces: allowed; runs stop with the trial.
- ziffr.net and self-hosted behave the same.

## Testing Decisions

- Database tests for every core function, including a second Workspace's Owner, key and ids against each one (all 404), a Member and a Guest, and a Metric that stops being visible.
- Push tested against MinIO and a local SFTP server: outage, retry, expiry, changed host key, "done" file last.
- Retention and size limits tested at their edges.
- A security review of the diff (visibility, outside input, logins, deletion).

## Tickets

1. #3515 Definition, core operations, settings and glossary. (First.)
2. #3516 Export Run: file building, sealed storage, size limit, retention, job. (Blocked by 1.)
3. #3517 API, `exports:read`, API reference. (Blocked by 2.)
4. #3518 Push to S3, destination login, Test connection, retries, failure email. (Blocked by 2; needs the ADR.)
5. #3519 Push to SFTP. (Blocked by 4.)
6. #3520 Screens (phone guide, Route Tier), Installation Settings, user guide with pictures. (Blocked by 2; grows with 4 and 5.)
7. #3521 Webhook events, n8n template for fetching, docs site page, demo-free screenshots for the guide. (Blocked by 3.)

## Decided

- An export sees only what every Member sees.
- No difference between Free and paid Plans; at most 10 Scheduled Exports per Workspace.

## Out of Scope

Later, if asked for: Azure Blob, Google Cloud Storage, Parquet, only-what-changed files. Not planned: writing into warehouse tables.
