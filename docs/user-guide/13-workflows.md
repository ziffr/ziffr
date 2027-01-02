<!-- part: Numbers -->
<!-- screens: apps/web/src/app/workflows/**, apps/web/src/components/approval-bar.tsx, apps/web/src/components/self-check-bar.tsx, apps/web/src/components/metric-workflow.tsx -->
<!-- covers: packages/core/src/workflows.ts, packages/core/src/workflow-*.ts, packages/core/src/period-workflows.ts; terms: Workflow, Lock, Submitter -->
# Workflows and approvals

A **Workflow** sets what happens to a value each period: who is asked, when they are reminded, who steps in, who approves it, and when the period locks. Use one when the same routine repeats, such as Northwind's "Monthly finance close" for Revenue, Orders and Cost.

Open **Workspace → Workflows** in the sidebar. Owners, Admins and Members can look at every Workflow and create them. A Guest creates nothing and sees only the Workflows of the Metrics shared with them. Only the person who created a Workflow, its owner, changes it. Others see its steps without settings.

## The Workflows page

The page starts with a table of all Workflows:

| Column | What it shows |
| --- | --- |
| **Workflow** | Its name, owner, number of Metrics and how often they are due. |
| **Values in** | How many of the values asked for the last ended period are in, as "1 of 2" with a bar. |
| **Next** | The next reminder, escalation or Due Date; **Was due** with the date once it has passed; **Approval** while values wait for one; **Done** when everything is published. |
| **State** | **Not started**, **Running**, the number of late values, or **Complete**. |

Only Metrics you may see are counted. **New workflow**, **New from a template** and **From a Starter Kit** are at the top. Choose a row to open the Workflow, and **All workflows** to go back.

A Workflow has four tabs:

| Tab | What is there |
| --- | --- |
| **Steps** | A short summary of the rule in plain sentences, to read only, then the [steps](#the-steps). |
| **Metrics** | Its Metrics, where each one stands this period, who submits it, and **Add Metrics…**. |
| **Runs** | [When it runs](#when-workflows-run), **Run today's steps now**, [Close the period](#close-the-period), the last runs and [what happened in each period](#what-happened-period-by-period). |
| **Settings** | Name, Due Date, the lock summary, the [Asking Schedule](#asking-schedule), Promote, templates, **Duplicate workflow** and **Delete**. |

Changes on **Steps** and **Settings** are one draft: moving between tabs keeps it, and **Save workflow** on either tab saves all of it.

On a phone the table becomes a list, one Workflow under the other. A note says the page is easier on a larger screen (see [Screens made for a larger screen](02-getting-started.md#screens-made-for-a-larger-screen)).

## Create a Workflow

Northwind wants its books closed every month.

1. Choose **New workflow**. It is created at once, named "New workflow".
2. On the **Settings** tab, type a **Name**, such as "Monthly finance close".
3. Set **Due, working days after the period**, for example 3.
4. On the **Steps** tab, adjust the [steps](#the-steps). Open the Approve step, choose **Add approver** and pick who confirms.
5. Choose **Save workflow**. Changes take effect only then.
6. On the **Metrics** tab, [add Revenue, Orders and Cost](#add-metrics-to-a-workflow).

A new Workflow starts with: due on the 3rd working day, remind 2 days before, ask the Stand-in on the Due Date if the value is missing, unusual if it changes more than 30 % or falls outside the target, an Approval with nobody chosen, and publish and lock.

| Setting | What it does |
| --- | --- |
| **Name** | What people see in menus. |
| **Due, working days after the period** | The **Due Date**: the working day after the period ends on which the value must be in, 0 to 30. With 3, October's value is due on the 3rd working day of November. Quarters and years work the same way and follow the Workspace's fiscal year (**Workspace → General**). Working days are Monday to Friday; public holidays are not skipped. A changed Due Date also applies to the period now being worked on. |

### Other ways to create one

| To | Do this |
| --- | --- |
| Start from a team template | Choose **New from a template** on the Workflows page (shown when there are Workflow Templates), pick the **Template**, name the Workflow, pick the Approvers (and if you like a [Stand-in](#when-the-approver-is-not-there) for each) and choose **Create Workflow**. A template keeps how many Approvers there are, never who. |
| Start from a Starter Kit | Owners and Admins: **From a Starter Kit** (see [Starter Kits](23-starter-kits.md)). |
| Copy one of yours | **Duplicate workflow** on the **Settings** tab. It copies the saved steps, Due Date, settings and Asking Schedule as "<name> (copy)", with no Metrics, and sends nothing. People who have left are not in it. A Send Snapshot step has no dashboard if you may no longer take one of it. Webhooks are kept only if an Owner or Admin copies. |
| Share it as a template | **Save as template…**, then **Save Workflow Template**. It keeps the Due Date and steps without the people. Owners, Admins and Members can save one; only you change yours. |

### Delete a Workflow

1. Remove its Metrics. **Delete**, on the **Settings** tab, is offered only while none uses it.
2. Choose **Delete**, then **Delete workflow**. It goes away for everyone.

## Add Metrics to a Workflow

1. On the **Metrics** tab choose **Add Metrics…**.
2. Tick Metrics you own (Derived Metrics are calculated and cannot be picked). One already on another Workflow says which, and adding it moves it.
3. Choose the **Add** button under the list. It shows how many you ticked.

**Remove** takes a Metric you own off again. For a Metric you do not own, its owner chooses the Workflow in [the Metric's box](#a-metrics-workflow-box).

For each Metric you may see, the tab shows the last ended period and Due Date, the state (**Not started**, **Asked, waiting**, **In, not approved yet**, **Waiting for approval**, **Published**, **Published and locked**), a note such as why a value is unusual or who sent it back, and who submits it and their Stand-in.

## The steps

The steps form a timeline from top to bottom. Each step is one row with its title and a line about it; choose the row to open its fields. The owner moves or removes a step with the icon buttons on the row ("Move … earlier", "Move … later", "Remove …"). **Tell** and **Checklist item** steps can also be duplicated. A copied Tell step keeps its Webhooks only if an Owner or Admin copies it. **Add step** offers the other kinds. A Workflow holds up to 12 steps besides 20 checklist items.

**Ask** is always first and cannot be changed: "When the period ends, ask each submitter in the way each one chose. While someone is away, their stand-in is asked." Each Submitter gets a **Prompt** (see [Your settings](28-your-settings.md)). A Stand-in is asked in the absent person's place also when they submit the Metric themselves or stand in for someone else too: each request and its form link say whose number it is, and what they enter there counts as that person's. Who stands in for two or more people on one Metric records by the link or a reply to the request, because Ziffr does not guess for whom a number is meant.

- A period whose Due Date had already passed when the Metric was made or put on the Workflow is not asked for, reminded, escalated or alerted. A [Nordwind Workspace](23-starter-kits.md) and the demo ask anyway.
- A **Feed** is never asked. Nobody is asked on a Workflow's days for a Metric that has a Feed or takes its numbers from a spreadsheet or a system. A number that is already in is not asked for.
- Someone asked for several numbers gets [one message for all](11-adding-values.md#several-numbers-in-one-request).

| Step | Settings | What it does |
| --- | --- | --- |
| **Remind** | days before the due date | Sends the Prompt again while the value is missing (calendar days). Add several if you like. |
| **Escalate** | days after the due date; **ask the stand-in** or **tell the metric owner** | If still missing, asks the Submitter's **Stand-in**, or sends the **Metric Owner** a question. For a Feed, the Metric Owner is told to check it. The question closes when a value arrives. Add several. |
| **Check** | **changes more than … %**, **or outside the target** | Sets what is an **Unusual Value**: a change against the period before (any change from 0 counts), or outside its Target Series value or Target Range. One per Workflow. |
| **Approve** | **Unusual values only** or **Every value**; one to three **Approvers** in order; **When nobody else can approve** | Which values wait for Approval and who confirms them. See [Approval](#what-happens-to-a-value). One per Workflow. |
| **Tell** | a condition; **Add a person…**, **Add a Group…** | See [Tell](#tell). Up to 3 per Workflow, 20 people each. |
| **Checklist item** | **Kind**, **Its words**, who | See [Checklist items](#checklist-items). |
| **Send Snapshot** | **Dashboard**, **Send to**, **When**, **If something is still missing**, **The link opens** | See [Send a Snapshot](#send-a-snapshot). One per Workflow. |
| **Call a Webhook** | A short name, the moment and the **Webhooks** | See [Call a Webhook](#call-a-webhook). Only an Owner or Admin who owns the Workflow adds it. Up to three per Workflow. |
| **Publish** | **lock the period once published** | Always last. With it, the value is published and the period **Lock**ed once it has ended. Without it, the period stays open for later values. |

A Metric that adds up all values is not published by its first value: see [A running total](#a-running-total).

### Tell

Tell messages the people you name when a Metric on the Workflow meets a condition: **a value reaches a share of its target**, **reaches**, **falls below**, **changes more than**, **a value arrives**, or **all values are in**.

- The level conditions tell once per crossing. It must turn false before it tells again.
- Only published or approved values count, never an **Import**.
- Each person is told only about Metrics they can see. The editor warns beforehand, for example "Cora cannot see Sales and will not be told about it".
- The message has the Metric's name, period, value, target, change and a link. It cannot be answered. It counts against 20 Alert messages per person a day. Anyone told can stop it (see [Your Alerts](28-your-settings.md#your-alerts)).
- An Owner or Admin who owns the Workflow can also **Add a Webhook…**. The Webhook gets `alert.fired` only for a Metric shared with Everyone. It must be switched on and have **A Tell step fires** ticked on the [Webhooks](app:/connectors/going-out/webhooks) page. Members cannot name a Webhook. When they save, the Webhooks an Owner or Admin set stay as they are. A Workflow Template leaves Tell steps out.

### Telling that the number is in

| Condition | When it tells |
| --- | --- |
| **A value arrives** | Once per period and Metric, when the value first counts. Several for one person go out as one message, so it waits about a minute. |
| **All values are in** | Once per period, one message, when every value asked for counts. Only entered Metrics with the same period length are waited for, not Derived ones or ones added after the period ended. |

A later Correction tells nothing again, and nothing is told about a period that already counted when you added the step.

### Checklist items

An item is a short text of your own, plain words of 1 to 500 characters with no web addresses, line breaks, markup or brackets.

- **To tick off**: each period the person under **Who does it** gets a [Checklist Task](14-actions.md#checklist-tasks), due that many working days after the period ends. A **Stand-in (optional)** gets it while they are Away. Members and Guests can be chosen, not Contacts. While nobody is chosen, no Task is given.
- **For information**: sent once per period on the working day you pick ("1" is the first after it ends), to the people and Groups you name, from you, with the Workflow's name, period, words and a link. It waits out **Quiet Hours**, cannot be answered and has no value or Metric name, so someone who sees no Metric still gets it. Contacts, Feeds and people who chose **Stop telling me** get nothing. An item whose day falls after the next period has ended is still sent when that day comes.

**Its words are read on this page by** keeps the words to one Group. The owner and those it is sent to always read them; a Guest reads only items sent to them. An item added after its day sends only the last period's. Items wait, with a note on the page, when the Metrics do not all share one period or there are none. A template keeps only the items whose words its saver may read and none kept to a Group. A Workspace Export holds those the exporting Owner may read and counts the rest.

### Send a Snapshot

Ziffr takes the period's [Closing Snapshot](18-findings-and-sharing.md#interim-and-closing-snapshots) of the dashboard you pick, in your name, shows it, and sends each person you name who may open the dashboard a **link**, once per period. No file is sent. [How your numbers are kept](31-how-your-numbers-are-kept.md#how-a-period-is-closed) explains how this fits with locking.

| Setting | Choices |
| --- | --- |
| **When** | **As soon as everything is in**: the period is [finished](#finished-period). Or **On a set day**: a weekday and time after the period ends. |
| **If something is still missing** | **Send anyway on working day** 5 (or another number) **after the period ends**. The Snapshot then lists what is missing. Or **Keep waiting, and tell me**. New steps send anyway; steps from before this setting keep waiting until you change them. |
| **The link opens** | **The Snapshot**, or **Slides**: the same kept numbers, one part per slide. |

- A Workflow with no Metric yet waits, and the page says so. Ziffr sends no message about it until the Workflow has run a step for a Metric. It does tell you when its Metrics' periods differ. The same goes for a checklist.
- Connecting a Feed can add a Starter Kit's weekly number to its Workflow. Ziffr says so, and the Approvers there can see it. An Access Key never adds one.
- It needs a Publish step that locks, a dashboard you own or edit whose Metrics you all see, and a period of a week or longer.
- A Closing Snapshot already shown is used. An untouched automatic one is shown first. One someone wrote in is waited for, and you are told to show it. An interim one is never sent. Why a period was not sent because of a written draft or a lost dashboard is told to the Workflow's owner only.
- The message holds only the Workflow's name, the period, the dashboard's name and the link. Whoever opens it sees only the Metrics they may see.
- Someone who may not open the dashboard is skipped, and only you are told who. The step never shares the dashboard and never makes a View Link.
- It waits out Quiet Hours; recipients can choose **Stop telling me**. A period unlocked and locked again, or a value corrected later, sends nothing more, and a period that ended before you added the step is not sent. Decks are not sent. Programs and assistants cannot change the dashboard or people. The demo sends nothing.

#### See how each period stands

The **Runs** tab lists the periods of the step under **Snapshots sent**:

| State | What it means |
| --- | --- |
| **Waiting** | What is missing, as far as you may see it, and the latest day it goes out. The owner can press **Remind them**, or **Send now**, which asks first: it closes the period for the dashboard with the gaps listed, and cannot be undone. |
| **Sent, complete** | When it went. The owner also sees to how many people. |
| **Sent with gaps** | It went with something missing. **Open Snapshot** shows what. |
| **Not sent** | The reason, such as a Metric on the dashboard you no longer see. The owner is told too. |

### Call a Webhook

A **Call a Webhook** step sends the event `workflow.step` to the Webhooks you pick, so that another program can act in time, for example fetch a number. You choose the moment: a number of working days after the period ends, or before or after the Due Date.

The step sends one message for each Metric, once per period, with the step's short name and whether the value is already in. A Personal Webhook hears it only for the Metrics its person picked. No Access Key and no assistant can add this step. The period's timeline shows that it ran.

### Tell the owner when a period locks

Tick **Tell the owner when a period locks** (off by default) and save. Once every value asked for is locked, the owner gets a short summary of values, Approvals and Questions, and how many checklist tasks are done.

## What happens to a value

1. **Check.** The value is compared with the period before and the target. Imported history is not checked.
2. **Approval.** An unusual value, or every value under **Every value**, goes to the first Approver. Until approved it shows as not approved yet and is left out of every figure, dashboard, total and export, also for a Correction. With an Approve step, a value is also left out until the Workflow has looked at it.
3. **Publish.** A value that needs no Approval, or that all Approvers approved, is published, and locked if the Publish step says so.

Approval rules:

- Approvers are members of the Workspace, not Contacts. With several, all must approve, in order.
- Nobody approves their own value, or one they entered or that was entered for them. If the Submitter is the only Approver, the Metric Owner approves, or the Workflow's owner if the owner submitted it. Either must see the Metric.
- If that is the Submitter too, **When nobody else can approve** decides: **let the submitter check it** (default) or **count it without approval**, noted "Counted without approval: nobody else could approve it". See [Checking your own value](#checking-your-own-value). Two cases differ: a value someone else entered for the Submitter is always theirs to check, and a Feed's value waits until you name an Approver.
- **Unusual values only** needs a Check step, or nothing is unusual. **Every value** holds everything, also without one. The editor warns when no Approver is named (values publish without approval) and when the only Approver also submits.
- With no Approve step, or one naming nobody, values are published as they arrive.
- A value outside the Metric's Allowed range: if one person may decide both, one yes covers it.
- A forecast (a period not begun) starts no Workflow, unless it is outside the Allowed range.
- Taking the Workflow or its Approve step away lets waiting values count.

Values from the API, an assistant or a Feed take the same steps. The exception is an **Import**, a Feed's value for a past period with none yet: it is not checked and is marked as imported. Under **Every value** it counts at once only for periods before the last one that ended.

## Approving a value

At Northwind, Mia approves Revenue for October.

1. Open **Schedule**. The approval is under **Waiting for you**. Email or Slack also bring it, for example "Approve Revenue for October 2026: …". On **Schedule**, **Approve** shows the value and then **Approve this value**; you can also open the task.
2. Read the value, the period before, who submitted it and the [Value Notes](10-metrics.md#value-notes).
3. Choose **Approve**: the next Approver is asked, or the value is published.
4. Or choose **Send back**, write **What should they check?** (up to 1,000 characters) and choose **Send back**. The Submitter sees your comment on their **Schedule**. The value is left out until they send a corrected one, for example with **Record a value** on the Metric's page.
5. To fix it yourself, choose **Correct the value**, type the **Corrected value** and choose **Propose correction**. It takes effect once the Metric Owner accepts it, then goes through the Workflow again.

You can also reply "approve", or "send back:" and what to check, on Slack or by email. A new value for the period starts Approval over. Every Approval and send back is in the **Audit Log**.

## Checking your own value

When nobody but you could approve your value and the step says **let the submitter check it**, you get "Check your value: … Is that right?".

1. Open the task.
2. Choose **Confirm**, or **Correct**, type the right value and choose **Correct**.

The value then counts. A corrected value replaces the old one, which is kept as the original. The Thread says "Confirmed by the submitter.", and the Audit Log lists it under **Self-checks**, never as an Approval. You can reply "confirm" or "Correction: 6" instead. There is no **Mark done** or **Close Action**. While it waits, the period cannot be locked. If someone else can approve by the time you press **Confirm**, they are asked.

## When the Approver is not there

A Self-check never moves. An Approval moves when:

- **The Approver is Away.** A new Approval moves at once, a waiting one at the next run. It goes to the first of these who may take it and is not Away: the **Stand-in** named for them in the Approve step, the Metric Owner, the Workflow's owner. Stand-ins do not chain. If nobody can, it stays, and the timeline says why. It does not move back when they return.
- **Someone hands it over.** The Approver, the Workflow's owner, Owners and Admins choose **Hand over approval** (on the task, the [value's page](10-metrics.md#a-periods-page) or the **Metrics** tab), pick a person under **Who approves instead?** and choose **Hand over**. Nobody can hand an Approval to themselves. One handed to someone who is Away moves on at the next run. When there is nobody to pick, Ziffr says "Nobody else can take this approval now." Someone it was handed or moved to cannot pass it on again, unless they own the Workflow or are an Owner or Admin.

The Stand-in is chosen by the Workflow's owner and must see every Metric on the Workflow. A Guest, a Feed or an Approver of that step cannot be one. A saved one who later cannot see a Metric is passed over for it, with a note to the owner. It is not set through the API or assistants.

Whoever takes it is never the person the value is from or who entered it, never someone with another step of this Approval, never a Guest, Feed, blocked or departed person, and sees the Metric already (except the step's own Approver). The new Approver gets a normal task, the old one stops working, and the previous Approver is told. The timeline and Audit Log record it, never the value.

## A Metric's Workflow box

On a Metric's page open the **Settings** tab (see [The Metrics screens](12-managing-metrics.md#workflow)). Derived Metrics have none.

| Item | What it does | Who may change it |
| --- | --- | --- |
| **Workflow** | Choose one, **Create a Workflow…**, or **None: values publish as they come**. | Metric Owner |
| Status line | The last ended period, Due Date and state. | Follows the Workflow |
| **Open …** | Opens the Workflow. | Everyone |
| **Stand-in** (per person on the Metric's **Settings** tab) | Who is asked while they are **Away**, or on an Escalate step. A member or Contact, or **Nobody**; not a Guest. | Metric Owner |
| **Fill in for …** | Enter a missing value for a Submitter (see [below](#filling-in-from-the-workflows-page)). | Metric Owner, Workflow owner |

A new Stand-in takes effect at once: the earlier one can no longer send values for that person. A Stand-in's answer is the Submitter's value, entered by the Stand-in. Feeds have none. Your Away dates are under **Your channels**.

The request, its reminders and an Escalation say for whom: "for Sara". A Guest or a Contact reads "for a colleague". On the Schedule and on Home, **Give it** on a number you stand in for opens the form for that person, never your own. Somebody who stands in for several people and has no form link of their own on the Metric gets one button for each, named after the person (for somebody standing in for Sara Meyer: Record for Sara Meyer, or Check in for Sara Meyer on a Rating), on the Metric's page, on Home and on a dashboard. For a Guest the buttons say "a colleague" and "a colleague (2)" instead of names. If a request cannot be sent to somebody, the next run tries that person again; an Escalation to the Metric Owner goes out all the same.

Locking by hand is on the Metric's **History** tab, see [Locks](#locks).

## Filling in from the Workflows page

Under a Metric on the **Metrics** tab, the Metric Owner or Workflow owner sees **Fill in for …** while the Submitter's value is missing. It is greyed out before the Due Date unless the Submitter is Away. Type the value and choose **Enter it for …** with their name. It is marked as entered by you, and they can replace it until the period is locked. See [Filling in a value for someone](11-adding-values.md#filling-in-a-value-for-someone). Guests never see it.

## Asking Schedule

By default a Workflow runs with the Workspace's daily run. To give it its own times:

1. On the **Settings** tab, under **Runs**, choose **On its own schedule**.
2. Choose the hour under **at** (by default the workspace's hour) and the days.
3. Choose **Save workflow**.

The days can be **every day**, **every weekday**, **on chosen weekdays**, **every few days** (every 2nd to 90th day from a **Starting day**), or **on a day of the month** (1 to 31, or the last day; a shorter month uses its last day). Holidays are not known.

The page then says, for example, "Runs every day at 08:00 (UTC). Next: 24 Dec 2026." Due Dates never move; a reminder or Escalation that falls between runs goes out on the next run, once. A run asks only for the last ended period, and the page warns when that can miss shorter periods or arrive after the Due Date. A schedule saved after today's hour starts next run day. **Run this workflow now** (its owner, Owners, Admins) runs it once for today, and the clock then leaves today alone; if today already ran, it says so. Templates and Starter Kits do not carry a schedule, and the demo ignores it.

## When Workflows run

Workflows without their own schedule run once a day at the time the **Runs** tab names. Owners and Admins set it under **Workspace → General**, **Workspace time** (see [Workspace settings](25-workspace-settings.md)). The tab also lists the last runs: the day, whether by hand, and how many were asked, reminded and escalated. A Guest sees no runs of the Workspace.

To run now (Owners and Admins):

1. On the **Runs** tab, choose **Run today's steps now**.
2. Ziffr answers "Done: N requests, N reminders and N escalations made." The Outbox shows what has gone out.

Each day runs only once. The button then reads "Today's steps ran". If the tab says nothing has run by the clock yet, whoever runs Ziffr must turn on the hourly schedule.

**In the demo**, nothing runs by the clock. On the **Runs** tab, under **Demo controls**, **Pretend today is** shows the Workflows as of another day.

### Start a Workflow from another program

Owners and Admins can let a [Webhook](../guides/webhooks.md#starting-a-workflow) start a Workflow. Open the Workflow, go to **Settings** and, under **Start by a Webhook call**, tick the Webhooks that may. It is off until you tick one.

The call does what **Run now** does, at most once a day, so nobody gets a message twice. The Workflow needs no Asking Schedule for this.

## Close the period

Close all Metrics of a Workflow at once.

1. On the **Runs** tab, choose **Close the period** (Workflow owner, while Metrics use it).
2. Read the question and choose **Lock the period**.
3. A message says how many Metrics were locked.

Every Metric with a value for the last ended period is locked. Missing values stay open. Values waiting for Approval or sent back are not approved and not locked. A [running total](#a-running-total) not yet final is checked first. Afterwards a late value or correction waits for the Metric Owner, and only they can unlock.

## A running total

A Metric that **adds up all values** collects pieces, so its total becomes final after the Due Date.

1. Until then, values add up and show as **so far**. Nothing is checked, approved, published or locked. The Submitter is not asked again once a value is in. A value that names the ended period, or answers its request, still counts in it. One that names no period counts in the running one. Under an Approve step, the total is left out of every number until it passes.
2. The first run after the Due Date checks, approves where needed, publishes and locks.
3. Once the period has ended, [Close the period](#close-the-period) does this sooner. A total that is so far cannot be locked by hand.

Without a locking Publish step the timing is the same and the period stays open for more. A **Tell** for reaching a value or share, or **a value arrives**, tells at once, unless the Workflow has a Check or Approve step and someone named is not the Metric Owner or an Approver, or a Webhook is named; then it waits for the final total, like **all values are in**, **falls below** and **changes more than**. **Send Snapshot** and the lock summary follow the final total.

## Locks

A **Lock**ed period takes no more values. It is locked by the Publish step, by the Metric Owner on the Metric's **History** tab, or by the Workflow owner with **Close the period**. No period locks before it has ended (the day after its last day, in the Workspace's time zone).

To lock or unlock one Metric by hand:

1. Open the Metric, then the **History** tab.
2. As the Metric Owner, choose **Lock …** with the period, for example "Lock Nov 26".
3. To undo (Metric Owner only), choose **Unlock …**, answer "Why unlock November 2026?" and confirm.

The reason shows in the history. Locking, unlocking and closing are in the Audit Log.

- A value for a period still running is checked and published but not locked. The first run after the period ends locks it.
- A period somebody unlocked is not locked again by a run. Neither is one published while the Publish step did not lock, or whose Metric changed Workflow or was archived.
- A value for a locked period becomes a proposed **Correction**: the Metric Owner chooses **Accept** or **Decline**. An accepted one keeps the earlier value as a **Superseded Value**. A late value on a Metric that adds up, keeps all values or uses Average, Min or Max is [added, kept or counted](11-adding-values.md#locks-and-corrections-on-a-metric), and the period goes through the Workflow again.

A dashboard can take its [Snapshot](18-findings-and-sharing.md#snapshots) by itself once all its values are in ([Automatic Snapshots](18-findings-and-sharing.md#automatic-snapshots) says what that means with and without a Workflow).

### Finished period

A period is **finished** once every value asked for is published and locked and every checklist task is done. Ziffr then does the **Send Snapshot** step, once, unless it went earlier with something missing or waits for its set day. A task reopened later makes it unfinished again but sends nothing twice. The page and the assistant tool `period_status` say whether it is finished.

## What happened, period by period

On the **Runs** tab, each period has a timeline, newest open, the last four folded. It shows how many values are in ("5 of 6 in", values and checklist Tasks together) and whether it is published or locked, then events with day and time: who was asked and reminded, values that came in (and who entered them for someone), Approvals, Self-checks, Escalations, Questions and Tasks, a "with a note" mark, publishing and locking, Checklist items and Tasks, and Snapshots.

Everyone sees only what they may see. A Metric you cannot see appears as a count only. Item words and Threads show only if you may read them. Assistants read the same with `period_status`.

## Related

- [Actions and Changes](14-actions.md)
- [Adding values](11-adding-values.md)
- [How your numbers are kept](31-how-your-numbers-are-kept.md)
