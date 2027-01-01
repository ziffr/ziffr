<!-- part: Present and understand -->
<!-- screens: apps/web/src/app/analyze/**, apps/web/src/app/settings/library/** -->
<!-- covers: packages/core/src/analysis-*.ts, packages/core/src/methods/**; terms: Metric, Widget -->
# Analyze

On [Analyze](app:/analyze) you put a few Metrics side by side and ask a plain question of them: where is this heading, do these two move together, what changed. Use it when a dashboard shows you what happened and you want help judging what it means.

You need no statistics and no setup. Everyone in the Workspace can use Analyze with the Metrics they can see, and nothing you do there changes anything for anyone else.

## Ask a question

Analyze shows one thing at a time: pick a Metric, pick a question, read the answer.

Example: Northwind wants to know where Revenue is heading.

1. Choose **Analyze** in the sidebar.
2. Under **Which Metric are you curious about?**, choose **Revenue**.
3. Choose **Where is it going?**.

The answer is a headline in one sentence, how strong it is and a chart. With the Northwind example data it reads "Revenue is expected to be 126,604 € in February 2027 (likely between 120,389 € and 132,820 €)." Your figures differ with your data and the date.

The questions themselves, with everyday examples, are in [Ask your numbers a question](22-ask-your-numbers-a-question.md). How to read the answer is in [Reading a Takeaway](../guides/reading-a-takeaway.md).

## Keep an answer on a dashboard

1. Under the answer, choose **Keep on a Dashboard**.
2. Type a name, or keep the one offered, and confirm.
3. Open a dashboard, choose **Add widget** (on a dashboard that already has Widgets, choose **Edit** first) and place it from **My widgets**. See [Dashboards](17-dashboards.md#adding-a-widget).

A kept answer stores the question and the Metrics, not the answer. It is worked out again from the latest values each time it is shown. Guests cannot keep one.

## Act on Heads-ups

A **Heads-up** is something Ziffr noticed in your Metrics without being asked.

1. On the first step of Analyze, choose the line with the bulb, **Ziffr found … things worth a look**. The list opens at the side.
2. In the list, choose **Look** to see the answer.
3. **why?** says how sure Ziffr is and shows the values; **…** holds **Not useful** and **Mute**.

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

### Putting Metrics on the canvas

The first step lists a few Metrics you used lately; **Type a name** finds any Metric you can see. Your picks stand as chips above the questions: choose a chip to take it off, **+ Add another Metric** to add one. **Back** goes one step back. On a Metric's own page, **Analyze** opens this screen with that Metric already picked.

The Metrics picked are your **Analysis Canvas**. The first one is the one a question is about. Archived Metrics are not listed. The line about what Ziffr found stands at the top of the first step, Offered Metrics quietly under the list.

### Offered Metrics

Where Offers are on, Metrics offered by another Workspace of your Organisation can be picked too, shown with their Workspace. Add one under **From another team**, for example with **Add Revenue**; **Remove** takes it off again.

- Only their latest 120 values are used, and the answer says when older history was left out.
- **What if it changes?** is not offered for them. Other questions work.
- Guests, View Links and keys get no Offered Metric.
- If a Metric stops being offered, a saved result works with the others ("3 of 4 inputs used") or says "Not available". It never names the one that is gone.
- A result from Offered Metrics cannot be kept as a Finding.

## Pick a question

Only questions that fit the Metrics you picked and that your plan includes are listed, each with one line. The less common ones are behind **More questions**, together with the Workspace's own questions (its [Analysis Recipes](#analysis-recipes)) and, for Owners and Admins, **[Write your own question](#write-your-own-question)**. The Workspace's own questions are also listed on the first screen under **Questions of this Workspace**, each with its line and how many Metrics it needs: choose one, then pick its Metrics. Where no question fits yet, Ziffr says what is missing; **Add earlier values** opens [Fill past periods](11-adding-values.md) if you may paste values for that Metric, and **See an example** answers on made-up Sample Data.

A question that needs something first, such as a value to reach, a day or other Metrics to look at, asks for it on one small screen. Inputs it can do without sit under the answer.

| Question | Plans |
| --- | --- |
| Where is it going?, Will we reach the Target?, Is this normal?, Do they move together? | Team, Business and the Trial |
| The other twelve questions | Business and the Trial |
| Where does each stand? (three or more numbers) | Business and the Trial |

On the Free and Founder plans Analyze has no questions; it says so and leads to the plan comparison. Takeaways and Heads-ups that Ziffr sends on its own are free in every plan. An answer you saved while your plan had the question stays readable.

## The answer

- The headline is what Ziffr found. Where a result has a strength (**Strong**, **Moderate**, **Weak** or **No clear link**), three dots show it; choose **why?** to read what it was compared on. Otherwise a line says how much history it is from.
- The chart draws the values the sentence is written from, so they cannot disagree. A period with no value is a gap, never a 0. Where nothing honest can be drawn, there is no chart.
- **Show the values** opens them at the side (full screen on a phone).
- **...** holds **Full screen**, **Open** the Metric and, with [Developer tools](28-your-settings.md) switched on, **Download as Analysis Recipe**.
- **Ask something else about** your Metrics, or **Start with another Metric**.

Where Ziffr cannot tell, the headline says "We can't tell from these values yet." with what would help.

**Earlier answers**, at the top, lists the questions you asked in this Workspace. Only the question, the Metrics and your inputs are kept, never the answer: opening one works it out again. One that names a Metric you no longer see is not listed. In the demo the list lasts only while the page is open.

## What each question sees, and where it does not help

| Question | It can | It cannot |
| --- | --- | --- |
| Where is it going? | Show where the number is going if things go on | Know your plans, or promise |
| Will we reach the Target? | Give the odds at this pace | Say whether you will |
| Do they move together? | Show whether two numbers went up and down together | Say one caused the other |
| How do they move together? | Compare every pair | Say for sure that a linked pair is really linked |
| Do they rise and fall in step? | Compare order only, so a few huge values do not rule it | Say how big a change is |
| Is the link real, or is it the third? | Take the named Metrics out of the link | Allow for things you do not record |
| Which one moves first? | Look for a delay | Prove that one leads to the other |
| What affects it? | List places to look | Rule out a hidden cause |
| What would it take to reach a value? | Say what each linked Metric would need to be | Promise that getting there brings B |
| What if it changes? | Say what usually went with such a change | Say what will happen if you do it |
| Did it work? | Compare the numbers with their earlier direction | Say your change made the difference |
| When did it change? | Find the likeliest day | Say what made the change |
| Why did it change? | Show what each row added or took away | Say why a row moved |
| Is this normal? | Give the usual range | Say why a value is high or low |
| How much do the biggest rows make up?, Which rows matter most? | Add up shares of the latest Breakdown | Say whether depending on a few is good or bad |
| Where does each stand? | Show which of your units is ahead | Say why, or allow for size |

## What the charts show

The sentence is also the chart's text alternative, and you can reach a chart with the keyboard. Lines in different units get their own axes. A very long daily history is thinned for drawing only.

| Question | The chart shows |
| --- | --- |
| Where is it going?, Will we reach the Target? | Values so far, the dashed forecast with its range and, for the Target, the Target Range |
| Do they move together?, Do they rise and fall in step? | Both over time, and a dot for each period they share |
| Is the link real, or is it the third? | Both over time, no dots |
| Which one moves first? | A bar for each delay, the "best delay" solid |
| What affects it?, What would it take to reach a value? | B as it was and as the fit expects it (dashed), with each Metric's share or the value to reach |
| What if it changes? | One row for your change and one for each Metric it reaches, each on its own scale |
| Did it work? | The day marked, with where the trend pointed and where the Metric was, on average |
| When did it change? | The date marked with the line before and after it, or only the values |
| Why did it change? | What each row added or took away (down is hatched), and the total |
| Is this normal? | The usual range as a band, the middle value and your value. A range from fewer than 12 values reads "Too early to tell" for a value inside it |
| How much do the biggest rows make up?, Which rows matter most? | Each row's share, largest first, with a running total |
| How do they move together? | A grid of pairs with the link number and strength word. It cannot be kept on a dashboard from here |

**Download as Analysis Recipe** saves the method as a file with its Metrics left open (rank, partial and lagged correlation, the usual range and What moves B?). It is the recipe only; to use it, put it under `analysis` in a View Design. A View Design added to the Workspace can go into a [Starter Kit](23-starter-kits.md#export-as-starter-kit). See [Writing an Analysis Recipe](../guides/analysis-recipes.md#from-the-method-picker).

### Did it work?

It is under **More questions**. Give **Which day did it start?** (required) and, if you like, **A Metric it should not have touched**. If you have no day, ask **When did it change?** instead: it looks for the day itself.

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

Each starts with what was found, then how sure Ziffr is; **why?** opens what it can show, the values and how Ziffr judges. A link can also name a delay, such as "when Visits rises, Orders follows one month later". The list ends "Ziffr looks again every few hours and says nothing when there is nothing to say." A Heads-up is shown only if you can see its Metrics. It never changes a value or asks anyone to approve anything.

| Button | Effect |
| --- | --- |
| **Look** | Opens Analyze with its Metrics picked and answers the question that fits. It looks at all your values, so it can read differently. |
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

One dot per period. The Widget's **⋯** menu has **Takeaway…** for the sentence. The word in brackets says how clear the link is: **strong**, **moderate**, **weak** or **can't tell from these numbers**. A plain line appears when the data make the reading rough (a few far-off periods, very uneven values, missing periods, a link that was stronger earlier); such a result is never called strong. In the Takeaway, **Show the values** gives the link number r (−1 to 1), the pairs and periods, and lets you compare the values instead of their changes. The Takeaway also takes the season out where both Metrics follow the time of year, so it can be more careful than the figures on the Widget. Only periods where both have a value count, and at least six are needed; otherwise it says why, such as "Not enough months in common (4 of 6)."

### Metrics counted at different periods

Weekly tickets and monthly churn are compared on the longer period, their **Common Period**. The shorter one is combined by its **Aggregation** (see [Managing a Metric](12-managing-metrics.md)). Only complete periods count. A Metric whose Aggregation is **none** is compared only with Metrics of its own period, and the result says which were left out. A yearly Metric rarely has the six years needed.

### Drivers

Lists the other Metrics, the closest first, each with a bar and r. The data colour means they move the same way, the warning colour opposite ways. A Metric calculated from the one explained, or making it, is left out. A list of places to look, not causes. Below the list a sentence names up to three of them and a dot chart shows the two, and in the Widget's **Takeaway…**, **Show the values** lists each Metric's r. Metrics that cannot be compared are listed with the reason.

Where both Metrics grow (or lean one way) over time, Drivers and the matrix compare how each changed from period to period and say **Compared by change, growth removed**. Where both also follow the time of year, the season is taken out too.

### Correlation matrix

A grid of every pair with the link number r (**Show the values** is on the Widget itself); deeper colour means a stronger link, warning colour an opposite one. Pointing at a square shows its link number and what it was compared on (by change or by value, and for Metrics counted at different periods, such as "Compared by month (18 months)"); a pair with no result shows "–" and says why. Metrics kept to their own period by an Aggregation of none are named below the grid. With many pairs, some look linked by accident.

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

Owners and Admins open it with **Open the Playground** in the Library or under **Developer → Design** (with Developer tools switched on).

1. In **Start from**, choose a built-in View or Analysis Recipe (moving average, growth, linear trend, seasonality, unusual periods, correlation, share of a total), or **Upload** a file, or paste one.
2. Edit the file on the left; the drawing on the right follows. Each mistake is listed with its line; choose one to go to it. Until the file passes, the drawing keeps the last good version.
3. Choose **Sample Data**, or **My Metrics** and pick a Metric for each Slot.
4. Choose **Download with Sample Data** to save the files, or **Add to the Workspace**.

The editor offers the allowed fields and values (Ctrl+Space) and explains a field when you rest the pointer on it. Tab moves to the next control. If the editor cannot load, the file is a plain text box. **My Metrics** offers only Metrics you can see and use. Nothing is kept unless you add it.

### Write your own question

Under **More questions** on Analyze, Owners and Admins choose **Write your own question**. The Playground opens with a working file that compares a Metric with its moving average.

1. Fill in **Your question** (the title people choose) and **One line about it**. They are the file's `name` and `description`, and stay in step with it both ways.
2. To change what is worked out, choose another recipe in **Start from** or edit the file under `analysis`.
3. Choose **Add to the Workspace**, then **Ask it on Analyze**.

Everyone in the Workspace whose plan includes recipes finds the question on Analyze: under **Questions of this Workspace** on the first screen, or after picking as many Metrics as it needs, under **More questions**. A file without `analysis` is not a question, so it cannot be added from here.

### Analysis Recipes

An **Analysis Recipe** is an analysis written as steps of Ziffr's own functions, such as moving average, difference, growth, share, linear trend and slope, mean, standard deviation, z-score, seasonal index and correlation. Every number is computed by Ziffr's own checked functions. A View Design carries it under `analysis` and draws its results as a line, bars, a rule or a number. It works on the Metrics in the design's first Slots, as the Widget shows them. Newer recipes (`ziffr.analysis/2`) add rank, partial and lagged correlation, the usual range, percentiles and a fit, with **bridge** and **range** marks. The full format is in [Writing an Analysis Recipe](../guides/analysis-recipes.md).

A Widget from a design goes onto dashboards, Snapshots, View Links, decks and the PowerPoint export (as a picture). Writing, adding and running recipes is part of Business and the Trial. On other plans a recipe already in the Workspace can be read but does not run.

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

## Related

- [Ask your numbers a question](22-ask-your-numbers-a-question.md)
- [Reading a Takeaway](../guides/reading-a-takeaway.md)
- [Writing an Analysis Recipe](../guides/analysis-recipes.md)
