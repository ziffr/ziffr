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
| `GET /api/cloud/v1/feature-access?after=<account>&limit=<1-100>` | What Ziffr Cloud set for Feature Access (spec 0081), to reconcile: `{ sizes, items, next }`. `sizes` maps each Plan to its keys and values; `items` are accounts (a person id) by id, each with its `size` and `overrides` (`key`, `value`, `reason`, `endsAt`). |
| `PUT /api/cloud/v1/feature-access` | Sets either what a Plan gives, `{ "size": "Team", "values": { "release_lists": true } }` (replaces that Plan's values), or one account's Plan and overrides, `{ "account": "<person id>", "size": "Team", "overrides": [{ "key": "release_list_recipients", "value": 50, "reason": "Pilot", "endsAt": "2027-06-30T00:00:00Z" }] }` (replaces both; `size` may be null). Only the keys the registry defines (`release_lists`, on or off; `release_list_recipients`, a whole number); an override replaces the Plan's value. A number is a whole number from 0 (none allowed) to 1,000,000,000, or **-1 for no limit**, which beats a Plan that sets one. `people` and `guests` are the People Allowance (Owners, Admins and Members) and the Guest Allowance of an Organisation; an Installation of an older release does not know `guests` and answers 400, saving nothing. For `workspace_metrics` and `metric_pool` the number is the Workspace Limit and the Metric Pool; set by Organisation (v2) it replaces a limit Ziffr Cloud set on a Workspace, and a limit an Installation Admin set by hand can only lower it. 400 for a key or value that does not fit, 404 for an account that does not exist. Installations without Ziffr Cloud have every feature on and ignore none of this. |
| `POST /api/cloud/v1/workspaces/{id}/cancel` | The Plan was cancelled, or its payment failed for good: the Workspace closes as an ended trial does (nothing sent or taken, keys and links stopped, the Workspace Export offered to its Owner, who is emailed the day it is deleted) and is deleted after the grace days. The body is empty or `{}`. Only a Workspace whose limit Ziffr Cloud set can be closed this way: a trial, a Workspace with no Plan of Ziffr Cloud's and a Workspace an Installation Admin set the limit of answer 409. The people who would lose their account with it are emailed the day it is deleted. Answers the Workspace's numbers, whose `trial_ends_at` is then the day it closed; a second call changes nothing. 404 for one that does not exist. |
| `POST /api/cloud/v1/workspaces/{id}/reopen` | Undoes a cancellation during the grace days, before the deletion: the Workspace is ordinary again with all its data and its Owner is told. What closing stopped stays stopped: keys and the Slack, Telegram and Calendar connections stay revoked (the Owner makes them again), and Questions and tasks that were closed stay closed. 409 for a Workspace that was not closed by a cancellation; 404 once it is deleted. The body is empty or `{}`. |
| `PUT /api/cloud/v1/workspaces/{id}/limit` | Sets the limit: `{ "metrics": 50, "label": "Small", "next": { "label": "Team", "on": "2026-12-01" } }`. `metrics` is 1 to 1,000,000, or null to give the Workspace back to the Installation's default, which drops its label and coming change. Each PUT replaces the label and coming change: one left out is removed. With `"endTrial": true`, a Trial Workspace becomes an ordinary one with this limit at once (an Owner booked a Plan during the trial), keeping everything: Members, keys and View Links, the last two with the end dates they were made with. Answers the Workspace's numbers; 404 for one that does not exist. |

A Workspace's numbers: `id`, `exists`, `metrics` (its Metrics, Archived Metrics not counted), `limit`, `label`, `room` (the limit and 10 % more, at least one), `over_limit_since`, `trial_ends_at`, `set_by` (`cloud`, `installation_admin` or null) and `next`. Never a name, a Metric, a value or a person.

## Version 2: by Organisation (spec 0086, step 2)

Under `/api/cloud/v2/` Ziffr Cloud works by **Organisation** (GLOSSARY: Organisation) instead of by person or Workspace. Everything above, version 1, keeps working unchanged; v2 only adds. Nothing in v2 is called by a person: an Organisation Admin has no Cloud key and no route here, and v2 answers never carry a Metric, value, note, comment, dashboard, Thread, person or Workspace name.

**Signing, limits, errors:** exactly as above. The same `ZIFFR_CLOUD_KEY`, the same derived key (`ziffr/cloud-api/v1`) and the same `Ziffr-Cloud-Signature` header (its `v1=` names the signature scheme, not the API version); the signed path is the v2 path with its query. Without the key every v2 route answers a bare 404; the 60 calls a minute are shared with v1; bodies are JSON of at most 4 KB, unknown fields refused. Errors are `{ "error": { "code", "message" } }`: `unauthorized` 401, `rate_limited` 429, `too_large` 413, `invalid_request` 400 (shape, size, a key or value that does not fit), `not_found` 404 (an Organisation that is not on this Installation), `internal` 500.

**Versioning:** the version is in the path. Within v2 only fields are added: Ziffr Cloud ignores fields it does not know. A change that removes or changes a field is `/api/cloud/v3/`. v2 does not retire v1.

**Identifiers:** an Organisation is an `id` (a UUID made by Ziffr, never reused; a Workspace never changes its Organisation). Ziffr Cloud learns an id from the handover token (`organisation.id`, below), from `GET /api/cloud/v2/organisations`, or from the Workspace ids an Organisation lists. An id the Installation does not hold is never trusted: reads say `exists: false`, writes answer 404 and write nothing. A self-hosted Installation has one implicit Organisation (`implicit: true`); Ziffr Cloud has no reason to call v2 there. The implicit Organisation (on a hosted Installation it holds the demo and every Workspace without an Owner) never holds a plan: `PUT /api/cloud/v2/organisations/{id}/feature-access` for it answers 409 (`This Organisation cannot hold a plan.`) and writes nothing, its Workspaces follow their Billing Owner's v1 account, and the handover token carries no `organisation` for them. An Organisation holding the demo is answered as one this Installation does not hold (404), and the demo and Nordwind Workspaces always follow the Billing Owner rule, whatever plan their Organisation has.

| Call | What it does |
| --- | --- |
| `GET /api/cloud/v2/organisations?after=<id>&limit=<1-100>` | The Organisations by id: `{ items, next }`. Each item is the Organisation's numbers (below) without `workspace_ids`; `next` is the `after` of the next page. |
| `GET /api/cloud/v2/organisations/{id}` | The Organisation's numbers: `id`, `exists`, `name`, `implicit`, `workspaces` (how many), `partner_code` (the Partner Code noted when the Organisation was made at sign-up, or null; 4 to 40 capital letters, digits and hyphens, never changed. It is unverified: whoever signs up can type any code, so match it to a known, active partner and check for self-referral before crediting anyone), `partner_code_noted_on` (the day it was noted, `YYYY-MM-DD`, or null; the list `GET /api/cloud/v2/organisations` carries both too) and `workspace_ids` (the first 500 by creation, ids only; Nordwind Workspaces and the demo are neither listed nor counted). An Operations Workspace is listed in `workspace_ids` but not counted in `workspaces`: bill by `workspaces`, never by the length of `workspace_ids`. One that does not exist, or an id that is not a UUID, answers `exists: false` and nothing else. |
| `GET /api/cloud/v2/organisations/{id}/feature-access` | What Ziffr Cloud set for the Organisation: `{ organisation, size, overrides, set, paidPlan }`, plus `scheduled`, `paymentProblem` and `managedBy` (below), each left out where none is stored. `paidPlan` is false until Ziffr Cloud says otherwise. `set` is false, with `size` null and no overrides, while Ziffr Cloud never set any (Feature Access then still follows the Billing Owner, below). 404 for an Organisation that does not exist. |
| `PUT /api/cloud/v2/organisations/{id}/feature-access` | Sets the Organisation's Plan and overrides, both replaced: `{ "size": "Team", "overrides": [{ "key": "release_list_recipients", "value": 50, "reason": "Pilot", "endsAt": "2027-06-30T00:00:00Z" }] }` (`size` may be null). Same keys, values, reasons and limits as `PUT /api/cloud/v1/feature-access`: 400 for a key the registry does not define, a value that does not fit, a key twice, markup in a reason or more than 50 overrides. Answers as the GET does. Optional `"paidPlan": true|false` says whether the Organisation has a paid plan; left out keeps what is stored. While it is true, every Trial Workspace of the Organisation becomes an ordinary one, also one whose trial ended and waits for deletion, even above the `workspaces` allowance (no new Workspace is made over it), and a new Workspace there does not start as a trial. Left alone: a cancelled Workspace, one being deleted and one a person asked to delete (it follows if that request is withdrawn). Safe to repeat. Setting it to false turns nothing back into a trial. Credentials a closed trial lost (keys, connections, calendar and action links) stay revoked. What a Plan gives is still set once for all Organisations with `PUT /api/cloud/v1/feature-access` `{ "size", "values" }`: Plans belong to the Installation. Optional `managedBy` names the Workspace that bought the plan (a Workspace id; left out keeps what is stored, null clears it, and a push that leaves no paid plan clears it). While that Workspace exists in the Organisation, the handover is refused from every other Workspace of it; any other id counts as none. Optional `scheduled` names a coming change: `{ "size": "Founder", "on": "2027-01-31", "interval": "month" }`. `size` is the plan it changes to (at most 60 characters, no markup), or null when the plan ends. `on` is a day or a time in UTC, and a day counts through its end. Optional `interval` (`"month"` or `"year"`) says how often the coming plan is paid; it needs a `size`, so for a change of that alone send the current plan's name. Optional `paymentProblem` says a payment did not go through: `{ "endsOn": "2027-01-31" }`, a day, the day the plan ends unless the open payment goes through. For both, left out keeps what is stored and null clears it; `scheduled` is replaced as a whole, so an `interval` left out of a new one is gone. Anything else in either is answered 400. A push that leaves the Organisation without a paid plan clears both. |
| `GET /api/cloud/v2/feature-access?after=<id>&limit=<1-100>` | To reconcile: `{ sizes, items, next }`; each item is one Organisation Ziffr Cloud set (`organisation`, `size`, `overrides`, `paidPlan`, and `scheduled`, `paymentProblem` `managedBy` where stored, and `billingOwner`), by Organisation id. |
| `GET /api/cloud/v2/organisations/{id}/billing` | Who holds billing (spec 0114a): `{ organisation, billingOwner, effective }`. `billingOwner` is the person named as Billing Owner who still holds a role in the Organisation, or null; `effective` is the person Ziffr Cloud mails about invoices and payments (the named one, else the first Organisation Admin), or null. Each is `{ person, email }`: one person id and one address, nothing else about anyone. 404, one answer, for an id that is malformed, unknown, implicit or holds the demo. Never cached (`cache-control: no-store`). |

**Feature Access of a Workspace** (spec 0081): without `ZIFFR_CLOUD_KEY` every feature is on. Otherwise a Workspace gets the Feature Access of its Organisation, so every Workspace of one Organisation gets the same. If Ziffr Cloud set one for the Organisation (`set: true`), that is it and the Billing Owner counts for nothing. If not, what version 1 set for the Workspace's Billing Owner's account applies, as before. If neither, nothing is on. The Organisation of a Workspace is the one payer of its Feature Access (`payerOf`).

**The Metric pool (spec 0086 step 3, decision 6).** Ziffr Cloud sets one number for an Organisation: the Metrics all its Workspaces may hold **together**.

| Call | What it does |
| --- | --- |
| `GET /api/cloud/v2/organisations/{id}/pool` | `{ organisation, set, metrics, used }`. `set` is false, with `metrics` and `used` null, while Ziffr Cloud never set a pool. `used` is how many Metrics count toward it now, over all the Organisation's Workspaces; no Workspace is named and no per-Workspace number is given. 404 for an Organisation this Installation does not hold. |
| `PUT /api/cloud/v2/organisations/{id}/pool` | Sets or replaces the pool: `{ "metrics": 500 }`, a whole number from 0 to 1,000,000 (0 lets no new Metric be made), or -1 for no limit (the pool is taken away), nothing else allowed. Answers as the GET does. Errors: 400 for a body that does not fit, 404 for an Organisation this Installation does not hold, **409 for the implicit Organisation** (`This Organisation cannot hold a pool.`, nothing written; like a plan, it cannot hold a pool), plus the errors above. |

Same signing, rate limit, body size and error shape as every v2 route.

- **Every Workspace draws, nobody is allocated.** Until the pool is out, any Workspace of the Organisation may make a Metric; there is no allocation and no cap per Workspace. One busy Workspace can use all of it (accepted in the spec; the remedy is a bigger pool).
- **What counts is what counts for the per-Workspace limit today:** every Metric that is not archived, Derived Metrics included. Archiving or deleting a Metric, or deleting a Workspace, gives its slots back at once; bringing an Archived Metric back, and moving a Metric in from outside the pool, takes one and is refused when none is left. The demo, Nordwind Workspaces and Trial Workspaces (which keep the Trial Limits) neither count nor are refused. A Trial Workspace that becomes an ordinary Workspace starts to count from that moment.
- **The refusal is the same everywhere a Metric is made** (app, API, MCP Server, import, Pack set-up): a Metric is refused when `used` has reached `metrics`, with the words "Your Organisation has used all N Metrics." (N is the pool's number). The count is kept in the database in the same transaction as the Metric it counts, so two Workspaces making the last Metric at once cannot both succeed: one waits for the other and is refused.
- **Lowering the pool below `used`** is accepted. Nothing is archived or deleted; every Metric that exists stays and keeps working, values and Prompts never stop, and new Metrics are refused until `used` falls below the new number.
- **`used` can pass `metrics`:** the pool never refuses to keep something that exists. Lowering the pool, keeping a Trial Workspace that becomes ordinary, or bringing a Workspace in all leave `used` above `metrics`; Cloud should read `used > metrics` as "full", not as an error. Every PUT recounts `used` from the real Metrics.
- **There is no grace** for a pool: no 10 % room and no 14 days over. It is refused at the number.
- **How version 1 relates:** `PUT /api/cloud/v1/workspaces/{id}/limit` stays as it is and is still stored. A Workspace in an Organisation that **has a pool** follows the pool: its own limit (and the Installation's default) is not applied while the pool exists, and its grace is cleared. A Workspace in an Organisation **without a pool**, and every Workspace of a self-hosted Installation, follows v1 exactly as before. There is no call to remove a pool (Decision 9 below); the implicit Organisation cannot hold one, so a self-hosted Installation never has a pool.
- **Who sees what:** the pool numbers go to Ziffr Cloud and, in the refusal words, to a person who is refused (the pool's number only). An Organisation Admin reads no Workspace content; the Metric count per Workspace for Admins is a later step.

The handover token (below) carries one more field, `organisation` (`id` and `name`, the display name), so Ziffr Cloud can key an Owner's booking by Organisation and say for whom they book. A consumer that does not know a field ignores it; a consumer must treat `name` as absent when it is missing.

### Decisions for the owner

Spec 0086 does not settle these; the contract takes the first choice of each.

1. **Fallback to the Billing Owner.** An Organisation Ziffr Cloud never set Feature Access for keeps following its Billing Owner's v1 account, so nothing changes for customers until Cloud pushes by Organisation. Without the fallback, Release Lists would switch off for everyone at deploy time.
2. **The Organisation's `name` is sent to Ziffr Cloud.** It is the Organisation's own name (made from the creator's name or the first Workspace's name when it was made on the spot), never content. The alternative is ids only.
3. **No way back.** Once Ziffr Cloud has set Feature Access for an Organisation it cannot return to the Billing Owner fallback; it can set `{ "size": null, "overrides": [] }` (everything off). Say if Cloud needs a DELETE.
4. **Plans stay Installation-wide**, set through v1 `PUT /feature-access` with `size` and `values`; v2 does not copy that call.
5. **`workspace_ids` is capped at 500** (an Organisation has no cap on Workspaces); a paged route comes when one is needed.
6. **A Workspace never moves between Organisations** (spec 0086 decision 2), so a Workspace handed to someone in another Organisation, or left behind when its Billing Owner's account is erased, keeps its Organisation's plan once Cloud has pushed one; the new person's own v1 account is no longer consulted. Matches Option A (the Organisation holds the plan); say if Cloud should instead fall back to the account.
7. **Pool of 0 is allowed.** A lapsed plan can set the pool to 0 so that nothing new is made while everything stays. The v1 limit is 1 or more. Recommendation: allow 0.
8. **No grace for the pool.** The per-Workspace limit lets a Workspace go 10 % over for 14 days; the pool is refused at the number, as the spec's "until it is out" says. Recommendation: no grace; Cloud can raise the pool at once.
9. **No DELETE for a pool.** Once set, a pool is replaced, not removed (like Decision 3). To lift it, set a very large number. Say if Cloud needs a DELETE; it would return the Workspaces to their v1 limits.
10. **Trial Workspaces stay out of the pool** (they have the Trial Limits, spec 0040) and join it when they stop being trials. Recommendation: as written.
11. **`used` is the Organisation's total only**, never per Workspace, in v2; the per-Workspace roster is step 4, for Organisation Admins.
12. **The "New Metric" form does not warn about an empty pool in advance** (it does for the per-Workspace limit); the refusal comes when saving, in the pool's words. The advance notice belongs with the roster in step 4.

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
- `releaseRecipients`: Recipients of Release Lists, 0 to 25, default 5. All Release Lists of one trial together; 0 means trials have no Release Lists.

A number outside its range answers 400, and nothing is saved. The changes are written in one step, together with the numbers the database reads, so two calls at once leave one of them whole. A limit Ziffr Cloud set cannot be changed from the Installation settings page, and the database refuses any change of it but this call's. A number applies to running trials at once, except `days`, which applies to trials made afterwards. Lowering one never deletes or stops what a trial has: a trial over the new number keeps what it has and cannot add more. A limit the server's environment sets wins over what is sent, and `sources` says so. The call reads and writes numbers only, and the answer holds nothing of any trial.

## The handover

**Change plan**, **Billing and invoices** and **Cancel plan** in Workspace settings open `ZIFFR_CLOUD_URL` + `/pricing#handover=<token>`: the token is in the address **fragment**, which a browser never sends to a server, so it is in no server log, no query string and no `Referer`. (Before this change the token was posted to `/handover` in a form field `token`.) The page that opens it sends `Referrer-Policy: no-referrer` and replaces its own history entry. The token is `<payload>.<mac>`, both base64url. The mac is HMAC-SHA256 of the payload text with the handover key. The payload is JSON: `v` (1; the format stays version 1 because fields are only added), `purpose` (`size`, `billing` or `cancel`; `cancel` opens the step that cancels the plan, and **Keep my plan** sends `billing`), `workspace` (`id`, `name`), `organisation` (`id`, and `name`, the Organisation's display name; absent for the implicit Organisation), `person` (`id`, `email`, proven by signing in), `role` (`owner`), `nonce`, `aud` (the address of the Installation that made it, from `ZIFFR_SITE_URL`), `iat` and `exp` (unix seconds; `exp` five minutes after `iat`). Ziffr Cloud reads the token in the page script, removes the fragment from the address at once, keeps it in memory, and sends it as `Authorization: Handover <token>` to its own endpoints. A verifier that rejects unknown fields must be updated before this ships. Use one `ZIFFR_CLOUD_KEY` per Installation, and check `aud`. Ziffr Cloud checks the mac and the expiry and takes each nonce once. Ziffr trusts nothing in the address Ziffr Cloud sends the Owner back to.

### Handover token, version 2 (spec 0114a, ticket A3)

Version 2 names the **Organisation** as the buyer. The Installation issues it only once Ziffr Cloud's Organisation billing is switched on for it; until then the app issues version 1, and **a verifier must keep accepting version 1**. The token is `<payload>.<mac>` as above (HMAC-SHA256 with the handover key, the same fragment, five minutes, `aud` and nonce rules). A token with any other `v` is refused in words: "This handover comes from a version this service does not know. Open the plan page again from Ziffr." (the version is read only after the mac is proven, so an unsigned claim learns nothing).

Payload: `v` (2), `purpose` (`size`, `billing` or `cancel`), `organisation` (`id`, `name`; required), `from` (`id`, `name` of the Workspace the person came from; left out when they hold no role there), `person` (`id`, `email`, proven by signing in), `role`, `nonce`, `aud`, `iat`, `exp`. Nothing else: no Workspace list, no Metric, no other person. `role` is `admin` (an Organisation Admin; any purpose) or `billing_owner` (the Billing Owner when they are not an Admin; **`billing` only**: they see invoices and the payment method but cannot change or cancel the Plan, and a verifier refuses `billing_owner` with `size` or `cancel`). An Admin always gets `admin`, also when they are the Billing Owner. `managedBy` is not read by version 2; it is kept for version 1 until that is retired.

The reader checks, in this order: length, canonical base64url, mac (constant time), version, purpose, person, nonce and `aud` shape, lifetime (`exp - iat` at most 300), expiry, a `iat` no more than 60 seconds in the future, `aud` equal to the Installation's own address, then the role (and, for `billing_owner`, that the purpose is `billing`) and the Organisation, and takes the nonce once. The key is derived from `ZIFFR_CLOUD_KEY` with the label `ziffr/cloud-handover/v1`, so the API key itself never signs a token. A token for one Organisation or person cannot be turned into another: both ids are in the signed payload.

Fixture (a Billing Owner who is not an Admin, opening invoices):

```json
{ "v": 2, "purpose": "billing", "organisation": { "id": "0b6f3c1e-8a3d-4e55-9c3b-2f6f1d7a9e10", "name": "Acme Group" }, "from": { "id": "5d1f0a42-7c1e-4c1b-8f6a-3b9e2d4c6a11", "name": "Sales" }, "person": { "id": "p_7Hk2", "email": "anna@acme.test" }, "role": "billing_owner", "nonce": "AAAAAAAAAAAAAAAAAAAAAA", "aud": "https://ziffr.example.test", "iat": 1800000000, "exp": 1800000300 }
```

and the answer of `GET /api/cloud/v2/organisations/0b6f3c1e-8a3d-4e55-9c3b-2f6f1d7a9e10/billing` for it:

```json
{ "organisation": "0b6f3c1e-8a3d-4e55-9c3b-2f6f1d7a9e10", "billingOwner": { "person": "p_7Hk2", "email": "anna@acme.test" }, "effective": { "person": "p_7Hk2", "email": "anna@acme.test" } }
```

Who mails whom (owner decision): Ziffr Cloud mails the Billing Owner; the app copies the other Admins. The first person to buy becomes Billing Owner.
