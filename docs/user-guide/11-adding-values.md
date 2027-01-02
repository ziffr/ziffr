<!-- part: Numbers -->
<!-- screens: apps/web/src/app/paste-values/**, apps/web/src/app/send/**, apps/web/src/app/submit/**, apps/web/src/app/metrics/new/from-file/** -->
<!-- covers: packages/core/src/paste-*.ts, packages/core/src/metrics-from-file*.ts, packages/core/src/undo-*.ts, packages/core/src/capture*.ts, packages/core/src/reply-*.ts, packages/core/src/prompt-reply.ts, packages/core/src/form-*.ts, packages/core/src/combined-form.ts; terms: Submitter, Period, Lock, Correction, Quick add -->
# Getting values in

Here you send numbers to your Metrics: by replying to a request, through a form link, unasked, or many at once from a spreadsheet. You can also take a value back, fill one in for a colleague, and see what happens when a period is Locked.

You can send a value only for a **Metric** you are named for under **Who submits**, and that applies to Owners too. Every way runs the same checks: how the Metric makes a period's value (its **In-period Aggregation**), Locks, the Unusual Value check and Approvals.

Signed in, the shortest way is **Record a value** on the Metric's page: choose the **Period**, type the **Value** and press **Record the value**.

## Answering by reply

When Ziffr asks you for a number, you can answer where the message arrived: reply to the email, reply in the thread of the Slack message, or reply to the Telegram message.

1. Open the request, for example "Revenue for October".
2. Reply with the number, such as `84000`.
3. If something is behind the number, write it on the lines below. This is the **Value Note**, and everyone who sees the Metric can read it. So are words on the same line that you label, as in "42. Note: includes one big order".
4. Send. Ziffr answers with what it recorded. Each answer by mail names the Metric and the period.

**Example.** Mia Hartmann of Northwind is asked for October's Revenue. She replies "84000" and on the next line "Two large orders came in late". Ziffr records 84,000 € with that note.

In an email, the note ends at the first empty line, at a closing such as "Best regards" or at your signature. Quoted text is left out. A note has at most 1,000 characters. A longer one is cut, and Ziffr says so. Words without a number record nothing.

Where a number only stands in a sentence, Ziffr records nothing and asks "Did you mean 42?". Reply "yes" or send the number alone. See [how Ziffr reads a number](06-connecting.md#how-ziffr-reads-a-number-you-send).

### Reply for several numbers

1. Write one line for each number, with its number from the message or the Metric's full name, such as `1: 45`.
2. Put a note for a number on the line below it.

Plain numbers without "1:" are taken in order only when you send exactly one for every number the message listed. Numbers that were answered meanwhile or are no longer asked are skipped, and Ziffr says so. With any other count, nothing is recorded and Ziffr asks which number is which. Ziffr answers with what it recorded and what is still open. Where only a number came, the answer may end with [a question for a note](10-metrics.md#asking-for-a-note).

### Reply again

Once your value for the period is in, by whichever way you sent it, a new reply works like this:

| Your reply | What Ziffr does |
| --- | --- |
| A number alone ("47", "47 €", "October: 47", "1: 47", "Correction: 47"), or a Breakdown | Records it as a new value, by the In-period Aggregation. Lines below it are its note |
| "thanks", "no" or "-" alone | Saves nothing |
| Anything else, also words with numbers ("actually 47") | Saves it as your note and keeps your value. A second note replaces the first. Ziffr confirms it and quotes your note |
| Words that could mean several of the numbers | Saves nothing and asks which one. Put its number in front, such as "2: late order" |

When such a note holds exactly one other number, Ziffr asks: "Saved as your note: “actually 47, one order came in late.” Your value is still 45. To change it to 47, reply yes." Reply **yes** (or "ja" and the like, in your Workspace's Answer Languages) in the same place as your next reply, and 47 is recorded with your words as its note. By email, answer the message that asked you. A "yes" to an older message changes nothing.

- On a Metric that adds up, averages, takes the lowest or highest, or keeps all values, the words say "to add 47" or "to record 47 as well".
- In a Locked period they say "to propose 47 as a correction".
- On a Metric that refuses a second value there is no offer. With several numbers Ziffr says "To change the value, send the number alone."
- The offer ends with any other reply, when the value changes some other way, or when the note is removed. "ok" and "thanks" are not a yes, and a yes never approves anything.

### Limits for replies

- Replies are taken for 30 days, only from the person the message went to, and only while they are still asked.
- Ziffr takes up to 20 replies to one message, and 2 more for each number of a combined one, at most 60.
- Automatic replies such as out-of-office notes are never read.
- A reply by email that nobody vouched for is [held until you confirm it](14-actions.md#replying-from-outside-ziffr). The page lists what it would record and the note it would save, with a second button for an offered change. Ziffr emails you a link to it, which stops working after 48 hours.
- An email reply from another address than the one Ziffr wrote to records nothing. While something is still awaited (a value, a question, a task or an approval), Ziffr emails the address it wrote to, once a day at most, with the subject "Your reply was not recorded". If your email provider has confirmed that the reply really came from the other address, and the reply is new, was sent to the reply address alone with no copy to anyone else and does not look automatic, Ziffr also sends that address a short answer: nothing was recorded, send it again from the account that received the message. That answer names no person, address, Workspace or Metric and has no link. For a question or task, the person asked and whoever asked also see "A reply came by email from another address and was not recorded" in Ziffr; the person asked sees their own address there. Nobody gets an email in the Nordwind Workspace, and none goes to your own address if you stopped Ziffr emails.

## The personal form link

Each Submitter, whether a person or a Contact, has a personal form link for each Metric they send. It arrives with the first request and with every **Prompt**, and it opens without signing in. The link says who is sending, so anyone who has it can submit. Keep it to yourself.

1. Open the link from your request.
2. Check the period under **For**.
3. Type the value, written as you would write it.
4. To add detail, choose **Add a breakdown (optional)**, or write in **Note (optional)** (on a phone, **Add a note**).
5. Press **Submit**. A **Thank you** screen says what happened.

**Example.** Greta Lund, Northwind's outside bookkeeper, has no login. She opens the link in her email, sees **Cash balance** with the period already chosen, types the figure and presses **Submit**.

The **Thank you** screen says whether the value was recorded, added up, replaced, refused because the period already has one, or sent to the Metric Owner because the period is Locked. Where the Metric has a Workflow, it also says what the Workflow does next, such as asking for Approval, without giving a reason or naming who is asked. It shows your note and **You can close this tab.** **Change it** brings the form back. After a value for an earlier period that the form no longer offers, the button reads **Send another value**. Reloading the page, or adding words to its address, shows the empty form again.

If Ziffr cannot read what you typed, the reason appears under the field, such as "Type a number, such as 88 or 1,250." The example follows your Workspace's number style. Your text stays in the field, so you can correct it. A refusal never shows the **Thank you** screen.

### What the form shows

- "Hi …, please report", the Metric's name and its description. **How it is defined** is only for the people the Metric is shared with, so it is not on the form.
- **For**: the period your value is recorded for. With no request waiting, it is the period running today in the Workspace's time zone. If that period already has a value, the form says what a new one does, such as "already has 84,000 · a new value replaces it".
- **Already answered on** (Slack, Telegram or email), when you answered the request for the running period another way. A new value still follows the In-period Aggregation.
- **Open metric** at the bottom, for people who may sign in and see the Metric.

The page takes the look of the Workspace's team default Theme: logo and name, colours, fonts (or the team default [Fonts](20-decks-and-themes.md#the-app-content-page)) and footer line. If the Theme's accent is too pale to read, Ziffr uses a darker shade.

### Add a breakdown or a note

**Add a breakdown (optional)** opens the **Breakdown** field. Paste two columns from a spreadsheet, one row per line, such as country and revenue, or choose **Load a CSV file**. A third column headed **Parent** (or **Eltern**) holding another row's name makes the row a part of it. Leave the cell empty for a top row. Without that heading a third cell is read as usual. A CSV file may use commas. Ziffr says how many rows it read, in your Workspace's number style. If you leave the value empty, it becomes the sum of the rows. If both differ, the value you typed counts.

A note is saved with the value. A note that cannot be saved never undoes the value. The form says so and keeps your words.

An assistant or program connected to Ziffr can do the same. With **Read metrics** it reads each value with its notes. With **Submit values** it can add a note to a value that is already there. An assistant may ask you why after you give it a value. It asks only as the Metric's **Ask for a note** setting says.

### While a request waits

A form link records the current period or one you were asked for. A Workflow usually asks for the period that has just ended, so until you answer, your link records that period, as a reply does.

- **For** is then a list of every period you were asked for that still waits, newest first, plus the running period, marked such as **this week**. It starts at the newest period asked for. Choose another before you press **Submit**. If only the running period was asked for, there is no list and **For** says "(asked for)".
- A period waits while Ziffr asked this link for it, you have not answered, and its value is still due. A period stops waiting when a value is in (also from another Submitter, and a value sent back at Approval counts as in), when its Due Date is more than 90 days ago, or, for a Metric without a Workflow, when it is older than the last ended period.
- A waiting period is never shown with a value. A Locked one is listed too, and what you send goes to the Metric Owner as a proposed Correction.
- After you record a value for a waiting period and choose **Change it** or return, **For** moves to the next waiting period or back to the running one. Check it before you send again.
- The form records only the period under **For**. If your text names another period, such as "September 5", nothing is recorded and the form says so.
- If a period stopped waiting while the form was open, nothing is recorded and the form asks you to check **For**.
- A Stand-in's link lists the periods the Stand-in was asked for in that person's place.
- For any other period, sign in and use **Record a value** on the Metric's page.

### On a phone

On a phone (under 640 px wide) the link opens a shorter screen: the Metric's name, the period, one large number field and **Submit**.

If you are also signed in, the link is your own and the Workspace you have open is the link's, the screen adds:

- **Last value** with its period: the newest value before the chosen period, if Record a value lists one.
- On the **Thank you** screen, **Next: …** with your most overdue value still due (from your **Schedule**), or "No other value of yours is due now." It opens that value's screen with **For** set to that period.

Anyone else who has the link sees only what the form shows.

### Connect a chat app from the form

A Contact can connect Telegram from the form where the Workspace has Telegram on. Members connect signed in, on [Connections](06-connecting.md).

1. Choose **Connect Telegram**, then **Open Telegram**. The link opens Ziffr's Telegram bot and is valid for ten minutes. Tap **Start**.
2. The bot answers with a four-digit number. Ziffr sends an email with the subject **Confirm Telegram for Ziffr** to the address the Workspace keeps for you, with the Telegram account's name. The number is not in the email.
3. If you started this yourself, open the link in the email within 30 minutes, type the number your own Telegram chat shows and choose **Confirm**. Never type a number someone else gave you. If you did not start it, ignore the email. Nothing is connected.

Until you confirm, Ziffr sends that account nothing and takes no answer from it. Afterwards requests also reach you in Telegram, the form says you are connected, and Ziffr emails you. The link works once and stops after three wrong numbers. Starting again ends the earlier link. Ziffr sends at most three of these emails an hour and five a day. You get this email even if you stopped requests by email. The form cannot connect Telegram, and says who can help, when the Workspace has no email address for you, when this Ziffr sends no email, or in a trial (which sends nothing to Contacts).

To stop, send `/stop` to the bot. Only then can the form connect another account. A form cannot disconnect.

Where the Workspace has [Microsoft Teams](27-connections-and-data.md#microsoft-teams) connected, the form also offers **Link my Teams account** to a Contact: send the Ziffr app the `link` message shown, then confirm from the email with the number the app shows. Removing the Ziffr app in Teams disconnects the account.

### Who can use a form link

A Stand-in's link works only while they stand in, only for the periods they were asked about, and says whom they answer for. A Feed has no form link and sends with its Feed Key. In the demo, a personal form link of a Metric the demo came with opens only in a demo visit, and a Metric you made there has none to open for anyone else. The form works only when the web form is one of the Metric's Sources. In the demo, the link of a Metric the demo came with opens only in a demo visit.

## Sending a value unasked

You can send a value at any time without being asked (**Quick add**). Write the Metric's name or Other Name and the value, such as "Calories 900".

1. Open **Send a value** (a button on the **Schedule**, or a shortcut of the installed app).
2. Type the name and value in **Your value** and press **Send**.
3. Ziffr records it and says what it recorded, with **Undo**. Where unsure, it asks which you mean.

**Example.** Jonas Brandt, Northwind's support lead, types "Support tickets 132" and gets the answer with the recorded value and **Undo**.

**Your Metrics** on the page lists those you send by web form. The same message works in your private chat with the Telegram bot, your direct message with the Ziffr app on Slack (not in a thread), your private chat with the Ziffr app in [Microsoft Teams](27-connections-and-data.md#answering-in-teams), and by email to your own address. You must submit to that Metric and it must take values that way. It also answers your own open request for that period.

- **Chat apps.** The answer shows the new total where you may see it, and choices are buttons. Each app takes up to 10 a minute and 200 a day from you. Nothing is taken from a group or channel, a forwarded or shared message, a message with a file, or a command, and on Telegram and Teams none where your account is connected in two Workspaces that could take it. In Teams, a number alone still answers your request when exactly one request in Teams waits for you.
- **Email.** Get your address from [Your channels](28-your-settings.md#send-a-value-by-email), and write name and value in a new email. The Metric must take email. Ziffr answers with the new total where you may see it and a link to the Metric where you can undo. Where unsure, it names the choices and you send the value again. It takes up to 10 a minute and 200 a day from you.

### Kept messages

A message that records nothing, because no Metric fits or a choice is missing, is kept for you alone for 7 days (at most 50), whichever way you sent it. It waits on **Send a value** under **Kept messages** until you **Finish** or **Discard** it. Once part of it was sent, write only the rest. Under **Remembered choices**, **Remove** makes Ziffr ask again.

### A new Metric for a new word

When a short name and one number, such as "Weight 75", fit no Metric and you may create Metrics, the Telegram bot, the Slack app, the Teams app and the **Send a value** page offer to create one and say what it would be: daily, a plain number without a unit, owned by you, shared with nobody, with you as its only Submitter, and a later value for the same day replaces the earlier one.

Nothing is made until you press **Yes, create it**. Then Ziffr creates the Metric, records the value for today and offers **Undo**. Undo takes the value back and keeps the Metric until you delete it.

- There is no offer for a Guest or a Contact, after a trial, at the Metric limit of a trial or Plan, or when your words name a Metric you submit to or can see.
- A unit ("75 kg"), a day ("yesterday"), a second number or a longer sentence gets no offer either. Create such a Metric in Ziffr.
- The offer is a button on a **Kept message**, so it works once, only for you, while the message is kept. Typing "yes" does nothing. On **Send a value** it is under the answer, and **Finish** on a Kept message shows it again. Email makes no offer.

An assistant connected to Ziffr offers the same when your words fit none of your Metrics, if its access has **Create metrics** besides **Read metrics** and **Submit values**. It asks first and creates only after you say yes. A Metric your assistant creates without a schedule, or adds you to as Submitter, is never asked about: you can enter values, and Ziffr sends nothing. There is no offer for a value with a period, a note or a Breakdown.

On the Metrics page, once a Metric you may see is archived, two filters appear above the list: **In use** and **Archived**, each with its number. **Archived** lists only the Archived Metrics.

## Several numbers in one request

When Ziffr asks for more than one number at the same time and the same way, it sends **one message**, a **Combined Prompt**, with numbered items, periods and Due Dates. It comes from a day's Workflow run, **Run workflows**, **Ask for missing values now** or a set-up from a Starter Kit. **Ask me now**, a new Metric and a new Submitter still ask for one number in its own message.

You can answer by [replying](#answering-by-reply) or on **one page for all of them**:

1. Open the link in the message. It needs no sign-in and works for 30 days. Anyone who has it can enter these numbers, so keep it to yourself.
2. Fill in the numbers you have. Each shows name, description, period, the value already there and how values combine. **Add a note** and **Breakdown** are behind a button.
3. Press **Submit**. Empty rows are skipped, each row says what became of it, and you can open the page again for the rest.

When everything you sent was recorded, a **Thank you** screen lists it, with **You can close this tab.** and **Change it**. If something was refused, the list stays with what you typed. On Slack, **Enter all** opens a window with a number and a note for each (up to 40, the rest are on the page), and Ziffr posts the results in the message's thread.

A message holds at most 50 numbers. On Slack and Telegram it lists the first 20 and says how many more are on the form. A reminder lists everything still missing, and its subject says so, such as "Reminder: 3 numbers due 4 Dec for Acme Sales". New and old numbers come in one message as **New** and **Still missing**. Numbers you answer as **Stand-in** are marked "for Sara". A number answered another way is marked in your Slack or Telegram message ("Answered on email"). An email cannot change.

## Add your numbers from Excel

If your numbers live in an Excel workbook, make one tab for Ziffr:

1. Add a new tab and name it **Ziffr** (any capitals).
2. Give it three columns: **Name**, **Period** and **Value**. Put the names down and the months across if you prefer.
3. Next to each name and month, type `=` and click the number where it already is.
4. Open **Add your numbers** (the Metrics list and **Where Ziffr reaches you** link to it), and drop the saved file on the page. **Download an example tab** gives you a tab to start from.

Only the Ziffr tab is read and sent, however many tabs the workbook has. In Google Sheets, choose **File**, **Download**, **Microsoft Excel** first.

The preview says what is new, what changed (with the value it had) and what is unchanged. A name Ziffr does not know is offered as **Create**, ticked, with how often it is collected; you need to be allowed to create Metrics, and your plan's limit on Metrics applies. Cells that show `#REF!` or another error are not sent, and the page names them. Press **Yes, send these**, then **Open your dashboard**. New numbers go on your dashboard **My numbers**; if others can already see it, a new private one is made, so nothing is shown to anyone by sending.

Numbers you created this way have an **Add my numbers** button in their reminder emails, which opens the page again. The button belongs to the Workspace the number is in: if you have another one open, Ziffr asks you to switch first. The Workspace's name stands next to **Yes, send these**, and if you switch Workspaces in another tab, nothing is sent until you reload.

## Send numbers from your spreadsheet

Keep your figures in your own spreadsheet and hand Ziffr the file as it is: no template, no columns to move. Open **Connections** and choose **Or send a whole spreadsheet**. It takes .xlsx, .xls, .ods and .csv files. A file that takes too long or too much to read is not taken: save the tabs that hold your numbers as a smaller file.

1. **Choose the file.** It is read on your device and stays there. Only the values you check are sent, together with the words next to them that say where they are (a row's label, a column's heading), so that Ziffr finds them again.
2. **Show where each number is.** For numbers Ziffr thinks it has found, press **Look**; for the others press **Show where** and tap the number or the label of its row. You see the values as Ziffr would record them. Under **Something looks wrong?** you can choose **thousands** or **millions**, flip the sign or read a percent, and set how numbers are written or which year they belong to where the file needs it.
3. **Say which figures are actual**, if Ziffr asks: it does when the file also holds periods that are not over, or marks Actual and Plan.
4. **Check** and press **Save** (the button says how many values). A changed earlier figure is a correction and goes the usual way.

A figure Ziffr is not sure of is not sent. It is listed under **Not sent, please look** with the reason, for example a renamed row, or a single figure without a date that has not changed. **Show where it is now** fixes a place, and you can tick a figure to send it anyway where that is offered.

**Next time**, choose the new file on the same page: Ziffr knows it by what is in it and finds the numbers again. If your file has a tab called **Ziffr**, the names listed there are used; where a name fits two Metrics, you are asked which.

**Your spreadsheets** are listed below the file field. Each has its own page, where you can see what was not sent last time, rename it, delete it or forget a single place. Deleting it keeps the recorded values. An email about held figures leads straight to it. Only you see your spreadsheets.

## Be reminded to upload again

After saving, Ziffr asks how the next number should arrive: **Remind me to upload the file**, **Fetch it by itself** or **Neither**. A Metric's page has the same reminder as a tick, and so does the Schedule for a Metric your file fills. It is off until you choose it.

The reminder is a message "Upload your new file" with a button to the upload page; when it names several numbers, the button leads to your spreadsheet instead. It goes only to you, once per period, on the Metric's rhythm (weekdays, every day for a daily Metric), and only while the period that ended has no value. It follows your delivery settings and waits while you are Away. Reminders you stopped (the unsubscribe link in the email, or the stop button in a chat) stop this one too. Nobody else is asked.

## Let a spreadsheet come by itself

For a spreadsheet whose numbers you have confirmed once, Ziffr can take each new version from OneDrive, SharePoint or Google Drive: from a folder (the newest file in it) or from one file or Google Sheet. On the spreadsheet's page:

1. Choose where the file is and paste the link to the folder or to the file.
2. Choose **Download my workflow**. The file is ready for n8n, a separate tool: nothing to type. It holds a key, so keep it to yourself.
3. In n8n, import it, sign in to Microsoft or Google in the two boxes that ask, try it once and publish it. These sign-ins are done by hand, and your IT may have to approve them once.

With one file, it must be an Excel, OpenDocument or CSV file or a Google Sheet; for anything else the run in n8n fails and says so. In OneDrive, SharePoint or Teams take the link with **Copy link**: the address of an open page is refused. An older Google link that has `resourcekey=` in it may not be found by n8n until you have opened it once in your browser with the Google account you sign in with in n8n.

n8n then looks shortly after each period of your numbers has ended (the most frequent one: a day, week, month, quarter or year; quarters and years follow your Workspace's Fiscal Year as it is when you download), at 9 (UTC), and again for some days in case the file is late: every weekday after a week, the first 7 days of a month, 10 of a quarter, 14 of a year. A file is handed over once, and again only after it changed. A file that comes later still is taken at the next look, or at once when you press **Execute workflow** in n8n. If you add a number that comes more often, download the workflow again. Ziffr takes your confirmed numbers and does not keep the file. A new download ends the earlier key; **Cancel the key** ends it at once. A key also ends a year after it was made, or up to two weeks later when the spreadsheet fills only yearly numbers, so that the next round of looks is covered: the page shows the day, and a new download makes the next one. Owners and Admins can revoke it under [Connections → Going out → Access Keys](app:/connectors/going-out/keys), where they see whose it is and its dates, never the spreadsheet. On a Metric that adds values up, a new file never adds to a period that has a figure already, also one waiting for approval. The mail about what was left out comes at most 3 times a day for a spreadsheet.

## Paste values from a spreadsheet

Use this for values you already keep in a spreadsheet, for example three months of Revenue.

1. Open a Metric and choose **Fill past periods…** in the menu with three dots at the top, then **Open Paste history**. You can also choose **Paste history** on its History tab.
2. Copy the cells in Excel, Google Sheets, LibreOffice or Numbers and press Ctrl+V (⌘V on a Mac) anywhere on the page, or paste into the text box. No add-on and no connection to Microsoft or Google is needed.
3. Press **Read the paste** if the preview is not there yet. Nothing is recorded until you confirm.
4. Untick any value to leave it out, or the box beside a Metric's name to leave out all of its values.
5. Press **Yes, send these**. The result lists what became of each value, with a link to each Metric. **Paste more** starts again.

**Example.** Paste this for Northwind's Revenue and New customers:

|  | Aug 2026 | Sep 2026 | Oct 2026 |
| --- | --- | --- | --- |
| Revenue | 78,000 | 81,500 | 84,000 |
| New customers | 12 | 14 | 15 |

Ziffr says "Metrics as rows, periods as columns: 2 Metrics × 3 periods" and lists six values.

Only the people under **Who submits** can paste, Owners too. If a Metric is missing from the list, type its name: the page says why, and if you may change it, links to its settings. Metrics fed by a Feed or another source, Derived Metrics and Metrics with the web form turned off take no pasted values. While you stand in for someone who is Away, you may paste for their Metrics too.

### From a file

Drop a file on the box, or choose **Or choose a file**: CSV (.csv, .tsv, .txt), Excel (.xlsx, .xls) or OpenDocument (.ods). Your browser reads the file and sends only its cells, so preview and limits are the same. A workbook's cells are read as shown (a cell formatted as 2.5 % reads as 2.5 %). If it has several sheets and no tab named Ziffr, Ziffr asks which **sheet** to read before anything is sent. A CSV file holds at most 256 KB, a workbook at most 10 MB.

### A template to fill in

1. Under the box, choose **Download a template**.
2. Pick one:
   - **One value per row**: `metric`, `period` and `value`, one row for each Metric you may paste for, with its current period filled in.
   - **Metrics down, periods across**: your Metrics of one period length (the most common, or pick another) and the last 12 periods as columns, oldest first.
   - **One Metric's periods without a value**: `period` and `value` for the periods of the last two years that have no value. Choose the Metric beside it.
3. Fill in the `value` cells and drop the file back on the page.

Metrics are named by their slug, and periods are written as days (`2026-10-01`) so Excel does not turn them into numbers. Where your Workspace writes decimal commas, columns are separated by semicolons. Downloading records nothing.

### The layouts

Ziffr says above the preview which layout it read. When a paste fits two, a link offers the other reading.

- **Metrics as rows, periods as columns**, or the other way round. The first cell may be empty.
- **One value per row**: Metric, period and value in any column order. A header row is skipped, and a column that is empty everywhere is fine.
- **Two columns, period and value**, for one Metric. **Paste history** opens with its Metric chosen. On the other page, choose **Only a period and a value? Choose the Metric** and search by name. A match you cannot paste into gets one sentence saying why.

A cell names a Metric by name or slug, ignoring capitals and extra spaces. When two Metrics share a name, the preview asks for the slug.

### How periods and numbers are read

- **Periods** are read as in a Prompt answer: "2026-10", "Oct-26", "Oct 26", "October 2026", "Q3 2026", "KW 46", "2026-W46", or a date such as "2026-10-15", "15.10.2026" or "10/15/2026" in your Workspace's order. A date inside a period counts as that period. A period of another length than the Metric's, or one not yet begun, is refused. A spreadsheet date number such as "46296" is never guessed. "Jan 25" is January 2025 for a monthly Metric, but for days or weeks it could be 25 January, so Ziffr asks for the full date. With German among your Answer Languages, "Dez 24" is read too.
- **Rows Ziffr cannot read** do not stop the rest. They are listed with their row number and text. A total row ("Total", "Sum", "Summe") is skipped and said so. A paste in which most periods cannot be read is refused whole.
- **Numbers** follow the Workspace's **Number Style**. A currency sign or code is removed when it is the Metric's unit, and a percent sign for a percent Metric. A "%" on any other Metric is refused. "(1,200)" is −1,200. Empty cells are skipped. Errors such as "#N/A" are refused.

### The preview

The preview lists every value by Metric with its cell, period, value and outcome. A summary such as "118 new (4 of them unusual), 3 changed, 2 locked, 6 refused" stands above it and is read out to screen readers.

| Outcome | What it means |
| --- | --- |
| **new** | Recorded as it stands, then shown as **recorded** |
| **changed** | The Metric takes the newer value over the one there |
| **unchanged** | You sent this number yourself, on the web form or by pasting, and the period already holds it (where a new value replaces the old one), so nothing is written. Uploading the same file again changes nothing, and **Undo all** of the first upload stays |
| **adds up**, **kept beside** | The Metric adds it to the value there, or keeps both |
| **unusual** | Recorded, and the Metric's Workflow asks for Approval |
| **needs approval** | The Workflow approves every value |
| **locked** | The period is Locked, so it goes to the Metric Owner as a proposed Correction |
| **duplicate** | The period has a value and the Metric refuses a second one, or your paste holds two for the same period. Both are refused |
| **refused** | With the reason, such as "not a Metric you submit for", a Derived Metric, a future period or "not a number" |
| **skipped** | A total row |
| **as history** | Recorded as history |

A Metric you cannot see is named in the same words whether it exists or not. A line under the summary says when values would ask for Approval, such as "14 values would ask Ana for Approval". Values are recorded per Metric in period order. If something changed since the preview, a value gets the new outcome, marked "changed since the preview".

### Record as history

The Metric Owner, and an Owner or Admin who submits for the Metric, see **Record as history** for that Metric. It applies only to past periods without a value. Those values become an **Import**: no Unusual Value check, no Approvals, marked as imported. Periods with a value, the current period and Locked periods are handled as usual. With several such Metrics, **All … Metrics below** ticks or unticks them together.

### Limits for pasting

A paste holds at most 256 KB of text and 2,000 values. You may paste 10,000 values in 24 hours across all your Workspaces (500 in the demo). A paste over a limit is refused whole, never cut. The result says how many you may still paste today.

## Create Metrics from a file

Owners and Admins can create many Metrics at once. The page is made for a computer.

1. On [Metrics](app:/metrics), choose **New metric**, then **a file with many Metrics** under **Start from:**.
2. Choose **Download a template** and fill one row per Metric in your spreadsheet.
3. Save it as CSV and choose the file.
4. Check each row: will be made, needs an owner, already exists or has a problem, each with the reason.
5. Press **Create N Metrics**.

Ziffr then lists each row. **These Metrics need an owner** names those you own for now because the owner's email was empty or not a Member. Hand each over on its page. Workflows, Approvers and Shares are set afterwards.

The template has a header row, one example row (**Weekly sign-ups**) and a help row starting "Notes, not read:", which Ziffr skips. **What each column means** explains every column. An empty cell takes the same default as the New metric form. A file holds up to 200 rows and 256 KB, is read once and is not stored. Members and Guests do not see the button.

**Example.** Sara Lindqvist, Northwind's founder, fills rows for Orders, Win rate (%) and Support tickets and creates all three together.

## Undoing a value

You can take back your latest value for a period for 24 hours.

1. Open the Metric. A line says what you sent and for which period, with **Undo** (or **Undo all** for several). The answer after **Record a value** offers the same button.
2. Press **Undo** and confirm.

On a phone it is one line, such as "You sent 12 values in the last 24 hours · Undo", which opens a sheet with a button for each. On wider screens (768 px and up) the first two lines show and the rest sit under "N more values you sent in the last 24 hours". Lines are ordered by period, newest first.

Values sent together (for example 13 from a program or assistant, or within a few seconds of each other) are one line with **Undo all** and one question. Ziffr undoes each period on its own checks and says how many were undone and how many were not, and why. Up to 50 periods are listed.

After Undo:

- What was there before comes back. If there was nothing, the period is empty and still due. On a Metric that adds up, only your latest addition is taken off.
- A question to approve or check that value is closed. A returning earlier value is checked again as the Workflow says.
- A [running total](10-metrics.md#when-a-running-total-counts) that is not final stays **so far**, also past its Due Date: the next run of the Workflow, or **Close the period**, takes it onward.
- The value stays in the **History** of the [period's page](10-metrics.md#a-periods-page), struck through and marked **Undone**.

**Undo** is not offered when:

- someone else's value, or a newer one of yours, has arrived for the period;
- the value changed nothing (0 added, or the same number again);
- the period is Locked, someone else approved the value, or a Correction was made;
- the value has a Breakdown, was imported or was entered for someone else;
- you no longer submit for the Metric, or the Metric is archived.

Then propose a [Correction](#locks-and-corrections-on-a-metric) instead. A program or assistant with **Submit values** can undo only what it sent itself, for 24 hours.

## Filling in a value for someone

When a Submitter has not sent a value, the **Metric Owner** or the owner of the Metric's **Workflow** can enter it for them.

1. Open the [period's page](10-metrics.md#a-periods-page), or the Workflow box on the Metric's page, or the Workflows page under **Metrics on it**.
2. Choose **Fill in for …** under the value.
3. Pick the person if there are several, type the value, and add a Breakdown or note if you like.
4. Send it. The value is recorded as the Submitter's and shows who typed it. The history says "entered by Ben"; the period's page says "Entered 40 by Ben for Sara".

**Example.** Ben Okafor, Northwind's operations lead, fills in Support tickets for a colleague after the Due Date has passed.

The button appears only for someone who may fill in and only for a Submitter who holds a Token for the Metric. It is greyed out, with the reason, before the Due Date. It opens after the Due Date, or at any time while the Submitter is **Away**. A Metric without a Workflow has no Due Date, so it can be filled in only while the Submitter is Away.

It is not offered for a Guest, a Feed, a period with a value, a Locked or condensed period, a Derived or archived Metric, or a Metric that adds up, averages, takes the lowest or highest, or keeps both values.

The Metric's checks and Workflow apply, and nobody approves a value they entered or one entered for them. The note is yours, as the person who entered. If a note cannot be saved, the form stays open and says so. The Submitter is told by their Delivery Preference, with your note quoted (a Contact's message has none), and can replace the value with their own until the period is Locked. The earlier one stays in the history, struck through. In a Locked period their value becomes a proposed Correction.

A **Stand-in** who is asked in someone's place does not use **Fill in for …**. They answer the request, and the value counts as the Submitter's, entered by the Stand-in. Their link says "You answer in place of Sara" and works only for the periods they were asked about.

Guests never fill in for anyone and are not told a value was entered for someone. View Links and Snapshots show no names. Each Filled-in Value is in the [Audit Log](26-members-and-access.md#audit-log).

## Locks and corrections on a Metric

A **Lock**ed period takes no more values. A value sent for it is not recorded. The Metric Owner gets a question ("… is locked. … sent … late: accept it as a correction?") with **Accept** and **Decline**, and the sender sees that it went to the Metric Owner as a proposed Correction. For a worked example, see [How your numbers are kept](31-how-your-numbers-are-kept.md#one-week-step-by-step).

What **Accept** does depends on the Metric's In-period Aggregation:

| How a period's value is made | Accepting a late value |
| --- | --- |
| **Sum** | Adds it to the total at that moment, also twice for two late values. Breakdown rows are added per label. The question says "add it to the value?" and shows the Metric Owner what accepting does, such as "Accepting adds it: 1,233 becomes 1,633." |
| **Keep all values** | Keeps it beside the other values |
| **Average**, **Min**, **Max** | Counts it as one more value of the period; the figure is made again from all of them. It never takes the figure's place |
| Any other | Replaces the value |

The total is shown to the Metric Owner only, not in the Thread or any message, because the sender may not be allowed to see it. So the sender is never asked to approve or check the new total. Where they are the only Approver, the Metric Owner is asked. If the In-period Aggregation changed since the value was sent, it cannot be accepted: **Decline** it and propose a new figure in the Thread.

Anyone answering a question or task about a value can also propose a Correction in its Thread. It takes effect only when the Metric Owner accepts it, and replaces the value, also on a Metric that adds up or keeps all. With **Average**, **Min** or **Max**, the corrected figure then [counts as one value](10-metrics.md#two-different-questions). The earlier value stays struck through, the corrected one goes through the Workflow again, and a Locked period opens unless the Workflow's Publish step locks it again. See [Workflows and approvals](13-workflows.md#locks).

Two exceptions:

- On a Metric that keeps all values, or uses **Average**, **Min** or **Max**, a figure proposed in the Thread of a late value is one more value.
- On a Metric that adds up, averages or takes the lowest or highest, a late value sent as a new figure (before Ziffr counted such values as parts) cannot be accepted, because it would replace the figure. **Decline** it and propose a new figure in the Thread.

Where a Metric is offered to another Workspace, its **Offers** card says how many calculated Metrics there use it ("used in 2 calculated Metrics"), a count only. See [Offered Metrics](16-offered-metrics.md).

## Say it instead of typing it

You can dictate a number with the microphone of your phone's keyboard in any way above (iPhone: the mic key, Android: the mic on Gboard). The phone turns speech into text, and Ziffr reads the text. The hold-to-record voice message button in WhatsApp, Telegram, Slack or Teams sends a sound clip, which Ziffr does not read. It does not read recordings attached to email either.

- Use digits. "Flowers 450" works. "Flowers four hundred fifty" records nothing. Phones often write digits for you, so read the text before you send.
- "12,50" and "12.50" both mean twelve and a half. Only a mark followed by exactly three digits ("1,500") depends on your Number Style.
- A full stop at the end and a capital first letter change nothing.
- When the unit is "€" or "£", you can say "euros" or "pounds". Sent unasked, a word Ziffr cannot place, such as "dollars" for a "$" Metric, is asked about, so leave it out.
- Up to ten values in one message work, such as "mood 4, energy 3". Put each name before its number. "mood 4 energy 3" also works if every Metric is named once, no period word such as "yesterday" is used and each name has one number. A number with a comma, like `4,5`, needs a comma or a line break between values. Where unsure, Ziffr records nothing and asks.

Ziffr answers with what it recorded and **Undo**. A value it could not read is never guessed; in an answer to a request, [Ziffr reads the sentence](06-connecting.md#how-ziffr-reads-a-number-you-send) and asks back when unsure. It does not offer an Apple Shortcut or a Siri phrase yet.

## Related

- [Connecting Ziffr to people and systems](06-connecting.md)
- [Metrics](10-metrics.md)
- [Workflows and approvals](13-workflows.md)
- [Offered Metrics](16-offered-metrics.md)
