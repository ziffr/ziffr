# Admin guide

Here you set up a Workspace, bring in your people, decide who sees what, and keep or delete the records. Read it when you set Ziffr up for your team, and come back when people, rules or plans change.

If you also run the server, read [Self-hosting](self-hosting.md) and [Installation settings](../user-guide/29-installation-settings.md). The examples use Northwind, the demo company in your own Nordwind Workspace (**Nordwind Demo** on screen). Its people are made up, so you can look around there but cannot invite anyone.

## Who can do what

| You are | You can |
| --- | --- |
| **Owner** of a Workspace | Everything in it, including billing and making or removing Owners |
| **Admin** of a Workspace | Settings, Themes, Groups and members. No billing, and no making or removing of Owners |
| **Member** | Make and share Metrics, dashboards and decks, and send in values. No settings and no people |
| **Guest** | See only what is shared with them, answer questions and send in values. Makes nothing |
| **Organisation Admin** | People and rules of an Organisation across its Workspaces. This role shows no content |
| **Installation Admin** | Run the server: see [Installation settings](../user-guide/29-installation-settings.md) |

A Workspace Role gives no view of numbers. Even an Owner sees a Metric, dashboard or deck only when they own it or it is shared with them.

## Your first day

1. Sign in. On **Set up your Workspace**, type the **Workspace name**, check time zone, currency, week and country, and choose **Create Workspace**. You are its Owner. Later, **New workspace** in the Workspace switcher makes another one. See [Starting a Workspace](../user-guide/25-workspace-settings.md#starting-a-workspace).
2. Open [General](https://app.ziffr.net/settings/workspace) and check the name, **About your business**, **Workspace time**, **Quiet hours**, **Fiscal year**, **Number style** and **Answer languages**. Each card has its own **Save**. See [General](../user-guide/25-workspace-settings.md#general).
3. Connect the chat apps your team uses: see [Channels and apps](#channels-and-apps).
4. Invite people and make Groups: see [People and Groups](#people-and-groups).
5. Get the first numbers in: see [Getting started](../user-guide/02-getting-started.md) and [Starter Kits](../user-guide/23-starter-kits.md).

## People and Groups

Everything here is under [Members and Groups](https://app.ziffr.net/team), on the tabs **People**, **Groups** and **Contacts**. You find people with **Search people**, **Filter by role** and **Filter by group**. A Guest sees only a note on this page, not who else is in the Workspace.

### Invite a person

1. Open **People** and choose **Invite**.
2. Under **Invite by email**, type the address. Choose the role after **as**. The line below says what that role can do.
3. Choose **Invite**. If Ziffr has mail set up, the person is emailed. If not, you see **Not emailed. Send this link yourself:** and the link.

The person opens the link, signs in with that address and chooses **Join**. The invitation then leaves the open list and they appear under **People**.

To let several colleagues join, pick Member or Guest after **as**, choose **Link for Members** (for Guests the button says so), and send the link yourself. There is no link for Admins.

Northwind example: Sara Lindqvist invites Mia Hartmann as Member and the outside bookkeeper Greta Lund as Guest.

| Invitation | Valid for | Who can use it |
| --- | --- | --- |
| By email | 14 days, once | Only that address |
| Link | 7 days | Anyone who has it, until you revoke it |

Open invitations are listed under **People**. The bin button revokes one at once. Where Ziffr sends email, **Resend** emails one again: three mails in all, at least a minute apart, and each resend makes a new link. A plan can limit how many people and Guests your Organisation holds. If the person is already a Contact, choose them under **Contact** in the invite box and their history stays with them. See [Inviting people](../user-guide/26-members-and-access.md#inviting-people).

### Let colleagues ask to join

Only an Owner can do this, and only for the domain of their own verified company address.

1. Choose **Invite** and tick **Let people with an address at** your domain **ask to join**.
2. A colleague with such an address sees **Your colleagues already use Ziffr** when they start, and chooses **Ask to join**.
3. Above the People list you see that they ask to join. Choose **Let in**, which makes them a Member, or **Decline**.

Untick the box to stop new requests. See [Domain Joining](../user-guide/26-members-and-access.md#domain-joining).

### Change a role

1. Open **People** and choose the person.
2. Pick another role under **Role**. It changes at once.

Only an Owner can make or change an Owner, and the last Owner cannot step down.

### Transfer ownership

1. Open **People** and choose the person, a Member or an Admin.
2. Choose **Transfer ownership…**, read what moves, and choose **Transfer ownership**.

They become an Owner and you become an Admin. Only an Owner can make you Owner again. What each of you owns, such as Metrics and dashboards, stays where it is. Your open invitations for the Owner role are revoked. Billing does not move: if you paid, an Owner must then [take billing over](#plans-limits-and-billing). See [Transfer ownership](../user-guide/26-members-and-access.md#transfer-ownership).

### Make a Group

1. Open **Groups** and choose **New group**.
2. Type a name, such as Management, and choose **Add**.
3. Choose the Group and use **Add people**.

The Group **Everyone in the workspace** holds all members except Guests, and Ziffr keeps it up to date. Share with a Group, and whoever joins it later gets the same. **Delete group…** asks first: what was shared with it stops being shared, and threads limited to it become readable by everyone. See [Groups and Away dates](../user-guide/26-members-and-access.md#groups-and-away-dates).

Northwind example: Sara makes the Groups Management, Operations and Sales, and puts Mia into Operations.

### Add a Contact

A **Contact** has no login. They send values by Slack, email or their form link and see nothing in Ziffr.

1. Open **Contacts**.
2. Give a **Name** and an **Email**, **Slack handle** or **Phone**, and choose **Add contact**.

See [Contacts](../user-guide/26-members-and-access.md#contacts).

### When someone is away

1. Open **People** and choose the person.
2. Set **Away from** and **Away until**. The dates save as soon as both are picked. **Clear** removes them.

The list then shows, for example, **Away 28 Dec 2026 – 4 Jan 2027**. Requests for their values go to their **Stand-in**, the person who answers for them. You choose the Stand-in per Metric, on its **Settings** tab under **Who submits**. See [Groups and Away dates](../user-guide/26-members-and-access.md#groups-and-away-dates).

### When someone leaves

1. Open **People** and choose the person.
2. Choose **Remove…** at the bottom of the panel.
3. Choose who takes over their Metrics and everything else. An Owner is offered first.
4. Choose **Remove**.

You see **Removed; their things were handed over**. What they owned now belongs to the new person, and the Audit Log says how many things moved. Their keys, Tokens, Shares, Group memberships and Calendar Link end at once. You cannot remove yourself, and only an Owner can remove an Owner. See [Removing someone and handing over](../user-guide/26-members-and-access.md#removing-someone-and-handing-over).

Northwind example: when Mia leaves, Sara removes her and hands her Metrics to Ben Okafor.

## Who sees what

| Way | What it does |
| --- | --- |
| **Shares** | Give a person or Group a Metric or dashboard. Sharing a dashboard also lets them see every Metric on it |
| **Tokens** | Let one person send values for one Metric. They stand behind form links and Prompts, and show no other numbers |
| **View Links** | Show one dashboard or deck to someone outside, without sign-in, until a set date |
| **Stand-ins** | Are asked when a Submitter is Away or late. Naming one shows them nothing new |

### Share a Metric or dashboard

1. Open it and choose **Share**.
2. Under **Share with a person** or **Share with a Group**, pick **Viewer** or **Editor** next to the name. Pick **No access** to end that Share.
3. **Who has access** shows everyone who sees it, and why.

Only you send values to your Metric unless you add someone under **Who submits**. A single Metric has no View Link: put it on a dashboard.

Northwind example: Sara shares the dashboard Management with the Group Management as Viewer.

### Show numbers to someone outside

1. Open the dashboard, choose **Share**, then **View links for outsiders**.
2. Say who it is **For**, set **Works until**, and leave **Show names** unticked unless the link is internal.
3. Choose **Make link and copy it**. Send the link to the person.

Anyone who has the link can read it until it ends. **Revoke** ends it at once. Owners and Admins see and revoke View Links under [Links that show data](https://app.ziffr.net/connectors/going-out/links). See [View Links](view-links.md).

### See what people made

Open [Content](https://app.ziffr.net/content). It lists dashboards, decks and Deck Templates you may see; others are only counted. Use the kinds, the search and **Filters** to narrow the list. Tick items, then choose **Make View Links…**, **Hand over…** or **Delete…**. See [Content](../user-guide/26-members-and-access.md#content).

For the finer points, read [Who sees a Metric](../user-guide/12-managing-metrics.md#who-sees-a-metric-all-the-ways) and [Guests](../user-guide/26-members-and-access.md#guests).

## Channels and apps

[Connections](https://app.ziffr.net/connectors) has the tabs **Channels**, **Coming in** and **Going out**.

- On **Channels** you set up Email, Slack, Telegram, WhatsApp and Microsoft Teams, as far as the server offers them. A server without mail keeps emails in the Outbox. On hosted Ziffr an Organisation Admin connects Slack once, and each Workspace's Owner or Admin switches it on. See [Channels](../user-guide/27-connections-and-data.md#channels).
- [Who gets what](https://app.ziffr.net/connectors/who-gets-what) sets how each person hears from Ziffr. Owners and Admins set the team default. See [Who gets what, where](../user-guide/27-connections-and-data.md#who-gets-what-where).
- If a message seems missing, look in the [Outbox](https://app.ziffr.net/connectors/outbox). See [Outbox](../user-guide/27-connections-and-data.md#outbox).

Numbers from other systems come in through [Feeds](../user-guide/27-connections-and-data.md#feeds). Numbers and messages go out through [Webhooks](../user-guide/27-connections-and-data.md#webhooks) and [Scheduled Exports](scheduled-exports.md). The [ways in and out](ways-in-and-out.md) guide lists all routes.

## Approvals, locks and corrections

- **Approval.** A Workflow can ask one or more Approvers to confirm values before they count: every value, or only Unusual Values. Nobody approves a value they entered. The Approver, the Workflow's owner, Owners and Admins can use **Hand over approval**. Choose a Metric's Workflow on its **Settings** tab. See [Workflows](../user-guide/13-workflows.md) and [When the approver is not there](../user-guide/13-workflows.md#when-the-approver-is-not-there).
- **Lock.** A locked period takes no more values. The Metric Owner locks it on the **History** tab, for example **Lock Nov 26**, and can **Unlock** it. A Workflow can lock too. Later values become proposed Corrections, which the Metric Owner accepts or declines. See [Locking the books](../user-guide/31-how-your-numbers-are-kept.md#locking-the-books).
- **Undo.** Check [What you can undo](../user-guide/31-how-your-numbers-are-kept.md#what-you-can-undo) before you remove anything.

Northwind example: the Workflow "Monthly finance close" asks Ben Okafor and then Sara Lindqvist to approve, and locks the period when it publishes.

## Records: keeping, exporting and deleting

### Set how long values are kept

A **Retention** keeps values for a time, then condenses or deletes them. Without one, every value is kept.

To set the default for new Metrics (Owners only):

1. Open [General](https://app.ziffr.net/settings/workspace) and go to **Retention**.
2. Pick **Then**: **Condense into longer periods** or **Delete**. Then pick **Keep values for**, and for condensing **Condense into**.
3. Choose **Save as the default**. The card shows, for example, **Default for new Metrics: keep 3 years, then condense into months.** It changes no existing Metric.

To add it to existing Metrics, choose **Apply to existing Metrics…**. Read how many get it and why others are left out, then choose **Turn on for** that number.

To set it for one Metric (its owner, Owners and Admins):

1. Open the Metric, then **Settings**, then **Retention**.
2. Choose **Then** and **Keep values for**, then **Show what it would do**.
3. Choose **Turn on…**. For **Delete**, you can first choose **Download these values**, then type the Metric's name. Choose **Confirm**.

The change starts on the 8th day. Until then the card says from when values go, and **Cancel** stops it. The Metric Owner and whoever set it are told. See [Retention](../user-guide/25-workspace-settings.md#retention) and [A Metric's Retention](../user-guide/12-managing-metrics.md#retention).

Northwind example: Sara keeps Revenue for 7 years, then deletes older values.

### Keep a copy of your numbers

1. Open **Settings**, then [Workspace Export](https://app.ziffr.net/settings/export). Only an Owner can make one.
2. Tick what goes in, or use **Select all**, and choose **Continue**.
3. Read what cannot travel, choose **Continue to the download**, then **Download the Workspace Export**.

The file holds every value in clear text, so keep it private. It contains only what you may see. See [Workspace Export](../user-guide/25-workspace-settings.md#workspace-export). For regular files of chosen Metrics, use [Scheduled Exports](scheduled-exports.md).

### Delete a Workspace

Only an Owner can do this. Take a Workspace Export first if you want one.

1. Open **Settings**, **General**, and choose **Delete this Workspace** at the bottom.
2. Type the Workspace name into **Type the Workspace name to confirm**.
3. Choose **Delete on** a day seven days ahead, or **Delete now**.

After **Delete on**, a line says **Will be deleted on** that day, and any Owner can choose **Cancel deletion**. Until then everything works as before. **Delete now** cannot be undone; you then land in another Workspace or on the welcome page. People keep their own accounts.

A Nordwind Workspace, the demo, or a Workspace with a running paid plan cannot be deleted: cancel the plan first. See [Deleting a Workspace](../user-guide/25-workspace-settings.md#deleting-a-workspace).

### Personal data and tidying up

- Each person downloads their own data and deletes their own account: see [Download my data](../user-guide/28-your-settings.md#download-my-data) and [Delete your account](../user-guide/28-your-settings.md#delete-your-account).
- [Usage](https://app.ziffr.net/settings/usage) lists what nobody opens or feeds, after 90 days of counting. Nothing is archived or deleted by itself. See [Usage](../user-guide/26-members-and-access.md#usage).

## Security

### Check the Audit Log

1. Open **Settings**, then [Audit log](https://app.ziffr.net/audit).
2. Narrow it with **Person**, **What happened**, **From** and **To**, then choose **Show**. Both days are included.
3. Choose **Download CSV** to keep a copy. The download itself is logged.

The log records who changed who may see or do what, and decisions on numbers. It holds no values, nobody can edit it, and the page says how long events are kept. Owners and Admins see it. See [Audit log](../user-guide/26-members-and-access.md#audit-log).

Northwind example: after Mia leaves, Sara filters on her and checks what moved to Ben.

### Access Keys

A key lets a program or assistant act for the person who made it. It never sees more than they do.

1. Open [Access Keys](https://app.ziffr.net/settings/keys) in your own settings.
2. Give the key a **Name**, tick only what it needs, and set **Until** (three months ahead to start with).
3. Choose **Create key** and copy it at once. Keep it secret.

To check that it works:

```sh skip="needs a real Access Key"
curl -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" https://app.ziffr.net/api/v1/metrics
```

**Revoke** ends a key at once, without asking again; later calls are refused. Owners and Admins see every key of the Workspace under [Keys](https://app.ziffr.net/connectors/going-out/keys). Guests have no keys. See [Access Keys](access-keys.md).

### Signing in and encryption

| Topic | What to know |
| --- | --- |
| Signing in | An emailed link, or Google, Microsoft, GitHub or LinkedIn where the server offers it. See [Signing in](../user-guide/28-your-settings.md#signing-in) |
| Second factor | A code from an authenticator app opens the Installation settings for Installation Admins. The server can require it. See [Second factor](../user-guide/29-installation-settings.md#second-factor) |
| Encryption | Each Workspace has its own key. This is not end-to-end encryption. See [Encryption](../user-guide/25-workspace-settings.md#encryption) |

## Plans, limits and billing

[Plan and billing](https://app.ziffr.net/settings/plan) shows the plan, how much is used and who pays. Owners and Admins see it.

- Only the **Billing Owner**, one Owner, changes or cancels the plan and opens invoices. To move billing, they choose **Hand over billing**; it moves only when the other Owner chooses **Accept billing**. If a Workspace has no Billing Owner, an Owner chooses **Take over billing**. See [Billing](../user-guide/25-workspace-settings.md#billing).
- Over the Metric limit, values keep arriving. After 14 days of grace, new Metrics wait. See [Plan and usage](../user-guide/25-workspace-settings.md#plan-and-usage).
- Owners and Admins can tighten some limits on **General** under **Limits**, such as the longest life of a View Link. See [Limits](../user-guide/25-workspace-settings.md#limits).

A server you run yourself usually has no plan. Its Installation Admin sets the limits.

## Organisations

An **Organisation** owns one or more Workspaces. It holds people and rules, not numbers. The Organisation Admin role shows no Metric values, notes, comments, dashboards or Threads, and makes nobody a member of a Workspace. To read a Workspace, an Organisation Admin needs a role in it like anyone else.

The pages below are on hosted Ziffr, where your plan includes them. Start at the **Organisation** card under [General](https://app.ziffr.net/settings/workspace).

| Task | Where |
| --- | --- |
| See who works where, make another Organisation Admin, block or unblock someone | [People](https://app.ziffr.net/organisation/people) |
| Ask Workspace Owners to add or remove people | [Ask to add people](https://app.ziffr.net/organisation/requests) |
| Answer such a request, as Workspace Owner or Admin | [Organisation Requests](https://app.ziffr.net/settings/organisation-requests) |
| Read what Organisation Admins did | [Organisation Log](https://app.ziffr.net/organisation/log) |
| Plan and Billing Owner, where billing is at the Organisation | [Plan](https://app.ziffr.net/organisation/plan) and [Billing](https://app.ziffr.net/organisation/billing) |

A Workspace Owner can switch on **Organisation Admins may add people here without asking**, on the Organisation Requests page. It is off by default. The people added can read everything in the Workspace, so read the text beside it first.

Details: [Organisation](../user-guide/25-workspace-settings.md#organisation) and [The Organisation's Plan page](../user-guide/25-workspace-settings.md#the-organisations-plan-page).

## Leaving Ziffr or moving

A **Move** copies a Workspace, or a whole Organisation, by a file, for example from your own server to hosted Ziffr or back. The old one keeps working until you close it. A Workspace's Owner makes the export. An Organisation Export needs a person who is Organisation Admin and an Owner of every Workspace.

1. Read [Moving to another Installation](../user-guide/30-moving-to-another-installation.md), with its checklists.
2. Note the Feeds, Webhooks, View Links, keys and chat app links, which do not travel.
3. Export under **Settings**, **Workspace Export**. On the new Ziffr, choose **New workspace**, then **Coming from another Ziffr? Start from a Workspace Export**.
4. Compare the numbers, then close the old Workspace.

To leave for good, take a Workspace Export, delete the Workspace, and each person deletes their account.

## Running the server

Installing, upgrading, backups, email, scheduled jobs and server settings are in [Self-hosting](self-hosting.md).

## Related

- [Members and access](../user-guide/26-members-and-access.md)
- [Workspace settings](../user-guide/25-workspace-settings.md)
- [Connections and data](../user-guide/27-connections-and-data.md)
