# 0136: Promote changes between Workspaces

**Status:** draft. Tracking issue: none yet. Nothing is built.

## Why

A customer who runs Ziffr for real wants to change a setup without trying the change on the people who use it: build it in one Workspace, try it in a second, run it in a third. Today nothing ships a change.

- A Starter Kit delivers parts once. A new version updates the templates it installed, not the Metrics and dashboards already made from them.
- A Workspace Export always makes a new Workspace, and is not imported on hosted Ziffr.
- An Offer lets another Workspace read a number. It moves no definition.

## Solution in short

A **Promotion** takes chosen parts of one Workspace and applies them to another Workspace of the same Organisation. The person sees what would change before anything changes, and can undo it afterwards.

Any Workspace can promote to any other. Each may carry a **Stage** label, suggested as **Build**, **Test** and **Live**. The label orders the Workspaces on screen and sets defaults. It forbids nothing, so a team with two stages works too, and a fix made in Live is promoted back with the same steps.

## What moves and what stays

| Moves with a Promotion | Stays in each Workspace |
| --- | --- |
| Metric Descriptions, with Tags and Rating Scales | Values, Value Notes, Threads, Findings, Takeaways, Snapshots |
| Formulas, Totals, Hierarchies | Target Series (numbers per period) |
| Workflows: steps, days, reminders, Checklist Items, Asking Schedule | Submitters, Approvers, Metric Owners, people named in a step |
| Dashboards, Widgets, Dashboard Designs | Members, Guests, Contacts, Groups, Shares, View Links |
| Decks made by Ziffr (their deck description) | Decks made with the old editor (copy them as a Deck Template) |
| Dashboard, Deck, Widget and Workflow Templates | Connections, Feeds, Feed Keys, Access Keys, webhooks |
| Themes, View Designs, Analysis Recipes, saved analyses | Alerts and other personal settings, Offers, Workspace settings |

The Description's Target Range and Allowed range move, because they are part of the definition.

### When a part is new in the target

- **Metric Owner:** the person promoting, unless they pick another Member in the preview.
- **Submitters and Approvers:** empty. Nobody is asked until someone is chosen, and the result lists what still needs a person.
- **Shares:** none. The new part is private to its owner until shared.
- **Sources:** those that need a Connection or a Feed the target lacks are off, and the result says which.

### When a part already exists

The target keeps everything in the right-hand column above. Only the left-hand column is updated.

## Common identity

Each movable part gets a **lineage id** that is the same in every Workspace it is promoted to. A renamed Metric is then updated, not duplicated. It is never shown, never taken from a file and never crosses Organisations.

Parts made separately before their first Promotion have no common lineage. The preview proposes a pair where kind and name match, and the person confirms, picks another, or makes a new one. Ziffr never pairs on its own. Pairs can be undone.

A part made from a Starter Kit keeps the mark of the Starter Kit it has in the target. The Starter Kit's own updates keep working there.

## Promoting

1. **Pick** the target Workspace and the parts. Ticking a part ticks what it depends on: the Metrics a dashboard or deck shows, the Metrics a formula reads, a Metric's Workflow, the Theme. A dependency that already matches is shown as such.
2. **Preview.** Each part is listed as **New**, **Changed**, **Same** or **Changed in both**, with was and now for every field. Comparison is against what was last promoted between these two Workspaces, which is how "changed in both" is known.
3. **Choose.** For **Changed in both**, the target's version stays unless the person takes the source's. The choice is per part, not per field.
4. **Apply.** All or nothing. If either side changed since the preview, nothing is applied and the preview is made again.

A first Promotion between two Workspaces has no earlier state: every paired part that differs is shown as **Changed**.

### Changes that can break numbers

Changing the unit, period, formula, Scale or Allowed range of a Metric that has values in the target needs its own tick, with a sentence saying how many values are affected. A change Ziffr refuses on the Metric's own page is refused here too, and the preview says why.

A difference in Workspace settings that changes what a number means, such as the Fiscal Year, is named in the preview. The setting is not changed.

### Deleting

Deletions and archiving do not travel. A part that is gone from the source but present in the target is listed under **No longer in the source**, with an offer to archive it there. Nothing is ticked by default.

### Offered Metrics

A dashboard or formula that reads an Offered Metric works in the target only if the target has its own Offer of it. Otherwise the Widget says it is not offered, and the preview warns first. A Promotion makes no Offer.

## Undo and history

Each Promotion is recorded in both Workspaces: who, when, from and to, and the list of parts. The Audit Log notes it. **Undo** on the target puts the earlier definitions back.

- A part changed again in the target after the Promotion is skipped and named.
- A new Metric with no values is deleted. One with values is archived.
- Values, notes and approvals that arrived in between stay.
- Undo is offered for the last 20 Promotions into a Workspace.

## Held sending: making a Test Workspace safe

A Workspace setting, **Hold what goes out**, suggested as on when the Stage is Test and as off otherwise. While on:

- Messages reach only the testers: Members the Owner picks. Everything else stays in the Outbox.
- No webhook, Automation, Release List or chat Round-up sends anything outward.
- Shares to people outside the Workspace and View Links cannot be made.
- Feeds and values entered by testers work as normal.

Turning it off asks for confirmation and names what would now be sent. Nothing held is sent afterwards.

**Made-up numbers.** An Owner of a Workspace that holds what goes out can fill chosen Metrics with made-up values, and remove them again. They are marked as made up. Live values are never copied by a Promotion.

## Who may do it

- A person who is **Owner of both** Workspaces, in the same Organisation.
- The preview holds only what that person may see on each side. Hidden parts are counted, not named, and are never overwritten.
- Access Keys and Feed Keys cannot promote. An assistant over MCP can list, preview and propose; a person confirms on screen.
- Every read and change goes through `packages/core` with an Actor first.

## Plan

Promotion is part of the **Business** plan. It is a Feature Access key, `promotion` (tier `paid`), checked for the target Workspace. The Trial has it. An Installation where licensing is not enforced has it on. When the plan ends, Stages, held sending and everything already promoted stay; no new Promotion can be applied. Undo still works.

The paid code (compare, apply, held sending) lives in `ee/promotion` under its own license and only adds. The lineage id and the Feature Access key are in the open code, and everything else works without the folder.

## Screens

- **Settings > Workspace:** Stage label, Hold what goes out, testers.
- **Promote** on Metrics, Dashboards, Decks and Workflows (one part), and a **Promotions** page (many parts, history, undo).
- A calm mark in the Workspace switcher and at the top of a page showing its Stage.
- Phone: all of it works at 390 and 320 wide, per `docs/guides/phone-screens.md`, each new page with its Route Tier.

## Beyond the screens

- **API and MCP:** list Promotions, preview, propose.
- **Workspace and Organisation Export:** carry Stage, held sending and lineage ids as labels, so pairs survive a Move.
- **Glossary:** Promotion, Stage, Hold what goes out, lineage id. "Move" stays the word for going between Installations.
- **User guide:** a new chapter, and Workspace settings updated. Help links to it.
- **Plan page, pricing page and Ziffr Cloud:** a "Promotions" row, and the `promotion` value for the Business plan and the Trial.
- **Release note** in `.changeset/`.
- **ADR:** the lineage id, because it is hard to reverse.

## Tickets

In this order. All are part of the feature.

| # | Ticket | Needs | Done when |
| --- | --- | --- | --- |
| 1 | ADR, glossary, lineage id on every movable kind | | existing and new parts have one; export and import keep pairs |
| 2 | Feature Access key and Stage label | | the gate and the label work on screen |
| 3 | Compare and preview, with pairing and dependencies | 1, 2 | database tests cover New, Changed, Same, Changed in both, hidden parts |
| 4 | Apply and undo for Metrics, formulas, Totals, Hierarchies, Workflows | 3 | all or nothing; values and people in the target unchanged |
| 5 | Apply and undo for Dashboards, Widgets, Decks, Templates, Themes, View Designs, Recipes, saved analyses | 4 | every kind in the left-hand column moves |
| 6 | Promote screens, history, phone | 3, 4, 5 | tried in the browser at desktop, 390 and 320 |
| 7 | Hold what goes out, testers, made-up numbers | 2 | a test per way out shows nothing leaves |
| 8 | API and MCP | 4, 5 | an assistant can propose, a person confirms |
| 9 | User guide, Help, Plan page, pricing page, Ziffr Cloud value | 6, 7 | a Business Workspace can use it on hosted Ziffr |

Security review: tickets 3, 4, 5, 7 and 8.

## How we know it is done

- Three Workspaces labelled Build, Test and Live. A Metric, its Workflow and a dashboard are built in Build, promoted to Test, then to Live. Live's values, people and Shares are untouched.
- A rename in Build updates the same Metric in Live.
- A fix made in Live is promoted back to Build.
- A dashboard changed in both is not overwritten without a choice.
- Undo restores Live's earlier definitions.
- With held sending on, no message, webhook or link reaches anyone but the testers.

## Not in this version

- Across Organisations or Installations.
- Automatic or scheduled Promotion.
- Approval by a second person before a Promotion into Live.
- Merging two changes to one part field by field.

## Open questions

1. **Do the copies count toward the Metric limit?** A Business plan is sized by Metrics, and three stages hold each Metric three times. Recommended: Metrics in a Workspace that holds what goes out do not count, up to the size of the plan.
2. **Which other plans have it?** Written as Business and the Trial only. Larger plans on request would get it too; Team and Founder would not.
3. **Approval before Live.** Left out above. Should a second Owner be able to be required?
