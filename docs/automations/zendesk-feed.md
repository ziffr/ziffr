# Zendesk support numbers to Ziffr (Automation Template for a Feed)

With this n8n workflow, tickets opened and solved, the open backlog, satisfaction ratings and the average hours to the first reply arrive in Ziffr from Zendesk without anyone typing them. It runs on your [Feed](../guides/feeds.md)'s schedule (every day at 9 as shipped) and fills the last ended day, week, month, quarter or year of each Metric.

It is an [Automation Template](README.md): a file you import into your own n8n. It only reads. For the counts it asks Zendesk's search for a number, and no ticket is read. For the hours to the first reply it has to read the period's tickets (see [Hours to the first reply](#hours-to-the-first-reply)). Either way only `{ metric, period, value }` reaches Ziffr.

<!-- tried:start n8n/zendesk (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

**How far it was checked:** the workflow's code is tested against made-up answers. No query has run against a real Zendesk account. Before you rely on it, run the same search in Zendesk for each figure you use and compare.

## Set up

First, in Ziffr, make the Metrics and a [Feed](../guides/feeds.md) (you need to be a Workspace Owner or Admin). The [Customer support Starter Kit](../../packs/customer-support.pack.json) has weekly help desk Metrics to begin with; check each Metric's definition against the figure you give it.

<!-- steps:start n8n/zendesk (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. Sign in to Zendesk as an **admin account used for nothing else**: the workflow acts as the admin who creates the OAuth client, and stops working when that admin loses the right. It must see all the tickets you want counted.
2. In **Admin Center, Apps and integrations, APIs, OAuth clients** add a client of the kind **Confidential**. Where your Admin Center lets you limit the client's scopes, allow `read` only. Copy the **identifier** and the **secret** (shown once).
3. In n8n make an **OAuth2 API** credential named `Zendesk OAuth2`: Grant Type **Client Credentials**, Access Token URL `https://yourcompany.zendesk.com/oauth/tokens`, the identifier as client ID, the secret, Scope `read` (never leave it empty: Zendesk then gives `read write`), Authentication **Body**. Under **Allowed HTTP Request Domains** choose your Zendesk host only. n8n fetches new access tokens by itself; no one has to sign in again.
4. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
5. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `zendesk-feed.json`.
6. Open the **Settings** node: your Zendesk address (`instanceUrl`, such as `https://yourcompany.zendesk.com`; only a `zendesk.com` address is taken, since the token is sent there) and your time zone.
7. In Ziffr make your Metrics (day, week, month, quarter or year) and give each its **figure text** on the Feed (the optional **Figure** next to the Metric), such as `tickets-opened` or `tickets-open` (`first-reply-hours` needs a Feed that updates as state and a Metric set to **Average**). For one group add `:group=` and its id. The guide lists the figures.
8. Choose the credential `Zendesk OAuth2` in **Read totals** and in **Read first replies**.
9. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
10. Press **Execute workflow** once (it files the last period that has ended and is still empty), compare every count with a Zendesk search for the same period, and activate the workflow (newer n8n: **Publish**).
11. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare one count with the same search in Zendesk. Far too few means the admin behind the OAuth client cannot see all tickets, or the group id is wrong.
- An answer 401 or 403 from Zendesk means the client secret is wrong or changed, the scope is missing, or the admin lost the right. An answer 429 means too many searches in a minute. An answer 401 or 403 from Ziffr means the Feed Key is wrong, ended or revoked.

<!-- steps:end -->

## Sign-in, and what expires when

The workflow signs in with **OAuth client credentials**: n8n holds the client identifier and secret and asks for a new access token whenever Zendesk refuses the old one. It does not use an API token: Zendesk is retiring those, and all of them stop working on 30 April 2027.

| What | How long it lasts | What you do |
|---|---|---|
| Access token | 30 minutes by default for clients made from 30 April 2026 | Nothing: n8n fetches a new one. |
| Refresh token | There is none with this grant | Nothing. |
| Client secret | Zendesk's documentation names no end date | When you make a new one, paste it into the n8n credential. |
| The admin who made the client | Until that account is removed or loses the right | The client acts as this admin. Use an account kept for this. |

**The token acts as the admin who made the OAuth client**, not as a narrow service user: it can read what that admin can read. Keep the scope `read`, and limit the client's allowed scopes to `read` where Zendesk offers it, so that the secret cannot be used to change anything. Do not leave the scope empty: Zendesk then gives `read write`.

n8n's own **Zendesk** node is not used: its credentials are an API token or a sign-in by a person, and it has no search count.

## The figures

Each Metric says which figure it is, on its Feed line in Ziffr (the field **Figure**). A period runs from its first day at 0:00 to the day after its last day, in the time zone of **Settings**.

| Figure | What it counts (Zendesk search) |
|---|---|
| `tickets-opened` | Tickets created in the period. |
| `tickets-solved` | Tickets whose solved date lies in the period, as Zendesk holds it when the flow runs. See below. |
| `tickets-open` | The backlog: tickets not yet solved (`status<solved`: new, open, pending, on-hold), as it stands when the flow runs. |
| `tickets-open-high` | The same, priority high and urgent only. |
| `satisfaction-good` | Tickets solved in the period that are rated good (with or without a comment) when the flow runs. |
| `satisfaction-bad` | The same, rated bad. |
| `first-reply-hours` | The hours to the first reply, one row for each ticket created in the period that has a reply. Ziffr averages them. |

**One group:** add `:group=<id>`, such as `tickets-open:group=360001234567`. The id is the number at the end of the group's address in Admin Center. A figure that is not listed, or a group that is not digits, is skipped with its reason and never reaches a search. A Metric without a figure is not filled.

**"Solved" is not an exact count.** Zendesk keeps one solved date on a ticket. A ticket that is solved, reopened and solved again is counted at most once, so an earlier period can show fewer tickets if you search it again later. We expect deleted tickets to be missing from the search, but this is not yet tried. Ziffr fills each period once, so a value stays as it was counted.

**Satisfaction is by solve date, not by rating date.** Zendesk's search cannot count ratings by the day they were given. A customer who rates after the flow has run is not counted: `closingDays` does not delay a figure, so read these as "rated so far". The search finds the ticket's current rating. Whether the newer customisable satisfaction surveys are found by it is not confirmed.

**Open tickets read late.** The backlog cannot be read for a past day. A run within two days after the period ended files it as it stands; a later run does too, with a note that it is approximate (a Feed made with **New Feed** saves no Value Notes: only the run's output says so).

**Zero.** A 0 is sent only when the user sees such tickets at other times. If it sees none at all (no right, a wrong group id, or no rated ticket for a satisfaction figure), nothing is sent and the run says so.

**Dates are checked.** For each date field a figure uses (`created`, `solved`), the workflow also asks, in the same group and rating, for tickets from before 1971 (must be 0) and from 1971 on (must be above 0). If Zendesk left a date out or did not understand it, one of the two comes out wrong: nothing is sent for that figure and the run says why. So a figure by solved date is sent only once a ticket has been solved.

There is no ratio such as a satisfaction score: send `satisfaction-good` and `satisfaction-bad` and make the share in Ziffr as a calculated Metric.

**Not included: SLA breaches and resolution time.** The template asks for neither.

Example: the weekly Metric "Tickets solved, Billing" takes `tickets-solved:group=` and the billing group's id. The first run on a Monday sends last week's count.

## Hours to the first reply

The figure is an **average**, not a median. The workflow sends one row for each ticket, with that ticket's hours, and Ziffr makes the period's figure by averaging the rows. So it needs two things, and sends nothing without them (the run says which is missing):

- a Feed that **updates as state** (the newest set of a period replaces the Feed's earlier one);
- a Metric whose **How a period's value is made** is **Average**.

A description to give the Metric, so that readers know what the number is:

> **Description:** The average hours from a ticket being opened to the first reply.
>
> **How is it calculated:** The average, over the tickets opened in the period that had a reply when the number was fetched, of Zendesk's first reply time in calendar hours (nights and weekends count; business hours are not used). Tickets without a reply are left out, and replies given later are not added.

- Ziffr fills a period once, on the first run after it ends. A ticket opened near the end of the period and not yet answered is left out, which makes the average look better than it will end up. Compare before you rely on it.
- The hours are Zendesk's own `reply_time_in_minutes.calendar`, divided by 60. What Zendesk counts as a reply is its definition.
- The [Customer support Starter Kit](../../packs/customer-support.pack.json) Metric **First response time** speaks of the tickets *answered* in the week. This figure is over the tickets *opened* in it: change the Metric's text if you use it.
- One run sends 500 rows at most, so up to 500 replied tickets over all its Metrics of hours and counts together. A set that does not fit is not sent at all. Use a day or week Metric, or one group. More than 1,000 tickets opened in a period are not read.
- **What n8n sees:** Zendesk has no search that returns reply times alone, so each found ticket arrives in n8n with its subject, description and the other fields of the ticket. Nothing of it is sent to Ziffr. n8n's run history keeps it, unless you turn saving off in the workflow's settings.

## How Zendesk is read

| What | How |
|---|---|
| Counts | `GET /api/v2/search/count` with a query of fixed words, the period's two instants in UTC and, if asked, `group:<id>`. |
| Pace | Five searches every three seconds; a refused one is tried again. Search has a rate limit of its own. |
| Zero check | One more search without dates for each figure's scope. |
| Hours to the first reply | `GET /api/v2/search` with the same query and `include=tickets(metric_sets)`, 100 tickets a page, after the count. If the tickets handed over are not as many as counted, or one comes without reply times, nothing is sent. |

| File | Direction | What it does |
|---|---|---|
| [`zendesk-feed.json`](zendesk-feed.json) | Zendesk to Ziffr | Asks Ziffr which periods are empty, picks the figure of each Metric, asks Zendesk for the counts and reply times and sends the values. |

## Limits

- Not yet tried against a real account. In particular, that Zendesk's search hands over reply times with `include=tickets(metric_sets)` is taken from its documentation only.
- Only an account at `<name>.zendesk.com`: a host-mapped address of your own is not taken.
- Zendesk indexes new and changed tickets for search after up to a few minutes.
- Tickets closed for 120 days are archived. Zendesk's search finds them, but its documentation does not say whether this count does; be careful when you fill old or year periods, and compare.
- Whether `solved` takes a time of day as `created` does is not confirmed by Zendesk's documentation. Compare the first figures, in particular around midnight.
- The counts are those the admin behind the client may see.

## Related

- [Feeds](../guides/feeds.md)
- [Automation Templates](README.md)
