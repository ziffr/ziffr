<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/workflows/**, apps/web/src/components/approval-bar.tsx, apps/web/src/components/self-check-bar.tsx, apps/web/src/components/metric-workflow.tsx -->
<!-- covers: packages/core/src/workflows.ts, packages/core/src/workflow-*.ts, packages/core/src/period-workflows.ts; terms: Workflow, Lock, Submitter -->
# Workflows and approvals

A **Workflow** is the path a Metric's value takes each period: who is asked, when they are reminded, who steps in, which values need **Approval**, and when the period locks. Several Metrics can share one, such as "Monthly finance close". This chapter covers the Workflows page, the Workflow box on a Metric's page, and the controls for approving, sending back, correcting and locking values.

Open the Workflows page from the sidebar: **Workspace → Workflows**. Owners, Admins and Members can look at every Workflow and create them. A Guest creates nothing and sees only the Workflows of the Metrics shared with them. Only the person who created a Workflow, its owner, changes it.

## The Workflows page

The page has three parts: the list of Workflows on the left, the steps of the chosen Workflow in the middle, with what happened in each period under them, and, on a wide screen, on the right the Metrics that use it and when it runs (on a narrower one they follow the steps).

On a phone the page shows one thing at a time: first the list of Workflows, and when you choose one, its steps on a screen of their own, with **All workflows** at the top to go back. A note at the top says the page is easier on a larger screen; **Look at it** goes to the steps (see [Screens made for a larger screen](07-getting-started.md#screens-made-for-a-larger-screen)).

### What happened, period by period

Under the steps, **What happened, period by period** shows a timeline for each period of the Workflow, the newest first and open, the earlier ones folded (the last four). Each period says how many values are in, such as "5 of 6 in" (the values and the Workflow's checklist Tasks to tick off count together), and whether it is published or locked. Under it are the events in order, with their day and time in the Workspace's time zone:

- who was asked and reminded, grouped when close together: "Asked 6 people by Email, Slack and Telegram",
- values that came in, with how many were in by then: "5 values came in (5 of 6 in)"; a value someone else entered for the submitter says so ("Revenue came in: 42, entered by Ben for Sara (5 of 6 in)"), and a group says "3 values came in, 1 entered for someone",
- Approvals asked, approved and sent back, Self-checks, Escalations and the Questions and Tasks about the period's values,
- the mark "with a note" on a Metric's latest value that came in, where it has a [Value Note](10-metrics.md#value-notes) you may read; the timeline never shows its words,
- Metrics published and locked,
- **Checklist items** sent: "Sent ‘Invoices must be in by Friday.’ to 8 people",
- **Checklist Tasks** given and ticked off: "‘Reconcile the bank account.’ was given to Ann", "‘Reconcile the bank account.’ was ticked off" with the first words of the note (see [Checklist Tasks](15-actions.md#checklist-tasks)); a Task you may not read shows only that one was given or ticked off,
- **Snapshots** of dashboards that draw these Metrics, once shown,
- **The Snapshot sent** by a Send Snapshot step: "Sent the Snapshot October 2026 of Board KPIs to 6 people" (the owner's line adds ", 2 not sent"), and **"October 2026 is finished"** once the period is a finished one (see Finished period below).

Everyone who can look at the Workflow sees the timeline, but only what they may see. A Metric you cannot see appears only as a count ("1 value"), never by name, value or sender. A checklist item shows its words only to those who may read them (see Checklist item below); to everyone else the line says only that "A checklist item was sent". What people said in a Thread shows only if you may read that Thread, and then only as the first words of a note, with a link to the whole Thread. A Thread you may not read is not on your timeline at all. The timeline records nothing of its own: it puts together what Ziffr already keeps. Assistants can read the same timeline with the `period_status` tool of the MCP server.

### Tell the owner when a period locks

Ticking **Tell the owner when a period locks** (only the owner changes it, and it is off by default) sends the Workflow's owner a short summary by their Delivery Preference once every value the Workflow asks for in the period is locked: how many were in, and the Approvals and Questions about them, as far as the owner may see them. When the Workflow has checklist tasks, the summary also says how many are done: "3 of 4 checklist items done." Save the Workflow to keep the setting.

### The list

Each Workflow shows its name, who owns it and how many Metrics use it (counting the Metrics you may see). Click one to open it.

**New workflow** creates one straight away, named "New workflow", with a sensible start that you then adjust:

- due on the 3rd working day after the period,
- remind 2 days before the Due Date,
- on the Due Date, if the value is still missing, ask the Stand-in,
- unusual if the value changes more than 30 % or falls outside the target,
- an Approval step with nobody chosen yet,
- publish and lock the period.

**New from a template** starts a Workflow from one of the team's **Workflow Templates**, when there are any. Pick the template, give the Workflow a name, and pick the Approvers it asks for: a template keeps how many Approvers there are, never who. For each Approver you may also pick a [Stand-in while they are Away](#when-the-approver-is-not-there). The Workflow is yours and independent of the template.

Owners and Admins also have **From a Starter Kit**, which opens [Starter Kits](19-starter-kits.md): in the **New Workflow from a template** window, or under **New workflow** while there is no Workflow Template. A page with no Workflow yet shows them **Start from a Starter Kit**.

**Duplicate workflow**, next to **Save workflow**, makes a copy of your Workflow and opens it: "<name> (copy)", with the same steps, Due Date, settings and Asking Schedule, and **no Metrics**. Creating it sends nothing. It copies what is saved, and asks first when you have unsaved changes. It is made as any new Workflow is, so people and Groups who have left are not in it, a Send Snapshot step has no dashboard if you may no longer take a Snapshot of that one, and Webhooks are kept only when an Owner or Admin makes the copy. Only the Workflow's owner has the button, and never a Guest.

**Save as template…**, next to **Save workflow**, saves the open Workflow as a team Workflow Template: its Due Date and steps, without its people. Owners, Admins and Members can save one; only you change or replace yours.

### Name and Due Date

| Option | What it does |
| --- | --- |
| **Name** | What people see in menus, such as "Monthly numbers". |
| **Due, working days after the period** | The **Due Date**: on which working day after the period ends the value must be in, from 0 to 30. With 3, a monthly value for October is due on the 3rd working day of November. A quarterly or yearly value is due the same way after the quarter or year ends: with 5, a value for the quarter July to September is due on 7 October 2026. Quarters and years start from the Workspace's fiscal year (**Workspace → General**). Working days are Monday to Friday; public holidays are not skipped. |

### The steps

The steps are drawn as a timeline, from top to bottom. Each step shows in words what it does, with its settings underneath. The owner moves a step with the icon buttons labelled "Move <step> (step n) earlier" and "Move <step> (step n) later", and takes it out with the one labelled "Remove <step> (step n)". A **Tell** step and a **Checklist item** also have "Duplicate <step> (step n)": the copy appears right below with the same settings, as a step of its own, and is kept once you press **Save workflow**. The button is greyed out when the Workflow has no room for another. A copied Tell step keeps its Webhooks only when an Owner or Admin makes the copy.

**Ask** always comes first and cannot be changed: "When the period ends, ask each submitter in the way each one chose. While someone is away, their stand-in is asked." Ziffr sends each Submitter a **Prompt**, by email, on Slack or wherever that person gets their messages (see [Your settings](17-your-settings.md)). A Workflow starts with what can still be on time: a period whose Due Date passed before the Metric was made, or before it was put on this Workflow, gets no request, reminder, Escalation or Alert about a missing value (the day counts in the Workspace's time zone). A period due that day or later is asked for as usual, and so is one somebody was already asked for, for example by a Starter Kit's **Send the first requests now**. A [Practice Workspace](19-starter-kits.md) and the demo ask whenever the Metric was made, so that a Workflow can be tried. A Stand-in is asked in the absent person's place also when they submit the Metric themselves or stand in for someone else too: each request and its form link say whose number it is, and what they enter there counts as that person's. Who stands in for two or more people on one Metric records by the link or a reply to the request, because Ziffr does not guess for whom a number is meant. A **Feed** is a program and is never asked. A person asked for several numbers by one run gets [one message for all of them](10-metrics.md#several-numbers-in-one-request), and one reminder for what is still missing.

**Add step** offers the other kinds:

| Step | Settings | What it does |
| --- | --- | --- |
| **Remind** | **… days before the due date** | Sends the Prompt again, while the value is still missing, that many days before the Due Date. These are calendar days. You can add several Remind steps, for example 5 days and 1 day before. |
| **Escalate** | **… days after the due date**, and **ask the stand-in** or **tell the metric owner** | If the value is still missing once the Due Date has passed (or that many days later), an **Escalation**: either the Submitter's **Stand-in** is asked for the value, or the **Metric Owner** gets a question asking them to follow up. When the missing value should come from a Feed, the Metric Owner is told in any case and asked to check that the Feed still runs. The Metric Owner's question closes by itself once a value for the period arrives. You can add several Escalate steps. |
| **Check** | **changes more than … %**, and **or outside the target** | Decides what counts as an **Unusual Value**: a value that changes more than this share against the period before (for a quarterly Metric the quarter before, for a yearly one the year before; any change from 0 counts), or, when ticked, falls outside its target (the Target Series value for that period if there is one, otherwise the Target Range). One Check step per Workflow. |
| **Approve** | **Unusual values only** or **Every value**, then one to three **Approvers**, in order | Which values wait for Approval, and who confirms them: the first, **then** the next. **Unusual values only**, the default, holds back only what the Check step finds unusual; Workflows made before the choice existed work this way. **Every value** holds back each value, unusual or not, also without a Check step: use it where nothing may count unchecked, such as a finance close. If a value needs Approval and its Submitter is the only Approver, the Metric Owner approves it instead, or the Workflow's owner when the Metric Owner submitted it, but only someone who sees the Metric. If that is the Submitter too, nobody else can approve it, and **When nobody else can approve** decides: **let the submitter check it**, the default (also for Workflows made before the choice existed), gives the Submitter a task, "Check your value: … Is that right?", with **Confirm** and **Correct**; or **count it without approval** publishes it at once with the note "Counted without approval: nobody else could approve it". A confirmed value is recorded as **confirmed by the submitter** in its Thread, on the period and in the Audit Log, never as approved; **Correct** replaces the value like a Correction, keeps the first as the original, and counts the new one as confirmed. You can also reply "confirm" or "Correction: 12" to the task's message. As soon as someone else can approve, they are asked as usual, also for a check still waiting when you press Confirm. This makes **Every value** work in a Workspace of one person, such as a trial. The editor warns when every Approver also submits a Metric on the Workflow. **Add approver** adds one, the bin removes one. Beside each Approver, **Stand-in** names who decides [while they are Away](#when-the-approver-is-not-there). Approvers are members of the Workspace, not Contacts. "Nobody approves their own value; the next one does." One Approve step per Workflow. |
| **Tell** | **when a value reaches a share of its target / reaches … / falls below … / changes more than … % / a value arrives / all values are in**, then **Add a person…** and **Add a Group…** | Tells the people and Groups you name, through each person's Delivery Preference, when the latest value of a Metric on this Workflow meets the condition. The conditions with a level tell **once per crossing**: when the condition becomes true, then not again until it has been false. **A value arrives** and **all values are in** have no level, see [below](#telling-that-the-number-is-in). It looks only at published or approved values (a value waiting for Approval is looked at once it is approved) and never at an **Import**, so a Feed catching up with history tells nobody. Each person is told only about Metrics they can see at that moment; the editor says beforehand, "Cora cannot see Sales and will not be told about it", and the rest are skipped without a word. A Group is expanded to its people. A Workflow holds up to 3 Tell steps, each tells at most 20 people, and each message counts against the 20 Alert messages a person is sent a day. A message holds only that Metric's name, period, value, target and change, and a link; it cannot be answered. Everyone told can stop it for this Workflow (see [Your Alerts](17-your-settings.md#your-alerts)), also with the link in the email. An **Owner or Admin** who owns the Workflow can also **Add a Webhook…**: it gets an `alert.fired` message with the Metric, period, value, target, the condition and a link, only for a Metric shared with Everyone, and only if it is switched on and has ticked **A Tell step fires** on the Webhooks page (the step says so when it has not). Members cannot name a Webhook; saving the Workflow leaves a step's Webhooks as an Owner or Admin set them. Your own Alerts never go to a Workspace Webhook (they may go to your own Personal Webhook, see [Your Alerts](17-your-settings.md#your-alerts)). A Tell step names people and Webhooks, so a Workflow Template leaves it out. |
| **Checklist item** | **Kind** (**For information** or **To tick off**), **Its words** and **Its words are read on this page by**. For information also **working days after the period ends**, **Add a person…** and **Add a Group…**. To tick off also **Who does it**, **Stand-in (optional)** and **due … working days after the period ends** | A short text of your own. **To tick off**: once for each period Ziffr gives the person under **Who does it** a Task, due that many working days after the period ends (the Stand-in gets it while they are Away); see [Checklist Tasks](15-actions.md#checklist-tasks). Members and Guests can be chosen, not Contacts. While nobody is chosen, no Task is given. An item added later gives its Task for the last period that ended, on the next run. **For information**: Ziffr sends it once for each period, on the working day you pick after the period ends ("1" is the first working day after it): through each named person's Delivery Preference, from you, with the Workflow's name, the period, your words and a link to the Workflow. It waits out the person's **Quiet Hours** and is never dropped; nobody can answer it. Groups are expanded when it is sent, only members of the Workspace with a sign-in are told (never a Contact or a Feed), and a person who pressed **Stop telling me** for the Workflow is not told. The message holds your words and nothing else: no value and no Metric name, so a person who may not see the Workflow's Metrics gets it all the same. Words are plain text of 1 to 500 characters; web addresses and line breaks are not allowed. A Workflow holds up to 20 checklist items besides its 12 other steps. The item belongs to one period: when the Workflow's Metrics do not all have the same period (a monthly and a quarterly one), or it asks for no Metric, its checklist items wait and the page says why. **Its words are read on this page by** keeps the words to the people of one Group; the owner, and the people the item is sent to, always read them, and a Guest reads only the items sent to them. An item that names nobody yet sends nothing. An item added after its day has already passed sends the last period's message on the next run, not the older ones; an item whose day falls after the next period has ended (a monthly item with day 25) is sent when its day comes, for the period it belongs to. Words are cleaned when saved: characters that make text read other than it is written are taken out, and words with a line break, a web address, markup or brackets are refused, as they are in a Starter Kit. The timeline shows an item's current words, also for a period sent before you changed them. A Workflow Template keeps only the items whose words its saver may read and none kept to a Group. A Workspace Export holds the items the exporting Owner may read and counts the others without naming them. No template, Starter Kit or export keeps the Group itself. |
| **Send Snapshot** | **Dashboard**, then **Add a person…** and **Add a Group…** | When the period is a **finished period**, Ziffr takes the period's Snapshot of the dashboard you pick, in your name, shows it, and sends each person you name (and each member of the Groups you name) who may open the dashboard a **link** to it, once for each period. A Workflow has at most one. It needs the Publish step to lock (adding it ticks **lock the period once published**), a dashboard you own or edit and see every Metric of, and a period of a week or longer (a Workflow whose Metrics have a period of a day, or no one period, waits and the page says why). Which Snapshot: one of that period that is already shown is the one sent; one Ziffr took by itself that nobody has written in is shown now; one someone has written in is waited for, up to 60 days after the period ended, and you are told once to show it (the next run after you show it sends it); otherwise Ziffr takes one. The message holds only the Workflow's name, the period and the dashboard's name, with the link: no value, no Metric name and none of the Snapshot's words. Whoever opens the link signs in and sees only the Metrics they may see, as in every shown Snapshot. It is checked at sending whether each person may open the dashboard: one who may not is skipped, gets nothing, and only you are told who ("2 people could not open Board KPIs: share it with them and they get the next one"). The step never shares the dashboard and never makes a View Link. The message comes from you, waits out Quiet Hours, and each person can stop it with **Stop telling me**. A period that is unlocked and locked again, or a value corrected later, sends nothing more; a period that ended before you added the step is not sent, and removing and adding the step again sends no period twice. Decks are not sent: a deck keeps no Snapshot in Ziffr. No program or assistant can pick the dashboard or the people; they leave the step as it is. Nothing is ever sent from the demo. |

**Publish** always comes last and cannot be moved or removed. Its one setting is **lock the period once published**. When ticked, the step reads "Publish and lock the period": the value is published and the period is **Lock**ed, at once when the period has ended. A value for a period that is still running is published, and the period locks later, at the first run after it has ended (see [Locks](#locks)). When not ticked, the period is published and stays open for later values.

A Metric that **adds up all values** is not published or locked by its first value: its total is shown as **so far** and [becomes final after the Due Date](#a-running-total).

Changes take effect with **Save workflow**.

**Delete** removes the Workflow for everyone. It is offered only while no Metric uses it.

If you do not own the Workflow, you see its steps without their settings, and a line saying who owns it and that only they change it.

### Telling that the number is in

Two conditions of a **Tell** step wait for the value itself, not for a level:

- **A value arrives** tells once per period for each Metric of the Workflow, when its value for that period first counts. Several that are due for one person at about the same time go out as one message, so a new message waits about a minute before it leaves.
- **All values are in** tells once per period for the Workflow, when every value it asks for in that period counts: one message, not one per Metric. Only entered Metrics with periods of the same length are waited for together; a Derived Metric is not waited for, nor is a Metric added after the period was over. Each person is told about the Metrics they can see; the message does not count or name the others.

The rules of the other conditions apply: only published or approved values count (a value waiting for Approval is told once approved), never for an **Import**, and a later replacement or Correction tells nothing again. Nothing is told about a period that already counted when you added the step. Delivery Preference, Quiet Hours, the limits of a Tell step and the 20 Alert messages a person is sent a day apply, and a [running total](#a-running-total) follows the timing below. Someone who sees none of the Metrics gets nothing, also if that changes while the message waits. A named Webhook gets one `alert.fired` per Metric.

### What happens to a value

Once a value is in, the Workflow does this:

1. **Check.** If the Workflow has a Check step, the value is compared with the period before and with its target. Values a Feed records for past periods that had none yet (an **Import**) are not checked.
2. **Approval.** If the value is unusual, or the Approve step says **Every value**, and the step names someone other than the Submitter, the first Approver gets an Approval task. Until it is approved, the value shows, marked as not approved yet, and it is left out of every number: figures, Dashboards, totals, exports, Offers and Takeaways. This holds for a new value and for a Correction of a published one, from the moment it is stored. On a Metric whose Workflow has an Approve step, a value is left out until the Workflow has looked at it, also one that needs no Approval in the end; if that run fails, a later run tries again. Taking the Workflow off the Metric, or the Approve step out of it, lets waiting values count. An import of history counts as described below.
   Each time Workflows run, an Approver also gets **one message listing the values waiting for them**, by email, Slack or Telegram, numbered, with the Metric, the period and who sent it; at most 30 are listed, and a line says how many more wait in Ziffr. It is sent once a day at most, and never to someone who is Away, and it lists only the Metrics the Approver sees. Reply "approve all", or one line for each value: "1 approve", "2 send back: please check the refund". A reply Ziffr cannot read, a number that was not listed or a number twice decides nothing, and Ziffr says so. A value that changed since the message is left alone, and the reply says to open it in Ziffr. By email, a reply counts only when the email provider vouched for the sender; otherwise it changes nothing and you approve in Ziffr. Each value's own Approval task still arrives as before.
3. **Publish.** A value that needs no Approval, or that every Approver has approved, is published, and locked if the Publish step says so and the period has [ended](#locks).

If the Approve step names nobody, or there is no Approve step, nothing waits for Approval: values are published as they arrive. With **Unusual values only**, the same holds without a Check step, as nothing is then unusual. The Approve step says so while you edit: it spells out what the Check step counts as unusual, warns **No approver yet** when every value is published without approval, and, without a Check step, offers **Add check**.

Values from the API, an AI assistant and a Feed go through the same steps as any other. The one exception is an **Import**: a value a Feed sends for a past period that has none yet. It is not checked, so a Feed's history does not raise one Approval task per period, and it is marked as imported in the history and named by its Feed. Under **Unusual values only** it counts at once. Under **Every value** it counts at once only for history, a period before the last one that ended; a Feed's value for the period the Workflow is closing, or a later one, waits for the Approvers like any other. So a Feed, or a program with its Feed Key, can still fill an older empty period without Approval, by design; such values are marked as imported and named by their Feed, so they can be found and corrected.

### Metrics on it

The right side lists every Metric that uses this Workflow and that you may see. For each it shows:

- the period being worked on (the last one that has ended) and its Due Date,
- where the value is: **Not started**, **Asked, waiting**, **In, not approved yet**, **Waiting for approval**, **Published**, or **Published and locked**,
- a note when there is one, such as why a value is unusual, who sent it back, or who unlocked the period and why,
- who submits it (a **Feed** by its name) and, where chosen, their Stand-in,
- **Hand over approval** while its value waits for Approval and you may [hand it over](#when-the-approver-is-not-there).

**Add Metrics…** under the list picks Metrics for this Workflow right here. It offers the Metrics you own (not Derived Metrics); one already on another Workflow says which, and adding it moves it. **Remove** takes a Metric you own off this Workflow. For a Metric you do not own, its owner picks the Workflow on the Metric's page: see [A Metric's Workflow box](#a-metrics-workflow-box).

### Asking Schedule

By default a Workflow runs with the Workspace's daily run, at the Workspace's hour. Under the Name and Due Date, **Runs** lets you give the Workflow its own time and days instead: choose **On its own schedule**.

| Option | What it does |
| --- | --- |
| **With the workspace's daily run** | The default. Nothing changes. |
| **On its own schedule** | The Workflow runs by itself on the days and at the hour you set, in the Workspace's time zone. |
| **at** | A whole hour, or the Workspace's hour when left empty. |
| **every day**, **every weekday** | Every day, or Monday to Friday. Holidays are not known to Ziffr. |
| **on chosen weekdays** | Tick the weekdays, such as Monday and Thursday. |
| **every few days** | Every second to 90th day, from a **Starting day**: "every third day" from 1 December runs on 1, 4, 7 and 10 December. Saving other changes never moves the rhythm. |
| **on a day of the month** | Day 1 to 31, or the last day. A month without that day, such as the 31st in November, runs on its last day. |

The Ask step then says it in words, with the next run: "Runs every third day from 1 December 2026 at 14:00 (Europe/Berlin). Next: 4 December 2026." The schedule decides only when Ziffr runs the Workflow: Due Dates never move. A reminder or an Escalation whose day is not a run day goes out on the next run day, once. A run asks for the last period that ended, so a Workflow that runs less often than a Metric's period asks only for the last period: a note under the schedule says so ("Metrics with a short period are asked for the last period only"), and says when a Prompt can reach people after the Due Date.

A schedule you save after its hour has passed today does not run today: the first run is the next run day. On a scheduled Workflow the panel on the right shows the schedule and its last run, and **Run this workflow now** runs it once for today, for the Workflow's owner, Owners and Admins; the clock then leaves today alone. Workflow Templates and Starter Kits do not carry the schedule: a Workflow made from one runs with the daily run until its owner sets one. The demo ignores schedules.

### When Workflows run

In a real Workspace, Workflows run by themselves once a day. The panel says when, such as "Workflows without their own schedule run every day at 07:00 (Europe/Berlin)". Owners and Admins set the time zone and the hour under **Workspace → General**, in **Workspace time** (see [Workspace settings](16-workspace-settings.md)). Each run sends the day's Prompts, Remind steps and Escalations. A Workflow can also have an [Asking Schedule](#asking-schedule) of its own.

Running today's steps by hand answers with "Done: N requests, N reminders and N escalations made", and the Outbox shows which have gone out. The panel also shows the last run: when it was, whether it was started by hand, and how many people were asked, reminded and escalated, or that it failed.

| Option | What it does | Who sees it |
| --- | --- | --- |
| **Run today's steps now** | Runs today's steps at once, instead of waiting for the hour, for the Workflows that run with the daily run. Each day runs only once: afterwards the button reads "Today's steps ran", and the clock leaves today alone. | Owners and Admins |

If the panel says that nothing has run by the clock yet, whoever runs Ziffr for this workspace still has to switch on its hourly schedule. Until then, run today's steps by hand each day.

**In the demo**, last month's close is under way when you open it: earlier months are published (and locked on **Monthly finance close**), Orders and Cost for last month are published and locked, Revenue waits for Ben's approval, and Return rate is still waited for. Nothing runs by the clock. A box marked **Demo controls** lets you pretend: pick a day under **Pretend today is** to see the Workflows as of that day. **Run workflows** says "The demo can't be changed.", since running them would save Prompts and reminders. Where visitors may change the demo, it runs the Workflows as of a day within 90 days of today, once a minute for the whole demo: the Prompts and reminders land in the Outbox and nothing is sent.

### Close the period

**Close the period** locks the last ended period for every Metric on this Workflow that has a value for it, all at once. Metrics still missing their value are left open, and so are values still waiting for Approval or sent back: closing a period approves nothing. A [running total](#a-running-total) that is not final yet is finished first: it is checked as at its Due Date, and one that is unusual or needs Approval waits and is not locked. Ziffr asks you to confirm first: afterwards a late value or a correction waits for the Metric Owner to accept it, and only a Metric's owner can unlock it. A message says how many Metrics were locked.

Only the Workflow's owner sees this button, and only while Metrics use the Workflow.

## A running total

A Metric that **adds up all values** collects its period's value in pieces, so on a Workflow the total **becomes final after its Due Date**, not with its first value.

1. While the period runs, and until the Due Date, values add up. The total is shown as **so far**. Nothing is checked, nobody is asked to approve it, and it is not published or locked. The Submitter is not asked again once a value is in. A value that names the ended period, or answers its request, still counts in it; a value that names no period counts in the running one. Where the Workflow has an **Approve** step, the total so far is left out of every number until it has passed that step.
2. The first run of the Workflow after the Due Date takes the total onward: **Check**, **Approve** where needed, **Publish**, and a Lock where the Publish step locks. With a Due Date of 0 working days this is the first run after the period has ended.
3. Once the period has ended, [Close the period](#close-the-period) does the same sooner. A total that is so far cannot be locked with **Lock …**.

When the Publish step does not lock, the timing is the same and the period stays open: a later value adds to the total, which is checked again. **Tell** steps that **reach** a value or a share of the target, and **a value arrives**, tell at once; **all values are in**, **falls below** and **changes more than** wait for the final total. **Send Snapshot** and the lock summary follow the final total.

Where the Workflow has a **Check** or **Approve** step, a **Tell** step tells early only when every person it names who sees the Metric is the Metric Owner or an Approver, and it names no Webhook. Otherwise it tells everyone it names once the total is final. [Alerts](10-metrics.md#when-a-running-total-counts) have a rule of their own.

## Filling in from the Workflows page

Under each Metric in **Metrics on it** the Workflows page shows **Fill in for …** for the period the Workflow is working on, when a Submitter has not sent the value and you may fill in for them: you are the Metric Owner or the Workflow's owner, you see the Metric, and the period has no value yet. It is greyed out, with the reason, before the Due Date unless the Submitter is **Away**. It opens the same form as on the Metric's page and goes through the same checks: the core decides again when you save. A Guest is never shown it, and you see only the Metrics and Submitters you may see anyway. See [Filling in a value for someone](10-metrics.md#filling-in-a-value-for-someone).

## A Metric's Workflow box

Each Metric's page has a **Workflow** box on its **Description** tab (see [The Metrics screens](10-metrics.md#workflow)). A Derived Metric has none: it is calculated, never sent in.

| Option | What it does | Who may change it |
| --- | --- | --- |
| **Workflow** | Chooses which Workflow the Metric's values take, or **None: values publish as they come**. | The Metric Owner |
| The status line | The last ended period, its Due Date and where its value is, such as "asked, waiting for the value", "in, not approved yet", "waiting for approval", "published" or "published and locked". With a note when there is one. | Nobody: it follows the Workflow |
| **Open …** | Opens the Workflow on the Workflows page. | Everyone |
| **Lock …** / **Unlock …** | Locks or unlocks the last ended period by hand (see [Locks](#locks)). While its value waits for Approval or was sent back, the box says it can be locked once the value is approved instead. | The Metric Owner |
| **Stand-ins** | For each Submitter, the person asked instead while they are **Away**, or when an Escalate step asks the Stand-in. Choose a member or a Contact, or **Nobody**. A Guest cannot be chosen; one chosen before is marked "A Guest cannot fill in for Sara: choose another Stand-in." | The Metric Owner |
| **Fill in for …** | Enters the last period's value for a Submitter who has not sent it, marked as entered by you (see [Filling in a value for someone](10-metrics.md#filling-in-a-value-for-someone)). Greyed out, with the reason, before the Due Date, unless the Submitter is Away. | The Metric Owner and the Workflow's owner |

Choosing a different Stand-in takes effect at once: the person who stood in before can no longer send values for that Submitter. People enter their own Away dates under **Your channels** (see [Your settings](17-your-settings.md)); while someone is Away, their Prompts go to their Stand-in.

A Stand-in's answer to a request sent in someone's place is that person's value, entered by the Stand-in, and counts for the Stand-in only for the periods they were asked about.

The request, its reminders and an Escalation say for whom: "for Sara". A Guest or a Contact reads "for a colleague". On the Schedule and on Home, **Give it** on a number you stand in for opens the form for that person, never your own. Somebody who stands in for several people and has no form link of their own on the Metric gets one button for each, named after the person (for somebody standing in for Sara Meyer: Record for Sara Meyer, or Check in for Sara Meyer on a Rating), on the Metric's page, on Home and on a dashboard. For a Guest the buttons say "a colleague" and "a colleague (2)" instead of names. If a request cannot be sent to somebody, the next run tries that person again; an Escalation to the Metric Owner goes out all the same.

Feeds have no Stand-in. When a Feed's value is missing, the Metric Owner hears of it.

## Approving a value

When a value needs Approval, the Approver gets an Approval task. It appears on their **Schedule** (**Schedule** in the sidebar) and is sent to them like any task, by email or on Slack: "Approve Revenue for October 2026: 84,000 €, up 42.0 % on September 2026. Reply "approve", or "send back:" with what to check." In Ziffr itself the task shows only the question, the value with the period before and who submitted it, and the buttons **Approve**, **Send back** and **Correct the value**, large on a phone (see [Actions](15-actions.md)); the reply words belong to the message.

On the task's page, the Approver sees these buttons:

| Option | What it does |
| --- | --- |
| **Approve** | Confirms the value. If there is a next Approver, they are asked now; otherwise the value is published, and locked if the Workflow says so. |
| **Send back** | Opens a box, **What should they check?**. Write what looks wrong, up to 1,000 characters, and choose **Send back** (or **Cancel**). The value stays, marked as not approved yet, is left out of every number, and the Submitter gets your comment. They can reply with a corrected value. |

The period's [Value Notes](10-metrics.md#value-notes) stand on the task's page, above the buttons, always as they are now; who may write one gets a link to the period's page there. The message that asks you quotes the newest one as the message leaves, cut at 300 characters, as a quotation above the link; a note written afterwards sends nothing. The Outbox keeps the message without the quotation. A note is never read as "approve" or "send back".

The same works without opening Ziffr: reply "approve", or "send back:" followed by what to check, to the message on Slack or by email. Ziffr answers with what your words did: published, passed to the next Approver, overtaken by a newer value or sent back; "done" and "confirm" are answered the same way, and a proposed Correction is answered with its number.

**To correct the value yourself**, propose a Correction in the task's Thread: type the right value in **Propose a correction** and reply. A Correction takes effect once the Metric Owner accepts it, and then goes through the Metric's Workflow again. A value that was waiting for Approval or sent back stays out of every number until the Workflow has passed the corrected one, also after a **Self-check** correction.

A new value for the same period, such as one sent after a send back, starts Approval over: earlier Approval tasks for that period are closed and no longer decide anything.

Nobody approves a value they entered, nor a value entered for them: when the Metric Owner filled in a value, the Workflow's owner may approve it, and the other way round. A value entered for someone is checked as any value is, including the Unusual Value check.

## When the Approver is not there

Only the person who holds an Approval task can decide it. The Approval can move to someone else in two ways. A [Self-check](#checking-your-own-value) never moves.

**The Approver is Away.** A new Approval goes straight on, and one already waiting moves the next time Workflows run. It goes to the first of these who may take it and is not Away:

1. the **Stand-in** named for that Approver in the Approve step,
2. the Metric Owner,
3. the Workflow's owner.

The **Stand-in** is optional and only the Workflow's owner chooses it, in the Approve step or when making the Workflow from a template. Only people who see every Metric on the Workflow can be chosen, so naming a Stand-in shows nobody a number. A saved Stand-in who does not see one of them later (a Metric added to the Workflow, or access taken away) stays saved and is passed over for that Metric only; the Workflow's owner sees a line under them saying so. It names the Metric only if the owner sees it, else it says **one of its Metrics**. It cannot be a Guest, a Feed or one of the step's Approvers. The API and AI assistants neither show nor set it.

Stand-ins do not chain: if an Approval was moved or handed to someone else and they are Away too, it goes to the Metric Owner or the Workflow's owner, never to a further Stand-in, else it stays.

If none of the three may take it, it stays with the Approver, and the timeline under **What happened, period by period** says why. Being Away never turns an Approval into a Self-check, and never makes a value count without approval. When the Approver comes back, a moved Approval stays where it is.

**Someone hands it over.** The step's own Approver, the Workflow's owner, and Owners and Admins have **Hand over approval** on the Approval task, on the [value's page](10-metrics.md#a-periods-page) and under **Metrics on it** (there for the period the Workflow is working on). Choose a person under **Who approves instead?** and press **Hand over**. Someone an Approval was moved to, such as a Stand-in, cannot hand it on, unless they own the Workflow or are an Owner or Admin. Nobody hands an Approval to themselves. Apart from the Approver, you need to see the Metric to find the button. The list does not look at who is Away: an Approval handed to someone who is Away moves on at the next run.

**Who may take it**, however it moves:

- never the person the value is from, nor who entered it,
- never someone who has another step of this value's Approval,
- never a Guest, a Feed, a blocked person or someone who has left,
- only someone who already sees the Metric, except the Approver of that step.

The new Approver gets an ordinary Approval task. The old task is closed: its buttons, replies and links decide nothing any more. The previous Approver is told who has it now and who moved it. The timeline and the **Audit Log** keep from whom, to whom and why, never the value.

## Checking your own value

When a value needs Approval but nobody but you could give it, and the Approve step says **let the submitter check it**, you get a task instead (for a value someone entered for you, you are asked too: you did not type it, so checking it is a real check): "Check your value: 60 cups for 19 November 2026, up 900.0 % on 18 November 2026. Is that right?" On its page, a box **Check your value** has:

| Control | What it does |
| --- | --- |
| **Confirm** | The value counts. It is published, and locked if the Workflow says so. The Thread says "Confirmed by the submitter.", the Workflow box notes it on the period, and the Audit Log lists it under **Self-checks**, never as an Approval. |
| **Correct** | Opens a field for the right value; **Correct** replaces the value with it, keeps the first as the original, like an accepted Correction, and counts the new one as confirmed by you. **Cancel** closes the field. |

The page also shows the period's [Value Notes](10-metrics.md#value-notes), and **Add a note** to say what is behind your value.

You can also reply "confirm", or "Correction: 6", to the task's message by email, Slack or Telegram. The task has no **Mark done**, **Close Action** or **Reopen**: only Confirm and Correct decide it. While the check waits, the period cannot be locked or closed, as with any value waiting for Approval. If someone else can approve by the time you press **Confirm**, such as an Approver added in the meantime, they are asked instead and the value waits for them.

Every Approval and every send back is recorded in the **Audit Log**, without the comment.

## Locks

A **Lock**ed period takes no more values. A period is locked in one of three ways:

- by the Publish step, when **lock the period once published** is ticked,
- by the Metric Owner, with **Lock …** in the Metric's Workflow box,
- by the Workflow's owner, with **Close the period**.

**No period locks before it has ended**, in any of the three ways. A period has ended on the day after its last day, in the Workspace's time zone.

- A value sent early, for a period that is still running, is checked, approved and published as any other, except for a [running total](#a-running-total), which waits for its Due Date. It stays open, so the In-period Aggregation applies to later values as before. This also holds for an Approval or a Self-check given before the end: the value is published and the period is not locked yet.
- With a locking Publish step, the first run of the Workflow after the period has ended locks it: the daily run, the Workflow's own schedule where it has one, or a run you start by hand. What follows a Lock, such as the owner's summary and **Send Snapshot**, happens then.
- A period that somebody unlocked is not locked again by a run. Neither is one published while the Publish step did not lock. A waiting period also stays published, and no later run locks it, when its Metric changes or leaves its Workflow or is archived, or when a run finds that the Publish step no longer locks.
- **Lock …** and **Close the period** take the last period that has ended.

When a value arrives for a locked period, it is not recorded. It becomes a proposed **Correction**: the Metric Owner gets a question ("… is locked. … sent … late: accept it as a correction?") with **Accept** and **Decline**. The same holds for a Correction proposed in any Thread. An accepted Correction replaces the value and keeps the earlier one as a **Superseded Value**. A late value on a Metric that adds up all values is [added to the total instead](10-metrics.md#locks-and-corrections-on-a-metric), and on one that keeps all values it is kept beside them. Either way the period then goes through the Metric's Workflow again: it is checked, may need Approval, and is published anew. It is locked again only if the Publish step locks.

**Unlocking** is for the Metric Owner only, and needs a reason. **Unlock …** asks "Why unlock …? It shows in the history." The reason is shown with the period's status, as "Unlocked by … on …". Locking, unlocking and closing a period are all recorded in the Audit Log.

A dashboard can take its **Snapshot** by itself once every Metric on it is Locked for the period (see [The Dashboard screens](12-dashboards.md)).

### Finished period

A Workflow's period is a **finished period** once every value it asks for is published and locked and every checklist task of it is done. Ziffr looks again after each Lock, each time a checklist task is ticked off or closed, and in each daily run, and then does what the Workflow's **Send Snapshot** step says, once. Looking never undoes or stops the Lock or the tick-off that set it off, and a task reopened afterwards makes the period unfinished again but sends nothing twice. The Workflow page and `period_status` say whether a period is finished (`finished`, with the count of checklist tasks next to the values).
