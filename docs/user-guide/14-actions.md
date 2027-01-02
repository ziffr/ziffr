<!-- part: Numbers -->
<!-- screens: apps/web/src/app/actions/**, apps/web/src/app/schedule/page.tsx, apps/web/src/app/schedule/schedule-view.tsx, apps/web/src/app/schedule/groups.ts, apps/web/src/app/schedule/choices.tsx, apps/web/src/app/schedule/rhythm-card.tsx, apps/web/src/app/changes/**, apps/web/src/app/act/** -->
<!-- covers: packages/core/src/metric-actions.ts, packages/core/src/action-state.ts, packages/core/src/actions-overview.ts, packages/core/src/threads.ts, packages/core/src/action-links.ts; terms: Action, Thread, Action link -->
# Actions and Changes

Here you ask the person who knows about a number, give someone a job about it, answer what others ask you, and see what changed. Use it when a number looks odd or something has to be done.

An **Action** is a **Question** or a **Task** about one value of a Metric, from one person to another, the **Assignee**. The replies form its **Thread**, which stays with the value for anyone who looks later.

## Asking a Question or giving a Task

At Northwind, the return rate for October looks high. Anna asks Ben why.

1. On a dashboard, open the **⋯** menu of a Widget that shows the Metric, or right-click the Widget.
2. Choose **Ask a question…** or **Assign a task…**. To ask about one value, right-click its point or bar; for one row of a Breakdown, right-click the row.
3. Fill in the form in the panel on the right (on a phone it rises from the bottom). You can still switch between question and task at the top.
4. Choose **Send question** or **Assign task**.

Ziffr says "Question put to Ben" or "Task put to Ben" and offers **Open thread**. The Widget shows how many open questions and tasks the Metric has.

| Field | What it does |
| --- | --- |
| **About** | The period, with its value. The last 36 periods are listed. From a Breakdown row the form says which row. |
| **Ask** or **Assign to** | Who answers or does it. Ziffr suggests whoever sends in the values, else the Metric Owner. **Me** is one of the choices. Only people who sign in and can see the Metric are listed, not Contacts. |
| The text | What you want to know or want done. Ziffr writes a first draft. |
| **Due** | For a Task only. Leave empty for no Due Date. |
| **Who can read** | **Everyone**, or one Group. See [Who can read an Action](#who-can-read-an-action). |
| **Send via** | How the Assignee hears of it. The first choice follows their own settings, or pick one Connection for this message. |

**From a Metric's page:** click or tap a point in the chart, choose who under **Assign to**, check the drafted question and choose **Assign Action**. This always makes a Question. For a Task, a Due Date or a limited Thread, use a Widget's menu. Open ones are listed on the Metric's page under **Open questions and tasks**, and the chart marks the periods that have an **Action**.

### Asking yourself

Use this as a reminder. Choose **Me** in the form, ask an assistant ("give me a task to check cash by Friday"), or write it to Ziffr in a chat ("give me a task …", "ask me why cash is down"; in German "gib mir eine Aufgabe …" or "frag mich …"). It comes to you the way you chose, and an open Task with a Due Date reminds you. Other messages about what you did yourself are not sent to you. One way carries up to 10 such messages in 10 minutes and 20 a day in all (5 in a trial), counted with [test messages](06-connecting.md). Over a limit, the Action is still saved and the message stays in the Outbox as **Not sent**, with why.

### Who can ask

Anyone who sees a Metric can ask about it or give a Task on it, Guests and Viewers included. The Assignee must be in the same Workspace and see the Metric, otherwise Ziffr asks you to share it with them first. There is a daily limit on Questions and Tasks per person, lower for assistants and Access Keys. An assistant or program can ask as you only if you ticked **Ask questions and tasks** for it. Its messages say they came through your key or assistant and carry no clickable link.

## Answering and closing

Ben opens Anna's question, explains the refunds, and Anna closes it.

1. Open **Home** or **Schedule**. Under **Waiting for you**, choose **Open** on the line. To answer without leaving the list, choose **Reply**, type under "Your reply" and choose **Send reply**.
2. On the Action, write your answer in the text box.
3. Choose **Reply**. The other person hears about it through their Connection.
4. The person who asked sees the line marked "Answered", and chooses **Close Action** (on the Action) or **Close** (in the list) when satisfied.
5. To take it up again, choose **Reopen**.

**Carrying out a Task:** open it and choose **Mark done** (also on the line under **Waiting for you**). Words in the text box become the note. A reply from the Assignee also counts as done, a proposed Correction included.

Only the person who asked, the Assignee and the Metric Owner can reply. Programs and assistants can mark a Task done with `POST /api/v1/actions/{id}/done` or `mark_task_done`, with an optional `note` of up to 2,000 characters.

| Status | Meaning |
| --- | --- |
| **Open** | Waits for the Assignee. |
| **Answered** | The Assignee replied to a Question. |
| **Done** | The Assignee chose **Mark done** on a Task, or replied to it. |
| **Closed** | The person who asked closed it, at any time, also before an answer. Nobody can reply. A ticked-off Checklist Task is also Closed. |

The Thread gets one line, such as "Closed." or "Reopened.", when someone marks done, reopens or closes, with the note if given. This applies from a chat, mail, assistant or program too, and the line names it. Closes that Ziffr makes itself, such as when a Metric is archived, add no line.

The top of the page shows the status, kind, Due Date, Metric, period, Breakdown row and value (a corrected old value struck through), who asked whom, the text, and a small chart (on a phone, tap **Show chart**). If you are on the Action but do not see its Metric, you see the value but no chart or link. Below the chart a line counts the messages Ziffr sent; open it to see to whom, through which Connection, and a link to the [Outbox](25-workspace-settings.md). On a phone the reply field stays at the bottom of the screen.

**Keep an answer with the number:** on an Action about a period, whoever may write a [Value Note](10-metrics.md#value-notes) there can choose **Add as note** on a reply, edit the words and choose **Save note**. Everyone who sees the Metric reads a note, even where the Thread is limited to a Group, and the window warns you. Send-back and Correction words stay in the Thread. Nothing is copied by itself.

## Corrections

A **Correction** is a new value for a period, proposed in a Thread. Ben finds that November's Revenue was entered too high.

1. On the Action, open **Propose a correction**.
2. Type the right value and, in the reply box, a reason. An empty reason becomes "Proposing a correction."
3. Choose **Reply**. The Thread shows the old and the new value, and that it waits for the Metric Owner.
4. The **Metric Owner** chooses **Accept** or **Decline**.

**Accept** puts the new value in place, keeps the old one as a **Superseded Value**, marks the Correction **Corrected** and sends the value through the Metric's Workflow again (a Locked period opens for Approval again). **Decline** leaves the value as it was and marks it declined. The proposer hears what was decided, the Audit Log records it, and each Correction is decided once. To say what is behind a new value, use **Add a note**.

A late value for a locked period on a Metric that adds up, keeps all values or uses Average, Min or Max shows as "Late value:" with "to add", "to keep beside the others" or "to count as one more value". Accepting replaces nothing: it is marked **Added**, **Kept** or **Counted**. See [Locks and corrections on a Metric](11-adding-values.md#locks-and-corrections-on-a-metric).

## Approving a value

A Workflow can ask an Approver to confirm a value before it is published. At Northwind, Anna gets "Approve Revenue for October 2026: 150,000, up 50.0 % on September 2026."

1. Open **Schedule**. Under **Waiting for you**, each Approval has **Approve** and **Send back** on its row. To see more first, open the task.
2. On the task, read the value, the change on the period before and the period's Value Notes. Ben's note "Two large renewals" is shown there.
3. Choose one button:

| Button | What happens |
| --- | --- |
| **Approve** | The value is published and locked. The Thread says "Approved." |
| **Send back** | Answer **What should they check?** The submitter sees "Sent back: ..." under **Waiting for you**. |
| **Correct the value** | Enter the **Corrected value**, optionally **Why the value changes**, and choose **Propose correction**. The Metric Owner accepts it, and the new value is approved again. |

An open Approval has no **Mark done** and no **Close Action**: it ends when the Approver approves it or sends it back. A "Check your value" task has no **Mark done** either. On a phone the buttons are large and stacked, **Approve** first. Only the Approver named on the task sees them. **Hand over approval** moves the task to someone else; see [When the Approver is not there](13-workflows.md#when-the-approver-is-not-there).

You cannot approve your own value, one you entered for someone, or one entered for you. When nobody but you could approve your own value, you get a task "Check your value" with **Confirm** and **Correct**. After **Confirm**, the value is published and locked, and recorded as confirmed by you, not as approved.

### Values outside the allowed range

A Metric's **Lowest accepted** and **Highest accepted** (under [Accepted values](12-managing-metrics.md#the-settings-tab)) hold a value outside them until someone decides. It is left out of the numbers meanwhile. At Northwind, Satisfaction accepts 0 to 100, so Ben's 150 waits.

1. The Metric Owner opens **Schedule**. For the Owner's own values, a Workspace Owner who sees the Metric decides.
2. One waiting value is an Approval like any other. Two or more of one Metric are one row, such as "Satisfaction: 3 values outside the allowed range". **Show the values** lists them.
3. Choose **Approve all** and then **Yes, approve all**, or **Reject all** and say what they should check.

| Case | What happens |
| --- | --- |
| A value changed or was decided meanwhile | It is skipped. |
| Nobody else can decide your value | It stays waiting. Share the Metric with someone who can. |
| You do not see the Metric | You see no range and no values. |
| A person imports a spreadsheet | Values outside the range are held the same way. |

## Checklist Tasks

A Workflow can have checklist items to tick off (see [Workflows](13-workflows.md#the-steps)). Each period the item gives its Assignee a **Checklist Task** with a Due Date in working days after the period. At Northwind, Ben gets "Reconcile the bank account". It has no Metric, so it shows the Workflow and period and has no chart.

1. Open **Home** or **Schedule**.
2. Do the job.
3. Choose **Mark done**. To add a note, open the task first and fill in **A note for the person who asked (optional)**. Or reply "done" from Slack, email or Telegram; words after "done" are the note.

The task closes at once, the Thread says "Marked done." and the person who asked is told. It counts for the period: one value and one ticked task show as "2 of 2 in". The person who asked can choose **Reopen**, and so can the Assignee.

| Case | What happens |
| --- | --- |
| A reply does not start with "done" | It is only a note. |
| The Assignee is **Away** | The task goes to the item's Stand-in. |
| The Due Date comes near or passes | The Workflow's **Remind** steps remind, and its **Escalate** steps hand it to the Stand-in or tell the Workflow owner, once each. |
| Webhooks | They hear nothing of Checklist Tasks. |

## The Schedule

The Schedule shows what is coming for you, what you asked others and what happened, and only what you may see. Open it with **Schedule** in the menu; the number beside it counts what waits for you.

1. The headline, such as "2 things need you now", has **Open them**, which opens what is late or due today.
2. **Waiting for you** lists what to do now, with its buttons. **Coming up** lists the rest.
3. Tap a line to see more, then **Open** (or **Open the question**, **Open the task**). Lines about things you may not open are plain text. Where you may enter a value for someone, the line offers **Fill in the value**.

| Control | What it does |
| --- | --- |
| **Only mine** (on) | Shows what needs you and what you asked. Off adds what happens on Workflows you see. |
| **Show what happened** | Opens the past lines, newest first, back to 90 days. **Hide what happened** closes them. |
| **Filter** | By **Workflow** or **Metric**. Filters are in the address, so you can link to the view. |

Lines are grouped **Late**, **This week**, **Next week** and **Later in** the current and the next month, soonest first; a line without a date is under **Late**. A line that needs you has a dot. Answered questions you asked wait under **Late** for you to close them. The Schedule also shows **Waiting for your confirmation** (Share Proposals), **Feeds waiting for your confirmation** ([Feeds your assistant proposes](27-connections-and-data.md#feeds-your-assistant-proposes)) and **Add to your calendar** ([your calendar](28-your-settings.md#the-schedule-and-your-calendar)). The old `/actions` address opens the Schedule. When nothing is coming it says **Nothing is scheduled for you**, unless you have Metrics [without a Workflow](#metrics-that-are-not-on-a-rhythm-yet). [Home](02-getting-started.md#home) shows the same **Waiting for you** list, with **See all**. A Feed proposal's confirm screen says which Workflow confirming would put a Metric on, and that its Approvers can then see the values.

A value due leaves the list as soon as the value is in. While a colleague is Away on a Due Date, their value is in their Stand-in's Schedule, marked "standing in for …", and not in theirs. A value that was already due before the Away days stays in theirs; once the Stand-in has been asked for it, it is in the Stand-in's Schedule too while the colleague is Away.

### Numbers your Feeds send

For a Metric you see that a [Feed](06-connecting.md#feeds-numbers-from-other-systems) sends to, the Schedule has a line per period: **expected by 3 February**, **arrived 2 February**, or **2 days late · check the feed**. It is about the number, not about when the Feed runs. The running period and the latest ones before it are listed, back to the third whose day has passed; a period that ended before the Feed was added is not. A late line is under **Late**; an arrived one moves to **Show what happened** once its day has passed. Open a line to go to the Metric, and, as an Owner or Admin, **Check the feed**. Calculated Metrics are not listed.

A number is expected 3 days after its period ends. The Metric's owner and Editors change this on the Metric's **Settings**, under **Feeds**: **Expected within … · Change**.

### Metrics that are not on a rhythm yet

A Metric is on a rhythm when it has a [Workflow](13-workflows.md), which says when its value is asked for. When nothing is scheduled and you own Metrics without one, the Schedule lists them instead, and says under each who sends it.

- **Ask me every month** (or **Ask Ben every week**, by the Metric's period) puts the Metric on a Workflow that only asks, with no Approval. Ziffr uses a fitting one that you own if there is one, and otherwise makes one, such as "Just ask, monthly". If nobody sends the Metric yet, you are added to it. Nothing is sent when you press the button: the row says when the first request goes and how, and **Change day and time** opens the Workflow.
- A Metric whose values come from a spreadsheet, a system or a Feed is not asked for. It offers **Upload a new file** or **See where it comes from**.
- **Next would be** under the list says what pressing the first button would mean.

You see the buttons for Metrics you own. Guests and visitors of the demo do not have them.

## Share Proposals: sharing an assistant prepared

When you ask a connected assistant to share numbers, it only prepares the sharing. A proposal says which of your dashboards, or which of your Metrics (up to 10), to whom and how: a View Link to an email address (dashboards only, with end day and message), or a Share to a person or Group as Viewer (they look) or Editor (they may also change; never for a Guest). Nothing is shared or sent until you confirm.

For example, a proposal reads "Share "Finance" with Ben in Ziffr, to look at?".

1. Open **Schedule**. Under **Waiting for your confirmation**, choose **See what they will see, and confirm** (or open the link the assistant gave).
2. Read who it is for, how it is shared, the message, who prepared it and the dashboard as the recipient will see it.
3. Choose **Confirm** or **Decline**. **Decline** is also on the line in the Schedule.

After **Confirm** of a Share, the page says "Shared. They can look at the dashboard in Ziffr now." After **Confirm** of a View Link, Ziffr emails the link and message to the address. If the email cannot be sent, the page gives you the link to send yourself. After **Decline** it says "Declined. Nothing was shared or sent."

A proposal lasts 7 days, and you can have 10 waiting. Nobody else in the Workspace can confirm it, and Ziffr checks again that the dashboard and Metrics are yours and that you may share them. Metrics [deleted](12-managing-metrics.md#deleting-a-metric) since a Snapshot are listed as **Left out of the link**. Owners and Admins see proposed, confirmed and declined in the Audit Log, with the assistant's name.

An assistant cannot confirm either, unless you gave it the permission to act after your yes (not offered yet). Such an assistant reads the whole change back to you and carries it out only when it reports your yes: a Share at once, a View Link 5 minutes later, so you can still stop it. It can only do that for a View Link that keeps the numbers as they are, has no message and works at most 30 days, and only when the dashboard would show no written text that was not read out (such as an introduction, a widget title, a Finding, a note or a View Design) and it is not a Snapshot. Anything else you confirm yourself in Ziffr. If what was read out changes during the 5 minutes, the email does not leave. You can undo what it did; an email already sent cannot be taken back.

## Answering by email or Slack

Each new Action, reply, proposed or decided Correction and closed Action reaches you by email, Slack, Telegram or another Connection, as set under [Your channels](28-your-settings.md#your-channels). To answer, reply to that message:

| To do this | Reply |
| --- | --- |
| Answer a question | Your words. |
| Propose a Correction | A line "Correction: 12" (the number after the colon or on the next line). |
| Approve or send back | "approve", or "send back:" and what to check. |
| Confirm your own value | "confirm", or "Correction:" and the right number. |

A reply by email answers with a short message saying what was recorded. In Telegram, reply to the message itself (swipe left, or press and hold, then Reply). A message that replies to nothing is read as a [value sent unasked](11-adding-values.md#sending-a-value-unasked). On Slack, reply in the message's thread; a direct message outside a thread is read the same way. Ziffr confirms with "Added to the Thread". A "Correction:" line without a number is an ordinary reply. On Slack and Telegram an Approval message also has an **Approve** button for the Approver it went to.

A request for a number is not an Action. It can arrive several ways at once; the first accepted answer counts, other messages update where the app allows, and a later answer follows the Metric's rule for a second value. Other messages then say it was answered; an emailed form link says **Already answered**. See [Answering by reply](11-adding-values.md#answering-by-reply).

### Replying from outside Ziffr

If an email reply comes from another address than the one Ziffr wrote to, it is not recorded. While the Question or Task is still open, the person asked and the person who asked see that on the Action and the Metric's **History** tab. Ziffr emails the address it wrote to and, where the sender is confirmed by their email provider, answers the other address too; see [replies by email](11-adding-values.md).

When the Installation has no email provider that vouches for senders, an email reply is **held**: Ziffr emails you a link, the page shows your reply and what it would do, and **Confirm** records it. For a value without a note there is an optional note field. Where your note offers a change of the value, a second button saves the note and makes the change. The link works once, for 48 hours. A held reply can be up to 5,000 characters. If you did not send the reply, ignore the mail.

### Answering or approving from a link

An email about a Question or an Approval can carry an **Action link** under "Answer without signing in" (or "Decide without signing in"). It opens that one item, so you can answer from a phone.

1. Choose the link in the email.
2. For a Question, type under **Your answer** and choose **Send answer**. To approve, choose **Approve**, then **Yes, approve**.
3. The page says "Your answer was sent." and you can close the tab. You and the Workspace Owners get a message that your link was used.

| Rule | Detail |
| --- | --- |
| Once, for you only | It works while the item still waits for you. Only you get it, never a Stand-in or the person who asked. A new link ends your earlier unused one. Opening it does nothing until you press a button. |
| It stops | If the item is answered or moves on, you leave the Workspace, your Away dates begin, you lose sight of the Metric, or it expires (7 days for a Question, 3 for an Approval). A used or old link says "This link no longer works". |
| No link for | An Unusual Value, a Self-check, an escalation, a Guest, someone Away, or a Workspace that switched links off. |
| Send back | A comment of up to 1,000 characters. |

**If it was not you,** sign in, open the Action and choose **This wasn't me**. Your links end, the Owners are told, and you get no new ones until you choose **Allow links for me again**. An Owner can also allow them again (in Members, open the person and choose **Allow again**) and **Reopen this Question**. A decided Approval is not reopened; correct the value in Ziffr.

## Who can read an Action

The person who asked, the Assignee and the Metric Owner can always read it. Others can only if they see the Metric through a Share, a dashboard or a deck (being Owner or Admin is not enough), and, if a Group was chosen under **Who can read**, only that Group's members. This also covers Approval tasks. A Checklist Task has no Metric: its people always read it; other Owners, Admins and Members do unless the item keeps it to a Group; a Guest only when given it. A Task kept to a Group is not in the Schedule or Outbox of people outside it; the Workflow's timeline shows only that one was given or ticked off.

## Webhooks

If an Owner or Admin connected a Webhook to a task tool, an Action can also be a task there. The Action shows **Also in** that system. Ticking it off there marks it done here, as you, and replies from there say "via" the Webhook's name. Un-ticking reopens it unless the asker or Ziffr closed it. A Personal Webhook works the same, only for Actions sent to it; it can never approve, send back, share or change settings.

## The demo

Where visitors may change the demo, a Question, Task or reply is saved as plain text (at most 1,000 characters, no web addresses) and shows to everyone until the demo starts fresh. To answer as someone else, switch **Viewing as** at the bottom of the sidebar. Outside the demo there is no **Viewing as**.

## The Changes page

See what changed in what people build, and every value that was replaced, newest first. Nothing can be edited.

1. Open [Changes](app:/changes) (**Settings → Records → Changes**).
2. To see one person's changes, choose their name in the row at the top. **Everyone** shows all.
3. Follow a line's link to the thing.

It lists:

- Created, edited or restored Widgets, dashboards, decks, Metric descriptions, team Widget and Dashboard Templates, Themes, Workflows and Snapshot words, and named Versions, with the person and Version number. Edits by one person within ten minutes count as one Version.
- **A value** lines: a value was replaced or removed, with the old one. These show only under **Everyone**. A Guest is not told that someone entered it for another person.

You see a change only if you may see the thing: Metrics you can see, dashboards you own or were given, your own decks, and Widgets on dashboards you can open. Team templates, Themes and Workflows are listed for everyone, except Guests: they see only the Workflows of the Metrics they see, and no templates or Themes. The page shows the latest 150 entries. To see or restore an earlier state, open **Versions** on the thing itself. Who changed who may see or do what is in the Audit Log, which only Owners and Admins read.

## Related

- [Workflows and approvals](13-workflows.md)
- [How your numbers are kept](31-how-your-numbers-are-kept.md)
- [Your settings](28-your-settings.md)
