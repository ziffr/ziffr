# GitHub Feed: your repository's numbers in Ziffr

The **GitHub Feed** (`packages/feed-github`, MIT like the other packages for programs) is a [Feed](feeds.md) that reads the numbers of a GitHub repository (downloads, stars, forks, visitors, commits, issues, pull requests, builds) and sends them to your Workspace once a day. It runs in your own repository, as a GitHub Action, and collects nothing about people. A Workspace holds one repository.

## Set it up in four steps

1. **Add the GitHub Starter Kit** in Ziffr. Create a Feed in it and a Feed Key for that Feed (Connections, Coming in, Feeds). Copy the key; it is shown once. Make that Feed the **Submitter** of the Metrics, so nobody is asked for them.
2. **Copy the workflow file into your repository.** It is one file, [`ziffr-github-feed.yml`](../../packages/feed-github/templates/ziffr-github-feed.yml); save it as `.github/workflows/ziffr-github-feed.yml`. Then, in the repository under Settings, Secrets and variables, Actions: add the secret `ZIFFR_FEED_KEY` (the key you copied) and the variable `ZIFFR_URL` (the address of your Ziffr, such as `https://app.ziffr.net`; an address is not a secret). The file asks for the version `0.34.0` of the Feed, the first release that has it; change that number when you want a newer one.
3. **Only for visitors, clones and security: a token of your own.** GitHub shows visits and clones only to people who can push, and the token every Action gets cannot read them. Make a fine-grained token (GitHub, Settings, Developer settings) for this one repository only, with read access to Administration and nothing else, and store it as the secret `ZIFFR_TRAFFIC_TOKEN`. Without it everything else still arrives.
4. **Run it once with history.** In the repository open Actions, choose "Ziffr GitHub Feed", Run workflow and enter 52 as the history. Your dashboard fills the same day. After that it runs by itself every day and when you publish a release.

## What each group needs

| Figures | What they need |
| --- | --- |
| Downloads, stars, forks, watchers, releases | nothing more |
| Commits, lines, contributors, issues, pull requests | nothing more; the history reaches back about a year |
| Builds (workflow runs, deployments), community health, code by language | nothing more; builds reach back as far as GitHub keeps them (90 days normally) |
| Views, visitors, clones, top sites, top pages | the token of step 3 |
| Open dependency alerts | the token of step 3 with read access to Dependabot alerts added, and the variable `ZIFFR_SECURITY` set to `1` |

## What is absent, and why

A figure GitHub does not give you is **left empty, never recorded as zero**: no token, history that does not reach back far enough, or a number GitHub is still computing. GitHub keeps no history of downloads or watchers, so a day the workflow did not run stays empty for them. The text under "What the numbers are" gives each case.

## Privacy

- Nothing is kept per person: no names, no logins. "Active contributors" is a count.
- The labels under some figures (release file names, referring sites, page paths, languages) are visible to everyone who can see that Metric. A page path or a referrer can name something private, so leave those Metrics out of a shared dashboard when that matters, mainly on a private repository.
- **Security alerts are off by default.** An open alert is a list of weak spots; they are sent only when you set `ZIFFR_SECURITY` to `1`.
- The Feed Key and the token are never written to a log. The key goes only to your Ziffr; the token only to GitHub.

The rest of this page is the detail behind it.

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
| `github-views` | Views | page views of the repository, that day (day; needs the traffic token) | none | 14 days |
| `github-unique-visitors` | Unique visitors | people who viewed it, that day (day; token) | none | 14 days |
| `github-clones` | Clones | clones, that day (day; token) | none | 14 days |
| `github-unique-cloners` | Unique cloners | people who cloned it, that day (day; token) | none | 14 days |
| `github-top-referrers` | Top referring sites | views from the sites sending most, over the last 14 days (day; token) | per site | none |
| `github-top-pages` | Top pages | views of the pages seen most, over the last 14 days (day; token) | per page path | none |
| `github-commits` | Commits | commits in the week (week) | none | about a year |
| `github-lines-added` | Lines added | lines added in the week (week) | none | about a year |
| `github-lines-removed` | Lines removed | lines removed in the week (week) | none | about a year |
| `github-active-contributors` | Active contributors | how many people committed in the week, a count (week) | none | about a year |
| `github-issues-opened` | Issues opened | issues opened in the week (week) | none | about a year |
| `github-issues-closed` | Issues closed | issues closed in the week (week) | none | about a year |
| `github-issues-open` | Issues open now | open issues, as of now (week) | none | none |
| `github-issues-first-answer-hours` | Median hours to first answer | hours until someone other than the opener (not a bot) first answered, for issues opened that week (week) | none | up to 150 newest issues |
| `github-issues-close-hours` | Median hours to close an issue | hours from opening to closing, for issues closed that week (week) | none | about a year |
| `github-prs-opened` | Pull requests opened | pull requests opened in the week (week) | none | about a year |
| `github-prs-merged` | Pull requests merged | pull requests merged in the week (week) | none | about a year |
| `github-prs-open` | Pull requests open now | open pull requests, as of now (week) | none | none |
| `github-prs-first-review-hours` | Median hours to first review | hours until someone other than the author first reviewed, for pull requests opened that week (week) | none | up to 150 newest pull requests |
| `github-prs-merge-hours` | Median hours to merge | hours from opening to merging, for pull requests merged that week (week) | none | about a year |
| `github-workflow-runs` | Workflow runs | finished workflow runs created in the week (week) | none | what GitHub still lists |
| `github-failed-run-share` | Share of workflow runs that failed | percent, 0 to 100, of the week's runs that failed or timed out out of those that passed or failed; cancelled and skipped runs are left out (week) | none | what GitHub still lists |
| `github-workflow-median-minutes` | Median minutes of a workflow run | minutes from a run's start to its last update, for runs created that week (week) | none | what GitHub still lists |
| `github-deployments` | Deployments | deployments created in the week (week) | none | what GitHub still lists |
| `github-community-health` | Community health score | GitHub's community profile score, 0 to 100, as of now (week) | none | none |
| `github-code-languages` | Code by language | bytes of code, as of now (week) | per language | none |
| `github-open-dependency-alerts` | Open dependency alerts | open Dependabot alerts, as of now (week; **off unless switched on**) | none | none |

The Metric slugs are fixed, so a Workspace holds one repository. The Breakdown labels (release tags and file names, referring sites, page paths) are visible to everyone who sees the Metric, which matters because the Action may run on a private repository: a page path or a referrer can name something private. Leave the two Breakdown Metrics of traffic out when that matters. No figure is kept per person: no names, no logins; active contributors is a count.

**Traffic needs a token of your own.** GitHub gives views, clones, referrers and pages only to someone who can push, and the Action's built-in token cannot read them. Make a fine-grained token limited to this one repository with read access to Administration and nothing else, store it as an Actions secret and give it to the Feed as `ZIFFR_GITHUB_TRAFFIC_TOKEN`. It is used for the traffic calls only, sent to api.github.com alone, never written to a log and never sent to Ziffr. Without it the traffic Metrics get nothing, one line says why, and every other figure still arrives. GitHub keeps 14 days of traffic: days inside that window with no visits are zero, older days cannot be filled, and the top lists have no history.

**Code, issues and pull requests are per week.** GitHub counts its weeks from Sunday; the code figures use the Monday-to-Sunday week that holds six of the seven days. GitHub computes code statistics when asked: when it answers "still computing" (202) the Feed waits a few seconds, tries twice more, and then sends nothing for code that run, never zero. Only the 100 most active committers are in GitHub's statistics. The first-answer and first-review medians need one call per item and cover up to the 150 newest; weeks that reach past that stay empty. Issue and pull request history goes back about a year, at most 1,000 items; a week the Feed cannot see completely stays empty.

**Builds, health and security.** Workflow runs and deployments are read as far back as GitHub still lists them (workflow runs are kept 90 days unless the repository keeps them longer); a week that starts before the oldest entry GitHub lists stays empty, because it may have expired rather than been quiet, and a repository with none listed sends nothing. The median minutes run from a run's start to its last update, so waiting for an approval or a re-run makes it longer. The community score, the languages and the alerts are GitHub's state now: only today's period gets them and they cannot be filled for earlier weeks. The languages are bytes of code as GitHub counts them, with the language names as Breakdown labels.

**Security is off by default.** Open dependency alerts are sent only when you set `ZIFFR_GITHUB_SECURITY=1`, because a shared dashboard would show them to everyone who sees that Metric, and an open alert is a list of weak spots. Do not create the Metric in a Workspace whose dashboards are shared more widely than the people who should know. It needs the token of your own (`ZIFFR_GITHUB_TRAFFIC_TOKEN`) with read access to Dependabot alerts added (fine-grained), or the `security_events` scope (classic). Checked against GitHub's documentation, not against a live run: the Action's built-in token cannot read dependency alerts, since its permission list has no Dependabot alerts entry (its `security-events: read` covers code scanning alerts only, which this Feed does not read). Without the switch the Feed makes no alert call. With the switch but without a token that may read them, one line says why and nothing is sent, never zero. Over 1,000 open alerts the count would be wrong, so nothing is sent.

**Limits.** The Feed reads GitHub's rate-limit headers and stops, with one line, when few calls are left; the next run continues. It sends at most 500 values in a batch (the Feed runner splits larger runs), and a first run with `--backfill 52` for weekly figures stays far below Ziffr's 10,000 values a day.

**Absent is absent.** A figure GitHub does not give (for example no access, or history that does not reach back far enough) sends nothing for that period. It is never recorded as zero.

Draft releases are left out. Every file of every other release is counted.

## Image pulls are not included

Pulls of the image `ghcr.io/ziffr/ziffr` are not here. GitHub's API shows a package's pull count only to someone signed in with access to it, never publicly, so no Feed without a secret can read it. The number appears on the package's page on GitHub for people who maintain it.

## Set it up, once (the owner)

1. In the Workspace that should hold the numbers, open Connections → Coming in → Feeds, create a Feed named "GitHub" and a Feed Key for it. Copy the key; it is shown once.
2. Create the Metrics above (the first five are enough to start) with the period day, the slugs as listed, and the Feed as Submitter, with its API Source on. Do not set a Due Date for the Feed's Submission.
3. Add the Feed Key to this repository as the Actions secret `ZIFFR_DOGFOOD_FEED_KEY` (Settings, Secrets and variables, Actions).

The workflow `.github/workflows/dogfood-downloads.yml` runs daily at 05:23 UTC and can be started by hand. While the secret is missing it says so and succeeds. It has `contents: read` only and sends to https://app.ziffr.net.

## Running it elsewhere

```sh skip="needs a Feed Key and reaches GitHub"
ZIFFR_GITHUB_FEED_KEY=zk_... ZIFFR_GITHUB_FEED_URL=https://ziffr.example.com ziffr-feed-github run --dry-run
```

The repository is the one a GitHub Action runs in (`GITHUB_REPOSITORY`, set by GitHub); outside an Action, `ZIFFR_GITHUB_REPO` (`owner/name`) names it, and without either the command says so. `GITHUB_TOKEN` is optional and only lifts GitHub's rate limit of 60 calls an hour without one; a run makes a few calls. The command exits with 1 when GitHub could not be read or Ziffr refused a value. Like every Feed it keeps no state and is safe to repeat.
