# 0088 Offered Metrics: one source of truth across Workspaces

**Status:** draft. Design review passed 2026-12-04; tickets may be opened. **Tracking issue:** #1988. **Tickets:** none opened yet (the security review of this design has passed, with its conditions written in, and the owner has decided the questions that blocked tickets 2, 4 and 5; see Decisions). **Needs first:** spec 0086 (Organisations), because "the same Organisation" is the boundary; its steps 1 to 3 are merged (see "What the code does today"). Supersedes the 0086 decision "no cross-Workspace sharing or dashboards spanning Workspaces until a customer asks": a customer has asked.

## Problem

A Metric, a Dashboard and a Deck each belong to exactly one Workspace, and a Dashboard shows only Metrics of its own Workspace (`workspace_id` on `metrics`, `dashboards`, `widgets`, `decks`). One business with several Workspaces (a department each) cannot build a company Dashboard from the departments' Metrics without copying them. A copy has two sources of truth and nobody who answers for it. The goal: **one Metric, one Metric Owner, one place where its values live**, shown wherever it is needed, without inviting every employee into every department's Workspace and without opening the confidential Metrics next to it.

## Decision in one paragraph

A Workspace **offers** chosen Metrics to **one other Workspace of the same Organisation** that **accepts Offers**. The target's people can then use an **Offered Metric**: a read-only view of the source Metric's values, never a copy. The Metric's owner decides what leaves; anything not offered stays invisible, even to people who see the rest of that Workspace. An Offered Metric behaves like a Metric shared read-only with every non-Guest member of the target, and one switch per Offer decides whether it may also leave the target's members.

## Terms (to go into `GLOSSARY.md` in the build ticket, rule 1)

"Publish" is taken (the Workflow's Publish step, and _Avoid_ under Share), "Release" is taken (Release Lists), and "Share" is access for a person or Group inside one Workspace. `GLOSSARY.md` uses none of Offer, Offered Metric or Accepts Offers as a term today; the word "offer" appears there only in its everyday sense (an Invitation, the Billing Owner offering the role).

- **Offer**: the act, by the Metric Owner (or an Owner or Admin of the source Workspace who sees the Metric), of letting one other Workspace of the same Organisation use a Metric. It names one Metric and one target, can be withdrawn at any time, and is in the Audit Log of both Workspaces.
- **Offered Metric**: a Metric as it appears in the target: its name, unit, values and history, its Metric Owner's name and the source Workspace's name, read-only. It has no page of its own, no Workflow, Submitters, Threads or Findings in the target; those stay in the source.
- **Accepts Offers**: a setting of the target Workspace, switched on by an Owner of it, **off by default**. A Workspace that does not accept Offers cannot be offered anything. Turning it off ends every Offer to it.
- _Avoid_: publish, link, copy, import, sync.

**Name clash to settle in the glossary ticket:** the code already says "offer" for a Quick add that matches no Metric (`packages/core/src/metric-offer.ts`, `fill-in-offer.ts`, `offersByName`). The glossary entry for Offer says it is not that, and the new code takes names (`offers`, `readOfferedMetrics`) that do not collide with those files.

## What the code does today (checked on `main`, 2026-12-04)

Each line names the file so a reviewer can check it.

### The Organisation boundary (spec 0086, steps 1 to 3)

- Tables `organisations` and `organisation_admins` exist, and `workspaces.organisation_id` is required and never changes (`supabase/migrations/20270415100000_organisations.sql`).
- **Self-hosted** (no `ZIFFR_HOSTED` setting, the default): every Workspace, existing and new, is in ONE implicit Organisation (`organisations.implicit`), and the operator (an Installation Admin) is its Admin by derivation (same file; `packages/core/src/organisations.ts`, `organisationForNewWorkspace`). **Hosted** (`ZIFFR_HOSTED`): one Organisation per payer, made on the spot (same files).
- The implicit Organisation can hold no pool, and the demo Workspace sits in it even on a hosted Installation (`organisation_pool_allowed`, `supabase/migrations/20270417100000_organisation_pool.sql`; `organisations.ts`). An Organisation Admin reads no Workspace content (`GLOSSARY.md`, Organisation Admin).
- The pool counts a Metric once, in its own Workspace, at insert; the demo, Practice Workspaces and Trial Workspaces are neither counted nor refused (`20270417100000_organisation_pool.sql`).

**Consequences for this spec.**

1. On a self-hosted Installation every Workspace is already "in the same Organisation", so Offers work between any two Workspaces there. They stay opt-in on both sides: the target must accept Offers and the Metric Owner must offer.
2. On a hosted Installation an Offer never crosses an Organisation (a Workspace never moves, spec 0086), so two customers' Workspaces can never be linked, whatever either does.
3. An Offered Metric costs the target nothing and is counted once, in its source (the pool counts at the Metric's insert in its own Workspace).
4. The demo Workspace, Practice Workspaces and Trial Workspaces take no part (see Open questions, 5).

### (a) How widgets and decks hold Metrics, and where `visibleMetricIds` sits

- A widget stores its Metrics as `widgets.metric_ids int[]` (`supabase/migrations/20261111000000_ziffr_prototype.sql`), and more Metric ids can sit inside its `settings` (story panels, free-layout shapes, nested widgets); `widgetMetricIds` finds them all (`packages/core/src/widget-metrics.ts`).
- A Deck keeps its slides in `decks.document` (a tldraw JSON) plus `decks.made`; `deckMetricIds` finds the Metrics on them (`packages/core/src/visibility.ts`).
- Every write that puts a Metric on a widget, deck, template or Access Key calls `assertSeesMetrics` (`packages/core/src/sharing.ts`, called from `dashboards.ts`, `decks.ts`, `deck-write.ts`, `deck-templates.ts`, `dashboard-templates.ts`, `access-keys.ts`). It reads `visibleMetricIds` of the actor's own Workspace.
- `visibleMetricIds` (`packages/core/src/access.ts`) works from the Workspace's own Metrics, Tokens and Shares, plus every Metric on a Dashboard or Deck shared with the person. It ends by dropping every id that is not a Metric of that Workspace (`visibleMetricIdsFrom`, `visibility.ts`). **So an Offered Metric's id on a target widget fails closed today: it shows as nothing.** The new read path adds to this on purpose, and does not loosen it.
- About 60 files under `packages/core/src` call `visibleMetricIds` (found with `grep`). The features that matter here: Alerts (`alerts.ts`, `alert-firing.ts`), Derived Metrics (`derived-metrics.ts`), the API (`api.ts`, `api-alerts.ts`), the Analysis picker (`analysis-picker.ts`), Heads-ups (`heads-ups.ts`, `heads-up-state.ts`), Personal Webhooks (`personal-webhooks.ts`, `personal-webhook-hearing.ts`), Snapshots (through `seenInSnapshots` in `deleted-metrics.ts`) and Release Lists (`ee/release-lists/src/release-lists.ts`). The MCP server calls the API through the SDK and has no read of its own (`packages/mcp/src/server.ts`).
- Release Lists tell outside Recipients by email address and hold `release_list_items.metric_id` (`supabase/migrations/20270331100000_release_lists.sql`). They check `visibleMetricIds`, so an Offered Metric cannot enter one. **Release Lists stay out of this spec**: that is the "beyond members" case with no switch.
- How views load values: `getCanvasData` (`access.ts`) loads the Metrics and their series for one Workspace, keyed by the Metric's **slug** (`series[metric.slug]`), and slugs are unique only within a Workspace (`metrics_workspace_slug_key`, `20261114090000_workspaces.sql`). **An Offered Metric must therefore arrive in its own block of the canvas data, never merged into `metrics` and `series`**, or its slug could meet a Metric of the target with the same slug.
- A Metric's name and description, and the numbers of an observation, are sealed with the **Workspace Key** of the Workspace that holds them (`packages/core/src/sealed-columns.ts`, `SEALED_COLUMNS`; `GLOSSARY.md`, Workspace Key). **The read function must open an Offered Metric's data with the source Workspace's key**, and a deleted source Workspace destroys that key, so its live Offers end with it. Frozen copies in the target are different: they are sealed with the target's own key (see "Frozen copies are copies in the target").

### (b) Snapshots, Snapshot Parts, Decks and View Links

- A Snapshot keeps the dashboard's layout and the values up to the end of the period in `dashboard_snapshots.frozen`, which the database refuses to change; its words are kept apart (`supabase/migrations/20261201100000_dashboard_snapshots.sql`, `packages/core/src/snapshots.ts`). It has no audience of its own: whoever may open the dashboard may open it once shown.
- **A reader is shown only the Metrics they see now, plus deleted ones they kept** (`seenInSnapshots`, `deleted-metrics.ts`; `snapshots.ts` header: "losing a Metric loses it in every Snapshot too"). **This conflicts with the decision that frozen copies keep their numbers when an Offer ends**: with today's rule an Offered Metric in a Snapshot would disappear for everyone the moment the Offer ends, or never show to the target's members at all. The Snapshots ticket must add a kept-offered rule next to the deleted-Metric rule. Which readers keep it is decided in D5.
- A Snapshot Part is a reference (which Snapshot, which part) and is read per viewer through the Snapshot's own rule (`snapshot-parts.ts`; `packages/core/src/deck-snapshots.ts`: "a deck's Share opens nothing here"; `GLOSSARY.md`, Snapshot Part). A Snapshot Part therefore inherits the Snapshot rule above. A Deck holds no numbers of its own: it reads live through the one read function (D5).
- A live View Link stores `view_links.metric_ids` (what its maker agreed to) and is built as the dashboard's owner would see it, cut to those ids (`packages/core/src/view-links.ts`, `buildView`, `forReader` with `dash.owner_id`; `supabase/migrations/20261113220000_sharing_more.sql`). A frozen View Link stores the values in `view_links.frozen`, sealed with the Workspace Key (`view-links.ts`, `openFrozenData`). A Snapshot link points at a Snapshot (`view_links.snapshot_id`).
- Deleting a Metric already lists what uses it (dashboards, decks, View Links) before it asks for the record download (`packages/core/src/metric-delete.ts`, `planMetricDelete`).

### (c) The Analysis Canvas and saved Analysis widgets

- `analysis_canvas` holds one row per person and Metric (`user_id`, `metric_id`) (`20261111000000_ziffr_prototype.sql`). **A database trigger puts such a row into the Metric's own Workspace, whatever the writer passed** (`workspace_from_parent`, `20261114110000_workspace_from_parent.sql`, which lists `analysis_canvas`). A canvas row on an Offered Metric would land in the source Workspace, so the Canvas ticket needs its own table or an exemption, which is a migration.
- The canvas writes in `dashboards.ts` (about lines 417 to 489) check `assertSeesMetrics`; the picker and its Slots read through `visibleMetricIds` (`analysis-picker.ts`, header). Saved Analysis widgets are ordinary `widgets` rows (`saved = true`), so they follow (a).
- Hand-over and member removal delete a leaving person's canvas rows (`supabase/migrations/20270120800000_metric_hand_over.sql`).

### Alerts, Heads-ups, Personal Webhooks

- `alerts` rows carry their own `workspace_id`, but `create_alert` refuses a Metric that is not in that Workspace (`supabase/migrations/20261225400000_alerts.sql`), `checkAlerts(metricId)` looks up Alerts only in the Metric's Workspace (`packages/core/src/alert-firing.ts`), and a sweep pauses an Alert as `no_access` when `visibleMetricIds` no longer holds the Metric (`alerts.ts`). **An Alert on an Offered Metric needs a new creation function, a fan-out from the source Metric to the Offers' targets, and an offered-aware sweep.**
- An Alert may also name Personal Webhooks (`alerts.webhook_ids`, `20270113000000_alert_personal_webhooks.sql`); the value then leaves Ziffr. **That part is "beyond members"** and needs the switch.
- `heads_up_pairs` holds one row per pair of Metrics with one `workspace_id`, and a trigger refuses a pair across Workspaces (`heads_up_pairs_same_workspace`, `supabase/migrations/20270120900000_heads_up_pairs.sql`). Pairs with an Offered Metric need their own handling (a migration), and `visible_heads_up_pairs` is read by `heads-ups.ts` through `visibleMetricIds`.
- **Trigger relaxations** (`create_alert`, `heads_up_pairs_same_workspace`, `workspace_from_parent`) allow a cross-Workspace row **only when a live `offers` row exists** (same source Workspace, same target Workspace, same Metric, not withdrawn), checked inside the function or trigger. The check is never dropped to make the row fit. `alerts.ts`, `checkAlerts` and the `no_access` sweep treat a row with `source_workspace_id` through the read function, never through `visibleMetricIds` of the target: the sweep pauses it as `no_access` when the live Offer is gone, and `checkAlerts` on a source Metric fans out to those target rows.
- Personal Webhooks hear a Metric only if `visibleMetricIds` holds it (`personal-webhook-hearing.ts`). Nothing changes there until the last step, and only with the switch.

### (d) Shares and Guests: reuse `shares` or a table of its own?

- `shares` holds `object_type` (`metric`, `dashboard`, `deck`), `object_id`, a person (`user_id`) or a Group (`group_id`), a `role`, and a `workspace_id` that a trigger takes from the shared object (`20261111000000_ziffr_prototype.sql`, `20261113190000_groups.sql` (constraint `shares_one_subject`), `20261113220000_sharing_more.sql`, `workspace_from_parent`).
- Every reader of Shares works from one Workspace and ignores rows of any other: "a fact from another workspace can never grant anything" (`packages/core/src/visibility.ts` header, `mine()`).
- A Guest is a `memberships` row with role `guest`; they see only what is shared with them by name, and the built-in Everyone Group leaves them out (`withEveryone`, `visibility.ts`; `GLOSSARY.md`, Workspace Role).
- **Recommendation: a table of its own (`offers`), not `shares`.** A grant that names a Workspace has no person or Group, so it would break `shares_one_subject`; its object is in another Workspace than its row, which the trigger and the "ignore other Workspaces" rule exist to prevent; and putting it in `shares` would let every existing reader of `shares` start granting across Workspaces. A separate table keeps the read path the only place where an Offer grants anything.

### (e) Hand over, archive, delete, erase person: where an Offer must follow

- **Hand over** (`handOverMetric`, `metric-owner.ts`; SQL `hand_over_metric`, `20270120800000_metric_hand_over.sql`): the Metric moves on, but an Offer whose maker was the old Metric Owner, or an Admin offering their own Metric, ends unless that maker is still a Workspace Owner (D3). The Offer must not record a person other than `created_by` for the Audit Log.
- **Archive** (`archiveMetric`, `archived-metrics.ts`): sets `archived_at`; the Offer pauses and resumes on restore. Only a Metric the actor sees can be archived (`archivableMetric`), and the same holds for **making an Offer: an Owner or Admin does not see every Metric, so they may offer only one they see**.
- **Delete** (`metric-delete.ts`): the preview must list the Offers and, counted without names, where the target uses them. The Metric's rows cascade, so `offers.metric_id` must be `on delete cascade`.
- **Erase person** (`packages/core/src/erase-person.ts`): every table that names a person must say what happens in `person_references`, and a test fails until it does (`packages/core/src/person-references.db.test.ts`). `offers.created_by` needs a row there.
- **Demo and Export:** every table is classified for the interactive demo (`demo_closed_tables`, as in `20270415100000_organisations.sql`), and Workspace Export lists tables in `workspace-export.ts`; `offers` is added to both.
- **Person removed from a Workspace:** `removeMember` (`handover.ts`) hands a leaving person's Metrics to a successor, so Offers stay; the leaving person's own Alerts and canvas rows on Offered Metrics end with their place, as their other ones do.

## What an Offer carries, and what it does not

- **Carries:** the Metric's name, description, unit, format, Polarity, Target and its final values for every period, live (no copy is stored in the target). "Final" follows the source's Self-check and Approval: a value still waiting for either never reaches the target. **Breakdown labels** (the parts a value is split into) may name customers or people, so they are Offered content: they follow the same Offer and the same switch as the number, and the Offer's screen says so before it is made.
- **Does not carry:** no canvas `formula` and no input slug of any Analysis in the source ever reaches the target (ticket 5 tests it); for a Derived Metric, its formula and its inputs (the target sees only the derived values, so a department can offer "Margin" without revealing Revenue and Cost); Submitters, Workflow and Approval state, values still waiting for Approval, Findings, Threads and Value Notes, Corrections, Retention settings, the Metric's Shares in the source. A Metric Owner's name is shown to members of the target, and to outsiders only under the View Link rule ("Someone" unless **Show names**).
- **Read-only.** Nobody in the target can submit, correct, archive, hand over or delete it. That is done in the source.

## Who sees an Offered Metric

An Offered Metric is, for members of the target, like a Metric shared to all of them read-only, and it ends when the Offer ends. Two levels, set per Offer by the source:

1. **Members of the target** (the default once offered): anyone who is not a Guest and may open a Dashboard of the target that shows it sees its tile, and may use it in the features listed below. Nobody needs to join the source Workspace. The Offer is the source's trust in the target's own audience.
2. **Beyond members** (switch, **off by default**): the Offered Metric may also reach View Links, Deck shares, Guests of the target, Alerts that name a Personal Webhook, and Personal Webhooks (the value leaves Ziffr to an address Ziffr cannot see). Off: those show the tile as "Not available" and leave the value out. On: the Offered Metric behaves like one of the target's own Metrics there.

**Frozen copies are copies in the target.** A target Snapshot seals the offered values and names with the **target's** key and freezes the people (`snapshots.ts`, `kept`, around lines 394 to 406). It is a real copy, so what happens to it is stated, not left to the source:

- **Source Workspace deleted:** the copy stays; the source's key is gone but the copy never needed it. The Offer is gone, so nothing live remains.
- **Retention:** the source's Retention settings do not reach the copy; the target's own Retention rules apply to it. The Offer's screen says so before it is made.
- **Corrections:** a Correction in the source after the copy was made does not change the copy, as with the source's own Snapshots.
- **Erase person:** a person named in an offered value or label and erased in the source stays in the target's copy unless the copy is sealed without names; the target's Snapshot tables are added to `person_references` with an answer for it (ticket 1), and the erase-person test fails until they are.
- **Kept after withdrawal:** keyed to membership at the moment of withdrawal. Non-Guest members of the target then keep the numbers; someone who joins later, and every Guest, gets nothing.

A Snapshot made in the target by a member may include an Offered Metric, and is marked "includes offered numbers". It adds no new audience, but it outlives the Offer, so it follows the rule above: it cannot be put on a View Link or given to a Guest unless the switch is on. When the source withdraws an Offer it is told that Snapshots already made stay, as the source's own Snapshots do today. After that, the target's non-Guest members at the moment of withdrawal keep the offered numbers in the Snapshot and its Snapshot Parts (D5). A Deck is not a copy: its tile reads live and goes dark when the Offer ends (D5).

**The audience of the read function is explicit:** every call says `member` or `beyond`. Any call made on someone's behalf is `beyond` and carries no offered value unless the Offer's switch is on. That covers View Links of every kind (live, Deck, Snapshot and frozen): they are built as the dashboard's owner would see it (`view-links.ts`, `getCanvasData(ws, obj.owner_id, ...)` around lines 166 and 207, `forReader` with `dash.owner_id` around line 374, and the insert at line 492), so the owner's own membership must never decide. Only a call made by a person for themselves in the target, on a screen or an export, is `member`.

The check is made **on every read, against the live state, by one core function** (Actor first, rule 2) that confirms the Offer exists and is not withdrawn, the target accepts Offers, the source Metric is live, both Workspaces are live, in the same Organisation and neither is a demo, Practice or Trial Workspace (checked here on every read, not only when the Offer is made, because a Workspace's kind can change), the person is a non-Guest member of the target and, for any read beyond members, that the switch is on. It opens the data with the source Workspace's key. Reads of an Offered Metric by a Dashboard, Deck, View Link, API or Alert all go through it. A person outside the Offer sees one wording, "Not available", for every case (never offered, offered to someone else, or refused), so a member cannot tell which ids were once offered. Only a person who saw the tile gets "No longer available" (see Ending an Offer).

**Implementation rule, not a product limit:** this is a separate read path. It is **not** added to `visibleMetricIds`, the choke point Alerts, Derived Metrics, API and MCP all use, because widening it would silently give an Offered Metric to every feature at once (about 60 callers, see (a)). Each feature below is switched on by name.

### What this does not stop

A person in the target who may see the value can still read it out, take a screenshot or copy it into another document, and the source's owner can make and send a Snapshot by hand anyway. The switch governs **the live path from Ziffr to people the source did not choose**, not copying. The spec says so in the screen where the switch sits.

## Ending an Offer

- **Withdrawn by the source:** the target's tile at once shows "No longer available"; the Widget keeps its place. Open View Links and Deck shares that used it go dark for that tile. Alerts, Analysis Canvas rows and saved widgets on it stop and their owners are told, as when a Share ends. Snapshots and Snapshot Parts already made keep their offered values for the target's non-Guest members (D5); a Deck reads live, so its tile goes dark like a Widget's (D5). A frozen View Link goes dark for its offered tiles at once (D6).
- **Metric archived:** the Offer pauses and resumes on restore. **Deleted or erased:** the Offer ends. **Source or target Workspace deleted, or the target stops accepting Offers:** all affected Offers end. **Metric handed over:** an Offer whose maker was the old Metric Owner, or an Admin offering their own Metric, ends, unless the maker is still a Workspace Owner (D3). **Maker loses the right or sight of the Metric:** the Offer ends (D3).
- **Organisation changes:** a Workspace never moves between Organisations (spec 0086), so an Offer never crosses an Organisation.
- **Erase person:** an Offer made by an erased person is no longer served (D3; see (e)).

## Counting, export and the demo

- A Metric counts **once**, in the source Workspace, against the Organisation's pool. An Offered Metric costs the target nothing.
- A Workspace Export of the target holds no values of Offered Metrics, only the fact that a tile pointed at one. The source's Export lists its Offers.
- `offers` is a new table: classified for the interactive demo (spec 0051), `on delete cascade` from both Workspaces and from the Metric, and covered by erase-person, as (e) lists. Service role only, like `organisations`.

## What can use an Offered Metric, and in what order

Nothing is excluded because it is hard; the order is the order of work. Each step is its own ticket and passes the one read path above.

1. **Dashboards, Widgets and Decks** (the number, line, bars, gauge and table views), with frozen copies.
2. **Alerts** (one person's standing request, evaluated by reading, delivered to that person, stopped when the Offer ends; one that names a Personal Webhook needs the switch) and the **Analysis Canvas** with saved Analysis widgets. The canvas is a personal working area and works live; a Takeaway about an Offered Metric carries its numbers in words, so it is Offered content and follows the same switch as the tile.
3. **Heads-ups.** The pair table is derived data kept per Workspace: pairs involving an Offered Metric must be purged when the Offer ends and counted in the target's scan budget (pairs grow with the square of the Metrics).
4. **Personal Webhooks**, only with the switch on.

**Never:**

- **Derived Metrics built from an Offered Metric** (decided). A Derived Metric **can be offered**, like any Metric, by the source whose own Metrics it is built from; only building one in the target from Offered inputs is not allowed. Such a Derived Metric would store values, or would inherit the strictest rule of its inputs; both bring the copy problem back. "Revenue minus cost" from two Offered Metrics is therefore not possible in the target. Alternatives: a Workspace that holds both inputs builds the Derived Metric and offers it, or the two Metrics sit side by side on a Dashboard or in an Analysis.
- **Workflows, Submitters and Approvals.** A Metric's Workflow stays in the source; nobody in the target is asked for a value.
- **Release Lists** (see (a)): outside Recipients, no switch.

## Decisions (owner, 2026-12-04)

**The two-step model.** An Offer needs two separate yes answers. First, the target Workspace's Owner opens it by switching **Accepts Offers** on (off by default everywhere, self-hosted included). Second, the Metric Owner chooses to offer a Metric to such an open Workspace. A Metric cannot be offered to a Workspace that is not open. Switching Accepts Offers off ends every Offer to that Workspace (see "Ending an Offer").

- **D1. Access Keys, API and MCP.** They read an Offered Metric only when the Offer's beyond-members switch is on. An Access Key's value leaves to a program Ziffr cannot see, so it is `beyond`. (Was Open question 2.)
- **D2. Who in the target sees an Offered Metric** (option A). Every non-Guest member of the target sees the list of Offers and the numbers. Only members with edit rights place an Offered Metric on a widget. (Was Open question 9.)
- **D3. Who may offer and flip the switch.** The Metric Owner and Workspace Owners; an Admin only for a Metric they own. Decided 2026-12-04, following the Release List rule: an Offer is served only while the person who made it still has the right to offer that Metric and still sees it. The check repeats on every read. When the maker loses the right or loses sight of the Metric, the Offer stops being served; it does not stay alive because the current Metric Owner is still there. An Offer whose maker was erased is not served. A Metric Owner or Workspace Owner can see on the Metric page that it ended and why (ticket 4). The new Metric Owner is told on hand-over. Offers are listed on the Metric page. (Was Open question 10.)
- **D4. Self-hosted target picker.** The picker lists only Workspaces that accept Offers; Accepts Offers is off by default everywhere, self-hosted included. The user guide says so. (Was Open question 11.)
- **D5. Frozen copies after the Offer ends** (owner, 2026-12-04). A Snapshot keeps the offered numbers, and so do its Snapshot Parts. They are kept for the people who could open the copy when the Offer ended: the target's non-Guest members, by the rule that keeps a deleted Metric's numbers (`deletedKept`). Never a Guest or an outside link, unless the switch was on when the copy was made. A Deck is live: it reads through the one read function and holds no numbers, so it does not keep them. Its tile goes dark ("No longer available") when the Offer is withdrawn. A withdrawn Offer is withdrawn. (Was Open question 3.)
- **D6. Frozen View Links.** A frozen View Link made while the switch was on goes dark for its offered tiles at once when the switch goes off or the Offer is withdrawn. The link stays for its other tiles. The Offer's screen warns before the switch is turned off. The values stay stored in the row, sealed as in any frozen link, but are no longer read. (Was Open question 4.)
- **D7. Where an Alert on an Offered Metric lives.** In the target's `alerts` table with a nullable `source_workspace_id`, fired by a fan-out from the source Metric. There is no second table. One migration, in ticket 8. (Was Open question 6.)
- **D8. Notice to the source.** None when the target adds or removes a tile that uses an Offered Metric. The Offer shows a count only ("used on 3 Dashboards"). (Was Open question 7.)

## Open questions (not decided; each has a recommendation)

Questions 2, 3, 4, 6, 7, 9, 10 and 11 were decided and moved to Decisions above; their numbers stay so other references still hold.

1. **Target scope.** One named Workspace per Offer (this spec). "The whole Organisation" is a later convenience. Recommendation: keep one.
2. _Moved to Decisions (D1)._
3. _Moved to Decisions (D5)._
4. _Moved to Decisions (D6)._
5. **Demo, Practice and Trial Workspaces (new, from the pool rule).** Decided as design: refused, in the live check on every read and when the Offer is made. On self-hosted the demo sits in the same implicit Organisation, so this refusal is what keeps it closed there.
6. _Moved to Decisions (D7)._
7. _Moved to Decisions (D8)._
8. **Self-hosted operators with unrelated teams (new).** On self-hosted every Workspace is "in the same Organisation", so a Metric Owner could offer to any Workspace that accepts. This is opt-in on both sides and needs an Owner of the target to switch Accepts Offers on, so no extra rule is recommended; the user guide says plainly that the Installation's operator decides who has Workspaces.

9. _Moved to Decisions (D2)._
10. _Moved to Decisions (D3)._
11. _Moved to Decisions (D4)._

The old question "where the grant lives" is answered in (d): its own table.

## Tickets (not opened)

Every ticket is small enough for one pull request, is a sub-issue of #1988 labelled `spec:0088`, and closes with `Closes #…`. **Opus security review:** yes for every ticket marked below; they decide who sees what. **Migration:** where marked, the migration is add-only, picks a free version above the newest in `supabase/migrations`, sets `ziffr.demo_seed` only if it touches demo rows, and `pnpm precheck` runs before the push (the upgrade test runs in `pnpm ci:local`).

**Gate (passed 2026-12-04):** the Opus security review of this design gave GO with conditions, and the conditions are written in. Tickets may be opened.

1. **The table and the setting.** Migration: `offers` (source and target Workspace, Metric, `beyond_members` default false, `created_by`, `withdrawn_at`, service role only), `workspaces.accepts_offers` default false, `person_references` (also for target Snapshots that hold offered values), `demo_closed_tables`, cascades. No behaviour. _Blocked by:_ the gate. _Done when:_ the upgrade test, the `person-references` test and the demo-gate tests pass and nothing reads the table. _Opus:_ yes (grants, cascades). _Migration:_ yes.
2. **The one read function.** `readOfferedMetrics(actor, ids)` in `packages/core`: every check in "Who sees an Offered Metric", opens with the source key, re-checks on every read that `metric.workspace_id` equals the Offer's source Workspace (a Metric that moved is not offered), returns only what an Offer carries; used by nothing yet. _Blocked by:_ 1. _Done when:_ a `*.db.test.ts` covers every ending listed above, a Guest, a Contact, a Demo, Practice and Trial Workspace each refused, a withdrawn Offer, a Metric that is not live, a Metric that moved out of the source Workspace, an offerer or Metric Owner of the source Metric who lost sight of it, a target that stopped accepting, a deleted source and a cross-Organisation pair (hosted mode), and shows it opens with the source key. _Opus:_ yes. _Migration:_ no.
3. **Accepts Offers.** The setting on the Workspace settings page (Owner only), off by default, with the "what this does not stop" note; turning it off ends all Offers to it, with the Audit Log. _Blocked by:_ 1. _Done when:_ a test shows a non-Owner is refused and Offers end; phone screens checked per `docs/guides/phone-screens.md`. _Opus:_ yes (the switch). _Migration:_ no.
4. **Make and withdraw an Offer.** On the Metric page of the source: names the target from the Workspaces of the same Organisation that accept (the two-step model; on self-hosted too, D4); only the Metric Owner or a Workspace Owner, an Admin only for a Metric they own (D3); Audit Log in both. Demo, Practice and Trial Workspaces are refused when the Offer is made, not only when it is read (Open question 5). Workspace Export of the source lists its Offers in ticket 12, not here. _Blocked by:_ 2, 3. _Done when:_ a test shows a hidden Metric cannot be offered by an Owner or Admin who does not see it, an Admin cannot offer a Metric they do not own (D3), a Workspace that does not accept cannot be named, archive, delete preview and hand-over follow (e), the new Metric Owner is told on hand-over, Offers are listed on the Metric page, and an Offer whose maker lost the right or sight is not served. When an Offer stops because its maker lost the right, the Metric page of the source shows the Offer as ended with the reason in plain words ("Ended: the person who offered it no longer may offer this Metric"; no name and no role) to the Metric Owner and Workspace Owners, and the row is marked withdrawn by a sweep or at the next read of the Offers list (decide the simplest in ticket 4); the Offer is not revived if the right comes back: a new Offer must be made. _Opus:_ yes. _Migration:_ no.
5. **Dashboards and Widgets.** `assertSeesMetrics` gains an offered-aware twin used only here; the canvas data gets its own `offered` block (never merged by slug); tiles "Not available" and "No longer available". _Blocked by:_ 4. _Done when:_ every non-Guest member of the target sees the list and the tile, only a member with edit rights can place it on a widget (D2), a Guest and a non-member see "Not available" naming nothing, `visibleMetricIds` is unchanged (its test still passes), a test shows two Metrics with the same slug in both Workspaces do not mix, a live, frozen or Snapshot View Link on a target dashboard carries no offered value with the switch off, and no canvas `formula` or input slug of the source reaches the target. Every caller that builds as someone else (View Links of every kind, Deck shares, Snapshot links, anything built as the dashboard's owner) passes audience `beyond`; a test per caller proves a member-owner's View Link carries no offered value with the switch off. Until ticket 6 lands, placing an Offered Metric on a Dashboard makes that Dashboard's Snapshots, scheduled Snapshot Workflows and Deck-making refuse (fail closed); the refusal should say why in plain words ("This dashboard shows a Metric offered by another Workspace; copies of it are not available yet"). _Opus:_ yes. _Migration:_ no.
6. **Decks and frozen copies.** Decks (live, dark when the Offer ends) and Snapshots and Snapshot Parts (kept) that include an Offered Metric, marked "includes offered numbers"; the kept-offered rule next to the deleted-Metric rule in `seenInSnapshots` (D5: Snapshots and Snapshot Parts keep, Decks read live and go dark); `person_references` rows for the target Snapshot tables that hold offered values, with the column that holds the person's name or id (see Erase person). _Blocked by:_ 5. _Done when:_ a Snapshot keeps its numbers for the target's non-Guest members after withdrawal, a Deck tile shows "No longer available" after withdrawal, and nothing is given to a Guest or put on a View Link with the switch off. _Opus:_ yes. _Migration:_ no.
   _As built (#1995):_ a copy keeps the offered numbers inside its sealed data (no new table), marked `includesOffered`, without the Owner's name. Only a caller that says it reads for a person (`asPerson`; never inferred from the actor) is given them back, and only to a non-Guest member of the Workspace who was a member when the Offer ended; every key, link, Guest and other reader gets none. A Deck reads live: a slide of an Offered Metric draws for a member while the Offer lives and reads "no longer available" after. A Deck is refused, and a Snapshot is not taken, through an Access Key. Known gap: an Offer ended because its maker lost the right (D3) leaves no end time, so a member who joined after that moment is not told apart.
7. **The beyond-members switch.** Per Offer, off by default; View Links (live and frozen), Deck shares and Guests read through the function with the switch; D6 applied; the delete preview lists Offers. _Blocked by:_ 6. _Done when:_ with the switch off no View Link, Guest, Deck share or Access Key, API or MCP read (D1) carries an offered value, and with it on the tile behaves like an own Metric. Every caller that builds as someone else (View Links of every kind, Deck shares, Snapshot links, anything built as the dashboard's owner) passes audience `beyond`; a test per caller proves a member-owner's View Link carries no offered value with the switch off. _Opus:_ yes. _Migration:_ no.
8. **Alerts.** A creation function for an Alert on an Offered Metric, the fan-out from the source, the offered-aware pause sweep, "stopped when the Offer ends" with a notice; an Alert that names a Personal Webhook needs the switch. _Blocked by:_ 5, 7. _Done when:_ a value in the source fires the target's Alert once, a withdrawn Offer stops it with a notice, and no value goes to a webhook with the switch off. _Opus:_ yes (Alerts). _Migration:_ yes (D7: `alerts.source_workspace_id` and the function).
9. **Analysis Canvas and saved Analysis widgets.** Its own row store for the canvas (the trigger puts rows in the Metric's Workspace, see (c)), the picker, and Takeaways following the switch. _Blocked by:_ 5, 7. _Done when:_ a canvas on an Offered Metric works live and stops with the Offer, and a person who never sees the Metric gets "Not available" in picker and Slots. _Opus:_ yes. _Migration:_ yes.
10. **Heads-ups.** Pairs with an Offered Metric, purge on end, the scan budget. _Blocked by:_ 5, 7. _Done when:_ no pair names an Offered Metric after the Offer ends and the budget test counts them. _Opus:_ yes (derived data about a number). _Migration:_ yes (the same-Workspace trigger on `heads_up_pairs`).
11. **Personal Webhooks.** Only with the switch on. _Blocked by:_ 7. _Done when:_ with the switch off nothing is sent, and the Webhook's log says why. _Opus:_ yes. _Migration:_ no.
12. **Glossary, user guide chapter, Export, release note.** Terms Offer, Offered Metric and Accepts Offers into `GLOSSARY.md` with the `Workspace` and `Organisation` entries changed ("nothing is shared across workspaces" and "no content is shared across its Workspaces"), the guide chapter that describes the changed screens, Workspace Export lists Offers, the release note. _Blocked by:_ 5 (can start there; finishes with the last built step). _Done when:_ `pnpm precheck` passes, including the glossary-name check. _Opus:_ no. _Migration:_ no.

Tickets 1 to 7 are the first release; 8 to 11 follow in the order above, each shippable alone.

## Done when

A company Dashboard shows Metrics from three department Workspaces; people in the Company Workspace who are in none of them see exactly the offered Metrics and nothing else, and can set Alerts on them; a withdrawn Offer goes dark everywhere at once; and with the switch off no View Link, Guest, Webhook or Deck share carries an offered value.
