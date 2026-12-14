# 0107 Allowed range on a Metric

**Status:** draft. **Tracking issue:** #2512 (Spec: an allowed range on a Metric, lowest and highest value it can hold). No security review yet; the tickets marked Opus below are the review list. One independent Opus review of this spec is asked for by the issue before it is called done.

**Revised 2026-12-10 after an independent Opus review that said NO-GO until fixed.** Every finding was checked against `origin/main`; see "Review notes" near the end. Two of the owner's earlier answers rested on facts the review showed false, so the owner was asked again and decided (below). A second independent re-check then said NO-GO again; its ten findings were checked against `origin/main` and the spec changed (see "Review notes, second round"). A third narrow check named three Medium and three Low points; all six were checked and are in "Review notes, third round". A fourth check said NO-GO on one of the answers to those points (showing the last approved value); that feature is dropped, see "Review notes, fourth round". **No owner question is open in this spec.**

## Decisions taken after the review (owner, 2026-12-10)

1. **Undo also checks the range.** The earlier answer "Undo skips the check" rested on "Undo restores a value that was already allowed once". That is false: send 7 (held), send 4, undo the 4, and the 7 comes back and counts, with nobody having approved it, because with no Workflow the restore simply releases the period. So a restored value outside the range is held again. Restoring a whole Workspace from a Workspace Export may skip the check, because it puts back what that Workspace itself exported, in one act by an owner, with the range exported beside the values; it only reports how many values lie outside.
2. **Rejecting a held value keeps it on record as rejected and does not count it. Nothing is deleted.** It is today's "send back": the value stays, is marked "rejected: outside the allowed range", counts nowhere, and the sender can correct it. No new way to delete, so no audit, add-up or Undo-window questions.
3. **Only the Metric Owner sets or changes a range.** Editors no longer can (today an Editor can change a Metric's description). Widening releases held values that now fit; narrowing leaves recorded and held values as they are and checks only new ones.

Written after the owner's decisions of 2026-12-10 (the issue and its two comments). It builds nothing. Builds on the Workflow engine (Approval, Unusual Value), spec 0030 (updating Packs), spec 0088 and 0100 (Offered Metrics), spec 0097 and 0098 (peer standing, Showcases) and the Pack format (`packages/pack`).

## Why

A Metric holds any number today. A score from 1 to 5 accepts a 7. A share accepts 130 %. A typo, a unit slip or a Feed with a broken column goes in as a value, and every Analysis then works on it. The owner wants two optional numbers on a Metric: the lowest and the highest value it can hold. Either may be empty. A value outside them is not refused and not silently accepted: it waits for Approval with the reason "outside the allowed range".

In plain words for the guide: "Set the lowest and the highest number this Metric can have, for example 1 and 5 for a score, or 0 and 100 for a share. A number outside them waits until someone approves it."

## What the code does today (checked on `main`, 2026-12-10, read only, nothing run)

- **One write funnel.** `takeValue` in `packages/core/src/submissions.ts` is called by `submitValue`, `submitCaptured` (Quick add, `capture.ts`) and `previewValue`. Callers: `api-submissions.ts` (also the batch and `api-value-table.ts`), `feeds.ts`, `paste-values.ts`, `capture.ts`, `prompt-reply.ts` (Slack, Teams, Telegram, WhatsApp, email replies), `form-submit.ts` (personal form link), `record-own-value.ts` (web form), `fill-in.ts`, `demo-channels.ts`, `pack-sample.ts`. Its stages in order: Workspace and Metric checks, Sources, breakdown, value reading, period, owner fill-in, condensed, Lock, Stand-in fill-in, Submission Rule, Import rule, daily limit (`value-admission.ts`), then the write (`record_value`), then `afterValue`.
- **Unusual Value and Approval are not in that funnel.** They run afterwards, in `workflow-engine.ts` (`onValue`, `judgeValue`). `metricCtx` returns null for a Metric without a Workflow: such a Metric gets no check and no Approval. With a Workflow, `unusualReasons` (`workflow-rules.ts`) says "up/down x % on <period>", "below target" or "above target"; an Import (`opts.imported`) skips it. With no earlier value, only the target check can fire, so a first "7" on a 1 to 5 score is not caught today.
- **Waiting is a state, and the value is recorded.** `period_states.state = 'approval'` (table from migration `20261113200000_workflows.sql`, check constraint: `asked`, `submitted`, `approval`, `published`, `locked`). The value is stored and shown "not approved yet" (`value-state.ts`: `approval` and `submitted` are not final; no state counts as final). Readers that skip a not-final period: `alert-firing.ts`, `heads-ups.ts`, `dashboard-edition.ts`, `total-parts.ts`, `offered-metrics.ts`, `trial-end.ts`, `spreadsheet-links.ts`, `internal/approval-note.ts`.
- **A held value is NOT skipped by the main value loader (the review's blocking finding, confirmed).** `buildSeries` and `derivedSeries` (`series.ts`) take every value from `latest_observations` and `recent_observations` (`supabase/migrations/20261225940000_values_sealed.sql`, `workspace-data.ts` `getLatestObservations`, `getRecentObservations`). Those never look at `period_states`. So a value waiting for Approval today feeds Derived Metrics, widgets and dashboards, Methods (forecast, What-if and the rest), Snapshots, Workspace Exports and value exports (`derived-metrics.ts`, `dashboards.ts`, `snapshots.ts`, `workspace-export.ts`, `export-values.ts`, `forecast.ts`, `what-if.ts` do not call `isFinalState`). This is true already for an Unusual Value on `main`; the range hold would make it common. The first draft's claim that held values "are not read" was wrong. **The first ticket is therefore a loader filter** (see Tickets).
  **What the filter leaves out (second review, finding 1).** Not "everything `isFinalState` calls not final". `submitted` also covers a running total that waits for its Due Date (`so_far`) and every period an Undo has reset (`undo_value.sql`, the "not settled before" branch sets `submitted`). For a Metric without a Workflow `judgeValue` never moves such a period on: its `!found` branch releases only `so_far` rows (`lock-wait.ts`, `releaseRunningTotals`). A filter on `submitted` would therefore make add-up totals in progress and some restored values vanish from dashboards and Derived Metrics, maybe for good. So the filter leaves out exactly two kinds of period: those in state `approval`, and those marked **rejected** (a new flag `period_states.rejected`, set by a rejection). **The mark cannot stay set by mistake (third review, M1):** a trigger on `period_states` clears `rejected` whenever the state is not `submitted`, the way `end_running_total` clears `so_far` in the undo migration. A new value, an Approval, an Undo that puts back a published value and `set_period_state_unless_undone` (which overwrites the state but leaves other columns alone) all go through it, so no path can leave a published value hidden. `value_recordings` also saves the mark beside `previous_state` and `previous_approval_for`, and Undo puts it back, so an undone recording gives back exactly what the period was. A running total and a restored period keep counting as they do today. A value a Workflow sent back with `sendBack` is marked rejected too (decided in issue #2699: both mean "not accepted"), so it is left out the same way until a new value or an accepted Correction replaces it. The Undo-reset period of a Metric without a Workflow is also moved on, in ticket 5 (see Corrections, Undo, restore), so it does not stay `submitted` for good.
  **What a period shows while a value is held or rejected (fourth round; chosen).** The filter works per period, so a period in `approval` or marked rejected shows **no number at all** in dashboards, Derived Metrics, Totals, Snapshots and exports, exactly as the owner decided ("a held value stays out of Derived Metrics and Totals, as now"; an Unusual Value in Approval already behaves like this today). The Metric page and the Approval task **say it plainly**: "This period is waiting for approval: 7 is outside the allowed range (1 to 5)", or, for a rejected value, "This period was sent back: 7 was outside the allowed range. Waiting for a new value." The page shows no number for the period in its chart or table; the held number appears only in that sentence and in the History tab. **Cost, stated:** one doubtful value (a typo, or a doubtful correction over an approved number) leaves a gap in that period until someone decides, and the sender can open that gap in a number a team relies on. That is accepted for now. **Later, optional ticket, not part of this spec:** keep showing the last approved value of the period while a newer one is held. A first attempt (a history row named from `period_states`) was dropped after the fourth check because it cannot work as designed (see "Review notes, fourth round"). Nothing in this spec reads `observation_history` for numbers.
- **Who approves.** `approversFor` picks the step's named Approvers (never the submitter nor the person who entered it), else the Metric owner or Workflow owner who sees the Metric. A Feed alone cannot approve: the value waits with "nobody but the Feed that sent it can approve it". The Approval task is an Action tied to a Workflow step.
- **Duplicate logic.** `paste-values.ts` (`approvalFor`) re-implements the Unusual Value and Approval decision for the paste preview. It must change with the real check or the preview lies.
- **Ways to write a number that skip `takeValue`** (checked on `main`): Corrections (`decideCorrection`, `writeCorrection` in `submissions.ts`; `replaceValue` in `replace-value.ts:64`, which calls `record_value` and is called from `submissions.ts` and from `workflow-engine.ts` `correctSelfCheck`), `undo-value.ts` (restores an earlier value, then `rejudgeRestored`), `workspace-import.ts` (restore, direct insert), `demo-role-packs.ts` (lines 167 and 249 insert into `observations`), the SQL demo seed (`prototype_seed_history`, migration `20270125130000_demo_history.sql`, inserts at 81, 100, 182, 204, 205), Showcase history (`showcase-history.ts:85-104` writes Approval states and tasks directly; its values come in through the Workspace import), and test fixtures. A Derived Metric never receives values. **Corrected from the first draft:** `pack-sample.ts` does NOT call `takeValue`; it works its sample values out in memory (`takeValues` there is a local helper), so it is not a way in. The review also named `merge_contact`: it was read and is **not** a way to write a number (it only re-points `submitter_id` and `entered_by` on existing values), so it needs no check.
- **API answers.** A single value answers `recorded` or `awaiting_approval` (201); the batch (50 values a call) and the Feed batch give each item its own status `recorded`, `awaiting_approval`, `which_period` or `refused`. A held value therefore needs no new status, but the single-value answer reads the status from `period_states` AFTER the write (`api-submissions.ts:139-142`); a range hold must hand its outcome back directly (see The hold). A key without `metrics:read` is told no reason today. Idempotency: `once(...)` in `api-submissions.ts`, table `api_idempotency`, 24 hours; an item an earlier call took keeps its stored result and is not run again (`resumedResults`).
- **Metric Description.** `MetricDescription` in `types.ts` carries `target_min`, `target_max`, unit, format, polarity. The target columns are sealed (`sealed-columns.ts`), versioned (`versions.ts`), exported (`workspace-export.ts`), carried by Packs (`metric-file.ts` `ziffr.metric/1` and `/2`, `pack-updates.ts` `CATALOG_FIELDS`), by Offered Metrics (`offered-metrics.ts`, `offered-overlay.ts`) and compared by `showcase-verify.ts`.
- **Percent is 0 to 100.** `docs/user-guide/10-metrics.md` (line 189) says a Percent Metric's values are numbers such as 12.5, not 0.125; a "%" typed on a non-percent Metric is refused, never divided by 100 (`types.ts`).
- **The forecast has no bounds on `main`.** PR #2510 (forecasts no longer show impossible values), still open, replaces a cut with a plain note ("The range goes below 0. Profit has never been below 0.").

## Decisions (owner, 2026-12-10)

Quoted from the issue and its comments, in short.

1. **A value outside the range asks for Approval.** It is recorded as waiting with the reason "outside the allowed range", like an Unusual Value. Neither refused nor silently accepted.
2. **No difference by way in.** The owner's understanding is that one function handles every value. This spec checks it: the answer is below, "The one-check answer".
3. **Values already recorded stay untouched** when a range is set or changed later. Optionally the Metric page shows how many recorded values lie outside the range now. Nothing is changed or hidden. (What happens to values that are **held** at that moment is in "Changing the range".)
4. **A Derived Metric has no allowed range.**
5. **Invariant: an expected value cannot lie outside the allowed range.** A Target Range **and every value of a Target Series** (per-period Targets, `series_values` kind `target`, set by `set_series_values`) outside it is refused when it is set. The forecast and What-if "likely between" are not cut: a note says where one runs past the range, and the usual range is worked out from all official values. The invariants are stated as tests below.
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

- **Target Series too.** Per-period Targets live in `series_values` and feed the Unusual Value check (`workflow-engine.ts`, `targetFor`) and `target()` in a formula, so they are covered by the same refusal: setting a Target Series value outside the range is refused with the Target's period named, and setting a range that leaves any existing Target Series value outside is refused naming the first such period. The tests below cover all three (Target Range, Target Series, both orders).
- A Target Range outside the allowed range is **refused when set** (and an allowed range that would leave an existing Target outside is refused with the same words, naming the Target). Existing data where this already holds (none seen in the 14 Packs) is not repaired; it is reported.
- The Unusual Value check should use the allowed range **for the first value** (no history), so a first "7" on a 1 to 5 score is caught. This falls out of the design: the range check does not depend on history.
- Other Names are not carried in a Pack today either (ticket #2507, Other Names in Packs). The allowed range is a separate, smaller case of the same question and is handled here on its own.

## The one-check answer

Do all ways in share one check? **At the write, yes. At Approval, no.**

- Every way in a person or program records a number ends in `takeValue` (list above), including the preview. A range check placed in `takeValue` is passed by the web form, paste and table flows, the personal form link, Slack, Teams, Telegram, WhatsApp and email replies, Quick add, the API, SDK, MCP, Feeds, History backfill and the Filled-in Value.
- Unusual Value and Approval are **not** in that funnel. They run after the write, in the Workflow engine, only for a Metric with a Workflow, and skip Imports. Building the range hold on that engine would give a Metric without a Workflow no check, and Imports none. So the range check needs its own place in `takeValue`'s write stage and its own hold that does not need a Workflow.
- **Not through `takeValue`:** Corrections (including an Approver's or Self-check's "correct it", via `replaceValue`), Undo (via `rejudgeRestored`), Workspace restore, the demo writers and fixtures (list above). Decided below.
- **A second copy:** the paste preview (`paste-values.ts`, `approvalFor`) decides "who would be asked" itself. It must call the shared range function, not copy it.

## Design

### Data

Two nullable numeric columns on `metrics`: `allowed_min`, `allowed_max`. Default null, null. Sealed like the target columns, and part of the Metric Description (so a change is a Version). A check constraint says min is not above max. A Derived Metric must have both null (checked in the core function and by a constraint). Where a Metric has a Unit and a period, the range is in the Metric's own unit; a change of unit does not convert it (the same as the Target Range today: stated in the guide).

Names: `allowed_min` and `allowed_max` in the database and API; `allowedMin` and `allowedMax` in the Pack format; "Lowest allowed" and "Highest allowed" on screen.

### The range function

A pure function in `packages/core` (`allowed-range.ts`): given the Metric's two ends and a number it answers `inside`, `below` or `above`, and a plain reason: "outside the allowed range". It is the only place that compares. `takeValue`, the paste preview, the table preview, `previewValue`, Corrections and the Target setter all call it. A guard test lists the files allowed to compare against `allowed_min` or `allowed_max` (as the `value-admission` guard does).

### The hold

In `takeValue`, after the Lock, Submission Rule and Import stages and before the daily limit, a value outside the range is written like any value and the period is set to `approval` with the note "outside the allowed range" in the same database step (one RPC, so a crash cannot leave the value recorded but not held). It works for a Metric without a Workflow. Where the Metric has a Workflow whose Approval step is also triggered (Unusual Value), the two reasons are joined in one task and one note. The daily limit (`value-admission.ts`) still applies before the hold: a hold never bypasses it.

- **The outcome is handed back directly.** The write step returns `held: true` with the reason to its caller; `api-submissions.ts` uses that for `status` (`awaiting_approval`) and does not read `period_states` afterwards (today it does, at lines 139 to 142), so the answer cannot disagree with what was written.
- **Safe to repeat.** The hold itself is made repeatable, so no crash or retry doubles it: there is **at most one open range task per held period and Approver**, and a value equal to the one already held for that period opens no new task and sends no new message. The write for an add-up Metric is keyed on the item (see Idempotency below) so a retry does not add twice.
- **Who is asked:** only people for whom `seesMetric` is true (`workflow-engine.ts`). Workspace Owners do **not** see every Metric (`visibleMetricIds` in `access.ts` goes by Shares and Groups), so "ask the Owners" never means "show them a value they may not see". Order: the Metric's Approvers (the Workflow's Approval step; no new per-Metric list is introduced here) who see the Metric; else the Metric Owner; if the Metric Owner entered the value, the Workspace's Owners who see the Metric. A person never approves a value they entered or that was entered for them. A Feed alone cannot approve. **The task is asked by the Metric Owner, never by the person who sent the value** (second review, finding 5): an Action's asker reads its Thread, and a Submitter who asked would read the other values and, on an add-up Metric, the totals that a Submitter must not be told (#1524, Running total visibility). The task text names the one value that was sent, never a running total. Each task has one period, so its assignee is chosen for that period (not the one who sent or entered it), and the approve check that runs per period always has someone who can act. **If nobody qualifies, the value waits and the Metric page says so** ("waiting for approval; nobody who can see this Metric is able to approve it. Share the Metric with someone, or ask the Metric Owner"), and the Metric Owner is told once by the usual notice; no task is created that shows the value to someone who may not see it. **The "no approver" note shows in two places (third review, L3):** on the Metric page beside the held value, and in the one notice to the Metric Owner. It is also the case when the Metric Owner's own value is the held one and nobody else sees the Metric, which widening the range can bring about. The words add the way out: "Nobody else can see this Metric, so nobody can approve this value. Share the Metric with someone, send a value that fits, or change the range." A fitting value releases the period (above), so the owner is never stuck. **Sharing opens the task (fourth round, B):** sharing a Metric creates no task today, and a closed task is never reopened, so the note's advice would leave a held value with nothing to act on. Therefore the held periods that have no open task are checked again (1) when a Share is added to the Metric, or a person is added to a Group that has a Share, in the same step, and (2) in the nightly pass. For each such period the assignee rule above runs again; if it now gives someone who sees the Metric, the task is opened (one per period, never a second) and that person is asked. If the rule still gives nobody, nothing changes and the note stays.
- **Without a Workflow:** today `approve` throws when there is no Workflow (`!ctx` in `workflow-engine.ts`) and the task is per period. The approval path needs a place to live: reuse the Action with `purpose = 'approval'` with no step id, one task per held period as today, and have `approve`, `sendBack` and Reject accept it when the period's note is the range reason. Approving here runs the same code as `approve` today, including the mark `value_recordings.approved_at` (`workflow-engine.ts`, around line 1033), so the sender's Undo ends when another person approves, as it does now (second review, finding 7). This is the largest piece of work (ticket 4).
- **A value that fits arrives for a held period (second review, finding 2).** Without a Workflow nothing clears `approval` when an in-range value arrives, and `approve` reads `latestValue`, so an Approver could approve a number the task never showed. Specified: when a value that fits arrives for a period held for the range reason, `takeValue`'s write step, in the same database step, releases the period (state `published`), closes that period's task and sends the sender nothing more. A value that is still outside updates the same task: its text shows the new value, and no new task or message is made. In both cases the task row remembers the id of the value it showed (`actions.held_observation_id`), and `approve` and Reject refuse with "The value changed. Look at it again." when the period's latest value is another one. **The comparison happens in the same database step as the decision, holding the `period_states` row lock** (`for update`, as `undo_value` does at its line 242), so a value cannot arrive between the check and the approval (third review, L2). **A newer value that is still outside chooses the assignee again, with the same rule as at creation** (third review, M2): the person who sent or entered the new value cannot approve it (`approval-digest.ts` and `approve` refuse them), so keeping the first assignee would leave the task with nobody who may act. The task is re-assigned to the first person the rule gives for the new value; if nobody qualifies, the task is closed and the "no approver" note below takes over. For a Metric with a Workflow the existing judge decides the period again; the range reason is only one of the reasons it joins, so a fitting value removes that reason and the rest stay.
- **What a held value does:** it is in the record, shown "not approved yet" with the reason, and (after ticket 1) read by nothing but the Metric page and the History tab. An Approver who approves it makes it final. **Reject** (decision 2): the value stays in the record, the period is set to `submitted` and marked **rejected** in **one statement** (never state first and mark after, so no reader can see a sent-back period that still counts) with the note "rejected: outside the allowed range", it is not counted (the loader filter leaves out a rejected period), and the sender is told. It is today's `sendBack`, which keeps the value and hands it back to its sender; no deletion, no new Undo rule (`undo_value` stays sender only, 24 hours, ended by another person's Approval). **How the sender's correction gets out of `submitted`** when there is no Workflow: the sender (or anyone allowed to) sends a new value for the period; the database function `record_value` clears the rejected mark in the same step as it writes the value, then the range is checked as for any value: a value that fits sets the period to `published`, one that is still outside is held again with a new task (second review, finding 9). Nothing else moves such a period on, and the Metric page says "sent back, waiting for a new value". **The mark is cleared in the database, not only in `takeValue` (fourth round, A).** Corrections (`decideCorrection`, `writeCorrection`) and `replaceValue` skip `takeValue`; an accepted Correction writes `submitted` directly (`submissions.ts`, the `period_states` update after `accept`), so the mark would stay set and a fitting correction would stay hidden. Therefore `record_value` (`20270310000100_undo_value.sql`, line 153 onward, the step every write passes) clears `rejected` for the period whenever it writes a value, and the trigger on `period_states` also clears it whenever the state is not `submitted`. Each path is covered by at least one of the two, and both stay so that no path can leave a fitting value hidden. A Correction that is still outside the range goes through the range check as in "Corrections" and is held again.
- **A Total and a Derived Metric** that read the Metric skip the held period as they do any not-final period: for a Total this holds today (`total-parts.ts`); for a Derived Metric it needs the loader filter of ticket 1.

### Held values and the Approval model: one task per held period, grouped for display

Two designs were weighed for an import that holds many periods (second review, finding 3).

- **One task with a list of periods** (the first draft). Every reader of `actions` that goes by `actions.period_start` would have to learn the list: `undo_value` (closes the tasks whose `period_start` is the undone period, `undo_value.sql` line 289, so undoing the period that anchors a shared task strands the others: `approve` refuses them and Undo answers "being decided", so they are neither counted nor decidable), the round tasks (`roundTasks`), `closeActions` by period, `action-state.ts`, `action-links.ts`, `actions-overview.ts`, `api-actions.ts`, `approval-digest.ts` (lines 149 and 187), `approval-note.ts` (line 71), the move of tasks when an Approver is away (spec 0094) and when someone leaves (`handover.ts`), `deliveries.ts`, `metric-actions.ts` and `checklist-tasks.ts`. About fifteen readers, each a place to get wrong.
- **One task per held period, as today; grouped on the screen and in the mail** (**chosen**). Nothing that goes by `period_start` changes: Undo closes the task of its own period and no other, `approve` and Reject act on one period, an Approver who is away keeps handing over whole tasks, and the one-assignee-per-task rule fits because the assignee is chosen for that period. The new work is only on the display side: the Approvals list and the digest show the held range tasks of one Metric as one block with "Approve all" and "Reject all" for the block (the buttons call the per-period decision once per task, each with its own checks, and report the ones that were refused); a creation notice goes out only when the Metric has no other open range task for that Approver, so a backfill makes one message (the check runs in the same database step); the reminder mail lists up to 10 periods ("3 values of Customer satisfaction wait: week 14, 15 and 17") and then "and 4 more". This has fewer moving parts: one grouping view and one notice rule, against fifteen readers.
- **Cap.** A Metric has at most 100 open range tasks. A further held value is recorded and held with no task of its own, is listed on the Metric page ("and n more wait for approval"), and gets its task from the nightly reminder pass as tasks close. Widening the range releases held values at once whatever the cap.

### Flooding by single values

A form, chat replies or single API calls each hold one value and could each open a task. The rule is the same as for an import: tasks are per period, but the **message is one per Metric and Approver** (a further held value joins the block and sends no new message), the reminder is the only repeat, and the cap above stops a flood of tasks. The daily limits of `value-admission.ts` (per person, per Workspace, per form link) are not changed and still cut a flood before it reaches the hold.

### Imports

An Import records the values that fit and holds the ones outside. The report says: how many recorded, how many waiting, which ones (period and value) and why ("outside the allowed range, lowest 1, highest 5"). Who is asked: as in The hold (only people who see the Metric); one task per held period, grouped, and one message for the Metric (see "one task per held period"), so a long backfill does not send fifty messages.

- **Feed and API caller:** each held value gets the status `awaiting_approval` with a `reason` and a `detail`, never an error for the whole batch, so the other values are not lost or retried. Same shape for the table call. A new optional field `reason: "outside_allowed_range"` is added to the item result (add-only).
- **Visibility of the reason:** a key without `metrics:read` today is told no reason; for it the status is `awaiting_approval` without the numbers. The range is part of the Metric Description, so a key that may read the Metric gets the numbers in the detail.
  **Accepted (second review, finding 10):** such a key can still learn from `awaiting_approval` against `recorded` whether a value it sent lies outside the range. Every probe is a recorded value the key itself sent, and it sees its own value's status as it does today for an Unusual Value; it learns nothing it did not write. No change.
- **Idempotency-Key (corrected):** `resumedResults` replays only results already stored. A crash **after** the write but **before** `append_idempotency_progress` (`api-submissions.ts`, `run.record`) is not covered: the retry runs that item through `takeValue` again. On an add-up Metric that would record twice, and for a held value it would hold and ask twice. So the first draft's claim was wrong. Two safeguards, both required: (a) the hold is safe to repeat (one open task per period; the same value again opens nothing, see The hold); (b) the write is keyed on the item (the batch id and the item's index go into `record_value`, which does nothing if that item was already written), so an add-up Metric never adds twice. The test is: kill the call between the write and the progress record, retry with the same key, and check one recorded value (or one add), one held period, one task, one message, and the same answer for the item.
- **Rejection:** as decided: the value stays, marked rejected, and the Feed is not told again (it already has its answer).

### Corrections, Undo, restore

- A **Correction** (and an Approver's or Self-check's "correct it", which goes through `replaceValue`) is a way in of a number. It is checked with the same function; a corrected value outside the range is held like a first value.
- **Undo is checked (decision 1).** `undo-value.ts` calls `rejudgeRestored`, which calls `judgeValue`; with no Workflow `judgeValue` just releases the period (`workflow-engine.ts`, the `!found` branch). So without a check: send 7 (held), send 4 (recorded), undo the 4, and the 7 is back and counts, unapproved. The range check therefore runs inside `rejudgeRestored` too, for a Metric with or without a Workflow, and a restored value outside the range is held again with a task. **A restored value that fits is published when the Metric has no Workflow** (second review, findings 1 and 7): today `judgeValue`'s no-Workflow branch moves only `so_far` rows on, so an Undo-reset period would stay `submitted`; inside `rejudgeRestored` the no-Workflow case sets such a period to `published` once the range is satisfied. Undo itself still closes the task of its own period only (`undo_value.sql`, line 289), which is right because tasks are per period. The earlier answer "Undo skips the check" is superseded.
- **Workspace Export keeps every value with its state** (second review, finding 6). `workspace-export.ts` (line 614) reads `observations` directly; ticket 1 must not filter it, because a restore from a filtered file would lose the held and rejected values. The export file carries, add-only, the period's state and rejected mark beside each value, and the import puts them back. Only `export-values.ts` (a person's download of numbers) is filtered to final values.
- **Workspace restore** puts back what was exported: not checked (a range set later does not rewrite history, and the Workspace restored these very values itself); the import report counts values outside the range after the restore. This is allowed and Undo is not because a restore is one whole-Workspace act by an owner with the range exported beside the values, not a way for one sender to get a value past an Approver.

### Changing the range (who, and what happens to held values)

- **Who:** the Metric Owner only (decision 3). Today a Metric's description can be changed by an Editor (`editableMetric`, `metrics.ts`), and the API route for the description has its own check; both get the owner-only rule for `allowed_min` and `allowed_max`, tested through the screen, the API, MCP and the starter-kit update flow. An Editor still sets Targets within the range.
- **Widening or removing an end** (second review, finding 4): the change removes **only the range reason** from the held periods that now fit, and nothing else. For a period with no other reason (no Workflow, or a Workflow that does not also wait for it) the period is published at once with one audit line and one note ("released: the allowed range was widened to 0 to 150") and its task closes. For a period that also waits for an Unusual Value or a Workflow step, the range reason is dropped from the joined note and the Workflow's judge decides the period again; the Approval stays. **Never the deciding person's own value:** a value the Metric Owner sent or entered themselves is not released by their own change; it stays held, its task goes to another person who sees the Metric, and the audit line says so. Values still outside stay held.
- **Narrowing:** recorded values stay as they are (decision 3 of the first list). Condensing (`condensed-values.ts`, which reads `observations` directly) refuses a period that is **in the approval state or rejected** (not "not final": `isFinalState` also counts a running total and an Undo-reset period as not final, and those must still be condensed as today), with "Approve or reject the waiting value first", so a held value is never condensed into a final number. Values already **held** stay held. Only values that arrive after the change are checked against the new range. The Metric page's "n outside" line shows both groups.

### Who reads the range outside the Workspace (#2594)

The range is for the people who send values. It is cut with the description and the Calculation Note (`insideOnly`, `outsider-cut.ts`) from every View Link and Guest path, so a link viewer does not get it; Targets are not cut, they are shown. A Snapshot keeps its own copy of values and does not carry the range.

### Nothing is exposed before the check works (second review, finding 8)

Ticket 2 puts the columns and the function in place, but the API, MCP, SDK, the Pack install and the Metric form do not accept or show `allowed_min` and `allowed_max` until the switch of ticket 7 is on: while it is off, a write of either field is refused with "Not available yet", the Pack check accepts the fields in a file but the install ignores them, and reads leave them out. Otherwise an owner could set a range that guards nothing. The owner-only rule is tested from ticket 2 on, at the core function.

### Metric page

Setting or changing the range changes nothing recorded. The Metric page may show "3 recorded values are outside the allowed range" with the periods (optional, ticket 6). Nothing is hidden or marked on charts.

### An approved value outside the range (owner, 2026-12-10)

When an Approver approves a value outside the allowed range, it becomes the official value of that period. It is published and counts in every number like any other value: totals, Derived Metrics, dashboards, Takeaways, forecasts, Snapshots and exports. An approved value outside the range does move the numbers worked out from the values (the average, the usual range, a forecast band); that is right, because a person decided it.

The allowed range does **not** change when a value is approved. The value stays outside it and the range keeps guarding the next values. If such a value is really the new normal, the Metric Owner widens the range, which is a separate, deliberate step.

**The marker (owner decision, yes).** The record shows how the value got there: on the Metric page the period is marked "approved outside the allowed range (1 to 5) by Anna, 12 Dec", and the same words are in the audit trail and the Metric's history list. The marker stays with the value as long as the value lies outside the range as it is now; if the range is widened until the value fits, the marker goes away (the audit line stays). The marker names the Approver and the range, and it follows the same visibility as the value itself: whoever may not see the value or the Metric sees no marker and no range. The marker is part of the approval ticket (4a), with a test that a viewer who may not read the Metric gets neither the marker nor the range.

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
| SaaS metrics | Net revenue retention | none (decided) |
| People | Attrition rate; Sales: Win rate; Finance: Gross margin; Sales forecast: Commit share | none: Derived Metrics, or can be negative |
| People | Engagement (a unit-less score) | none until its scale is known |

Non-percent suggestions (separate opt-in step, not in the first release): counts and money that cannot be negative get lowest 0 only where the Pack author says so (orders, tickets); cash and profit never. A draft Pack in PR #2499 (Daily check-in) would give Mood 1 to 5. No existing Target Range lies outside 0 to 100. The Metric Catalog (`catalog_metrics`) has more percent Metrics; not yet read (see Not checked).

### Packs, the Marketplace and an installed Pack

- **Pack format:** a new add-only `ziffr.metric/3` (spec 0060 added /2 the same way) with `allowedMin` and `allowedMax`, the same `bound()` helper and limits as the Target. The `ziffr.metric/1` and `/2` files stay valid and read as "no range". The generated schemas under `docs/reference` are regenerated. The Pack check and the Marketplace publish check (`packages/pack/src/{run,marketplace-publish}.ts`) get a rule: min not above max, a Derived Metric carries none, and a Target Range must lie inside.
- **Does it travel?** The issue's table says it does not travel; this spec proposes a narrow exception: a **Pack** may carry a range as a suggestion, installed as the Metric is made; the Workspace's own change afterwards is kept (as the Target Range is today).
- **Installed Pack:** an update must never silently change a person's Metric. `pack-updates.ts` already keeps an item "the Workspace changed" and shows the new version beside it. `allowed_min` and `allowed_max` are added to `CATALOG_FIELDS`; for a Metric made from an earlier version they appear as a proposed change that a person takes or leaves. No range is set by an update on its own.
- **Backfill** of the Packs' ranges onto existing Metrics is not a migration: it is the update step above, one release later than the column.
- **Marketplace and publishing (spec 0073):** the publisher's JSON, the download and the upload check use the same new format and rules.

### Offered Metrics

The Offered Metric projection (`offered-metrics.ts`, `offered-overlay.ts`) carries the Target today. Recommendation: the range travels read-only, so a receiving Workspace sees what the source's Metric can hold; the receiver cannot change it. Who may see it: whoever may see the Metric's description. The Showcase File check (`showcase-verify.ts`, `showcase-verify-compare.ts`, `showcase-compile.ts`) must compare it or drift is silent. For peer standing (spec 0097) the range is **not** a comparability condition (Unit, Common Period and polarity stay the only ones); a different range is not a reason to refuse a comparison. A far-off value is already a caution there.

### Methods and Takeaways

- **Forecast and What-if "likely between"** are **not cut** at the allowed range. The allowed range checks what is entered; a value outside it that is approved is official and counts everywhere, and a forecast says where the numbers are heading (112 is the honest result, not "100, between 100 and 100"). When the forecast, or an end of its range, lies outside the range, the Takeaway adds a plain note, one sentence per side: "The forecast is above the highest allowed value, 100. A new value above it would wait for approval." / "...below the lowest allowed value, 0..." / "The upper end of the range is above the highest allowed value, 100." No note when inside; no change at all for a Metric without a range. The note PR #2510 adds ("The range goes below 0", for real limits such as a negative count or a share above 100 %) is a different case and stays as it is.
- **Usual range:** computed from all official values, as before. An approved value outside the range is official and is read; held and rejected values are already left out by the loaders (ticket 1).
- **Held values are not read by Methods** only after ticket 1 (the loader filter); before it, they are. The filter and the range are separate: the filter is the first release and is useful on its own for Unusual Values.
- **Where the range must NOT change a result:** the correlation, change point, before and after, bridge, look-alike, distributions and track record are statistics of what happened. A value outside the range that was recorded stays in them, as decision 3 says nothing is hidden. The nightly check below proves that a range that no recorded **input** value touches changes no Method result computed from recorded values.
- **Heads-ups and Takeaway wording:** a Heads-up for "outside the allowed range" is not new: the value is waiting, which already shows. No new Heads-up in the first release.

### Alerts, Targets and Attainment

An Alert fires on a final value only; a held value does not fire (`alert-firing.ts` skips not-final). Attainment and Target progress are unchanged. A Target Range outside the range is refused when set (above).

### Widgets, Dashboards, Snapshots, Decks, Release Lists, Reports

Axes and scales stay automatic. The range is **not** used to fix an axis in the first release (a chart of a 1 to 5 score would then show a flat line when values stay near 3; this is a later, optional choice). Snapshots keep their own copy of values and so are not affected by a later range.

## What changes where

| Area | Files (indicative) | Change |
|---|---|---|
| Loader (ticket 1) | `workspace-data.ts` (`getLatestObservations`, `getRecentObservations`), `latest_observations`, `recent_observations`, `series.ts` callers; `snapshots.ts`, `export-values.ts`, `derived-metrics.ts`, `dashboards.ts`, `forecast.ts`, `what-if.ts`; `condensed-values.ts`; `workspace-export.ts` and `workspace-import.ts` (keep all, with state) | periods in state `approval` or marked rejected are left out where numbers are used (running totals and Undo-reset periods keep counting), kept where a person looks at History and in the Workspace Export; condensing refuses a period in the approval state or rejected; a guard test lists the readers allowed to read all values |
| Data | new migration; `types.ts`, `sealed-columns.ts`, `metric-row.ts`, `metric-record.ts`, `versions.ts`, `version-history.ts` | two columns, sealed, in the Version select, constraint; `ziffr.demo_seed` on if the migration touches demo rows; classify both in `demo-words-columns.ts` as `other` |
| The check | new `allowed-range.ts`; `submissions.ts` (`takeValue`); `record_value` RPC step | compare and hold in the write step |
| Approval without a Workflow | `workflow-engine.ts` (`approve`, `sendBack`, `approversFor`), Action `purpose`, new `actions.held_observation_id`, new `period_states.rejected` | one approval task per held period for a Metric with no Workflow, asked by the Metric Owner, only people who see the Metric; a fitting value releases the period; the approve mark `approved_at` |
| Grouped display | `approval-digest.ts`, Approvals list, reminder mail | held range tasks of one Metric shown as one block with Approve all and Reject all; one message per Metric and Approver; the cap of 100 and its nightly pass |
| Other writers | `replace-value.ts`, `undo-value.ts` (`rejudgeRestored`: also publishes a restored value that fits when there is no Workflow), `demo-role-packs.ts`, SQL `prototype_seed_history`, `showcase-history.ts` | `replaceValue` and `rejudgeRestored` check; the demo and Showcase writers keep values inside any range they set (a guard test); `merge_contact` and `pack-sample.ts` need nothing |
| Preview | `paste-values.ts` (`approvalFor`), `previewValue`, `api-value-table.ts` | call the shared function |
| Web form, personal form, paste, table | `record-own-value.ts`, `form-submit.ts`, `paste-values.ts`, form screens | field text, held notice, plain error words, 16 px field, 390 and 320 wide |
| Slack, Teams, Telegram, WhatsApp, email, Quick add | `prompt-reply.ts`, `capture.ts`, channel apps' text | reply says "waiting for approval: outside the allowed range (1 to 5)"; Combined Prompts read answers first, then each goes through `takeValue` |
| Prompts and Questions | `prompt-reply.ts` | an answer outside the range is held, not re-asked (decision 1); a note why |
| API, SDK, MCP, Feeds | `api-submissions.ts`, `feeds.ts`, `api-metrics.ts`, `apps/web/src/app/api/v1/schemas.ts`, `packages/sdk/src/index.ts`, `packages/mcp/src/server.ts`, `docs/guides/api.md`, `docs/reference/api.md`, OpenAPI file | `allowed_min`, `allowed_max` on create and update; item `reason`; MCP `submit_value` text for a held value (the tool already says an assistant cannot approve it); Feed templates and n8n, Make and Zapier templates mention the status |
| Workflows | `workflow-engine.ts`, `workflow-rules.ts` | reason joins Unusual Value reasons; Self-check, Locking and Corrections as above |
| Derived, Totals, Breakdowns | `derived-metrics.ts`, `total-parts.ts` | a Derived Metric refuses a range; a Total skips a held period |
| Targets, Alerts | `api-metrics.ts` (`inRange`), `metrics.ts`, `alerts.ts` | refuse a Target outside; unchanged firing |
| Analyses | `methods/*`, `takeaways/forecast.ts`, `what-if.ts`, `quantiles.ts` | a note where a forecast runs past the range (nothing cut); nightly check that no result changes without a range |
| Workspace Export, Import, Backups | `workspace-export.ts`, `workspace-import.ts`, `packages/pack/src/workspace-export.ts`, `docs/reference/workspace-export.md` | export the range and every value with its state (held and rejected too); import them (a version with no range or state reads as none); no check on restore |
| Offered Metrics, Showcases | `offered-metrics.ts`, `offered-overlay.ts`, `showcase-verify*.ts`, `showcase-compile.ts` | carry read-only; compare |
| Packs | `packages/pack/src/metric-file.ts`, `pack-export.ts`, `packs.ts`, `pack-updates.ts`, `pack-setup*.ts`, `pack-start.ts`, `pack-sample.ts`, `packs/*.pack.json`, `docs/reference/metric-3.schema.json` | `ziffr.metric/3`; export; update flow |
| Demo, sample, practice | `sample-data.ts`, `practice-fill.ts`, `demo-role-packs.ts`, `trial-seed.ts`, demo seed SQL | sample values stay inside any range set; one demo Metric with a held value (so the screen has an example) |
| Screens | `metrics/[slug]/edit-details.tsx`, `metrics/new/*`, Metric page | two fields in the Metric's form; the optional "n outside" line |
| Docs | `docs/user-guide/10-metrics.md` (and the chapters for Approval and Feeds), `docs/guides/methods.md`, `docs/guides/api.md`, `GLOSSARY.md`, `.changeset/` | text; release note for each shipping ticket |

## Terms (to go into `GLOSSARY.md`, rule 1)

This change adds the entry **Allowed range** next to **Target Range** in `GLOSSARY.md` (done in this change), with _Avoid_: Limit, bounds, threshold, valid range. The two entries point at each other. At build time (ticket 1) the Metric Description entry lists the new parts and the **Approval** entry says a value can wait for a reason other than a Workflow step.

## Risks (the review list)

1. **Approval exists only in a Workflow.** The hold for a Metric without one needs a new Approval path (largest piece; Opus review).
2. **A held value is recorded and reaches the main loader today** (confirmed). Derived Metrics, dashboards, Methods, Snapshots and exports read it. Ticket 1 filters it at the loader, with a guard test.
3. **The paste preview diverges** from the real check unless it calls the shared function.
4. **Corrections, Undo and restore bypass `takeValue`.** A bypass is a silent way past the range. Undo is one today (a restored held value counts); it is checked by decision 1.
5. **The reason can leak the range** to a key without read rights.
6. **A range change on a Metric whose Target lies outside it** must be refused with the Target named.
7. **The Pack update flow** could change a person's Metric if `CATALOG_FIELDS` is extended without the "kept as changed" rule.
8. **Showcase verify drift** (a range not compared).
9. **#2510's note** and this ticket's note touch the same Takeaway words (both only note, neither cuts); order them.
10. **Idempotency:** a crash between the write and the stored progress re-runs the item; the hold must be repeatable and the write keyed on the item.
11. **Many held values** (a bad backfill, or many single values) must be one message, grouped on screen, with the cap of 100 open tasks per Metric.
12. **Showing a value to someone who may not see the Metric** through an Approval task (Owners do not see every Metric).
13. **Who sets the range** is the guard on every value; Editors must not.
14. **The loader filter must not hide running totals or Undo-reset periods**; it leaves out only `approval` and rejected.
15. **Widening must not publish a period that waits for another reason, nor the owner's own value.**
16. **A Workspace Export that drops held values loses them on restore;** condensing a held value would make it final.
17. **A field exposed before its check works** guards nothing; the switch hides it.
18. **A stale `rejected` mark** would hide a published value for good; the trigger and the saved mark prevent it.
19. **A doubtful value leaving a gap** in its period until someone decides; stated plainly on the Metric page and the task. Showing the last approved value is a later optional ticket.
20. **A re-held value left with an assignee who may not approve it;** the assignee is chosen again on every update.

## Tests

### Way in by outcome

Each way in is tested for: inside (recorded), outside below (held), outside above (held), no range (recorded), both ends empty, equal ends, a Metric with a Workflow, without one, an Import, and a retry. Ways in: web form, paste (live and as history), table, personal form link, View Link where it records, Slack, Teams, Telegram, WhatsApp, email reply, Quick add, Combined Prompt, API (single, batch, table), SDK, MCP, Feed, Filled-in Value, Stand-in fill-in, Correction, Approver's correction, Self-check correction. Outcome columns: status shown, period state, task created and for whom, note words, Idempotency replay, no second task.

### Invariants as tests

- A Target Range outside the allowed range is refused, in both orders (setting the Target, then the range).
- The usual range is worked out from all official values: an approved value outside the allowed range is read like any other.
- The forecast and What-if "likely between" are never cut at the allowed range; a forecast (or an end of its range) outside it carries the plain note, and a Metric with no range gets no change (tested on the printed text).
- A Target Series value outside the allowed range is refused, and so is a range that leaves one outside, in both orders.
- A held value is read by no loader consumer (a guard test over the readers of `latest_observations` and `recent_observations`), and Undo of a later value does not bring a held value back unchecked.
- An Editor cannot set or change a range, through the screen, the API or MCP.
- A Derived Metric cannot hold a range.
- A running total in progress and an Undo-reset period of a Metric without a Workflow still count after ticket 1; a period in `approval` or marked rejected does not; the Metric page says so and shows no number for it.
- A fitting value arriving for a held period releases it and closes its task; a value still outside updates the task; `approve` of a task whose value changed is refused.
- Undo of one held period leaves the tasks of the other held periods open and decidable.
- Widening: a period that also waits for an Unusual Value stays held; the Metric Owner's own held value is not released by their change.
- A rejected value is corrected by a new value: fitting, it is published; outside, it is held again.
- Workspace Export and restore keep a held and a rejected value with their states; condensing a period in the approval state or rejected is refused, and condensing a running total or an Undo-reset period still works.
- (Third review, M1, database test) 7 is rejected, then the sender undoes the 7 within 24 hours: the earlier published value is back and the period is not marked rejected. A direct write of state `published` over a rejected period clears the mark. Undo of a recording made while a period was rejected puts the mark back.
- (Third review, M2) A newer value outside the range, sent by the first assignee, moves the task to another person who sees the Metric; with nobody left, the task closes and the "no approver" note shows.
- (Fourth round) 4 is approved, then 7 is sent and held: the period shows no number in a dashboard, a Derived Metric, a Total or a Snapshot, and the Metric page says "This period is waiting for approval: 7 is outside the allowed range"; after Approve it reads 7; after Reject the period stays out and the page says it was sent back; a fitting Correction accepted over a rejected period counts at once (the mark is gone); a Share added to a Metric with a held period and no task opens the task; the nightly pass does the same.
- (Third review, L2) Approve of a task whose value changed between the read and the decision is refused (two calls at once).
- (Third review, L3) The owner's own held value with nobody else seeing the Metric shows the "no approver" note on the Metric page and sends the owner one notice.
- Approving a held range value ends the sender's Undo (`approved_at`).
- While the switch is off, the API, MCP and Pack install do not accept the range fields.
- A backfill of 150 outside values makes one message, 100 tasks and the rest listed on the Metric page.
- A range change leaves every recorded value and every Snapshot as it was.

### Existing tests that change

`checklist-tasks.db.test.ts` (every reader of `actions`, if the Approval task is a new Action), the sealed-columns guard, `demo-showcase.db.test.ts` (column classification), the Pack schema and Pack check tests, `showcase-verify` tests, the API schema and OpenAPI guard tests, `practice-ways-out.test.ts` and `error-words.test.ts` (new words), and `forecast-bounds.test.ts` if #2510 has merged. A guard test for "only `allowed-range.ts` compares".

### Nightly check

A check that sets a range that no recorded value touches on every Metric of the demo Workspace and runs every Method **except the forecast and What-if** (their "likely between" band can run past the range and carries a note): no result changes. For the forecast and What-if only the **inputs** are compared (the recorded values they read are the same with and without the range), and the note is checked to appear exactly where the printed band runs past the range. A second run sets a range that does cut recorded input values: only results that read those values may change.

## Review notes (independent Opus review of 2026-12-10, NO-GO until fixed)

Each finding was checked against `origin/main`. Result and change:

1. **Held values reach Derived Metrics, dashboards, Methods, Snapshots and exports. Right.** The series builders read loaders that never look at `period_states`; only `alert-firing.ts` uses `isFinalState` in the core. New ticket 1 (loader filter) comes first; the false "not read" claim is corrected.
2. **Undo is a bypass. Right.** `rejudgeRestored` falls to "release the period" with no Workflow. The check now runs there (owner decision 1).
3. **Reject removing the value is a new deletion path. Right.** `sendBack` keeps the value; `undo_value` is sender only, 24 hours. Now: keep the value, do not count it (owner decision 2).
4. **Fallback Approvers may not see the Metric. Right.** Only people for whom `seesMetric` is true are asked; if nobody qualifies the value waits with a note.
5. **Editors can change the range. Right.** Metric Owner only (owner decision 3); held values on widening and narrowing are specified.
6. **One task per import does not fit the Approval model. Right.** A task with a list of periods, partial decisions and a reminder that lists them are specified.
7. **The Idempotency claim is wrong for a crash. Right.** Repeatable hold and an item-keyed write; test rewritten.
8. **Target Series are missed. Right.** Covered by the refusal and the tests.
9. **The nightly invariant is not testable as written. Right.** Forecast and What-if excluded; their inputs compared.
10. **The API status is read after the write. Right** (`api-submissions.ts:139-142`). The hold returns its outcome directly.
11. **Missing or wrong writers. Mostly right.** Added `replaceValue`, `demo-role-packs.ts`, `prototype_seed_history`, Showcase history; `pack-sample.ts` corrected (it does not call `takeValue`). **Wrong on one point:** `merge_contact` is not a way to write a number: it only changes `submitter_id` and `entered_by` on existing values (`20270122000000_filled_in_values.sql` lines 154 to 157). The line the review cites (239) lies inside `record_value`, not `merge_contact`. No check is needed there.
12. **Flooding by single values. Right.** One open range task per Metric, further periods join it; the daily limits are unchanged.

### Review notes, second round (independent re-check of 2026-12-10, NO-GO until fixed)

Each finding was checked against `origin/main` (`git show` and `git grep`; nothing run). All ten were right in substance; the changes:

1. **Filter hides too much. Right.** `value-state.ts` counts `submitted` as not final; `undo_value.sql` ("not settled before") sets `submitted`; `releaseRunningTotals` in `lock-wait.ts` moves only `so_far` rows. The filter is now state `approval` plus a new rejected mark; ticket 5 also publishes a restored value that fits.
2. **A fitting value leaves the period held. Right.** `approve` reads `latestValue`. Now: a fitting value releases the period, a value still outside updates the task, and the task remembers the value it showed.
3. **Undo strands other periods. Right** (`undo_value.sql` line 289 closes by `period_start`; about fifteen readers of `actions` go by it). **Chosen: drop the many-period task.** One task per held period as today, grouped in the Approvals list and the digest with "Approve all". It has fewer moving parts (see the section).
4. **Widening can skip Approval or release the owner's own value. Right.** Widening removes only the range reason, publishes only when none remains, and never releases the deciding person's own value.
5. **One assignee, many periods; who asks. Right** for the many-period task; it falls away with per-period tasks. The Metric Owner asks, never the Submitter; the text names one value, never a total.
6. **Export and condensing. Right** (`workspace-export.ts` line 614, `condensed-values.ts` line 137). Export keeps all values with their state; condensing refuses a period that is not final.
7. **Undo and approval marks. Right.** Covered under 1 and in the Without-a-Workflow bullet.
8. **Fields exposed before the check. Right.** A switch hides them until ticket 7.
9. **Contradiction and how a rejected value gets out of `submitted`. Right.** Wording made one; a new value clears the rejected mark and is checked again.
10. **Probe by a key without read rights. Accepted** with the reason in Imports.

### Review notes, third round (narrow independent check of 2026-12-10, "fix two Medium points then GO")

Each item was checked against `origin/main` (`git show`, `git grep`; nothing run). All six were right; the changes:

1. **M1: the rejected mark can stay set. Right.** `value_recordings` saves `previous_state` and `previous_approval_for` but not this mark (`20270310000100_undo_value.sql` lines 23 to 27 and 191 to 196), and `set_period_state_unless_undone` writes the state and leaves other columns alone (`20270312000100_engine_races.sql` lines 39 to 45). Now: a trigger clears `rejected` whenever the state is not `submitted`; the recording saves and restores the mark; a database test covers the example (ticket 1).
2. **M2: a re-held value keeps a refused assignee. Right.** `approval-digest.ts` (lines 64 and 65) and `approve` refuse the person who sent or entered the value, and the assignee was kept on update. Now: the assignee is chosen again on every update with the creation rule; nobody left means the task closes and the "no approver" note shows (ticket 4a).
3. **M3: the per-period filter hides an earlier approved value. Right, but the answer given here (show the last approved value through a history row) was dropped in the fourth round.** The period now shows a plain gap and says why; see "Review notes, fourth round".
4. **L1: "not final" blocks too much. Right.** `isFinalState` counts `submitted` as not final, so running totals and Undo-reset periods would stop condensing. Now "in the approval state or rejected".
5. **L2: compare under the lock. Right.** `undo_value` takes the `period_states` row `for update` (its line 242); the "value changed" check does the same in the same database step.
6. **L3: widening can leave nobody to ask. Right.** The "no approver" note is named, with where it shows (Metric page, one notice to the owner) and the way out.

### Review notes, fourth round (narrow independent check of 2026-12-10 said NO-GO; design change by the main session)

1. **The "show the last approved value" feature is dropped.** The check showed it cannot work as designed: an accepted Correction goes published, then submitted, then approval, so the trigger that would set `period_states.shown_history_id` never sees published to approval; two overwrites before the judge can name a history row that was never approved; restore and retention do not carry `observation_history`; and a Guest must never see a replaced value. It was also far more machinery than the rest of the spec. Now: a period waiting for approval or rejected is left out of every number, as the owner decided, and the Metric page and the Approval task say so plainly. No `shown_history_id`, no trigger for it, no reading of `observation_history`, no "Counted: 4. Waiting for approval: 7". The cost (a gap in that period until someone decides) and the idea of showing the last approved value are written down as a later optional ticket. Ticket 1 loses about 2 hours: the plan is about 21.5 agent hours, the first release (tickets 1 to 3) about 5.5.
2. **A: a corrected value can stay hidden. Right (checked on `origin/main`).** Corrections and `replaceValue` skip `takeValue` and write `submitted` directly (`submissions.ts`, after the accept branch), so a mark cleared only in `takeValue` stays set. Now: `record_value` clears it, the trigger clears it whenever the state is not `submitted`, and Reject writes state and mark in one statement.
3. **B: a held value can be left with nothing to act on. Right.** Sharing a Metric creates no approval task (approval tasks come from the Workflow engine and the hold; no sharing function was found that creates one), and a closed task is never reopened. Now: held periods without an open task are checked again when a Share or a Group member is added and in the nightly pass, and the task is opened then.

## Not in this spec

Fixing a chart axis to the range. A range on a Derived Metric. A range per period or per breakdown row. Machine-suggested ranges from history ("typical history" was named in spec 0077 as later work). A range as a comparability condition. Hiding or marking recorded values outside the range. Automatic 0 to 100 for Percent.

## What was NOT checked

- (Now checked, see the loader finding: they read it.)
- The paste preview beyond `approvalFor`; the exact replies of `prompt-reply.ts` and `capture.ts`; Slack and Teams app text.
- `packages/mcp/src/server.ts` beyond the `submit_value` hint; the OpenAPI file generation.
- Axis, scale and colour assumptions in widgets, Decks, Release Lists and Reports.
- The Metric Catalog (`catalog_metrics`) and its Percent Metrics; the draft Packs of PR #2499.
- (Now checked: a Derived Metric reads a held value through `buildSeries` today.)
- The database: no migration or RPC was read in full (`record_value`); the constraint on `period_states.state` and the `undo_value` window (24 hours, sender only, ended by another person's Approval) were read. This revision read `origin/main` with `git show` and `git grep`; nothing was run.
- Offered Metric pages (PR #2526, #2527) and Calculated Metrics over offered (PR #2521) are open and were not read.
- Nothing was run: no test, no browser, no database.

## Choices made (no owner question is open)

The first draft listed open questions. With the three decisions on top and the owner's instruction to leave none open, each is settled here as its recommendation, and any can still be changed in the pull request:

1. **Approval without a Workflow:** one shared approval path (an Action with purpose `approval`, no step, one per held period, grouped for display). Requiring a Workflow would hide the feature from the Metrics that need it most.
2. **Workspace restore:** skips the check, reports only (reason under Corrections, Undo, restore).
3. **A starter kit (the file format says Pack) carries a range as a suggestion;** the Workspace's own change is kept on update.
4. **Net revenue retention:** no range.
5. **Offered Metrics:** the range travels, read-only.
6. **Peer standing:** the range is not a comparability condition.
7. **A key without read rights** is told the status only, no numbers.
8. **Held value and a Derived Metric or Total:** skipped (ticket 1).
9. **Nobody who sees the Metric can approve:** the value waits with a note on the Metric page and one notice to the Metric Owner.

## Tickets (not opened)

Estimates are agent time, measured from recent builds. Nothing is half switched on: the range check does nothing until its switch is turned on in ticket 7, and each earlier ticket is safe alone.

1. **Filter held and rejected values at the value loader** (`latest_observations`, `recent_observations` and their callers leave out periods in state `approval` and periods marked rejected; new flag `period_states.rejected`; running totals and Undo-reset periods keep counting; History and the Workspace Export keep all values with their state; condensing refuses a period in the approval state or rejected; a guard test lists the readers allowed to read all values; the trigger that clears `rejected`, saved and restored by `value_recordings`, with its database test; release note: values waiting for approval no longer feed Derived Metrics, Methods, Snapshots and exports). Changes what people see, so a review of the diff: about 2.5 hours. **First, and useful alone.** It changes today's behaviour for Unusual Values.
2. **Columns, the function, Metric Description** (sealed, Version, export, owner-only rule at the core function, Target and Target Series refusal, Derived refusal, glossary). API, MCP, SDK and form do not expose the fields yet: about 1.5 hours. Safe alone; nothing checks yet.
3. **Pack format `ziffr.metric/3`, schemas, Pack checks, Marketplace and publishing checks** (the install ignores the fields until the switch): about 1.5 hours. Safe alone.
4. **The hold in `takeValue` and Approval without a Workflow**, in two parts. **4a:** one task per held period asked by the Metric Owner, who is asked (only people who see the Metric), a fitting value releases the period, rejected mark, `approved_at`, repeatable hold and item-keyed write, direct outcome to the API, the RPC step, the assignee chosen again on every update, the "value changed" check under the row lock, `record_value` clearing the rejected mark, Reject in one statement, and the re-check of held periods without a task when a Share or Group member is added and in the nightly pass (Opus review): about 4 hours. The risky one; behind a switch that stays off. **4b:** grouped display in the Approvals list and the digest with Approve all and Reject all, one message per Metric and Approver, the cap of 100 and its nightly pass: about 1.5 hours.
5. **Every other way in: Corrections (`replaceValue`), Undo (`rejudgeRestored`, including publishing a restored value that fits), widening and narrowing, reply words, forms, paste preview, API and Feed items, MCP text, reminder mail, Idempotency test, demo writers' guard test:** about 4 hours.
6. **Analyses: a note where a forecast runs past the range, the nightly check:** about 2 hours.
7. **Metric page and form fields, API, MCP and SDK fields, "n outside", the no-approver note, phone screens at 390 and 320, guide chapters, and the switch on:** about 2 hours.
8. **Offered Metrics, Showcase verify, Workspace Export and Import** (export of the range; the state of each value is in ticket 1): about 1.5 hours.
9. **Starter kits' ranges, the update step (a later release):** about 1 hour.

Total about 21.5 hours of agent time, of which the first release (tickets 1 to 3) is about 5.5 hours. Order: 1 before 4 (a held value must never be read), 2 before 4, 4a before 4b and 5, all of 4 to 6 and 8 before the switch in 7, 6 after #2510, 9 one release after the column.

## Done when

The ordered tickets 1 to 9 (4 in two parts) are merged, every way in has a test row above, the nightly check is green, and one independent Opus review of this spec found nothing open in rules 2 to 4 of `AGENTS.md`.
