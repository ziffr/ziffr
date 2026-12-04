# The Ziffr Cloud API

The interface hosted Ziffr's billing service, Ziffr Cloud, uses to set each Workspace's limit on Metrics (spec 0029, ADR 0013). It is off unless the server's environment has `ZIFFR_CLOUD_KEY`; without it every endpoint answers 404. Self-hosters never need it.

## Signing a call

Two keys are derived from `ZIFFR_CLOUD_KEY` (at least 32 bytes) with HKDF-SHA256, an empty salt, 32 bytes of output and these labels:

- `ziffr/cloud-api/v1` signs calls to the API;
- `ziffr/cloud-handover/v1` signs the handover tokens Ziffr gives Owners.

Every call carries `Ziffr-Cloud-Signature: t=<unix time in seconds>, v1=<hex HMAC-SHA256>`. The HMAC is over four lines joined by a newline: the time as in `t`, the method in capitals, the path with its query (such as `/api/cloud/v1/limits?limit=50`), and the hex SHA-256 of the body (of the empty string for a GET).

A call is refused with 401 when the signature is missing, wrong, more than five minutes old or ahead, or was used before (used signatures are kept fifteen minutes). At most 60 calls a minute pass; more get 429. Bodies are JSON of at most 4 KB.

## Endpoints

| Call | What it does |
| --- | --- |
| `GET /api/cloud/v1/workspaces/{id}` | The Workspace's numbers (below). One that does not exist answers `exists: false`. |
| `GET /api/cloud/v1/limits?after=<id>&limit=<1-100>` | The Workspaces whose limit Ziffr Cloud set, by id: `{ items, next }`, where `next` is the `after` of the next page. |
| `GET /api/cloud/v1/feature-access?after=<account>&limit=<1-100>` | What Ziffr Cloud set for Feature Access (spec 0081), to reconcile: `{ sizes, items, next }`. `sizes` maps each Size to its keys and values; `items` are accounts (a person id) by id, each with its `size` and `overrides` (`key`, `value`, `reason`, `endsAt`). |
| `PUT /api/cloud/v1/feature-access` | Sets either what a Size gives, `{ "size": "Team", "values": { "release_lists": true } }` (replaces that Size's values), or one account's Size and overrides, `{ "account": "<person id>", "size": "Team", "overrides": [{ "key": "release_list_recipients", "value": 50, "reason": "Pilot", "endsAt": "2027-06-30T00:00:00Z" }] }` (replaces both; `size` may be null). Only the keys the registry defines (`release_lists`, on or off; `release_list_recipients`, a whole number); an override replaces the Size's value. 400 for a key or value that does not fit, 404 for an account that does not exist. Installations without Ziffr Cloud have every feature on and ignore none of this. |
| `POST /api/cloud/v1/workspaces/{id}/cancel` | The Size was cancelled, or its payment failed for good: the Workspace closes as an ended trial does (nothing sent or taken, keys and links stopped, the Workspace Export offered to its Owner, who is emailed the day it is deleted) and is deleted after the grace days. The body is empty or `{}`. Only a Workspace whose limit Ziffr Cloud set can be closed this way: a trial, a Workspace with no Size of Ziffr Cloud's and a Workspace an Installation Admin set the limit of answer 409. The people who would lose their account with it are emailed the day it is deleted. Answers the Workspace's numbers, whose `trial_ends_at` is then the day it closed; a second call changes nothing. 404 for one that does not exist. |
| `POST /api/cloud/v1/workspaces/{id}/reopen` | Undoes a cancellation during the grace days, before the deletion: the Workspace is ordinary again with all its data and its Owner is told. What closing stopped stays stopped: keys and the Slack, Telegram and Calendar connections stay revoked (the Owner makes them again), and Questions and tasks that were closed stay closed. 409 for a Workspace that was not closed by a cancellation; 404 once it is deleted. The body is empty or `{}`. |
| `PUT /api/cloud/v1/workspaces/{id}/limit` | Sets the limit: `{ "metrics": 50, "label": "Small", "next": { "label": "Team", "on": "2026-12-01" } }`. `metrics` is 1 to 1,000,000, or null to give the Workspace back to the Installation's default, which drops its label and coming change. Each PUT replaces the label and coming change: one left out is removed. With `"endTrial": true`, a Trial Workspace becomes an ordinary one with this limit at once (an Owner booked a Size during the trial), keeping everything: Members, keys and View Links, the last two with the end dates they were made with. Answers the Workspace's numbers; 404 for one that does not exist. |

A Workspace's numbers: `id`, `exists`, `metrics` (its Metrics, Archived Metrics not counted), `limit`, `label`, `room` (the limit and 10 % more, at least one), `over_limit_since`, `trial_ends_at`, `set_by` (`cloud`, `installation_admin` or null) and `next`. Never a name, a Metric, a value or a person.

## Version 2: by Organisation (spec 0086, step 2)

Under `/api/cloud/v2/` Ziffr Cloud works by **Organisation** (GLOSSARY: Organisation) instead of by person or Workspace. Everything above, version 1, keeps working unchanged; v2 only adds. Nothing in v2 is called by a person: an Organisation Admin has no Cloud key and no route here, and v2 answers never carry a Metric, value, note, comment, dashboard, Thread, person or Workspace name.

**Signing, limits, errors:** exactly as above. The same `ZIFFR_CLOUD_KEY`, the same derived key (`ziffr/cloud-api/v1`) and the same `Ziffr-Cloud-Signature` header (its `v1=` names the signature scheme, not the API version); the signed path is the v2 path with its query. Without the key every v2 route answers a bare 404; the 60 calls a minute are shared with v1; bodies are JSON of at most 4 KB, unknown fields refused. Errors are `{ "error": { "code", "message" } }`: `unauthorized` 401, `rate_limited` 429, `too_large` 413, `invalid_request` 400 (shape, size, a key or value that does not fit), `not_found` 404 (an Organisation that is not on this Installation), `internal` 500.

**Versioning:** the version is in the path. Within v2 only fields are added: Ziffr Cloud ignores fields it does not know. A change that removes or changes a field is `/api/cloud/v3/`. v2 does not retire v1.

**Identifiers:** an Organisation is an `id` (a UUID made by Ziffr, never reused; a Workspace never changes its Organisation). Ziffr Cloud learns an id from the handover token (`organisation.id`, below), from `GET /api/cloud/v2/organisations`, or from the Workspace ids an Organisation lists. An id the Installation does not hold is never trusted: reads say `exists: false`, writes answer 404 and write nothing. A self-hosted Installation has one implicit Organisation (`implicit: true`); Ziffr Cloud has no reason to call v2 there. The implicit Organisation (on a hosted Installation it holds the demo and every Workspace without an Owner) never holds a plan: `PUT /api/cloud/v2/organisations/{id}/feature-access` for it answers 409 (`This Organisation cannot hold a plan.`) and writes nothing, its Workspaces follow their Billing Owner's v1 account, and the handover token carries no `organisation` for them. An Organisation holding the demo is answered as one this Installation does not hold (404), and the demo and Practice Workspaces always follow the Billing Owner rule, whatever plan their Organisation has.

| Call | What it does |
| --- | --- |
| `GET /api/cloud/v2/organisations?after=<id>&limit=<1-100>` | The Organisations by id: `{ items, next }`. Each item is the Organisation's numbers (below) without `workspace_ids`; `next` is the `after` of the next page. |
| `GET /api/cloud/v2/organisations/{id}` | The Organisation's numbers: `id`, `exists`, `name`, `implicit`, `workspaces` (how many) and `workspace_ids` (the first 500 by creation, ids only; Practice Workspaces and the demo are neither listed nor counted). One that does not exist, or an id that is not a UUID, answers `exists: false` and nothing else. |
| `GET /api/cloud/v2/organisations/{id}/feature-access` | What Ziffr Cloud set for the Organisation: `{ organisation, size, overrides, set }`. `set` is false, with `size` null and no overrides, while Ziffr Cloud never set any (Feature Access then still follows the Billing Owner, below). 404 for an Organisation that does not exist. |
| `PUT /api/cloud/v2/organisations/{id}/feature-access` | Sets the Organisation's Size and overrides, both replaced: `{ "size": "Team", "overrides": [{ "key": "release_list_recipients", "value": 50, "reason": "Pilot", "endsAt": "2027-06-30T00:00:00Z" }] }` (`size` may be null). Same keys, values, reasons and limits as `PUT /api/cloud/v1/feature-access`: 400 for a key the registry does not define, a value that does not fit, a key twice, markup in a reason or more than 50 overrides. Answers as the GET does. What a Size gives is still set once for all Organisations with `PUT /api/cloud/v1/feature-access` `{ "size", "values" }`: Sizes belong to the Installation. |
| `GET /api/cloud/v2/feature-access?after=<id>&limit=<1-100>` | To reconcile: `{ sizes, items, next }`; each item is one Organisation Ziffr Cloud set (`organisation`, `size`, `overrides`), by Organisation id. |

**Feature Access of a Workspace** (spec 0081): without `ZIFFR_CLOUD_KEY` every feature is on. Otherwise a Workspace gets the Feature Access of its Organisation, so every Workspace of one Organisation gets the same. If Ziffr Cloud set one for the Organisation (`set: true`), that is it and the Billing Owner counts for nothing. If not, what version 1 set for the Workspace's Billing Owner's account applies, as before. If neither, nothing is on. The Organisation of a Workspace is the one payer of its Feature Access (`payerOf`).

**Limits:** `PUT /api/cloud/v1/workspaces/{id}/limit` stays the one way to limit Metrics, per Workspace, for every Workspace. A pool for the Organisation (spec 0086 step 3) is not part of this version: when it is built, a v2 route for it is added here and says what happens to a Workspace in a pool. Until then v2 has no limit route and v1 is unchanged.

The handover token (below) carries one more field, `organisation` (`id`), so Ziffr Cloud can key an Owner's booking by Organisation. A consumer that does not know it ignores it.

### Decisions for the owner

Spec 0086 does not settle these; the contract takes the first choice of each.

1. **Fallback to the Billing Owner.** An Organisation Ziffr Cloud never set Feature Access for keeps following its Billing Owner's v1 account, so nothing changes for customers until Cloud pushes by Organisation. Without the fallback, Release Lists would switch off for everyone at deploy time.
2. **The Organisation's `name` is sent to Ziffr Cloud.** It is the Organisation's own name (made from the creator's name or the first Workspace's name when it was made on the spot), never content. The alternative is ids only.
3. **No way back.** Once Ziffr Cloud has set Feature Access for an Organisation it cannot return to the Billing Owner fallback; it can set `{ "size": null, "overrides": [] }` (everything off). Say if Cloud needs a DELETE.
4. **Sizes stay Installation-wide**, set through v1 `PUT /feature-access` with `size` and `values`; v2 does not copy that call.
5. **`workspace_ids` is capped at 500** (an Organisation has no cap on Workspaces); a paged route comes when one is needed.
6. **A Workspace never moves between Organisations** (spec 0086 decision 2), so a Workspace handed to someone in another Organisation, or left behind when its Billing Owner's account is erased, keeps its Organisation's plan once Cloud has pushed one; the new person's own v1 account is no longer consulted. Matches Option A (the Organisation holds the plan); say if Cloud should instead fall back to the account.

## Trial Limits

The Trial Limits are the numbers that bound every Trial Workspace (spec 0040). Ziffr Cloud reads and sets them for all trials at once; they are not per Workspace.

| Call | What it does |
| --- | --- |
| `GET /api/cloud/v1/trial-limits` | `{ "limits": { ... }, "sources": { ... } }`: each limit in effect, and where it comes from (`cloud`, `page`, `server`, `default`, or `invalid` for days the server holds wrongly, which also make `days` null). `days` is null while trials are off. |
| `PUT /api/cloud/v1/trial-limits` | Changes the limits it names, answering as GET does. The body is an object, at most 4 KB, and unknown names are refused. A whole number sets a limit; `null` gives it back to its default (`days`: `null` switches trials off, explicitly); a limit left out stays as it is. |

- `days`: Days a trial lasts, 1 to 30, default 30; `null` means 0, trials off. Applies to trials made afterwards.
- `graceDays`: Days a trial's data stays after it ends, 1 to 60, default 7.
- `max`: Trials at once, 1 to 100,000, default 500.
- `people`: People in a trial (Members, Admins and Guests, the Owner and the invitations still open included), 1 to 25, default 5.
- `invitationsPerDay`: Invitation emails a trial sends a day, 0 to 50, default 10. Resends count; 0 means trials send none.
- `invitationsAllPerDay`: Invitation emails all trials together send a day, 0 to 5,000, default 500. 0 means trials send none.
- `metrics`: Metrics, 5 to 100, default 25.
- `messagesPerDay`: Messages a trial sends a day, 10 to 500, default 100. Over email, Slack and Telegram together.
- `keys`: Access Keys that work, 1 to 10, default 2.
- `feeds`: Feeds, and Feed Keys per Feed, 1 to 10, default 2.
- `assistants`: Connected assistants, 1 to 5, default 1.
- `webhooks`: Webhooks, 0 to 10, default 2. Workspace and personal together; 0 switches them off for trials.
- `webhookSendsPerDay`: Webhook sends a trial makes a day, 10 to 1,000, default 200.
- `viewLinks`: View Links that work, 0 to 20, default 5. 0 means trials cannot make any.

A number outside its range answers 400, and nothing is saved. The changes are written in one step, together with the numbers the database reads, so two calls at once leave one of them whole. A limit Ziffr Cloud set cannot be changed from the Installation settings page, and the database refuses any change of it but this call's. A number applies to running trials at once, except `days`, which applies to trials made afterwards. Lowering one never deletes or stops what a trial has: a trial over the new number keeps what it has and cannot add more. A limit the server's environment sets wins over what is sent, and `sources` says so. The call reads and writes numbers only, and the answer holds nothing of any trial.

## The handover

**Change Size** and **Billing and invoices** in Workspace settings post the Owner to `ZIFFR_CLOUD_URL` + `/handover` with one form field, `token`: `<payload>.<mac>`, both base64url. The mac is HMAC-SHA256 of the payload text with the handover key. The payload is JSON: `v` (1), `purpose` (`size` or `billing`), `workspace` (`id`, `name`), `organisation` (`id`), `person` (`id`, `email`, proven by signing in), `role` (`owner`), `nonce`, `aud` (the address of the Installation that made it, from `ZIFFR_SITE_URL`), `iat` and `exp` (unix seconds; `exp` five minutes after `iat`). Use one `ZIFFR_CLOUD_KEY` per Installation, and check `aud`. Ziffr Cloud checks the mac and the expiry and takes each nonce once. Ziffr trusts nothing in the address Ziffr Cloud sends the Owner back to.
