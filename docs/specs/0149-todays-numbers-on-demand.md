# 0149: Today's numbers on demand

**Status:** in progress

A CEO opens a dashboard and wants to know where things stand **today**, although most of its Metrics are asked for weekly or monthly. One button asks for the current state of the running period, without disturbing the normal cycle.

Builds on [0148](0148-webhooks-along-a-metrics-journey.md) (Webhooks along a Metric's journey) and on the dashboard status panel.

## The rule everything serves

**An early number never stands in for the final one.** It is marked **provisional, as of** a day, and the period is still asked for, checked and closed as if nothing had been sent.

Today this would not hold: a period that holds any value counts as in, so nobody is asked again.

## Words

- **Update Request:** one person's request for the running period's numbers of a dashboard or one Metric.
- **Provisional value:** a value for a period that has not ended, given in answer to an Update Request, with the day it stands for. Add both to `GLOSSARY.md` with the build.

"So far" (a Sum Metric's running total) stays what it is and is reused where it applies.

## Where it is

- **Get today's numbers** on a dashboard, in its status panel.
- **Get today's number** in a Metric's Quick Look.
- For a program: one API operation and an MCP tool that only proposes; a person confirms on screen.

## Preview before anything is sent

Each Metric falls in one group, shown with counts and names:

| Group | What happens |
| --- | --- |
| Fresh | A value for the running period from today, or from the last N days (default 1). Nothing is asked |
| Person | Its Submitters are asked |
| Feed | `value.update_requested` goes to the Webhooks that chose it |
| Derived | Worked out from its inputs; its inputs join the request, if the requester may see them |
| Cannot | No Submitter, Archived, no running period, or a Feed with no Webhook listening. The reason is shown |

The person can untick Metrics, add a short note, and send.

## Asking people

- One message per person with all their Metrics (the Combined Prompt that exists), by their usual ways: "Where does October stand today?" It names who asks.
- Ask me now's single-Metric path and the Outbox's ask for missing values are reused, not copied.
- Quiet Hours, Away and Stand-ins, unsubscribing and Sending Limits apply as to any Prompt.
- No reminder and no Escalation. An unanswered request expires at the end of the next working day.
- While the period is still running, a reply to the request's Prompt stays provisional even after the request expired or was cancelled: the number cannot be the final one yet. It is an ordinary value once the period is over or has a value. Cancelling takes the ask out of people's Tasks. A Feed that was already started stays covered until the request expires, also when it is cancelled.
- Ratings get a Check-in. Checklist Items are not asked.

## Feeds

Ziffr never reads the source itself. `value.update_requested` (Metric, period, as-of day, Feed) lets the automation run and send. A value the Feed sends for that running period while the request is open is provisional. Every template gets the trigger (below); one that cannot read a running period sends what it has, and the request says so.

## Running a Feed from Ziffr

**Run now** on a Feed, on its Metrics' Quick Look and as the Feed's part of an Update Request starts its automation once, with `value.update_requested`. The automation keeps its own schedule.

Today every Feed template has a webhook trigger, but it is off (except Attio's), it waits for the source system, and it expects a login header that a Ziffr Webhook does not send. So:

- **Every Feed template** (all files in `docs/automations/` that send values, also those of Starter Kits, and the Make and Zapier notes) gains its own trigger **Ziffr asks**, beside "Something changed". It checks Ziffr's signature and timestamp, refuses anything else, ignores a repeated delivery and then runs the normal read. It is switched on in the download.
- **The address** is kept per Feed: filled in by Ziffr itself for bundled Automations, pasted once otherwise, checked with a test call. The Stack Helper, with the Feed's own key, only **suggests** it (decided, owner, 2026-12-31): the suggestion is stored sealed, shown on the Feed with the full address (elsewhere only as "address waiting"), and never called or tested until a signed-in Owner or Admin accepts it. It can be dismissed, is in the Audit Log, and never replaces an accepted address without that acceptance. Keys, assistants and the demo cannot accept. The download carries the secret the trigger checks. An Owner or Admin can replace that secret on the Feed, and revoking a Feed Key does the same: the secret and the trigger's path are cleared, and the automation is downloaded again. A key that only takes another's place (set-up run again) leaves them.
- **Owners and Admins** press Run now; a dashboard's owner and Editors reach it through an Update Request. At most once every 10 minutes per Feed.
- **The result** is shown: asked, values arrived, or nothing arrived after a few minutes, with what to check.
- A test fails when a Feed template is added without the trigger.

### Every flow we provide can be started by a call

**Decided (owner, 2026-12-31):** any flow Ziffr provides can be started by calling its webhook, from Ziffr or from another system. This covers Feed templates and all the others.

- The start trigger accepts **either** Ziffr's signature **or** a start key of the flow's own (`Authorization: Bearer …`), so another system needs no signing. A call with neither does nothing. The download carries a new random address and key, shows both in its "Start here" note, and has the trigger switched on.
- The `*-to-ziffr` flows (Asana, Google Tasks, Microsoft To Do, Planner, Todoist) have no webhook today and gain the same trigger.
- The `*-from-ziffr` flows already start by webhook, with the message they act on. They gain the start key, so another system can send that same message; the message shape is documented.
- Flows of Starter Kits and of the Marketplace, and bundled Automations, follow the same rule.
- A check over all shipped flow files fails when one lacks the trigger.

## Starting a Workflow by a Webhook call

**Decided (owner, 2026-12-31):** any Workflow can be started by a signed incoming Webhook call. This extends the incoming side of [0034](0034-webhooks.md).

- An Owner or Admin switches it on per Workflow and picks which of the Workspace's Webhooks may start it. Off until then. Personal Webhooks cannot start a Workflow.
- The call is judged like every incoming call: signature, fresh timestamp, no replay, rate limit, and one refusal for everything that does not fit.
- It does what **Run now** does (today's Prompts, reminders and escalations) and shares its once-a-day claim, so no message is sent twice. The Workflow needs no Asking Schedule of its own, and the caller needs to own nothing.
- The answer says only whether it ran. It names no person, Metric or count.
- It never approves, records a value or changes the Workflow. Each start is in the Audit Log with the Webhook as its origin. Never in the demo; Practice Workspace and trial limits apply.
- A threat model entry and a security review.

## A Feed that runs too rarely

A Feed whose schedule is less frequent than one of its Metrics' periods, or whose next run falls after the Due Date, gets a warning that names the Metric, both frequencies and the fix. Shown when the schedule or the Feed's Metrics change (also on a Feed Proposal and at set-up), in "Check my setup", on the Feed's row and in the status panel. It warns and never blocks. A template on its own timing is said to be unchecked.

## What a provisional value does

- Shown on dashboards, cards and Quick Look as "so far, as of 14 October", in words.
- Does not make the period "in": the normal Prompt, reminders, Due Date and `value.missing` are unchanged.
- No Unusual Value check, Approval, publish or Lock.
- No Alert, Tell step or Target Status is fired from it.
- Not used in period comparisons, totals over periods, Projections, Heads-ups or Trends.
- A Snapshot taken while the period runs never holds it (a Snapshot holds completed periods only).
- The first ordinary value replaces it. It stays in the Metric's history.
- A newer provisional value replaces an older one.
- With **Sum**, parts are already added up into "so far"; a request only reminds people to send what they have. With **First**, the provisional value does not count as the first value.
- A Derived Metric with any provisional input is provisional.
- `value.submitted` and `value.recorded` carry `provisional: true`.

## Who may

- Dashboard: its owner and Editors. Metric: whoever may ask a Question about it and owns it, or an Owner or Admin.
- The request covers only Metrics the requester may see. Nobody is shown a Metric's name, or who was asked, that they may not see.
- Guests, Contacts, View Links and the demo cannot send a request.
- At most once a day per Metric, however many people press.

## Progress

The status panel shows "3 of 8 in", who has not answered (to those who may see it), and lets the requester cancel. The requester is told once, when all are in or the request expires.

## Also part of the work

Phone screens, user guide, API reference, `docs/api-coverage.md`, Audit Log entries, release note, Workspace Export, a security review.

**Workspace Export (decided):** `feed_runs` is not carried. It holds a signing secret and an address that only this Installation's automation answers; the new Installation makes both again (`docs/reference/workspace-export.md`).

## Done when

- Every place that shows a provisional number shows the word and the day, checked per Widget kind and export.
- A monthly Metric given a provisional value is still prompted, reminded and escalated on its normal days.
- A closed month's Snapshot and totals are the same with and without earlier provisional values.
- A dashboard with daily, weekly and monthly Metrics asks only the ones that are not fresh.
- A person with three Metrics gets one message.

## Decided (owner, 2026-12-31)

1. Everyone who can see the numbers sees provisional ones too.
2. "Fresh" is 1 day, adjustable on each request.
3. Provisional numbers are marked as provisional, on the number and on the dashboard.

## Marking provisional numbers

Always in words, never by colour or line style alone, and with the as-of day.

- **The number:** "Provisional, as of 14 October" on cards, tables, gauges, Home, the Metrics list, the Metric page, Quick Look and the status panel.
- **Charts and sparklines:** the provisional point is hollow with a dashed line to it; its tooltip and the data table say so.
- **A Widget** with any provisional number, also one worked out from one (total, share, comparison), shows "Provisional".
- **The dashboard:** a line under its title, "Includes provisional numbers: 3 of 8, as of 14 October", with a way to show final numbers only. The dashboard list and Home mark such a dashboard.
- **Leaving Ziffr:** View Links, shared or exported pictures, PDF, decks, mails, chat answers, API and MCP carry the same mark (`provisional`, `asOf` for programs). **A provisional number is never left out because a mark cannot be drawn** (owner, 2026-12-31). The words travel another way, the first that works:
  1. in the value itself: "1,240 (provisional, 14 Oct)", for plain text, spoken answers, subject lines and chat;
  2. in the label beside it: the Metric's title, column header, legend or axis label;
  3. as a footnote sign on the number with its line below: "* provisional, as of 14 October", for tight tables and slides;
  4. as a caption on the picture, page or slide, naming which numbers are provisional;
  5. for a file of raw numbers (CSV, spreadsheet, a program), in a column or field of its own, so the figure stays a number.
- The mark goes away by itself when the final value arrives or the dashboard shows only completed periods.

## Tickets

1. Provisional values: storage, "in" rule, what ignores them.
1a. Marking: numbers, charts, Widgets, the dashboard line, everything that leaves Ziffr.
2. Update Request: preview, permissions, limits, one message per person.
3. Feeds: the Webhook event, Run now, the address, the trigger in every template.
3a. The warning for a Feed that runs too rarely.
4. Status panel progress and the requester's notice.
5. API, MCP, guide.
6. Starting a Workflow by a Webhook call.
