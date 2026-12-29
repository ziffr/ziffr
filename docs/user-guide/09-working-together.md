<!-- part: Numbers -->
<!-- covers: packages/core/src/visibility.ts, packages/core/src/sharing.ts, packages/core/src/dashboards.ts; terms: Share, Viewer, Editor, Group, Metric Owner, Derived Metric, Correction -->
# Working together

Here you learn how several people work in one Workspace without seeing each other's numbers by accident. Read it when you share a number or a dashboard for the first time, or when someone sees more or less than you expected.

Each person brings their own Metrics and owns what they create. Being a Member gives nobody a single Metric. The exact rules are in [Who sees a Metric: all the ways](12-managing-metrics.md#who-sees-a-metric-all-the-ways).

## Share one Metric

1. Open the Metric, for example "Revenue", and choose **Share**.
2. Next to a person or a [Group](26-members-and-access.md#groups-and-away-dates), choose **Viewer** or **Editor**.
3. Close the window. They now see the Metric.

A **Viewer** reads it. An **Editor** also changes its description, Sources, Target Series, Projections and who submits it.

To bring in someone new, Owners and Admins can use **Invite and share** in the same window: enter the email address, choose Member or Guest, and Viewer or Editor. They see the Metric only once they accept.

## Share with the whole team

1. Open the Metric and choose **Share**.
2. Under "Share with a Group", choose **Everyone in the workspace** and give it a role.

This Group holds every Member, now and later, but never a Guest. Use it for numbers the whole team should see.

## Share numbers on a dashboard or deck

Everyone you share a dashboard or deck with sees every Metric on it.

1. Open the dashboard, for example "Weekly numbers", and choose **Share**.
2. Pick people or Groups as **Viewer** or **Editor**. Read the line under each name: if sharing would show them a Metric they could not see, it says so, for example "They will also see Cost, Margin and 2 more".

See [Sharing](18-findings-and-sharing.md#sharing) and [Sharing a deck](20-decks-and-themes.md#sharing-a-deck).

To check who sees a dashboard, open the dashboard's **⋯** menu and choose **Who can see this**. It lists every person and why they have access.

## Work on one dashboard together

A dashboard Editor arranges and changes widgets and Findings, changes the name, introduction and Theme, and takes Snapshots. Sharing, View Links and deleting stay with the dashboard's owner. An Editor can add only Metrics they see, and being an Editor of the dashboard does not make them an Editor of those Metrics.

When you add a Metric that others on the dashboard cannot see yet, Ziffr asks first, for example "2 people will also see this Metric". The question names the people you may see and says how many more there are. Only a yes adds it.

### Example: what each person sees

Mia (Finance lead), Jonas (Support lead) and Priya (Head of People) work in one Workspace. Mia owns Revenue and Operating costs, Jonas owns Open tickets and First response time, and Priya owns Headcount and Sick days.

| Step | What happens | Mia sees | Jonas sees | Priya sees |
| --- | --- | --- | --- | --- |
| 1 | Nothing is shared | Her two | His two | Her two |
| 2 | Mia makes a dashboard with Revenue and Operating costs | Her two | His two | Her two |
| 3 | Mia shares it with Jonas and Priya as **Editor** | Her two | His two, and Mia's on the dashboard | Her two, and Mia's on the dashboard |
| 4 | Jonas adds First response time, after the question | Her two and his on the dashboard | His two and Mia's | Her two, Mia's and First response time |
| 5 | Priya adds Headcount, after the question | Hers, plus First response time and Headcount | His two, Mia's and Headcount | Her two, Mia's and First response time |
| 6 | Jonas takes First response time off | Hers and Headcount | His two, Mia's and Headcount | Her two and Mia's |

What to notice:

- Making a dashboard shows nothing to anyone else until it is shared.
- Sharing it shows the Metrics on it, not the owner's other Metrics.
- A Metric you add stays yours. You decide who else sees it, and you can change its Share at any time.
- Taking it off closes that way again, unless another way is open: a Share of the Metric, or another shared dashboard or deck that shows it.
- The dashboard owner sees every Metric on it, also those others added. That is why the person adding is asked: others would newly see the Metric.

## Who may change what

| Task | Who |
| --- | --- |
| Share, delete or lock a Metric, choose its Workflow and Stand-ins, accept Corrections | The Metric Owner ([Sharing a Metric](12-managing-metrics.md#sharing-a-metric)) |
| Change its description, Sources, targets, Projections and Submitters | The Metric Owner and Editors |
| Arrange a dashboard | The owner and dashboard Editors |
| Share or delete a dashboard | The dashboard owner |

Anyone who answers a question or task about a value can propose a **Correction** in its Thread. It counts only when the Metric Owner accepts it. A late value for a locked period works the same way. See [Locks and corrections on a Metric](11-adding-values.md#locks-and-corrections-on-a-metric). Guests see only what is shared with them and can never be an Editor of a Metric.

## Calculate from someone else's Metrics

A calculated Metric (a **Derived Metric**) can use only Metrics of your Workspace that you own or edit, or numbers another Workspace of your Organisation offers you with calculations allowed. Being shown a Metric is not enough, because the calculated Metric shows its inputs' values to everyone you share it with.

You can get there in three ways:

- The owner of the input makes you its **Editor**. You can then pick it.
- The owner builds the calculation and shares the result with you.
- The other Workspace offers you the number with **Allow use in calculated Metrics** on. Ziffr then keeps the worked-out values as your Workspace's own. See [Offered Metrics](16-offered-metrics.md).

If you later lose the right to edit an input, the calculated Metric shows no values until you may again. See [Calculated from other Metrics](12-managing-metrics.md#calculated-from-other-metrics).

## Three typical setups

- **A family.** One person starts the Workspace and invites the others as Members. Each keeps their own Metrics, such as a weekly run or monthly savings, and shares them one by one. One shared dashboard holds the numbers the household looks at together.
- **A small team.** Each person owns the Metrics of their area. The team shares one weekly meeting dashboard with Everyone in the workspace, and those who help build it are Editors and add their own Metrics. The manager is an Editor of the Metrics behind a calculated margin.
- **An agency.** One Workspace, a Member for each account manager and a Group for each client team. Each manager owns their clients' Metrics, and each client dashboard is shared with the manager's Group. The client sees it as a Guest with a Share, or through a View Link. A [Starter Kit](23-starter-kits.md) sets up the same Metrics for each new client.

## If something looks wrong

| Problem | What to do |
| --- | --- |
| "My colleague cannot see my Metric" | Being a Member grants nothing. Open the Metric, choose **Share** and give them, or a Group they are in, a role |
| "They still see it after I removed the Share" | Another way is open: they own or submit it, or it is on a dashboard or deck shared with them, or a Group they are in still has a Share. Check **Who can see this** on the dashboard and on the Metric (the Metric Owner or a Workspace Owner can), and the Metric's Share. If the dashboard or deck is one you cannot see, the Share window tells the Metric Owner and offers **Take it off dashboards and decks I can't see** |
| "I cannot pick a Metric for my calculation" | You may only use Metrics you own or edit. Ask the owner to make you an Editor |
| "A colleague sees a Metric I did not mean to show" | It is on a dashboard or deck shared with them. Take it off, or change the Share of the dashboard |

Related: [Members and access](26-members-and-access.md), [Managing Metrics](12-managing-metrics.md), [Dashboards](17-dashboards.md).
