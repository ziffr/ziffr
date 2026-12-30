# @ziffr/feed-github

The GitHub Feed for [Ziffr](https://github.com/ziffr/ziffr): reads a repository's release downloads (by release and file), releases published, stars, forks and watchers, and with a token of your own the traffic (views, visitors, clones, top sites and pages), plus code, issues, pull requests, builds (workflow runs, failures, deployments) and health (community score, code by language) per week, how many other public repositories hold its commits, and open dependency alerts only when you switch them on (`ZIFFR_GITHUB_SECURITY=1`, with that token also allowed to read Dependabot alerts), from GitHub's API and sends them with a Feed Key into a Workspace, as Metrics. It runs as a GitHub Action in the repository it counts. Built on [`@ziffr/feed-kit`](../feed-kit/README.md). MIT licensed, Node 20 or later.

The download counts are requests GitHub served for release assets, bots and retries included. They are not running Installations. Setup, the Metrics and what GitHub does not offer: [GitHub Feed guide](../../docs/guides/github-feed.md).

```sh skip="needs a Feed Key and reaches GitHub"
export ZIFFR_GITHUB_FEED_KEY=zk_...                    # Connections → Coming in → Feeds, in the Workspace that holds the numbers
export ZIFFR_GITHUB_FEED_URL=https://app.ziffr.net     # where that Workspace runs
export ZIFFR_GITHUB_REPO=owner/name                    # outside an Action; inside one GITHUB_REPOSITORY is used
ziffr-feed-github run --dry-run                        # shows what it would send
```

It is off while the Feed Key is missing: it says so, sends nothing and exits 0. `GITHUB_TOKEN` is optional and lifts GitHub's rate limit. `ZIFFR_GITHUB_TRAFFIC_TOKEN` is your own read-only token for traffic (the built-in one cannot read it); without it the traffic figures send nothing and the rest still arrives. The Feed stops politely when GitHub's rate limit is nearly used up. `ZIFFR_GITHUB_MAIN_WORKFLOW` (such as `ci.yml`) adds that workflow's pass rate and median minutes per day, and `ZIFFR_GITHUB_FEEDBACK_LABEL` counts the issues with that label per day. `--backfill N` also fills earlier days where GitHub's history allows. A figure GitHub does not give is sent as nothing, never as zero.
