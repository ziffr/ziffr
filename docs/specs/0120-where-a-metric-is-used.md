# 0120: Where a Metric comes from and where it is used, as a flow

> **2026-12-29:** the owner removed every "signed in recently" requirement, together with the second factor. The current session is enough; where this spec asks for a recent sign-in or a code, read that. Role checks, typed names, rate limits and audit lines stay.

**Status:** approved, 2026-12-22 (drafted 2026-12-16). The owner's answers are at the end.

## Why

Today you cannot see what depends on a Metric. Before you archive, delete, hide (spec 0119) or change a Metric you have to open every dashboard, deck and calculated Metric and look. Offers show a count of uses per target (`offers-section.tsx`) and the Usage page counts unused things, but nothing draws the whole path. The owner asked for a chart of one Metric: where its numbers come from, and in which calculated Metrics, dashboards and widgets, analyses and decks it is used, flowing from left to right.

## Words

`GLOSSARY.md` has **Comes From** (what a Starter Kit says of each of its numbers) and lists _Avoid_ "lineage" for it, so the word "lineage" is not used. The new view is called **Where used**, with the chart title "Where it comes from and where it goes". A glossary entry **Where used** is written in ticket 1. It is not a Source (the way a value arrives), not Comes From, and not the Formula Tree (one calculated Metric's formula drawn as boxes).

## What the chart shows

Columns, left to right, for one Metric in the middle:

1. **Where its numbers come from:** how values arrive (asked of people, a Feed, a Connector, an Import, an Access Key, a Personal Webhook, a Workflow), and, for a calculated Metric, the Metrics it is calculated from, each of which can be opened one step further back (its own inputs). Offered numbers show the offering Workspace.
2. **The Metric.**
3. **Calculated Metrics** that read it, one step at a time, up to 4 steps.
4. **Where it is shown:** dashboards with the widgets that draw it (and the widgets of calculated Metrics that read it), saved analyses and analyses pinned as widgets, Alerts, Takeaways and Heads-ups on it.
5. **Decks** that draw it, directly or through a dashboard or analysis, and **Offers** with the target Workspace's name.

A line joins each pair, and a click opens the thing. The chart stays within what is useful: at most 4 steps either way and 200 boxes; past that it says "and 37 more" with a link to the list.

## Who may see what (the product's centre, AGENTS.md rule 3)

**Two steps, so the path is never broken.** Owner idea, 2026-12-16: a role no person can hold finds everything; people are shown their part.

1. **Gathering (a Lineage Reader).** A new kind of acting party beside the Feed, Webhook and Recipient actors (`packages/core/src/actor.ts`): `LineageReader`. No sign-in, Access Key, role or invitation can ever produce one; only the core function `gatherFlow(metricId)` builds it, and only `metricFlow` calls that. It reads formulas, widgets, decks, analyses, Alerts and Offers across all Workspaces of the Organisation and returns the complete graph, in memory, once per request. Nothing is stored (no table, no cache), and its output never leaves the core.
2. **Showing (the viewer's part).** `metricFlow(actor, metricId)`, Actor first, cuts the graph to the person (the same rules as everywhere: Shares, Groups, Workspace, Offers) before anything is returned. Nothing is cut in the browser.

What a person gets, by what they may see of each box:

| The person may see the box | They get |
|---|---|
| Yes | Its name, kind and a link. |
| No, in their own Workspace | A grey box with its kind only ("a dashboard", "a deck"), no name, no id, no link. It stays in the line, so the path from Metric to its end is whole. |
| No, in another Workspace | A grey box "in another Workspace", kind only, plus the target's name only where an Offer already names it to them. |
| In another Organisation | Nothing: Workspaces of other Organisations are never gathered. |

So everyone sees the full shape of the path ("this Metric reaches a deck through two calculated Metrics and a dashboard of another Workspace") and names only where they may. A run of boxes the person may not see is shown as one box with a count ("3 more you cannot see"). The Offer page already tells the source a count of target uses.

**Whole picture for the people who run things.** An Installation Admin and an Organisation Admin may ask for the same chart with every box shown by kind, Workspace name and count, but never the name of a Metric, dashboard, deck or person, because they hold no content today (glossary: Installation Admin, Organisation Admin; owner decision of 2026-12-13). It is the same function with a different cut, `shape: "structure"`. It needs a sign-in from the last 10 minutes, and every ask is in the Audit Log of the Organisation, so the access is visible. Names for them would change that decision (question 1).

Other rules:

- Guests, View Links, Access Keys and Personal Webhooks get no page chart; the API and MCP answer for a person's Access Key with the same cut (`GET /api/v1/metrics/{slug}/flow`, MCP `metric_flow`), except that a key is sent no Access Key names, no offered inputs and no Workspace an Offer goes to (neither on the Offer box nor on boxes in that Workspace): those are a kind and a count. Keys are paced per key, apart from their creator's page (429 `rate_limited`).
- Hidden Metrics (spec 0119) appear only for the people who may see them; being a Workspace Owner is not enough. They are marked "Hidden".
- Other people's analysis canvases are left out entirely. Personal Webhooks record no values and unstored Takeaways get no box.
- A widget that draws by Tag or "all" joins only the Metrics the person sees. A Workspace is named only on what is reached through an Offer the person is told about. An Offer nobody stands behind is not shown.
- The search stops four steps past the shown limit and says there is more (`truncated`); each person may ask 30 times a minute.
- A static test fails if anything but `metricFlow` imports `gatherFlow`, and a test fails if the browser payload holds the name of a box the person may not see.

## How it is built

- The uses are found from what is stored today: formulas (`formula`, `offered_inputs`), widgets (`widgetMetricIds`), decks (`deckMetricIds`), saved analyses, Alerts, Offers. No new table. If a read proves too slow for a big Workspace, an index per kind is a separate ticket, not part of this.
- The result is a list of nodes and edges (`{ id, kind, name, column, count }`), bounded as above, with its own `*.db.test.ts`.
- The drawing is an SVG chart with columns, no library, theme tokens for colour, readable in light and dark (`packages/design-tokens`).
- **On a phone** the columns stack as an indented list, top to bottom, each box 44 px high, no sideways scroll of the page (`docs/guides/phone-screens.md`). Give the page its Route Tier.
- Where it sits: a tab "Where used" on the Metric page, and a link "See what depends on it" in the refusals of archive, delete and hide (spec 0119), so the chart answers the question people have at that moment.

## Tests to write

- Core: `gatherFlow` returns the whole graph across the Workspaces of one Organisation and nothing of another; a Metric used by a calculated Metric, a dashboard widget, a saved analysis, a pinned analysis, a deck and an Offer yields one box each in the right column; a calculated Metric over it two steps on; the step and box limits.
- Visibility: a viewer keeps a grey, nameless box where they may not see, and the line stays joined; a Member without a Share to a deck sees "1 more you cannot see" and nothing else of it; a Guest, an Access Key without the Metric and a View Link get nothing; an offered use names only the target Workspace; the `structure` cut holds no name, needs a recent sign-in and is in the Audit Log.
- API and MCP return the same as the page.

## Order of tickets (to be opened)

1. Core `gatherFlow`, `LineageReader`, `metricFlow`, glossary entry, tests (no screen). Gets the security review, since it reads across Workspaces.
2. The chart on the Metric page, desktop and phone.
3. The `structure` view for admins; links from archive, delete and hide refusals; API and MCP; user guide chapter; release note.

## Decided by the owner, 2026-12-22

1. **Admins:** the whole picture shows kind, Workspace name and count, never a content name.
2. **Gaps:** a thing the person may not see stays as a grey, nameless box, so the path is whole.
3. **Comes from:** both the ways values arrive and the Metrics a calculated Metric reads.
4. **Scope:** one Metric only.
5. **Names:** the tab is "Where used", the chart title "Where it comes from and where it goes".

2026-12-22, later:

6. **Other people's Alerts** are left out entirely, in every view: no box, no count, no line. Only your own Alerts in the Workspace you are looking from are on your chart: your own Alert in another Workspace would be a box that says an Offer went there. A grey box for them told a Workspace that offers a Metric how many Alerts the receiver had set on it. This replaces what answer 2 said of them.
7. **Grey boxes and Offers:** a grey box is never fed both by an Offered Metric the reader is told the Offer of and by one they are not. It is split, one box for each way in, and so is what they feed, also across later Offers, so a shared box cannot show where the second was offered. A half that is then more than 4 steps on is left out: the list names its Metrics only, without a Workspace, and drops everything else uncounted, so it cannot show that a shorter way exists. Copies of one box that end up alike are one box, counted once. On the way up, a line from a Metric of your Workspace into another Workspace's Metric needs that Offer told to you; a Metric that then no longer leads to yours is left out altogether. On the way down the same holds: a way that leaves your Workspace by an Offer you are not told of does not lead back into it, so nothing of your own reached only that way is drawn, listed, counted or named among a Dashboard's widgets. Steps, up and down, and what is past 4 of them, are counted over the ways you are shown only. A grey box in another Workspace is named only when every Offer behind the lines drawn into it is one the reader is told about.

## Checked against `main`, 2026-12-22

- Spec 0119 (hidden from lists) is built; the "Hidden" mark applies.
- A widget by Tag (`tag-widgets.ts`) holds no Metric ids, so `widgetMetricIds` finds nothing in it. A dashboard with a widget whose Tag the Metric carries draws the Metric and is a use.
- Widgets added since (Ratings, Goals, streak, variance table, overdue board, what changed) count like any other; ticket 1 checks for each how it names its Metrics, including those that name none and draw all that match.
- A person's pins on Home are their own and are not shown.
