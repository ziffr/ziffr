<!-- part: Start here -->
<!-- covers: packages/core/src/actor.ts, packages/core/src/visibility.ts, packages/core/src/tokens.ts, packages/core/src/scheduled-runs.ts, packages/core/src/workspace-data.ts; terms: Workspace, Access Key, Stand-in -->
# How Ziffr is built

Here you learn where your numbers are kept, who can reach them and what Ziffr does on its own. Read it before you trust Ziffr with your company's numbers. You do not need any of it to use Ziffr.

## The big picture

People and programs come in through different doors, and every one of them reaches the same front desk, which checks who they are and what they may see or change. Behind the desk is one store with all the numbers.

```
   People in the browser    Chat and email     Programs and Feeds    AI assistants
            \                     |                    |                  /
             \                    |                    |                 /
              +-------------------+--------------------+----------------+
                                  |
                        One set of rules (the core)
                 who is asking, which Workspace, what they may do
                                  |
                       One store for all numbers
                 Metrics, values, history, dashboards, decks
```

- **The doors.** The web app; email, Slack, Telegram, Microsoft Teams and WhatsApp (a preview), where people answer Prompts; the API, through which programs and Feeds send values; and the MCP Server, which lets an AI assistant work with your numbers within what you allow.
- **The front desk.** One set of rules decides, for every request, who is asking, in which Workspace, and what they may see or do. The web app, the API and an AI assistant go through the same checks. A number hidden from you in the browser is also hidden from your programs.
- **The store.** All numbers, their history and everything built on them are in one database. Each Workspace is kept apart from every other one.

## Workspaces keep teams apart

A **Workspace** is the home of everything you track together: Metrics and values, dashboards, decks, people, looks and Connections. Only people you invite get in. One person can belong to several Workspaces, for example a bookkeeper who works for three companies, and switches between them. Nothing is shared between Workspaces, except a Metric that one Workspace of an Organisation offers to another ([Offered Metrics](16-offered-metrics.md)).

## What runs on its own

| When | What Ziffr does |
| --- | --- |
| Every morning, in the Workspace's time zone | Works through the Workflows: who to ask, remind or escalate today |
| Every few minutes | Sends waiting messages and tries again when one could not be sent |
| Every day | Condenses or deletes old values of Metrics with a Retention and, where the Installation allows it, closes and deletes ended trials and unused Workspaces |
| Every month | Sends Owners the Usage email, when something in the Workspace is unused |
| Every few hours | Looks for things worth noticing, such as two Metrics that started or stopped moving together, to offer as Heads-ups |
| When a period is complete | Takes the Closing Snapshot of dashboards set up for it |
| At its set times | Writes a Scheduled Export to files for other tools ([Scheduled Exports](27-connections-and-data.md#scheduled-exports)) |

Each message is a **Delivery**. All Deliveries are listed in the **Outbox** on the Connections page, so you can check what was sent to whom. For example, when Northwind's "Weekly numbers" Workflow asks Anna Weber for her figures, the Prompt appears there.

## Programs get only what they need

Programs never use a person's password.

| A program uses | It can |
| --- | --- |
| **Access Key**, made by a person for one purpose (such as sending values), for one Workspace, ending on a set date | Do what the key allows |
| **Feed Key** | Only record values for that Feed's Metrics. It cannot read them back |
| **Webhook**, set by an Owner or Admin so Ziffr sends signed messages about tasks and values | See only what every Member sees |
| **Personal Webhook** | See only what its person may see at that moment |

Every call a program makes is written into the **Access Log**. When Ziffr sends something outside, such as a Slack message or a dashboard behind a View Link, it sends only what that purpose needs.

## Where Ziffr runs

Ziffr can be run for you or on your own servers. Either way, Ziffr itself talks only to its database and to the mail, Slack, Telegram and Teams services you set up. A Feed that reads your CRM or data warehouse runs on your side with your credentials, so Ziffr never holds the passwords of your other systems. If you run Ziffr on your own servers, see the guide "Running Ziffr yourself".

Related: [The ideas behind Ziffr](04-concepts.md), [Connections and data](27-connections-and-data.md), [How your numbers are kept](31-how-your-numbers-are-kept.md).
