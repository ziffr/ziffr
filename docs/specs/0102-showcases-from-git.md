# 0102 Showcases from git: a Showcase File in the consultant's own repository, applied by a merge, with Versions from day one

**Status:** draft, for the owner's decisions. **Tracking issue:** #2385 (0098: Showcases [tracking]) until a tracking issue of its own is opened with the tickets. No security review yet; the tickets marked Opus below are the review list.

Written after the owner's request of 2026-12-10. Spec 0101 (Showcase service) lets a consultant with a Showcase Key build a Showcase from a folder, with no checkout of this repository. That still leaves the folder on one laptop. A consultant who works for several prospects, or with colleagues, keeps the folder in **their own git repository**: history, review, a second copy. This spec decides how that repository becomes the **source of truth**: a pull request is checked and may get a preview, a merge to the main branch updates the live Showcase on the Showcase service, and every change is a stored **Showcase Version** that can be listed, compared and rolled back.

Builds on spec 0101 (the service: API `/api/showcase/v1`, bundles, Showcase Keys, Partners, jobs, quotas, expiry, nightly reset), spec 0098 (the Showcase File, the Runner, `check`, `explain`, the conformance harness), ADR 0009 (no managed service run for clients by others) and the way this repository already publishes packages (`.github/workflows/release.yml`: jobs of their own, OIDC trusted publishing, actions pinned by commit).

## Owner decision (fixed, not reopened here)

**Do it, with versioning from day one.** A Showcase File in a consultant's own git repository is the source of truth. A merge to the main branch pushes it to the server through the same API (spec 0101), with a credential held by the CI system.

## Words (ticket 1 writes them into `GLOSSARY.md`)

- **Showcase Version:** one stored, applied state of a Showcase: the bundle (while it is kept), where it came from (repository, commit, branch, who), its digest, when and how it was applied, and what `verify` and `explain` said. Not a Version of a dashboard or widget (those are saved states of things people build in a Workspace; the glossary keeps both, and the Showcase Version says "Showcase" every time). _Avoid:_ release (that is Ziffr's own tag on `main`, ADR 0014), revision, snapshot (that is a dashboard's fixed week), deployment, backup.
- **Showcase Trust:** the Partner's statement that one repository, from named branches and one named workflow, may update one Showcase, and by which proof (a short-lived token from the CI system, or a Showcase Key). Not a Share, not a Connector.
- **Preview Showcase:** a temporary Showcase made for one pull request, with a short expiry and its own Access Word, torn down when the pull request closes. Not a Practice Workspace, not a Trial Workspace.
- **Linked Showcase:** a Showcase that has a Showcase Trust. Its file comes from the repository.
- _Avoid:_ pipeline key (say Showcase Key), deploy (say apply), staging.

Words that stay as spec 0101 has them: Showcase Partner, Showcase Admin, Showcase Builder, Showcase Key, Showcase-only Installation, Access Word.

## What exists today (read 2026-12-10)

- `packages/showcase` (MIT) has `check`, `vocabulary`, `explain`, `run`; each mistake already carries a `path`, a `line`, a plain sentence, the allowed values and a fix. `check` already refuses key shapes and credential-named fields (`secrets()` in `check.ts`).
- The format has **no `meta` block**: nothing in `showcase.json` says which version of the file it is. Ticket 2 adds one.
- The Runner already reports per Workspace `built`, `rebuilt` or `unchanged` (spec 0101 decision 20). It has no "plan only" mode.
- Spec 0101 stores **one** bundle per Showcase (its digest in `showcases`) and has no history. Versions are new.
- This repository's CI pins every action by commit and keeps the publish step in a job of its own with the OIDC token (`release.yml`). That is the pattern the Action follows.
- The Showcase Installation sends nothing and calls nothing (spec 0101 decisions 30 and 33). Checking a GitHub token needs one narrow exception (decision 14, owner to confirm 1).

## Decisions (recommended; each can be answered "no")

### 1. The repository layout and its config file

1. **A repository holds one or several Showcase folders.** Each folder is exactly a Showcase File of spec 0098: `showcase.json`, `brief.md`, `logo/`, optional `theme/`, `packs/`, `exports/`. A consultant with one prospect has one folder at the root; a firm with many prospects has `<customer>/<showcase>/` (the layout the owner already uses for the private repository of spec 0098).
2. **A small config file at the root: `ziffr-showcase.yml`** (not a block inside `showcase.json`: the mapping from folder to Showcase id and server is about the repository, not the made-up company, and the file must stay valid for the offline tools). Closed format, checked by `showcase repo check` with the same plain-sentence mistakes:

   ```yaml
   version: 1
   server: https://showcase.ziffr.net     # or the firm's own Installation
   showcases:
     - folder: orion/fund                 # relative, no "..", must hold a showcase.json
       id: orion-fund                     # the name inside the Partner (at most 20 characters)
       branch: main                       # the branch that updates the live Showcase
       preview: true                      # pull requests get a Preview Showcase
       expires: 60d                       # live expiry, extended by every apply
   ```
   It holds **no secret and no key**, which `repo check` enforces the way `check` does. A repository with no config file is an error for the Action, not a guess: the id must never come from a folder name that someone can rename. `showcase new --repo` writes the config and a working workflow.
3. **The file says which version it is: `meta`.** An optional block in the Showcase File, `"meta": { "version": "1.4.0", "label": "Orion fund, second round" }`: `version` is a free label of at most 32 characters (any scheme; the consultant's), `label` at most 80. It is shown in the CLI and on the screen next to the commit. It changes the digest like any other byte, so a changed label is a new Version; nothing is built differently because of it. The format stays `ziffr.showcase/1` (an added optional field); the server's `GET /status` says whether it knows `meta`, and the client removes `meta` before upload from a server that does not (spec 0101 decision 17).
4. **Preview ids fit the same rule as live ids.** The server-side name is `<partner slug>-<id>` (at most 40 characters, spec 0101 decision 3); a preview adds `-pr<number>` (at most 7). So `id` may have at most 20 characters, which `repo check` enforces.
5. **One Showcase per Trust, one job per Showcase.** Several folders in a repository are several Showcases, each with its own Trust, its own workflow job (a matrix) and its own history. A change to a folder never touches another.

### 2. The GitHub Action and a plain workflow for other CI systems

6. **An open-source action, `ziffr/showcase-action`** (a repository of its own, MIT, like `packages/showcase`), a **composite action** that runs the published command `@ziffr/showcase` at an **exact version it pins itself** (the Action's version and the command's version go together; npm provenance from the release job is the proof). Everything the Action does is a command of the CLI (decision 7), so any other CI system can do the same with the same commands, and the Action holds no logic that a plain script cannot repeat.
7. **Modes** (the input `mode`; the default `auto` picks one from the event):

   | Event | Mode | What it does | Needs |
   | --- | --- | --- | --- |
   | pull request (any, forks too) | `check` | `repo check`, `check`, `explain`, and `diff` against the live Version when a server is reachable; posts **one sticky comment** (found by a hidden marker, updated, never a new one per push); every mistake becomes an **annotation with its file and line** | no key, no server, no secret: it runs offline, so a fork gets it too |
   | pull request, same repository | `preview` | the above, then builds the Preview Showcase and adds its link and word to the comment (decision 9 to 12) | OIDC, or a key |
   | pull request closed | `teardown` | removes the Preview Showcase | OIDC, or a key |
   | push to the configured branch | `apply` | `check`, ancestry check, `dry-run` into the job summary, `push`, `apply --expect-live`, wait, `verify`, summary with the Version number | OIDC, or a key |
   | `schedule` or `workflow_dispatch` | `gate` | optional: the browser conformance of spec 0098 against a Preview Showcase (ticket 14) | OIDC, or a key |
   | any | `claims` | prints the values to paste into a Trust (decision 14) | OIDC |
8. **What the Action never does:** use `pull_request_target`; check out or run code from a fork with a credential in the job; run a script from the repository's folder (the file is data, nothing in it runs); echo a key, a token or a stored bundle; pass file text to the shell. Text from the file that reaches a PR comment or an annotation (names, the brief, `explain` lines) is **escaped as data**: no HTML, every `@` neutralised so nobody is notified, newlines and `::` removed from annotations (workflow-command injection), each comment capped at 8,000 characters. The same rule holds for the plain workflow: the CLI has `--format github` (annotations and the comment body, already escaped) so other CI systems do not write their own.
9. **Plain workflow for other CI systems** (GitLab, Bitbucket, Jenkins, a script): install `@ziffr/showcase` at a pinned version, run `ziffr-showcase repo check`, `check --json` (exit 1 with the sentences), and on the main branch `ziffr-showcase apply-from-git` (decision 7's `apply` sequence as one command: push with provenance read from the standard variables of GitHub, GitLab or `--source-*` flags, apply, wait, verify). The key comes from the CI system's secret store (decision 18). `docs/guides/showcases-from-git.md` has a GitLab example. GitLab's own identity tokens can be a second kind of Trust later (Not now).
10. **The ancestry rule, so an old run cannot go backwards.** Before `apply`, the client reads the live Version's commit from `status` and runs `git merge-base --is-ancestor <live commit> HEAD`. A re-run of an older workflow, or a second job that finished late, is refused: "The live Showcase is already at a newer commit (abc1234). To go back, use `showcase rollback`." (The workflow checks out with enough history, or fetches the one commit.) A first apply, a live Version from another repository, or a live Version that is a rollback or held (decision 22) is reported, not silently overwritten.

### 3. Preview Showcases per pull request

11. **What a preview is.** The same file, applied to a separate Showcase named `<id>-pr<number>`, with kind `preview`, an expiry of **7 days** (at most 14), extended by each push to the pull request, **no nightly reset** (a push rebuilds it; the nightly slots belong to live Showcases), and **three Versions at most**, no pin.
12. **Its link and its word.** A preview gets its own **Access Word**, labelled "preview PR 42", expiring with the preview, and the comment shows the **visit link and the word** (spec 0101 decision 34: a prospect types the word). The word appears in the comment **only when the repository is private or internal** (the OIDC token carries `repository_visibility`; the key path takes the Action's own `github.event.repository.private`): in a public repository anyone could read the word, so there the comment says previews need a private repository and builds none. The word is shown once per preview; a push updates the Showcase, not the word.
13. **Torn down on close, with a safety net.** `pull_request: closed` removes the preview (idempotent; a missing preview is not an error). If the event is missed (a deleted repository, a workflow switched off) the spec 0101 expiry clock removes it at its expiry, and Access Word, sessions, Workspaces, bundle, Versions and visit rows go with it (the same all-tables test).
14. **Quota-aware.** A Trust has `maxPreviews` (default 3 open at once, at most 10); a preview counts as a Showcase and its Workspaces and values count against the Partner's quotas of spec 0101 decision 23. When over: no build, and the comment says which limit and how to free it ("Your Partner may have 10 Showcases; you have 10. Close an older pull request or ask Ziffr."). A preview build uses the Partner's builds per hour like any other. A preview of a file over the quota is refused before anything is built (the Action's `dry-run`).

### 4. Versions

15. **Every applied bundle is a Showcase Version.** A new table `showcase_versions`, one row per apply that changed something (an `unchanged` apply by digest stores no row, spec 0101 decision 20), with:

    | Field | Content |
    | --- | --- |
    | `seq` | 1, 2, 3 ... per Showcase |
    | `digest`, `runner_version`, `format`, `meta_version`, `meta_label` | what was applied |
    | `source` | `git` (repository, commit sha, branch or tag, run link, actor), `cli` (a person's own push, with their key name), `rollback` (`restored_from`), `reset` (not stored; a reset is not a change) |
    | `provenance` | `verified` (taken from the OIDC token's claims, decision 19) or `stated` (sent by the client with a key: it can lie, and the screen says "as stated by the pipeline") |
    | `applied_at`, `applied_by` | the time, and the key (name, prefix) or Trust that applied it |
    | `result` | the job's report (what was built, rebuilt, unchanged), `verify` pass or the plain-words failures |
    | `plan` | the **explain summary as JSON** (Workspaces, people, Metrics, Dashboards, Offers, Themes, shapes; at most 64 KB), so a diff works after the bundle itself is gone |
    | `state` | `live`, `superseded`, `failed`, `held` (decision 22) |

    The commit **message is not stored** (it may hold names or a ticket's text); the git author **name** is not taken from the commit either: with OIDC the actor is the verified login (`actor`), with a key it is whatever the pipeline states, at most 80 characters. No email address of a person is ever stored.
16. **Bounded history.** The **last 50 Versions** keep their row, their `plan` and their result; the 51st oldest row is deleted. Bundles are kept for the **last 10 Versions plus up to 3 pinned ones**, compressed, content-addressed by digest (a bundle applied twice is stored once), and within a **Partner storage quota of 200 MB** for all its stored bundles (a setting, in line with spec 0101 decision 25). When a limit is reached the oldest unpinned bundle goes first and its Version says "bundle no longer kept": it still lists and diffs, it cannot be rolled back. The live Version's bundle is never dropped.
17. **Shown where people look.** `showcase status` and `list` print "Applied from orion-studio/showcases commit 9f3c2ab (main) by anna-k, 12 Mar 14:02, Version 14 'Orion fund, second round', check passed, verified". The Showcase's screen (spec 0101 decision 43) shows the same line and the list. When the live Version is not the newest commit of the branch (a rollback or a hold), both say so in the same sentence ("Live is Version 12; the repository is at Version 14").
18. **The commands** (the CLI of spec 0101 decision 49 gains these; each is a route under `/api/showcase/v1/showcases/{name}/`):
    - `showcase versions` lists them (`GET /versions`), newest first, with the line of decision 17.
    - `showcase diff <a> <b>` (`a` and `b` are Version numbers, `live`, `previous`, or a local folder) says **in plain words what the two files build differently**: "Workspace 'Orion Logistics' added; Metric 'On-time delivery' changed from a steady-growth shape to a volatile one; 2 people removed from Workspace 'Fund'; the accent colour of the Theme changed from #B5122B to #1E5BA8; no change to Offers." It compares the `plan` of the two Versions, so it needs no bundle and no server work for a local folder; the code is one pure function in `packages/showcase` that `explain` already half has.
    - `showcase rollback <version>` **re-applies a stored bundle**: a new `apply` that creates a new Version (`source: rollback`, `restored_from: 12`), subject to the same quotas, checks and the same `check` against the server's current format; if the bundle is no longer kept, or the server's format no longer accepts it, it says so and does nothing. Rollback never edits history: Version 12 stays what it was.
    - `showcase pin <version>` / `unpin`: **a pin has two effects**: the bundle is kept past the 10, and the Showcase is **held** (decision 22).
    - `showcase apply --dry-run` (decision 21) and `--expect-live <version>`.
19. **What is not versioned.** Only the file (the bundle) is. The made-up values are **not** stored: they come from the file's seeds and shapes, so the same file gives the same numbers on any day (spec 0098 decision 2), and "the newest period is always today" is re-derived at each build and nightly reset. What visitors changed is gone at the next reset and is not versioned either. A Version is therefore enough to rebuild the Showcase completely; there is no database copy to restore.

### 5. Applying safely

20. **Deploy protection, in two layers** (the word "protection" says what it is, not which tool):
    - **Server-side, with OIDC:** the Trust names the allowed refs (`refs/heads/main`, exact, no wildcards for the live Showcase), the allowed events (`push`, `workflow_dispatch`), the exact workflow (`job_workflow_ref`) and, recommended, an `environment` (`showcase-live`), so GitHub's own rule "required reviewers" and "only from the main branch" sit in front of the credential. A token from another branch, another workflow, a pull request or a fork is refused by the server with one answer.
    - **With a key** the server cannot see git. It checks that the key is limited to this Showcase and that the stated repository and branch equal the Trust's; a stolen key can state anything, so the real protection is the CI system holding the key as an **environment secret restricted to the main branch** (documented step by step), and the Action refusing to run `apply` from another ref.
21. **A mismatch refuses, a dry run shows first.** `apply` takes `expectLive: <seq>`: the Version the pipeline saw as live. If the live Version is another one (a rollback, a held state, a manual push by someone else), the server answers 409 with a sentence and applies nothing. **`apply --dry-run`** (`POST .../apply?dryRun=1`): the server runs `check`, the digest, the quotas and a **plan-only pass of the Runner** (ticket 5) and answers what an apply would do: per Workspace `built`, `rebuilt` or `unchanged`, the numbers added, the difference from the live Version in plain words (decision 18). It stores no Version, builds nothing and counts as a read for the rate limit. The Action puts it in the job summary on every merge and on every preview.
22. **Hold.** `pin` (or the Showcase Admin's `showcase hold`) puts the Showcase in a **held** state: pushes from git are still checked and **stored as Versions with `state: held`** (only the newest held one is kept) but not applied, and the comment and summary say "Showcase is held at Version 12; unhold to apply Version 15". `unpin` or `unhold` applies the newest held Version through an ordinary apply. This is what a consultant wants five minutes before a pitch ("do not change what I rehearsed") and after a rollback (the bad merge must not come back by itself).
23. **A Linked Showcase refuses a manual push from another source.** While a Trust exists, `push` and `apply` of a bundle that did not come from the linked repository (provenance `cli` without the Trust's repository) are refused with "This Showcase is linked to <repository>. Merge your change there, or ask your Showcase Admin to unlink it." Rollback, pin and unhold stay allowed (they only re-apply what the repository once produced). `showcase unlink` (Showcase Admin; audited) ends the Trust and returns the Showcase to the manual way. *(Owner to confirm 3.)*
24. **Races between two merges.** Layers, cheapest first: the workflow's `concurrency` group per Showcase and branch with `cancel-in-progress: false` (jobs queue, none is lost); the ancestry rule (decision 10); `expectLive`; the server's **one job per Showcase** (spec 0101 decision 19), which answers 409 to a second apply with the running job's id, so the loser waits or fails cleanly rather than interleaving; and **digest idempotence**: the same bytes twice is `unchanged`. **Last writer wins in git order, not in arrival order:** a bundle for an older commit never overwrites a newer one (ancestry), and two applies of unrelated commits are a mistake that the second one's `expectLive` catches.
25. **A failed apply leaves live as it was where it can.** `check` and quotas fail before anything is built, so most failures change nothing. If a build fails half way, the Showcase is `incomplete` (spec 0101 decision 22) and the Version is stored as `failed`; the Action's summary names the first plain-words failure, and `showcase rollback live-1` or the next merge repairs it. Nothing is rebuilt silently in a loop.

### 6. Authentication in CI

26. **Recommended: short-lived credentials by OIDC.** The GitHub Action asks GitHub for an ID token (job permission `id-token: write`) with the audience set to the server's address, and sends it to `POST /api/showcase/v1/auth/exchange`. The server **verifies** it against a Showcase Trust and, only then, **mints a Showcase Key that is limited, short and ephemeral**:
    - **Verified:** signature (RS256 only, the algorithm is not taken from the token; the key is chosen by `kid` from GitHub's published key set); `iss` equals `https://token.actions.githubusercontent.com`; `aud` equals this server's address exactly; `exp`, `nbf` and `iat` with 60 seconds of skew; and the claims against the Trust: `repository` and the numeric `repository_id` and `repository_owner_id` (so a renamed or transferred repository, or a new one with the old name, does not match), `ref`, `event_name`, `job_workflow_ref` (the one workflow file at its ref), `environment` when the Trust requires it, and `repository_visibility` for previews (decision 12).
    - **Replay:** the token's `jti` is stored until its `exp` plus skew; the second use of one token is refused.
    - **Minted:** a key of kind `ephemeral`, **15 minutes**, one Showcase (for a preview Trust: only Showcases named `<id>-pr*`), scope `showcase:build` (and `showcase:words` for previews only, to make the preview's word); **never** `read` of other Showcases, never key management, never the Trust itself. It is audited with the claims (repository, ref, sha, actor, run id) and appears in the Partner's key list as "ephemeral" with its Trust. One exchange per run.
    - **A refusal is one answer** ("The token is not accepted"), the same for every reason, with the reason in the Partner's log (claim names only, never the token).
27. **The Trust is set by the Showcase Admin, not by a Builder** (the Builder who writes the workflow must not widen what the workflow may do): `showcase trust add <showcase> --repo owner/name --repo-id 123 --owner-id 456 --ref refs/heads/main --workflow .github/workflows/showcase.yml@refs/heads/main --environment showcase-live --preview`, `trust list`, `trust remove`, with the Action's `claims` mode printing the numeric ids to paste. A Trust change is audited. The Trust needs the Partner to be active and the Showcase to exist.
28. **Fallback: a long-lived Showcase Key in a CI secret.** For CI systems without OIDC and for self-hosted Installations that do not want the one outbound call. The recommended key is `showcase:build` only, **limited to one Showcase**, **90 days** (spec 0101 decision 9), named for the repository ("ci orion-fund"), stored as an **environment secret restricted to the main branch**, and **rotated** by making a new key, updating the secret and revoking the old one before expiry (`showcase doctor` warns 14 days before; a runbook is in the guide). Never the database key, never a Builder's personal key, never in the repository (`check` refuses key shapes; the Action also fails if the secret value appears in the checked-out folder).
29. **Pull requests from forks never get a credential.** GitHub gives a fork's pull request no secrets and no OIDC token; the Action additionally refuses to run any mode but `check` when `github.event.pull_request.head.repo.full_name` differs from the repository, and uses `pull_request`, never `pull_request_target`. The `check` mode needs nothing, so a fork still sees mistakes (as annotations and the job summary; a fork's token cannot post the comment).
30. **What a stolen CI key can do, and its limit (the blast radius).**
    - **A stolen long-lived key** (scope `build`, one Showcase): can overwrite, rebuild, reset and tear down **that one Showcase**, and read its stored bundle and Versions. It cannot make Access Words (no `words` scope), make or read keys or Builders, touch any other Showcase or Partner, read another Partner's anything, or exceed the Partner's quotas, builds per hour and rate limits. What it publishes still has to pass `check` (made-up people only, no secrets, bounded). Worst realistic harm: a vandalised or broken live Showcase before a meeting, a burned build allowance, a leaked copy of the file. Recovery: revoke the key (the Partner's Showcase Admin or an Installation Admin), `rollback` to the last good Version, new key. Detection: every apply is a Version with the key's name and, for `stated` provenance, the commit it claims.
    - **A stolen OIDC token** is good for minutes, once, and only for the allowed refs and workflow. The practical risk is **whoever can push to the main branch or edit the workflow**: they control the demo. That is the consultant's branch protection; the Trust's `job_workflow_ref` and `environment` claims make a workflow edit on another branch useless, and a required reviewer on the environment gates the merge.
31. **No key can make a key.** The exchange mints only ephemeral build keys; the Showcase Key rules of spec 0101 decisions 7 to 12 apply to them unchanged (hashed, prefix `zsk_`, rate limits, constant-time compare, per-Showcase limit).

### 7. Security, retention, and who owns what

32. **Secrets in files.** `check` already refuses key shapes and credential-named fields; `repo check` does the same for `ziffr-showcase.yml`. The CI summary and comment never print a stored value; a mistake names the path and not the offending text (spec 0101 decision 42).
33. **Supply chain of the Action.** Its repository is public, MIT, with branch protection and required review; releases are **signed tags** and a GitHub release, and the Action's `action.yml` pins every action it uses by commit and the CLI by exact version with npm provenance (the same discipline as `release.yml`). Consultants **pin the Action by commit sha** in their workflow (the template and the guide do; a moving tag such as `v1` is shown as less safe). The Action has **no network call to anywhere but the configured server** and downloads nothing at run time except the pinned package from the npm registry (`npm ci`-style with the integrity hash in the Action's own lockfile). A compromised Action could use the job's OIDC token, so the guide says what the Trust's `job_workflow_ref` and `environment` do to limit that and recommends the plain-CLI workflow to firms that want no third-party action at all.
34. **Log hygiene.** Keys and tokens are registered with the CI system's masking (`::add-mask::`) the moment they exist, never passed in a command line (stdin or environment), never in a URL; the CLI redacts anything that looks like `zsk_…` or a JWT in its own output and in `--debug`; the server logs claim names and Showcase ids, not tokens, bundles or file text.
35. **The repository is the consultant's property.** Their intellectual property stays theirs. The server holds a **copy of the bundle** only as far as it needs to rebuild nightly and to roll back (spec 0101 decision 25). **Who may read stored bundles:** the Partner's own Builders and keys with `read` scope for that Showcase (the route `GET .../versions/{seq}/bundle`), and nobody at the Installation, **including Installation Admins**, whose view stays "existence, state and usage, no content" (spec 0101 decision 1, review item 12). **Retention and deletion:** bundles rotate as in decision 16; **all** Versions, bundles, plans, Trusts, ephemeral keys and `jti` records are deleted with the Showcase on teardown or expiry, and with the Partner; a Trust that is removed leaves the Showcase as it is but unlinked. A test lists every table with a `showcase_id` or `partner_id` and checks that each is emptied (extending the test of spec 0101 ticket 7). The `plan` holds the same names the file holds, so it is deleted at the same moments and is as confidential as the file.
36. **Self-hosted Partners.** The same code, the CLI's `--server` flag (or `server:` in the config), no access from our side (spec 0101 decision 44). A self-hosted Installation uses the key path by default; it may turn on OIDC if it allows the one outbound call (decision 37). The one implicit Partner is its own Showcase Admin, so Trusts and keys are its own business.
37. **The one outbound call.** Verifying a GitHub token needs GitHub's public key set. Spec 0101 says the Showcase Installation calls nothing outside. Recommended **exception, as narrow as it can be:** one function, `fetchGithubKeys`, a `GET` of the fixed address `https://token.actions.githubusercontent.com/.well-known/jwks` with no request data, a timeout, a size cap of 64 KB, cached for an hour and for a day if GitHub is unreachable, with the host written in code and not in a setting, and listed by name in spec 0101 ticket 12's test of "every send and fetch function" as the single allowed entry. Where the owner says no, OIDC is simply off and keys are the only way. *(Owner to confirm 1.)*
38. **Risks the Opus reviews check** (the tickets say which review covers which):
    1. **Token verification:** algorithm pinned, `kid` handling, audience and issuer exact, clock skew, `jti` replay, claim matching for rename and transfer (numeric ids), `job_workflow_ref` and `environment`, one answer for failure, no token in any log.
    2. **Minting:** only ephemeral, one Showcase, 15 minutes, no `words` except for previews, no key management, one per run.
    3. **Linked Showcase and provenance:** a `stated` provenance is never presented as `verified`; the refusal of foreign pushes; `expectLive` and `held` cannot be bypassed by a second route.
    4. **Cross-Partner reads of versions and stored bundles:** every query carries the Partner from the key; ids cannot be probed (spec 0101 decision 2); a two-Partner test over every new route.
    5. **Preview quota and word exposure:** the per-Trust cap, the Partner quotas, the refusal in public repositories, teardown, expiry safety net.
    6. **Text from untrusted files into PR comments and annotations** (injection, notification spam, workflow commands).
    7. **Stored-bundle retention and deletion** (every table emptied).
    8. **The one outbound call:** exactly one fetch function, fixed host, no request data.

### 8. A worked example workflow (GitHub)

39. A consultant's repository: `ziffr-showcase.yml` as in decision 2, folder `orion/fund`, workflow `.github/workflows/showcase.yml`. Actions are pinned by commit (the comment shows the tag the sha belongs to; the shas here are placeholders that the template fills in).

    ```yaml
    name: Showcase
    on:
      pull_request:
        types: [opened, synchronize, reopened, closed]
        paths: ["orion/fund/**", "ziffr-showcase.yml"]
      push:
        branches: [main]
        paths: ["orion/fund/**", "ziffr-showcase.yml"]
      workflow_dispatch:

    permissions: {}            # every job asks for what it needs

    jobs:
      check:                   # offline; runs for forks too; no secret, no token
        if: github.event.action != 'closed'
        runs-on: ubuntu-24.04
        permissions: { contents: read, pull-requests: write }
        steps:
          - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4
            with: { persist-credentials: false }
          - uses: ziffr/showcase-action@<40-character-sha> # v1.0.0
            with: { mode: check, showcase: orion-fund }

      preview:                 # same repository only; builds a Preview Showcase and comments its link
        if: github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository
        runs-on: ubuntu-24.04
        environment: showcase-preview
        permissions: { contents: read, pull-requests: write, id-token: write }
        concurrency: { group: showcase-orion-fund-pr-${{ github.event.number }}, cancel-in-progress: true }
        steps:
          - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4
            with: { persist-credentials: false }
          - uses: ziffr/showcase-action@<40-character-sha> # v1.0.0
            with: { mode: preview, showcase: orion-fund }   # mode teardown is chosen by the closed event

      live:                    # a merge to main: apply, then verify
        if: github.event_name == 'push' || github.event_name == 'workflow_dispatch'
        runs-on: ubuntu-24.04
        environment: showcase-live          # protection rules and the OIDC "environment" claim
        permissions: { contents: read, id-token: write }
        concurrency: { group: showcase-orion-fund-live, cancel-in-progress: false }
        steps:
          - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4
            with: { fetch-depth: 0, persist-credentials: false }   # history for the ancestry rule
          - uses: ziffr/showcase-action@<40-character-sha> # v1.0.0
            with: { mode: apply, showcase: orion-fund }
            # With a long-lived key instead of OIDC: add  env: { ZIFFR_SHOWCASE_KEY: ${{ secrets.ZIFFR_SHOWCASE_KEY }} }
    ```
    The Showcase Admin made the Trust once: `showcase trust add orion-fund --repo orion-studio/showcases --repo-id … --owner-id … --ref refs/heads/main --workflow .github/workflows/showcase.yml@refs/heads/main --environment showcase-live --preview`.

## Owner to confirm (three, each with a recommendation)

1. **May the Showcase Installation make one outbound call, to GitHub's key set, so that OIDC works?** Recommended **yes** (decision 37): it removes long-lived secrets from CI, which is the larger risk. It is one fixed GET with no data, named in the test of every outbound function. It amends spec 0101 decisions 30 and 33 and its ADR (ticket 1 adds a paragraph to ADR 0021). If **no**, keys only (decision 28); every other part of this spec still works.
2. **Previews with the Access Word in the pull request comment, only for private repositories?** Recommended **yes** (decision 12): the point of a preview is that a colleague opens it from the comment. Alternative: a preview without a word that a Builder opens by a one-time sign-in link (`showcase link`) from their own terminal; safer in a repository with many readers, less convenient.
3. **Does a Linked Showcase refuse a manual push from a laptop?** Recommended **yes** (decision 23): the repository is the source of truth, so a quick local fix must not be silently overwritten by the next merge. The escape is the Showcase Admin's audited `unlink`. The alternative, allow it and show "live differs from the repository", is looser and puts the burden on the Builder.

## Not now

- **A pull model (GitOps):** the Showcase service watching a repository and fetching it. It needs an outbound call per Partner and a credential to the consultant's repository held by us; the push model needs neither.
- **Other forges' native support** (GitLab ID tokens, Bitbucket, Forgejo, GitHub Enterprise Server's own issuer): the plain CLI workflow works for them now; the Trust has an `issuer` field so a second issuer is an addition.
- A Showcase built from several repositories, or one folder applied to several Showcases.
- Branch-per-environment (staging and live Showcases from different branches) beyond the preview; tags as release triggers (a tag may later carry a Version label).
- Merging two Versions, or a diff of the made-up numbers themselves (the numbers come from the file, so the file's diff is the diff).
- Approval inside the Showcase service (the GitHub environment's reviewers do that).
- Notifying anyone of an apply by email or chat (the Showcase Installation sends nothing; the CI system's own notifications serve).
- A hosted editor for the file in the browser (spec 0098 "Out of scope" still holds).

## Tickets (each small enough for one pull request; at most 2 workers at once)

Spec 0101's tickets are named "0101 T<n>". **Needed from 0101:** T2 (the bundle over HTTP) for every ticket that stores or sends a bundle; T3 (Partners, ownership, namespaced ids, `showcases`) for the Versions store and Trusts; T4 (Showcase Keys) for the exchange; T6 (upload, quotas, jobs, `apply`) for Versions, dry run and rollback; T5 (read routes, `status`) for the client; T7 (expiry, nightly reset) for preview expiry and the deletion test; T8 (the remote client) for the commands; T10 (Access Words over the API) for the preview word; T12 (Showcase-only switch and its list of allowed fetches) for decision 37; T13 (screens) for ticket 13 below. **Not needed:** 0101 T9, T11, T14. Opus review marks as in 0101; where none is stated, a Sonnet read is enough. Migrations note the demo-seed rule (AGENTS.md rule 5) and are add-only.

Order and parallelism: **1** first. **2 and 3** in parallel (pure packages, no server). **9a** after 2 and 3 (it needs no server, so the pull-request check can ship before any server ticket exists). **4** after 0101 T3 and T6. **5 and 6** after 4, in parallel. **7** after 5, 6 and 0101 T8. **8a** after 0101 T4; **8b** after 8a and 0101 T12. **9b** after 7 and 8b. **10** after 8b, 9b, 0101 T7 and T10. **11 and 12** after 9b. **13** after 4, 6 and 0101 T13. **14** last.

1. **Words and a paragraph in the ADR.** Glossary: Showcase Version, Showcase Trust, Preview Showcase, Linked Showcase (with _Avoid_ words, decisions above); the paragraph on the one allowed outbound call in ADR 0021 (spec 0101 ticket 1 writes it; if the owner says no to confirm 1, the paragraph is not added). _Done when:_ `pnpm precheck` passes and the glossary names match the decisions. _Opus review:_ no. _Blocked by:_ 0101 T1. _Parallel with:_ nothing.
2. **`meta` and the repository config, pure.** `meta` (optional `version`, `label`) in the Showcase File's types, schema (regenerated, never hand-edited) and `check`; the config format `ziffr-showcase.yml` with `repo check` (folder exists and holds a `showcase.json`, no `..`, ids within 20 characters and unique, no secret shape, closed keys); `--format github` output (escaped annotations and comment body). _Done when:_ tests cover a missing folder, traversal, a duplicate id, a 21-character id, a key shape in the config, `meta` over its limits, a hostile `label` (HTML, `@`, `::`, newlines) coming out escaped. _Opus review:_ no (pure, offline; the escaping is read in 9a). _Blocked by:_ 1. _Parallel with:_ 3.
3. **A plan and a plain-words diff, pure.** `explain --json` (the structured plan, 64 KB cap) and `diffPlans(a, b)` producing sentences as in decision 18, in `packages/showcase`; `showcase diff <folder> <folder>` offline. _Done when:_ tests for added, removed and changed Workspaces, people, Metrics (a shape change), Dashboards, Offers, Theme colours; two equal files say "no difference"; a change only in `meta` says so. _Opus review:_ no. _Blocked by:_ 1. _Parallel with:_ 2.
4. **The Showcase Versions store.** Migration `showcase_versions` and `showcase_version_bundles` (content-addressed, compressed), the core `showcase-versions.ts` (record at the end of a build job, `held` handling hooks, trimming to 50 rows and 10 + 3 bundles, the 200 MB Partner quota, delete with the Showcase and the Partner), `GET .../versions`, `.../versions/{seq}`, `.../versions/{seq}/bundle`; the all-tables deletion test extended. _Done when:_ a `*.db.test.ts` with two Partners tries every new route with the other's Showcase name and gets "no such Showcase"; the 51st Version drops the oldest row; the 11th unpinned bundle drops while the live one stays; identical digests store one bundle; the Installation Admin has no route that returns a bundle. _Opus review:_ **yes** (Partner isolation of stored files, provenance). _Blocked by:_ 0101 T3, 0101 T6, 2, 3. _Parallel with:_ nothing.
5. **Dry run and `expectLive`.** The Runner's plan-only pass (no writes: change detection plus the quota arithmetic), `apply?dryRun=1`, `expectLive` with the 409 sentence, the linked-Showcase refusal of foreign sources (decision 23, without the Trust table yet: a `source_repo` column), `provenance` recorded as `stated` or `verified`. _Done when:_ a dry run writes nothing (a test counts rows before and after), reports `built`, `rebuilt` and `unchanged` as the real apply later does, and counts only against the read limit; a wrong `expectLive` changes nothing. _Opus review:_ **yes**, together with ticket 6 (they change who and what can overwrite a live Showcase). _Blocked by:_ 4. _Parallel with:_ 6.
6. **Rollback, pin and hold.** `POST .../rollback`, `.../pin`, `.../unpin`, `.../hold`, `.../unhold`; the `held` state and the newest-held-only rule; a rollback that finds its bundle gone or its format no longer accepted says so and changes nothing. _Done when:_ a rollback creates Version N+1 with `restored_from`; a pinned Showcase stores a pushed Version as `held` and does not build it; `unpin` applies it once; a pinned bundle survives the trimming; every route is scope `build`. _Opus review:_ **yes** (with 5). _Blocked by:_ 4. _Parallel with:_ 5.
7. **The CLI: versions, diff, rollback, pin, dry run, `apply-from-git`.** The commands of decision 18; provenance read from the standard variables of GitHub and GitLab or from `--source-*`; the line of decision 17 in `status` and `list`; `apply-from-git` (decision 9) with the ancestry rule (decision 10); `--format github`. _Done when:_ against a local Installation a git repository goes from a merge-like call to a built Showcase with a Version; the ancestry rule refuses a re-run of an older commit; no command prints a key. _Opus review:_ no. _Blocked by:_ 5, 6, 0101 T8, 2. _Parallel with:_ 8a.
8. **Showcase Trusts.** (**8a**) Migration `showcase_trusts` (repository, numeric ids, refs, workflow, environment, preview cap, issuer), `showcase trust add|list|remove`, `unlink`, audit, Showcase Admin only; the Trust is what makes a Showcase linked. _Opus review:_ **yes**, together with 8b. _Blocked by:_ 0101 T4, 0101 T3. (**8b**) `POST /auth/exchange`: token verification, claim matching, `jti` store, ephemeral key minting (15 minutes, one Showcase, scopes by Trust kind), `fetchGithubKeys` as the single allowed fetch (decision 37); if the owner says no to confirm 1, only 8a ships. _Done when:_ tests for a wrong algorithm (`none`, HS256 with the public key as secret), wrong `aud`, wrong `iss`, expired, not yet valid, replay, a renamed repository (the numeric id), a fork's claims, another branch, another workflow, a missing environment, a Partner suspended; the key cannot make keys or words (except preview Showcases); every failure gives one answer; no log line holds a token. _Opus review:_ **yes**. _Notes from the 8a review:_ match the repository by its numeric id (`repository_id`), never the name; take the repository part from the token's `job_workflow_ref` (not from a claim the workflow can set); decide whether the workflow's branch must be one of the Trust's trusted branches. _Blocked by:_ 8a, 0101 T12. _Parallel with:_ 8a is before 8b; 8a is parallel with 7.
9. **The Action `ziffr/showcase-action`.** (**9a**) A repository of its own, composite action, `check` mode only: `repo check`, `check`, `explain`, the sticky comment, the annotations with lines, fork behaviour, `--format github` escaping, signed release process and pinned dependencies. _Done when:_ a fixture repository's pull request with a broken file gets one comment (updated on the next push) and annotations on the right lines; a hostile brief (mentions, HTML, `::`) is neutralised; a fork's run passes with no secret. _Opus review:_ no, a **Sonnet read** of the escaping. _Blocked by:_ 2, 3. (**9b**) `apply`, `claims`, `teardown` modes: OIDC exchange or key, ancestry, dry-run summary, `verify`, the job summary, masking. _Done when:_ a merge in a fixture repository against a local Installation applies and verifies, with OIDC and with a key; a re-run of an older commit is refused; nothing secret appears in the log. _Opus review:_ **yes** (credentials in CI, supply chain of the Action). _Blocked by:_ 7, 8b (OIDC part; the key part needs only 7), 9a.
10. **Preview Showcases.** The server's `kind: preview` (naming, expiry 7 to 14 days, no nightly reset, three Versions, per-Trust cap, the word made with the build, the refusal in public repositories, teardown, idempotent) and the Action's `preview` and closed-event `teardown` modes with the comment of decision 12. _Done when:_ opening, pushing to and closing a pull request in a fixture repository builds, updates and removes the preview, and its word, sessions and rows are gone (the all-tables test); a fourth preview over the cap and a preview over the Partner's quota are refused with the sentence of decision 14; a fork gets none; a public repository gets no word in the comment. _Opus review:_ **yes**. _Blocked by:_ 8b, 9b, 0101 T7, 0101 T10.
11. **Guide for CI systems and the key fallback.** `docs/guides/showcases-from-git.md`: the layout, the config, the Trust, the workflow above, the GitLab example with the plain CLI, creating, restricting and rotating a key, what a stolen key can do, how to read a Version. _Done when:_ `pnpm precheck` passes, the YAML examples are linted in a test (valid YAML, actions pinned by sha, no `pull_request_target`), and the GitLab example runs its `check` step in a test with a fake server. _Opus review:_ no. _Blocked by:_ 7, 9b. _Parallel with:_ 12.
12. **A template repository `ziffr/showcase-template`.** Made from the neutral `fund` example: `ziffr-showcase.yml`, the workflow of decision 39 with sha placeholders filled in at release, `brief.md`, `.gitignore`, a README of five steps, and its own CI running the Action in `check` mode; `showcase new --repo` writes the same files into a folder. _Done when:_ a new repository from the template passes `check` in its first pull request with no change. _Opus review:_ no. _Blocked by:_ 9a (9b for the apply step). _Parallel with:_ 11.
13. **The screen shows where it came from.** On the Showcase's page (spec 0101 ticket 13): the line "Applied from commit ... by ... at ...", the Versions list with `stated` shown plainly as "as stated by the pipeline", held and rollback buttons, the Showcase Admin's Trust list (add, remove, unlink). Route Tier, 390 and 320 wide, light and dark, 44 px taps, 16 px fields; a user guide chapter. _Done when:_ a Builder can read the history and roll back with no terminal. _Opus review:_ no (it only calls the routes already reviewed in 5, 6 and 8). _Blocked by:_ 4, 6, 0101 T13.
14. **The optional `gate` job.** The browser conformance of spec 0098 run by the Action's `gate` mode against a Preview Showcase on a schedule or by hand (the harness today runs against a local database; it needs a mode that opens a Showcase over its visit pages with a one-time made-up-person link). _Done when:_ a scheduled run of the template's workflow reports the conformance result in the job summary and fails on a broken Showcase. _Opus review:_ no. _Blocked by:_ 10 and the conformance harness of spec 0098 ticket 13.

## Done when

- A consultant puts a Showcase folder and a `ziffr-showcase.yml` in their own repository, the Showcase Admin makes one Trust, and a merge to `main` updates the live Showcase and verifies it, with no long-lived secret (or with one limited key where OIDC is off).
- A pull request shows its mistakes with line numbers, one comment with what the file builds, and (in a private repository) a Preview Showcase with its word; closing the pull request removes it.
- Every applied file is a Showcase Version with its commit, who and when; `versions`, `diff`, `rollback`, `pin` and `--dry-run` work, history is bounded, and a rollback is an ordinary apply.
- A fork's pull request, another branch, another workflow and an old re-run get no change; two merges never interleave.
- A stolen key can change only one Showcase and nothing else; everything stored is deleted with the Showcase.
- A self-hosted firm uses the same commands against its own address with no access from us.
