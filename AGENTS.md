# Working on Ziffr (for coding agents)

Ziffr keeps the record of your numbers: anyone, one person, a team or a business, defines the numbers they care about, Ziffr asks people for the values or people and systems send them in, and everyone sees, shares and discusses them over time. It has Metrics from any source, dashboards and their Snapshots, decks, comparisons, Workflows and Connections. Read `GLOSSARY.md` before naming anything; `CONTRIBUTING.md` and `docs/guides/documentation.md` are the standards, this file is the short version.

## Commands

- `pnpm dev`: only the app, on a Supabase stack that already runs (this checkout's own, or another one: `ZIFFR_STACK_WORKDIR=<folder with supabase/config.toml> pnpm dev`).
- `pnpm stack`: brings the one local Supabase stack up and in step with this checkout's migrations (every worktree shares that stack; `--check` only reports, `--reset` rebuilds it from this checkout; it never resets on its own).
- `pnpm prototype`: local Supabase and the app on http://localhost:3000; `pnpm prototype:reset` re-seeds the demo data. `pnpm prototype:fast` builds and runs the production app instead: slower to start, as fast as production to use (dev mode compiles each page on first visit).
- `pnpm exec tsc --noEmit` and `pnpm lint`: must pass before you finish.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`: run across all packages, as CI does.
- `pnpm --filter @ziffr/core test:db`: the core's operations against the local database (needs `supabase start`); CI runs it too.
- `pnpm precheck`: the quick pull-request checks (release note, guide chapter, docs, client imports, migrations, glossary names) in seconds. Run it before every push: these are the commonest reason a pull request goes red, and CI finds them only after you pushed.
- `pnpm ci:local`: everything CI runs, on this machine. Run it before pushing, and push a branch when it is ready rather than every fix-up.

## Rules

1. **Words:** use `GLOSSARY.md` terms in code, UI text and docs, never its _Avoid_ words. New or changed concept: update the glossary in the same change.
2. **One core:** reading data that depends on who is asking, and every change to data, go through `packages/core` functions that take the acting person (an `Actor`) first and check the Workspace and permissions. UI, API and MCP never query the database directly; server actions only call the core. New operations get a test against the database (`*.db.test.ts`).
3. **Visibility is the product:** whatever you return must be something the person may see (Shares, Groups, Tokens, Stand-ins, View Links). Anything sent to a browser, a Connection or a View Link carries only what is needed. Say so in a comment where it matters.
4. **Data from browsers, Connections and links is untrusted:** validate shapes, sizes and ids on the server; never build query filters from strings.
5. **Migrations are add-only.** New file, never edit one that exists. A migration that touches demo rows sets `ziffr.demo_seed` on for its transaction, or the demo guard refuses it on every Installation that has the demo; the upgrade test (`scripts/upgrade-test.sh`, part of `pnpm ci:local` and core-db) catches it.
6. **Never read or write `.env*`** (except `.env.example`), never commit secrets; push only when the person asks for it.
7. **Documentation:** module header comment naming the glossary term; a one-line doc comment on every export; comments say why. Generated reference is never edited by hand. Details: `docs/guides/documentation.md`.
8. **ADR** only for decisions that are hard to reverse, surprising and a real trade-off (`docs/adr/`).
9. **Paid features** go in `ee/` under a license of their own and only add; the rest must work without them. Free-tier limits live in the open code (the registry in `packages/core/src/feature-access.ts`).
10. **Specs and tickets:** work from a ticket (a GitHub issue); bigger work has a spec in `docs/specs/` (see its README). A pull request for a ticket closes it with `Closes #…`; a small fix needs no ticket.
10a. **Reads per request:** a loader that a layout and a page may both call, or that reads a Workspace or person setting, is wrapped in React `cache()` and reads all the columns it needs in one query; no column-by-column reads of the same row; a page starts independent reads together (`Promise.all`), not one after another. `pnpm precheck` checks the first part; details: `docs/guides/request-reads.md`.
11. **Finish:** typecheck and lint pass, the change is tried in the running app when it touches UI, the user guide chapter that describes a changed screen is updated, or a commit message says `No guide change: <why>` (`docs/user-guide`, checked by `pnpm precheck` and CI), the commit message says why, and anything people notice has a release note in `.changeset/` (none for tests, docs, specs or comment-only changes; format in `.changeset/README.md`; write the file, `pnpm changeset` is interactive); run `scripts/verify-pr.sh` before you push (the checks that apply to your change, no whole suites). Open the pull request without the label `full-checks`; add it with `scripts/ready-to-merge.sh <pr>` when you would merge now (pre-push list clean, review done): a fix after the heavy run means a new heavy run, so batch fixes.
12. **Releases** are made by a person with the Release button or `pnpm release` (ADR 0014): it tags `main`. Never start the Release workflow yourself, never create or push a `v*` tag, never edit a released section of `CHANGELOG.md` or set a version number by hand.

## Screens on a phone

A new or changed screen follows `docs/guides/phone-screens.md`. Give a new page its Route Tier (`apps/web/src/lib/route-tiers.ts`) and take the shared blocks and breakpoints named there. Look at it in a real browser at 390 and 320 wide, light and dark. No sideways page scroll, tap targets of 44 px, fields of 16 px, plain words.

## Where things are

`packages/core` the core: operations (Actor first), loaders, pure rules, Connections (the code is in `connectors/`) · `extensions/<author>/<name>` the Extensions built into Ziffr, each folder with a LICENSE of its own (spec 0042; `packages/core/src/extensions.ts` lists them and is generated by `node scripts/generate-extensions.mjs`) · `apps/web/src/app` pages and server actions · `apps/web/src/lib` the current person and workspace, sign-in, thin wrappers over the core · `apps/web/src/views` widget and story views · `apps/web/src/components` UI · `apps/web/src/decks`, `apps/web/src/canvas` slides and free layouts · `apps/web/src/sources` intake · `supabase/migrations` schema and demo seed functions · `packages/sdk`, `packages/mcp`, `packages/feed-kit`, `packages/feed-sql`, `packages/pack`, `packages/stack-helper`, `packages/extension-kit`, `packages/figures`, `packages/design-tokens` the MIT packages for programs (API client, MCP server, Feeds, the Pack format and its checks, the shape and static checks of an Extension, the one way numbers and periods are written, the Design Tokens, the Stack Helper that moves automations between n8n stacks; the license does not cover the brand files in `packages/design-tokens/brand`) · `apps/docs` the docs site (docs.ziffr.net), built from the folders under `docs/` and the package READMEs (`apps/docs/README.md`) · `docker/` the image and compose file for self-hosting. A connector kit of its own is still to come; see `docs/specs/0001-hardening.md`.
