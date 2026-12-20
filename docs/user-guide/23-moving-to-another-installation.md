<!-- part: Screen by screen -->
<!-- covers: packages/core/src/workspace-export.ts, packages/core/src/workspace-import.ts, packages/core/src/workspace-import-after.ts, packages/core/src/workspace-import-report.ts, packages/core/src/organisation-export.ts, packages/core/src/organisation-import.ts, packages/core/src/operator-import.ts, packages/core/src/person-move.ts; terms: Move, Workspace Export, Organisation Export, Person Move, Installation, Installation Admin, Organisation, Organisation Admin, Offer, Starter Kit -->
# Moving to another Installation

A **Move** copies your Workspace, or your whole Organisation, from one **Installation** to another by a file. You can move from your own Ziffr to Ziffr Cloud, from Ziffr Cloud to your own Ziffr, or from one of your own Ziffrs to another. This chapter says what a Move copies, what it leaves behind and what to do before and after.

## What a Move is and is not

- **A Move is a copy.** The Workspace you move from keeps working, with all its numbers, until you close it. Nothing is turned off for you.
- **It is not a way to keep a spare copy.** The file is for one job: to start again somewhere else. People, Metrics and Workspaces get new ids, and everything that was locked away for the old Installation is locked again for the new one.
- **The file is a secret.** It holds every value, every note and the address of every Contact in plain text. Keep it as private as the Workspace itself. Ziffr never stores it: it is made while you download it. It is not encrypted. It carries a checksum that catches damage; keep the file private and delete it after the import.

### The three directions

| From | To | Who does what |
| --- | --- | --- |
| Your own Ziffr | Ziffr Cloud | You export. You send the file to Ziffr Cloud, with the name of your Organisation and the Plan you booked. A Ziffr Cloud operator imports it for you. You cannot import into Ziffr Cloud with a button yourself. |
| Ziffr Cloud | Your own Ziffr | You export. Whoever runs your Ziffr imports it: **New workspace**, **From a Workspace Export**. |
| Your own Ziffr | Another of your own | You export on the old one, you import on the new one. |

**What a Ziffr Cloud operator does.** The operator first checks that your Organisation has a paid Plan and that the Plan has room for what is in the file. Then the operator reads the file, makes the same report you would see, and imports it with you as the Owner of the new Workspace. The operator sees counts only, never your numbers, and is not made a member. Both sides write an entry in the Audit Log, with no content, and you get an email. If you have no paid Plan yet, nothing is imported.

**What you send.** The file itself, over a way that keeps it private (a shared folder that only you and the operator open, not an email attachment on a list). Add the name of your Organisation, the email address of the person who becomes the Owner, and the day you plan to switch over.

## What copies over

| What | What happens |
| --- | --- |
| Metrics, their descriptions, Calculation Notes, other names, Tags | Copied. |
| Values, Target Series, Projections, Breakdowns | Copied, with the time each value was recorded and the name of who sent it. |
| Archived Metrics | Copied as ordinary Metrics: the file has no word for "archived", so they arrive active and count towards the Workspace Limit. Archive them again after the import. |
| Calculated Metrics | The formula is copied, the values are worked out again. A Metric calculated from Offered numbers arrives as a plain Metric with a note saying where its numbers came from. |
| Totals | Copied when every Metric they add up is in the file, and arrive closed. |
| Allowed ranges | Copied. Values outside them are counted in the report and kept. |
| Locks | Copied, so a closed period stays closed. |
| Value Notes | Copied under the name of whoever imports, with the first writer's name quoted. |
| Dashboards and decks | Copied as far as their layout allows: free layouts, images, drawings, notes and a dashboard's introduction stay behind and are listed. |
| Themes | Copied, without their logo or background image. |
| Workflows | Copied with their Due Date, reminders and escalations; the person who imports becomes the Approver. The days a Workflow asks on are not carried. |
| Groups and Shares | Groups are copied. Shares with Groups work at once; Shares with people work when those people join. |
| Contacts, Guests, Stand-ins | Contacts arrive with a name and an address, without the Metrics they submit, so nobody is asked. Guests arrive as invitations. Stand-ins are not copied. |
| Alerts | Only the Alerts of the person who exports, and they arrive paused. |
| Offers between Workspaces | Copied with an Organisation Export, made again when both Workspaces are in the file. A single Workspace Export carries their names only. |
| Starter Kit Set ups | The record of the Set up stays behind; what it made is copied. |
| People | Arrive as invitations on hold, with their Role and Groups. Nothing is sent until the new Owner presses **Invite everyone**. |
| Metric owners and Submitters | Named in the file, applied when those people join. |

### What stays behind, and why

| What | Why |
| --- | --- |
| Passwords, passkeys, sign-in links | They belong to the Installation. People sign in again on the new one. |
| Access Keys and Feed Keys | A key is a secret. Make new ones. |
| Connection links (Slack, Telegram, WhatsApp, Teams) | They were issued to the old Installation. Connect again. |
| Feeds and Webhooks | Nothing about them is in the file, not even their names. Write them down before you export. |
| View Links | A View Link is a secret in an address. Make them again. |
| Plan, Billing, Allowances, Limits | They belong to the Installation that sells them. |
| Sent-mail history, Outbox, Audit Log | They are the record of the old Installation. |
| Approvals and their decisions, Threads, Snapshots, Retentions, Stand-ins | They are in the file, but the import does not bring them in yet. The report says so. A value that was waiting for an Approval is not held on the new Installation: check the open Approvals and take your Snapshots' figures before you close the old Workspace. |
| Numbers of Offered Metrics | They are read live from the Workspace that offers them, never copied. |
| Metrics nobody shared with the exporter | The file holds what its maker may see, nothing more. |
| Values with more than eight decimals, text too long for its field | Left out and listed, never cut short. |

## Before the move

**Who exports and what they need**

- [ ] For one Workspace: its **Owner**, who finds **Workspace Export** under **Settings**. For a whole Organisation: an **Organisation Admin** who is also an Owner of every Workspace in it. If nobody is both, the page names the Workspaces that lack such an Owner. Make one first.
- [ ] The person signed in within the last 10 minutes. Otherwise the page shows **Sign in again to download**.
- [ ] Look at the file's list on the export page: it says what the file holds and what stays out. A Workspace starts at most five exports an hour.

**Plan the day**

- [ ] Pick a day and tell everyone. Both Installations keep collecting until you close the old one, so decide who stops sending values when.
- [ ] Decide whether people stop sending values from the moment you export. Values sent after the file was made are not in it.
- [ ] If the new Installation allows a test, import once first and look at the result before the real day.

**Write down what has to be made again**

- [ ] Connections in use (Slack, Telegram, WhatsApp, Teams, Google Calendar).
- [ ] Feeds, with the systems that send into them, and their Feed Keys.
- [ ] Webhooks, with their events and where they send.
- [ ] View Links and who got them.
- [ ] Access Keys, and the programs and assistants that use them.
- [ ] Starter Kits in use.
- [ ] Archived Metrics you want to archive again.
- [ ] Open Approvals, Threads, Snapshots and Retentions, if you need them, and Stand-ins.

**Check that the new place has room**

- [ ] The Workspace Limit, counting Archived Metrics too, and the number of Workspaces your Organisation may have.
- [ ] The people and Guests it takes, and the Contacts you have.
- [ ] Mail, and Slack or Teams, where you want to use them, are set up on the new Installation.
- [ ] On Ziffr Cloud: the Plan is booked before the import.

**Tell people**

- [ ] Say what will happen, on which day, that they get an invitation and sign in fresh, and which address to use after the day.

**Keep the file private**

- [ ] Store it where only the people who move can open it, and say who deletes it afterwards.

## The move, step by step

1. **Export.** The Owner opens **Settings**, **Workspace Export** and chooses **Download the Workspace Export**. An Organisation Admin who is also Owner of every Workspace sees **Download the Organisation Export** on the same page and gets one archive with a file for each Workspace and a list. The download starts when the file is ready, and a very large Workspace takes a while.
2. **Check the file.** The page's list of what stays out is the first check. Keep the size and the checksum.
3. **Hand it over.** Import it yourself (own Ziffr: **New workspace**, **From a Workspace Export**, or in First Steps **Coming from another Ziffr? Start from a Workspace Export**), or send it to the Ziffr Cloud operator. An Organisation archive is read by whoever runs the new Installation; there is no page for it yet. The person it is imported for becomes its only **Organisation Admin**, so add the others again afterwards.
4. **The dry-run report.** Choose **Continue**. Nothing is written. Before the report, the page lists everything the file holds by name, with a box for each and **Select all** and **Select none**: untick what should not come in. Whatever cannot stand without something you left out is left out too, with the reason. The page opens in the app frame, and an Owner of a Workspace finds it under **Settings** as **Import a Workspace**, on an installation that offers import. The report counts every kind of record and the values and sum per Metric, lists the Contacts with their addresses, names what is left out and why, and checks your limits and the name of the Workspace. A limit is never raised by a file: if you are over, nothing is made. A name that is taken is not merged.
5. **Read it.** Compare the counts with what you wrote down. Tick **I have read this and want to import it**.
6. **Import.** Choose **Import this file**. It makes a new Workspace with its own key and writes everything through the same rules as the app. While it runs it sends no mail, asks nobody for values and fires no Webhook.
7. **Verify.** At the end the import compares the values and their sum for every Metric with the report. If one differs, it deletes what it made and says which Metric. If all match, the Workspace opens and you are its Owner.

## After the move

- [ ] Open the new Workspace and compare the numbers with the report: Metrics, values, dashboards, decks, Workflows.
- [ ] Press **Invite everyone**. Ziffr sends each person an email with a link, valid for 14 days; they sign in fresh.
- [ ] Connect Slack, Telegram, WhatsApp and Teams again.
- [ ] Make new Feed Keys and update every system that sends into a Feed.
- [ ] Make Webhooks again and send View Links again.
- [ ] Make new Access Keys and give them to your programs and assistants.
- [ ] Check each Workflow's Prompt schedule, your Alerts (they arrive paused), Delivery Preferences and Retentions. Switch on only what you checked.
- [ ] Check Shares and Groups. In an Organisation, check the Offers and add the other Organisation Admins.
- [ ] Archive the Metrics that were archived before. Set up Starter Kits again if you need them.
- [ ] Run both side by side for a short time, then stop collecting on the old one.
- [ ] Close the old Workspace: **Settings**, **Workspace**, **Delete this Workspace**, then **Delete on** the day (it waits seven days, and every Owner is emailed). Take a last Workspace Export first if you want one.
- [ ] Delete the export file, and every copy of it.
- [ ] Everyone who wants their own settings moves them: **Your profile** has **Download my settings** and **Read a file back here**, signed in within the last 10 minutes. That Person Move holds delivery choices, Alerts, the names of Personal Webhooks and Starter Kit Drafts, and your Roles, and no sign-in method, secret or address. It is not copied by the Workspace Export.

## If something goes wrong

- **The import fails.** It deletes what it made, key included, and says where it stopped. The old Workspace is untouched. Fix the cause and start again.
- **The import stops** because the server restarted or timed out. Give the same file again: it goes on where it stopped. A different file does not.
- **A name is taken.** Nothing is merged. Pick another name, or close the one in the way.
- **You are over a limit.** Nothing is made. Free room, or ask for a bigger Plan, then check the file again.
- **A newer file.** A file from a newer Ziffr is refused with the names of what this one cannot read. Update the new Installation.
- **The Organisation import.** All Workspaces or none: if one fails, every one made is undone.
- **Asking for help.** Send whoever runs the new Installation the report and the size and checksum of the file, never the file by a way others can read.

A file with a Rating's values may carry -1 for Not applicable, where the Rating's Scale has that Step.
