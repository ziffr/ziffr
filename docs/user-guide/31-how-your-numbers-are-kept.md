<!-- part: Run your Workspace -->
<!-- covers: packages/core/src/submissions.ts, packages/core/src/undo-value.ts, packages/core/src/audit-log.ts, packages/core/src/retention-rules.ts, packages/core/src/period-finished.ts, packages/core/src/lock-summary.ts; terms: Audit Log, Retention, Lock, Period -->
# How your numbers are kept

Here you change a number that is already in, undo one, lock a period and close the books. Read it when a number was wrong or changed, or before you report a month or quarter.

## Change a number that is already in

### Send it again

This works while the period is open and the Metric's rule lets a new value replace the old one.

1. Open the Metric and choose **Record a value**, or answer the request you were sent.
2. Under **Period**, choose the period. Type the number and choose **Record the value**.
3. A line says what was recorded, for example "Replaced $44,000 with $44,500 for Revenue, November 2026."

On the [period's page](10-metrics.md#a-periods-page) the earlier number is struck through, and **History** lists both.

### Propose a Correction

Use this when the period is locked, or when you want the Metric Owner to agree first.

1. On the Metric's chart, click the point for the period. Type your question and choose **Assign Action**. Or open a Question or Task that is already there (see [Actions](14-actions.md#asking-a-question-or-giving-a-task)).
2. Open it. Choose **Propose a correction**, type the right number and choose **Reply**.
3. The **Metric Owner** chooses **Accept** or **Decline** there. Until then the old number stays.

For example, at Northwind the Revenue for November is locked. Mia finds a late credit note and proposes a Correction. When the Metric Owner accepts, the new Revenue shows, and the old one stays in **History**.

## Undo a value you sent

1. Open the Metric's page. A line says what you sent and for which period.
2. Choose **Undo**, then **Undo the value**. If you sent several values, the button is **Undo all** with their number.
3. What was there before comes back. The undone value stays in **History**, marked **Undone**.

This works for 24 hours. The full rules are in [Undoing a value](11-adding-values.md#undoing-a-value).

## Lock and unlock a period

A **Lock**ed period takes no more values. Only the Metric Owner can lock or unlock it by hand.

1. Open the Metric, then the **History** tab.
2. Choose **Lock …** with the period's short name, for example "Lock Nov 26".
3. The row now says "November 2026 is locked: nobody can change it."

To unlock, choose **Unlock …**, give a reason when asked and confirm. The reason shows in the history. You can lock the last period that has ended. While its value is not approved yet, the row says it can be locked once the value is approved.

A value that arrives for a locked period is not recorded. It becomes a proposed Correction: the sender reads, for example, "Revenue, November 2026 is locked. $45,000 went to you as a proposed correction." The Metric Owner opens it from the Metric's **History** tab or the period's page and chooses **Accept** or **Decline**.

## Locking the books

Do this when a month or quarter is finished.

1. Lock the periods. A Metric Owner locks one Metric. The owner of a **Workflow** can lock the last period of all its Metrics with [Close the period](13-workflows.md#close-the-period). A Publish step can lock each value as it is published.
2. Take the **Snapshot** of your dashboard. Write what happened, then show it. It is your report.

A dashboard can also take [Snapshots by itself](18-findings-and-sharing.md#automatic-snapshots), as soon as all its values are in or after the days of waiting you set, whichever comes first. No Workflow is needed: without one the Snapshot is taken when all values are in, at the latest after the days of waiting. So an automatic Snapshot can hold periods with values missing. It stays a draft. A Workflow can also [take, show and send one](18-findings-and-sharing.md#sent-by-a-workflow) once its period is finished.

## One week, step by step

Ana sends the weekly Metric "Orders". Its **How a period's value is made** is **Last**: the newer value replaces the older. Ben is its Metric Owner and owns the dashboard "Weekly numbers". The Metric's Workflow publishes values without locking them. No value here is unusual.

| When | What happens | What you see |
| --- | --- | --- |
| Monday | Ana records 40 for last week. | The Metric and the dashboard show 40. The Workflow box says "published". |
| Tuesday | Ana sends 42 for the same week. | Both show 42. **History** keeps 40, struck through. |
| Wednesday | Ben asks Ana about the number. She proposes 43 as a Correction. Ben accepts it. | 42 stays until he accepts. Then the number is 43, with 42 struck through on the period's page. The Workflow checks 43 and publishes it. |
| Thursday | Ben opens the Metric's **History** tab and chooses **Lock …** with the week. | The row says the week is locked. The Workflow box on the **Settings** tab says "published and locked". |
| Friday | In the dashboard's three-dot menu, Ben chooses **Snapshots**, then **Take a Snapshot…**. He sets **Period** to **Week** and chooses **Take Snapshot**. | The Snapshot shows 43. It is a draft until Ben or an Editor shows it. |
| Saturday | Ana sends 45 for last week. | Nothing changes: 43 stays. Ana is told that 45 went to Ben as a proposed Correction. He gets **Accept** and **Decline**. |
| Saturday | Ben accepts. | The Metric and the dashboard show 45, published and no longer locked. The Snapshot still shows 43 and notes "43 (now 45)". |
| After that | Ben locks the week again. | 45 is locked. |

On the period's page the struck-through number beside 45 is still 42, the one before the first Correction. **History** lists every step.

Keep in mind:

- A Correction is the new number, never an amount to add, also where the rule adds up or keeps both. A late "3 more" that you accept makes the number 3.
- An accepted Correction removes the Lock, unless the Workflow's Publish step locks the period again.
- On a Metric with no Workflow, a period that was locked and then corrected counts as not approved yet, and you cannot lock it again.
- Had Ben declined, 43 would have stayed, locked.

## The four things

| Thing | What it does | What it replaces | Who |
| --- | --- | --- | --- |
| **Value** | A Metric's number for one period. | A second value follows the Metric's **How a period's value is made** (its **In-period Aggregation**): it replaces the first, adds up with it, counts with it towards an average, lowest or highest, is kept beside it, or is refused. A number that is replaced, added to or corrected stays as a **Superseded Value**. Where every value is kept, each stays in the record, but charts and comparisons use only the newest. | Submitters send values, as does whoever stands in or fills in for them. |
| **Lock** | Stops one Metric's period from taking values. | Nothing. A late value waits as a proposed Correction. | The Metric Owner locks and unlocks. A Workflow can lock too. |
| **Snapshot** | Keeps what a dashboard showed for a week, month, quarter, half-year or year that is over. | Nothing, except that a new interim one replaces the interim one before it. One Closing Snapshot per dashboard and period. A later correction does not change it; it lists the difference. | The dashboard's owner or an Editor, who must see all its Metrics. Never a Guest. |
| **Version** | The history of how something was set up, such as a Metric's description or a dashboard and its widgets. | Nothing: restoring one adds a new Version. It never changes a stored value. | Whoever may change the thing. For a Metric, only the Metric Owner. |

Two exceptions to the In-period Aggregation:

- Your own value replaces one that someone else [filled in](11-adding-values.md#filling-in-a-value-for-someone) for you, under any rule.
- A form link answering an earlier period only fills a period that is still empty.

## How a period is closed

A **Lock** and a **Snapshot** do different jobs. A Lock stops one Metric's period from taking values. A Snapshot keeps the picture a whole dashboard gave, so a report people have read never changes under them.

After a period ends, values are often still on their way. A Snapshot you take now is an **interim** one: good for a first look in a meeting, and replaced when you take it again. Once all values are in (a Metric with a Workflow locked, one without with its values), or its closing day has passed, the period is closed and gets its one **Closing Snapshot**. If something had not come in by then, the Snapshot lists it under **What was missing**.

| Part | What it does | When |
| --- | --- | --- |
| **Lock** | Stops a Metric's period from taking values. | A Workflow's Publish step, or the Metric Owner by hand. |
| **Interim Snapshot** | Keeps how things stand today. Never sent by a Workflow. | By hand, before the period is closed. |
| **Closing day** | Closes the period for the dashboard even if something is missing. | 5 days after the period ends, unless the dashboard's owner sets another number. |
| **Closing Snapshot** | Keeps the period for good. One per period. | Once all values are in or the closing day has passed. |
| **Automatic Snapshots** | Ziffr takes the Closing Snapshot for you. | When the owner turned on **Take one by itself…**. |
| **Taking by hand** | For a first look before the period is closed, for a period from before automatic Snapshots were on, or to finish early with **Close period now…**. | Any time after the period ends. |
| **Send Snapshot step** | Takes the Closing Snapshot, shows it and sends people a link. | When everything is in, on a set day, or on a set working day with gaps. |
| **What was missing** | Lists missing values, open tasks and open Questions as they were on that day. | Fixed when the Snapshot is taken. Later values are noted below it. |

**Example.** October ends. On 2 November you take an interim Snapshot for the management meeting; Costs is not in yet. On working day 5 Costs is still missing, so the Workflow closes October, sends the link and the Snapshot says "Costs" was missing. On 10 November the value arrives. The dashboard shows it; the Closing Snapshot adds "Arrived since" and keeps its numbers.

See [Snapshots](18-findings-and-sharing.md#snapshots) for the buttons and [Send a Snapshot](13-workflows.md#send-a-snapshot) for the step.

## What counts, and what is kept

- A value that needs an Approval does not count until it is approved. Charts, figures, totals, exports and Snapshots leave it out, and it stays in the History. A value that an Approver sends back does not count either.
- Every value that arrives is first kept as it came, as a **Raw Record** of its period. The period's number is made from them by the In-period Aggregation.
- Ziffr folds the Raw Records into the number when the period is locked. If nobody locked it, this happens 35 days after it ended (a Workspace or a Metric may set another number). The number and the changes people made stay.
- A Workspace can hold 100,000 Raw Records, more on a plan with many Metrics. An Installation Admin can raise the number. When it is full, new values are refused and the Owners are told once. Nothing is deleted.

## What you can undo

| Action | Can it be undone? | Who |
| --- | --- | --- |
| Delete one value | There is no such action. Send it again if the rule allows, or correct it. | |
| [Undo a value](11-adding-values.md#undoing-a-value) you sent | Yes, your latest value for a period, for 24 hours. Not once the period is locked, someone else approved it or a Correction was made, nor for a value with a Breakdown, nor once the older values it replaced were condensed at the Lock. | Whoever sent it |
| Replace or correct a value | After that, no button brings the earlier number back. Send it again where the rule overwrites, or propose it as a Correction. | The Metric Owner accepts Corrections, except for a value they filled in. In a [Self-check](13-workflows.md#checking-your-own-value) your own correction applies at once. |
| Lock a period | Yes, **Unlock** with a reason. It is offered only for the last period that has ended. | The Metric Owner |
| Show a Snapshot | No. It cannot become a draft again. | The dashboard's owner and Editors |
| Delete a Snapshot | No: its numbers, words and Versions are gone. You can take the period again by hand, from the dashboard and values as they are then. It is not taken by itself again. | Only the dashboard's owner |
| Restore a Version | Yes, restore the one before. | Whoever may change the thing |
| [Archive a Metric](12-managing-metrics.md#archiving-a-metric) | Yes, bring it back. Values and history stay. Questions and Tasks that archiving closed stay closed. | The Metric Owner, Owners and Admins |
| [Delete a Metric](12-managing-metrics.md#deleting-a-metric) | No: values and history are gone. In the app you download its record first. Earlier Snapshots keep its numbers for those who could see it. | Only the Metric Owner |
| [Retention](12-managing-metrics.md#retention) deletes older values, or condenses them into one **Condensed Value** per longer period | Only before it starts: a change that removes more waits 7 days, and you can cancel it. Afterwards, no. A Lock does not protect a period. Snapshots keep their numbers. | The Metric Owner, Owners and Admins |

## Daily limit on values

Ziffr counts every value against a daily limit, however it arrives: web form, form link, reply to a question, API key or assistant. There is a limit for the sender, for the form link and for the whole Workspace. Normal use never gets near them. Past one, nothing of that send is recorded. The message says how long to wait or to ask an Owner to raise the limit, and never what anyone else has sent. An Installation's operator can change the numbers (see [Installation settings](29-installation-settings.md)).

## A partner's code

If you signed up through a partner's link on hosted Ziffr, your Organisation keeps the partner's code and the day it was noted. Ziffr Cloud, which handles Plans, reads the code to credit the partner. The partner sees the day you signed up and whether you have a paid plan, not your name or your numbers. The code goes when the Organisation goes.

## Related

- [Workflows and approvals](13-workflows.md)
- [Actions and Changes](14-actions.md)
- [Getting values in](11-adding-values.md)
