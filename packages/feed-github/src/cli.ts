#!/usr/bin/env node
// The `ziffr-feed-github` command (spec 0031, GLOSSARY: Feed): `ziffr-feed-github run [--dry-run]` reads a repository's
// release downloads, stars, forks, watchers, releases, traffic (with a token of the developer's own), code, issues, pull requests, builds, health, public copies of its commits and, when switched on, dependency alerts and sends them with a Feed Key. Off while the Feed Key is missing: it says
// so, sends nothing and exits 0, so a scheduled job stays green. Exits 1 when GitHub could not be read or Ziffr
// refused a value, so the scheduler notices.
import { parseArgs, printReport, runAsCommand, runFeed, summary } from "@ziffr/feed-kit";
import { githubCaller, githubFeed, githubReader, settingsFrom } from "./index.js";
import { githubExtras } from "./more.js";

const HELP = `Usage: ziffr-feed-github run [--backfill N] [--dry-run] [--json]

  --backfill N   Also fill the N days before today that have no value yet, from the history GitHub still offers.
                 Views, visitors and clones arrive two days later.
  --dry-run      Read GitHub and show what would be sent; send nothing.
  --json         Print the whole report as JSON.

Settings: ZIFFR_GITHUB_FEED_KEY (without it nothing runs), ZIFFR_GITHUB_FEED_URL (where the Workspace runs),
GITHUB_REPOSITORY (set by GitHub Actions; the repository the Action runs in) or ZIFFR_GITHUB_REPO (owner/name)
GITHUB_TOKEN (optional, lifts GitHub's rate limit) and ZIFFR_GITHUB_TRAFFIC_TOKEN (optional: your own read-only token;
without it the traffic figures send nothing and everything else still arrives), and ZIFFR_GITHUB_SECURITY=1 (optional:
also send the open dependency alerts; needs that token to read Dependabot alerts too).
ZIFFR_GITHUB_MAIN_WORKFLOW (optional, a file name such as ci.yml: its pass rate and median minutes per day) and
ZIFFR_GITHUB_FEEDBACK_LABEL (optional: issues with this label, counted per day).`;

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  // The kit's parser wants a feed file; this Feed is built in, so a placeholder stands in for it.
  const args = parseArgs([command ?? "", "-", ...rest], HELP);
  const settings = settingsFrom(process.env);
  if (!settings) {
    console.log("GitHub Feed is off: ZIFFR_GITHUB_FEED_KEY is not set (add it as a secret to turn it on). Nothing was sent.");
    return;
  }
  // Read first: a failing GitHub is one message and one exit code, not one failure per Metric.
  const reader = githubReader(settings);
  const { figures } = await reader.read();
  // The history GitHub still offers is read only when a past period asks for it (a run with --backfill).
  const history = {
    stars: async () => (figures.stars === null ? null : reader.starTimes(figures.stars)),
    forks: async () => (figures.forks === null ? null : reader.forkTimes(figures.forks)),
  };
  // Traffic, code, issues and pull requests: each is read only when a Metric asks, and says in one line why it gave nothing.
  const extras = githubExtras(reader.caller, settings, { log: (line) => console.error(line), checkoutCaller: githubCaller(settings) });
  const report = await runFeed(githubFeed(async () => figures, history, extras), { url: settings.feedUrl, feedKey: settings.feedKey, dryRun: args.dryRun, backfill: args.backfill, log: (line) => console.error(line) });
  printReport(report, args, summary);
}

// Run only as the command, not when a test imports it.
runAsCommand(import.meta.url, main);
