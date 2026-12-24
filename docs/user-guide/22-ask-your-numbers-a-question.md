<!-- part: Present and understand -->
<!-- covers: packages/core/src/method-picker.ts, packages/core/src/suitability.ts, packages/core/src/result-chart.ts, ee/peer-standing/src/standing.ts; terms: Ask Ziffr, Metric, Takeaway, Heads-up, Breakdown, Target Range -->

# Ask your numbers a question

On [Analyze](app:/analyze) you ask a plain question about your numbers and get a plain answer, without any statistics. Use it when you keep a few numbers, for a shop, a club, a team or a household, and want to know what they say.

## Ask a question

These steps are for the usual Analyze screen, with a canvas. Where yours has a sentence at the bottom that begins **Show me**, follow [The new layout](19-analyze.md#the-new-layout); the questions and answers are the same.

1. Choose **Analyze**, then **Add a Metric**. Press **+** beside each number (Metric) you want to look at. They appear on the canvas; the first is **The one to explain**.
2. Choose **Pick a question**. Questions that fit what is on the canvas come first, with the Metrics' names filled in.
3. Choose your question, fill in what it asks for, and choose **Work it out**.

Under **Result** you see the answer, a **Takeaway**: how sure Ziffr is, one or two sentences, a chart and the notes that limit the answer. **How sure are we?** and **Show the numbers** open more. **Save as widget** keeps the question, so you can put it on a dashboard.

For example, put Northwind's Revenue and Cost on the canvas and choose _Does Revenue move with Cost?_ The answer is "Yes, they move together", **Fairly sure**, "Revenue and Cost tend to move together over 41 months (strong)." A chart shows the change in each month, and the last line reads "This shows what has gone together, not what caused what."

[Analyze](19-analyze.md#pick-a-question) describes the screen, and [Reading a Takeaway](../guides/reading-a-takeaway.md) the parts of an answer.

Three things hold for every question:

- Ziffr says what the numbers did. It never says what made them do it.
- "Can't tell" and "Nothing stands out" are real answers: your numbers do not show it, which is not the same as it not being there.
- The example sentences below are what Ziffr answered for made-up numbers. Most are counted by the month; daily and weekly Metrics work the same way.

## When a question is greyed

A question that does not fit stays in the list, greyed, with the reason. **See an example** shows the answer on made-up numbers (**Hide the example** closes it). Nothing is saved.

| You see | What to do |
| --- | --- |
| "Needs 2 Metrics on the canvas; there is 1." | Add another Metric. |
| "Kiosk coffee has 4 of 6 months. 2 more needed." | Choose **Add earlier values** and paste or upload your history, or fill in a template. Or wait. |
| "… has no Target Range, so there is nothing to reach." | Give the Metric a [Target Range](10-metrics.md#the-targets-tab). |
| "… has no Breakdown for its latest period." | Record the value split into rows ([Breakdown](10-metrics.md#breakdown)). |

## Which questions your plan includes

If you use Ziffr at ziffr.net:

| Questions | Plan |
| --- | --- |
| Where is it heading?, Will we reach the Target?, What is usual for it?, Does A move with B? | Free |
| Where does each stand? | Free for up to 3 Metrics; more need Feature Access |
| All the other questions | Business |

## Ziffr helps you judge. It does not judge for you

No analysis is always right, whether it is Ziffr's or anyone else's. An answer depends strongly on the numbers put in: how many there are, how complete and how correct they are, and how much they swing. Even "quite sure" can be wrong. So check important figures against their source, and add what you know before you decide.

Ziffr does not claim to tell you the truth, and it gives no business, financial, tax, legal or investment advice. The decisions are yours. If you use Ziffr at ziffr.net, section 11 of the [terms](https://ziffr.net/terms) says who is responsible for what.

## I want to know…

| I want to know… | Ask this |
| --- | --- |
| roughly what next month will bring | [Where is it heading?](#where-is-it-heading) |
| whether we will make our target | [Will we reach the Target?](#will-we-reach-the-target) |
| whether two numbers go up and down together | [Does A move with B?](#does-a-move-with-b) |
| which of several numbers go together | [How do these Metrics move together?](#how-do-these-metrics-move-together) |
| whether two numbers go the same way, even if one has some very big months | [Do A and B rise and fall in step, whatever their size?](#do-a-and-b-rise-and-fall-in-step-whatever-their-size) |
| whether two numbers only look linked because of a third | [Do A and B still move together when C is held the same?](#do-a-and-b-still-move-together-when-c-is-held-the-same) |
| whether one number moves first and the other follows | [Does A come before B? By how long?](#does-a-come-before-b-by-how-long) |
| which other numbers go along with this one | [What moves B?](#what-moves-b) |
| how much of something we would need to reach a figure | [What does B need to reach a value?](#what-does-b-need-to-reach-a-value) |
| what might happen if we changed something | [What if A changes?](#what-if-a-changes) |
| whether the number went differently since we did something | [Did it work?](#did-it-work) |
| whether and when a number changed | [Did something change, and when?](#did-something-change-and-when) |
| which rows made the total go up or down | [Why did it change from last period?](#why-did-it-change-from-last-period) |
| whether this value is normal | [What is usual for it?](#what-is-usual-for-it-is-this-value-unusual) |
| how much our biggest few make up | [How much do the biggest rows make up?](#how-much-do-the-biggest-rows-make-up) |
| how few rows make up most of the total | [Which few rows make up most of it?](#which-few-rows-make-up-most-of-it) |
| which shop, team or product is ahead | [Where does each stand?](#where-does-each-stand) |
| nothing in particular: tell me if something happens | [Heads-ups](#heads-ups) |

## Looking ahead

### Where is it heading?

_In everyday words: if things go on as they have, what will the next figure be?_

**For example**

- A café wants an idea of next month's takings before ordering.
- A club wants to know how many members it is likely to have next month.
- A household wants to guess next month's electricity bill.

**What it needs.** One Metric with at least 4 periods of values. To see a yearly pattern, such as busy summers, a monthly Metric needs 24 months. A few gaps are left out and named. More than 1 period in 5 missing, or 3 missing in a row, and Ziffr does not answer.

**What Ziffr answers**

> Members is expected to be 284 in September 2026 (likely between 279 and 289).

With three years of takings that rise and fall with the season:

> Takings is expected to be 9,721 € in September 2026 (likely between 8,647 € and 10,794 €).

A number that only wobbles around the same level gets a dull answer, and a wide range:

> Visitors is expected to be 505 in September 2026 (likely between 450 and 560).

With too little history the question is greyed with the reason. With a few months, Ziffr answers and says how little it has to go on: with four months of one kiosk's coffee it answered **Not very sure**, "Worked out with a plain trend, over 4 months." and "Too few months yet to check how this forecast did on the past." With 14 months it added: "Your Metric has 14 months, and a yearly pattern needs 24 to be checked: check again after 10 more months."

A month far from the rest is named: "This result is pulled by 1 month far from the rest; without them it reads 299."

**The chart.** Your values so far, then a dashed line for what is expected, with a shaded range around it. Read the range, not only the line: the real figure can well be anywhere inside it, and sometimes outside.

**When not to trust it.** It carries the past forward. It knows nothing of the new competitor, the closed road or the price you raised yesterday. A range from a few months can look narrow and still be wrong. If the level of the number has changed partway, ask [Did something change, and when?](#did-something-change-and-when) first.

### Will we reach the Target?

_In everyday words: at this pace, what are the odds that we get there, or stay within the limit?_

**For example**

- A charity wants to know whether donations will reach 1,500 € next month.
- A volunteer team wants complaints to stay at 10 or fewer until December.
- A shop wants to know whether it will reach 2,500 € a month by March.

**What it needs.** One Metric with a [Target Range](10-metrics.md#the-targets-tab) and at least 4 periods of values. You may say how many periods ahead to look, from 1 to 60. Ziffr looks no further than 14 days, 52 weeks, 12 months, 4 quarters, 2 half-years or 1 year, and cuts a larger number to that without saying so. Gaps count as for the forecast.

**What Ziffr answers**

> At this pace Donations reaches 1,500 € or more in September 2026: at least 19 in 20.

> At this pace Donations reaches 2,500 € or more in March 2027: about 5 in 10.

> At this pace Complaints stays at 10 or less in December 2026: about 7 in 10.

A target far away gets "under 1 in 20". "About 5 in 10" means Ziffr cannot say either way.

**The chart.** The same as for the forecast, with your Target Range drawn in. The range written beside the answer is the one for the period the answer names.

**When not to trust it.** The odds are "if things go on as they have". They say nothing about what you will do about it. Far ahead, or from a few months, treat them as very rough. If Ziffr warns that the level changed some months ago, older values may mislead. The range of a count can even dip below 0, and Ziffr says when the number has never been there.

## What moves with what?

### Does A move with B?

_In everyday words: when one goes up, does the other tend to go up (or down) too?_

**For example**

- A parish wonders whether flyers handed out and visitors go together.
- An ice cream stand wonders about temperature and sales.
- A sports club wonders about training sessions and injuries.

**What it needs.** Two Metrics with at least 6 periods in common. Far more helps: with few periods only a very close link shows. Where both grow or fall steadily, Ziffr compares how much each changed from one period to the next, not the figures themselves. For monthly or quarterly numbers with two years in common, where both clearly have a yearly pattern, it also sets that pattern and each straight-line trend aside. It says what it compared.

**What Ziffr answers**

> Average temperature and Ice cream sold tend to move together over 24 months (moderate).

> Flyers and Visitors tend to move together over 7 months (strong).

And often:

> Over 24 months, Average temperature and Soup sold do not clearly move together: can't tell from these numbers.

That last pair may surprise you: surely soup sells when it is cold. But both simply follow the time of year. With two years of months and a clear yearly pattern in each, Ziffr sets the season aside, and two numbers that only share the season come out as "can't tell".

**The chart.** Two lines over time, each with its own scale, and a second picture with one dot for each period. Each axis of that picture carries its Metric's name, and a line below says what a dot is, such as "Each dot is the change in one month." Dots that climb from left to right mean the two rose together; dots that fall mean one rose as the other sank; a shapeless cloud means neither. Where Ziffr compared changes, the pictures show changes too.

**When not to trust it.** Going together is not one causing the other. A single odd month can carry the whole result; Ziffr then says the result is pulled by 1 month. Where both numbers grow or fall steadily, one that changes by nearly the same steps every period cannot be compared, and Ziffr says so. If you suspect a third thing behind both, ask [the question that holds it the same](#do-a-and-b-still-move-together-when-c-is-held-the-same).

### How do these Metrics move together?

_In everyday words: of all these numbers, which go together?_

**For example**

- A bakery looks at bread, cake and coffee sales and the number of customers.
- A household looks at electricity, gas, water and days at home.

**What it needs.** From 3 to 12 Metrics. Each pair needs at least 6 periods in common, and is compared as in [Does A move with B?](#does-a-move-with-b).

**What Ziffr answers.** One sentence, about the pair that moved together most closely, in the same words as for two Metrics. **Show the numbers** lists every pair. **Save as widget** keeps the grid.

**The chart.** A grid with a square for every pair, holding a number from -1 to 1 and a word. Near 1: they rose and fell together. Near -1: one rose as the other fell. Near 0: no sign either way.

**More pairs, a higher bar.** The more pairs you look at, the more likely one looks linked by luck. So Ziffr asks more of each pair here than in [Does A move with B?](#does-a-move-with-b): a pair can be "can't tell" in the grid and clearer when asked about on its own. With numbers that have nothing to do with each other, a linked pair is named in about 5 of 100 grids at most. The price is that a real but loose link is missed more often. Pick the few numbers you care about rather than all of them.

**When not to trust it.** A named pair can still be luck. Treat it as something to look at, then watch whether it holds in the months to come.

### Do A and B rise and fall in step, whatever their size?

_In everyday words: are the big months of one also the big months of the other, without caring how big?_

**For example**

- A stall with one huge festival weekend wants to compare flyers and visitors without that weekend ruling the answer.
- A shop compares opening hours and sales, where December dwarfs everything.

**What it needs.** Two Metrics with at least 6 periods in common. Ziffr compares the order of the values (highest, next highest and so on), not their size.

**What Ziffr answers**

> Flyers handed out and Visitors tend to move together over 14 months (strong).

Where nothing shows, it says they "do not clearly move together: can't tell from these numbers."

**The chart.** As for [Does A move with B?](#does-a-move-with-b): two lines and a dot for each period.

**When not to trust it.** It ignores size, so it cannot tell you how much one rises with the other. It is no help with a number that hardly moves at all, or, where both numbers grow or fall steadily, with one that changes by nearly the same steps every time.

### Do A and B still move together when C is held the same?

_In everyday words: is there still a link once we allow for this other thing?_

**For example**

- Ice cream and cold drinks: is there more to it than the weather? Hold temperature the same.
- Visitors and sales: still linked when you allow for something else you record, such as napkins ordered?

**What it needs.** Two Metrics and 1 to 4 to hold the same, all with values in the same periods: at least 16 with one held, 20 with two, 24 with three and 30 with four.

**What Ziffr answers**

> With Napkins ordered held the same, Visitors and Sales tend to move together over 24 months (strong).

> With Average temperature held the same, over 24 months, Ice cream sold and Cold drinks sold do not clearly move together: can't tell from these numbers.

With too little history the question is greyed with the count you still need.

**The chart.** The two Metrics over time. There are no dots here, because plain dots would not show the link with the third thing allowed for.

**When not to trust it.** Ziffr can only allow for what you record and choose. Something you never counted can still be behind both. A "can't tell" here does not prove the third thing explains the link: in our ice cream example, the two were already "can't tell" before holding anything, because the season had been set aside.

### Does A come before B? By how long?

_In everyday words: does one number move first, and the other some weeks or months later?_

**For example**

- A driving school wonders how long after an enquiry a booking comes.
- A garden centre wonders whether seed sales run ahead of compost sales.

**What it needs.** Two Metrics with at least 12 periods in common. For monthly numbers Ziffr tries delays of 0 to 6 months.

**What Ziffr answers**

> Enquiries tends to move 2 months before Bookings does, over 28 months (strong).

> Over 27 months, nothing clearly shows Enquiries moving 0 to 6 months before Napkins: can't tell from these numbers.

**The chart.** One bar for each delay, showing how closely the two moved when one is shifted by that much. The bar marked "best delay" is the one in the sentence. If the bars are all about as tall, the delay is not clear.

**When not to trust it.** "Moves before" is a matter of timing, not proof that one leads to the other. Trying several delays gives luck several chances, so see whether the delay holds over the coming months.

### What moves B?

_In everyday words: of the other numbers I have, which go along with this one?_

**For example**

- A cake stall looks at cakes sold against flyers, price and temperature.
- A gym looks at sign-ups against open days, adverts and price.

**What it needs.** The Metric you want to explain and 1 to 12 others. At least 12 periods in common for one other, and 4 more for each further one. Only a few can be weighed at once (no more than 6, and fewer with a short history); where you pick more, Ziffr takes those that go most closely with yours and names the ones left out.

**What Ziffr answers**

> Over 24 months, Flyers and Price of a cake moved with Cakes sold the most, with the others held the same.

> Over 24 months, none of the other Metrics clearly moved with Napkins: can't tell from these numbers.

**The chart.** Your number as it was, with a dashed line showing what the other numbers together would lead you to expect. The closer the two lines, the more of the ups and downs they account for. Bars show each one's share. Where the numbers grow or fall steadily, Ziffr compares their changes, and the lines show the change in each period, not the figures.

**When not to trust it.** Despite its name, "moves" means "goes along with". It does not show that changing one would change yours. Only what you chose is looked at. Two things that always rise together cannot be told apart.

## What would it take?

### What does B need to reach a value?

_In everyday words: to get to this figure, where would the other number have to be?_

**For example**

- A cake stall: how many flyers would go with 550 cakes a month?
- A studio: how many trial lessons go with 40 new members?

**What it needs.** A goal number, the Metric it is for, and the others that may go along with it, with the same history as [What moves B?](#what-moves-b).

**What Ziffr answers**

> To reach 550, Flyers would need to be around 831 (likely between 754 and 911), 10 % below today.

Ask for something far beyond what you have seen and it warns you:

> To reach 1,500, Flyers would need to be around 4,045, 340 % above today. This is higher than Flyers has ever been (highest 1,384), so treat it as a guess.

And where nothing goes along with your number: "Over 24 months, none of the other Metrics clearly moved with Napkins, so no value of them can be read as reaching 130."

**The chart.** Your number as it was and as expected from the others, with your goal drawn as a level line. Look how far the goal is from anything you have reached before. Where the numbers grow or fall steadily, the chart shows the change in each period and has no goal line.

**When not to trust it.** It reads a past link backwards. It does not promise that handing out 831 flyers brings 550 cakes. Figures outside your own experience are guesses.

## What would happen if?

### What if A changes?

_In everyday words: if this one went up or down, what has usually gone with that?_

**For example**

- "What if we hand out 20 % more flyers?"
- "What if we open 100 hours more?"

**What it needs.** The Metric you change, 1 to 12 that might follow it, and the change, as an amount or as a percent (one of the two). It uses the same history as [What moves B?](#what-moves-b).

**What Ziffr answers**

> If Flyers goes up by 20 % (184): Cakes sold is estimated to go up by about 36 (likely between 27 and 44).

With a change far beyond your experience it gives no range and says to treat it as a guess. And often:

> Nothing was found that clearly moves with Napkins, so there is nothing to say about a change in it.

With fewer than 12 periods in common the question is greyed. With little more than that, "nothing was found" often means there was too little to see it, so try again later.

**The chart.** One row for your change and one for each number it reaches, each on its own scale, so do not compare the bar lengths with each other. The range shows how unsure each estimate is.

**When not to trust it.** It is not a test of what you plan. It takes everything else as staying where it was, and the links shown were picked for standing out, which tends to make effects look larger than they are. Try the change in a small way, then ask [Did it work?](#did-it-work).

## What changed?

### Did it work?

_In everyday words: since that day, has the number gone differently from the way it was heading?_

**For example**

- A shop kitchen started planning meals on 1 September: is there less food waste?
- A club changed its fee: did sign-ups go differently?

**What it needs.** The Metric, the day it started (required), and at least 6 periods before that day and some after. To get a claim, not just a figure, you need more: a monthly Metric needs 20 months before the day. You can set a second Metric beside it, one your action should not have touched.

**What Ziffr answers.** With three years before and one year after:

> After 1 Jul 2025, Food waste ran about 31.6 % below where its trend pointed (likely between −34.1 % and −28.9 %). That is further from the trend than its earlier ups and downs account for: a Metric with no change, whose ups and downs do not carry over from one period to the next, would be told this in about 1 case in 20.

With one month after, Ziffr still says how far the number ran from where its trend pointed, and then adds:

> These numbers can't tell a change from its usual ups and downs, so no change is claimed.

With only 14 months before:

> After 1 Sep 2025, Food waste ran about 33.6 % below where its trend pointed, but a yearly pattern may be the whole reason, so this is no sign that anything changed.

**The chart.** Your values with the day marked. After it, two level lines: where the earlier trend pointed and where the number was, both on average. The gap between them is the answer.

**When not to trust it.** It shows that the number went differently, not that your action did it. A bad summer or a new neighbour on the same day looks the same. A second Metric that moved too is a warning that something wider happened. See [Did it work?](19-analyze.md#did-it-work) for the rules.

### Did something change, and when?

_In everyday words: has this number started behaving differently, and since when?_

**For example**

- Sign-ups feel lower lately. Since when?
- A household wonders when the water use went up.

**What it needs.** One Metric with at least 8 periods of values. You give no day.

**What Ziffr answers**

> Around July 2025, Members changed: before, it went up 6 a month; since, down 5 a month; and at that point its level was 1 lower than the earlier trend would have given.

> Over 24 months, nothing in Sign-ups stands out as a change yet.

Under the second sentence Ziffr says how big a step it could have seen with your history, for example "With your 24 months, Ziffr sees a step of about 27 or more most of the time."

**The chart.** Your values with the date marked and two straight lines, one before and one after. Where nothing stands out, only your values.

**When not to trust it.** A small or recent change can easily be missed. A number that drifts in long slow swings can look changed when it is not. Ziffr often warns of this, but not always. The date is the best fit; months beside it may fit almost as well.

### Why did it change from last period?

_In everyday words: the total moved. Which parts moved it?_

**For example**

- Takings are up 500 € on last month. Which products did that?
- The household spent more. On what?

**What it needs.** A Metric with a [Breakdown](10-metrics.md#breakdown) (the total split into rows) for both the latest period and the one before. No history beyond those two.

**What Ziffr answers**

> Worked out: Takings rose by 500 €: Cakes +900 €, Bread −400 €, Jam −200 €, Coffee +100 €, Cards +100 €, Sandwiches +50 €, Ice cream −50 €.

A row with no value in one of the two periods counts as 0, and Ziffr says which.

**The chart.** One bar for each row, to the right for what added and to the left for what took away, then what the rows leave unexplained, if anything, and the total change.

**When not to trust it.** It is plain adding and taking away between two periods. It does not say why cakes sold better, or whether 500 € is unusual. For that ask [What is usual for it?](#what-is-usual-for-it-is-this-value-unusual). If a row is new or missing because nobody typed it in, it will look like a change.

## What is usual?

### What is usual for it? Is this value unusual?

_In everyday words: what is normal for this number, and is today's figure outside it?_

**For example**

- 570 customers this month. Is that a lot?
- A water bill of 90 €: normal, or worth a look for a leak?

**What it needs.** One Metric with at least 8 periods of values. You may type the value you are asking about, in **A value to check (optional)**.

**What Ziffr answers**

> Customers is usually between 490 and 525, going by 24 months. Your value, 570, is above the usual range.

> Customers is usually between 490 and 525, going by 24 months. Your value, 505, is inside the usual range.

With fewer than 8 values the question is greyed.

**The chart.** Your values with the usual range as a band behind them, the middle value and, if you gave one, your value as a labelled line across the chart ("Your value: 570"), so you see it against the band even when it lies far outside; the chart makes room for it.

**When not to trust it.** "Usual" means where most past values fell, about 8 in 10, so some perfectly ordinary months lie outside it. From a few months the range is rough ([how rough](../guides/reading-a-takeaway.md)). If the level jumped clearly and there are at least 8 values since, Ziffr uses only those and says so. Otherwise a number that has grown or dropped mixes old and new in the range: look at the chart, or ask [Did something change, and when?](#did-something-change-and-when)

## Where is it concentrated?

### How much do the biggest rows make up?

_In everyday words: how much of the total comes from our biggest few?_

**For example**

- How much of the takings comes from the three best products?
- How much of the donations comes from the ten largest givers, if each is a row?

**What it needs.** A Metric with a Breakdown for its latest period, with no row below zero. You choose how many rows, from 1 to 10, but fewer than the Breakdown has; it starts at 3.

**What Ziffr answers**

> Worked out: the 3 largest of 6 rows make up 87.0 % of Takings: Cakes, Coffee and Bread.

Where it cannot: "Takings has a row below zero, so a share of the whole means nothing."

**The chart.** A bar for every row's share, largest first. The named rows are solid, the rest striped, and a line adds them up.

**When not to trust it.** It is one period only. A December picture may not be a June picture. Where rows are the same size at the cut, which one is named is chance, and Ziffr says so.

### Which few rows make up most of it?

_In everyday words: how few things do we need to reach most of the total?_

**For example**

- Which products bring in most of the money?
- Which few reasons make up most of the returns?

**What it needs.** The same Breakdown as above. "Most" means at least 80 %.

**What Ziffr answers**

> Worked out: 3 of 6 rows make up 87.0 % of Takings, the fewest that reach 80.0 %: Cakes, Coffee and Bread.

Where all rows are about equal, the answer is dull: "Worked out: 4 of 5 rows make up 80.0 % of Takings, the fewest that reach 80.0 %: A, B, C and D."

**The chart.** As above.

**When not to trust it.** A small share does not mean a row can go: it may be what brings people in. It is one period only.

## How do several of a kind compare?

### Where does each stand?

_In everyday words: of these shops, teams or products, who is highest, who is lowest, and where is the middle?_

**For example**

- Five market stalls and shops compare takings for August.
- A league compares the attendance of its teams.

**What it needs.** At least 3 Metrics that measure the same thing: same unit, same way of writing it, counted by the same period, and the same side being better. A Metric that aims for a range has no best side and cannot be placed. You may name a day; left empty, Ziffr takes the newest period in which at least 3 have a final value. Up to 3 are free; more need Feature Access, and without it **Work it out** is greyed with the reason.

**How to ask it**

1. Put at least 3 Metrics of one kind on the canvas and choose **Pick a question**, then **Where does each stand?**
2. Tick the Metrics under **Which Metrics measure the same thing? (3 or more, in the same unit)**. With three or more of one kind on the canvas, this question comes first with them ticked. A Metric calculated from others of them, such as a total beside its parts, is not ticked for you; untick a plain total yourself.
3. If you like, choose **A day in the period you want (optional)**.
4. Choose **Work it out**.

If the Metrics disagree on which side is better (say Revenue and Cost), Ziffr answers "These Metrics do not agree on which side is better, so they cannot be ranked."

**What Ziffr answers**

> In August 2026, Takings runs from 4,100 € (Market stall) to 14,100 € (Shop East). The middle is 10,200 €; the middle half lies between 9,500 € and 12,000 €. Shop East is 1st of 5; Market stall is 5th of 5.

With three, only the ends, the middle and the places are given. A peer with no value in that period is left out and named; nothing is filled in.

**The chart.** One bar for each, best first, with a line at the middle and, from five, the middle half shaded. Under the answer, a line for each shows its place in the last four periods, from final values only.

**Offered Metrics** count as peers when they are on your canvas, shown with their Workspace in brackets; only their final values count, and Guests, View Links and keys get "Not available". If an Offer ends, that peer drops out and the result says how many were used ("3 of 4 inputs used"); with fewer than three left it says "No longer available". **Save as widget** keeps your choice of peers, never the result; a View Link, deck or Snapshot shows "Not available" for it.

**When not to trust it.** Size is not taken into account, and Ziffr cannot know whether everybody counts the same way. Last place in one month may be a closed week.

## Heads-ups

You do not have to ask. Ziffr looks through your Metrics by itself and lists a **Heads-up** under the title of Analyze when something stands out. Most of the time there is none. [Heads-ups](19-analyze.md#heads-ups) says where they are, what each button does and how to turn them off.

**Two numbers started moving together.** Needs at least 12 periods in common.

> Enquiries and Bookings have started moving together: when Enquiries rises, Bookings follows 2 months later (strong, over 27 months).

**They used to, and have stopped.**

> Enquiries and Bookings used to move together. Over the last 6 months, they have not.

**A number turned around.**

> Members turned around in February 2026: up 10 a month before, down 30 a month since.

**A target looks out of reach.** For a Metric with a Target Range.

> Donations is unlikely to reach 1,400 € or more in September 2026 (under 1 in 20).

**A value is unusual for the time of year.** Needs several years of the same Metric.

> Visits's 169 in June 2026 is high for this time of year: it is usually between 135 and 136.

The range in such a sentence comes from only a few earlier years, three in this example, so it can be very narrow. Look at the numbers before you act on it.

A Heads-up message starts with a line saying how sure Ziffr is, and says: "A help for your judgement, not a fact. Check before you decide."

A Heads-up is a tap on the shoulder. Look at the chart, think about what you know that Ziffr does not, and then decide.

## Ask in a chat app

Analyze is on the screen. **Ask Ziffr** answers short questions in your own words, in a chat. It reads only what you may see.

1. [Link your chat app](06-connecting.md#ask-ziffr-in-chat): Slack, Telegram or Microsoft Teams. WhatsApp is a preview.
2. Write to Ziffr in your direct message with it, such as "how are we doing?", "what is waiting for me?" or "my week".

These need no AI model. For open questions, an Owner or Admin first adds a [Model Key](25-workspace-settings.md#ask-ziffr) (on hosted Ziffr: Team, Business or a trial). Without one, Ziffr says "I cannot answer that here".

To try it without a chat app, open your [Practice Workspace](02-getting-started.md#your-practice-workspace). Go to [Inbox](app:/inbox), choose **Chat**, type in the field and choose **Send**. The numbers there are made up.

[Ask Ziffr in chat](06-connecting.md#ask-ziffr-in-chat) lists everything you can write.

## Related

- [Analyze](19-analyze.md): the canvas, saving a result and Heads-ups
- [Reading a Takeaway](../guides/reading-a-takeaway.md): what each part of an answer means, and how much history it takes
- [Writing an Analysis Recipe](../guides/analysis-recipes.md): your own analyses
