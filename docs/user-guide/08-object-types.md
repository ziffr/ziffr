<!-- part: Start here -->
<!-- covers: packages/core/src/metrics.ts, packages/core/src/dashboards.ts, packages/core/src/decks.ts, packages/core/src/snapshots.ts, packages/core/src/threads.ts, packages/core/src/sharing.ts, packages/core/src/audit-log.ts; terms: Metric, Dashboard, Widget, Deck, Snapshot, Action, Thread, Share -->
# Everything you work with

Here you find every kind of thing in Ziffr, what it is for and who may make it. Use it as a reference when a word in the app is new to you.

The examples come from Northwind, a made-up company.

## The numbers

| Thing | What it is | Who makes it |
| --- | --- | --- |
| **Metric** | A named, described number tracked over time, such as "Revenue" or "Open tickets" | Owners, Admins and Members |
| **Derived Metric** | A Metric worked out by a formula from other Metrics, such as "Gross margin" | Owners, Admins and Members (create a calculated Metric) |
| **Observation** | One value of a Metric for one period: "Revenue, November 2026: 140,351 €" | Its Submitters |
| **Breakdown** | Labelled values that split one Observation, such as revenue by country | Its Submitters, with the value |
| **Rating** | A Metric whose value is one step of a fixed Scale, such as 1 to 5 (paid plans) | Owners, Admins and Members |
| **Hierarchy** | A named tree of items with owners, such as countries in regions, with numbers for each item (Business plan) | Owners and Admins |
| **Value Note** | Words saying what is behind one period's value | Who sent the value, the Metric Owner and Editors |
| **Target Series** | Targets for individual periods, such as a monthly budget | The Metric Owner and Editors |
| **Projection** | A value expected for a future period, shown as **Planned values** and never counted as real | The Metric Owner and Editors |
| **Forecast** | A Metric's own value for a period that has not begun, where the Metric accepts future periods | Whoever may send its values |

## Seeing the numbers

| Thing | What it is | Who makes it |
| --- | --- | --- |
| **Widget** | One Metric drawn in a chosen way (a number, a line, bars, a gauge, a table) with its settings | Anyone who may create |
| **Finding** | A widget set as an editorial graphic, with a headline that states what happened, a subline, notes and a source, around one or more charts | Anyone who may create |
| **Dashboard** | A page of widgets and Findings that you arrange and share. It reads two ways: **Grid**, as arranged, and **Read**, one below the other like an article, good on a phone | Owners, Admins and Members |
| **Main dashboard** | The dashboard that Dashboards opens on for you | Each person, for themselves |
| **Snapshot** | What a dashboard showed for one week, month, quarter, half-year or year, fixed so its numbers never change: an interim one before the period is closed, then one Closing Snapshot. It can carry words of its own, such as the explanation for the board | The dashboard's owner and Editors |
| **Analysis Canvas** | A space where you drop Metrics and run analyses on them, such as a forecast or a correlation | Anyone who may create |
| **Deck** | 16:9 slides made by Ziffr from Metrics, presented in Ziffr, downloaded for PowerPoint, Keynote or Google Slides, or printed as PDF | Owners, Admins and Members |
| **Theme** | The look of everything that shows numbers: colours, fonts, logo, footer (called **App Content** on screen) | Owners and Admins |

## Getting the numbers in

| Thing | What it is | Who makes it |
| --- | --- | --- |
| **Workflow** | The path a value takes each period: ask, remind, escalate, check, approve, lock. Several Metrics can share one | Owners, Admins and Members |
| **Prompt** | The scheduled message asking for a value, such as "How many deals today?" | Ziffr, from the Workflow |
| **Connection** | A link to an outside service (email, Slack, Telegram, Teams, WhatsApp) through which Ziffr reaches people | Owners and Admins |
| **Source** | A way a Metric accepts values: form link, email, Slack, Telegram, Teams, WhatsApp (a preview), the API | The Metric Owner and Editors |
| **Feed** | A program that brings in values from another system, such as a CRM | Owners and Admins |
| **Approval** | Confirming, correcting or sending back a value: every value, or only Unusual Values, as the Workflow says | The Approvers in the Workflow |
| **Lock** | A finished period that takes no more values without the Metric Owner | The Workflow, or the Metric Owner |

## Talking about the numbers

| Thing | What it is | Who makes it |
| --- | --- | --- |
| **Question** | An Action that is done once the Assignee has answered it | Anyone who can see the value |
| **Task** | An Action that is done once the Assignee has carried it out, optionally with a due date | Anyone who can see the value |
| **Thread** | The replies between the asker and the Assignee | The people on the Action |
| **Correction** | A change to a value proposed in a Thread; it counts once the Metric Owner accepts it | The people on the Action |

## People and access

| Thing | What it is | Who makes it |
| --- | --- | --- |
| **Workspace** | One team's own space. On hosted Ziffr a new one is a Trial Workspace, and each person gets a private **Nordwind Workspace**, "Nordwind Demo", with made-up numbers and people to try things in | Anyone who signs up |
| **Owner, Admin, Member, Guest** | The Workspace Roles: what a person may do in the Workspace | Owners and Admins assign them |
| **Contact** | A person without a sign-in who sends values, such as an outside bookkeeper | Owners and Admins |
| **Invitation** | An offer to join the Workspace, by email or as a link | Owners and Admins |
| **Group** | A named set of people, such as "Management", to share with. Every Workspace also has "Everyone in the workspace" | Owners and Admins |
| **Share** | Access for a person or Group to a Metric or dashboard, as a Viewer or Editor | The owner of the thing |
| **View Link** | A link that shows one dashboard or deck to someone without a sign-in, until a set date | The owner of the dashboard or deck |
| **Stand-in** | The person asked instead of a Submitter who is Away or has not answered by the Due Date; also who decides an [Away Approver's Approval](13-workflows.md#when-the-approver-is-not-there) | The Metric Owner for Submitters; the Workflow's owner for Approvers |
| **Away** | The dates a person is not available; their Prompts go to their Stand-in | Each person, or Owners and Admins |
| **Access Key** | A secret that lets a program act for a person, for chosen actions, until a set date | Each person, for themselves |
| **Feed Key** | An Access Key that acts for a Feed instead of a person | Owners and Admins |

## Keeping track

| Thing | What it is | Who sees it |
| --- | --- | --- |
| **Version** | A saved state of something people build, with its author and time, which you can restore | Whoever may see the thing |
| **Superseded Value** | An earlier value, kept when it was replaced or corrected | Whoever may see the Metric |
| **Outbox** | Every message Ziffr sent, where it went and whether it arrived | On the Connections page |
| **Changes** | What happened recently in the Workspace | Everyone in the Workspace |
| **Alert** | A message to you when a Metric's value crosses a level you chose | Each person, for themselves |
| **Heads-up** | Something Ziffr noticed in Metrics you may see, such as two that started moving together | You |
| **Scheduled Export** | Chosen Metrics written to files on a schedule, for another tool to load | Owners and Admins |
| **Audit Log** | Who changed who may see or do what, and decisions taken on numbers. Nobody can change it; it is kept two years unless the Installation sets otherwise | Owners and Admins |
| **Access Log** | Every call a program made with an Access Key | Owners and Admins, and each person for their own keys |

Related: [The ideas behind Ziffr](04-concepts.md), [Words in Ziffr](90-words-in-ziffr.md).
