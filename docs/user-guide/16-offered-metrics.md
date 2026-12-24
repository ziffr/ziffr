<!-- part: Numbers -->
<!-- screens: apps/web/src/app/metrics/[slug]/offers-section.tsx, apps/web/src/app/settings/workspace/accepts-offers.tsx, apps/web/src/app/settings/workspace/anonymous-views.tsx, apps/web/src/app/metrics/anonymous-standing-card.tsx, apps/web/src/app/metrics/offered/[id]/page.tsx -->
<!-- covers: packages/core/src/offers.ts, packages/core/src/offered-metrics.ts, packages/core/src/accepts-offers.ts, packages/core/src/offered-metric-page.ts; terms: Offer, Offered Metric, Accepts Offers, Organisation, Anonymous standing -->
# Offered Metrics

An **Offer** lets another Workspace of your Organisation read one of your Metrics, without copying it. Use it when two teams need the same number: one team keeps it, the other shows it on its own Dashboards.

The other team sees it as an **Offered Metric**: it can read and use the number, never change it. Offers are switched on by whoever runs your Ziffr. Where they are off, you do not see these settings.

The examples use two Workspaces of one company: Northwind Finance keeps Revenue, and Northwind Sales wants to show it.

## Accept Offers

A Workspace gets no Offers until its Owner allows them.

1. In the Workspace that should receive numbers (Northwind Sales), open [Workspace settings](app:/settings/workspace).
2. Under **Accepts Offers**, tick **Accept Offers from other Workspaces of my Organisation**.
3. Select **Save**.

Other Workspaces of your Organisation can now pick this one when they offer a Metric. A Practice Workspace and a Trial Workspace cannot accept Offers.

To stop, untick the box and select **Save**. This ends every Offer to the Workspace at once. An ended Offer never comes back; someone has to make it again.

## Offer a Metric

1. Open the Metric (Revenue in Northwind Finance) and choose its **Settings** tab.
2. Under **Offers**, choose the Workspace in **Offer this Metric to…**.
3. Select **Offer**.

The card now lists Northwind Sales with the date and how often the number is used, such as "used on 1 Dashboard and 1 Deck". You see counts only, not which Dashboards or whose. The number is still counted once, in your Workspace.

| Rule | Detail |
| --- | --- |
| Who may offer | The Metric Owner, or a Workspace Owner who can see the Metric. An Admin only for a Metric they own. Not Guests or Access Keys. |
| Where to | Another Workspace of your Organisation that accepts Offers |
| Cannot be offered | A Rating, an archived Metric, a Metric hidden from lists, or one that adds up other Metrics or uses offered numbers |
| Passing on | An offered number cannot be offered on |

## Who in the target can see it

By default only the **members** of the receiving Workspace see the number: its Owners, Admins and Members.

| Person or link | Sees it by default? |
| --- | --- |
| Owner, Admin, Member | Yes |
| Guest | No. A Dashboard with the number cannot be shared with a Guest. |
| View Link, Access Key, Personal Webhook | No |
| A Deck or Snapshot that goes to people outside the members | No |

Each Offer has switches under it on the **Offers** card. The Metric Owner or a Workspace Owner can change them.

### Let people outside the members see it

1. Open the Metric's **Settings** tab.
2. Under the Offer, tick **Let people outside the target Workspace members see it: View Links, Guests, Decks shared by link, API and keys**.

Now a Guest you share a Dashboard with sees the values on it. A Guest still gets no page for the number and no entry on their Metrics page.

To take it back, untick the box and confirm. Guests and links that saw the number see **Not available** in its place. An analysis over several offered numbers shows outside only if every one of them allows it.

### Allow it in calculated Metrics

The receiving Workspace can use the number in a calculation only if you tick **Allow use in calculated Metrics** and confirm.

Think first: a calculation over one number is an exact copy, and the copy stays with the other Workspace.

| What happens | Detail |
| --- | --- |
| The calculated Metric | An ordinary Metric there. Its page says "Calculated from offered numbers. Uses numbers offered by" and names the Workspaces. It cannot have an Alert yet. |
| Who sees it | Only members, unless every offered number in it may go outside the members |
| The Offer ends or the switch goes off | It shows "Source withdrawn" and takes no new values. Its Owner is told once, and can select **Resume** after the number is offered again. |
| Values already worked out | Stay in the other Workspace, even if the person who offered is erased or the source is deleted. They may still be personal data. |
| What you see | On your Offer, "used in 2 calculated Metrics", later "n values kept". You cannot delete them. |
| Records | Both Audit Logs record it, without values or formulas |

## Its page

In Northwind Sales, the number appears on [Metrics](app:/metrics) under **Offered to this Workspace**, grouped by the Workspace it comes from.

1. Open [Metrics](app:/metrics).
2. Under **Offered to this Workspace**, select **Revenue**.

The page says "Offered by Northwind Finance" and shows the latest value, the change, the Target, the owner, a chart and a table of final values (the latest 1,000).

When the Offer has ended, the page is not found. There is no Thread on it.

To put it on a Dashboard, pick one under **Use it** and select **Add to a Dashboard**. To question it, select **Analyse**. On a Dashboard the widget says "Offered by Northwind Finance".

You cannot edit the number, send values or set a new Alert from this page. Guests and Access Keys do not get the page.

### Write a note or ask a question

Under **Notes and questions**, choose a **Period**, type a **Note** and select **Add note**. Or type a **Question** and select **Ask**. You can also choose **Notes and questions…** in a widget's **Options** menu.

Only your Workspace reads these, never the one that offers the number, a Guest, a View Link or an Access Key. They are hidden when the Offer ends, and come back if the number is offered again.

## Like any other number

In the receiving Workspace, members use an offered number mostly like their own: on Dashboards and when presenting them, on the Front page (under **Also on this dashboard**), in [Analyze](19-analyze.md) and in [Decks](20-decks-and-themes.md).

- You can share a Deck that shows it with a colleague who is a member.
- The **Target** comes with the number, for the same periods as its values. A Target for a period ahead is not passed on.
- **Heads-ups** include it, also in Heads-up messages. You can mark one **Not useful** or mute the number. Guests get none.
- **Alerts** on an offered number stop when the Offer ends. Under Your settings you can change what one waits for. One that waits for a value not in by the Due Date works only if the source has a Due Date, and goes to no Personal Webhook.
- **Templates and Starter Kits** can hold a widget or slide with it only while the Offer reaches beyond the members. The template keeps no number and no source name: whoever uses it picks a Metric.

### Exports and View Links

| Output | What happens to an offered number |
| --- | --- |
| PDF or PowerPoint by a member | Its slide is in the file only if the Offer reaches beyond the members. The file does not mark it or name its source. |
| View Link | Shows it only if the Offer allows it. The **View links** window says how many offered numbers the Dashboard shows. |
| Starter Kit | Leaves out calculated Metrics made from offered numbers |
| Workspace Export | Lists Offers by name, never their values. A calculation over offered numbers goes in as a plain Metric with its kept values and a note, without the formula. |

## Withdraw an Offer

1. Open the Metric's **Settings** tab.
2. Under **Offers**, select **Withdraw**.

The card keeps the line, for example "Withdrawn, 2026-12-23". In Northwind Sales, widgets and Deck slides that showed the number say **No longer available**, and it leaves the Metrics page.

| Also happens | Result |
| --- | --- |
| The receiving Workspace stops accepting Offers | The Offer ends |
| The person who made it loses the right to offer, for example when the Metric changes owner | The Offer ends |
| You archive the Metric | The Offer pauses: "Paused while Revenue is archived". **Bring back** the Metric to resume. |
| A saved or pinned analysis used it | It carries on and says "n of m inputs used". Its title is the general question, and Guests, View Links and keys get nothing of it. |
| Heads-ups were about it | They stop. A message that has not left yet is not sent. |
| An earlier Snapshot showed it | The Snapshot keeps its copy for members of the receiving Workspace |

## Where a company stands, without naming anyone

A fund with its own Workspace, in the same Organisation as its companies, can show one company where it stands among its peers. No company sees another's name or number. This needs the Portfolio plan. Without it you do not see the box or the settings below, except a box already ticked or a view already published, which stay so you can switch it off.

For example, Northwind Capital collects Revenue from seven companies and shows Northwind Sales its place.

### Company: let the fund count your number

1. Offer the Metric to the fund's Workspace, as above.
2. Under that Offer, tick **May count in the fund's anonymous view**.

It is off by default. Untick it at any time; this takes your number out of every view at once.

### Fund: publish a view

You need offered numbers from at least five companies with the box ticked, one Metric per company.

1. In the fund's Workspace, as Owner, open [Workspace settings](app:/settings/workspace).
2. Under **Anonymous views**, choose **The company's own Metric**.
3. Tick the **Peers to compare it with (one Metric per company)**. Include the company's own.
4. Keep or raise **Show only with at least this many companies** (5 or more).
5. Select **Publish**.

The view appears in the list below. Select **Withdraw** to take it back.

### What the company sees

Members of the company who can see the Metric find **Where you stand among peers** at the top of their Metrics page. With seven companies, Northwind Sales reads: "Revenue: $388,000 (November 2026). You are in the lower middle of 5 to 9 companies. The middle is about $450,000."

| Companies counted | The card shows |
| --- | --- |
| 5 or 6 | Your number, your quarter (top quarter, upper middle, lower middle or bottom quarter) and a range such as "5 to 9" |
| 7 to 9 | Also the rounded middle |
| 10 or more | Also the range of the middle half |
| Fewer than the minimum, or the fund's plan ends | **Not available** |

It never shows a lowest or highest value, a list, a name or a rank. Guests, View Links and Access Keys see nothing of it. The figures stay as first shown until the fund publishes again.

## What an Offer does not stop

A person who may see an offered number can still read it out, take a screenshot or copy it elsewhere. The number's owner can send a Snapshot of it by hand.

## Related

- [Dashboards](17-dashboards.md#numbers-offered-by-another-workspace)
- [Decks and themes](20-decks-and-themes.md)
- [Workspace settings](25-workspace-settings.md)
