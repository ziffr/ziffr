# 0113: Starter kits, not Packs

Status: draft. Tracking issue: #2516 (Spec: call a Pack a starter kit everywhere people read it).

## Why

Visitors to ziffr.net read "template" and "starter"; the app says "Pack". "Pack" is our own word: it means nothing to a busy business lead. The owner decided on 2026-12-10: publicly and in the app a Pack is called a **starter kit** ("Marketplace starter kit", button "Use this starter kit"; "fast-start" stays an adjective in intro text). One word everywhere, so a visitor who reads it on the website finds the same word in the app and the Marketplace.

This spec only changes what people read. It builds nothing. It is the plan the tickets below follow.

## What a starter kit is called, and why not "template"

The glossary already has Widget Template, Dashboard Template, Deck Template and Workflow Template, and a Pack holds several of them. "Template" for the whole would say "a template that holds templates". So: **starter kit** for the whole set; **template** only for the small pieces, as today, and always with what it is a template of (the Dashboard Template rule).

The owner asked that connection templates for n8n, Google Sheets and Excel become "ready-made connection". Those are not glossary terms today; the ticket for the words lists every place and renames them.

### Collision to settle first: Starter

GLOSSARY.md already defines **Starter**: a ready-made request the MCP Server offers an assistant (`get_starter`, the table of Starters in `packages/mcp`). Two "starter" things side by side would confuse people and agents. Proposed: the new term is always the two words **starter kit** (never "starter" alone for it), the glossary entry for Starter gets "Not a starter kit (a Pack)" and the Pack entry gets the mirror. Open question 1 asks whether the MCP one should be renamed instead.

## Words and grammar

| Today | Public word |
| --- | --- |
| Pack | starter kit (plural: starter kits) |
| the Packs page, "Install a Pack" | the Starter kits page, "Add a starter kit" |
| "Use this pack", "Metrics from a Pack" | "Use this starter kit", "Metrics from a starter kit" |
| Pack Preview, Pack Guide, Pack Tag, Pack Draft, Pack Audience | starter kit preview, guide, tag, draft, audience |
| Ziffr's own Packs | Ziffr's own starter kits |
| Origin "from a Pack" | "from a starter kit" |

- Lower case inside a sentence, capital at the start of a sentence, in headings and on buttons ("Starter kits", "Use this starter kit"). Reason: the owner's wording is lower case, and a lower-case phrase raises no warning in the glossary-names check (it looks for capitalised words in the middle of a sentence).
- Glossary headings are capitalised like the other terms: **Starter Kit**, **Starter Kit Draft** and so on, with Avoid words: Pack (in anything people read), template (for the whole), plugin, add-on, integration, app, bundle.
- "a starter kit", never "an". "Pack" as an English word ("pack of cards") is not touched.
- Verbs: people "add" and "use" a starter kit; "install" stays in admin text where it already is, for example the Installation catalogue.
- The app is English only today, so there is no translation work. If one is added later, "starter kit" is the term to fix first.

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
| Terms page and other legal text | not counted | The owner decides (open question 4) |
| Demo (demo.ziffr.net seed texts) | in seed functions | A new add-only migration that sets `ziffr.demo_seed` |

## What does not change

| Thing | Decision |
| --- | --- |
| File format ids (`ziffr.pack/N`), the extension `pack.json`, example files | Never. Downloaded files, Feeds and Marketplace uploads stay valid, which keeps import compatibility. Developer docs say "starter kit file (format `ziffr.pack`)" the first time on a page |
| Package `@ziffr/pack`, the `packs` folder | Never |
| API paths and field names (such as `packs` in the usage answer), SDK methods, MCP tool names and arguments | Kept. Descriptions say "starter kit" and give the field name in code font. An alias is added only if open question 3 says yes |
| Database tables, columns, migrations | Never |
| Code names (`packMetricChoices`, `pack-actions.ts`, `PACKS_PAGE`) | Not renamed by this spec; only the optional last ticket may |
| App addresses `/settings/packs` and `/metrics/new/from-pack` | Renamed in ticket 5 with permanent redirects from the old ones, so links in old e-mails, chat messages, docs and bookmarks keep working |
| Docs site addresses | Chapter 19 gets a new file name; the old address redirects (the docs-site redirect list) |

## Existing installs

Nothing is migrated: the change is text only. A Workspace that already added a Pack keeps it, its Origin marks, its set-up record and its versions. Saved records that already say "Pack" (a Snapshot keeps what it showed, sent e-mails) are not rewritten. Text Ziffr stores in a database row (demo seed, included kit descriptions, Marketplace listings) changes only through a new add-only migration or the generator of `included-packs.generated.ts`, never by editing an existing migration.

## Glossary changes

- **Pack** becomes **Starter Kit**, same meaning, plus one line: "The file format, its extension and the package keep the name Pack." Avoid: Pack (in anything people read), template (for the whole), plugin, add-on, integration, app, bundle.
- The compound entries are renamed (Pack Audience, Pack Draft, Pack Guide, Pack Tag; Pack Preview wording inside Widget Template and Sample Data).
- Entries that say "Pack" in prose (Origin, Derived Metric, Other Name, Metric Catalog, Marketplace and others) get the new word. Marketplace: "Ziffr's catalogue of starter kits".
- **Send Snapshot** keeps "Pack" in its Avoid list: there it means a board pack, another thing.
- **Starter** (MCP) gets "Not a starter kit".
- **Dashboard Template** has "starter dashboard" in Avoid; recommendation: keep it.

## A check that keeps the word

`scripts/glossary-names.mjs` only warns about unknown capitalised words. Add a second step to `pnpm precheck` that reads the added lines of UI text (the same kinds of line it reads now: JSX text and `label`, `title`, `placeholder`, `aria-label`, `description`) plus added lines in `docs/user-guide` and in MCP and API descriptions, and fails on "Pack" or "Packs" outside code font, import lines and identifiers, with an allowlist (the file format, the package, "board pack"). It fails and does not only warn, because a missed word would bring the old word back. It gets a test file in the style of `glossary-names.test.mjs`, and lands in the same pull request as the glossary change so the work after it cannot slip back.

## Risks

- **Search and habit.** People who learned "Pack" in recent months, and agents that read old specs, search for it. Mitigation: Search and docs search treat "pack" as a synonym of starter kit, the glossary says where the old word stays, and one release note says it.
- **Old links.** Permanent redirects (above); a test lists every old address and checks that it redirects.
- **Two words on one screen** is worse than either. So the screen tickets change a whole area at a time and the check blocks new "Pack" text from the first ticket on.
- **Name clash with Starter** in the MCP Server: an assistant told "starter" must not pick a prompt when a person means a starter kit; the `get_starter` description says it is about requests only.
- **Messages already sent** keep the old word; nothing to do.
- **Legal text** that names Packs cannot be changed by an ordinary ticket.
- **Website drift.** ziffr.net and the app differ for a while; ticket 3 should land the same week as ticket 4.

## Tickets (in order, each one pull request)

Estimates are agent time (one Sonnet builder), not developer days.

1. **Glossary and the check.** Rename the entries, add the Avoid words and the Starter note, add the new `precheck` step with its test. About 1 hour.
2. **Docs and guides.** User guide chapters (chapter 19 renamed with a redirect, `guide-screens` test kept right), `docs/guides`, package READMEs, docs-site redirect. Needs 1. About 2 hours.
3. **Website (other repository).** Open the ticket in `ziffr/ziffr-website`: the same words, "ready-made connection" for connection templates. Needs 1. About 1 hour.
4. **Screens and Marketplace.** Buttons, empty states, page titles and navigation, "Use this starter kit", Marketplace listing screens, errors, Origin wording. About 187 files but mostly string edits, so two pull requests: Settings and set-up flow first, then Metrics, Dashboards, Decks and Marketplace. Needs 1. About 3 hours.
5. **Addresses and redirects.** New addresses, permanent redirects from the old ones, a test of every old address, links updated. Needs 4. About 1.5 hours.
6. **Messages and answers.** E-mails, Slack and Teams texts, Takeaway and Heads-up text, MCP and API descriptions, the usage answer text, Installation catalogue purposes, release note. Needs 1. About 2 hours.
7. **Demo and included kits.** Add-only migration for demo seed texts, the generator for included kit descriptions; the demo guard and the upgrade test must pass. Needs 4 and 6. About 1.5 hours.
8. **Optional: code names.** Rename `pack*` identifiers in `apps/web` only if the owner wants it; never the format, the package, the API or the database. Recommendation: do not build it.

Each ticket is done when `pnpm precheck` passes with the new rule, a search for the whole word "pack" over the area it covers lists only allowed hits, and the changed screen has been looked at once in a browser at 390 and 320 wide.

## Open questions for the owner

1. **Starter (MCP) versus starter kit.** Rename the MCP Starter ("Quick request")? Recommendation: no. Keep Starter for the MCP, always write "starter kit" for the kit, cross-reference in the glossary. Renaming a shipped MCP concept costs more than two words that rarely share a sentence.
2. **Capital letters.** Lower case in prose, capital at the start, in headings and on buttons, "Starter Kit" in the glossary only. Recommendation: yes, as written above.
3. **API alias.** Add `starter_kits` next to `packs` in the API, keeping `packs` for good? Recommendation: not now. Only programs read field names, and every alias is one more thing to keep; add it when a customer asks.
4. **Terms page and other legal text.** Change "Pack" there too? Recommendation: yes, in one edit that you review, after ticket 4 lands, so legal text and app agree. I do not change legal text without you.
5. **Addresses.** Move `/settings/packs` to `/settings/starter-kits`, old address redirecting? Recommendation: yes. A menu that says "Starter kits" above an address bar that says "packs" looks unfinished, and redirects remove the risk.
