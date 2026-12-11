# 0109 How Ziffr judges numbers: states, how sure, what would help

**Status:** draft, all questions decided (see "Decisions by the main session"; the owner judges them in the morning). **Tracking issue:** to be opened when the owner has read this (no build tickets are opened with this spec). No security review needed: the spec changes words, a small pure calculation and screens that show text the person may already see; nothing about who sees what. Wording and screens need the owner's look, marked in the ticket list.

Written after the owner's decisions of 2026-12-10 and the issues #2506 (Analyze: explain every question, Method and result in the plain words of a person who knows nothing about statistics) and #2485 (Takeaway wording: replace "can't tell from chance"; option A, "can't tell from these numbers", decided). It builds nothing. Builds on spec 0041 (Analysis and Takeaways, rule 10: one writer for every Takeaway), the Methods guide (`docs/guides/methods.md`), [Reading a Takeaway](../guides/reading-a-takeaway.md) and the Analyze chapter (`docs/user-guide/13-analyze.md`).

## Why

Ziffr is for people who know nothing about statistics. Its Takeaways are already clear sentences. But three things are still missing, and each one makes a person misread an answer:

1. **"Nothing stands out" means two things today.** It can mean "we looked with plenty of history and there is nothing there". It can also mean "you have too few months for Ziffr to see anything small". A person reads both as "nothing happened". The second is not true.
2. **The care Ziffr takes is never said.** Ziffr is built to prefer "can't tell" to a false alarm. That has a price: on a short history it misses small or recent changes. A person who is not told this will trust a quiet answer too much, or think the product is broken when it stays quiet.
3. **The words are not the person's words.** "Can't tell from chance" reads, to many people and to non-native speakers, as "luck" and "we don't know". "Likely between", "that range leaves out zero" and "Chance of this by luck" ask for a lesson in statistics the person never asked for.

The owner's direction: say what Ziffr found, how far to trust it, and what would make it clearer, in everyday words, the same way in every place a result appears.

## Decisions (owner, 2026-12-10)

1. **Ziffr's statistics are opinionated.** One setting for everybody, and it is careful: it prefers "can't tell" to a false alarm and pays for it with missed small or recent changes on short histories. Two measured examples: the change point finds a step of 5 times the usual ups and downs in about 60 of 100 series at 24 periods (PR #2540, issue #2562); Did it work claims a change on a Metric that did not change about 1 time in 20 (PR #2564). This stance is **said openly**, once overall ("How Ziffr judges your numbers") in the Analyze chapter, at the top of the Methods guide and in a "How sure are we?" line, and on each result in the person's own terms.
2. **Every claim shows three things:** its **state** in three fixed plain phrases (yes, something changed; nothing stands out; too early to tell), **how sure** on a three-step plain scale (the same words and colors everywhere, no percentages on screen), and **what would make it clearer** (more months, with a number where Ziffr can compute it, for example "check again after 6 more months"). The sentence about what the check can see uses the person's own number of months.
3. **Never "proves", "worked" or "caused"** unless the check is strong; otherwise "looks like", "points to", "can't tell from these numbers".
4. **No statistics words on screen** (significant, chance, p-value, confidence, residual, correlation coefficient, standard deviation, hypothesis), with a banned-word list that a test checks against all Takeaway texts and the guides.
5. **One short "How sure are we?" line per result** that opens a longer explanation with an everyday example ("like judging a coin from 5 flips").
6. **An adjustable "careful or early" setting is not part of this spec.** It may come later. Nothing here may make it harder, but nothing here builds it (see "Not in this spec").

## What the texts do today (read on `origin/main`, 2026-12-10, nothing run)

Source: `packages/core/src/takeaways/wording.ts` (one table of English text keyed by case; `heads-up-wording.ts` and `headline-wording.ts` beside it). The header of the file says no text may hold a word a non-analyst would have to look up; a test (`FORBIDDEN` in `fit-takeaway.test.ts`: cause, because, significan, p-value, regression, r², coefficient, confiden) holds part of that, and other Method tests carry their own lists. There is no single banned-word list and the list does not reach the guides.

### Every phrase that says what was found

| Where | Key | Text today |
| --- | --- | --- |
| Strength word, all link Methods | `strength-strong`, `-moderate`, `-weak` | "strong", "moderate", "weak" |
| Strength word, the fourth | `strength-cant-tell` | "can't tell from chance" (#2485 changes it) |
| Correlation, Partial, Lagged, Rank | `corr-cant-tell`, `partial-cant-tell`, `lag-cant-tell` | "... do not clearly move together: {strength}." |
| Drivers | `drivers-none` | "no Metric moved with {target} clearly enough to tell from chance." |
| What moves B | `moves-none`, `moves-unclear` | "none of the other Metrics clearly moved with {target}: can't tell from chance." / "it cannot be told whether {target} goes up or down with it." |
| Needs | `needs-none` | "none ... clearly moved with {target}, so no value of them can be read as reaching {goal}." |
| What-if | `whatif-row-unclear`, `refuse-what-if-none` | "it cannot be told from chance how it moves when {start} changes" / "Nothing was found that clearly moves with {name}" |
| Did it work | `ba-clear`, `-year` | "... ran {gap} where its trend pointed (likely between {lo} and {hi}; that range leaves out zero)." |
| Did it work | `ba-unclear`, `ba-level`, `-year` | "... that range includes zero." |
| Did it work | `ba-short` | "... but a {pattern} pattern may be the whole reason, so this is no sign that anything changed." |
| Did it work, with a Metric beside it | `caution-ba-beside-moved` | "... which chance alone gives about 1 time in 5, so something else may have moved both, or it may be chance." |
| Change point | `cp-found` | "Around {from}, {name} changed: before, it went ...; since, ...; and at that point ..." |
| Change point | `cp-none` | "Over {n} {periodsOf\|n}, nothing in {name} stands out as a change in its level or in where it was heading." |
| Change point | `caution-carry-over` | "The ups and downs of {name} run in long swings ... a long swing can look like a change; read this with care" |
| Forecast | `fc-expected`, `fc-track`, `fc-track-none` | "expected {value} in {from} (likely between {lo} and {hi})" / "the range for the next {period} would have held {inside} of {tested} times" / "Too few {periods} yet to check how this forecast did on the past." |
| Forecast reach | `fc-reach-*`, `chance-about`, `chance-under`, `chance-over` | "At this pace {name} reaches {min} or more in {from}: about 4 in 10 / under 1 in 20 / at least 19 in 20." |
| Any Method | `refuse-periods` and the other `refuse-*` | "Not enough {periods} yet: {have} of {need} needed." |
| Show the numbers | `numbers-chance`, `numbers-hu-luck` | "Chance of reaching the Target", "Chance of this by luck, after correcting for the pairs looked at" |
| Heads-ups | `hu-together-*`, `hu-stopped-*` | "have started moving together ({strength}, over {n} {periodsOf\|n})", "used to move together. Over the last {recent} {periods}, they have not." |

Not found in `wording.ts` (so not today's text, but the same job): the Method picker texts (`packages/core/src/method-picker.ts`, "Use it when", "Don't use it when") and the Methods guide entries. Issue #2506 covers those.

### Which Methods use which phrase

| Method | When it finds something | When it finds nothing | When it cannot say |
| --- | --- | --- | --- |
| Correlation, Rank, Partial, Lagged | a sentence plus strong, moderate or weak | "do not clearly move together: can't tell from chance" | a refusal (`refuse-periods`) |
| Drivers, What moves B, Needs, What-if | rows with strength words | `drivers-none`, `moves-none`, `needs-none` ("none ... clearly moved") | a refusal |
| Did it work | `ba-clear` ("leaves out zero") | `ba-unclear` ("includes zero"), `ba-level` | a refusal (fewer than 6 periods before the day), or `ba-short` |
| Change point | `cp-found` | `cp-none` ("nothing stands out") | a refusal (fewer than 8 periods) |
| Forecast | no claim: a point and a range | no "nothing" case | `fc-track-none`, `fc-note-too-few` |
| Heads-ups | one of five kinds | none (quiet is a result, no block is shown) | not scanned pairs, in Show the numbers only |

The same idea, "no claim", is written six different ways: "can't tell from chance", "do not clearly move together", "none ... clearly moved", "nothing stands out", "that range includes zero", and, after PR #2564 (Did it work: claim on the 95 % range), "These numbers can't tell a change from its usual ups and downs, so no change is claimed."

### Where "nothing stands out" can mean two things

Today `cp-none` ("nothing in {name} stands out") is what a person reads when:

1. **The history is long enough and nothing is there.** The best date does not beat what the dates tried would give by themselves. This is an answer.
2. **The history is too short to see a small change.** Measured at 24 periods, a step of 5 times the usual ups and downs is found in about 60 of 100 series (issue #2562); a real turn in trend is found in about 43 of 100 (issue #2562 table). The other 40 to 57 read "nothing stands out". This is not an answer about the Metric. It is a limit of the history.
3. **A date cleared the old bar but not the new one** after PR #2540 (carry-over allowance). Issue #2541 (Change point wording) says it should read "can't tell from these numbers", not "nothing stands out". This is case 2 in disguise.

Did it work has the same split behind "that range includes zero": a range that holds zero with 24 months since the day is an answer; the same range with 3 months since is a limit. The wording cannot tell the two apart today. A fixed `refuse-periods` refusal covers only the very short case ("Not enough months yet: 9 of 16 needed") and is a refusal, not a state.

### Language

`Language = "en"` and `LANGUAGES = ["en"]` in `wording.ts`: English is the only language, and no German text exists to carry over. The table is keyed by case "so it can be translated" (spec 0041, rule 10), and tests that walk `LANGUAGES` will cover a second language the day one is added. See "Other languages" below for what this spec asks of that day.

## The design

### The three states

Every claim-type result carries exactly one **result state**. The phrase is fixed, never reworded per Method, and the sentence under it says what was found in the Metrics' own words.

| State | Fixed phrase | Means | Never means |
| --- | --- | --- | --- |
| Found | **Yes, something changed** | The check cleared its bar. | That Ziffr knows why. |
| Nothing | **Nothing stands out** | The history is long enough for the check to see a clear step, and none is there. | That nothing happened. A smaller step than the check can see may be there. |
| Too early | **Too early to tell** | The history is too short for the check to see a clear step, and none was seen. | That the answer will be "yes" later. |

Where the question is not about a change, the first phrase takes the question's own verb and the other two stay exactly as written: for a link between Metrics, **Yes, they move together**; for a spread, **Yes, one stands out**. A forecast and a what-if make no yes or no claim, so they show no state, only how sure and what would help.

"Nothing stands out" and "Too early to tell" are told apart by one rule, written once and computed by the same function that computes "what would help": the check can see a **clear step** most of the time (the smallest step it finds in at least 4 of 5 series is no more than about 3 times the usual ups and downs; the bar is fixed in ticket 2 by simulation and recorded in the Methods guide). With a history shorter than that, a result that claims nothing reads "Too early to tell".

### How sure: a three-step scale

| Step | Words | Shown as |
| --- | --- | --- |
| 3 | **Quite sure** | three filled dots |
| 2 | **Fairly sure** | two filled dots, one empty |
| 1 | **Not very sure** | one filled dot, two empty |

- Same words, same dots, same single color family on every screen, in light and dark. Not red and green: sureness is not good or bad news. The dots carry the meaning, so the color is never the only signal. No percent, no "p", no number on the line.
- **What it measures.** For "Yes": how far past the bar the result is. For "Nothing stands out": how well the check could have seen a step of a size that matters (the longer the history, the surer). For "Too early to tell": always "Not very sure". A result with a caution under it (a few far-off periods, gaps, a long swing) is **never the top step**, in the same way a result with a caution is never called "strong" today.
- **It is about whether the thing is there, not why.** Even "Quite sure" never says that one thing made another happen. The line "Ziffr cannot say what made it happen" stays under every claim and is the footer of its kind today.
- **Where the steps come from.** One pure function per Method turns the number the Method already holds (how far past the bar, how many periods, which cautions) into a step. The cut points are set by the seeded simulations the Methods already have, written into the Methods guide, and tested. They are not chosen by hand.
- **Strength words stay** on link Methods ("strong", "moderate", "weak", and the fourth, "can't tell from these numbers" after #2485): they say how close the link is. How sure says whether to believe it is there. A weak link on 60 months can be "Quite sure"; a strong one on 8 months is "Not very sure".

### What would make it clearer

A third line, for "Nothing stands out", "Too early to tell" and any "Yes" that is not "Quite sure":

- **With a number, only where Ziffr can compute one.** The Method has a function from the series it holds to "the number of further periods after which a result of this size would clear the bar if it holds" (a closed form for Did it work, because the range narrows with the square root of the periods since; a table made by simulation for the change point; the critical size for a link from the number of pairs). The line reads "Check again after 6 more months." in the Metric's own period word. The function is capped: where the answer is above 24 periods, or the result is too small to ever clear, the line says "A change this small will not show, even with more months." and gives no number.
- **Without a number, a plain sentence** for the rest: "More months will help." Never an invented number.
- **It also says what the check can see**, in the person's own months: "With your 36 months, Ziffr sees a step of about 40 tickets or more most of the time." The size is the smallest step the check finds in at least 4 of 5 series (the same function), turned into the Metric's unit with its usual ups and downs.

### The stance statement ("How Ziffr judges your numbers")

One text, written once as a single key in `wording.ts` (so every surface reads the same words, and a test holds the numbers in it to the measured tables). Draft:

> **How Ziffr judges your numbers.** Ziffr is careful. It would rather say "can't tell" than raise a false alarm, and it uses the same setting for everybody, so two people looking at the same numbers read the same answer.
>
> That care has a price. With a short history, Ziffr can miss a small or recent change. For example, with 24 months of numbers, a jump 5 times the size of the usual ups and downs is found in about 60 cases out of 100. And when Ziffr says something changed, it is wrong about 1 time in 20 on a Metric where nothing really changed. Ask the same question about 20 Metrics that have nothing to do with each other, and about one of them will show something by accident.
>
> So "Nothing stands out" does not mean "nothing happened". It means "nothing that Ziffr can see with this much history". Every result tells you how sure it is, and what more months would add.

Rules for this text: the 60 and the 1 in 20 are not typed into the string; they come from the committed tables (ticket 2) through the writer, and a test fails when a table changes and the text is not regenerated. If PR #2562 or a later fix moves the number, the text moves with it.

On each result, the stance appears **in the person's own terms**, in the "how sure" line and its long form (below), never as the whole statement again.

### The per-result lines

Every claim-type result renders, in this order:

1. **State** and **how sure** on one row: "Yes, something changed" with the dots and "Fairly sure".
2. **The sentence** (today's Takeaway sentence, reworded where #2485, #2564 and ticket 3 below require it).
3. **What the check can see**, with the person's months, and **what would make it clearer**.
4. **A caution line**, if any (as today).
5. **How sure are we?** one line, opens the long form (sheet).
6. **The footer** of its kind (as today), and **Show the numbers** (as today).

**The long form** of "How sure are we?" has three short parts, all with the person's own numbers:

1. What the sureness means here: "Fairly sure: Signups has gone the same way for most of the 30 months, though the last 6 are where the change shows."
2. An everyday example, one per Method family, written once. For a claim that something changed: "Think of a coin. Flip it 5 times and get 4 heads: would you call it a trick coin? Not yet. A fair coin does that about 1 time in 5. Flip it 100 times and get 80 heads, and you would. Your Metric has 14 months. That is like 14 flips: enough for a big change to show, not for a small one."
3. A link to "How Ziffr judges your numbers".

### Wording rules (all texts, all Methods)

- **State words are the three fixed phrases.** Nothing else says "nothing happened", "no change" or "no link" as a finding. (`cp-without-none` "no change at all" in Show the numbers keeps its place as a label; the test reads context.)
- **"Looks like", "points to", "can't tell from these numbers"** for anything short of a clear "Yes". **"Proves", "proved", "worked", "caused", "because", "due to"** are banned in every text, except: the footer ("not what caused what"), the label "Worked out:" (arithmetic, not a claim), the Method's question title "Did it work?" (a question, not a result), and a text shown only when the Method's own check is at the top step and says so in plain words (none exists today; the allowance is for later, and each use needs a line in this spec's banned-word test).
- **No percentages on the state, how-sure and what-would-help lines.** The size of a gap ("about 12.0 % above") is the Metric's own figure and stays.
- **The person's own numbers**: months (in the Metric's own period word), the Metric's name and unit through the Number Style.

### The banned-word test

One list, in `packages/core/src/takeaways/banned-words.ts` (data, one export), read by one test. Seed list, to be completed in ticket 4 by reading every text:

significant, significance, statistically, chance (as the thing that produces a pattern), luck, p-value, confidence, confident (about a number), residual, correlation coefficient, coefficient, standard deviation, variance, hypothesis, null, regression, r², sigma, "by chance", "by luck", "random", "noise" (in a text; allowed as the name of a seed in code), and the claim words of the rule above.

The test:

- walks **every key of every table** in `wording.ts`, `heads-up-wording.ts` and `headline-wording.ts` for every language in `LANGUAGES` and fails on a match, apart from keys starting with `numbers-method-` (the technical names of Methods, shown only in Show the numbers) and a named allow-list of exact strings with a reason beside each;
- renders **one result per Method and per state** through the real writers (the fixtures the Method tests already have) and checks the output, so a word built in code cannot get past;
- checks the **plain-words parts of the guides** (not the analyst parts): `docs/user-guide/13-analyze.md`, `docs/guides/reading-a-takeaway.md`, and in `docs/guides/methods.md` only the top section, the rows "What it answers", "Use it when", "Don't use it when" of each Method's entry. The parts "How it is worked out", "Reference" and the worked examples are for analysts and may use the words. A scoped scan (the section headings it reads are listed in the test) keeps that line from drifting;
- fails when a text holds a percent sign inside a state, how-sure or what-would-help string.

It replaces the several local `FORBIDDEN` lists; the Method tests keep their other checks.

### Other languages

English is the only language today (`LANGUAGES = ["en"]`), so there is nothing to translate and no German text to keep. For the day a second language is added:

- New keys are written in `EN` only; a missing key in another language falls back to English in code and fails the "every language has every key" test that walks `LANGUAGES`.
- The banned-word list is **per language**. The person who adds German brings its list (seed: signifikant, Signifikanz, Zufall, Konfidenz, Standardabweichung, Hypothese, Korrelationskoeffizient, Residuum, "p-Wert"); the same test reads it.
- The three state phrases, the three sureness words and the stance text are translated by a person, not by pattern; the long-form coin example is rewritten in the other language's own everyday example if the coin does not carry over.

### Glossary terms to add (ticket 6 writes them into `GLOSSARY.md`)

Challenged against the glossary; none reuses an _Avoid_ word.

- **Result state**: one of the three fixed phrases a claim-type Takeaway carries ("Yes, something changed", "Nothing stands out", "Too early to tell"). _Avoid_: verdict, conclusion, finding, status (a status is what a Workflow step has).
- **Sureness**: the three-step plain scale ("Quite sure", "Fairly sure", "Not very sure") that says how far to trust a result. _Avoid_: confidence, certainty, reliability, score, rating.
- **What would help**: the line that says what would make a result clearer, with a number of further periods where Ziffr can compute one. _Avoid_: recommendation, next step (a next step is the Set it up screen's).
- **How Ziffr judges**: the one fixed statement of the care Ziffr takes and what it costs. _Avoid_: methodology, disclaimer, assumptions (a Takeaway's assumptions line stays as it is).
- **Takeaway** (edit): the strength "in four words" becomes "strong, moderate, weak, can't tell from these numbers" (ticket #2485), and the entry names the state, the sureness and the what-would-help line. **Likely between** (edit): the entry says it is the range the answer holds about four times in five; nothing else changes. **Change point** (edit): "otherwise the Takeaway says nothing stands out" becomes the state words.

## Mock-ups (the actual sentences)

All numbers are illustrative, written to match what the Methods give. The shape is: state and sureness row, the sentence, what the check can see and what would help, then the footer. Dots: three (●●●), two (●●○), one (●○○).

**1. Change point found**

> **Yes, something changed** · ●●○ Fairly sure
> Around March 2026, Signups changed: before, it went up 5 a month; since, down 3 a month; and at that point its level was just where the earlier trend would have put it.
> With your 30 months, Ziffr sees a turn like this one most of the time. A much smaller turn could still go unseen. Check again after 6 more months to see whether the new direction holds.
> *How sure are we?*
> This shows when the numbers changed, not what made them change.

**2. Change point, nothing stands out**

> **Nothing stands out** · ●●○ Fairly sure
> Over 36 months, nothing in Support tickets stands out as a change in its level or in where it was heading.
> With your 36 months, Ziffr sees a step of about 40 tickets or more most of the time. Nothing that big is there. A smaller one could be.
> *How sure are we?*
> This shows when the numbers changed, not what made them change.

**3. Change point, too early**

> **Too early to tell** · ●○○ Not very sure
> Over 14 months, nothing in Signups stands out as a change yet.
> With your 14 months, Ziffr sees a step of about 90 or more most of the time. The biggest step in your numbers is about 55, which is too small to tell from the usual ups and downs. Check again after 7 more months.
> *How sure are we?*
> This shows when the numbers changed, not what made them change.

**4. Did it work: a claim**

> **Yes, something changed** · ●●○ Fairly sure
> After 1 Nov 2026, Signups ran about 12.0 % above where its trend pointed (likely between +8.1 % and +16.2 %). Zero is not in that range.
> Ziffr says something changed only when the gap is bigger than the usual ups and downs give about 19 times in 20 when nothing changed. Ziffr cannot say whether your change did it: something else may have moved on the same day.
> *How sure are we?*
> This compares what happened with where the earlier trend pointed; it does not show what made the difference.

**5. Did it work: no claim**

> **Too early to tell** · ●○○ Not very sure
> After 1 Nov 2026, Signups ran about 4 % above where its trend pointed, but the range runs from -3 % to +11 %. Zero is inside it, so Ziffr claims no change.
> With only 5 months since 1 Nov, Ziffr sees a gap of about 9 % or more most of the time. Check again after 4 more months.
> *How sure are we?*
> This compares what happened with where the earlier trend pointed; it does not show what made the difference.

**6. Forecast range** (no state: a forecast is not a claim)

> ●●○ Fairly sure
> Revenue is expected to be 150,461 € in September 2026 (likely between 144,969 € and 155,953 €).
> Over the last 12 months, the range for the next month would have held 10 of 12 times. Your Metric has 18 months, and a yearly pattern needs 24 to be checked: check again after 6 more months.
> *How sure are we?*
> This carries the past forward; it is not a promise.

**7. Correlation, a link**

> **Yes, they move together** · ●●● Quite sure
> Visits and Revenue tend to move together over 18 months (strong). When Visits is high, Revenue usually is too.
> With your 18 months, a link this close shows up between unrelated numbers in fewer than 1 case in 100.
> *How sure are we?*
> This shows what has gone together, not what caused what.

**8. Correlation, nothing to say**

> **Too early to tell** · ●○○ Not very sure
> Over 9 months, Support tickets and Churn rate do not clearly move together: can't tell from these numbers.
> With your 9 months, Ziffr sees a link only when the two move almost in step. Check again after 9 more months.
> *How sure are we?*
> This shows what has gone together, not what caused what.

The long form behind "How sure are we?" in mock-up 3:

> **Not very sure.** Ziffr looked at 14 months of Signups. Numbers go up and down by themselves, so a short history can show a step that is not there, or hide one that is. Think of a coin. Flip it 5 times and get 4 heads: would you call it a trick coin? Not yet. A fair coin does that about 1 time in 5. Flip it 100 times and get 80 heads, and you would. 14 months is like 14 flips: enough for a big change to show, not for a small one. Ziffr is careful on purpose: it would rather say "too early" than raise a false alarm. [How Ziffr judges your numbers]

## Screens and phone rules

No new page and no new Route Tier. The changes sit inside screens that exist: the Analysis Canvas on `/analyze` (its Takeaway card and "Show the numbers"), a dashboard Widget's Takeaway (⋯ menu), the Heads-ups block, the View Link and deck rendering of a Takeaway, the Method picker, and the text of an email, the API and MCP answer (the same writer: spec 0041 rule 10). Follows `docs/guides/phone-screens.md`.

- **The state row** is one line: phrase, then dots and words. At 320 wide it wraps to two lines (phrase above, dots and words below); it never scrolls sideways. The phrase is text, not an icon, 16 px or more.
- **"How sure are we?"** is a text button at least 44 px tall. On a phone it opens the shared **bottom sheet** (the block in the phone guide's "Slide-over and bottom sheet"); on a desktop, the shared slide-over. Not a hover tip, which does not exist on a phone. The sheet has the long form and the link to the stance statement; closing it returns to the same scroll place.
- **The dots** are decoration beside the words; the words carry the meaning for a screen reader ("Fairly sure, two of three"). Light and dark both use the Design Tokens; the contrast of the empty dot against its background is checked in both.
- **The stance statement** lives in the Analyze chapter (a section, "How Ziffr judges your numbers"), the top of the Methods guide, the help side panel (the "How sure are we?" sheet links to it) and as a single link at the top of the Method picker. It is not repeated as a banner on every result.
- **The Method picker** (#2506): the person's question is the title, the technical name in small type; the stance link at the top; each Method's "Use it when" and "Don't use it when" in the new plain form. Nothing in it takes the person's months, since no data has been chosen yet; it says "needs at least {n} months".
- **A new or changed screen is looked at once, in a real browser at 390 and 320 wide, light and dark**, after tickets 5 and 7 are finished: no sideways scroll, 44 px taps, fields of 16 px, plain words (the phone viewport check of `docs/guides/phone-screens.md`).
- **In a deck, an email and a View Link** the same three lines print as text: "Yes, something changed. Fairly sure." (dots as the characters ● and ○ with the words beside them, so a plain-text mail keeps the meaning).

## What touches this spec (existing pull requests and tickets)

| Item | What it changes | What this spec needs from it |
| --- | --- | --- |
| #2485 (Takeaway wording: "can't tell from these numbers") | the fourth strength word, everywhere | goes first, as it is; this spec does not change its decision |
| #2504 and PR #2564 (Did it work: claim on the 95 % range) | a claim needs the 95 % range; the no-claim sentence becomes "can't tell a change from its usual ups and downs, so no change is claimed" | merge first. This spec replaces that no-claim sentence with the state words and adds the months line; the 1 in 20 in the stance text is its measured number |
| #2540 (change point: allow for carry-over) | fewer false changes: 1 to 6 in 100 at 24 periods, but the price shows in #2562 | merge first. Its tables are the source for the change point's "what the check can see" |
| #2562 (change point: a real turn is missed on short series) | a better carry-over estimate may raise the power; today a turn is found in about 43 of 100 at 24 periods | the numbers in the stance text come from the committed table, so a better estimate moves the text and the lines with it; no wording here depends on today's number |
| #2541 (change point wording: stale carry-over sentence, "can't tell from these numbers") | `cp-assumes` is stale; a date short of the new bar reads wrongly | **absorbed by ticket 3**: it is the same text; closing that ticket closes #2541 |
| #2561 (forecast "likely between" read from the Method's own misses) | the range holds about 4 in 5; `fc-track` already says how often it held | the forecast's sureness reads that record; do not change the range here |
| #2510 (forecasts no longer show impossible values) and spec 0107 (allowed range) | a note where a forecast runs past the allowed range | the "likely between" sentence is not changed; a note at a limit keeps its own line |
| #2506 (explain every question, Method and result in plain words) | the picker, names, extras, Heads-up texts, the guides | **this spec is its frame**: ticket 7 below builds #2506 in the shared form; #2506 stays the ticket for the text work |

No other open pull request touches `wording.ts` except these; builders rebase on `main` after each merges, because `wording.ts` is one file everybody edits.

## Tests

- **Banned words** (above): all keys, one rendering per Method and state, the plain-words guide parts, no percent in the three lines.
- **Three states are exhaustive.** Every claim-type builder returns a `state` of the three; a type test and a table test (one row per Method and outcome) fail if a case has none or two. `cp-none` can no longer be reached by a short history without becoming "Too early to tell".
- **The state rule.** The "clear step" bar decides between "Nothing stands out" and "Too early to tell": at the history length where the bar is reached the state flips, and not before (a test per Method at the boundary, by seeded series).
- **Sureness.** A pure function per Method: monotone in how far past the bar; never the top step with a caution; "Too early to tell" is always step 1. The cut points are asserted against the seeded simulations (200 runs per case in the test, nightly size more), as the Methods already do, not copied from this spec.
- **What would help.** The number is a function of the series: more periods never makes it larger for the same data statistics; it is capped and the cap text appears over 24; where no function exists the line has no number. A nightly simulation adds the suggested periods to seeded series that carry a real change of the observed size and checks the result then clears the bar in at least 4 of 5 runs.
- **The person's own numbers.** The "what the check can see" line holds the person's number of periods in the Metric's period word, its unit and the Number Style; a snapshot of the eight mock-ups, so a wording change shows as a diff someone reads.
- **The stance text** takes its two numbers from the committed tables; a test fails when a table and the text disagree.
- **Where the same words print.** One test renders a Takeaway through the Widget, the View Link, the deck, the email and the API text writer and checks they match (as spec 0041 rule 10 already says).
- **Guides.** `node --test scripts/guide-screens.test.mjs` and `pnpm precheck` (guide chapter, glossary names, release note); Vale on the changed Markdown with 0 errors.
- **On a phone:** the viewport check at 390 and 320, light and dark (ticket 5 and 7).

## Tickets (not opened; order, estimate in agent hours, owner look)

Builders work in this order; each is one pull request. "Owner look" means the owner reads the text or sees the screen before the next ticket starts.

| # | Ticket | Needs | Agent hours | Owner look | Changes a screen |
| --- | --- | --- | --- | --- | --- |
| 0 | #2485 as written (the fourth strength word: "can't tell from these numbers") | PRs #2540, #2564 and #2561 merged (they edit `wording.ts`) | 2, already a ticket | no | no |
| 1 | The shape in the core: `ResultState`, `Sureness`, one `judging.ts` of pure functions (state rule, sureness per Method), added structured fields `state` and `sureness` on the API and MCP answer (additive; the text stays) | 0 | 4 | no | no |
| 2 | Detectability tables and the "what would help" functions: from the seeded simulations of the change point, Did it work, correlation and the link Methods, one committed table (smallest step seen 4 times in 5, by number of periods) and the closed form for Did it work; fix the "clear step" bar and the cut points of sureness; the nightly check | 1 | 6 | owner reads the table and the bar in the PR | no |
| 3 | Wording: the state row, sureness, "what the check can see" and "what would help" lines for the change point, Did it work, correlation and the link Methods; the "nothing stands out" split; rewrite `cp-assumes` and the other stale lines (closes #2541) | 1, 2 | 5 | **yes: the eight mock-up texts as built** | no (words only; may merge) |
| 4 | The banned-word test and its list: one list, every key, one rendering per Method and state, the guide parts; rewrite every hit (`numbers-chance`, `numbers-hu-luck`, "chance alone gives about 1 time in 5", and the rest the test finds) | 0 | 4 | no | no |
| 5 | Screens: the state row and the "How sure are we?" sheet on the Analysis Canvas, a Widget's Takeaway, the Heads-ups block, a View Link, and the plain-text form in an email and a deck; phone check at 390 and 320, light and dark | 3 | 6 | **yes: the screen on a phone** | **yes: PR stays open for the owner's look** |
| 6 | Docs and glossary: the section "How Ziffr judges your numbers" in `13-analyze.md`, the top of `methods.md`, `reading-a-takeaway.md` rewritten around the three lines, the four terms in `GLOSSARY.md`, the stance text key | 3 | 3 | **yes: the stance statement** | no (docs; may merge) |
| 7 | The Method picker and the names, in the shared form (this is #2506's text work): the question as the title, "Use it when", "Don't use it when", the technical name in small type, the stance link | 4, 6 | 6 | **yes: the picker on a phone** | **yes: PR stays open for the owner's look** |
| 8 | The rest: Heads-ups (the five kinds), Drivers, What moves B, Needs, What-if and the forecast's sureness from its track record; the forecast "what would help" for the yearly pattern | 3, 5 | 5 | no | **yes, the Heads-ups block: PR stays open for the owner's look** |
| 9 | Finish: release note, user guide pages that show a changed screen, the one browser check, the MCP and API reference regenerated | 5 to 8 | 2 | no | no (guide pages follow the screens; merges after them) |

**About 43 agent hours in all** (ticket 0 is already open and counted, 41 new). With two builders and the shared file `wording.ts` taken in turns, about two to three calendar days; tickets 2 and 4 can run side by side after 1 and 0, and ticket 5 and 6 side by side after 3.

## Risks

- **"Nothing stands out" still read as "nothing happened".** The split into two states helps, but a person skims. Mitigation: the sentence under it says what the check can see and that a smaller step could be there; the owner reads mock-ups 2 and 3 before ticket 5 starts.
- **"Too early" shown too often makes the product look useless.** With short histories most results will be "too early". That is true, and it is the point of decision 1, but ticket 2 must report how often each state appears on the demo Workspace and the SaaS metrics starter kit before ticket 3 builds on it. If "Too early" is more than about half of all results on realistic histories, the clear-step bar is wrong, not the data.
- **The cut points of sureness are invented by someone.** They must come from the simulations, in the Methods guide, held by a test. A builder who sets them by hand is a finding.
- **The numbers in the stance go stale** when a Method improves (#2562). Held by the table test; the text is built from the table.
- **Looking at many things.** The 1 in 20 is per question. Ziffr checks the pairs of Heads-ups together (corrected) but a person who asks 20 questions gets about one accident. The stance says so in plain words; it does not fix it.
- **Plain words hide a limit.** "Quite sure" must not read as "certain". The top step is not reachable with a caution, is never about cause, and the long form says "Ziffr is careful on purpose".
- **Colors.** Meaning in color alone excludes people with a color-vision difference. Dots plus words, one hue; checked in light and dark.
- **Translation.** Coin examples and "ups and downs" do not translate word for word; a translator rewrites them (see "Other languages").
- **A merge conflict storm in `wording.ts`.** Eight tickets edit one file. Mitigation: ticket order above; each ticket rebases on `main`; the first (ticket 0) and the PRs listed are merged before any starts.

## Not in this spec

- **An adjustable "careful or early" setting** (decision 6). It may come later; this spec leaves one fixed setting and makes the states and the scale the same for every setting, so a setting could move the bar without changing a word.
- **Any change to how the Methods calculate** (bars, ranges, the carry-over weight): those are #2540, #2562, #2564, #2561. This spec reads their numbers and words them.
- **New Methods or new Heads-up kinds.**
- **A second language.** Only the rules for the day one arrives.
- **Percentages anywhere on the state, sureness and what-would-help lines.**
- **Alerts, Workflows, Approval, Unusual Value and Allowed range wording.** They are rules, not judgments of a series; their texts are not changed here.
- **A rating of a person's data quality** (a score for how good the Metric is).
- **Telling the person what to do about the business.** The lines say what Ziffr sees and what more months would add, nothing more.

## Decisions by the main session

Decided by the main session overnight 2026-12-10, owner to judge in the morning (the owner is asleep and delegated the open questions). These replace the three open questions of the earlier draft.

1. **One first state phrase per kind of result.** "Yes, something changed" for changes (change point, before and after, a turned-around Heads-up), "Yes, they move together" for links between Metrics, "Yes, one stands out" for spreads. "Nothing stands out" and "Too early to tell" never vary.
2. **"Nothing stands out" versus "Too early to tell" is decided by a rule, not a fixed length.** Can the check, at this history length, see a step of about 3 times the usual ups and downs most of the time (at least 4 series in 5)? If yes, "Nothing stands out". If not, "Too early to tell", with the line of what would help.
3. **Sureness is shown as three dots with "Quite sure / Fairly sure / Not very sure", in one color.** The strength words (strong, moderate, weak) stay beside it on link results: they say how close the link is, sureness says whether to believe it is there.
4. **Screens that change a screen are built tonight, but their pull requests stay open** for the owner's look in the morning (tickets 5, 7 and 8 in the list above). Pull requests that only change wording, tests or docs may merge.
