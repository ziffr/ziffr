# @ziffr/sdk

Call the [Ziffr](https://github.com/ziffr/ziffr) API from TypeScript or JavaScript: read the Metrics an Access Key may see and their values, and submit values. Use it when your own program should read your numbers or send them in.

MIT licensed, no dependencies, Node 20 or later (or any runtime with `fetch`).

## Make a first call

1. In Ziffr, open **Your settings → Access Keys** and create an Access Key. Give it **Read metrics**, and **Submit values** if your program records values. Copy the key: it is shown once.
2. Install the package:

```sh skip="installs a package"
npm install @ziffr/sdk
```

3. Call it:

```ts run
import { Ziffr } from "@ziffr/sdk";

const ziffr = new Ziffr({ url: "https://ziffr.example.com", accessKey: process.env.ZIFFR_ACCESS_KEY! });

for await (const metric of ziffr.metrics.all()) console.log(metric.slug, metric.name);

const { items } = await ziffr.observations.list("revenue", { from: "2026-01-01", to: "2026-03-01" });
console.log(items.map((o) => `${o.period}: ${o.value}`));

const result = await ziffr.observations.submit("orders", { value: 42 });
console.log(result.status); // "recorded", or "awaiting_approval" for an unusual value
```

## What the SDK handles for you

- **Pages for you.** Every list has `list({ limit, cursor })` for one page and `all()` to iterate over every item.
- **Waits out limits.** On a 429 it waits as long as the server's `Retry-After` says and tries again, up to `maxRetries` (default 3) and `maxRetryWait` seconds (default 60). A longer wait, such as the daily limit on values, throws at once. When Ziffr cannot be reached (a network error, or a 500, 502, 503 or 504), a GET and a submission with an idempotency key are tried again after 1, 2, 4 and 8 seconds, with the same bounds and `Retry-After` honoured; a call without a key, and a 400, 401, 403, 404 or 409, are never repeated. The one exception: a submission with a key that answers 409 `in_progress` (the first try is still running, for example after a proxy gave up on it) is asked again after `Retry-After`, or every 10 seconds, for up to 10 minutes.
- **Never makes a Metric twice.** `metrics.create` sends a fresh idempotency key too; it needs a key with "Create metrics", and the Metric belongs to the key's creator.
- **Never records a value twice.** Each `submit` sends a fresh idempotency key, so its own retries are safe. To make retries across runs of your program safe too, pass your own: `submit("orders", { value: 42 }, { idempotencyKey: "orders-2026-11" })`. A repeat with the same key and value gets the first answer back, with `replayed: true`.
- **One kind of error.** Every failure is a `ZiffrError` with the HTTP `status` and the API's stable `code` (`not_found`, `forbidden`, `locked`, `rate_limited`, and so on; `network` when Ziffr could not be reached).

A key sees exactly what the person who made it sees, no more. A Metric it may not see is `not_found`, the same as one that does not exist.

## Calls and their API endpoints

| Call | API |
| --- | --- |
| `metrics.list(options)`, `metrics.all()` | `GET /api/v1/metrics` (options include `archived`, `tag`, `includeHidden` for hidden Metrics and `includeCells` for Hierarchy cells) |
| `metrics.get(slug)` | `GET /api/v1/metrics/{slug}` |
| `metrics.create({ name, period, unit, submit, ... }, { idempotencyKey })` | `POST /api/v1/metrics` |
| `metrics.update(slug, { target_min, target_max, polarity, attainment_method })` | `PATCH /api/v1/metrics/{slug}` |
| `targetSeries.list(slug)`, `targetSeries.set(slug, [{ period, value }])` | `GET`, `POST /api/v1/metrics/{slug}/target-series` (value null removes a period) |
| `metrics.submitters(slug)`, `metrics.setSubmitters(slug, { add, remove })` | `GET`, `POST /api/v1/metrics/{slug}/submitters` (people and Contacts from `people`, Feeds from `feeds()`) |
| `feeds()` | `GET /api/v1/feeds`: live Feeds to name as Submitters |
| `metrics.unusualValueCheck(slug)`, `metrics.setUnusualValueCheck(slug, { change_pct, outside_target })` | `GET`, `PATCH /api/v1/metrics/{slug}/unusual-value-check`: the check step of the Metric's Workflow, shared by its Metrics |
| `projections.list(slug)`, `projections.set(slug, [{ period, value }])` | `GET`, `POST /api/v1/metrics/{slug}/projections` (the current period or later) |
| `matchMetrics(["kcal", "steps"])` | `POST /api/v1/metric-matches`: which of the Metrics the key's creator sends values to each set of words names, by name or Other Name (none, one or several to choose from); scopes `metrics:read` and `values:submit`; records nothing; where nothing matches, a key that also holds `metrics:write` may get `offer`, a new Metric to pass to `metrics.create` after the person's yes; an older Ziffr answers 404 |
| `observations.list(slug, { from, to, limit, cursor })`, `observations.all(slug, { from, to })` | `GET /api/v1/metrics/{slug}/observations` (each value carries `target_min`, `target_max` and `attainment`: the target that applied to its period and the Attainment in percent as the app shows it, null where there is none) |
| `observations.submit(slug, { value, period, breakdown }, { idempotencyKey })` | `POST /api/v1/metrics/{slug}/observations` (`period` is a first day or a `PeriodWord` such as `last_week`, listed in `PERIOD_WORDS`; with none the current one; `missing_period` names an earlier one still missing; `ask_which_period: true` throws `which_period` instead) |
| `observations.submitMany(items, { askWhichPeriod, idempotencyKey })` | `POST /api/v1/observations` (1 to 50 values of several Metrics, each `{ metric, value, period, note, breakdown }`, answered one by one in `results`: read them, a refused one throws nothing) |
| `observations.undo(slug, period, { idempotencyKey })` | `POST /api/v1/metrics/{slug}/observations/undo` (takes back the latest value this key sent for the period, within 24 hours; scope `values:submit`) |
| `idempotency.status(key)` | `GET /api/v1/idempotency/{key}`: what the key's own Idempotency-Key recorded: `state` (`running` or `done`), `items_total`, `items_done`, `results` and `updated_at`; no scope; an unknown, expired or another key's key throws `not_found`. After a lost connection send the same call again with the same key, or ask this; never make a new key for the same numbers. A 409 is `in_progress` (wait `retryAfter` seconds) or `idempotency_conflict` (the same key with another body) |
| `away.get()`, `away.set(start, end)`, `away.clear()` | `GET`, `POST`, `DELETE /api/v1/away`: the key's creator's own Away dates; scopes `actions:read` and `away:write` |
| `hierarchies()`, `hierarchyItem(itemId, { number, period })` | `GET /api/v1/hierarchies`, `GET /api/v1/hierarchies/items/{itemId}` |
| `workspace()` | `GET /api/v1/workspace`: the Workspace's `id` and `name`, the month the fiscal year starts in, where quarters and years begin, the Number Style, the time zone, the hour Workflows ask at, the week start and how the key's creator can be reached |
| `setups.check(file)` | `POST /api/v1/setups/check`: checks a Set-up File (`ziffr.setup/1`) and changes nothing; an Owner or Admin with `metrics:read` |
| `schedule({ from, to, person_id })` | `GET /api/v1/schedule`: what the key's creator has to do, overdue first, then by day; an Owner or Admin may name a teammate |
| `people.list(options)`, `people.all()` | `GET /api/v1/people` |
| `groups.list(options)`, `groups.all()` | `GET /api/v1/groups` |
| `actions.list(options)`, `actions.all(options)`, `actions.ask(input, options)` (scope `actions:ask`), `actions.reply(id, body, correction)`, `actions.close(id)`, `actions.reopen(id)`, `actions.done(id)`, `actions.confirm(id)`, `actions.correct(id, value)`, `actions.approve(id)`, `actions.sendBack(id, comment)` | `GET /api/v1/actions`, `POST .../replies`, `PATCH /api/v1/actions/{id}`, `POST .../done`, `POST .../self-check`, `POST .../approval`: the key's creator's own Questions and Tasks; scopes `actions:read`, `actions:write`, `values:submit` (Self-check) and `values:approve` (Approval, a program's key only) |
| `snapshots.list(dashboardId)`, `snapshots.get(id)`, `snapshots.take(dashboardId, { kind, start })` | `GET /api/v1/dashboards/{id}/snapshots`, `GET /api/v1/snapshots/{id}`, `POST /api/v1/dashboards/{id}/snapshots`: reading needs Read dashboards, taking Build dashboards |
| `viewLinks.list(dashboardId)`, `viewLinks.create(dashboardId, { expires, label, frozen, snapshot })`, `viewLinks.revoke(id)` | `GET`, `POST /api/v1/dashboards/{id}/view-links`, `DELETE /api/v1/view-links/{id}`: scope Manage View Links (`view-links:write`, a program's key only); `create` answers with the `token` and `url` once |
| `workflows.get(id)`, `workflows.create(input)`, `workflows.update(id, patch)`, `workflows.remove(id)` | `GET`, `PATCH`, `DELETE /api/v1/workflows/{id}`, `POST /api/v1/workflows`: the key's creator's own Workflows and their steps; reading needs Read metrics, the rest Build workflows, and an Approve or Tell step also Name who approves and who is told (programs' keys only) |
| `alerts.list({ metric })`, `alerts.create(input)`, `alerts.update(id, patch)`, `alerts.remove(id)` | `GET`, `POST /api/v1/alerts`, `PATCH`, `DELETE /api/v1/alerts/{id}`: the key's creator's own Alerts only; listing needs Read metrics, the rest Manage alerts |
| `shares.who(target)`, `shares.set(target, to, role)`, `shares.decide(id, grant)` | `GET`, `POST /api/v1/shares`, `POST /api/v1/shares/requests/{id}`: scope `shares:write` |
| `groups.create`, `rename`, `remove`, `addMember`, `removeMember` | `POST /api/v1/groups`, `PATCH`, `DELETE /api/v1/groups/{id}`, `/members`: scope `groups:write` |
| `people.addContact`, `setRole`, `remove`; `invitations.list`, `invite`, `link`, `revoke`, `resend`; `joinRequests.list`, `decide` | `/api/v1/people`, `/invitations`, `/join-requests`: scope `people:write` |
| `feed.get()`, `feed.metrics()`, `feed.submit(items)` | `GET /api/v1/feed`, `POST /api/v1/feed/observations`: a Feed Key; 1 to 500 items per batch |
| `observations.submitTable(table)` | `POST /api/v1/observations/table` |
| `thread(slug, period)` | `GET /api/v1/metrics/{slug}/thread` |
| `metrics.setup`, `metrics.deletion`, `metrics.delete`, `metrics.archive`, `metrics.restore`, `metrics.flow` | `/api/v1/metrics/{slug}` and below it (`/setup`, `/deletion`, `/flow`, `/archive`, `/restore`) |
| `dashboards.list`, `all`, `get`, `create`, `update`, `fromTemplate`, `addWidget`, `updateWidget`, `removeWidget`, `addFinding`, `updateFinding` | `/api/v1/dashboards` and below it |
| `decks.list`, `all`, `get`, `file(id, format)`, `deckMails.prepare`, `deckMails.send` | `/api/v1/decks`, `/api/v1/deck-mails` |
| `analyses.list`, `run`, `takeaways`, `headsUps` | `/api/v1/analyses`, `/api/v1/metrics/{slug}/takeaways`, `/api/v1/heads-ups` |
| `exports.runs`, `latest`, `file` | `/api/v1/exports/{id}/runs` |
| `tags()`, `shareProposals.create`, `usage()` | `/api/v1/tags`, `/api/v1/share-proposals`, `/api/v1/usage` |

Fields, limits and errors of each are in the [API reference](https://github.com/ziffr/ziffr/blob/main/docs/reference/api.md).

## Related

- [API guide](https://github.com/ziffr/ziffr/blob/main/docs/guides/api.md)
- [`@ziffr/mcp`](../mcp/README.md): the same numbers for an AI assistant.
