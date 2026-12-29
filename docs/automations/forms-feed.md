# Forms to Ziffr (guide for a Google Form or a Microsoft Form)

With this guide, people type a number into a short Google Form or Microsoft Form, and it arrives in Ziffr as the value of a Metric. The form saves the answer in its response sheet, and the [Google Sheets](google-sheets-feed.md) or [Microsoft Excel](excel-feed.md) template sends it on every day, with no code.

If you want Ziffr to count or average many answers (a survey score, the number of sign-ups), use [Google Forms to Ziffr](google-forms-feed.md) instead.

**Tried against a real Google or Microsoft account:** no, not yet. The steps follow the vendors' help pages (linked below) and the templates' code. Check each one on your first try and tell us where it differs.

**Ready-made form:** there is no shared Google Form or Microsoft Form to copy yet (a link to one would be public, and none has been built and tried on a real account). Making your own takes about ten minutes.

This guide starts from the beginning, also if you have never used n8n. The n8n set-up itself is in the guide of the template you choose.

## Make the form

Make a form with these questions ([Google Forms help](https://support.google.com/docs/answer/2917686), [Microsoft Forms and Excel workbooks](https://support.microsoft.com/en-us/Forms/microsoft-forms-and-excel-workbooks)):

| Question | Type | Rules |
|---|---|---|
| **Which figure is this?** | A choice | Write each choice exactly as the Metric's slug: small letters, digits and hyphens, for example `headcount` or `absence-rate`. You find the slug on the Metric's page under **Settings**, in the row **Name in Feeds and the API**. |
| **The number** | A short answer that must be a number (Google: **Response validation**, **Number**; Microsoft: the **Restrictions** setting of a text question) | A plain number: no percent sign, unit or thousands separator. |
| **The first day of the period** (optional) | A date | Empty means the current period. To fill a past month, give its first day. |

For a form that feeds one Metric only, leave out the first question. You type the slug into the helper tab once instead.

Do not ask who answers, and turn off collecting email addresses and names if you can. Send counts and amounts only: never put names or email addresses in a Metric.

Example: Northwind's HR lead makes a form with the choices `headcount` and `absence-rate`. On 1 December she picks `headcount`, types `48` and picks 1 November, and November's Headcount is 48.

Before the form's numbers can arrive, [create a Feed in Ziffr](README.md#set-up-a-feed-in-ziffr) at [app.ziffr.net/connectors/coming-in/feeds](https://app.ziffr.net/connectors/coming-in/feeds) and add it under **Who submits** of each Metric the form names.

## Send a Google Form's answers

The template expects three columns named `metric`, `value` and `period`. You add them on a second tab, the **helper tab**, which copies every answer.

1. In Google Forms, open the form's **Responses** tab and choose **Link to Sheets**. Google makes a spreadsheet with one column per question and a time stamp column. The tab is usually called `Form responses 1`; check the name in your sheet (Google's help page does not describe the layout in detail).
2. In that spreadsheet add a tab named `For Ziffr`. In `A1`, `B1` and `C1` type `metric`, `value`, `period`.
3. In `A2` paste the formula below. Change `B`, `C` and `D` if your question columns have other letters (here `A` is the time stamp, `B` the figure, `C` the number, `D` the period).

   ```
   =ARRAYFORMULA(IF('Form responses 1'!B2:B="","",'Form responses 1'!B2:B))
   ```

   In `B2`:

   ```
   =ARRAYFORMULA(IF('Form responses 1'!C2:C="","",VALUE('Form responses 1'!C2:C)))
   ```

   In `C2`:

   ```
   =ARRAYFORMULA(IF('Form responses 1'!D2:D="","",TEXT('Form responses 1'!D2:D,"yyyy-mm-dd")))
   ```

   For a form for one Metric, put the slug in quotes in `A2` in place of the first formula: `=ARRAYFORMULA(IF('Form responses 1'!C2:C="","","headcount"))`.
4. Send a test answer and open `For Ziffr`. Each answer is one row with the slug, a number and a day such as `2026-11-01`. Fix what looks odd before you go on.
5. Follow the [Google Sheets template's set-up](google-sheets-feed.md#set-up). In the **Settings** node give the spreadsheet's id and the tab name `For Ziffr`.

## Send a Microsoft Form's answers

1. In Microsoft Forms, open the form's **Responses** tab and choose **Open results in Excel**. Microsoft keeps the workbook in OneDrive (for a group form, in SharePoint), and it shows the latest answers each time you open it. Send a test answer and check that it appears.
2. In the workbook, find the table with the answers: one column per question, plus columns Microsoft adds (such as an id and the start and completion times). Note the table's name under **Table Design**.
3. Add a sheet `For Ziffr`. In `A1:C1` type `metric`, `value`, `period`. Select `A1:C501`, choose **Insert**, **Table** (with headers), and name the table `ForZiffr` under **Table Design**.
4. Type these formulas in row 2 and fill them down all 500 rows. Change `Table1` and the question names to yours.

   ```
   A2: =IFERROR(IF(INDEX(Table1[Which figure is this?],ROW()-1)="","",INDEX(Table1[Which figure is this?],ROW()-1)),"")
   B2: =IFERROR(IF(INDEX(Table1[The number],ROW()-1)="","",VALUE(INDEX(Table1[The number],ROW()-1))),"")
   C2: =IFERROR(IF(INDEX(Table1[The first day],ROW()-1)="","",IF(ISNUMBER(INDEX(Table1[The first day],ROW()-1)),TEXT(INDEX(Table1[The first day],ROW()-1),"yyyy-mm-dd"),INDEX(Table1[The first day],ROW()-1))),"")
   ```

   `ROW()-1` is the row number without the header row. For a form for one Metric, type the slug in quotes in `A2` in place of the first formula.
5. Check the new table: each answer is a row with the slug, a number and a day. Rows with no answer stay empty and are ignored.
6. Follow the [Excel template's set-up](excel-feed.md#set-up). In the **Settings** node give the workbook, the sheet `For Ziffr` and the table `ForZiffr`. The workbook must stay on OneDrive or SharePoint.

## Copy a form for a colleague

- **Google Forms:** choose **More** (the three dots), **Make a copy**. Link the copy to a new spreadsheet and add the helper tab again (a copy starts with no answers).
- **Microsoft Forms:** use **Duplicate** on the form's card in **My forms**, open its results in Excel and make the helper sheet again.

## When a row is refused

- The template skips a row Ziffr would refuse (the slug is not written as a slug, the value is not a number, the period is not a day, or the same Metric and period appear twice). The run's output in n8n names the row number and the reason; the header row of the helper counts as row 1. Fix the answer in the form's response sheet and the helper follows.
- If Ziffr itself refuses a value (for example, the Feed may not fill that Metric), n8n shows the run as failed.

## Limits and sharing

| Point | What to know |
|---|---|
| Rows | At most 500 are sent in one run; the rest are skipped. Start a new response sheet when the old one is full. |
| Rows stay in the sheet | Each run sends them again. A past period that already has a value keeps it. For the current period, a Feed that updates as State counts the same figure once; a changed figure takes the place of the one this Feed sent before, also for a Metric whose values add up or are all kept. Other people's values stay. Keep to one answer per period. |
| Who can send | Anyone who can fill in the form can send a number to your Metric. Limit the form to the right people, for example your organisation's accounts. |
| Who can change | Anyone who can edit the response sheet can change a value. Share it as you would share the numbers. |
| Changing the form | You may rename questions, but if you add, remove or reorder them, check the helper formulas. |

## Why a helper tab

A form's response sheet names its columns after the questions and adds a time stamp. Renaming those headings is not safe: a renamed heading, a date shown in your country's style or a number kept as text can break a row without telling anyone. The helper tab copies each answer into exactly the form the template expects.

## Related

- [Google Sheets template](google-sheets-feed.md) and [Microsoft Excel template](excel-feed.md): what happens to a value once it arrives.
- [Google Forms to Ziffr](google-forms-feed.md): counts, averages and shares from many answers.
- [All Automation Templates](README.md)
