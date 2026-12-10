# 0105 Allowed range on a Metric

**Status:** draft. **Tracking issue:** #2512 (Spec: an allowed range on a Metric, lowest and highest value it can hold). No security review yet; the tickets marked Opus below are the review list. One independent Opus review of this spec is asked for by the issue before it is called done.

Written after the owner's decisions of 2026-12-10 (the issue and its two comments). It builds nothing. Builds on the Workflow engine (Approval, Unusual Value), spec 0030 (updating Packs), spec 0088 and 0100 (Offered Metrics), spec 0097 and 0098 (peer standing, Showcases) and the Pack format (`packages/pack`).

## Why

A Metric holds any number today. A score from 1 to 5 accepts a 7. A share accepts 130 %. A typo, a unit slip or a Feed with a broken column goes in as a value, and every Analysis then works on it. The owner wants two optional numbers on a Metric: the lowest and the highest value it can hold. Either may be empty. A value outside them is not refused and not silently accepted: it waits for Approval with the reason "outside the allowed range".

In plain words for the guide: "Set the lowest and the highest number this Metric can have, for example 1 and 5 for a score, or 0 and 100 for a share. A number outside them waits until someone approves it."

## What the code does today (checked on `main`, 2026-12-10, read only, nothing run)

- **One write funnel.** `takeValue` in `packages/core/src/submissions.ts` is called by `submitValue`, `submitCaptured` (Quick add, `capture.ts`) and `previewValue`. Callers: `api-submissions.ts` (also the batch and `api-value-table.ts`), `feeds.ts`, `paste-values.ts`, `capture.ts`, `prompt-reply.ts` (Slack, Teams, Telegram, WhatsApp, email replies), `form-submit.ts` (personal form link), `record-own-value.ts` (web form), `fill-in.ts`, `demo-channels.ts`, `pack-sample.ts`. Its stages in order: Workspace and Metric checks, Sources, breakdown, value reading, period, owner fill-in, condensed, Lock, Stand-in fill-in, Submission Rule, Import rule, daily limit (`value-admission.ts`), then the write (`record_value`), then `afterValue`.
- **Unusual Value and Approval are not in that funnel.** They run afterwards, in `workflow-engine.ts` (`onValue`, `judgeValue`). `metricCtx` returns null for a Metric without a Workflow: such a Metric gets no check and no Approval. With a Workflow, `unusualReasons` (`workflow-rules.ts`) says "up/down x % on <period>", "below target" or "above target"; an Import (`opts.imported`) skips it. With no earlier value, only the target check can fire, so a first "7" on a 1 to 5 score is not caught today.
- **Waiting is a state, and the value is recorded.** `period_states.state = 'approval'` (table from migration `20261113200000_workflows.sql`, check constraint on the state). The value is stored and shown "not approved yet" (`value-state.ts`). Readers that skip a not-final period: `alert-firing.ts`, `heads-ups.ts`, `dashboard-edition.ts`, `total-parts.ts`, `offered-metrics.ts`, `trial-end.ts`, `spreadsheet-links.ts`, `internal/approval-note.ts`. **Not checked:** whether the forecast, change point, before and after, correlation, usual range and What-if read a waiting value.
- **Who approves.** `approversFor` picks the step's named Approvers (never the submitter nor the person who entered it), else the Metric owner or Workflow owner who sees the Metric. A Feed alone cannot approve: the value waits with "nobody but the Feed that sent it can approve it". The Approval task is an Action tied to a Workflow step.
- **Duplicate logic.** `paste-values.ts` (`approvalFor`) re-implements the Unusual Value and Approval decision for the paste preview. It must change with the real check or the preview lies.
- **Ways to write a number that skip `takeValue`:** Corrections (`decideCorrection`, `writeCorrection` in `submissions.ts`, `replace-value.ts`, and `correctSelfCheck` at `workflow-engine.ts:794`), `undo-value.ts` (restores an earlier value), `workspace-import.ts` (restore, direct insert), `demo-role-packs.ts`, the SQL demo seed, test fixtures. A Derived Metric never receives values.
- **API answers.** A single value answers `recorded` or `awaiting_approval` (201); the batch (50 values a call) and the Feed batch give each item its own status `recorded`, `awaiting_approval`, `which_period` or `refused`. A held value therefore needs no new status. A key without `metrics:read` is told no reason today. Idempotency: `once(...)` in `api-submissions.ts`, table `api_idempotency`, 24 hours; an item an earlier call took keeps its stored result and is not run again (`resumedResults`).
- **Metric Description.** `MetricDescription` in `types.ts` carries `target_min`, `target_max`, unit, format, polarity. The target columns are sealed (`sealed-columns.ts`), versioned (`versions.ts`), exported (`workspace-export.ts`), carried by Packs (`metric-file.ts` `ziffr.metric/1` and `/2`, `pack-updates.ts` `CATALOG_FIELDS`), by Offered Metrics (`offered-metrics.ts`, `offered-overlay.ts`) and compared by `showcase-verify.ts`.
- **Percent is 0 to 100.** `docs/user-guide/10-metrics.md` (line 189) says a Percent Metric's values are numbers such as 12.5, not 0.125; a "%" typed on a non-percent Metric is refused, never divided by 100 (`types.ts`).
- **The forecast has no bounds on `main`.** PR #2510 (forecasts no longer show impossible values), still open, replaces a cut with a plain note ("The range goes below 0. Profit has never been below 0.").

## Decisions (owner, 2026-12-10)

Quoted from the issue and its comments, in short.

1. **A value outside the range asks for Approval.** It is recorded as waiting with the reason "outside the allowed range", like an Unusual Value. Neither refused nor silently accepted.
2. **No difference by way in.** The owner's understanding is that one function handles every value. This spec checks it: the answer is below, "The one-check answer".
3. **Values already recorded stay untouched** when a range is set or changed later. Optionally the Metric page shows how many recorded values lie outside the range now. Nothing is changed or hidden.
4. **A Derived Metric has no allowed range.**
5. **Invariant: an expected value cannot lie outside the allowed range.** A Target Range outside it is refused when it is set. The usual range is computed from values already inside. The forecast and What-if "likely between" are cut at the range. The invariants are stated as tests below.
6. **Percent is stored as 0 to 100.** An allowed range for a share is 0 to 100. It is not an automatic default for every Percent Metric: growth rates can be negative, and net retention, utilisation or attainment can exceed 100. A Pack sets 0 to 100 for shares that cannot leave it and nothing for the rest.
7. **An Import** (Feed, history backfill, paste, API batch) records the values that fit and holds the ones outside the range for Approval, and reports them. No difference by way in.

## The term

**Allowed range**: the lowest and the highest value a Metric can hold. Two optional numbers, set by the Metric Owner. Challenged against the glossary:

- not **Target Range** (what the owner wants; its _Avoid_ list says "limits", "expected range", so "limit" and "expected" are out);
- not **Limit** or **Workspace Limit** (a cap on a Workspace's use; "limit" names those only);
- not "bounds" or "threshold" (the _Avoid_ words of Target Range);
- not "usual range" (computed) or "likely between" (a forecast).

The words on screen are "Lowest allowed" and "Highest allowed". "Allowed range" is used for the pair.

## Expected, usual and allowed

Checked against the code (the Alert, Approval and first-value answers are the new facts).

| | What it says | Set or computed | Travels in a Pack | An Alert can use it | Approval can use it |
|---|---|---|---|---|---|
| **Allowed range** (new) | what the Metric CAN hold | set by the Metric Owner | no (see Packs) | no | yes: it is the reason to hold |
| **Target Range** | what the owner WANTS | set by the Owner | yes (5 of 13 Metrics in the SaaS metrics Pack have one) | yes (`alert-firing.ts`) | only through "outside target" in an Unusual Value |
| **Usual range** | what the Metric has USUALLY been | computed | no | no | no |
| **Unusual Value** | a big move against the previous period, or outside the Target | computed per value, a Workflow setting | no | no | yes: it is the Approval trigger |
| **Likely between** (forecast, What-if) | where the NEXT values land four times in five | computed | no | no | no |

Also decided or stated here:

- A Target Range outside the allowed range is **refused when set** (and an allowed range that would leave an existing Target outside is refused with the same words, naming the Target). Existing data where this already holds (none seen in the 14 Packs) is not repaired; it is reported.
- The Unusual Value check should use the allowed range **for the first value** (no history), so a first "7" on a 1 to 5 score is caught. This falls out of the design: the range check does not depend on history.
- Other Names are not carried in a Pack today either (ticket #2507, Other Names in Packs). The allowed range is a separate, smaller case of the same question and is handled here on its own.

## The one-check answer

Do all ways in share one check? **At the write, yes. At Approval, no.**

- Every way in a person or program records a number ends in `takeValue` (list above), including the preview. A range check placed in `takeValue` is passed by the web form, paste and table flows, the personal form link, Slack, Teams, Telegram, WhatsApp and email replies, Quick add, the API, SDK, MCP, Feeds, History backfill and the Filled-in Value.
- Unusual Value and Approval are **not** in that funnel. They run after the write, in the Workflow engine, only for a Metric with a Workflow, and skip Imports. Building the range hold on that engine would give a Metric without a Workflow no check, and Imports none. So the range check needs its own place in `takeValue`'s write stage and its own hold that does not need a Workflow.
- **Not through `takeValue`:** Corrections (including an Approver's or Self-check's "correct it"), Undo, Workspace restore, demo seed and fixtures. Decisions below.
- **A second copy:** the paste preview (`paste-values.ts`, `approvalFor`) decides "who would be asked" itself. It must call the shared range function, not copy it.

## Design

### Data

Two nullable numeric columns on `metrics`: `allowed_min`, `allowed_max`. Default null, null. Sealed like the target columns, and part of the Metric Description (so a change is a Version). A check constraint says min is not above max. A Derived Metric must have both null (checked in the core function and by a constraint). Where a Metric has a Unit and a period, the range is in the Metric's own unit; a change of unit does not convert it (the same as the Target Range today: stated in the guide).

Names: `allowed_min` and `allowed_max` in the database and API; `allowedMin` and `allowedMax` in the Pack format; "Lowest allowed" and "Highest allowed" on screen.

### The range function

A pure function in `packages/core` (`allowed-range.ts`): given the Metric's two ends and a number it answers `inside`, `below` or `above`, and a plain reason: "outside the allowed range". It is the only place that compares. `takeValue`, the paste preview, the table preview, `previewValue`, Corrections and the Target setter all call it. A guard test lists the files allowed to compare against `allowed_min` or `allowed_max` (as the `value-admission` guard does).

### The hold

In `takeValue`, after the Lock, Submission Rule and Import stages and before the daily limit, a value outside the range is written like any value and the period is set to `approval` with the note "outside the allowed range" in the same database step (one RPC, so a crash cannot leave the value recorded but not held). It works for a Metric without a Workflow. Where the Metric has a Workflow whose Approval step is also triggered (Unusual Value), the two reasons are joined in one task and one note.

- **Who is asked:** the Metric's Approvers, if it has any (the Workflow's Approval step, else a new per-Metric list is NOT introduced here); if it has none, the Metric Owner. A person never approves a value they entered themselves; if the Metric Owner entered it, the Workspace's Owners are asked. A Feed alone cannot approve; the value waits and the report names the Metric Owner.
- **Without a Workflow:** an Approval task for a Metric without a Workflow needs a place to live. Recommendation: reuse the Action with `purpose = 'approval'` with no step id, and have `approve` and `sendBack` accept it. This is the largest piece of work (ticket 3) and open question 1.
- **What a held value does:** it is in the record and shown "not approved yet" with the reason. Every reader that already skips not-final periods keeps doing so. An Approver who approves it makes it final; an Approver who sends it back or rejects it removes it from the record again (Undo to the earlier value), which keeps the history clean.
- **A Total and a Derived Metric** that read the Metric skip the held period as they do any not-final period today (`total-parts.ts`). Not checked for every Derived Metric formula (open question).

### Imports

An Import records the values that fit and holds the ones outside. The report says: how many recorded, how many waiting, which ones (period and value) and why ("outside the allowed range, lowest 1, highest 5"). Who is asked: the Metric's Approvers, else the Metric Owner, one task per Metric and import, not one per value (a long backfill must not send fifty messages).

- **Feed and API caller:** each held value gets the status `awaiting_approval` with a `reason` and a `detail`, never an error for the whole batch, so the other values are not lost or retried. Same shape for the table call. A new optional field `reason: "outside_allowed_range"` is added to the item result (add-only).
- **Visibility of the reason:** a key without `metrics:read` today is told no reason; for it the status is `awaiting_approval` without the numbers. The range is part of the Metric Description, so a key that may read the Metric gets the numbers in the detail.
- **Idempotency-Key:** a retried batch must not hold or record a value twice. The stored `awaiting_approval` progress item is replayed as it was (`resumedResults`), so it is not held again. A test proves this, including a retry after a crash between the write and the progress record.
- **Rejection:** an Approver who rejects a held value removes it; history stays clean and the Feed is not told again (it already has its answer).

### Corrections, Undo, restore

- A **Correction** (and an Approver's or Self-check's "correct it") is a way in of a number. Recommendation: check it with the same function; a corrected value outside the range is held like a first value.
- **Undo** restores an earlier value that was already allowed once: not checked.
- **Workspace restore** puts back what was exported: not checked (a range set later does not rewrite history); the import report counts values outside the range after the restore. Open question 2.

### Metric page and a later change of range

Setting or changing the range changes nothing recorded. The Metric page may show "3 recorded values are outside the allowed range" with the periods (optional, ticket 6). Nothing is hidden or marked on charts.

### Percent

0 to 100 is explicit and never a default. The Percent Metrics of every existing Pack and what they get:

| Pack | Metric | Range |
|---|---|---|
| Customer support | Customer satisfaction (csat), Reopen rate | 0 to 100 |
| Fulfilment | On-time delivery, Defect rate | 0 to 100 |
| Online shop | Conversion rate, Return rate | 0 to 100 |
| People | Absence rate | 0 to 100 |
| SaaS metrics | Churn rate (logo churn) | 0 to 100 |
| GitHub repository | Failed run share | 0 to 100 |
| Agency | Billable utilisation | none (overtime exceeds 100) |
| SaaS metrics | Net revenue retention | none, or lowest 0 only (open question 4) |
| People | Attrition rate; Sales: Win rate; Finance: Gross margin; Sales forecast: Commit share | none: Derived Metrics, or can be negative |
| People | Engagement (a unit-less score) | none until its scale is known |

Non-percent suggestions (separate opt-in step, not in the first release): counts and money that cannot be negative get lowest 0 only where the Pack author says so (orders, tickets); cash and profit never. A draft Pack in PR #2499 (Daily check-in) would give Mood 1 to 5. No existing Target Range lies outside 0 to 100. The Metric Catalog (`catalog_metrics`) has more percent Metrics; not yet read (see Not checked).

### Packs, the Marketplace and an installed Pack

- **Pack format:** a new add-only `ziffr.metric/3` (spec 0060 added /2 the same way) with `allowedMin` and `allowedMax`, the same `bound()` helper and limits as the Target. The `ziffr.metric/1` and `/2` files stay valid and read as "no range". The generated schemas under `docs/reference` are regenerated. The Pack check and the Marketplace publish check (`packages/pack/src/{run,marketplace-publish}.ts`) get a rule: min not above max, a Derived Metric carries none, and a Target Range must lie inside.
- **Does it travel?** Decision 5 of the issue's table says no for the Workspace's own choice; this spec proposes: a **Pack** may carry a range as a suggestion, installed as the Metric is made; the Workspace's own change afterwards is kept (as the Target Range is today). Open question 3.
- **Installed Pack:** an update must never silently change a person's Metric. `pack-updates.ts` already keeps an item "the Workspace changed" and shows the new version beside it. `allowed_min` and `allowed_max` are added to `CATALOG_FIELDS`; for a Metric made from an earlier version they appear as a proposed change that a person takes or leaves. No range is set by an update on its own.
- **Backfill** of the Packs' ranges onto existing Metrics is not a migration: it is the update step above, one release later than the column.
- **Marketplace and publishing (spec 0073):** the publisher's JSON, the download and the upload check use the same new format and rules.

### Offered Metrics

The Offered Metric projection (`offered-metrics.ts`, `offered-overlay.ts`) carries the Target today. Recommendation: the range travels read-only, so a receiving Workspace sees what the source's Metric can hold; the receiver cannot change it. Who may see it: whoever may see the Metric's description. The Showcase File check (`showcase-verify.ts`, `showcase-verify-compare.ts`, `showcase-compile.ts`) must compare it or drift is silent. For peer standing (spec 0097) the range is **not** a comparability condition (Unit, Common Period and polarity stay the only ones); a different range is not a reason to refuse a comparison. A far-off value is already a caution there.

### Methods and Takeaways

- **Forecast and What-if "likely between"** are cut at the allowed range. When the cut changes the printed range the Takeaway says so ("cut at the highest allowed, 100"). The note PR #2510 adds ("The range goes below 0") becomes this cut once the range exists; if the range is not set, #2510's note remains.
- **Usual range:** computed from values that are already inside (a held value is not final and is not read; a recorded value that is outside, kept by decision 3, is excluded from the usual range and the Takeaway says how many were left out).
- **Where the range must NOT change a result:** the correlation, change point, before and after, bridge, look-alike, distributions and track record are statistics of what happened. A value outside the range that was recorded stays in them, as decision 3 says nothing is hidden. The nightly check below proves a range no value touches changes no Method result.
- **Heads-ups and Takeaway wording:** a Heads-up for "outside the allowed range" is not new: the value is waiting, which already shows. No new Heads-up in the first release.

### Alerts, Targets and Attainment

An Alert fires on a final value only; a held value does not fire (`alert-firing.ts` skips not-final). Attainment and Target progress are unchanged. A Target Range outside the range is refused when set (above).

### Widgets, Dashboards, Snapshots, Decks, Release Lists, Reports

Axes and scales stay automatic. The range is **not** used to fix an axis in the first release (a chart of a 1 to 5 score would then show a flat line when values stay near 3; this is a later, optional choice). Snapshots keep their own copy of values and so are not affected by a later range.

## What changes where

| Area | Files (indicative) | Change |
|---|---|---|
| Data | new migration; `types.ts`, `sealed-columns.ts`, `metric-row.ts`, `metric-record.ts`, `versions.ts`, `version-history.ts` | two columns, sealed, in the Version select, constraint; `ziffr.demo_seed` on if the migration touches demo rows; classify both in `demo-words-columns.ts` as `other` |
| The check | new `allowed-range.ts`; `submissions.ts` (`takeValue`); `record_value` RPC step | compare and hold in the write step |
| Approval without a Workflow | `workflow-engine.ts` (`approve`, `sendBack`, `approversFor`), Action `purpose` | approval task for a Metric with no Workflow |
| Preview | `paste-values.ts` (`approvalFor`), `previewValue`, `api-value-table.ts` | call the shared function |
| Web form, personal form, paste, table | `record-own-value.ts`, `form-submit.ts`, `paste-values.ts`, form screens | field text, held notice, plain error words, 16 px field, 390 and 320 wide |
| Slack, Teams, Telegram, WhatsApp, email, Quick add | `prompt-reply.ts`, `capture.ts`, channel apps' text | reply says "waiting for approval: outside the allowed range (1 to 5)"; Combined Prompts read answers first, then each goes through `takeValue` |
| Prompts and Questions | `prompt-reply.ts` | an answer outside the range is held, not re-asked (decision 1); a note why |
| API, SDK, MCP, Feeds | `api-submissions.ts`, `feeds.ts`, `api-metrics.ts`, `apps/web/src/app/api/v1/schemas.ts`, `packages/sdk/src/index.ts`, `packages/mcp/src/server.ts`, `docs/guides/api.md`, `docs/reference/api.md`, OpenAPI file | `allowed_min`, `allowed_max` on create and update; item `reason`; MCP `submit_value` text for a held value (the tool already says an assistant cannot approve it); Feed templates and n8n, Make and Zapier templates mention the status |
| Workflows | `workflow-engine.ts`, `workflow-rules.ts` | reason joins Unusual Value reasons; Self-check, Locking and Corrections as above |
| Derived, Totals, Breakdowns | `derived-metrics.ts`, `total-parts.ts` | a Derived Metric refuses a range; a Total skips a held period |
| Targets, Alerts | `api-metrics.ts` (`inRange`), `metrics.ts`, `alerts.ts` | refuse a Target outside; unchanged firing |
| Analyses | `methods/*`, `takeaways/forecast.ts`, `what-if.ts`, `quantiles.ts` | cut the forecast; usual range from inside values; nightly invariant check |
| Workspace Export, Import, Backups | `workspace-export.ts`, `workspace-import.ts`, `packages/pack/src/workspace-export.ts`, `docs/reference/workspace-export.md` | export the range; import it (a version with no range reads as none); no check on restore |
| Offered Metrics, Showcases | `offered-metrics.ts`, `offered-overlay.ts`, `showcase-verify*.ts`, `showcase-compile.ts` | carry read-only; compare |
| Packs | `packages/pack/src/metric-file.ts`, `pack-export.ts`, `packs.ts`, `pack-updates.ts`, `pack-setup*.ts`, `pack-start.ts`, `pack-sample.ts`, `packs/*.pack.json`, `docs/reference/metric-3.schema.json` | `ziffr.metric/3`; export; update flow |
| Demo, sample, practice | `sample-data.ts`, `practice-fill.ts`, `demo-role-packs.ts`, `trial-seed.ts`, demo seed SQL | sample values stay inside any range set; one demo Metric with a held value (so the screen has an example) |
| Screens | `metrics/[slug]/edit-details.tsx`, `metrics/new/*`, Metric page | two fields in the Metric's form; the optional "n outside" line |
| Docs | `docs/user-guide/10-metrics.md` (and the chapters for Approval and Feeds), `docs/guides/methods.md`, `docs/guides/api.md`, `GLOSSARY.md`, `.changeset/` | text; release note for each shipping ticket |

## Terms (to go into `GLOSSARY.md`, rule 1)

This change adds the entry **Allowed range** next to **Target Range** in `GLOSSARY.md` (done in this change), with _Avoid_: Limit, bounds, threshold, valid range. The two entries point at each other. At build time (ticket 1) the Metric Description entry lists the new parts and the **Approval** entry says a value can wait for a reason other than a Workflow step.

## Risks (the review list)

1. **Approval exists only in a Workflow.** The hold for a Metric without one needs a new Approval path (largest piece; Opus review).
2. **A held value is recorded.** It can reach an Analysis, a Total or a Derived Metric unless every reader skips not-final periods. Eight readers do; the Methods were not checked.
3. **The paste preview diverges** from the real check unless it calls the shared function.
4. **Corrections, Undo and restore bypass `takeValue`.** A bypass is a silent way past the range.
5. **The reason can leak the range** to a key without read rights.
6. **A range change on a Metric whose Target lies outside it** must be refused with the Target named.
7. **The Pack update flow** could change a person's Metric if `CATALOG_FIELDS` is extended without the "kept as changed" rule.
8. **Showcase verify drift** (a range not compared).
9. **#2510's note** becomes a cut: two changes touch the same Takeaway words; order them.
10. **Idempotency:** a retry between the write and the stored progress must not hold twice.
11. **Many held values** (a bad backfill) must be one task, one message.

## Tests

### Way in by outcome

Each way in is tested for: inside (recorded), outside below (held), outside above (held), no range (recorded), both ends empty, equal ends, a Metric with a Workflow, without one, an Import, and a retry. Ways in: web form, paste (live and as history), table, personal form link, View Link where it records, Slack, Teams, Telegram, WhatsApp, email reply, Quick add, Combined Prompt, API (single, batch, table), SDK, MCP, Feed, Filled-in Value, Stand-in fill-in, Correction, Approver's correction, Self-check correction. Outcome columns: status shown, period state, task created and for whom, note words, Idempotency replay, no second task.

### Invariants as tests

- A Target Range outside the allowed range is refused, in both orders (setting the Target, then the range).
- The usual range never contains a value outside the allowed range.
- The forecast's and What-if's "likely between" lie inside the allowed range, always.
- A Derived Metric cannot hold a range.
- A range change leaves every recorded value and every Snapshot as it was.

### Existing tests that change

`checklist-tasks.db.test.ts` (every reader of `actions`, if the Approval task is a new Action), the sealed-columns guard, `demo-showcase.db.test.ts` (column classification), the Pack schema and Pack check tests, `showcase-verify` tests, the API schema and OpenAPI guard tests, `practice-ways-out.test.ts` and `error-words.test.ts` (new words), and `forecast-bounds.test.ts` if #2510 has merged. A guard test for "only `allowed-range.ts` compares".

### Nightly check

A check that sets a range **no recorded value touches** on every Metric of the demo Workspace and runs every Method: no result changes. A second run sets a range that does cut: only the forecast and What-if change, and only by the cut.

## Not in this spec

Fixing a chart axis to the range. A range on a Derived Metric. A range per period or per breakdown row. Machine-suggested ranges from history ("typical history" was named in spec 0077 as later work). A range as a comparability condition. Hiding or marking recorded values outside the range. Automatic 0 to 100 for Percent.

## What was NOT checked

- Whether the forecast, change point, before and after, correlation, usual range and What-if read a value waiting for Approval.
- The paste preview beyond `approvalFor`; the exact replies of `prompt-reply.ts` and `capture.ts`; Slack and Teams app text.
- `packages/mcp/src/server.ts` beyond the `submit_value` hint; the OpenAPI file generation.
- Axis, scale and colour assumptions in widgets, Decks, Release Lists and Reports.
- The Metric Catalog (`catalog_metrics`) and its Percent Metrics; the draft Packs of PR #2499.
- Whether any Derived Metric formula can read a held Metric's value.
- The database: no migration or RPC was read in full (`record_value`, `undo_value`); the constraint on `period_states.state` was read.
- Offered Metric pages (PR #2526, #2527) and Calculated Metrics over offered (PR #2521) are open and were not read.
- Nothing was run: no test, no browser, no database.

## Owner questions (not settled)

1. **Approval without a Workflow.** Recommend one shared approval path (an Action with purpose `approval`, no step). The alternative, requiring a Workflow to use a range, is simpler but hides the feature from the Metrics that need it most.
2. **Corrections and restore.** Recommend: check a Correction (hold it like a first value), skip Undo and Workspace restore (report only).
3. **Does a Pack carry the range?** Recommend yes as a suggestion; the Workspace's own change is kept on update.
4. **Net revenue retention:** no range, or lowest 0?
5. **Offered Metrics:** recommend the range travels, read-only.
6. **Peer standing:** recommend the range is not a comparability condition.
7. **The reason wording for a key without read rights:** recommend status only, no numbers.
8. **Held value and a Derived Metric or Total:** recommend skip (as now).

## Tickets (not opened)

Estimates are agent time, measured from recent builds. Each ticket ships behind a switch that is off until the last one.

1. **Columns, the function, Metric Description** (sealed, Version, export, API create and update, Target refusal, Derived refusal, glossary): about 1.5 hours. Safe alone; nothing checks yet.
2. **Pack format `ziffr.metric/3`, schemas, Pack checks, Marketplace and publishing checks:** about 1.5 hours. Safe alone.
3. **The hold in `takeValue` with Approval without a Workflow, Approvers, one task per Import, the RPC step** (Opus review): about 3 hours. The risky one.
4. **Every way in: reply words, forms, paste preview, API and Feed items, MCP text, Idempotency replay, Corrections:** about 2.5 hours.
5. **Analyses: forecast cut (after #2510), usual range, What-if, the nightly check:** about 2 hours.
6. **Metric page and form fields, "n outside", phone screens at 390 and 320, guide chapters:** about 1.5 hours.
7. **Offered Metrics, Showcase verify, Workspace Export and Import:** about 1.5 hours.
8. **Packs' ranges, the update step (a later release):** about 1 hour.

First release without risk: 1 and 2. Must wait: 3 before 4, 5 after #2510, 8 one release after the column.

## Done when

The ordered tickets 1 to 8 are merged, every way in has a test row above, the nightly check is green, the owner has answered the questions, and one independent Opus review of this spec found nothing open in rules 2 to 4 of `AGENTS.md`.
