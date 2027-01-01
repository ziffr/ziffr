<!-- part: Run your Workspace -->
<!-- screens: apps/web/src/app/settings/workspace/**, apps/web/src/app/settings/plan/**, apps/web/src/app/settings/size/**, apps/web/src/app/organisation/plan/**, apps/web/src/app/organisation/billing/**, apps/web/src/app/organisation/people/**, apps/web/src/app/organisation/log/**, apps/web/src/app/organisation/requests/**, apps/web/src/app/organisation/moves/**, apps/web/src/app/settings/organisation-requests/**, apps/web/src/app/paused/**, apps/web/src/app/settings/export/**, apps/web/src/app/settings/page.tsx, apps/web/src/components/app-shell.tsx, apps/web/src/app/try/**, apps/web/src/app/welcome/**, apps/web/src/app/invite/**, apps/web/src/components/settings-nav.tsx, apps/web/src/lib/settings-links.ts -->
<!-- covers: packages/core/src/workspace-*.ts, packages/core/src/invitations.ts; terms: Workspace -->
# Workspace settings

Here you name your Workspace, set its time and number formats, manage its Plan, export it or delete it, and start or join one. Use these pages when you set up a Workspace, or when something about how it works for everyone should change.

A **Workspace** is the home for everything you track together: Metrics and values, dashboards, decks and the people involved. Only people you invite get in. Inviting people, roles and Groups are in [Members, groups and access](26-members-and-access.md). Connections are in [Connections and data flow](27-connections-and-data.md).

## Members and their roles

| Role | On these pages |
| --- | --- |
| **Owner** | Changes everything, including who else is an Owner and Domain Joining |
| **Admin** | Changes almost everything, but cannot make or remove Owners, change an Owner's role or switch Domain Joining |
| **Member** | Reads most pages, sets their own Away dates and delivery preferences, makes their own Access Keys |
| **Guest** | Like a Member, but creates nothing: no Access Keys and no connected assistants (becoming a Guest revokes them). Their menu is shorter: Dashboards, Decks and, while something waits for them, Schedule |

A Workspace can have several Owners and always keeps at least one. What each role may do in full is in [Members and their roles](26-members-and-access.md#members-and-their-roles).

## The Workspace menu

Click **Workspace** in the sidebar to open its pages.

| Page | Who sees it | Described in |
| --- | --- | --- |
| **Members and Groups** | Everyone but Guests | [Members, groups and access](26-members-and-access.md) |
| **Content** (**My content** for a Member) | Everyone but Guests | [Content](26-members-and-access.md#content) |
| **Workflows** | Everyone but Guests | [Workflows](13-workflows.md) |
| **Connections** | Everyone | [Connections and data flow](27-connections-and-data.md) |
| **Starter Kits** | Those who have no Starter Kits entry of their own in the sidebar | [Starter Kits](23-starter-kits.md) |
| **Settings** | Everyone but Guests | Below |

**Settings** has its own side list, showing only what your role may use:

- **Workspace:** **General**; for Owners and Admins **Kit offers** ([Starter Kits offered to you](33-kit-offers.md)); for the Owner also **Workspace Export** and **Import a Workspace**.
- **Design and content:** **Appearance**, **Library**, **Tags**, and **Starter Kits** for those without that row in the sidebar.
- **Records:** **Changes**; for Owners and Admins also **Usage** and **Audit log**.

On a phone the pages are under **More** in the bar at the bottom, and the side list becomes a **Section** menu at the top.

[Feeds](06-connecting.md#feeds-numbers-from-other-systems), Webhooks, Release Lists and the Workspace's Access Keys are under [Connections](27-connections-and-data.md#connections). Your own pages (Schedule, Profile, Channels, Emails, Alerts, Appearance, Connected assistants) open from your name at the bottom of the sidebar; see [Signing in and your own settings](28-your-settings.md).

### In the sidebar

The **Workspace** row opens the pages above. The count of what waits for you sits on **Schedule**. The **?** button above every page (**Help for this screen**) opens the part of this guide for that screen beside the page, and **Help** at the bottom of the sidebar opens the list of chapters; see [Help beside the page](28-your-settings.md#help-beside-the-page). On a phone, a button with your Workspace's name takes the place of **?** and switches Workspace; Help is in **More**. On hosted Ziffr your own menu also has **Send feedback** ([Send feedback](28-your-settings.md#send-feedback)); a notice that the Ziffr team answered opens **My feedback** beside the page.

On a managed server, the menu of an Owner or Admin also has **Server** (on a phone, under **More**): see [The Server section](29-installation-settings.md#the-server-section).

## General

Open **Workspace**, **Settings**, **General**. Owners and Admins change the settings; everyone else sees them as plain text with "Only Owners and Admins change these." Each card has its own **Save**, which stays grey until you change something. Deleting or revoking something on these pages asks once in a small window first. Changes to these settings are in the Audit log.

The cards are, from the top: **Name**, **Stage**, **Organisation** (only for those named below), **About your business**, **Workspace time**, **Quiet hours**, **Fiscal year**, **Number style**, **Answer languages**, **Attainment**, **Quick add**, **Ask Ziffr**, **Retention**, **Limits**, **Announcements** and **Delete this Workspace**.

### Name

1. Under **Name**, type a new **Workspace name** (up to 80 characters), for example "Northwind".
2. Click **Save**.

The new name shows in the Workspace switcher and in invitations.

### Stage

A **Stage** says what a Workspace is for, for example where you try a change and where the real numbers are. It is **Build**, **Test** or **Live**, or none, which is how every Workspace starts. It is a label only: it forbids nothing and changes nothing about who sees what.

1. As the Owner, open **General** and choose under **Stage**. Everyone else reads it there.
2. Click **Save**.

The Stage shows as a small mark at the top of every page, in the Workspace switcher and, on a phone, in **More**. The change is in the Audit log.

| Rule | Detail |
| --- | --- |
| Plan | Giving a Stage is part of **Promotion**, which is in the Business Plan and the trial. On a self-hosted Ziffr it is always there |
| When a Plan ends | A Stage you gave stays, and you can still take it away with **No Stage** |
| Workspace Export | It carries the Stage as a label; an import applies it where the new Workspace's Plan has Promotion |
| Demo | The demo has no Stages |

### Hold what goes out

While you build or test, you can keep a Workspace from sending anything to people. An Owner turns on **Hold what goes out** on **General**; Ziffr suggests it when the Stage is Build or Test. It is part of **Promotion** (the Business plan and the trial; always there on a self-hosted Ziffr). Turning it off, and removing made-up numbers, always works.

While it is on:

- Messages by email, Slack, Teams, Telegram and WhatsApp wait in the Outbox unless the person who would receive them is a **tester**. An Owner picks the testers among the Members.
- Webhooks (and with them the automations that listen to them), Release Lists, chat Round-ups, Offered Metrics to other Workspaces, View Links, calendar and spreadsheet links of people who are not testers, scheduled exports and import links are all kept back. Offers already made show nothing to the other Workspace meanwhile and serve again when you turn it off; until then you cannot make a new Offer or widen one.
- Nobody new gets in: an invitation cannot be accepted and a request to join cannot be approved.
- Ziffr's own account emails, billing and your Members' own reading of the Workspace are not affected.

Turning it off asks you to confirm and lists what would now be sent or opened again. **Nothing that was held is sent afterwards.**

You can fill chosen Metrics with **made-up numbers** for past periods that have no value. A Metric with such numbers says so on its page, and **Remove made-up numbers** takes them out again, also while the hold is off or your plan no longer has Promotion. A made-up number that somebody changes is an ordinary value from then on and stays; undoing the change marks it as made up again. A Workspace Export leaves them out, and an import of a held Workspace starts held.

Metrics in a held Workspace do not count toward your plan's Metric limit, as long as there are no more of them than your plan allows.

### About your business

This is the **Workspace Profile**: what kind of business you are, so Ziffr can suggest fitting Metrics and Starter Kits.

1. Pick each part from its list; **Not set** leaves it open.
2. Click **Save**.

| Option | What you pick |
| --- | --- |
| **Industry** | For example Software and SaaS, E-commerce, Manufacturing, Health and care, or Something else |
| **Customers** | Businesses (B2B), Consumers (B2C), Businesses and their customers (B2B2C), Public sector or Non-profit |
| **Country** | Where the business is based; picking it proposes its currency |
| **Currency** | What the Workspace counts in |
| **People** | From 1 to 10 up to More than 1,000 |
| **Revenue a year** | From Under 1 million to Over 1 billion, in the Workspace currency |

What you answer stays in this Workspace and is not sent to Ziffr's makers or anyone else. Owners and Admins see the function each person gave; other members do not. Teams such as Sales or Finance are not part of the profile: make them Groups on **Members and Groups**. First Steps offers the industry when a Workspace is made ([Your first Metric](02-getting-started.md#your-first-metric)).

### Workspace time

1. Set **Time zone**, **Workflows run at** and **Week starts on**.
2. Click **Save**.

| Option | What it does |
| --- | --- |
| **Time zone** | Which day it is for this team. A value due "on the 3rd working day" is due by that day here. |
| **Workflows run at** | The hour of the morning at which Workflows ask, remind and escalate |
| **Week starts on** | Monday (default) or Sunday: the first day of the week in the Schedule. Metric weeks always run Monday to Sunday and are named by their Monday. |

Ziffr counts days, working days and Due Dates in this time, and so does the period a value is for: a value sent just after midnight here counts for the new day, and a period that has not begun here is refused. "Yesterday" in a reply means the day before the Workspace's today. These times are the same for everyone, wherever they are. An assistant can read these three, so "ask me at 1 pm" means 13:00 here.

### Quiet hours

Set the default for everyone who has set none of their own.

1. Choose **From** and **Until** (for example 19:00 and 07:00) and tick days under **Quiet all day on** (for example Sat and Sun).
2. Click **Save**.

No requests for numbers, reminders, Alerts or Heads-up messages go out during quiet hours; they wait. From and Until at the same hour means no quiet hours at night. The default is read in the Workspace's time zone. Each person can set their own, in their own time zone, under **Your channels**. **Remove** takes the default away. The change is in the Audit log.

The Audit log also notes calculated Metrics built on [Offered Metrics](16-offered-metrics.md): in the offering Workspace, how many stopped when an Offer ended; in the receiving one, when one was made, recalculated or stopped, or a Share of it was refused. Counts and ids only, never a value.

### Fiscal year

**Year starts in** sets the month the **Fiscal Year** begins. It moves quarters, half-years and years everywhere: quarterly and yearly Metrics with their requests and Due Dates, comparisons such as QoQ, a widget's **Show by**, Snapshots, and the API (`GET /api/v1/workspace`). It is January until changed.

1. Pick a month. Under the list you see what this year and quarter are called.
2. Click **Save**.

With January, the names are calendar ones ("Q3 2026"). With another month a year spans two calendar years: an April start gives "FY 2026/27", and April to June is "Q1 FY 2026/27". Months, weeks and days keep their names.

Some months may be greyed out. What Ziffr already kept per quarter, half-year or year (quarterly values, a quarter's Snapshot) stays tied to its months, so a month that would split those periods cannot be picked, and the page says why. With a Snapshot of Q2 2026, for example, the year can start in January, April, July or October. Comparisons are always worked out afresh.

### Number style

**Numbers look like** sets how every value is written: 1,234.5, 1.234,5, 1 234,5 or 1'234.5.

1. Pick a style. Each choice shows a percentage too, such as "1.234,5 (12,5 %)".
2. Click **Save**.

Until then it follows the country in **About your business** (Germany 1.234,5, France 1 234,5, Switzerland 1'234.5, none 1,234.5), and the page says where the style comes from. Once saved, it stays. It is used on pages, charts, chat and email replies and decks, and to read a number that could mean two things, such as 1.500. Negative numbers show the minus sign "−"; files and programs (CSV, API, MCP) get a plain "-". You can type either.

### Answer languages

People often answer a request in a sentence, such as "letzte Woche 2". Tick the languages your people use under **Answers are read in** (English, German, French, Spanish, Italian, Dutch) and click **Save**. Ziffr reads those words as the period, never as the value (see [How Ziffr reads a number you send](06-connecting.md#how-ziffr-reads-a-number-you-send)). Only ticked languages are tried.

Until you pick, it reads English plus the languages of the Workspace's country. The country also decides how 11/12 is read: month first in the United States, day first elsewhere. A word in an unticked language is not understood; if exactly one number is left it counts, and with several Ziffr asks back.

### Attainment

**Attainment is computed** sets how the percentage of a target is worked out for every Metric without a method of its own. Pick **By ratio** (value divided by target, or target by value when lower is better) or **By distance** (the distance to target in steps of the target's size), then **Save**. They agree for "higher is better" with a target above 0; for 5 against at most 10, ratio gives 200 % and distance 150 %. See [Comparisons](10-metrics.md#comparisons). A Metric can choose its own under **Edit details…**. Snapshots and frozen View Links keep their method.

### Quick add

**Let people send values without being asked** is on. Untick it and **Save** to stop unasked values by chat, email and the **Send a value** page (**Quick add**). Replies to requests and the API work as before. A choice or **Yes, create it** button under an earlier chat answer then records and creates nothing; **Undo** still works.

### Ask Ziffr

Owners and Admins see this card. In your chat app, "how are we doing" is free and needs no key. For other open questions you add your own key from your model provider (Anthropic first); your provider bills you and Ziffr adds nothing. Using a key is part of the Team and Business Plans and of the trial; other Plans show that it is not included. Members and Guests only ask in chat.

To add the key:

1. Paste it into **Anthropic key**. The eye button shows or hides it, and a line counts characters and says why it looks wrong (an Anthropic key is about 100 characters and starts with `sk-ant-`; a key's name or id is not the key).
2. Tick the box that says where your questions go.
3. Click **Save key** (off until the box is ticked).

Ziffr tests the key with one small call. A refused key is not saved: "Your provider refused this key." or "Your provider says this account is out of credit." Afterwards only the last four characters and the date show. **Replace key** and **Remove key** (with a confirmation) change it.

The box says that your questions and the numbers and words needed to answer them go to Anthropic under your account; that Ziffr keeps each person's last 10 questions and answers, sealed, for follow-ups (the time under **Memory**) and a sealed question log for 30 days; that "forget this" deletes a person's conversation and last 24 hours of log; and to check your provider's terms.

**What goes to your provider:** the question, and the figures, Metric names, descriptions and Takeaways needed. No email address, phone number, chat account or list of people is sent. Ask Ziffr sees only what the person asking may see, in your Workspace only. Your provider is your own service provider and is not a sub-processor of Ziffr.

**The answer** carries figures and links put in by Ziffr. It may add a short text under "My reading (the assistant's words, not Ziffr's):". Ziffr checks its numbers, removes links, and drops a sentence it cannot check, saying so. It never says what caused a change. It is read only, answers only in a direct message, and says when it hit a limit. To change things, reply to a request or use [Quick add](#quick-add); or use your own assistant over [MCP](../guides/mcp.md) with your Access Key.

| Setting | What it does |
| --- | --- |
| **Daily limits**, then **Save limits** | Questions per person (30) and Workspace (300) a day; a person who has used them is told it resets at midnight |
| **Last 30 days** | Questions and tokens per person and day, never the text; "No questions yet." when empty |
| **Memory**, then **Save Memory** | How long follow-ups work: **Off**, **1 hour**, **24 hours** or **7 days**. Only the asker sees them, never Owners or Admins. **Off** deletes them (after you confirm). Keys added before Memory existed stay **Off** until you choose. |
| **Model quality**, then **Save quality** | **Fast and cheap** (default) or **Better**, which costs more on your provider account |
| **Switch Chat writes on** | Off by default: "Ask Ziffr may prepare changes for people to confirm in the chat. Off: it only answers." Needs Ask Ziffr on and a key. Nothing is recorded until the asker presses Yes. Per day: 20 prepared changes and 30 values a person, 200 and 300 a Workspace. |
| **Switch off** | Stops Ask Ziffr for the Workspace and keeps the key; waiting changes stop too |

Ziffr keeps one sealed entry per question (who, when, which app, question, answer, steps, tokens). Question and answer are deleted after 30 days; counts stay, and become anonymous when an account is erased. The operator of a self-hosted Ziffr has one more switch ([Installation settings](29-installation-settings.md)). The Audit log shows who switched it on or off and set, removed or changed it, never a key or question text.

### Assistants act after a yes

Not offered yet, so the setting is not shown. Once it is, an Owner or Admin decides here whether connected assistants that a person allowed to may invite, share or send after that person says yes. It is off until someone switches it on. Switching it off stops this for everyone's assistants, including what is still waiting to leave. Each person also ticks the permission on their own connection; see [Connected assistants](28-your-settings.md#connected-assistants).

### Anonymous views

A fund with the Portfolio Plan also sees **Anonymous views** on this page; see [Offered Metrics](16-offered-metrics.md#where-a-company-stands-without-naming-anyone).

### Retention

**Retention** sets the default for new Metrics: keep values for 2, 3, 5, 7 or 10 years (or a number of months, at least 13), then condense them into longer periods or delete them. Without one, every value is kept. Only Owners set it (Admins see it; Members and Guests do not; the demo has none).

1. Under **Retention**, set **Keep values for** and **Then**.
2. Click **Save as the default**.

The default is copied into a new Metric when made; changing it later changes no existing Metric. A Metric it does not fit (a rate cannot be condensed) gets none. The copy waits 7 days like any confirmed Retention, so it can be cancelled on the Metric's page.

**Apply to existing Metrics…** shows, in counts, how many Metrics without a Retention would get it, how many periods and values would be condensed or deleted, and which are left out and why. **Turn on for N Metrics…** opens a panel beside the page that repeats the counts; to delete you type "delete". If the numbers changed, Ziffr says "The numbers changed; look again." Each Metric then waits 7 days, and its owner is told now and the day before. See [A Metric's Retention](12-managing-metrics.md#retention). The Audit log records the default and each Metric.

### Limits

Owners and Admins can set five limits, within what the Installation allows. Under each you see **In effect** and **Allowed**. Type a number and click **Save**; leave it empty to follow the Installation.

| Limit | Range and default | What it does |
| --- | --- | --- |
| **Alerts per person** | 1 to the ceiling, normal 20 | Most Alerts one person may hold |
| **Alert messages per person per day** | 1 to the ceiling, normal 20 | Beyond it, Alerts still fire into the list; messages wait. Each person may lower it ([Messages and calendar](28-your-settings.md#your-limits)). |
| Longest life of a View Link | 1 to 90 days, normal 90 | Furthest end date for a new View Link |
| Share of the daily emails Alerts may use | 10 to 50 %, normal 40 | The rest is kept for requests and tasks |
| Days after which a Metric counts as unused | 30 to 365, normal 90 | Used by the Usage page and its monthly email; only a suggestion |

The first three can only go lower than the Installation allows. Lowering never deletes or stops what exists. Changes are in the Audit log. The demo has no card.

### Announcements

An **Announcement** is one plain line above every screen for the people of this Workspace (not Guests). Owners and Admins add them.

1. Under **Announcements**, click **Add an Announcement**. A panel opens.
2. Type the **Words**, for example "Weekly numbers are due on Monday now."
3. Set the other fields if you need them.
4. Check the **Preview** and click **Add**.

The line appears at once, and a row shows **On**.

| Field | Meaning |
| --- | --- |
| **Words** | Plain text, at most 280 characters; no markup |
| **Link**, **Words for the link** | Optional; the address starts with `https://` and is never opened by itself |
| **Level** | **Info** or **Warning** (shown first) |
| **Starts**, **Ends** | Optional, in your browser's time zone. Without a start it shows at once; without an end it stays until switched off. |
| **Cannot be dismissed** | No Dismiss button; keep it for what must be read |
| **Switched on** | Off keeps it for later |

Rows show **On**, **Scheduled**, **Ended** or **Off**. **Change** edits, **Switch off** / **Switch on** hide or show it, **Delete** asks first. At most 10 can be on and 50 are kept. The Audit log keeps the words. People see Workspace Announcements below the Installation's own; see [Announcements](28-your-settings.md#announcements). The demo has none.

### Organisation

Organisation Admins (on a self-hosted Ziffr also the Installation Admin) see an **Organisation** card under **Name**. Type a name of up to 80 characters and click **Save**; the card says who renamed it last, and when. A new Organisation is called "<your name>'s Organisation"; while nobody renames it, it becomes "Your Organisation" when that person stops being its Admin or deletes their account.

On hosted Ziffr, where the Plan includes the Organisation Admin screens, the card also has these links.

**See the people in your Organisation** opens **People**: everyone in the Organisation's Workspaces, with their Workspaces, roles and how many Metrics they own (numbers only, never names or values). Search by name or email. Below are waiting invitations and the People, Guests and Workspaces used ("3 of 10"). Demo, Nordwind and Trial Workspaces are left out.

On a person's row:

- **Make Organisation Admin** (they must be an Owner, Admin or Member of one of your Workspaces). They get one email saying they can see who works there and ask for people to be added or removed, never read what is in the Workspaces. The other Admins are told. On your own row, **Step down** ends your role; the last Admin cannot.
- **Block** pauses their access to all your Workspaces at once, after you confirm, with an optional note for the Owners. Their account and what they made stay. You cannot block an Admin, yourself or the last unblocked Owner of a Workspace. The person and Owners get a message. They see **Your access is paused**, **Ask the Admins to look again** (once a day), **Download my data**, **Delete my account** and **Sign out**. Keys and Personal Webhooks stop until **Unblock**, which is refused if there is no room. Where the person is Owner or Admin, the secrets Ziffr uses to run that Workspace's Feeds end too, and each Feed's automation must be downloaded again. Blocked people do not count toward Allowances. The block also outlasts the account: if a blocked person deletes their account (or it is deleted), they are listed under **Blocked, account deleted** with the name they had, the date and your note, and the block applies again when someone signs up with the same email address and proves it, or with the same sign-in account (Google or Microsoft). **Unblock** there ends it.
- **Remove** asks the Owners of the Workspaces you choose (some or all) to remove them. Each Owner sees how many Metrics, dashboards, decks, Workflows and open Tasks the person has, picks who takes over (longest-serving other Owner preselected), and says **Remove** or **Not now**. The only Owner of a Workspace cannot be removed. **Remove now, without asking the Owners** removes at once, hands things to the longest-serving Owner and tells every Owner; it cannot be withdrawn, and you can do at most 20 an hour.

**Ask to add people:** enter up to 20 addresses, pick a Workspace and Guest, Member or Admin, and click **Ask to add them**. The Workspace's Owners and Admins decide (where you are one, it goes through at once). You cannot add yourself, or make an Owner. The page lists your requests as waiting, approved or declined; a waiting one can be withdrawn, and Owners and Admins are reminded once after 14 days.

**Organisation Log** (Organisation Admins only) lists, newest first, what Admins did and what was done to your people, and each change of the Organisation's Plan (without saying who made it), never anything from inside a Workspace. Filter by kind or person, and use **Previous** and **Next**. Erased people show as "a former person".

**Billing** (**Billing Owner**) shows who pays for the Organisation. The Billing Owner clicks **Change**, picks a colleague and **Ask to take over**; nothing changes until they say yes, and **Withdraw** takes it back. The person asked sees "<name> asks you to take over billing for <Organisation>" on Home with **Accept** and **Decline**. Other Admins see who it is; everyone else gets "page not found".

**Organisation Requests** (under **Settings**, for Owners and Admins of a Workspace) holds what Admins asked. **Say yes** sends ordinary invitations from you (your limits apply); **Say no** sends nothing and drops the addresses. A removal request (Owners only) shows the counts, asks who takes over, and offers **Remove** and **Not now**. Owners (not Admins) also have the switch **Organisation Admins may add people here without asking**, off by default. When on, Member and Guest requests are carried out at once as your invitations, and you are told each time. The people added can read everything in the Workspace, and an Admin could add a second address of their own, so switch it on only if you trust every Admin. Owner and Admin requests still wait.

### Move to another Organisation

The signed-in Owner of a Workspace sees this card where Organisation screens are switched on. Use it when your company takes over a Workspace you started on your own.

1. Type the email address of an Organisation Admin of the other Organisation and choose **Offer the Workspace**. Ziffr never says whether the address belongs to an Admin.
2. Only that person can answer. They open **Workspace moves** (from the Organisation card in Workspace settings) and chooses **Accept** or **Decline** within 30 days. Until then you can **Withdraw the offer**.

Everything in the Workspace stays: Metrics, values, people, roles, Feeds, Connections, keys, plan and billing. The new Organisation's blocks, removals and allowances apply from then on, and Offers to and from the Workspace end. Its Admins see the name, the people with their roles and counts, never your numbers. To move back, do the same two steps the other way round. You get an email about each step. The other Owners and the Admins of the Organisation it is in also hear of the offer, and those Admins of the move. An offer that nobody answers ends by itself.

A demo, Nordwind or Showcase Workspace cannot be moved. Nor can a Workspace that is the only one holding its Organisation's running Plan: cancel the Plan first, or keep another Workspace there.

### Encryption

Owners see at the end of the page: "Encrypted with a key of its own. Deleting this Workspace destroys it." The Workspace's words and numbers (Thread replies, questions and tasks, Contacts, Metric names, values, notes, the Outbox, the Audit log, the Slack token) are encrypted with that key as they are written; older data is encrypted as Ziffr gets to it. So a copy of the database alone does not show encrypted data. Ziffr itself still reads it: this is not end-to-end encryption. On deletion the key goes first, and backups become unreadable once their retention ends.

## Starting a Workspace

A public demo takes no new Workspaces and has no invitations.

After your first sign-in, if you belong to no Workspace, [First Steps](02-getting-started.md#first-steps) opens.

1. Under **Your Workspace**, type the **Workspace name**, such as "Northwind". Time zone, currency, week start and country are suggested; **Change** lets you pick.
2. Click **Create Workspace**. You are its Owner.
3. First Steps goes on to your first numbers. **Finish later** leaves it; see [Leaving and coming back](02-getting-started.md#leaving-and-coming-back).

If a colleague already uses Ziffr, ask them to invite you instead of starting a second Workspace.

**Another Workspace.** Click the Workspace switcher at the top of the sidebar, then **New workspace**. Nothing is shared between Workspaces. On hosted Ziffr the page first says which Organisation it joins, asks **Which Organisation?** if you administer several with room (only those with room are listed, the oldest chosen for you), and links to your Plan if it holds no more. A Workspace never moves to another Organisation. With more than one Organisation, the switcher shows each name above its Workspaces; your Nordwind Workspace (**Nordwind Demo**) is listed last. While it is being made it shows "Being set up, a few moments". If a Workspace cannot be made, a message says why.

**Nordwind Workspace.** It is your own copy of made-up data to try things in. Its Inbox ends with a **Show me** row: **Give me a Task**, **Ask me a Question**, **Send me a value to approve**, **Tell me someone submitted** and **Fire an Alert**. A made-up person does it. The same buttons are in **Your settings**.

### From a Workspace Export

This brings a [Workspace Export](#workspace-export) from another Ziffr in as a **new** Workspace; nothing is merged into an existing one. It is offered only on a Ziffr you run, not on hosted Ziffr. On a phone the page says a larger screen is easier.

1. In First Steps click **Coming from another Ziffr? Start from a Workspace Export**, or as an Owner open **Settings**, **Import a Workspace**.
2. Choose the file and click **Continue**. Nothing is written yet. You see **Dashboards**, **Decks**, **Workflows**, **Metrics** (by Tag, with value counts and newest period, or **No data yet**), **Themes** and **People (held as invitations)**, all ticked. **Select all**, **Select none** and search help; a ticked dashboard, deck or Workflow brings the Metrics it shows, marked **needed by**.
3. Untick what you do not want and click **Check your choice**. What cannot stand without something unticked goes too, with the reason. The report shows what will be made, the Contacts and what is left out.
4. Tick **I have read this and want to import it** and click **Import this file**.
5. **Your Workspace is ready** lists what came in. Click **Open the Workspace**.

The import sends no mail, asks nothing, delivers no Alerts and fires no Webhooks, and your Plan's limits apply. You become the Owner.

| What arrives | What does not |
| --- | --- |
| Name, time zone and year start, Groups, Themes, saved [App Looks](20-decks-and-themes.md#the-app-tab) (counted in the report, the applied one applied), Metrics with Tags, Target Ranges, Target Series and Projections, [Totals](12-managing-metrics.md#adding-up-metrics-a-total), every value with Breakdown and date, dashboards, drawn decks, Workflows, Shares. Notes on values (with the writer's name quoted), Locks, your own Alerts (paused), Contacts (name and address only). | Approvals, Threads, Snapshots, Retentions and Stand-ins |

- You own every Metric; the people who owned them get them when they join.
- People are invitations on hold under **Members and Groups**; nothing is sent. Change a role there, then click **Invite everyone**. Your own address is you.
- Workflows ask the Owner to approve until people join.
- A deck that shows Metrics arrives as a deck Ziffr makes about them; its typed words and layout are not carried over. A deck has a largest size: if some Metrics do not fit on its slides, the import says how many. A deck with none filled in is laid out when first opened, with a Deck Template.
- Derived Metrics arrive with formulas and are recalculated. Forecasts ([Forecasts](10-metrics.md#forecasts-values-for-periods-still-to-come)) stay forecasts; other values of periods not begun are left out and counted. "Who sent" shows as "Ana (imported)".

Ziffr checks the whole file first. A wrong line, a number too large, an unknown time zone or too many Metrics for your limit stops it with the line and reason, and no Workspace is made. Only one import runs at a time; the progress bar can be left. After import Ziffr compares values per Metric with the report and deletes what was made if they differ. Default size limits are 200 MB for the file and 1,024 MB unpacked; the Installation can change them (`ZIFFR_IMPORT_MAX_FILE_MB`, `ZIFFR_IMPORT_MAX_TEXT_MB`). A very long part of the file (over 5,000 of one kind) is not listed and comes in whole.

### Moving a customer

Moving a customer means taking a Workspace, or an Organisation of several, to another Ziffr. Keep the old one until you have checked the new one. An Organisation Export is one file per Workspace and a list; its import makes everything or nothing.

**Stays behind:** sign-ins, Access and Feed Keys, Webhooks, Slack, Teams, Telegram and WhatsApp connections, the Workspace's key, the Ask Ziffr key, the Outbox, the Audit log, Contacts' chat links. The report lists what your file leaves out. The file is **not encrypted** and holds every value: keep it private and delete it after the import. It is not a backup.

**Check afterwards:**

1. Compare the counts in the report with the Metrics, Members and dashboards pages, and check one Metric's values.
2. Set roles and click **Invite everyone**.
3. Switch on the Alerts you want; reconnect Slack, Teams, Telegram, email and Webhooks; make new Feed Keys; open each deck once.
4. Only then switch off the old Workspace.

A small Workspace is ready in a minute; large ones take longer. If it says **The import stopped** because the server restarted or ran out of time, the written part is kept for 6 hours and the same file continues it without doubling a value (the Installation's tools do this; there is no button yet). A different file is refused. An import that failed because of the file keeps nothing. An Organisation import that fails is deleted whole.

## Accepting an Invitation

An **Invitation** reaches you by email or as a link.

1. Open it and sign in with the invited address.
2. Check the page: **Join** followed by the Workspace name, and, for example, "Sara Lind invited you as Member". A link without an address, or a Guest invitation, says only "You are invited as Guest." or "Member".
3. Click **Join**. Ziffr opens the Workspace (a Guest lands on Dashboards).

- Signed in with another address? The page is headed **This invitation is for another address** and shows nothing of the Workspace. **Sign in as** the invited address, or **Back to Ziffr**.
- If that sign-in just made an empty account, you are asked whether to keep it: **Yes, keep this account**, or **No, delete it and sign out**. Older accounts are never offered for deletion.
- In a trial the page says who invited you, when it ends and what follows: it becomes a subscription or is closed and its data deleted; where this Ziffr keeps trials, the Workspace stays.
- The email also has **Do not invite me again**, which stops invitations to your address from any Workspace on that Ziffr. You can still join by a link someone sends you.
- An invitation works once. Ended, used or revoked, the page says "This invitation does not work any more"; ask for a new one.
- If you were a **Contact**, accepting keeps your history.

### Asking to join

If your colleagues' Workspace has [Domain Joining](26-members-and-access.md#domain-joining) on and you signed in with a proven address at their company domain, the first page shows **Your colleagues already use Ziffr** above the form.

1. Click **Ask to join** next to the Workspace.
2. The line reads "Asked; an owner or admin decides." If they let you in, you join as a Member.

Public mail providers such as Gmail or Outlook never count.

## On a Ziffr that offers trials

Hosted Ziffr offers **Trial Workspaces**. A Ziffr somebody else runs has none.

The sign-in page says that a new address gets an account from the same link. **Or try the demo first** may be under the form, with **User guide**, **Imprint**, **Privacy notice** and **Terms** at its foot and sometimes a Cloudflare bot check above **Email me a link** (shown only when Cloudflare needs you to do something). Where Tips are on by default in trials, a short line under the button says so. After signing in, First Steps makes one empty Trial Workspace for you alone. What works (email first) follows how that Ziffr is set up.

A new trial starts with [First Steps](02-getting-started.md#first-steps). Until your first value has arrived, only colleagues at your own company email domain (the one you signed in with, never a free mail provider) can be invited and asked for values; anyone else you name to send a value waits, is sent nothing, and is invited once your first value is there. The line above the page shows the days left, **Try it** and **Download your values** (a CSV of every Metric's values in your Number Style without group marks, a plain "-" for negatives, and ";" as separator when the decimal mark is a comma). With the [Upgrade box](02-getting-started.md#the-upgrade-box), on a wide screen these are on the [Plan](#plan) page. Once you record a value you can invite colleagues. Nothing is really sent to a Contact.

**Try it** shows one card per way values and messages travel (email, email replies, Slack, Telegram, web form, API, AI assistants, Feeds, WhatsApp): **Real**, **Simulated** or **Off**, why, and how to try it. A card is ticked once a value arrived that way. **What a trial never does** lists what not to wait for.

**A key for n8n** (on the Feeds card, for the Owner once the trial has [the example](#the-example-in-a-trial)) makes a Feed "n8n (from the Trial guide)" for Cups of coffee and a Feed Key valid until the trial ends. It shows the key once with **Copy**, the n8n HTTP Request settings, a terminal call and a ready workflow (**Download the n8n workflow** or **Copy it**; paste into a new n8n workflow and press Execute workflow; a number from 1 to 5 arrives). The workflow is called **Send a number to Ziffr · Cups of coffee ·** and the Workspace's name, with the tags **Ziffr**, the Workspace and **Feed**. For real use put the key in an n8n credential. Pressing again makes no second Feed; **Replace the key** stops the old one. The Claude address is on **Connected assistants**, Webhooks on **Webhooks**.

**Trial limits** (Owners and Admins see them in the line above the page and on **Try it**, for example "3 of 5 people, 4 of 10 invitation emails today, 12 of 25 Metrics"):

| Limit | Default |
| --- | --- |
| People (including open invitations) | 5 |
| Invitation emails a day, resends included | 10 (all trials together are also limited) |
| Messages a day to everyone together | 100 |
| Metrics | 25 |

Hosted Ziffr may set other numbers. With the Upgrade box you only get a line when a limit is reached. Members and Guests see whose trial it is, when it ends and what follows (a Guest is not told the name).

**Colleagues.** Invitations open only after you, the Owner, record a value yourself (a Feed or Import value does not count). There are no invite links or Domain Joining; an invitation works for its address only; an address has one open invitation. The email says it is a trial, who invited, the end date and what follows (it becomes a subscription or is closed and its data deleted; where this Ziffr keeps trials, the Workspace stays), with **Do not invite me again**, which stops invitations from any Workspace on that Ziffr. One that could not be emailed stays on **Members and Groups** as a link you send, with the reason.

**Who a trial reaches.** Once someone accepts, Prompts, reminders, tasks and Alerts reach them by email, Slack or Telegram. Anything for an open invitation or a Contact stays in the Outbox with the reason. **View Links** and **Webhooks** work within limits. A View Link ends on the trial's last day at the latest; if you subscribe, it gets your chosen date back (links made before that change keep the trial's date; revoked ones stay revoked).

**Slack.** Slack added before `/workspace` existed must be added again once; the Slack panel on **Connections** shows **Reconnect Slack** to Owners and Admins. Then `/workspace` in a direct message shows and changes where your numbers go.

#### Three Workspaces in a trial

A trial may hold three Workspaces: as the Owner of a running trial, use **New workspace**. All end on your first one's day, each has its own limits, and what one sent in the last 24 hours (invitation emails, messages) and that day's Webhook sends still count. The page says why you cannot make one (already three, not owning a running trial, trial ended, no more trials for now). Deleting one frees its place; ending one deletes only it, and your account goes with your last one. Where a Ziffr allows one Workspace per person on its default limit, a second says so: change the Plan or ask to be invited elsewhere.

#### The example in a trial

The example is the Test Metric **Cups of coffee** (whole cups, asked once a day, no history), the Workflow **Ask me each day** and the dashboard **Your coffee**. Some Trial Workspaces hold it; it sends nothing until **Ask me now** or the next day after it was made.

Its owner can click **Remove** on the dashboard (Ziffr asks first):

- With no value recorded, the dashboard, Metric and daily request go, the Workflow too if unused. No undo.
- With a value, only the dashboard goes; delete the Metric from its **⋯** menu with **Delete**.
- A Metric shown elsewhere (dashboard, deck, saved widget, View Link) is kept, with the reason. A dashboard with Snapshots or a working View Link is not removed.

A key you made for n8n stays on the Feeds page with no Metric to send to.

#### Invitations that are not open yet

A box above the greyed-out fields, **Invitations are not open yet**, says why (the address is not confirmed by anyone yet, and this keeps automated sign-ups from sending mail) and what opens them:

- With a Metric you send values for: **Ask me now** (then reply) or **Record a value**; a form-link reply counts, a Feed or Import does not.
- Without one: **Send your first value** (back to [First Steps](02-getting-started.md#first-steps)) or **Make a Metric**; without First Steps, **Make a Metric** and **See Metrics**.
- An Admin reads that an Owner must send that value.

The fields open within half a minute, or at once when you close **Record a value**, and the box says **Invitations are open now**. With every place taken it says how to free one. After the trial ends nobody can be invited.

**When the trial ends.** Ziffr reminds you three days before, one day before and at the end, naming two ways: subscribe (**Change plan** on the [Plan](#plan) page), keeping everything, or take the **Workspace Export** and run Ziffr yourself.

- Where the Ziffr deletes trials, you then see **This trial has ended**: nothing is sent and keys stop, but you can download your values and, as Owner, the Workspace Export. A week later (the page names the days) the trial is deleted, and your account with it. **End my trial** on **Try it**, or **Delete it now** on the ended screen, deletes it at once after you confirm. Members and Guests see the Owner's name; Members whose only Workspace it is are told the day before.
- Where the Ziffr keeps trials, the Workspace continues as an ordinary one within the unpaid limits: nobody is removed, only new additions wait. The Owner gets two emails (three days before and on the last day) with a button to the Plan page. There is no **End my trial**. Without a paid Plan you can only start as many Workspaces as that limit allows; if an ended trial finds no room it is not deleted, keys stop, and it opens again when there is room or a paid Plan.

**When your Organisation has a paid Plan,** its trials become ordinary Workspaces, ended ones not yet deleted included, even over the Plan's number (you cannot add more until below it). Stopped keys and connections stay stopped. A deletion you asked for continues unless cancelled, except when it would leave the Plan without a Workspace: then it ends and the Owners are told. If the Plan stops being paid, what exists stays ordinary.

**When you cancel a Plan,** or payment finally fails, the Workspace closes like an ended trial (**This Workspace is closed**): you can take the Export and values. The Owner is emailed the deletion day (a week later), and so are Members whose only Workspace it is. If the Plan is booked again first, Ziffr Cloud can reopen it with its data. Keys, Slack, Telegram and Calendar connections stay stopped; open questions and tasks stay closed.

**When an Installation Admin closes a Workspace,** members read **This Workspace is closed** and whom to ask; nothing is deleted. Owners and Admins can sign in and download the values they may see (CSV), Owners also the Workspace Export. Owners are emailed on closing and reopening.

## Plan

**Plan and billing**, in the menu under your name (on a phone in **More**), shows the Workspace's Plan, usage, who pays and each Workspace you pay for with its number of Metrics. Owners and Admins see it; the demo has none; a self-hosted Ziffr shows it only where there is a Metric limit. A bought Plan names the most Workspaces, people and Guests, and the shared number of Metrics (the Billing Owner sees how many are used). A booked change reads **Changes to** a Plan **on** a day, or **Ends on** a day. A failed payment is at the top with the day by which to update the card.

### Plan and usage

**Current plan** shows the Plan (such as "Small"), **Free trial** with days left and end day, **Free** or **No plan**. No price or renewal date is shown. Under it:

- **Analyses**: which questions are included ("All 16 questions" on Business and in the trial, "4 everyday questions: heading, Target, usual, moves with" on Team, "Not included" on Free and Founder). Takeaways and Heads-ups are always free ([Analyze](19-analyze.md#pick-a-question)).
- **Ask Ziffr with your own key**: included or not.
- **Metrics in this Workspace**, archived ones not counted: a bar such as "38 of 50 Metrics" with a limit, a booked change ("Changes to Team on 1 December 2026", or "Changes to yearly payment on …" / "Changes to Team, paid monthly, on …"), "7 of 25 in the trial" and what Free holds afterwards. If a payment failed while an end is booked later, one line names both days.
- **Download your values**: the Metrics you see as CSV (UTF-8, with a **Note** column, `period_end`, `condensed_from` and `state` **final** or **not approved yet**; for a trial's Owner next to **Try it**). The warning before an unused Workspace is deleted links here.
- **Promotions**, on the Business plan and in the trial: you can try a change in one Workspace and then bring it into another ([Promotions](32-promotions.md)). On Free, Founder and Team the card says they are included in the Business plan.

**Over the limit,** you have 14 days with room for 10 % more new Metrics; values keep arriving. Owners and Admins see a line above every page, and Owners are emailed at start and end. This happens at most once in 90 days; after that new Metrics, and bringing back an archived one, wait at once, and the page says from which day the next 14 days are possible. Archiving always works. From 90 % on, **New metric** shows how many you hold ("48 of 50 Metrics"), and says so before you fill in the form if new ones wait.

**Change the Plan (hosted Ziffr, Billing Owner).** Click **Change plan** (**Upgrade** on trial or Free), switch **Monthly** or **Yearly**, pick and confirm; the payment or billing page opens. **Back to your plan** returns. If the link ran out, a button reloads; if plans cannot show, **Open the plans** and **Try again**.

The Billing Owner also sees **Billing and invoices** (not on a trial), where you book, change or cancel and see invoices. Ziffr hands you over with a five-minute token that holds only the Workspace, its name and your address, and never holds payment details. While in a trial or on the default limit, **Upgrade** in the menu also opens the plans ([Upgrade box](02-getting-started.md#the-upgrade-box)). After billing moved to you with a paid Plan running, open **Billing and invoices** once so invoices and emails come to you.

**Cancel a paid Plan:** click **Cancel plan** and confirm. The card says **Ends on** the day, and **Keep my plan** opens billing to take it up again.

A Plan for several Workspaces is managed in the one that bought it; others say **This plan is managed in** it, without buttons. If that Workspace is deleted, each Workspace's Billing Owner has the buttons again.

**Make room** opens when a smaller Plan holds fewer Metrics than you have (Owners and Admins). It lists your Metrics with the month of the latest value, the oldest ticked, and says how many more are needed. Click **Archive** to archive the ticked ones. Metrics not shared with you are only counted: their owners archive them.

### The Organisation's Plan page

Where billing is at the Organisation (the Installation setting `ZIFFR_BILLING_AT_ORGANISATION`, off by default), **Plan and billing** in a Workspace only reads and names the **Billing Owner**. An Organisation Admin clicks **Change the plan in the Organisation** (page `/organisation/plan`): the Organisation's name, Plan, coming change, Billing Owner, the Allowances (Workspaces, people, Guests, or "no limit") and Metrics used against the Metric Pool, numbers only. **Change plan**, **Billing and invoices** and **Cancel plan** hand you to Ziffr Cloud. A Billing Owner who is not an Organisation Admin sees only the Plan name and **Billing and invoices**. A Workspace's own Organisation keeps the Workspace page. If the setting is switched off again, the operator can write the Billing Owner back to the Workspaces (Self-hosting, "Billing at the Organisation").

### Activating your plan

After a payment or trial start, **Activating your plan** checks every 2 seconds for a minute, then says "Your Plan is active" or "Your 14-day trial is active". After a minute an email follows.

### Billing

The **Billing Owner** is the one Owner whose account pays; only they change or cancel the Plan or open **Billing and invoices**. The Owner who made the Workspace is Billing Owner; making someone Owner or transferring ownership does not move it. Owners and Admins see who it is.

To hand billing to another Owner:

1. The Billing Owner clicks **Hand over billing**, chooses an Owner under **Offer billing to another Owner** and clicks **Offer billing**.
2. That Owner clicks **Accept billing** (or **Decline**). **Withdraw the offer** takes it back.

If the Billing Owner stops being an Owner, the Workspace has none ("This Workspace has no Billing Owner. Features that need a plan are off until an Owner takes billing over.") and any Owner clicks **Take over billing**. If the Billing Owner cannot be reached, another Owner changes their role under **Members and Groups**, then takes billing over. Members and Guests do not have the page. Who sets a limit: see [Installation settings](29-installation-settings.md).

## Workspace Export

Only the Owner sees **Workspace Export** under **Settings**. It downloads what you may see as one file, to keep or to start a new Workspace on another Ziffr. The record of [Set ups from Starter Kits](23-starter-kits.md#set-up-with-positions) is not in it (what a Set up made is).

1. **Choose.** Every dashboard, deck, Workflow and Metric is listed and ticked. Lists fold; Metrics are grouped by Tag (a Tag with more than eight starts folded) and show value count and newest period, or **No data yet**. **All**, **With data** and **No data yet** change only what is listed; **Select all**, **Select none** and search work on what shows; 50 at a time, **Show 50 more**. A ticked dashboard or deck brings its Metrics, marked **needed by**. Click **Continue**.
2. **Check.** It says what the file will hold, what you left out (with **Add it back**) and what cannot travel, with reasons. A dashboard or deck showing an unticked Metric is left out too. Themes and people always go in.
3. **Download.** Click **Download the Workspace Export**. The page also says what to make again on the other Ziffr (Feed Keys, Connection links, Webhooks and Access Keys). To bring the file in there, use [From a Workspace Export](#from-a-workspace-export).

In the file: values, Target Series, Projections, descriptions, **Calculation Notes**, other names, Themes with picked fonts, Groups, Shares, people as invitations (name, email, role, Groups; nothing is sent on import). Not in it: Access Keys, Feed Keys, Webhooks, Connection links, Metrics nobody shared with you, Ziffr-made decks, free layouts, Note widgets, Theme logos, over-long text (listed on the page). A [Total](12-managing-metrics.md#adding-up-metrics-a-total) goes only with every Metric it adds up.

The file holds every value unencrypted: keep it as private as the Workspace. It is made while you download, deleted afterwards (or at the next start if the server stops), gzipped, with a check number that detects damage but does not show who wrote it. Files with newer features use newer formats, so an older Ziffr refuses them and says which it reads; see [the format](../reference/workspace-export.md). Downloads are in the Audit log, at most five an hour. The demo cannot be exported. After a trial ends, its Owner has the button on **This trial has ended**.

**Organisation Export.** An Organisation Admin who is also an Owner of every Workspace sees it on the same page. **Download the Organisation Export** gives a `.tar` with one Workspace Export per Workspace and `manifest.json` naming each file, size, check number, counts and what was left out. Each file holds only what you may see, counts toward that Workspace's five an hour. If you are not an Owner everywhere, the page names the Workspaces and offers no download.

## Deleting Decks and Deck Templates

On **Content**, tick Decks and Deck Templates and click **Delete…**. A Member deletes only their own; Owners and Admins what they may see, but only an Owner deletes an Owner's. The sheet lists what goes and what stays, and why, and can also revoke View Links that show a deck. Click **Download the record** (a ZIP of everything Ziffr keeps of them); **Delete** unlocks only after that, while nothing changed. Type the name it asks and click the delete button, which counts your items ("Delete 1 item for good"). Deleted things are gone; Snapshots keep their copy. Each deletion is in the Audit log.

## Deleting a Workspace

An Owner can delete the Workspace. Take the [Workspace Export](#workspace-export) first.

1. Open **Settings**, **General** and click **Delete this Workspace** at the bottom.
2. In the dialog **Delete this Workspace?**, read what goes (Metrics, values, dashboards, decks and the key). **Copy** copies the name.
3. Type the Workspace name exactly into **Type the Workspace name to confirm** (five wrong tries an hour).
4. Choose **Delete on** a day, **Delete now** or **Cancel**.

**Delete on** waits seven days. Every Owner is emailed the day, how to export and how to cancel, and again the day before. Owners and Admins see **Will be deleted on** above every page; Owners have **Cancel deletion**. **Delete now** (also while waiting) cannot be undone; other Owners are emailed. You then land in another Workspace or on the welcome page. People keep their own accounts.

Only an Owner can do this. A Nordwind Workspace, the demo, a Workspace with a paid Plan through Ziffr Cloud, or the last Workspace of an Organisation with a running paid Plan is not deleted: cancel the Plan first (once booked, **Ends on** shows, and you can delete, losing the rest of the paid time; taking the Plan up again ends a waiting request). A request made before the Plan was bought deletes nothing of that last Workspace. An Installation Admin can ask for the same deletion, typing the name, and never gets an export.

## In the demo

The demo's menu has **My schedule**, **Profile**, **Your channels**, **Emails** and **Alerts**. Under **Dashboards** a few dashboards are pinned; where you may change the demo, your pins and main dashboard stay in your own browser. Nobody changes the Workspace settings there: the page shows "The demo can't be changed." with **Try it with a trial of your own**. The demo has no Workspace time (its date is the pretend date on the Workflows page), starts its year in January, writes 1,234.5 and computes Attainment by ratio.

## Related

- [Members, groups and access](26-members-and-access.md)
- [Signing in and your own settings](28-your-settings.md)
- [Connections and data flow](27-connections-and-data.md)

**Developer** appears above your name in the menu only when you have switched on [Developer tools](28-your-settings.md#developer-tools). It is not a Workspace setting and changes no rights.
