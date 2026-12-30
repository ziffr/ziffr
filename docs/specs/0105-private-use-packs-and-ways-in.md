# 0105 Packs and ways in for people who track their own life

**Status:** accepted 2026-12-12 (the owner answered every question that blocked building; see [Questions and answers](#questions-and-answers)). **Tracking issue:** #2464. Owner direction 2026-12-10. Facts read from `origin/main` at `dc0f9cb2f`; vendor claims were not checked against vendor documentation (see [What was not checked](#what-was-not-checked)).

## Problem Statement

Every Pack in Ziffr is for a team or a business. The product works as well for one person, and the website has a "For yourself" tab (ziffr-website #35, #36) with nothing behind it. Someone who wants to follow their mood, their sleep, a wedding budget or their solar panels finds no Pack to start from and no explanation of how their own phone or home system can send numbers.

Two draft Packs were written (PR #2499, drafts of private-use kits): **Daily check-in** and **Project budget: wedding**. The drafts and the other two kits in that folder were removed from the repository on 2026-12-30 at the owner's request, so the file checks and the move described below no longer apply to anything in the tree. This spec says who these are for, what the first release holds, which ways in are enough today, what is missing, and what must be true before anything is published.

## Who it is for

One person, in a Workspace of their own, who is Owner, Submitter and only reader. Sometimes one more person (a partner) who sees a dashboard or adds costs. Not a team, not a business, not a patient: Ziffr keeps what the person types or sends, and gives no health advice, diagnosis or score.

## Owner decisions so far

1. The Marketplace comes first; nothing is built into Ziffr (`packs/` and `generate-included-packs.mjs` stay untouched).
2. **Build now, hold publishing.** The privacy notice needs a line first and the owner reads the text of each Pack before it goes live.
3. Short Metric names (Flowers, Sleep, Exercise) are fine.
4. A daily check-in without a weekly summary is acceptable for now.
5. The 1 to 5 scale is not enforced for now. Follow-up: an allowed range on a Metric, #2512 (an allowed range on a Metric).
6. A weekly average as a Derived Metric is not possible in a Pack today: #2511 (a Derived Metric over a longer period in a Pack).
7. A Pack carrying Other Names is #2507 (Packs carrying Other Names).
8. Voice entry is the phone keyboard's dictation, not the voice-message button: #2463 (explain voice entry), PR #2530.
9. The Free plan holds 10 Metrics, Derived Metrics included (workspace-limits).
11. **One budget starter kit with a rename note**, not three separate kits (Q1, owner answered 2026-12-12). One file, one version history; named copies can be added later.
12. **The Daily check-in keeps its 8 Metrics** (Q6, owner answered 2026-12-12). The Free plan then holds one kit; the Small plan holds both, and the Marketplace page says so.
13. **The check-in's Marketplace page says "not for medical use" in its first line** (Q3, owner answered 2026-12-12). The same opening goes on the other health kits.
14. **An agent drafts the health-data privacy line** for the owner to edit (Q4, owner answered 2026-12-12). Nothing is published by the agent.
15. **"For Home Assistant" goes in the Home energy kit's text only, not in its name** (Q5, owner answered 2026-12-12, accepting the recommendation).
10. The public word for a Pack will be "starter" (#2516, call a Pack a starter everywhere). This spec says **Pack** (GLOSSARY) for the current thing. See [Risks](#risks) for the word collision with the glossary's **Starter**.

## What a private person can use today

Read from `main`. "Works" means built and merged; none of it was run again for this spec.

| Way in | What it does for one person | Missing for private use |
| --- | --- | --- |
| **Prompts** (Workflow asks each evening) | The draft Daily check-in has an evening Workflow that asks for the day's numbers in one message. | A weekly summary Snapshot to the person (decision 4: not now). |
| **Quick add by chat** (Telegram, Slack, Teams, WhatsApp, spec 0077, 0075) | "mood 4, energy 3" in one message; several values per message (story 3 of 0077); answer names Metric, period and value, with **Undo**. | Yes or no, rating and duration are not kinds of value (0077 lists them as later): the draft uses plain numbers, 1 or 0 for yes or no. No allowed range (#2512), so "mood 9" is accepted; the Unusual Value check only compares with history. Voice: dictation works, the explanation is missing (#2463). |
| **Quick add by email** (the **Quick add address**, Members only) | A secret address of their own, written from the address on file. | None found. Mail is held when the provider does not vouch for the sender. |
| **The Send a value page** (`/send`, a Home Screen shortcut of the installed app) | One field; a phone-sized page. | Nothing blocking. |
| **Form links** (a personal form page for a Contact) | Meant for people with no login. | Not needed: the person is a Member. Only a partner without an account would use it. |
| **Spreadsheet** | The **Spreadsheet Link** goes the other way: it gives their own sheet the Metrics' values. In, the Google Sheets and Excel Feed templates (spec 0043) read a range and send it. | Both templates need n8n. No sheet-in route for someone without n8n. |
| **Feed with a Feed Key** (any program, `curl`, n8n, a phone Shortcut) | Records values for the Metrics that take the Feed as a Submitter. Never pulls. | A private person has no ready example for a phone or a home system: see the connections below. |
| **Assistant by MCP** | "my weight today is 81" in one turn. | Needs the person's own assistant. |

## A private person's first run

- Sign-up leads into First Steps inside the app (spec 0093: Workspace, first number, first value, who sends it). A Pack's **Set it up** (spec 0068, 0072) makes the Metrics. The wording of the steps is for a team ("who sends it from now on", "colleague"); for a person who is alone it should offer "me" first. Whether the current text already does was not checked in the browser.
- **Free plan: 10 Metrics, Derived included.** Daily check-in uses 8, Project budget uses 10 (8 categories, Total spent, Guests confirmed). One Pack fills the Free plan; **both together are 18** and do not fit. Set it up checks a Pack against the limits (spec 0072); the Pack's own "needs" line says "Room for 8 Metrics" and "Room for 10 Metrics". A person who wants both needs Small (50 Metrics) or must choose. Say so in the Marketplace page text.
- **Guests.** The Guest Allowance of the Free plan was set at 10 in the owner's decision of 2026-12-08; it was not re-read in code for this spec. A partner who only looks is a Guest; one who adds costs is made a Submitter, as the wedding draft already says.
- The Free Workspace is one per person on hosted Ziffr, with a per-person cap (spec 0029).

## What is missing, ranked

| Gap | Ticket or issue | Blocks publishing? |
| --- | --- | --- |
| Privacy notice names health data, chat-app transit and who can read values | Owner and website (see [Privacy](#privacy-what-the-notice-must-say)) | **Yes** |
| Owner reads the text of both Packs | Owner | **Yes** |
| Other Names, so "kcal", "Schlaf", "Gewicht" reach a Metric | #2507 | No (short names work; German readers lose out) |
| Allowed range, so 1 to 5 is enforced | #2512 | No (decision 5) |
| Weekly average as a Derived Metric | #2511 | No (decision 6; the draft says weeks show the average of the days) |
| Voice explanation | #2463, PR #2530 | No |
| Word "starter" | #2516 | No; texts follow it when it lands |
| Weekly summary Snapshot to the person | New ticket (decision 4: later) | No |

## The set of Packs

Order from the owner: build the first two, then the rest. **Basics fit the Free plan** (rule of the ticket).

| # | Pack | Metrics | State |
| --- | --- | --- | --- |
| 1 | **Daily check-in** | Mood, Energy, Stress (1 to 5, average), Sleep (hours), Exercise (minutes), Water (glasses), Weight (kg), Something good happened (1 or 0). 8 in all. Evening Workflow, trend dashboard. | Draft exists (PR #2499). |
| 2 | **Project budget: wedding** | Venue, Catering, Attire, Photo and video, Music, Flowers, Rings, Other (rule "add up", yearly, Target each, lower is better); Total spent (Derived, sum of the eight); Guests confirmed. 10 in all. Renamed for a renovation, a trip or a move. | Draft exists (PR #2499). |
| 3 | **Home energy** (the name has no vendor in it, decision 15) | PV production (kWh a day), Grid import, Grid export, House consumption, Battery level, EV charging (6); Self-consumption share, Autarky share, Money saved (3 Derived); a price per kWh (1) = 10. | New. Needs the Home Assistant guide first. |
| 4 | **Spending, month by month** | Monthly categories (sum, Targets, lower is better), unusual-value check, a bank export through a sheet, never a bank login. | New. Small. |
| 5 | **Subscriptions** | Monthly total, number, yearly cost (Derived), saved by cancelling; a monthly Prompt. | Recommended **not** as a Pack of its own: Ziffr keeps numbers, not a list of items. Fold its four Metrics into Spending as an optional part. Decided (Q2, 2026-12-12): yes, Subscriptions go inside the Spending starter kit. |

One reusable budget Pack or several named ones: **one Pack, one rename note** (the draft's choice). The Marketplace page may offer it under three names later; one file, one version history.

## Connections for private life

Rule for all of them: **Ziffr never pulls and holds no login** to any of these services (ADR 0006); the person's own device or tool sends; only a day's aggregate leaves, never a raw series (a night's sleep hours, never a heart-rate trace).

| Source | Route that exists | Route missing | Effort | Value | Privacy |
| --- | --- | --- | --- | --- | --- |
| **Home Assistant** (PV, grid, battery, EV) | Feed with a Feed Key and the `curl` call in [Connect any system](../guides/connect-any-system.md); Home Assistant can call it with a REST command from an automation. | A guide with a copy block (REST command plus a daily automation) and a Pack that names the Metrics; whether its long-term energy statistics can fill history is **not checked**. | Small to medium (guide, Pack, a real Home Assistant to try it on). | High: a clean daily sum, the best fit for a Feed, the audience already runs it. | Energy use reveals when someone is home. Say so; the Feed Key is a secret in Home Assistant's own files. |
| **Apple Health** (steps, sleep, weight, workouts, resting heart rate) | Feed Key plus the `curl` call; an iPhone Shortcut can make the call. | A ready Shortcut and its guide; whether Health data can be read while the phone is locked is **not checked**. A page that reads Apple's export file in the browser and sends only daily totals for history. | Medium (a Shortcut is made on a phone, tried by the owner on a real iPhone). The export page is a second, separate ticket. | High: most private people have an iPhone. | Health data. Sent by the person's own phone to their own Workspace; the export page must do its reading in the browser and send only totals. |
| **Oura, Withings** (sleep, weight, blood pressure) | n8n Feed template pattern of spec 0043. | The templates; whether each gives individuals an open API and token is **not checked**. | Medium each, plus the owner's n8n try-out. | Medium; n8n is a hurdle for a private person. | Health data, plus the token sits in n8n. |
| **Strava** (workouts) | Same. | Template; its current API terms on storing data **not checked**. | Medium. | Medium to low. | Location can be inferred from activities; send only totals. |
| **Garmin, Whoop, Fitbit** | None. | Garmin's official API is for approved developers only (as the owner's issue says; not re-checked). Whoop and Fitbit only if open to individuals. | Not recommended now. | | Not recommended: paid aggregators (Terra, Rook) would hold the data; unofficial scraping libraries break and need the login. Home Assistant's own connections for these services can send the same Metrics, so the route is Home Assistant as hub. |
| **Spending: bank export** | Google Sheets Feed template reads a range; Spreadsheet Link is the other direction. | A sheet to paste the export into, with a ready total per category. Never a bank login. | Small (guide plus sheet) once the Pack exists. | Medium. | Money data; more sensitive than it looks (an export holds account details). Say what to leave out. |
| **Subscriptions** | None needed; the four Metrics are typed once a month. | A monthly Prompt. | Trivial. | Low. | Money, low risk. |

Ranking by value for effort: (1) Home Assistant guide and Home energy Pack, (2) Apple Health Shortcut guide, (3) Spending with the sheet route, (4) Oura and Withings n8n templates, (5) Apple Health export page, (6) Strava, (7) subscriptions folded into Spending. Garmin, Whoop and Fitbit directly: no.

## Privacy: what the notice must say

The privacy notice lives on ziffr.net (not in this repository; the app links it). Before the **first** health Pack is published or promoted it must say, in plain words, at least:

1. **What a health or money Pack holds:** numbers the person sends about their body, mood, sleep, exercise and money, with the date. Health data is a special category under GDPR (Article 9); the legal basis is the person's explicit consent, given by choosing to send it, and withdrawn by deleting it.
2. **Who can read it:** only the person, and whoever they share a dashboard or Snapshot with. Whether Ziffr staff or the operator of a self-hosted Installation can read values, and what is encrypted with the Workspace Key, must be stated exactly as the code does it; **check against ADR 0012 and the threat model before writing the line**. No claim of "end to end" unless it is true.
3. **Where a number passes on the way:** a chat message such as "mood 4" is carried by Telegram, Slack, Microsoft or Meta, and an email by mail providers, under their terms and not Ziffr's. Say so, and that the Pack works by email or the web form without any of them.
4. **What leaves a phone or a home system:** aggregates only, sent by the person's own Shortcut or Home Assistant, with a key that can write those Metrics and nothing else.
5. **No medical use:** Ziffr does not interpret, diagnose or advise; a Pack's trend is the person's own numbers.
6. **Deletion and export:** the person can download all their values and delete a Metric or the Workspace; what remains (backups, how long) as in the notice's retention section.
7. **Anyone else:** a partner who sees a dashboard sees what the person shared. The wedding Pack holds a count of guests, never their names.
8. **The Marketplace page text** of each Pack carries a short version of 1 and 3, and a note that it is not a medical product.

The owner reads and approves this wording; **an agent drafts it, never publishes it**.

## Marketplace publishing steps

Prerequisites, in order: (1) the notice line is live on ziffr.net; (2) the owner has read the text of each Pack; (3) Packs 1 and 2 are checked with `pnpm --filter @ziffr/pack build` and `node packages/pack/dist/cli.js check`; (4) the wording follows "starter" if #2516 has landed, "Pack" otherwise. Then, from **My Packs** (spec 0073), **Upload a JSON file**, confirm with the second factor, and publish; the id takes the publisher's handle in place of `unpublished`. Packs 1 and 2 need **not** wait for #2507, #2511 or #2512; they are listed as follow-ups (a version 0.2.0 with Other Names, a weekly average, and allowed ranges). Nothing enters `packs/` or ships with a release.

## Testing

- The Pack check passes for each file; a test in `packages/pack` (or the existing Pack tests) reads `packs/marketplace-drafts/*.pack.json` once the folder is on `main`, so a draft cannot rot.
- A database test sets up each Pack on a Free plan Workspace and counts the Metrics (8 and 10), and refuses a second Pack that would pass 10, as spec 0072 requires.
- A Quick add test for "mood 4, energy 3, sleep 7" against the Daily check-in Metrics, and for "flowers 450" against the wedding Metrics (rule "add up", yearly period, Total spent follows).
- The Home Assistant and Shortcut guides each hold a `curl` block that the guide tests already run against a test Installation (`skip="..."` where it needs a device), and are **tried by the owner on a real device** before they merge, with the pull request saying so.
- Text checks: set-up steps at most 140 characters, plain text, no web addresses; guide at most 1,200 characters (the Pack check enforces both).
- Looked at once in a browser at 390 and 320 wide, light and dark: Set it up and the dashboards.

## Risks

- **Word collision.** GLOSSARY already defines **Starter** as a ready-made request the MCP Server offers an assistant. Calling a Pack a "starter" needs that entry renamed first; #2516 must decide it. Until then this spec says Pack.
- **Health data, sensitive by law.** A missing notice line is the main risk; hence publishing is held.
- **Scales not enforced.** Mood 9 is accepted and skews an average. Accepted for now (decision 5); the guide says the range in words.
- **Free plan fits one Pack.** A person who installs the second hits the limit at Set it up. The text says it in advance.
- **Plain text of someone else's service.** Every vendor claim in a guide goes stale; each guide names the date it was checked.
- **A Feed Key in a phone Shortcut or in Home Assistant** is a secret in a place Ziffr does not control. The key writes only the Metrics of its Feed and ends within a year.
- **Quick add misreads** "water 2" as another Metric: the answer names the Metric and offers **Undo**.

## What was not checked

Vendor terms and APIs for Home Assistant, Apple Shortcuts and Health, Oura, Withings, Strava, Garmin, Whoop and Fitbit. How the current First Steps text reads for one person alone. The Free plan's Guest Allowance in code. Whether the Home Assistant long-term statistics can fill history. Whether Health data can be read in a locked phone's automation.

## Tickets, in order

Estimates are agent time (calendar time for one agent, from measured throughput); anything needing a real device or the owner's reading is marked, and that waiting is not agent time.

| # | Ticket | Needs | Agent time |
| --- | --- | --- | --- |
| 1 | **Move the two drafts** into a reviewed form (budget stays one starter kit, check-in stays at 8 Metrics, decisions 11 and 12): tidy wording, the 140 and 1,200 character limits, "Room for" lines, a note about fitting the Free plan; add the folder test and the Quick add and set-up tests above. Still not published. | PR #2499 merged | 1 to 2 hours |
| 2 | **Draft the privacy line** and the Marketplace page text for both Packs, with "not for medical use" in the first line of the check-in page (decisions 13 and 14; a proposal for the website repository; the owner edits). | Owner reads ticket 1's text | 1 hour, plus the owner's reading |
| 3 | **Publish Packs 1 and 2** from My Packs. | Tickets 1 and 2, notice live (owner) | 30 minutes, owner-run (second factor) |
| 4 | **Home Assistant guide and Home energy Pack:** the REST command, the daily automation, history if possible, the Pack of 10. | Ticket 1 | 3 to 5 hours, plus the owner's try-out |
| 5 | **Apple Health Shortcut guide** (a Shortcut file or its steps, a daily automation, aggregates only). | Ticket 1 | 2 to 3 hours, plus a real iPhone |
| 6 | **Spending, month by month Pack** and its sheet route; subscriptions folded in (Q2 decided yes). | Ticket 1 | 2 to 3 hours |
| 7 | **Version 0.2.0 of Packs 1 and 2** with Other Names. | #2507, ticket 3 | 1 hour |
| 8 | **Version 0.3.0** with an allowed range and weekly averages. | #2512, #2511, ticket 3 | 1 to 2 hours |
| 9 | **n8n templates for Oura and Withings** after checking each API for individuals. | Spec 0043 pattern, ticket 5 | 3 to 4 hours each, plus the owner's n8n try-out |
| 10 | **Apple Health export page** (reads the file in the browser, sends daily totals). | Ticket 5 | 4 to 6 hours |
| 11 | **Weekly summary Snapshot** to the person. | Decision 4 changes | 2 to 3 hours |

Tickets 1 to 3 are the first wave: about half a day of agent time over a day or two of owner waiting. Tickets 4 to 6 are about a day. The rest is a second phase.

## Questions and answers

Question numbers are those of the decision sheet. Answered by the owner on 2026-12-12 unless marked open.

| Q | Question | Answer |
| --- | --- | --- |
| 1 | One budget starter kit with a rename note, or three named files? | **Yes, one kit.** Decision 11. Owner answered. |
| 2 | Fold subscriptions into Spending, or drop them? | **Yes.** Subscriptions go inside the Spending starter kit (decided 2026-12-12); it can be split out later. |
| 3 | "Not for medical use" in the first line of the check-in page? | **Yes.** Decision 13. Owner answered. |
| 4 | An agent drafts the privacy line for the owner to edit? | **Yes.** Decision 14. Owner answered. |
| 5 | "For Home Assistant" in the Home energy kit's name or only its text? | **Text only.** Decision 15. Owner answered (recommendation accepted). |
| 6 | Keep the check-in at 8 Metrics although the Free plan then fits one kit? | **Yes.** Decision 12. Owner answered. |

No blocking question is left. Publishing stays held until the privacy notice line is live on ziffr.net and the owner has read the text of both kits.
