# GitHub Feed: your repository's numbers in Ziffr

With the GitHub Feed you can follow your repository's downloads, stars, visitors, commits, issues, pull requests and builds in Ziffr. Use it when you want to keep these numbers longer than GitHub does and see them next to your other numbers.

The **GitHub Feed** is a [Feed](feeds.md) (`@ziffr/feed-github`, MIT) that runs as a GitHub Action in your own repository, once a day and when you publish a release. It collects nothing about people. A Workspace holds one repository.

## Set it up with the Starter Kit

Open [Starter Kits](https://app.ziffr.net/settings/starter-kits), find **GitHub repository** and press **Use this Starter Kit**. One page, **Connect your GitHub repository**, has three steps. Owners and Admins only.

1. **Your repository.** Write it as `owner/name`. Ziffr creates a Workspace with that name: one Workspace per repository. If your plan allows no further Workspace, the page says so and offers to use the one you are in.
2. **Your numbers.** Tick the numbers you want. Ten are ticked already. The counter shows how many Metrics your plan holds; only ticked numbers are created, and the dashboards and the deck show only those. The weekly Metrics follow the Workflow **Weekly repository snapshot**, the daily ones follow none; the Workflow's Approvers can see the values of those that follow it.
3. **Connect GitHub.** Press **Create key** and add it to the repository as the secret `ZIFFR_FEED_KEY`. Then press **Add file on GitHub** and commit the file GitHub opens: your Ziffr's address is already in it. The commit starts the first run, which sends up to 52 weeks of history. The page changes when the first numbers arrive.

You can open the page again at any time (`/connect-github`, or from the Home page notice) to add numbers, add the visitor token or create a new key.

## Add visitor numbers

GitHub shows views, visitors, clones, top referrers and top pages only to people who can push, and the token every Action gets cannot read them. When you tick one of these, step 3 also has:

1. **Create the token** opens GitHub's form for a fine-grained token, filled in (read access to Administration, 365 days). Choose the repository by hand. You need admin rights on it, and your organisation may have to approve the token.
2. Add it to the repository as the secret `ZIFFR_TRAFFIC_TOKEN`. The token stays in GitHub; Ziffr never sees it.

Without the token every other number still arrives. When visitor numbers never arrive or stop, Ziffr says **Add your GitHub token** or **Renew your GitHub token**. GitHub keeps these numbers only 14 days, so older days are lost.

The workflow file is [`ziffr-github-feed.yml`](../../packages/feed-github/templates/ziffr-github-feed.yml). It pins the Feed's version `0.58.0`; change that number for a newer one. A number you did not tick is skipped by the sender and does not fail the run.

## Set it up without the Starter Kit

1. Open [Connections → Coming in → Feeds](https://app.ziffr.net/settings/feeds) and create a Feed named "GitHub" with a key ([Set up a Feed](feeds.md#set-up-a-feed)).
2. Create the Metrics you want from the table below (start with stars, forks, watchers, downloads and releases published), with exactly those slugs and the period day or week, and the Feed as Submitter, with its API Source on. Do not set a Due Date for the Feed's Submission.
3. In your repository, under Settings, Secrets and variables, Actions, add the secret `ZIFFR_FEED_KEY` (the key) and the variable `ZIFFR_URL`, the address of your Ziffr only, such as `https://app.ziffr.net`.
4. Save the workflow file as `.github/workflows/ziffr-github-feed.yml` and commit it.

## Try it on your own computer

```sh skip="needs a Feed Key and reaches GitHub"
ZIFFR_GITHUB_FEED_KEY=zk_... ZIFFR_GITHUB_FEED_URL=https://app.ziffr.net ZIFFR_GITHUB_REPO=northwind/shop ziffr-feed-github run --dry-run
```

`--dry-run` lists what would be sent and sends nothing. Without it you read "GitHub: sent 5 values: 5 recorded, …". Without a Feed Key the command says the Feed is off and exits 0. It exits 1 when GitHub could not be read or Ziffr refused a value. Inside a GitHub Action the repository is the Action's own (`GITHUB_REPOSITORY`); `GITHUB_TOKEN` is optional and lifts GitHub's limit of 60 calls an hour.

## What each group needs

| Figures | What they need |
| --- | --- |
| Downloads, stars, forks, watchers, releases | nothing more |
| Commits, lines, contributors, issues, pull requests | nothing more; the history reaches back about a year |
| Builds (workflow runs, deployments), community health, code by language, public copies found | nothing more; builds reach back as far as GitHub keeps them (90 days normally) |
| Views, visitors, clones, top sites, top pages | the token from "Add traffic figures" |
| Open dependency alerts | the token from "Add traffic figures" with read access to Dependabot alerts added, and the variable `ZIFFR_SECURITY` set to `1` |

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
| `github-views` | Views | page views of the repository, that day (day; needs the traffic token; arrives two days later) | none | 14 days |
| `github-unique-visitors` | Unique visitors | people who viewed it, that day (day; token) | none | 14 days |
| `github-clones` | Clones | clones, that day (day; token) | none | 14 days |
| `github-unique-cloners` | Unique cloners | people who cloned it, that day (day; token) | none | 14 days |
| `github-ci-checkouts` | CI checkouts | successful checkout steps of your workflow runs started that day (day; from the next day on; an estimate to take off the clones) | none | 3 days |
| `github-top-referrers` | Top referring sites | views from the sites sending most, over the last 14 days (day; token) | per site | none |
| `github-top-pages` | Top pages | views of the pages seen most, over the last 14 days (day; token) | per page path | none |
| `github-commits` | Commits | commits in the week (week) | none | about a year |
| `github-lines-added` | Lines added | lines added in the week (week) | none | about a year |
| `github-lines-removed` | Lines removed | lines removed in the week (week) | none | about a year |
| `github-active-contributors` | Active contributors | how many people committed in the week, a count (week) | none | about a year |
| `github-issues-opened` | Issues opened | issues opened in the week (week) | none | about a year |
| `github-issues-closed` | Issues closed | issues closed in the week (week) | none | about a year |
| `github-issues-open` | Issues open now | open issues, as of now (week) | none | about a year, worked back from today |
| `github-issues-first-answer-hours` | Median hours to first answer | hours until someone other than the opener (not a bot) first answered, for issues opened that week (week) | none | up to 150 newest issues |
| `github-issues-close-hours` | Median hours to close an issue | hours from opening to closing, for issues closed that week (week) | none | about a year |
| `github-prs-opened` | Pull requests opened | pull requests opened in the week (week) | none | about a year |
| `github-prs-merged` | Pull requests merged | pull requests merged in the week (week) | none | about a year |
| `github-prs-open` | Pull requests open now | open pull requests, as of now (week) | none | about a year, worked back from today |
| `github-prs-first-review-hours` | Median hours to first review | hours until someone other than the author first reviewed, for pull requests opened that week (week) | none | up to 150 newest pull requests |
| `github-prs-merge-hours` | Median hours to merge | hours from opening to merging, for pull requests merged that week (week) | none | about a year |
| `github-workflow-runs` | Workflow runs | finished workflow runs created in the week (week) | none | what GitHub still lists |
| `github-failed-run-share` | Share of workflow runs that failed | percent, 0 to 100, of the week's runs that failed or timed out out of those that passed or failed; cancelled and skipped runs are left out (week) | none | what GitHub still lists |
| `github-workflow-median-minutes` | Median minutes of a workflow run | minutes from a run's start to its last update, for runs created that week (week) | none | what GitHub still lists |
| `github-deployments` | Deployments | deployments created in the week (week) | none | what GitHub still lists |
| `github-community-health` | Community health score | GitHub's community profile score, 0 to 100, as of now (week) | none | none |
| `github-code-languages` | Code by language | bytes of code, as of now (week) | per language | none |
| `github-public-copies` | Public copies found | other public GitHub repositories, not forks, that hold commits of this one, as of now (week) | none | none |
| `github-open-dependency-alerts` | Open dependency alerts | open Dependabot alerts, as of now (week; **off unless switched on**) | none | none |

The Metric slugs are fixed, so a Workspace holds one repository. The Breakdown labels (release tags and file names, referring sites, page paths) are visible to everyone who sees the Metric, which matters because the Action may run on a private repository: a page path or a referrer can name something private. Leave the two Breakdown Metrics of traffic out when that matters. No figure is kept per person: no names, no logins; active contributors is a count.

**Traffic needs a token of your own.** GitHub gives views, clones, referrers and pages only to someone who can push, and the Action's built-in token cannot read them. Make a fine-grained token limited to this one repository with read access to Administration and nothing else, store it as an Actions secret and give it to the Feed as `ZIFFR_GITHUB_TRAFFIC_TOKEN` (in the workflow file: the secret `ZIFFR_TRAFFIC_TOKEN`). It is used for the traffic calls, for the dependency alerts when you switch them on and for counting CI checkouts, sent to api.github.com alone, never written to a log and never sent to Ziffr. Without it the traffic Metrics get nothing, one line says why, and every other figure still arrives. GitHub keeps 14 days of traffic: days inside that window with no visits are zero, older days cannot be filled, and the top lists have no history. GitHub finishes a day's views and clones hours later, so a day arrives when it is two days old (today and yesterday never): each run fills the empty ones among the last three such days, and `--backfill` reaches further back. A recorded day is not read again.

**Clones outside your own CI.** GitHub counts every checkout in your workflows as a clone. Add a daily Metric "CI checkouts" for the Feed, then a calculated Metric "Clones minus CI checkouts". It is an estimate: GitHub does not say who cloned or what it counts as one clone, runs crossing midnight UTC shift numbers between days, the rest still includes your own machines and bots, and unique cloners cannot be corrected. A day is counted from the next day on, and the last two days are filled where empty. Counting takes one call per workflow run, plus the list pages: at most 2,000 calls a Feed run with your traffic token, and 500 with only the job's token, which has a smaller GitHub limit that the other figures also use. A day that needs more sends nothing. It uses your traffic token and, where that is missing or may not read the workflow runs, the job's token; in a private repository, add `actions: read` to the workflow's `permissions`.

**Texts for the two Metrics you add yourself.** Paste these as Description and under "How is it calculated".

*CI checkouts* (`github-ci-checkouts`)

> How often your own workflows checked out the repository that day.
>
> Counted: successful steps with "checkout" in their name, in all jobs and attempts of runs created that day (UTC); clean-up steps left out. A checkout under another step name is missed. Sent from the next day, for the last two days where empty (up to three with history), and not read again, so steps still running then are missed. One call per run: at most 2,000 per Feed run with the traffic token, 500 with the job's token. A day needing more, or with over 999 runs, sends nothing. A private repository may need read permission for actions for the job's token. Sent by the GitHub Feed in your repository: daily, at releases and when you start it.

*GitHub clones outside our CI (estimate)* (`github-clones-outside-our-ci-estimate`)

> Estimated clones of the repository that did not come from your own workflows: clones minus CI checkouts.
>
> Calculated by Ziffr per day: GitHub clones minus CI checkouts. An estimate, not a count of outside people. GitHub does not say who cloned or what it counts as one clone. The rest includes own computers, servers, bots and mirrors. It is off where a run crosses midnight UTC, and can be below zero. Unique cloners cannot be corrected this way. A day needs both figures.

**Code, issues and pull requests are per week.** GitHub counts its weeks from Sunday; the code figures use the Monday-to-Sunday week that holds six of the seven days. GitHub computes code statistics when asked: when it answers "still computing" (202) the Feed waits a few seconds, tries twice more, and then sends nothing for code that run, never zero. Only the 100 most active committers are in GitHub's statistics. The first-answer and first-review medians need one call per item and cover up to the 150 newest; weeks that reach past that stay empty. Issue and pull request history goes back about a year, at most 1,000 items; a week the Feed cannot see completely stays empty. GitHub keeps no history of what was open, so for a past week the open counts are worked back from today's count and the dates of opening and closing; an issue or pull request that was closed and reopened counts as open all along.

**Builds, health and security.** Workflow runs and deployments are read as far back as GitHub still lists them (workflow runs are kept 90 days unless the repository keeps them longer); a week that starts before the oldest entry GitHub lists stays empty, because it may have expired rather than been quiet, and a repository with none listed sends nothing. The median minutes run from a run's start to its last update, so waiting for an approval or a re-run makes it longer. The community score, the languages and the alerts are GitHub's state now: only today's period gets them and they cannot be filled for earlier weeks. The languages are bytes of code as GitHub counts them, with the language names as Breakdown labels.

**Public copies found.** The Feed takes up to five commits of your default branch (the oldest and four newer ones), asks GitHub's commit search for each and counts the other repositories that hold one, forks left out. Only the number goes to Ziffr; the names are printed to the job's log (`Public copy found: owner/name`). In a public repository that log can be read by others. What it does not find: clones, private copies, copies on other hosts, copies with rewritten history (such as a squashed or fresh first commit), copies GitHub has not indexed, and branches other than the default one. A repository you started from, such as an upstream whose history yours contains, is counted too. A copy is not necessarily misuse. In a private repository the expected number is 0; anything found means its code is public somewhere. When GitHub cannot be read, answers incompletely, matches more than 100 repositories for one commit, or does not yet find a public repository's own commits, nothing is sent, never zero.

**Security is off by default.** Open dependency alerts are sent only when you set `ZIFFR_GITHUB_SECURITY=1` (in the workflow file: the variable `ZIFFR_SECURITY`), because a shared dashboard would show them to everyone who sees that Metric, and an open alert is a list of weak spots. Do not create the Metric in a Workspace whose dashboards are shared more widely than the people who should know. It needs the token of your own (`ZIFFR_GITHUB_TRAFFIC_TOKEN`) with read access to Dependabot alerts added (fine-grained), or the `security_events` scope (classic). Checked against GitHub's documentation, not against a live run: the Action's built-in token cannot read dependency alerts, since its permission list has no Dependabot alerts entry (its `security-events: read` covers code scanning alerts only, which this Feed does not read). Without the switch the Feed makes no alert call. With the switch but without a token that may read them, one line says why and nothing is sent, never zero. Over 1,000 open alerts the count would be wrong, so nothing is sent.

**Limits.** The Feed reads GitHub's rate-limit headers and stops, with one line, when few calls are left; the next run continues. It sends at most 500 values in a batch (the Feed runner splits larger runs), and a first run with `--backfill 52` for weekly figures stays far below Ziffr's 10,000 values a day.

**Absent is absent.** A figure GitHub does not give (for example no access, or history that does not reach back far enough) sends nothing for that period. It is never recorded as zero.

Draft releases are left out. Every file of every other release is counted.

## Image pulls are not included

Pulls of the image `ghcr.io/ziffr/ziffr` are not here. GitHub's API shows a package's pull count only to someone signed in with access to it, never publicly, so no Feed without a secret can read it. The number appears on the package's page on GitHub for people who maintain it.

## Related

- [Feeds](feeds.md)
- [Usage](usage.md): how Installations are counted
