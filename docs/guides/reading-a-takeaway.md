# Reading a Takeaway

When Ziffr looks at your numbers (which Metrics move together, what a Metric is heading for), it does not show you a table. It tells you in a sentence, in your own Metrics' words and units. That sentence is a **Takeaway**. This page says how to read one, in plain words. You need no statistics.

Ziffr helps you judge; it does not judge for you, and even "quite sure" can be wrong. [Check important figures and decide for yourself](../user-guide/23-ask-your-numbers-a-question.md#ziffr-helps-you-judge-it-does-not-judge-for-you). Wherever a result is shown, one line stands once beside it: "A help for your judgement, not a fact. Check before you decide."

## The lines of a Takeaway

Ziffr is careful on purpose: it would rather say "can't tell" than raise a false alarm, and it uses one setting for everybody. That has a price, which Ziffr says openly (see **How Ziffr judges your numbers** in the [Analyze chapter](../user-guide/13-analyze.md#how-ziffr-judges-your-numbers)): on a short history it can miss a small or recent change, so "Nothing stands out" never means "nothing happened". Every Takeaway that claims something is read in this order:

1. **What it found, and how sure.** One of three fixed phrases, with three dots and words beside them.
   - "Yes, something changed" (or "Yes, they move together" for a link between Metrics, "Yes, one stands out" for a spread): the check cleared its bar. It does not say why.
   - **Nothing stands out**: your history is long enough for the check to see a clear step, and none is there. A smaller step could be.
   - **Too early to tell**: your history is too short for the check to see a clear step, and none was seen. It does not mean the answer will be yes later.

   **Quite sure** (three dots), **Fairly sure** (two) and **Not very sure** (one) say how far to believe the thing is there. They are the same words and one colour everywhere, never a percentage, and never about why it happened. A result with a caution is never quite sure, and "Too early to tell" is always not very sure.
2. **The sentence**, in your own Metrics' words and units, with what it is based on: how many months (or weeks, or days) it looked at, and whether it compared the numbers themselves or how much they changed from one period to the next. Where a caution applies, a plain line stands under the sentence.

3. **What Ziffr can see with your history**, on a change, a "Did it work?" or a link between Metrics that is not **Quite sure**. It reads like "With your 36 months, Ziffr sees a step of about 40 tickets or more most of the time." Under "Nothing stands out" it adds that something smaller could be there.
4. **What would help**, on the same answers, except under "Nothing stands out". For example "Check again after 6 more months." Where Ziffr cannot work out a number, it says "More months will help." Where even much more history would not show it, it says that.

Under them, the button _How sure are we?_ opens a short explanation, then come the **footer** and **Show the numbers**:

- **A footer**: for a link between Metrics, "This shows what has gone together, not what caused what."; for a forecast, "This carries the past forward; it is not a promise."; for a change point, "This shows when the numbers changed, not what made them change."; for a before-and-after look, "This compares what happened with where the earlier trend pointed; it does not show what made the difference."; for a value that is unusual for the time of year, "This compares the value with the earlier ones at this time of year; it does not show what made it differ." A Takeaway about one Metric's own values read as they are (what is usual, a share of a whole) or a sum worked out exactly has none.
- **Show the numbers**, a fold-out for people who want to check: the method, the exact figures and the periods used.

A forecast and a what-if make no yes or no claim: they show how sure, and no phrase. A forecast on too few months for the yearly pattern also says how many it needs and when to look again. A **refusal** (below) shows no state and no sureness, only the reason.

## What each question can and cannot tell you

Every question sees only the numbers you record. It does not know what happened in your business. The Analyze chapter lists, for each question, [what it sees and where it does not help](../user-guide/13-analyze.md#what-each-question-sees-and-where-it-does-not-help).

## How much history it takes, and where Ziffr is still weak

Ziffr answers early, and is less exact early on. Here is how much that matters.

**The usual range** is the band that 8 in 10 of your values fall into. Ziffr draws it from the values you have, so with few values the band itself can be off. In our simulations it was close to the true band (holding between 65 and 95 of every 100 later values) this often:

| Past values | How often the band was close to the truth |
| --- | --- |
| 12 | about 6 in 10 |
| 21 | about 8 in 10 |
| 24 | about 8 or 9 in 10 |
| 32 | about 9 in 10 |

Ziffr needs at least 8 values to answer at all. From 8 to 11, a value inside the band reads "Too early to tell", and a value outside it is named but is only a hint: the band is then even less exact than with 12. Until 21 values Ziffr therefore says it is not very sure; from 21 it says fairly sure.

**Did it work?** compares what happened after a date with where the trend was pointing. It is reliable for a steady Metric, one that moves up and down around its trend. It is much weaker for a Metric that drifts, where each value builds on the one before (a customer count is a typical example):

- When nothing really changed, a steady Metric is told it changed about 2 to 5 times in 100. A drifting one with two years of history is told so 7 to 19 times in 100. With three or four years it is 0 to 5.
- With under 36 periods before your day, a Metric whose values seem to run on from one to the next is never called more than **Not very sure**, and a line under the answer says why. A drifting Metric with no change is now told "fairly" or "quite" sure at most about 3 times in 100 (before: up to 11).
- The "likely between" range should be right 80 times in 100. Ziffr now tries its trend line on your own earlier values and widens the range where the line missed by more than the range allows. For a drifting Metric it is right about 60 to 85 times in 100 (before: 30 to 55). In the answers that carry no warning that the values run on, it can still be as low as 33 to 50 times in 100, mostly with two to three years of history. For a seasonal Metric with 12 periods before your day it is about 73 (before: 35), and with 18 it is nearly always right because it is much wider than needed.
- Where there is too little history to try the line, the answer gives no "likely between" range and says how much more it needs.

The price: a steady Metric with under three years of history is sometimes taken for one that runs on. A real step of 10 % is then found as often as before, but called "fairly" or "quite" sure in about 50 of 100 cases instead of 70 to 80. From three years the range and the words are the same as before for a steady Metric.

So for a drifting Metric, read the range as narrower than it may be, and do not treat a claimed change as settled. These figures come from made-up series.

## The four strength words

On a link between Metrics the sentence also carries a strength word. It says how close the link is; how sure says whether to believe it is there. A weak link over 60 months can be quite sure, and a strong one over 8 months not very sure.

| Word | What it means | What to do |
| --- | --- | --- |
| **Strong** | The two clearly moved together, far more than two unrelated Metrics usually do. | Worth acting on, and worth asking why. |
| **Moderate** | They moved together noticeably, but with a lot of other things going on. | Worth a look. Do not lean on it alone. |
| **Weak** | A little of a link, which could be real or could be an accident of these months. | Treat it as a hint, not a finding. |
| **Can't tell from these numbers** | The recorded numbers are too few or too mixed to show a link either way. | Do not read anything into it. This is an answer too: it says there is nothing to see in these numbers, or not enough to see it. |

The last word appears as often as the others, on purpose. Two numbers that happen to wander the same way for a while are common, and it is better to be told so than to be shown a number that looks meaningful.

A result that comes with a caution is never called strong, however close the numbers look.

## Growth removed

Two Metrics that both grow over time, such as revenue and the number of employees, look closely related even when nothing links them. So where both grow in a clear trend, Ziffr compares how much each changed from one period to the next instead, and says "compared by change, growth removed". Two Metrics that only share a trend then come out as "can't tell from these numbers", which is the honest answer.

## A range, not a verdict

Some Takeaways have no strength word, because they do not say whether two things go together. "After 1 Mar 2026, Signups ran about 12.0 % above where its trend pointed (likely between +8.1 % and +16.2 %). That is further from the trend than its earlier ups and downs account for: a Metric with no change would be told this in about 1 case in 20." is a range with a claim. "Likely between" is the range the answer is in about four times in five. To claim a change, Ziffr asks for more: a wider range, meant to hold 19 times in 20, must lie wholly on one side of zero. Read it like this:

- **Both ends on the same side of zero** (both plus or both minus): the Metric did run away from its trend, by about that much. The Takeaway does not say why; other things may have changed on the same date.
- **The numbers can't tell** (the sentence says "These numbers can't tell a change from its usual ups and downs, so no change is claimed"): the gap is too small next to the earlier ups and downs. This can happen even where the printed range does not include zero. A Metric with no change is still told it changed about 1 time in 20, or more often if each value follows the one before. A small real step may be missed; the range still shows how large it may be. A Metric with a yearly pattern makes no claim before it has about 20 months of history before the date on a monthly Metric (12 quarters, 60 weeks).
- **A Metric with a pattern through the year** (a peak every December, say) is set against the same months a year before, not against a straight line: "After 1 Nov 2026, Sales ran about 10.0 above where its change from a year before pointed". That is the gap to the same months a year before, less how much that gap had been growing or shrinking from year to year. The words say so, and no percentage is given. A daily Metric is set against the same day a week before, and says "a week before". It needs the same months a year earlier and at least three periods to go by; with less than that a pattern cannot be told from a change, so the Takeaway says "too little history to separate a yearly pattern from a change" and makes no claim. A pattern too faint to set against the year before gets a caution of its own and no claim either.
- **A Metric set beside it**, one the change should not have touched, shows what ordinary ups and downs look like. If it moved too, the Takeaway says something else may have moved both.

"Around March 2026, Signups changed: before, it went up 5 € a month; since, down 3 € a month" says on which date a Metric's level or trend changed. It is the date that fits best; nearby dates may fit almost as well. It is only said when the change stands out from what the ups and downs would give among all the dates that were tried; otherwise the Takeaway says "Nothing stands out", or "Too early to tell" when your history is too short for the check to see a clear step.

## A caution

A caution is one plain line under the sentence. The result is still given, and Ziffr tells you why to read it with care. Examples:

- "This result is pulled by 2 months far from the rest; without them it reads moderate." A few unusual periods drive the result. Look at those periods. Ziffr does not remove them for you.
- "Visits: no value for 2 of 24 months, left out." Periods without a value are skipped, never filled in.
- "This link was stronger earlier than it has been since." Check whether something changed.
- "The link looks curved, so a straight-line reading is rough."

## A refusal

Sometimes Ziffr says it cannot give a result, with the reason in words and no number:

- "Not enough months yet: 9 of 16 needed." Wait for more values.
- "Support tickets has hardly changed, so there is nothing to compare."
- "Visits: no value for 3 months in a row, too many to go on."

Asking again, or choosing the method yourself, does not turn a refusal into a number. Fix what the line says, or wait.

## Likely between

A forecast, a what-if and some other results give a range: "expected 150,461 € in September 2026 (likely between 144,969 € and 155,953 €)". The range is where the answer lands about four times in five if the past carries on. For a forecast, Ziffr reads it from how far its own forecasts missed in the past. Tested on made-up numbers, it holds 74 to 93 times in 100, in most cases 77 to 88, and most often for a Metric with a yearly pattern and 36 months (up to 93). With only 12 to 14 values there are too few past misses to count. The range then comes from the calculation alone, and three or six periods ahead it held only about 1 time in 2. It is not a promise and not the worst case: about one time in five it is outside. A wide range says Ziffr is less sure; a range that does not change sign says the direction is clear even where the size is not. Where a range goes below 0 (or above 100 % for a percentage) although the Metric never has, a line says so ("The range goes below 0. Profit has never been below 0."): the range is not cut, because a Metric that has not been negative can still become so.

Under a forecast, a line says how it did on the periods already known: "Over the last 12 months, the model's own range for the next month would have held 10 of 12 times." That counts the model's own range, the one the model gives before its past misses are read, so it can differ from the range shown above. It is meant to hold about 10 of 12 times; a record far below that means the model's range was often too narrow, so lean on it less.

A likelihood such as "about 4 in 10" or "at least 19 in 20" is the same kind of reading: how much of the likely range is on the right side of the Target. It is as good as that record, not a prediction that the Metric will get there.

## Held the same

"With Price held the same, Visits moved with Revenue the most" means Ziffr looked at what is left of the link between two Metrics once the others you named were taken out of the picture. It answers "is it really Visits, or does Price explain both?" It does not say that Price does not matter, and it does not say what would happen if you changed Price.

## Treated as one

"Orders and Operating cost move so closely together that Ziffr cannot tell which of them matters, so they are counted as one" means two Metrics rose and fell so alike that no number can say which one the result belongs to. Ziffr keeps one of them (the one that moves more closely with the Metric you asked about), shows the effect for each unit of that one, and says so. The other is not unimportant; it is not separable from the first in these numbers. Where three or more Metrics move closely together as a group, Ziffr keeps the result when the closeness is moderate, names the crowded Metrics, says their separate effects are less certain and calls none of them strong; when it is extreme, Ziffr refuses and names them.

## Outside what was seen

"This is higher than Visits has ever been (highest 51,000), so treat it as a guess" means you asked about a value, or a change in one month, bigger than anything in the history. The straight line through the past does not say what happens out there, so Ziffr gives a point and no range, and says it is a guess. "(its largest was 28)" is the biggest change in one month that Metric has had. Believe the sentence over the number.

## Worked out and estimated

"Worked out" means arithmetic: a share, a sum, a Derived Metric's formula, what each part added to a change. It has no range, because there is no doubt. "Estimated" means read from how the Metrics have gone together, and it has a range. In a what-if, the picture sets the two apart. A what-if with several steps has wider ranges for the Metrics further along, because each step adds doubt, and it says the links were picked for standing out, which makes effects look larger than they are: read it as a first look.

## When Ziffr says it cannot tell

Some lines are about the data, not the result. Read them as the reason to wait or to look at the numbers yourself:

- "Too few months to check the yearly pattern against a plain trend, so a plain trend is used." Ziffr needs two years of a Metric to look for a yearly pattern; it forecast with a straight trend instead.
- "The past values fit this pattern with no miss at all, so the range and the likelihood may be too sure." The history was too tidy for Ziffr to know how far off it can be.
- "The ups and downs of Signups run in long swings from one month to the next, and a long swing can look like a change; read this with care." A slow wave can look like a turn. Wait for more months before acting.
- "Pairs not scanned" under Show the numbers of a Heads-up: Ziffr ran out of working time for some pairs and did not look at them. It never makes a Heads-up from them, and the bar for the others is not lowered.

## Heads-ups

A Heads-up is a Takeaway Ziffr tells you without being asked. It has the same words and the same footer. Quiet is a result: when there is none, Analyze shows no Heads-ups block. There are five kinds:

| Kind | Reads like | What it does not say |
| --- | --- | --- |
| Started moving together | "Support tickets and Churn rate have started moving together: when Support tickets rises, Churn rate follows 2 months later (strong, over 18 months)." | That one makes the other happen. |
| Stopped moving together | "Visits and Revenue used to move together. Over the last 6 months, they have not." | Why, or which of the two changed. |
| Turned around | "Signups turned around in January 2026: up 3 a month before, down 9 a month since." | What made it turn, or that it will go on. |
| Target out of reach | "Revenue is unlikely to reach 1,500 € or more in January 2027 (under 1 in 20)." | A promise either way: it carries the past forward. |
| Unusual for the season | "Visits's 116 in October 2026 is high for this time of year: it is usually between 77 and 83." | Whether it is good or bad. |

A Heads-up appears only after Ziffr has checked it against everything it looked at, so that on a Workspace full of ordinary ups and downs it stays quiet. A Heads-up needs a clear link; a weak one is never reported, however sure. Each is shown once, and you can mark it **Not useful** or **Mute** a Metric.

## What a Takeaway never says

It never says that one Metric caused another, never says "because", and never shows a statistics term you would have to look up. If you want the technical names, **Show the numbers** has them, and the [Methods guide](methods.md) explains each one.
