<!-- part: Run your Workspace -->
<!-- screens: apps/web/src/app/connectors/**, apps/web/src/app/sources/**, apps/web/src/app/settings/keys/**, apps/web/src/app/settings/feeds/**, apps/web/src/app/settings/webhooks/**, apps/web/src/app/settings/tags/**, apps/web/src/app/inbox/** -->
<!-- covers: packages/core/src/tokens.ts, packages/core/src/feeds.ts, packages/core/src/webhooks.ts, packages/core/src/personal-webhooks.ts, packages/core/src/deliveries.ts, packages/core/src/tags.ts, packages/core/src/scheduled-exports.ts, packages/core/src/calendar-links.ts, packages/core/src/spreadsheet-links.ts; terms: Access Key, Feed, Webhook, Connection, Delivery, Tag -->
# Connections and data flow

Here you connect the apps Ziffr talks to, let other systems send numbers in, and send numbers and messages out. Use it when you set up a Workspace, or when you wonder where a number came from or where a message went.

The Library, Starter Kits and Tags of the Workspace menu are here too.

## Connections

Open [Workspace → Connections](app:/connectors). Everyone sees it. It has three tabs, **Channels**, **Coming in** and **Going out**. Each tab is a list of rows, and a row opens its own page. A Guest has no **Coming in**. Old addresses lead to the new places. **Channels** also links to **Add your numbers**, for numbers you already keep in Excel or Google Sheets ([Adding values](11-adding-values.md#add-your-numbers-from-excel)). On a phone only **Who gets what** says it is easier on a larger screen (see [Screens made for a larger screen](02-getting-started.md#screens-made-for-a-larger-screen)). The bigger picture is in [Connecting Ziffr](06-connecting.md).

### Channels

**Channels** shows where Ziffr reaches you and your team: **Email**, **Slack**, **Microsoft Teams** (where offered), **Telegram** and **WhatsApp**. Each row says whether it is set up and opens with **Manage** or **Set up**. Under the list, **Connected assistants** leads to the page for AI assistants, which are not a channel.

Each Workspace sets up its own chat apps. A channel's page shows:

- the name, and **Connected** or **Not set up**;
- one sentence on what it does;
- **This Workspace**: how it is set up, and what Owners and Admins can do;
- **You**: your own account there. A link to your chat account counts for this Workspace only.

Where a chat app cannot be set up from here, the row says why and links to **How to set up**. Whoever runs this Ziffr also gets a link to [Installation settings](29-installation-settings.md). In a Trial Workspace the line also names the limit.

In an Organisation on hosted Ziffr, an Organisation Admin connects Slack once. Each Workspace's Owner or Admin then chooses **Use Slack in this Workspace**. If the Workspace that connected Slack is closed or deleted, the connection moves to another Workspace of the Organisation that uses Slack, or ends if there is none.

### Email

There is nothing to set up for each Workspace. Messages go to the address you sign in with. Whoever runs this Ziffr sets up its mail server, in the server's settings or on [Installation settings](29-installation-settings.md). Until then Ziffr keeps what it would send in the Outbox. If you stopped requests and reminders by email, **Get them by email again** is under **You**.

### Slack

The Slack row works when this Ziffr is set up for Slack (never in the demo). To connect:

1. Open **Connections** and choose **Slack**.
2. Press **Add to Slack** (Owners and Admins). Approve in Slack.
3. Back in Ziffr, a line says whether it worked. If Ziffr refuses first, the reason shows below the button.

Once connected, the row says how Slack knows you: by your email address, or because you linked your account. If your Slack address differs from your sign-in address, link your account.

| Option | Who | What it does |
| --- | --- | --- |
| **Add to Slack** | Owners and Admins | Connects one Slack workspace. |
| **Reconnect Slack** | Owners and Admins | Shown while Ziffr may not send under your Workspace's name and logo. It takes you to Slack again; once granted, messages carry the Workspace's name and its Theme logo. If Slack still refuses, whoever runs this Ziffr adds the permission `chat:write.customize` to the Slack app. Messages keep the app's name meanwhile. |
| **Disconnect Slack** | Owners and Admins | After asking, stops all messages there and forgets who was found on Slack. |
| **Link my Slack account** | Everyone not yet linked | Gives a short code. Within ten minutes send the Ziffr app on Slack "link" and the code. |
| **Link another account** | Everyone linked | The same, to replace your Slack account. |
| **Disconnect my Slack account** | Everyone linked, also Guests | After asking, ends only your link. A waiting code stops working and what you send from Slack is no longer answered or kept. Ziffr does not look for you by email address again until you link with a code. |
| **Get them on Slack again** | Whoever stopped them | Shown if you pressed "Stop these on Slack" under a Prompt or reminder. |

A Slack workspace connects to one Ziffr Workspace only. When a Slack account becomes yours, Ziffr emails you: see [When an account is connected to you](#when-an-account-is-connected-to-you).

### Telegram

The Telegram row works when this Ziffr has a Telegram bot (never in the demo). Whoever runs this Ziffr sets up the bot, in the server's settings or on [Installation settings](29-installation-settings.md). If Telegram does not accept the bot's token, the row says so.

To use it, an Owner or Admin presses **Turn on**. Then each person presses **Connect Telegram**, opens the link within ten minutes and taps **Start** in Telegram.

| Option | Who | What it does |
| --- | --- | --- |
| **Turn on** | Owners and Admins | Lets Ziffr send by Telegram to everyone who connects. It is off until then. The page names the bot, such as @acme_ziffr_bot. |
| **Turn off** | Owners and Admins | After asking, stops messages. People stay connected. |
| **Connect Telegram** | Everyone, while on | A link to the bot, valid ten minutes. |
| **Disconnect** | Everyone connected | Ziffr no longer reaches you on Telegram in this Workspace. |
| **Get them on Telegram again** | Whoever stopped them | Shown if you pressed "Stop these on Telegram". |

A bot cannot find anyone by email or phone number, so each person connects once per Workspace. A Contact connects on their [personal form](11-adding-values.md#the-personal-form-link) and confirms from an email, so they need an email address. To stop everything, send the bot `/stop` or block it. Numbers and questions sent this way pass through Telegram's servers, and Telegram can read them.

### WhatsApp

WhatsApp is a **preview**. It exists only where whoever runs this Ziffr switched it on, never in the demo. Your Workspace brings its own Meta account and number, and **Meta charges your WhatsApp Business account**. Ziffr adds no price. The steps at Meta, and what is not yet tried with a real account, are in the [WhatsApp guide](../guides/whatsapp.md).

1. An Owner or Admin opens **Connections** and chooses **WhatsApp**.
2. Under **Set up WhatsApp**, paste the **App ID**, the **App secret** and the **System user access token** from Meta. Ziffr may also ask for the **WhatsApp Business Account ID**, the **Number to use** and a six-digit **PIN**.
3. Press **Connect WhatsApp**. The options are then under **WhatsApp setup**.

| Option | Who | What it does |
| --- | --- | --- |
| **Checklist** | Owners and Admins | Shows what is done and left, and what to do for each open item. |
| **Message templates** | Owners and Admins | The three messages Meta must approve (Prompt, reminder, news about a question, task or reply). **Submit again** sends them again. |
| **Allow templates Meta classes as marketing** | Owners and Admins | Off at first. Meta charges more for these. |
| **Messages a month at most** | Owners and Admins | 500 at first; every message counts. At the cap messages wait in the Outbox and Owners and Admins are emailed once. |
| **Disconnect WhatsApp** | Owners and Admins | After asking, deletes the kept credentials. Queued messages fail. Links are kept for the same number. |
| **Connect WhatsApp** (under **You**) | Everyone, once connected | Opens a chat with the number with a one-time code. Send it within ten minutes and reload. |
| **Disconnect** | Everyone connected | Stops messages to you. Sending `STOP ALL` in the chat does the same. |

An app and a number serve one Workspace. In an Organisation with several Workspaces, an Organisation Admin connects one Meta app and number once. Each Workspace then has **Use WhatsApp in this Workspace**. Only the Organisation Admin disconnects, sets the monthly cap or allows marketing templates.

WhatsApp is never a fallback: only people who chose it get messages there. Outside 24 hours after someone last wrote, only approved templates can be sent, so a message may wait. Approvals are decided in Ziffr. Meta can read the messages.

### Microsoft Teams

Teams works only where whoever runs this Ziffr set up a Teams bot, never in the demo or a Nordwind Workspace. Owners and Admins set it up under **Set up Teams** (later **Teams setup**). Once an organisation is connected, each member sees their own part.

1. **Add Ziffr to Teams.** Press **Download the app file** and upload it in Teams (**Apps**, **Manage your apps**, **Upload an app**). If Teams does not let you, your Teams administrator uploads and installs it. It can take some minutes to appear. Upload again only when the row shows a new version.
2. **Connect it.** **Open Teams and send** opens the chat with a `connect` message typed. Press send within ten minutes. Under **Teams didn't open?** you can copy it. A code works once, and only while you are an Owner or Admin.
3. The page updates and says who connected and when. Your own account is linked too when it uses the address you sign in with, unless you had already linked one with a code; **Not me** removes that. Otherwise each person links their own account. Sending someone else's code never links the sender. One Teams organisation can serve several Workspaces, each with its own code.

On **help**, a greeting or a new chat, the app says it collects numbers and is no chat assistant, and tells an unknown account how to link, naming no Workspace, person or number (at most three such answers an hour). A message without a number that it cannot use gets "I didn't understand that."

**Disconnect Teams** makes the Workspace forget the organisation, all links and waiting codes, and fails what still waits. The app stays until your administrator removes it.

#### What Ziffr sends by Teams

Teams becomes a way you can pick for your messages, usually after Slack and before Telegram. Each number asked is one card. The **Outbox** shows each as waiting, sent or failed, also when Ziffr finds nobody in Teams. One person gets at most 20 an hour and causes at most 300 a day.

##### Answering in Teams

Answer in your private chat with the Ziffr app. Ziffr accepts answers only from the account it sent the card to, for 30 days, at most 20 per card.

| You do | What happens |
| --- | --- |
| Type a number in the card's field and send | The card shows what was recorded. A card with several numbers has a text field; it is replaced once all are in. A card answered another way says so. |
| Type a number as a message | Counts when exactly one request waits for you across your Workspaces; the answer names Workspace, Metric and period. Otherwise it is a value sent unasked, where allowed, or you are told to use the card. |
| Write something like "Calories 900" | Goes to [Quick add](11-adding-values.md#sending-a-value-unasked), with **Undo**. It also answers your own open request for that period, asks with buttons when unsure and may offer to create a Metric. A button stays after you press it; pressing again changes nothing. Messages with a file, card, quote or forward, or starting with "/", and messages in team or group chats, are not taken. |
| Write in a question or task card | Your words go into the Thread. `Correction: 1,234` proposes a Correction. |
| Press **Approve** on an approval card | Approves. Text in the field only goes into the Thread; to send a value back, open the link. |
| Add a note | The app asks no follow-up questions about it and offers no further numbers. |
| Press **Stop these in Teams** | Stops requests and reminders by Teams from that Workspace, for you. Its Owners are told. **Turn them on again** in Connections restarts them. |

#### Who is who in Teams

Ziffr finds people only among members of the connected organisation who have the Ziffr app: a member by their sign-in address, a Contact by the kept address, matched with the Teams sign-in name. The Teams email counts only with the same domain as the sign-in name. Nobody can link another person's account.

- **Your Teams address differs.** Under **You**, choose **Open Teams and send** (or **Link another account**). Send the `link` message from your own account within ten minutes. This link counts before any address match. A code works once, and not from an account someone else linked with a code. **Not me** removes it; Ziffr may then find you by your address again.
- **A Contact's address differs.** On their [personal form](11-adding-values.md#the-personal-form-link) the Contact presses **Link my Teams account** and sends the code to the app. They get an email, open its link, type the four-digit number the app showed, and press **Confirm**, within 30 minutes. Three wrong numbers end the request. At most three such emails an hour and five a day. Removing the Ziffr app in Teams disconnects them.

Your Teams administrators can change addresses and take over accounts, so connecting means trusting them, as with Slack.

### When an account is connected to you

Ziffr emails a Member when a Telegram, Slack or Teams account becomes theirs. The email goes to the address you sign in with and names the service, account, Workspace and time (in the Workspace's time zone).

| How it became yours | What the email offers if it was not you |
| --- | --- |
| Your own link or code | **Not you? Disconnect it**: a page that works without signing in, asks first, then ends that connection and any waiting code. After disconnecting Slack this way, Ziffr may find you by email again; use **Disconnect my Slack account** to prevent that. |
| Slack found you by your email address | Open **Connections**, choose **Link another account** under Slack, or **Disconnect my Slack account** to end it for good. An Owner or Admin can disconnect Slack for everyone. |

Also tell an Owner or Admin. Where this Ziffr has no secrets key (`ZIFFR_SECRETS_KEY`), there is no button; the email points to **Connections**.

If your account is connected to someone else, Ziffr tells you it is not yours any more, without saying whose it is now. A Contact gets this too. Nothing is sent when you connect the account you already have. An email that could not be sent does not count. A first email about an account in a day always goes; repeats are limited to five an hour and twenty a day. Beyond twenty emails an hour or sixty a day, one email, **Several account connections in Ziffr**, replaces them, at most once an hour. Where this Ziffr sends no email, they wait in the **Outbox**.

### Claude and other AI assistants

The steps are on **Connected assistants** under **Your settings** (see [Connecting an assistant](28-your-settings.md#connecting-an-assistant)), filled in with this Ziffr's address. It is not shown to Guests or in the demo. An assistant that uses an [Access Key](#access-keys) needs one made first.

### Going out

[Connections → Going out](app:/connectors/going-out) holds what leaves Ziffr. You see only the rows you may use; a Guest has **Messages to people** alone.

| Row | What is there | Who |
| --- | --- | --- |
| **Messages to people** | **Who gets what** and the **Outbox** | Everyone; Guests the Outbox only |
| **Release Lists** | [Release Lists](21-release-lists.md) | Owners, where on |
| **Webhooks** | [Webhooks](#webhooks) | Owners and Admins |
| **Scheduled Exports** | [Scheduled Exports](#scheduled-exports) | Owners and Admins |
| **Your Webhooks** | [Your own](28-your-settings.md#your-webhooks) | Members, where allowed |
| **Access Keys** | [Every key of the Workspace](#the-list-of-keys) | Owners and Admins |
| **Links that show data** | View, Calendar and Spreadsheet Links | Owners and Admins |

### Scheduled Exports

[Scheduled Exports](app:/connectors/going-out/exports) write chosen Metrics to files on a schedule, for a BI tool or warehouse. Each **run** is numbered and holds a full copy of the values, so corrections and deletions come through.

1. Share the Metrics with **Everyone** first. Only those are offered.
2. Press **New Scheduled Export**.
3. Fill in **Name**, choose **Metrics** (and **Tags**: a Tag takes the Metrics that carry it at each run), **Format** (CSV or JSON), **Runs**, **At** and **Time zone** (grouped by region).
4. Optional: choose a **Webhook**, told when a run is ready or failed. Tick **An export is ready** and **An export failed** on it; the form says when they are missing. The message holds ids, counts, sizes and the address, never a value or name.
5. Press **Create Scheduled Export**.

The page estimates how large a run is and says when it is too large; such a run fails, nothing is cut short. A Metric not every Member sees any more, or archived, is left out and named in the manifest.

| On an export's page | What it does |
| --- | --- |
| **Run now** | A run outside the schedule. |
| Runs | Time, result, size, rows, Metrics, left out, until when kept (48 hours unless changed), whether fetched (every file of it) or delivered. An expired run not fetched in full shows a warning. |
| **What it writes** | The fields above, to change. |
| **Fetching with a program** | The export's id. Make an [Access Key](#making-a-key) under your own [Access Keys](app:/settings/keys) with **Fetch a Scheduled Export** for this export. Files are fetched by API, not downloaded here. |
| **Send to your storage** | S3-compatible storage (AWS S3, Cloudflare R2, MinIO) or SFTP. Ziffr only writes there. Each run has its own folder; `manifest.json` comes last and means complete. **Test connection** writes one small object. For SFTP compare the fingerprint and press **It matches: confirm**. The login is sealed and never shown again. |
| **Delete Scheduled Export** | Also deletes the files Ziffr keeps, not those already in your storage. |

The files Ziffr keeps are sealed; what you fetch or receive is plain CSV or JSON. They are deleted at once when a Metric in them is deleted, archived or no longer visible. The demo and a Nordwind Workspace have no Scheduled Exports. A [Workspace Export](25-workspace-settings.md#workspace-export) does not carry them. Limits: [Installation settings](29-installation-settings.md#scheduled-exports). More: [Scheduled Exports guide](../guides/scheduled-exports.md).

### Who gets what, where

**Who gets what** is a table of **Delivery Preferences**: one row per person, with **Questions**, **Tasks**, **Prompts and reminders** and **Replies and updates**. On a phone each person is a card.

- **Team default**, the first row, covers open choices. Only Owners and Admins change it. Without one, Ziffr uses email.
- Your row is marked "you". Change it here or under **Your channels**. Other rows are greyed out.
- Under **Prompts and reminders** choose up to three ways: the first and then **Also by**. A Prompt goes by all at once and the first answer counts; reminders use the first only. The team default can be a list too. With none, it reads "Default: every way you've connected".
- A Prompt follows your choice only where the Metric accepts it (its **Values arrive by** list). Otherwise it goes by the first way both allow, in the order Slack, Telegram, email. If none reaches you, it waits in the Outbox as "Not sent" and the owner is told once. The Metric page shows where each person's next Prompt goes.
- Replies about a question or task stay where it started. Whoever asks can pick another way for one message.

### Outbox

The **Outbox** lists every **Delivery** you may see, newest first, as it looks on the other side: 20 at a time, with **Show older**. Each shows the Connection, recipient, time, whether answered or closed, and **Open thread** for a question or task. A **Test** mark is a test message you sent yourself (see [Send yourself a test message](06-connecting.md#send-yourself-a-test-message)); it asks for nothing and cannot be answered.

- What never left Ziffr is **Simulated, not sent** or shows why, such as "Kept in the Outbox: a trial never sends to a Contact".
- Email, Slack and Telegram show **Waiting to send**, **Sending**, **Emailed**, **Sent on Slack**, **Sent on Telegram** or **Not sent** with the reason.
- A Prompt you have not answered may offer **Open the form as** you.
- A Prompt sent several ways shows one Delivery each, marked **One request, 3 ways**. Once answered all read **Answered on**, and any still waiting is not sent.
- You see Deliveries about Threads you may read, and Prompts and notices you sent or received. The form link in someone else's Prompt is hidden.

Owners and Admins find two folded **Run now** buttons. Ziffr does this each morning; use them if the schedule did not run or after adding people. **Ask for missing values now** asks everyone whose current value is missing (people who stopped requests are counted as not sent). **Send due reminders now** reminds of tasks due in two days.

### In the demo

The **Run now** buttons sit in **Demo controls** and say "The demo can't be changed." Under a Delivery, **Answer as** the person then **Send in** the Connection, or **Close ticket as** them, shows what would happen and saves nothing. Where visitors may change the demo, the answer is recorded ("Recorded in the demo"), **Run now** makes requests in the Outbox (one Workflow run a minute) and nothing is sent. **Try sending a value** on the Email and Slack pages leads to **Replies from people**.

### The Inbox of a Nordwind Workspace

In a [Nordwind Workspace](29-installation-settings.md#nordwind-workspace) nothing is sent and no chat app is connected. What would have been sent to you arrives in its **Inbox** (from **Connections**), with **Email** and **Chat** apart and unread counts.

- **Email:** pick a message, type in **Reply** (for a Prompt, the number) and choose **Reply**. Ziffr answers as to a real reply.
- **Chat:** write in **Write to Ziffr**, such as `how are we doing`.
- **Send me a sample Prompt**, **Send me a Round-up**, **Send me an Alert** and the **Show me** buttons each add a message.

Only you see your Inbox.

## Coming in

[Connections → Coming in](app:/connectors/coming-in) shows where values come from. Guests have no such tab. It names only Metrics you see.

| Row | What is there |
| --- | --- |
| **Replies from people** | The Metrics that take replies |
| **Your form links** | Your own form links |
| **Feeds** | [Feeds](#feeds); Owners and Admins, not in the demo |

### Replies from people

This lists the Metrics you see that take answers by email or chat; each opens its Metric. In the demo, **Demo controls** show pretend Slack and email inboxes, marked "simulated". Pick a sender, type a message such as "Deals closed 2" and send it (name one Metric in full or by an Other Name when the sender has several). **Reply** under a Prompt answers as its recipient. Each message shows what happened or "Would be: Recorded": **Recorded**, **Overwritten**, **Added up**, **Kept both**, **Asked back** (the message holds several numbers, or a period that is not the Prompt's or not one the Metric counts in), or why it was rejected (duplicate, not a Submitter, unknown sender, no number, unclear Metric, wrong Source, Derived or Archived Metric, condensed period). Nothing is saved; messages stay marked "not saved" until you leave the page.

### Your form links

Everyone who sends in a Metric has a form link for it. The link is the permission, so keep it to yourself. Opening one shows the form. See [The personal form link](../guides/form-links.md).

## Library

**[Workspace → Settings → Library](app:/settings/library)** keeps **View Designs** (your own and built-in ones with Sample Data), **Analysis Recipes** and the **Playground** where you write and check a design or recipe. Everyone but Guests sees what they may see. Only Owners and Admins add and remove designs and get **Open the Playground** (and **Write your own question** under **More questions** on Analyze). You place a design on a dashboard from the widget picker, under **The Workspace's View Designs**. On a phone the Playground says it is easier on a larger screen. See [View Designs](19-analyze.md#view-designs). Colors and fonts are on the **App Content** page; ready-made designs, recipes and templates come in [Starter Kits](#starter-kits).

## Starter Kits

Starter Kits are ready-made Metrics, templates, designs and Themes. See [Starter Kits](23-starter-kits.md). Owners and Admins, and Members while My Starter Kits is on, find **Starter Kits** in the sidebar's **Workspace** group (on a phone, under **More**). Other Members use **Workspace → Settings → Starter Kits**.

## Tags

**[Workspace → Settings → Tags](app:/settings/tags)** lists the free words people put on Metrics, with how many Metrics carry each; the count opens the filtered Metrics list. You see a Tag only through Metrics you may see. Members read only; Guests have no page. A Workspace has at most 200 Tags. Add a Tag on the Metric's **Settings** tab.

Owners and Admins:

- **Rename** changes the spelling on every Metric. If another Tag has that name, Ziffr asks you to merge instead.
- **Merge into…** (shown once there are two Tags) moves all Metrics to another Tag and removes the first.
- **Delete** removes the Tag from all Metrics, including ones you cannot see (the question says so). The Metrics stay.

Each is written to the **Audit log** (`tag.renamed`, `tag.merged`, `tag.deleted`). Programs and assistants cannot do these from this page.

## Access Keys

An **Access Key** is a secret that lets a program or AI assistant work in this Workspace for you. It sees no more than you, and stops when it ends, is revoked, or you leave. Make your own under [Your settings → Access Keys](app:/settings/keys). Owners and Admins see every key under [Connections → Going out → Access Keys](app:/connectors/going-out/keys).

An assistant connected by Ziffr's address is listed too, marked **Connected assistant**; revoking it disconnects it. Owners and Admins see every connection's recent calls, and Owners can end anyone's (see [Connected assistants](28-your-settings.md#connected-assistants)).

In a Trial Workspace at most two keys work at a time, none past the trial's last day: a later end date is shortened to it. Feeds too: at most two, with two keys each. The demo and a Nordwind Workspace have no keys.

A repository that keeps a Starter Kit can have a key that may only offer that kit to this Workspace (**Offer Starter Kits to this Workspace**). Only Owners and Admins can make one, and it cannot be combined with other rights: see [Offers from a kit's own repository](23-starter-kits.md#offers-from-a-kits-own-repository).

### Making a key

1. Press into **Name** and write what the key is for, such as "Shop export".
2. Under **What it may do**, tick only what the program needs. **Select all** ticks or clears every box, and the box beside a heading does the same for that group. It never ticks **Fetch a Scheduled Export**, which goes with nothing else.
3. Set **Until**, the last day it works (90 days ahead at first, at most a year, through the end of that day in UTC).
4. Press **Create key**.
5. Copy the secret under **Copy it now; it is not shown again**. Keep it secret.

| Option | What it allows |
| --- | --- |
| **Read metrics** | Read the Metrics you may see |
| **Submit values** | Send values where you may |
| **Create metrics** | Create Metrics you own and delete Metrics you own. Not for Guests. |
| **Change metrics** | Change Target Range, Target Series, Projections, Sources and Submitters of Metrics you own or edit, and the Unusual Value check of your Workflows. Not for Guests. |
| **Read dashboards** | Read your dashboards and Snapshots |
| **Build dashboards** | Build dashboards and take Snapshots of yours. Not for Guests. |
| **Read decks** | List your decks, read slides and get PowerPoint or PDF. The file can be passed on. Never ticked for you; not for Guests. See [Getting a deck through an assistant or a program](20-decks-and-themes.md#getting-a-deck-through-an-assistant-or-a-program). |
| **Build and delete decks** | Make, change and delete decks of yours. An assistant never changes or deletes one other people can see. What it copies or reads also needs **Read dashboards**, **Read metrics** or **Read decks**. A deck it made or changed [is not mailed by a key or assistant](20-decks-and-themes.md#getting-a-deck-through-an-assistant-or-a-program) until you save it. Never ticked for you; not for Guests. |
| **Save and delete analyses** | Save, change and delete your own saved analyses; Owners and Admins can also add Analysis Recipes. Never ticked for you. |
| **Send decks** | Prepare a deck mail to one address for you to send, or send only to an address you approved. Needs **Read decks**. Never ticked for you; not for Guests. See [Sending a deck by mail](20-decks-and-themes.md#sending-a-deck-by-mail). |
| **Manage alerts** | Make, change and remove your own Alerts. Needs **Read metrics**. |
| **Propose sharing** | Propose a share you confirm in your Actions. Needs **Read dashboards**. |
| **Propose Feeds** | Propose a Feed you confirm on screen; the assistant never gets a key. Only Owners and Admins; never ticked for you. See [Feeds your assistant proposes](#feeds-your-assistant-proposes). |
| **Prepare Promotions** | Compare two Workspaces you own in the same Organisation and give you the page where you apply the [Promotion](32-promotions.md); never applies or undoes one. Needs **Read metrics**, **Read dashboards** and **Read decks**, in both Workspaces. |
| **Read questions and tasks** | List Questions and Tasks waiting for you or asked by you |
| **Ask questions and tasks** | Send a question or task about a Metric you see to someone who can see it. Assistants' and programs' asks have lower daily limits. |
| **Answer questions and tasks** | Reply, close or reopen your own, mark your Tasks done |
| **Set and clear my Away dates** | Your own [Away dates](28-your-settings.md) only; reading them needs **Read questions and tasks**. Never ticked for you. |
| **Approve values** | Approve or send back a value waiting for you. Never ticked for you; not for assistants; never your own values. |
| **Change Workspace settings** | Change the settings of the Workspace, for everyone in it, as you could on the Workspace settings pages. Only Owners and Admins; some settings only Owners. A connected assistant changes only the name, time zone, asking hour, week and year start, Number Style, Attainment method, About your business, App Look, font set and default theme. Never ticked for you. It stops working if you are no longer an Owner or Admin. |
| **Manage View Links** | Make, list and revoke View Links to your dashboards, seen by people outside. Never ticked for you; not for assistants or Guests. |
| **Read usage figures** | Owners and Admins. Counts of use only, no names or values. Not for assistants. See [Usage](26-members-and-access.md#usage). |
| **Fetch a Scheduled Export** | Owners and Admins, programs only. The files of **one** export, chosen under **Which Scheduled Export**. Shows once an export exists. Ends if you stop being Owner or Admin or the export is deleted. Each fetch is in the Audit log. See [Fetching by API](../guides/api.md#scheduled-exports). |
| **Build workflows** | Make, change, delete your own Workflows and steps. Needs **Read metrics**. |
| **Name who approves and who is told** | With Build workflows: choose Approvers and Tell recipients. Never ticked for you; not for assistants. |
| **Share and answer access requests** | Share what you own, take Shares away, answer requests. Not for Guests. |
| **Manage groups** | Create, rename, delete Groups and their members. Owners and Admins. |
| **Rename and merge Tags** | Owners and Admins, programs only. |
| **Create, rename and delete Feeds** | Owners and Admins, programs only. The Feed gets no key; you make it on the Feeds page. |
| **Run Workflows now** | Owners and Admins, programs only. Run your own scheduled Workflow, which **sends** its Prompts and reminders, at most once a day. |
| **Invite and remove people** | Invite, make invite links, change roles, add and remove Contacts and members, answer join requests. Owners and Admins. |

The last three (Feeds, Workflow runs, invitations) change who sees what or send messages, so a connected assistant is never offered them. Give each program its own key.

### The list of keys

Each key shows its name, rights, end date (or "revoked") and, for someone else's, who made it. **Recent calls** opens its **Access Log**: time, request and result, failures in red. **Revoke** ends it at once.

| Role | Sees | Revokes |
| --- | --- | --- |
| Owner | Own keys; every key under **Going out** | Any key |
| Admin | Own keys; every key under **Going out** | Own keys |
| Member | Own keys | Own keys |

A Guest has no keys, and someone who becomes a Guest loses theirs.

### View Links of the Workspace

Owners and Admins see every working **View Link** under **Connections → Going out → Links that show data**: what it shows, who made it and when it ends, never the address. What is not shared with you appears as **A dashboard** or **A deck**. Its name shows only if you made it or own the thing. The bin icon revokes it for good after you confirm; Owners any link, Admins any except those on an Owner's dashboard or deck. Making links: [View Links](18-findings-and-sharing.md#view-links).

### Calendar Links

The same page lists who has a **Calendar Link**, a secret address that shows their schedule in a calendar app (see [The Schedule and your calendar](28-your-settings.md#the-schedule-and-your-calendar)): name, when made, when last fetched, never the address. The bin icon revokes it; the person can make a new one. It ends when they leave.

### A whole spreadsheet file

**Or send a whole spreadsheet** takes you through three steps: drop the file, show where each number is, check and save. The file is read in your browser; only the values you confirm are sent. See [Send numbers from your spreadsheet](11-adding-values.md#send-numbers-from-your-spreadsheet). n8n can then [fetch the file by itself](11-adding-values.md#let-a-spreadsheet-come-by-itself), from a folder or from one file.

### Spreadsheet Links

Below are **Spreadsheet Links**: private addresses that give a person's spreadsheet the values of chosen Metrics (see [Use in a spreadsheet](10-metrics.md#use-in-a-spreadsheet)). Each shows the person, when made and last read, never the address or Metrics. The bin icon revokes it. An Owner switches **Allow Spreadsheet Links in this Workspace** (on at first). Switching off ends every address for good and removes the button from the Metrics list.

The same page lists, to Owners and Admins, the **Keys for spreadsheet files**: the keys a person's workflow hands over their [spreadsheet files](11-adding-values.md#let-a-spreadsheet-come-by-itself) with, with the person, the days it was made and last used, the day it ends, and a button to revoke it.

## Feeds

A **Feed** brings in values from another system, such as a CRM or a warehouse. It runs outside Ziffr with a **Feed Key** that can only record, never read, the Metrics it may fill. It belongs to the Workspace and keeps working when its maker leaves. For a Feed you already made, press **Set up** beside **Google Sheet** or **Excel workbook** under its new key, or under **Templates** in the Feed's [Send values](#send-values). See [Feeds](06-connecting.md#feeds-numbers-from-other-systems) and [Connect any system to Ziffr](../guides/connect-any-system.md). [Coming in → Feeds](app:/connectors/coming-in/feeds) is for Owners and Admins; others see a note to ask one. The demo has none.

### Making a Feed

The page shows three steps: **Name it**, **Make a key**, **Send values**. Under **New Feed**:

1. Enter a **Name**, such as "HubSpot".
2. Under **What sends the numbers**, choose **An automation tool (n8n, Make, Zapier)** or **My own program or another Feed kit (SQL, GitHub, usage)**.
3. Under **Metrics it may fill (who submits)**, tick the Metrics. **Select all** and **Select none** tick or untick the whole list; with more than ten Metrics, **Find a Metric** narrows it, and the buttons then act on what it shows. A new Feed takes 200 Metrics at once. For each you may name its **Figure**: what the number is called in your other system, such as `closed`. CRM and similar templates skip a Metric left empty; others need none. For your own program the field is under **Advanced: figures**. If ticking a Metric puts it on a Starter Kit's Workflow, the screen for the new Feed names the Workflow.
4. For an automation tool, set **How often it runs**: **Runs**, **At**, **Time zone**.
5. Keep **Create a key now and show it once** ticked, and set **Key name** and **Until**.
6. Press **Create Feed**. Copy the key with **Copy the Feed Key**: it is shown only once. Where the Feed runs, set it as `ZIFFR_FEED_KEY`, or in an automation tool paste it as `Bearer`, a space and the key.
7. Copy the code under **Step 3: send values** (see [Send values](#send-values)), then press **Done**.

You can also choose a Feed as a Submitter on a Metric's **Settings** tab.

### Each Feed

The page lists the Feeds in a table (cards on a narrow screen): name, **Last call**, recorded and refused in the last 24 hours, number of Metrics, schedule and active keys, with a label where something is wrong (refused values, **No active key**, **No Metric**, **No call yet**). Sort by **Name** or **Last call**, or use **Find a Feed**. Click a row to open the Feed in a panel on the right, with its own address (`?feed=`); Back closes it. The panel's groups are **Metrics**, **Keys**, **Send values**, **Schedule and file** and **Rename or delete**.

| What you see | What it means |
| --- | --- |
| **Rename** | Change its name |
| **last call** | When it last called, or "no calls yet", and the result: **unchanged** (same set as before), **changed** (recorded, waiting for Approval, or sent to the owner as a Correction) or **refused**. When the workflow says so, also whether it was started on a schedule or by a change in the source. No values shown. |
| **last 24 hours** | Values recorded and, in red, refused |
| **Submits to** | Its Metrics |
| **Feed wins over other channels** | Ticked at first: on a Metric set to **Last**, a changed set from the Feed replaces values people entered by hand; values from other programs stay. Off: a hand-entered value stays and the Feed's set is refused. |
| **How often it runs** | Change it, **Save schedule**, then **Download the file again** (it opens **Templates**) and import it. Templates not using it keep their own timing. |
| **Check my setup** | Shows whether a key was used, whether the Metrics are ready, the last result and the schedule. You can paste a key to check it. Nothing is sent or read. |
| **Delete** | After asking. Keys stop at once; values stay with its name. |

### Feed Keys

Each key shows its name, start, end date or "revoked", **Recent calls** and **Revoke**. To add one, under **New Feed Key** set a **Key name** (empty means the Feed's name) and **Until** (at most a year ahead) and press **Create Feed Key**. It is shown once. Only Owners and Admins see Feed Keys. Keep them secret, and revoke if in doubt.

To fill Metrics from a sheet or another system without writing a Feed, use **Fill from n8n** after [Choose parts yourself](23-starter-kits.md#set-up-with-positions): it makes the Feed and key and downloads the n8n workflow, with Ziffr's address, your new Feed Key (or, without one, an empty credential **Ziffr Feed Key:** and the Feed's name, to paste the key into) and a **Start here** note. Do not share a file that holds a key. Then connect the other system and press **Execute workflow**. The file never holds a list of Metrics. On a self-installed Ziffr with its own [Automation](../../docker/README.md#automation-optional) switched on, the page also links to it, and the downloaded file carries the address Automation reaches Ziffr at.

### Send values

A Feed's code to copy appears as step 3 right after you [make the Feed](#making-a-feed), and later in the Feed's panel under **Send values**. Pick a **Metric** (of those the Feed submits to) and a language: **curl**, **JavaScript**, **Python** or **n8n / Zapier**, then **Copy the code**. After `Bearer` is a placeholder with the name of the Feed's newest key: replace it with your key. The code holds no key and sends nothing. **More** explains the answers 200, 400, 401, 409, 422 and 429 and the retry rule. A Feed with no Metric that takes values from a program says so instead: choose the Feed under a Metric's **Settings**.

On your own installation with Automation switched on and no domain, the **n8n / Zapier** tab shows two addresses: one for the Automation that came with Ziffr, one for tools that run elsewhere.

**Templates** above every code tab holds ready workflows. Tick Metrics, choose the Feed (this one is chosen), pick a **Ready-made template** with **Choose…** (grouped and searchable; those that do not fit the ticked Metrics are greyed, with the reason), answer its questions and press **Download**. In n8n the workflow is called by the template, the first Metric (with **+N more** for the others) and the Workspace, and has the tags **Ziffr**, the Workspace and **Feed**, **Tasks** or **Export**; every workflow you download from Ziffr is named and tagged this way (one without a Metric leaves it out). People who can open that n8n see the Metric and Workspace names. **Make a new Feed Key** is ticked: the key is written into the file, so whoever has the file can send values for the Feed's Metrics until you revoke the key. An existing key cannot be read back, so that file holds none. Where a template has several figures you say which fills each Metric, a sheet's link and tab can be typed, and the other system's login is still added in n8n. A ready workflow can also run when something changes in that system, through a webhook that is switched off until you set it up ([how](06-connecting.md#feeds-numbers-from-other-systems)). It can switch between n8n, Make and Zapier; see [Feeds](06-connecting.md#feeds-numbers-from-other-systems). Steps for other systems: [Connect any system to Ziffr](../guides/connect-any-system.md). All answer codes: [Feeds guide](../guides/feeds.md). If connecting the Feed puts Metrics on a Starter Kit's Workflow, the steps after the download name it; its Approvers can see those values.

The Google Sheets and Excel templates need no table: under **Read single cells instead of a table** give each Metric a cell, such as `Summary!F17`, or ranges of dates and values for its history. See [Connecting](06-connecting.md).

## Webhooks

A **Webhook** is an address outside Ziffr that gets a signed message when something happens, such as a task given or done. A program there, such as n8n, passes it on. It belongs to the Workspace, or to one person ([Personal Webhooks](#personal-webhooks)). On [Connections → Going out → Webhooks](app:/connectors/going-out/webhooks), Owners and Admins see the Workspace's Webhooks. A Member can add one of their own there and sees nothing of the Workspace's; a Guest sees a note to ask; the demo has none. In the app the list is **Workspace Webhooks**.

| Limit | Value |
| --- | --- |
| Webhooks per Workspace | 5, unless changed in [Installation settings](29-installation-settings.md) (**Sending limits**); the page shows the numbers. Lowering never removes one. |
| Messages a day | 10,000, the same way |
| Sends a day | The page shows **Used today** (the day ends at midnight UTC). When the limit is reached, what is still to be sent waits until tomorrow, and the Owners are told once that day. |
| Trials | By default 2 Webhooks and 200 sends a day, only to public addresses. The **Try it** guide shows the number in force. Private hosts an operator allows never apply to a trial. An operator can switch trial Webhooks off ([Installation settings](29-installation-settings.md), **Trials**). |

Messages leave Ziffr in **clear text over TLS**. This is not end-to-end encryption: the receiver keeps what it gets as it likes. A message holds only what everyone in the Workspace may see; other things arrive with their words left out. A task or question heard in full also names the value and Target, earlier periods, the latest comment and its author, and the Workspace.

### Adding a Webhook

1. Press **New Webhook**. Under **Who it is for**, choose **The whole Workspace** (Owners and Admins) or **Only me**. **Only me** makes a Personal Webhook, with its events and Metrics, and needs personal Webhooks to be allowed; where they are not, the page says so and an Owner or Admin can press **Allow people to add their own Webhooks** there. **Your Webhooks** below leads to your own.
2. For the whole Workspace, type a **name**, such as "Microsoft To Do", and the **address**. It starts with `https://`, holds no user name, password or `#`, and is not inside Ziffr's own network.
3. Tick the **Events it gets**. They are folded by subject (**Asking**, **Values**, **Checking**, **Closing**, **Tasks and Questions**, **Alerts**, **Exports**), and each says how many of its events are chosen. Open a subject to pick single events, or tick the box beside it for all of them.
4. For a Webhook of the whole Workspace, **What it is about** can narrow it: **Only some Workflows** and **Only some Metrics**. Nothing chosen means everything.
5. Press **Add Webhook**.
6. Copy the **secret** shown once, then press **I have copied it**. The receiver uses it to check signatures.

**Ready-made workflows for your n8n** on the same page holds the files for Todoist, Asana, Google Tasks, Microsoft To Do, Microsoft Planner and Scheduled Exports, each with a link to its [guide](../automations/README.md) and, where it is so, **Not yet tried against a real account**. A downloaded file already holds this Ziffr's address. Scheduled Exports is offered to Owners and Admins only, as its events need a Workspace Webhook.

### Each Webhook

| What you see | What it means |
| --- | --- |
| Name and address | Only the start of the address is shown, since paths often hold secrets |
| **Webhook id** | For the receiver, as [Automation Templates](../automations/README.md) ask. **Copy** takes it. Not a secret. |
| **Gets** | Its events, and what it is narrowed to; **Change** changes the name, events and narrowing |
| **Send test event** | A `ping`, or a made-up sample of one of its events, with no Workspace data; once a minute at most |
| **Replace secret** | A new secret, shown once. The old one signs for 24 more hours. |
| **Switch off** / **Switch on** | Off gets nothing, and nothing is resent |
| Delete | After asking |

### Alerts to a Webhook

**A Tell step fires** (`alert.fired`) is sent only when a Workflow's **Tell** step names the Webhook (see [Workflows](13-workflows.md)), once per crossing. It holds the Metric, period, value and target, the condition and a link. It goes only for a Metric shared with Everyone, checked when sent, so nothing goes for a private Metric, a value sent back, or a Workflow whose owner is no longer Owner or Admin. A person's own Alerts never reach a Workspace Webhook, only their Personal Webhook. Changes to Tell steps go to the Audit log.

A Webhook that fails 20 sends in a row, or has no success for three days, is switched off and every Owner gets an email. One answering 410 is switched off at once.

### The log

**Log** shows the sends of the last 14 days: time, event, subject (a task reference such as ZIF-12, or a Metric number), state (waiting, will try again, delivered, failed, not sent), status and tries. No message text. A failed send has **Send again**. Every change is in the [Audit log](26-members-and-access.md#audit-log) and the other Owners get an email.

### Personal Webhooks

Below is **Personal Webhooks** and the switch **People may add their own Webhooks**. A **Personal Webhook** is an address a person adds under **You → Your Webhooks** (see [Your Webhooks](28-your-settings.md#your-webhooks)). It hears only what they may see when sent, and acts as them.

The switch is **off** until an Owner or Admin turns it on. Switching it off asks first and then **pauses** every Personal Webhook: nothing is sent, and missed events are not sent later. Each person's page then shows only that the Workspace does not allow personal Webhooks. Switch it on again and their Webhooks are back. Both changes are in the Audit log.

The list shows owner, name, host only, events, on or off, and last send. **Log** shows statuses and times, never messages. **Remove** deletes one after asking; the person gets a message saying who removed it, and it disappears from their page. The removal is logged. It also ends when its person leaves.

## Feeds your assistant proposes

If you connected your assistant with **Propose Feeds**, you can ask it to set up a Feed. It only proposes. Nothing is made until you confirm, and your assistant never sees the key.

1. Your assistant proposes the Feed and gives you a link. The proposal also waits on the [Schedule](14-actions.md#the-schedule) under **Feeds waiting for your confirmation**, for 7 days.
2. Check the page: the Workspace, which connection proposed it, the Feed, every Metric with who submits it now, the schedule, the template and when the key ends. For a Feed you already have, the page also lists the other Metrics its new key can write. Words marked as your assistant's are its own.
3. Choose **Confirm** or **Decline**. **Confirm** lets a program write values to these Metrics.
4. The page shows a code for your stack helper, the small program on your machine that sets up n8n. The helper is the [Stack Helper](../../packages/stack-helper/README.md#set-up-a-feed): your assistant asks it to claim the Feed, or you run `ziffr-stack-helper feed connect` yourself. Use the link to hand the code over, or type it into the helper (never into the chat). It works once, for 10 minutes. **New code** replaces it.
   The helper also suggests to Ziffr where the new automation is called, for [Run now](17-dashboards.md#get-todays-numbers). An Owner or Admin opens the Feed, reads the full address and chooses **Accept address** or **Dismiss**. Ziffr never calls a suggested address before it is accepted, and an accepted one is never replaced without this. Until then the Feed says **Address waiting**.
5. When the helper has fetched the key, Ziffr tells you. If that was not you, revoke the key under Connections, Coming in, Feeds. If the helper never received the key, revoke it there, then open the proposal again and choose **New code**.

Removing the assistant's connection, or a block on your account, ends its waiting proposals.

An assistant with full access to your n8n could still make n8n send a stored key to another place. Give it that access only if you trust it.
