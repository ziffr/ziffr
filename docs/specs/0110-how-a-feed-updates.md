# 0110 How a Feed updates, and consolidating Keep every value

**Status:** draft. **Tracking issue:** #2647 (Feeds: send each source row as its own value with a stable id? Template only transports). No security review yet; the tickets marked Opus below are the review list.

Written after the owner's decisions of 2026-12-11 (the issue and the conversation that followed). It builds nothing. It builds on spec 0012 (Feeds), spec 0043 (Automation templates for Feeds), spec 0048 (Warehouse Feeds) and spec 0107 (Allowed range). Numbers: the highest spec on `origin/main` was 0109 (How Ziffr judges numbers); no open pull request claims a spec number above it, so this is **0110**.

## Why

Ziffr is a record of numbers. A Feed brings numbers in from another system, and today it does so one item at a time: each item is a new value, and the Metric's Submission Rule decides what a second value for the same period does. That works for "here is this month's revenue" and goes wrong in three ways the Airtable template showed:

- A flow that runs every night sends the same figures again. With **Add up all values** the period doubles every night. With **Overwrite** the history fills with Superseded Values that say nothing changed.
- Several source rows fall in one month. The template had to keep one and skip the rest, which is a rule about what a number means, in the wrong place.
- A source row that is edited or removed has no way to say so.

The owner's answer is not more logic in the template. It is a clear split: **the source system is the truth, the template carries the numbers, Ziffr decides what the period holds by the Metric's own rule.**

## Principle (owner, 2026-12-11)

1. **Ziffr is a record of numbers.** The only logic in Ziffr is the Derived Metric's calculation and the Metric's own Aggregation and Submission Rule.
2. **No business logic in an automation or Feed template.** It transports and maps so it can transport: no summing, no differences, no rules about what a number means, no conversion.
3. **The source system is always the truth.** Sending proper data is the customer's job. Ziffr does not repair a source.

These are the test for every question below: if an answer needs a rule about what a number means outside Ziffr, the answer is wrong.

## What the code does today (read only, nothing run)

- A Feed sends items through `submitFeedObservations` (`packages/core/src/feeds.ts`); each item goes the same way as any value: `submitValue`, then `takeValue` (Lock, Submission Rule, Import rule, daily limit), then the write `record_value`. An item has a Metric and a value, and optionally a period.
- A call carries an `Idempotency-Key`; `once(...)` in `api-submissions.ts` keeps the first answer for 24 hours and does not run an item twice. That protects against a **retry of one call**, not against **the same figures arriving in a new call** the next night.
- The four Submission Rules are in the user guide, `docs/user-guide/10-metrics.md` (chapter "The four Submission Rules"): Reject a second value, Overwrite with the newer value (the first is kept as a Superseded Value), Add up all values, Keep every value.
- Retention (same chapter, "Retention") condenses or deletes values **older than a keep time**, per Metric, opt-in, after a 7-day cancel window. It is about age, not about repeated readings.

## Decisions (owner, 2026-12-11)

### 1. A customer chooses how a Feed updates

Three ways, one setting on the template, **How it updates**:

| Choice | What it does | Needs |
| --- | --- | --- |
| **On a schedule** | The automation reads the source at set times and sends it. | Any source. |
| **When something changes** | The source tells the automation at once; it sends the changed rows. | A source that can push. |
| **Both** | On change, for speed, plus a full read every night as a safety net. | A source that can push. |

- Switching the choice only turns triggers on or off; the mapping does not change.
- A source that cannot push offers **On a schedule** only; the other two are not shown.
- **Proven for Airtable**, for real: a scheduled read works; a change-triggered automation with a signature check works: an edit arrives in about 0.4 seconds, a forged ping is ignored, a cursor handles repeats. Two limits to say in the guide: the change webhook must be refreshed within 7 days, and Airtable's free plan has no outgoing automation (so it offers On a schedule only).
- Why "Both" is safe: the nightly read sends the full set, and decision 3 makes a full set that equals what Ziffr holds change nothing.

### 2. A Feed chooses "state" or "events"

A Feed has one setting, **What a call means**:

- **State** (default). A call is the **full set** for each period it mentions. Ziffr works out what each period should hold by the Metric's own rule, compares it with what the period holds, and:
  - **identical: it does nothing.** No history row, no Approval, no Workflow run, no Undo row, no notification.
  - **different: it is a normal update** through the normal value path: Locks, allowed range (spec 0107), Approval, and a history entry that reads "changed from X to Y".
  - **It never deletes and re-inserts.** That would orphan Value Notes and tasks, end Undo for the period, and make the value look like an Import, which skips Approval.
- **Events.** Each item is a new value, exactly as today. The customer is responsible for sending each one once. The Idempotency-Key still covers a retry of one call.

Which is the default for existing Feeds? **Events**, so nothing changes under a running Feed; the guide and the Feed page say so, and a Feed can be switched. New Feeds start on State. (Decision to confirm: see Open questions.)

### 3. State mode, per Submission Rule

"Full set for each period it mentions" means: all the rows the source has for that period. The sent set is what the period should hold; what it should hold is worked out by the Metric's rule.

| Rule | What the period should hold | Compare and apply |
| --- | --- | --- |
| **Overwrite with the newer value** | the one number sent | If equal to the held value, nothing. Else a normal update; the old one becomes a Superseded Value. |
| **Add up all values** | the sum of the numbers sent | Ziffr sums what was sent in this call for the period and compares with the held total. Equal: nothing. Else a normal update to the new total (not "add the call on top"). |
| **Reject a second value** | the one number sent | Equal: nothing. Different: refused as a second value, as today, and **named in the answer** ("the period already holds 100; this Metric rejects a second value"). The Feed does not change a number the rule says is final. |
| **Keep every value** | one stored row for each row sent | Make the stored rows equal the sent rows, below. |

All four rules work in state mode. (An unsafe pairing would have been a reason to refuse linking; none is found, so nothing is refused.)

**Keep every value: making the stored rows equal the sent rows.**

- A sent row with the same number as a stored row: **untouched**.
- A sent row whose number differs from an unmatched stored row: that row is **updated** (a normal update, history "changed from X to Y").
- A sent row with no stored row left to match: **inserted**.
- A stored row with no sent row: **deleted**, with a history entry. History survives a delete (checked on `main`: the history row is kept when the observation goes).
- **A source row id is optional, and comes later.** Without an id, matching is by number first, then arbitrary pairing of the leftovers. That is harmless for the period's figure, because the Metric's Aggregation sees the same set of numbers. But history can read "200 became 250" for what is really a different row. **Ziffr says so** in the history entry and in the guide. With an id (later), matching is by id and history is exact.
- Why not make the id required: researched; Google Sheets and Excel have no stable row id; CSV, DATEV and GA4 exports have none; HubSpot, Shopify and Stripe do; line-item stability in Xero and QuickBooks is **unverified**.
- **What happens to Value Notes and tasks on a deleted row.** Not decided: see Open questions. Until decided, a delete in state mode is refused when the row has a Value Note or an open task, and the answer names it.

### 4. Keep every value stays, and says what it costs

- Keep every value is for repeated readings: weight twice a day. The values are kept as facts; the period's figure comes from the Metric's Aggregation.
- The default Submission Rule stays **Overwrite**. The form says in plain words that **Keep every value grows with every value**, and that a Retention can be set. Retention exists per Metric and is opt-in.
- **Open, flagged:** history rows grow with every update and are **not** bounded by Retention today (Retention condenses or deletes values, not the history of changes). See Open questions.

### 5. Consolidation

**Consolidation** reduces the several rows of one period to a single value, using the Metric's own Aggregation (sum, average, last and the rest). It is different from Retention: Retention condenses by **age** into **longer periods**; Consolidation works on **one period** and keeps the period.

- **Automatic**, a Metric setting: **Consolidate when the period is locked.** When a period locks, its rows become one.
- **By hand**, a button on the Metric page with a **preview** and a confirmation: "31 readings in December become 1: average 80.3". For customers who run out of records. It can be used for **closed periods**; for an **open period** it warns that new readings will start the period over.
- **Each consolidation writes a history entry and a Value Note** ("Consolidated from 31 readings by the Metric's average"). The readings stay readable in the history.
- **Not possible when the Aggregation is "Does not combine"** (a rate cannot be reduced to one number without a rule).
- **A consolidated, locked period is not touched by a Feed.** A Feed value for a locked period is already a proposed Correction (Lock); the Metric Owner decides.
- The Submission Rule of the Metric is not changed by consolidating. A later reading in an open period is kept beside the consolidated one, as the rule says.

Challenged against the glossary: **Consolidation** is new; **Retention**'s Avoid list names "clean-up, purge, archiving", so none of those words is used. A glossary entry is part of ticket 6. Not "merge" (Contacts and Metrics are merged in other places) and not "condense" (Retention's word).

### 6. Sealed values

Where a Workspace seals values (ciphertext at rest), "identical" cannot be a comparison of stored bytes. The core compares **by value, inside the core**, after reading the number as the acting Feed may. Nothing about the held number goes back to the Feed: the answer says only "unchanged", "changed" or "refused", never the held figure (a Feed Key sees which periods already have a value, never the values themselves).

## Decision table

| # | Question | Decision |
| --- | --- | --- |
| 1 | Where is the logic? | Only in Derived Metrics and the Metric's own Aggregation and Submission Rule; none in automations or templates. |
| 2 | Who is the truth? | The source system. Sending proper data is the customer's job. No conversion logic in Ziffr. |
| 3 | How can a Feed update? | On a schedule, when something changes, or both; one setting "How it updates"; sources that cannot push offer On a schedule only. |
| 4 | What does a call mean? | State (default for new Feeds): a full set per period named. Events: each item is a new value (today; default for existing Feeds). |
| 5 | State, identical | Nothing happens: no history, Approval, Workflow run or Undo row. |
| 6 | State, different | A normal update through the normal path; history "changed from X to Y". Never delete and re-insert. |
| 7 | State with Overwrite, Add up, Reject | One number per period: compare, update, or (Reject) refuse and say so. |
| 8 | State with Keep every value | Stored rows made equal to sent rows: same untouched, changed updated, new inserted, gone deleted with history. |
| 9 | Row id | Optional and later. Without it, pairing is arbitrary and history may read "200 became 250"; said in the guide. |
| 10 | Keep every value growth | Default stays Overwrite; the form says it grows; Retention is opt-in. |
| 11 | Consolidation | Reduce a period's rows to one by the Metric's Aggregation; automatic on lock, or a button with preview and confirmation; history entry and Value Note; not for "Does not combine"; a Feed leaves a consolidated locked period to Corrections. |
| 12 | Sealed values | Compared by value inside the core; the answer never shows the held number. |

## Open questions for the owner

1. **History growth.** Retention bounds values, not the history of changes. Should history be bounded (for example condensed with the value it belongs to), and by what? Until answered, Keep every value in state mode can write many history rows, and this is flagged on the Feed page.
2. **Notes and tasks on a deleted row.** When state mode deletes a stored row that has a Value Note or a task: (a) refuse the delete and ask a person, (b) move them to the period, or (c) keep them showing "row removed". The spec proposes (a) until decided.
3. **Undo of a consolidation.** The history keeps the readings, but a restore is **not promised**. Should it be?
4. **State or events: per Feed, or per call?** The spec says per Feed (one setting, simple to explain). A per-call field would help one Feed that sends both kinds; it costs a way to get it wrong.
5. **Size and rate of a set per call.** A full set can be large (a year of daily rows). The batch today takes 50 values a call. State needs a limit on rows per period and per call; the number needs measuring.
6. **Default for existing Feeds.** The spec says Events, so nothing changes under a running Feed. Confirm.
7. **Delete in state mode and approval.** Should deleting a stored row go through Approval when the Metric has a Workflow? The spec says it is a normal update and is held like one, but a delete has no "new value" for an Approver to read.

## Tickets (to be opened after the owner has answered; not opened)

Order is the build order. Size S, M or L. Opus review is asked for where the ticket decides who can see or change a value.

1. **Core: compare and apply, per rule (L, Opus).** `applyState` in `packages/core` for Overwrite, Add up and Reject: work out what the period should hold, compare, do nothing or one normal update; a result of "unchanged", "changed" or "refused". Compares by value for sealed Metrics. Needs: spec 0107's allowed-range check in `takeValue` merged (so the update goes through it). Done when `*.db.test.ts` covers identical (no history, Approval, Workflow run or Undo row), different (history "changed from X to Y") and each rule.
2. **Core: Keep every value row matching (L, Opus).** Same, untouched, changed, new, gone; delete with a history entry; no pairing by id yet. Needs: 1. Done when the tests show totals unchanged by arbitrary pairing and history surviving a delete.
3. **Feed setting and endpoint field: State or Events (M).** A setting on the Feed, a field on the Feed endpoint and the SDK, existing Feeds on Events, new on State; rate and size limits (once the number is measured). Needs: 1.
4. **Feed page: last received, and how (S).** The Feed page shows when the last call arrived, what it was (State or Events) and the count of unchanged, changed, inserted, deleted and refused. Needs: 3.
5. **Template "How it updates" (M).** The switch on the template (Airtable first): schedule, change, both; triggers on or off; signature check; webhook refresh within 7 days. Needs: 3.
6. **Consolidation: setting, button, history (L, Opus).** The Metric setting, the manual button with preview and confirmation, closed and open periods, history entry and Value Note, "Does not combine" refused, Lock respected; glossary entry. Needs: spec 0107's Lock behaviour as is; open question 3 answered.
7. **Guide chapters (S).** Feeds (`04-connecting.md`) and Metrics (`10-metrics.md`: the Submission Rule growth line, Consolidation); the "200 became 250" caveat. Needs: 3, 6.
8. **Tests, including a real Airtable run (M).** A script that runs against a real base: scheduled read twice (no change), an edit, a removed row, a forged ping, a repeat from the cursor. Run by hand with a key; not in CI. Needs: 5.
