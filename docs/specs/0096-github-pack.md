# 0096: GitHub Pack for any repository

**Status:** accepted (owner, 2026-12-08)

## Why

A developer's numbers about a repository are spread over several GitHub pages, and some of them disappear: traffic is kept for 14 days, and release downloads have no history at all. A **Pack** with a **Feed** keeps the record, for any repository, in the developer's own Workspace.

## What we are building

1. A **Pack** "GitHub repository": Metrics and a dashboard.
2. The **GitHub Feed** (`packages/feed-github`), widened from Ziffr's own downloads to any repository.
3. A workflow file the developer copies into their repository, which runs the Feed.

## Rules

- **GitHub sends, Ziffr never fetches.** The Feed runs as a GitHub Action in the developer's repository, reads GitHub there and sends values to Ziffr with a **Feed Key**. Ziffr makes no call to GitHub and holds no GitHub token.
- **Any repository, public or private.** The default is the repository the Action runs in.
- **As many figures as GitHub's API gives,** as counts. No figure per person: no names, logins, or contributor ranking. Referring sites, page paths, release tags and file names go as **Breakdown** labels; the guide says that everyone who sees the Metric sees them, which matters for a private repository.
- **Absent is absent.** A figure GitHub will not give (no permission, a feature switched off, a statistic still being computed) sends nothing. It is never recorded as zero.
- **GitHub's answers are untrusted:** shapes, sizes and label lengths are checked, as the Feed does today.

## The figures

"History" is what the first run can fill. "Token" means the figure needs the developer's own token (see Set-up).

| Group | Metrics | Period | History | Token |
| --- | --- | --- | --- | --- |
| Popularity | stars, forks, watchers | day | stars and forks, from the ones that still exist | no |
| Traffic | views, unique visitors, clones, unique cloners | day | 14 days | yes |
| Traffic | top referring sites, top pages (Breakdowns) | day | none | yes |
| Releases | downloads (Breakdown by release and file), releases published | day, week | release dates only | no |
| Code | commits, lines added, lines removed, active contributors (a count) | week | about a year | no |
| Issues | opened, closed, open now, median hours to first answer, median hours to close | week | yes | no |
| Pull requests | opened, merged, open now, median hours to first review, median hours to merge | week | yes | no |
| Builds | runs, share that failed, median minutes, deployments | week | what GitHub still lists | no |
| Health | community profile score; code by language (Breakdown) | week | none | no |
| Security | open dependency alerts | week | none | yes |

**Basics**, ten Metrics that fit the Free plan: stars, forks, views, unique visitors, clones, downloads, commits, issues open now, pull requests open now, pull requests merged.

**Security** is not ticked by default, because a shared dashboard would show it.

## Set-up for the developer

1. Add the Pack, create a Feed and its Feed Key, and choose that Feed as **Submitter** of the Metrics, so nobody is asked for them.
2. Copy the workflow file into the repository and store the Feed Key as an Actions secret.
3. For Traffic and Security: make a fine-grained token limited to that one repository, with read permissions only, and store it as a second secret. The Action's built-in token cannot read traffic. Without it the other figures still arrive.
4. Run the workflow once by hand with the history option. After that it runs daily, and also on a published release.

The Pack's set-up text and guide say these four steps.

## Not in this spec

- Several repositories in one Workspace. The Metric names are fixed, so the first version is one repository per Workspace.
- GitHub webhooks: they send single events, not totals, and carry no traffic or downloads.
- A GitHub App or sign-in with GitHub.
- Image pulls from ghcr.io: GitHub's API gives no usable count for them.

## Tickets

1. **Feed: any repository, popularity and releases.** The default repository is the Action's own; all release files are counted. The two fixed downloads Metrics go; Ziffr's own daily job moves to the new names.
2. **Feed: traffic,** with the token, 14 days of history.
3. **Feed: code, issues and pull requests,** with their history, within GitHub's rate limit and Ziffr's limits (500 values a batch, 10,000 a day).
4. **Feed: builds, health and security.**
5. **The Pack and its dashboard,** with a test that its Metric names are the Feed's, as the Ziffr operations Pack has.
6. **The workflow file and guide,** with the package published so that `npx` runs a pinned version.

Done when a developer who has never run Ziffr follows the guide on a repository of their own and sees a filled dashboard the same day.

## To check while building

- Which of the dependency alert counts the built-in token can read.
- Whether the Pack format can offer "Basics" as one choice, or whether the guide says what to tick.
- What the Free plan allows a Feed to do.

## Open for the owner

- Publishing `@ziffr/feed-github` to npm (needed for ticket 6).
- Later, a listing in GitHub's Marketplace, which needs a small repository of its own.
