# CRM sales forecast templates: what the five have in common

Five [Automation Templates](../../GLOSSARY.md) send the figures of the **Sales forecast** Pack (closed, pipeline and the like) from a CRM into Ziffr through a [Feed](../guides/feeds.md): [HubSpot](hubspot-forecast-feed.md), [Salesforce](salesforce-forecast-feed.md), [Pipedrive](pipedrive-forecast-feed.md), [Attio](attio-forecast-feed.md) and [Zoho CRM](zoho-forecast-feed.md). You import one into your own n8n. Ziffr never runs it and never holds your CRM login. This page says what they send and when; each CRM's page says how to set it up and, in its own words, whether it was ever tried against a real account.

**Attio is the exception:** it does not look back at ended periods. It sends the figures of the running quarter as they stand now, every day and after a change, to a Feed set to State, with more figures (lost, worst case, next quarter, the year). Read [its page](attio-forecast-feed.md) instead of the periods and reruns below.

## The figures

In Ziffr, each Metric says which figure it takes: on the Metric's page, under **Who submits**, the line of your Feed has the field **Figure** (the figure text, such as `closed-qtd`). Nobody opens n8n to add a Metric: add the Feed under **Who submits**, type the figure, and the next run files it. The template looks the text up in its own table of figures; a text it does not know is skipped and named in the run's report.

| Figure text | Figure | What is added up |
|---|---|---|
| `closed-qtd` | Closed this quarter | Deals won since the quarter began, up to the end of the period. A week that spans two quarters counts for the one it starts in. |
| `closed` | Closed in the period | Deals won in the Metric's own period: that week, month or quarter only. (Attio has its own definition: see its page.) |
| `pipeline-qtd` | Pipeline value | Open deals that can still close this quarter, those in the commit included, those won not. |
| `pipeline` | All open deals | The same, whatever their close date. |
| `commit-qtd` (HubSpot, Salesforce) | Commit | Closed this quarter, plus the open deals in the forecast category **Commit** that close by the quarter's end. (Attio has its own definition: see its page.) |
| `best-case-qtd` (HubSpot), `bestcase-qtd` (Salesforce) | Best case | Closed this quarter, plus the open deals in **Commit**, **Best case** and **Most likely** that close by the quarter's end. (Attio has its own definition: see its page.) |

Without `-qtd`, `commit` and `best-case` (Salesforce: `bestcase`) add all open deals, whatever their close date, to what was won in the Metric's own period only. The Pack's weekly Metrics take the figures with `-qtd`.

A Metric without a figure is still found by the older settings (`closedMetric`, `pipelineMetric` and so on) and the **Owners** node, so a flow you set up before keeps working; for a weekly Metric they count closed, pipeline, commit and best case quarter to date. Commit and best case are off until a Metric asks for them. In the Pack, **Commit** is the call each salesperson makes. A sum from the CRM replaces that call with what the deals' categories say, so ask for it only if that is how your team calls its quarter. In the Pack, the team's figures are [Totals](../user-guide/10-metrics.md#adding-up-metrics-a-total), which take no values: give a figure only to each salesperson's Metric (see [Each salesperson's own figures](#each-salespersons-own-figures)). The calculated Metrics need nothing.

Only a Metric's slug, the period and a number are sent to Ziffr: no deal, company, contact, name or email. The CRM is only read. The figures are worked out from amounts, owner ids and, to choose what counts, each deal's state, dates, currency and forecast category. Owner ids stay in n8n and in your Feed's figure texts. **What n8n receives from the CRM can be more than the figures need:**

| CRM | What reaches your n8n |
|---|---|
| HubSpot | For each won and open deal of the quarter: its amounts, currency, owner id and forecast category, with HubSpot's record id and its creation and change dates. No name is asked for. |
| Salesforce | Totals and counts for each owner id and forecast category. No single opportunity. |
| Attio | **Whole deals** of the stages you named, since its query cannot be cut down: name, company, every attribute. They may hold personal data. The exchange rates service is asked for currency codes only. |
| Pipedrive | **Whole deals**, since its list cannot be cut down: title, the ids of the person and organisation, custom fields and the rest. They may hold personal data. |
| Zoho CRM | Totals and counts for each owner id (and currency, if you name one). No single deal. |

n8n keeps what a run read: see [What n8n keeps](#what-n8n-keeps).

## Which period, when it runs, and the closing window

- **One flow, any period.** The same flow files a weekly, a monthly and a quarterly Metric, each under its own period. On every run it asks Ziffr which Metrics the Feed fills and which of their periods already hold a value, and files only the last period that has ended and is still empty. A weekly Metric is filled on the first run after the week, a monthly one on the first run after the month ends. Quarters and years count from the month your Workspace's year starts in (Ziffr tells the template). Days, weeks, months, quarters and years are read in the time zone in the setting `timeZone` (such as `Europe/Berlin`).
- **When it runs** is the Feed's own setting in Ziffr, **How often it runs** on the Feeds page: every hour, every day, every few days or on chosen weekdays, at a time and in a time zone. It is once a day at 06:00 until you change it. The schedule is written into the file you download, so after a change you download the file again and import it again. A file you took from these docs runs once a day.
- **Closed deals can be asked for any ended period.** "Deals won between two dates" is the same answer next week as it is today, so it is exact however late the run is.
- **The pipeline cannot.** A CRM does not tell what its pipeline was last Sunday, only what it is now. So for the first two days after a period ended (the closing window, the setting `closingDays`) the figure as it stands now is filed like any value. After that it is still filed, so the period is not left empty, but with a Value Note such as "Approximate: filed 4 days late, read as it stood on 17 Dec", and the run's report says so. Example: a monthly Metric for March is filled on 1 April with the pipeline as it was that morning; if n8n was off until 8 April, March gets the pipeline of 8 April, marked as approximate. Look for the note on the period's page.
- **No gap is left, no value touched.** A period that already has a value is never sent again. A run that neither sends nor skips a Metric for a stated reason fails, so n8n shows it.
- **Looking back.** The setting `lookback` (1 as shipped) lets a run also fill earlier empty periods, newest first. History further back is typed or [pasted](../user-guide/10-metrics.md#paste-values-from-a-spreadsheet).
- With `-qtd`, the open deals are those whose close date is no later than the end of the quarter: deals expected after it are left out, as the Pack's definitions say. Deals dated before the quarter that are still open are in the pipeline when they stand open now. An open deal without a close date is left out of the `-qtd` figures, and the run's report says how many. A deal without a close date counts nowhere in a closed figure.

## No value is not 0

A 0 is sent when the CRM showed deals and a figure's own deals add up to nothing, such as nothing won yet in a new quarter. When the CRM showed **no deal at all**, for the team or for one owner of the table, nothing is sent for them. That is more often a missing permission or a wrong id than a real nothing. The run's output says so, and a run with nothing to send at all is shown as failed.

A deal without an amount counts as 0, and the output says how many there were.

## Reruns

The template asks Ziffr which periods already have a value and never sends such a period again, whether a person, an earlier run or another system sent it. So a rerun overwrites nothing, adds nothing and doubles nothing. To change a figure that is in, including one sent back at Approval, a person who submits the Metric records it (**Record a value**) and picks the period.

One more thing to know: if Ziffr refused a batch, it keeps that answer under the batch's `Idempotency-Key` for 24 hours and gives the same refusal again even after you fixed the cause. The templates add a salt to the key, so a fixed batch goes through on the next run; if you send by hand, change the batch or wait 24 hours (**Check my setup** says so when the last call was refused).

## Each salesperson's own figures

Give a salesperson's Metric a figure that names the person: `closed-qtd:owner=1234567` (their CRM user id). The first run lists the ids that have deals in its output, which is how you find one. Because a Feed Key sees every person's data, only an **Owner or Admin** can type a figure with `owner=` in it; a Metric Editor asks one of them. A figure for the whole team, such as `closed-qtd`, can be set by the Metric's owner or an Editor.

Leave the team's Metric without a figure if your team figure is added up from the salespeople's Metrics, as in the Pack: that sum then counts only the salespeople with Metrics, so deals of owners with no Metric are not in it, and the run's output lists their ids. A team Metric with the figure `closed-qtd` adds up **all** deals.

**The older way still works.** The node **Owners** holds a table, empty as shipped, in which a line maps a CRM owner to that person's Metrics by slug. A Metric that has no figure is looked up there:

```js
const OWNERS = [
  { owner: '1234567', closed: 'closed-this-quarter-ana', pipeline: 'pipeline-value-ana', commit: 'commit-ana' },
  { owner: '7654321', closed: 'closed-this-quarter-ben', pipeline: 'pipeline-value-ben' },
];
```

The slug of a Metric is shown in its settings as **Name in Feeds and the API**, with a **Copy** button. A figure you leave out is not sent.

One Feed fills at most 100 Metrics with these templates: with four figures each, the team and 24 salespeople. For more, import the template a second time with a second Feed.

## How a consultant adds a figure

The Zoho CRM and Pipedrive templates are built on the figure table pattern (spec 0130): the Feed tells each which figure a Metric is, and the template looks that up in one table. To add a figure, for example "deals lost in the period":

### Pipedrive

1. In `scripts/automation-templates/generate.mjs` add one entry to `PIPEDRIVE_FIGURES` (the real name, `range` or `snapshot`, and which keys it allows, such as `owner` with a pattern of digits). A range figure is read for the period's own days, a snapshot figure as it stands now. Use the real name everywhere it is looked up: an unknown name must stop the run, never fall back to an empty entry.
2. In `code/pipedrive-questions.js` say what the figure needs read, and in `code/pipedrive-figures.js` the code that turns the deals into a number. Add a read node only if the deals come from a list the two there do not read.
3. Match ids whole and as written (`String(owner_id) === owner`). Never lower-case, cut or prefix-match an id, so that two ids can never be taken for one.
4. Run the fixture test (`pnpm --filter @ziffr/core exec vitest run src/automation-templates.test.ts src/crm-feed-templates.test.ts`) and add a case with your figure to the Pipedrive describe block, including one for an id that is only a prefix of another.
5. Regenerate with `node scripts/automation-templates/generate.mjs` and import the new file next to the old flow in n8n; compare the figures and switch when they match.

Figure text is data: only digits for ids and listed names are allowed, and a text with a quote or semicolon is skipped and never reaches a request.

### Zoho CRM

1. In the node **Pick periods**, add one entry to the table `FIGURES` (name, `range` or `snapshot`, and which keys it allows, such as `owner` with a pattern of digits). A range figure is read for the period's own days, a snapshot figure as it stands now.
2. In **Questions** add the query it needs, and in **Figures** the function that turns the answer into a number. Add a read node only if the query differs from the ones there (the **Read totals** node runs one request for each question, so a new query needs none).
3. Run the fixture test (`pnpm --filter @ziffr/core exec vitest run src/automation-templates.test.ts src/crm-feed-templates.test.ts`) and add a case with your figure to the Zoho describe block.
4. Regenerate with `node scripts/automation-templates/generate.mjs` and import the new file next to the old flow in n8n; compare the figures and switch when they match.

Figure text is data: only digits for ids and listed names are allowed, and a text with a quote or semicolon is skipped and never reaches a query.

### Attio (State mode)

Attio sends the running quarter as it stands now, so it has no range or snapshot choice: every run rebuilds the quarter, and an earlier quarter's closed won and lost, from Attio. The figure of a Metric is one of the names in the list `FIGURES` of `code/attio-figures.js` (`pipeline`, `closedWon`, `nextBest`, ...), or the name narrowed to one salesperson (`closedWon:owner=<Attio member id>`).

1. In `code/attio-figures.js` add the name to `FIGURES` (and to the one in `code/attio-period.js`, which checks the period of the Metric) and the figure's number to `figuresOf`. Check my setup reads the same list (`templateFigureNames`), so a name that is in the list is ready and any other name is flagged.
2. Match the owner id whole (`OWNER` pattern, compared as written, never cut or lower-cased) and only compare it: it is never put into a request.
3. Run the fixture test (`pnpm --filter @ziffr/core exec vitest run src/automation-templates.test.ts src/crm-feed-templates.test.ts`) and add a case with your figure to the Attio describe block.
4. Regenerate with `node scripts/automation-templates/generate.mjs`.

Figure text is data: an unknown name, a key other than `owner`, or an id that is not letters, digits and hyphens is skipped and said in the output of **Figures**; two Metrics of the Feed with the same figure stop the run. A Metric the Settings or the table Owners already name is left to them.

## How a consultant adds a figure (Salesforce)

The Salesforce template uses the same figure table pattern (spec 0130):

1. In **Pick periods**, add an entry to `FIGURES` (name in lowercase, `range` or `snapshot`, and its keys, such as `owner` with a pattern of letters and digits).
2. In **Questions** add the SOQL it needs, and in **Figures** the function that turns the answer into a number. **Read totals** runs one request for each question.
3. Run `pnpm --filter @ziffr/core exec vitest run src/automation-templates.test.ts src/crm-feed-templates.test.ts` and add a case to the Salesforce describe block.
4. Regenerate with `node scripts/automation-templates/generate.mjs`.

Figure text is data: ids carry letters and digits only, and a text with a quote or semicolon is skipped and never reaches a query.

## How a consultant adds a figure (HubSpot)

The HubSpot template is built on the figure table pattern (spec 0130): the Feed tells it which figure each Metric is, and the template looks that up in one table. To add a figure, for example "deals lost in the period":

1. In the node **Pick periods**, add one entry to the table `FIGURES` (name, `range` or `snapshot`, and which keys it allows, such as `owner` with a pattern of digits). A range figure is read for the period's own days, a snapshot figure as it stands now.
2. In **Questions** make sure the searches read what it needs, and in **Figures** add the line that turns the deals into a number.
3. Run the fixture test (`pnpm --filter @ziffr/core exec vitest run src/automation-templates.test.ts src/crm-feed-templates.test.ts`) and add a case with your figure to the HubSpot describe block.
4. Regenerate with `node scripts/automation-templates/generate.mjs` and import the new file next to the old flow in n8n; compare the figures and switch when they match.

Figure text is data: only digits for ids and listed names are allowed, and a text with a quote or semicolon is skipped and never reaches a search.

## Set up, the part in Ziffr

The short path, which each CRM's page spells out with your own values in it:

1. Install and set up the **Sales forecast** Pack, or make the Metrics yourself (a Metric of any period works). Their unit should be the currency the template adds up.
2. **Connections, Coming in, Feeds, New Feed**: give the Feed a name, choose **An automation tool**, tick the Metrics it fills with a **Figure** each, and choose **How often it runs**. **Create a key now and show it once**, and copy it: Ziffr shows it only once.
3. Download the n8n file. It already holds your Ziffr address, the schedule and an empty credential called **Ziffr Feed Key: ** and your Feed's name. Nothing secret is in it.
4. In n8n import the file, open that one credential and paste your Feed Key after `Bearer `, once. Connect the CRM (its login or token, as its page says), press **Execute workflow**, and switch the workflow on. Where your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only.
5. Back in Ziffr press **Check my setup** under the Feed. It lists every Metric as ready or says what to open and change; paste the whole Feed Key into its field if you are not sure the key in n8n is the right one. The Feed's last call then shows `changed`.

Later, to add a Metric, nobody opens n8n: add the Feed under the Metric's **Who submits**, type its figure, and the next run files it. Only when you change the schedule do you download the file again.

Then follow the CRM's page, compare the first figures with your CRM's own report, and activate the workflow.

## What n8n keeps

By default n8n may save each run with everything its nodes received, and whoever may open the workflow can read it there. Decide this before you activate the workflow, above all for Pipedrive:

- In the workflow's **Settings**, set **Save successful production executions** and **Save manual executions** to not save. Set **Save failed production executions** the same way if you can do without the details of a failed run.
- Or have n8n delete old runs after a few days (self-hosted n8n: `EXECUTIONS_DATA_PRUNE` and `EXECUTIONS_DATA_MAX_AGE`), and delete the runs you made while trying it.

## What happens in Ziffr

- A Feed is never asked for a value. If the period's value is still missing after the Due Date, the Pack's Workflow tells the Metric's owner and names the Feed.
- The first value for the period that just ended is an [Import](../../GLOSSARY.md): it is recorded **without the Unusual Value check**, so the Pack's 25 % mark does not apply to it.
- Under a Workflow whose Approver approves **every value**, as in the Pack, it still waits for that approval.
- A locked period takes no value: it goes to the Metric's owner as a proposed Correction.
- A value Ziffr refuses fails the run, so n8n shows it.

## Limits of all five

- **Read only.** The templates never write to the CRM.
- **Only recent periods are filled.** A run takes the last ended period (and, with `lookback`, a few earlier ones). For history, type or [paste](../user-guide/10-metrics.md#paste-values-from-a-spreadsheet) it.
- **All pipelines count together.** To count one, add a filter to the read nodes in n8n.
- **Look at the first run's figures yourself** and compare them with the CRM's own report. A permission that hides some deals gives a sum that is too low, and nothing can tell.
- **CRMs change their APIs.** If a read is refused, import the template again from this repository or report it.
