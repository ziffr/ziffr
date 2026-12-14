# 0098 Showcases: a made-up company for each prospect, built from a file and opened with a word

**Status:** draft, approved to build by the owner on 2026-12-09 (tickets 1 to 3 first). **Tracking issue:** #2385 (0098: Showcases [tracking]). No security review yet.

Written after the owner's request of 2026-12-09: sales demos made to measure (the first one a private equity fund with its portfolio companies, spec 0097 Peer standing), set up in a repeatable way, public for the prospect to click through, opened by a word instead of an account, with the prospect's look and logo. It builds on spec 0051 (Interactive demo: the guard, the limits, the reset), spec 0063 (Practice Workspace: the rule that nothing reaches anyone), spec 0086 (Organisations), spec 0088 (Offered Metrics), spec 0030 (Packs) and the Workspace Export.

## Problem

1. **The demo is one fixed company** (`DEMO_WORKSPACE_ID`), the same for everyone, changed only by a release. A prospect in another industry sees a Northwind that is not theirs.
2. **A demo that shows how several teams share numbers cannot be built.** Offers refuse the demo, a Practice Workspace and a Trial Workspace (`accepts-offers.ts`), and a Practice Workspace cannot invite anyone.
3. **There is no repeatable way to build one.** Today it is clicking, which nobody can redo, review or hand over, and a change made in the UI is lost the next time.
4. **A real Installation is the wrong place.** next.ziffr.net is where the team looks at `main`, app.ziffr.net holds real customers, demo.ziffr.net is public and the same for all.

## Solution

Three parts that belong together:

- A **Showcase File**: a folder that describes one made-up company completely: Workspaces, people, Groups, Metrics, numbers, dashboards, Offers, look and logo.
- A **Runner** that builds, rebuilds and removes a Showcase from its file through Ziffr's own operations, never SQL.
- **Showcase Mode**: a separate Installation (`showcase.ziffr.net`) where a visitor types an **Access Word**, lands in that Showcase without an account, switches between its made-up people and may try the everyday work. The demo's machinery (guard, limits, reset) works per Showcase.

## Words (settle against `GLOSSARY.md`; ticket 10 writes them)

- **Showcase:** one made-up company, set up for one prospect or one story: its Workspaces (all in one Organisation), made-up people, numbers and look. Not the demo (one company, the same for everyone), not a Practice Workspace (private to an Installation Admin), not a Trial Workspace (real numbers, real colleagues).
- **Showcase File:** the folder that describes it.
- **Runner:** the program that builds a Showcase from its file. Not a Workflow, not a Feed.
- **Access Word:** the words a visitor types to open one Showcase. Not an Access Key (that is for programs) and not a password (it belongs to a Showcase, not to a person).
- _Avoid:_ scenario (the glossary already refuses it for **What-if**), sandbox, demo copy, keyword (refused for Tags).

## Decisions (proposed; each can be answered "no")

### The Showcase File

1. **A folder, one format.** `showcase.json` in format `ziffr.showcase/1`, plus the files it points to: Themes with their logos (`theme/*.theme.json`, `logo/*.png`), and optionally Packs (`packs/*.pack.json`) and Workspace Exports (`exports/*.json`) to start from. The format is checked by a schema and rules before anything is built (`check`).
2. **What the file says.**
   - The Organisation's name and, for each Workspace: slug, name, industry, country, currency, number style, time zone, fiscal-year start (the owner's working assumption: calendar year), and which Theme is its default.
   - Made-up people (name, an address ending in `.invalid`, the Workspace Role in each Workspace) and Groups with their members.
   - Metrics, by Metric Catalog key or Pack, or declared (name, unit, period, Polarity, Aggregation, Derived formula).
   - Numbers: **seeded generators** (start, growth, noise, season) per Metric and period, so a Showcase is the same every time it is built and its newest period is always today's; or literal values.
   - Dashboards and Decks, from Pack templates or declared widgets; Shares and Groups' access.
   - **Offers** (from which Workspace's Metric to which Workspace) and which Workspaces accept them.
3. **Customer-specific files are private, in a private repository (owner, 2026-12-09).** A Showcase File with a prospect's name, brand or logo never goes into this public repository. They live in **one private repository of the owner's** (the name is the owner's to choose), laid out as `<customer>/<showcase>/`: a customer may have **several** Showcases (a fund demo, a second story, an older version), each its own folder with its own `showcase.json`, Themes and logos, and its own Access Word and expiry. A private repository gives history, review and a copy on more than one machine; its files still contain prospect names and brand material, so it stays private, and the Runner takes the folder's path as an argument and needs no other link to it. This repository holds a **neutral example** (a fund and three companies, Ziffr's own made-up brand) that also serves as the test of the format and as a sales asset.
4. **Made-up numbers only.** A prospect's real figures are never loaded. The Runner cannot tell, so this is a rule in the guide, not a check.

### Made to be written by an LLM (owner, 2026-12-09)

A Showcase File will mostly be written by a model from a short brief ("a mid-size logistics group, six companies, they care about margin and on-time delivery, their colours are blue and orange"), by a person only to correct it. So the format is documented, and checked, for a **writer that cannot ask questions**. Every point below is a requirement of the format, not a nicety, and ticket 12 delivers the documents.

A1. **One reference that cannot drift.** The format's types live in one place (`packages/showcase`, MIT, like `packages/pack` and `packages/extension-kit`), and the **JSON Schema** and the field-by-field reference in `docs/guides/showcase-files.md` are **generated** from them (never edited by hand, AGENTS.md rule 7). A model is given the schema; a person reads the guide; both say the same.

A2. **A small valid file is tiny.** Only the Organisation's name, the Workspaces, and their Metrics are required; everything else has a stated default (Themes: Ziffr's standard; people: a generated cast with plain role names; numbers: a **shape** per Metric). A model states intent, not arithmetic: a Metric's `shape` is one of a closed list (`steady-growth`, `fast-growth`, `seasonal`, `volatile`, `flat`, `declining`, `recovering`) with optional `level` and `from`/`to`; the seeded generator of decision 2 does the numbers, so a generated file never carries 40 invented values that can contradict each other.

A3. **A closed vocabulary, printable.** `showcase vocabulary` lists every valid value a file may name: Metric Catalog keys, Pack ids, Dashboard and Deck Template names, standard Themes, Font Sets, Workspace Roles, shapes, periods, units, currencies. The guide shows the same lists. A name outside them is an error with **"did you mean ..."**, never a silent guess.

A4. **Errors a model can act on.** `showcase check --json` returns every mistake at once, each with the **path** in the file (`workspaces[2].metrics[0].shape`), a **plain sentence** in the words of the guide, the **allowed values** or limits, and a **suggested fix**; the text form names the line, as the Playground does for a View Design. A writer's loop is `generate, check --json, repair, check` and ends when there are no errors. Nothing in a file is accepted that `check` has not passed; `apply` runs `check` first.

A5. **Examples that are tests.** The repository holds at least three **brief and file pairs** (`docs/guides/examples/showcases/<name>/brief.md` and `showcase.json`): the neutral fund, a services firm with offices, a SaaS company with teams. Each file passes `check` in CI and the Runner builds each in the database test, so an example cannot rot. They are also the few-shot examples a model is shown, and the proof that a brief of the stated kind produces a file of the stated kind.

A6. **A brief template.** `docs/guides/showcase-brief.md` lists what to tell the writer, in this order: who the prospect is and what they do; how many Workspaces and what each stands for; the people and their roles; the numbers that matter to them and in which direction they should tell a story (a company in trouble, a leader, a laggard); what the demo must show (the story in one sentence); brand (colours as hex, logo file, fonts from the shipped list); how long the Access Word lives. Fields not given take the defaults of A2.

A7. **A ready prompt.** `docs/guides/showcase-prompt.md` holds the instruction to give a model (the role, the schema, the vocabulary, the examples, the rules below, the repair loop). It is written for any model; the owner's usual tool is Claude Code, where it can become a skill (open question 7).

A8. **A writer's rules, said in the guide and enforced by `check`.** Declarative only: no code, no scripts, no formulas except a Derived Metric's formula, which Ziffr reads whole and refuses if it cannot (the Derived Metric rule). Made-up numbers only, and made-up people with `.invalid` addresses. No real person's name or address and no prospect's real figures in a file; the guide says to leave them out of the brief too, because a brief goes to a model provider. A file is **untrusted input** (rule 4): sizes, counts, ids and logos are bounded, and the Runner never runs anything the file contains.

A9. **Plain-language summary of a file.** `showcase explain <folder>` prints what a file will build in words ("4 Workspaces in one Organisation, 14 made-up people, 22 Metrics, 3 Offers from each company to the fund ..."), so a person can read what a model wrote before anything is built.

### The Runner

5. **Through the core and the import, as an Installation Admin (revised by the code reading, finding F3).** The Runner writes no SQL and sets no `ziffr.demo_seed`. For each Workspace it does what a Practice Workspace already does (spec 0063, `practice-copy.ts`): it **compiles the file into the records of a Workspace Export and hands them to the import**, which every new feature keeps up, and made-up people are made from the file's people as `practice-copy` makes them. What an export does not carry, the Runner does through the core's own operations with an Actor first (AGENTS.md rule 2): Accepts Offers, **Offers** (`makeOffer`), Groups (`createGroup`), Feeds. "Reset" is the Practice Workspace's start-over: one database step that deletes only the Showcase's own Workspaces, then the same build again. Each object carries a key built from the Showcase's id and its slug in the file, so `apply` on a Showcase that exists changes what changed (idempotent) and `reset` rebuilds all.
6. **Commands:** `check` (validate, build nothing), `apply` (build or bring up to date), `reset` (remove what the visitors and the builder changed and apply again), `teardown` (remove the Showcase and every row it made), `capture` (see decision 14). A pnpm script and a core job that the reset clock calls.
7. **It refuses to run** anywhere except an Installation with the setting `ZIFFR_SHOWCASES` on, so it can never touch app.ziffr.net, next.ziffr.net or demo.ziffr.net by accident.
8. **Nothing is sent.** Showcase Workspaces follow the Practice Workspace's rule: every message stays in the Outbox, nothing reaches an outside address, no Connector is linked, no View Link, Calendar Link or Personal Webhook is made.

### Showcase Mode (the public part)

9. **A Showcase is flagged, not special-cased.** A Workspace made by the Runner carries a `showcase_id` (like `practice_for` for a Practice Workspace). The places that today say "is this the demo Workspace" (`DEMO_WORKSPACE_ID`; ticket 3 lists them) become "is this a demo or a Showcase Workspace" through one function, so the guard, the limits and the budgets of spec 0051 apply to it. Showcase Workspaces are left out of the Workspace Allowance, the Metric pool and Feature Access's billing, like the demo.
10. **The Access Word.**
    - One or more per Showcase, set when it is applied. The file holds a **hash** (a slow keyed hash), never the word; `apply` prints the word once. At least 3 random words or 20 characters.
    - _Decision (ticket 5, 2026-12-10):_ the hash is a plain SHA-256, not a slow keyed one. A word is 20 random characters of a 31-letter alphabet (about 99 bits) and is never chosen by a person, so there is nothing for a slow hash to slow down: guessing needs about 2^98 tries and an offline attack on a stolen table is as hopeless with SHA-256 as with a slow hash. A slow hash would only cost every honest visit. Words are made by the Installation (`showcase word`), not set in the file.
    - A visitor opens the Showcase Installation's front page and types it. A match sets a visit that is bound to **that Showcase only**: every read and write is scoped to its Workspaces, so a visit of Showcase A can never reach B.
    - A word has an **expiry date** (default 30 days) and can be revoked at once.
    - **One answer for every failure** ("That word does not open anything"), compared in constant time, rate-limited per network address with a rising wait, and logged (the attempt, never the word typed). The list of Showcases is never shown.
11. **Switching between people.** The demo bar lets a visitor be any made-up person of the Showcase, and move between the Workspaces that person belongs to. A CFO then sees only their own company; the fund partner sees the fund. This is what makes the visibility story real, not told.
12. **Offers inside a Showcase.** Offers are allowed between two Workspaces of the **same Showcase** (so the same Organisation by construction) and never across Showcases, and are still refused for the public demo, Practice and Trial Workspaces. The "beyond members" switch cannot be turned on there (nothing leaves a Showcase).
13. **Reset.** What visitors change is gone at the next reset of that Showcase: after a change and every 15 minutes, and nightly so that periods reach up to today (spec 0051), rebuilt from the file by the Runner, one Showcase at a time. The line on every page says so, as in spec 0051.

### Capture and the way out

14. **UI work is not lost.** `capture` writes a Workspace Export or a **Pack** made from a Showcase Workspace into the Showcase's folder, and a Showcase File can start a Workspace `from` an export or a Pack. So a builder can improve a dashboard in the browser, capture it, and the next rebuild keeps it.
15. **Into the live app only as a Pack.** A look, dashboards and templates made in a Showcase go into app.ziffr.net as a **Pack** (configuration without values and people). A Workspace Export would carry the made-up values and its people as invitations on hold, so it is for copying a whole demo to another Installation, never for the live app. (To check: whether an export can leave values out.) The first user of this is the Portfolio KPI Pack of spec 0097.
16. **The builder signs in for real.** An Installation Admin builds and edits through the normal sign-in. Spec 0051 makes a demo-only Installation ignore real sessions; Showcase Mode must not, for Installation Admins (open question 2).

### Brand

17. **A Workspace's logo is its default Theme's logo** (as today: emails, the public logo address, deck logo places). The file's Theme carries colours, three fonts and the logo. A logo is a PNG or JPEG of at most 150 KB (the email limit and the existing logo checks), fonts come from the Font Sets Ziffr ships unless the file's author holds the licence. Each Workspace may have its own Theme, so the fund and each company can look different.
18. **The logo in the app frame (owner, 2026-12-09: for every Workspace that has set a Theme with a logo).** *To check: whether the logo is drawn in the app's own header or sidebar today; I found no such use.* If it is not, a ticket draws the Workspace's default Theme's logo there for every Workspace that has one (nothing changes for a Workspace without a logo). It is something people notice, so it has a release note, and it follows the phone rules (`docs/guides/phone-screens.md`: seen at 390 and 320 wide, light and dark, no sideways scroll).

## Findings of the code reading (2026-12-09)

Checked in the code on `main` before opening any ticket. Where a finding changes the design above, the decision it changes says so.

- **F1. The demo's single company is built into a lot.** `DEMO_WORKSPACE_ID` appears in **381 places in 128 source files**, and **73 migrations** name the demo's id; a Practice Workspace's flag, `practice_for`, appears in **31** places. So making the demo's machinery (the guard, the limits, the visitor budgets, the reset) work per Showcase is a large change, bigger than decision 9 reads.
- **F2. Making a Workspace takes a person, not an Actor.** `createWorkspace(personId, name, organisationId?)` is a page helper. Ticket 2 needs one Actor-first core operation for the Runner (an Installation Admin acting), wrapped over it, with the same checks.
- **F3. The Practice Workspace shows the way to build one.** It is filled by reading the demo as the records of a Workspace Export and writing them with the import; its made-up people come from `practice-copy`; "start over" is one database step that can delete only that Workspace. The Runner copies the method (decision 5), so there is one build path and no second place to keep up.
- **F4. The operations the Runner needs exist with an Actor first:** `makeOffer`, `createGroup`, `saveTheme`, `installPack`, the Accepts Offers setting; Offers refuse a demo, Practice or Trial Workspace (`accepts-offers.ts`), which is the place decision 12 changes for Showcases.
- **F5. Two ways to make Showcase Mode public, and the choice is the owner's.**
  - **A. Generalise the demo.** A visitor is the demo's anonymous visit acting as a made-up person, as today, made to work per Showcase. It carries over the guard, the limits and the per-network budgets of spec 0051, and it touches the places of F1.
  - **B. Ordinary Workspaces and a minted session (recommended).** Showcase Workspaces are ordinary Workspaces flagged like Practice Workspaces (a precedent of 31 places, not 381). The Access Word, once matched, **mints a normal session for one made-up person of that Showcase**; switching person mints one for another person of the same Showcase. Everything else is the ordinary app: roles, Groups, Offers, Shares, with the Practice rule (nothing reaches anyone) added by the flag. It costs a new session-minting path that needs a careful security review, and the demo's per-network budgets do not apply: the word is the gate, and per-Showcase caps and a rate limit take their place. The made-up people have no way to sign in except through the word.
  - Recommended **B** for size and for staying close to the product people will really use (a real Workspace, a real Offer), the thing a prospect is being shown. Decision 9 and tickets 3, 4, 5 and 7 are written for either; the spike of ticket 3 confirms.
- **F6. Quartiles for spec 0097** are the existing type 7 definition (see there).

## The Showcase Installation

`showcase.ziffr.net`, a stack of its own on the shared server: its own database, hosted mode and `ZIFFR_OFFERS` on, `ZIFFR_SHOWCASES` on. **Pinned to a release** and updated when the owner chooses, so a demo never changes mid-meeting; it follows no branch. It holds only made-up numbers, so it needs no backup and can be recreated at any time. The stack is made by the owner's approval, because it touches the shared server (compose copy, DNS, proxy host, certificate); nothing here touches app, next or the demo.

## Out of scope

- Loading a prospect's real data, or a real sign-in for a prospect.
- Selling or publishing Showcases; the Marketplace; the paid Peer standing feature itself (spec 0097).
- A Showcase builder in the browser. The file is written by hand or captured.
- Sending any message. Teams, Slack, WhatsApp and Telegram in a Showcase.

## Later: the same file for a real organisation (owner, 2026-12-09)

The owner's observation: a file that describes an organisation, and a Runner that builds it, would also give a **very fast set-up of a real organisation**: a fund rolling out Ziffr to ten portfolio companies, a group with six business units, a consultancy onboarding a client. Nothing in a Pack or a Workspace Export does this: a Pack holds no Workspaces, people, Groups or Offers, and an export carries values.

**Not built by this spec,** but the format and the Runner are kept open for it, with five rules for now:

1. The file has a `mode`: `showcase` (made-up people and numbers, everything above) or, later, `setup` (a real organisation). Only the mode decides the rules: `.invalid` addresses, generated numbers, the Showcase flag and the Practice-style silence belong to `showcase`, **not to the format**.
2. In `setup` mode **numbers are never generated**: Metrics, dashboards, Groups, Workflows, Themes, Offers and Workspaces come from the file; people are real addresses that become **invitations on hold**, sent only when an Owner presses Invite everyone (as an import already does); values come from Prompts, Feeds or the Spreadsheet Link as usual.
3. The Runner takes the **Actor as a parameter**. In `showcase` mode it is an Installation Admin of the Showcase Installation; in `setup` mode it would be the Owner (or Organisation Admin) of the organisation, acting through the same core operations and **the same limits** (Workspace Allowance, Metric pool, Feature Access), never around them.
4. Everything the file names is checked as untrusted input in both modes (rule 4), and `check` and `explain` (A4, A9) work the same, so a person reads what a model wrote before anything real is created.
5. No second format and no second Runner: if `setup` mode is built, it is a mode, not a fork.

**Connectors and Feeds, eventually (owner, 2026-12-09).** A real set-up is not finished until numbers arrive and people are reached, so the file must in the end also say how. The rules, so that the format is not painted into a corner:

6. **The file states the intent, never a secret.** Per Workspace: which **Connectors** should be on (email, Slack, Teams, Telegram, WhatsApp, the web form) and which Prompts, reminders and Alerts use which channel on which schedule; which **Feeds** exist, which Metrics each submits to, and what program feeds it (a name and a link to its setup guide, such as the n8n flow in `docs/guides`). `check` refuses anything shaped like a token, key, password or webhook address anywhere in a file, and says so.
7. **What the Runner can do, and what only a person can.** It can create a Feed and its **Feed Key** (shown once, written to the place the operator names, never to the file), turn on a Workspace's channel settings and set people's preferred channel. It **cannot** consent to another system for anyone: a Slack workspace is connected by an Owner or Admin there, a Microsoft Teams organisation by a one-time code sent to the bot, WhatsApp by Meta's setup, Telegram only by each person linking their own account, and a person is reached only once found by their proven address or link themselves (GLOSSARY: Connector). So the Runner **leaves a short, named to-do list** ("Connect Slack for Acme: an Owner of the Slack workspace presses Add to Slack"), printed by `explain` and shown in the app where Ziffr already lists set-up steps (First steps, "Set it up"), never a half-done connection.
8. **The program on the other side is not Ziffr's.** Ziffr never runs a Feed's code or holds its credentials for the other system (GLOSSARY: Feed). The file can link a ready flow, and the Runner can hand over the Feed Key and the address to call; deploying the flow stays with the operator, or a later helper that only writes the flow's file.
9. **In `showcase` mode both are simulated, and honestly.** No channel is ever connected and nothing is sent: messages sit in the Outbox, which a visitor can open to see what would have gone ("a reminder to Acme's CFO by Slack"). A **simulated Feed** is allowed: the Runner (or the reset clock) submits the next generated values through the real Feed Key path, as the Feed it names, so the Feeds screen, the "last value arrived" times and the Alerts they set off look alive. Its values are marked made-up like all others, and a Showcase Feed Key can write to that Showcase's Metrics only.

A real organisation is a different risk (real people are invited, real limits and billing apply, mail goes out), so it needs its own spec, its own security review and a decision on whether it is paid (an `ee/` feature, spec 0087) or the free way in. It connects to spec 0068 (Pack set-up) and the "one request does the whole job" bar of the MCP for newcomers (#614).

## Size: any number of Workspaces (owner, 2026-12-09)

A Showcase is not limited to a fund and three companies, and a real fund will have more than five. Each company is a Workspace, and the file may list **any number**, up to a limit that is an Installation Setting of the Showcase Installation (proposed default **50**, since the Analysis of spec 0097 takes 50 peers). The Runner builds Workspaces one after another, and the reset of a Showcase is measured with the biggest example (as spec 0051 measured its reset at 6.3 seconds) before the limit is fixed. The neutral example is written with a **loop**, not a copy of one company: its file lists the companies' names and a few differing traits (which shape each KPI follows), so the same file can say 4 or 40. The "5" that is spoken of for the fund is the privacy floor of the anonymous standing (spec 0097), not a size.

## Tickets (small enough for one pull request each)

0. **The fund example is the prototype (owner, 2026-12-09; replaces "prove it on next by hand").** The neutral fund (a fund and three companies) is written first as a Showcase File and is what tickets 1 and 2 are built and tested against, so the format and the Runner grow from one real case and not from a guess. No hand-built copy on next. _Blocked by:_ nothing. **Its story (owner, 2026-12-09): the weakest company, a rank, and one company turning around**, with the KPI list of spec 0097; written with the loop above so that it can have any number of companies.
1. **The format and `check`:** the types in `packages/showcase`, the generated JSON Schema, `check` with `--json` (A4), `vocabulary` (A3) and `explain` (A9), rules (sizes, ids, `.invalid` addresses, shapes and generators within bounds, logo checks), the neutral example folder, tests. _Opus review:_ no. _Migration:_ none.
2. **The Runner `apply` and `teardown`:** through core operations, idempotent keys, seeded generators, DB tests, `pnpm showcase`. _Blocked by:_ 1.
3. **The Showcase flag, and a spike first (finding F1):** `showcase_id` on Workspaces and either of the two ways of finding F5. The first half of the ticket is a **spike** that counts and classifies the places that test the demo (381 places in 128 source files, and 73 migrations name its id) and settles which way; only then is the ticket sized. _Opus review:_ yes (the demo guard). _Migration:_ yes. _Blocked by:_ 2.
4. **Showcase Mode and the visit:** the setting `ZIFFR_SHOWCASES`, a visit scoped to one Showcase, switching between people and Workspaces, the line on every page, a builder's real sign-in. _Opus review:_ yes. _Blocked by:_ 3.
5. **The Access Word:** front page, hashed words with expiry and revoke, one refusal, rate limit, log. _Opus review:_ yes (anonymous, public, a secret). _Blocked by:_ 4.
6. **Offers inside a Showcase:** the same-Showcase rule, the switch that cannot be turned on. _Opus review:_ yes. _Blocked by:_ 3.
7. **Reset per Showcase:** the clock calls `reset` for a changed Showcase, one at a time; the budgets of spec 0051 per Showcase. _Blocked by:_ 4.
8. **Brand:** the file's Themes and logos applied, and the logo drawn in the app frame for every Workspace whose default Theme has one (decision 18; release note; looked at in a real browser at 390 and 320 wide, light and dark). _Blocked by:_ 2.
9. **`capture` and `from`:** export and Pack into the folder, start a Workspace from them. _Blocked by:_ 2.
10. **The Showcase stack:** compose copy, DNS, proxy host and certificate, the pinned release, the update script, the nightly rebuild. _Needs the owner's approval; touches the shared server._ _Blocked by:_ 5, 7.
11. **Words and guide:** glossary (Showcase, Showcase File, Runner, Access Word), `docs/guides/showcases.md`, how to make one for a prospect and how to remove it.
12. **Writing a Showcase with a model (A1 to A8):** the generated reference `docs/guides/showcase-files.md`, the brief template, the ready prompt, and at least three brief and file pairs under `docs/guides/examples/showcases/` that `check` and the Runner test run in CI. The measure: a model given only the prompt, the schema, the vocabulary and the examples, and a new brief, produces a file that passes `check` within three repair rounds (tried by hand on five briefs; the result goes into the guide, honestly, with the failures). _Blocked by:_ 1, 2.

## Done when

- A model given only the prompt, the schema, the vocabulary and the examples turns a new brief into a file that passes `check` within three repair rounds, on five trial briefs (ticket 12).
- One command builds the neutral fund example (a fund and three companies, each with its own Theme and logo, Offers made, dashboards, a deck) and `teardown` leaves no row of it.
- A visitor with the word reaches it without an account, switches between the fund partner and a CFO, and the CFO sees only their own company.
- A wrong word gives the same answer every time and, repeated, a rising wait; a visit of one Showcase cannot read another.
- Nothing is sent; no View Link, Webhook or Connector can be made; Offers cannot cross Showcases and the "beyond members" switch cannot be turned on.
- A changed Showcase is rebuilt at the next reset; a captured Pack survives it.

## Decisions taken and open questions

**Answered by the owner on 2026-12-09:** (1) private Showcase Files live in a **private repository**, a folder per customer and one or more Showcases each (decision 3); (3) an Access Word expires after **30 days** by default; (4) the logo is drawn in the app frame for **every Workspace that has set a Theme with a logo** (decision 18); (5) the **Runner is open code**, not `ee/`; (6) **no hand-built copy on next**: the fund is the prototype the Runner is built against (ticket 0); (7) a Claude Code **skill** `/showcase "<brief>"` is wanted, after ticket 12 shows the prompt works without it; (8) **confirmed**: Ziffr itself calls no model; files come from the owner's own Claude Code session.

**Answered later the same day:** (2) the owner signs in to a Showcase by **option (b)**: a command on the server prints a one-time sign-in link, so the Showcase site needs no mail (ticket 4 builds it with the visit; the link works once, expires in minutes, and is made only by someone with access to the server); (9) **real organisations wait**: no spec for `setup` mode now, but the owner confirms it **will be for real customers** (remote configuration, and consultants who set up a customer's organisation), so the five design rules of "Later" stay binding on every ticket here; (10) **all of the Connectors matter**: the first real set-up file must be able to state email, Slack, Teams, the Spreadsheet Link and a CRM Feed, not a subset. The format of ticket 1 therefore names all five from the start (each with the intent it can state and the to-do it leaves, decisions 6 to 9 of "Later").

**What the consultant case adds for later (not decided, not built):** a consultant is not an Owner of the customer's Workspace. When `setup` mode is specified it must say how an Owner **authorises** one named person for one set-up (a time-limited grant that can be seen and revoked, in the Audit Log), so that the consultant's Runner acts as them within exactly the limits of that grant and never with the customer's keys. The Actor-as-a-parameter rule ("Later", rule 3) is what keeps this possible.

**Still open:** nothing blocks ticket 1. The pull request for this spec and the opening of the tracking issue and tickets wait for the owner's go.

**Decided by the owner on 2026-12-09 (finding F5): way B.** Showcase Workspaces are ordinary Workspaces flagged like Practice Workspaces; the Access Word, once matched, mints a normal session for one made-up person of that Showcase, and switching person mints one for another person of the same Showcase. The demo's own machinery is not generalised. The first half of ticket 3 is still a spike that counts the places to change and confirms this on the code before the rest is sized. The session-minting path, the Access Word and the Showcase flag each need an Opus security review (tickets 3 to 5).
