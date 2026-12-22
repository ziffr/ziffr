# 0130: Setting up an Automation Template in minutes, not in ten steps

**Status:** draft. Owner decision "c" of 2026-12-22, after the first real set-up of the Zoho CRM forecast template for a customer. Builds on spec 0043 (Automation Templates for Feeds), spec 0012 (Feeds), spec 0110 (Feed update modes) and the open "Next steps after a template download" work (pull request #3472, single-source `template-steps.json`, screen and email).

## Why

Setting up the Zoho CRM forecast template (n8n) for one customer took about ten manual steps and several hand patches: create the Metrics (weekly), make a Feed and a Feed Key, add the Feed under **Who submits** on each Metric (forgotten twice), download the file, import it into n8n, add the Header Auth credential `Ziffr Feed Key` (`Authorization: Bearer <key>`), fill the **Settings** node (Ziffr address, Metric slugs, time zone, stage names), create the Zoho login, add the Zoho credential, test, switch on.

Most of that is Ziffr telling n8n things Ziffr already knows (its address, the Metrics and their periods), or the person doing something Ziffr could check for them (is the Feed a Submitter of every Metric?). The first real run also found four faults that this spec treats as part of the problem:

- Zoho's query language needs `(Closing_Date between 'a' and 'b')` and refuses `COUNT(Stage)`. This is fixed in the Zoho template's own pull request, not here.
- The idempotency key is made from the batch, so after the person fixed the cause of a refusal (the forgotten **Who submits**), the identical retry got the stored refusal again (`Idempotent-Replayed`). The person had to change the batch to get past it.
- A Metric's slug (the name the flow uses for it) cannot be seen in the Metric settings.
- The template forces weekly Metrics: a monthly or quarterly Metric needs a changed flow.

## What a person sees

1. On a Metric's **Who submits** or on the result of **Set up from a Pack**, **Fill from n8n** (as today) makes the file. The file already has the Ziffr address, the Metrics of the Feed with their slugs, names and periods, and an empty credential slot named for the Feed. The person imports it, opens that one credential, pastes the Feed Key once, connects the other system (for Zoho: the Zoho login), and presses **Execute workflow**.
2. In Ziffr, **Connections, Feeds, Check my setup** says in plain words whether the Feed is ready: which Metrics it fills, which it should fill but cannot (not linked, API channel off, Derived), each Metric's slug and period, the keys and when one was last used, and what to do next.
3. Later, a person adds a Metric under the Feed's **Who submits**, chooses which figure it takes (for example "Closed this quarter, for Ana"), and the next run files it. Nobody opens n8n.
4. The same flow files a weekly, a monthly and a quarterly Metric, each under its own period.

## Decisions

### 1. A preconfigured download (everything but the secret)

`automationTemplateFor` (`packages/core/src/feed-template-download.ts`) already sets `ziffrUrl` in the **Settings** node by changing the parsed workflow, never its text. It now also, by the same rule:

- **Carries the Metric list of the Feed**: in the **Settings** node, an entry `feedMetrics` with one object per Metric of the download: `slug`, `name`, `period`. It is a copy for the person and for a first-run message. It is never the source of truth: at run time the flow asks Ziffr (decision 2) and the live list wins; a difference is printed in the run's output ("Ziffr now lists 5 Metrics, the file was made with 4").
- **Names the credential slot**: each node that talks to Ziffr gets `credentials: { httpHeaderAuth: { id: null, name: "Ziffr Feed Key: <Feed name>" } }`. n8n imports it as a node with a named, empty credential; the person opens it, chooses **Create new credential**, fills name `Authorization` and value `Bearer ` plus the key, once. The name is the Feed's name cleaned to letters, digits, spaces and a few signs, at most 60 characters, set on the parsed object.
- **Carries a note node** ("Start here"): the three things left to do, in the words of the Next steps panel (decision 5).

**The Feed Key is never in the file**, nor in the email of the steps, nor in the audit event: files get emailed and kept. When the person asks the download to make a key, it is shown once beside the download, as today.

**How "Fill from n8n" changes.** It stays the one recommended path and keeps its name. What it does differently is only the content of the file; the picker, the Feed choice, the optional key and the Zapier and Make variants stay. A person who takes a file from the docs still works by hand, as the template guides say, and the **Settings** node still accepts the old slug settings (decision 3 explains the fallback). Make blueprints carry the Metric list as text in the scenario note, since a Make scenario has no credential slot of the kind n8n has.

New table `feed_expected_metrics` (add-only migration): for a Feed, the Metrics its latest download named (Workspace, Feed, Metric, time). It is what **Check my setup** compares against ("should feed"). It dies with the Feed, the Metric and the Workspace, and is on the erase list.

### 2. One flow, any period

Today the CRM templates run on Mondays and file the week that ended. Instead:

- The flow runs **once a day** (time and time zone in **Settings**, UTC as shipped). It acts only for periods that have ended and are still empty. A weekly Metric therefore fires on the first run after the week; a monthly one on the first run after month end.
- **Step 1, read the list.** A node calls `GET /api/v1/feed` (it exists: it returns for each Metric the `slug`, `period` of `day`, `week`, `month`, `quarter` or `year`, the `current` period's first day, `filled`, the periods that have a value, and `year_start_month`; pages of up to 100, followed to the end). The Feed Key is the only secret the call needs and it answers with no value and no person (`feedOverview`).
- **Step 2, pick the periods.** For each Metric, a shared helper (ticket 6) works out the last ended period of its `period` in the flow's time zone, counting quarters and years from `year_start_month`. It drops the periods in `filled`. With the setting `lookback` (1 as shipped) it also takes earlier empty periods, newest first.
- **Step 3, read the figure for that period.** The figure's query takes the period's first and last day, so a monthly Metric asks the other system for the month, not for the week.
- **When the figure is not available for that period.** A figure is one of two kinds, written in the template's table: a **range figure** (everything that happened between two dates, such as deals won) can be asked for any ended period; a **snapshot figure** (what stands now, such as the open pipeline) exists only for the present. A snapshot figure is filed for a period only inside a **closing window** after it ended (2 days as shipped, the rule the weekly templates have today for Monday and Tuesday), because then "now" is a fair value for that period. Later it is **skipped**, with a line in the run's output: Metric, period, "not available for that period: the pipeline can only be read as it stands now". A skip is not an error, a missed period stays empty for a person to fill, and a run in which the flow neither sent nor skipped a Metric with a known reason fails, as a run with nothing to send fails today.
- **Never a mixed-up period:** the flow files a value only under the period it read it for, and never sends a period `filled` already lists. Nothing is sent for a Metric whose `period` the template does not know.

State-mode templates (Attio, spec 0110) send the running quarter as it stands and are not changed by this decision; they get decisions 1, 4 and 5.

### 3. Adding Metrics later, without opening n8n

A Metric must say which figure it takes. Three ways, with their price:

| Way | What it is | For | Against |
|---|---|---|---|
| a. **A setting on the Metric's Feed row** | Under **Who submits**, a Feed row has a field "Figure": a short text such as `closed`, `pipeline`, `closed:owner=1234567` | Visible exactly where the Feed is chosen; exact; checked on save; no clash with how people name things; `GET /api/v1/feed` can return it | One new small table and one more field |
| b. **A tag convention** | Tags like `feed:closed`, `feed:owner=1234567` | No new table | Tags are shared labels everyone sees and may rename or merge (`merge_tags`); a tag cannot be per Feed; an edit by someone else silently changes the flow |
| c. **A name convention** | The slug is parsed: `closed-this-quarter-ana` | Nothing to add | A rename or a longer name breaks it; a Metric that happens to match gets filled; no way to tell Ziffr which owner id Ana is |

**Chosen (recommended, see the questions): a.** New table `feed_metric_figures` (add-only migration): Workspace, Feed, Metric, `figure` (1 to 80 characters of `a-z 0-9 : = . _ -`, checked on the server). One row at most per Feed and Metric, deleted when the Feed leaves the Metric's **Who submits**, with the Metric, the Feed and the Workspace. The figure is set by whoever may change the Metric's Submitters (`addFeedToMetric` rule), through a core function with the Actor first. `GET /api/v1/feed` returns it as `figure` (or `null`) for each Metric; the feed-kit, SDK and the generated API reference carry the new field.

**How the flow uses it.** The template ships a table of the figures it can compute, for example Zoho: `closed` (range), `pipeline` (snapshot). A figure text is `name` or `name:key=value`; the part after the colon narrows it (`owner=<id>`, `stage=<name>`, `quarter=next`). For each Metric the flow looks `name` up in its table. **The text is only a lookup key**: an unknown name is skipped and listed, a value goes through the template's own check (an owner id must be digits; a stage must be one of the stages named in **Settings**) and into a query only as a bound or quoted value the template builds, never as text pasted into a query. The per-owner **Owners** node becomes unnecessary: a salesperson's Metric says `closed:owner=1234567`, and one request to the CRM per figure and owner is replaced by the grouped totals the templates read already.

**Fallback:** a Metric with no figure is looked up by the old slug settings (`closedMetric`, `pipelineMetric` and the **Owners** table), so installed flows and a hand-filled file keep working. A Metric without a figure and not in the slug settings is skipped and listed.

**A genuinely new figure** (one the template does not read, such as "deals created") needs a change in the template, not in Ziffr. How a consultant does it, written in `docs/automations/crm-forecast-feeds.md`: add one entry to the `FIGURES` table in the **Figures** node (name, `range` or `snapshot`, and the function that turns the other system's answer into a number), add a read node only if the query differs, run the template's fixture test, import the changed flow next to the old one. For a source no template covers, the **Any Feed** template and the `packages/feed-kit` are the custom route. **Check my setup** says "the figure `x` is not one that the template you downloaded reads" from the template id of the latest download, so a typo shows in Ziffr.

### 4. Check my setup

**The button.** On **Connections, Feeds**, each Feed has **Check my setup**. It opens a panel (a full-screen sheet on a phone) and runs the core check below. It sends no value and changes nothing. Owners and Admins only, like the page. The Metric settings also show the slug (read only, with a copy button, labelled "Name in Feeds and the API"), which closes the gap the first real run found.

**The Feed Key.** The check never receives a Feed Key secret by default. What it can say without it: the keys of the Feed (name, the 12 character prefix Ziffr already shows, end date, revoked or ended, when last used and the outcome of the last call). The person may paste the key into a field; the **browser alone** checks its shape (`zk_` plus 12 hexadecimal characters, `_`, 43 characters) and sends only the prefix, so Ziffr can say "this is the key `n8n: Zoho`, valid until 2027-12-20", or "this prefix is not one of this Feed's keys" or "this key was revoked". That proves the person copied the right key, not that the whole secret survived the copy. The proof of the secret is its first call: the panel says "Key last used: never. n8n has not reached Ziffr yet. Check the credential and the Ziffr address." (A pasted-secret check on the server is open question 2.)

**The core function.** `checkFeedSetup(actor, feedId, options?)` in `packages/core/src/feed-check.ts` (module header names the glossary terms Feed, Feed Key, Metric):

```ts
type FeedCheck = {
  feed: { id: string; name: string; updateMode: "events" | "state" };
  keys: { name: string; prefix: string; expiresOn: string; state: "active" | "ended" | "revoked"; lastUsedAt: string | null }[];
  keyPrefix: "matches" | "unknown" | "revoked" | "ended" | null;   // only when options.keyPrefix was given
  lastCall: { at: string; outcome: "unchanged" | "changed" | "refused" } | null;
  metrics: { id: number; name: string; slug: string; period: Period; figure: string | null; state: "ready" | "not_linked" | "api_off" | "derived" | "slug_odd"; fix: string }[];
  more: number;                          // Metrics that count but that this person may not see: a number only
  notes: { level: "ok" | "todo" | "wrong"; text: string }[];      // plain words, in the order to do them
};
```

- **Who:** `assertManagesFeeds(actor)` (Owner or Admin of this Workspace), refused for an Access Key, a View Link, a Guest, a Stand-in and the demo; the Feed is read with `liveFeed(workspaceId, feedId)` so another Workspace's Feed id gives the same refusal as a missing one.
- **Which Metrics:** the union of the Metrics the Feed submits to (the tokens of `feedMetricRows`, plus those with the API Source off or Derived, which `feedMetricRows` hides on purpose), and the Metrics in `feed_expected_metrics` for this Feed. A Metric the actor may not change the Submitters of is **not named**: it is counted in `more`. The state of a Metric: `not_linked` (expected, but the Feed is not under **Who submits**), `api_off` (the API channel is off, the Feed cannot see it), `derived` (it is computed, takes no values), `slug_odd` (a slug the templates refuse), else `ready`. `fix` is a sentence such as "Open Pipeline value, then Who submits, and add Zoho forecast."
- **What it returns:** names, slugs, periods, figure texts, key names, prefixes, dates and states. **Never** a key secret, a key hash, a value, a person's name or address, a Metric the person may not see. Test says so (decision on tests).
- **Rate:** reads only; the page asks at most once per press, the action allows 30 a minute for each person.
- **Also in the Feed's own flow:** the first node's `GET /api/v1/feed` answering 200 is the real proof that the key works; the template's first-run message says so.

### 5. The Next steps panel

The steps live once in `docs/automations/template-steps.json` (pull request #3472), are shown on screen after a download and in the email "Email me these steps", and are written into each template's guide between marker lines by `node scripts/automation-templates/steps-docs.mjs` (`--check` fails when a page differs). This spec changes that single source, never adds a second one:

- The shared steps lose what the file now does: no "fill the Settings node: the address", no slug list, no "add the Feed under Who submits" (it is done; the step becomes "Check my setup shows every Metric ready").
- New placeholders: `{credential}` (the credential name, "Ziffr Feed Key: <Feed name>") and `{checkLink}` (a link to the Feed's check, written out in full). They are filled from the same server-checked values as `{address}` and `{feed}`. Still no secret placeholder: the file, the screen and the email carry no key.
- `headerAuth` and `headerAuthCrm` become one step "Open the credential {credential}, paste your Feed Key as `Bearer ` and the key". The note about **Allowed HTTP Request Domains** stays.
- **Zoho and Attio** get their own entries with this change (Zoho: the Zoho login, the data centre and `zohoApiDomain`, the first run; Attio: the API token and the State-mode note). Zoho's connect section is settled against what happened: the first real run used a Self Client, while the page says only a server-based application works with n8n's **Connect** button. The Zoho template ticket decides which is true by doing it, and the step and the page then say the same.
- The panel gets one new last step "Press **Check my setup**" and one new watch line "In Ziffr, Check my setup lists every Metric as ready; the Feed's last call shows `changed`."

### 6. First-run honesty

A template guide says "Tried against a real account" only when it was. The index `docs/automations/feed-templates.json` gets, for each template, a field `tried`: `null`, or `{ "on": "2026-12-22", "against": "Zoho CRM, EU data centre, API v7", "templateHash": "<first 12 characters of the sha256 of the shipped workflow>", "result": "worked" | "worked with changes", "note": "..." }`. The guide's "Tried against" line is **generated** from it (by `steps-docs.mjs`, same marker lines) and says:

- `null`: "Not yet tried against a real account. It is tested against recorded answers only."
- the hash equals the file's hash: "Tried on <day> against <system>: <result>."
- the hash differs: "An earlier version was tried on <day> against <system>. This version has not been."

`pnpm precheck` fails when a template page claims it was tried outside the generated lines, and when a template changed and its `tried` still carries an old hash without the "earlier version" line (that case is generated, so it fails only if someone edits the line by hand). So the Zoho page stops claiming a real trial until the corrected template runs once more against the real account.

### 7. The idempotency retry

Today the answer of a batch is kept under its `Idempotency-Key` for 24 hours (`IDEMPOTENCY_HOURS`), refusals included, so a retry after the cause was fixed gets the same refusal. **Chosen (recommended): when a batch took no value at all, its key is released at once**: nothing was recorded, so nothing can be doubled, and the retry runs fresh. A batch that took at least one value keeps its stored results as today (the items taken are not run again, the rest are). There is a precedent: a batch refused by the daily limit already keeps no key (`api-submissions.ts`, "thrown, so the API answers 429 and no Idempotency-Key keeps the refusal"). The guide's "Limits" and "When something goes wrong" sections say so. The templates keep their key as they build it today.

## Security notes

- **Data from n8n and the other system is untrusted.** The Metric list and figure texts that reach the flow are Workspace data: the flow treats a figure as a lookup key and a value after the colon as data checked by the template (digits, a listed stage), never as text pasted into a query (the same rule as GLOSSARY Feed: "never build query filters from strings"). The server validates a `figure` text by length and alphabet on save, and `GET /api/v1/feed` returns it as data.
- **The Feed Key** is never put into a file, a screen of steps, an email, an audit event or a log line. The one place it is shown is the dialog that makes it, once. Check my setup does not take it by default; the browser checks its shape and sends the prefix only.
- **The downloaded file** holds the Ziffr address (from the Installation, never from the browser), slugs, names and periods of Metrics the person may change, and a credential name made from the Feed's name. It names no value, person or address of a person. A Metric the person may not manage is not in it (existing `editableMetric` check).
- **Visibility.** Check my setup names only Metrics the person may manage and counts the rest; it is for Owners and Admins; another Workspace's Feed id is the same refusal as a missing one. `GET /api/v1/feed` gains one field, a figure text, which only that Feed's key can read, for that Feed's own Metrics.
- **Rate limits.** The check: 30 a minute for each person. `GET /api/v1/feed` keeps its Feed limits; the flow calls it once a day. A released idempotency key (decision 7) only applies when nothing was recorded, so it cannot raise the value limit (`FEED_VALUES_PER_DAY`) or double a value.
- **Audit.** `feed.template_downloaded` gains the Metric count already there and the template id; `feed.figure_set` (Metric, Feed, figure text) and `feed.check_run` (Feed id only) are new. No event holds a key, a file or a value.
- **Review.** The slice that changes what a Feed may read (the `figure` field) and the check function need a security review of the diff.

## Open questions for the owner

1. **How does a Metric say which figure it takes?**
   - a. A field on the Metric's Feed row under **Who submits** (for example "Figure: closed, owner 1234567"). Checked on save, visible where you add the Feed. **Recommended.**
   - b. A tag such as `feed:closed`. No new table, but anyone can rename or merge tags and it silently changes your numbers.
   - c. A pattern in the Metric's name or slug (`closed-this-quarter-ana`). Nothing to build, but a rename breaks it.
2. **Should Check my setup be able to test the full Feed Key?**
   - a. No: the browser checks the shape and Ziffr is sent only the first 12 characters, to say which key it is and whether it is still valid; the real proof is the key's first use. **Recommended.**
   - b. Yes: paste the whole key, Ziffr checks it and forgets it (never stored or logged). A secret then travels through a form: only with your say-so.
   - c. No key field at all: only the list of keys and when each was last used.
3. **A figure that only exists "right now" (such as the open pipeline) for a month that ended long ago:**
   - a. Skip it and say why.
   - b. File today's figure under that old month (it would be wrong).
   - c. File it only in a short window after the period ended (2 days), and skip it later. **Recommended** (it is the rule the weekly templates have, made general).
4. **A retry after a refused batch:**
   - a. Only write in the guide that a changed batch is needed.
   - b. Ziffr forgets the key when nothing was recorded, so the same retry works after you fixed the cause. **Recommended.**
   - c. The flow adds an attempt number to the key.
5. **How often does the flow run?**
   - a. Once a day; it files only periods that have ended and are still empty (a monthly Metric on the first run of the month). **Recommended.**
   - b. One flow per period type (a weekly flow, a monthly flow).
   - c. As today, Mondays only (monthly and quarterly Metrics need a hand-made flow).
6. **What does the file say about Metrics?**
   - a. Only the address and the credential slot: the flow always asks Ziffr.
   - b. Also a copy of the Metrics (slug, name, period) for the person to read; the flow still asks Ziffr and the live list wins. **Recommended.**
   - c. The copy is what the flow uses (no live list). Fewer calls, but a Metric added later needs a new download.

## Tickets

Each is one pull request, small, `Closes #...` when the tickets exist (tracking issue label `tracking`, sub-issues `spec:0130`). Order is the build order; "needs" names what must be merged first.

1. **Show a Metric's slug in its settings.** Read only field "Name in Feeds and the API" with a copy button, on the Metric settings (phone 390 and 320 wide, light and dark). *Done when:* the slug shows for a Metric the person may open; no change for others. *Tests:* component test (renders, copy, absent for a Metric without a slug); guide chapter `10-metrics.md`. No needs.
2. **Release the idempotency key when nothing was recorded** (decision 7). *Done when:* an all-refused batch followed by the same batch after the cause is fixed is recorded; a batch that took a value still replays it; 429 behaviour unchanged. *Tests:* `api-submissions.db.test.ts` (refused then fixed, replay after partial take, no doubling), feed route test. Guide `feeds.md`. No needs.
3. **The Feed figure** (decision 3): migration `feed_metric_figures`; core `setFeedFigure` and read in `feedOverview` (`figure`); the field under **Who submits**; feed-kit, SDK and generated reference. *Done when:* a figure saved by someone who may change the Submitters appears in `GET /api/v1/feed` for that Feed only; an odd text is refused; removing the Feed removes it. *Tests:* `feed-figures.db.test.ts` (validation, who may set, other Feed and other Workspace see nothing, cascade, erase), route test for the new field, component test of the field, feed-kit type test. Glossary (**Feed figure**), guide `feeds.md`, release note. Security review. No needs.
4. **A preconfigured download** (decision 1): `feedMetrics` in **Settings**, the credential slot name, the note node, table `feed_expected_metrics`, Make note. *Done when:* the file imports into n8n with the named credential empty and the list visible; no secret in the file. *Tests:* `feed-template-download.db.test.ts` (list and slots present; the Feed Key appears in no byte of the file when a key is made; odd Feed names cleaned; a Metric the person may not change refuses the download; the expected-Metrics rows), component test of the result dialog. Release note. Needs 3 only for the figure text in the list (the field is optional until then).
5. **Check my setup** (decision 4): `feed-check.ts`, the action, the panel, the browser-side key shape check. *Done when:* every state of the table in decision 4 shows, in plain words, for Owner and Admin; refused for the others. *Tests:* `feed-check.db.test.ts` (each state; Access Key, View Link, Guest, Stand-in, demo and another Workspace refused; a Metric the actor may not see is counted, not named; the result holds no secret, hash or value, checked by serialising it; prefix matches, revoked, ended, unknown), component tests (phone width, key field never sends the secret: the action receives the prefix only), rate limit test. Glossary (**Feed Check**), guide `feeds.md`, release note. Security review. Needs 4.
6. **The shared period helper and the figure table pattern** in `scripts/automation-templates/helpers`: last ended period for day, week, month, quarter and year from `year_start_month` and a time zone; the closing window; the Feed reader nodes (paged `GET /api/v1/feed`, skip lines, the run report); generator support in `generate.mjs`. *Done when:* a generated test workflow files each of the five periods under the right first day. *Tests:* node tests of the helper (week and month boundaries, a quarter year starting in April, a daylight saving week, a run in the closing window and after it, `filled` periods dropped); a generated-output fixture test. Needs 3.
7. **Zoho on the new pattern**: figure table (`closed` range, `pipeline` snapshot), per-owner by figure text, the **Owners** node kept as fallback, the Zoho connect text settled against the real run, `tried` for Zoho left `null` until a new real run. *Done when:* the fixtures of the existing Zoho template pass and a monthly and a quarterly Metric are filled in a fixture run. *Tests:* fixture tests (docs/automations/fixtures), a figure text with a quote or a semicolon is skipped and never reaches a query, download test with the Zoho template. Needs 6 and the Zoho template's own pull request (the COQL fix) merged.
8. **HubSpot, Salesforce, Pipedrive on the new pattern**: one pull request each, the same changes as 7, fixtures each. Needs 7.
9. **Attio on the new pattern** (State mode): the file carries the Metric list and the credential slot, the check and the steps; its running-quarter figures stay as they are. Needs 4, 5 and the Attio pull request merged.
10. **The Next steps panel and email** (decision 5): placeholders `{credential}` and `{checkLink}`, merged credential steps, Zoho and Attio entries, the new last step and watch line, `steps-docs.mjs --check`. *Tests:* `template-steps.test.ts` (no step holds a key placeholder; every placeholder is filled; a template without steps fails), `template-steps-mail.db.test.ts` (the email holds no key), component test of the panel. Needs pull request #3472 (Next steps after a template download) merged and 4 and 5.
11. **First-run honesty** (decision 6): the `tried` field, the hash, the generated line, the precheck. *Tests:* a test that every template page has the generated line and none claims a trial elsewhere; a hash-changes test. Needs 10 (it uses the same marker-line writer).
12. **Chapters and words:** the user guide chapters for the Feed screen and Metric settings (**Feeds**, **Metrics**), `docs/guides/feeds.md` ("From n8n, Zapier or any HTTP client"), `docs/automations/crm-forecast-feeds.md` (set-up section shrinks to the new path, and "How a consultant adds a figure"), the glossary words. Folded into each ticket above where it changes a screen; this one only checks nothing is left (`pnpm precheck`).

## Phasing

- **Phase 0, now, nothing redone:** the Zoho template's own pull request (the COQL fix) and the Attio one merge as they are. The only change asked of the Zoho one is that its page stops claiming "Tried against a real Zoho CRM: yes" until the corrected template was run again (a text edit; ticket 11 then makes it automatic).
- **Phase 1, Ziffr side, no template touched:** tickets 1, 2, 3, 4, 5 (1, 2 and 3 in any order). The existing templates keep working as before: the file only gains entries they ignore.
- **Phase 2, one shared helper, then each template once:** ticket 6, then 7 (Zoho), 8, 9. Each template is rebuilt once, on the helper, never twice; the generator makes a change to the shared nodes reach all of them in one place.
- **Phase 3:** tickets 10, 11, 12, after the Next steps work (#3472) has merged. Until then that panel keeps its present steps, which stay correct for Phase 1 and 2 because the file only adds.

## Not in this spec

Ziffr running or hosting the flow, holding the other system's login, or pulling from the other system itself (sources push to Ziffr, never the reverse). Business logic such as sums or differences in n8n beyond reading a figure (Workflows are only transport). Backfilling many past periods in one run (`lookback` stays small). A visual builder for figures. A Check for Zapier and Make beyond the Metric list (they get the same core check, since it is about the Feed). Changing the Zoho query itself (its own pull request).

## Done when

A person downloads the file for a Feed, pastes the key once, connects the other system and runs it; **Check my setup** shows every Metric ready with its slug and period; a weekly, a monthly and a quarterly Metric are each filed under their own period by one flow; a Metric added later under **Who submits** with a figure is filled on the next run without touching n8n; a retry after fixing a refusal records; every template page says truthfully whether it was tried against a real account; and the guide, glossary and release notes say so.
