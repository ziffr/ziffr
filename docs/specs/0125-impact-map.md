# 0125: Impact Map: which Metrics contribute to which

**Status:** draft, 2026-12-18. Nothing is built; no tickets yet. **Tracking issue:** to be opened with the first ticket. The owner asked for it on 2026-12-18 with a picture of a German strategy map (a layered diagram of boxes with a status dot, arrows going up from the Metrics people can move to the ones management watches). Decided by the owner: a Metric may contribute to several others (a graph, not a tree); the map is a dashboard of its own, with its own look; Offered Metrics may take part. The name was settled by the owner on 2026-12-18: **Impact Map** (not Strategy Map, which suits only large businesses; not Dependency Map, which Where used, spec 0120, already is; not Goal tree, as Goal means a Rating). The three open questions were answered the same day (see the end).

## Why

A business watches a few top numbers (EBIT) and moves many small ones (new customers). Today Ziffr shows each Metric on its own: nobody can see that "# Neukunden" is why "# Kunden" is red, which is why "Umsatz" is red, which is why the Deckungsbeitrag is yellow. Strategy maps and driver trees are how managers talk about this, and they answer "where do I look when the top number is bad?".

## What exists

- **Attainment** gives every Metric with a Target a status (the dot in the picture); a Rating gives the same through the tone of its Step (spec 0122).
- **Derived Metric** and the **Formula Tree** show how a number is calculated, exactly. They cover only arithmetic.
- **Takeaways and Heads-ups** say which Metrics have moved together, estimated, never as intent.
- **Where used** (spec 0120, draft) draws what depends on one Metric: calculations, dashboards, decks. It shows what is, not what a person intends.
- **Tags** group Metrics, with no structure. **Breakdown** rows may have parents, but only inside one value.
- **Hide from lists** is the model for a display setting that is never a permission.

## Words

`Driver` is taken (an Analysis term), and "parent", "child" and "roll-up" imply that values add up, which this does not. The words, chosen by the owner and written into `GLOSSARY.md` in ticket 1:

- **Impact Link**: a statement by a person that one Metric **contributes to** another ("Neukunden contributes to Kunden"). It carries no number, no formula and no permission.
- **Impact Map**: a dashboard of its own that draws Impact Links as boxes and arrows.

Not a Derived Metric (a formula), not a Total (adds parts), not a Driver (found by an Analysis), not a Share.

## The proposal

### 1. Impact Links

- A link goes from a **contributing** Metric to the Metric it **contributes to**. A Metric may have several of either: the links form a directed graph. **No cycles** (a link that would close one is refused, with the path named).
- Where a Derived Metric uses another as an input, the arrow is drawn on the map **automatically** and marked "calculated"; nobody enters it twice. A person-made link between the same two Metrics is not needed and is refused as a duplicate.
- A link is stored in the Workspace that holds the Metric it contributes to (an Offered Metric can only be the contributing end, see section 4). At most 12 links in and 12 out per Metric, and a set number per Workspace, so a map stays readable.
- Created, changed and removed through `packages/core` operations that take the Actor first, written to the Audit Log, available to the API and MCP.

### 2. Who may make and see a link

- **Making or removing a link** needs the right to see **both** Metrics, and to edit the **contributing** Metric (its owner or an Editor): you declare what your own number feeds, you do not attach yourself to a number you cannot change. A Workspace Owner or Admin may remove any link, never read through one.
- **Seeing a link:** only where the person may see **both ends**. A Metric the person may not see is a gap with no box, no name, no arrow and no "and 1 more"; the arrows that would have joined through it are not drawn and **not bridged** (a bridge would reveal that a hidden step exists). The map says only "Some of this map is not shown to you" when something was left out, never how much.
- A link **shares nothing**: it adds nobody to a Metric, and its existence is data about the Metrics, so everything it returns (to a browser, a View Link, a Snapshot, the API) passes the same visibility check as the Metrics at its ends.
- Hidden Metrics (spec 0119) take part like any Metric the person may see. Archived and deleted Metrics leave the map at once, with their links.

### 3. The Impact Map dashboard

- A **dashboard design of its own**, chosen when making a dashboard (like a Dashboard Design today), not a widget among others: a **layered drawing**. Boxes are placed by **depth** (the top Metrics at the top, what they depend on in rows below), left to right in an order that keeps arrows from crossing where it can.
- **Lanes:** the picture has labelled rows (Management, Ressortleiter, ...). A lane is a **name the dashboard's owner gives to a row** and the Metrics in it; the default is no lane names. A Metric's lane is set on the map, stored with the dashboard (not on the Metric), so two maps may place the same Metric differently.
- **A box** shows the Metric's name, its status dot from Attainment (or the tone of the latest Step of a Rating) **and the status in words**, so colour is never the only signal, the latest value with its unit, and the owner on a large card. A Metric with no Target and no Rating shows a grey dot and "no target". Tapping a box opens the Metric (in the side panel), as a widget does.
- **A phone shows the Read way**: a list by lane, each Metric with "contributes to: ...", then the arrows are dropped. No sideways page scroll, 44 px taps (`docs/guides/phone-screens.md`); the drawing itself may scroll inside its own frame with a visible hint.
- **Which Metrics are on the map:** the dashboard's owner picks a **top Metric (or several)** and the map draws everything that contributes to them, to a depth of at most 6; "add another top Metric" extends it. Not "everything in the Workspace", so a map always has a reason to exist.
- The map is a dashboard: shared, put in a Snapshot, a Deck and a View Link like one. A Snapshot keeps the **boxes, dots and links as they were**, so a frozen map never disagrees with its numbers; a View Link carries only the boxes the link's audience may see, by the same rule as section 2.
- The status of a box is **not** rolled up to the Metric it contributes to: EBIT is green on its own Target even when a contributor is red. Showing "something below is red" is a separate, optional mark (decision 2).

### 4. Offered Metrics

An Offered Metric (read-only, never a copy) may be a box, and a link may join an Offered Metric and a Metric of the target. The link is **stored in the target Workspace** and is **never sent to the source**: the source sees neither the link nor the map, only the Offer's existing use count. It leaves the map when the Offer ends or is withdrawn, and the link is kept, greyed, so it returns if the Offer does; the name of a withdrawn Offered Metric is not shown. An Offered Metric may be the **contributing** end only, so a partner's number never appears above your own targets without your choice; an Offered Metric contributing to a Metric of the target is allowed. (Decision 1.)

### 5. Suggestions, never automatic

Where Takeaways or Heads-ups say two Metrics move together, or Where used shows a calculation, the link editor may **suggest** a link, marked as estimated. A person confirms each one; Ziffr never creates a link. A strategy map is an intention, and an estimate is not.

## Not in this spec

- Values flowing along links (no sums, no averages, no weights).
- A cause claim: the map says "contributes to", the arrow is never described as "causes".
- Links between Metrics of different Workspaces other than through an Offer.
- A free-form drawing surface. Free Layout is gone, and the map's layout is computed, not dragged.

## Tests to write

- A link refused for a cycle, a duplicate, a Metric the actor cannot see or edit, and past the limits.
- A viewer who sees only some Metrics: gap, no bridge, no count, in the app, a Snapshot, a Deck, a View Link, the API and MCP.
- A Metric made hidden, archived, deleted or its Share withdrawn: it leaves the map and the links at once.
- An Offer ended and renewed; the target's link is never visible to the source.
- Layout: depth, lanes, a graph with shared contributors, 6 levels, 320 wide in Read.
- The glossary check, the doc comment on every export, `*.db.test.ts` for each operation.

## Order of tickets (to be opened)

1. Glossary entries and the Impact Link: table, core operations with their tests, API and MCP.
2. The link editor on a Metric ("Contributes to"), with Where used's automatic arrows and the suggestions.
3. The Impact Map dashboard design: layout, box, lanes, Read way on a phone.
4. Snapshot, Deck and View Link carrying the map.
5. Offered Metrics on the map.
6. User guide chapter and a Starter Kit that names a small map (Ziffr's own, as an example).

## Decisions by the owner (2026-12-18)

1. **Offered Metrics** may only be the contributing end of an Impact Link, not the one contributed to. Loosening it later is easy; tightening it after maps exist is not.
2. **No "something below is red" mark** in the first version. Every box shows only its own status, so the map never claims a risk Ziffr has not measured. If people ask for it after using the map, it comes back as a separate opt-in count ("2 below are red"), never a colour that competes with the box's own dot.
3. **Lanes are free names** set by the dashboard's owner, stored with the dashboard, never a permission and never tied to Groups. "Use my Groups as lanes" may follow later.

No open questions remain.
