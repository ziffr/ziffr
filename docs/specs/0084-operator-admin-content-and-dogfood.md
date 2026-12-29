# 0084 The operator's admin app, the Workspace's Content page and the dogfood numbers

> **2026-12-29:** the second factor (the authenticator app, part B: decisions 8 and 16, the Second factor page, ticket B3) was removed from Ziffr by the owner. Actions that asked for a code now need a sign-in from the last 8 hours. The text below is kept as written.

**Status:** accepted (owner, 2 December 2026). **Release:** 0.25, with the people-side work (the phone-first review and the form-first New metric are separate specs). **Tracking:** one tracking issue with a sub-issue per ticket, label `spec:0084`.

Three things the owner asked for on 2 December 2026 and approved ("yes both, 3 and 4 a and b"). Words in capitals are those of the [glossary](../../GLOSSARY.md). It builds on [0066](0066-installation-panel.md) (the panel and the Admin Address), [0031](0031-usage-and-dogfood.md) (Usage and dogfood), [0029](0029-sizes-and-limits.md), [0040](0040-team-trials.md), [0065](0065-delete-metrics-with-their-record.md) (delete with a record first) and [0071](0071-delete-your-account.md), and contradicts none of them.

## Decided by the owner, 2 December 2026

The owner answered yes to the first sixteen as recommended; decisions 17 to 23 were added on 3 December 2026 after the review of the admin app and its approved mock-up, and where they differ from an earlier decision they win. He had decided before: the operator app is called admin.ziffr.net and answers on that host, with separate pages and a left navigation (decisions 1 and 2).

1. **Part B, one app, two addresses.** On hosted Ziffr the admin pages answer on admin.ziffr.net only; app.ziffr.net/installation answers "not found" there. Self-hosters without an Admin Address get the same pages under `/installation`; with one, as 0066 says. Same code, same pages.
2. **Part B, shape.** Pages and left navigation as in "Page structure" (regrouped by decision 21), the old `/installation` shows the Overview.
3. **Part B, block.** Does blocking a person also revoke their View Links, Workspace Webhooks and Feeds? Answered **no** here; **reversed by decision 17** (a block now ends what the person made).
4. **Part B, closing a Workspace.** Add "Close" and "Reopen" as a state of their own (nobody can add or send, Owners and Admins may sign in and download, keys and Connector links stop and come back on reopening), not the trial close that deletes.
5. **Part B, trials.** Extend a running trial (built: at most 30 days from the day of the change) and add "End now" (the trial's ordinary end with its grace days). An ended trial is reopened only by "Reopen" within its grace days.
6. **Part B, deleting a Workspace.** The operator never downloads content, so the operator's deletion is a **request** that waits seven days: the Owners are emailed, may export (their own Workspace Export) and may cancel; then it runs as in 0071. Typed name to confirm. **Amended by the owner, 8 December 2026:** any Owner of the Workspace may also delete it at once (**Delete now**: typed name and a confirmed warning, before or during a waiting request; the same refusals; the other Owners are emailed that it is gone). The seven days still hold for the operator's deletion and for a request left to run.
7. **Part B, deleting an account.** Seven days and Keep my account as 0071; the rules for the person's Workspaces and things are now decisions 18 and 19, and "Erase now" is decision 18; refused for Installation Admins.
8. **Part B, fresh check.** Destructive actions need a second-factor code verified in this session (decision 16, changed 2026-12-15: it was no older than 10 minutes), not a plain sign-in link.
9. **Part B, privacy notice.** The notice on ziffr.net names the operator's user list and the Changes log.
10. **Part C, name and place.** The page is **Content**, in the sidebar's Workspace group (Owners and Admins), at `/content`.
11. **Part C, roles.** Owner and Admin: the page, acting on what they may already see. Member: "My content", only what they own. Guest: none.
12. **Part C, hand over.** Shares stay; the previous owner stays as Editor unless "Remove previous owner's access" is ticked; the target must be a Member who may own things.
13. **Part C, hidden things.** An Owner or Admin sees another person's private Dashboard or Deck only as a count row ("Private items of Ben: 3"), never its name or content, and can hand over or archive it only as "everything of Ben's".
14. **Part A.** Switch on the Usage Feed and the GitHub Feed in the dogfood Workspace, run the Usage Feed from the same daily GitHub workflow as the downloads, and build the dashboard by hand from the Metrics below.
15. **Part A, sources.** Add small sources to the GitHub Feed for CI results and duration and for issues filed through the bridge, plus two counts from Installation Health (messages not sent, failed jobs) to the Usage totals. Docs traffic stays out.
16. **Part B, second factor.** Installation Admins need a second factor (an authenticator app, TOTP) to open any admin page, with recovery codes; required on hosted Ziffr, optional for self-hosters who may require it. Design under Security, item 3.
17. **Part B, block (replaces 3).** Blocking a person now also ends what they made: their View Links, Workspace Webhooks, Feeds, Access Keys and Personal Webhooks stop at once (built in #1905). Unblocking does not bring them back; the Owner makes new ones. The Users page still shows how many such things the person made.
18. **Part B, deleting a person.** Two paths. **Request:** waits seven days, the person is emailed, may export and may Keep my account. **Erase now:** at once, only with the person's own erasure request on record or a reason of the class "legal order"; needs the typed name, a second-factor check no older than 10 minutes and writes an audit line with the reason class. **Erased:** the account, sign-in identities, profile, Memberships, sessions, and what only they needed (their Dashboards, Decks, Views, Feeds, keys, View Links, Personal Webhooks, Calendar Links, Contacts and Drafts, Prompts to them, Delivery Preferences); their name on others' content becomes "a former member". **Stays:** audit lines (ids and counts only), values others submitted, and text copied into Snapshots or content that others own; the dialog says so in plain words. Never for Installation Admins or the last one.
19. **Part B, a person who owns a Workspace** (owner, 3 December 2026; supersedes 0071 decision 4). A person who still owns a Workspace cannot be deleted until they hand it over (Transfer ownership, built) or delete it; the screen lists each Workspace they own with "Transfer ownership" ("Make another Member an Owner") and "Delete Workspace" (its own seven days, Owners export first). No automatic succession; it may stay only as an option the person chooses. The primary path is self-service in the person's profile settings; the operator's deletion is the fallback (legal request, abuse) under the same rules. Everyone else is removed from their Workspaces and their personal data erased. GDPR gives one month for an erasure request, so the 0071 pieces come first in the build order.
20. **Part B, what the operator sees.** Account facts only (status, Workspaces by Role, last sign-in, plan, trial). Part C (Content) stays an Owner and Admin page inside a Workspace, never an operator tool.
21. **Part B, structure.** Navigation groups as in "Page structure" and the approved mock-up (`admin-app-mockup.html` in the owner's session kit).
22. **Part B, desktop first.** The owner does not need the admin app on a phone. Its screens need not follow `docs/guides/phone-screens.md` beyond not breaking (no sideways page scroll, readable at 390). This deliberately differs from AGENTS.md's phone rule, for this app only; every other screen keeps the rule.
23. **Part B, the Overview "Needs you" list.** Every item links to the exact field or row that fixes it (`/installation/connections/mail#smtp`); Health items and banners do the same.

## Problem

The owner runs the hosted Installation and reads its numbers as tables on one long page, `/installation`. He asks for the numbers as charts on a dashboard, for an admin app he finds his way in, with the plain operator jobs (find a person or Workspace, block, close, extend, delete), and for Owners of a Workspace to see, tidy and hand over everything people made there.

## Part A: Dogfood numbers

**What exists.** Ziffr's own Workspace on app.ziffr.net, the **Dogfood Workspace**, gets the download counts, stars and forks once a day from the workflow "Dogfood downloads" (`.github/workflows/dogfood-downloads.yml`, `packages/feed-github`) with a Feed Key. The Usage Feed (`packages/feed-usage`, spec 0031) reads the Installation's daily Usage totals with a Usage Key and writes them as Metrics; it is built and not switched on. Docker Compose can run it daily at 05:00 UTC.

### User stories

- As the operator, I open one dashboard and see how Ziffr grows, is used, is healthy and is talked about, as charts.
- As the operator, I see these numbers in the product I sell.

### Metrics and where each comes from

Only counts across the Installation, never content. A figure the Usage totals already hold needs no code.

| Group | Metric | Source |
| --- | --- | --- |
| Growth | Sign-ups, people, Workspaces created, trials started, kept and closed, active Workspaces and people (7 days) | Usage totals (`signups`, `people`, `workspaces_created`, `trials_started`, `trials_kept`, `trials_closed`, `workspaces_active_7d`, `people_active_7d`) |
| Usage | Values by way in, Metrics, dashboards, decks, workflows, feeds, views, API and MCP calls | Usage totals (`values_*`, `metrics`, `dashboards`, `decks`, `workflows`, `feeds`, `views_*`, `api_calls`, `mcp_calls`) |
| Messages | Emails sent | Usage totals (`emails_sent`) |
| Messages, Health | Messages not sent; failed background jobs | **New figures** from Installation Health: counts of what Ziffr records anyway, added to the Usage totals |
| Health | CI pass rate and duration of the main workflow | **New small source** in the GitHub Feed: GitHub's public workflow-run data |
| Reach | Release downloads, stars, forks | GitHub Feed, as today |
| Feedback | Issues filed through the bridge per day | **New small source** in the GitHub Feed: public issues with the bridge's label |
| Docs | Docs traffic | Out of scope: no source exists |

A new source needs a function that returns whole numbers per day, a Metric name and a Feed Key; no core read, no table, no person or Workspace name.

### The dashboard

"Ziffr, the numbers" in the Dogfood Workspace, four rows: **Growth** (lines of sign-ups and people, bars of trials started and kept, a number for active Workspaces), **Usage** (stacked bars of values by way in, lines of API and MCP calls, bars of views), **Health** (CI pass rate and duration, failed jobs, messages not sent, each with a target and limit so a bad day is a Heads-up), **Reach** (downloads, stars, forks, issues through the bridge). Shared with the operator and whom the owner names. The Overview page of Part B shows five headline numbers from the same totals and links to this dashboard.

### Steps the owner does by hand in production

1. Installation Settings, Usage: make a **Usage Key**; copy it once.
2. In the Dogfood Workspace, Settings, Feeds: make a **Feed Key** for the Usage Feed.
3. Repository secrets: the Usage Key and the Usage Feed's Feed Key, beside the existing Dogfood Feed Key.
4. The daily run: a second job in the existing workflow (recommended: one place, nothing on the server); the server's own schedule is the alternative.
5. After the first run, build the dashboard from the recipe and set targets.

### Scope, rules, demo

In: the small additions, the recipe, the daily run. Out: any figure that names a Workspace, person or content; docs traffic; a public page of the numbers. The Usage Key reads only the totals; the Feed Keys write only into the Dogfood Workspace; groups of fewer than 3 Workspaces are never broken out (0031). The demo does not show it.

### Tickets (build order)

All tickets of this spec are for release 0.25.

- **A1** Usage totals: add `messages_failed` and `jobs_failed`. Needs: nothing. Core database test. No security review (counts; check that no name or id is returned).
- **A2** GitHub Feed: CI results and duration, bridge issues. Needs: nothing. Tests with recorded responses.
- **A3** Workflow: the Usage Feed daily beside the downloads (without secrets it says so and succeeds). Needs: A1; owner steps 1 to 3.
- **A4** Guide: `docs/guides/usage.md` "Watch Ziffr in Ziffr" with the dashboard recipe. Needs: A2, A3.
- **A5** Owner, no code: steps 1 to 5.

### Test plan and guide

A1 against the database (`installation-usage.db.test.ts`): whole numbers, no key names a Workspace or person. A2 with fixtures. A3 by a manual run. Guide: `docs/guides/usage.md`, pointed to from the Installation chapter (`docs/user-guide/18-installation-settings.md`).

## Part B: Operator admin

**What exists** (spec 0066, done): `/installation` with the Settings sections (mail, Slack, Telegram, replies, limits, usage, Announcements, encryption, Changes, Installation Admins, Practice Workspace); the sub-pages Users (search, status, block, unblock, sign out everywhere), Workspaces (kind, days left, counts, limit, extend a running trial), Health and Feedback (hosted only); the Admin Address (`ZIFFR_ADMIN_URL`); Changes (the Installation audit); Usage Key and totals; claim by a one-time code. `panel-nav.tsx` draws a row of links and `panel-list.tsx` has the shared search, pager and badge.

**Missing:** one page per aspect with a left navigation; an Overview with a "Needs you" list; Users and Workspaces as tables with detail pages; the Deletions page; richer Users and Workspaces rows; close and reopen; ending a trial; deleting a Workspace or an account as an operator; an Overview with charts; a page for the audit; the fresh check; the checks of the security section.

### User stories

- As the operator, I see on the Overview what needs me today and follow each item to the exact field.
- As the operator, I move between separate pages of administration with a stable left navigation, on a desktop (decision 22).
- I find a person or Workspace and see its status in one row.
- I stop a person or Workspace, extend or end a trial, and delete an account or Workspace, each with a confirmation and a trace.
- I write app-wide messages (Announcements) and read what operators did.

### One app, two addresses

It is one app. The `Host` header decides, as 0066 has it. On hosted Ziffr, `ZIFFR_ADMIN_URL` names admin.ziffr.net: the admin pages answer on that host only, that host serves signing in and the admin pages and nothing else of Ziffr, and the app's address answers "not found" for them. A self-hoster without an Admin Address has the same pages under `/installation` of their one address; with one, exactly as 0066 and the self-hosting guide say. The pages, links and tests are the same in both; only the host check differs. Paths below are relative to the admin host's root where an Admin Address is set (`/users`) and under `/installation` otherwise; one routing helper makes both.

### Page structure (ticket B1, screens only)

Each page has its own address and a stable left navigation in groups (desktop first, decision 22; under 768 wide the pages need only not break), the shared page header and the ListPage and FormPage templates, shadcn components and the Boardroom look. B1 changes no rule: who may see or do something does not change; each page answers "not found" to everyone who is not an Installation Admin; the navigation is drawn by the page after that check, as `PanelNav` does now. One badge set (colour plus word) is used on every page.

| Group | Page | Address (under `/installation`) | Holds |
| --- | --- | --- | --- |
| | Overview | `/installation` | "Needs you" list (deletions waiting, failed jobs, messages not sent, ending trials, sign-ups that never signed in, a setting missing), each item linking to the exact field; headline numbers (Users, Workspaces, active Workspaces, trials running, values today) as small trends from the Usage totals; Health in one line; link to the dogfood dashboard |
| People | Users | `/users` | table: status, Workspaces by Role, last sign-in; filter chips (blocked, never signed in, admins); count; row menu; a person's detail page |
| People | Workspaces | `/workspaces` | table: Owners, kind, plan or limit, trial end, state; filter chips (ending trials, ended, closed, deletion pending); row menu; a Workspace's detail page |
| People | Deletions | `/deletions` | requests waiting (person or Workspace), day, status, cancel |
| Money | Trials and limits | `/trials` | the Trials and Workspace Limits sections of Settings |
| Money | Usage | `/usage` | Usage Key, daily totals, left-out Workspaces |
| Configure | Connections | `/connections` | mail, replies, Telegram, Slack, site address; each field has an anchor |
| Configure | Messaging limits | `/messaging-limits` | the Sending Limits section |
| Configure | Announcements | `/announcements` | the editor, unchanged |
| Configure | Feature access | `/features` | the small switches of the old Settings page (Marketplace, Slide editor, Check against bots) |
| Security | Administrators | `/security/administrators` | Installation Admins, claim |
| Security | Second factor | `/security/second-factor` | enrolment, recovery codes (B3) |
| Security | Encryption and keys | `/security/keys` | encryption |
| Security | Practice Workspace | `/security/practice` | exists as a section |
| | Audit | `/audit` | the Changes section, with filters (person, action, target, day) |
| | Health | `/health` | exists; each item links to its field |
| | Feedback | `/feedback` | exists (hosted only) |

**Detail pages.** A person's page: Facts, Their Workspaces (with Role), Things they made (counts), Their audit lines, Actions (sign out everywhere, block or unblock), and a **Danger zone** at the bottom (request deletion; Erase now where decision 18 allows), red, typed name, fresh check. A Workspace's page: Facts, Owners, trial and limit (give more days, end trial now, change limit), Their audit lines, and a Danger zone (close or reopen, request deletion). Row menus hold the same actions; the two most dangerous never sit loose on a row.

Old anchors (`/installation#announcements` and the rest) redirect to the page that holds the section. Each new feature lands on its own page.

### Rules (new features)

Every read and every change is a `packages/core` function that takes the Actor first and checks that the Actor is an Installation Admin. None returns a Metric, value, note, comment, dashboard or deck content, Contact, or the content of a message, and nothing signs in as someone else. Every input (ids, typed name, days, search) is validated by shape and size on the server; no filter is built from a string. Each operator action is a line in the audit with who, what id, when and the connecting network address, never an email address or name; at most 60 actions an hour per Installation Admin (as 0066). Nobody acts on themself or on an Installation Admin (block, delete). The demo and Practice Workspaces are never listed or acted on.

- **Lists.** Users: as now, plus the role counts of their Workspaces (Owner, Admin, Member, Guest), and counts of the View Links, Workspace Webhooks and Feeds they made. Workspaces: name, Owners, kind, Size, trial state and end, people by Role, Metric and dashboard counts, made, last used. One page of 50; status filters (blocked, admins; ending trials, closed, deletion pending).
- **Block and unblock.** Stops the person, everything that acts as them and, since decision 17, what they made (#1905 merged).
- **Close and reopen** (decision 4). Owners are emailed both times. A closed Workspace is deleted only through the request below, never by a timer.
- **Trials** (decision 5). Extend (built); End now runs the ordinary end of 0040.
- **Delete a Workspace** (decision 6). The typed name confirms; the request waits seven days; Owners get an email at once and reminders, may export and may cancel in one click; on the day the core decides again and runs 0071's deletion (Workspace Key destroyed first; the audit keeps the id, never the name). The operator never receives an export. Owners and Admins see "Will be deleted on 9 December" on every page.
- **Delete an account** (decisions 7, 18, 19). A request with its seven days (an operator's request never shortens them), or **Erase now** on the conditions of decision 18; the person is emailed and may Keep my account; refused for Installation Admins and while the person still owns a Workspace (decision 19). #1908 (open) refuses while the person is in any Workspace; that refusal is replaced by the owned-Workspace rule (hand it over or delete it first), and #1908 is reconciled before it merges.
- **Announcements.** Unchanged (0054), on their page, and now behind the fresh second-factor check.
- **Audit.** Every action above, plus Usage Key made or revoked, Installation Admin added or removed, setting changed, sign-in to the admin pages and refused attempts (counted, with the connecting address); kept as the Installation audit is today.
- **What an operator never sees:** Metrics, values, notes, comments, dashboards, decks, Stories, View Link contents, Contacts, the names of a Workspace's members (only its Owners, as now), a message's words. No "sign in as user".

### Screens

Left navigation and header as above. Users and Workspaces are tables (ListPages) with search, filter chips, a count, the shared pager and a row menu; a row opens the detail page of "Page structure". Destructive dialogs say what happens, what is erased, what stays and the day, and ask for the typed name and the fresh check; the deletion dialog for an owner lists the Workspaces with the two choices of decision 19. Overview is the "Needs you" list above cards with small trends.

### Demo

The demo has no Installation Admin: the admin pages answer "not found". The guide shows them with a screenshot of a seeded Installation.

### Security (design only)

Conservative; each control has a test. Nothing here names a secret, a server address or the owner's network. The owner approved the base on 27 November 2026 (security review of 0066's change: go); the threat model's entry "The Admin Address" in `docs/security/threat-model.md` is extended by the ticket that builds each item.

1. **Network.** The admin host is reachable only through the private network. The restriction is at the proxy, which judges the real connecting address of the request, never a forwarded header. Ziffr adds a second lock: it answers admin pages only for the configured host (below). The proxy rule is the server owner's work (checklist below) and is not described here.
2. **Who.** Only an Installation Admin opens any admin page. Each page and each action asks again in `packages/core` with the Actor first (a server action can be posted to any path, so the check is never only in the middleware). A non-admin and a signed-out visitor get the same "not found".
3. **Second factor** (decision 16). Today Ziffr signs people in with a sign-in link or a provider and has no second factor. Its authentication service (Supabase Auth) supports multi-factor authentication with authenticator apps (TOTP) and assurance levels, switched off in the settings and unused by the app; passkeys (WebAuthn) are not offered by it as a factor today and stay out. The smallest sound design uses what exists:
   - **Enrolment.** A page "Security, Second factor" in the admin app. An Installation Admin without a factor is sent there from every admin page until they enrol (they see nothing else of the admin app). They scan a code with an authenticator app, confirm one code, and are shown **10 recovery codes** once.
   - **Enforcement.** Every admin page and action requires a session at the second assurance level (a verified code in this session), checked on the server through the service and again in the core with the Actor first. Without it the page asks for the code; it is never offered as a way round to the sign-in link alone.
   - **Fresh check.** Destructive actions (delete, close, reopen, block, end or extend a trial, an Announcement change, an admin or setting change) need a code verified in this session (changed 2026-12-15 from the last 10 minutes); Ziffr records the time of the last verified code on the server, never in the browser, and asks for a new code when older.
   - **Recovery codes.** Ziffr keeps only hashes (slow, salted) of the 10 codes in its own table, each usable once. Using one signs the admin in at the second level, ends the old factor, and sends them to enrol a new one and see new codes. Making new codes voids the old ones.
   - **Lost device (no support backdoor).** Another Installation Admin may reset a person's factor, which needs their own fresh code, writes an audit line with both ids and emails the person. If there is no other admin, the server owner resets it from the server with the Installation's server key through a script that writes the same audit line (owner checklist below). Nobody else can, and the maker of Ziffr has no way in.
   - **Rate limits.** 5 wrong codes in 10 minutes lock that admin's admin pages for 15 minutes; 20 an hour per network address; each failure and each lock is an audit line (id and connecting address only).
   - **Self-hosters.** The setting `ZIFFR_ADMIN_MFA` is `required` or `off`. On hosted Ziffr it is `required` and cannot be turned off. A self-hosted Installation keeps `off` until its operator sets `required`, so an upgrade never locks anyone out; the self-hosting guide says how, and the authentication service's multi-factor setting must be on (Docker turns it on with the option).
   - **Claim.** Whoever claims a fresh Installation must enrol before anything else is shown when it is `required`.
4. **Sessions and cookies.** Admin sessions are separate from app sessions: the cookie is set for the admin host only, with no domain attribute, `Secure`, `HttpOnly`, `SameSite=Lax`, so a cookie of the app does not open admin and the reverse; a person signs in to each separately. The admin session lasts at most 8 hours and 60 minutes idle (changed 2026-12-15 from 30). "Sign out everywhere" ends all of a person's sessions on both hosts.
5. **Host and forgery.** Every change checks `Origin` and `Host` against the configured admin host after normalising (case, a trailing dot, an explicit default port, a differing forwarded host refused), so a look-alike host cannot reach admin pages; a missing or wrong `Origin` on a change is refused. Server actions carry Next's own token on top of this.
6. **Headers.** Admin pages send a strict Content-Security-Policy (no inline script that has no nonce, no framing: `frame-ancestors 'none'`), `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Referrer-Policy: same-origin` (not `no-referrer`, which makes browsers send `Origin: null` on plain form posts); only the sign-in page may frame Cloudflare's check; no embedding; no robots entry.
7. **Rates and lockouts.** Sign-in links keep their limits (see the threat model). Destructive actions: 60 an hour per Installation Admin (as 0066) and 10 refused codes or typed names an hour before the admin session ends.
8. **Audit.** As above: who, what, when, connecting address, id; shown on the Audit page; never an email address, name or content. Logs written by Ziffr for admin requests carry the id of the actor, never an email address or name.
9. **Limited view.** What an operator sees about a person is account facts, as listed; the privacy notice says so (ticket B12). No reading of content, no "sign in as user"; no function exists for either.
10. **Claim of a fresh Installation.** As now: the first admin claims with a one-time code written to the server log while there is none; the claim page answers on the admin host, and where an Admin Address is set, only there. A claim is an audit line. A wrong code is limited like the other attempts.
11. **Locked out (break-glass).** The server's settings can name an Installation Admin by address, and removing the last admin is refused. If the owner is locked out, restarting the server without an admin brings the one-time code back in the log, as 0071 says, and the owner claims again. This path needs the server, not the web.
12. **Deletion safety.** Typed name, seven days, emails to the Owners, one-click cancel, the deletion decided again when it runs, the audit line with the id, and no operator access to the export.
13. **Secrets and dependencies.** No admin key, Usage Key or setting value is ever sent to a browser or written to a log; secret settings stay sealed and are never shown again. The admin pages add no new dependency without the usual review.
14. **No new public surface.** No API or MCP route for any of this; Access Keys and View Links reach none of it.

**Owner checklist for the server, no values here:** (a) a DNS name for the admin host; (b) a certificate for it; (c) the proxy rule that lets only the private network reach that name and judges the connecting address; (d) the second hostname in the app's settings (the Admin Address) and in the sign-in service's allowed redirect list; (e) turn on the authentication service's multi-factor setting and set `ZIFFR_ADMIN_MFA` to required; enrol first, keep the recovery codes somewhere offline, and write down the break-glass reset from the server (owner's private runbook, not in this repository); (f) a check from outside the private network that the name does not answer; (g) after release, the first sign-in on the admin host and a look at the Audit page.

**Test plan for each control.** Database tests (`installation-admin-pages.db.test.ts`): a non-admin gets nothing from every function (2); no result holds a content key (9); a deletion request waits, can be cancelled by an Owner, is decided again on its day and its audit line holds an id (12); the age of the last verified code is read on the server (3); the hourly cap and the attempts cap (7). Unit tests: host normalisation and Origin checks (`admin-address.test.ts`, `middleware.test.ts`) including trailing dot, case, port and forwarded host (5); cookie attributes and that the app's cookie is not accepted on the admin host and the reverse (4); response headers (6). Second factor: enrolment is required before any page; a session below the second level gets nothing; a code older than 10 minutes is refused for destructive actions; a recovery code works once and ends the factor; reset needs another admin's fresh code and is audited; lockout after 5 failures (database and unit tests). A script (`scripts/check-admin-host.sh`) run by the owner from outside the private network: the admin name must not answer, and the app's address must answer "not found" for admin paths (1). Every Part B ticket needs the Opus security review.

### Tickets (build order)

- **B1** Pages and left navigation: the grouped pages above (Settings split into short pages, anchors per field), the Overview with "Needs you" from existing Health data and totals, redirects, the routing helper for the two addresses. Screens only; no new rule. Needs: nothing. Release 0.25. Opus security review (short: "not found" on each page).
- **B2** Host and session base: separate admin cookie and session, Origin and host normalisation, headers, caps. Needs: B1. Release 0.25. Opus security review. Owner hand steps: server checklist.
- **B3** Second factor: enrolment page, enforcement on every admin page and action, the multi-factor setting in the settings and Docker, `ZIFFR_ADMIN_MFA`, rate limits and audit lines. Needs: B2. Release 0.25. Opus security review.
- **B4** Recovery codes and the reset of a lost factor by another admin; the server reset script. Needs: B3. Release 0.25. Opus security review. Owner hand step: the break-glass runbook.
- **B5** The fresh check (10 minutes) on destructive actions, as one shared guard. Needs: B3. Release 0.25. Opus security review.
- **B6** Users and Workspaces as tables (columns, filter chips, count, row menu) and the detail pages of a person and a Workspace with their Danger zones. Needs: B1. Release 0.25. Opus security review.
- **B7** Audit page with filters and the connecting address; every later action writes its line. Needs: B1, B3. Release 0.25. Opus security review.
- **B8** Close and reopen a Workspace (new state, migration). Needs: B5, B6. Release 0.25. Opus security review.
- **B9** End a trial now. Needs: B5, B6. Release 0.25. Opus security review.
- **B15** Spec 0071 tickets 2 to 4 as the prerequisite of B10 and B11: the seven-day plan and job, the mails, the hand-over of places, and the owned-Workspace rule of decision 19 . Needs: nothing; builds first, GDPR gives one month. Opus security review.
- **B16** Deletions page: requests waiting for people and Workspaces, day, status, cancel. Needs: B10, B11.
- **B10** Deletion request for a Workspace (table, seven days, emails, cancel, job). Needs: B5, B6, B7, B15. Release 0.25. Opus security review.
- **B11** Operator request to delete an account, and Erase now (decision 18, reason class in the audit line). Needs: B10, B15. Replaces #1908's refusal while in any Workspace; #1908's refusal text "close the Workspace" must say hand it over or delete it first. Release 0.25. Opus security review.
- **B12** Privacy notice on ziffr.net names the user list and the Audit. Docs only; the owner publishes. Release 0.25.
- **B13** Overview charts and link to the dogfood dashboard. Needs: B1 and Part A. Release 0.25.
- **B14** Guide: chapter 18 becomes "The Installation admin app", edited with each ticket; chapter 16 says a Workspace may be closed or have a deletion request and what Owners may do; the self-hosting guide gets `ZIFFR_ADMIN_MFA`. Release 0.25.

Order of building: B15 first (self-service request, seven-day job and mails, hand-over; one month is the legal limit), then B1, B6, B5 and B7, B8 and B9, B10, B11, B16, B13. Owner hand steps: the checklist for B2 to B4; the migrations of B8 and B10 are applied by the release as always.

## Part C: Workspace Content page

**What exists.** Dashboards, Decks, Stories, View Links, Snapshots and templates each have their own lists (`apps/web/src/app/decks`, dashboards, stories, `v`). The Metrics list has bulk select and the delete flow with a record first (0065). `hand_over` moves what a person owns when they are removed from a Workspace (0071). There is no one place for everything people made.

### User stories

- As an Owner or Admin, I see everything people made in the Workspace in one list, search it and tidy it.
- When someone leaves, I hand over everything they made in one step.
- I revoke View Links that should not exist.
- As a Member, I tidy my own things the same way.

### Name and place (decision 10)

**Content**, in the sidebar's Workspace group beside Members and Groups, Workflows, Connectors, Settings and Packs, for Owners and Admins; Members reach "My content" from their profile menu. Address `/content`, with a Route Tier. "Content" does not collide with a glossary term; the glossary entry is added by ticket C6.

### What it lists

Dashboards, Decks, Stories, View Links, Snapshots, Deck Templates and Findings that are objects of their own. Metrics stay on their page with their own delete flow; the list links there. Columns: type, name, owner, shared with ("Everyone in the Workspace", "3 people, 1 Group", "View Link", "Only the owner"), last changed, size where it matters (slides of a Deck, widgets of a Dashboard, values of a Snapshot, views of a View Link). Search by name; filters by type, owner, shared state, not changed for N days, has a View Link; sort; pages of 50.

### Rules

- **Visibility is the product.** The list holds only what the person may see by the rules of Shares, Groups and Roles. An Owner or Admin sees what those rules let them see and **gains no access**: another person's private item counts in a row "Private items of Ben: 3" without name or content (decision 13). What a row says about who may see an item is only what the viewer may already see of its sharing.
- **Roles.** Owner and Admin: the page. Member: "My content", their own. Guest: no page and no link. Access Keys and View Links: nothing; no API or MCP route is added.
- **Archive.** Hides from lists, undoable. Delete follows 0065: a preview of what can go and why the others cannot (names only of what the person may see), changes ticked on purpose (take it off dashboards or decks that use it), one **record** download checked on the server with its fingerprint in the Audit Log, delete unlocks only after it, confirm by typing the name or "delete N items", at most 50 at a time. Snapshots keep their copy of what they showed. Owners delete their own; an Owner or Admin deletes any item they may see, with the same flow.
- **Hand over** to a Member who may own things (never a Guest, Contact or key; never by a program). Owner or Admin for anyone's things, a Member for their own. It changes the owner; Shares stay; the previous owner stays as Editor unless "Remove previous owner's access" is ticked; a Version is added ("Handed over from <name> to <name>", rewritten to "Deleted person" if that person is deleted, as 0071); open Actions and approvals move with it; the new owner is told by their Delivery Preference; the Audit Log records from, to and by whom. It uses the same core function as removing a member.
- **Revoke View Links.** Owner and Admin revoke any View Link they may see; a Member theirs; at once; audit line.
- Every operation is a core function with the Actor first, checking Workspace and Role; ids from the browser are validated and each is checked to belong to this Workspace; at most 50 per call; nothing is built from a string; a hand-over target is checked on the server.
- **Phone.** Desktop-first: a list with filters and bulk actions. Under 768 wide it is one column of cards, a filter sheet and a bar at the bottom with 44 px targets, destructive dialogs full width. Reading and revoking a View Link are the phone's jobs; no phone-first job is promised.

### Demo

A visitor sees the page with the demo's items and may search and filter. Archive, delete, hand over and revoke are refused with the demo's own refusal sentence (the demo walk tests list the new route).

### Tickets (build order, release 0.25)

- **C1** Core: `listContent` with the visibility rules, private-item count rows, search, filters, paging. Needs: nothing. Opus review.
- **C2** The page `/content` and "My content": ListPage, filters, sizes, Route Tier, sidebar row, phone layout. Needs: C1.
- **C3** Revoke View Links and Archive in bulk. Needs: C2. Opus review.
- **C4** Hand over in bulk and "everything of Ben's". Needs: C2. Opus review.
- **C5** Delete with a record first, reusing 0065's code. Needs: C3. Opus review.
- **C6** Guide chapter and glossary. Needs: C2.

### Test plan

Core database tests (`content-list.db.test.ts`): a Member sees only what they own or may see; an Owner never gets the name or content of a private item; a Guest gets nothing; every bulk action checks Role and Workspace for every id and refuses a foreign id; hand-over keeps Shares and writes the Version and audit line; delete needs the record's fingerprint; Snapshots keep their copy. Web tests: demo refusal, route tier, phone at 390 and 320.

### Guide

A "Content" section in `docs/user-guide/16-workspace-settings.md` or its own chapter (C6 chooses by the chapter rules); the Dashboards (12) and Decks (14) chapters link to it.

## Glossary

Added by the tickets that build them: **Content** (Part C's page), **Deletion Request** (the seven-day wait of Part B), **Closed Workspace** (stopped by the operator, not a trial that ended), **Dogfood Workspace** (Ziffr's own Workspace on hosted Ziffr that holds the Installation's own numbers). Reused: Installation Admin, Admin Address, Announcement, Usage Key, Feed Key, Workspace Export, Blocked User.

## Out of scope

Signing in as a person; reading Workspace content as an operator; editing a person's profile; docs traffic; a public page of the numbers; the Content page in the API and the MCP Server; a second factor for people who are not Installation Admins; changing who may see what.
