<!-- part: Understanding Ziffr -->
<!-- covers: packages/core/src/visibility.ts, packages/core/src/sharing.ts, packages/core/src/dashboards.ts; terms: Share, Viewer, Editor, Group, Metric Owner, Derived Metric, Correction -->
# Working together

Several people can work in one Workspace. Each person brings their own Metrics, and each person owns what they create. Nobody sees anything of anyone else's until it is shared.

This chapter shows how that works with an example, then lists the ways to bring Metrics together, who may change what, and what to check when something looks wrong. The exact rules for who sees a Metric are in [Who sees a Metric: all the ways](10-metrics.md#who-sees-a-metric-all-the-ways); this chapter does not repeat them.

## An example

Three people, A, B and C, work in one Workspace.

- A owns the Metrics M1 and M2.
- B owns M3 and M4.
- C owns M5 and M6.

| Step | What happens | A sees | B sees | C sees |
| --- | --- | --- | --- | --- |
| 1 | They all join. Nothing is shared. | M1, M2 | M3, M4 | M5, M6 |
| 2 | A makes the dashboard D with M1 and M2. | M1, M2 | M3, M4 | M5, M6 |
| 3 | A shares D with B and C as **Editor**. | M1, M2 | M3, M4, and M1, M2 on D | M5, M6, and M1, M2 on D |
| 4 | B adds M4 to D. Ziffr first asks B: "2 people will also see this Metric", and B says yes. | M1, M2, and M4 on D | M3, M4, and M1, M2 on D | M5, M6, and M1, M2, M4 on D |
| 5 | C adds M5 to D, after the same question. | M1, M2, and M4, M5 on D | M3, M4, and M1, M2, M5 on D | M5, M6, and M1, M2, M4 on D |
| 6 | B takes M4 off D again. | M1, M2, and M5 on D | M3, M4, and M1, M2, M5 on D | M5, M6, and M1, M2 on D |

Points to notice:

- **Step 2 changes nothing for B and C.** A dashboard nobody has been given is seen by its owner only, and A already sees M1 and M2.
- **Step 3 gives B and C the Metrics on D**, not A's other Metrics, and not each other's. They see M1 and M2 because they are on D.
- **A Metric you add stays yours.** In step 4, B still owns M4. C sees it only through D. The Metric Owner decides who else sees it, and B can change its Share any time.
- **Step 6 takes the view away again.** C no longer sees M4, unless another way remains open: a Share of M4 that names C, or another dashboard or deck shared with C that shows it.
- **A dashboard gives its owner every Metric on it, also those others add.** A sees M4 and M5 through her own D, for as long as they are on it. That is why B is asked before adding M4: A and C would newly see it. Only a yes adds it; the question names the people B may see and says how many more there are.

An Editor may add only a Metric they see themselves, and arranging the widgets is all they change: sharing the dashboard stays with A.

## Three ways to bring Metrics together

1. **Share one Metric** with a person or with a [Group](16-workspace-settings.md#groups-and-away-dates), as **Viewer** or **Editor**. Use this when someone needs a particular Metric.
2. **Share it with Everyone in the workspace.** This is a Group that holds every Member, now and later, but never a Guest. Use it for numbers the whole team should see.
3. **Put Metrics on a shared dashboard or deck.** Everyone the dashboard or deck is shared with sees those Metrics through it. See [Sharing](12-dashboards.md#sharing) and [Sharing a deck](14-decks-and-themes.md#sharing-a-deck).

Being a Member of the Workspace gives you no Metric by itself. For the exact rule, and what stays open when you remove one way, see [Who sees a Metric: all the ways](10-metrics.md#who-sees-a-metric-all-the-ways).

## Who may change what

- **The owner changes the Metric.** The Metric Owner shares it, deletes it, chooses its Workflow and Stand-ins, locks periods and accepts Corrections. An **Editor** of the Metric may also change its description, its Sources, its Target Series and Projections, and who submits it. See [Sharing a Metric](10-metrics.md#sharing-a-metric).
- **A dashboard Editor arranges the widgets.** An Editor of a dashboard arranges and changes widgets and Findings, changes the name, introduction and Theme, and takes Snapshots. Sharing, View Links and deleting stay with the dashboard's owner. See [Sharing](12-dashboards.md#sharing). Being an Editor of the dashboard does not make you an Editor of the Metrics on it.
- **Correcting someone else's value.** Anyone answering a question or task about a value can propose a Correction in its Thread. It takes effect only when the Metric Owner accepts it. A late value for a locked period is handled the same way. See [Locks and corrections on a Metric](10-metrics.md#locks-and-corrections-on-a-metric).

## Calculating from someone else's Metrics

A calculated Metric (a Derived Metric) can use only Metrics of your Workspace that you own or edit, or numbers another Workspace of your Organisation offers you with calculations allowed. Being shown a Metric is not enough, because a calculated Metric shows its inputs' values to everyone it is shared with.

There are three ways around it:

- The owner of the input Metric makes you an Editor of it. You can then pick it.
- The owner builds the calculation, and shares the result.
- The other Workspace offers you the number with **Allow use in calculated Metrics** switched on. Ziffr then keeps the worked-out values as your Workspace's own. See [Offered Metrics](21-offered-metrics.md) and [Calculated from other Metrics](10-metrics.md#calculated-from-other-metrics).

If you later lose the right to edit one of the inputs, the calculated Metric shows no values until you may again. See [Calculated from other Metrics](10-metrics.md#calculated-from-other-metrics).

## Privacy in practice

- **Everyone on a dashboard sees everything on it.** Everyone the dashboard is shared with sees every Metric on it.
- **The Share panel tells you first.** When sharing would show someone a Metric they could not see before, the line under their name says so, for example "They will also see Cost, Margin and 2 more". Read it before you share.
- **Guests see only what is shared with them.** A Guest is not part of Everyone in the workspace, and a Guest can never be an Editor of a Metric.
- **Who can see this** on a dashboard lists every person and why they have access.

## Three typical setups

**A family.** One person starts the Workspace and invites the others as Members. Everyone keeps their own Metrics, such as a weekly run or a monthly savings figure, and shares them one by one. One shared dashboard holds the numbers the whole household looks at together.

**A small team.** Each person owns the Metrics of their own area. The team makes one dashboard for its weekly meeting and shares it with Everyone in the workspace. Members who help build it become Editors and add their own Metrics. The manager is made an Editor of the Metrics that go into a calculated margin.

**An agency.** The agency keeps one Workspace with a Member for each account manager, and a Group for each client team. Each manager owns the Metrics of their clients. A client's dashboard is shared with the account manager's Group, and the client sees it as a Guest with a Share, or through a View Link. A [Starter Kit](19-starter-kits.md) sets up the same Metrics for each new client.

## If something looks wrong

- **"My colleague cannot see my Metric."** Membership grants nothing. Open the Metric, choose **Share**, and give the person, or a Group they are in, a role.
- **"My colleague still sees it after I removed the Share."** Another way is still open: they submit it, they own it, or it is on a dashboard or deck shared with them, or a Group they are in still has a Share. Open **Who can see this** on the dashboard, or look at the Metric's Share, to find which one.
- **"I cannot pick a Metric for my calculation."** You may calculate only from Metrics you own or edit. Ask the owner to make you an Editor of it.
- **"A colleague sees a Metric I did not mean to show."** It is on a dashboard or deck shared with them. Take it off, or change the Share of the dashboard.
