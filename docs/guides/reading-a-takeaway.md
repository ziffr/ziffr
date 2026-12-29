# Reading a Takeaway

A **Takeaway** is Ziffr's answer about your numbers, in a sentence with your own Metrics' words and units. This page shows how to read one, what its words mean and when to doubt it; you need no statistics.

Ziffr helps you judge; it does not judge for you, and even "quite sure" can be wrong. [Check important figures and decide for yourself](../user-guide/22-ask-your-numbers-a-question.md#ziffr-helps-you-judge-it-does-not-judge-for-you). Wherever a result is shown, one line stands once beside it: "A help for your judgement, not a fact. Check before you decide."

## Read one

1. Open [Analyze](https://app.ziffr.net/analyze), choose **Add a Metric** and add Revenue and Cost.
2. Choose **Pick a question**, then _Does Revenue move with Cost?_, then **Work it out**.
3. Read it from the top. With the Northwind demo numbers you see:

| On screen | What it tells you |
| --- | --- |
| "Yes, they move together", **Fairly sure** | What was found, and how far to believe it. |
| "Revenue and Cost tend to move together over 41 months (strong)." | The finding, how close the link is and how many months it rests on. |
| "Compared after taking out each Metric's yearly pattern and trend, over 41 months." | What was compared. |
| "With your 41 months, Ziffr reliably spots a link only when the two move almost in step." and "More months will help." | What your history can and cannot show. |
| "This shows what has gone together, not what caused what." | The limit of the answer. |

4. Choose **How sure are we?** for a short explanation, and **Show the numbers** for the method, the exact figures and the periods used.

The questions themselves are listed in [Ask your numbers a question](../user-guide/22-ask-your-numbers-a-question.md).

## The lines of a Takeaway

Ziffr is careful on purpose: it would rather say "can't tell" than raise a false alarm, and it uses one setting for everybody. That has a price (see **How Ziffr judges your numbers** in the [Analyze chapter](../user-guide/19-analyze.md#how-ziffr-judges-your-numbers)): on a short history it can miss a small or recent change, so "Nothing stands out" never means "nothing happened".

**The state.** One of three fixed phrases:

| State | Meaning |
| --- | --- |
| "Yes, something changed", "Yes, they move together" or "Yes, one stands out" | The check cleared its bar. It does not say why. |
| "Nothing stands out" | Your history is long enough to see a clear step, and none is there. A smaller step could be. |
| "Too early to tell" | Your history is too short to see a clear step, and none was seen. It does not mean the answer will be yes later. |

**How sure.** Dots and words beside them: **Quite sure** (three dots), **Fairly sure** (two), **Not very sure** (one). They say how far to believe the thing is there, never as a percentage and never why it happened. A result with a caution is never quite sure, and "Too early to tell" is always not very sure.

**The sentence**, with what it is based on: how many months (weeks, days) Ziffr looked at, and whether it compared the values themselves or how much they changed. A caution, if any, is a plain line under it.

**What your history can show.** On a change, on **Did it work?** and on a link between Metrics that is not **Quite sure**:

- For example "With your 36 months, Ziffr sees a step of about 40 tickets or more most of the time." Under "Nothing stands out" it adds that something smaller could be there.
- What would help, except under "Nothing stands out", such as "Check again after 6 more months." Where Ziffr cannot work out a number it says "More months will help."; where even much more history would not show it, it says that.

**The footer** says what the answer is not:

| Result | Footer |
| --- | --- |
| Link between Metrics | "This shows what has gone together, not what caused what." |
| Forecast | "This carries the past forward; it is not a promise." |
| Change point | "This shows when the numbers changed, not what made them change." |
| Before and after | "This compares what happened with where the earlier trend pointed; it does not show what made the difference." |
| Unusual for the time of year | "This compares the value with the earlier ones at this time of year; it does not show what made it differ." |

A Takeaway about one Metric's own values (what is usual, a share of a whole) or an exact sum has no footer. A forecast and a what-if make no yes or no claim: they show how sure, and no state. A refusal shows neither.

## What each question can and cannot tell you

Every question sees only the numbers you record. It does not know what happened in your business. The Analyze chapter lists, for each question, [what it sees and where it does not help](../user-guide/19-analyze.md#what-each-question-sees-and-where-it-does-not-help).

## How much history it takes, and where Ziffr is still weak

Ziffr answers early and is less exact early on. Below a few values it does not answer at all, and says how many it needs.

| What you ask | The least history it needs |
| --- | --- |
| Where does a new value sit (usual range) | 8 values |
| Do two Metrics move together | 6 periods that both have a value |
| Did it work | 6 periods before your day |
| Did something change, and when | 8 periods |
| Where is it heading (forecast) | 4 values |
| Does one Metric follow another later | 12 periods |

More history is needed for a yearly pattern: see the parts below.

### The usual range

The usual range is the band that 8 in 10 of your values fall into. Ziffr draws it from the values you have, so with few values the band itself can be off. In simulations with made-up numbers it was close to the true band (holding 65 to 95 of every 100 later values) this often:

| Past values | How often the band was close to the truth |
| --- | --- |
| 12 | about 6 in 10 |
| 21 | about 8 in 10 |
| 24 | about 8 or 9 in 10 |
| 32 | about 9 in 10 |

- With 8 to 11 values, a value inside the band reads **Too early to tell**. A value outside it is named, but take it as a hint only.
- With under 21 values, Ziffr says **Not very sure**.
- From 21 values it can say **Fairly sure**, and from 24 **Quite sure**.

### Did it work

**Did it work?** compares what happened after a day with where the earlier trend was pointing.

- It works well for a steady Metric, one that moves up and down around its trend.
- It is much weaker for a Metric that drifts, where each value builds on the one before. A customer count is a typical example.
- When nothing really changed, a steady Metric is still told it changed about 1 time in 20. A Metric whose ups and downs carry over from one period to the next (a slow wave, a number that wanders) is told so at most about 1 time in 14: on a short history Ziffr cannot rule that out, so it claims no change at all. We would rather say nothing than call a drift a change, even though a real change is then found less often.
- Under 36 periods before your day, a Metric whose values seem to run on from one to the next is never called more than **Not very sure**. A line under the answer says why.
- The **likely between** range is meant to be right 80 times in 100. For a steady Metric it is about that. For a drifting Metric it was right about 60 to 85 times in 100 in our tests, and as low as about 33 in answers that carried no warning. Read such a range as narrower than it may be.
- Where there is too little history to test the trend line, no range is given. A line says how many periods it takes.
- The price of this care: on a steady Metric with under three years of history, a real step of a tenth is called **Fairly sure** or **Quite sure** only about half the time.

A Metric with a yearly pattern (a peak every December, say) needs more. Ziffr sets each period against the same one a year before. That needs about 20 months of history before your day for a monthly Metric, 12 quarters for a quarterly one and 60 weeks for a weekly one. A daily Metric is set against the same day a week before and needs 15 days. Until then Ziffr says there is too little history and claims no change. A pattern too faint to set against the year before gets a caution and no claim either.

For a drifting Metric, do not treat a claimed change as settled. These figures come from made-up numbers.

## The four strength words

A sentence about a link between Metrics also carries a strength word. It says how close the link is. How sure says whether to believe it is there. A weak link over 60 months can be quite sure, and a strong one over 8 months not very sure.

| Word | What it means | What to do |
| --- | --- | --- |
| **Strong** | The two clearly moved together. | Worth acting on, and worth asking why. |
| **Moderate** | They moved together noticeably, with much else going on. | Worth a look. Do not lean on it alone. |
| **Weak** | A little of a link. It could be real or an accident of these months. | Treat it as a hint. |
| **Can't tell from these numbers** | The numbers are too few or too mixed to show a link either way. | Read nothing into it. |

The last word is an answer too, and it comes up often. Two numbers that wander the same way for a while are common.

A result with a caution is never called strong.

## Growth removed

Two Metrics that both grow, such as revenue and the number of employees, look closely linked even when nothing links them. So where both grow in a clear trend, Ziffr compares how much each changed from one period to the next, and says "compared by change, growth removed". Two Metrics that only share a trend then read "can't tell from these numbers".

## A range, not a verdict

Some Takeaways have no strength word, because they do not say that two things go together. **Did it work?** and **Did something change?** are two of them.

A result of **Did it work?** reads like this: "After 1 Mar 2026, Signups ran about 12.0 % above where its trend pointed (likely between +8.1 % and +16.2 %). That is further from the trend than its earlier ups and downs account for: a Metric with no change, whose ups and downs do not carry over from one period to the next, would be told this in about 1 case in 20."

- **Likely between** is where the true gap is about four times in five.
- To claim a change, Ziffr asks for more than that range. So it can say "These numbers can't tell a change from its usual ups and downs, so no change is claimed" even when the printed range does not include zero. A small real step may be missed. The range still shows how large it may be.
- A claim says the number left its old path. It does not say why. Other things may have changed on the same day.
- A Metric set beside it, one your change should not have touched, shows what ordinary ups and downs look like. If it moved too, the Takeaway says something else may have moved both.
- With a yearly pattern the sentence says "where its change from a year before pointed". No percentage is given.

A result of **Did something change?** reads like "Around March 2026, Signups changed: before, it went up 5 € a month; since, down 3 € a month; and at that point its level was 80 € higher than the earlier trend would have given." The date is the one that fits best, and dates near it may fit almost as well. It is only given when the change stands out. Otherwise the Takeaway reads **Nothing stands out**, or **Too early to tell** when the history is too short.

## A caution

A caution is one plain line under the sentence. You still get the result, and the line says why to read it with care. For example:

| The line says | What to do |
| --- | --- |
| "This result is pulled by 2 months far from the rest; without them it reads moderate." | Look at those months. Ziffr does not remove them for you. |
| "Visits: no value for 2 of 24 months, left out." | Missing months are skipped, never filled in. Add them if you can. |
| "This link was stronger earlier than it has been since; the latest half reads weak." | Check whether something changed. |
| "The link looks curved, so a straight-line reading is rough." | Look at the picture of the values before you act. |

## A refusal

Sometimes Ziffr cannot give a result. It says why in words and shows no number:

- "Not enough months yet: 9 of 16 needed." Wait for more values.
- "Support tickets has hardly changed, so there is nothing to compare."
- "Visits: no value for 3 months in a row, too many to go on."
- "Kiosk sales: no value for 3 of 12 months, too many to go on."

In the list of questions, one that cannot work yet is greyed, with the reason, such as "Kiosk coffee has 4 of 6 months. 2 more needed." **Add earlier values** takes you to the history. Asking again, or picking the method yourself, does not turn a refusal into a number. Fix what the line says, or wait.

## Likely between

A forecast, a what-if and some other results give a range: "(likely between 144,969 € and 155,953 €)". It is where the answer lands about four times in five if the past carries on. It is not a promise, and not the worst case. A wide range means Ziffr is less sure. A range that stays on one side of zero means the direction is clear even where the size is not.

For a forecast, Ziffr reads the range from how far its own forecasts missed in the past. In tests with made-up numbers it was right 74 to 93 times in 100, in most cases 77 to 88. With only 12 to 14 values there are too few past misses to count, and three or six periods ahead it was right only about half the time.

Under a forecast, you may see:

- "Over the last 12 months, the model's own range for the next month would have held 10 of 12 times." It says how the calculation did on months you already know. About 10 of 12 is normal. Far fewer means lean on it less. It can differ from the range above, which also uses the past misses.
- "The range goes below 0. Profit has never been below 0." (Or above 100 % for a percentage.) The range is not cut, because a Metric that has never been negative can still become so.
- "The forecast is above the highest allowed value, 100. A new value above it would wait for approval." This is about a Metric's **Accepted values**. The forecast is not cut.

A likelihood such as "about 4 in 10" or "at least 19 in 20" is the share of the likely range on the right side of your Target. It is as good as the forecast, and no promise.

## Held the same

"With Price held the same, Visits and Revenue tend to move together" means Ziffr took out what Price explains and looked at what is left of the link. It answers "is it really Visits, or does Price explain both?" It does not say Price does not matter, or what would happen if you changed Price.

## Treated as one

"Orders and Operating cost move so closely together that Ziffr cannot tell which of them matters, so they are counted as one" means the two rose and fell so alike that no calculation can say which one the result belongs to. Ziffr keeps the one that moves more closely with the Metric you asked about, shows the effect for each unit of it, and says so. The other is not unimportant. These numbers just cannot separate the two.

Where three or more Metrics move closely together as a group, Ziffr names them and says their separate effects are less certain and calls none of them **Strong**. When they are nearly copies of each other, it refuses and names them.

## Outside what was seen

"This is higher than Visits has ever been (highest 51,000), so treat it as a guess" means you asked about a value, or a change in one month, bigger than anything in the history. The past says nothing about what happens out there, so you get one number with no range. "(its largest was 28)" is the biggest change in one month that Metric has had.

## Worked out and estimated

- **Worked out** is arithmetic: a share, a sum, a Derived Metric's formula, what each part added to a change. It has no range, because there is no doubt.
- **Estimated** is read from how the Metrics have gone together. It has a range.

A what-if with several steps has wider ranges for the Metrics further along, because each step adds doubt. It also says the links were picked for standing out, which tends to make effects look larger than they are. Read it as a first look.

## When Ziffr says it cannot tell

Some lines are about your data, not about the result. They tell you to wait, or to look at the numbers yourself.

| The line says | Why |
| --- | --- |
| "Too few months to check the yearly pattern against a plain trend, so a plain trend is used." | Looking for a yearly pattern takes two years of values. |
| "The past values fit this pattern with no miss at all, so the range and the likelihood may be too sure." | The history was too tidy to show how far off a forecast can be. |
| "The ups and downs of Signups run in long swings from one month to the next, and a long swing can look like a change; read this with care, it may look more certain than it is." | A slow wave can look like a turn. Wait for more months before you act. |
| "Pairs not scanned" (under **Show the numbers** of a Heads-up) | Ziffr ran out of working time for some pairs. It makes no Heads-up from them. |

## Heads-ups

A Heads-up is a Takeaway Ziffr tells you without being asked. It has the same words and the same footer. It appears under **Analyze**, and nothing shows there when there is nothing to say.

| Kind | Reads like | What it does not say |
| --- | --- | --- |
| Started moving together | "Revenue and Cost have started moving together (strong, over 41 months)." | That one makes the other happen. |
| Stopped moving together | "Visits and Revenue used to move together. Over the last 6 months, they have not." | Why, or which of the two changed. |
| Turned around | "Signups turned around in January 2026: up 3 a month before, down 9 a month since." | What made it turn, or that it will go on. |
| Target out of reach | "Revenue is unlikely to reach 1,500 € or more in January 2027 (under 1 in 20)." | A promise either way. |
| Unusual for the time of year | "Visits's 116 in October 2026 is high for this time of year: it is usually between 77 and 83." | Whether that is good or bad. |

To act on Heads-ups:

1. Open [Analyze](https://app.ziffr.net/analyze) and choose **Look**.
2. Choose **Look** on a Heads-up to open the question behind it.
3. Choose **Not useful** if it does not help you, or **Mute** with a Metric's name to stop hearing about that Metric.
4. To hear about a muted Metric again, open [Emails](https://app.ziffr.net/settings/emails) in your settings and choose **Hear about it again** under **Metrics you muted**.

Ziffr looks again every few hours. A Heads-up appears only for a clear link or change, checked against everything Ziffr looked at, so a Workspace of ordinary ups and downs stays quiet. Each is shown once. A weak link is never reported.

## What a Takeaway never says

It never says that one Metric caused another, never says "because", and never uses a statistics term you would have to look up. If you want the technical names, **Show the numbers** has them, and the [Methods guide](methods.md) explains each one.

## Related

- [Ask your numbers a question](../user-guide/22-ask-your-numbers-a-question.md)
- [Analyze](../user-guide/19-analyze.md)
- [Methods guide](methods.md)
