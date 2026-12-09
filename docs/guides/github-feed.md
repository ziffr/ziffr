# GitHub Feed: counting downloads of Ziffr itself

Ziffr counts its own downloads in a Workspace on app.ziffr.net (ticket #436, part of the dogfood in [spec 0031](../specs/0031-usage-and-dogfood.md)). The **GitHub Feed** (`packages/feed-github`, MIT like the other packages for programs) is a [Feed](feeds.md) that reads this repository's numbers from GitHub and sends them once a day. It collects nothing about people and needs no secret for GitHub.

## What the numbers are

**These are requests counted by GitHub, not running Installations.** Every download of a release file counts, including bots, mirrors, scanners and retries, and nobody who fetched a file is known to have started anything. Read them as interest and as a rough trend, never as a count of Installations. Installations are seen through the Usage Feed, see [Usage](usage.md).

Every Metric has a daily period. Downloads, stars, forks and watchers are cumulative counts as of that day; a day's downloads are the difference between two days. GitHub keeps no history of downloads or watchers, so the Feed cannot fill days it did not run for them: a missed day stays empty. Stars, forks and releases published can be filled for earlier days from their dates (`--backfill N`).

| Metric slug | Name | Value | Breakdown | History the first run can fill |
| --- | --- | --- | --- | --- |
| `github-downloads` | Downloads | downloads of all release files, all releases | per release tag and file name | none |
| `github-releases-published` | Releases published | releases published in the period | none | from release dates |
| `github-stars` | Stars | stars of the repository | none | from the dates of the stars (the newest 1,000) |
| `github-forks` | Forks | forks of the repository | none | from the forks that still exist |
| `github-watchers` | Watchers | people watching the repository, as a count | none | none |

The Metric slugs are fixed, so a Workspace holds one repository. The Breakdown labels (release tags and file names) are visible to everyone who sees the Metric, which matters for a private repository. No figure is kept per person: no names, no logins.

**Absent is absent.** A figure GitHub does not give (for example no access, or history that does not reach back far enough) sends nothing for that period. It is never recorded as zero.

Draft releases are left out. Every file of every other release is counted.

## Image pulls are not included

Pulls of the image `ghcr.io/ziffr/ziffr` are not here. GitHub's API shows a package's pull count only to someone signed in with access to it, never publicly, so no Feed without a secret can read it. The number appears on the package's page on GitHub for people who maintain it.

## Set it up, once (the owner)

1. In the Workspace that should hold the numbers, open Connectors → Coming in → Feeds, create a Feed named "GitHub" and a Feed Key for it. Copy the key; it is shown once.
2. Create the five Metrics above with the period day, the slugs as listed, and the Feed as Submitter, with its API Source on. Do not set a Due Date for the Feed's Submission.
3. Add the Feed Key to this repository as the Actions secret `ZIFFR_DOGFOOD_FEED_KEY` (Settings, Secrets and variables, Actions).

The workflow `.github/workflows/dogfood-downloads.yml` runs daily at 05:23 UTC and can be started by hand. While the secret is missing it says so and succeeds. It has `contents: read` only and sends to https://app.ziffr.net.

## Running it elsewhere

```sh skip="needs a Feed Key and reaches GitHub"
ZIFFR_GITHUB_FEED_KEY=zk_... ZIFFR_GITHUB_FEED_URL=https://ziffr.example.com ziffr-feed-github run --dry-run
```

The repository is the one a GitHub Action runs in (`GITHUB_REPOSITORY`, set by GitHub); outside an Action, `ZIFFR_GITHUB_REPO` (`owner/name`) names it, and without either the command says so. `GITHUB_TOKEN` is optional and only lifts GitHub's rate limit of 60 calls an hour without one; a run makes a few calls. The command exits with 1 when GitHub could not be read or Ziffr refused a value. Like every Feed it keeps no state and is safe to repeat.
