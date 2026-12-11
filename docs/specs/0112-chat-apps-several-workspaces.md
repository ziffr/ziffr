# 0112 Chat apps for people with several Workspaces

**Status:** Accepted 2026-12-11 (owner decisions recorded under "Decisions"). **Tracking issue:** #2707. No security review yet; the tickets marked Opus below are the review list.

Asked for by the owner on 2026-12-11, then reshaped the same day, and decided the same evening: connect a chat app once, "same as we did with MCP" (spec 0089), and switch Workspace with `/workspace` in the chat, for Slack first and equally for Telegram and WhatsApp. The owner's direction: the chat app is connected to the **Organisation**, not to a Workspace ("every private user has an org too, so one org with one user; in business one org with several users; most likely that org is also the Slack team"). Builds on spec 0086 (Organisations). Written against `main` of that day.

## Problem

Trigger: on Connectors > Apps > Slack the owner pressed "Add to Slack" and was told "That Slack workspace is already connected to another Ziffr workspace" (`SLACK_OUTCOME.elsewhere`, `apps/web/src/app/connectors/apps/[app]/page.tsx`), without being told which. Two facts sit behind it:

1. Slack is connected per Workspace, one Slack team to one Workspace. A person with two Workspaces in the same Organisation cannot use one Slack for both.
2. Where one chat account is linked in several Workspaces (Telegram and Teams today), a value sent without being asked is **refused** ("this account is connected in more than one workspace, so Ziffr cannot tell which one this is for"). There is no way to say which.

## User stories

1. As a person with several Workspaces, I link my Slack account once and it works in every Workspace of my Organisation that uses Slack.
2. As them, I type `/workspace`, see my Workspaces, tap one, and the next number I send goes there.
3. As them, every answer names the Workspace.
   - 3a. As them, I type `/workspace` alone and it tells me which Workspace is current, lists my others and shows how to switch; `/workspace Club` (or its number) switches and confirms "Now sending to Club". The same in Telegram and in the WhatsApp keyword menu.
4. As them, a reply to a request lands in that request's Workspace, whatever I switched to.
5. As an Organisation Admin, I connect Slack once for the Organisation and each Workspace's Owner or Admin decides whether their Workspace uses it.
6. As a person, I see only Workspaces I am a member of, even inside one Organisation; being an Organisation Admin shows me no one's numbers.
7. As someone who is not in the Organisation that holds a Slack team, I am never told who holds it.
8. As a Contact, nothing changes: I belong to one Workspace.
9. As someone with one Workspace, nothing changes.

## What the code does today

- **Slack.** `slack_installations` has `workspace_id` as primary key and a unique index on `team_id` where not revoked (`20261125090000_slack_connection.sql`). The bot token is sealed with that Workspace's key (`slack-connection.ts`, `tokenAt`), so it dies with the Workspace. `slack_links` is per `(workspace_id, person_id)` and unique `(workspace_id, slack_user_id)`. `slackSenderOf` (`slack-people.ts`) turns a Slack user into an Actor of the one Workspace the team is connected to. Owner or Admin of the Workspace installs (`manage-members`).
- **Telegram.** One bot per Installation; `telegram_links` per `(workspace_id, person_id)`, unique `(workspace_id, telegram_user_id)`, so an account can already be linked in several Workspaces; `telegram-capture.ts` then refuses an unasked value with the "several" message. A reply is routed by the Delivery it answers.
- **Teams.** One Teams organisation may be connected to several Workspaces (spec 0076); `teams-capture.ts` has the same "several" refusal.
- **WhatsApp.** Each Workspace brings its own Meta account and number (spec 0075: no Installation holds a number); `whatsapp_links` is per Workspace with a per-Workspace blind index. The number a person writes to already tells the Workspace.
- **Organisations** (spec 0086, built through the Organisation Metric pool): every Workspace has exactly one Organisation, fixed for life (`workspaces.organisation_id`, `packages/core/src/organisations.ts`). Hosted Ziffr makes one on the spot with a person's first Workspace, so **a private person already has an Organisation of one** with one or more Workspaces, and is its Organisation Admin; nothing new is needed for them. A self-hosted Installation has one implicit Organisation for everything. An Organisation is a roster and a rule-setter, **never a reader**: its Admins see no Metric, value or note, are made no member of any Workspace by it, and the roster ("who is in which Workspace") is derived from Workspace roles (0086 decisions 3 and 4).
- **Replies, Combined Prompts, Value Notes** answer in the thread of the message that asked, a Delivery of one Workspace. Only a value sent without being asked (Quick add, spec 0077) has to pick a Workspace.

## Relation to spec 0089 (MCP)

This **extends** spec 0089, which is built (tickets #2056 tracking, #2061, #2064, #2070 closed). It reuses its words and its review conditions; it does not change them. Already there for assistants: a connection holds the Workspaces ticked at consent, a **Default Workspace**, `list_workspaces` (`packages/mcp/src/server.ts`, line 1097), a `workspace` argument on every tool (line 1110) and per-call authorisation at `/mcp`; a change must name its Workspace by id and is refused otherwise (`packages/core/src/assistant-connections.ts`, line 586); reads may use the name or the default; every answer names the Workspace.

What differs for chat: a message has **no per-call argument** and a person cannot be asked to type an id. So the choice is **remembered** (the Current Workspace, per account, chat app and team) and changed with `/workspace`; the list is computed from membership each time. The install belongs to the Organisation, where an assistant's grant belongs to the person. Review conditions of 0089 that apply here and are kept: refuse, never ignore, and never fall back to another Workspace; **one answer for every cause** of "you cannot use that Workspace" (never ticked, left, no such one), saying nothing of whether it exists; names are matched only among the person's own Workspaces; no role, scope or membership is remembered between messages, each is read now; the chosen Workspace travels in-process, never as something a message or button can set beyond a number checked against the list; nothing identifies the same person across two Workspaces in any Workspace's own listing (no shared id such as `connection_id` or the Organisation id in a Workspace-scoped answer or its Access Log); demo classification of new tables; ticket risk tags. One difference on purpose: 0089 forbids a change without an explicit id because an assistant may act on text it read; here the person types the number themselves in a private chat and the confirmation names the Workspace, so the Current Workspace may take a change, with an Undo where Quick add gives one.

## Decisions (owner, 2026-12-11)

- **Only an Organisation Admin connects Slack.** A private person is their own Organisation Admin.
- **Each Workspace switches Slack on for itself;** off until its Owner or Admin does.
- **Telegram:** `/workspace` lists all the person's Workspaces that use Telegram, by name.
- **WhatsApp:** the Meta app and number move to the Organisation; templates name the Workspace and need Meta's approval; until then Prompts to people with several Workspaces go by their other ways (the recommended interim).
- **No Organisation has two active Slack connections** ("we do not have that"), so there is no legacy or choose-one branch. The migration only refuses, with a clear message, if it ever finds one.
- **A real slash command `/workspace` first** (needs the `commands` scope; the Organisation re-adds the app once; there are no customers today, so moving freely is fine). The plain direct message `workspace` is kept only as a fallback if it costs almost nothing.
- **`/workspace` holds until changed,** with the Workspace named in every answer; no fall-back after some hours.
- **First Current Workspace:** the person's chosen default on Your channels, else the Workspace they joined first; kept per Slack team.
- **`/workspace` with no argument tells which Workspace is current,** lists the others and says how to switch; `/workspace <name or number>` switches and confirms. The same holds for the Telegram command and the WhatsApp keyword menu.

## Terms

`GLOSSARY.md` has no word for the person's side of a chat app. Ticket 1 adds:

- **Chat Connection**: one person's account in one chat app (a Slack user, a Telegram account, a WhatsApp number) linked to their Ziffr person once, serving the Workspaces where they are a member and that use the app. _Avoid:_ session, integration, account link.
- **Current Workspace**: the Workspace the next unasked value from a Chat Connection goes to; kept per person and chat app, set with `/workspace`. Not the Default Workspace of an Assistant Connection. _Avoid:_ active Workspace, context.

The Connector entry changes from "connected per Workspace" to "connected per Organisation" for Slack (and Teams, later); Telegram stays the Installation's bot.

## The split in one paragraph

The owner asked whether an **account** makes more sense than a Workspace, with the person switching between every Workspace they can see in their Organisation. Yes, and it is the design: (1) the **install** of the chat app (bot token, one Slack team) belongs to the **Organisation**, because it is a team-level fact made by an admin; (2) the person's **link** (this Slack user is this Ziffr person) belongs to the **account**, made once and not per Workspace; a person in two Organisations links each Slack team separately, one link per Slack team they are in; (3) `/workspace` lists exactly the Workspaces **of that Organisation that the person is a member of at that moment**, computed from visibility each time and never stored, so leaving a Workspace removes it from the list at once; (4) the **Current Workspace** is remembered per account, per chat app and per Slack team.

## Design

### (a) Two layers: the installation belongs to the Organisation, the link to the person

- **The installation.** A Slack team is connected to one **Organisation**. `slack_installations` gains `organisation_id` (from the Workspace that installed it, backfilled), unique where not revoked; `workspace_id` stays as "installed from". Because an Organisation outlives any one Workspace and holds no Workspace Key, the token is **re-sealed** with the Installation's secrets key (`sealSecret`, context of the Organisation) instead of a Workspace Key; deleting the Workspace that happened to install it then does not end Slack for the others.
- **Who installs.** An **Organisation Admin**, not a Workspace Owner as such: connecting Slack decides something for every Workspace, which is a rule-setter's act. A private person is their own Organisation Admin, so for them nothing changes in effect. It is done on the Slack panel (or the Organisation screen when 0086 ticket 4 exists). On a self-hosted Installation the operator is the Organisation Admin, and the Installation's single implicit Organisation means **one Slack team per Installation**.
- **Each Workspace turns it on.** The Organisation connecting Slack changes nothing in a Workspace until its Owner or Admin switches "Use Slack in this Workspace" on (the existing per-Workspace "way open" setting, `assertWayOpen`). A Workspace that did not is not listed by `/workspace`, gets no Slack Prompts, and takes no values.
- **The person's link** becomes account-level, one per Slack team (which is one per Organisation): one row per `(organisation_id, person_id)` with the Slack user, unique per `(organisation_id, slack_user_id)`, made as today (matched by proven address, or a code the person sends the bot). It serves every Workspace of the Organisation where the person is **a member now** and that uses Slack, checked on every message. A Contact has no sign-in and belongs to one Workspace, so a Contact's link stays per Workspace as today and never sees `/workspace`.
- **Current Workspace**: table `chat_current_workspaces(person_id, app, team_key, workspace_id, set_at)` (`team_key` is the Slack team, empty for Telegram), one row per account, app and team. Only the choice is stored; the list it is chosen from is never stored. Without a row it is the person's chosen default (Your channels), else the Workspace they were first a member of. Read on every unasked message, never cached.
- **`/workspace`** with no words **tells which Workspace is current** ("You are sending to Club."), then lists the person's other Workspaces for that app, numbered, with buttons and how to switch ("Send `/workspace 2` or tap one."). `/workspace 2` or `/workspace <name>` switches and confirms "Now sending to Club. Send a number to record it there." Slack: a real slash command (needs the `commands` scope, ticket 4; the Organisation re-adds the app once) and, only if it costs almost nothing, the plain direct message `workspace` as a fallback. Telegram: a bot command with buttons, same answers. Teams: the word `workspace` in the private chat. WhatsApp: the word `workspace` or `switch`, same answers. **Every** answer names its Workspace once the person has more than one.

### (b) Telegram, Teams and WhatsApp, one by one

For all three: **a reply inside a thread, a card or a conversation always goes to the Workspace that asked**; `/workspace` matters only for numbers sent out of the blue.

- **Telegram** (spec 0016). One bot per Installation already (token set by the Installation, `ZIFFR_TELEGRAM_BOT_TOKEN`); that stays. Today a member connects per Workspace with one tap and a code; instead there is **one link on the account**. A Telegram chat has no team, so the Organisations come from the account: the link serves every Workspace the person is a member of that turned Telegram on, across Organisations (names only, which the person already sees). `/workspace` is a bot command in Telegram's command menu with buttons; every reply names its Workspace. The Current Workspace is kept per account with an empty team key.
- **WhatsApp** (spec 0075). Today `whatsapp-connection.ts` refuses an app or number already used by another Workspace ("A number can serve one Workspace"). The Meta app, account and number move to the **Organisation**: a business has one number for several Workspaces. The link is on the account (the number a person writes from, proven once by the one-time code). There are no slash commands: the keyword `workspace` (or `switch`) answers with a short menu, a list reply inside the 24-hour window, or numbered text where a list is not allowed; a number or the name chooses. A free-text answer inside the window names the Workspace directly. **Templates are the catch:** a Prompt sent outside the window must be an approved template (spec 0075 submits three, for a Prompt, a reminder and news about a question or task, each with Metric, period and form link, and **no Workspace**). A person with several Workspaces cannot tell which one is asking. What is needed: a **Workspace name variable** in each template, submitted as new template versions under the Organisation's account and approved by Meta before use; until then, a Prompt for a person with several Workspaces waits as "needs the new template" in the Outbox and goes by the person's other ways. A person with one Workspace keeps the old template. Meta may refuse the change (a Workspace name is the Workspace's own words, passed as data, and cut to Meta's length).
- **Teams** gets Slack's shape later (a Teams organisation is one Organisation's); here only `/workspace` and the Current Workspace are added, since one Teams organisation already serves several Workspaces.

### (c) A Slack team across several Organisations: unsupported

One bot token reads every direct message to the bot in one Slack team, and Ziffr then has to decide whose Workspace a message belongs to. If two Organisations (different admins, different rules) shared a team, one Organisation's bot would read the other's people and Ziffr would have to choose between Organisations on a guess. So the second Organisation is refused, as today's "elsewhere" refuses the second Workspace. An agency that serves several clients uses one Slack team per client; a person in two Organisations that each have Slack gets two bots, so two separate chats and no `/workspace` between them.

The refusal changes with it. A **member of the holding Organisation** (a person with a role in one of its Workspaces) is told "This Slack is already connected to <Organisation name>." Anyone else is told only: "This Slack is already connected to a Ziffr organisation you are not part of. Ask whoever connected it, or your Slack admin." It never says whether the Organisation exists elsewhere. The interim, already in a pull request (branch `slack-elsewhere-names-workspace`), names the holding Workspace only to its members; this spec widens that to Organisation membership and replaces the word.

### (d) Migration of what exists

One add-only migration (demo classification and Workspace Export treatment in the same file). Each installation becomes the Organisation of its Workspace (`organisation_id` backfilled); each `slack_links` row folds into the person-level link of that Organisation, taking the newest when a person or a Slack user appears twice, and the loser is emailed as links already do (`connection-notices.ts`). No Organisation has two active Slack installations today, so there is no legacy branch; the migration refuses, with a clear message, if it ever finds one (ticket 1 first counts them read-only on app and next, as a check). Telegram, Teams and WhatsApp rows are not moved. Whoever has one Workspace sees no change.

### (e) Prompts, reminders, Combined Prompts, replies and Value Notes

- **A reply in a thread or to a button** goes to the Workspace of the Delivery it answers. `/workspace` is never needed and never changes it.
- **A Combined Prompt and "Enter all"** are one message of one Workspace; for a person with several, its first line names it. A reminder follows the same message.
- **A Value Note** question is stored with the Workspace of the value it follows; a switch in between does not move it.
- **A number sent without a thread** is looked at **only** in the Current Workspace. The confirmation says "Recorded 45 for Orders in Club." If nothing fits there, the answer says so and names where the person has an open Prompt ("Orders waits in Sales: send `/workspace Sales`"). It never answers a Prompt of another Workspace by itself.
- **No Current Workspace chosen and several possible:** the refusal as today, now ending "send `/workspace` to choose".
- **Quick add** matches Metric names only among the Current Workspace's Metrics the person may submit to; a Kept Message stays in the Workspace it was sent to.

### (f) Security and visibility

- **Visibility is the product.** `/workspace` lists only Workspaces where the person is a member **now**, that use the app, with nothing but the Workspace name. An Organisation Admin who is in no Workspace is offered none; the Organisation screen shows them that Slack is connected, its team name, who connected it, which Workspaces use it and how many people linked (counts), and **never** a person's Current Workspace, a message or a number. Never the demo.
- **Sender proof as today:** a signed event from Slack, the linked account, the person still a member. `/workspace` gives no right; each Workspace checks the person's role again for every value.
- **Untrusted input.** The text after `/workspace` is matched only against the person's own list by number or exact name; a name two of their Workspaces share is refused with the numbers. A button press is checked against the same list.
- **Private chat only.** The answer is for the person alone (ephemeral in Slack); in a channel it shows and switches nothing.
- **Stand-ins, Guests, Contacts.** A Stand-in answers in the Prompt's own thread, so the switch never touches it. A Guest switches among the Workspaces they are in, their role there deciding what they may send. A Contact is told they have one Workspace.
- **Safeguard.** `/workspace` counts as a chat message under the Installation's existing chat message safeguard.
- **Audit.** A switch changes no data and is not logged; values keep their Audit Log lines in the Workspace they land in. Connecting, choosing and ending Slack are logged as Organisation actions (the Organisation has no log of its own; the entry goes into each of its Workspaces, as `organisation.renamed` does, by "An Organisation Admin").
- **Ending.** Disconnecting, an uninstall or a revoked token ends it for every Workspace at the next send. A person who leaves a Workspace loses it from the list at once; one who leaves the Organisation loses the link.

### (g) Phone

Chat apps are phone-first. `/workspace` fits one screen, uses the app's own buttons (Slack blocks, Telegram inline buttons, WhatsApp list or reply buttons inside the 24-hour window), shortens long names on buttons but writes them in full in the answer, and uses plain words. Your channels shows the chat account and the default Workspace as ordinary rows, to be checked at 390 and 320 wide, light and dark.

## Test cases (named in the tickets)

- `/workspace` alone, person with three Workspaces using Slack: the answer names the current one, lists the other two numbered, says how to switch; no Workspace the person is not a member of appears.
- `/workspace Club` and `/workspace 2` switch and confirm by name; a name of a Workspace the person may not use, never ticked or not existing gets the same single answer; two same-named Workspaces are refused with the numbers.
- The same cases for the Telegram command and the WhatsApp `workspace` keyword menu; in a Slack channel it shows and switches nothing.
- A person with one Workspace gets "You only have one Workspace, X." and nothing changes.

## Tickets and order

Estimates are agent time (calendar time for Claude Code, measured throughput), one pull request each.

1. Glossary terms; the new "elsewhere" answer by Organisation membership; read-only check that no Organisation has two active installations. About 1 h. First, no dependencies.
2. Migration: `organisation_id` on installations, token re-sealed under the Organisation, person-level Slack link folded from `slack_links`, refusal if two active installations ever turn up, `chat_current_workspaces`. About 4 h. **Opus review** (token handling, link folding).
3. Install by an Organisation Admin; the per-Workspace "Use Slack" switch; sending and receiving resolved through the Organisation; Organisation screen row. Needs 2. About 4 h. **Opus review** (who may connect, what an Admin sees).
4. `/workspace` for Slack as a real slash command with the `commands` scope (an Organisation Admin re-adds the app once; the panel says so); no-argument answer names the current Workspace; the plain word only as a cheap fallback. Needs 2. About 2.5 h. **Opus review** (the list and the switch).
5. Telegram and Teams: `/workspace` (current Workspace named when used alone), the Workspace named in answers, the "several" refusal ends with the hint. Needs 4. About 3 h.
6. WhatsApp: app and number move to the Organisation (migration, connection screen), account-level link, the `workspace` keyword menu (current Workspace named). About 4 h. **Opus review** (a number serving several Workspaces).
6b. WhatsApp templates with a Workspace name variable: new versions, approval wait, the Outbox state. Needs 6. About 2 h.
7. Unasked values, the Combined Prompt first line, Value Note and Quick add rules in (e). Needs 4. About 3 h.
8. User guide chapter and a release note. About 1 h.

About 25 agent hours, a day and a half if built one after the other.

## Open questions

None; the owner answered all on 2026-12-11 (see Decisions). Question 5 (two active Slack connections) does not apply.

## Out of scope

A Slack team shared by several Organisations; a WhatsApp number shared by several Organisations; channels and group chats; questions across Workspaces; moving a chat account from one person to another; moving a Workspace between Organisations (never allowed).
