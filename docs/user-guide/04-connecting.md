<!-- part: Understanding Ziffr -->
<!-- covers: packages/core/src/connectors/**, packages/core/src/feeds.ts, packages/core/src/feed-check.ts, packages/core/src/deliveries.ts, packages/core/src/prompt-*.ts, packages/core/src/view-links.ts; terms: Connection, Feed, Feed Check, Source, Prompt, Delivery, View Link -->
# Connecting Ziffr to people and systems

Ziffr is only as good as the numbers that reach it. This chapter shows the ways numbers come in, the ways Ziffr reaches people, and the ways numbers go back out.

## Where to start in the app

**Workspace → Connections** has three tabs. Under the list on each is a **How to** link to the written steps:

- **Channels**: email and the chat apps.
- **Coming in**: replies from people, form links, [Feeds](#feeds-numbers-from-other-systems) and sending from a program.
- **Going out**: messages to people, [Webhooks](#how-numbers-go-out), Access Keys and links that show data. Release Lists are for Owners; Webhooks, Access Keys and links for Owners and Admins.

You see only what you may use. [Ways in and out](../guides/ways-in-and-out.md) lists every way on one page, each with its own guide. A Guest has **Channels** and **Going out**, for their own chat accounts and what Ziffr sent them.

## How numbers come in

Each Metric says which **Sources** it accepts. You can turn on several for the same Metric.

| Way in | Good for | What the person does |
| --- | --- | --- |
| **Personal form link** | Anyone, including Contacts without a login | Opens the link from a Prompt or a bookmark and types the number |
| **Email** | People who live in their inbox | Replies to the Prompt email with the number |
| **Slack** | Teams that work in Slack | Replies in the thread of Ziffr's direct message |
| **Telegram** | People who live on their phone, such as shop owners, field teams and freelancers | Replies to the message from Ziffr's bot with the number, after connecting their Telegram once |
| **Quick add** | Anyone who submits to the Metric, without being asked | Writes the Metric's name and a value in a private chat, an email to their own Quick add address or the **Send a value** page. Ziffr records it, or asks where it is unsure. An Owner or Admin can turn it off in [Workspace settings](16-workspace-settings.md#quick-add) |
| **A Feed** | Numbers that already sit in another system, such as a CRM, a shop or a data warehouse | Nothing: the Feed sends the numbers on a schedule |
| **The API** | Your own programs and automations, such as an n8n or Zapier flow | Nothing: the program sends the numbers. [Connections → Coming in → Send values with a Feed](app:/connectors/coming-in/send) has the call to copy for each of your Metrics |
| **An AI assistant** | People who already work with an assistant such as Claude | Asks the assistant to look up or send in a number |

Every value goes through the same checks, whichever way it came: how the Metric makes a period's value (its **In-period Aggregation**), Approval of Unusual Values and Locks.

### How Ziffr reads a number you send

Ziffr reads every number the same way, whichever way it came in: a reply, the form link, a pasted Breakdown or a Target Series.

- **Either way of writing works.** `1,5` and `1.5` are both one and a half; `1.234,5`, `1,234.5`, `1 234,5` and `1'234.5` are all the same number. You may add a sign (`-5`, `+5`) or `k`, `M` and `bn` (`2,5k` is 2,500, `1,5 bn` is 1,500,000,000).
- **One case depends on your Workspace.** A single dot or comma followed by exactly three digits, such as `1.500`, could be either. Ziffr reads it the way your Workspace writes numbers (its Number Style, see [Workspace settings](16-workspace-settings.md)): fifteen hundred where you write `1.234,5`, one and a half where you write `1,234.5`.
- **In a reply, a number that looks written the other way is asked back.** Where you write `1,234.5`, "4.300" would be four point three, but someone who writes the German way means four thousand three hundred. So when the three digits end in 0, Ziffr records nothing and asks you to send it without the separator.
- **Grouping the Indian way** (`1,25,000`) is read where you write `1,234.5`.

You can answer in a short sentence. Ziffr first takes out the words that name a period and reads them as the period, never as the value: "today", "yesterday", "last week", "this month", "October", "Q3", "week 46", "KW 46", "2026", "FY 2026/27", and dates such as "12.11.", "12/11" or "2026-11-12". Ziffr understands the words of your Workspace's Answer Languages: English, German, French, Spanish, Italian or Dutch ([Workspace settings](16-workspace-settings.md#answer-languages)). Then exactly one number must be left.

A reply to a Prompt records the number at once only when the words clearly give it: the number alone or with its unit or currency, after words such as "it's", "we are at" or "we made" ("es sind", "wir stehen bei" and the like in German), after "Revenue:" or "it is", or at the start before a full stop or a "but", or with the Metric's own unit after its name or one of its Other Names, as in "Auftragswert war 4.300 Euro, sorry for late". A number that merely stands in a sentence, such as "Room 42 is booked", is not recorded: Ziffr asks "Did you mean 42?", and you reply "yes" or send the number alone. A telephone extension ("ext. 42"), a duration ("ask me again in 2 weeks") and a date in a sentence (`Out of office until 5 January.`) are not offered at all. An email signature or postal address under the answer is not read, and a legal disclaimer, company details or a ruler line under it is never saved as a note.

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

Without a Prompt, for example in a new message, a period you name is used instead of the current one. The personal form link is narrower: it records the current period or one you were asked for, and while it lists periods under **For**, what you type may not name a different one (see [While a request waits](10-metrics.md#while-a-request-waits)). Ziffr's reply always names the value and the period as it read them, such as "2 recorded for Sign-ups, week of 9 Nov 2026", so you see a misreading at once.

### The personal form link

Every Submitter has a personal link for each Metric they send in. It needs no password, which is why Contacts such as an outside bookkeeper can use it. The link only lets them send values for their own Metrics: for the current period, or for an earlier one Ziffr asked them for.

If Ziffr cannot read what you typed, it says so under the field, with an example such as "Type a number, such as 88 or 1,250." What you typed stays in the field so you can correct it, and the cursor goes back to it.

### Feeds: numbers from other systems

A **Feed** is a small program that reads a number from another system and sends it to Ziffr, for example the value of open deals from HubSpot every night. A Feed belongs to the Workspace, not to a person, so it keeps working when the colleague who set it up leaves. Its values appear under its own name, such as "HubSpot".

Only Owners and Admins create Feeds. Your technical colleague, or whoever looks after your systems, runs the Feed where you like: on a server, in a scheduled job or in an automation tool. Ziffr comes with two ready-made kinds: one for people who write a little code, and one that only needs a database query per Metric, which suits a data warehouse.

**Making a Feed in one go.** On the Feeds page (Connections, Coming in, Feeds), **New Feed** is one form with one **Create Feed** button. You give it a name; choose what sends the numbers, either **An automation tool (n8n, Make, Zapier)** or **My own program or another Feed kit (SQL, GitHub, usage)**; tick the Metrics it may fill and, for each, an optional **Figure** (which number of the other system that Metric takes); for an automation tool choose **How often it runs** and the time zone; and choose whether to **Create a key now and show it once**, with its name and an end date. Ziffr checks everything first and saves nothing if one part is wrong, and says which. After Create Feed the key is shown once, and for an automation tool the download buttons for the n8n and Make files appear (Zapier takes text to copy, one link away). A Feed that already exists keeps its small separate Save buttons for the name, the schedule and each key.

**Templates for n8n, Make and Zapier.** On the page [Send values with a Feed](app:/connectors/coming-in/send), **Templates** opens a panel on the right with a switch for the tool. Tick the Metrics (the first one is ticked for you), pick the Feed or name a new one, and tick **Make a new Feed Key and show it once** if you want a key. Under **n8n** each template is a file to import (**Workflows, Import from file**). It already holds this Ziffr's address and an empty credential named for the Feed (**Ziffr Feed Key: ** and the Feed's name) on each step that talks to Ziffr, and a note called **Start here** with the three things left: open that credential and paste your Feed Key as `Bearer`, a space and the key, once; connect the other system; press **Execute workflow** and switch it on. The file holds no list of Metrics (the flow asks Ziffr which Metrics the Feed fills, so a Metric added later needs no new download) and never the Feed Key. Under **Make** there is one blueprint that sends values to the Feed (**Import Blueprint** in a scenario) with the same steps as a note on its module: put your Feed Key after `Bearer` in its Authorization header and your number where the body says `REPLACE-WITH-NUMBER`; under **Zapier** you get text to copy into a Webhooks by Zapier step. A button that cannot be used yet says why under the list, for example "Tick at least one Metric." or "Name the new Feed." No file ever holds the Feed Key. After a download the panel shows **Next steps** under the Download buttons, and scrolls to them: a numbered list in plain words with your own values in it (your Ziffr address, the slugs of the Metrics you ticked, the name of the Feed), the name of the credential to open (**Ziffr Feed Key:** and the Feed's name), a link to **Connections, Coming in, Feeds** where the Feed Key is made, a line that says honestly whether that template was ever tried against a real account (and, if only an earlier version was, that this version has not been), and a short list of what to watch on the first run. The last step is **Check my setup**: its link (written out in full in the email too) opens that Feed's check on the Feeds page, which should list every Metric as ready; the Feed's last call then shows `changed`. **Email me these steps** sends the same list, with the same line, to your own address, at most three times an hour; it never contains a Feed Key, and a Practice Workspace sends no email (copy the steps from the screen). The same steps are on each template's page in the [automation guides](https://docs.ziffr.net/automations/).

**Which figure, and when a period is filled.** The optional **Figure** of a Metric on the Feed says which number of the other system that Metric takes, for example `closed` (deals won) or `pipeline` (open deals). Add a Metric later under its **Who submits**, type its figure, and the next run files it: nobody opens n8n again. A plain figure can be set by the Metric's owner or an Editor; a figure for one person, such as `closed:owner=1234567` (the person's number in the CRM), and any figure that names a question of a survey sheet, such as `avg:satisfaction-score`, only by an Owner or Admin, because the Feed's key sees everyone's data and a question picks which column of the sheet reaches the Metric. Each run files the last period that has ended and is still empty, for a weekly, a monthly and a quarterly Metric alike, and never touches a period that already has a value. A figure like deals won can be asked for any past period. A figure like the open pipeline exists only as it stands now, so for two days after the period ended (the closing window) it is filed as it is; after that it is still filed, so the period is not left empty, but with a Value Note such as "Approximate: filed 4 days late, read as it stood on 17 Dec". Open the period's page to see that note.

**How often it runs.** Under each Feed on the Feeds page (Settings, Feeds) the field **How often it runs** says when its automation sends: every hour, every day, every few days (1 to 31) or on chosen weekdays, at a time and in a time zone (the Workspace's unless you pick another). Until you change it, it is once a day at 06:00. The schedule is written into the file of a template that is marked as using it; a template without that mark runs on its own timing, and its download says so. After a change you download the file again and import it again in your tool; **Download the file again** beside the field takes you to the page. Zapier shows the schedule as a line to set in the Zap. A refused batch is kept under its `Idempotency-Key` for 24 hours and answered the same way even after you fixed the cause; change the batch or wait 24 hours (the templates already add a salt to the key).

**Check my setup.** Under each Feed on the Feeds page, **Check my setup** opens a panel (the whole screen on a phone) for Owners and Admins. It tells you in plain words whether the Feed is ready: which Metrics it should fill and which it does, with what to open and change for each one that is not ready (for example "Open Revenue, then Who submits, and add HubSpot"); its Feed Keys with their end date and when each was last used (a key never used says that n8n has not reached Ziffr yet, so check the credential and the Ziffr address); how the last call ended; and when the automation should run. If you are not sure a key is the right one, paste the whole key into the field (a leading `Bearer ` is fine, as copied from n8n): Ziffr says whether it is one of this Feed's keys, revoked or ended, and forgets it at once. It sends and reads no value, and Metrics you may not change are only counted.

**How a Feed updates.** A ready-made automation for a Feed (an n8n workflow) can read the other system on a schedule, which is how every one of them is shipped. Where the other system can tell it when something changes, you may choose instead “When something changes”, or “Both”: it then also reads everything once a day, so a missed message is caught. Switching only turns the starting points on or off; which numbers are read and how they are mapped never changes, and a number that arrives twice is not counted twice. Airtable is the first source that can do this, with two limits you should know. Airtable ends a change webhook after 7 days without a refresh, so the automation asks Airtable to keep it alive every day; if you switch the automation off for more than a week, make the webhook again. And Airtable's free plan has no outgoing webhooks, so on the free plan only “On a schedule” is possible.

**What a call means, and how the period's figure is made.** Every number a Feed sends is kept as a **Raw Record** of its period, and the Metric's **How a period's value is made** decides the period's figure (see [Two different questions](10-metrics.md#two-different-questions)). A new Feed is in **State** mode: a call is the full set for each period it names, and the Feed's newest set replaces its own earlier one, so the nightly resend of the same numbers changes nothing. The Feeds page then says **last call: unchanged** (nothing differed) or **changed** (something was recorded), or **refused**. A Feed that already ran before keeps **Events** mode: every value it sends stays. How periods add up into a quarter or a year is a separate choice on the Metric, **How periods add up**; with Average, a quarter is the plain average of its months, not weighted.

When a Feed is connected for the first time, it can bring in the history of past periods, such as the last two years. These values are an **Import**: they are marked as imported and are not checked as Unusual Values, so a first import does not flood anyone with Approvals.

A Workspace may hold only so many stored values at once (its **allowance on Raw Records**, 100,000 unless your plan or your Installation Admin sets another). It is a safeguard against a Feed that sends far more than it should, not a limit on what you may track. When it is reached, the next value is refused with the code `raw_allowance` (HTTP 409, so a program or an n8n template can read it and wait), the Workspace's Owners are told once, and nothing is deleted or changed. Raising the allowance lets values through again.

**When a person and a Feed disagree.** Each Feed has a switch, "Feed wins over other channels", under Feeds in the Workspace settings (Owners and Admins). It is on by default. While it is on, a changed set from the Feed replaces what people entered by hand for that period (values from other programs stay), and the Owners are told which Feed did it. Undoing the Feed's write brings the hand-entered value back. While it is off, the value entered by hand stays, the Feed's changed set is refused and the Owners are told once. If the period already holds a rolled-up summary of earlier values, the Feed's changed set is refused and the Owners are told, because the summary cannot be split. A set the Feed already sent is never counted twice in either case, and a locked period is not changed.

A Feed is never sent Prompts. If a Feed's value is missing after the Due Date, the Workflow tells the Metric Owner, so a broken Feed gets noticed.

### An AI assistant

The **MCP Server** lets an AI assistant read the Metrics you may see, send in values and build dashboards. An assistant on the internet, such as Claude.ai, connects by your Ziffr's address and you approve it ([Connecting an assistant](17-your-settings.md#connecting-an-assistant)); one on your own computer uses an Access Key you create. The assistant sees no more than you allow. What to ask it, and the ready-made requests it offers, are in [Working with an assistant](17-your-settings.md#working-with-an-assistant).

It cannot add people, and says where you do that.

## How Ziffr reaches people

A **Connection** links Ziffr to an outside service people already use. Through it, Ziffr sends Prompts, reminders, questions, tasks and replies, and brings the answers back.

- **Email** sends real messages in the look of your team default Theme: its logo (a PNG or JPEG; otherwise the Workspace's name), accent colour and footer, readable in light and dark mode, with the same words as plain text beside it. Links are buttons or a few words, not long addresses. Replies record the number, answer in a Thread or propose a Correction. See [Decks and Themes](14-decks-and-themes.md#outside-the-app).
- **Slack** is connected once for your Organisation, by an Organisation Admin (on a self-hosted Ziffr, by an Owner or Admin of the Workspace). Each Workspace then switches Slack on for itself: an Owner or Admin taps **Use Slack in this Workspace** under **Connections**, and if another Workspace of the Organisation connected the same Slack workspace, "Add to Slack" does the same and says Slack is switched on here. Your channels names the Slack workspace, the Organisation that connected it and how many of its Workspaces use it. Ziffr then sends direct messages with a side bar in the Theme's accent colour; people answer in the message's thread or press a button: to approve an Unusual Value, to enter all the numbers of one message (**Enter all**), or to answer a [question for a note](10-metrics.md#asking-for-a-note) (**Add a note**, **No note**). Slack's bot name and icon are set with the Slack app. One Slack workspace belongs to one Organisation: if "Add to Slack" says it is already connected to another Ziffr organisation, ask an Organisation Admin there, or your Slack admin. Disconnecting is for an Organisation Admin and ends Slack in every Workspace of the Organisation. You can switch Workspace at the top of the menu. The Organisation's Slack connection and each person's Slack link belong to the Organisation and the person, so neither is in a Workspace Export, and erasing a person removes both. If you use Slack in more than one Workspace, send the word `workspace` in your direct message with Ziffr: it tells you which Workspace the next number you send goes to and lists your others; `workspace 2` or `workspace` and a Workspace's name switches, and Ziffr confirms it. The slash form `/workspace` does the same, but only after the Slack app was added again. The choice stays until you change it, and only Workspaces you are a member of are ever named. Slack must be added to Slack again once for the command to appear; the Slack panel says so. Telegram messages keep the same words and buttons; the bot's name and picture are set in BotFather.
- **Telegram** reaches only people who linked their own account. It is turned on per Workspace.
- **Several Workspaces in Telegram or Teams.** If you linked the same account in more than one Workspace, a number you send without replying to a message needs to know where it goes. Send `/workspace` (in Teams `/workspace` or just `workspace`): Ziffr says which Workspace you are sending to, lists your others by number, and tells you how to switch. `/workspace 2` or `/workspace` and the Workspace's name switches and confirms; the choice holds until you change it, and every answer to a number sent this way starts with the Workspace's name. Until you choose, Ziffr records nothing and tells you to send `/workspace`. A reply to a message from Ziffr always goes to the Workspace that sent it, whatever you chose. Only your own Workspaces that use the app are ever named; a name or number that is none of them gets the same answer whatever the reason. In Telegram the command also shows in the bot's command menu.
- **Microsoft Teams** is offered only where whoever runs this Ziffr set up a Teams bot, and an Owner or Admin connects it to a Workspace once ([Microsoft Teams](16-workspace-settings.md#microsoft-teams)).
- **WhatsApp** is a preview, offered only where whoever runs this Ziffr switched it on. An Owner or Admin connects the Workspace's own Meta account ([WhatsApp](16-workspace-settings.md#whatsapp)); where your Organisation has several Workspaces, an Organisation Admin connects one app and one number for all of them and the Owner or Admin of each Workspace switches it on. People link their own WhatsApp; if you are in several Workspaces, reply "workspace" to see them and "switch 2" to change where your numbers go. Meta charges your WhatsApp Business account; Ziffr adds nothing. Steps at Meta: the [WhatsApp guide](../guides/whatsapp.md). Without a connection WhatsApp only fills the Outbox.

### Chat apps when you are in several Workspaces

One chat app connection serves all your Workspaces. Who sets it up: an Organisation Admin connects Slack, and WhatsApp's Meta app and number, once for the Organisation; the Owner or Admin of each Workspace then switches it on for that Workspace ("Use Slack in this Workspace", "Use WhatsApp in this Workspace"). Telegram and Teams are switched on in each Workspace.

To say which Workspace a number goes to, use the same word in every app:

| App | What you send | What happens |
| --- | --- | --- |
| **Slack** | `workspace` in your direct message with Ziffr (`/workspace` once the Slack app was added again) | Shows your **Current Workspace** and lists the others; `workspace 2` or `workspace` and a name switches it. |
| **Slack** | `/ziffr`, `/ziffr week`, `/ziffr my week` in your direct message with Ziffr | Sends you the Round-up of your numbers (a heading and a short list for each group, one line for each Metric), or what is due from you, as a message with an **Open in Ziffr** button. Slack must be added again once for the command to appear. |
| **Telegram** | `/workspace` | The same. |
| **Microsoft Teams** | `/workspace` or `workspace` | The same. |
| **WhatsApp** | `workspace`, then `switch 2` | Lists your Workspaces; `switch 2` changes the Current Workspace. |

The rules are the same everywhere:

- A number you send without being asked goes to your Current Workspace, and the answer names it.
- If you are in several Workspaces and have not chosen one, Ziffr refuses the number, records nothing, and tells you to send `workspace` (or `/workspace`; in Slack only the word, unless the Slack app was added again) to choose. Send the number again afterwards.
- A reply to a message from Ziffr always goes to the Workspace that sent the question, whatever your Current Workspace is.
- A Combined Prompt names its Workspace in its first line when you belong to more than one.
- Only Workspaces you belong to, and that use the app, are ever named.
- Slack added before `/workspace` existed must be added to Slack again once, by an Owner or Admin (an Organisation Admin on Ziffr Cloud), so the command appears; the Slack panel says so.
- WhatsApp messages sent more than 24 hours after you last wrote name the Workspace when you are in several. They use new message templates that Meta must approve first; until then those messages wait in the Outbox.

Each person sets a **Delivery Preference** under **Your channels**: where they want to receive questions, tasks, reminders and replies. The team sets a default, and whoever sends a question can choose another channel for that one message.

Everything Ziffr sends shows up in the **Outbox**, newest first, with what it said, where it went and, for email and Slack, whether it was really sent. Find it under [Connections → Going out → Messages to people](app:/connectors/going-out/messages). It shows the newest 20 and a **Show older** button for the rest.

### Ask Ziffr in chat

In Slack, Telegram and Microsoft Teams you can ask Ziffr a question in your **direct message** with it. Ziffr answers from the numbers you may see, worked out by Ziffr itself, with no AI model and no cost. It answers only you, and only in your direct message: a channel, a group or another bot's message is ignored.

| Write | You get |
| --- | --- |
| "how are we doing?", "wie läuft es?" | A short Home: up to six Metrics with their latest value and change (the ones you pinned to Home, else those you own, else the ones updated last), then two or three lines on what needs your attention, such as "2 things are waiting for you". Free and without a model. |
| `round-up`, `week`, `month` (in Slack also `/ziffr`, `/ziffr week`) | The Round-up: what moved (a percentage in points, such as −1.2 pts), what is missing, what is unusual, Heads-ups and Takeaways, with links. |
| "what is waiting for me", `waiting`, "my tasks" | The things only you can do now, numbered: Approvals, Tasks and Questions asked of you, and Questions or Tasks you asked that were answered. Free and without a model. |
| `done 2`, `reply 1 <your words>`, `close 3`, `approve 4`, `send back 4 <what to check>` | Acts on the item with that number **from the list Ziffr last showed you** in this chat app (about 30 minutes), so a list that changed since never hits another item. Ziffr first shows what it will do, and you answer with a plain `yes` ("ja", "ok"); any other message cancels it, and it lapses after ten minutes. For an approval it shows the Metric, period, value, who sent it and why it is held, and asks "Reply yes to approve, or anything else to cancel."; if the value changed since it was shown, nothing is approved and you see it again. If the value cannot be shown, nothing is approved or sent back in chat and you are sent to Ziffr. You never type a number from a record or a code. Works where Ask Ziffr and chat changes are on for the Workspace (Workspace, Ask Ziffr); you may only do what you may do in Ziffr: only the person asked marks a Task done, only the asker closes, only the Approver approves, never your own value. |
| A Metric's name, with a period if you like: "revenue", "revenue august" | Its figure for that period, the period before and its Target, with a link. |
| `my week`, "who has not answered" | What is due from you, and what is still open. |
| `/away`, `/away until Friday`, "I'm back" | Shows, sets or clears your [Away dates](17-your-settings.md#away). |
| `help`, "how can you help me", "what can you do" | A few examples of what works, with or without a Model Key. |
| A greeting in front, or another word order: "Hello, which numbers I have? And what you can do?", "how we are doing" | The same as the plain words. |
| `my Metrics`, "which metrics do i have", "which numbers I have" | The Metrics you may see, each with its period and latest value (the first 15, then "and N more"), with a link. Hidden Metrics and ones you may not see are left out. If you see none, Ziffr says how to add one. |
| "please make for me new number: bread I sell each day", "create a new metric", "erstelle eine neue Kennzahl" | Chat cannot create a Metric and records nothing: Ziffr says to choose New metric in Ziffr (with the link), or to ask your own assistant over MCP. |
| `undo`, also "undo please" or "bitte rückgängig" | Takes back the last value you sent from that chat. |
| Words Ziffr cannot take: "today i sell 142 breads", "correct Bread sold to 124 please", "undo please, that was wrong" | Nothing is changed, and the answer ends with the exact message to send, such as "Send: Bread sold 142" or "send: undo". |

A question is never recorded as a value. If a message holds one Metric and one number, Ziffr asks "Did you mean to record 42 for Revenue?" with **Yes** and **No**, and records nothing until you press Yes. A name Ziffr does not know, or one of a Metric you may not see, gets the same "I do not know a Metric called that"; Ziffr never says that a hidden Metric exists.

"I cannot answer that here" means the question is not one of the above. Ziffr says what does work and, where your message holds a number or names a Metric you send values for, the exact message to send. Ziffr only repeats a number you typed, names up to three of your Metrics where it is not clear which you mean, and writes `<number>` where it is not clear which number. For open questions, connect your own assistant ([An AI assistant](#an-ai-assistant)).

On a Team or Business plan, a Workspace that has connected its own Model Key can have Ziffr answer open questions in your direct message too. Ziffr first says "One moment, I am looking…", then sends the answer. It answers one question at a time per person: a second one while the first runs gets "I am still on your last question" and is not counted. The answer is built only from numbers you may see. That includes [Hierarchies](24-hierarchies.md): you can ask about an item and what is below it, as far as your access reaches. Where Ziffr cannot check any part of what the assistant wrote and has no figure to show, it gives the same "I cannot answer that here" line with what does work, never only "I could not check part of this". In a Slack channel or a group Ziffr still gives the fixed line.

#### Doing things by chat (Chat writes)

Where your Workspace has switched on **Chat writes**, you can also ask Ziffr in your direct message to **record a value** or to take one back, for example "set revenue for August to 42". Chat writes is **off to begin with**, even where Ask Ziffr is on. An Owner or Admin switches it on in [Workspace settings](16-workspace-settings.md#ask-ziffr), and only where Ask Ziffr has its key. If Ziffr shows you no confirmation in your chat app, it is off for your Workspace.

What happens, step by step:

1. You write what you want. Ziffr never records from your words alone.
2. Ziffr shows you what it would do, in its own words: the Metric, the period, the number and, where one is there, what stands now ("Record 42 for Revenue, August 2026? Now: 39."). Ziffr writes this text itself, not the AI model, so you read what will really happen. With several values the list shows each one. A number only counts if you wrote it with digits in your message.
3. You press **Yes** or **No** (Slack, Telegram and Microsoft Teams). Nothing is recorded until you press Yes. Only you can press it, in the same chat, on that message, within 10 minutes. After that the buttons say it took too long and nothing happens.
4. Ziffr records it as you, with your own rights, and tells you what it did. To take a value back, ask for "undo": Ziffr shows what it would take back and asks you first.

On **WhatsApp**, which has no buttons, you answer by typing: reply to Ziffr's message with `yes` (or `y`, or `ja`) or `no` (or `nein`). The reply must quote that message and say nothing else; "yes, but 43" does nothing and the proposal stays open.

If the value changed while you were deciding (someone else recorded one), Ziffr says "That changed while you were deciding", shows what stands now and records nothing. Say it again if you still want it. If a value would wait for approval, the summary says so before you press.

### Ask a colleague in chat

In your direct message you can type "ask Anna why cost went up in November" or "give Anna a task to add a note to Revenue by Friday" (in German "frag Anna ...", "gib Anna eine Aufgabe ..."). Ziffr finds the person among those you may see and the Metric among those you and they may see; where a name fits several, it lists numbered choices and you answer "pick 2". Then it shows who gets what and waits for "yes send 48213" (the number it showed) within ten minutes. Only that yes sends the Question or Task, once, as you, under the same rules as in the app. This needs no AI model; it is off only where your Workspace has switched **Chat writes** off, and a Guest cannot ask people.

What Ziffr **never** does in chat: delete anything, share anything, approve or send back a value, or change who may see what. It records values and takes recorded values back, nothing else. A day allows a limited number of prepared changes and values for you and for the Workspace (see [Workspace settings](16-workspace-settings.md#ask-ziffr)); whoever has used them is told so, and it starts again at midnight. Switching Ask Ziffr or Chat writes off also stops a change that is waiting for a Yes.

If you have not linked your account yet, Ziffr only asks you to link it. If you are in several Workspaces, the answer names the Workspace it is about; see [Chat apps when you are in several Workspaces](#chat-apps-when-you-are-in-several-workspaces). In Slack, a slash command typed in a channel shows a fixed line pointing to your direct message, with no numbers. WhatsApp stays a preview where it is switched on. It answers these same questions in your direct chat, and only while the 24-hour window is open (you wrote to it within the last 24 hours).

### Send yourself a test message

To check how Ziffr reaches you, send yourself a **Test Message** by email, Slack or Telegram. It goes only to you: to the address you signed in with, or to the Slack and Telegram account you linked. The words are always the same (the Workspace's name and the way you tested), nothing in it can be answered, and Quiet Hours do not hold it. It shows in the Outbox marked **Test**.

- You can send up to 3 test messages by one way in 10 minutes, and up to 20 a day in all (5 a day in a trial). Questions, Tasks and reminders you give yourself count towards the same day ([Asking yourself](15-actions.md#asking-yourself)). Over a limit, Ziffr says which one and how long until you can try again.
- When a way is not set up, the test stays in the Outbox and says what is missing: no mail server, no Slack app or Telegram bot on this Ziffr (whoever runs it adds one on the Installation settings page), Slack or Telegram not turned on in this Workspace, or your own account not linked yet.
- Test messages work in a trial, where they count towards the messages a day of the Trial Limits, with a smaller cap of 5 a day for each person so they cannot use up the trial's messages. They are not available in the demo, to Guests or through Access Keys.
- Owners and Admins can see in the Audit Log that someone sent a test, and by which way, never the address.

### Check that a channel works

Each channel on **Connections** and **Your channels** has a **Send a test message** button. Ziffr sends you one short message there and asks you to reply. When your reply arrives, the row shows a green **Works** check mark. The page updates by itself.

- Any short answer counts, such as "ok". It is never taken as a number.
- By email, the reply must come from the address Ziffr sent to, and your mail provider must vouch for it. Otherwise the row says **Reply not counted** or **Reply not verified**, and the right reply still counts afterwards.
- In Slack, reply in the thread or write in the same chat. In Telegram, Teams and WhatsApp, reply to the message or write soon after it.
- A test waits 24 hours. It goes only to you and counts towards the limits of test messages.

## How numbers go out

- **Dashboards and decks** are shared inside the team with Shares.
- **View Links** show one dashboard or deck to someone outside the team, such as an investor or your advisory board, without a login. A View Link ends on a set date, can be revoked, and shows either live numbers or the numbers as they were when it was made.
- **Decks** are exported as PowerPoint or PDF for meetings and email.
- **Webhooks** send a program signed messages about what happens in the Workspace, such as a task given or a value recorded. An Owner or Admin sets a Workspace Webhook; where the Workspace allows it, a person adds a **Personal Webhook** that hears only what they may see ([Your Webhooks](17-your-settings.md#your-webhooks)).
- **Alerts** tell one person, through their Delivery Preference, when a Metric's latest value crosses a level they chose ([Your Alerts](17-your-settings.md#your-alerts)).
- **Calendar Links** show a person's Schedule in their calendar app, as all-day entries that link into Ziffr. Anyone with the address sees what it shows ([Your settings](17-your-settings.md)).
- **Programs** can read Metrics and dashboards through the API with an Access Key, limited to what the key's person may see.
