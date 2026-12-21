<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/analyze/**, apps/web/src/app/settings/library/** -->
<!-- covers: packages/core/src/analysis-*.ts, packages/core/src/methods/**; terms: Metric, Widget -->
# Analyze

**Analyze** in the sidebar opens the **Analysis Canvas**: a place to put a few Metrics side by side and ask simple questions of them. Where is this heading? Do these two move together? What moves Cost? You choose a **method** by what you want to know, and its result can go onto a dashboard.

Three steps are all it takes: add a Metric, pick a question, read the answer. An empty canvas says so. Building an analysis works like building a dashboard: what you can add opens at the side.

Everyone in the Workspace can use Analyze, with the Metrics they can see. The page needs no setup and changes nothing for anyone else.

## The screen

On a phone a note at the top says Analyze is easier on a larger screen; see [Screens made for a larger screen](07-getting-started.md#screens-made-for-a-larger-screen).

From the top, the screen has these parts:

- **Heads-ups**, a block under the title with how many there are for you and **Look**, which opens the list in a Slide-over (see [Heads-ups](#heads-ups)). With none there is no block.
- **The Analysis canvas**, across the full width, with the Metrics on it and which of them is the one to explain.
- **Add a Metric**, on the canvas. It opens the **Pool** at the right side, with the Metrics you can see (see [Putting Metrics on the canvas](#putting-metrics-on-the-canvas)).
- **Pick a question**, the button at the top right of the canvas once a Metric is on it: the one way to run an analysis here. It opens a list of questions at the right side, grouped by what you want to know (see [Pick a question](#pick-a-question)).
- **The results**, directly under the canvas: the answer to the question you asked, newest first.

## The empty canvas

When nothing is on the canvas, it says that you can ask about your numbers in everyday words, with no statistics, and tells you what to do:

1. Add a Metric.
2. Pick a question.
3. Read the answer.

Under the steps is one button, **Add a Metric**. **See an example**, the small link below it, puts a few of your Metrics on the canvas and opens one question about them, so you can see how the page works; choose **Work it out** for its answer. The link is there only when your Metrics have enough values for such a question.

## Putting Metrics on the canvas

**Add a Metric**, on the empty canvas or at its top right, opens the **Pool** at the right side: the Metrics you can see, with **Filter** to narrow them by name. It holds only Metrics, no saved Widgets or Widget Templates. On a wide screen it stands beside the canvas, which stays usable: drag a Metric onto the canvas, or press **+**. On a narrower screen it covers the page: tap a Metric to add it. Either way the list stays open, so you can add several; a Metric that is on the canvas is marked **Added**. Once a Metric is on the canvas, **Pick a question** at the foot of the list switches the same panel to the questions. **Esc** or the close button closes it.

**Archived Metrics** are not in the Pool, and the Drivers suggestion leaves them out. To see what a Metric is before you add it, press the **ⓘ** on its row: under the row you see what the Metric is: its name, its description, how often it is counted and in which unit, its owner, and where its values come from (who is asked for them, which system sends them, or which Metrics it is calculated from and how). Then its latest value with the period and a small line of its recent values. You are only told what you may see: a calculation that reads a Metric not shared with you says only that it is calculated from other Metrics, and a Guest is told no one else's name. Press **ⓘ** again to close it. You can also open a Metric's own page and choose **Analyze** there: Ziffr opens this screen with that Metric already on the canvas and in the sentence, as the one to explain.

Each Metric on the canvas shows its name and how often it is counted, such as "monthly". The **×** next to it takes it off. **Clear** empties the canvas and its results. The number next to **Analysis canvas** says how many Metrics are on it.

The Metrics on your canvas stay there until you take them off, also when you leave and come back. The canvas is yours alone; colleagues have their own. In the demo nothing is saved: the canvas works the same way, but starts over when you leave the page.

**Offered Metrics** from another Workspace of your Organisation can be on the canvas too, where Offers are on. They are read live and kept nowhere, shown with the Workspace they come from in brackets, and only the latest 120 values are looked at: a result that left older history out says so under the Takeaway. **What if A changes?** is greyed for them, because it keeps assumptions an offer does not carry; every other question works. Guests, Links and keys get no offered number. A result saved with offered Metrics keeps only its question and its Metrics, and is worked out again each time it is read. If some of them stop being offered, it is worked out with the others and says "3 of 4 inputs used. The others are no longer available.", never naming the one that is gone; when too few are left for the question, it says "Not available". A result made from offered numbers cannot be kept as a Finding, because a Finding keeps words and numbers of its own. Nobody sees an offered input through a Guest's, a Link's or a key's eyes: the whole result reads "Not available", never the result with an input left out.

The list of questions opens only when you ask for it, choose **See an example**, or come from a Metric's page; once there are Metrics on the canvas it starts with the questions that fit them.

### The Metric to explain

Some questions are about one Metric: **What moves B?**, **What does B need to reach a value?**, **What if A changes?** and **Did it work?**. Ziffr calls it **the one to explain**. When there are two or more Metrics on the canvas, each chip says its role in words: the one to explain carries a filled mark, **The one to explain**, and the others read **Compared with** and have a button, **Make this the one to explain**. The mark is its own choice: the order in which you dropped the Metrics does not decide it. With one Metric on the canvas, it is the one to explain.

Choose another Metric's button and nothing is taken off the canvas; the list starts its questions on the new one. If you take the marked Metric off, the mark moves to the next Metric on the canvas (to the one before it when it was the last). The choice is kept with the canvas. The questions under **Pick a question** start on it: they are worded with its name ("What moves Cost?"), "Which Metric do you want to explain?" shows the marked one, and you can still change it there. The mark is called the one to explain, never the Target, which is the range a Metric aims for.

## Pick a question

Not sure which question you have? [Ask your numbers a question](23-ask-your-numbers-a-question.md) goes through them one by one, with everyday examples and the answers Ziffr gives.

**Pick a question**, at the top right of the canvas, is the one way to run an analysis: it is for when you know what you want to know and not which Method gives it. It opens a list at the right side of the screen. On a wide screen the list stands beside the canvas and stays open when you ask a question: the answer appears under the canvas, and you can ask the next one or drag in another Metric. On a narrower screen it covers the page and closes when you ask a question, so that the answer is in view. **Esc** or the close button closes it, and the address `?panel=methods` opens it from a link.

The panel lists the questions grouped by what you want to know: **Where is it heading?**, **What moves with what?**, **What would it take?**, **What would happen if?**, **What changed?**, **What is usual?** and **Where is it concentrated?**. To start with there are only the headings and the questions under them, in the Metrics' own words ("What moves Cost?").

Four questions are free in every plan: **Where is it heading?**, **Will we reach the Target?**, **What is usual for it?** and **Does A move with B?**. The other twelve come with Team and Business, and with the trial. In a plan without them, a question is marked as part of the Business plan instead of running, with a way to the plan. The Plan page says the same in its **Analyses** row. Takeaways and Heads-ups are always free, whatever the plan.

**Choose a question** and it opens in place: the technical name in small type and, in everyday words, **What it tells you**, **For example**, **Don't use it when**, **It can't tell you** and **It can be wrong** (the same words as the Methods guide), then what it needs of the canvas and the fields that set it up. One question is open at a time; choose it again to close it. The list fits the canvas, and what fits comes first: groups with a question that fits are above the others, and inside a group the ones that fit are above the greyed ones. The questions use the Metrics' own names: with Cost on the canvas as the one to explain you see "What moves Cost?" instead of "What moves B?", "What does Revenue need to reach 1.2m?" once you type the value, and "What if we change Support tickets by 10 %?" once you give the change. Where nothing is chosen yet the general words stay. A Method that cannot work on what is on the canvas now stays in the list, greyed, with the reason in one line beside it: "Revenue has no Target Range, so there is nothing to reach.", "Needs 3 Metrics on the canvas; there are 2." With nothing on the canvas every entry says "Drop a Metric on the canvas first." The list names only Metrics you can see. Four questions are free in every plan (**Where is it heading?**, **Will we reach the Target?**, **What is usual for it?** and **Does A move with B?**); the other twelve stay in the list for every plan, greyed, with the line "Included in Business", and when you open one there is no **Work it out**: an Owner or Admin sees **See the Business plan**, anyone else is told to ask an Owner.

Where the only thing missing is history, the line says how close you are, counted in the Metric's own period: "1 of 4 days. Ready on 30 Nov 2026 if you add one each day." For a week, a month or longer it says by which day: "Ready by …". A day is named only where it is certain: for a question about one Metric whose values someone adds, with no period missing between its values or since its latest one. Otherwise, and for **Did it work?** (which counts the periods before and after your day separately), the line says how many more are needed: "Revenue has 5 of 8 months. 3 more needed."

**Add earlier values** under such a line opens [Fill past periods](10-metrics.md) for that Metric, with the ways that take pasted or uploaded values. The paste page has **Back to Analyze** at the top. The button is shown only if you may paste values for the Metric: you submit it, and it takes values by the web form.

**Where does each stand?** has its own fields because it takes many Metrics of one kind. With three or more Metrics of one kind on the canvas (the same unit, and the same side is better) it is first in the list, under **What fits your canvas**, with those already ticked; otherwise it is at the end. A Metric calculated from others of them, such as a Total beside its parts, is not ticked for you and says so; you may still tick it. A total that is a plain figure of its own cannot be told apart, so untick it yourself. Tick three or more of the canvas Metrics that measure the same thing (every company's net revenue retention, every shop's margin); they must be in the same unit and agree on which side is better. You can name a day inside the period you want; left empty it is the newest period in which at least three of them have a final value, and a value still waiting for Approval does not count. The answer appears in place: the peers by place, the middle, and from five peers the middle half, with the words below. Up to 3 Metrics are free; for more your Ziffr needs Feature Access, and without it **Work it out** is greyed with the reason said beside it. A Metric you may not see is never offered, and asking for one gets the same words as one that does not exist. Metrics other Workspaces of your Organisation offer to yours count as peers when they are on your canvas: they show as "Name (Workspace)", the result says it includes numbers offered by other Workspaces, and only their final values count. If an Offer has ended, that peer drops out at once and the words under the result say how many were used ("3 of 4 inputs used"), without naming it; below three peers the answer is "No longer available". Offered peers are for you alone: a Guest, an Access Key or a link gets "Not available". Under the answer a line per peer shows its place in each of the last four periods, from final values only ("Q2 2026: 2nd of 5", or "no value" where it has none); each earlier period is read with the same Offers as today. **Save as widget** keeps the choice of peers, never the result, on a dashboard: it is worked out again for whoever has the dashboard open, so a View Link, a deck, a slide or a Snapshot shows "Not available" in its place, and a standing that includes offered numbers is never kept as a Finding.

**See an example**, under any greyed question, answers it on Sample Data counted in your Metric's period (months where only the number of Metrics is short): made-up numbers, marked as such, shown only in that row. They are never put beside your numbers or under the canvas, and nothing is saved.

The fields of an open question ask for what it needs, in words, with the canvas filling in what it can: which Metric you want to explain, which might move it, the day it started, the value you want it to reach. Each question says what it takes (a day that exists, a number, a whole number from 1 to 10). **What if A changes?** asks for the Metric to change, the Metrics that might follow it, and the change as an amount or as a percent (one of the two). **Work it out** gives a Takeaway, under the canvas, in the same words, ranges, strength words and footers as a Recipe's: picking a Method yourself turns none of that off, and a Method that does not apply (too little history, a flat Metric) says so in the same words as a Recipe does.

**How do these Metrics move together?**, under **What moves with what?**, takes three to twelve Metrics from the canvas (all of them are chosen at the start) and compares every pair as **Does A move with B?** does. Its Takeaway has the sentence of the pair that moved together most closely, with that pair's strength word, what it was compared on and the footer; **Show the numbers** lists every pair with its link number r, its strength word and what it was compared on, and says why a pair could not be compared. Any plain line about the data of a pair is given, naming its Metrics. Its chart is a grid of every pair, each cell with the link number and its strength word, and it cannot be saved as a widget from here.

### What each question sees, and where it does not help

You need no statistics for any of these. Under each question: what it looks at, and what it cannot do for you. The open question in the list says more, with an example.

**Where is it heading?**

- **Where is it heading?** Shows where the Metric is going if things go on as before, with the range it will likely be in. It is not a promise. It knows nothing of your plans.
- **Will we reach the Target?** Says whether the Metric is likely to reach its Target Range, and how often such a range was right before. It cannot say whether you will. It is of little use if you are about to change how you work.

**What moves with what?** None of these can say whether one Metric made another happen.

- **Does A move with B?** Sees whether two Metrics went up and down together, and how clearly. Two of them can look linked by accident.
- **How do these Metrics move together?** Compares every pair. With many pairs, some look linked by accident, so treat a surprise as a place to look.
- **Do A and B rise and fall in step, whatever their size?** Looks only at which values are higher, so a few very large ones cannot pull the result. It does not say how big a change is.
- **Do A and B still move together when C is held the same?** Takes out of the link what goes with the Metrics you name. It can only do that with what you record in Ziffr.
- **Does A come before B? By how long?** Looks for a delay between the two. It tries several delays, so one can look right by accident. It needs at least 12 periods.
- **What moves B?** Says which other Metrics matter most for B. It is a list of places to look. Something you do not record can be behind the link.

**What would it take?**

- **What does B need to reach a value?** Says what each Metric that moved with B would need to be for B to reach the value. Getting them there may not bring B with it. Far beyond anything recorded, it is a guess.

**What would happen if?**

- **What if A changes?** Says what usually went with such a change. It does not say what will happen if you really make it. Each further step is less sure.

**What changed?**

- **Did it work?** Compares the numbers after your day with where the earlier numbers were heading. It cannot say whether your change made the difference. It can miss a small one.
- **Did something change, and when?** Looks for one day. It does not say what made the change, and it can miss a small or recent one.
- **Why did it change from last period?** Shows what each row of the Breakdown added or took away. It does not say why a row went up or down.

**What is usual?**

- **What is usual for it? Is this value unusual?** Gives the range the Metric has usually been in. It does not say why a value is high or low. After a long rise or fall, old values say little about today.

**Where is it concentrated?** Both look at the latest Breakdown only, and do not say whether depending on a few rows is good or bad.

- **How much do the biggest rows make up?** Adds up the share of the largest rows.
- **Which few rows make up most of it?** Finds the fewest rows that make up about 80 % of the whole.

**Where does each stand?** Shows which of your units is ahead on the same number. It does not say why. A small unit and a large one count the same.

### The results

The answer is not in the panel but directly under the canvas, so you read the Metrics and what Ziffr says about them together. Its title is the question with the names of the Metrics it is about ("About Cost, Visits and Price"). Right under it stands the answer: whether Ziffr found something and how sure it is, then one or two plain sentences, and any caution about them. When the question cannot be answered (too few values, a Metric that does not move), Ziffr says so in plain words in the same place. The chart follows, and below it what the answer was compared on, _How sure are we?_ and **Show the numbers**. The page keeps the last three answers, newest first; each can be folded away with its title. Take a Metric off the canvas and its answers stay until you leave the page or press **Clear**, which empties the canvas and its answers. Nothing is kept for later until you save it as a widget.

**The chart under the answer.** Every answer that has numbers to draw shows them as a chart under its sentence, so after reading it you can see how the finding looks over time. The chart draws the very numbers the words are written from (nothing else is worked out for it), so the picture and the sentence cannot disagree; a Method with nothing honest to draw shows no chart and says nothing about it. Where two Metrics are in different units, each line has its own axis, named in the legend, and the lines differ in marker and dashes as well as colour. A period with no value is a gap in a line, never a 0. A long daily history is thinned for drawing only (a very long run is cut to 200 places that keep each line's lowest and highest value, every gap and the ends); the 120 periods most Methods read, and so 156 weekly ones, are all drawn. The Takeaway is the chart's text alternative, and a chart can be reached with the keyboard. What each shows:

- **Where is it heading? / Will we reach the Target?** The values so far, the dashed forecast with the range the sentence gives (the same chart as on the Metric page) and, for the Target, its Target Range.
- **Does A move with B? / Do A and B rise and fall in step?** The two Metrics over time, each on its own axis (the changes from the period before where the answer compared by change), and a dot for each period they have in common.
- **Do A and B still move together when C is held the same?** The two Metrics over the periods all of them have. There is no scatter, since the link with C held the same is not the one a scatter shows.
- **Does A come before B?** A bar for how close the two moved at each delay, the best delay solid and named "best delay".
- **What moves B?** B as it was and as the fit expects it (dashed) over the periods the fit used, and each Metric's share of what moved B as a bar with its strength word, in the order the sentence names them.
- **What does B need?** The same fit; where it was made on the values themselves, the value you want to reach as a level.
- **What if A changes?** One row for the change you asked for and one for each Metric it reaches, each in its own unit and on its own scale (the Metrics are not compared by length), with the range it is likely between.
- **Did it work?** The values with the day marked and two levels over the periods since: where the earlier trend pointed and where the Metric was, both on average.
- **Did something change, and when?** The values with the date marked and the two straight lines the Method fitted, one before the date and one from it on; where nothing stands out, the values alone.
- **Why did it change from last period?** A bar for what each row added or took away, going up to the right and down to the left (hatched), what the rows leave unexplained where they do not come to the Metric's change, and the total change.
- **What is usual?** The values with the usual range as a band, the middle value (the median) and, where you gave one, your value. With your value, the answer also says whether it stands out and how sure that is; a range drawn from fewer than 12 values reads "Too early to tell" for a value inside it.
- **How much do the biggest rows make up? / Which few rows make up most of it?** A bar for every row's share, largest first, the rows the sentence names solid and the others hatched, with the running total as a line.
- **How do these Metrics move together?** A grid with a cell for every pair: the link number and its strength word.

Under a result, **Save as widget** keeps any result in your widgets, whether it uses your own Metrics, Metrics offered by another Workspace or both. The forecast and the correlation of your own Metrics keep their own widgets; every other result is kept as a pinned analysis, which stores only the question and the Metrics and works the answer out again each time it is shown. A pinned analysis over any offered Metric is always titled with the general question, such as "What moves B?", whatever you type: a title never carries an offered Metric's name. One over your own Metrics only keeps the title you give it. If an Offer ends, a pinned analysis leaves that Metric out and says "n of m inputs used", or says "Not available" when it cannot be answered without it. Guests, View Links and keys get nothing of a pinned analysis over offered Metrics (a Guest's frame reads "Not available"), and a Snapshot of it can be opened by members only. **Download as Analysis Recipe** gives the Method as a file with its Slots left open, for the ones an Analysis Recipe can say (rank correlation, partial correlation, lagged correlation, the usual range and What moves B?). An Owner or Admin adds the file to the Workspace from the [Playground](#playground), and exports it in a Starter Kit under Settings.

### Did it work?

Pick **Did it work?** or **Did something change, and when?** from **What changed?** under **Pick a question**. 
The answer is a range, not a verdict: "After 1 Mar 2026, Signups ran about 12.0 % above where its trend pointed (likely between +8.1 % and +16.2 %). That is further from the trend than its earlier ups and downs account for: a Metric with no change would be told this in about 1 case in 20." The trend is a straight line through the periods before the day you named, so Ziffr needs at least six of them; the latest 120 are used, and the first 120 periods since the day. A period that began before the day and runs past it is left out, and the result says so. "Likely between" is the range the answer holds about four times in five. Where a Metric repeats a pattern through the year (a peak every December, say), its periods since the day are set against the same periods a year before instead, so the pattern is not mistaken for a change: the answer then says "where its change from a year before pointed" and gives the gap in the Metric's unit, not as a percentage (a daily Metric is set against the same day a week before). This needs the same months a year earlier and at least three periods to go by; with less history (a year and three periods), a Metric with a season gets a caution that there is too little history to tell a yearly pattern from a change, and no claim.

- Both ends of the range on the same side of zero: the Metric did run away from its trend, by about that much. Ziffr does not say why: other things may have changed on the same day.
- The sentence says "These numbers can't tell a change from its usual ups and downs, so no change is claimed". The range printed is the one the answer likely lies in (four times in five), but a change is only claimed when the gap is larger than the 95 % range allows, so a Metric with no change, whose ups and downs do not carry over from one period to the next, is told it changed about 1 time in 20. A real step that is small against the ups and downs may be missed: the range still shows how large it may be. A short history never makes a claim, with or without a yearly pattern: there must be at least 8 periods before the day that can be set against the same period a year before (for a daily Metric, the same day a week before). With no gaps that is 15 days on a daily Metric, 60 weeks on a weekly one, 20 months on a monthly one, 12 quarters on a quarterly one and 10 half-years on a half-yearly one. A yearly Metric has no such limit.
- With a metric set beside it, the result also says how that one ran against its own trend. If it also ran further from its own trend than its earlier ups and downs account for, which a Metric with no change does in about 1 case in 20 (and two unlinked Metrics together in about 1 case in 400), a line under the sentence says that something else may have moved both.

Ziffr also tries its trend line on your own earlier values, and widens the range where the line missed by more than the range allows. With too little history to try it, the answer gives the gap with no "likely between" range and says how much more it needs. With under 36 periods before your day, a Metric whose values seem to run on from one to the next is never called more than **Not very sure**, and a line says why.

The result carries its basis, what it assumes, and the footer "This compares what happened with where the earlier trend pointed; it does not show what made the difference." **Show the numbers** has the trend, where it pointed, what the values were and the typical miss of the line. Where Ziffr cannot answer it says why in words: a day that is not a day, fewer than six periods before it, nothing on or after it, a Metric that has hardly changed, or too many periods without a value.

**Leave the day empty** and Ziffr looks for the day a Metric changed instead, with no day to start from: "Around March 2026, Signups changed: before, it went up 5 € a month; since, down 3 € a month; and at that point its level was just where the earlier trend would have put it." It is the day that fits best; nearby days may fit almost as well. It says so only when the change stands out from what ordinary ups and downs would give among all the days it tried (at least eight periods are needed); otherwise it says nothing stands out. See [Reading a Takeaway](../guides/reading-a-takeaway.md).

## Heads-ups

Under the title of Analyze, a block headed **Heads-ups** says how many there are for you. With none there is no block; with Heads-ups turned off for yourself it says so and where to turn them on; if they cannot be read just now it says that and nothing more. **Look** opens the list in a Slide-over, so it never pushes the canvas down, and `?panel=headsups` opens it from a link. The list shows what Ziffr noticed in the Metrics you can see, without being asked. There are five kinds:

- **Two Metrics have started moving together** ("A and B have started moving together: when A rises, B follows one month later (strong, over 18 months)"), or **used to and have stopped** ("A and B used to move together. Over the last 6 months, they have not.").
- **A Metric turned around** ("Signups turned around in January 2026: up 3 a month before, down 9 a month since").
- **A Target looks out of reach** ("Revenue is unlikely to reach 1,500 € or more in January 2027 (under 1 in 20)"), for a Metric with a Target Range.
- **A value is unusual for the time of year** ("Visits's 116 in October 2026 is high for this time of year: it is usually between 77 and 83"). This needs several years of the same Metric, so it is rare.

Each one reads as a short sentence, says what it is based on, and ends with the line of its kind: "This shows what has gone together, not what caused what." for two Metrics, "This shows when the numbers changed, not what made them change." for a turn, "This carries the past forward; it is not a promise." for a Target, and "This compares the value with the earlier ones at this time of year; it does not show what made it differ." for a season. **Show the numbers** opens the numbers behind it. The strongest come first. See [Reading a Takeaway](../guides/reading-a-takeaway.md#heads-ups).

Ziffr looks again every few hours and says nothing when nothing stands out: then there is no block. That is a result, not a fault: a Heads-up is only shown when it stands out from what ordinary ups and downs give among everything Ziffr looked at, so in a Workspace with many Metrics only a clear link is reported. A Heads-up about two Metrics is shown only if you can see both; one about a Metric, only if you can see it. It never asks anyone to approve anything and never changes a value.

Under each Heads-up in the panel:

- **Look** puts its Metrics first on the canvas (what was there stays), chooses the question that fits and shows the answer under the canvas, with the Heads-up's own sentence above it. The question looks at all the values you have, so its answer can read differently from what was new. **Look** on [Home](07-getting-started.md#home) does the same. On a phone, **Look** on a Heads-up about one Metric opens that Metric's page instead. In the demo nothing is saved.
- **Not useful** hides that Heads-up for you, for good. Nobody else's list changes.
- **Mute** and the name of a Metric hide every Heads-up about that Metric, in the list and by message. You can undo it under **Emails**, where the muted Metrics are listed.

You can turn Heads-ups off for yourself, or have the strongest ones sent to you by message, under **Heads-ups** on [Emails](17-your-settings.md#heads-ups). By message you get at most 3 a week, each one once, by your Delivery Preference for replies and updates, and not during your Quiet hours. The rest wait here. In the demo the list is read-only.

## How Ziffr judges your numbers

Ziffr is careful. It would rather say "can't tell" than raise a false alarm, and it uses the same setting for everybody, so two people looking at the same numbers read the same answer. You cannot turn this up or down.

That care has a price. With a short history, Ziffr can miss a small or recent change. For example, with 24 months of numbers, the change point needs a jump of about 7 times the size of the usual ups and downs to find it 4 times in 5, and 5 times from 36 months. And on a Metric where nothing really changed, Ziffr still says something changed about 1 time in 20, or more often if each value follows the one before. Ask the same question about 20 Metrics that have nothing to do with each other, and about one of them will show something by accident. Both numbers are Ziffr's own measurements on made-up series, and Ziffr keeps them up to date as its checks improve.

So "Nothing stands out" does not mean "nothing happened". It means "nothing that Ziffr can see with this much history". Every result that claims something tells you two things above its sentence, in the same words on the canvas, in a Widget, in a View Link and, for a Heads-up, in the message:

- **What it found.** One of three phrases: "Yes, something changed" (for a link between Metrics, "Yes, they move together"; for a spread, "Yes, one stands out"), **Nothing stands out**, or **Too early to tell**. The last two are told apart by one rule: can the check, with your history, see a clear step most of the time? If yes and none is there, it says **Nothing stands out**. If your history is too short for that, it says **Too early to tell**, and that is not an answer about your Metric but a limit of the history.
- **How sure it is.** **Quite sure** (three dots), **Fairly sure** (two) or **Not very sure** (one). The words and the dots are the same everywhere, in one colour that is not red or green, since being sure is not good or bad news. It says how far to believe the thing is there, never why it happened. A result with a plain line of caution under it is never **Quite sure**, and **Too early to tell** is always **Not very sure**. It is not the strength word: "strong", "moderate" and "weak" say how close a link is, and a weak link over many months can still be **Quite sure**, while a strong one over 8 months is **Not very sure**.

Under the sentence of a change point, a "Did it work?" or a link between Metrics that is not **Quite sure**, and of any "Nothing stands out" or "Too early to tell", Ziffr says what the check can see with your history, for example "With your 36 months, Ziffr sees a step of about 40 tickets or more most of the time". Where more periods would help it says so, with a number only where it can work one out ("Check again after 6 more months"), and where even two more years would not be enough, it says that too. The message of a Heads-up carries the same lines.

A **forecast** and a **what-if** make no yes or no claim, so they show how sure and no phrase. A forecast reads how sure it is from its own track record: how often its "likely between" range would have held over the months already known. A what-if is as sure as its weakest row (a value worked out from a formula is exact; one read from what has gone together follows that link). Where a Metric has too few months for the yearly pattern to be checked, the forecast says how many it needs and when to look again, for example "check again after 6 more months".

_How sure are we?_, a button under every such result, opens a short explanation: what Ziffr looked for, whether more numbers could change the answer, and that Ziffr is careful on purpose. On a phone it opens from the bottom of the screen. A short history works like a coin: flip it 5 times and get 4 heads, and you would not yet call it a trick coin, since a fair coin does that about 1 time in 5; flip it 100 times and get 80 heads, and you would. Fourteen months of a Metric are like 14 flips: enough for a big change to show, not for a small one.

Ziffr never says that something "proves" or "caused" something else. Even under the clearest result, the footer of its kind still says that it shows what has gone together, or when the numbers changed, not what made it happen. For how to read the pieces of a result, see [Reading a Takeaway](../guides/reading-a-takeaway.md); for how each check works and how it was measured, the [Methods guide](../guides/methods.md#how-ziffr-judges-your-numbers).

## Reading the results

The Analyses Forecast, Correlation, Drivers and Correlation matrix are also Widgets, which you add to a dashboard from the **Analyses** group of [Add widget](12-dashboards.md#adding-a-widget); the results of **Pick a question** say the same things in a Takeaway. A Widget has a title saying what it compares, such as "Forecast: Revenue", "Return rate vs. Support tickets", "Drivers of Cost" or "Correlation matrix (5 metrics)".

### Forecast

A line of the Metric's last 18 periods, continued a few periods ahead: two quarters for a quarterly Metric, one year for a yearly one, three months for a monthly Metric, six weeks for a weekly one, fourteen days for a daily one. A shaded band around the continued line shows how far the actual values will likely be from it; it widens the further ahead it looks. Above the line, one sentence sums it up, such as "Expected €1.2M by June 2027 (likely €1.0M–€1.4M)".

The forecast follows the recent trend of the values. With enough values (two years for a monthly Metric, two weeks for a daily one) it can also use a pattern that comes back every year, or every week for a daily one, when that fitted the past better. It knows nothing of plans or events, so read it as "where this is heading if nothing changes". It needs at least four values, so a yearly Metric has one after four years. The trend and the values ahead are worked out exactly from the Metric's values, the same as on its page. Where the range goes below 0 (or above 100 % for a percentage) and the Metric never has, a line says so, for example "The range goes below 0. Profit has never been below 0."

Placed on a dashboard, a forecast can be shown by quarter, half-year or year with **Show by** (see the Dashboards chapter): it then continues the quarters two ahead (a year one ahead), starting from the last complete one, so a quarter still running does not pull it down.

### Correlation

A dot for each period, placed by the two Metrics' values (or by their changes, where they were compared by change), with both axes named and a line saying what a dot is, and a **Takeaway** behind the Widget's **⋯** menu (**Takeaway…**): one sentence in the Metrics' own words, such as "Visits and Revenue tend to move together over 18 months (strong)."

- The word in brackets says how clear the link is: **strong**, **moderate**, **weak**, or **can't tell from these numbers**. The last one means the recorded numbers are too few or too mixed to show a link, so do not lean on it; it is an answer too. Read more in [Reading a Takeaway](../guides/reading-a-takeaway.md).
- Above the sentence, a plain line appears when something about the data makes the reading rough: a few periods far from the rest that pull the result ("without them it reads moderate"), values that are very uneven or repeat a lot, periods with no value that were left out, or a link that was stronger earlier than it has been since. A result with such a line is never called strong.
- Under it, a footer: "This shows what has gone together, not what caused what." for a link between Metrics, and "This carries the past forward; it is not a promise." for a Forecast.
- **Show the numbers** opens the details for those who want them: the Method, the link number r (from −1 to 1), how many pairs of periods and which, and what the Metrics were compared on. The choice of comparing the values as they are, not their change, is there too.

Only periods where both Metrics have a value count, and at least six are needed. Where Ziffr cannot give a result it says why, in words and with no number: "Not enough months in common (4 of 6).", or that a Metric has hardly changed, so there is nothing to compare. It never turns a refusal into a number because you ask again.

### Metrics counted at different periods

Two Metrics counted at different periods, such as weekly support tickets and monthly churn, are compared on the longer of the two, their **Common Period**. The shorter one is combined by its **Aggregation** (see [Metrics](10-metrics.md)): weekly tickets are added up to monthly tickets, an average is averaged, a last value is taken from the period's last week. A daily Metric against a weekly one is compared by week, and so on.

- Only complete periods count. The month still running is left out, as it would compare part of a month with whole ones.
- The result says so under the sentence: "Compared by month (18 months)". Nothing is added when both are counted at the same period.
- A Metric whose Aggregation is **none** cannot be combined, so it is compared only with Metrics of its own period. Where that leaves a pair out, the result says why, such as "Aggregation none: Visitors is compared only with weekly Metrics."
- A yearly Metric rarely has the six years a correlation needs; the result then says how many it has.

### Drivers

Drivers answers: which of your other numbers moved most like this one? It is a list of places to look. It cannot tell you what made the number move, and with many Metrics some look linked by accident.

It is a list of the other Metrics, the one that moves most closely with the one to explain first. Each has a bar for how strong the link is and its link number, r (from −1 to 1; the further from 0, the closer the two move together). A bar in the data colour means they move the same way; a bar in the warning colour means they move opposite ways. Below the list, a Takeaway names up to three that moved with the one to explain the most ("Over 18 months, Shipping cost and Returns moved with Cost the most.") and a dot chart shows the two. Each Metric in the list has its own Takeaway behind **Show the numbers**, with its strength word and any plain line about its data. A Metric whose data cannot be compared (it has hardly changed, or has too many periods without a value) is listed under the bars with the reason, and shows no number. The footer says once that this shows what has gone together, not what caused what.

Metrics of every period are compared, each on the longer of its own period and the one to explain's (see above). One combined to another period says so after its name, such as "· by month", and pointing at it shows "Compared by month (18 months)". Below the list, Ziffr names the Metrics it left out and why: an Aggregation of none, or too few periods in common. A derived Metric made from the one to explain, or one it is made from, is left out without a note, since it would move with it by its formula. If nothing is left to compare, the result says so.

**Growth removed.** Two Metrics that both grow over time look closely related even when nothing links them. So where both have a trend (a straight line through each explains more than half of how it moves, or leans further than ordinary ups and downs would explain, unless both also rise and fall with the time of year, which is then taken out instead), Drivers, the Correlation matrix and the Metric page compare how each changed from the period before, and say so: "Compared by change, growth removed". Otherwise they compare the values and say "Compared by value". The dot chart then shows each period's change, not its value. **Show the numbers** under the list (and on a Metric's Analysis tab) shows the link number and the periods for each Metric, and lets you compare on the values as they are instead, the way Ziffr used to.

### Correlation matrix

Add it to a dashboard from the **Analyses** group of [Add widget](12-dashboards.md#adding-a-widget). A grid with every Metric on both sides. It shows which numbers go up and down together, two at a time. It cannot say whether one made another happen. With many pairs, some look linked by accident. Each square holds the link number r of that pair. The stronger the link, the deeper its colour; pairs that move opposite ways are shaded in the warning colour. A pair counted at different periods (monthly against weekly) is compared on the longer one. Pointing at a square shows its link number, whether growth was removed ("Compared by change, growth removed" or "Compared by value") and, for such a pair, "Compared by month (18 months)". A pair with no result shows "–", and pointing at it says why, such as "Not enough months in common (4 of 6)." Below the grid, Ziffr names every Metric kept to its own period by an Aggregation of none.

## View Designs

**Workspace → Library** (Settings) is where View Designs, Analysis Recipes and the Playground are kept. They are for people who build things, so they are not on the Analyze screen. The old addresses (`/analyze/designs` and `/analyze/playground`) lead on to the Library. The **View Designs** part of the Library lists the designs. A **View Design** is a View written as a file: which Metrics it takes, what it draws and in which Theme colours. It holds no code. Ziffr checks the file and draws it with its own renderer, and every number in it is one Ziffr computes.

- **The Workspace's View Designs**: the designs Owners and Admins added. Everyone in the Workspace finds them under **The Workspace's View Designs**, in a dashboard's **Add widget** and a deck's Pool, and places them like a built-in View.
- **Built-in View Designs**: every built-in View and Analysis, drawn with Sample Data.
- **Export** downloads the design's file and a Sample Data file that fits it. Neither holds any of your Workspace's values. The file starts with a `$schema` line, so an editor such as VS Code gives you completion and help on every field.
- **How to write a View Design** at the top right of the Library opens the guide in a new tab: every field, with examples.

Owners and Admins see **Add a View Design**: paste the file or upload it. Ziffr checks it as you paste and names every mistake with its line, such as "Line 12: parts[0].marks[1].tone must be one of “data”, “muted”…". **Add to the Workspace** checks it again on the server. A file with web addresses, markup, fields Ziffr does not know, or more than the limits allow is refused. **Remove** takes a design out of the Workspace; Widgets already drawn with it keep it. Adding and removing are in the Audit Log. The demo keeps no View Designs.

## Playground

The **Playground**, opened from the Library (**Open the Playground**, shown to Owners and Admins) or from **Write your own method** at the bottom of the **Pick a question** list (also Owners and Admins only), is where you work on a View Design's file. The file is on the left, the drawing on the right.

- **Start from** loads a built-in View's design; **Upload** loads a file. You can also paste or type.
- The file is in a code editor with colours. While you type, it offers the fields and values the format allows at the cursor (press Ctrl+Space to ask for them) and says what a field means when you rest the pointer on it or its value. The editor does not take the Tab key, so Tab moves on to the next control. If the editor cannot load, the file stays a plain text box. **How to write a View Design** at the top right of the Library opens the guide in a new tab.
- Ziffr checks the file as you type. Every mistake is listed above the file with its line, such as "Line 3: name must be plain text, without markup or web addresses". Click one to select that line; on a phone each one is a full-height tap target. While the file has mistakes, the drawing keeps the last version that passed.
- **Sample Data** draws the design with made-up Metrics. **My Metrics** asks for a Metric for each Slot, from those you can see and use (not Archived Metrics), and draws your values.
- **Download with Sample Data** saves the file and a Sample Data file. For Owners and Admins, **Add to the Workspace** adds the design, checked again on the server, as in the Library.

Nothing you type in the Playground is kept unless it is added to the Workspace.

### Analysis Recipes

The Library lists the built-in recipes by name. Everyone but Guests sees the list; only Owners and Admins are shown the way into the Playground to write one. On a phone the designs and the recipes stand one under the other, each card as wide as the screen.

In the Playground, an Owner or Admin can add a recipe to the Workspace and export it as a Starter Kit under Settings.

Writing, adding and running recipes is part of Founder, Team, Business and the trial; on Free, a recipe already in the Workspace can still be read but does not run until the plan has it again.

An **Analysis Recipe** is an Analysis written as steps of Ziffr's own functions: moving average, difference, growth, share, linear trend and slope, mean, standard deviation, z-score, seasonal index and correlation. A View Design can carry one under `analysis` and draw its results: as a line or bars (`recipe.` and the step's name), as a rule across a plot for one value, or as a number in its words. The recipe works on the Metrics in the design's first Slots, as the Widget shows them (by quarter, when it is shown by quarter), and on nothing else. Every number it gives is computed by Ziffr's verified functions, so it is as trustworthy as any other number in Ziffr.

**Start from** also lists the built-in recipes (moving average, growth, linear trend, seasonality, unusual periods, correlation, share of a total), each inside a design that draws it. Once added to the Workspace, a design with a recipe is placed like any other, and goes onto dashboards, Snapshots, View Links, decks and the PowerPoint export, where it becomes a picture.

A recipe can also be written in the newer format, `ziffr.analysis/2`, which adds rank, partial and lagged correlation, the usual range, percentiles and a fit with its importance as steps. A design draws the series and single values such a recipe gives as before. Two of its tables have a mark of their own: **bridge** draws what changed as steps (a start, each part going up or down, and an end; a part that went down hangs down, is hatched and is written with its minus, so it reads without colour), and **range** draws each driver's effect as a range, "likely between" its low and high end, with its middle value marked. Each says its numbers in words beside the drawing and to a screen reader (a part with no value in one period is marked with a star and named; each range row is drawn on its own scale from 0, because effects are in different units), and a table that cannot be drawn honestly (a low end above its high end, a missing start or end, too many rows) is named as not drawn instead of drawn wrongly. Any other table, and every Takeaway, is not drawn by a mark yet, and a design that names one is refused with that said. A forecast's likely range can also be drawn as a bar from low to high at each period with a **range** mark in a chart. Recipes in the first format work exactly as before. Starter Kits and the [analysis recipes guide](../guides/analysis-recipes.md) describe the format.

## Saving a result

Results are not kept when you leave the screen; save the ones you want. A result of **Pick a question** has **Save as widget** under it (see [The results](#the-results)). A Widget on a dashboard has a **⋯** menu, which right-clicking also opens:

| Option | What it does |
| --- | --- |
| **History** | The first Metric's history: its values, Comparisons, questions and tasks. |
| **Ask a question…** / **Assign a task…** | Ask someone about a value of the first Metric. See [Actions](15-actions.md). |
| **Save as Widget** | Saves the result to **My Widgets**, under a name you choose, so you can place it on any dashboard or slide later. Not for Guests. |
| **Add to dashboard** | Places the result on one of the dashboards you may change, at once. Shown only when there is one. |
| **Open metric** | Opens the Metric's page; with several Metrics, one entry for each. |

A result placed on a dashboard keeps working there: it is drawn again from the latest values each time the dashboard opens. You can also place an Analysis on a dashboard directly, from the **Analyses** group in the dashboard's **Add widget** panel. See [Dashboards and Findings](12-dashboards.md#adding-a-widget).

## The new layout

Where an Installation Admin has chosen **New Analyze layout** on the Installation settings page (see [Analyze](18-installation-settings.md#analyze)), the screen looks different; what it can do does not. One sentence at the bottom of the page replaces the canvas and the **Pick a question** button: **Show me** a question **for** a Metric, then **Work it out**. The question and the Metric open sheets, and the Takeaways collect above the sentence as a timeline, newest first, with older ones folded to a line. A Takeaway is drawn as the widget it can become, with a **Full screen** button on its chart, and a **Remove this Takeaway** button takes it off the screen again, with **Undo** for a few seconds. Saved widgets, plans, the Metrics on your canvas and what everyone may see are the same in both layouts.

In the new layout the Metric part of the sentence opens the **sheet of Metrics**. At the top are the questions of the chosen question about its Metrics ("Which Metric do you want to look at?"), over the Metrics already on the canvas. Below is the **Pool**: the Metrics you can see, with **Filter** to narrow them by name. It holds only Metrics, no saved Widgets or Widget Templates. Press **+** or tap a Metric to put it into the question: it goes on the canvas if it is not there yet and shows in the sentence at once. A question that takes one Metric ("What is usual for Cost?") takes the Metric you pick in place of the one before; a question that takes several ("How do these Metrics move together?") collects them, and the sentence names one or two and then counts ("Cost +3"). The sheet stays open, so you can pick several; a Metric that is in the question is marked **Added**, and the chips at the top of the sheet take it out again (it stays on the canvas). **Take all Metrics off** empties the canvas and its results; **Done** closes the sheet.

