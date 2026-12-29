# Contributing to Ziffr

Thank you for helping. This page says how we work; `CLAUDE.md` says the same for coding agents, and both point to the same standards.

## Where to start

- **Try it first:** the demo ("Try the demo" on the login page) shows every part of Ziffr with made-up data. To run your own code, see [Running it](#running-it).
- **Pick an issue:** issues labelled [`good first issue`](https://github.com/ziffr/ziffr/labels/good%20first%20issue) are small and self-contained, and say how to check they are done. Comment on one before you start, so two people don't do the same work.
- **Ask:** questions and half-formed ideas go to [Discussions](https://github.com/ziffr/ziffr/discussions); bugs and concrete proposals go to issues.

## Before you start

- **License:** Ziffr is source-available under the BSL 1.1, with MIT for the client libraries and other packages for programs, and a license of its own for the paid features in `ee/` (`docs/adr/0002-source-available-license.md`, `ee/LICENSE`). On your first pull request, CLA Assistant asks you to accept the [CLA](CLA.md) with one click.
- **Bigger changes:** open an issue first. A new concept or a change to an existing one starts with the words: see "Domain language" below.

## Domain language

`GLOSSARY.md` is the vocabulary of Ziffr: a Metric, an Observation, a Prompt, a Delivery, a Workflow. Code, UI text, docs, issues and pull requests use these words and never the ones listed under _Avoid_. A new concept, or a sharper meaning for an existing one, updates the glossary in the same pull request. The glossary holds definitions only, no implementation. CI warns about a new capitalised name in UI text that the glossary lacks (`scripts/glossary-names.mjs`). It also warns when a line added to a screen (`apps/web/src/**/*.tsx`) or the user guide uses an _Avoid_ word of a glossary term (`scripts/glossary-avoid.mjs`; ordinary words that would only cause noise are listed with a reason in `scripts/glossary-avoid-ignore.json`).

## How the code is organised

- **One core:** every change to data, and every read that depends on who is asking, goes through a function in the core that takes the acting person and checks permissions itself. The UI (server actions), the REST API and the MCP server are thin layers that call those functions; they never query the database on their own.
- **Pure where possible:** rules that need no database (comparisons, formulas, placeholders, templates, workflow rules) live in pure modules with unit tests.
- **Connections** implement the Connection interface (`packages/core/src/connectors/types.ts`) and never reach into the core's internals. A connector kit of its own is still to come.
- **Built, not committed:** the Help panel's search index (`apps/web/src/lib/help-index.generated.json`) is made from `docs/user-guide` by `apps/web/scripts/help-index.mjs` after `pnpm install`, before the web package's build, dev, test, typecheck and lint, and when its unit tests start. Git ignores it; never commit it: a check refuses an ignored file that is tracked (`.github/scripts/ignored-not-tracked.mjs`). If merging `main` reports it as deleted on one side, delete it (`git rm`). `pnpm --filter @ziffr/web help:index` rebuilds it by hand, for example before running `tsc` or `next` directly in a checkout that does not have it yet.
- **Paid features**, such as Release Lists, live in `ee/` under a license of their own and only add to what works without them.

## Code style

- **ESLint is the rule.** `pnpm lint` must pass; it holds the doc comments, the complexity ceilings and the import guards.
- **There is no formatter.** Match the code around your change: its quotes, its line length, its way of naming and splitting things.
- **Colours, fonts, corners and shadows come from the variables.** A new component takes them from the App Look or the Theme (`bg-card`, `text-foreground`, `bg-primary`, `border-border`, `chart-1` to `chart-5`, `good`, `bad`, `target-band`), never a hex value, `rgb()`, `oklch()`, `bg-white` or a palette class. `pnpm precheck` fails on one. A colour that must stay fixed goes on `scripts/fixed-colours-allow.mjs` with its reason. A new variable is added to the token file and the allowed list together, not invented in a component.
- **A chart takes its colours from the surface it is drawn on** (`apps/web/src/views/chart-colours.ts`). On Ziffr's own screens that is the App Look (`--chart-1` to `--chart-5`, `--good`, `--bad`, `--target-band`); inside a dashboard, deck, Snapshot, email or View Link the same variables are the Theme of that context, set by the `ThemeScope` the chart sits in. A chart never writes a colour of its own. The colour guard never applies to decks, slide rendering, the PowerPoint files or canvas layouts (`apps/web/src/decks`, `apps/web/src/canvas`): their colours come from the Theme or the deck design and stay as they are.
- **Do not reformat lines you did not change.** It hides the real change in review.

## Naming

| What | Convention | Example |
| --- | --- | --- |
| Domain words in code | Glossary terms | `Observation`, `Prompt`, `Delivery` |
| Files | kebab-case | `metric-workflow.tsx` |
| React components | PascalCase | `MetricWorkflow` |
| Core functions | verb + noun | `submitObservation`, `approveValue` |
| Database tables, columns | snake_case, tables plural | `view_links`, `expires_at` |
| Migrations | timestamp, verb, noun | `20261201120000_add_workspaces.sql` |
| API routes | plural nouns | `/v1/metrics/{id}/observations` |
| MCP tools | snake_case verb + noun | `submit_observation` |
| Environment variables | `ZIFFR_` prefix | `ZIFFR_SESSION_SECRET` |
| Branches | `feat/`, `fix/`, `docs/`, `chore/` | `feat/webhook-connector` |

## Documentation and comments

Read [docs/guides/documentation.md](docs/guides/documentation.md): what gets documented where, how comments are written, and what the checks enforce. Undocumented public surface does not pass review.

A new window that opens over a page follows [docs/guides/side-panel.md](docs/guides/side-panel.md): the side panel for what a person looks at or edits, a modal only for a confirmation.

## Specs and tickets

Work bigger than one pull request starts with a spec in `docs/specs/` and is split into tickets: GitHub issues that are sub-issues of the spec's tracking issue. A pull request for a ticket closes it (`Closes #123`), so progress shows itself. A ticket that waits for another gets GitHub's "blocked by" link beside the `blocked` label, so the label comes off by itself; a tracking issue whose sub-issues are all closed is labelled `check-and-close` and closed after a look for leftovers (`.github/workflows/issue-status.yml`). A small fix, such as a typo, a doc correction or an obvious bug, needs no ticket. Details: [docs/specs/README.md](docs/specs/README.md).

## Calculations

Every calculation on values is listed in the Calculation Catalogue (`docs/reference/calculations.md`) with its rule, its code, its reference and its tests, and is held to an independent reference in `packages/core/src/test/reference/` for every combination of its inputs, on hand-made and generated cases (spec 0022). A new calculation needs four things, or a test fails:
- its module in `packages/core/calculation-modules.json`, so coverage holds it to 100 % and Stryker mutates it;
- a row in the catalogue for every function it exports;
- a reference and tests against it;
- its paths in `.github/calculation-paths.txt`.

`pnpm test` runs the references on every change. `pnpm --filter @ziffr/core test:numbers` is the full-strength run. CI's `numbers` job runs it whenever a change touches a calculation path, and mutates the calculation modules the change touches, starting from the nightly run's results, in at most 20 minutes. Every night, every module is mutated, and the score must stay at least 95 %. How the tests work, what to do when one fails or a mutant survives, and how to add a case: `docs/guides/calculation-tests.md`.

## Screens on a phone

A new or changed screen follows [docs/guides/phone-screens.md](docs/guides/phone-screens.md), which holds the Route Tiers, the breakpoints, the shared building blocks and the check. In short:

- A new page gets its Route Tier and its layout (`ROUTE_LAYOUTS`) in `apps/web/src/lib/route-tiers.ts`, or a test fails.
- A page takes one of the shared layouts (`layout-reading`, `layout-wide`, `layout-public`, or a page template) and an overlay the shared sizes (Dialog `size`, Sheet `size`); it sets no max width or alignment of its own. `scripts/layout-scan.mjs` (in `pnpm precheck`) fails a new deviation; `scripts/layout-scan-baseline.json` lists the old ones, and you only ever delete lines from it.
- Look at the screen in a real browser at 390 and 320 wide, light and dark.
- No sideways page scroll, nothing to tap under 44 px, no field with text under 16 px, plain words.
- A phone shows only what the person may see, as everywhere.

CI checks sizes and widths on the Phone-first pages (`pnpm --filter @ziffr/web test:phone` against your running app). The rest takes your own look.

## Code health

`pnpm lint` also runs `pnpm guards`: client components import only pure core modules, and the app reaches the database only through the core (tests included). CI runs the same two scripts, so they fail on your machine first.

Three checks keep the code from growing what nobody needs. `pnpm health` runs the first two, `pnpm lint` the third, and CI's `check` job and `pnpm ci:local` run both. Each fails on a new finding, never on an old one:
- **Nothing unused.** [knip](https://knip.dev) finds files, exports, types and dependencies nothing uses, and dependencies used but not listed (`knip.jsonc`). Remove what it finds. An exported server action is a way into the app even when no screen calls it, so an unused one goes. Something kept on purpose, such as the UI kit's parts, goes in `knip.jsonc` with the reason.
- **No more duplication.** [jscpd](https://github.com/kucherenko/jscpd) measures copied code in TypeScript and TSX, tests and docs left out (`.jscpd.json`). Neither format may have a higher share of copied lines than its ceiling in `scripts/code-health.mjs`. Above it, the script lists the clones: merge the new copy into a function both places call. When two pieces only look alike, say so in the pull request and leave them.
- **No more complexity.** ESLint's `complexity` and `max-lines-per-function` hold every function to the ceilings in `eslint.code-health.mjs`, today's worst. `pnpm health:worst` lists the most complex and longest functions.

A ceiling only goes down. When the worst one gets better, lower the number in the same pull request.

Once a quarter, a reminder issue (`.github/workflows/simplification.yml`) asks for a simplification pass over the whole code base: merge duplicates, shrink the most complex functions, remove dead paths. Spec 0022's verification is its safety net, as for any change: the references, mutation testing, the same number everywhere. A change that alters any number fails.

## Before you push

Run `scripts/verify-pr.sh` before the push. It looks at what your branch changed and runs only the checks that apply: secret scan, type check of the packages you touched, lint of the files you touched, the code-health ceilings, `pnpm precheck`, generated files, the quick guard tests and, when a migration changed, the version and the erase rule. It prints one PASS, FAIL or SKIP line per check and exits non-zero on a FAIL. `--no-db` skips the database tests and prints what it would have run; `--since <ref>` replaces the merge base. If your pull request will carry the labels `no-release-note` and `no-docs-needed`, pass `--labels no-release-note,no-docs-needed` (or set `VERIFY_LABELS`): the two precheck steps those labels waive in CI then print as a NOTE instead of a FAIL when they are the only failures, and the note says which labels the pull request must carry. It runs no whole suite. It cannot see labels or open pull requests, so check by hand that your migration version is free there, that the pull request carries `no-release-note` and `no-docs-needed` when it needs them, and that a screen was looked at in a browser.

## Pull requests

- One concern per pull request; small is better.
- Fill in the template: what and why, screenshots for UI, tests, migrations, security impact, docs.
- Migrations are add-only: never edit a migration that is already merged. Two pull requests can pick the same version, so run `pnpm precheck` (or `.github/scripts/migrations-unique-version.sh`) after every rebase and give yours a free, later version if it clashes.
- A migration that removes something an earlier release uses (a table, a column, a function) first raises the Minimum Version: `select public.raise_minimum_app_version('X.Y.Z');`, with the release it ships in. An older self-hosted release then no longer starts on that database. `scripts/minimum-version.test.mjs` checks dropped and renamed tables and columns; functions and changed meanings are yours to check.
- A new table with a `workspace_id` gets the demo's guard in the same migration: `select attach_demo_guard('my_table');`. The demo is read-only (#271), and `demo-read-only.db.test.ts` names any table without it.
- A new core operation that changes data is reached by the REST API, or is listed in `docs/api-coverage.md` with the reason it is not; `api-coverage.test.ts` fails otherwise (#432).
- Typecheck, lint, tests and the docs checks must pass; the CLA must be signed.
- **A pull request runs every check its change can affect.** Open a pull request and the quick checks run. When it is ready to merge, add the label `full-checks`: the heavy checks (the unit tests, the slides, `core-db`, `numbers`) then run, and you merge when they are green. A change to code without the label fails `core-db` and `numbers` with "Add the label full-checks to run the full checks before merging"; a change of documents only needs no label. CI's required checks are `check` (types, lint, unit tests, the slide check, code health, secrets, prose, and the docs, guide and release-note checks), `core-db` (the core's database tests in eight shards, the app in three parts for its API, its clients and its pages on a phone, and the upgrade test, each with its own Supabase) and `numbers` (the calculations at full strength). Their jobs run side by side; the core's tests are shared out by the time each file takes (`packages/core/src/test/test-times.json`, where a wrong time only makes shards uneven). A pull request runs the slide check only when a changed file is on the list of what the check imports or reads (`NEEDS_SLIDES`), `core-db` only when one is on the list of what the database tests import, run or read (`NEEDS_DATABASE`), and `numbers` and the core's slow simulations (`packages/core/src/test/heavy-tests.ts`, about 8 minutes of the unit shards) only when a calculation path changed; a path nobody listed skips them, and the label does not force them. New slide pictures are saved only when drawing code changed. `.github/scripts/ci-scope.mjs` decides, with a test that fails when something the slide check or the database tests import is not on its list, and runs everything when it cannot tell what changed. While the simulations are skipped the 100 % coverage of the calculation modules is not checked on the pull request; `main` checks it. A skipped part reports success. Every push to `main` runs everything, and the release asks for that run. ziffr/ziffr is a personal repository, which GitHub gives no merge queue, so the pull request is the only gate. **One rule for the label:** open the pull request without `full-checks`; add it when you would merge now (the pre-push list is clean and any review is done). A fix after the heavy run means a new heavy run, so batch fixes. `scripts/ready-to-merge.sh [--auto] <pr-number>` does it in the right order: it updates the branch only if it is behind, waits until the new head is visible, adds the label once (so the label never cancels a run it just started), and refuses a pull request that is a draft, closed or already labelled; `--auto` also enables squash auto-merge. Merge with `gh pr merge --auto` (agents too): it lands when all three pass. Run `pnpm ci:local` before pushing. **Short path for small documentation changes:** `scripts/short-path.mjs`, read from the base branch, decides from the diff alone (never from a label) whether a pull request is at most 60 changed lines in 8 files and only Markdown on its allow-list (docs, `GLOSSARY.md`, readmes, `.changeset`; no code, not even screen text, no `supabase/`, `.github/`, `scripts/`, `docker/`, `ee/`, generated reference, lockfile or binary, no script-like markup). Such a pull request needs no `full-checks` label and skips `core-db`, `numbers` and the slides, which report success; the quick `check` job runs in full, including the guide chapter, release note, glossary and prose checks, and so do the unit tests, which read the guide and the glossary. `scripts/verify-pr.sh` takes the same decision, prints which path it took and why, and runs only `pnpm precheck` for a short change (`--full` refuses the short path). Only a pull request can use it; pushes to `main` and the merge queue always run everything.
- **An optional pre-push hook** runs the fast checks before your push, so a pull request is red on your machine before it is red in CI: the type check of each package you changed, ESLint on the files you changed, the two client and database guards, and the user guide and release-note checks (`lefthook.yml`, `scripts/pre-push.mjs`). Opt in once with `pnpm hooks:install` after `pnpm install`; `pnpm hooks:uninstall` removes it, `git push --no-verify` skips it once. Nothing installs it automatically, and `pnpm ci:local` stays the full version.
- Commit messages: an imperative subject of at most 72 characters, then a body that says why. Agent-written commits keep their `Co-Authored-By` line.
- Anything people who use or run Ziffr will notice gets a release note: `pnpm changeset`, or a file in `.changeset/` as its README shows. Say in one or two plain sentences what changes for them; start notes for self-hosters with "Self-hosters:" and for developers with "Developers:". CI asks for it.

## Reviewing pull requests (maintainers)

- **Read agent and CI files before you run anything.** A pull request can change `.claude/` (hooks are shell scripts Claude Code runs on your machine), `CLAUDE.md`, `AGENTS.md`, `.github/` or `scripts/`. Before you start a coding agent or run scripts on someone else's branch, read the diff of those paths yourself. CODEOWNERS asks for your review of them for the same reason (next section).
- **Approve workflow runs from forks only after a look at the diff.** Checks of a first-time contributor's pull request wait for "Approve and run".
- **An advisory AI review** (`.github/workflows/ai-review.yml`) comments once on each pull request and updates the comment on every push: do names follow `GLOSSARY.md`, do the user guide chapters the change touches still describe it, are the rules of `AGENTS.md` kept. It reads only the diff (cut at about 60 KB) and the repository's docs, never a secret, and it never blocks a merge: it is no required check, and without the key (environment `ai-review`, secret `ANTHROPIC_API_KEY`, optional variable `AI_REVIEW_MODEL`) it does nothing. Treat it as a second pair of eyes that can be wrong; the maintainer's review decides.

### Files that need the maintainer's review

`.github/CODEOWNERS` lists them, so GitHub asks the maintainer to review a change to any of them. The `main` ruleset does not enforce that review: the maintainer, who alone merges others' pull requests, reads these files before merging. They are the files that make the standards enforced rather than hoped for, so a change there could weaken a check without anyone noticing:

- `.github/workflows/`, `.github/scripts/` and `scripts/`: the checks and the release run with the repository's rights.
- The ceilings and rules of the checks: `knip.jsonc`, `.jscpd.json`, `eslint.code-health.mjs`, `packages/core/stryker.config.mjs` (mutation thresholds), `.vale.ini` and `.vale/`, `.github/calculation-paths.txt`.
- `AGENTS.md`, `CLAUDE.md` and `.claude/`: instructions and hooks run on a maintainer's machine when they work on a branch.
- `CONTRIBUTING.md`, `LICENSE`, `NOTICE`, `CLA.md` and `.github/CODEOWNERS` itself: the rules and the legal texts.

`packages/core/` and `supabase/` are not on the list: they change daily, and CI's checks and database tests cover them. Tightening a ceiling or adding a check needs the review like any other change; the review is there to see that nothing gets weaker.

## Versions and releases

Ziffr has one version for the product (app, core and database together), `0.x` until the first public release (ADR 0004). A release is a tag on `main` (ADR 0014). The owner presses one button: **Actions → Release → Run workflow** on `main`, or `pnpm release`, which starts the same run (`.github/workflows/release.yml`). In about ten minutes the run:

1. Refuses unless `main`'s CI passed on its newest commit. `main` takes nothing without its required checks, so nothing else runs again; the full mutation run stays nightly.
2. Takes the release notes added to `.changeset/` since the previous tag `vX.Y.Z` and the version their bump levels make, and refuses when there are none. `node scripts/next-release.mjs` shows the same beforehand, on any computer.
3. Tags that commit `vX.Y.Z`. Nothing is committed: the version comes from the tag.
4. Builds the image with that version, starts it once with `docker/compose.yml` and checks it from outside, then pushes `X.Y.Z`, `X.Y` and `latest`.
5. Makes the GitHub release, marked Latest, from the notes (self-hoster notes first, and the day the version becomes AGPL-3.0), with the version's `compose.yml` and `install.sh` attached.
6. Refreshes the Preview, then publishes the npm packages at that version.

Before pressing the button, run `node scripts/docs-audit.mjs`: it lists the user guide chapters that describe screens changed since the last release and were not changed themselves (CI catches this per pull request, so the list is usually empty). Read the notes from `node scripts/next-release.mjs` against the chapters they touch, and fix a chapter or open a ticket for what is left. A check for people, not an agent.

Also before pressing the button, on a production build (`pnpm --filter @ziffr/web build`, then `start`), run `node scripts/phone-timing.mjs --state <signed-in state file>`: it times the five jobs of the phone walk (Home, giving a value, approving, a thread, a Metric's page) at 390x844 with 4x CPU and Fast 4G, and exits 1 when a job's first paint is over 300 ms or its finished page over 1 s (the 100 ms target is for a real phone; see the header of the script). It is not part of CI, because a shared runner is too noisy for that budget; the how-to is at the top of the script.

If a job fails after the tag, use **Re-run failed jobs**; a `v*` or `*-v*` tag cannot be moved or deleted. A fix to the code is a pull request and a new press. Release notes stay in `.changeset/` after a release, since only files added after the previous tag count; a normal pull request may delete old ones. `CHANGELOG.md` keeps the versions up to 0.11.0; newer ones are on the [Releases page](https://github.com/ziffr/ziffr/releases). No release changes a file on `main`: the release writes its version into what it builds and attaches. The product's `package.json` files stay at 0.11.0, the last version committed, and the core uses that only where no image says otherwise (`packages/core/src/ziffr-version.ts`: Packs are checked against `ZIFFR_VERSION` in a release's image); the MIT packages say `0.0.0-dev`, and the Docker files on `main` name a placeholder.

Between releases, the pre-release **Preview** on the releases page shows what `main` holds beyond the last release: the notes added since and every commit since, replaced after every push to `main` and after every release (`.github/workflows/preview.yml`). After every push to `main` the image `ghcr.io/ziffr/ziffr:main` is built too (`.github/workflows/next-image.yml`), and the **next** Ziffr at https://next.ziffr.net follows it, so a merged change can be tried on a real server without a release.

### The MIT packages

`@ziffr/sdk`, `@ziffr/figures`, `@ziffr/mcp`, `@ziffr/feed-kit`, `@ziffr/feed-sql` and `@ziffr/design-tokens` carry the product's version from 0.12.0 on and are published to npm with every release (ADR 0014). The Release workflow writes the version into each package without committing it, packs them in a job with no way to publish, and publishes them with npm provenance in the environment `release`, each before the packages that depend on it. Nothing else publishes them. main's CI tested each on that commit already, those that call Ziffr against the running app. In `@ziffr/design-tokens` the tokens are MIT, but the license does not cover the brand files in its `brand/` folder, nor the Ziffr name ([the note](packages/design-tokens/brand/TRADEMARK.md)).

Publishing needs no token: each package has trusted publishing set up on npmjs.com (repository `ziffr/ziffr`, workflow `release.yml`, environment `release`; the environment deploys only from `main`). A new package is published once by hand or with a short-lived token, then gets the same setup.

## Running it

To change Ziffr you need:

- A clone of this repository (or of your fork).
- Node 22 or newer.
- pnpm 10, which `corepack enable` provides (on Node 25 and newer, run `npm install -g corepack` first).
- Docker, running.
- The Supabase CLI, version 2.116.0, as CI uses. It is a dev dependency, so `pnpm install` brings it (`pnpm exec supabase` runs it).

```sh skip="starts the whole development setup"
pnpm install
pnpm prototype          # local Supabase (ports 554xx) and your code on http://localhost:3000
pnpm prototype:reset    # wipe the local database and re-seed the demo
pnpm prototype:stop     # stop local Supabase
pnpm typecheck && pnpm lint && pnpm test
pnpm --filter @ziffr/core test:db   # needs the local Supabase
pnpm precheck           # the quick pull-request checks, before every push
```

To have Ziffr's own mail land in the local test inbox at http://127.0.0.1:55424, copy `.env.example` to `.env.local` and set `ZIFFR_SMTP_URL=smtp://127.0.0.1:55425` and `ZIFFR_MAIL_FROM`.

[AGENTS.md](AGENTS.md) has the rules for coding agents, `docs/specs/` says what was built and why, `docs/adr/` holds the decisions, and [the threat model](docs/security/threat-model.md) says who may see what.

The [developer stack](docker/README.md#a-developer-stack) is something else: it runs the released version of Ziffr, not your code.

Never commit `.env.local` or any secret; ask in the issue if you need a key.
