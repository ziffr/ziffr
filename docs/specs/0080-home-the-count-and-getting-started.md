# 0080 Home, the count and getting started: one place for what needs you

**Status:** draft; Home and the menu for release 0.24, getting started and messages after it. **Tracking:** #1668, with one issue per ticket (#1669 to #1686).

It adds screens and flows to the redesign of [spec 0079](0079-redesign-on-shadcn.md), and changes some of its tickets. Words in capitals are those of the [glossary](../../GLOSSARY.md).

## Problem Statement

Ziffr has no place that answers "what needs me now". The home page is a dashboard, and what waits for a person is spread over the Schedule and its count, the Metric page, Analyze, and bars and cards for getting started. The one counted signal sits on the Schedule, which is for planning. Getting started asks more than it needs, a person who is invited does not land on the numbers they are asked for, and a reminder does not say all that is still open.

## Solution

- **Home**, a new screen at the address Ziffr opens on: what waits for you, with buttons; your key numbers; things worth a look; and the one next step while getting started.
- **One count**, on Home, of what waits for you. Nothing else is counted.
- The **Schedule** keeps planning and following up: Days, Asked by me and Timeline.
- A menu with Home first, Packs in the Workspace group, and a shorter dashboard header.
- Shorter getting started, and messages that say everything that is open.

## Decisions (owner, 1 December 2026)

1. Home is the one counted place. The Schedule is narrowed to Days, Asked by me and Timeline. There is no separate page for what needs attention.
2. The count moves from the Schedule to Home and counts only **Waiting for you**. A Question that was answered, to close or reply to, is one of those items, not a count of its own.
3. Home shows **Key numbers**: up to six Metrics the person is responsible for (their Metric Owner), otherwise the six most recently updated they may see.
4. "Home dashboard" becomes **Main dashboard**, set with "Set as main dashboard". Entering Dashboards opens it.
5. **Packs** is a row of the sidebar's Workspace group for Owners and Admins, and for Members who have the Packs row today (My Packs on). Nobody loses access or a menu entry. "From a Pack…" is offered in New metric and New dashboard.
6. The phone tab bar is Home, Dashboards, Metrics, Search, More, with the Schedule first in More.
7. The dashboard header is Share, Present, Edit and More.
8. Heads-ups move to Home's **Worth a look**, uncounted. Analyze keeps a plain link.
9. Decisions 1 to 8 ship in 0.24, through new tickets and re-scoped tickets of spec 0079. Of its ticket 15, only the invitation page and Packs are done in 0.24.
10. In 0.24: Home with its next-step card; the row buttons for giving values and approving; Dismiss in Worth a look; a Due or Late chip and open actions on the Metrics list. Everything else comes after.
11. "Set it up" sends the colleague's first request at once, with a test to yourself first. This replaces the rule that a first value of your own comes before colleagues are asked. **The lock on invitations in a Trial Workspace stays** until it is shown that the protection it gives is kept another way (see below).
12. First Steps asks only "my team or just me" and the Workspace name, in place of the profile questions.
13. Invited people are told who invited them, skip any "Join a trial" step and land on Home with their numbers waiting. The Setup Guide becomes Home's next-step card.
14. The next-step card replaces the guided tour widget and the page that resumes First Steps.
15. Reminders list every open number with a form link. Approvals are sent as one message per approver.
16. Question and approval links that work signed out are **not part of the redesign**. A security review of their design comes before any build, and they are built only if it passes.

## Home

Desktop, 1280 wide with the sidebar. Under 1024 wide the regions form one column in the order of their numbers. A section with nothing in it is not drawn.

```
Home
Tuesday, 1 December                                    (no buttons in the header)

[1  Next step card, only until getting started is done                          ]

2  Waiting for you  (count)                        | 4  Worth a look
   APPROVAL    Revenue, November: 147,200 €        |    * Win rate missed its target   [Look] [Dismiss]
               from Ben Ortiz, 12 % above usual    |    * Churn reached your limit     [Look] [Dismiss]
               Due today          [Approve]  (...) |    * A Heads-up                   [Look] [Not useful]
   VALUES      2 numbers for November: Pipeline    |
               value, Win rate                     | 5  Key numbers
               Due 4 Dec        [Give both]  (...) |    Numbers you are responsible for
   QUESTION    Ben answered your question          |    Metric  Latest  Target  Change  Trend
                        [Close or reply]     (...) |    ...up to six rows...
                                                   |    All Metrics
3  Stuck with others                               |
```

The sample names are made up.

**Waiting for you** is counted.

- A row has the kind in small capitals, a title, when it is due, one main button and a menu with "Open".
- It holds what is the person's own to do, as on the Schedule: values, Approvals, Tasks and Questions that are overdue or open, and answered Questions they asked, to close or reply to. While someone is Away, the item is on their Stand-in's Home.
- Values due together are one row. The count counts things, not rows: seven numbers asked for count seven.
- **Give all N** (**Give both** for two) opens the combined form with only those numbers.
- **Approve** approves on the row, which then reads "Approved". "Send back" and "Correct the value" are in the menu and open the Approval page. See the open question on Undo.
- "Close or reply" opens the Action page, which has a back link "Home".
- In 0.24 only giving values and approving have their own action; every other row's button opens the screen where it is done.
- With nothing in any section: "Nothing needs you now. Your next ask is on 1 January." and a link "Open Schedule".

**Stuck with others** (after 0.24) is for Owners and Admins, with the line "On numbers you are responsible for": who, what and how late, for items late or due today, with **Ask again**, which then reads "Asked just now" and rests for ten minutes. After five rows, "See all in Schedule" leads to Asked by me. It is not counted.

**Worth a look** is not counted: an icon, a sentence, **Look**, and **Dismiss** ("Not useful" for a Heads-up). It holds missed targets of Metrics the person is Metric Owner of, their own Alerts that fired, and their Heads-ups. Dismissing changes only that person's view.

**Key numbers** is a small table of at most six rows: Metric, latest value with the same status chip as the Metric page, target, change, a trend line. A row opens the Metric; "All Metrics" is below. A person who is Metric Owner of none sees the six most recently updated Metrics they may see, headed "Recently updated".

**Phone** (390 and 320 wide, 16 px at the sides, buttons at least 44 px): the top bar has the Workspace switcher and the person; a waiting row stacks kind and due date, a title of at most two lines and a button over the full width; Key numbers are cards; the tab bar carries the count on Home.

### The next-step card

One card, above everything, with the one next thing to do, until getting started is done. In 0.24 it shows, from what Ziffr already knows, an Owner's open First Steps step, and in the demo the next step of the guided tour, so that the tour widget can go. After 0.24 it also says:

| Who | The card says | Buttons |
|---|---|---|
| Lead, waiting | "Waiting for Rio's first number". "Asked by email just now. You will see it here when it arrives." | Ask again, Invite someone else |
| Lead, arrived | "Rio's first number arrived: Deals won 3" | Open Deals won, Done (hides the card for good) |
| Alone | "Next ask: 1 January by email". "Ziffr will ask you then. Give a number now if you have one." | Give a number, Done |
| Invited, after the first value | "How should we ask you next month?" Email, Slack or Telegram; then "About you" | Save, Keep email; Fill in, Skip |

On a phone it is full width with stacked buttons.

## Menu, Packs and dashboards

```
Sidebar                      Phone tab bar:  Home (count) | Dashboards | Metrics | Search | More
  Search
  Home (count)               More
  Dashboards                   Schedule
    pinned dashboards          Decks
  Metrics                      Analyze
  Schedule                     ----
  Decks                        Members and Groups, Workflows, Connectors, Packs, Settings
  Analyze                      ----
  Workspace                    Help and the person's menu
    Members and Groups
    Workflows
    Connectors
    Packs
    Settings
  Help and the person's menu
```

Guests keep seeing only what they see today. After 0.24 the Workspace switcher shows a dot and a count when another Workspace has items waiting, and lists each with its count.

**Packs** has the breadcrumb "Workspace > Packs"; its content is unchanged. Whoever reaches it through Settings today (a Member with My Packs off, the demo) keeps that entry. Old links keep working; a new address for the page is #1460's.

**Dashboards.** Entering Dashboards opens the Main dashboard, whose header has its name and a link "All dashboards". Without one, the list opens. With no dashboard at all: "No dashboards yet. Dashboards show numbers side by side. Start from a Pack or build one." with **New dashboard** and **From a Pack…**.

```
Looking:  Name   All dashboards                     [Share] [Present] [Edit] [...]
          ... = Grid / Read, Snapshots, Set as main dashboard, Pin to sidebar, Make a deck…,
                Save as template, Who can see this, View links…, Theme…, Versions
Editing:  [Add widget] [Done]
```

Each person sees only the entries they have today.

## Schedule

Subtitle "What is coming, and what you asked of others". Three views: **Days** (opens first), **Asked by me**, **Timeline**. The To do view goes once Home holds what it holds.

- **Days:** a switch List, Week, Month; one row of chips All, Values, Approvals, Tasks, Questions (scrolls sideways on a phone); items grouped by date, today's marked "on Home". "Add to your calendar" is folded at the bottom. Empty: "Nothing in the next 14 days." and "Show the next 3 months".
- **Asked by me:** Open, then Done. A row has the person, the item and its state; an open row has "Close" where it can be closed, and after 0.24 "Ask again".
- **Timeline:** unchanged.

The Metrics list shows **Due {date}** or **Late** on a Metric that awaits a value, and how many of its Questions and Tasks are open.

## Getting started (after 0.24, except the invitation page)

```
1  Who will use this?       [My team: You ask others for numbers and see them together.]
                            [Just me: You keep your own numbers.]          (pick one to continue)
2  Name your Workspace      "Sara's team" or "Sara's numbers"
                            Currency €, months start on the 1st. Change
3  Start with a set of numbers
                            search; three suggested sets; All sets; Start empty
   then the guided set-up as today, ending in
   [x] Send me a test of Rio's email first          [Set up and ask Rio Park]
4  "Sales is set up": what was made, "Rio Park was asked just now by email. You also got a test copy."
                            [Go to Home]   Give a number yourself
```

- A lead's own first value is offered, not required. The end screen shows no locked rows.
- **Invited people.** The invitation page (0.24) says who invited the person. Later it also says how many numbers they are asked for ("Sara Lind invited you to give 7 numbers a month. Sign in with this email to see them."), with the email filled in and "Send sign-in link". What [spec 0040](0040-team-trials.md) says an invited person is told about a trial stays on that page. After sign-in they land on Home, subtitle "Welcome to Acme Sales", with "7 numbers for November" and **Give all 7** waiting.
- The Setup Guide no longer opens by itself, and the page that resumes First Steps goes: Home's next-step card says what is next.

These change [spec 0067](0067-first-steps.md), [spec 0068](0068-guided-pack-set-up.md) and [spec 0052](0052-getting-started-and-the-setup-guide.md) where they differ.

### The lock on invitations in a trial

Today a Trial Workspace can invite nobody until an Owner or Admin has recorded a value of their own (not one from a Feed or an Import); the core refuses, and so does the database. Invitation email is the one message a trial sends to an address nobody has proved ([ADR 0015](../adr/0015-trials-only-on-hosted-ziffr-and-open-to-a-team.md)). The lock raises the cost of using trial sign-ups to send email to strangers, which protects those people and ziffr.net's standing as a sender. It works beside the other Trial Limits.

So decision 11 applies where the colleague can be reached. In a Trial Workspace whose invitations are locked, the steps stay as today. Removing the lock is its own ticket (#1685): blocked until another way of keeping the same protection is written down and agreed (the wireframes assume at least a cap of five people asked and a test to yourself first), and reviewed for security before and after the build.

## Messages (after 0.24)

**Reminder**, one per person, only if something is still open:

```
Subject: Reminder: 3 numbers due 4 Dec for Acme Sales
Hi Rio, these are still open:
1. ...
Reply with one line for each, such as "1: 45".
[Give them in one form]
You are asked by Sara Lind for Acme Sales. Stop being asked by email
```

**Approvals**, one per approver per run:

```
From: Ziffr for Acme Sales
Subject: 3 values to approve for Acme Sales
Hi Sara, these values wait for you:
1. Revenue, November: 147,200 € from Ben Ortiz (12 % above usual)
Reply "approve all", or one line for each, such as "1 approve" or "2 send back: please check the refund".
[Approve on one page]
```

The confirmation names values, never ids: "Approved: 1, 3. Sent back to Ben: 2." Slack and Telegram say the same in a short form. No new channels.

## Implementation Decisions

- Home is "/" and has a Route Tier. It follows the templates, tokens and phone guide of spec 0079.
- Home, its count and the menu's count come from one core operation that takes the Actor first, so they cannot disagree. It uses the Schedule's loaders and the Metric page's status rule.
- **Every new read that depends on who is asking** (Waiting for you, Key numbers, Worth a look, the Metrics list's chips, the inviter on the invitation page, Stuck with others, counts per Workspace) goes through the core with the Actor first (the invitation page with its token), shows only what the person may already see, sends the browser only what is drawn, and has a database test. Its ticket says it needs a security review. This is the exception to decision 5 of spec 0079.
- A dismissal in Worth a look is the person's own. If it is stored, a new migration adds it and the demo's rules classify it.
- Sending, replying by message and joining keep the existing limits and unsubscribe rules.

## Testing Decisions

Database tests for each new read: what a Member, a Guest and a person who lost access get; Away and Stand-in. A test that Home's count equals the menu's and equals what Waiting for you lists. Each changed screen is looked at at 1440, 390 and 320, light and dark, and the user guide says what it shows.

## Tickets

In build order. "0079" tickets are re-scoped tickets of spec 0079, with a comment on each.

**Release 0.24**

| Ticket | Issue | Needs | Security review |
|---|---|---|---|
| 1 Packs in the Workspace group | #1669 | | |
| 0079 ticket 8: Metrics, with "From a Pack…" | #1639 | | |
| 0079 ticket 9: dashboards, new header, Main dashboard, "From a Pack…" | #1640 | | |
| 2 Home: Waiting for you and the next-step card; tour widget goes | #1670 | #1640 | yes |
| 3 Menu: Home with the count, new order, phone tab bar | #1671 | #1670 | |
| 4 Home: Give all, Approve in place | #1672 | #1670 | yes |
| 5 Home: Key numbers | #1673 | #1670 | yes |
| 6 Home: Worth a look, Dismiss, Heads-ups | #1674 | #1670 | yes |
| 7 Metrics list: Due or Late, open actions | #1675 | #1639 | yes |
| 8 Invitation page says who invited you | #1676 | | yes |
| 0079 ticket 10: Schedule (Days, Asked by me, Timeline), back link on the Action page, recording | #1641 | #1670 | |
| 0079 ticket 13: Workflows and Analyze, the Heads-ups link | #1644 | #1674 for the link | |
| 0079 ticket 15: only the invitation page and Packs | #1646 | #1669, #1676 | |

0079 tickets 11, 12 and 14 (#1642, #1643, #1645) do not change.

**After 0.24**

| Ticket | Issue | Needs | Security review |
|---|---|---|---|
| 9 Home: Reply and Mark done in place | #1677 | #1672 | |
| 10 Home: Stuck with others, Ask again | #1678 | #1670, #1641 | yes |
| 11 Counts for other Workspaces in the switcher | #1679 | #1671 | yes |
| 12 First Steps: two questions, then a set; no resume page | #1680 | #1670 | |
| 13 "Set it up" asks the colleague at once | #1681 | #1680 | yes |
| 14 Invited people land on Home; Setup Guide becomes the card | #1682 | #1670, #1676 | yes |
| 15 Reminders list every open number | #1683 | | yes |
| 16 Approvals: one message per approver, answered by reply | #1684 | | yes |
| 17 Remove the lock on trial invitations (blocked) | #1685 | #1681, an agreed replacement | yes |
| 18 Signed-out question and approval links (blocked) | #1686 | a passed review of the design | yes, first |

Waiting, with no ticket yet: handing an item on or declining it; snoozing something in Worth a look; a weekly message for leads.

#1670 covers what #1135 ([spec 0055](0055-one-app-for-phone-and-desktop.md), the phone's first screen) asks for.

## Out of Scope

New channels; new permissions or any change to who can see or do something; a phone-only version.

## Open Questions

- **Undo after Approve** (#1672). The wireframe offers Undo for ten seconds. Ziffr has no operation that takes an approval back. Either the decision is sent only after the ten seconds, or there is no Undo and the row leads to the existing way of correcting a value.
- **The count** (#1670). One wireframe shows 3 beside three rows of which one holds two numbers. This spec counts things, so that example counts 4.
- **The demo's tour** (#1670). The widget is the demo's tour, for visitors who may create and for the demo's Guest. The card has to lead through both before the widget goes.
- **Held screens** (0079 ticket 16, #1647). With sign-in, First Steps, set-up and the Setup Guide held, its check cannot be emptied in 0.24: either they stay on the list or ticket 16 waits for them.
- **Done in Asked by me** (#1641). The wireframe heads it "Done in the last 30 days"; older ones must stay reachable.
- **Analyze's link** (#1644, #1674). Everything one can do with a Heads-up today stays reachable from Home.
