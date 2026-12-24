<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/actions/**, apps/web/src/app/schedule/page.tsx, apps/web/src/app/schedule/schedule-view.tsx, apps/web/src/app/schedule/groups.ts, apps/web/src/app/schedule/choices.tsx, apps/web/src/app/changes/**, apps/web/src/app/act/** -->
<!-- covers: packages/core/src/metric-actions.ts, packages/core/src/action-state.ts, packages/core/src/actions-overview.ts, packages/core/src/threads.ts, packages/core/src/action-links.ts; terms: Action, Thread, Action link -->
# Actions and Changes

When a number looks odd, ask the person who knows. An **Action** is a question or a job about one value of a Metric, which one person gives to another. It is either a **Question**, done once it is answered, or a **Task**, done once someone has carried it out. The person it is given to is the **Assignee**. The replies about it form its **Thread**, and the answer stays with the value for anyone who looks later.

Everyone in the Workspace works with Actions, Guests included. This chapter also covers the **Changes** page, which shows what changed and when.

## Checklist Tasks

A Workflow can have **checklist items to tick off** (see [Workflows](11-workflows.md)). Each period such an item gives its Assignee a **Checklist Task**: a Task about the Workflow and its period, such as "Reconcile the bank account", with a Due Date counted in working days after the period ends. It has no Metric, so it shows the Workflow's name and the period (such as "Month-end close, March 2026") where a Metric's name would be, and there is no chart or value on its page.

- It is on the Assignee's Home and in their Schedule and calendar like any Task. While the Assignee is **Away**, it goes to the item's Stand-in instead; the Thread says it was given to them as the stand-in, without naming anyone.
- The Workflow's **Remind** steps remind the Assignee that many days before its Due Date, and its **Escalate** steps hand it to the Stand-in (who then reads and answers it, and the first Assignee keeps reading it) or tell the Workflow's owner, as for a missing value. Each happens once for a Task. Ziffr's general reminder of Tasks that are about to fall due leaves Checklist Tasks to these steps, so nobody is reminded twice.
- The Assignee ticks it off with **Mark done**, with a note if they like (what is in the reply box becomes the note), or by replying "done" from Slack, email or Telegram (the words after "done" are the note). Ticking off **closes** the Task at once: the person who asked is told, nobody has to close it, and the Workflow's period counts it as in ("5 of 6 in" counts the values and these Tasks together). A reply that does not start with "done" is only a note. The person who asked, or the Assignee, can reopen it.
- Webhooks hear nothing of Checklist Tasks.

## Where Actions show up

The **Schedule** lists the Questions and Tasks given to you under **Waiting for you**, among the other things waiting for you; **Home** shows the most urgent of these on a wide screen. The old address of the Actions page, `/actions`, opens the Schedule. The number beside **Schedule** in the menu counts what is waiting for you.

## Share Proposals: sharing an assistant prepared

When you ask an assistant connected to Ziffr to share numbers ("share the coffee results for the last 4 weeks with jenny@example.com"), it can only prepare the sharing. Nothing is shared and nothing is sent until you confirm it yourself in Ziffr.

A **Share Proposal** appears on the Schedule under **Waiting for your confirmation**, and in the assistant's answer as a link. It says which of your dashboards, or which of your Metrics (up to 10), to whom and how: a View Link to an email address (with the day it ends, and the message, exactly as it would go out) or a Share to a person or Group in your Workspace, as Viewer (they look) or Editor (they may also change; never for a Guest). A View Link is only for a dashboard. Open it with **See what they will see, and confirm**. The page shows the address and the message as plain text, who prepared it, and below that the dashboard as the recipient would read it. For a link to a Snapshot that shows a [Metric deleted](10-metrics.md#deleting-a-metric) since, the page says above it which are **Left out of the link**: a View Link shows nothing of a deleted Metric.

- **Confirm** makes the View Link or gives the Share, and emails the link and your message to the address. If the email cannot be sent, the page shows the link so you can send it yourself.
- **Decline** shares and sends nothing.
- A proposal can be confirmed for 7 days; after that it runs out and the assistant has to prepare it again. You can have 10 waiting at once.

Nobody else in the Workspace can confirm it, and an assistant cannot either unless you gave it the permission to act after your yes (not offered yet). Such an assistant reads the whole change back to you first and carries it out only when it reports your yes: a Share at once, a View Link 5 minutes later, so you can still stop it. It can only do that for a View Link that keeps the numbers as they are, has no message and works at most 30 days, and only when the dashboard would show no written text that was not read out (such as an introduction, a widget title, a Finding, a note or a View Design) and it is not a Snapshot; anything else you confirm yourself in Ziffr. If what was read out changes during the 5 minutes, the email does not leave. You can undo what it did; an email already sent cannot be taken back. Confirming checks again that the dashboard and Metrics are yours and that you may share them. Owners and Admins see proposed, confirmed and declined in the Audit Log, with the name of the assistant that prepared it.

## Asking a Question or giving a Task

### From a Widget

Every Widget that shows a Metric has the choices **Ask a question…** and **Assign a task…**. You find them in the Widget's **⋯** menu, or by right-clicking the Widget. This works on dashboards and wherever else a Widget shows its menu.

To ask about one value straight away, right-click that point or bar in the chart. To ask about one row of a Breakdown, such as France, right-click that row. The form then starts with that period or row filled in.

The form has these options:

| Option | What it does |
|---|---|
| **Question** / **Task** | Choose what kind of Action this is. You can switch at any time. |
| **About** | The period the Action is about, with its value. The list shows the most recent 36 periods. If you started from a Breakdown row, the form says which row. |
| **Ask** / **Assign to** | The person who should answer or do it. Ziffr suggests whoever sends in the Metric's values, else its Metric Owner. You can choose yourself (**Me**); see [Asking yourself](#asking-yourself). Only people who sign in and can see the Metric can be chosen, not Contacts; to ask someone else, share the Metric with them first. |
| The text | What you want to know or want done. Ziffr writes a first draft, such as "Why is cost so high in March 2026?" when the value is outside its Target Range. Change it as you like. |
| **Due** | For a Task only: the day it should be done. Leave it empty for no Due Date. |
| **Who can read** | **Everyone**, or one Group, such as "Management only". See [Who can read an Action](#who-can-read-an-action). |
| **Send via** | How the Assignee hears about it. The first choice, named after the Assignee (such as "Ben's choice"), follows the Assignee's own Delivery Preference. Or pick one Connection, such as email or Slack, for this one message. |

Choose **Send question** or **Assign task**. Ziffr says who it was sent to and offers **Open thread**.

### From a Metric's page

On a Metric's page, click or tap a point in the chart ("Click a point to ask someone about it"). A small form appears with **Assign to** (**Me** is one of the choices), a drafted question and **Assign Action**. This always makes a Question about that period. For a Task, a Due Date or a limited Thread, use a Widget's menu instead.

The chart on a Metric's page marks the periods that already have Actions, so others can see a value was asked about.

### Asking yourself

You can give a Question or a Task to yourself, for example as a reminder of something to check. Choose **Me** in the form, ask an assistant ("give me a task to check cash by Friday"), or write it to Ziffr in a chat ("give me a task …", "ask me why cash is down", in German "gib mir eine Aufgabe …" or "frag mich …").

It is sent to you the way you chose, like any other, and an open Task with a Due Date reminds you as usual. Replies and other messages about your own doing are not sent to you. Up to 10 such messages go by one way in 10 minutes and 20 a day in all (5 in a trial), counted together with [test messages](04-connecting.md). Over a limit, or if the way you chose cannot carry a message to yourself, the Question or Task is still saved and the message stays in the Outbox marked **Not sent**, with why.

### Who can ask

Anyone who can see a Metric can ask about it or give a Task on it, Guests and Viewers included. The Assignee must be a person in the same Workspace.

## Who can read an Action

The asker, the Assignee and the Metric's Owner can always read an Action and its Thread. Anyone else can read it only if they see its Metric, through a Share or a dashboard or deck shared with them; being an Owner or Admin of the Workspace is not enough. Of those, everyone can read it, unless the asker chose a Group under **Who can read**. Then only the members of that Group who see the Metric can read it, besides those three people. This holds for the Tasks a Workflow makes too, such as Approvals.

A Checklist Task has no Metric to see, so a different rule decides who reads it: the people on it (the Assignee, the Stand-in who holds it, the person who asked and an Assignee it was handed on from) always; the other Owners, Admins and Members of the Workspace unless the item names a Group to keep it to, and then only that Group's people; a Guest only when it is given to them. A Task kept to a Group does not appear in a Member's Schedule, Outbox or timeline if they are outside it. Of a Task you may not read, the Workflow's timeline shows only that one was given or ticked off.

## The Schedule

The Schedule is a calm look-ahead: what is coming for you, what you asked of others and what happened. It shows only what you may see: an Action only if you may read its Thread, and an event only about a Metric you see.

At the top is one headline, such as "2 things need you now", with one button, **Open them**. It counts what is yours to do and is late or due today (values overdue, Approvals, Tasks and Questions for you). The button opens those lines and brings the first to the top. When nothing needs you, the headline says so and there is no button. The Questions you asked that were answered wait under **Late** to be closed by you; they are not counted.

Below, the lines are grouped by time: **Late**, **This week**, **Next week**, **Later in** the current month and the next month, soonest first. Empty groups are left out. Each line is one plain line: the day, what it is, and a quiet note on the right (who you asked, or which Metric or Workflow). A line that needs you has a small dot and stronger text, and says "Needs you" to a screen reader; everything else is grey. A line without a date, such as a value with no Due Date, is under **Late**.

A line opens in place: tap it to see the longer words and **Open**, which goes to where it is done (the form to send a value, the Approval; for something you asked, **Open the question** or **Open the task**). An older address with `?show=asked` opens the lines of what you asked. The page it opens has **Schedule** at the top to lead back to the same place. **Fill in the value** is there when you may enter a value for someone. Lines about something you may not open are plain text.

Three quiet controls sit under the headline. **Only mine** is on by default: it shows what needs you and what you asked of others. Switch it off to add what happens on the Workflows you may see, such as Prompts and publishing. **Show what happened** opens the past lines in place, newest first (values that came in, Approvals, publishing, locking and Snapshots, from the [Period Timelines](11-workflows.md) of your Workflows, and Questions and Tasks on Metrics no Workflow asks for); **Hide what happened** closes them. **Filter** shows the **Workflow** and **Metric** choices; the filters and **Only mine** are in the address, so you can link to the view. Schedule entries reach back 90 days.

Asked by me lines say who you asked. Answered ones wait for you to close them, so they are under **Late**. See [The Schedule and your calendar](17-your-settings.md#the-schedule-and-your-calendar).

What is yours to do now stands first, under **Waiting for you**, with its buttons ([Home](07-getting-started.md#home) describes them); what comes later follows under **Coming up**. The Schedule adds **Waiting for your confirmation**, the Share Proposals prepared for you, and at its bottom the folded **Add to your calendar** with your Calendar Link. The old views (`?view=asked`, `?view=timeline`) and the old Actions page, `/actions`, open the Schedule.

## An Action and its Thread

### What the Action shows

At the top you see the status, whether it is a Question or Task, the Due Date, the Metric (a link to its page), the period, the Breakdown row if there is one, and the value, written in the Workspace's Number Style with the Metric's unit. If the value was corrected, the old value is shown crossed out next to it. Below that is who asked whom and when, the question or task itself, and a small chart around the period with the period marked (on a phone it stays hidden until you tap **Show chart**). If you are on the Action but do not see its Metric, for example as an Approver it was never shared with, you see the Action and its value, but the Metric's name is not a link and there is no chart.

**Sent 1 time** (the count follows how often) lists each time Ziffr sent this Action or a reply to someone: what kind of message, to whom, through which Connection and when. The **Outbox** link there opens the **Outbox** (**Connections → Going out → Messages to people**), which shows all of them (see [Workspace settings](16-workspace-settings.md)).

If a Workspace Owner has connected a Webhook to another system, such as a task list, the Action can also be a task there. A line under the Action then says **Also in** that system, with a link when the system gave one. A task you tick off in that system is marked done here, as you, and the Thread shows a message "Marked done in" the Webhook's name; a reply or answer that comes from there shows "via" the Webhook's name. Un-ticking a task there reopens it here, unless it was closed in Ziffr by the asker or by Ziffr itself. The same goes for a Personal Webhook of your own: what its tool sends back is done as you, and only for Actions that were sent to it and that you can still see; it can never approve, send back, share or change a setting.

Some Tasks come from a Workflow: they ask the Approver to approve an Unusual Value, or every value where the Workflow says so. The Approver sees **Approve** and **Send back** on them. When nobody but you could approve your own value, the Task asks you to check it instead, with **Confirm** and **Correct**. Neither kind has **Mark done**: their own buttons decide the value. See [Workflows](11-workflows.md).

### Replying

The Thread lists every reply, oldest first, with who wrote it and when.

Only the asker, the Assignee and the Metric Owner can reply. Everyone else who may read the Action only reads.

| Option | What it does |
|---|---|
| The text box | Your reply. For the Assignee it starts as "Explain what happened…". |
| **Propose a correction** | A new value for the period, if the value is wrong. Shown when the period has a value, and on an Action about a late value that is added to a total or kept beside other values. See [Corrections](#corrections). |
| **Reply** | Sends your reply. The other person hears about it through their Connection. |
| **Mark done** | For the Assignee of an open Task: says the Task is carried out, with the words in the box as a note when there are any. Its status becomes **Done** (**Closed** for a Checklist Task). Programs and assistants can do the same with `POST /api/v1/actions/{id}/done` and `mark_task_done`, with an optional `note` of at most 2,000 characters. If the Task is no longer open or no longer yours, the reason shows next to the button. Not on a Task that asks for Approval or for checking your own value. |
| **Close Action** | For the asker: ends the Action. The Assignee hears that it was closed. Not offered on an open Approval: that ends when the Approver approves it or sends it back. |

**Add as note.** On an Action about a Metric's period, each reply in the Thread has **Add as note** for whoever may write a [Value Note](10-metrics.md#value-notes) there, except the words of a send-back or of a proposed Correction, which stay in the Thread. It opens the reply's words, which you can edit before **Save note**. Everyone who sees the Metric reads a note, also where the Thread is limited to a Group; the window warns you then. Nothing is copied by itself.

### Approving a value

Who is asked: the Metric Owner, or, for the Metric Owner's own values, a Workspace Owner who sees the Metric. The Metric Owner sets the range with **Lowest accepted** and **Highest accepted** under [Edit details](10-metrics.md#description); a person's spreadsheet import is held like any other value, and the demo stays inside its ranges.

When two or more values of one Metric wait because they are outside its [allowed range](10-metrics.md), Waiting for you shows them as one row, "Satisfaction: 3 values outside the allowed range", with the range and **Show the values** (period, who sent it, value). **Approve all** asks once more and approves every value listed; **Reject all** asks what they should check and sends them all back with your words. Each value is checked again: one that was changed or already decided since you looked is skipped, and the answer says how many. You cannot approve a value you sent, and people who may not see the Metric see no range and no values.

On an Approval waiting for you, the Action shows the value, its period, the period before it with the change, who submitted it and the period's [Value Notes](10-metrics.md#value-notes), with three buttons, placed above the chart. On a phone the buttons are large, stacked so **Approve** comes first, and the chart stays hidden until you tap **Show chart**. **Approve** accepts the value. **Send back** asks what the submitter should check and returns it with your reason. **Correct the value** takes a number and an optional reason and proposes it as a [Correction](#corrections); the Metric's Owner accepts it, and the new value is approved again. You cannot approve your own value, nor a value you entered for someone, nor one entered for you (see [Filling in a value for someone](10-metrics.md#filling-in-a-value-for-someone)), and only the Approver named on the Action sees the buttons. The words "reply approve" belong to chat messages and do not show here. **Hand over approval** gives it to someone else, where you may (see [When the Approver is not there](11-workflows.md#when-the-approver-is-not-there)).

### From open to closed

Each time somebody marks a Task done, reopens or closes an Action, the Thread gets one line under their name: **Marked done**, **Reopened** or **Closed**, with the note if one was given (**Marked done: …**). The same happens from a chat, mail, an assistant or a program, which the line names. The line is not a reply: it answers nothing and sends no extra message. Closes that Ziffr makes itself, such as when a Metric is archived, add no line.

An Action moves like this:

1. **Open**: just asked.
2. **Answered**: the Assignee replied. For a Task, **Done**: the Assignee chose **Mark done**.
3. **Closed**: the asker closed it. The asker can close it at any time, also before an answer arrives.

On a phone the reply field stays at the bottom of the screen above the tab bar, so you can answer without scrolling back.

When an Action is closed, the page says "Closed." and nobody can reply. The asker sees **Reopen**, which makes it open again.

## Corrections

A **Correction** is a new value for the period, proposed in the Thread. Choose **Propose a correction** under the reply field, which opens its field, and type it there (on a phone, the keyboard shows numbers), with a reply saying why, and choose **Reply**. You can leave the reply empty; Ziffr then writes "Proposing a correction."

The Thread shows the Correction as the old value crossed out, an arrow and the new value. The Metric Owner hears about it. Until they decide, others see "Waiting for the metric owner … to accept."

A late value for a locked period on a Metric that adds up or keeps all values is shown differently, as "Late value:" with the number and "to add" or "to keep beside the others". Accepting it replaces nothing: it is marked **Added** or **Kept**, and under it the Metric Owner reads what accepting does. See [Locks and corrections on a Metric](10-metrics.md#locks-and-corrections-on-a-metric).

The Metric Owner sees two buttons:

- **Accept** (for a figure proposed in the Thread; for the exceptions see [Locks and corrections on a Metric](10-metrics.md#locks-and-corrections-on-a-metric)): the new value takes the old one's place, and the Correction is marked **Corrected**. Ziffr keeps the first value, shown crossed out. The value then goes through the Metric's Workflow again. If the period was Locked, it opens for Approval again.
- **Decline**: the value stays as it was, and the Correction is marked declined.

Once a Correction is accepted, the Action shows the Metric Owner the period's [Value Notes](10-metrics.md#value-notes), with **Add a note** to say what is behind the new value.

Whoever proposed the Correction hears what the owner decided. Each decision is noted in the Audit Log. A Correction is decided once only.

## Answering by email or Slack

Each new Action, reply, proposed Correction and closed Task reaches the person as a **Delivery**: by email, on Slack, by Telegram or through another Connection, as they chose under **Your channels** (see [Your settings](17-your-settings.md)).

People answer by replying to that email, Slack or Telegram message. In Telegram, they reply to the message itself (swipe it to the left, or press and hold it and choose Reply); a message that replies to nothing answers no question; it is read as a [value sent unasked](10-metrics.md#sending-a-value-unasked) or gets a hint. On Slack, they reply in the message's thread; a direct message outside a thread is read the same way. Their answer goes into the Thread, as if they had written it in Ziffr, and they get a short confirmation: **Added to the Thread: “…”**. A line starting with "Correction:" and a number proposes a Correction. The number stands after the colon or alone on the line under it; without a number the words are an ordinary reply and no value changes. On a Task that asks for Approval, the Approver can reply "approve", or "send back:" followed by what to check. On a Task that asks you to check your own value, reply "confirm", or "Correction:" and the right number. On Slack and Telegram, the message also has an **Approve** button, which only the Approver it went to can use.

#### Replying from outside Ziffr

If an email reply comes from another address than the one Ziffr wrote to, it is not recorded. The question or task then says so on the Metric's **History** tab and on its own page, to the person asked (with their own address) and to the person who asked (without any address). Ziffr also emails the address it wrote to, once a day at most for each message, subject "Your reply was not recorded", with a link to answer in Ziffr. It never writes to the address the reply came from.

Replies to a request for a number are described under [Answering by reply](10-metrics.md#answering-by-reply). When the Installation has no email provider that vouches for senders, a reply by email is **held** first: Ziffr emails you a link, a page shows your reply (up to 5,000 characters) and what it would do, and pressing **Confirm** records it. For each value that comes without a note the page has an optional note field above **Confirm**, with the question [Anything behind it?](10-metrics.md#asking-for-a-note) where the Metric asks. When your reply is a note that offers a change of the value, a second button saves the note and makes the change. The link works once and for 48 hours. If you did not send the reply, ignore the email and nothing happens.

#### Answering or approving from a link

An email about a Question or an Approval can carry an **Action link** (a button, **Open without signing in**; other channels carry none), which opens one page with that one item and no sign-in, so you can answer or approve from a phone at once. It works once, for you only, and only while the item is still waiting for you: it stops when the Question is answered elsewhere, the Approval is decided or moves on, you leave the Workspace, your [Away dates](17-your-settings.md#away) begin (dates still ahead stop nothing yet), you lose sight of the Metric or it expires (7 days for a Question, 3 for an Approval). A value flagged as an Unusual Value is never approved this way, and a Self-check, an escalation, a Guest, someone who is away or a Workspace that switches links off gets the sign-in link only. Only you get the link, never a Stand-in or the asker; a new link ends your earlier unused one for the same item. To approve you press **Approve** and then **Yes, approve**; to send back you type what should be checked. Ziffr tells you, and the Owners, when your link was used. A link opened by mistake or by somebody else does nothing until a button is pressed. The link ends when you are set as away or when a Stand-in takes over for you. If it was not you, sign in and open the Action: **This wasn't me** ends your links, stops new ones being sent to you until you press **Allow links for me again**, and tells the Owners, and an Owner can allow links again for you (Members, in your person panel, **Allow again**) and can press **Reopen this Question** on a Question that was answered that way. An Approval that was decided is not reopened; look at it in Ziffr and correct it there. A comment sent back through the link may be up to 1,000 characters.

A Prompt asking you for a number is not an Action, but it can come by several ways at once (see [Your settings](17-your-settings.md#where-you-get-what)). Answer on whichever is handiest: the first value Ziffr accepts counts. The other messages are then updated where the app allows it, on Slack and Telegram to "Answered on Telegram: 3" and so on, while an email cannot be changed, so its form link says **Already answered**. If you answer a second time on another way, Ziffr does not drop it: it follows the Metric's In-period Aggregation, as a second value always does (it may replace the first, be added to it, or be refused), and the reply tells you which and that the request was already answered.

In the demo, where visitors may change it, a Question, Task or reply you write is saved as plain text (at most 1,000 characters, no web addresses) and shows to everyone until the demo starts fresh; the Questions and Threads of the examples on the landing page stay as they are. To answer as someone else, switch **Viewing as** at the bottom of the sidebar to that person; the Action page reminds you with "switch “Viewing as” (at the bottom of the sidebar)". Outside the demo there is no Viewing as: the page only says whom the Action waits for.

## The Changes page

Open **Settings → Records → Changes**. The page lists every change to what people build, and every number that was replaced, newest first. Nothing on it can be edited. Everyone in the Workspace can open it, and each person sees only what they may see. A Guest sees changes to what is shared with them and to the Workflows of those Metrics, not to templates or Themes.

### What it lists

- **Changes to things people build**: someone created, edited or restored a Widget, dashboard, deck, Metric description, team Widget Template or Dashboard Template, Theme, Workflow or the words of a Snapshot, or gave a Version a name. Each line names the person and the thing, shows the Version number (such as "v3") and links to the thing where it has a page. Edits by one person within ten minutes count as one Version.
- **Replaced values**: "A value" lines say that a value of a Metric for a period was replaced or removed, with the old value. The old value is kept as a **Superseded Value**. A value that someone entered for a submitter says so ("… 42, entered by Ben for Sara, was replaced"); a Guest is not told that someone entered it.

You see a change only if you may see the thing it is about: Metrics you can see, dashboards you own or that were shared with you, your own decks, and Widgets on dashboards you can open. Changes to team Widget Templates and Dashboard Templates, Themes and Workflows are listed for everyone.

The page shows the latest 150 entries.

### Filtering by person

The row of names at the top filters the list. It names the people behind the changes you see, not everyone in the Workspace. **Everyone** shows all entries; a first name shows only that person's changes. Replaced values are not tied to a person, so they show only under **Everyone**.

### Changes, Versions and the Audit Log

Changes shows what changed. To see or restore an earlier state, open **Versions** on the thing itself. Who changed who may see or do what (roles, Shares, Locks, Approvals and the like) is kept in the Audit Log, which only Owners and Admins read (see [Workspace settings](16-workspace-settings.md)).
