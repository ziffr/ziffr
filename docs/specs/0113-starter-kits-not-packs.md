# 0113: Starter Kits, not Packs

Status: accepted 2026-12-12 by the owner (the five questions are answered; see Decisions). Tracking issue: #2516 (Spec: call a Pack a Starter Kit everywhere people read it).

## Why

Visitors to ziffr.net read "template" and "starter"; the app says "Pack". "Pack" is our own word: it means nothing to a busy business lead. The owner decided on 2026-12-10: publicly and in the app a Pack is called a **Starter Kit** ("Marketplace Starter Kit", button "Use this Starter Kit"; "fast-start" stays an adjective in intro text). One word everywhere, so a visitor who reads it on the website finds the same word in the app and the Marketplace.

This spec only changes what people read. It builds nothing. It is the plan the tickets below follow.

## What a Starter Kit is called, and why not "template"

The glossary already has Widget Template, Dashboard Template, Deck Template and Workflow Template, and a Pack holds several of them. "Template" for the whole would say "a template that holds templates". So: **Starter Kit** for the whole set; **template** only for the small pieces, as today, and always with what it is a template of (the Dashboard Template rule).

The owner asked that connection templates for n8n, Google Sheets and Excel become "ready-made connection". Those are not glossary terms today; the ticket for the words lists every place and renames them.

### Collision with Starter, settled

GLOSSARY.md already defines **Starter**: a ready-made request the MCP Server offers an assistant (`get_starter`, the table of Starters in `packages/mcp`). Two "starter" things side by side could confuse people and agents. Decided on 2026-12-12 (question 1): the MCP **Starter** is **not renamed**. It stays a ready-made request in the existing Ziffr MCP Server; there is no second MCP server, and `get_starter` keeps its name. The new term is always the two words **Starter Kit** (never "starter" alone for it). The glossary entry for Starter gets "Not a Starter Kit" and the Starter Kit entry gets the mirror.

## Words and grammar

| Today | Public word |
| --- | --- |
| Pack | Starter Kit (plural: Starter Kits) |
| the Packs page, "Install a Pack" | the Starter Kits page, "Add a Starter Kit" |
| "Use this pack", "Metrics from a Pack" | "Use this Starter Kit", "Metrics from a Starter Kit" |
| Pack Preview, Pack Guide, Pack Tag, Pack Draft, Pack Audience | Starter Kit preview, guide, tag, draft, audience |
| Ziffr's own Packs | Ziffr's own Starter Kits |
| Origin "from a Pack" | "from a Starter Kit" |

- Always capitalised, like a product name: "Starter Kit", plural "Starter Kits", in prose, headings and buttons ("Use this Starter Kit"). The owner decided this on 2026-12-12 (question 2). The glossary-names check (`scripts/glossary-names.mjs`) warns about capitalised words in the middle of a sentence it does not know, so ticket 1 adds Starter Kit to its known terms in the same change as the glossary entry.
- Glossary headings: **Starter Kit**, **Starter Kit Draft** and so on, with Avoid words: Pack (in anything people read), template (for the whole), plugin, add-on, integration, app, bundle.
- "a Starter Kit", never "an". "Pack" as an English word ("pack of cards") is not touched.
- Verbs: people "add" and "use" a Starter Kit; "install" stays in admin text where it already is, for example the Installation catalogue.
- The app is English only today, so there is no translation work. If one is added later, "Starter Kit" is the term to fix first.

## Where people read it (impact analysis)

Counts are lines containing the whole word "pack" (any case) on `origin/main`, 2026-12-12. Most hits in code are names, not text; the first ticket produces the exact list of text.

| Area | Lines / files | Change? |
| --- | --- | --- |
| `apps/web/src` (screens, buttons, empty states, errors, `openapi.ts` and `schemas.ts` descriptions, message texts) | 1182 / 187 | Text yes; code names, routes, keys no |
| `docs/user-guide` (chapters 05, 07, 10 to 14, 16, 18, 19, 21 and the README; 19 is "Packs") | 204 / 12 | Yes; chapter 19 renamed, old file name redirects |
| `docs/guides` (for example "add a role", the file format, the Marketplace) | 235 / 23 | Prose yes; file names and example files no |
| `packages/*/README.md` (`@ziffr/pack`, `@ziffr/mcp`) | 23 / 2 | Prose yes; package names no |
| `packages/mcp`, `packages/sdk` (tool descriptions, comments) | 4 / 3 | Descriptions yes |
| `packages/core/src` (texts in messages, e-mails, Takeaways and Heads-ups, Installation catalogue purposes) | 2891 / 286 | User-facing strings only; names no |
| `GLOSSARY.md` | about 20 entries | Yes (below) |
| `docs/adr`, `docs/specs`, `.changeset`, `supabase/migrations` | 5, 924, 133, 102 | No: history. New specs and release notes use the new word |
| `CHANGELOG.md` released sections | | Never edited (AGENTS.md rule 12) |
| ziffr.net (repository `ziffr/ziffr-website`) | not counted | Follow-up ticket in that repository; out of scope here |
| Terms page and other legal text | not counted | Changed in one edit the owner reviews (ticket 10; question 4) |
| Demo (demo.ziffr.net seed texts) | in seed functions | A new add-only migration that sets `ziffr.demo_seed` |

## What does not change

| Thing | Decision |
| --- | --- |
| File format ids (`ziffr.pack/N`), the extension `pack.json`, example files | Never. Downloaded files, Feeds and Marketplace uploads stay valid, which keeps import compatibility. Developer docs say "Starter Kit file (format `ziffr.pack`)" the first time on a page |
| Package `@ziffr/pack`, the `packs` folder | Never |
| API paths and field names (such as `packs` in the usage answer), SDK methods, MCP tool names and arguments | Kept for good. Descriptions say "Starter Kit" and give the field name in code font. A `starter_kits` alias is added next to each (ticket 7; question 3); both are documented; when the old names are deprecated is decided later |
| Database tables, columns, migrations | Never |
| Code names (`packMetricChoices`, `pack-actions.ts`, `PACKS_PAGE`) | Not renamed by this spec; only the optional last ticket may |
| App addresses `/settings/packs` (becomes `/settings/starter-kits`, question 5) and `/metrics/new/from-pack` | Renamed in ticket 5 with permanent redirects from the old ones, so links in old e-mails, chat messages, docs and bookmarks keep working |
| Docs site addresses | Chapter 19 gets a new file name; the old address redirects (the docs-site redirect list) |

## Existing installs

Nothing is migrated: the change is text only. A Workspace that already added a Pack keeps it, its Origin marks, its set-up record and its versions. Saved records that already say "Pack" (a Snapshot keeps what it showed, sent e-mails) are not rewritten. Text Ziffr stores in a database row (demo seed, included kit descriptions, Marketplace listings) changes only through a new add-only migration or the generator of `included-packs.generated.ts`, never by editing an existing migration.

## Glossary changes

- **Pack** becomes **Starter Kit**, same meaning, plus one line: "The file format, its extension and the package keep the name Pack." Avoid: Pack (in anything people read), template (for the whole), plugin, add-on, integration, app, bundle.
- The compound entries are renamed (Pack Audience, Pack Draft, Pack Guide, Pack Tag; Pack Preview wording inside Widget Template and Sample Data).
- Entries that say "Pack" in prose (Origin, Derived Metric, Other Name, Metric Catalog, Marketplace and others) get the new word. Marketplace: "Ziffr's catalogue of Starter Kits".
- **Send Snapshot** keeps "Pack" in its Avoid list: there it means a board pack, another thing.
- **Starter** (MCP) keeps its name and gets "Not a Starter Kit".
- **Dashboard Template** has "starter dashboard" in Avoid; recommendation: keep it.

## A check that keeps the word

`scripts/glossary-names.mjs` only warns about unknown capitalised words. Add a second step to `pnpm precheck` that reads the added lines of UI text (the same kinds of line it reads now: JSX text and `label`, `title`, `placeholder`, `aria-label`, `description`) plus added lines in `docs/user-guide` and in MCP and API descriptions, and fails on "Pack" or "Packs" outside code font, import lines and identifiers, with an allowlist (the file format, the package, "board pack"). It fails and does not only warn, because a missed word would bring the old word back. It gets a test file in the style of `glossary-names.test.mjs`, and lands in the same pull request as the glossary change so the work after it cannot slip back.

## Risks

- **Search and habit.** People who learned "Pack" in recent months, and agents that read old specs, search for it. Mitigation: Search and docs search treat "pack" as a synonym of Starter Kit, the glossary says where the old word stays, and one release note says it.
- **Old links.** Permanent redirects (above); a test lists every old address and checks that it redirects.
- **Two words on one screen** is worse than either. So the screen tickets change a whole area at a time and the check blocks new "Pack" text from the first ticket on.
- **Name clash with Starter** in the MCP Server: an assistant told "starter" must not pick a prompt when a person means a Starter Kit; the `get_starter` description says it is about requests only.
- **Messages already sent** keep the old word; nothing to do.
- **Legal text** that names Packs cannot be changed by an ordinary ticket.
- **Website drift.** ziffr.net and the app differ for a while; ticket 3 should land the same week as ticket 4.

## Tickets (in order, each one pull request)

Estimates are agent time (one Sonnet builder), not developer days.

1. **Glossary and the check.** Rename the entries, add the Avoid words and the Starter note, add the new `precheck` step with its test. About 1 hour.
2. **Docs and guides.** User guide chapters (chapter 19 renamed with a redirect, `guide-screens` test kept right), `docs/guides`, package READMEs, docs-site redirect. Needs 1. About 2 hours.
3. **Website (other repository).** Open the ticket in `ziffr/ziffr-website`: the same words, "ready-made connection" for connection templates. Needs 1. About 1 hour.
4. **Screens and Marketplace.** Buttons, empty states, page titles and navigation, "Use this Starter Kit", Marketplace listing screens, errors, Origin wording. About 187 files but mostly string edits, so two pull requests: Settings and set-up flow first, then Metrics, Dashboards, Decks and Marketplace. Needs 1. About 3 hours.
5. **Addresses and redirects.** New addresses, permanent redirects from the old ones, a test of every old address, links updated. Needs 4. About 1.5 hours.
6. **Messages and answers.** E-mails, Slack and Teams texts, Takeaway and Heads-up text, MCP and API descriptions, the usage answer text, Installation catalogue purposes, release note. Needs 1. About 2 hours.
7. **API alias.** Add `starter_kits` next to the existing `packs` field and route in the API and the SDK types, both answered and documented (OpenAPI, the API guide); the old names keep working and are not deprecated yet ("later"). Needs 6. About 2 hours.
8. **Demo and included kits.** Add-only migration for demo seed texts, the generator for included kit descriptions; the demo guard and the upgrade test must pass. Needs 4 and 6. About 1.5 hours.
9. **Optional: code names.** Rename `pack*` identifiers in `apps/web` only if the owner wants it; never the format, the package, the API or the database. Recommendation: do not build it.
10. **Terms page.** One pull request that changes "Pack" in the Terms page and other legal text to "Starter Kit", for the owner to review and approve before it merges; no auto-merge. Needs 4. About 30 minutes.

Each ticket is done when `pnpm precheck` passes with the new rule, a search for the whole word "pack" over the area it covers lists only allowed hits, and the changed screen has been looked at once in a browser at 390 and 320 wide.

## Decisions

The owner answered on 2026-12-12.

1. **Starter (MCP) versus Starter Kit.** No rename. The MCP Starter (a ready-made request in the existing Ziffr MCP Server, `get_starter`) keeps its name. There is no second MCP server. The glossary cross-references the two.
2. **Capital letters.** Not lower case: the public term is written **Starter Kit** (plural **Starter Kits**), capitalised like a product name, in prose and in the UI. The glossary entry is **Starter Kit**.
3. **API alias.** Yes: `starter_kits` is added next to `packs`; the old names keep working and both are documented. Deprecation is not decided; later.
4. **Terms page and other legal text.** Yes, changed too, in one edit the owner reviews (ticket 10).
5. **Addresses.** Yes: `/settings/packs` moves to `/settings/starter-kits`, the old address redirects (ticket 5).
