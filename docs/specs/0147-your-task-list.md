# 0147 Your task list: Tasks arrive in Microsoft To Do, Google Tasks or Todoist

**Status:** draft. **Ticket:** to be opened when the owner approves this spec.

## Problem Statement

Ana is given Tasks in Ziffr but plans her day in Todoist. Nowhere in Ziffr can she say "put my Tasks there".

Today the way is an [Automation Template](../../GLOSSARY.md) (spec 0034): somebody imports two n8n workflows, types in one person's email address and one list id, adds that person's token in n8n and adds a Webhook in Ziffr. A Personal Webhook (spec 0037) lets a person do the Ziffr half themselves once an Owner or Admin allows it, but they still need an n8n that holds their token. In practice only somebody who builds automations gets their Tasks where they want them.

The owner's decision (2026-12-30): **each person chooses** where their Tasks also go.

## Solution

1. On **You → Your channels**, a new part **Your task list**: "Also put my Tasks in: Ziffr only, Microsoft To Do, Google Tasks or Todoist".
2. Choosing one opens that system's own sign-in. Back in Ziffr the person picks the list, and that is the whole set-up. No n8n, no ids, no addresses.
3. From then on a Task given to them appears in that list within a minute, with its title, text, due date and a link back to Ziffr.
4. Ticking it off there marks it done in Ziffr as them; taking the tick away reopens it. Done, changed or reopened in Ziffr is carried to the list.
5. An Owner or Admin decides, per system, whether it is offered in their Workspace (**Settings → Connections → Task lists**), and may mark one as suggested.

Ziffr stays where the Task lives. The list holds a copy that follows it.

## User Stories

1. As a Member, I want to choose my task list once, so that Tasks from Ziffr show up where I already plan my day.
2. As a Member, I want to tick a Task off in my list and see it done in Ziffr, so that nobody asks me twice.
3. As a Member of several Workspaces, I want one choice that applies everywhere and that one Workspace may differ, as with Your channels.
4. As a Member, I want to stop at any time and know what happens to what is already in my list.
5. As a Member, I want to be told when the sign-in has stopped working, so that I do not miss Tasks without knowing.
6. As an Owner or Admin, I want to decide which systems my Workspace's words may leave to, so that data goes only where we agreed.
7. As an Owner or Admin, I want to see who has connected which system, and switch a system off for everyone.
8. As a self-hoster, I want to offer this with my own app registrations, so that no other party sits between my Installation and the provider.

## Implementation Decisions

### Words

- **Task List** is new (glossary): a list in another app (Microsoft To Do, Google Tasks, Todoist) that a person has chosen for Ziffr to keep a copy of their Tasks in. It is a Connection seen from the person's side, as a Channel is. It is not a Channel: it does not replace how Ziffr reaches the person, and it is not a Delivery Preference.
- _Avoid_: integration, sync, to-do connector.

### What goes there

- **Tasks assigned to the person**, including those a Checklist Item gives each period. Tasks given before connecting are added if still open (the page says how many, and the person may untick this).
- **Questions** only if the person switches **Also Questions** on. A Question is answered in Ziffr: ticking it in the list does nothing but leave the tick, and the description says so.
- **Each copy carries** the title, the Task's text, the Metric's or Workflow's name, the due date and the link. Never values of other Metrics, Breakdowns, the Thread, or other people's email addresses.
- **Checked at the moment of sending**, with the rules that decide what the person sees in the app (as for a Personal Webhook). If they may not see it, nothing is sent.

### Keeping the two in step

| In Ziffr | In the list |
|---|---|
| Given | A task is created |
| Title, text or due date changes | The task is updated |
| Done or closed | The task is completed |
| Reopened | The task is opened again |
| Given to somebody else, or deleted | The task is completed and its title says it is no longer theirs; the text is removed |

| In the list | In Ziffr |
|---|---|
| Completed | Done, as the person, with "Marked done in Todoist" in the Thread |
| Tick removed | Reopened |
| Deleted | Nothing changes, and it is not created again |
| Title, text or date edited | Nothing changes; the next change in Ziffr writes over it |

- The person's own change is never sent back to them.
- Only tasks Ziffr created are ever read or acted on. Ziffr keeps the pair (Action, task in the list) and shows **Also in** on the Task, as it already does for a Webhook.

### Hearing back

| System | How Ziffr hears of a tick | Delay |
|---|---|---|
| Microsoft To Do | Graph change notifications on the chosen list, renewed before they expire, plus a periodic check | About a minute |
| Todoist | The webhooks of Ziffr's Todoist app, plus a periodic check | About a minute |
| Google Tasks | A check every 5 minutes: Google Tasks sends no notifications | Up to 5 minutes |

An Installation without a public https address uses the periodic check for all three, and the page says so.

"Sources push to Ziffr, never pull" is about numbers. Here Ziffr reads back only the state of tasks it created itself.

### Signing in and keeping the sign-in

- Each system's own sign-in (OAuth), with the narrowest permission that writes tasks: Microsoft `Tasks.ReadWrite` and `offline_access`; Google `https://www.googleapis.com/auth/tasks`; Todoist `data:read_write`. These permissions reach all of the person's lists; the page says so, and that Ziffr touches only the chosen one.
- The tokens are sealed like other secrets (ADR 0012), never shown, never in exports, moves, logs, the API or the MCP Server. A person has one sign-in per system, used by every Workspace that follows their choice; the building ticket records in an ADR how that is sealed, since Workspace Keys are per Workspace.
- **Stop** revokes the sign-in at the provider where it can, deletes the tokens and ends the updates. What is already in the list stays.
- **No API and no MCP tool** connects, changes or points a Task List, as for Personal Webhooks: where words leave is what a misled assistant would be asked to change.

### Who, and what an Admin decides

- Owners, Admins and Members. Not Guests or Contacts.
- Every system is **off** until an Owner or Admin switches it on for the Workspace. Switching it off pauses all copies to it at once; events in that time are not queued.
- Trial Workspaces may use it, as they may use Webhooks. The Demo does not.
- Connecting, stopping and switching a system on or off are in the Audit Log. A person leaving the Workspace ends the copies from it; deleting their account removes the tokens.

### Failures and limits

- Sends are queued and retried as Webhook sends are. A refused or withdrawn sign-in stops sending at once and tells the person through their Delivery Preference, with one button to sign in again; on return, open Tasks are brought up to date.
- A daily cap per person and the Workspace's daily cap of spec 0034 both apply.

### Security

- A notification from a provider is only a hint to look: it is verified (Todoist's signature, Microsoft's `clientState`), and Ziffr then reads the task itself with the person's token. Nothing in the notification's body is trusted.
- Ids and words coming back from a provider are untrusted input.
- Sign-in uses `state` bound to the signed-in person, and PKCE where the provider has it, so nobody can attach their list to another's account.
- A security review is part of the ticket that adds sign-in and the one that adds hearing back.

### What each Installation needs

Each system appears only when the Installation has registered its own app there and set the client id and secret, as for Slack. Without them the system is not offered and nothing else changes.

**For ziffr.net, only the owner can do these** (asked for at the start of the work):

1. Register an app in Microsoft Entra (work and personal accounts). Publisher verification is needed for many organisations to allow it.
2. Register an OAuth client in Google Cloud and turn on the Tasks API. Google is likely to require app verification before others than test users can sign in; this takes weeks and should start first.
3. Register an app in the Todoist App Management Console, with its webhook address.

## Testing Decisions

- Core operations get database tests: who may connect, what is copied, visibility at the moment of sending, both tables above, leaving a Workspace.
- Each provider gets a stand-in used by the tests.
- Before a system is offered on ziffr.net, the owner tries it once with a real account: give, change, tick, reopen, stop.
- The pages are looked at on a phone (390 and 320, light and dark).

## Tickets

1. The Task List rules in the core, the Admin switch, the pages, glossary and user guide, with a stand-in provider.
2. Microsoft To Do: sign-in, sending, hearing back.
3. Todoist: the same.
4. Google Tasks: the same, with the periodic check.
5. The set-up guide for self-hosters, the Todoist, Microsoft To Do and Google Tasks template pages pointing here first, and release notes.

All five are part of this spec.

## Out of Scope

- Planner, Asana, Jira and other team boards: somebody also has to choose the project and who is who. Their templates stay.
- Comments in the list reaching the Thread (the templates' `Reply:` line).
- Creating Ziffr Tasks from the list.
- An Admin choosing for everybody.

## Further Notes

Somebody who already uses a list template and then chooses the same system would get each Task twice; the page says to switch the template's Webhook off, and lists the person's Personal Webhooks that hear Tasks.
