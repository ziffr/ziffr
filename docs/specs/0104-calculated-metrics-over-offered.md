# 0104 Calculated Metrics over offered inputs

**Status:** draft; tickets 1 to 5 built (5: reading and showing). **Tracking issue:** none yet; opened with the tickets. No security review yet; the tickets marked Opus below are the review list.

Written after the owner's decisions of 2026-12-10. Builds on spec 0088 (Offers; the Beyond members switch), spec 0100 (Offered Metrics in widgets, decks and analysis) and the Derived Metric (`packages/core/src/derived-metrics.ts`).

**Amends spec 0088.** 0088 decided that a Derived Metric cannot be built in the target from Offered inputs ("Derived Metrics built from an Offered Metric (decided)", under "What can use an Offered Metric"). That is changed for the Offers whose source allows it, as below. One sentence is added to 0088's decisions (the no-chain rule, decision 3 here); nothing else in 0088 is edited.

## Why

A fund, a group or a department wants "revenue minus cost", "ARR per head" or "share of plan" over numbers that live in another Workspace. Today it can only put the inputs side by side (spec 0100). The owner decided the source may allow a calculation, per Offer, knowing what that means: the target keeps numbers of its own. This spec says how that stays understandable, bounded and revocable.

## What the code does today (checked on `main`, 2026-12-10)

- A Derived Metric is built only from Metrics its maker owns or edits and never receives observations directly (GLOSSARY, Derived Metric). The engine computes per period from the inputs' final values (`derived-metrics.ts`).
- An Offered Metric is read live, never stored in the target (0088; `readOfferedMetrics`). Its Offer has the Beyond members switch, off by default, and the Offer is served only while its maker still has the right to offer (0088 D3).
- Nothing today stops a Metric that is itself offered-in from being offered on, because nothing could be built on one. Decision 3 closes that on purpose.

## Decisions (owner, 2026-12-10, unless marked)

**1. A switch per Offer, "Allow use in calculated Metrics".** The source allows it **per Offer**, not per Organisation. It is **off by default** and set by whoever may make the Offer (0088 D3: the Metric Owner, a Workspace Owner, an Admin for a Metric they own); turning it off follows the same rule as turning off Beyond members (the maker, the Metric Owner and any Workspace Owner of the source). The screen text, in plain words: "Lets Workspace X keep a copy of these numbers inside a calculation. A calculation over one number is an exact copy. The copy stays with X even if you stop offering." The switch is independent of Beyond members (see decision 4 for how they combine). Making an Offer with the switch on, or turning it on later, is one clear confirm step.

**2. Withdrawal keeps the history and stops the future.** When the Offer is withdrawn, ends for any reason in 0088 "Ending an Offer", or the switch is turned off, the calculated Metric **keeps every value it already has** and **takes no new ones**. It is marked "Source withdrawn" (on its page, in the picker and on tiles that show it), its Metric Owner is told, and it can be archived or deleted like any Metric of the target. The source's Offer screen shows, after the end and while the Offer exists: "**n values kept by Workspace X**", with the count only (no name of the calculated Metric, no values). **The source cannot delete them.** The consent that allowed the keeping is what ended, not the right of the numbers to be kept; the screen says so ("These were allowed while the Offer ran. Ending the Offer does not take them back"). A re-made Offer with the switch on does not revive a stopped Metric by itself; the target's Metric Owner may press "Resume" if every input is served again (decision 5). Pause and resume of an archived source Metric (0088) pauses and resumes the calculation, it does not mark it "Source withdrawn".

**3. No chains.** Every offered number is **at most one hop from its source**.
- An Offered Metric can never be offered on by the target.
- A calculated Metric that uses an offered input can never be offered on, and can never be an input to an Offer or to a Total of another Workspace. The Offer screen refuses it with the reason.
- The core refuses at the Offer's creation and again on every read; a guard test lists the places. This is the sentence added to 0088: "An Offered Metric is never offered on, and a Derived Metric that uses one is never offered on (spec 0104)." Reason: a chain would let the source lose track of who holds what, make withdrawal mean nothing two hops away, and make "n values kept by X" untrue.

**4. Visibility: the source sets the ceiling, the target only narrows.** Read "audience" as the set of people and paths that may see the numbers.
- A calculated Metric built on an offered input is visible to **target members only** (non-Guest members, as for an Offered Metric, 0088 D2), **unless every offered input has Beyond members on**; then it follows that switch ("strictest of its inputs"). Own inputs in a mixed formula follow the same rule: the audience is the strictest of all inputs, and an own input never widens an offered one.
- The target's Metric Owner may **narrow** with Shares and Groups (a Share to named members or a Group of members), **never widen**. A Share to a Guest, a View Link, an Access Key, a Personal Webhook or a Deck share is **refused** while any offered input lacks Beyond members; the refusal names the input's source ("Offered by Alder: not for outside use").
- When the source tightens (Beyond members off, switch off, Offer withdrawn) the calculated Metric's audience **tightens at once**: the check is made on every read, not when the Share was made, so a Share that already exists stays stored but is not served. Existing View Links, Deck shares, sent mail and Snapshots follow 0088 "Ending an Offer" and D5 for what they already hold.
- Order of the checks on every read: the source's ceiling first, then the Share. The result is the intersection, never the union.

**5. What a calculated Metric over offered inputs can be and do in version 1** (recommendation, to confirm).
- **Made** in the new-Metric flow "Calculated from other Metrics", where the input picker lists Offered Metrics whose Offer has the switch on, grouped "From Alder" like the Widget picker (0100 D5). A formula using an offered input says so on its page: "Uses numbers offered by Alder".
- **Drawn:** a calculated Metric is an ordinary Metric of the target, so it works in **Widgets, Decks, Analysis and comparison** with no extra code, under decision 4's audience. A Widget over it is not an "offered" tile (no "Offered by" marker; a small "Calculated from offered numbers" note on its page).
- **Alerts, Targets, Workflows:** a Target (a goal on a calculated Metric) is **allowed**, it is the target's own number. **Alerts: not in version 1**, because the source's Offer can end between two values and an Alert on a stopped Metric needs its own stop rules (0088 ticket 8 shows the cost). **Workflows, Submitters, Approvals: never**: nobody is asked for a value of a calculated Metric.
- **Totals** (a Derived Metric that adds a list of Metrics) over offered inputs: same rules, not in version 1 (the parts list adds an end-of-part rule that needs its own thought).
- **Limits:** at most **10** offered inputs per calculated Metric and **200** calculated Metrics with offered inputs per Workspace (a safeguard, adjustable); checked on creation and on every change.

**6. How values are computed: stored, recomputed while the Offer is live.** Recommended: **the target stores the calculated values as its own observations, per period, computed by the existing Derived Metric engine on the source's final values, and recomputed whenever the source's final value for a period changes** (and on formula change). Alternative: compute at read, as today's offered tiles do.
- Why stored: decision 2 says the history survives withdrawal. A value computed at read has nothing to read once the source stops serving, so the keeping would need a second store anyway. One store, filled while the Offer is live, is the simpler thing, and it makes the "n values kept" count exact and the Metric an ordinary Metric of the target.
- Cost: recompute work on every source change. Bounded by the limits in decision 5 and done in a queued job per calculated Metric; a failed or late job leaves the old value and says "Updating" until done.
- **Only final values** (0088, 0100 D3) feed it; a draft or unapproved source value never does.
- The stored value is marked in the target as "calculated, source Alder" for the audit; it is **never writable** by a person, never imported, never edited, not part of a Workflow.

**7. Corrections: the derived value follows while the Offer is live.** When the source corrects a final value, the engine recomputes that period and the calculated Metric's value changes with it, with a history entry ("recalculated after the source changed") in the target. A correction made **after** the Offer ended or the switch went off is **not** passed on: the kept value stays as it was, and says "Source withdrawn". A correction in a period that was blank before fills it only while live. A source value that is **removed** (Metric deleted or erased, decision 10) is treated under decision 10, not here.

**8. Audit log, in both Workspaces.** Source: "Allow use in calculated Metrics" turned on or off (who, which Offer), the Offer's end with "n calculated Metrics in X stopped", never the name of the calculated Metric or its values. Target: the Metric's creation with the source's name and the Metric ids of its offered inputs, each recalculation batch (count only), the stop ("Source withdrawn", why), and any Share refusal. No value in either log.

**9. What the source sees.** The Offer list shows, besides 0088's "used on n Dashboards and Decks", **"used in n calculated Metrics"**, and after an end "**n values kept by Workspace X**" (decision 2). It never shows who built them, their names, formulas or values, nor where they are shown (0088 D8). A Metric Owner who sees the count and objects turns the switch off or withdraws; the kept numbers stay (decision 2).

**10. Deletion, erase and GDPR in the source.** Kept values are the **target's own data from consent**, so they follow the target's rules, with one exception the owner is asked to decide (Owner question 1).
- **Metric deleted or erased in the source, or the source Workspace deleted:** the Offer ends; the calculated Metric keeps its history marked "Source withdrawn", as in decision 2. The Metric's own deletion is not an erasure of a person.
- **Erase person (a person's data in the source):** the Offer made by an erased person is no longer served (0088 D3), so the calculation **stops going forward** at once. The kept history stays only if it holds no personal data: a calculated value over a Metric whose values are about a named person (a rep's quota, a salary) is **personal data**, and the source's erase request must reach it. Recommendation: **an erase request in the source stops the calculation and the target is told "values over an erased person's numbers were removed"; the calculated Metric's kept values are deleted when every one of its offered inputs was a Metric about the erased person, otherwise kept.** The test of "about a person" is the source's Metric having a Person Dimension or a Submitter who is the erased person (to be settled in the ticket). This is an Opus ticket.
- The target's Workspace Export carries its calculated Metric and kept values like its own Metrics; it carries **no** reference to the source's id (decision 12).

**11. Demo, Practice and Trial.** Refused, as for Offers (0088 open question 5): no switch, no calculated Metric over offered inputs, checked at the switch, at creation and on every recomputation. A Workspace that turns Demo or Trial after the fact stops the calculation and keeps the history under decision 2.

**12. Exports, Pack, API, MCP stay closed except as Beyond members allows.**
- **Workspace Export:** exports the calculated Metric as an ordinary Metric with its kept values; a note says "Calculated from numbers offered by Alder" (the source's name, no id of the source's Metric). A restore elsewhere makes a plain Metric with no formula, because the inputs are not there. Behind the source's Beyond members switch it is the same.
- **Pack export:** a calculated Metric over offered inputs is **left out** with a notice (a Pack must work in another Workspace that has no such Offer).
- **API, MCP, Access Keys, Personal Webhooks:** a key reads a calculated Metric only if decision 4 serves it to a key (every offered input has Beyond members on). It adds no new route (0100 D10); `run_analysis` still refuses offered ids; a calculated Metric is an ordinary Metric id to it.

**13. Showcase File support.** The format (spec 0098, 0100 D17) gets, on an Offer, `"allowCalculations": true|false` (default false; `check` refuses a non-boolean), and, on a Metric, a formula or derived definition whose input is an **offered reference** `"<workspace-slug>/<metric-key>"`. `check` refuses with path and plain sentence: an offered reference when the Offer in the file lacks `allowCalculations`, one that would be a chain (decision 3), an Alert on a calculated Metric (decision 5). The Runner builds in order: Metrics and numbers, Offers with the switch, then the calculated Metrics through the core's own creation operation (so every refusal in this spec applies to Showcases too). The Fund example can then show "ARR per head" across the companies.

## Terms (to go into `GLOSSARY.md`, rule 1)

- **Derived Metric** (amended): "From an Offered Metric whose Offer allows it, a Derived Metric of the target may use it as an input; its values are then the target's own, kept per period (see Calculated from offered inputs)". The Avoid words stay.
- **Allow use in calculated Metrics**: the Offer's switch, off by default. Not Beyond members (who may see it), not a permission to offer on.
- **Source withdrawn**: the mark on a calculated Metric whose Offer ended or whose switch went off; it keeps its history and takes no new values.
- **Offered Metric** (amended): adds "never offered on". The Avoid words (copy, sync) stay: the target keeps no copy of an Offered Metric itself; only a calculation keeps numbers, and only by the switch.

## Risks (the review list)

- **Re-identification.** A calculation over one input is an exact copy (the screen says so), so a source that turns the switch on gives its numbers away for good to every member of the target, and a mixed formula can be differenced ("revenue minus A" reveals A). Mitigations: off by default, the plain-words text, the confirm step, the audience rule of decision 4 (the calculated Metric is no wider than its inputs), and **no Alert and no outside path** in version 1. Peer standing's floor and bands (0097) do not apply to a Metric the target built; the owner accepts this by switching on.
- **A copy outliving the Offer.** Decided (decision 2) and shown, in the screen text and in the "n values kept" count, so no one can say it was a surprise. Not the same as a leak: the kept numbers stay in the target's visibility rules only.
- **Deletion and erasure.** Decision 10; an Opus ticket.
- **Visibility drift.** The audience is checked on every read (decision 4); a test serialises a calculated Metric for a member, Guest, link, key and a person with only a Share, with every combination of the inputs' switches. A guard test lists the callers of the recompute job and of the offered input reader (as `offered-dashboards.guard.test.ts` does).
- **Chain by sneaking.** A Pack import, a restore or a Showcase build must not make a chain; each goes through the core's creation check.
- **Cross-Workspace reads and recompute.** Only `readOfferedMetrics` reads the source; the recompute job re-checks the live Offer on each run; a stale job after a withdrawal writes nothing (a test with a withdraw between read and write).
- **Cost.** Limits in decision 5; the job is queued and batched.

## Not in this spec

- Offers to a Workspace of another Organisation, or "to the whole Organisation" (0088 open question 1).
- Alerts, Totals, Workflows or Heads-up on a calculated Metric over offered inputs (later, own spec if wanted).
- A switch per Organisation, or a default "on" for an Organisation.
- The source deleting kept values, or "expiring" them after a period (Owner question 2).
- Chains of any depth (decision 3).
- Changing Peer standing (0097) or the Analysis rules for offered inputs (0100).

## Owner questions (not settled)

1. **Erase request in the source and kept history** (decision 10): the recommendation deletes kept values only when every input was a Metric about the erased person, and keeps the rest. Is that the line, or should an erase request always delete every kept value built from the source's Metrics of that person's data, or never reach the target at all (the consent was given)? Needs the owner and the person who answers for GDPR.
2. **Should the switch carry an optional end date** ("allow calculations until"), after which the calculation stops as if withdrawn, kept values staying? Recommendation: not in version 1; withdraw does it.
3. **Is the switch changeable after the first calculation exists?** Recommendation: yes, turning it off stops the future and nothing else (decision 2); turning it on again does not revive a stopped Metric by itself.
4. **A target Owner's right to delete the kept values.** Recommendation: yes, like any Metric of the target, so a target that no longer wants the numbers can drop them.
5. **Alerts on a calculated Metric** (decision 5): recommended later. Say yes or no to the order.
6. **Counting.** Does a calculated Metric count toward the target's Workspace Limit? Recommendation: yes, it is a Metric of the target (an Offered Metric counts once, in the source, 0088).

## Tickets (not opened)

Small, one pull request each, sub-issues of a tracking issue labelled `spec:0104`, each closing with `Closes #...`. **Opus** marks those that touch who sees what, deletion or sending.

**Build order:** after spec 0100 ticket 7b ("pin any analysis as a widget") and its ticket 8, because the calculated Metric needs the overlay and the offered picker of 0100 tickets 1 to 3. Nothing here is started before then.

1. **The switch and the no-chain rule.** Column on `offers`, the core set/clear operation (Actor first), rights as decision 1, screen text and confirm step, the chain refusal at Offer creation and on read, the 0088 sentence, audit entries in the source. _Blocked by:_ 0100 ticket 1. _Done when:_ a database test shows the switch default off, the maker/Metric Owner/Workspace Owner rules, and that an Offered Metric and a calculated Metric over offered inputs cannot be offered on. _Opus:_ yes. _Migration:_ one new column and a check on `offers` (add-only; no demo rows touched, nothing set for `ziffr.demo_seed`).
2. **Derived input from offered.** The Derived Metric picker and creation accept offered inputs only where the switch is on, the audience rule (decision 4) as a pure function with a table test, the limits, refusal in demo, Practice and Trial. _Blocked by:_ 1, 0100 ticket 3. _Done when:_ a test matrix of switches (Beyond members x allow calculations x mixed own inputs) gives the stated audience, and a Share beyond members is refused with the reason. _Opus:_ yes. _Migration:_ a column on the Derived Metric recording its offered inputs and their Offer ids (add-only).
3. **Compute, store, recompute.** The queued job, storage as the target's own observations marked calculated, recompute on source correction, "Updating" state. _Blocked by:_ 2. _Done when:_ a database test computes per period on final values only, a correction recomputes, a withdraw between read and write writes nothing, and a person cannot write a calculated value. _Opus:_ no.
4. **Withdrawal: keep and stop.** "Source withdrawn" for every ending in 0088, notifications to the target's Metric Owner, resume rule, the source's count "n values kept by Workspace X" (no names), no delete path for the source. _Blocked by:_ 3. _Done when:_ each ending case in "Ending an Offer" leaves history and takes no new values, the source cannot delete them, and the count matches. _Opus:_ yes.
5. **Reading and showing.** Widgets, Decks, Analysis and comparison over a calculated Metric under decision 4 on every read; the "Uses numbers offered by" notes; Exports and Pack rules of decision 12; Workspace Export. _Blocked by:_ 3. _Done when:_ a serialisation test for member, Guest, link, key and Share-only person, in every switch combination, and the Pack leaves it out. _Opus:_ yes.
6. **Erase person and deletion.** Decision 10, after the owner settles Owner question 1. _Blocked by:_ 4, and the owner's answer. _Done when:_ an erase request in the source stops the calculation, and kept values follow the answer. _Opus:_ yes.
7. **The Offer list and audit.** "used in n calculated Metrics" and "n values kept by X", entries in both logs per decision 8. _Blocked by:_ 3, 4. _Done when:_ the source's screens and the logs show counts and ids, never names or values. _Opus:_ no.
8. **Showcase format and Runner.** `allowCalculations`, the offered reference in a derived definition, `check` and `explain` messages, the Runner order, the Fund example "ARR per head". _Blocked by:_ 2, and 0100 tickets 10 and 11. _Done when:_ `check` refuses each case in decision 13 and the Runner builds the example. _Opus:_ no.
9. **Words.** Glossary entries as above (Derived Metric and Offered Metric amended; two new terms), user guide chapters 12 (Dashboards), 21 (Offered Metrics) and the chapter on Derived Metrics, a release note. _Blocked by:_ 2 (starts there; finishes last).

**In parallel:** after 1 and 2, tickets 3 and 8 at once; 4 and 5 after 3; 6 and 7 last. Tickets 1, 2, 4, 5 and 6 get an Opus review of the diff; the rest at most a Sonnet pass.

## Done when

- A target member builds "revenue per head" from two offered Metrics whose Offers allow it, sees it in a Dashboard, a Deck and an Analysis, and nobody else does unless every offered input has Beyond members on.
- Withdrawing the Offer stops the numbers going forward, keeps the history marked "Source withdrawn", and the source's screen says "n values kept by Workspace X" and cannot remove them.
- No calculated Metric over an offered input can be offered on, and an Offered Metric can never be.
- A Guest, a link or a key never receives a calculated value while any offered input lacks Beyond members.
