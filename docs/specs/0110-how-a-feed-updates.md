# 0110 Raw records, in-period aggregation, consolidation and how a Feed updates

**Status:** accepted (owner, 2026-12-11). **Tracking issue:** #2647 (Feeds: send each source row as its own value with a stable id? Template only transports). No security review yet; the tickets marked Opus below are the review list.

Rewritten on 2026-12-11 after the owner's decisions and answers of that day. It builds nothing; the tickets are opened from it, **test harness first**. It builds on spec 0012 (Feeds), spec 0043 (Automation templates for Feeds), spec 0048 (Warehouse Feeds), spec 0107 (Allowed range) and spec 0029 (Sizes and limits). The highest spec on `origin/main` was 0109 (How Ziffr judges numbers); no open pull request claims a number above it, so this is **0110**. There are no customers yet, so anything below may still change, and nothing needs to be kept for compatibility except that **existing figures do not change**.

## Why

Ziffr is a record of numbers. Today a Metric keeps one figure per period, and the Submission Rule decides what a second value does to it. That is too coarse in three ways the Airtable template showed:

- Several source rows fall in one month and the template had to keep one and skip the rest. That is a rule about what a number means, in the wrong place.
- A flow that runs every night sends the same figures again. With **Add up all values** the period doubles; with **Overwrite** the history fills with changes that are not changes.
- A person who reports weight twice a day wants the month to show the average, or the last reading, or the highest. Today only the newest can show, and the others are invisible outside a download.

The answer is not more logic in the template. It is one clear model: **every submitted value is kept as a raw record of its period; the Metric says how the period's figure is made from them; a Feed says whether a call replaces what it sent before.**

## Principle (owner, 2026-12-11)

1. **Ziffr is a record of numbers.** The only logic in Ziffr is the Derived Metric's calculation and the Metric's own aggregation (both levels, below).
2. **No business logic in a workflow or Feed template.** It transports and maps so it can transport: no summing, no differences, no rules about what a number means, no conversion.
3. **The source system is the truth.** Sending proper data is the customer's job. Ziffr does not repair a source.

If an answer below needs a rule about what a number means outside Ziffr, the answer is wrong.

## What the code does today (read from the code, nothing run)

- One table, `observations`, one row per Metric and period. `record_value` (`packages/core/src/record-value.ts`, `supabase/migrations/20270310000100_undo_value.sql`) does by Submission Rule: **reject** refuses; **overwrite** updates the row in place (the old value goes to Superseded Values and `observation_history`); **add up** folds the new value into the row; **keep both** inserts **another row** for the same period.
- **Every reader uses the newest row of a period only** (`latest_observations`, `supabase/migrations/20270614101700_held_values_left_out.sql`: distinct on Metric and period start, newest first). The older rows of Keep every value show only in the values download and the Widget's History panel.
- **Aggregation** (Sum, Average, Last value, Does not combine) combines **periods into longer periods**. It never looks inside a period.
- Values are **sealed** (encrypted with the Workspace Key). SQL cannot sum or average them; the core must compute and store.
- `observation_history` gets a row on every change and delete.
- A call carries an `Idempotency-Key`; `once(...)` in `api-submissions.ts` keeps the first answer for 24 hours. That protects against a retry of one call, not against the same figures arriving in a new call the next night.
- Retention (user guide, `10-metrics.md`) condenses or deletes values older than a keep time into longer periods, per Metric, opt-in, after a 7-day cancel window.

## Decisions (owner, 2026-12-11)

### 1. Raw records and the period's figure

Every value that arrives for a period is stored as a **raw record** of that period (what arrived, when, from which source, which Feed call). The **period's figure**, the one number every Widget, comparison, Workflow and export reads, is **computed from the raw records by the Metric's in-period aggregation** and written to the period's value row at once.

- **The core computes, not the database**, because the values are sealed: it opens the raw records it needs, works the figure out, seals it and writes it in the same transaction as the new record.
- **Design rule: values stay sealed, end to end.** Each value is encrypted with the Workspace Key, which is wrapped by the Installation key `ZIFFR_SECRETS_KEY` that only the app holds (ADR 0012). The database cannot decrypt, and no decrypt function exists. So the **core** opens the raw records, computes the in-period figure, seals it and writes it to the period's value row; **SQL never aggregates values**. Raw records and the folded summary record are sealed too. An unencrypted figure kept for SQL-side calculation was **rejected**: a copy of the database would then show the numbers.
- **Why the rolling fold also keeps recomputation cheap.** To recompute, the app must open every raw record of the period; folding caps that at K records plus one summary, however many readings arrive.
- **Readers do not change.** They still read one value per period, so `latest_observations`, Widgets, Derived Metrics, Approvals and the inter-period Aggregation stay as they are.
- A raw record has a **state**: live (counts), superseded (replaced by a later Feed set, see 4; does not count), voided (taken back by Undo or a Correction; does not count) or folded (rolled into a summary, see 3).

### 2. Two levels of aggregation, and their names

| Level | Question | Choices | Where |
| --- | --- | --- | --- |
| **In the period** | Several values arrived for one period: what is the period's figure? | **Last**, **First**, **Sum**, **Average**, **Min**, **Max** | Replaces the "A second value for the same period" field |
| **Between periods** | The periods add up into a longer one (quarter, year): what is the figure? | **Sum**, **Average**, **Last value**, **Does not combine** | The existing **Aggregation** field, unchanged |

The four Submission Rules become special cases and are **no longer separate settings**:

| Today | In-period aggregation |
| --- | --- |
| Overwrite with the newer value | **Last** |
| Add up all values | **Sum** |
| Reject a second value | **First** (describes the figure only: a second value is still **refused at the door** as today, so no raw record is kept for it) |
| Keep every value | **Last** (this is exactly what every reader shows today) |

**Existing data converts exactly.** Each existing period row becomes **one raw record** (the rows Keep every value left behind in the same period become further raw records, oldest first); the Metric gets the in-period aggregation from the table; no figure changes. A conversion test compares every period's figure before and after on a copy of the demo and of a larger seeded Workspace.

**Names (accepted).** The two levels must never blur in the form, the guide or the glossary:

- In the form and guide: **How a period's value is made** (in the period) and **How periods add up** (between periods; the existing field, renamed in words only).
- In the glossary: **Aggregation** keeps meaning "between periods" (it is already in use everywhere); the new level gets new entries (not "Period Rule", too close to Submission Rule, which it replaces): **Raw Record** (one value as it arrived), **Period Figure** (the number a period holds) and **In-period Aggregation**. **Submission Rule** is retired and listed under _Avoid_ for the new entries; the glossary keeps a pointer for a while so old text finds its way. The glossary and screen changes are a ticket.

**Average of averages, said plainly (guide and form).** When the in-period aggregation is Average and the periods add up by Average, the quarter is the plain average of the three monthly averages. A month with 100 readings counts the same as a month with 3. Ziffr does not weight them. If that is wrong for the Metric, choose Sum and a count Metric, or build a Derived Metric.

### 3. Consolidation: three layers, almost all automatic

A monthly Metric fed 1000 times a day would store 30,000 raw records a month. Storage must not depend on a person remembering a button.

**(a) At the Lock, raw records roll into the figure.** When a period locks (it has ended, no period locks before), its raw records are removed and the figure stays. If a period is **never locked**, they roll up **N days after the period ends** (default 35, a default and adjustable; a Workspace default with a Metric override). After this, a late value is a proposed Correction of the figure, as today.

**(b) Rolling fold while the period is open.** Ziffr keeps the **newest K raw records** (default a few hundred, a default and adjustable) and folds older ones into **one summary record** holding **sum, count, min, max, first and last**. That is enough to make the figure for every in-period aggregation (Average is sum divided by count). Folding happens in the same write that crosses K, so it needs no job.

**(c) By hand, with a preview.** A button on the Metric page: "31 readings in December become 1 figure: average 80.3". It shows what goes and what stays and asks for confirmation. It works on closed periods, and on an open one with a warning that later readings start counting again from the figure.

**The trade-off, in plain words.** A folded reading cannot be taken back on its own; only the newest K readings can. After the period closes, a wrong figure is fixed by a Correction of the figure, as today. Ziffr says this on the Metric page next to the setting, in everyday words.

**Rules around it**

- **History.** `observation_history` grows with every change. The history entries of records that are folded or rolled up are folded too: one entry per fold or roll-up ("31 readings became 1 figure: 80.3"), so history is bounded by the same rule as the records. The figure's own changes stay (they are what people read); only the per-reading entries go. Only readings adjacent in time are merged: a kept entry (a Correction, a person's own value, a baseline, an Undo, a reading still loose) ends a run, and readings after it start a new entry of their own, so the figure as a Correction left it stays the boundary of the history.
- **Undo.** Undo of a reading works while the record is unfolded: it is voided and the figure recomputed. Folded or rolled up, Undo says so and offers a Correction. Undo of a fold is not promised (still open, see the end).
- **Corrections and Locks.** A Correction changes the figure; the raw records of a locked period are already gone, so a Correction never has to edit them.
- **Approvals.** What an Approver judges is the figure so far, the same as today's running total. A new reading changes the figure and is judged again by the Workflow's own rules, unchanged.
- **Allowed range (spec 0107).** Accepted: judged on the Period Figure, not on each reading, because that is the number people read; a single reading outside the range that does not move the figure outside it does not stop anything. A Sum may cross the range by many small readings: that is caught on the reading that crosses it.
- **Retention.** Unchanged: it condenses or deletes by age into longer periods and finds one figure per period, because raw records are gone by then. It also removes any raw records still left in a period it deletes.
- **Does not combine** (the between-periods choice) does not limit consolidation: the in-period aggregation is what makes the figure.
- **Allowance.** A per-Workspace limit on raw records is a safeguard against runaway Feeds, never a product limit. Price stays per Metric only (spec 0029 and the owner's earlier decision). Hitting it says so by name, asks the Owner, and never silently drops a value.

### 4. Feeds: how they update, and what a call means

**How it updates** is chosen **per template**: **On a schedule** (the automation reads the source at set times), **When something changes** (the source tells the automation at once; it sends the changed rows) or **Both** (on change for speed, plus a full read every night as a safety net). Switching only turns triggers on or off; the mapping does not change. A source that cannot push offers On a schedule only.

- **Proven for Airtable, for real:** a scheduled read works; a change-triggered automation with a signature check works; an edit arrives in about 0.4 seconds; a forged ping is ignored; a cursor handles repeats. Two limits, said in the guide: the change webhook must be refreshed within 7 days, and Airtable's free plan has no outgoing automation (so it offers On a schedule only).
- "Both" is safe because the daily full read is identical to what Ziffr holds, and an identical set changes nothing (below).

**What a call means** is a setting of the **Feed**:

- **State** (default for new Feeds). A call is the **full set** for each period it names. The Feed's newest set for a period **replaces that same Feed's earlier set** for that period: the earlier raw records are marked **superseded** (not deleted, so history can show them until the roll-up), the figure is recomputed by the Metric's in-period aggregation, and the update goes through the normal path (Lock, allowed range, Approval, history "changed from X to Y").
  - **An identical set does nothing:** no history row, no Approval, no Workflow run, no notification. "Identical" is compared **inside the core by value** (sealed), never by stored bytes, and the answer to the Feed says only unchanged, changed or refused, never the held figure.
  - **An empty set is refused** unless the Feed sends an explicit "this period is empty" flag (accepted), because an empty export from a broken source would otherwise erase a month of figures. With the flag, the Feed's earlier set is removed and the figure recomputed.
  - **No source row id, no row matching, no deletes.** A removed source row is simply not in the new set. No pairing means no history that says "200 became 250" for a different row.
  - **Bounded storage.** Because a set is replaced as a whole, a state Feed stores each set as **one summary record** (sum, count, min, max, first, last, and a keyed fingerprint of the sorted values for the identical check), not as N rows. Row-level detail is not kept for state Feeds (accepted: the History panel cannot show the rows of a state set).
  - Other Feeds and people can still send to the same period; their raw records are not touched by this Feed's replacement.
- **Events** (default for **existing** Feeds, so nothing changes under a running Feed). Each item is a raw record, as every value is. The customer sends each once; the Idempotency-Key still covers a retry of one call.
- A **source row id** stays optional and comes later. Researched: Google Sheets and Excel have no stable row id; CSV, DATEV and GA4 exports have none; HubSpot, Shopify and Stripe do; line-item id stability in Xero and QuickBooks is unverified. State mode does not need it.

## Decision table

| # | Question | Decision |
| --- | --- | --- |
| 1 | Where is the logic? | Only in Derived Metrics and the Metric's aggregation; none in workflows or templates. |
| 2 | Who is the truth? | The source system. No conversion logic in Ziffr. |
| 3 | What is stored? | Every submitted value as a raw record of its period. |
| 4 | Who makes the figure? | The core, by the Metric's in-period aggregation (Last, First, Sum, Average, Min, Max), written to the period row at once; readers and the between-periods Aggregation unchanged. |
| 5 | The four Submission Rules? | Special cases: overwrite = Last, add up = Sum, reject = First (a description of the figure; a second value is still refused at the door), keep both = Last. Existing data converts with no figure changing. |
| 6 | Storage growth? | Three layers: roll into the figure at the Lock (or N days after the period ends); rolling fold of all but the newest K; manual button with preview. History folded with them. |
| 7 | What is lost by folding? | A folded reading cannot be voided alone; after closing, a Correction of the figure. |
| 8 | How can a Feed update? | Per template: schedule, change or both. |
| 9 | What does a call mean? | Per Feed: State (new Feeds) replaces the Feed's earlier set; Events (existing Feeds) adds. |
| 10 | Identical set? | Nothing happens; no history, Approval or Workflow run. |
| 11 | Names | Two levels kept apart: "How a period's value is made" and "How periods add up". |

## Decided and still open

**Decided by the owner (2026-12-11):** the design is accepted and the tickets are opened, test harness first; Reject stays refused at the door; a State Feed keeps one summary record and a keyed fingerprint (the History panel cannot show its rows); an empty set in State mode is refused unless the Feed sends an explicit "this period is empty" flag; the allowed range judges the Period Figure; the words Raw Record, Period Figure and In-period Aggregation are accepted and Submission Rule is retired; there is no shadow mode.

**Still open (only these):**

1. **Final numbers for K and N.** The defaults (K = 300 live raw records per period, N = 35 days after the period ends) are defaults and adjustable. Measure the size of a sealed record before fixing K.
2. **Does the allowance count raw records or Metrics?** Proposal: a high safeguard on raw records per Workspace (to be measured), never shown as a product limit.
3. **Undo of a fold or roll-up.** Not promised; a Correction is the way back. To be confirmed.
4. **Average of averages.** The plain caveat in the guide, or later a weighted choice for Average between periods.

## How we prove it

Owner requirement (2026-12-11): "this needs very thorough testing ... test this with all sort of extreme feeds that it really works". The feature changes how every figure is made, so it is not built until the way to prove it is built. Nothing here weakens an existing test.

### 1. Reference model and property tests

- A **plain in-memory calculator** (no database, no sealing, no shortcuts) applies the Metric's in-period aggregation to the full list of live raw values. It is the oracle: slow, simple, obviously right.
- A **seeded random generator** (the seed is printed on failure and can be replayed) runs thousands of operation sequences against the **real database through the core**: submit, void, correct, fold, consolidate, a Feed set replacing the same Feed's earlier set, Lock, Undo, and a restart in the middle (the process is dropped and the next step starts cold).
- After **every step** the stored Period Figure must equal the model's.
- Invariants checked on every run:

| Invariant | Meaning |
| --- | --- |
| Fold keeps the figure | For every aggregation, folding changes no figure. Average is kept as an exact sum and count, never an average of averages. |
| Repeat changes nothing | The same set sent again: no history row, no Approval, no Workflow run, no notification. |
| No decimal noise | Figures are exact (spec 0022): 0.1 + 0.2 is 0.3, however many values and in whatever order. |
| Order does not matter | The same values in any order give the same figure and the same fingerprint. |
| Nothing leaks | The answer to a Feed says only unchanged, changed or refused. |

### 2. Extreme Feeds

Fixtures in one shared folder, each run in both State and Events mode, with the expected answer written down before the feature exists.

| Case | What is sent | What must happen |
| --- | --- | --- |
| Size | 100,000 items in one call | Accepted or refused cleanly within the stated limit and the time budget; never a half-write. |
| Duplicates | The same value many times | Counted as sent in Events; one set with repeats in State; figure equals the model. |
| Order | The same set in a different order | Same fingerprint, so "unchanged". |
| Empty set | Nothing for a period | Refused with a plain reason, nothing changes; with the explicit "this period is empty" flag the Feed's earlier set is removed and the figure recomputed. |
| Numbers | Zero, negative, huge, tiny, many decimals | Exact figures, no overflow, no noise, no rounding surprise. |
| Not numbers | Text, empty text, NaN, Infinity, null, booleans | The whole call is refused with a plain reason; nothing stored. |
| Periods and Metrics | Wrong period boundaries, future periods, unknown Metrics, a Metric the Feed may not write | Refused (item by item or as a whole call, as decided in the ticket); never written to the wrong place. |
| Failure halfway | A batch that fails at item 5,000 | All or nothing; the earlier set stays. |
| Retry storm | The same Idempotency-Key, hundreds of times, in parallel | One effect. |
| Two Feeds | Two Feeds on one period | Each replaces only its own earlier set. |
| Alternating | A Feed switching between set A and set B | Each switch is a change, each repeat is nothing; history shows only real changes. |
| Mixed with people | A Feed and human values on one period | Human values are never touched by a Feed replacement. |
| Locked period | A Feed value for a locked period | Becomes a proposed Correction; the figure is unchanged until approved. |
| Held value | A value outside the allowed range | Held as today; the range judges the Period Figure. |

### 3. Concurrency

- **Hundreds of writers** on one period at once: the final figure equals the model run on the same values; no lost update, no deadlock.
- **A fold running while values arrive:** no value is counted twice or lost.
- **A crash in the middle of a fold** (the process is killed at each step in turn): the next run resumes or rolls back safely; the figure is the same as before.
- **A Lock arriving mid-write:** each write is either before the Lock (in the figure) or after it (a proposed Correction); never in between.
- **Lock order:** one written order for the locks (period, then Metric, then Workspace counters), and a test that fails if two code paths take them in a different order.

### 4. Conversion

Seed a large, varied dataset: all four Submission Rules, Breakdown rows, Superseded Values, held periods, sealed and not yet sealed rows, and a key rotation in progress. Capture every figure and every history row before the migration, run it, capture again: **byte-identical**. The same test runs in the upgrade test (`scripts/upgrade-test.sh`).

### 5. Consolidation at volume

1,000 values a day for a month on a monthly Metric (30,000 values). Measure and write down: rows stored, time to recompute, memory. The figure equals the model at each stage (before, during and after the fold, after the roll-up). Also: history thinning keeps the figure's own changes; a sealed Workspace without its key (the fold must refuse, not corrupt); **key rotation during a fold**.

### 6. A real source

The Airtable run happens again, end to end, by hand with a key (not in CI): an edit, rapid edits, a replay from the cursor, the daily full read twice with no change, and a changed row in a Sum Metric.

### 7. Speed budgets

Stated as numbers in the tickets, measured on the CI machine class, with a test that fails when they are broken:

- Recompute of a figure within a stated time for K raw records (K = 300 by default, and a 30,000 case).
- A 10,000-item Feed call within a stated time.
- **No full table scans:** the query plans of the write, recompute, fold and Feed-replace queries use an index; a test fails if a sequential scan appears on `raw_records`.

### 8. Safeguards beyond tests

There are no customers, so there is no shadow mode and no waiting period. The bar is that the tests above **prove** that both the in-period and the between-periods aggregation are correct: the reference model with property tests on the real database, the extreme Feeds, concurrency, conversion before and after, volume and the real Airtable runs. Readers use the Period Figure from the start; the conversion test proves the figures are identical.

- **Nightly soak.** A plain nightly seeded test, like the Methods nightly (`.github/workflows/methods-nightly.yml`, a cron entry): the model-versus-database generator runs longer than a pull request may take, with a new seed each night; a failure prints the seed and opens an issue. No "green for N nights" gate. Built as `.github/workflows/soak-nightly.yml` and `pnpm --filter @ziffr/core test:soak`; documented in `docs/guides/how-we-know-the-numbers-are-right.md`.
- **Mutation testing** (Stryker, already used in this repo) on the new aggregation module: surviving mutants are fixed by tests, not ignored.
- **100 % coverage** (lines and branches) on the new aggregation module, enforced in CI.

### Definition of done

- The reference model and generator pass thousands of sequences, with the seed of the last run recorded in the pull request.
- Every extreme-Feed case above has a test, in State and in Events mode.
- The concurrency and crash tests pass.
- The conversion test shows every figure and history row byte-identical.
- The volume run and the speed budgets are written down and met; no sequential scan.
- The Airtable run passed by hand and is described in the pull request.
- The nightly soak runs.
- Mutation score and 100 % coverage on the aggregation module.

## Tickets (opened 2026-12-11, test harness first)

Order is the build order. Sizes in Claude Code time: **S** under an hour, **M** one to three hours, **L** three to six hours, in a worktree, without waiting for CI. Opus review where the ticket decides who can see or change a value. **The test harness comes first: it is built before the feature and fails (or is skipped with a reason) until the feature exists.**

**Test harness (built before the feature)**

- **H1. Reference model and operation generator (L).** The plain calculator, the seeded generator, the invariants, the replay of a seed, the real-database runner on the shared test stack. Done when it passes on today's four Submission Rules (the old behaviour is the first thing the model must match).
- **H2. Extreme-feed fixtures (M).** All cases of section 2 as data plus the expected answers, usable in State and Events mode. Needs: H1.
- **H4. Nightly soak (S).** A plain nightly seeded test with a cron entry like the Methods nightly, a fresh seed each night, a failure that prints the seed and opens an issue. Needs: H1.

**Feature**

1. **Conversion migration (M, Opus).** `raw_records` table (sealed value, state, source, Feed call), in-period aggregation column on Metrics, each existing period row becomes a raw record, Keep every value's older rows too, rule mapped as above; demo-seed flag set; upgrade test. Done when the byte-identical conversion test (section 4) passes. Needs: H1.
2. **Core write path and figure per aggregation, sealed (L, Opus).** `record_value` stores a raw record and recomputes and writes the figure for Last, First, Sum, Average, Min, Max in one transaction; Lock, Approval, allowed range, daily limit as today; the aggregation module at 100 % coverage and mutation-tested. Readers use the Period Figure from the start; the conversion test proves identical figures. Needs: 1, H1.
3. **Void, Undo and Correction recompute (M, Opus).** Taking back a raw record recomputes the figure; folded or locked says so and offers a Correction. Needs: 2.
4. **Rolling fold and the roll-up job (L).** The summary record, folding at K, roll-up at the Lock and N days after the period ends, a Workspace default and a Metric override; crash-safe and resumable (section 3). Needs: 2, 3.
5. **Manual consolidation with preview (M).** The button, the preview wording, confirmation, open and closed periods. Needs: 4.
6. **History thinning (M).** Fold the per-reading history of folded records; keep the figure's own changes; Retention's delete cleans leftovers. Needs: 4.
7. **Feed State and Events with supersede (L, Opus).** The Feed setting and endpoint field, existing Feeds on Events, new on State; replacement of the Feed's earlier set, summary record with fingerprint, identical set does nothing, size and rate limits; all of H2 passes. Needs: 2, 4, H2.
8. **Template "How it updates" (M).** Airtable first: schedule, change, both; signature check; webhook refresh within 7 days; the free-plan limit. Needs: 7.
9. **Form, guide and glossary words (M).** The Metric form fields and wording, the two-levels explanation, average of averages, the folding trade-off, the Feed page ("last call: unchanged / changed"), glossary entries and retirement of Submission Rule; chapters `04-connecting.md` and `10-metrics.md`. Needs: 2, 7.
10. **Real Airtable run, volume run and speed budgets (M).** Sections 5, 6 and 7 (the Airtable runs, volume and budgets): the by-hand Airtable script (not in CI), the 30,000-value run with measured numbers written into the spec, the budget tests and the query-plan check. Needs: 8, 4.
11. **Plan allowance (S).** The safeguard on raw records per Workspace, its message to Owners, and a measure of the real record size. Needs: 2.

## Ticket 4: how the fold was built (#2675)

- A summary is eight live Raw Records of the period (`summary_part`: first, last, min, max, count, sum, exact_hi, exact_lo) in the sealed `value` column. Sum stays the chain of rounded steps; Average is exact because the exact total is kept as two doubles (`exact_hi` and `exact_lo`), also after a fold and a later value.
- The write that crosses K (default 300; `raw_keep_newest` on the Workspace or a Metric) deletes the older values and the old summary and writes the new one, in the same transaction, under the same lock order.
- Undo of a write that was folded is refused ("Propose a Correction instead"); a Correction needs no Raw Record edit.
- At the Lock all Raw Records of the period go (`roll_up_locked_period`); a period never locked is folded `raw_roll_up_days` (default 35) after it ends by the nightly job `POST /api/jobs/raw-records` (02:50 UTC).
- Known limit (#2790): after a Correction or an Undo, the stored figure stands in for the Raw Records it replaced, so an Average then means the average of what counts, not of every value that came in (10 and 20, a Correction to 18, then 30 gives 24, pinned in `raw-records-take-back.db.test.ts`). The guide says so (`10-metrics.md`), since Average is offered. The other two follow-ups of #2790 need no code: a choice made since ticket 9 writes both columns (`storedChoice`), so the trigger that maps the Submission Rule never resets one, and the fold bounds what a write reads.
- A Lock roll-up removes only Raw Records that are no longer live, so an unlock followed by a new value keeps the Average exact (`raw-records-fold.db.test.ts`).

## Ticket 11: how the allowance was built (#2682)

- **Rule.** A Workspace may hold `raw_allowance_of(ws)` live Raw Records: its own `workspaces.raw_allowance` (Installation Admin, 10 to 100,000,000), else the greater of 100,000 and 2,000 for each Metric of its plan's Workspace Limit. A write is refused when it would leave the Workspace over it, counting what the write adds (the value, a baseline, the summary parts) less what it removes (the period it replaces, the values it folds); a write that adds no row on balance always passes. Refused: database error `ZF456`, outcome `rejected_raw_allowance`, API code `raw_allowance` (409, in a batch `results[].code`), words without any number. Nothing is deleted, no figure changes.
- **Measured size.** A sealed Raw Record value is under 200 characters (asserted in `raw-allowance.db.test.ts`); with the row's own columns and its index entries a record is of the order of 250 bytes, so the default of 100,000 is about 25 MB per Workspace. The default is generous on purpose: a period holds at most K + 8 rows (K = 300), so 100,000 is more than 300 full periods. Not yet measured with `pg_total_relation_size` on a big stack (part of ticket 10).
- **Atomic, not cheap.** The count stops at the allowance and runs on the partial index `raw_records_live_workspace`, but it reads one index entry per live row of the Workspace (about 90,000 near the default, up to 1e8 with an adjusted allowance) on every growing write, while the period's lock is held. A per-Workspace counter kept by every path that adds, folds, supersedes, voids or erases a Raw Record would make it constant; that touches too many paths for this ticket, so it is a follow-up. Within a tenth of the allowance (at most 1,000 rows) of it, the write takes the Workspace's advisory lock after the period's (lock order: period, Metric, Workspace) and counts again, so the last rows are exact. Further out nothing is locked; writes that read the count at the same moment may together pass that margin by the rows they add (up to ten each), which is the documented slack.
- **Floor for the biggest plans (for the owner).** A Workspace whose plan has no Metric limit, and any Workspace inside an Organisation Metric pool (no plan limit of its own), gets the floor of 100,000, so the largest customers get the smallest allowance. The rule is unchanged here; a suggested alternative is a high floor (for example 10,000,000) for unlimited plans.
- **Told once.** `claim_raw_allowance_notice` marks the allowance number told (`raw_allowance_told`), so the Owners get one notice (in app and by their Delivery Preference) for each number; raising the allowance and reaching the new one tells again.
- Not built: no screen sets the allowance yet (core function `setRawAllowance`, Installation Admins only, audited).
- The volume run and the measured record size are in ticket 10 below.

## Ticket 10: the volume run, the budgets and the real run (#2681)

Measured on 2026-12-30 on an Apple laptop against a local Supabase, sealed, in `raw-records-volume.db.test.ts`. A CI runner is slower, so each budget is far above its measured time.

| Case | Measured | Budget (the test fails above it) |
|---|---|---|
| Read and open 30,000 live Raw Records of a period | 250 to 370 ms | 30 s |
| A write that reads 30,000 and folds them | 0.8 s | 30 s |
| A write on a folded period (K = 300) | 125 ms | 5 s |
| The roll-up at the Lock | 22 ms | 15 s |
| A write on a period of 300 values that folds (K = 300) | 100 to 150 ms | 5 s |
| A 10,000-item State call | 100 ms | 30 s |
| A write, and a changed State call, beside a set and 30,000 values | 0.57 s | 30 s |

- **11,000 real writes into one monthly period** (a sum): 39 to 45 ms a write from the first thousand to the last, 308 Raw Records and 300 history entries stored, the figure equal to the model at every 1,100th write. The test stops at 11,000 because the local test script ends a run after 15 minutes; `ZIFFR_VOLUME=30000` runs the full month (about 20 minutes of writes) where there is no such limit. The daily limits are lifted for that run.
- **Record size.** 213 bytes for a sealed Raw Record with its indexes (`pg_total_relation_size` of 30,000 rows in a fresh table), so the default allowance of 100,000 is about 21 MB per Workspace.
- **Memory.** The test process stays at about 260 to 450 MB resident, with no growth that follows the number of values.
- **No sequential scan.** The test analyses the table with 30,000 rows of another Workspace in it, then runs a write, the rolling fold, a Feed replacement, a whole fold and the roll-up at the Lock, and fails if Postgres's `seq_scan` counter for `raw_records` moved. The nightly roll-up's search for periods that are due (`rollup_candidates`) reads the whole table and is not one of these. Neither is the allowance count of a Workspace that holds nearly every row of the table: Postgres then reads the table because that is cheaper.
- **Keys.** Without the Workspace Key the fold and the write refuse and every row stays as it was. A key that changes while a folding write is on its way leaves rows under both versions and the same figure.
- **Found and fixed.** The write path, the Feed replacement and the check for a rolled-up period read a period's live Raw Records in one call, which the database API cuts off (1,000 rows on a self-hosted Installation, 20,000 on the development stack). A period that holds a Feed's set is never folded, so it can pass that; every later write then failed. They now read in pages (`raw-live-read.ts`).
- **The real run** (section 6) is `scripts/airtable-real-run.mjs`, run by hand; its comment says what it needs. Not run yet.

## Notes from ticket 7 (State and Events with replacement)

- A set is stored as one summary of eight Raw Records marked with the Feed's id and a keyed fingerprint of its sorted values (never a plain hash). A period that holds Feed sets is not folded or rolled up, so time order stays exact; this is a known limit.
- Taking away the only thing in a period (an empty flag from the Feed with no other value or set left) is refused with `would_be_empty`: a period always keeps a figure. Owner may overrule.
- The pre-recording checks (Unusual Value, a Lock's proposed Correction) see the set's own figure, and 0 on removal.
- A State call may carry up to 20,000 items; an Events call keeps 500.
- A State call holds at most 2,000 sets (distinct Metric and period), refused with a 400 before any work: a longer call could outlive the ten minutes its batch holds the Feed and overwrite newer data.

### A resend after a roll-up, a Correction or a person's value (fix round 1 of ticket 7)

- **A period that holds a live Feed set is never rolled up, folded or consolidated** (the nightly job, the Lock's roll-up, the rolling fold and Consolidate all leave it; Consolidate says why in plain words). A set is already one summary; folding it would take it for the period's old summary and count it twice when the Feed sent it again. The Lock still removes the Raw Records that are no longer live.
- **The Feed's last set is remembered apart from its rows** (`feed_set_marks`: Feed, Metric, period, keyed fingerprint). A resend of that same set is answered `unchanged` and writes nothing, even when the set's rows are gone because of a Correction, because a person's value on the mismatch path superseded every live row, or because the Lock cleaned up. So a person's corrected figure is never inflated by a routine resend (set [5], corrected to 9, resend [5]: the figure stays 9). A set that really changed, in a period where its rows are still live, is written as the new set. An empty answer from the Feed that removes its live set forgets the mark.
- **A person's value stands (round 2).** When the Feed has a mark for the period but none of its rows is live (a person's value or a Correction took the set's place), a *changed* set is refused with `period_edited_by_person` ("a person changed this period's figure; the Feed's new set was not used", no numbers): nothing is written or proposed, the figure stays, and the Workspace's Owners are told once for each Feed and period (claimed in one atomic update on the mark, so a retrying Feed sends one notice). The identical set stays `unchanged`. An empty answer with no live set to remove does not forget the mark, so an empty answer followed by a resend of the old set cannot count it beside the person's value. A period with no person's edit still takes a changed set as the Feed's new set. An Owner clears the situation by undoing the person's change (the set's rows come back and the mark matches them), or the next period starts fresh; no screen is built for it. **For the owner to decide:** the alternative is that the Feed's new set replaces the person's value (the Feed wins); the safe default chosen here is that the person wins and the Feed is told, because adding the set beside the person's figure counted it twice without a word.
- **Feed wins over other channels (owner, 2026-12-13).** The open question above is decided as a switch on the Feed, **on by default** (also for Feeds that exist), named in plain words "Feed wins over other channels" (column `wins_over_people` of `feeds`; Owners and Admins set it on the Feeds page). **On:** a changed set after a person's value or Correction replaces it: the same write that supersedes the Feed's earlier set also supersedes the live Raw Records that people wrote for the period (no Feed owns them and their source is a way a person enters a value: the web form, which is also the self-check, a Correction, mail, Slack, Telegram, Teams or WhatsApp), so Undo of the write brings them back and the figure follows the Feed. Values other programs sent (an Access Key, MCP, a Connector, an Events-mode Feed) stay, as do other Feeds' sets. The Owners are told once, and the notice names the Feed. **Off:** the behaviour above, a refusal with `period_edited_by_person` and its notice. In both modes an identical resend stays `unchanged` and a locked period answers `locked`. Values from an assistant (MCP) count as from a program: they stay. If the period already holds a rolled-up summary of earlier values, the Feed's changed set is refused and the Owners are told, because the summary cannot be split. Nothing else about the modes changes.
- Limit, said honestly: a period that holds a live Feed set is never folded, rolled up or consolidated, so its Raw Records stay as the Feed sent them (up to eight per set) and count towards the allowance; time order inside it stays exact.
- Undo of a Correction brings the set's rows back, and the mark still matches them. The mark follows the rows (a trigger, `feed_marks_follow_rows`): when the Feed's own write is taken back its rows are voided and the mark goes with them, so the Feed's next set is a first write and replaces, never refused as "a person changed the period"; when rows come back live the mark is set to their fingerprint and the notice is owed again, so a second edit by a person is told once more. A live Feed row that is deleted takes the mark with it. A Correction keeps the mark (its rows are voided with the write that took them out). The refuse-or-replace decision above is unchanged. The State sequences (`feed-state-sequences.db.test.ts`) run two State Feeds and a person against the reference model `FeedStateModel`.
- A set that meets a Lock after the Feed's own check is answered `locked`: no proposal, no notification, nothing written.
- A State set of one value may carry a Breakdown (changed 2026-12-29: the GitHub Feed sends such sets). A set of several values with one is refused (`breakdown_not_allowed`) with the earlier set staying, because their Breakdowns cannot be merged. The Raw Records still hold numbers only: the Breakdown is kept on the period's value, sealed, and each set's write replaces it (a set without one, and an empty set, take it away). Its rows are part of the set's fingerprint, in any order, so a changed Breakdown with the same value is a change; a set without one has the fingerprint it always had. Where other values count towards the figure beside the set, the rows are only the set's and need not add up to it. As for any value with a Breakdown, such a write cannot be undone.
- `would_be_empty` stays; its words say only that the set is empty and the period would be left without a figure, not whether another person has a value there.
