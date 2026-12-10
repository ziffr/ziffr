# Forms to Ziffr (guide for a Google Form or a Microsoft Form)

A form people already know, with no code: someone fills in a short form, the form saves the answer in its response sheet, and the [Google Sheets](google-sheets-feed.md) or [Microsoft Excel](excel-feed.md) template sends it to Ziffr every day as the value of a Metric. This guide is for someone who has never used n8n; the one-time n8n set-up is in the guide of the template you choose, and this page says what to do before it.

**Tried against a real Google or Microsoft account:** no, not yet. The steps follow the vendors' help pages (linked below) and the templates' code. Check each one on your first try and tell us where it differs.

**Ready-made copies:** there is no shared Google Form or Microsoft Form file yet. A link to a file we own would be public, and nobody has built and tried one on a real account. Until then, the steps below take about ten minutes. Never put names or email addresses in a Metric: send counts and amounts only.

## Can the templates read a form's sheet as it is?

Not safely. A form's response sheet has one column per question, named after the question, and a time stamp column. The templates look for the columns `metric`, `value` and `period`. You could rename the headings to those words, but a renamed heading, a date shown in your country's style and a number kept as text each break a row without telling anyone. So the templates are not changed. Instead, you add a small **helper tab** to the same file. It copies each answer into three columns called `metric`, `value` and `period`, in the form the templates expect, and you point the template at that tab. Whoever edits the form can rename questions freely; only the helper tab's formulas follow them.

## The form

Make a form with these questions (vendor help: [Google Forms](https://support.google.com/docs/answer/2917686), [Microsoft Forms and Excel workbooks](https://support.microsoft.com/en-us/Forms/microsoft-forms-and-excel-workbooks)):

1. **Which figure is this?** A choice. Write each choice exactly as the Metric's slug as Ziffr shows it in the Metric's address (`headcount`, `monthly-absence`): small letters, digits and hyphens. Or make one form for one Metric and skip this question; then you type the slug into the helper tab once (see below).
2. **The number.** A short answer that must be a number (Google: **Response validation → Number**; Microsoft: the **Restrictions** setting of a text question). Plain number only: no percent sign, unit or thousands separator.
3. **The first day of the period (optional).** A date question. Leave it empty for the current period; give the first day of a past month to fill that month.

Do not ask who answers. Turn off collecting email addresses and names if you can.

## Google Forms

1. In Google Forms, open the form's **Responses** tab and choose **Link to Sheets**. Google makes a spreadsheet and fills it with answers; in it you should see a column for each question and a time stamp column. The tab is usually called `Form responses 1`; check the name in your sheet. Google's page on [responses in a sheet](https://support.google.com/docs/answer/2917686) does not describe the layout in detail, so look at your own sheet.
2. In that spreadsheet add a tab named `For Ziffr`. In `A1`, `B1` and `C1` type `metric`, `value`, `period`.
3. In `A2` paste this (change `B`, `C`, `D` if your question columns are other letters: here `A` is the time stamp, `B` the figure, `C` the number, `D` the period):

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
4. Open `For Ziffr` and look at it: each answer is one row, with the slug, a number and a day like `2026-10-01`. Fix what is odd before going on.
5. Follow the [Google Sheets template's set-up](google-sheets-feed.md#set-up). In the **Settings** node give the spreadsheet's id and the tab name `For Ziffr`.

To copy the form for a colleague: in Google Forms choose **More (the three dots) → Make a copy**, then link the copy to its own new spreadsheet and add the helper tab again (a copy starts with no data).

## Microsoft Forms

1. In Microsoft Forms, open the form's **Responses** tab and choose **Open results in Excel**. Microsoft keeps the workbook in OneDrive (for a group form, in SharePoint) and says you see the latest answers each time you open it again: see [Microsoft Forms and Excel workbooks](https://support.microsoft.com/en-us/Forms/microsoft-forms-and-excel-workbooks). Send a test answer and check it appears before you rely on it.
2. In the workbook, find the table with the answers. It has one column per question, plus columns Microsoft adds (such as an id and the start and completion times). Note the table's name (**Table Design**).
3. Add a new sheet `For Ziffr`. In `A1:C1` type `metric`, `value`, `period`, then select `A1:C501` and use **Insert → Table** (with headers). Name the table `ForZiffr` in **Table Design**.
4. In `A2` type the formulas below and fill them down all 500 rows. Change `Table1` and the question names to yours:

   ```
   A2: =IFERROR(IF(INDEX(Table1[Which figure is this?],ROW()-1)="","",INDEX(Table1[Which figure is this?],ROW()-1)),"")
   B2: =IFERROR(IF(INDEX(Table1[The number],ROW()-1)="","",VALUE(INDEX(Table1[The number],ROW()-1))),"")
   C2: =IFERROR(IF(INDEX(Table1[The first day],ROW()-1)="","",IF(ISNUMBER(INDEX(Table1[The first day],ROW()-1)),TEXT(INDEX(Table1[The first day],ROW()-1),"yyyy-mm-dd"),INDEX(Table1[The first day],ROW()-1))),"")
   ```

   `ROW()-1` is the row number minus the header row. For a form for one Metric, type the slug in quotes in `A2` in place of the first formula.
5. Look at the new table: each answer is a row with the slug, a number and a day. Rows with no answer stay empty and are ignored.
6. Follow the [Excel template's set-up](excel-feed.md#set-up). In the **Settings** node give the workbook, the sheet `For Ziffr` and the table `ForZiffr`. The workbook must stay on OneDrive or SharePoint.

To copy the form for a colleague: in Microsoft Forms use **Duplicate** on the form's card in **My forms**, then open its results in Excel and make the helper sheet again.

## When a row is refused

The template skips a row Ziffr would refuse, and its run output names the row number and the reason (a slug that does not exist, a value that is not a number, a period that is not a day, the same Metric and period twice). The row number counts the helper's header as row 1. Fix the answer in the form's response sheet; the helper follows. A value Ziffr refuses (for example, the Metric does not take values from the Feed) fails the run, and n8n shows it as failed.

## Limits

- At most 500 rows are sent in one run; the rest are skipped. Start a new response sheet when the old one is full.
- A row that stays in the sheet is sent again each run. For a past period that already has a value, Ziffr keeps the first; for the current period, a Metric that adds or keeps both values would count it again, so use a Metric that takes the latest value, and keep to one answer per period.
- Anyone who can fill in the form can send a number to your Metric. Share the form only with people who should: limit it to your organisation's accounts in the form's settings.
- Anyone who can edit the response sheet can change a value. Share it as you would share the numbers.
- The helper formulas read the columns they were written for. If you add, remove or reorder questions, check them.
