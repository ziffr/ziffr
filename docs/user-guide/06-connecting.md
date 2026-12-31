<!-- part: Start here -->
<!-- covers: packages/core/src/connectors/**, packages/core/src/feeds.ts, packages/core/src/feed-check.ts, packages/core/src/deliveries.ts, packages/core/src/prompt-*.ts, packages/core/src/view-links.ts; terms: Connection, Feed, Feed Check, Source, Prompt, Delivery, View Link -->
# Connecting Ziffr to people and systems

Here you connect Ziffr to the places where numbers are and where people are: email, chat apps and other systems. You do this when numbers should arrive without you typing them, or when people should be asked where they already are.

**Workspace → Connections** has three tabs. Under the list on each is a **How to** link to the written steps.

| Tab | What is there | Who |
| --- | --- | --- |
| [Channels](app:/connectors) | Email and the chat apps | Everyone, for their own accounts. Owners and Admins set channels up |
| [Coming in](app:/connectors/coming-in) | Replies from people, form links, Feeds | You see only what you may use |
| [Going out](app:/connectors/going-out) | Messages to people, Release Lists, Webhooks, Scheduled Exports, Access Keys, links that show data | Release Lists for Owners. Webhooks, Access Keys and links for Owners and Admins |

A Guest has **Channels** and **Going out** only, for their own chat accounts and what Ziffr sent them. [Ways in and out](../guides/ways-in-and-out.md) lists every way on one page, each with its own guide.

## Set up a channel

1. Open [Connections](app:/connectors). Each of **Email**, **Slack**, **Telegram** and **WhatsApp** shows its state, such as **Not set up**.
2. Press **Set up** on the channel you want.
3. Follow the steps on its page. You need the account the channel belongs to (see [How Ziffr reaches people](#how-ziffr-reaches-people)).

Example: Mia Hartmann, Finance lead at Northwind, opens **Email** and sees whether requests for Revenue can leave Ziffr.

## Check that a channel works

1. Open [Connections](app:/connectors) and open the channel, or open **Your channels**.
2. Press **Send a test message**. Ziffr sends you one short message there and asks you to reply.
3. Reply. The row shows a green **Works** check mark. The page updates by itself.

- Any short answer counts, such as "ok". It is never taken as a number.
- By email, reply from the address Ziffr sent to, and your mail provider must vouch for it. Otherwise the row says **Reply not counted** or **Reply not verified**. The right reply still counts afterwards.
- In Slack, reply in the thread or write in the same chat. In Telegram, Teams and WhatsApp, reply to the message or write soon after it.
- A test waits 24 hours. It goes only to you and counts towards the limits of test messages.

## Send yourself a test message

A **Test Message** shows how Ziffr reaches you, by email, Slack or Telegram. It goes only to you: to the address you signed in with, or to the Slack or Telegram account you linked. The words are always the same (the Workspace's name and the way you tested). Nothing in it can be answered, and Quiet Hours do not hold it. It shows in the Outbox marked **Test**.

| Limit or rule | Value |
| --- | --- |
| By one way | 3 in 10 minutes |
| In all | 20 a day, 5 a day in a trial. Questions, Tasks and reminders you give yourself count too ([Asking yourself](14-actions.md#asking-yourself)) |
| Over a limit | Ziffr says which one and how long until you can try again |
| Way not set up | The test stays in the Outbox and says what is missing: no mail server, no Slack app or Telegram bot on this Ziffr (whoever runs it adds one on the Installation settings page), the app not turned on in this Workspace, or your account not linked yet |
| Trial | Test messages count towards the messages a day of the Trial Limits |
| Not available | In the demo, to Guests, through Access Keys |
| Audit Log | Owners and Admins see that someone sent a test and by which way, never the address |

## Feeds: numbers from other systems

A **Feed** reads a number from another system and sends it to Ziffr, for example the number of new customers from your CRM every night. It belongs to the Workspace, so it keeps working when the colleague who set it up leaves. Its values appear under its own name. Only Owners and Admins create Feeds. Whoever looks after your systems runs the Feed: on a server, in a scheduled job or in an automation tool.

### Make a Feed

1. Open [Connections → Coming in](app:/connectors/coming-in) and open **Feeds**.
2. In **New Feed**, type a **Name**, such as "CRM". If you already have a Feed, open **New Feed** first.
3. Choose **An automation tool (n8n, Make, Zapier)** or **My own program or another Feed kit (SQL, GitHub, usage)**.
4. Tick the Metrics it may fill, such as **New customers** (or use **Select all**, up to 200 at once). For each you may type a figure (see below); for your own program the field is under **Advanced: figures**.
5. For an automation tool, set **How often it runs**, the time and the time zone.
6. Leave **Create a key now and show it once** ticked. Set **Key name** and **Until**.
7. Press **Create Feed**. Ziffr checks everything first. If one part is wrong, nothing is saved and it says which.
8. Copy the key now. It is shown once. For an automation tool, download the file for your tool. For numbers kept in a spreadsheet, press **Set up** beside **Google Sheet** or **Excel workbook**.

The Feed appears in the table on the Feeds page. Each row shows its name, the last call (and whether it was unchanged, changed or refused; open the Feed to see whether a schedule or a change in the source started it), the values recorded and refused in the last 24 hours, the number of Metrics, how often it runs and the number of keys that still work. A label under the name points out a problem: refused values, no active key, no Metric or no call yet. Press **Name** or **Last call** to sort, or type in **Find a Feed** to search by Feed or Metric name. On a narrow screen each Feed is a card, and **Sort by** orders them.

Click a row (or press Enter on the Feed's name) to open that Feed in a panel on the right. The panel groups its **Metrics** (with **Feed wins over other channels**), **Keys**, **Schedule and file** and **Rename or delete**; open or fold each group. **Check my setup** is at the top. The panel has its own address, so you can bookmark it or send it to another Owner or Admin, and Back closes it. A Feed Key can only record, never read. Keep it secret, and revoke it if in doubt. A new key is shown once; it stays there while you close and reopen the panel, until you leave the page.

Ziffr comes with two ready-made kinds of program for a Feed: one for people who write a little code, and one that needs only a database query per Metric, which suits a data warehouse.

### Send from your own program

1. Open the Feed in [Coming in → Feeds](app:/connectors/coming-in/feeds) (Owners and Admins) and its **Send values**. A new Feed shows the same as step 3.
2. Pick the **Metric** and the language: curl, JavaScript, Python or n8n / Zapier.
3. Press **Copy the code**, put your key after `Bearer`, and run it from your system. In the example below, the key is in the variable `ZIFFR_FEED_KEY`.

Northwind sends December's new customers:

```sh skip="needs a real Feed Key"
curl -X POST 'https://app.ziffr.net/api/v1/feed/observations' \
  -H "Authorization: Bearer $ZIFFR_FEED_KEY" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: crm-2026-12-01' \
  -d '{"items":[{"metric":"new-customers","value":12,"period":"2026-12-01"}]}'
```

The answer says `recorded`. If you send the same set again with a new `Idempotency-Key`, it says `unchanged`. Write `period` as a date, `YYYY-MM-DD`. A Feed that does not submit to the Metric gets `refused`.

### Templates for n8n, Make and Zapier

In a Feed's **Send values** ([Coming in → Feeds](app:/connectors/coming-in/feeds)), click the **n8n** tab of the call, then **Templates**. It opens a panel with a switch for the tool (**n8n**, **Make**, **Zapier**). Tick the Metrics (the one the call shows is already ticked; **Select all** ticks up to 200), keep that Feed, pick another or name a new one, and tick **Make a new Feed Key and show it once** if you want a key. A button that cannot be used yet says why.

**Where the numbers are.** A template that reads a sheet asks for it: **Sheet link or id** (paste the link from your browser) and **Tab name** (the name on the tab at the bottom of the sheet; a sheet made by File, Import is often called Untitled), or for Excel **Workbook id**, **Tab name** and **Table name**. The same fields appear after **Create Feed** and under **Fill from n8n**. Ziffr checks what you type, writes it into the file's **Settings** node and keeps it with the Feed for the next download. A field left empty takes what the Feed holds; where it holds nothing the file says `REPLACE-WITH`, and the download names what is still open.

**Single cells instead of a table.** For Google Sheets and Excel, open **Read single cells instead of a table** to give each chosen Metric a cell, such as `Summary!F17` or `'P&L 2026'!C4`, formula cells too, or for its history a range of dates and a range of values, such as `Plan!B3:M3` and `Plan!B7:M7`. Nothing is calculated: the number is sent as the cell holds it (12 % is 0.12), so put a sum or a percentage as a formula in your sheet. The cells go into the file's **Settings** node, one line per Metric (`cell:slug`, or `dates:slug` and `values:slug`), where you can change them or add a Metric later. Ziffr does not keep them: give them again for a new download. The template's guide says the rest.

| Tool | What you get | What you still do |
| --- | --- | --- |
| n8n | A file to import (**Workflows, Import from file**) with this Ziffr's address, an empty credential **Ziffr Feed Key:** plus the Feed's name, and a **Start here** note | Paste `Bearer`, a space and your key into the credential once, connect the other system, press **Execute workflow** and switch it on |
| Make | A blueprint (**Import Blueprint** in a scenario) with the steps as a note | Put your key after `Bearer` in the Authorization header and your number where the body says `REPLACE-WITH-NUMBER` |
| Zapier | Text to copy into a Webhooks by Zapier step | Set the schedule in the Zap |

The n8n file holds no list of Metrics: the flow asks Ziffr, so a Metric added later needs no new download. Every n8n file also has a second start in n8n ("When clicking Execute workflow") beside its schedule, so you can try it at once. No file holds a Feed Key unless you ticked **Make a new Feed Key**. After a download, **Next steps** lists what to do with your own values, says whether the template was tried against a real account (or only an earlier version of it), and what to watch on the first run. The last step is **Check my setup**: its link opens that Feed's check, which lists every Metric as ready, and the Feed's last call then shows **changed**. **Email me these steps** sends the same list to your own address, at most three times an hour. It never holds a key. A Nordwind Workspace sends no email, so copy the steps from the screen. The same steps are in the [automation guides](../automations/README.md).

**Run it when something changes.** Each template that reads a system also carries a webhook, switched off. The note **How it updates** in the file says how to make your system call it, and with which password or signature. Switch it on beside or instead of the schedule: every call makes the flow read everything again, and many calls within a minute end in one read. On a self-install that knows its public webhook address, the download shows that address, and so does the Feed’s page under **When something changes**; a later download of the same template keeps it. This has not been tried on a real account of any system.

**Start it by a call.** Every n8n file Ziffr hands out can also be started by calling its webhook, from Ziffr or any other system: **Ziffr asks** in a file that reads on a schedule, **Ziffr event** in a file that hears from Ziffr. The **Start here** note in the file shows the address, the start key and, where there is one, the signing secret; each download makes new ones. Send `Authorization: Bearer` and the start key, or Ziffr's Webhook signature. Any other call does nothing. Switch the workflow on first, and keep the file and these values to yourself.

### Check my setup

On the Feeds page, open a Feed and press **Check my setup** (Owners and Admins; the whole screen on a phone). It says whether the Feed is ready:

- which Metrics it should fill and which it does, with what to open and change for each one that is not ready (for example "Open Revenue, then Who submits, and add HubSpot")
- its keys, their end dates and when each was last used (a key never used means your tool has not reached Ziffr: check the credential and the address)
- how the last call ended
- when the automation should run, and whether its template runs on its own timing instead
- what was not yet given about where the numbers are (sheet, tab, table)

Not sure a key is right? Paste the whole key (a leading `Bearer ` is fine) and press **Check this key**. Ziffr says whether it is one of this Feed's keys, revoked or ended, and forgets it at once. The check sends and reads no value. Metrics you may not change are only counted.

### Figures, and when a period is filled

The optional **Figure** of a Metric on the Feed says which number of the other system that Metric takes, for example `closed` (deals won) or `pipeline` (open deals). Add a Metric later under its **Who submits**, type its figure, and the next run files it: nobody opens n8n again. A plain figure can be set by the Metric's owner or an Editor; a figure for one person, such as `closed:owner=1234567` (the person's number in the CRM), and any figure that names a question of a survey sheet, such as `avg:satisfaction-score`, only by an Owner or Admin, because the Feed's key sees everyone's data and a question picks which column of the sheet reaches the Metric. Each run files the last period that has ended and is still empty, for a weekly, a monthly and a quarterly Metric alike, and never touches a period that already has a value. A figure like deals won can be asked for any past period. A figure like the open pipeline exists only as it stands now, so for two days after the period ended (the closing window) it is filed as it is; after that it is still filed, so the period is not left empty, but with a Value Note such as "Approximate: filed 4 days late, read as it stood on 17 Dec". Open the period's page to see that note.

### Schedule and triggers

In a Feed's panel, under **Schedule and file**, **How often it runs** says when its automation sends: every hour, every day, every few days (1 to 31) or on chosen weekdays, at a time and in a time zone (the Workspace's unless you pick another). Until you change it, it is once a day at 06:00. The schedule is written into the files of the sheet and table templates, Notion, Airtable, your own system, CRM forecasts, the service desk, finance and subscription templates (ServiceNow, Zendesk, NetSuite, Zuora) and Google Forms. The monthly reports of Stripe, Shopify, HubSpot, BigQuery and Snowflake run on their own timing; the download and **Check my setup** say so. After a change, press **Save schedule**, then **Download the file again** and import it in your tool. Zapier shows the schedule as a line to set in the Zap.

A refused batch is kept under its `Idempotency-Key` for 24 hours and answered the same way, even after you fixed the cause. Change the batch or wait 24 hours (the templates already add a salt to the key).

A ready-made n8n automation reads the other system on a schedule. Where that system can say when something changes, you may choose "When something changes", or "Both": then it also reads everything once a day, so a missed message is caught. Switching changes only the starting points. A number that arrives twice is not counted twice. Airtable is the first source that can do this, with two limits. Airtable ends a change webhook after 7 days without a refresh, so the automation keeps it alive every day: if you switch it off for more than a week, make the webhook again. Airtable's free plan has no outgoing webhooks, so there only "On a schedule" works.

### What a call does

Every number a Feed sends is kept as a **Raw Record** of its period. The Metric's **How a period's value is made** decides the period's figure (see [Two different questions](10-metrics.md#two-different-questions)).

| Topic | Rule |
| --- | --- |
| **State** mode (new Feeds) | A call is the full set for each period it names, and the newest set replaces the Feed's earlier one. The Feeds page says **last call: unchanged**, **changed** or **refused** |
| **Events** mode (Feeds that already ran before) | Every value sent stays |
| Quarters and years | A separate choice on the Metric, **How periods add up**. With Average, a quarter is the plain average of its months, not weighted |
| First connection | A Feed can bring in past periods, such as the last two years. They are marked as an **Import** and not checked as Unusual Values |
| Allowance on Raw Records | 100,000 per Workspace unless your plan or Installation Admin sets another. A safeguard against a Feed sending far too much. When reached, the next value is refused with `raw_allowance` (HTTP 409), the Owners are told once, and nothing is deleted. Raising the allowance lets values through again |
| Prompts | A Feed is never sent Prompts. If its value is missing after the Due Date, the Workflow tells the Metric Owner |

### When a person and a Feed disagree

Each Feed's panel has a switch, **Feed wins over other channels** (Owners and Admins). It is on by default.

- **On:** on a Metric set to **Last**, a changed set from the Feed replaces what people entered by hand for that period. Values from other programs stay. The Owners are told which Feed did it. Undoing the Feed's write brings the hand-entered value back.
- **Off:** the value entered by hand stays, the Feed's set is refused and the Owners are told once.

A Feed replaces only what it sent itself, whatever **How a period's value is made** says. On a Metric set to **Sum** its rows for one month are added up, and a changed set takes the place of its earlier one, next to what people and other Feeds added. People's values are never replaced or added away. On a Metric set to **Keep every value**, an empty period from the Feed is refused: what it sent stays.

If the period already holds a rolled-up summary of earlier values, the changed set is refused and the Owners are told. A set already sent is never counted twice, and a locked period is not changed.

## All the ways numbers come in

Each Metric says which **Sources** it accepts. You can turn on several for the same Metric.

| Way in | Good for | What the person does |
| --- | --- | --- |
| **Personal form link** | Anyone, including Contacts without a login | Opens the link from a Prompt or a bookmark and types the number |
| **Email** | People who live in their inbox | Replies to the Prompt email with the number |
| **Slack** | Teams that work in Slack | Replies in the thread of Ziffr's direct message |
| **Telegram** | People who live on their phone, such as shop owners, field teams and freelancers | Replies to the message from Ziffr's bot with the number, after connecting their Telegram once |
| **Microsoft Teams** | Teams that work in Teams, where it is set up | Replies to Ziffr's message with the number |
| **WhatsApp** (preview) | People who use WhatsApp, where it is switched on | Replies to Ziffr's message with the number, after linking their WhatsApp |
| **Quick add** | Anyone who submits to the Metric, without being asked | Writes the Metric's name and a value in a private chat, an email to their own Quick add address or the **Send a value** page. Ziffr records it, or asks where it is unsure. An Owner or Admin can turn it off in [Workspace settings](25-workspace-settings.md#quick-add) |
| **A Feed** | Numbers that already sit in another system, such as a CRM, a shop or a data warehouse | Nothing: the Feed sends the numbers on a schedule |
| **The API** | Your own programs and automations, such as an n8n or Zapier flow | Nothing: the program sends the numbers. Owners and Admins find the call to copy under **Send values** in [a Feed](app:/connectors/coming-in/feeds) |
| **An AI assistant** | People who already work with an assistant such as Claude | Asks the assistant to look up or send in a number |

Every value goes through the same checks, whichever way it came: how the Metric makes a period's value (its **In-period Aggregation**), Approval of Unusual Values and Locks.

## How Ziffr reads a number you send

Ziffr reads every number the same way, whichever way it came in: a reply, the form link, a pasted Breakdown or a Target Series.

- **Either way of writing works.** `1,5` and `1.5` are both one and a half; `1.234,5`, `1,234.5`, `1 234,5` and `1'234.5` are all the same number. You may add a sign (`-5`, `+5`) or `k`, `M` and `bn` (`2,5k` is 2,500, `1,5 bn` is 1,500,000,000).
- **One case depends on your Workspace.** A single dot or comma followed by exactly three digits, such as `1.500`, could be either. Ziffr reads it the way your Workspace writes numbers (its Number Style, see [Workspace settings](25-workspace-settings.md)): fifteen hundred where you write `1.234,5`, one and a half where you write `1,234.5`.
- **In a reply, a number that looks written the other way is asked back.** Where you write `1,234.5`, "4.300" would be four point three, but someone who writes the German way means four thousand three hundred. So when the three digits end in 0, Ziffr records nothing and asks you to send it without the separator.
- **Grouping the Indian way** (`1,25,000`) is read where you write `1,234.5`.

You can answer in a short sentence. Ziffr first takes out the words that name a period and reads them as the period, never as the value: "today", "yesterday", "last week", "this month", "October", "Q3", "week 46", "KW 46", "2026", "FY 2026/27", and dates such as "12.11.", "12/11" or "2026-11-12". Ziffr understands the words of your Workspace's Answer Languages: English, German, French, Spanish, Italian or Dutch ([Workspace settings](25-workspace-settings.md#answer-languages)). Then exactly one number must be left.

A reply to a Prompt records the number at once only when the words clearly give it: the number alone or with its unit or currency, after words such as "it's", "we are at" or "we made" ("es sind", "wir stehen bei" and the like in German), after "Revenue:" or "it is", or at the start before a full stop or a "but", or with the Metric's own unit after its name or one of its Other Names, as in "Auftragswert war 4.300 Euro, sorry for late". A number that merely stands in a sentence, such as "Room 42 is booked", is not recorded: Ziffr asks "Did you mean 42?", and you reply "yes" or send the number alone. A telephone extension ("ext. 42"), a duration ("ask me again in 2 weeks") and a date in a sentence ("I am back on 5 January.") are not offered at all. An email signature or postal address under the answer is not read, and a legal disclaimer, company details or a ruler line under it is never saved as a note.

| You reply by mail or chat | What happens |
| --- | --- |
| `maybe 50`, `ungefähr 50, I'll know Friday`, `I think 50`, `circa 50` | Nothing is recorded: "Did you mean 50?" |
| `Tim said it's 42`, or another second-hand or planned number | Nothing is recorded: "Did you mean 42?" |
| `it's 4.350, not 4.300` once 4,300 is in | Nothing changes until you say yes: "Your value is still 4,300. To change it to 4,350, reply yes." |
| `What was it last month?` or another question | Nothing is saved, and no note is replaced. Ziffr says that it can't answer questions; open the Metric in Ziffr. |
| `yes`, `Yes, that's right.`, `Ja, passt so.` | Takes the number Ziffr asked about |

Every answer mail names the Metric and the period in its subject and first line, so two requests stay apart. A "yes" answers only the request it replies to, and by email only the mail that asked: a "yes" to an older mail, after Ziffr has asked something newer, changes nothing and you send the number alone.

A confirmation also quotes back what was saved: the number, exactly as stored, or the words of your note or answer (long words are shortened).

| You write | Ziffr records |
| --- | --- |
| `we had 2 last week` | 2, for last week |
| `KW 46: 2` | 2, for week 46 |
| `Q3 revenue: 4500` | 4,500, for Q3, if the Metric is called Revenue and counts quarters |
| `October: 12,5` | 12.5, for October, if the Metric counts months |
| `yesterday 340 pc` | 340, for the period yesterday falls in |

Ziffr records nothing and asks back when it cannot be sure:

- **Several numbers**, such as "2 signups and 1 cancellation". Send the value on its own.
- **A different period than the Prompt asked for**, such as "this week 3" in reply to last week's Prompt. Reply with the value alone for the Prompt's period, or send the other one as a new message.
- **A period the Metric does not count in**, such as "Q3" for a monthly Metric, or one that has not begun yet.

Without a Prompt, for example in a new message, a period you name is used instead of the current one. The personal form link is narrower: it records the current period or one you were asked for, and while it lists periods under **For**, what you type may not name a different one (see [While a request waits](11-adding-values.md#while-a-request-waits)). Ziffr's reply always names the value and the period as it read them, such as "2 recorded for Sign-ups, week of 9 Nov 2026", so you see a misreading at once.

## The personal form link

Every Submitter has a personal link for each Metric they send in. It needs no password, which is why Contacts such as an outside bookkeeper can use it. The link only lets them send values for their own Metrics: for the current period, or for an earlier one Ziffr asked them for.

If Ziffr cannot read what you typed, it says so under the field, with an example such as "Type a number, such as 88 or 1,250." What you typed stays in the field so you can correct it, and the cursor goes back to it. [The personal form link](11-adding-values.md#the-personal-form-link) shows it step by step.

## An AI assistant

The **MCP Server** lets an AI assistant read the Metrics you may see, send in values, and make Metrics and dashboards. An assistant on the internet, such as Claude.ai, connects by your Ziffr's address and you approve it ([Connecting an assistant](28-your-settings.md#connecting-an-assistant)); one on your own computer uses an Access Key you create. The assistant sees no more than you allow. What to ask it, and the ready-made requests it offers, are in [Working with an assistant](28-your-settings.md#working-with-an-assistant).

An assistant cannot add people. It tells you where you do that.

## How Ziffr reaches people

A **Connection** links Ziffr to an outside service. Through it, Ziffr sends Prompts, reminders, questions, tasks and replies, and brings the answers back.

| Channel | Who sets it up | What to know |
| --- | --- | --- |
| **Email** | Whoever runs this Ziffr adds the mail server | Messages use your team default Theme: logo (PNG or JPEG, otherwise the Workspace's name), accent colour and footer, readable in light and dark mode, with plain text beside it. Links are buttons or a few words. Replies record the number, answer in a Thread or propose a Correction ([Decks and Themes](20-decks-and-themes.md#outside-the-app)). Without a mail server, emails stay in the Outbox |
| **Slack** | Once per Organisation by an Organisation Admin (self-hosted: an Owner or Admin), then switched on in each Workspace | Direct messages, with buttons |
| **Telegram** | Switched on in each Workspace | Reaches only people who linked their own account |
| **Microsoft Teams** | An Owner or Admin, where whoever runs this Ziffr set up a Teams bot ([Microsoft Teams](27-connections-and-data.md#microsoft-teams)) | Switched on in each Workspace |
| **WhatsApp** (preview) | Where whoever runs this Ziffr switched it on. An Owner or Admin connects the Workspace's own Meta account, or an Organisation Admin once for an Organisation with several Workspaces ([WhatsApp](27-connections-and-data.md#whatsapp), [WhatsApp guide](../guides/whatsapp.md)) | With several Workspaces, an Organisation Admin connects one app and number for all. Meta charges your WhatsApp Business account, Ziffr adds nothing. Without a connection WhatsApp only fills the Outbox |

### Slack in detail

- Each Workspace switches Slack on: an Owner or Admin taps **Use Slack in this Workspace** under **Connections**. If another Workspace of the Organisation connected the same Slack workspace, "Add to Slack" does the same and says Slack is switched on here.
- Your channels names the Slack workspace, the Organisation that connected it and how many of its Workspaces use it.
- Messages have a side bar in the Theme's accent colour. People answer in the message's thread or press a button: approve an Unusual Value, mark a task **Done** (without a note; the person asked only, on the task's message and its reminder), enter all the numbers of one message (**Enter all**), or answer a [question for a note](10-metrics.md#asking-for-a-note) (**Add a note**, **No note**).
- The bot's name and icon are set with the Slack app. Telegram messages keep the same words and buttons; the bot's name and picture are set in BotFather.
- One Slack workspace belongs to one Organisation. If "Add to Slack" says it is already connected to another Ziffr organisation, ask an Organisation Admin there, or your Slack admin.
- Only an Organisation Admin disconnects, which ends Slack in every Workspace of the Organisation.
- The connection and each person's Slack link are not in a Workspace Export. Erasing a person removes both.

### Where messages go

Each person sets a **Delivery Preference** under **Your channels** ([Your channels](28-your-settings.md#your-channels)): where they receive questions, tasks, reminders and replies. The team sets a default, and whoever sends a question can choose another channel for that one message. A request for a value can go up to three ways at once: the first answer counts, and reminders go the first way only. Replies stay where a question or task started.

Everything Ziffr sends shows in the **Outbox**, newest first, with what it said, where it went and, for email and Slack, whether it was really sent. Open it under [Connections → Going out → Messages to people](app:/connectors/going-out/messages). It shows the newest 20 and a **Show older** button.

## Chat apps when you are in several Workspaces

One chat app connection serves all your Workspaces. Who sets it up: an Organisation Admin connects Slack, and WhatsApp's Meta app and number, once for the Organisation; the Owner or Admin of each Workspace then switches it on for that Workspace ("Use Slack in this Workspace", "Use WhatsApp in this Workspace"). Telegram and Teams are switched on in each Workspace.

To say which Workspace a number goes to, use the same word in every app:

| App | What you send | What happens |
| --- | --- | --- |
| **Slack** | `/ziffr`, `/ziffr week`, `/ziffr my week` in your direct message with Ziffr | Sends you the Round-up of your numbers (a heading and a short list for each group, one line for each Metric), or what is due from you, as a message with an **Open in Ziffr** button. Slack must be added again once for the command to appear. |
| **Slack** | `workspace` in your direct message with Ziffr (`/workspace` once the Slack app was added again) | Shows your **Current Workspace** and lists the others; `workspace 2` or `workspace` and a name switches it. |
| **Telegram** | `/workspace` | The same. |
| **Microsoft Teams** | `/workspace` or `workspace` | The same. |
| **WhatsApp** | `workspace`, then `switch 2` | Lists your Workspaces; `switch 2` changes the Current Workspace. |

The rules are the same everywhere:

- An unasked number goes to your Current Workspace, named in the reply; thanks need none.
- If you are in several Workspaces and have not chosen one, Ziffr refuses the number, records nothing, and tells you to send `workspace` (or `/workspace`; in Slack only the word, unless the Slack app was added again) to choose. Send the number again afterwards.
- A reply to a message from Ziffr always goes to the Workspace that sent the question, whatever your Current Workspace is.
- A Combined Prompt names its Workspace in its first line when you belong to more than one.
- Only Workspaces you belong to, and that use the app, are ever named. A name or number that is none of them gets the same answer, whatever the reason.
- Your choice holds until you change it. In Telegram and Teams, every answer to a number sent this way starts with the Workspace's name. In Telegram the command also shows in the bot's command menu.
- Slack added before `/workspace` existed must be added to Slack again once, by an Owner or Admin (an Organisation Admin on Ziffr Cloud), so the command appears; the Slack panel says so.
- WhatsApp messages sent more than 24 hours after you last wrote name the Workspace when you are in several. They use new message templates that Meta must approve first; until then those messages wait in the Outbox.

## Ask Ziffr in chat

In Slack, Telegram and Microsoft Teams you can ask Ziffr a question in your **direct message** with it. Ziffr answers from the numbers you may see, worked out by Ziffr itself, with no AI model and no cost. It answers only you, and only in your direct message: a channel, a group or another bot's message is ignored.

| Write | You get |
| --- | --- |
| "how are we doing?", "wie läuft es?" | A short Home: up to six Metrics with their latest value and change (the ones you pinned to Home, else those you own, else the ones updated last), then two or three lines on what needs your attention, such as "2 things are waiting for you". Free and without a model. |
| `round-up`, `week`, `month` (in Slack also `/ziffr`, `/ziffr week`) | The Round-up: what moved (a percentage in points, such as −1.2 pts), what is missing, what is unusual, Heads-ups and Takeaways, with links. |
| "what is waiting for me", `waiting`, "my tasks" | The things only you can do now, numbered: Approvals, Tasks and Questions asked of you, and Questions or Tasks you asked that were answered. Free and without a model. |
| `done 2`, `reply 1 <your words>`, `close 3`, `approve 4`, `send back 4 <what to check>` | Acts on the item with that number **from the list Ziffr last showed you** in this chat app (about 30 minutes), so a list that changed since never hits another item. Ziffr first shows what it will do, and you answer with a plain `yes` ("ja", "ok"); any other message cancels it, and it lapses after ten minutes. For an approval it shows the Metric, period, value, who sent it and why it is held, and asks "Reply yes to approve, or anything else to cancel."; if the value changed since it was shown, nothing is approved and you see it again. If the value cannot be shown, nothing is approved or sent back in chat and you are sent to Ziffr. You never type a number from a record or a code. Works where Ask Ziffr and chat changes are on for the Workspace (Workspace, Ask Ziffr); you may only do what you may do in Ziffr: only the person asked marks a Task done, only the asker closes, only the Approver approves, never your own value. |
| A Metric's name, with a period if you like: "revenue", "revenue august" | Its figure for that period, the period before and its Target, with a link. |
| `my week`, "who has not answered" | What is due from you, and what is still open. |
| `/away`, `/away until Friday`, "I'm back" | Shows, sets or clears your [Away dates](28-your-settings.md#away). |
| `help`, "how can you help me", "what can you do" | A few examples of what works, with or without a Model Key. |
| A greeting in front, or another word order: "Hello, which numbers I have? And what you can do?", "how we are doing" | The same as the plain words. |
| `my Metrics`, "which metrics do i have", "which numbers I have" | The Metrics you may see, each with its period and latest value (the first 15, then "and N more"), with a link. Hidden Metrics and ones you may not see are left out. If you see none, Ziffr says how to add one. |
| "please make for me new number: bread I sell each day", "create a new metric", "erstelle eine neue Kennzahl" | Chat cannot create a Metric and records nothing: Ziffr says to choose New metric in Ziffr (with the link), or to ask your own assistant over MCP. |
| `undo`, also "undo please" or "bitte rückgängig" | Takes back the last value you sent from that chat. |
| Words Ziffr cannot take: "today i sell 142 breads", "correct Bread sold to 124 please", "undo please, that was wrong" | Nothing is changed, and the answer ends with the exact message to send, such as "Send: Bread sold 142" or "send: undo". |

A question is never recorded as a value. If a message holds one Metric and one number, Ziffr asks "Did you mean to record 42 for Revenue?" with **Yes** and **No**, and records nothing until you press Yes. A name Ziffr does not know, or one of a Metric you may not see, gets the same "I do not know a Metric called that"; Ziffr never says that a hidden Metric exists.

"I cannot answer that here" means the question is not one of the above. Ziffr says what does work and, where your message holds a number or names a Metric you send values for, the exact message to send. Ziffr only repeats a number you typed, names up to three of your Metrics where it is not clear which you mean, and writes `<number>` where it is not clear which number. For open questions, connect your own assistant ([An AI assistant](#an-ai-assistant)).

On a Team or Business plan, a Workspace that has connected its own Model Key can have Ziffr answer open questions in your direct message too. Ziffr first says "One moment, I am looking…", then sends the answer. It answers one question at a time per person: a second one while the first runs gets "I am still on your last question" and is not counted. The answer is built only from numbers you may see. That includes [Hierarchies](15-hierarchies.md): you can ask about an item and what is below it, as far as your access reaches. Where Ziffr cannot check any part of what the assistant wrote and has no figure to show, it gives the same "I cannot answer that here" line with what does work, never only "I could not check part of this". In a Slack channel or a group Ziffr still gives the fixed line.

### Doing things by chat (Chat writes)

Where your Workspace has switched on **Chat writes**, you can also ask Ziffr in your direct message to **record a value** or to take one back, for example "set revenue for August to 42". Chat writes is **off to begin with**, even where Ask Ziffr is on. An Owner or Admin switches it on in [Workspace settings](25-workspace-settings.md#ask-ziffr), and only where Ask Ziffr has its key. If Ziffr shows you no confirmation in your chat app, it is off for your Workspace.

What happens, step by step:

1. You write what you want. Ziffr never records from your words alone.
2. Ziffr shows you what it would do, in its own words: the Metric, the period, the number and, where one is there, what stands now ("Record 42 for Revenue, August 2026? Now: 39."). Ziffr writes this text itself, not the AI model, so you read what will really happen. With several values the list shows each one. A number only counts if you wrote it with digits in your message.
3. You press **Yes** or **No** (Slack, Telegram and Microsoft Teams). Nothing is recorded until you press Yes. Only you can press it, in the same chat, on that message, within 10 minutes. After that the buttons say it took too long and nothing happens.
4. Ziffr records it as you, with your own rights, and tells you what it did. To take a value back, ask for "undo": Ziffr shows what it would take back and asks you first.

On **WhatsApp**, which has no buttons, you answer by typing: reply to Ziffr's message with `yes` (or `y`, or `ja`) or `no` (or `nein`). The reply must quote that message and say nothing else; "yes, but 43" does nothing and the proposal stays open.

If the value changed while you were deciding (someone else recorded one), Ziffr says "That changed while you were deciding", shows what stands now and records nothing. Say it again if you still want it. If a value would wait for approval, the summary says so before you press.

## Ask a colleague in chat

In your direct message you can type "ask Anna why cost went up in November" or "give Anna a task to add a note to Revenue by Friday" (in German "frag Anna ...", "gib Anna eine Aufgabe ..."). Ziffr finds the person among those you may see and the Metric among those you and they may see; where a name fits several, it lists numbered choices and you answer "pick 2". Then it shows who gets what and waits for "yes send 48213" (the number it showed) within ten minutes. Only that yes sends the Question or Task, once, as you, under the same rules as in the app. This needs no AI model; it is off only where your Workspace has switched **Chat writes** off, and a Guest cannot ask people.

What Ziffr **never** does in chat: delete anything, share anything or change who may see what. It records values and takes recorded values back. Acting on your waiting list, such as `approve 4`, works as the table above says. A day allows a limited number of prepared changes and values for you and for the Workspace (see [Workspace settings](25-workspace-settings.md#ask-ziffr)); whoever has used them is told so, and it starts again at midnight. Switching Ask Ziffr or Chat writes off also stops a change that is waiting for a Yes.

If you have not linked your account yet, Ziffr only asks you to link it. If you are in several Workspaces, the answer names the Workspace it is about; see [Chat apps when you are in several Workspaces](#chat-apps-when-you-are-in-several-workspaces). In Slack, a slash command typed in a channel shows a fixed line pointing to your direct message, with no numbers. WhatsApp stays a preview where it is switched on. It answers these same questions in your direct chat, and only while the 24-hour window is open (you wrote to it within the last 24 hours).

## How numbers go out

- **Dashboards and decks** are shared inside the team with Shares.
- **View Links** show one dashboard or deck to someone outside the team, such as an investor or your advisory board, without a login. A View Link ends on a set date, can be revoked, and shows either live numbers or the numbers as they were when it was made.
- **Decks** are exported as PowerPoint or PDF for meetings and email.
- **Webhooks** send a program signed messages about what happens in the Workspace, such as a task given or a value recorded. An Owner or Admin sets a Workspace Webhook; where the Workspace allows it, a person adds a **Personal Webhook** that hears only what they may see ([Your Webhooks](28-your-settings.md#your-webhooks)).
- **Alerts** tell one person, through their Delivery Preference, when a Metric's latest value crosses a level they chose ([Your Alerts](28-your-settings.md#your-alerts)).
- **Calendar Links** show a person's Schedule in their calendar app, as all-day entries that link into Ziffr. Anyone with the address sees what it shows ([Your settings](28-your-settings.md)).
- **Programs** can read Metrics and dashboards through the API with an Access Key, limited to what the key's person may see.

## Related

- [Getting values in](11-adding-values.md)
- [Connections and data](27-connections-and-data.md)
- [Workspace settings](25-workspace-settings.md)
- [Ways in and out](../guides/ways-in-and-out.md)
