# 0144: Connect your GitHub repository

The GitHub repository Starter Kit (Pack `ziffr/github-repository`, bundled) is set up on one page, `/connect-github`, instead of the question screens.

## Decisions

- One Workspace per repository, named `owner/name`; `github_connections` records which repository and Feed a Workspace has.
- Only ticked Metrics are created; dashboards and the deck keep only the widgets and Slots that have one. The core enforces the Workspace Limit before anything is made.
- The page is two presses: paste the address and add the file on GitHub, then commit it there. Ten numbers are made without ticking; more can be added afterwards.
- Sources push. Ziffr never reads repository data.
- No key, secret or token is copied. The run authenticates with GitHub's OIDC token (`id-token: write`). Ziffr checks signature (GitHub's fixed key set), issuer, time, RS256, an audience unique to the connection, so another Workspace naming the same repository gets nothing, the repository claim, and the workflow file (`job_workflow_ref`: this repository, this path, on the connection's branch), for the events push, schedule and workflow_dispatch; no releases or tags, as a tag's claims cannot show it is on that branch. The branch is `main` unless a person pressed the "master" link, is never learned from a token, and returns to `main` when a revoked connection is allowed again. The repository id is fixed by the first accepted token. A revoked key is replaced only by the button on the page. A blocked or paused person and a closed Workspace get no file and no set-up.
- The token lives a few minutes, less than a first run can take, so the run swaps it once (`POST /api/v1/feed/github-pass`) for a pass of 30 minutes. The pass acts as the connection's own Feed Key, whose secret is never shown: same scopes, limits, Access Log and revocation, and writes still go through `/api/v1/feed/observations`. One token gives one pass.
- Each connection's workflow file has a name of its own, `.github/workflows/ziffr-github-feed-<12 hex of the audience>.yml`, as GitHub takes no second file of one name and a repository may be connected to several Workspaces or sites. Connections made before this keep the shared name `ziffr-github-feed.yml` as a second accepted name.
- In the installed app the first press opens no window (it would keep GitHub inside the app, signed out); the next screen's link opens the device's browser.
- The workflow file pins `@ziffr/feed-github` 0.58.0, which sends the pass where it sends a key; no package release is needed.
- The link adds the file on `main`, with a second link for `master`.
- Visitor numbers are not part of the page or the Starter Kit: they need a token. The Feed keeps supporting them.

## Not covered

Changing or removing the repository of a Workspace.
