// Counts how often our CI checked out this repository on each day and sends it to the Metric "CI checkouts" through the
// dogfood Feed (GLOSSARY: Feed). GitHub counts each checkout as a clone, so the calculated Metric "clones outside our CI"
// subtracts this from the traffic figure. It is an estimate: GitHub does not say what it counts as one clone.
// Run with node; `--count 2026-12-28 …` only prints the counts of those days and sends nothing.
import { pathToFileURL } from "node:url";

const SLUG = "ci-checkouts";
const API = "https://api.github.com";

/** The successful checkout steps in a list of jobs; a job repeated by a re-run that did not run it again counts once. */
export function countCheckouts(jobs) {
  const seen = new Set();
  let n = 0;
  for (const job of jobs) {
    const key = `${job.run_id}|${job.name}|${job.started_at}`;
    if (seen.has(key)) continue;
    seen.add(key);
    n += (job.steps ?? []).filter((s) => s.conclusion === "success" && /checkout/i.test(s.name) && !/^post /i.test(s.name)).length;
  }
  return n;
}

/** Every row of a paged list; any answer that is not OK is an error, so a partial count is never sent. */
async function all(path, key, token) {
  const rows = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${API}${path}&per_page=100&page=${page}`, { headers: { accept: "application/vnd.github+json", ...(token ? { authorization: `Bearer ${token}` } : {}) } });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${path}`);
    const body = await res.json();
    // GitHub lists at most 1,000 runs for one search.
    if (body.total_count > 1000 && key === "workflow_runs") throw new Error(`${body.total_count} runs, more than GitHub lists`);
    rows.push(...body[key]);
    if (body[key].length < 100) return rows;
  }
}

/** The checkouts of the runs started on one UTC day. */
async function checkoutsOn(day, repo, token) {
  const jobs = [];
  for (const run of await all(`/repos/${repo}/actions/runs?created=${day}`, "workflow_runs", token)) {
    jobs.push(...(await all(`/repos/${repo}/actions/runs/${run.id}/jobs?filter=all`, "jobs", token)));
  }
  return countCheckouts(jobs);
}

async function main() {
  const { GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token, ZIFFR_GITHUB_FEED_KEY: feedKey, ZIFFR_GITHUB_FEED_URL: url } = process.env;
  if (!repo) throw new Error("Set GITHUB_REPOSITORY (owner/name).");
  const [flag, ...days] = process.argv.slice(2);
  if (flag === "--count") {
    for (const day of days) console.log(`${day} ${await checkoutsOn(day, repo, token)}`);
    return;
  }
  if (!feedKey) return console.log("ZIFFR_GITHUB_FEED_KEY is not set: nothing was sent.");
  const { runFeed, summary } = await import("../../packages/feed-kit/src/index.ts");
  // Today is still running, and a day once recorded is not asked for again, so only finished days are counted.
  const fetchDay = ({ period, current }) => (current ? null : checkoutsOn(period, repo, token));
  const report = await runFeed(
    { name: "CI checkouts", metrics: { [SLUG]: { fetch: fetchDay } } },
    { url, feedKey, backfill: 2, concurrency: 1, log: (line) => console.error(line) },
  );
  console.log(summary(report));
  if (report.failed.length || report.counts.refused) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
