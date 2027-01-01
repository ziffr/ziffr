<!-- part: Run your Workspace -->
<!-- covers: packages/core/src/workspace-export.ts, packages/core/src/workspace-import.ts, packages/core/src/workspace-import-after.ts, packages/core/src/workspace-import-report.ts, packages/core/src/organisation-export.ts, packages/core/src/organisation-import.ts, packages/core/src/operator-import.ts, packages/core/src/person-move.ts; terms: Move, Workspace Export, Organisation Export, Person Move, Installation, Installation Admin, Organisation, Organisation Admin, Offer, Starter Kit -->
# Moving to another Installation

A **Move** copies your Workspace, or your whole Organisation, from one **Installation** to another by a file. Use it when you go from your own Ziffr to Ziffr Cloud, from Ziffr Cloud to your own Ziffr, or between two Ziffrs of your own.

## What a Move is and is not

- **A Move is a copy.** The Workspace you move from keeps working, with all its numbers, until you close it. Nothing is turned off for you.
- **It is not a backup.** The file is for one job: to start again somewhere else. People, Metrics and Workspaces get new ids, and anything locked for the old Installation is locked again for the new one.
- **The file is a secret.** It holds every value, every note and the address of every Contact in plain text. It is not encrypted. Ziffr never stores it: it is made while you download it. It carries a checksum that catches damage. Keep it private and delete it after the import.

| From | To | Who does what |
| --- | --- | --- |
| Your own Ziffr | Ziffr Cloud | You export. You send the file to Ziffr Cloud. A Ziffr Cloud operator imports it. You cannot import into Ziffr Cloud with a button yourself. |
| Ziffr Cloud | Your own Ziffr | You export. Whoever runs your Ziffr imports it. |
| Your own Ziffr | Another of your own | You export on the old one and import on the new one. |

## Download a Workspace Export

You need to be the Workspace's **Owner**.

1. Open **Settings**, then **Workspace Export**.
2. Under **Choose**, untick what should stay behind. Everything is ticked to start. Choose **Continue**. An empty Workspace has nothing to choose, so **Continue** stays off.
3. Under **Check** ("This is what the file will hold"), read what goes into the file and what stays out. Choose **Back** to change your choice, or **Continue to the download**.
4. Choose **Download the Workspace Export**.

You get one file, ending in `.jsonl.gz`. A very large Workspace takes a while. The page then lists what to make again in the new place. A Workspace starts at most five exports an hour.

**Example.** Sara Lindqvist is the Owner of Northwind and moves to her own server. She opens **Workspace Export**, unticks an old dashboard, reads the Check page and downloads the file. The dashboard she unticked stays behind.

### Export a whole Organisation

An **Organisation Admin** who is also an Owner of every Workspace in the Organisation sees **Download the Organisation Export** on the same page. It gives one archive with a file for each Workspace and a list of them. If nobody is both, the page names the Workspaces that lack such an Owner, so make one first.

## Import the file into your own Ziffr

1. Sign in to the Ziffr you are moving to.
2. Open the Workspace switcher and choose **New workspace**. On the step that names the Workspace, choose **Coming from another Ziffr? Start from a Workspace Export**. An Owner can also open **Settings**, then **Import a Workspace**, where the Installation offers import.
3. Under **Workspace Export file**, choose **Choose the file**, pick the export, then **Continue**. Nothing is written yet.
4. Under **Choose what comes in**, untick anything you do not want. **Select all** and **Select none** work on a whole list. A dashboard, deck or Workflow brings the Metrics it shows, and anything that cannot stand without something you left out is left out too, with the reason. Choose **Check your choice**.
5. Read **What this file would make**: the name of the new Workspace, the counts of every kind of record, the sum of all values, the Contacts with their addresses, what is left out and why, and whether your limits are respected. Compare it with your old Workspace.
6. Tick **I have read this and want to import it.** and choose **Import this file**.

Ziffr makes a new Workspace with its own key. While it writes, it sends no mail, asks nobody for values and fires no Webhook. At the end it compares the values and their sum for every Metric with the report. If one differs, it deletes what it made and names the Metric. If all match, the Workspace opens and you are its Owner.

Limits come from your Plan and a file never raises them: if you are over, nothing is made. A name that is already taken is not merged.

An Organisation archive is read by whoever runs the new Installation; there is no page for it yet. The person it is imported for becomes its only **Organisation Admin**, so add the others again afterwards.

## Move to Ziffr Cloud

1. Book your Plan first. Without a paid Plan, nothing is imported.
2. [Download the Workspace Export](#download-a-workspace-export).
3. Send the file over a way that keeps it private, such as a shared folder that only you and the operator open. Do not attach it to an email to a list.
4. Add the name of your Organisation, the email address of the person who becomes the Owner and the day you plan to switch over.

The operator checks that your Organisation has a paid Plan with room for what is in the file, reads the file, makes the same report you would see and imports it with you as the Owner. The operator sees counts only, never your numbers, and is not made a member. Both sides write an entry in the Audit Log, with no content, and you get an email.

## After the import

Do these in the new Workspace.

1. Compare Metrics, values, dashboards, decks and Workflows with the report.
2. Open the People page and choose **Invite everyone**. Ziffr sends each person an email with a link that is valid for 14 days. They sign in fresh.
3. Connect Slack, Telegram, WhatsApp and Teams again.
4. Make new Feed Keys and update every system that sends into a Feed. Make Webhooks again and send View Links again.
5. Make new Access Keys and give them to your programs and assistants.
6. Check each Workflow's Prompt schedule, your Alerts (they arrive paused), Delivery Preferences and Retentions. Switch on only what you checked.
7. Check Shares and Groups. In an Organisation, check the Offers and add the other Organisation Admins.
8. Archive the Metrics that were archived before. Set up Starter Kits again if you need them.

Run both side by side for a short time, then stop collecting on the old one. When you are sure, close the old Workspace: **Settings**, **General**, **Delete this Workspace**, type the Workspace name, then **Delete on** the day shown. It waits seven days, every Owner is emailed and any Owner can cancel until then. Take a last Workspace Export first if you want one. Delete the export file and every copy of it.

## Take your own settings with you

The Workspace Export does not copy your personal settings. Each person can move them.

1. In the old Installation, open **Your settings**, **Download or move**, and choose **Download my settings**. The file also holds your Favourite Starter Kits, which the new Installation marks for you.
2. In the new one, open the same place and choose the file under **Read a file back here**, then choose **Check the file**.
3. Read what would be added, then choose **Read it into my account**. Alerts arrive paused.

This **Person Move** holds your delivery choices, Alerts, the names of Personal Webhooks, Starter Kit Drafts and Roles. It holds no sign-in method, secret or address.

## Before you move

**Who and when**

- [ ] For one Workspace, the Owner. For a whole Organisation, an Organisation Admin who is Owner of every Workspace.
- [ ] Pick a day and tell everyone. Both Installations keep collecting until you close the old one, so decide who stops sending values when. Values sent after the file was made are not in it.
- [ ] If the new Installation allows a test, import once and look at the result before the real day.
- [ ] Tell people that they get an invitation, that they sign in fresh and which address to use after the day.

**Write down what has to be made again**

- [ ] Connections in use (Slack, Telegram, WhatsApp, Teams, Google Calendar).
- [ ] Feeds, with the systems that send into them, and their Feed Keys.
- [ ] Webhooks, with their events and where they send.
- [ ] View Links and who got them.
- [ ] Access Keys, and the programs and assistants that use them.
- [ ] Starter Kits in use and Archived Metrics you want to archive again.
- [ ] Threads, Retentions and Stand-ins, if you need them; and who should be asked to approve, once people have joined.

**Check the new place has room**

- [ ] The Workspace Limit (Archived Metrics count too) and the number of Workspaces your Organisation may have.
- [ ] The people and Guests it takes, and your Contacts.
- [ ] Mail, and Slack or Teams if you want them, are set up there.

**Keep the file private**

- [ ] Store it where only the people who move can open it, and say who deletes it.

## What copies over

| What | What happens |
| --- | --- |
| Metrics, descriptions, Calculation Notes, other names, Tags | Copied. |
| Values, Target Series, Projections, Breakdowns | Copied, with the time each value was recorded and the name of who sent it. |
| Archived Metrics | Copied as ordinary Metrics: the file has no word for "archived", so they arrive active and count towards the Workspace Limit. |
| Calculated Metrics | The formula is copied and the values are worked out again. A Metric calculated from Offered numbers arrives as a plain Metric with a note that says where its numbers came from. |
| Totals | Copied when every Metric they add up is in the file, and they arrive closed. |
| Allowed ranges | Copied. Values outside them are counted in the report and kept. |
| Locks | Copied, so a closed period stays closed. |
| Value Notes | Copied under the name of whoever imports, with the first writer's name quoted and each note's earlier words. Removed and deleted words never travel. |
| Dashboards and decks | Copied as far as their layout allows: free layouts, images, drawings, notes and a dashboard's introduction stay behind and are listed. A deck whose slides Ziffr makes stays behind too. An older deck that shows Metrics arrives as a deck Ziffr makes about them, without its typed words and layout. |
| Themes | Copied, without their logo or background image. |
| Saved App Looks | All copied, with the applied one applied. What each person chose for themselves stays behind. |
| Workflows | Copied with their Due Date, reminders and escalations. The person who imports becomes the Approver. The days a Workflow asks on are not carried. |
| Groups and Shares | Groups are copied. Shares with Groups work at once. Shares with people work when those people join. |
| Contacts, Guests, Stand-ins | Contacts arrive with a name and an address, without the Metrics they submit, so nobody is asked. Guests arrive as invitations. Stand-ins are not copied. |
| Alerts | Only the Alerts of the person who exports, and they arrive paused. |
| Offers between Workspaces | Copied with an Organisation Export, made again when both Workspaces are in the file. A single Workspace Export carries their names only. |
| Starter Kit Set ups | The record of the Set up stays behind. What it made is copied. |
| People | Arrive as invitations on hold, with their Role and Groups. Nothing is sent until the new Owner chooses **Invite everyone**. |
| Metric owners and Submitters | Named in the file, applied when those people join. |

A Rating's values may be carried as -1 for Not applicable, where the Rating's Scale has that Step.

## What stays behind

| What | Why |
| --- | --- |
| Passwords, passkeys, sign-in links | They belong to the Installation. People sign in again on the new one. |
| Access Keys and Feed Keys | A key is a secret. Make new ones. |
| Connection links (Slack, Telegram, WhatsApp, Teams) | They were issued to the old Installation. Connect again. |
| Feeds and Webhooks | Nothing about them is in the file, not even their names. Write them down before you export. |
| View Links | A View Link is a secret in an address. Make them again. |
| Plan, Billing, Allowances, Limits | They belong to the Installation that sells them. |
| Sent-mail history, Outbox, Audit Log | They are the record of the old Installation. |
| Approvals | A value that was waiting for an Approval waits again on the new Installation, and the task is yours (the person importing), whoever was asked before. No message is sent: you find it in your Inbox. A value that was sent back, or rejected by its Allowed range, stays left out of every number until a new value comes; so does a waiting Total or calculated value that no approving Workflow could decide. A waiting value in a Locked period cannot be held: it counts, and the summary says how many. |
| Decided Approvals | Kept as done tasks of yours, saying who decided, as a name from the file, and whether it was approved or sent back where that is known. |
| Snapshots | Copied with the fixed figures they kept, never worked out again from today's values, for the Metrics and dashboards in the file. A draft stays a draft. They show the Tiles of the dashboard as it is in the file, with their titles and texts left out, and Targets as imported. A number of a Total (or of a formula that reads one) is kept only where the file says which Metrics it added up and all of them are here; otherwise it is left out and counted. A dashboard keeps at most as many as usual, none older than a Snapshot can be taken, and all Snapshots together have a size limit. |
| Threads, Retentions, Stand-ins | They are in the file, but the import does not bring them in, and the report says so. |
| Numbers of Offered Metrics | They are read live from the Workspace that offers them, never copied. |
| Metrics nobody shared with the exporter | The file holds what its maker may see, nothing more. |
| Values with more than eight decimals, text too long for its field | Left out and listed, never cut short. |

## If something goes wrong

| What you see | What to do |
| --- | --- |
| The import fails | It deletes what it made, key included, and says where it stopped. The old Workspace is untouched. Fix the cause and start again. |
| The import stops because the server restarted or timed out | Give the same file again: it goes on where it stopped. A different file does not. |
| A name is taken | Nothing is merged. Pick another name, or close the Workspace in the way. |
| You are over a limit | Nothing is made. Free room or ask for a bigger Plan, then check the file again. |
| The file is from a newer Ziffr | It is refused with the names of what this one cannot read. Update the new Installation. |
| An Organisation import fails | All Workspaces or none: every one made is undone. |

To ask for help, send whoever runs the new Installation the report and the size and checksum of the file. Never send the file by a way others can read.

## Related

- [Workspace settings](25-workspace-settings.md)
- [Members and access](26-members-and-access.md)
- [Installation settings](29-installation-settings.md)
