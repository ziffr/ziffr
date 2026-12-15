<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/metrics/[slug]/offers-section.tsx, apps/web/src/app/settings/workspace/accepts-offers.tsx, apps/web/src/app/settings/workspace/anonymous-views.tsx, apps/web/src/app/metrics/anonymous-standing-card.tsx, apps/web/src/app/metrics/offered/[id]/page.tsx -->
<!-- covers: packages/core/src/offers.ts, packages/core/src/offered-metrics.ts, packages/core/src/accepts-offers.ts, packages/core/src/offered-metric-page.ts; terms: Offer, Offered Metric, Accepts Offers, Organisation, Anonymous standing -->
# Offered Metrics

One number should live in one place, with one person responsible for it. When two Workspaces of the same **Organisation** need the same number, you do not copy it and you do not make a second Metric: the Workspace that owns it makes an **Offer**, and the other Workspace reads it live.

Offers are switched on by whoever runs your Ziffr. Where they are not, you will not see the settings and cards below.

## What an Offer is

- The Metric stays in its own Workspace, with its Metric Owner, its Workflow and its people. It counts once, there.
- The Workspace it is offered to sees it as an **Offered Metric**: the name, unit, values and history, the owner's name and the name of the source Workspace. It is read-only and always current. Nobody there can change it, ask for values or discuss it in a Thread.
- It can be used in widgets on Dashboards, in Decks, in Analysis and in Heads-ups of that Workspace, like any Metric it may read. See [Dashboards](12-dashboards.md#numbers-offered-by-another-workspace), [Decks](14-decks-and-themes.md) and [Analyze](13-analyze.md).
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

Each Offer also has a switch, **Allow use in calculated Metrics**, off by default and set by whoever may make the Offer. It means the other Workspace may keep a copy of the numbers inside a calculation: a calculation over one number is an exact copy, and the copy stays with them even if you stop offering. Ziffr asks you to confirm before it turns on. Switching it off later only stops new numbers. When an Offer ends, or the switch goes off, the other Workspace's calculated Metric keeps every value it has, takes no new ones and shows "Source withdrawn"; its Owner is told once and presses **Resume** after the number is offered again. While an Offer allows calculations, its line also says "used in 2 calculated Metrics", a count and nothing more. On your Offer you see only "n values kept", and you cannot delete them. Your Audit Log notes how many calculated Metrics stopped when an Offer ended or the switch went off; the other Workspace's Audit Log notes when a Metric was calculated from offered numbers, each time its values were worked out again, when it stopped, and when a Share of it was refused. If the person who made the Offer is erased, or the offered Metric or its Workspace is deleted, the calculated Metric stops the same way and keeps its values; for an erased person its page and the notice to its Owner say "Values over an erased person's numbers stopped". Ziffr does not delete the kept values then: they are the other Workspace's own data from the time the Offer allowed them, and they may still be personal data if they were built over one named person's numbers. Neither log holds a value, a formula or the name of the calculated Metric on the source's side. An offered number can never be offered on to a third Workspace.

A calculated Metric is an ordinary Metric of your Workspace, so it works on Dashboards, in Decks and in Analysis. Its page says "Calculated from offered numbers. Uses numbers offered by" and names the Workspaces. Only members of your Workspace see it, unless every number it reads has **Beyond members** on; a Guest, a View Link or a key gets it only then. A Starter Kit leaves it out, because another Workspace has no such Offer. A Workspace Export carries it as a plain Metric with the values it has kept and a note naming the Workspace, without its formula.

## What a Guest sees

Nothing. A Guest of the target, a View Link, an Access Key and a Personal Webhook get "Not available" in place of an offered number, in a widget, a deck or an analysis, unless the Offer's switch for people beyond the members is on. An analysis over several offered numbers is as outward as its strictest one: unless every one of them reaches beyond the members, the whole result is "Not available".

## Its page

Members of the Workspace an Offer goes to find the number under **Offered to this Workspace** on the Metrics page, and by pressing its name in a Dashboard widget. Its page says **Offered by** the source Workspace and "This number belongs to it. You can read it and use it in your Dashboards, Decks and analyses, but not change it." It shows the latest value, the change, the Target, a chart and a table of the final values (the latest 1000; it says when older ones are left out), and who owns it. There is nothing to edit, no values to send and no Thread. Two buttons are all you can do: **Add to a Dashboard** and **Analyse**. Guests and Access Keys do not get the page. When the Offer has ended the page is "not found".

## Notes and questions

Members of the Workspace an Offer goes to can write notes on a period and ask questions on the Offered Metric's page, or reach it from a widget's menu with **Notes and questions**. Only the people in your own Workspace read them. The Workspace that offers the number never does, and neither do Guests, View Links or Access Keys. If the Offer ends they are hidden, and they come back if the number is offered again.

## When an Offer ends

The number goes dark where it was used: Dashboard widgets and Analyses say it is no longer offered, and Heads-ups on it stop. A Snapshot taken earlier keeps its own copy of the number, for the target's members only.

A saved analysis, or a result pinned as a widget on Analyze, keeps working with the inputs that are left and says "n of m inputs used", without naming the one that went. Guests, View Links and keys get nothing of a pinned analysis over offered numbers, and its title is always the general question, never an offered Metric's name. A deck goes dark only on the slides that used the number.

An Alert set on an offered number works for as long as the Offer stands. When the Offer ends the Alert stops with it. It can wait for a value, a change, a share of the number's Target, or a value that is not in by its Due Date, and you can change which under Your settings. The last is heard only where the Workspace that offers the number asks for it with a Due Date; the message does not name the date, and it goes to no Personal Webhook. The Target comes with the number, for the same periods as its values; a target set for a period ahead is not passed on. You can also mark a Heads-up about an offered number **Not useful**, or mute the number, as with your own. If you have Heads-ups sent to you as messages, those about offered numbers are included; a Guest gets none, and a message that has not left when the Offer ends is not sent.

## Exports and links

A member can download a Deck as PDF or PowerPoint for themselves. A file leaves Ziffr, so it follows the same rule as a View Link: a slide that shows an offered number is in the file only where the Offer reaches people beyond the members, and then the number is there as at that moment, unmarked and without the name of the Workspace it comes from. Where it does not, the slide is left out of the file whoever downloads it; the deck on your screen is not changed. Where a Deck or Dashboard is turned into a View Link, the screen says how many offered numbers it holds, without naming them; the link shows them only where the Offer reaches people beyond the members.

## Like any other number

An offered Metric works where your own Metrics do, for the members of your Workspace. It is drawn when you present a Dashboard and on a Front page. A Deck that shows one can be shared with a colleague who is a member. A widget, Dashboard, Deck or slide layout that holds one can be saved as a template, and put in a Starter Kit, only while the Offer has "Beyond members" on, as for a download or a View Link; otherwise Ziffr refuses without saying more. The template keeps no copy of the number and no id or name of the other Workspace (the Metric's name becomes a placeholder), and you pick the Metric again when you use it. A template saved earlier stays out of a Starter Kit as soon as the switch is turned off or the Offer ends. Sharing with a Guest still needs the Offer to be switched on for people beyond the members. If the Offer ends, everything that used it goes dark and says "No longer available".

## Where a company stands, without naming anyone

A fund can show each of its companies where it stands among the others, with nobody named and no other company's number shown. This is part of the Portfolio plan: **May count in the fund's anonymous view** on the Offer card and **Anonymous views** under Settings, Workspace appear only where your Organisation has it. If you do not see them, you do not need them. If a switch is already on, or a view already published, it stays visible so you can turn it off or withdraw it.

- **In the company:** the Metric Owner switches on **May count in the fund's anonymous view** on the Offer. It is off by default, and switching it off takes the Metric out of every view at once.
- **In the fund:** an Owner opens Settings, Workspace, **Anonymous views**, picks the company's own Metric and at least four other companies' Metrics, and publishes. **Withdraw** ends it.
- **What the company sees,** at the top of its Metrics page, for its members only: its own number, its place in one of four steps (top quarter, upper middle, lower middle, bottom quarter), how many companies as a range ("5 to 9"), and from 7 companies a rounded middle, from 10 the middle half. It never sees a minimum, a maximum, a list, a name or a rank. A Guest, a link or a key sees nothing.
- **Fixed once shown:** the figures stay as first shown until the fund publishes again, so reading it twice cannot reveal one company. If fewer than five companies still take part, or the fund's plan ends, the card says only **Not available**, whatever the reason.

## What Offers do not stop

A person who may see an offered number can still read it out, take a screenshot or copy it into another document, and its owner can send a Snapshot of it by hand. The card and the setting say so in one sentence. Offers also appear in a Workspace Export as names only, never as values. The switch **May count in the fund's anonymous view** is off by default.
