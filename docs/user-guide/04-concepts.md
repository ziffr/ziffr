<!-- part: Start here -->
<!-- covers: packages/core/src/periods.ts, packages/core/src/workflows.ts, packages/core/src/sharing.ts, packages/core/src/visibility.ts, packages/core/src/retention-rules.ts, packages/core/src/threads.ts, packages/core/src/submissions.ts; terms: Metric, Period, Submitter, Prompt, Share, Thread, Retention -->
# The ideas behind Ziffr

This chapter explains the few ideas that make every screen make sense. Read it before you set up your first numbers, or when a word on screen is new to you.

The examples come from Northwind, a made-up company whose numbers include Revenue, Cost and Open tickets.

## A number is described before it is collected

Every number you track is a **Metric**. Before anyone sends a value, you describe it:

| You say | Example for Revenue |
| --- | --- |
| Name and meaning | Revenue: what we invoiced |
| Unit | Euros |
| How often it is counted | Daily, weekly, monthly, quarterly or yearly; here monthly |
| What a good value is | At least 147,896 € |
| Who is responsible | The **Metric Owner** |

That work is why the numbers can be trusted: everyone reads "Revenue" the same way.

Most Metrics take numbers. A **Rating** takes one step of a fixed Scale instead, such as 1 to 5, and is part of the paid plans ([A Rating](10-metrics.md#a-rating-steps-instead-of-a-number)). On a Business plan, a **Hierarchy** repeats a number for every item of a tree, such as countries in regions, and adds it up ([Hierarchies](15-hierarchies.md)).

A number can also be worked out from other Metrics, such as Gross margin from revenue and cost. That is a **Derived Metric**: nobody sends it in, Ziffr calculates it. The demo has some. To make one, create a calculated Metric ([Calculated from other Metrics](12-managing-metrics.md#calculated-from-other-metrics)).

## Every value belongs to a period

One value of a Metric for one period is an **Observation**, for example "Revenue, November 2026: 140,351 €".

| Word | Meaning |
| --- | --- |
| **Breakdown** | A split of a value, such as revenue by country (Germany, Austria and so on) |
| **Target Series** | A target for each period, like a budget per month |
| **Projections** | Values expected for coming periods, shown as **Planned values** |
| **Forecast** | A Metric's own value for a period that has not begun, on Metrics set to accept it. It is marked until the real value replaces it ([Forecasts](10-metrics.md#forecasts-values-for-periods-still-to-come)) |

If a second value arrives for the same period, **How a period's value is made** (the **In-period Aggregation**) decides what the period holds, its **Period Figure**. The new value replaces the old one, the two are added up, the average, lowest or highest of them counts, both are kept, or the second one is refused.

When you look at a longer period, the **Aggregation** decides how values combine: revenue is added up, a satisfaction score is averaged, a bank balance takes the last value. A monthly Metric can be shown by quarter, half-year or year. The longer period is its **Display Period**, and the one still running is marked "to date".

## Someone gives each value

The people who send values are **Submitters**: a Member of the team, a Guest, a **Contact** who never signs in (such as a bookkeeper), or a **Feed**, a program that reads another system. Where a Metric gets its Feed, Owners and Admins are offered a **ready-made template** for that program ([Metrics](10-metrics.md)).

Values arrive through a **Source**: the personal form link, email, Slack, Telegram, Microsoft Teams, WhatsApp (a preview) or the API. Which ones a Metric accepts is set on the Metric. Ziffr knows who may send which number: a **Token** links one Submitter to one Metric. You never see it; you just answer the message you got.

## Ziffr asks, reminds and checks

A **Workflow** is the path a Metric's value takes each period, for example "Monthly finance close". Several Metrics can share one, and its owner can close a period for all of them at once, which locks them.

1. **Ask.** When the period ends, Ziffr sends each Submitter a **Prompt**, such as "What was revenue in November?".
2. **Remind.** Before the **Due Date**, counted in working days, Ziffr reminds whoever has not answered.
3. **Escalate.** If the value is still missing, an **Escalation** asks the person's **Stand-in** or tells the Metric Owner. Someone who is **Away** is skipped and their Stand-in is asked.
4. **Check.** A value that changes much more than usual, or falls outside its target, is an **Unusual Value** and can need **Approval**. The Approver confirms it, proposes a **Correction**, or sends it back with a comment. A value outside the Metric's **Accepted values** (the range it can hold at all) needs Approval too. Until approved, a value is marked as not approved yet and counts in no total or calculation.
5. **Lock.** A period can be **Locked**, by the Workflow or by hand. A late value or correction then waits as a proposed Correction until the Metric Owner accepts or declines it. Only the Metric Owner unlocks a period, with a reason.

See [Workflows and approvals](13-workflows.md) to set one up.

## Good and bad are defined

| Word | Meaning |
| --- | --- |
| **Target Range** | The band values should stay within |
| **Polarity** | Whether higher is better (revenue), lower is better (cost), or closer to the target is better (stock level) |
| **Attainment** | How far a value reaches its target, in percent. Higher is always better. It is worked out by ratio or by distance to the target |
| **Comparison** | The latest value against the previous period, or the same time last week, month, quarter, half-year or year, as a difference and in percent |

From these, Ziffr colours values green or red and spots Unusual Values.

## Everyone sees what was shared with them

| **Workspace Role** | Can do |
| --- | --- |
| **Owner** | Manage the Workspace, its settings, people and billing |
| **Admin** | The same as an Owner, except billing and removing Owners |
| **Member** | Create and share Metrics, dashboards and decks |
| **Guest** | See only what is shared with them, answer questions and send values. Creates nothing |

A **Share** gives a Metric or dashboard to a person or a **Group** (such as Management or Sales). A **Viewer** can look. An **Editor** can also change things. Sharing a dashboard also lets people see every Metric on it. A **View Link** shows one dashboard or deck to someone outside the team: no sign-in, it ends on a set date, and you can revoke it. See [Working together](09-working-together.md).

## Nothing is lost

- A replaced or corrected value is kept as a **Superseded Value**.
- Widgets, dashboards, decks and Metric descriptions keep their **Versions**, so you can go back.
- A dashboard's **Snapshot** keeps what it showed at the end of a week, month, quarter, half-year or year, so last quarter's meeting numbers never change.
- The **Audit Log** records who changed who may see or do what, and decisions taken on numbers. Nobody can change it.

## A note says why

A **Value Note** is a few words on one period of a number: what is behind it. Write one with the value or later; whoever sees the value can read it. Ziffr can ask for one (**Ask for a note**). See [Value Notes](10-metrics.md#value-notes).

## Questions stay with the number

When a number raises a question, start an **Action** on that value: a **Question** ("Why is cost so high this month?") or a **Task** ("Renegotiate the shipping rate"). The **Assignee** answers in the action's **Thread**, in Ziffr or by email, Slack, Telegram or Teams. If the value was wrong, the answer can propose a Correction, which counts once the Metric Owner accepts it. See [Actions](14-actions.md).

Related: [Everything you work with](08-object-types.md), [How Ziffr is built](05-how-ziffr-works.md), [Words in Ziffr](90-words-in-ziffr.md).
