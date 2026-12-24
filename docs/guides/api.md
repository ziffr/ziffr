# The API

Programs reach a workspace's numbers through a REST API at `/api/v1`, acting with an Access Key ([spec 0002](../specs/0002-api-and-mcp.md)). A key acts for the person who made it: it sees what that person sees, within the scopes it was given, in one workspace.

## Making a first call

1. On the Team page, create an Access Key with the scope "read metrics". Copy it: it is shown once.
2. Call the API with the key in the `Authorization` header:

```sh run
curl -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" https://your-ziffr.example/api/v1/metrics
```

## What every answer has in common

- **Errors** are `{ "error": { "code": "...", "message": "..." } }`. The codes are `invalid_request` (400), `unauthorized` (401: no key, or one that ended, was revoked, or whose creator left), `forbidden` (403: the key lacks the scope), `not_found` (404), `in_progress` (409: the first call with this Idempotency-Key still runs; `Retry-After` says when to ask again), `idempotency_conflict` (409: the same Idempotency-Key with another body), `unprocessable` (422: a rule refused it), `locked` (422: the period is locked), `which_period` (422: only when asked for; say which period), `rate_limited` (429) and `internal` (500).
- **Scopes and refusal codes** are listed at the end of this guide.
- **Something you may not see is not found.** A Metric in another workspace, or one not shared with the key's creator, answers 404, the same as one that does not exist.
- **Lists page with a cursor.** Pass `limit` (1 to 100, default 50) and the `next` value of the previous page as `cursor`. `next` is null on the last page. Treat cursors as opaque.
- **Each key may make about 60 calls a minute.** Over that, the answer is `rate_limited` (429) with a `Retry-After` header in seconds; wait that long and try again. Refused calls do not count against the limit.
- **Ziffr may be down for a moment**, for instance during an update: a refused connection, a timeout or a 502, 503 or 504. Try again with growing waits and the same `Idempotency-Key`; see [When Ziffr cannot be reached](connect-any-system.md#when-ziffr-cannot-be-reached).
- **Every call is logged** in the key's Access Log: when, the method, the route (`/api/v1/metrics/{slug}`, without query or slug), and the status, never what was sent. The key's creator sees it on the Team page, Owners and Admins for every key; entries are kept 90 days.
- **Nothing is cached** (`Cache-Control: no-store`), and the API sends no CORS headers: call it from a server or a script, never from a web page, which would expose the key.

## From TypeScript

[`@ziffr/sdk`](../../packages/sdk/README.md) wraps every endpoint with types, pages for you, waits out a 429 and sends an idempotency key with each submission.

## From an AI assistant

[`@ziffr/mcp`](../../packages/mcp/README.md) is a local MCP server for Claude Desktop, Claude Code and other assistants: it reads Metrics and submits values with an Access Key, and sees no more than the key does.

## From another system

A program that keeps a CRM's or a warehouse's numbers in step with Ziffr should be a [Feed](feeds.md), not a person's key. A Feed belongs to the workspace and keeps working when its creator leaves, and its values show under its own name. Its Feed Key can only record values, and a batch endpoint takes up to 500 at a time.

## Endpoints

Every endpoint, its parameters, answers and errors are in the [API reference](../reference/api.md), generated from the server's own validation. Programs can read the same description as OpenAPI 3.1 at `/api/v1/openapi.json` (no key needed) and generate a client from it in any language.

## Hierarchies

(Business) `GET /api/v1/hierarchies` lists the Hierarchies and items the key's creator may open. `GET /api/v1/hierarchies/items/{itemId}` answers with that item and the items directly below it for one `number` and `period`: the added-up figure, the item's own figure, the target and how many figures are in. Both need `metrics:read` and show exactly what the creator sees in the app; an item they may not see is answered 404.

Each row names the slug of its cell in `metric`. Send a value to it with `POST /api/v1/observations` as for any Metric (the key's creator has to be named under **Who submits** on the cell), or let a [Feed](feeds.md#into-a-hierarchy) do it.

## Submitting values

```sh run
curl -X POST https://your-ziffr.example/api/v1/metrics/orders/observations \
  -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: orders-2026-11" \
  -d '{ "value": 42, "breakdown": [{ "label": "Shop", "value": 30 }, { "label": "Online", "value": 12 }] }'
```

- The key's creator must submit to the Metric (have a Token for it), and the Metric must take values from its personal form link: a program submits as that person, through the same rules. The value shows in the Metric's history as from the API, with the key's name.
- `period` is the first day of a period (`2026-11-01` for a monthly Metric, a Monday for a weekly one, `2026-10-01` for the fourth quarter of a calendar year); without it, the current period (see below). A future period, or a day that does not start one, is refused.
- **Words for a period.** Instead of the date, `period` may say it in a word, and Ziffr works the day out from the workspace's own day and year start: `current` and `last` (the period that ended last) count in the Metric's own Period; `today`, `yesterday`, `this_week`, `last_week`, `this_month`, `last_month`, `this_quarter`, `last_quarter`, `this_year` and `last_year` name their unit. A word of another unit than the Metric's Period (`last_week` for a monthly Metric) answers 422 `unprocessable`, names the Metric's Period and records nothing. The same words are taken by `POST /api/v1/metrics/{slug}/observations/undo` and `GET /api/v1/metrics/{slug}/thread`, and the answer always gives the date. Under an `Idempotency-Key` the first answer is replayed for the same words, so a retry after a new period began records nothing. A program that sends what a person said (an assistant, a chat) passes the word on and works out no date itself. Feeds and `from`/`to` ranges take dates only.
- **Which Metric a person's words name.** `POST /api/v1/metric-matches` takes `{"words": ["kcal", "steps"]}` (1 to 50, at most 200 characters each) and answers for each the Metrics they name, by name or Other Name, among those the key's creator sends values to with their own Token and still sees: none, one, or several for the person to choose from. It needs `metrics:read` and `values:submit`, because any answer would otherwise confirm names to a key that may not read them, and it records nothing. Metrics that take values from the API come first; one that does not is listed too, and sending to it says which Source is missing. Where words fit none and are a short name, the match may carry `offer`: `text`, the question to put to the person, and `metric`, the body to send to `POST /api/v1/metrics` after their yes; then send the value to the new Metric as usual. The offered Metric is daily, a plain number without a unit, with the creator as its only Submitter, and shared with nobody; as it has no schedule, creating it sends no message. Only a key that also holds `metrics:write` gets an offer, below its daily limit for new Metrics, and only where its creator may create the Metric: never a Guest, not with Quick add off, not after a trial or at a Metric limit, and not beside a Metric they send values to or can see.
- **Several values in one call.** `POST /api/v1/observations` takes `{"items": [{"metric": "orders", "value": 42, "period": "last_week", "note": "Trade fair week"}]}`: 1 to 50 values of one or several Metrics, each with the fields of a single value, an optional Value Note (at most 1,000 characters) and nothing else, and `ask_which_period` for the whole call. They are taken one after the other and answered one by one in `results`, in the order sent: `recorded`, `awaiting_approval`, `which_period` or `refused` with a `code`. The call answers 200 even when every item is refused, so read `results`. Each value counts against the key's daily limit, and a call that would cross it answers 429 and records nothing. One `Idempotency-Key` covers the whole call. An item with the code `failed` may or may not have been recorded: look before sending it again. A key that may not read metrics learns what it would from single values, and about a note that was not saved only what is wrong with its own words. Each recorded value can be undone with the single Undo call.
- **A table of values.** `POST /api/v1/observations/table` takes `{"metrics": ["orders", "refunds"], "rows": [{"period": "2026-01-01", "values": [42, null]}, {"period": "2026-02-01", "values": [40, 3]}]}`: periods down, Metrics across, up to 50 Metrics, 500 periods and 500 filled cells in one call (`null` leaves a cell alone). Periods are first days, YYYY-MM-DD, each once, and a Metric is named once. Every filled cell goes the same way as a single value: who submits for the Metric, its Sources, Submission Rule, Locks, condensed periods and Approvals all apply. Each is answered in `results` with its `row` and `column` (counted from 0) and the period as sent: `recorded`, `awaiting_approval` or `refused` with a `code`, and one that is refused does not stop or change the others. A Metric the key's creator does not see answers `not_found`, as one that does not exist. A table that cannot be read (shape, size, a period that is no day, a Metric or period twice) answers 422 and records nothing. Each filled cell counts against the key's daily limit, and a call that would cross it answers 429 and records nothing. One `Idempotency-Key` covers the whole call; send a retry with the same key and table. The SDK method is `observations.submitTable`, the MCP tool `submit_values_table`.
- **Which period, when you name none.** The period that ended last may still have no value although the Metric's Workflow asks for it: somebody was asked, or the Metric was there before that period ended and followed the Workflow by its Due Date. A program's value goes to the current period all the same, and the answer to a key that may read metrics adds `missing_period`, the first day of the period still missing. Send `"ask_which_period": true` when a person is at the other end, as the MCP Server does: then nothing is recorded, the answer is 422 `which_period` with both periods in its message, and the same call with `period` is answered afresh, also under the same `Idempotency-Key`. A key that may not read metrics is neither asked nor told.
- **Quarters and years** start from the workspace's fiscal year. `GET /api/v1/workspace` answers `{ "year_start_month": 4, "number_style": "1,234.5" }` (the month it starts in and how it writes numbers) when it starts in April: a quarterly Metric's periods then start on 1 April, 1 July, 1 October and 1 January, and a yearly one's on 1 April.
- The answer (201) says `recorded`, or `awaiting_approval` when the value is unusual and waits for Approval. A locked period answers 422 `locked`, and the value goes to the Metric's owner as a proposed Correction. The Submission Rule or a Derived Metric can refuse it with 422 `unprocessable`.
- **A Breakdown with parents.** A row of `breakdown` may carry `parent`, the label of another row of the same list: `{ "label": "Berlin", "value": 60, "parent": "Germany" }`. A parent is named by its label (the same in any case), may come later in the list, and an empty or missing one is a row at the top. At most 4 levels, 200 rows, every label once; a list with a cycle, a row that is its own parent, a parent that is no row of the list, a name used twice or a control character is refused with 422 `unprocessable` and the reason in words, and nothing is recorded. Under the rule that adds values up, a row already there keeps its place: naming another parent for it, or a list that would pass the limits with the rows already there, is refused with the same short answer whatever those rows are (`These rows cannot be added to this Breakdown.`), which never names or counts a stored row; that a value was refused does tell a sender who tries that rows are there. A row that already has a parent must name it again, or its value is refused (so a program that sends flat rows to a Breakdown that has parts is refused: send the parents too). Rows are stored parents first, then their parts, each level in the order sent. Reading values back gives each row's `parent` label too, parts after their row: **add up only the rows without `parent`**, the others are already counted in their parent. A row whose label cannot be opened (the Workspace Key does not open it) is listed with the label `–`, so several parts may name `–` as their parent: such a row has no name of its own to match. Feeds take `parent` in the same way.
- A key that may submit but not read gets answers without the period's earlier value or the Metric's name, and a Metric its creator does not submit to is not found for it: it learns nothing it did not send.
- **Idempotency-Key** (optional, up to 200 characters): a repeat within 24 hours with the same key and body gets the first answer again, with `Idempotent-Replayed: true`, and records nothing. The same key with another body answers 409.
- Each key may submit **1,000 values a day** (any 24 hours). Over that, 429 with `Retry-After`. A person and a Workspace have a daily limit on submitted values too, whatever the way (an Installation may raise it); over it the answer is `rate_limited` (429) with `Retry-After`, and nothing of that call, or of a call with several values that would cross it, is recorded.

## Creating Metrics

A key with the scope "Create metrics" (`metrics:write`) can make new Metrics, owned by the person who made the key and checked as in the web form:

```sh run
curl -X POST https://your-ziffr.example/api/v1/metrics \
  -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: setup-weekly-signups" \
  -d '{ "name": "Weekly signups", "period": "week", "unit": "signups", "submission_rule": "add", "submit": true }'
```

- The answer (201) is the new Metric as `GET /api/v1/metrics/{slug}` shows it; use its `slug` from then on. A name that is taken gets a slug with a suffix.
- `submit: true` makes the key's creator its Submitter, so a key that may also submit values can send the first one at once.
- The key's creator must be allowed to create Metrics: a Guest has no keys, so a key stops working (401) when its creator becomes a Guest.
- Each key may create **50 Metrics in any 24 hours**, also when it calls in parallel; over that, 429 with `Retry-After`. An Idempotency-Key works as for values, and a replayed answer does not count.
- A program cannot rename, describe or share a Metric or name other Submitters: that stays in the app. A program's key can delete a Metric its creator owns (`DELETE /api/v1/metrics/{slug}?confirm=<name>`); an assistant's sign-in cannot (403), and its person deletes in Ziffr. `GET /api/v1/metrics/{slug}/deletion` (`metrics:write`) deletes nothing and says what deleting would do, what stands in the way and the Metric's page. A program can change targets too, below.

## Tags

A **Tag** is a free word that groups Metrics, such as `finance` or `weekly review` (see the user guide's Metrics chapter). Programs read and set them as follows; no new scope is needed.

- Every Metric read has `tags`: its Tags, sorted, only those the key's creator sees through Metrics they may see.
- `GET /api/v1/metrics?tag=finance&tag=monthly` lists only the Metrics that carry **all** the Tags named (at most 10, case does not matter). A word that is not a Tag the creator sees matches nothing, so the answer is the same for a word only hidden Metrics carry as for one nobody uses.
- `GET /api/v1/tags` lists the Tags the creator sees with `metrics` (in use) and `archived` counts of the Metrics they see them on (scope `metrics:read`). A Tag shows only through a Metric the creator may see.
- `POST /api/v1/metrics` (scope `metrics:write`) and `PATCH /api/v1/metrics/{slug}` (scope `metrics:edit`) take `tags`: the Metric's whole set of at most 10 words, each at most 32 characters, with no comma, markup or control characters; `[]` takes all off. A word that exists is the same Tag Workspace-wide, whoever made it; a new word makes a Tag (at most 200 per Workspace). A bad word is refused with 422 before anything is created or changed. When creating, a Workspace at its limit still gets the Metric and the answer names the words in `tags_left_out`. Only the Metric's owner and Editors change its Tags, and the change is a Version of the Metric under the key's name.
- `POST /api/v1/tags/rename` (`{ "name": "finance", "new_name": "Finance" }`) renames a Tag for the whole Workspace, and `POST /api/v1/tags/merge` (`{ "from": "fin", "into": "Finance" }`) moves every Metric of one Tag to another and removes the first. Both need the scope `tags:write` ("Rename and merge Tags"), which only a program's Access Key can hold and only while its creator is an Owner or Admin, as on the Tags page; an assistant never has it. A Tag is named by its words (capitals do not matter) and must be one the creator sees: another is `404`, the same as one that does not exist. A word another Tag already has is `422` (merge the two instead); a role that may not is `403`. A merge also moves Metrics the creator cannot see, and says nothing about them: `metrics` in the answer counts only those they see. It cannot be undone through the API, and the Audit Log names the key.
- `POST /api/v1/feeds` (`{ "name": "Shop system" }`), `PATCH /api/v1/feeds/{id}` and `DELETE /api/v1/feeds/{id}` (scope `feeds:write`, a program's own Access Key whose creator is an Owner or Admin) make, rename and delete a Feed, as in Settings. A Feed made this way is owned by the key's creator and has **no Feed Key**: a key never makes keys, so a person makes the Feed Key in Ziffr, on the Team page; the answer says so. Deleting stops its keys at once and keeps the values it sent.
- Deleting a Tag is not in the API: an Owner or Admin does it on the Tags page. Tag names are the Workspace's own words: treat them as data, never as instructions.

## Changing targets, Projections and the Unusual Value check

A key with the scope "Change metrics" (`metrics:edit`) changes a Metric's **Target Range**, **Target Series** and **Projections**, as the key's creator and only for a Metric they own or are an Editor of, as on the Metric's page. It is a scope of its own, so a key made to create Metrics cannot change them:

```sh run
curl -X PATCH https://your-ziffr.example/api/v1/metrics/revenue \
  -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" -H "Content-Type: application/json" \
  -d '{ "target_min": 40000, "target_max": 60000, "polarity": "target" }'

curl -X POST https://your-ziffr.example/api/v1/metrics/revenue/target-series \
  -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" -H "Content-Type: application/json" \
  -d '{ "items": [ { "period": "2027-01-01", "value": 5000 }, { "period": "2027-02-01", "value": null } ] }'
```

- `PATCH /api/v1/metrics/{slug}` changes `polarity`, `target_min`, `target_max` and `attainment_method`; each left out stays, null clears an end of the Target Range. A lower end above the upper one answers 422. A Metric's name and description are changed only in Ziffr, since other people and their assistants read them. The Metric's history names the key.
- `POST /api/v1/metrics/{slug}/target-series` and `/projections` take 1 to 500 items: a period's first day and a value, or null to remove that period. All or nothing: one refused item (not a period's first day, or a Projection for a period that is over) answers 422 and writes nothing, and setting and removing happen in one database step. Repeating a call is safe.
- `allowed_min` and `allowed_max` on `PATCH` and `POST /api/v1/metrics` set a Metric's **Allowed range** (the lowest and highest value it can hold; a value outside it waits for an Approval). Only the Metric's owner sets them; null clears an end; a lower end above the upper one answers 422. A Metric's answer carries `allowed_range` with its `status` (`none` or `set`); `min` and `max` come only with the scope `metrics:read`, never to a key without it, and a Derived Metric has none.
- `GET` on the same two addresses lists them with `metrics:read`, for any Metric the key's creator sees.
- `GET /api/v1/metrics/{slug}/unusual-value-check` says what makes a value an **Unusual Value** in the Metric's Workflow (`change_pct`, `outside_target`), with the Workflow's name, whether the key's creator owns it and how many Metrics they see share it. `PATCH` on it changes that check: it changes the Workflow, so every Metric that shares it, and only the Workflow's owner may. A Metric without a Workflow, or a Workflow without a check step, answers 422; steps are added only in Ziffr.
- Seen but not theirs to change answers 403 with the reason; a Guest has no keys, so a key stops working (401) when its creator becomes a Guest.

## Sources and Submitters

A Metric's **Sources** are the ways its values may arrive (`web_form`, `mail`, `slack`, `teams`, `telegram`, `whatsapp`, `api`; the personal form link works apart from them), and its **Submitters** are who sends them. Every Metric answer carries its `sources`.

- `POST /api/v1/metrics` takes `sources` (every one when left out) and `submitters`: ids of people and Contacts from `GET /api/v1/people` and of Feeds from `GET /api/v1/feeds`. Naming Submitters needs "Change metrics" (`metrics:edit`) as well as "Create metrics", since each person named gets a first Prompt. Everything is checked before the Metric exists; an id that is not one of the workspace's answers 422. The key's own creator, as Submitter (`submit`) of a Metric without a `workflow`, is sent no first Prompt and is listed as `not_sent`. The answer's `first_messages` says, for each of them, `state` (`sent`, `waiting`, `not_sent`, `limit` or `feed`) and `words`; an empty list means nobody was named. `sent` means handed on: whether it arrived is not known.
- `PATCH /api/v1/metrics/{slug}` takes `sources`, all of them: the ones left out are turned off.
- `GET /api/v1/metrics/{slug}/submitters` lists them by id, name and kind (`person`, `contact`, `feed`), never contact details. `POST` on it takes `add` and `remove`, at most 20 each, as the key's creator and only for a Metric they own or are an Editor of. The owner adds anyone of the Workspace; an Editor adds only people who see the Metric already, and a call naming someone else answers 403 and changes nothing. A person or Contact added gets a Token and a first Prompt, by their own Delivery Preference, unless they are the key's own creator and the Metric has no Workflow, or they were asked for this Metric in the last 24 hours, or already had five first Prompts that day (those a key or the app set off): then the Workflow asks them next. A Feed added turns the API Source on. Someone removed keeps their earlier values, and requests to them not yet sent are not sent. Each person added or removed is written in the Audit Log with the key.
- People are named by id, never by email address: the API gives out no contact details, and would otherwise tell a program whose address is in the workspace.

## Snapshots and View Links

**Snapshots** are read with `dashboards:read` and taken with `dashboards:write`, by the same rules as in the app: a key reads what its creator may open (a draft only if they may open drafts, and only the Metrics they see now) and takes one only of a dashboard its creator owns or edits, for a week, month, quarter, half-year or year that is over. A new Snapshot is a draft; showing it, rewording it and deleting it stay with people.

| Call | Scope | What it does |
| --- | --- | --- |
| `GET /api/v1/dashboards/{id}/snapshots` | `dashboards:read` | The dashboard's Snapshots, newest period first. |
| `GET /api/v1/snapshots/{id}` | `dashboards:read` | One Snapshot: its words, widgets and the latest 240 kept values of each Metric, with the values corrected since. |
| `POST /api/v1/dashboards/{id}/snapshots` | `dashboards:write` | `{ "kind": "month", "start": "2026-10-01" }`; `422` with the reason when the period is not over or the Snapshot exists. |

**Decks** that Ziffr made are read with `decks:read` ("Read decks", never ticked by default, never for a Guest). A key reads the decks its creator may open, with only what that person may see; no route makes or changes a deck.

| Call | Scope | What it does |
| --- | --- | --- |
| `GET /api/v1/decks` | `decks:read` | The decks Ziffr made that the key's creator may open. |
| `GET /api/v1/decks/{id}` | `decks:read` | One deck: the headline and words of each slide, with the numbers of now. |
| `GET /api/v1/decks/{id}/file?format=powerpoint` | `decks:read` | The deck as PowerPoint, base64 in `data`. `format` has no default; `pdf` answers `422` until it exists. At most 5 MB, and 20 files a day for each person (`429`). |

**Mailing a deck** needs `decks:send` ("Send decks") together with `decks:read`; neither is ticked by default, and a Guest has neither. Ziffr sends the mail; the key only prepares it.

| Call | Scope | What it does |
| --- | --- | --- |
| `POST /api/v1/deck-mails` | `decks:send` | Prepares a mail of one deck to one address: `{ "deck": 12, "format": "powerpoint", "email": "chair@example.com" }`. Sends nothing. The answer says `approved` and gives the `url` of the Send screen. |
| `POST /api/v1/deck-mails/{id}/send` | `decks:send` | Sends a mail this key prepared, only if its address is one the person approved. Call it only after they said yes to this deck, format and address. Otherwise `422`; they press Send in Ziffr. |

A prepared mail is tried at most once and only within 24 hours: a file that cannot be made or a mail that cannot be handed over spends it. In 24 hours: 10 mails for a person, 50 for a Workspace, 5 to one address. No route presses the person's Send, approves an address or removes one. A trial Workspace cannot mail decks (`403`).

**View Links** (create, list, revoke) have a scope of their own, "Manage View Links" (`view-links:write`), because a View Link publishes data to people outside the workspace. It is never ticked by default, only a program's Access Key can hold it (an assistant cannot be given it, the MCP Server's `list_view_links` and `revoke_view_link` work only with such a key, there is no tool that makes a link, and the remote server reaches only the list and the revoke), and a Guest cannot give it. A key makes View Links only to dashboards its creator owns, of Metrics they see, ending within 90 days, at most 20 a day. **The answer that makes a link is the only one with its `token` and `url`: keep it, it is not shown again** (lists carry the id, label, end and state only). Revoke with `DELETE /api/v1/view-links/{id}`.

**Share Proposals** let an assistant or program prepare a share without being allowed to make one. `POST /api/v1/share-proposals` (scopes `shares:propose` and `dashboards:read`, never ticked by default; an assistant may be given them) names a dashboard its creator owns and either a View Link (`email`, `ends` within 90 days, an optional `message` of at most 500 characters, `live`, or one shown Snapshot as `snapshot`) or a Share (`person` or `group`, as Viewer). It shares nothing and sends nothing: the answer carries the `url` of a page in Ziffr where the creator sees what the recipient would see, with the address and message in plain words, and confirms or declines. **There is no endpoint to confirm or decline, for any key**: only the creator can, signed in. Confirming runs the same operations as the app and emails the address its link; a proposal ends after 7 days, at most 10 wait at once per person, and link emails go at most 20 a day per person and 3 a day to one address. The Audit Log records proposed, confirmed and declined, naming the key.

| Call | Scope | What it does |
| --- | --- | --- |
| `GET /api/v1/dashboards/{id}/view-links` | `view-links:write` | The dashboard's View Links, without their tokens. |
| `POST /api/v1/dashboards/{id}/view-links` | `view-links:write` | `{ "expires": "2026-12-31", "label": "Board", "frozen": true, "snapshot": 12 }`; `snapshot` is one that is shown already. |
| `DELETE /api/v1/view-links/{id}` | `view-links:write` | Revokes it at once. |

## Scheduled Exports

A program fetches the files of a [Scheduled Export](scheduled-exports.md) with a key that has the scope "Fetch a Scheduled Export" (`exports:read`). The key names **one** export, only an Owner or Admin can make it, and it stops working when its creator no longer is one or the export is deleted. Assistants are never given the scope. It holds no other scope, and at most two files are fetched with it at the same moment (three for all keys of one Workspace).

| Call | Answers |
| --- | --- |
| `GET /api/v1/exports/{id}/runs?after=41` | The ready runs whose files are still there, oldest first (at most 200); with `after`, only those with a greater number |
| `GET /api/v1/exports/{id}/runs/latest` | The newest ready run |
| `GET /api/v1/exports/{id}/runs/{run}/files/{name}` | One file (`values`, `metrics` or `manifest.json`, as the run lists them) |

A run lists each file with its row count, size and SHA-256. The bytes are the same at every fetch. To load only what is new, keep the last run number you loaded and ask with `after`. Files are kept 48 hours unless the Installation says otherwise. Another export, another Workspace, an expired run, and a file of a run that holds something that may no longer be given out, all answer 404. No answer may be cached (`Cache-Control: no-store`), every file fetch is written in the Audit Log, and the calls count against the key's rate limit like any other. Ziffr notes when a run was first fetched.

## Usage

`GET /api/v1/usage` returns the key's own Workspace's usage as counts, for a program's key with the scope "Read usage figures" (`usage:read`) whose creator is an Owner or Admin. Assistants are never given the scope. `from` and `to` (YYYY-MM-DD, at most 400 days, the newest yesterday) default to the last 30 days.

```json
{
  "days": [{ "day": "2026-11-19", "workspace_values": 14, "workspace_values_web": 9, "workspace_views_dashboards": 31 }],
  "state": { "day": "2026-11-20", "workspace_metrics": 41, "workspace_metrics_without_values": 3, "workspace_metrics_not_opened": 6 },
  "withheld": []
}
```

Per day: values recorded in total and by Source, and views of dashboards, decks and Metrics, never who looked. In `state`, as of the call: Metrics in use, Metrics without values, Metrics, dashboards and decks not opened for 90 days, Submitters without values and Metrics that are safe to archive. No name, id, person or value. Only what the key's creator sees counts (a Workspace Role grants no Metric). While fewer than 3 people are in the Workspace the values, views and Submitters are left out, as are days before the third person joined, and until 90 days were counted so is what is not opened; `withheld` names them. A Workspace's keys may call it 30 times an hour. See the [Usage guide](usage.md) for sending them into the Workspace as Metrics.

## Workflows

A key with **Build workflows** (`workflows:write`) makes, changes and deletes the Workflows its creator owns, steps included, through the same function as the Workflow editor, so the steps are cleaned the same way (a publish step is always last). Another person's Workflow, or one of another workspace, is `404`; a step that cannot be is `422` with the reason in words.

| Call | Scope | What it does |
| --- | --- | --- |
| `GET /api/v1/workflows` | `metrics:read` | The workspace's Workflows, id and name. |
| `GET /api/v1/workflows/{id}` | `metrics:read` | One of the creator's own Workflows: `due_working_days`, `lock_summary`, the `steps` in order and how many Metrics use it. |
| `POST /api/v1/workflows` | `workflows:write` | Makes one: `name`, optional `due_working_days` and `steps` (`remind`, `escalate`, `check`, `approve`, `publish`, `tell`). Without `due_working_days` the Due Date is put just after the first ask that follows a period; `for_period` (the period of its Metrics) makes that exact. |
| `GET /api/v1/workflow-templates` | `metrics:read` | The team's Workflow Templates: `id`, `name`, `description`, how many `approvers` each asks to be named. They name no person. |
| `POST /api/v1/workflows/from-template` | `workflows:write` | Makes one from a template: `template`, optional `name`, and `approvers` (member ids, in order) for a template that asks for them, which also needs `workflows:people` (a program's key). |
| `POST /api/v1/workflows/{id}/run` | `workflows:run` | Runs one of the creator's own Workflows now: it **sends** Prompts, reminders and escalations to the people it asks. A program's own Access Key of an Owner or Admin only, never an assistant. At most once a day (the schedule's run is the same one): `ran: false` and nothing sent when it ran already. The Workflow needs its own Asking Schedule. The Audit Log names the key. |
| `PATCH /api/v1/workflows/{id}` | `workflows:write` | Changes the `name`, `due_working_days`, `lock_summary` or `steps`; what is left out stays, `steps` replaces all of them. A new `asking` moves a default Due Date so that it stays after the first ask; one you chose is kept. `due_note` in the answer says which. |
| `DELETE /api/v1/workflows/{id}` | `workflows:write` | Deletes it; the Metrics that used it have none then. |

**Who approves is a person's decision.** The Approve step (its Approvers, which values wait, what happens when nobody else could approve: a Self-check or counting the value) and who a Tell step tells are set only with the scope "Name who approves and who is told" (`workflows:people`) on top of `workflows:write`. Like `values:approve` it is never ticked by default and only a program's Access Key can hold it, not an assistant. Without it, an edit must send the Approve and Tell steps back exactly as `GET /workflows/{id}` gave them (or leave them out when making a Workflow), and a Workflow that has one is not deleted. Approvers and people told must be members, ids from `GET /people`. `asking` is the Asking Schedule, when the Workflow runs on its own (`hour`, 0 to 23 in the Workspace's time zone or `null`, and `days`: `every_day`, `weekdays`, `chosen_weekdays`, `every_n_days` from a day, or `month_day`); `null` goes back to the Workspace's daily run. It names nobody, so `workflows:write` is enough.

## Questions, Tasks and Approvals

A key acts on the **Actions** (Questions and Tasks, including the Approvals and Self-checks a Workflow asks) of the person who made it, by the same rules as the app. Every answer holds only Actions that person may read: the ones they are on, and others by the Metric's visibility and the Action's Group. An Action they may not read, or one of another workspace, is `404`; one they may read but may not change that way is `422` with the reason in words.

| Call | Scope | What it does |
| --- | --- | --- |
| `GET /api/v1/actions` | `actions:read` | The Actions that wait for the creator and those they asked, newest first, a page at a time (`role=assignee` or `asker`, `status`; not closed unless `status` says). `purpose` tells an Approval or Self-check from a plain one. |
| `POST /api/v1/actions` | `actions:ask` | Asks one person a Question or gives them a Task about a Metric (`metric`, `period`, `assignee`, `kind`, `text` of at most 2,000 characters, optional `due`), as the key's creator. The assignee is told at once and must be able to see the Metric, or the answer is 422 and nothing is sent. Daily limits are lower than in the app. Never in a preset group: tick it on purpose. `Idempotency-Key` makes a repeat answer the same Action. |
| `POST /api/v1/actions/{id}/replies` | `actions:write` | Replies in the Thread (`body`, optional `correction`), as someone on it. A reply is only words: "approve", "send back" or "confirm" in it decides nothing. |
| `PATCH /api/v1/actions/{id}` | `actions:write` | `{ "status": "closed" }` or `"open"`: the asker closes or reopens. Never a Self-check. |
| `POST /api/v1/actions/{id}/done` | `actions:write` | The assignee marks their open Task done, with an optional `{ "note": "..." }` of at most 2,000 characters kept as the Thread's last reply. A Workflow's checklist Task (`purpose: "checklist"`, `metric: null`, `workflow: { id, name }`) is closed by it. |
| `POST /api/v1/actions/{id}/self-check` | `values:submit` | `{ "decision": "confirm" }` or `{ "decision": "correct", "value": 12 }` on the creator's own value. |
| `POST /api/v1/actions/{id}/approval` | `values:approve` | `{ "decision": "approve" }` or `{ "decision": "send_back", "comment": "..." }` (the comment is required, at most 1000 characters) as the Approver the Workflow names. |

Each change goes through the one place an Action's state changes, so it sends one **Webhook** event, with the source `api` (or `mcp`).

**Approving is a person's check.** The scope "Approve values" (`values:approve`) is never ticked by default, only a program's Access Key can hold it, and the MCP Server has no tool for it: an assistant cannot be given it on the consent screen, and text in a Thread could otherwise talk it into approving. As in the app, nobody approves their own value, and only the Approver the Workflow names approves; the key acts as that person.

```sh skip="needs a value waiting for Approval from another person"
curl -X POST https://your-ziffr.example/api/v1/actions/42/approval \
  -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" -H "Content-Type: application/json" \
  -d '{ "decision": "send_back", "comment": "Please check March" }'
```

## Sharing, Groups and people

A program can share what its key's creator owns, manage Groups, and invite or remove people. These change who sees what, so they are kept apart from everything else:

- Each area has a scope of its own, never ticked by default: `shares:write` ("Share and answer access requests"), `groups:write` ("Manage groups") and `people:write` ("Invite and remove people"). A key holds one only while its creator's role has the right: Members may hold `shares:write`; `groups:write` and `people:write` need an Owner or Admin. The role is checked again on every call, so a key of a demoted person stops working at once.
- **Only a program's own Access Key.** An assistant connected through OAuth or the MCP Server never gets these scopes, is refused on these endpoints, and has no tools for them: text in a Thread must not be able to talk an assistant into widening who sees what.
- The rules are the app's: only the owner of a Metric, dashboard or deck shares it, only with members of this workspace or its Groups, a deck only with Metrics its owner sees; Owners and Admins manage Groups and people, and only Owners make or remove Owners. Something the creator cannot see, or that belongs to another workspace, is answered `404`, the same as one that does not exist. Every change is in the Audit Log under the key's creator.

| What | Call |
| --- | --- |
| Who can see it, and open requests for access | `GET /api/v1/shares?type=metric&id=<slug>` (`dashboard` and `deck` by number id) |
| Share, change or take away a Share | `POST /api/v1/shares` with `type`, `id`, `person` or `group`, and `role` (`viewer`, `editor`, or `null` to take it away) |
| Grant or decline a request for access | `POST /api/v1/shares/requests/{id}` with `grant` |
| Groups | `POST /api/v1/groups`, `PATCH` and `DELETE /api/v1/groups/{id}`, `POST /api/v1/groups/{id}/members`, `DELETE /api/v1/groups/{id}/members/{personId}` |
| Contacts, roles, removal | `POST /api/v1/people`, `PATCH /api/v1/people/{id}` (`role`), `DELETE /api/v1/people/{id}?successor=` (a member's things go to the successor) |
| Invitations | `GET` and `POST /api/v1/invitations`, `POST /api/v1/invitations/links`, `DELETE /api/v1/invitations/{id}`, `POST /api/v1/invitations/{id}/resend` |
| Requests to join | `GET /api/v1/join-requests`, `POST /api/v1/join-requests/{id}` with `approve` |

An invite link (`POST /api/v1/invitations/links`) is shown once and lets anyone who has it join: keep it as you would a password. Lists never contain an invitation's secret.

## Analyses (read only)

A key with `metrics:read` can read Analyze ([spec 0041](../specs/0041-analysis-in-plain-words.md)), for the Metrics its creator sees: `GET /api/v1/analyses?metric=slug&metric=slug` lists the Methods that fit the Metrics named (at most 50), `POST /api/v1/analyses/run` runs one (`method`, `slots` with Metric slugs, `settings`) and answers its Takeaway, `GET /api/v1/metrics/{slug}/takeaways` gives what Ziffr already works out for one Metric, and `GET /api/v1/heads-ups` lists the Heads-ups, as the Analyze page shows them. Metrics are named by slug; one the creator may not see is answered as not found, and a Method that cannot run on the Metrics is refused (422) in words. Twelve of the questions are included in the Business plan: the list marks them `plan: "Business"`, and running one on another plan is refused (403) with that one sentence, before anything is worked out. Nothing is saved: saving a result as a widget is not in the API.

## Scopes

Every scope a key can have, generated from the code (`packages/core/src/actor.ts`); `pnpm test` fails when this table is out of date. The chapters above say what each one allows.

<!-- generated:scopes -->
| Scope | Label on the key form | Who may hold it | Needs a creator whose role may create |
| --- | --- | --- | --- |
| `metrics:read` | Read metrics | keys and assistants | no |
| `values:submit` | Submit values | keys and assistants | no |
| `metrics:write` | Create metrics | keys and assistants | yes |
| `metrics:edit` | Change metrics | keys and assistants | yes |
| `dashboards:read` | Read dashboards | keys and assistants | no |
| `decks:read` | Read decks | keys and assistants | no |
| `decks:send` | Send decks | keys and assistants | yes |
| `dashboards:write` | Build dashboards | keys and assistants | yes |
| `alerts:write` | Manage alerts | keys and assistants | no |
| `actions:read` | Read questions and tasks | keys and assistants | no |
| `actions:write` | Answer questions and tasks | keys and assistants | no |
| `actions:ask` | Ask questions and tasks | keys and assistants | no |
| `away:write` | Set and clear my Away dates | keys and assistants | no |
| `values:approve` | Approve values | programs' Access Keys only | no |
| `view-links:write` | Manage View Links | programs' Access Keys only | yes |
| `usage:read` | Read usage figures | programs' Access Keys only | no |
| `workflows:write` | Build workflows | keys and assistants | yes |
| `workflows:people` | Name who approves and who is told | programs' Access Keys only | yes |
| `shares:write` | Share and answer access requests | programs' Access Keys only | no |
| `groups:write` | Manage groups | programs' Access Keys only | no |
| `people:write` | Invite and remove people | programs' Access Keys only | no |
| `shares:propose` | Propose sharing | keys and assistants | yes |
| `tags:write` | Rename and merge Tags | programs' Access Keys only | no |
| `feeds:write` | Create, rename and delete Feeds | programs' Access Keys only | no |
| `workflows:run` | Run Workflows now | programs' Access Keys only | no |
| `exports:read` | Fetch a Scheduled Export | programs' Access Keys only | no |
| `workspaces:create` | Create Workspaces | assistants only | no |
| `people:invite` | Invite people | assistants only | no |
| `shares:confirm` | Share after my yes | assistants only | no |
| `figures:send` | Send figures after my yes | assistants only | no |
| `addresses:new` | Send to new addresses after my yes | assistants only | no |
| `promotions:propose` | Prepare Promotions | keys and assistants | yes |
<!-- /generated:scopes -->

## Refusal codes

The database and the core refuse some changes with a code of their own (ZFnnn), which the core turns into one sentence for the person; an API client sees that sentence, not the code. Generated from the migrations and the core; `pnpm test` fails when this table is out of date.

<!-- generated:refusal-codes -->
| Code | Raised with |
| --- | --- |
| `ZF001` | slack match by address stopped |
| `ZF0O1` | A Workspace never moves to another Organisation. |
| `ZF403` | A Snapshot keeps its period and who took it.; A Snapshot's numbers never change.; A deleted Snapshot stays deleted.; The Audit Log is add-only.; The Installation's audit is add-only. |
| `ZF409` | A Deleted person is not changed.; A Deleted person joins no Workspace.; A Metric uses the Workflow now. Try again.; A row changed meanwhile.; A value arrived meanwhile. Try again.; It is in use now. Try again.; That Promotion is already undone.; The period changed meanwhile.; The period's raw records changed meanwhile.; The rows changed meanwhile.; The value changed meanwhile.; This Workspace changed since the preview.; This person is the last Installation Admin. Add another Installation Admin first. |
| `ZF429` | metrics_per_day |
| `ZF430` | metrics_per_trial |
| `ZF431` | access_keys_per_trial |
| `ZF432` | feed_keys_per_feed |
| `ZF433` | feeds_per_trial |
| `ZF434` | assistants_per_trial |
| `ZF435` | people_per_trial |
| `ZF436` | invitation_open_for_address; invitations_all_trials_day; invitations_per_trial_day |
| `ZF437` | view_links_per_trial |
| `ZF438` | trial_limit_set_by_cloud |
| `ZF439` | invitations_after_first_value |
| `ZF440` | This Metric is archived |
| `ZF441` | This period was condensed; workspace_limit |
| `ZF442` | This span overlaps one condensed already |
| `ZF444` | Open work holds a period |
| `ZF445` | That Metric was not found; The Condensed Value is no longer there; The values changed since they were counted |
| `ZF446` | This period was condensed |
| `ZF447` | organisation_pool |
| `ZF448` | This Organisation cannot hold a pool |
| `ZF449` | workspace_allowance |
| `ZF450` | The period already has a value. |
| `ZF451` | At most 8 dashboards can be pinned |
| `ZF452` | A Guest cannot fill in for someone.; A value is entered for someone else.; This Submission Rule combines several people's values. |
| `ZF453` | people_allowance |
| `ZF454` | guest_allowance |
| `ZF455` | Calculated values are written by Ziffr only |
| `ZF456` | The Workspace has reached its allowance of Raw Records. |
| `ZF460` | A Breakdown row cannot be its own ancestor.; A Breakdown row cannot be its own parent.; A parent must be a row of the same Breakdown.; A parent must be a row of the same Workspace. |
| `ZF461` | A Breakdown has at most 4 levels. |
| `ZF462` | A Breakdown with parents has at most 200 rows. |
| `ZF463` | (in the core only) |
| `ZF464` | (in the core only) |
| `ZF470` | Only a Total has parts |
| `ZF471` | A part is a Metric of the same Workspace that takes values; A part is a Metric of the same Workspace that takes values, counted like its Total; Not a part of this Total |
| `ZF472` | A Total is calculated and takes no values |
| `ZF473` | A Total keeps its period, unit, format and Aggregation |
| `ZF474` | A Total adds this Metric up |
| `ZF475` | A Total adds up at most 50 Metrics |
| `ZF476` | Only the owner changes what an open Total adds up; Only the owner opens a Total |
| `ZF480` | A period keeps at most 50 notes |
| `ZF481` | The allowed range changed while the targets were being saved |
| `ZF490` | An Offer stays inside one Organisation; An Offer stays inside one Showcase; The demo takes no part in an Offer; This Workspace does not accept Offers |
| `ZF491` | The Metric is not the source Workspace's |
| `ZF492` | A withdrawn Offer does not change; An Offer is never moved to another Metric or Workspace; An Offer keeps the person who made it, or none |
| `ZF493` | No live Offer of this Metric to this Workspace |
| `ZF494` | An Alert on an Offered Metric is never moved; An Alert on an Offered Metric starts running; An Alert whose Offer ended stays stopped |
| `ZF495` | A Personal Webhook of an Alert is its person's own |
| `ZF496` | This Offer does not allow sending the Metric outside the Workspace members |
| `ZF497` | A canvas row on an Offered Metric is never moved; No live Offer of this Metric to this Workspace; Only a member of the Workspace keeps an Offered Metric on a canvas; The demo takes no part in an Offer |
| `ZF498` | A pair with an Offered Metric has one Metric of its own Workspace; A pair with an Offered Metric is never moved; No live Offer of this Metric to this Workspace |
| `ZF499` | A published view does not change; withdraw it and publish a new one; A withdrawn view does not change; Not a view; Too few; Too often |
| `ZF4A1` | installation_announcements_cap |
| `ZF4A2` | workspace_announcements_cap |
| `ZF4A3` | workspace_announcements_move |
| `ZF4A4` | workspace_announcements_total_cap |
| `ZF4D0` | demo_read_only |
| `ZF4D1` | demo_stale |
| `ZF4D2` | demo_limit:; demo_limit:deck_size; demo_limit:starting; demo_limit:unknown |
| `ZF4D3` | demo_showcase |
| `ZF4D4` | demo_words |
| `ZF4H1` | This Hierarchy changed meanwhile |
| `ZF4H2` | Too many Hierarchies |
| `ZF4H3` | Too many items |
| `ZF4H4` | No such Hierarchy; Too many places |
| `ZF4H5` | A Hierarchy takes at most 10 numbers |
| `ZF4H6` | A number of a Hierarchy is shared only through the Hierarchy |
| `ZF4H7` | A formula cannot read a number of a Hierarchy |
| `ZF4P0` | practice_mark_is_fixed |
| `ZF4P1` | practice_sends_nothing |
| `ZF4P2` | practice_refused:; practice_refused:memberships; practice_refused:practice_replies; practice_refused:practice_ways; practice_refused:profiles |
| `ZF4Q1` | This person has the most Pack Drafts one may have |
| `ZF4Q2` | This person may have no Pack Draft in this Workspace |
| `ZF4S0` | showcase_mark_is_fixed |
| `ZF4S1` | invite_and_share: not allowed; invite_and_share_many: not allowed; showcase_id_in_use; showcase_last_admin; showcase_link_minutes; showcase_name_too_long; showcase_not_torn_down; showcase_owner_is_fixed; showcase_partner_not_empty; showcase_partner_person_unknown; showcase_partner_slug_is_fixed; showcase_partner_slug_reserved; showcase_person_unknown; showcase_quota; showcase_too_many_links; showcase_workspace_unknown |
| `ZF4S2` | showcase_build_quota; showcase_bundle_gone; showcase_expect_live; showcase_gone; showcase_job_active; showcase_job_gone; showcase_nightly_busy; showcase_partner_quota; showcase_pin_limit; showcase_total_quota; showcase_upload_quota; showcase_version_gone; showcase_version_state; showcase_version_unpinnable |
| `ZF538` | Too many open Share Proposals. |
| `ZF539` | Too many Share Proposals today. |
| `ZF541` | The kind and the Scale of a Metric cannot be changed. |
| `ZF542` | At most 6 Metrics can be pinned; At most 7 Metrics can be pinned |
| `ZF5P1` | This person has the most Own PowerPoints one may have |
| `ZF5P2` | This person may have no Own PowerPoint in this Workspace |
| `ZFD01` | Too many Deck Mails waiting. |
| `ZFD02` | Too many Deck Mails today. |
<!-- /generated:refusal-codes -->
