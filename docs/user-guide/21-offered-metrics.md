<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/metrics/[slug]/offers-section.tsx, apps/web/src/app/settings/workspace/accepts-offers.tsx -->
<!-- covers: packages/core/src/offers.ts, packages/core/src/offered-metrics.ts, packages/core/src/accepts-offers.ts; terms: Offer, Offered Metric, Accepts Offers, Organisation -->
# Offered Metrics

One number should live in one place, with one person responsible for it. When two Workspaces of the same **Organisation** need the same number, you do not copy it and you do not make a second Metric: the Workspace that owns it makes an **Offer**, and the other Workspace reads it live.

Offers are switched on by whoever runs your Ziffr. Where they are not, you will not see the settings and cards below.

## What an Offer is

- The Metric stays in its own Workspace, with its Metric Owner, its Workflow and its people. It counts once, there.
- The Workspace it is offered to sees it as an **Offered Metric**: the name, unit, values and history, the owner's name and the name of the source Workspace. It is read-only and always current. Nobody there can change it, ask for values or discuss it in a Thread.
- It can be used on Dashboards, in Analysis and in Heads-ups of that Workspace, like any Metric it may read.
- An Offer goes to one other Workspace of the same Organisation, and only to one that accepts Offers.

## Step 1: the target Workspace accepts Offers

An Owner of the Workspace that is to receive the number opens **Settings**, **Workspace**, and finds **Accepts Offers**. It is off by default. Tick **Accept Offers from other Workspaces of my Organisation** and press **Save**. Others see only whether Offers are accepted.

Switching it off again ends every Offer to this Workspace at once. An ended Offer never comes back: it has to be made again.

## Step 2: the owner makes the Offer

On the Metric's page, the **Offers** card lists where the Metric is offered. Choose a Workspace under **Offer this Metric to…** and press **Offer**. The Metric Owner can do this, so can an Owner of the Workspace for a Metric they see, and an Admin for a Metric they own. Guests and keys cannot.

Each Offer in the list says when it was made and on how many Dashboards it is used, for example "used on 3 Dashboards". That count is all you learn: you are not told which Dashboards or whose.

**Withdraw** ends an Offer for good. The Offer is paused while the Metric is archived, and ends if the person who made it loses the right to offer it.

## Who in the target can see it

By default only the target's members: Owners, Admins and Members. Guests do not. Nor do View Links, Access Keys, Personal Webhooks, Snapshots sent to people outside, or Decks shared outside the members.

Each Offer has a switch for people **beyond the members**. It is off by default, and the card warns you that Links and Guests who currently see the number will lose it when you switch it off. Switch it on only when the number may leave the target's members.

## When an Offer ends

The number goes dark where it was used: Dashboard widgets and Analyses say it is no longer offered, and Heads-ups on it stop. A Snapshot taken earlier keeps its own copy of the number, for the target's members only.

An Alert set on an offered number works for as long as the Offer stands. When the Offer ends the Alert stops with it.

## Exports and links

A member can download a Deck as PDF or PowerPoint for themselves. Every slide that shows an offered number says "Offered by Alder, Birch · offered numbers, may be withdrawn" in its source line, so a copy is never mistaken for your own figures. Where a Deck or Dashboard is turned into a View Link, the screen says how many offered numbers it holds, without naming them; the link shows them only where the Offer reaches people beyond the members.

## What Offers do not stop

A person who may see an offered number can still read it out, take a screenshot or copy it into another document, and its owner can send a Snapshot of it by hand. The card and the setting say so in one sentence. Offers also appear in a Workspace Export as names only, never as values.
