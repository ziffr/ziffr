<!-- part: Run your Workspace -->
<!-- screens: apps/web/src/app/settings/promotions/** -->
<!-- covers: ee/promotion/src/**; terms: Promotion, Stage, Hold what goes out -->
# Promotions

A **Promotion** brings set-up from one Workspace into another of the same Organisation: you try a change where a mistake does no harm, then bring it to your real numbers. Promotion is part of the Business plan and the trial; on a self-hosted Ziffr it is always there.

## Set up the places

A common order is three Workspaces: build, test and live.

1. Create the Workspaces in the same Organisation and make yourself Owner of each.
2. Give each a [Stage](25-workspace-settings.md#stage): **Build**, **Test** or **Live**. The Stage is a label that tells you where you are. It does not change what anyone can do.
3. In the Workspaces where you try things, turn on [Hold what goes out](25-workspace-settings.md#hold-what-goes-out), so that nothing reaches people by accident. Pick **testers** to receive messages, and fill Metrics with **made-up numbers** so that dashboards and decks have something to show.

No Stage is needed, and any two such Workspaces will do.

## Who can promote

You need to be an Owner of both Workspaces, and both must belong to the same Organisation. A Nordwind Workspace takes no part, and neither does a Workspace that is closed, being imported or being deleted. An Access Key or a Feed Key cannot promote, and nothing is applied until a person chooses it on screen.

The plan that counts is that of the Workspace you promote **into**. When that plan ends, stages, held sending and everything already promoted stay. You cannot apply a new Promotion, but you can still undo, turn **Hold what goes out** off and remove made-up numbers.

## What moves and what stays

| Moves with a Promotion | Stays in each Workspace |
|---|---|
| Metrics with their description, Tags and Rating Scale | Values, Value Notes, Threads, Findings, Takeaways, Snapshots |
| Hierarchies | Who holds access on a Hierarchy Item |
| Workflows: steps, days, reminders, Checklist Items, Asking Schedule | Submitters, Approvers, Metric Owners, people named in a step |
| Dashboards with their Widgets, and Decks | Members, Guests, Contacts, Groups, Shares, View Links |
| Templates, Themes, View Designs, Analysis Recipes and saved analyses | Connections, Feeds, keys, webhooks, Alerts, Offers, Workspace settings |

A new part belongs to the person you choose as its owner and is shared with nobody else. It has no Submitters or Approvers, so nobody is asked until you name them.

## Compare first

Open the Workspace that has the changes and go to **Settings**, then **Promotions**. Choose the other Workspace under **Promote into**; where there is only one, it is already chosen. Ziffr compares the two and writes nothing.

You can also start from a part: **Promote…** on a Metric, a Dashboard, a Deck or a Workflow opens the same page with that part ticked. A link to a comparison, such as one a program gives you, says which Workspace it promotes from; while you are in another one, the page shows no comparison and offers **Switch to** that Workspace.

Each part is listed with what it is:

- **New**: only here.
- **Changed**: changed here since the last Promotion.
- **Same**: nothing to do.
- **Changed in both**: changed in both Workspaces since the last Promotion.
- **Cannot be promoted**: the page says why.

**What differs** shows the old and new value of each field. **Before you start** names settings that differ between the two and change what numbers mean, such as the start of the fiscal year or the time zone, and counts the parts you may not see. Those are never named and never overwritten.

The page also warns you where the other Workspace lacks something a part needs: an Offer of an Offered Metric, a chat Connection, or a Feed of its own. Ziffr makes none of these for you.

Ziffr remembers which part in one Workspace is which in the other, so a renamed Metric is updated, not made a second time. Parts that were made separately have no such link yet. Where two have the same name, the page lists them under **Same names in both**: choose **Pair** if they are the same thing. You can also pick an existing part under **Or update one that is there**. Ziffr never pairs on its own, and **Unpair** takes a pair back.

## Apply

1. Tick what to bring over. What a part needs is ticked with it, and the line under it says what needs it.
2. Where something was changed only in the other Workspace, it stays as it is there. Tick **Also replace what was changed** to take yours instead. You choose this for a whole part, not field by field.
3. A change that can break numbers, for example a change of unit on a Metric that has values, needs a tick of its own (**Change it anyway**). Where a change would let more people see something, Ziffr asks for a tick after you choose **Apply**; then choose **Apply** again.
4. If a new part is made and there is a choice, pick its owner under **Owner of the new parts**.
5. Choose **Apply to** (the other Workspace's name). Either everything is applied or nothing is. If either Workspace changed since you compared, Ziffr asks you to look again.

The result lists what was made and updated, and what still needs a person, such as naming who submits or connecting a chat app.

Removing something does not travel. A part that was promoted before and is now gone or archived in the source is listed under **No longer in this Workspace**; you can tick a Metric there to archive it in the other one. Nothing is ticked for you.

## History and undo

**History** on the same page lists the Promotions from and into this Workspace, with the name and kind of each part. Parts that are gone or hidden from you are only counted. In the Workspace that received one, choose **Undo**, then **Undo this Promotion**. The last 20 Promotions into a Workspace can be undone.

Undo puts the definitions back as they were. A new Metric that has values by then is archived, not deleted, and anything changed since the Promotion is left alone.
