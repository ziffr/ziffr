# 0110 Raw records, in-period aggregation, consolidation and how a Feed updates

**Status:** draft. **Tracking issue:** #2647 (Feeds: send each source row as its own value with a stable id? Template only transports). No security review yet; the tickets marked Opus below are the review list.

Rewritten on 2026-12-11 after the owner's decisions of that day. It builds nothing. It builds on spec 0012 (Feeds), spec 0043 (Automation templates for Feeds), spec 0048 (Warehouse Feeds), spec 0107 (Allowed range) and spec 0029 (Sizes and limits). The highest spec on `origin/main` was 0109 (How Ziffr judges numbers); no open pull request claims a number above it, so this is **0110**. There are no customers yet, so anything below may still change, and nothing needs to be kept for compatibility except that **existing figures do not change**.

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
| Reject a second value | **First** (see open question 2) |
| Keep every value | **Last** (this is exactly what every reader shows today) |

**Existing data converts exactly.** Each existing period row becomes **one raw record** (the rows Keep every value left behind in the same period become further raw records, oldest first); the Metric gets the in-period aggregation from the table; no figure changes. A conversion test compares every period's figure before and after on a copy of the demo and of a larger seeded Workspace.

**Names (open question 1).** The two levels must never blur in the form, the guide or the glossary. Proposal:

- In the form and guide: **How a period's value is made** (in the period) and **How periods add up** (between periods; the existing field, renamed in words only).
- In the glossary: **Aggregation** keeps meaning "between periods" (it is already in use everywhere); the new level gets new entries (not "Period Rule", too close to Submission Rule, which it replaces): **Raw Record** (one value as it arrived), **Period Figure** (the number a period holds) and **In-period Aggregation**. **Submission Rule** is retired and listed under _Avoid_ for the new entries; the glossary keeps a pointer for a while so old text finds its way.

**Average of averages, said plainly (guide and form).** When the in-period aggregation is Average and the periods add up by Average, the quarter is the plain average of the three monthly averages. A month with 100 readings counts the same as a month with 3. Ziffr does not weight them. If that is wrong for the Metric, choose Sum and a count Metric, or build a Derived Metric.

### 3. Consolidation: three layers, almost all automatic

A monthly Metric fed 1000 times a day would store 30,000 raw records a month. Storage must not depend on a person remembering a button.

**(a) At the Lock, raw records roll into the figure.** When a period locks (it has ended, no period locks before), its raw records are removed and the figure stays. If a period is **never locked**, they roll up **N days after the period ends** (default 35; a Workspace default with a Metric override). After this, a late value is a proposed Correction of the figure, as today.

**(b) Rolling fold while the period is open.** Ziffr keeps the **newest K raw records** (default a few hundred) and folds older ones into **one summary record** holding **sum, count, min, max, first and last**. That is enough to make the figure for every in-period aggregation (Average is sum divided by count). Folding happens in the same write that crosses K, so it needs no job.

**(c) By hand, with a preview.** A button on the Metric page: "31 readings in December become 1 figure: average 80.3". It shows what goes and what stays and asks for confirmation. It works on closed periods, and on an open one with a warning that later readings start counting again from the figure.

**The trade-off, in plain words.** A folded reading cannot be taken back on its own; only the newest K readings can. After the period closes, a wrong figure is fixed by a Correction of the figure, as today. Ziffr says this on the Metric page next to the setting, in everyday words.

**Rules around it**

- **History.** `observation_history` grows with every change. The history entries of records that are folded or rolled up are folded too: one entry per fold or roll-up ("31 readings became 1 figure: 80.3"), so history is bounded by the same rule as the records. The figure's own changes stay (they are what people read); only the per-reading entries go.
- **Undo.** Undo of a reading works while the record is unfolded: it is voided and the figure recomputed. Folded or rolled up, Undo says so and offers a Correction. Undo of a fold is not promised (open question 5).
- **Corrections and Locks.** A Correction changes the figure; the raw records of a locked period are already gone, so a Correction never has to edit them.
- **Approvals.** What an Approver judges is the figure so far, the same as today's running total. A new reading changes the figure and is judged again by the Workflow's own rules, unchanged.
- **Allowed range (spec 0107).** Judged on the figure, because that is the number people read; a single reading outside the range that does not move the figure outside it does not stop anything. A Sum may cross the range by many small readings: that is caught on the reading that crosses it.
- **Retention.** Unchanged: it condenses or deletes by age into longer periods and finds one figure per period, because raw records are gone by then. It also removes any raw records still left in a period it deletes.
- **Does not combine** (the between-periods choice) does not limit consolidation: the in-period aggregation is what makes the figure.
- **Allowance.** A per-Workspace limit on raw records is a safeguard against runaway Feeds, never a product limit. Price stays per Metric only (spec 0029 and the owner's earlier decision). Hitting it says so by name, asks the Owner, and never silently drops a value.

### 4. Feeds: how they update, and what a call means

**How it updates** is chosen **per template**: **On a schedule** (the automation reads the source at set times), **When something changes** (the source tells the automation at once; it sends the changed rows) or **Both** (on change for speed, plus a full read every night as a safety net). Switching only turns triggers on or off; the mapping does not change. A source that cannot push offers On a schedule only.

- **Proven for Airtable, for real:** a scheduled read works; a change-triggered automation with a signature check works; an edit arrives in about 0.4 seconds; a forged ping is ignored; a cursor handles repeats. Two limits, said in the guide: the change webhook must be refreshed within 7 days, and Airtable's free plan has no outgoing automation (so it offers On a schedule only).
- "Both" is safe because the nightly full read is identical to what Ziffr holds, and an identical set changes nothing (below).

**What a call means** is a setting of the **Feed**:

- **State** (default for new Feeds). A call is the **full set** for each period it names. The Feed's newest set for a period **replaces that same Feed's earlier set** for that period: the earlier raw records are marked **superseded** (not deleted, so history can show them until the roll-up), the figure is recomputed by the Metric's in-period aggregation, and the update goes through the normal path (Lock, allowed range, Approval, history "changed from X to Y").
  - **An identical set does nothing:** no history row, no Approval, no Workflow run, no notification. "Identical" is compared **inside the core by value** (sealed), never by stored bytes, and the answer to the Feed says only unchanged, changed or refused, never the held figure.
  - **No source row id, no row matching, no deletes.** A removed source row is simply not in the new set. No pairing means no history that says "200 became 250" for a different row.
  - **Bounded storage.** Because a set is replaced as a whole, a state Feed stores each set as **one summary record** (sum, count, min, max, first, last, and a keyed fingerprint of the sorted values for the identical check), not as N rows. Row-level detail is not kept for state Feeds (open question 6).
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
| 5 | The four Submission Rules? | Special cases: overwrite = Last, add up = Sum, reject = First, keep both = Last. Existing data converts with no figure changing. |
| 6 | Storage growth? | Three layers: roll into the figure at the Lock (or N days after the period ends); rolling fold of all but the newest K; manual button with preview. History folded with them. |
| 7 | What is lost by folding? | A folded reading cannot be voided alone; after closing, a Correction of the figure. |
| 8 | How can a Feed update? | Per template: schedule, change or both. |
| 9 | What does a call mean? | Per Feed: State (new Feeds) replaces the Feed's earlier set; Events (existing Feeds) adds. |
| 10 | Identical set? | Nothing happens; no history, Approval or Workflow run. |
| 11 | Names | Two levels kept apart: "How a period's value is made" and "How periods add up". |

## Open questions for the owner

1. **Names.** Confirm "How a period's value is made" and "How periods add up" for the form and guide, and **Raw Record**, **Period Figure** and **In-period Aggregation** for the glossary, with Submission Rule retired. Avoid "Period Rule" (too close to the old name).
2. **Reject = First.** Today a second value is refused at the door. In the new model it can instead be kept as a raw record that does not change the figure (a full record of what was sent, and one rule for Feeds) or still be refused. Proposal: keep it, so state Feeds work the same everywhere, and say in the answer "kept, the figure stays". Figures are identical either way.
3. **Defaults for K and N.** Proposal: K = 300 live raw records per period, N = 35 days after the period ends. Measure the size of a sealed record before fixing K.
4. **Does a Feed's allowance count raw records or Metrics?** Proposal: a high safeguard on raw records per Workspace (to be measured), never shown as a product limit.
5. **Undo of a fold or roll-up.** Not promised; a Correction is the way back. Confirm.
6. **State Feeds keep no row-level detail.** One summary per set keeps storage bounded and the identical check cheap, but the History panel cannot show the rows of a state set. Confirm, or ask for rows up to a small cap.
7. **Allowed range on the figure.** Confirm that the range judges the figure and not each reading (above).
8. **Average of averages.** Confirm the plain caveat is enough, or whether Average between periods should offer a weighted choice later.

## Tickets (to be opened after the owner has answered; not opened)

Order is the build order. Sizes in Claude Code time: **S** under an hour, **M** one to three hours, **L** three to six hours, in a worktree, without waiting for CI. Opus review where the ticket decides who can see or change a value.

1. **Conversion migration (M, Opus).** `raw_records` table (sealed value, state, source, Feed call), in-period aggregation column on Metrics, each existing period row becomes a raw record, Keep every value's older rows too, rule mapped as above; demo-seed flag set; upgrade test. Done when a before-and-after test shows every figure identical.
2. **Core write path and figure per aggregation, sealed (L, Opus).** `record_value` stores a raw record and recomputes and writes the figure for Last, First, Sum, Average, Min, Max in one transaction; Lock, Approval, allowed range, daily limit as today. Needs: 1.
3. **Void, Undo and Correction recompute (M, Opus).** Taking back a raw record recomputes the figure; folded or locked says so and offers a Correction. Needs: 2.
4. **Rolling fold and the roll-up job (L).** The summary record, folding at K, roll-up at the Lock and N days after the period ends, a Workspace default and a Metric override. Needs: 2, 3.
5. **Manual consolidation with preview (M).** The button, the preview wording, confirmation, open and closed periods. Needs: 4.
6. **History thinning (M).** Fold the per-reading history of folded records; keep the figure's own changes; Retention's delete cleans leftovers. Needs: 4.
7. **Feed State and Events with supersede (L, Opus).** The Feed setting and endpoint field, existing Feeds on Events, new on State; replacement of the Feed's earlier set, summary record with fingerprint, identical set does nothing, size and rate limits. Needs: 2, 4.
8. **Template "How it updates" (M).** Airtable first: schedule, change, both; signature check; webhook refresh within 7 days; the free-plan limit. Needs: 7.
9. **Form, guide and glossary (M).** The Metric form fields and wording, the two-levels explanation, average of averages, the folding trade-off, the Feed page ("last call: unchanged / changed"), glossary entries and retirement of Submission Rule; chapters `04-connecting.md` and `10-metrics.md`. Needs: 2, 7.
10. **Tests, including a real Airtable run (M).** A script against a real base, run by hand with a key, not in CI: scheduled read twice (no change), an edit, a removed row, a forged ping, a repeat from the cursor. Needs: 8.
11. **Plan allowance (S).** The safeguard on raw records per Workspace, its message to Owners, and a measure of the real record size. Needs: 2.
