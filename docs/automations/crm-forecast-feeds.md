# CRM sales forecast templates: what the five have in common

With these five [Automation Templates](../../GLOSSARY.md), sales figures such as won deals and the open pipeline arrive in Ziffr from your CRM without anyone typing them: [HubSpot](hubspot-forecast-feed.md), [Salesforce](salesforce-forecast-feed.md), [Pipedrive](pipedrive-forecast-feed.md), [Attio](attio-forecast-feed.md) and [Zoho CRM](zoho-forecast-feed.md). You import one into your own n8n, which sends the figures through a [Feed](../guides/feeds.md). Ziffr never runs it and never holds your CRM login.

Set up your CRM with its own page, which also says whether the template was ever tried against a real account. This page holds what is the same for all of them.

**Attio works differently:** it sends the figures of the running quarter as they stand now, every day and after a change, to a Feed that updates as State, with more figures (lost, worst case, next quarter, the year). For Attio, the sections below about periods and reruns do not apply: read [its page](attio-forecast-feed.md).

## Set up, the part in Ziffr

You need to be a Workspace Owner or Admin. Each CRM's page gives the same steps with its own names in them.

1. Make the Metrics, in the currency the template adds up. The **Sales forecast** Starter Kit at [app.ziffr.net/settings/starter-kits](https://app.ziffr.net/settings/starter-kits) is one way; your own Metrics of any period work too.
2. Open [app.ziffr.net/connectors/coming-in/feeds](https://app.ziffr.net/connectors/coming-in/feeds) (**Connections**, **Coming in**, **Feeds**). With no Feed yet the form is open; otherwise press **New Feed**. Enter a **Name**, choose **An automation tool (n8n, Make, Zapier)** under **What sends the numbers**, tick the Metrics it fills and type a figure for each (see [The figures](#the-figures)). Set **How often it runs**, tick **Create a key now and show it once** and press **Create Feed**. Copy the key: Ziffr shows it only once.
3. Press **Download the file for your tool**. The file holds your Ziffr address, the schedule and an empty credential called **Ziffr Feed Key: ** and your Feed's name. Nothing secret is in it.
4. In n8n choose **Workflows**, **Import from file**. Open the credential and paste `Bearer`, a space and your Feed Key, once. Connect the CRM as its page says, press **Execute workflow**, then switch the workflow on. If your n8n offers **Allowed HTTP Request Domains** on the credential, choose **Specific Domains** and enter your Ziffr's host name only.
5. Back in Ziffr press **Check my setup** under the Feed. It lists every Metric as ready, or says what to open and change. If you are not sure the key in n8n is the right one, paste the whole key into its field. After a successful run the Feed's last call shows `changed`.
6. Compare the first figures with your CRM's own report.

To add a Metric later, you do not open n8n: add the Feed under the Metric's **Who submits**, type its figure, and the next run sends it. Only after changing the schedule do you download the file again (**Download the file again**) and import it again.

Example: Northwind's monthly Metric "Closed-won value" gets the figure `closed`. The first run in December sends the value of the deals won from 1 to 30 November.

## The figures

A **Feed figure** is a short text that tells the template what a Metric takes. You set it on the Metric's page under **Who submits**, in the line of your Feed, in the field **Figure** (or while making the Feed). A text the template does not know is skipped and named in the run's report.

| Figure text | What is added up |
|---|---|
| `closed-qtd` | Closed this quarter: deals won since the quarter began, up to the end of the period. A week spanning two quarters counts for the one it starts in. |
| `closed` | Deals won within the Metric's own period. |
| `pipeline-qtd` | Pipeline value: open deals that can still close this quarter, those in Commit included. Salesforce: without the forecast category **Omitted**. |
| `pipeline` | All open deals as they stand now, whatever their close date. Salesforce: without the forecast category **Omitted**. |
| `commit-qtd` (HubSpot, Salesforce) | `closed-qtd` plus the open deals in the forecast category **Commit** closing by the quarter's end. |
| `best-case-qtd` (HubSpot), `bestcase-qtd` (Salesforce) | `closed-qtd` plus the open deals in **Commit**, **Best case** and **Most likely** closing by the quarter's end. |
| `commit`, `best-case` (Salesforce `bestcase`) | Deals won in the Metric's own period, plus **all** open deals of those categories. |

Won deals are not in either pipeline figure. Watch the spelling: HubSpot takes `best-case`, Salesforce takes `bestcase`. Pipedrive and Zoho CRM offer the `closed` and `pipeline` figures only. Attio has its own names and definitions.

**Which to take.** For a weekly Metric that counts since the quarter began, such as **Closed this quarter** in the Sales forecast Pack, use `-qtd`; the Pack's weekly Metrics take it. For a Metric counting each period by itself, leave it off (`closed` on a quarterly Metric gives the quarter's total once the quarter has ended). The older settings (`closedMetric` and so on) count closed, pipeline, commit and best case quarter to date for a weekly Metric. With `-qtd`, open deals are those with a close date no later than the quarter's end, as the Pack's definitions say; later ones are left out. An open deal without a close date is left out of the `-qtd` figures, and the run's report says how many.

In the Starter Kit, **Commit** is the call each salesperson makes. A figure from the CRM replaces that call with what the deals' forecast categories say, so ask for it only if that is how your team calls its quarter. The team's figures in the Starter Kit are [Totals](../user-guide/12-managing-metrics.md#adding-up-metrics-a-total), which take no values: give figures to the salespeople's Metrics only. The calculated Metrics need nothing.

## Each salesperson's own figures

Name the person in the figure: `closed-qtd:owner=1234567` (their CRM user id). The first run lists the ids that have deals in its output, which is how you find one.

- A figure with `owner=` can be typed only by an **Owner or Admin**, because a Feed Key sees every person's data. A Metric Editor asks one of them.
- A figure for the whole team, such as `closed-qtd`, can be set by the Metric's owner or an Editor.
- If your team figure is a Total of the salespeople's Metrics, give the team Metric no figure. The Total then counts only salespeople who have Metrics; the run's output lists the ids of other deal owners.
- A team Metric with the figure `closed-qtd` adds up **all** deals.
- One Feed fills at most 100 Metrics with these templates (with four figures each: the team and 24 salespeople). For more, import the template again with a second Feed.

**The older way still works.** The node **Owners** in n8n holds a table, empty as shipped, that maps a CRM owner to that person's Metrics by slug. A Metric without a figure is looked up there, and in the older settings (`closedMetric`, `pipelineMetric` and so on):

```js
const OWNERS = [
  { owner: '1234567', closed: 'closed-this-quarter-ana', pipeline: 'pipeline-value-ana', commit: 'commit-ana' },
  { owner: '7654321', closed: 'closed-this-quarter-ben', pipeline: 'pipeline-value-ben' },
];
```

A Metric's slug is shown on its page under **Settings** as **Name in Feeds and the API**, with a **Copy** button. A figure you leave out is not sent.

## When it runs and which period it fills

- **The schedule** is the Feed's **How often it runs**: every hour, every day, every few days or on chosen weekdays, at a time and in a time zone. It is once a day at 06:00 until you change it. A file taken from these docs runs once a day.
- **One flow fills any period.** On each run the template asks Ziffr which Metrics the Feed fills and which periods already have a value. It fills the last ended period of each that is still empty: a weekly Metric on the first run after the week, a monthly one after the month ends. Quarters and years count from the month your Workspace's year starts in. Days are read in the time zone of the setting `timeZone` (such as `Europe/Berlin`).
- **Looking back.** The setting `lookback` (1 as shipped) lets a run also fill earlier empty periods, newest first. Older history you type or [paste](../user-guide/11-adding-values.md#paste-values-from-a-spreadsheet).
- **Won deals** can be asked for any ended period, so they are exact however late the run is.
- **The pipeline** cannot be read for the past: a CRM only says what it is now. In the first two days after a period ended (the setting `closingDays`) today's figure is filed as usual. Later it is still filed, so the period is not left empty, and the run's report in n8n says it was late.
- **Value Notes for late figures.** The template sends a note such as "Approximate: filed 4 days late, read as it stood on 17 Dec" with a late figure, and Ziffr keeps it on the period's page. A run that sends the same figure again writes nothing, so it adds no note.
- Open deals dated before the quarter are in the pipeline when open now. A deal without a close date counts in no closed figure.

## No value is not 0

- A 0 is sent when the CRM showed deals and a figure's own deals add up to nothing (for example, nothing won yet).
- When the CRM showed **no deal at all**, for the team or for one owner in the table, nothing is sent for them. That is usually a missing permission or a wrong id. The run's output says so, and a run with nothing at all to send is shown as failed.
- A deal without an amount counts as 0, and the output says how many there were.

## Reruns and corrections

A period that already has a value is never sent again, whoever filled it, so a rerun overwrites and doubles nothing. To change a figure, including one sent back at Approval, a person who submits the Metric uses **Record a value** and picks the period. A run that neither sends nor skips a Metric for a stated reason fails, so n8n shows it.

If Ziffr refused a batch, it gives the same refusal again for 24 hours, even after you fixed the cause (it remembers the batch's `Idempotency-Key`). The templates add a salt to the key, so a fixed batch goes through on the next run. If you send by hand, change the batch or wait. **Check my setup** says so when the last call was refused.

## What happens in Ziffr

- A Feed is never asked for a value. If a period's value is still missing after the Due Date, the Starter Kit's Workflow tells the Metric's owner and names the Feed.
- The first value for a period that just ended is an [Import](../../GLOSSARY.md): it is recorded **without the Unusual Value check**, so the Starter Kit's 25 % mark does not apply to it.
- Under a Workflow whose Approver approves **every value**, as in the Starter Kit, it still waits for that Approval.
- A locked period takes no value; the figure goes to the Metric's owner as a proposed Correction.
- A value Ziffr refuses fails the run, so n8n shows it.

## What is read, and what is sent

Only a Metric's slug, the period and a number go to Ziffr: no deal, company, contact, name or email. The CRM is only read. Figures are worked out from amounts, owner ids and, to choose what counts, each deal's state, dates, currency and forecast category. Owner ids stay in n8n and in your Feed's figure texts.

**What n8n receives from the CRM can be more than the figures need:**

| CRM | What reaches your n8n |
|---|---|
| HubSpot | For each won deal of the periods asked and each open deal: amounts, currency, owner id and forecast category, with HubSpot's record id and creation and change dates. No name is asked for. |
| Salesforce | Totals and counts for each owner id and forecast category. No single opportunity. |
| Attio | **Whole deals** of the stages you named (its query cannot be cut down): name, company, every attribute. They may hold personal data. The exchange rates service is asked for currency codes only. |
| Pipedrive | **Whole deals** (its list cannot be cut down): title, ids of the person and organisation, custom fields and the rest. They may hold personal data. |
| Zoho CRM | Totals and counts for each owner id (and currency, if you name one). No single deal. |

## What n8n keeps

By default n8n may save each run with everything its nodes received, and whoever may open the workflow can read it there. Decide this before you switch the workflow on, above all for Pipedrive:

- In the workflow's **Settings**, set **Save successful production executions** and **Save manual executions** to not save. Do the same for **Save failed production executions** if you can do without the details of a failed run.
- Or let n8n delete old runs after a few days (self-hosted: `EXECUTIONS_DATA_PRUNE` and `EXECUTIONS_DATA_MAX_AGE`), and delete the runs you made while trying it.

## Limits of all five

- The templates never write to the CRM.
- Only recent periods are filled (the last ended one, plus `lookback`).
- All pipelines count together. To count one, add a filter to the read nodes in n8n.
- A permission that hides some deals gives a sum that is too low, and nothing can tell. Compare the first run with your CRM's own report.
- CRMs change their APIs. If a read is refused, import the template again from this repository or report it.

## Add a figure to a template (for consultants)

The templates look each figure up in one table. To add one, for example "deals lost in the period", change the source in the repository, test, regenerate, import the new file next to the old flow in n8n, compare the figures and switch when they match.

| Template | Where to add it |
|---|---|
| HubSpot | In the node **Pick periods**, an entry in the table `FIGURES` (name, `range` or `snapshot`, allowed keys such as `owner` with a pattern of digits). Make sure **Questions** reads what it needs, and add the line in **Figures** that turns the deals into a number. |
| Salesforce | In **Pick periods**, an entry in `FIGURES` (the name matched exactly, capitals too, `range` or `snapshot`, keys such as `owner` with a pattern of letters and digits). Add the SOQL in **Questions** and the function in **Figures**; **Read totals** runs one request per question. |
| Zoho CRM | In **Pick periods**, an entry in `FIGURES`, the query in **Questions** and the function in **Figures**. Add a read node only if the query differs from the ones there. |
| Pipedrive | In `scripts/automation-templates/generate.mjs` an entry in `PIPEDRIVE_FIGURES`; in `code/pipedrive-questions.js` what must be read, and in `code/pipedrive-figures.js` the code that makes the number. Add a read node only for another list. An unknown name must stop the run, never fall back to an empty entry. |
| Attio | Add the name to `FIGURES` in `code/attio-figures.js` and in `code/attio-period.js` (which checks the Metric's period), and the number to `figuresOf`. **Check my setup** reads the same list (`templateFigureNames`). A figure may be narrowed to one person (`closedWon:owner=<Attio member id>`). Attio rebuilds the running quarter each run, so there is no `range` or `snapshot`. |

A range figure is read for the period's own days, a snapshot figure as it stands now. Then:

1. Run `pnpm --filter @ziffr/core exec vitest run src/automation-templates.test.ts src/crm-feed-templates.test.ts` and add a case for your figure to that CRM's describe block (for Pipedrive also one for an id that is only a prefix of another).
2. Run `node scripts/automation-templates/generate.mjs`.

Match ids whole and as written (`String(owner_id) === owner`): never lower-case, cut or prefix-match one. Figure text is data: only digits (Salesforce: letters and digits; Attio: letters, digits and hyphens) for ids and listed names are allowed, and any other text is skipped and never reaches a query. In Attio, two Metrics with the same figure stop the run, and a Metric already named in the Settings or **Owners** is left to them.

## Related

- [Feeds](../guides/feeds.md)
- [All Automation Templates](README.md)
