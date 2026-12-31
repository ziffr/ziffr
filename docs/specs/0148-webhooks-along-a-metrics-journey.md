# 0148: Webhooks along a Metric's journey

**Status:** in progress

A Workspace can tell another system about every step a value takes, from being asked for to being locked, so a program can react: run a late Feed again, open a ticket, start the next job after publishing.

Extends [0034](0034-webhooks.md) (Webhooks), [0037](0037-personal-webhooks.md) (Personal Webhooks) and [0132](0132-scheduled-exports.md) (export events).

## Today

- A Workspace Webhook hears Tasks and Questions (`action.*`, which includes Approvals, Self-checks and the Escalation to a Metric Owner), `value.unusual`, `alert.fired` from a Tell step and Scheduled Export runs.
- It does **not** hear `value.recorded`; only a Personal Webhook does.
- An Alert for a value still missing after its Due Date never reaches a Webhook.
- Asking, reminding, approving, publishing, locking and a finished period tell no Webhook.
- Nothing in an `action.created` message marks it as an Escalation.

## Events

| Event | Happens when | New |
| --- | --- | --- |
| `value.asked` | A Prompt for a Metric and period is sent. Once per Metric, period and person asked | yes |
| `value.reminded` | A Remind step sends | yes |
| `value.missing` | The Due Date has passed and there is no value, with or without an Escalate step. Once per Metric and period | yes |
| `value.submitted` | A value arrives from a person or a Feed, before any check or Approval. It carries no figure, only who or which Feed sent it and whether it now waits | yes |
| `value.recorded` | A value counts or is replaced | now also Workspace Webhooks |
| `value.unusual` | As today | no |
| `value.approval_requested` | A value starts waiting for an Approval or Self-check | yes |
| `value.approved` | The last Approver approves, or a Self-check is confirmed | yes |
| `value.sent_back` | An Approver sends it back | yes |
| `value.corrected` | A recorded value is changed, by an Approver, a Self-check or an accepted Correction | yes |
| `correction.proposed` | A Correction is proposed | yes |
| `value.published` | A Publish step publishes it | yes |
| `value.locked`, `value.unlocked` | The period is locked or unlocked for the Metric | yes |
| `period.finished` | A Workflow's period is finished. Once | yes |
| `snapshot.sent` | A Send Snapshot step sends. Once | yes |
| `workflow.step` | A "Call a Webhook" step runs (below) | yes |
| `alert.fired`, `action.*`, `export.*` | As today, and `alert.fired` also for a `missing_after_due` Alert to a Personal Webhook | changed |

- A Feed is never asked or reminded, so it gets no `value.asked` or `value.reminded`. Its late number is `value.missing`, which names the Feed.
- An Import of history sends nothing.
- Checklist Items stay unheard (0045). They count towards `period.finished`.
- `action.*` messages gain `purpose`: `question`, `task`, `approval`, `self_check` or `escalation`.

## Choosing what arrives

- Each Webhook picks its events, grouped on screen as Asking, Values, Checking, Closing, Tasks and Questions, Exports.
- The event card folds by subject (a group header says how many of its events are chosen and can choose all of them), in two columns on a wide screen and one on a phone. The same card serves Workspace and Personal Webhooks.
- A Workspace Webhook can be narrowed to chosen Workflows and Metrics. Nothing chosen means all. Narrowing applies to every event that names a Metric or Workflow.
- New events are off until chosen, on new and existing Webhooks.

## The "Call a Webhook" step

A Workflow owner who is an Owner or Admin adds the step, picks one or more of the Workspace's Webhooks and a moment: a number of working days after the period ends, or before or after the Due Date. It sends `workflow.step` for each Metric of the Workflow, once per period, with the step's short name and whether the value is in. It holds no address: addresses are set only on the Webhooks screen. Up to three such steps per Workflow, as for Tell steps.

## The message

The same envelope as today: event id, type, time, source, link. Journey events add Workflow, Metric, period, and where allowed the value, the Feed and the person concerned. The `value.*` events for one Metric and period can be joined on those two ids.

## Who may hear what

Judged at the moment of sending, as today.

- A Workspace Webhook gets words and values only for a Metric every Member sees; otherwise the message leaves them out, Feed name included.
- A person's name is sent only where today's Action messages would send it.
- **Decided (owner, 2026-12-31):** every journey event can be chosen on a Workspace Webhook and on a Personal Webhook. A Personal Webhook hears them for its picked Metrics only, and only what its person may see; `period.finished`, `snapshot.sent` and `workflow.step` reach it for Workflows that hold one of its picked Metrics. Scheduled Export events stay on Workspace Webhooks, as they are Owner and Admin work and not part of a Metric's journey.
- Signing, retries, private-host rules, trial, Practice Workspace and demo limits, and switching off a failing Webhook are unchanged. No key and no assistant can manage a Webhook or add the step.

## Volume

- Daily send limits stay. The Webhook's screen shows today's sends against the limit.
- When the limit holds sends back, Owners are told once that day. Held sends go out later, as today.
- A period closing for many Metrics queues in the background and never slows the action that caused it.

## Also part of the work

- Webhooks screen, Personal Webhooks screen, Workflow editor and Period Timeline (shows a Webhook step ran).
- Audit Log entries for changed events, filters and steps.
- Test button: a sample message for any chosen event.
- Downloadable n8n, Make and Zapier files: choose the new events, and one new template that runs a Feed's flow again on `value.missing`.
- Starter Kits, Workflow Templates and Workspace Export carry the step without Webhook ids.
- `GLOSSARY.md` (Webhook), user guide (connecting, Workflows), API reference of the message shapes, `docs/api-coverage.md`, release note.
- A security review of every pull request that changes what leaves.

**Decided (owner, 2026-12-31):** `value.recorded`, kept from Workspace Webhooks by 0037, now reaches them too, with values only for Metrics every Member sees.

## Done when

- Each event in the table has a test that triggers it once, and one showing a restricted Metric leaves no name or value.
- A Feed that does not run produces one `value.missing` naming it.
- An existing Webhook receives nothing new until someone chooses it.
- A Workflow with a "Call a Webhook" step calls it once per Metric and period, also after a repeated run.

## Tickets

1. Filter by Workflow and Metric, and `purpose` on Action messages.
2. `value.submitted`, `value.recorded` for Workspace Webhooks, `value.missing`, missing-value Alerts to Personal Webhooks.
3. `value.asked`, `value.reminded`.
4. Checking events: requested, approved, sent back, corrected, proposed.
5. Closing events: published, locked, unlocked, `period.finished`, `snapshot.sent`.
6. The "Call a Webhook" step.
7. Volume display and notice, test samples.
8. Templates, Kits, guide and reference.
