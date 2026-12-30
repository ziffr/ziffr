# ServiceNow service desk counts to Ziffr (Automation Template for a Feed)

With this n8n workflow, incidents, resolution SLAs, requested items and closed changes arrive in Ziffr from ServiceNow without anyone typing them. It runs on your [Feed](../guides/feeds.md)'s schedule (every day at 9 as shipped) and fills the last ended day, week, month, quarter or year of each Metric.

It is an [Automation Template](README.md): a file you import into your own n8n. It asks ServiceNow's Aggregate API for counts and one average, read only. No record and no name is read, and only `{ metric, period, value }` reaches Ziffr.

<!-- tried:start n8n/servicenow (written from feed-templates.json by scripts/automation-templates/steps-docs.mjs: change the trial there) -->

Not yet tried against a real account. It is tested against recorded answers only.

<!-- tried:end -->

**How far it was checked:** the workflow's code is tested against made-up answers. No query has run against a real ServiceNow instance. Before you rely on it, compare each figure you use with the same filter in ServiceNow, in particular the SLA counts and the average resolution time.

## Set up

First, in Ziffr, make the Metrics and a [Feed](../guides/feeds.md) (you need to be a Workspace Owner or Admin). The [Customer support Starter Kit](../../packs/customer-support.pack.json) has weekly help desk Metrics to begin with; it is made for a help desk in general, not for ITSM, so check each Metric's definition against the figure you give it.

<!-- steps:start n8n/servicenow (written from template-steps.json by scripts/automation-templates/steps-docs.mjs: change the steps there) -->

1. In ServiceNow make a **user of its own** for this, set its time zone to **GMT** (the counts are wrong by some hours otherwise), and mark it **Web service access only** (or the identity type for integrations). Give it read on incidents, task SLAs, requested items and change requests and nothing that writes, such as the roles `itil` and `snc_read_only`. It must see all of these records: one who sees only some gives counts that are too low.
2. In ServiceNow set the system property `glide.oauth.inbound.client.credential.grant_type.enabled` to `true`, then register an inbound integration with the **client credentials** grant and set its **OAuth Application User** to that user. Copy the client id and secret.
3. In n8n make an **OAuth2 API** credential named `ServiceNow OAuth2`: Grant Type **Client Credentials**, Access Token URL `https://yourinstance.service-now.com/oauth_token.do`, the client id and secret, Authentication **Body**. Under **Allowed HTTP Request Domains** choose your instance's host only. n8n fetches new access tokens by itself; no one has to sign in again.
4. In Ziffr open **Connections, Coming in, Feeds** and make a Feed Key for your Feed, with an end date within a year. Copy it at once: Ziffr shows it only once. The files in these guides hold no key; an n8n or Make file downloaded in Ziffr with a new key holds it already.
5. In n8n choose **Workflows, Import from file** (some versions call it **Import JSON**) and pick `servicenow-feed.json`.
6. Open the **Settings** node: your ServiceNow address (`instanceUrl`, such as `https://yourcompany.service-now.com`; only a `service-now.com` address is taken, since the login is sent there) and your time zone.
7. In Ziffr make your Metrics (day, week, month, quarter or year) and give each its **figure text** on the Feed (the optional **Figure** next to the Metric), such as `incidents-opened` or `incidents-open`. For one assignment group add `:group=` and its sys_id. The guide lists the figures.
8. Choose the ServiceNow credential in **Read totals**.
9. In n8n open a step that talks to Ziffr and press **Connect to Header Auth** (if it shows **Select Credential**, open that and choose **Create new credential**). Name the login `Ziffr Feed Key: your Feed`, put `Authorization` in its **Name** and `Bearer ` followed by your Feed Key in its **Value**; n8n puts it on the other steps that talk to Ziffr. The note **Start here** in the downloaded file says the same. Keep the key in the login, never in the workflow, so that you can share the workflow. Where your n8n offers **Allowed HTTP Request Domains** on the login, choose **Specific Domains** and enter your Ziffr's host name only.
10. Press **Execute workflow** once (it files the last period that has ended and is still empty), compare the counts with a list filtered the same way in ServiceNow, and activate the workflow (newer n8n: **Publish**).
11. In Ziffr press **Check my setup** under your Feed, or open https://your-ziffr.example/connectors/coming-in/feeds?check=your-feed-id. It lists every Metric as ready, and says what to open and change for one that is not (for example to add the Feed under **Who submits**).

On the first run, watch for:

- In Ziffr, **Check my setup** lists every Metric as ready; the Feed's last call shows `changed`.
- The run ends green and **Send to Ziffr** shows one result for each figure.
- Compare one count in ServiceNow with the same filter. A difference of a few records usually means the ServiceNow user's time zone is not GMT; far too few means it cannot see all records.
- An answer 401 from ServiceNow means the client id or secret is wrong or changed, or the user is inactive or locked out. An answer 401 or 403 from Ziffr means the Feed Key is wrong, ended or revoked.

<!-- steps:end -->

## The ServiceNow user

| Needed | Why |
|---|---|
| A user used for nothing else | Its rights are all the workflow can do, and you can switch it off alone. |
| Time zone **GMT** | ServiceNow reads the dates in a query in the asking user's time zone. The workflow writes them in GMT, from the time zone in **Settings**. |
| Web service access only | The user cannot sign in to the screens. |
| Read on `incident`, `task_sla`, `sc_req_item`, `change_request` | `itil` gives it, and writing too; add `snc_read_only` so that it cannot write. Your instance's access rules may differ: ask your ServiceNow administrator. |

**A group's sys_id:** open the group (User Administration, Groups), right-click the form header and choose **Copy sys_id**. It is 32 characters, digits and `a` to `f`.

## Sign-in, and what expires when

The workflow signs in with **OAuth client credentials**: n8n holds the client id and secret and asks for a new access token whenever ServiceNow refuses the old one.

| What | How long it lasts | What you do |
|---|---|---|
| Access token | 30 minutes by default | Nothing: n8n fetches a new one. |
| Refresh token | There is none with this grant | Nothing. |
| Client secret | Until somebody changes it. Ziffr knows of no default end date; your company may set one. | When it changes, paste the new one into the n8n credential. |
| The ServiceNow user | Until it is deactivated or locked | Leave it out of clean-up of inactive users, or switch it on again. Its password is not used. |

Do not use n8n's **ServiceNow OAuth2 API** credential for this: it signs in as a person, and its refresh token ends (100 days by default), after which a scheduled run fails until somebody signs in again. A user name and password (basic auth) is not used either, since ServiceNow is restricting it for programs.

If ServiceNow refuses the token request, check the system property and the **OAuth Application User** of the registration. If n8n's request is refused although the values are right, try **Authentication: Body** (or **Header**). Newer releases may also want an authentication scope on the registration that allows the Aggregate API.

## The figures

Each Metric says which figure it is, on its Feed line in Ziffr (the field **Figure**).

| Figure | What it counts |
|---|---|
| `incidents-opened` | Incidents opened in the period. |
| `incidents-resolved` | Incidents whose resolve time lies in the period. A reopened and resolved incident counts once, at its latest resolution. |
| `incidents-open` | The backlog: active incidents without a resolve time, as it stands when the flow runs. |
| `incidents-open-high` | The same, priority 1 and 2 only. |
| `resolve-hours` | Average resolution time, in hours, of the incidents resolved in the period: ServiceNow's own average of **Resolve time** (calendar time, not business hours). Not sent when none was resolved. |
| `sla-met` | Completed resolution SLAs of incidents that ended in the period and did not breach. |
| `sla-breached` | Completed resolution SLAs of incidents that ended in the period and breached. |
| `requests-opened` | Requested items (`sc_req_item`) opened in the period. |
| `requests-closed` | Requested items closed in the period, whatever the outcome. |
| `changes-closed` | Change requests closed in the period, whatever the outcome. |

**One assignment group:** add `:group=<sys_id>`, such as `incidents-open:group=0123456789abcdef0123456789abcdef`. For the SLA figures it is the incident's group. A figure that is not listed, or a group that is not 32 characters of `0-9a-f`, is skipped with its reason and never reaches a query. A Metric without a figure is not filled.

There is no ratio such as "share of SLAs met": send `sla-met` and `sla-breached` and make the share in Ziffr as a calculated Metric.

Example: the monthly Metric "Incidents resolved, Network" takes `incidents-resolved:group=` and the network group's sys_id. The first run in December sends November's count.

**Open incidents read late.** The backlog cannot be read for a past day. A run within two days after the period ended files it as it stands; a later run does too, with a note that it is approximate (a Feed made with **New Feed** saves no Value Notes: only the run's output says so).

**Zero.** A 0 is sent only when the user sees such records at other times. If it sees none at all (no role, a wrong group id, or a table you do not use), nothing is sent and the run says so. The same holds when no such record has the date field filled from 1971 on, for example when nothing was ever resolved.

## How ServiceNow is read

| What | How |
|---|---|
| Counts | `GET /api/now/stats/<table>?sysparm_count=true` with a fixed `sysparm_query`; one request for each different question, and one more without dates for each table and group. |
| Average | `sysparm_avg_fields=calendar_stc`, in seconds, divided by 3600. |
| Days | A period runs from its first day at 0:00 to the day after its last day, in the time zone of **Settings**, written in GMT. |
| Wrong fields | ServiceNow can ignore a condition it does not know, and count more than asked. So for each date field a figure uses, the workflow also asks for records from before 1971 (must be 0) and from 1971 on (must be above 0), and for SLA figures for a target that does not exist (must be 0). If one comes out wrong, nothing is sent for that figure and the run says why. Other conditions are not checked this way: compare the figures once. |

| File | Direction | What it does |
|---|---|---|
| [`servicenow-feed.json`](servicenow-feed.json) | ServiceNow to Ziffr | Asks Ziffr which periods are empty, picks the figure of each Metric, asks ServiceNow for the counts and sends the values. |

## Limits

- Not yet tried against a real instance.
- Only an instance at `<name>.service-now.com`: an instance behind a web address of your own is not taken.
- The counts are those the user may see. With domain separation, the user's domain decides.
- A customised process (other fields for the resolve time, SLA definitions whose target is not Resolution) gives other numbers than your reports.

## Related

- [Feeds](../guides/feeds.md)
- [Automation Templates](README.md)
