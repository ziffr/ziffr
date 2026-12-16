# 0120: Where a Metric comes from and where it is used, as a flow

**Status:** draft, 2026-12-16. Nothing is built; no tickets yet. Questions for the owner are at the end.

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

- Guests, View Links, Access Keys and Personal Webhooks get no page chart; the API and MCP answer for a person's Access Key with the same cut (`GET /api/v1/metrics/{slug}/flow`, MCP `metric_flow`).
- Hidden Metrics (spec 0119) appear for the people who may open them or set the switch, marked "Hidden".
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

## Open questions for the owner

1. **Names for the whole picture:** should the Installation Admin and the Organisation Admin see names too (that would end "admins never read content"), or only kind, Workspace and count (proposed)? A person who needs the names asks the Workspace Owner, who sees them.
2. **A gap in the line:** is "a dashboard in another Workspace you cannot see" acceptable to show, so that the path stays whole? Offer pages already show counts.
3. **Direction of "comes from":** show the Source column (people asked, a Feed, a Connector) as boxes, or only the Metrics a calculated Metric reads? Proposed: both.
4. **Scope:** one Metric only (proposed), or also a whole-Workspace map later?
5. **Name:** "Where used" for the tab, "Where it comes from and where it goes" for the chart title.
