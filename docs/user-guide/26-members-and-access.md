<!-- part: Run your Workspace -->
<!-- screens: apps/web/src/app/team/**, apps/web/src/app/content/**, apps/web/src/app/settings/usage/**, apps/web/src/app/audit/** -->
<!-- covers: packages/core/src/team.ts, packages/core/src/content-*.ts, packages/core/src/usage*.ts, packages/core/src/audit-*.ts; terms: Workspace Role, Group, Contact, Audit Log -->
# Members, groups and access

Here you invite people, decide what each of them may do, put them into Groups and look up what changed. Use it when someone joins or leaves your team, or when you want to know who can see what. Starting a Workspace, its Plan and its general settings are in [Workspace settings](25-workspace-settings.md).

## Members and Groups

Open **Members and Groups** under **Workspace** in the sidebar. It has three tabs: **People**, **Groups** and **Contacts**. Owners, Admins and Members see the page. Only Owners and Admins see the buttons that change people and Groups. A Guest does not see who else is in the Workspace.

The open tab is part of the page address (`?tab=groups`), so a link opens it and Back returns to the one before.

On **People** there is one row per person: name and job, role, their Groups and, while it applies, **Away** with the dates. Type in **Search people**, or filter with **Filter by role** (or by Group). Click a row to open that person's panel beside the page.

### Inviting people

Owners and Admins can invite people. Northwind's Owner invites a new colleague as a Member like this.

1. Open **Members and Groups** and click **Invite**.
2. Type the address under **Invite by email**.
3. Choose the role under **as**. **Member** is preselected. A line below says what the role may do, and **What can each role do?** opens the help beside the page.
4. Click **Invite**.

If this Ziffr sends email, the person gets the link by email. The page says "Invitation emailed to …" and also shows the link ("Emailed. You can also send this link yourself:"). If it sends none, you see "Not emailed. Send this link yourself:" with the **Invitation link**. Copy it and send it in a chat or your own mail. If mail is set up but sending fails, the page says so and you send the link yourself.

The person opens the link, signs in with that address, reads who invited them and as what, and clicks **Join**. A Member or Admin lands on Home, a Guest on Dashboards.

| Option | What it does |
| --- | --- |
| **Invite by email** | The address of the person you invite |
| **as** | **Member**, **Guest** or **Admin**; **Owner** only if you are an Owner |
| **Contact** | Shown when the Workspace has Contacts. Choose the Contact this person is, so their history stays with them. Otherwise leave **No Contact**. |
| **Invite** | Makes the Invitation |
| **Link for Members** | Makes a link that anyone who has it can use to join as a Member; the page shows it under "Send this link:" |

Rules:

- An email Invitation works for 14 days, once, and only for that address.
- A link works for 7 days, for anyone who has it, until it ends or you revoke it.
- **Invite and share** in the Share panel of a Metric, dashboard or deck (see [Who sees a Metric: all the ways](12-managing-metrics.md#who-sees-a-metric-all-the-ways)) makes an Invitation and a Share in one step. The Share starts when the person accepts, if you still own the thing and may share it. A Guest only ever gets a view. The mail names what you shared, nothing more. Revoking or letting the Invitation run out drops the Share. **Invite** on this page never carries a Share.
- A Plan may limit how many Owners, Admins and Members, and how many Guests, your organisation holds across all its Workspaces. Each person counts once; someone who is a Member in one Workspace and a Guest in another counts as a person, not as a Guest. Contacts and open Invitations are not counted. When there is no room, the form says so ("No room for another Guest (10 of 10)"), and so does accepting an Invitation or changing a role. Nobody is removed.
- There are no Invitations in the demo.

**See and end open Invitations.** They are listed on **People** after the people. An email Invitation shows the address, the day it was made, "invited, open until" its day and the role. A link shows "Invite link for Member", the day it was made and "open until". Click the bin button to revoke one. Where Ziffr sends email, each line also says whether it was emailed, or why not, and **Resend** emails it again. It can go out three times in all, the first mail included, at least a minute apart. A resend makes a new link, and the older one stops working once the new mail has gone out. The line counts the sends ("emailed 2 times"), and after the third **Resend** is gone.

People from an imported Workspace Export are listed here too, with "not invited yet" instead of a day. They are on hold and cannot accept anything. The Owner clicks **Invite everyone** above the list to release all of them for 14 days; each is emailed the link where Ziffr sends email. Pressing it again does nothing for people already released.

**Mail that does not arrive.** Where Ziffr learns of bounces and spam reports ([Installation settings](29-installation-settings.md#mail-that-does-not-arrive)) and a mail of your Workspace caused one, Owners and Admins see "Mail to this address does not arrive. An Installation Admin can lift this." beside a person or a Contact, and an Invitation to such an address says it was not mailed.

### Members and their roles

Click a person on **People**. Their panel shows their role, their Groups and their Away dates. Owners and Admins get a menu to change the role, **Remove…** at the bottom, and **Works in** (the Business Function the person chose under **Your settings**, **Profile**, **In this Workspace**, or a dash). Only Owners and Admins see Works in; it is in no export, View Link, Snapshot or program answer. See [In this Workspace](28-your-settings.md#in-this-workspace).

To change a role, choose another one under **Role, groups and away dates**. It changes at once.

| Role | What the person may do |
| --- | --- |
| **Owner** | Everything, including billing and making or removing Owners |
| **Admin** | Manages settings, Themes, Groups and members; not billing, and not making or removing Owners |
| **Member** | Creates and shares Metrics, dashboards and decks, and sends in values; cannot manage settings or people |
| **Guest** | Sees only what is shared with them, answers questions and sends in values; creates nothing |

Only an Owner can make someone an Owner or change an Owner's role. The last Owner cannot step down: make someone else Owner first. A person who owns Metrics cannot be changed to Guest: hand the Metrics over first, or remove them and choose who takes over.

When an Owner or Admin is changed to Member or Guest, or is removed, Ziffr ends the secrets it uses to run the Workspace's Feeds, because that person may have a copy of an automation file. The **Audit Log** then says how many Feeds are affected. Download each Feed's automation again and use it in place of the old one; until then Ziffr cannot run that Feed.

When someone said "This wasn't me" about a link in an email, the Owner also sees **Links by email** in that person's panel, saying the links are off for them, with **Allow again**. The person can allow them again too; see [Actions](14-actions.md).

#### What each role sees

| Page | Owner and Admin | Member | Guest |
| --- | --- | --- | --- |
| Sidebar | Home, Dashboards, Metrics, Schedule, Decks, Analyze and everything under **Workspace** | The same, with fewer items under **Workspace** | Dashboards, Decks and Help |
| **Members and Groups** | With **Invite** and the change buttons | People, Groups and Contacts, read only | Does not list other people |
| **Content** | Everything they may see | **My content**: only what they made | Nothing shared yet |
| **Settings** | General, Appearance, Library, Tags, Changes, Usage, Audit log (with Organisation Admin screens, also Organisation Requests) | General (read only), Appearance, Library, Tags, Changes | Nothing to set |

Owners also see **Workspace Export**, **Import a Workspace** and Plan settings. See [Workspace settings](25-workspace-settings.md).

### Guests

A Guest sees only what is shared with them, and never who else is in the Workspace: other people's names, emails and Slack handles do not appear anywhere. Whoever owns, edits, approves or comments on what is shared with them reads as "Someone". On a dashboard, **Who can see this** shows them only their own line ("Viewer", or "Viewer through" a Group they are in); a Metric does not offer it to them, and search finds only themselves. A Theme's Version history is not open to them.

A Guest's lists show no buttons for what they cannot do (no **New metric**, **Paste values**, **New deck** or **Create dashboard**). An empty list says "Nothing has been shared with you yet" and "Ask whoever invited you."

Their **Connections** page shows only their own linking panels (or "No chat channel is set up for you here") under the **Channels** and **Going out** tabs. Their Workflows are those of the Metrics shared with them, and **Changes** lists changes to what they may see.

### Transfer ownership

An Owner can hand their own role to someone else in one step.

1. On **People**, click an Admin or a Member.
2. In their panel, click **Transfer ownership…**.
3. Read the question "Transfer ownership to … ?" and click **Transfer ownership**.

That person becomes an **Owner** and you become an **Admin**.

- Billing and making or removing Owners go with the role: afterwards you can do neither, and only an Owner can make you an Owner again.
- Other Owners keep their role.
- Open Invitations you made for the Owner role are revoked, and their links stop working.
- In a trial, open Invitations stay open: a value an Owner or Admin sent in themself counts.
- What each of you owns (Metrics, dashboards, decks) does not move.
- Both of you are emailed, if email is set up, and the [Audit log](#audit-log) records it.

Only an Owner can do this, for their own role: not an Admin, and no key, so no program or assistant. A Guest or a Contact cannot be picked. The demo and a Nordwind Workspace do not offer it.

### Removing someone and handing over

1. On **People**, click the person.
2. Click **Remove…** at the bottom of the panel.
3. Under **Who takes over their Metrics and everything else?**, keep the Owner that is offered or choose another person (not a Guest).
4. Click **Remove**, or **Cancel** to stop.

Then:

- Everything they own (Metrics, dashboards, decks, Workflows, Themes, saved templates) goes to the person who takes over. Nothing others built on is deleted, and the handover shows in each item's Version history.
- Their Tokens, Stand-in roles, Shares, Group memberships, Access Keys and Calendar Link end at once.
- A dashboard that took Snapshots by itself stops doing so, so the new owner can choose again.
- After an Owner or Admin is removed, the Feeds Ziffr runs need their automation downloaded again; see [Members and their roles](#members-and-their-roles).

You cannot remove yourself: ask another Owner or Admin. Only an Owner can remove an Owner. Nobody can be removed in the demo.

### Domain Joining

Domain Joining lets people with a company address ask to join, so you do not have to invite each one.

1. As an Owner, open **Members and Groups** and click **Invite**.
2. Tick the box, for example "Let people with an address at northwind.com ask to join". It uses the domain of the address you signed in with, so your address must be proven.

The line then reads "People with an address at … may ask to join". Anyone who signs in with an address at that domain sees your Workspace on their welcome page. Nobody gets in by themselves. Domain Joining is off by default and does not work for public mail providers.

### Requests to join

When someone asks to join, their name and address appear on **People** with "asks to join". Click **Let in** to make them a Member, or **Decline**.

### Groups and Away dates

A **Group** is a named set of people, such as Management or Sales. You share things with a Group, or limit a question to one, and whoever joins later gets the same.

**Make a Group.**

1. On **Members and Groups**, open the **Groups** tab and click **New group**.
2. Type a name, for example "Management", and click **Add**. A row for the Group appears with "0 people".
3. Click the row. Its panel opens.
4. Click **Add people** and click **Add** beside each person you want in the Group.

In the same panel you can change **Name of** the Group, take someone out with the cross beside their name, or click **Delete group…**. Ziffr asks first: whatever was shared with the Group stops being shared, and Threads limited to it become readable by everyone.

**Everyone in the workspace** comes first in the list: all members except Guests, kept up to date by Ziffr. A person's panel also has a tick for each Group, a quicker way to put them into several. Members see the Groups and who is in them, without the buttons.

**Away.** Away is the period when someone is not available. While someone is Away, requests for their values (Prompts) go to their **Stand-in**, and [Approvals move to someone else](13-workflows.md#when-the-approver-is-not-there). In a person's panel, or under **Your channels**, pick **Away from** and **Away until**. It is saved as soon as both dates are picked, and **Clear** removes it. Owners and Admins can set it for anyone. The person's row shows **Away** with the dates while they apply.

### Contacts

A **Contact** is someone without a login, such as a field worker or an outside bookkeeper. They send in values by Slack, by email or with their form link, the values are recorded under their name, and they see nothing in Ziffr.

1. Open the **Contacts** tab.
2. Type a **Name**, for example "Greta Lund".
3. Add at least one of **Email**, **Slack handle** (such as @cleo) or **Phone**.
4. Click **Add contact**. The Contact appears in the list.

Only Owners and Admins add Contacts, see their details and remove them with the bin button. The address or handle must not belong to anyone else in the Workspace. Members see the names only. A Workspace keeps up to 1,000 Contacts, unless whoever runs this Ziffr set another number under **Sending limits**. When you remove a Contact, their values stay; their form link stops working and they can no longer send in values with it.

To give a Contact a login later, invite them by email and choose them under **Contact**. In the demo, adding a Contact says "The demo can't be changed."

## Anonymous views

Only an Owner of a fund on the Portfolio Plan sees **Anonymous views** here (or any Owner while a published view still exists, so it can be withdrawn). It shows one company where it stands among peers, without naming anyone. See [Where a company stands without naming anyone](16-offered-metrics.md#where-a-company-stands-without-naming-anyone).

## Content

**Content** (under **Workspace** in the sidebar) lists everything people made in the Workspace. Use it to find a dashboard someone built, or to tidy up after someone left.

1. Open **Content**.
2. Choose a tab: **All**, **Dashboards**, **Decks** or **Deck Templates**. Each tab shows how many rows match.
3. Type in **Search by name** and click **Search**, or click **Filters** for the kinds, the owner, whether it is shared, how long it has not changed (30 days to a year) and whether it has a View Link. Each filter stays on the page as a chip you can remove, and you can send the address to someone.
4. Click a row to open the thing.

A row names what the thing is, who owns it, who it is shared with ("Only the owner", "3 people", "View Link") and when it last changed. A dashboard with no change on record says when it was created. A Finding with no title is named by its first written words, such as its headline or kicker, without filling Placeholders; only one with no written words reads **Untitled**. If you do not see every Metric in a Finding, only its title is used, as its words are hidden on the dashboard too. Its Findings, Snapshots and View Links sit under it: the first two show, the rest open with a line such as "3 more: 2 Snapshots, 1 Finding". Search also looks in the names of these parts, and a part that matches brings its row with it. A part opens its own page. Each row and part has a plain icon for its kind, and the kind's name as a small coloured label (Dashboard blue, Deck violet, Deck Template grey, Finding amber, Snapshot teal, View Link plum). The word says the kind, so the colour is never needed to tell them apart. Rows are newest change first, 50 to a page.

Owners and Admins tick dashboards and decks and click **Archive** (with **Undo**) or **Bring back**; a "Private items" line does the same for all of one person's. Only an Owner archives an Owner's. An archived one stays here, marked **Archived**, and leaves lists, pickers, search and Home; its address and View Links still work. An archived dashboard takes no Snapshot by itself and no Workflow sends one of it. When all of a person's things are archived, they get one message with the number and a link to Content. **Everything of one person** lists the others who own something. A Member brings back their own.

### Who sees what in Content

Content gives nobody more to see. Owners and Admins see what Shares and Groups let them see. What they may not see is counted per owner, such as "Private items of Ben: 3", never named. A View Link you made on something you can no longer see has a row of its own that says nothing about it. A Member sees **My content**, only what they made. A Guest has nothing there. The demo shows its own things, with search and filters.

### Making View Links in bulk

Owners and Admins tick dashboards and decks and click **Make View Links…**. The sheet says anyone with an address can read it. Then each of your own items gets a live link for 30 days, and the addresses are shown to copy. Items that are not yours are reported as such, never named.

### Revoking View Links in bulk

Owners and Admins tick live View Links, click **Revoke View Links…** and confirm. Up to 50 stop working at once, and any that could not be revoked are named. Revoking cannot be undone; make a new link instead. With no View Link ticked the button is not shown.

### Handing over in bulk

Tick dashboards and decks and click **Hand over…**, or use **Hand over everything…** on a "Private items" line to hand over all of one person's things. Only an Owner can hand over an Owner's things.

## Usage

**Usage** (under **Workspace**, **Settings**) is for Owners and Admins. Members and Guests do not see it. The demo has none, because it counts nothing. It shows what could be tidied up, with the reason beside each name. It counts how often a dashboard, deck or Metric is opened per day, never by whom, and only for what you see. In a very small Workspace a count of one or two can still tell who it was.

| List | What is in it |
| --- | --- |
| **Dashboards not opened for 90 days**, **Decks not opened for 90 days**, **Metrics not opened for 90 days** | A Metric counts as opened when its page was opened, or a dashboard or deck showing it. A Metric only a program reads, such as an assistant, is listed apart as **Only read by a program** and never suggested for archiving. Anything younger than 90 days is not listed. |
| **Metrics without values** | No value ever, or none for 90 days or the last two periods of its rhythm, whichever is longer. Derived Metrics are not listed; a Metric with only a Projection is listed apart. |
| **Submitters without values** | Each person, Contact or Feed asked for Metrics who sent no value for 90 days, with those Metrics and their owners |
| **Values entered by others** | People with values in the last 90 days that someone else filled in for them (a Stand-in while they were Away, or a Metric's or Workflow's owner after the Due Date), such as "3 values, 2 entered by others". A value entered for someone counts as the submitter's, so they are not listed as without values; this list shows who keeps needing help. Only Metrics you can see. |
| **Most looked at, last 30 days** | The ten dashboards and ten Metrics opened most, as numbers |

The page says "Counting since …". Nothing is called not opened before 90 days of counting; until then it says when the lists fill in.

Under the Metrics not opened, **Archive these Metrics?** lists those that are safe to archive, all ticked. Metrics with a Target, or that something still depends on (a Derived Metric, Comparison or Analysis), are left out with the reason. Untick any you want to keep, click **Archive** and confirm. They are archived all or none, each is recorded in the Audit log, and you can bring them back (see [Metrics](10-metrics.md)). Nothing is archived or deleted by itself.

**Metrics that could keep less** lists daily or weekly Metrics (never a rate or a Derived Metric; those with the most old values first, with how many) with a lot of old values that nobody opened for 90 days, with no Retention in force or waiting and at least a year of values older than two years. **Set a Retention** opens the Metric's Retention box with the suggestion filled in (keep two years, then condense days into months or weeks into quarters) and the counts already shown. You still turn it on there, after the preview, and it waits 7 days. Metrics a program reads are left out.

### Your Usage as Metrics

On the **Usage** page, click **Set up Workspace usage** to turn these figures into Metrics with a dashboard in this Workspace, filled every night. Only you see them until you share them, and nothing is sent to anyone. Afterwards the card shows **Open the dashboard**. To stop the filling, delete the Feed of the same name under **Connections**. Installation Admins also see **Set up Ziffr operations** for the whole Installation's totals. It works the same from any Workspace: it opens your own Workspace **Your Ziffr**, which does not count towards your Workspace limit, and the Metrics it makes there do not count towards any Metric limit (see [With one button](../guides/usage.md#with-one-button)). If another Installation Admin set it up, the card says so.

To run it yourself with a program instead, install the **Workspace usage** Starter Kit (**Starter Kits**, then **Find a Starter Kit**, or **Import from file** with `packs/workspace-usage.pack.json`) and set it up with [Use this Starter Kit](23-starter-kits.md#use-this-starter-kit). Then make an Access Key with **Read usage figures** and a Feed with a Feed Key, and run the Usage Feed with `--workspace` (see the [Usage guide](../guides/usage.md#your-own-workspaces-figures)). The Starter Kit has 18 ordinary Metrics that count towards the Workspace Limit. Everyone who sees them sees the numbers, so while fewer than three people are in the Workspace, the values, views and Submitters without values stay out. They count only what the key's creator sees (a Workspace Role grants no Metric), so a Metric that is private to someone else is not in them.

### The monthly email

Owners (not Admins) get one plain-text email in the first days of a month, only when something is unused. It says how many dashboards, decks and Metrics were not opened for 90 days, how many Metrics have no values and how many Submitters sent none, names at most five of each ("and 3 more") and links to the Usage page. It holds no values, no counts per item and no answers, and names only what that Owner sees.

It is never sent for the demo, a trial, a Workspace still within its first 90 days of counting, when nothing is unused, or twice in a month. Switch it off under **Emails** (one setting for all your Workspaces, see [Your settings](28-your-settings.md)) or with the unsubscribe link, which needs no sign-in. Where Ziffr sends no email, nothing is sent. Self-hosters with Docker Compose get it from the clock; others call `POST /api/jobs/usage-digest` daily ([jobs](../guides/jobs.md)).

## Audit log

The **Audit log** shows who changed who may see or do what, and the decisions taken on numbers. Only Owners and Admins see it. Nothing in it can be changed or removed. Events are kept for two years, or for the number of days the Installation Admin set; the page says how long. Times are in the Workspace's time zone.

1. Open **Workspace**, **Settings**, **Audit log**.
2. Choose a **Person**, **What happened**, and a **From** and **To** day (both included).
3. Click **Show**.

| Field or link | What it does |
| --- | --- |
| **Person** | Only what one person did, or **Everyone** |
| **What happened** | One kind of event, a group such as **All shares**, or **Everything** |
| **From** and **To** | Only events between these days |
| **Show** | Applies the filter |
| **Clear** | Removes it |
| A person's name in the list | Only their events |
| What an event was about | Only events about that thing; **Show all** goes back |
| **Older events** | The next page |

A filtered view is a link you can keep. On a phone each event is a small card instead of a table row.

It records:

- people: role changes, transfers of ownership and removals, Invitations, requests to join, Domain Joining, Contacts, Groups, Shares, View Links, each person's Business Function (old and new)
- keys and connections: Access Keys, Feeds and Feed Keys, Webhooks (added, changed, new secret, on or off, deleted), Slack, each Slack or Telegram account disconnected from [the email about it](27-connections-and-data.md#when-an-account-is-connected-to-you)
- Metrics and dashboards: dashboards an Access Key or assistant created; Metrics created, deleted, archived, brought back, their Workflow, Submitters added or removed after creation (and whether a first request went out), Retention and the default Retention, Locks, Workflow runs, Approvals (and values counted without one because nobody else could approve), Self-checks, Corrections, each Filled-in Value (who filled in, for whom, which period and as whom, and who set the Away that opened it; never the value)
- the Workspace: name, time, fiscal year, profile, Workspace Limit (old, new, who), Starter Kits installed from Ziffr's own, Setup Guide steps a Member skipped, each Test Message a person sends themselves (way and result, never an address)
- reading and copying: Snapshots taken, shown and deleted, exports, sign-ins, and each time an Owner or Admin reads a teammate's Schedule through the API or an assistant (whose, which days)

When an Access Key (also an assistant's) changes a Metric's name, description, unit, format, period or In-period Aggregation, the event names the key and the fields, never the new words. A [download of chosen Metrics' values](10-metrics.md#download-values) shows as "downloaded the values of chosen Metrics", with how many Metrics and values, never which or what. Each event names the person, what happened, what it was about (as named then), the time and a few details. It never holds a value or a message. A Metric, dashboard or deck you may not see appears without its name, as "a Metric you do not see". The demo keeps no Audit log.

### Download CSV

**Download CSV** saves the events of the current filter as a spreadsheet file (UTF-8, so Excel shows umlauts), at most 50,000 at a time; narrow the dates for more. Each download is recorded in the Audit log, and a Workspace can download at most ten times an hour.

In the demo, where visitors may change it, the pins in the sidebar are your own, kept in your browser.

## Related

- [Workspace settings](25-workspace-settings.md)
- [Your settings](28-your-settings.md)
- [Who sees a Metric: all the ways](12-managing-metrics.md#who-sees-a-metric-all-the-ways)
- [Workflows](13-workflows.md)
