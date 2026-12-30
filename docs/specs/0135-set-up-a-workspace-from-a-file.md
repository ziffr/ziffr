# 0135: Set up a Workspace from a file

**Status:** parked (owner, 2026-12-30): its open tickets are closed as not planned; what is already on `main` stays.

Before it was parked: draft, 2026-12-23. Nothing is built. **Tracking issue:** #3608, tickets #3609 to #3617 in the order below. Builds on spec 0134 (MCP without a screen, accepted, pull request #3591, ADR 0024), spec 0068 (guided Starter Kit set-up) and spec 0030 (Starter Kits). Nothing here can ship before 0134's tickets 1 to 4 (#3596 to #3599; tracking issue #3595).

## Why

A customer wants their own assistant to interview them and then set up the whole Workspace: Metrics, dashboards, Workflows and decks, the people who send and approve, targets, past values and who sees what. Today the assistant can create Metrics, Workflows and dashboards one call at a time. It cannot install a Starter Kit, add a Contact or a Group, set a Stand-in, change Workspace settings or say who approves. Spec 0134 adds single actions for creating a Workspace, inviting and sharing, and leaves the rest out.

The assistant needs one document it can write, check and hand to Ziffr, and that a later session can take up again.

## Solution in short

- A **Set-up File** says everything about a set-up. Its structure part is a Starter Kit, unchanged. The rest is what a Starter Kit cannot hold: it names people, and a Starter Kit never does.
- Three tools: `check_setup` writes nothing, `propose_setup` prepares, `get_setup` reports.
- It runs through the guided set-up of spec 0068 and the operations a person uses by hand. No second set-up engine.
- It is confirmed with 0134's Assistant Proposal: by voice in rounds, or all at once on a screen.

## The Set-up File

Format `ziffr.setup/1`, JSON, at most 1 MiB. A JSON Schema is published under `docs/reference/`. Every section is optional. An unknown field is refused.

```json
{
  "format": "ziffr.setup/1",
  "workspace": { "timeZone": "Europe/Berlin", "weekStart": "monday", "yearStartMonth": 1, "askingHour": 9 },
  "kit": { "file": { "format": "ziffr.pack/3", "...": "..." } },
  "people": [
    { "key": "maria", "name": "Maria", "email": "maria@example.com", "as": "member" },
    { "key": "ben", "name": "Ben", "email": "ben@example.com", "as": "contact" }
  ],
  "choices": {
    "lines": [
      { "repeat": "site", "name": "Berlin", "person": "maria" },
      { "repeat": "site", "name": "Hamburg", "person": "ben" }
    ]
  },
  "groups": [{ "name": "Site managers", "people": ["maria", "ben"] }],
  "history": [{ "metric": "visits", "line": "Berlin", "period": "2026-11-30", "value": 412 }],
  "shares": [{ "metric": "visits", "with": "Site managers", "as": "viewer" }],
  "workflows": [{ "workflow": "approved", "metrics": ["revenue"] }],
  "dashboards": [{ "template": "Site overview", "fills": [["visits"]], "theme": "Company" }]
}
```

- **Keys.** People have a `key` of their own. Metrics, dashboards and Workflows are named by their key in the Kit, or by slug or id when they exist already.
- **Kit.** Either `{ "file": ... }`, a Starter Kit of the person's own, or `{ "ref": ... }`, one that Ziffr includes, the Marketplace offers or the Workspace has installed (`PackStartRef`). One Kit per file.
- **Choices** follow spec 0068's `StartChoices`: who holds each Position (`who`), the lines of each Repeat, who provides numbers (`providers`), numbers asked at set-up, typed or from a system. Where `StartChoices` takes a person, the file takes a key from `people`, or `"me"`.
- **Which Workflow takes which Metric.** `workflows` names, for a Workflow of the Kit, the Kit's Metrics it takes; a Metric of a Repeat means all its lines. A Metric is named at most once, and only for a Workflow of its own Repeat. A Metric named nowhere goes to the first Workflow of its scope that has no entry here; if there is none, `check_setup` reports it. The run makes every Workflow that takes a Metric, not only the first one. The Kit format does not change.
- **Dashboards from a template.** `dashboards` makes a dashboard from a Dashboard Template the person may use (`template`, by id or name), one entry of `fills` per Slot in order, with an optional `name` and `theme` (a Theme of the Workspace or one the Kit brings). A template or Theme the person may not see answers like a missing one. Changing the Theme of an existing dashboard is not part of the file.
- **Existing things.** A Metric with the same name as one in the Kit is reported by `check_setup`. The file then says `"use": "<slug>"` or `"make": true`. Ziffr never guesses.
- **Numbers.** Only values the person gave. An empty period is left out, never filled.
- **Requirements** may travel along as `brief`: numbered sentences and open questions. Ziffr stores them with the set-up, so a later session knows what was meant and can check it. `brief.coverage` ties each sentence to the file: `{ "ref": "S1", "results": ["kit.contents.metrics[0]"] }`, `{ "ref": "S2", "yours": "…" }` for a step the person takes, or `{ "ref": "S3", "gap": "…" }` with the reason. A sentence's number is its place in `sentences`, from S1. `check_setup` reports a sentence without a line, and a line that points at nothing. After a run, the set-up answers each sentence with what was made for it (ids and links), so that a reviewer compares it with the Workspace. A coverage line says what was meant, never that it is so. It is the Showcase File's coverage map, with `yours` added.

The name is not "plan", which in Ziffr is what a Workspace pays for.

### What goes where

This table covers every part of a set-up. A part that is not in the file says where it goes instead.

| Part | In the file | By voice | Runs through |
|---|---|---|---|
| Create the Workspace | no | yes | 0134 `propose_workspace`, before the file |
| About your business | `workspace.profile` | yes | `setWorkspaceProfile` |
| Time zone, week start, asking hour, year start, Number Style, Answer Languages, Quick add | `workspace` | yes | the operations behind Workspace → General |
| Limits of the plan or trial | no | | `check_setup` reports them |
| Metrics: name, description, unit, format, period, aggregation, Polarity, calculation note, other names, Allowed range, Submission Rule, channels, Tags | `kit` | yes | Starter Kit set-up |
| Derived Metrics, Totals, Repeats | `kit`, `choices.lines` | yes | Starter Kit set-up |
| Ratings | `metrics` (the arguments of `create_metric`) | yes | `createMetric` |
| Ask for a note, forecasts accepted | `metrics` | yes | `updateMetric` |
| Hierarchies, their numbers and owners | `hierarchies` | no | the Hierarchy operations; paid plans |
| People: Contacts | `people` (`as: contact`) | yes, as a new address | `addContact` |
| People: invitations, Guests | `people` (`as: member` or `guest`) | yes, 0134's limits | `inviteByEmail` |
| Admins and Owners | no | no | in Ziffr, by an Owner |
| Groups | `groups` | no, as in 0134 | `createGroup` and adding members |
| Who sends each Metric | `choices`, `submitters` | yes | `addSubmitters` |
| Stand-ins | Kit `standIn`, `standIns` | yes | `setStandIn` |
| When people are asked: days, hour | `schedules` | yes | `saveWorkflow` |
| Due date, reminders, escalation, Unusual Value check, lock | `kit` | yes | Starter Kit set-up |
| Approvers, Tell steps, Send Snapshot, Checklist Tasks for others | `kit`, `choices.positions` | no | Starter Kit set-up |
| Feeds | the Kit names the source; `feeds` makes the Feed | no | `createFeed`. The person makes its key |
| Fixed targets | `kit` | yes | Starter Kit set-up |
| Targets per period | `targets` | yes | `saveSeriesRows` |
| Forecasts | `projections` | yes | `saveSeriesRows` |
| Past values, first value, Breakdowns | `history` | yes | the table submission |
| Which Workflow takes which Metric | `workflows` | yes, approvals as below | Starter Kit set-up, made to use every Workflow named |
| Dashboards, decks, widgets, View Designs, Analysis Recipes | `kit` | yes | Starter Kit set-up and installing |
| A dashboard from an existing Dashboard Template, with its Theme | `dashboards` | yes | `createDashboardFromTemplate`, `setDashboardTheme` |
| Theme and logo | `kit` | no | installing; Owners only |
| Home dashboard and pinned Metrics of the person setting up | `home` | yes | their own settings |
| Alerts for the person setting up | `alerts` | yes | `createAlert` |
| Alerts for others | Kit Tell step | no | as above |
| Shares of Metrics and dashboards with people and Groups | Kit `viewers` and `editors`, `shares` | Viewer only | `share` |
| View Links, Deck Mails, figures to someone | no | | 0134 and `propose_share`, after the set-up |
| Snapshots | no | | nothing to keep yet; `take_snapshot` later |
| Each person's channels and Delivery Preference | no | | each person, in Ziffr |
| Slack, Teams, Telegram, WhatsApp | no | | the person signs in at the provider |
| Release Lists, Offers, Webhooks, Scheduled Exports, Access Keys, Retention, billing, deleting | no | | the person, in Ziffr |

## The tools

### `check_setup({ file, workspace })`

Runs every check the set-up makes and writes nothing. It returns:

- **problems**, each with a path into the file and words to fix it. A Kit is checked by `checkPack`, so a customer's assistant gets the same answers as an upload;
- **will make** and **exists already**;
- **people**: whether an address is already in the Workspace is checked for a key only with `setup:apply`. Without it nothing in the answer differs between a known and an unknown address, and the answer says people were not checked (owner, 2026-12-23);
- **limits** the file would hit: Metrics, people, invitations, values a day;
- **permissions** this connection is missing;
- **rounds**: how the file can be confirmed by voice, and which parts need the screen, with the reason;
- **left for you**: the steps only a person can do, with links.

### `propose_setup({ file, workspace })` or `propose_setup({ setup })`

Stores the file as a set-up and prepares it for confirmation. It returns the set-up's id, `read_back` with a confirm id for the next round, and the link to the screen. A later round, or a later session, passes only the set-up's id. A changed file is passed with both.

### `get_setup({ setup? })`

The person's set-ups, or one of them: each item as waiting, made (with its link), failed (with the reason), for you, or needing the screen. It holds no invitation link, token or Feed Key.

## Confirming

### By voice

`confirm_proposal` of 0134, one round per proposal. A round holds what can be read out in full: at most 10 Metrics, and each person with their address. Ziffr orders the rounds so that each stands on its own: settings; Metrics with their dashboard and Workflow; Contacts; past values and targets; shares; invitations. A person can stop after any round and go on another day.

A read-back names every Metric with unit and period, every person with address and role, every Stand-in with the person they stand in for, and what is sent and when. Past values are read as the Metric, the number of values, the first and last period, and the smallest and largest value.

### On a screen

The link opens the whole file as one page, grouped like the rounds: what is made, who is invited, who is asked and from when, who sees what, and what is sent. The person can untick items. One press confirms. The page is for the person only, signed in, never a key, as for a Share Proposal. It waits 7 days.

The screen can confirm everything the person may do by hand. The app's own limits apply there, not 0134's limits for a spoken yes: a team of eight is invited at once.

### A Contact added by voice

A Contact is a new outside address that will get mail again and again, so a spoken yes treats it as 0134 treats a new address:

- the connection needs `addresses:new`; without it the Contact waits for the screen;
- it counts in 0134's limit of 5 new outside addresses a day per person;
- the Contact is made Submitter only 5 minutes after the yes, with the notice and `undo_confirmed`, so nothing is sent before then;
- the address has ASCII characters only and is read out in full.

The same holds for a Contact who comes from `choices`. A Member or Guest already in the Workspace needs none of this.

### Limits and switches of 0134

- The Workspace setting **Assistants act after a yes** switches confirming by voice off. The screen still works.
- In the first 24 hours of a Workspace an assistant created, at most 3 invitations by voice.
- In a trial, no invitation before the Owner's or an Admin's first value. The values in `history` count only if that person confirmed them.

### What only the screen confirms

- Approvers, Tell steps, Send Snapshot steps and Checklist Tasks for others. Today an assistant may not choose who approves.
- A Share as Editor.
- Groups: making them, adding members, and a Share with a Group made by this file. 0134 leaves Groups out of what a spoken yes covers.
- A Kit file that holds a Theme, or words that read like instructions to an assistant. The second keeps today's box "I read the words aimed at assistants". Reading them aloud to a model that wrote them proves nothing.
- Feeds and Hierarchies.

## Permissions and safety

- A new scope for assistant connections, `setup:apply`, "Set up a Workspace after my yes". Off by default and not part of "Select all".
- Each part needs its own permission too: invitations `people:invite`, shares `shares:confirm`, Contacts `addresses:new`, Metrics and Workflows the existing ones. A missing one leaves that part for the screen.
- Only Owners and Admins, never in the demo. A Practice Workspace refuses new people, as today.
- The role is checked at propose, at confirm and again before each held or later step.
- **This loosens a rule.** Spec 0068 says setting up is never done through a key. After a yes, a run is now started by a key, as the person. ADR 0024 records both.
- **The file is untrusted input**, as a Starter Kit is: size limits, the text checks, keys handled through Maps, every id looked up in this Workspace only, addresses with non-ASCII characters refused by voice.
- **No first request is sent** unless the file says `"askNow": true` and the read-back or screen names who. Contacts and new Submitters are asked at the next run.
- **Invitations** are held 5 minutes and give the notice of 0134.
- One run at a time per Workspace.

## What 0135 needs from 0134

Spec 0134 (accepted, pull request #3591) includes all of these. Until the ticket that builds one is merged, the part that relies on it is confirmed on the screen.

| Needed | In 0134 |
|---|---|
| A proposal that holds a whole round; a stopped run continues with a new proposal | section 1, ticket #3597 |
| `undo_confirmed` switches off schedules made by a round, with 24 hours counted per confirmed proposal | section 8, ticket #3599 |
| A new Contact is made Submitter only after the 5-minute hold | section 8, ticket #3599 |
| `setup:apply` can be ticked for Workspaces this assistant creates | section 3, ticket #3598 |
| `propose_workspace` takes time zone, week start, year start and currency, all optional, and asks for a missing time zone | section 3, ticket #3604 |

The work on `create_metric` and `set_submitters` starts after pull request #3593 (be your own Submitter without any message) has merged.

## Running it

Order: check everything; settings; install the Kit; add Contacts; set up in steps of 20 Metrics; extra Metrics; dashboards from templates; Groups and Stand-ins; schedules; targets and past values; decks; shares; invitations; first requests. Past values come before anything asks, so nobody is asked for a period that is filled.

- The run happens in Ziffr, not in the assistant's calls: confirming starts it and `get_setup` reports it.
- A failure stops the run and says what was made. A confirm id works once, so resuming is a new proposal for the set-up, `propose_setup({ setup })`, that holds only what is missing, as spec 0068 makes only what is missing.
- Running the same file twice changes nothing. A changed file adds what is new. It never deletes, never lowers a Share and never changes a Metric that exists, except targets and settings the file names.
- Audit Log: proposed, confirmed, run, failed, with the connection. It never holds a value or a message.

## Undo

0134's `undo_confirmed` covers what gave access or sends: held invitations and Contacts are stopped, invitations not yet accepted revoked, Shares of the run taken back, and schedules made by the run switched off. The 24 hours count for each round from its own confirmation, since a set-up can take days. Metrics, dashboards and decks stay and are listed with links, for the person to archive or delete. Recorded values can be undone one by one, as today.

## Data

- `setups`: id, Workspace, person, connection, state, the file sealed with the Workspace Key, created and updated. No web role reads it. The file is deleted 30 days after the last change; the list of what was made stays with the Starter Kit's Set up record.
- `setup_items`: set-up, key, kind, state, the id of what was made, a reason code.

Core functions take the Actor first and each gets a database test. `POST /api/v1/setups/check`, `POST /api/v1/setups`, `GET /api/v1/setups/{id}` serve the tools. `GLOSSARY.md` gains Set-up File. `docs/api-coverage.md`, the MCP guide and the threat model change with the ticket that changes the behaviour.

## Tickets

Each is one pull request. "Review" means a security review of the diff.

1. **The format and its check** #3609 (M, review). Schema (with `workflows` and `dashboards`), parser, pure rules, `POST /api/v1/setups/check`, `check_setup`. Writes nothing, so it needs no part of 0134.
2. **Stored set-ups and the runner for Starter Kits** #3610 (L, review). Tables, the run over spec 0068's steps, every Workflow the file names (#3632), resume. Needs 1.
3. **The parts a Kit cannot hold, data** #3611 (M, review). Settings, extra Metrics, dashboards from templates, Ratings, past values, targets, forecasts, alerts, home. Needs 2.
4. **The parts a Kit cannot hold, people** #3612 (L, review). Contacts, invitations, Groups, Stand-ins, schedules, Shares. Needs 2.
5. **Feeds and Hierarchies** #3613 (M, review). Needs 2.
6. **Confirm on a screen** #3614 (L, review). The page, `propose_setup`, `get_setup`. Needs 3, 4 and 0134 tickets 1 to 3.
7. **Confirm by voice** #3615 (L, review). Rounds, read-back, `setup:apply`, hold, notice, undo. Needs 6 and 0134 ticket 4.
8. **Coverage test** #3616 (S). Fails when an MCP tool or a Starter Kit field has no row in "What goes where". Needs 1.
9. **Words, guides and evals** #3617 (M). Server instructions, user guide, MCP guide. Needs 7.

The skill that interviews the customer is a piece of work of its own, on top of these tools. It is not part of this spec.

## How we know it is done

- One test file with every section runs through `/mcp` from `check_setup` to a finished Workspace, once on the screen and once by voice, and a second run changes nothing.
- A run broken at each step resumes and makes no duplicate.
- The local test loop has a second person who is already a Member, but cannot yet play someone who is invited and then joins. Until the invite tool of 0134 (its ticket 6) exists, the end-to-end test uses a fixture for the joining.
- Database tests: a Member or a Guest is refused; a role lost before a step stops the run; each limit; each screen-only part is refused by voice; another person, key or Workspace reaches nothing.
- Evals with hostile text in a Kit and in an existing Metric name. A paid run needs the owner's yes.
- The owner sets up one Workspace with a real assistant, once on a screen and once by voice.

## Not in this version

- Changing or removing what a Workspace already has. This is for setting up and adding.
- More than one Starter Kit in a file.
- Export of a Workspace as a Set-up File. A Workspace Export and Export as Starter Kit exist.

## Decisions taken (owner, 2026-12-23)

1. A set-up may also be confirmed on a screen, as a choice beside voice.
2. The list under "What only the screen confirms" stands, Groups included.
3. 0134's limits apply to a set-up by voice: five invitations a day, the rest the next day or on the screen.
4. Undo does not archive the Metrics a run made. It only narrows access and stops messages.
5. The file is kept for 30 days.
6. `propose_workspace` takes time zone, week start, year start and currency, and asks for a missing time zone.
7. Release Lists and Offers are not part of the file.
8. A key learns whether an address is in the Workspace only with `setup:apply`.
9. The file says which Workflow takes which Metric, and can make a dashboard from an existing Dashboard Template with a Theme.
10. Each sentence of the brief is tied to where it is set up, or named as a step of the person's or a gap, so that the customer and a partner can check it.

## Open points from trying the interview skill (2026-12-23)

Two wishes of test customers that a Set-up File cannot express. Not decided. A third, approval for some Metrics only, is answered by `workflows` (decided by the owner, 2026-12-23).

1. **A day of the month.** No schedule can say "ask on the first working day of the month".
2. **A fall only.** No Alert fires when a value falls and stays quiet when it rises.
