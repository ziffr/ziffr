<!-- part: Present and understand -->
<!-- screens: apps/web/src/app/analyze/**, apps/web/src/app/settings/library/** -->
<!-- covers: packages/core/src/analysis-*.ts, packages/core/src/methods/**; terms: Metric, Widget -->
# Analyze

On [Analyze](app:/analyze) you put a few Metrics side by side and ask a plain question of them: where is this heading, do these two move together, what changed. Use it when a dashboard shows you what happened and you want help judging what it means.

You need no statistics and no setup. Everyone in the Workspace can use Analyze with the Metrics they can see, and nothing you do there changes anything for anyone else.

## Ask a question

Analyze has two layouts. The steps on this page are for the usual one, with a canvas. If yours has a sentence at the bottom that begins **Show me**, follow [The new layout](#the-new-layout).

Example: Northwind wants to know where Revenue is heading.

1. Choose **Analyze** in the sidebar.
2. Choose **Add a Metric**, then press **+** on **Revenue**. Close the list if it covers the page.
3. Choose **Pick a question**.
4. Choose _Where is Revenue heading?_. It opens in place.
5. Choose **Work it out**.

The answer appears under the canvas, under **Result**: a title, how sure Ziffr is, one or two sentences and a chart. With the Northwind example data it reads "Revenue is expected to be 126,604 € in February 2027 (likely between 120,389 € and 132,820 €)." and **Quite sure**. Your figures differ with your data and the date.

The questions themselves, with everyday examples, are in [Ask your numbers a question](22-ask-your-numbers-a-question.md). How to read the answer is in [Reading a Takeaway](../guides/reading-a-takeaway.md).

## Keep an answer on a dashboard

Results are gone when you leave the page, so keep the ones you want.

1. Under the result, choose **Save as widget**.
2. In **Save to your widgets as:**, type a name, or keep the one offered, and confirm.
3. Ziffr says **Saved to My Widgets**.
4. Open a dashboard, choose **Add widget** (on a dashboard that already has Widgets, choose **Edit** first) and place it from **My widgets**. See [Dashboards](17-dashboards.md#adding-a-widget).

A saved result stores the question and the Metrics, not the answer. It is worked out again from the latest values each time it is shown. Guests cannot save.

## Act on Heads-ups

A **Heads-up** is something Ziffr noticed in your Metrics without being asked.

1. Under the title of Analyze, find **Heads-ups** with the number waiting for you.
2. Choose **Look**. The list opens at the side.
3. Under one Heads-up, choose **Look**, **Not useful** or **Mute** and the name of a Metric.

For example, Northwind shows "Revenue and Orders have started moving together (strong, over 41 months)." See [Heads-ups](#heads-ups) for what each button does.

## Add a View Design to the Workspace

Owners and Admins can add their own way of drawing numbers. A **View Design** is a View written as a file.

1. Open [Library](app:/settings/library) (**Workspace**, **Settings**, **Library**).
2. Under **Built-in View Designs**, choose **Export** on the design closest to what you want, such as **Number + sparkline**. Two files download: the design (`number-sparkline.view.json`) and Sample Data for it.
3. Change the design file, for example its `name`.
4. Back in the Library, under **Add a View Design**, choose **Upload a file** (or paste the file).
5. Ziffr says that the design "passes the checks", or lists each mistake with its line.
6. Choose **Add to the Workspace**. Ziffr says **Added to the Workspace**.

The design now stands under **The Workspace's View Designs** and can be chosen in a dashboard's **Add widget** and a deck's Pool like a built-in View. Choose **Remove** and confirm to take it out again. Widgets already drawn with it keep it.

## The screen

From the top:

- **Heads-ups**, with the number for you and **Look**. With none there is no block.
- **Analysis canvas**, across the page, with your Metrics and their number. Each Metric's chip also says how often it is counted, such as "monthly".
- **Add a Metric** and, once a Metric is on the canvas, **Pick a question**, the one way to run an analysis.
- **Result**, the answers, newest first.

On a phone a note says Analyze is easier on a larger screen; see [Screens made for a larger screen](02-getting-started.md#screens-made-for-a-larger-screen).

## The empty canvas

An empty canvas says "Ask about your numbers in everyday words. You need no statistics." and shows three steps: **Add a Metric**, **Pick a question**, **Read the answer**. When your Metrics have enough values, a small link **See an example** puts some of them on the canvas with one question open; choose **Work it out** for the answer.

## Putting Metrics on the canvas

**Add a Metric** opens the **Pool** at the side: the Metrics you can see, with **Filter** to narrow them by name. It holds only Metrics, no saved Widgets or Widget Templates. On a wide screen it stands beside the canvas, which you can keep using. Press **+**, drag a Metric onto the canvas (wide screens) or tap it (narrow screens). The list stays open so you can add several (**Pick a question** at its foot switches to the questions); a Metric on the canvas reads **Added**. **Esc** or the close button closes it.

- Press **ⓘ** (**Preview**) on a Metric to see what it is first: description, period and unit, owner, where its values come from and the latest value with a small line of recent values. You are only told what you may see: a calculation that reads a Metric not shared with you only says it is calculated from other Metrics, and a Guest is told no names.
- On a Metric's own page, **Analyze** opens this screen with that Metric already on the canvas, as the one to explain.
- **×** next to a Metric takes it off. **Clear** empties the canvas and its results.
- Your canvas is yours alone and stays as it is when you come back. In the demo nothing is saved.
- Archived Metrics are not in the Pool.

### The Metric to explain

Some questions are about one Metric: what moves it, what it needs, what if it changes, did it work. With two or more Metrics on the canvas, one is marked **The one to explain** and the others read **Compared with**. Choose **Make this the one to explain** to move the mark. The order you added them in does not matter. The mark is never about a Target. If you remove the marked Metric, the mark moves to the next one.

### Offered Metrics

Where Offers are on, Metrics offered by another Workspace of your Organisation can be on the canvas too, shown with their Workspace in brackets. Add one from **From another team** at the top, for example with **Add Revenue**; **Remove** takes it off again.

- Only their latest 120 values are used, and the result says when older history was left out.
- **What if A changes?** is greyed for them. Other questions work.
- Guests, View Links and keys get no offered number, and see "Not available".
- If a Metric stops being offered, a saved result works with the others ("3 of 4 inputs used") or says "Not available". It never names the one that is gone.
- A result from offered numbers cannot be kept as a Finding.

## Pick a question

**Pick a question** opens a list at the side, grouped by what you want to know: **Where is it heading?**, **What moves with what?**, **What would it take?**, **What would happen if?**, **What changed?**, **What is usual?**, **Where is it concentrated?** and **Where does each stand?**. Questions use your Metrics' names, such as "What moves Cost?". The ones that fit your canvas come first. With nothing on the canvas it says "Drop a Metric on the canvas first." On a wide screen the list stays open while you work; on a narrow one it closes when you ask. The address `/analyze?panel=methods` opens it directly, and `/analyze?panel=headsups` opens the Heads-ups.

Choose a question to open it. It shows **What it tells you**, **For example**, **Don't use it when**, **It can't tell you** and **It can be wrong**, then its fields and **Work it out**. One question is open at a time, and it fills in what you type, as in "What does Revenue need to reach 1.2m?". A question that cannot work now is greyed, with the reason, such as "Revenue has no Target Range, so there is nothing to reach." When only history is missing, the line says how much more is needed ("Revenue has 5 of 8 months. 3 more needed.") and, where Ziffr can be sure, by which day. **Add earlier values** opens [Fill past periods](11-adding-values.md) if you may paste values for that Metric. **See an example** under a greyed question answers it on made-up Sample Data, shown only there.

| Question | Free in every plan |
| --- | --- |
| Where is it heading?, Will we reach the Target?, What is usual for it?, Does A move with B? | Yes |
| The other twelve questions | Team, Business and the trial |
| Where does each stand? | Up to 3 Metrics |

Without the plan, a question reads **Included in Business**; an Owner or Admin sees **See the Business plan**, others are told to ask an Owner. Takeaways and Heads-ups are free in every plan.

Below the list, **Write your own method** opens the [Playground](#playground) (Owners and Admins), and **How Ziffr judges your numbers** explains the care Ziffr takes.

## What each question sees, and where it does not help

| Question | It can | It cannot |
| --- | --- | --- |
| Where is it heading? | Show where the number is going if things go on | Know your plans, or promise |
| Will we reach the Target? | Give the odds at this pace | Say whether you will |
| Does A move with B? | Show whether two numbers went up and down together | Say one caused the other |
| How do these Metrics move together? | Compare every pair | Say for sure that a linked pair is really linked |
| Do A and B rise and fall in step? | Compare order only, so a few huge values do not rule it | Say how big a change is |
| Still together when C is held the same? | Take the named Metrics out of the link | Allow for things you do not record |
| Does A come before B? | Look for a delay | Prove that one leads to the other |
| What moves B? | List places to look | Rule out a hidden cause |
| What does B need to reach a value? | Say what each linked Metric would need to be | Promise that getting there brings B |
| What if A changes? | Say what usually went with such a change | Say what will happen if you do it |
| Did it work? | Compare the numbers with their earlier direction | Say your change made the difference |
| Did something change, and when? | Find the likeliest day | Say what made the change |
| Why did it change from last period? | Show what each row added or took away | Say why a row moved |
| What is usual for it? | Give the usual range | Say why a value is high or low |
| Biggest rows / few rows that make up most | Add up shares of the latest Breakdown | Say whether depending on a few is good or bad |
| Where does each stand? | Show which of your units is ahead | Say why, or allow for size |

## The results

The answer sits under the canvas, so you read your Metrics and what Ziffr says together. Above an answer that came from a Heads-up stands "Your Heads-up:" and its sentence. Each result has:

- the question as title, with the names of the Metrics ("About Revenue")
- what Ziffr found and how sure it is, then the sentence and any caution
- a chart, the basis of the comparison, **How sure are we?** and **Show the numbers**
- **Save as widget**, and for some questions **Download as Analysis Recipe**

The page keeps the last three answers; click a title to fold one away. Taking a Metric off the canvas does not remove its answers; **Clear** or leaving the page does. A Method that cannot answer says why in plain words in the same place.

The chart draws the numbers the sentence is written from, so they cannot disagree. A period with no value is a gap, never a 0. Where nothing honest can be drawn, there is no chart. The sentence is also its text alternative, and you can reach a chart with the keyboard. Lines in different units get their own axes. A very long daily history is thinned for drawing only.

| Question | The chart shows |
| --- | --- |
| Where is it heading?, Will we reach the Target? | Values so far, the dashed forecast with its range and, for the Target, the Target Range |
| Does A move with B?, Do they rise and fall in step? | Both over time, and a dot for each period they share |
| Still together when C is held the same? | Both over time, no dots |
| Does A come before B? | A bar for each delay, the "best delay" solid |
| What moves B?, What does B need? | B as it was and as the fit expects it (dashed), with each Metric's share or the value to reach |
| What if A changes? | One row for your change and one for each Metric it reaches, each on its own scale |
| Did it work? | The day marked, with where the trend pointed and where the Metric was, on average |
| Did something change, and when? | The date marked with the line before and after it, or only the values |
| Why did it change? | What each row added or took away (down is hatched), and the total |
| What is usual? | The usual range as a band, the middle value and your value. A range from fewer than 12 values reads "Too early to tell" for a value inside it |
| Biggest rows, few rows that make up most | Each row's share, largest first, with a running total |
| How do these Metrics move together? | A grid of pairs with the link number and strength word. It cannot be saved as a widget from here |

**Download as Analysis Recipe** saves the method as a file with its Metrics left open (rank, partial and lagged correlation, the usual range and What moves B?). It is the recipe only; to use it, put it under `analysis` in a View Design. A View Design added to the Workspace can go into a [Starter Kit](23-starter-kits.md#export-as-starter-kit). See [Writing an Analysis Recipe](../guides/analysis-recipes.md#from-the-method-picker).

### Did it work?

Ask it from **What changed?**. Give **Which day did it start?** (required) and, if you like, **A Metric it should not have touched**. If you have no day, ask **Did something change, and when?** instead: it looks for the day itself.

Ziffr needs at least 6 periods before the day. Without a day, it needs at least 8 periods. The answer is a range, not a verdict, for example "After 1 Jun 2026, Revenue ran about 924 € below where its change from a year before pointed (likely between −4,030 € and +2,181 €). These numbers can't tell a change from its usual ups and downs, so no change is claimed." The range is built to hold the real difference about 4 times in 5, and the result ends: "This compares what happened with where the earlier trend pointed; it does not show what made the difference."

- If both ends of the range are on the same side of zero, the Metric did run away from where it was heading. Ziffr does not say why.
- "No change is claimed" means the gap is not larger than ordinary ups and downs allow. A small real step may be missed.
- A Metric with no real change is still told it changed about 1 time in 20.
- Some numbers drift: a good month tends to follow a good month. With a short history Ziffr cannot tell such a drift from a change, so it claims none, however large the gap looks. We are careful on purpose: a real change on a short history is found less often.
- A claim needs a history: at least 8 periods before the day that can be set against the same period a year earlier (15 days for a daily Metric, 60 weeks for a weekly one, 20 months for a monthly one, 12 quarters, 10 half-years; none for a yearly one).
- A yearly pattern (a peak every December) is allowed for by comparing with the same period a year before.
- A second Metric that moved too is a warning that something wider happened.
- A period that began before the day and runs past it is left out.

The latest 120 periods before the day and the first 120 after it are used. With under 36 periods before the day, a Metric whose values run on from one to the next even a little is never called more than **Not very sure**, and where they run on more than that, no change is claimed.

## Heads-ups

Ziffr looks every few hours at the Metrics you can see and lists what stands out, the strongest first. Saying nothing is a normal result.

| Kind | Example |
| --- | --- |
| Two Metrics started moving together | "Revenue and Orders have started moving together (strong, over 41 months)." |
| Two Metrics stopped moving together | "Marketing spend and New customers used to move together. Over the last 6 months, they have not." |
| A Metric turned around | "Signups turned around in January 2026: up 3 a month before, down 9 a month since." |
| A Target looks out of reach | "New customers is unlikely to reach 450 or more in February 2027 (under 1 in 20)." |
| A value is unusual for the time of year | "Visits's 116 in October 2026 is high for this time of year: it is usually between 77 and 83." (needs several years) |

Each has a line saying what it can show, and **Show the numbers**. A link can also name a delay, such as "when Visits rises, Orders follows one month later". The list ends "Ziffr looks again every few hours and says nothing when there is nothing to say." A Heads-up is shown only if you can see its Metrics. It never changes a value or asks anyone to approve anything.

| Button | Effect |
| --- | --- |
| **Look** | Puts its Metrics first on the canvas and answers the question that fits. It looks at all your values, so it can read differently. On a phone, **Look** on a one-Metric Heads-up opens the Metric's page. |
| **Not useful** | Hides that Heads-up for you, for good. |
| **Mute** and a Metric | Hides every Heads-up about that Metric, in the list and by message. To undo, open [Emails](app:/settings/emails), find **Metrics you muted** and choose **Hear about it again**. |

The **Look** button for Heads-ups on [Home](02-getting-started.md#home) works the same way. If you turned them off, the block says "You turned Heads-ups off for yourself. Turn them on under Emails." Turn Heads-ups off, or get the strongest by message, under **Heads-ups** on [Emails](28-your-settings.md#heads-ups). Messages come at most 3 a week, each once, not during your Quiet hours. In the demo the list is read-only. See [Reading a Takeaway](../guides/reading-a-takeaway.md#heads-ups).

## How Ziffr judges your numbers

Ziffr is careful. It would rather say "can't tell" than raise a false alarm, and it uses the same setting for everyone. You cannot turn it up or down.

That has a price. With a short history, Ziffr can miss a small or recent change: with 24 months, a jump of about 7 times the usual ups and downs is needed to find it 4 times in 5 (5 times from 36 months). Where nothing really changed, it still says something did about 1 time in 20, more often if each value follows the one before. Ask about 20 unrelated Metrics and about one will show something by accident. These figures are Ziffr's own measurements on made-up series.

Every result that claims something shows two things above its sentence:

- **What it found**: "Yes, something changed" (or "Yes, they move together", "Yes, one stands out"), **Nothing stands out**, or **Too early to tell**. **Nothing stands out** means the check could have seen a clear step and saw none. **Too early to tell** means your history is too short, and says nothing about your Metric.
- **How sure**: **Quite sure** (three dots), **Fairly sure** (two) or **Not very sure** (one). This is not the strength of a link ("strong", "moderate", "weak"). A result with a caution under it is never **Quite sure**.

Where it helps, Ziffr adds what it can see with your history ("With your 36 months, Ziffr sees a step of about 40 tickets or more most of the time") and when to check again. A forecast or what-if makes no yes or no claim, so it shows only how sure. A forecast judges that from how often its range held in months already known, and says how many more months it needs when the history is too short for a yearly pattern. A what-if is as sure as its weakest row.

**How sure are we?** explains what was looked for, whether more numbers could change the answer, and that Ziffr is careful on purpose. Ziffr never says anything "proves" or "caused" something else. How each check was measured is in the [Methods guide](../guides/methods.md#how-ziffr-judges-your-numbers).

## Reading the results

Forecast, Correlation, Drivers and Correlation matrix are also Widgets: add them from the **Analyses** group of [Add widget](17-dashboards.md#adding-a-widget). Ziffr asks which Metrics to use: **First metric** and **Second metric** for Correlation, **Metric** and **Compared with** (one or more) for Drivers, **Metrics, one or more** for the matrix; then choose **Add**. A Widget's title says what it compares, such as "Return rate vs. Support tickets" or "Drivers of Cost".

### Forecast

The last 18 periods, continued ahead: a year for a yearly Metric, two quarters, three months, six weeks or fourteen days depending on the period. A shaded band shows how far the real figures are likely to be from the line. It follows the recent trend and, with enough history (two years of months, two weeks of days), a repeating pattern. It needs at least four values and knows nothing of your plans. A sentence above the line sums it up, such as "Expected €1.2M by June 2027 (likely €1.0M–€1.4M)". While you edit the dashboard, **Show by** in the Widget's **⋯** menu turns it into quarters, half-years or years, starting from the last complete one. A line warns when the range goes below 0 (or above 100 %) although the Metric never has.

### Correlation

One dot per period. The Widget's **⋯** menu has **Takeaway…** for the sentence. The word in brackets says how clear the link is: **strong**, **moderate**, **weak** or **can't tell from these numbers**. A plain line appears when the data make the reading rough (a few far-off periods, very uneven values, missing periods, a link that was stronger earlier); such a result is never called strong. In the Takeaway, **Show the numbers** gives the link number r (−1 to 1), the pairs and periods, and lets you compare the values instead of their changes. The Takeaway also takes the season out where both Metrics follow the time of year, so it can be more careful than the figures on the Widget. Only periods where both have a value count, and at least six are needed; otherwise it says why, such as "Not enough months in common (4 of 6)."

### Metrics counted at different periods

Weekly tickets and monthly churn are compared on the longer period, their **Common Period**. The shorter one is combined by its **Aggregation** (see [Managing a Metric](12-managing-metrics.md)). Only complete periods count. A Metric whose Aggregation is **none** is compared only with Metrics of its own period, and the result says which were left out. A yearly Metric rarely has the six years needed.

### Drivers

Lists the other Metrics, the closest first, each with a bar and r. The data colour means they move the same way, the warning colour opposite ways. A Metric calculated from the one explained, or making it, is left out. A list of places to look, not causes. Below the list a sentence names up to three of them and a dot chart shows the two, and in the Widget's **Takeaway…**, **Show the numbers** lists each Metric's r. Metrics that cannot be compared are listed with the reason.

Where both Metrics grow (or lean one way) over time, Drivers and the matrix compare how each changed from period to period and say **Compared by change, growth removed**. Where both also follow the time of year, the season is taken out too.

### Correlation matrix

A grid of every pair with the link number r (**Show the numbers** is on the Widget itself); deeper colour means a stronger link, warning colour an opposite one. Pointing at a square shows its link number and what it was compared on (by change or by value, and for Metrics counted at different periods, such as "Compared by month (18 months)"); a pair with no result shows "–" and says why. Metrics kept to their own period by an Aggregation of none are named below the grid. With many pairs, some look linked by accident.

## View Designs

**Library** is for people who build things. The old addresses `/analyze/designs` and `/analyze/playground` lead there.

| Part | Who | What |
| --- | --- | --- |
| **The Workspace's View Designs** | Everyone uses them; Owners and Admins add and remove | Your own designs |
| **Built-in View Designs** | Everyone except Guests | Every built-in View, drawn with Sample Data, with **Export** |
| **Analysis Recipes** | Everyone except Guests | The built-in recipes by name |

A View Design says which Metrics it takes, what it draws and which Theme colours it uses. It holds no code: Ziffr checks the file and draws it itself. A file with web addresses, markup, unknown fields or more than the limits allow is refused. Ziffr names each mistake with its line, such as "Line 1: parts[2].marks[0].tone must be one of …". Neither exported file holds your values. The design file starts with a `$schema` line, so an editor such as VS Code helps you with every field. **How to write a View Design** (top right) opens the guide. Adding and removing are in the Audit Log. Widgets already drawn with a removed design keep it. The demo keeps no View Designs.

## Playground

The Playground is where you try out a View Design, the small file that says how a widget draws your numbers. Trying changes nothing for anyone: nothing is saved until you download the file or an Owner or Admin adds it to the Workspace.

Owners and Admins open it with **Open the Playground** in the Library, under **Developer → Design** (with Developer tools switched on), or **Write your own method** below the questions.

1. In **Start from**, choose a built-in View or Analysis Recipe (moving average, growth, linear trend, seasonality, unusual periods, correlation, share of a total), or **Upload** a file, or paste one.
2. Edit the file on the left; the drawing on the right follows. Each mistake is listed with its line; choose one to go to it. Until the file passes, the drawing keeps the last good version.
3. Choose **Sample Data**, or **My Metrics** and pick a Metric for each Slot.
4. Choose **Download with Sample Data** to save the files, or **Add to the Workspace**.

The editor offers the allowed fields and values (Ctrl+Space) and explains a field when you rest the pointer on it. Tab moves to the next control. If the editor cannot load, the file is a plain text box. **My Metrics** offers only Metrics you can see and use. Nothing is kept unless you add it.

### Analysis Recipes

An **Analysis Recipe** is an analysis written as steps of Ziffr's own functions, such as moving average, difference, growth, share, linear trend and slope, mean, standard deviation, z-score, seasonal index and correlation. Every number is computed by Ziffr's own checked functions. A View Design carries it under `analysis` and draws its results as a line, bars, a rule or a number. It works on the Metrics in the design's first Slots, as the Widget shows them. Newer recipes (`ziffr.analysis/2`) add rank, partial and lagged correlation, the usual range, percentiles and a fit, with **bridge** and **range** marks. The full format is in [Writing an Analysis Recipe](../guides/analysis-recipes.md).

A Widget from a design goes onto dashboards, Snapshots, View Links, decks and the PowerPoint export (as a picture). Writing, adding and running recipes is part of Founder, Team, Business and the trial. On Free a recipe already in the Workspace can be read but does not run.

## Saving a result

See [Keep an answer on a dashboard](#keep-an-answer-on-a-dashboard). **Save as widget** keeps your own, offered or mixed Metrics. A forecast and a correlation of your own Metrics become their own widgets; other results store the question and the Metrics. A result on offered Metrics is titled with the general question, such as "What moves B?"; Guests, View Links and keys see nothing of it, and only members can open a Snapshot of it. The demo saves nothing.

A Widget on a dashboard has a **⋯** menu (right-click too). What it lists depends on the Widget:

| Option | What it does |
| --- | --- |
| **History** | The first Metric's history |
| **Ask a question…** / **Assign a task…** | Ask someone about a value. See [Actions](14-actions.md) |
| **Versions…** | Earlier versions of the Widget |
| **Takeaway…** | What the Widget shows, in words, with how it was worked out (not on the Correlation matrix) |
| **Add to…** | Put the Widget somewhere else, such as another dashboard |
| **Save as…** | Save it under a name |
| **Quick look** | A larger view |
| **Open metric** | The Metric's page |

While you edit the dashboard, the menu also has **Title…**, **Remove from dashboard** and, on a Forecast, **Show by**.

## The new layout

Where an Installation Admin has chosen **New Analyze layout** (see [Analyze](29-installation-settings.md#analyze)), one sentence at the bottom replaces the canvas. To ask where Revenue is heading:

1. Choose **Analyze** in the sidebar.
2. In **Show me … for …**, select **choose a Metric** (or the Metric named there).
3. In the sheet that opens, choose **Add Revenue**, then **Done**.
4. Select the question in the sentence, such as **what is usual**, and choose _Where is Revenue heading?_.
5. Choose **Work it out**.

The answer appears above the sentence, under **Result**. Newer results come first and older ones fold to a line. Under an answer you find **Save as widget**, where the answer can be kept, and, under **Ask next**, more questions. A chart has **Full screen**, and **Remove this Takeaway** can be undone for a few seconds. As in the usual layout, results are gone when you leave the page.

In the sheet, a question for one Metric takes your new pick in place of the old; a question for several collects them ("Cost +3"). **Take all Metrics off** empties the choice. Until you have asked something, the page offers questions to start from, and **See an example** when your Metrics have enough values. Offered Metrics are added from **From another team** at the top. Heads-ups, saved widgets, plans and what everyone may see are the same in both layouts.

## Related

- [Ask your numbers a question](22-ask-your-numbers-a-question.md)
- [Reading a Takeaway](../guides/reading-a-takeaway.md)
- [Writing an Analysis Recipe](../guides/analysis-recipes.md)
