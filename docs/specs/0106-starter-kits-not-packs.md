# 0106 Starter kits, not Packs: one word wherever people read it

Status: draft. Tracking issue: #2516 (Spec: call a Pack a starter kit everywhere people read it). Nothing is built. No security review needed: the spec changes words and, later, saved-link redirects only; the redirect ticket is marked.

Written after the owner's decision of 2026-12-10. The first draft said "template" and a later one "starter". The owner corrected both on 2026-12-10: the public word is **starter kit**. "Pack" (in public use), "template" and a bare "starter" are the Avoid words for this meaning. "Starter sheet" and "starter workbook" (the spreadsheet files of the Fast-start docs) are different things and keep their names.

## Why

"Pack" is our own word. A visitor on ziffr.net, a friend sent a link, a new Owner on the Packs page: none of them knows what a Pack is, and none of them would search for one. They look for something ready-made to begin with. One plain word, the same on the website, in the app, in the Marketplace and in the guides, means a visitor who read "starter kit" on ziffr.net finds a starter kit in the app.

Why not "template": GLOSSARY.md already has **Widget Template**, **Dashboard Template**, **Deck Template** and **Workflow Template** (and, until renamed, Automation Template), and a Pack holds several of each. "A template that holds templates" says nothing. "Template" stays the word for the small pieces; "starter kit" is the whole set.

## Decision

1. In text people read, a **Pack** is called a **starter kit**. Examples: "Marketplace starter kit", "Find a starter kit", "Use this starter kit", "Ziffr's own starter kits", "My starter kits". "Fast-start" stays an ordinary adjective in intro text.
2. **Pack stays** as the name of the file, its format, its code and its tables, and in developer documentation about the file (`*.pack.json`, `ziffr.pack/N`, `@ziffr/pack`, the `packs/` folder, database names). The guides for people who make them (`pack-creators.md`, `powerpoint-to-pack.md`, `docs/guides/packs.md`) keep the word "Pack" and never say "starter kit" (owner decision). Visitors never meet the file word.
3. Never a bare "starter", "template", "kit", "bundle", "preset" or "package" for this thing. "Starter sheet" and "starter workbook" stay: they are the spreadsheet files of the Fast-start docs.
4. Spelling: the glossary term is **Starter Kit** (capitalised, like every concept). In running UI text it is written in lower case, "Use this starter kit", as the owner wrote it; sentence case in headings and buttons. This is the one exception to "domain names are capitalised in the UI"; `scripts/glossary-names.mjs` only warns about capitalised words, so it passes.

## The clash, settled: Starter and Starter Kit sit side by side

GLOSSARY.md already has **Starter**: a ready-made request the MCP Server offers an assistant (`get_starter`, `STARTER_NAMES` in `packages/mcp`, "Starters" in the MCP README). The new term is **Starter Kit**: a whole ready-made set for a Workspace (dashboards, Metrics, Workflows) that a person installs from the Marketplace. They are different things with different names, so the glossary can hold both. But the words share a stem and can meet in the same sentence.

How they differ, in plain words:

| | Starter Kit | Starter (MCP) |
| --- | --- | --- |
| What it is | A set of ready-made things for a Workspace | A ready-made request for an assistant |
| Who meets it | Anyone, on ziffr.net, in the app and the Marketplace | Only a person using an assistant through MCP, and the assistant |
| What it does | Installing it creates Metrics, dashboards and more | Nothing itself: it is words the assistant follows, using the person's own access |
| Where it is named | UI, guides, website | MCP README, the `get_starter` tool |

Was renaming the MCP one to **Assistant Request** still needed? The owner decided yes (2026-12-10); the case is kept here as the reason.

- For renaming: "starter" and "starter kit" in one product will be mixed up in speech and in support ("I used a starter": which one?). Search in the help panel would find both under one word. A glossary is clearer when no term is the stem of another. "Assistant Request" says what it is and who uses it.
- Against: only people who use MCP meet the word, a small group who already read "starter" in the tool name. The rename touches the glossary, the MCP README and the guides for no change in behaviour, and the tool name `get_starter` stays anyway, so the old word lives on in the one place those people look. "Request" also sits near Prompt (which asks a Submitter for a value).
- Decision: rename it, in the glossary and the texts around it only (Avoid list: starter, prompt, template, preset, recipe). It is one small change in ticket 1, and the two terms then never share a stem. Keep the tool name `get_starter`; if wanted later, add `get_request` as an alias and keep `get_starter`. The glossary entry for Assistant Request says "Not a Starter Kit", and the Starter Kit entry says "Not an Assistant Request". It is renamed in every text a person or an assistant reads (glossary, MCP README, tool descriptions, guides); only the tool name `get_starter` and the code names stay.

## Glossary change (the first ticket)

Run against GLOSSARY.md with the domain-modeling discipline. Entries that carry the word today:

| Today | Becomes | Notes |
| --- | --- | --- |
| **Pack** | **Starter Kit** (entry rewritten; "Pack" named as the file and code name) | Avoid: Pack (in text people read), template, starter (alone), kit, bundle, package, preset |
| Pack Audience | Starter Kit Audience | |
| Pack Draft (Avoid: Project, template pack, package) | Starter Kit Draft | Avoid list gains template pack. Screen: "My starter kits" (today "My Packs") |
| Pack Guide | Starter Kit Guide | Still not the user guide, not the Setup Guide |
| Pack Tag | Starter Kit Tag | Still not a Tag |
| Featured Pack | Featured Starter Kit | |
| Withdrawn Pack (Avoid: Banned, removed, recalled, deleted Pack) | Withdrawn Starter Kit | Avoid list rewritten the same way |
| Starter (MCP) | Assistant Request (owner decision) | Keeps the tool name `get_starter`. See the clash above |
| Automation Template | Ready-made Connection (owner decision) | Owner's wording for the n8n, Google Sheets and Excel pieces; screens and glossary use it |
| Marketplace, Marketplace Key, Signed Statement, Hand-over | unchanged words; their text says "starter kit" where it says Pack | |
| Send Snapshot's Avoid list names "Pack, board pack" | unchanged | That "Pack" is a board pack (a report); the word stays on that Avoid list |
| Dashboard Template's Avoid list names "starter dashboard" | changed to "starter dashboard (a Starter Kit is a whole set)" | Keeps the two meanings apart |
| Position, Repeat, Slot, Comes From and others that say "a Pack's ..." | text changes to "a starter kit's ..." | |

"Template" is kept, with its four kinds (Widget, Dashboard, Deck, Workflow) for the small pieces a starter kit holds. The Dashboard Template rule already says "Template alone is never used in UI text without what it is a template of"; the glossary entry for Starter repeats it from the other side: a starter kit is never called a template.

## Impact analysis

Read-only, from `origin/main` (2026-12-10), `git grep -w -i "packs\?"`. The first figure per area is every line that names the word; the second, where given, is the part that looks like text a person reads (a string or JSX text, tests and comments left out; it is an upper bound, since it still counts some comments that hold a quote). Identifiers (`installedPacks`, `packs.ts`) are in the first figure only. Counts are for sizing, not for a guard: the guard (below) has its own rule.

### Where people read it

| Area | Occurrences | Notes |
| --- | --- | --- |
| apps/web screens and buttons | 1,523 lines in 204 files; about 179 text lines in 80 files | `app/settings` 119 (the Packs page, drafts, publish, questions), `app/use-pack` 16, `app/metrics` 9, the New dashboard choices (`new-dashboard-packs.tsx`) 7, Pack Guide help 6, settings links 3, search entries, themes, decks, setup, dashboards a few each |
| packages/core texts | 3,196 lines in 272 files; about 201 text lines in 52 files | `packs.ts` 23, `pack-export.ts` 21, `pack-draft-items.ts` 15, `pack-updates.ts` 13, `pack-draft-steps.ts` 11, `pack-start.ts` 10, `marketplace.ts` 9, then Tips, audit labels, showcase verify, set-up steps, `included-packs.generated.ts` (generated: regenerated from the packs, not edited) |
| Takeaway and Heads-up texts | none found | No Takeaway or Heads-up text in the core names a Pack today; the guard checks it stays so |
| Emails, Prompts, Tips by email | 6 lines in `tips-list.ts` ("Start with a Pack", button "Find a Pack", "Import a Pack"); the picture alt "Use this pack is pressed on the Sales Pack" | Sent Tips already read stay as sent. No other mail or Prompt text names a Pack |
| MCP and API answer texts | MCP 3 lines in 2 files (README, comments, no tool text); SDK 2 lines; the API's own descriptions name Packs in the Usage API only | No MCP tool answer names a Pack; the Usage API's `packs` field is data (see below). `apps/web/src/app/api/v1/openapi.ts` descriptions: reword |
| User guide | 242 lines in 12 chapters; chapter `19-packs.md` 165, `10-metrics` 13, `16-workspace-settings` 13, `12-dashboards` 11, `18-installation-settings` 9, `07-getting-started` 8, `05-templates` 7, `14-decks-and-themes` 7, others a few | Each chapter has a `terms:` line naming glossary terms; the guide checks fail when the term is gone, so the rename and the chapters ship together |
| Developer guides (docs/guides) | 253 lines in 23 files | `packs.md`, `pack-creators.md`, `powerpoint-to-pack.md` (file names stay for now), examples `add-a-role/*.pack.json` |
| Reference and other docs | docs/reference 61 (the schemas `pack-N.schema.json`, never renamed), docs/security 30, `docs/api-coverage.md` 128 (generated: not edited), README 2, docker 1, scripts 29 | Schemas and generated files are never edited; the rest follows tickets 2 and 7 |
| apps/docs | 8 lines in 3 files, plus every chapter it builds from `docs/` and the package READMEs | The docs site is built from the folders under `docs/`; its page addresses come from the file names |
| packages/pack README and code | 654 lines in 54 files (README, schemas, checks, CLI text) | The package and its commands are named Pack; their messages to a person (check results) say "starter kit" later (ticket 7) |
| The packs folder | 57 lines in 15 files | Contents of the published files: names, summaries, set-up questions. A starter kit's own words are its publisher's; Ziffr's thirteen say "Pack" in a few summaries. Reworded one file at a time, a new version each |
| Marketplace (repo `ziffr/ziffr-marketplace`) | 162 lines in `src/pages` (browse 38, catalogue 27, window 22, account 18, preview 15, setup 13, moderate 8, report 7, others); the rest in `src/domain`, signer, tests and README (about 800 more lines, almost all identifiers and test text) | A separate repository with its own release. The pages are the shop window, so they are the point of the work |
| Demo | 73 lines in `demo-*` core files and the demo seed | Texts inside add-only migrations cannot be edited (101 lines in 36 migrations name Packs, about 52 of them text); if a seeded demo row shows "Pack", one new migration with `ziffr.demo_seed` on changes it |
| Release notes | 143 pending files in `.changeset/` name Packs; `CHANGELOG.md` and the published GitHub releases name them too | Released notes are history and are never edited (AGENTS.md rule 12). Pending notes are reworded in the same pull request as the text they describe |
| Specs and ADRs | docs/specs 1,010 lines in 56 files; docs/adr 12 lines in 3 files (ADR 0018 has "packs" in its title) | History. Not rewritten. Spec 0106 states the rule once; the Vale check does not apply to ADRs (documentation.md) |
| Audit labels, search entries, settings links | `audit-kinds.ts` 6 labels, `search-entries.ts`, `settings-links.ts` | Texts reworded; the stored kinds (`pack.installed` and the like) stay |

Website (`ziffr/ziffr-website`, not this repository): about 51 lines in 9 files: `PackPopover.astro` 16, `FrontStyle.astro` 11 (class names, not text), `index.astro` 6, `solutions.ts` 5, `packs.ts` 5, `solutions.astro` 4, `terms.astro` 2, `Base.astro` 1, README 1. The image folder `public/front/packs/` and component names stay.

### The Terms page is the owner's call, decided

`src/pages/terms.astro` lines 94-95 are legal text: the heading "Packs and offers from third parties" and the paragraph that begins "The Marketplace and Packs may offer content made by third parties. Each shows who made it ...". It is a contract term about what is ours and what is the maker's; changing the defined word changes what the paragraph covers, so it gets its own reviewed pull request. Decided by the owner: change both lines to "Starter kits and offers from third parties" and "The Marketplace and its starter kits", and the app's privacy statement (`privacy-statement.tsx`, one mention) the same way. Date the change on the page and have the owner (or counsel) read the final wording before it ships; it is its own pull request.

## What must NOT change

Never renamed (public compatibility, stored data, or add-only history):

| Thing | Why |
| --- | --- |
| File names `*.pack.json` and the downloaded file's name | Every file already made, shared, committed in a GitHub repository or published in the Marketplace uses it; GitHub import and Marketplace publish look for it |
| Format ids `ziffr.pack/N` and the schemas `docs/reference/pack-N.schema.json` | Part of every published file and its Signed Statement; the schemas' addresses are quoted by tools |
| Marketplace wire API (paths, fields, signed statement contents) | Every installed Ziffr calls it; older Installations keep calling it for years |
| Package names `@ziffr/pack`, folder names `packages/pack`, `packs/` | Published (MIT) packages; code is not read by people. Revisit only with a deprecation path |
| Database tables, columns, enum values, stored audit and analytics `kind` strings (`installed_packs`, `pack.installed` and the like) | Migrations are add-only; demo guard; Usage API history |
| Usage API field `packs` and the SDK type `InstallationUsageDay` | Public to programs. If worth it, a `starter_kits` field is added next to it later; `packs` stays |
| Public API paths and the existing Cloud API v2 pool routes | Programs depend on them. The one `api/packs/[id]/logo/[hash]` route serves images in installed Ziffrs' pages and stays |
| MCP tool names and their arguments (`get_starter` stays as the Assistant Request tool) | Assistants and saved client configs |
| Feed Keys, Access Keys, View Links, Calendar Links, Webhooks | Not touched at all |
| Import compatibility | A file made by any Ziffr since the first Pack format imports exactly as before; the checks in `packages/pack` are not changed by this spec |
| Released notes, `CHANGELOG.md`, ADRs, specs, git history | History |
| Generated files (`included-packs.generated.ts`, `docs/api-coverage.md`, the docs site's reference) | Regenerated from their sources, never edited by hand |

Renamed later, with an alias, only if worth it (ticket 10, not part of the first release of this work):

- Screen routes: `/settings/packs`, `/settings/packs/drafts/...`, `/use-pack/...`, `/metrics/new/from-pack` become `/settings/starter-kits`, `/use-starter-kit/...`, `/metrics/new/from-starter-kit`. The old addresses answer with a permanent redirect for ever (`next.config.ts` already has a `redirects()` table). Emails already sent, the Tips, bookmarks, the Marketplace's "install" links and the guides' links all hold the old ones.
- User guide and docs page names (`19-packs.md`, `packs.md`): renamed with the site's redirect table so `docs.ziffr.net` addresses keep working.
- The Marketplace's public page addresses (`/packs/...` if that is what they are): new addresses added, the old ones redirect.
- CLI and package command names in `packages/pack`: new words added as aliases, old ones kept.

Never, even later: file extension, format ids, database names, the Marketplace wire API, the `@ziffr/pack` name.

## Existing installs, saved links, old docs

- A Workspace that installed a Pack keeps everything. Nothing in the database, a Metric's origin ("installed Pack ... Metric Catalog entry") or a record of a set-up changes; only the words around them. A Metric's list shows "from a starter kit" with the same data behind it.
- A Pack's own text (name, summary, Pack Guide, set-up questions) is its publisher's. Ziffr changes its own thirteen files in new versions; it never rewrites a stranger's, and the Marketplace page says "starter kit" around it.
- Saved links and old docs URLs: see above. No old address stops working; the redirect table is tested (one test that lists every old route and expects a permanent redirect).
- Self-hosters on the previous version still show "Pack" until they upgrade. Their Marketplace answers do not depend on the word.
- Mail already sent says "Pack"; it is not resent.

## Plan: order of tickets

Each is one pull request, small, with its own release note when people see it. The order follows how far the word reaches: the words first, then the places a visitor lands, then the product.

1. **Words** (glossary, Vale, the clash). GLOSSARY.md entries per the table above, Assistant Request, Avoid lists, a Vale substitution rule for docs (`Pack` outside file names becomes `starter kit`, with exceptions for fenced code, file names and the allowlist), and the `terms:` lines of the chapters that name the old terms (the guide check fails the moment a term is gone). No code, no release note. Not blocked.
2. **Guides.** `docs/user-guide` (12 chapters, 242 lines), `docs/guides` (23 files), `docs/security`, package READMEs and the `apps/docs` text. File names kept. Bold labels and quoted buttons in the guides must match the app's strings (`scripts/guide-labels.mjs`), so this ticket runs together with, or is held by, ticket 5 for the labels (a guide may say "Use this starter kit" only when the app does); until then the guides name the buttons as they are and the sentence around them says starter kit. No release note (docs). Blocked by: 1.
3. **Website** (`ziffr-website`): text of `index`, `solutions`, `PackPopover` text, `packs.ts` data text, README; and `terms.astro` as its own reviewed pull request (decided). Blocked by: 1. Can run next to 2.
4. **Guard.** `scripts/starter-kit-words.test.mjs` plus `scripts/starter-kit-words-allow.json`, described under Tests. Added early and with an allowlist that holds every present occurrence, so it fails on a new one while the old ones are removed one ticket at a time. Blocked by: 1.
5. **App screens.** Split by directory, each its own pull request: (a) `app/settings/packs/**` and drafts, publish, questions (the biggest, 119 lines); (b) `app/use-pack`, `app/metrics/new/from-pack`, New dashboard choices, Pack Guide help, Start from a starter kit on the empty pages, search entries, settings links, themes, decks, setup, installation; (c) the Metrics list "from a starter kit" filter and origin. Every changed screen has its guide chapter updated in the same pull request, looked at once in a browser at 390 and 320 wide (phone-screens rule), a release note ("Packs are called starter kits"), and removes its lines from the allowlist. Blocked by: 2, 4.
6. **Texts from the core.** `packs.ts`, `pack-export.ts`, `pack-draft-*.ts`, `pack-updates.ts`, `pack-start*.ts`, `marketplace.ts`, `tips-list.ts` (and the Tip picture alt), audit labels, the Usage API's and `openapi.ts` descriptions, the demo's text, and the showcase checks' sentences. Answers keep their error ids and kinds. One release note. Blocked by: 4. May run with 5.
7. **Starter files' own tooling.** `packages/pack` check messages and CLI text (the words a person reads when a check fails), the 13 files in `packs/` (summaries; each a new version), `docs/guides/examples` text. File and format names untouched. Blocked by: 4.
8. **Marketplace** (`ziffr-marketplace`, its own pull request and release): `src/pages` 162 lines, the signer's visible text, README, the withdrawal notice lines. Wire API untouched. Ships after 5 and 6 so that a person who clicks from the Marketplace into Ziffr sees the same word. Blocked by: 5, 6.
9. **Demo.** Check the seeded demo for rows that show "Pack"; if any, one migration with `ziffr.demo_seed` on (AGENTS.md rule 5) and a re-seed. If none, nothing. Blocked by: 6.
10. **Names in code and addresses, only if worth it.** Routes with permanent redirects, docs page names with redirects, new `starter_kits` field beside `packs` in the Usage API, new command names as aliases. The owner decides after 8 whether it is worth the churn; the recommendation is to do the routes (so an address matches the word) and nothing else. Marked for a security look: redirect tables are the one place where a wrong rule could send a person somewhere else (open redirect); the tests pin each target to a fixed internal path. Blocked by: 8.

Nothing here is switched on half way: the words in the app change in tickets 5 and 6, which ship in one release together with the guides and the website, so a visitor never reads "starter kit" on one side and "Pack" on the other for long. Ticket 8 follows within the same release week.

### Estimate, in agent time

Measured on recent word-and-guide work, a builder agent changes about 40 to 60 files an hour including tests and the browser look, and a docs-only ticket about twice as fast. Ticket 1 about 45 minutes; 2 about 2 hours; 3 about 30 minutes; 4 about 1 hour; 5 about 3 hours in three pull requests; 6 about 1.5 hours; 7 about 1 hour; 8 about 1.5 hours; 9 about 20 minutes; 10 about 2 hours if chosen. About 11 agent-hours without ticket 10, run as two or three builders at once: one calendar day for a first release and the Marketplace on the day after, plus the waiting for CI and one narrow review of ticket 10. Never developer-days.

## Tests: a guard that fails when a banned word reappears

- `scripts/starter-kit-words.test.mjs` (part of the bookkeeping tests, so `pnpm precheck` and CI run it). It reads the text people read: JSX text, the strings of `label`, `title`, `placeholder`, `aria-label`, `description`, `text`, `heading`, `button` and `message` in `apps/web/src` and `packages/core/src` (the same way `scripts/glossary-names.mjs` picks them), the user guide, `docs/guides`, `docs/user-guide`, the MCP and SDK READMEs, and `.changeset/` files. It fails on `\bPacks?\b` (any case, also "pack" in running words such as "a pack"), on a bare "starter" that is not followed by "kit", "sheet" or "workbook", and on "template" next to starter kit or Pack. The creator guides (`pack-creators.md`, `powerpoint-to-pack.md`, `docs/guides/packs.md`) are on the allowlist for "Pack".
- What it does not read: comments, identifiers, import paths, file names, JSON keys, string values that are an id or a kind (`pack.installed`), fenced code blocks, ADRs, specs, `CHANGELOG.md`, generated files.
- The allowlist `scripts/starter-kit-words-allow.json` lists each file with the count it may still hold and a reason (a file name, a format id, a publisher's own text, a developer page that says "a Pack file"). A count may only go down: the test fails when a file holds more than its entry, and also when an entry is higher than the real count (so a finished file leaves the list). It starts with the present counts and is emptied by tickets 5 to 7.
- A second rule in `.vale/styles/Ziffr/Terms.yml` for prose in docs (`Pack` becomes `starter kit`), with the same exceptions; Vale already runs in `pnpm precheck` and CI over guides, specs and the README.
- Tests that must stay green: `node --test scripts/guide-screens.test.mjs` and the guide label check (a guide's quoted button must be in a string of the app: this is why guides and screens ship together); the redirect test for ticket 10; the existing import tests of `packages/pack`, unchanged, as proof that file compatibility holds.
- The demo guard and `pnpm --filter @ziffr/core exec vitest run src/demo-metric-gates.test.ts src/demo-widget-gates.test.ts` for ticket 9.

## Risks

- "Starter" (MCP) and "Starter Kit" sit close. The MCP README, the tool descriptions and the glossary change to Assistant Request in the same pull request as the Pack entry, or the glossary briefly has two meanings near one stem.
- Two words for one thing in the middle of the work: a screen that says "starter kit" with a guide that says "Pack", or the Marketplace and the app out of step. The release holds 5, 6 and 2 together; 8 follows at once.
- The guide check (`scripts/guide-labels.mjs`) rejects a bold label or quoted button that is not an app string: guides and screens cannot be done in the order "words first" for any quoted button. Said in ticket 2.
- The phrase "ready-made" is already in several glossary entries ("ready-made set", "ready-made analysis setup", MCP "ready-made request"). The explanation of a starter kit says "ready-made things for a Workspace" once and no more.
- A starter kit's maker may still write "Pack" in their own file, in the Marketplace listing and in a Pack Guide. We do not edit it; the page says "starter kit" around it. A guard does not read them.
- Older Installations and the Marketplace talk to each other for a long time; the wire API is never renamed, which is why nothing in the Marketplace's domain code is touched.
- Search: "pack" in the in-app search and in the help panel's search must still find the starter kits page, so the search entries carry both words as keywords (ticket 5b).
- Translations: the app's strings are English only today; if a German version exists later, "Starter" is a common German word and needs no change.

## Decisions of the owner (2026-12-10)

All eight questions of the first draft are decided; none is open.

1. The public word is **starter kit**. The glossary term is **Starter Kit**; UI text is lower case ("Use this starter kit").
2. Guides for people who make them (`pack-creators.md`, `powerpoint-to-pack.md`, `docs/guides/packs.md`) keep "Pack" and never say "starter kit".
3. Labels: "My starter kits", "Find a starter kit", "Featured starter kit", "Withdrawn starter kit".
4. The Terms page of ziffr.net (lines 94-95) and the app's privacy statement change to "starter kits".
5. **Automation Template** is renamed **Ready-made Connection** in the glossary as well as on screens.
6. Lower case in running UI text; capital only in the glossary and headings.
7. Routes (ticket 10) are renamed later, with permanent redirects for the old addresses.
8. The MCP **Starter** is renamed **Assistant Request** (glossary and every text a person or assistant reads); the tool name `get_starter` stays.
9. One release for the guides, the website and the app screens (tickets 2, 3, 5, 6), with the Marketplace the same week.

## Not in this spec

- Renaming the file format, the extension, the schemas, the database or the packages (never).
- New kinds of starter kit, a new Marketplace feature or a new way to publish.
- Changes to what a starter kit may hold or to its checks.
- The text of other people's starter kits.
- The Terms page, until the owner decides.
