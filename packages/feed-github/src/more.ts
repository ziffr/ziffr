// The GitHub Feed's traffic, code, issue and pull request figures (spec 0096, GLOSSARY: Feed, Breakdown, Period). Counts
// only: the logins and names GitHub returns are used on the spot (to tell the opener from an answer) and never kept in
// a figure or a label. Absent is absent: what GitHub will not give, has not computed yet, or no longer lists for a
// period is sent as nothing, never as zero. Every GitHub answer is untrusted: shapes, sizes and label lengths are
// checked, and one malformed row makes the whole figure absent rather than wrong. The traffic token is used for the
// traffic calls, the opt-in dependency alerts and the CI checkouts count (workflow runs and their jobs, with the job's
// token where it may not read those), sent to api.github.com alone and never put into a message.
import type { BreakdownRow, FetchResult, MetricSource } from "@ziffr/feed-kit";
import { METRICS, type GithubCaller, type GithubSettings } from "./index.js";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** Most Breakdown rows and rows of any list we keep. */
const MAX_ROWS = 100;
/** How far back history goes (about a year), so a run never asks for more than Ziffr's daily limit allows. */
const HISTORY_DAYS = 366;
/** The most pages (of 100) of issues or pull requests, and the most single issues or pull requests looked up for an answer. */
const MAX_PAGES = 10;
const MAX_LOOKUPS = 150;

const count = (x: unknown): number | null => (typeof x === "number" && Number.isInteger(x) && x >= 0 ? x : null);
const time = (x: unknown): number | null => {
  const t = typeof x === "string" ? Date.parse(x) : NaN;
  return Number.isFinite(t) ? t : null;
};
const rec = (x: unknown): Record<string, unknown> => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const startOf = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** The median of numbers, rounded to a tenth; null for none. */
export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return Math.round(((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 10)) / 10;
}

/** One day's traffic counts. */
export type TrafficDay = { count: number; uniques: number };
/** The traffic GitHub still has: the last 14 days per day, and the top referring sites and pages of those 14 days. Each
 * part is null when it could not be read. */
type Traffic = {
  views: Map<string, TrafficDay> | null;
  clones: Map<string, TrafficDay> | null;
  referrers: BreakdownRow[] | null;
  pages: BreakdownRow[] | null;
  /** The first day GitHub's window covers (YYYY-MM-DD); the window ends today. */
  fromDay: string;
};

/** Maps GitHub's views or clones answer to days; null when any row is not as expected. */
export function parseDaily(body: unknown, key: "views" | "clones"): Map<string, TrafficDay> | null {
  const rows = rec(body)[key];
  if (!Array.isArray(rows) || rows.length > 100) return null;
  const out = new Map<string, TrafficDay>();
  for (const r of rows) {
    const t = time(rec(r).timestamp);
    const c = count(rec(r).count);
    const u = count(rec(r).uniques);
    if (t === null || c === null || u === null) return null;
    out.set(day(t), { count: c, uniques: u });
  }
  return out;
}

/** Maps a top-referrers or top-pages answer to Breakdown rows (label cut to 200 characters, the page's title is not used);
 * null when any row is not as expected. */
export function parseTop(body: unknown, labelKey: "referrer" | "path"): BreakdownRow[] | null {
  if (!Array.isArray(body) || body.length > 1000) return null;
  const rows: BreakdownRow[] = [];
  for (const r of body) {
    const label = rec(r)[labelKey];
    const c = count(rec(r).count);
    if (typeof label !== "string" || !label.trim() || c === null) return null;
    rows.push({ label: label.slice(0, 200), value: c });
  }
  return rows.slice(0, MAX_ROWS);
}

/** One issue or pull request, with only what the figures need. */
export type Item = {
  number: number;
  created: number;
  updated: number;
  closed: number | null;
  merged: number | null;
  /** Who opened it, for telling an answer from the opener's own comment; never leaves this file. */
  author: string;
  comments: number;
  /** When the first answer or review came: a time, null for none, undefined for not looked up. */
  first: number | null | undefined;
};
/** Issues or pull requests with how far back the list is complete. */
type Activity = {
  items: Item[];
  /** Everything touched at or after this time (ms) is in the list; -Infinity when the list is all there is. */
  coveredFrom: number;
  /** Looks up the first answers or reviews (a call each, the newest first, within a cap). Never throws. */
  resolveFirst: () => Promise<void>;
};

/** One finished workflow run, with only what the figures need. */
type Run = { created: number; conclusion: string | null; minutes: number | null };
/** Runs or deployments (their creation times, newest first) with how far back GitHub's list reaches. */
type Listed<T> = { items: T[]; oldest: number };

/** What the Feed can be given beyond the repository itself: each loader returns null (after saying why) when it could not read. */
export type Extras = {
  traffic?: () => Promise<Traffic | null>;
  /** Per Monday (YYYY-MM-DD): commits, lines added, lines removed, active contributors. */
  code?: () => Promise<Map<string, { commits: number; added: number; removed: number; contributors: number }> | null>;
  issues?: () => Promise<Activity | null>;
  pulls?: () => Promise<Activity | null>;
  /** How many issues or pull requests are open now. */
  openNow?: (kind: "issue" | "pr") => Promise<number | null>;
  /** Finished workflow runs GitHub still lists. */
  runs?: () => Promise<Listed<Run> | null>;
  /** When each deployment was created. */
  deployments?: () => Promise<Listed<number> | null>;
  /** The community profile score (0-100), as of now. */
  health?: () => Promise<number | null>;
  /** Bytes of code per language, as of now. */
  languages?: () => Promise<BreakdownRow[] | null>;
  /** Open dependency alerts, as of now; only given when the developer switched it on. */
  alerts?: () => Promise<number | null>;
  /** Successful checkout steps in the workflow runs started on one day (YYYY-MM-DD). */
  checkouts?: (day: string) => Promise<number | null>;
  /** How many other public repositories hold commits of this one, as of now. */
  publicCopies?: () => Promise<number | null>;
  /** The main workflow's finished runs started on one day (YYYY-MM-DD); only given when a workflow is named. */
  mainRuns?: (day: string) => Promise<Run[] | null>;
  /** When each issue with the Feedback label was made; only given when a label is named. */
  feedback?: () => Promise<{ times: number[]; coveredFrom: number } | null>;
  /** The clock, for tests. */
  now?: () => number;
};

/** How many finished days back the checkouts are counted. */
const CHECKOUT_DAYS = 3;
/** Most GitHub calls one run spends on checkouts with the traffic token (5,000 an hour): a call per workflow run, plus pages. */
const MAX_CHECKOUT_CALLS = 2000;
/** The same with only the job's token (1,000 an hour), which leaves room for the other figures. */
const MAX_JOB_TOKEN_CHECKOUT_CALLS = 500;

/** How long GitHub keeps workflow runs unless the repository says otherwise: older days are not asked for. */
const RUN_DAYS = 90;

/** The Metrics for traffic, code, issues and pull requests, from loaders that read GitHub at most once each. */
export function extraMetrics(extras: Extras): Record<string, MetricSource> {
  const now = extras.now ?? Date.now;
  const lazy = <T>(f: (() => Promise<T | null>) | undefined) => {
    let p: Promise<T | null> | null = null;
    return () => (p ??= f ? f().catch(() => null) : Promise.resolve(null));
  };
  const traffic = lazy(extras.traffic);
  const code = lazy(extras.code);
  const issues = lazy(extras.issues);
  const pulls = lazy(extras.pulls);
  const runs = lazy(extras.runs);
  const deployments = lazy(extras.deployments);
  const floor = () => now() - HISTORY_DAYS * DAY_MS;

  /** The first day of the UTC day `ago` days before today. */
  const utcDay = (ago: number) => day(now() - ago * DAY_MS);
  const daily = (pick: (t: Traffic) => Map<string, TrafficDay> | null, field: "count" | "uniques"): MetricSource => ({
    // GitHub finishes a day's figures late and a recorded day is not asked for again: only days two days old.
    settle: 2,
    lookBack: 3,
    fetch: async ({ period }) => {
      // By GitHub's days (UTC) too: the Workspace's clock may be ahead.
      if (period >= utcDay(1)) return null;
      const t = await traffic();
      const m = t && pick(t);
      // GitHub leaves days without traffic out of its answer: inside the 14-day window that means none; outside, unknown.
      if (!m || period < t.fromDay) return null;
      return m.get(period)?.[field] ?? 0;
    },
  });
  // Only finished days (a recorded day is not asked for again), and only the last few: a busy day is hundreds of calls.
  const checkouts: MetricSource = {
    // Today is not over, so from yesterday.
    settle: 1,
    lookBack: 2,
    fetch: async ({ period }) => {
      if (period >= utcDay(0) || !extras.checkouts || startOf(period) < now() - (CHECKOUT_DAYS + 1) * DAY_MS) return null;
      return extras.checkouts(period).catch(() => null);
    },
  };
  const top = (pick: (t: Traffic) => BreakdownRow[] | null): MetricSource => ({
    // The top lists cover the last 14 days as of now and have no history: only today's period gets them.
    fetch: async ({ current }): Promise<FetchResult> => {
      const t = await traffic();
      const rows = t && pick(t);
      if (!current || !rows) return null;
      return { value: rows.reduce((s, r) => s + r.value, 0), breakdown: rows };
    },
  });
  const codeFigure = (field: "commits" | "added" | "removed" | "contributors"): MetricSource => ({
    fetch: async ({ period }) => {
      const c = await code();
      if (!c || startOf(period) < floor()) return null;
      return c.get(period)?.[field] ?? null;
    },
  });
  const inRange = (t: number | null, s: number, e: number) => t !== null && t >= s && t < e;
  const known = (a: Activity | null, s: number): a is Activity => a !== null && s >= a.coveredFrom && s >= floor();
  const opened = (get: () => Promise<Activity | null>): MetricSource => ({
    fetch: async ({ period, periodEnd }) => {
      const a = await get();
      const s = startOf(period);
      return known(a, s) ? a.items.filter((i) => inRange(i.created, s, startOf(periodEnd))).length : null;
    },
  });
  const ended = (get: () => Promise<Activity | null>, by: "closed" | "merged"): MetricSource => ({
    fetch: async ({ period, periodEnd }) => {
      const a = await get();
      const s = startOf(period);
      return known(a, s) ? a.items.filter((i) => inRange(i[by], s, startOf(periodEnd))).length : null;
    },
  });
  const openNow = {
    issue: lazy(async () => (extras.openNow ? extras.openNow("issue").catch(() => null) : null)),
    pr: lazy(async () => (extras.openNow ? extras.openNow("pr").catch(() => null) : null)),
  };
  // GitHub keeps no history of what was open, so a past week is worked back from today's count: less what was opened
  // since and is still open, plus what was open then and has closed since. A reopened item counts as open throughout.
  const openAt = (kind: "issue" | "pr", list: () => Promise<Activity | null>): MetricSource => ({
    fetch: async ({ period, periodEnd, current }) => {
      if (current) return openNow[kind]();
      const s = startOf(period);
      const e = startOf(periodEnd);
      const a = await list();
      if (!known(a, s)) return null;
      const total = await openNow[kind]();
      if (total === null) return null;
      const since = a.items.filter((i) => i.created >= e && i.closed === null).length;
      const closedSince = a.items.filter((i) => i.created < e && i.closed !== null && i.closed >= e).length;
      const open = total - since + closedSince;
      // A list and a count that disagree give nothing rather than a number below zero.
      return open < 0 ? null : open;
    },
  });
  const toEnd = (get: () => Promise<Activity | null>, by: "closed" | "merged"): MetricSource => ({
    fetch: async ({ period, periodEnd }) => {
      const a = await get();
      const s = startOf(period);
      if (!known(a, s)) return null;
      return median(a.items.filter((i) => inRange(i[by], s, startOf(periodEnd))).map((i) => ((i[by] as number) - i.created) / HOUR_MS));
    },
  });
  const toFirst = (get: () => Promise<Activity | null>): MetricSource => ({
    fetch: async ({ period, periodEnd }) => {
      const a = await get();
      const s = startOf(period);
      if (!known(a, s)) return null;
      await a.resolveFirst();
      const mine = a.items.filter((i) => inRange(i.created, s, startOf(periodEnd)));
      // One that was not looked up (over the cap or out of calls) would bias the median: then the week is unknown.
      if (mine.some((i) => i.first === undefined)) return null;
      return median(mine.flatMap((i) => (i.first === null || i.first === undefined ? [] : [Math.max(i.first - i.created, 0) / HOUR_MS])));
    },
  });

  // A week is known only when it starts after the oldest entry GitHub lists: older weeks may have expired, not been empty.
  const listedWeek = <T>(l: Listed<T> | null, s: number): l is Listed<T> => l !== null && s > l.oldest && s >= floor();
  const runsIn = async (period: string, periodEnd: string) => {
    const l = await runs();
    const s = startOf(period);
    return listedWeek(l, s) ? l.items.filter((r) => inRange(r.created, s, startOf(periodEnd))) : null;
  };
  const runFigure = (pick: (rs: Run[]) => number | null): MetricSource => ({
    fetch: async ({ period, periodEnd }) => {
      const rs = await runsIn(period, periodEnd);
      return rs && pick(rs);
    },
  });
  const FAILED = ["failure", "timed_out", "startup_failure"];
  // Cancelled, skipped and neutral runs are neither a pass nor a failure: the share is of the runs that were one or the other.
  const failedShare = (rs: Run[]) => {
    const failed = rs.filter((r) => r.conclusion !== null && FAILED.includes(r.conclusion)).length;
    const decided = failed + rs.filter((r) => r.conclusion === "success").length;
    return decided ? Math.round((failed / decided) * 1000) / 10 : null;
  };
  const deployed: MetricSource = {
    fetch: async ({ period, periodEnd }) => {
      const l = await deployments();
      const s = startOf(period);
      return listedWeek(l, s) ? l.items.filter((t) => inRange(t, s, startOf(periodEnd))).length : null;
    },
  };
  // The main workflow, by GitHub's (UTC) days: only finished days, since a recorded day is not asked for again.
  const byDay = new Map<string, Promise<Run[] | null>>();
  const mainFigure = (pick: (rs: Run[]) => number | null): MetricSource => ({
    settle: 1,
    lookBack: 3,
    fetch: async ({ period }) => {
      if (period >= utcDay(0) || startOf(period) < now() - RUN_DAYS * DAY_MS) return null;
      let p = byDay.get(period);
      if (!p) byDay.set(period, (p = extras.mainRuns!(period).catch(() => null)));
      const rs = await p;
      return rs && pick(rs);
    },
  });
  // A run that was cancelled or skipped did not do the work, so its duration would mislead.
  const decidedMinutes = (rs: Run[]) => median(rs.flatMap((r) => (r.minutes === null || (r.conclusion !== "success" && !FAILED.includes(r.conclusion ?? "")) ? [] : [r.minutes])));
  const passRate = (rs: Run[]) => {
    const failed = failedShare(rs);
    return failed === null ? null : Math.round((100 - failed) * 10) / 10;
  };
  const feedback = lazy(extras.feedback);
  const filed: MetricSource = {
    settle: 1,
    lookBack: 3,
    fetch: async ({ period }) => {
      const s = startOf(period);
      if (period >= utcDay(0) || s < floor()) return null;
      const f = await feedback();
      // A day without an issue had none filed; a day the list does not reach is unknown.
      return f && s >= f.coveredFrom ? f.times.filter((t) => inRange(t, s, s + DAY_MS)).length : null;
    },
  };

  // Health, languages and alerts are GitHub's state now and have no history: only today's period gets them.
  const nowOnly = (get: () => Promise<number | null>): MetricSource => ({ fetch: async ({ current }) => (current ? get().catch(() => null) : null) });
  const languages: MetricSource = {
    fetch: async ({ current }): Promise<FetchResult> => {
      const rows = current && extras.languages ? await extras.languages().catch(() => null) : null;
      return rows ? { value: rows.reduce((t, r) => t + r.value, 0), breakdown: rows } : null;
    },
  };

  return {
    [METRICS.workflowRuns.slug]: runFigure((rs) => rs.length),
    [METRICS.failedRunShare.slug]: runFigure(failedShare),
    [METRICS.runMinutes.slug]: runFigure((rs) => median(rs.flatMap((r) => (r.minutes === null ? [] : [r.minutes])))),
    [METRICS.deployments.slug]: deployed,
    ...(extras.mainRuns ? { [METRICS.mainPassRate.slug]: mainFigure(passRate), [METRICS.mainMinutes.slug]: mainFigure(decidedMinutes) } : {}),
    ...(extras.feedback ? { [METRICS.feedbackIssues.slug]: filed } : {}),
    [METRICS.communityHealth.slug]: nowOnly(async () => (extras.health ? extras.health() : null)),
    [METRICS.codeLanguages.slug]: languages,
    // Absent unless the developer switched alerts on: then there is no loader and nothing is sent.
    ...(extras.alerts ? { [METRICS.dependencyAlerts.slug]: nowOnly(extras.alerts) } : {}),
    [METRICS.views.slug]: daily((t) => t.views, "count"),
    [METRICS.uniqueVisitors.slug]: daily((t) => t.views, "uniques"),
    [METRICS.clones.slug]: daily((t) => t.clones, "count"),
    [METRICS.uniqueCloners.slug]: daily((t) => t.clones, "uniques"),
    [METRICS.topReferrers.slug]: top((t) => t.referrers),
    [METRICS.topPages.slug]: top((t) => t.pages),
    [METRICS.commits.slug]: codeFigure("commits"),
    [METRICS.linesAdded.slug]: codeFigure("added"),
    [METRICS.linesRemoved.slug]: codeFigure("removed"),
    [METRICS.activeContributors.slug]: codeFigure("contributors"),
    [METRICS.issuesOpened.slug]: opened(issues),
    [METRICS.issuesClosed.slug]: ended(issues, "closed"),
    [METRICS.issuesOpen.slug]: openAt("issue", issues),
    [METRICS.issueFirstAnswerHours.slug]: toFirst(issues),
    [METRICS.issueCloseHours.slug]: toEnd(issues, "closed"),
    [METRICS.prsOpened.slug]: opened(pulls),
    [METRICS.prsMerged.slug]: ended(pulls, "merged"),
    [METRICS.prsOpen.slug]: openAt("pr", pulls),
    [METRICS.prFirstReviewHours.slug]: toFirst(pulls),
    [METRICS.prMergeHours.slug]: toEnd(pulls, "merged"),
    // Last: its searches count against GitHub's small search limit, and a stop there must not starve the other figures.
    [METRICS.publicCopies.slug]: nowOnly(async () => (extras.publicCopies ? extras.publicCopies() : null)),
    // Very last: a call per workflow run.
    [METRICS.ciCheckouts.slug]: checkouts,
  };
}

/** Parses a list of issues or pull requests; null when any row is not as expected. Rows that are pull requests in an
 * issue list are left out. */
export function parseItems(rows: unknown[], kind: "issue" | "pr"): Item[] | null {
  const out: Item[] = [];
  for (const raw of rows) {
    const r = rec(raw);
    if (kind === "issue" && r.pull_request !== undefined) continue;
    const number = count(r.number);
    const created = time(r.created_at);
    const updated = time(r.updated_at);
    const author = rec(r.user).login;
    if (number === null || created === null || updated === null || typeof author !== "string") return null;
    const closed = r.closed_at == null ? null : time(r.closed_at);
    const merged = r.merged_at == null ? null : time(r.merged_at);
    if ((r.closed_at != null && closed === null) || (r.merged_at != null && merged === null)) return null;
    const comments = kind === "issue" ? count(r.comments) : 0;
    if (comments === null) return null;
    out.push({ number, created, updated, closed, merged, author, comments, first: kind === "issue" && comments === 0 ? null : undefined });
  }
  return out;
}

/** Sums GitHub's contributor statistics per week without keeping who wrote what. GitHub's weeks start on Sunday; each
 * is counted for the Monday-to-Sunday week that holds six of its seven days, the one starting the next day. Null when the
 * answer is not as expected. */
export function parseCode(body: unknown): Map<string, { commits: number; added: number; removed: number; contributors: number }> | null {
  if (!Array.isArray(body) || body.length > 1000) return null;
  const out = new Map<string, { commits: number; added: number; removed: number; contributors: number }>();
  for (const person of body) {
    const weeks = rec(person).weeks;
    if (!Array.isArray(weeks) || weeks.length > 600) return null;
    for (const w of weeks) {
      const start = count(rec(w).w);
      const c = count(rec(w).c);
      const a = count(rec(w).a);
      const d = count(rec(w).d);
      if (start === null || c === null || a === null || d === null) return null;
      const monday = day(start * 1000 + DAY_MS);
      const row = out.get(monday) ?? { commits: 0, added: 0, removed: 0, contributors: 0 };
      row.commits += c;
      row.added += a;
      row.removed += d;
      if (c > 0) row.contributors += 1;
      out.set(monday, row);
    }
  }
  return out;
}

/** Maps a workflow runs answer to runs; null when any row is not as expected. Minutes are from the run's start to its last
 * update (re-runs and waiting for approval make that longer than the work itself). */
export function parseRuns(body: unknown): Run[] | null {
  const rows = rec(body).workflow_runs;
  if (!Array.isArray(rows) || rows.length > 100) return null;
  const out: Run[] = [];
  for (const raw of rows) {
    const r = rec(raw);
    const created = time(r.created_at);
    const updated = time(r.updated_at);
    const started = r.run_started_at == null ? null : time(r.run_started_at);
    if (created === null || updated === null || (r.run_started_at != null && started === null)) return null;
    if (r.conclusion != null && typeof r.conclusion !== "string") return null;
    out.push({ created, conclusion: (r.conclusion as string | null | undefined) ?? null, minutes: started === null || updated < started ? null : (updated - started) / 60_000 });
  }
  return out;
}

/** Maps a deployments answer to creation times; null when any row is not as expected. */
export function parseDeployments(body: unknown): number[] | null {
  if (!Array.isArray(body) || body.length > 100) return null;
  const out: number[] = [];
  for (const r of body) {
    const t = time(rec(r).created_at);
    if (t === null) return null;
    out.push(t);
  }
  return out;
}

/** The successful checkout steps in a list of jobs (their clean-up steps left out). A job that a re-run did not run
 * again is listed again with the same start, and counts once. */
export function countCheckouts(jobs: unknown[]): number {
  const seen = new Set<string>();
  let n = 0;
  for (const raw of jobs) {
    const job = rec(raw);
    const key = JSON.stringify([job.run_id, job.name, job.started_at]);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const s of Array.isArray(job.steps) ? job.steps : []) {
      const { name, conclusion } = rec(s);
      if (conclusion === "success" && typeof name === "string" && /checkout/i.test(name) && !/^post /i.test(name)) n++;
    }
  }
  return n;
}

/** The commits searched for copies, as positions in the default branch's list (1 is the newest, `total` the oldest): the
 * oldest, which a copy of any later time holds, and four newer ones. At most five. */
export function samplePositions(total: number): number[] {
  return [...new Set([1, 0.75, 0.5, 0.25, 0.1].map((f) => Math.max(Math.ceil(total * f), 1)))];
}

/** A repository name made of GitHub's name characters only, so it is safe to print into an Action's log. */
const FULL_NAME = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;

/** Maps a commit search answer to the repositories in it; null when it is not as expected, incomplete, or has more
 * matches than the one page read. */
export function parseCommitSearch(body: unknown): { name: string; fork: boolean; isPrivate: boolean }[] | null {
  const { items, incomplete_results: incomplete, total_count: total } = rec(body);
  const all = count(total);
  if (incomplete !== false || !Array.isArray(items) || items.length > 100 || all === null || all > items.length) return null;
  const out: { name: string; fork: boolean; isPrivate: boolean }[] = [];
  for (const item of items) {
    const r = rec(rec(item).repository);
    if (typeof r.full_name !== "string" || !FULL_NAME.test(r.full_name) || typeof r.fork !== "boolean" || typeof r.private !== "boolean") return null;
    out.push({ name: r.full_name, fork: r.fork, isPrivate: r.private });
  }
  return out;
}

/** Maps the languages answer (bytes per language) to Breakdown rows, the biggest first, label cut to 200 characters; null
 * when it is not as expected or empty. */
export function parseLanguages(body: unknown): BreakdownRow[] | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const rows: BreakdownRow[] = [];
  for (const [name, bytes] of Object.entries(body)) {
    const n = count(bytes);
    if (!name.trim() || n === null) return null;
    rows.push({ label: name.slice(0, 200), value: n });
  }
  rows.sort((a, b) => b.value - a.value);
  return rows.length && rows.length <= 1000 ? rows.slice(0, MAX_ROWS) : null;
}

/** Reads traffic, code, issues and pull requests from GitHub. Each loader says in one line why it gave nothing, through
 * `log`, and returns null; the Feed's other figures are not affected. The checkouts have a caller of their own
 * (`checkoutCaller`), so its rate-limit stop does not stop the others. */
export function githubExtras(caller: GithubCaller, settings: Pick<GithubSettings, "repo" | "trafficToken" | "securityAlerts" | "mainWorkflow" | "feedbackLabel">, options: { log?: (line: string) => void; wait?: (ms: number) => Promise<void>; now?: () => number; checkoutCaller?: GithubCaller } = {}): Extras {
  const log = options.log ?? (() => {});
  const wait = options.wait ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = options.now ?? Date.now;
  const why = (e: unknown) => (e instanceof Error ? e.message : "it failed");

  async function traffic(): Promise<Traffic | null> {
    if (!settings.trafficToken) {
      log("GitHub traffic needs your own read-only token: set ZIFFR_GITHUB_TRAFFIC_TOKEN (the Action's built-in token cannot read it). Views, visitors, clones, top sites and top pages send nothing; everything else still arrives.");
      return null;
    }
    const part = async <T>(path: string, parse: (b: unknown) => T | null): Promise<T | null> => {
      try {
        return parse((await caller.get(path, { token: settings.trafficToken })).body);
      } catch (e) {
        if ((e as { status?: number }).status === 403 || (e as { status?: number }).status === 404) throw new Error("GitHub would not give the traffic: the token needs read access to the repository's Administration (fine-grained) or the repo scope (classic), and must belong to someone who can push.");
        throw e;
      }
    };
    try {
      const views = await part("/traffic/views?per=day", (b) => parseDaily(b, "views"));
      const clones = await part("/traffic/clones?per=day", (b) => parseDaily(b, "clones"));
      const referrers = await part("/traffic/popular/referrers", (b) => parseTop(b, "referrer"));
      const pages = await part("/traffic/popular/paths", (b) => parseTop(b, "path"));
      return { views, clones, referrers, pages, fromDay: day(now() - 13 * DAY_MS) };
    } catch (e) {
      log(`GitHub traffic: ${why(e)} Nothing is sent for traffic.`);
      return null;
    }
  }

  const checkoutCaller = options.checkoutCaller ?? caller;
  let checkoutCalls = 0;
  // The traffic token allows many more calls than the job's, but a fine-grained one with Administration alone may not
  // read the Actions of a private repository: then the job's token (the caller's own) is used from there on.
  let ownToken = Boolean(settings.trafficToken);
  async function actions(path: string): Promise<unknown> {
    const spend = () => {
      // The token in use decides, so a refused traffic token leaves the job's lower cap.
      const cap = ownToken ? MAX_CHECKOUT_CALLS : MAX_JOB_TOKEN_CHECKOUT_CALLS;
      if (++checkoutCalls > cap) throw new Error(`This run's ${cap} calls for checkouts are used up.`);
    };
    if (ownToken) {
      spend();
      try {
        return (await checkoutCaller.get(path, { token: settings.trafficToken })).body;
      } catch (e) {
        const status = (e as { status?: number }).status;
        if (status !== 403 && status !== 404) throw e;
        ownToken = false;
      }
    }
    spend();
    return (await checkoutCaller.get(path)).body;
  }

  /** Every row of a paged list of Actions. */
  async function paged(path: string, key: "workflow_runs" | "jobs"): Promise<unknown[]> {
    const rows: unknown[] = [];
    for (let page = 1; page <= 10; page++) {
      const got = rec(await actions(`${path}&per_page=100&page=${page}`))[key];
      if (!Array.isArray(got) || got.length > 100) throw new Error("GitHub's answer is not as expected.");
      rows.push(...got);
      if (got.length < 100) return rows;
    }
    // GitHub lists at most 1,000; a count that may be cut short is not a count.
    throw new Error("GitHub lists only the first 1,000.");
  }

  // One day after the other, so the oldest empty day gets the calls first.
  let counting: Promise<unknown> = Promise.resolve();
  function checkouts(on: string): Promise<number | null> {
    const next = counting.then(() => countDay(on));
    counting = next;
    return next;
  }

  async function countDay(on: string): Promise<number | null> {
    try {
      const jobs: unknown[] = [];
      for (const run of await paged(`/actions/runs?created=${on}`, "workflow_runs")) {
        const id = count(rec(run).id);
        if (id === null) throw new Error("GitHub's answer is not as expected.");
        jobs.push(...(await paged(`/actions/runs/${id}/jobs?filter=all`, "jobs")));
      }
      return countCheckouts(jobs);
    } catch (e) {
      log(`CI checkouts ${on}: ${why(e)} Nothing is sent for that day.`);
      return null;
    }
  }

  async function code() {
    try {
      // GitHub computes these statistics on demand: 202 means "come back in a moment". Twice more, then nothing.
      for (let attempt = 0; attempt < 3; attempt++) {
        const { status, body } = await caller.get("/stats/contributors");
        if (status === 200) {
          const parsed = parseCode(body);
          if (!parsed || !parsed.size) log("GitHub gave no code statistics for this repository (it may be empty or very large). Nothing is sent for code.");
          return parsed && parsed.size ? parsed : null;
        }
        if (status === 204) break;
        if (attempt < 2) await wait(3000);
      }
      log("GitHub is still computing the code statistics. Nothing is sent for code this run; the next run asks again.");
      return null;
    } catch (e) {
      log(`GitHub code statistics: ${why(e)} Nothing is sent for code.`);
      return null;
    }
  }

  async function activity(kind: "issue" | "pr"): Promise<Activity | null> {
    const since = now() - HISTORY_DAYS * DAY_MS;
    const items: Item[] = [];
    let coveredFrom = -Infinity;
    try {
      for (let page = 1; page <= MAX_PAGES; page++) {
        const path = kind === "issue" ? `/issues?state=all&sort=updated&direction=desc&since=${new Date(since).toISOString()}&per_page=100&page=${page}` : `/pulls?state=all&sort=updated&direction=desc&per_page=100&page=${page}`;
        const { body } = await caller.get(path);
        if (!Array.isArray(body)) throw new Error("GitHub's answer is not a list.");
        const parsed = parseItems(body, kind);
        if (!parsed) throw new Error("GitHub's answer is not as expected.");
        items.push(...parsed);
        const last = body.length ? time(rec(body[body.length - 1]).updated_at) : null;
        if (body.length < 100 || (last !== null && last < since)) break;
        if (page === MAX_PAGES) coveredFrom = last ?? Infinity;
      }
    } catch (e) {
      log(`GitHub ${kind === "issue" ? "issues" : "pull requests"}: ${why(e)} Nothing is sent for them.`);
      return null;
    }
    let resolved: Promise<void> | null = null;
    const resolveFirst = () =>
      (resolved ??= (async () => {
        const todo = items.filter((i) => i.first === undefined && i.created >= since).sort((a, b) => b.created - a.created).slice(0, MAX_LOOKUPS);
        try {
          for (const i of todo) {
            const path = kind === "issue" ? `/issues/${i.number}/comments?per_page=10` : `/pulls/${i.number}/reviews?per_page=10`;
            const { body } = await caller.get(path);
            if (!Array.isArray(body)) throw new Error("GitHub's answer is not a list.");
            let first: number | null = null;
            for (const row of body) {
              const r = rec(row);
              const who = rec(r.user);
              const t = time(kind === "issue" ? r.created_at : r.submitted_at);
              if (t === null || typeof who.login !== "string") throw new Error("GitHub's answer is not as expected.");
              if (who.login === i.author || who.type === "Bot" || (kind === "pr" && r.state === "PENDING")) continue;
              first = first === null ? t : Math.min(first, t);
            }
            i.first = first;
          }
        } catch (e) {
          log(`GitHub first ${kind === "issue" ? "answers" : "reviews"}: ${why(e)} The median hours to first ${kind === "issue" ? "answer" : "review"} stay empty for weeks not fully read.`);
        }
      })());
    return { items, coveredFrom, resolveFirst };
  }

  async function openNow(kind: "issue" | "pr"): Promise<number | null> {
    try {
      const q = encodeURIComponent(`repo:${settings.repo} type:${kind === "pr" ? "pr" : "issue"} state:open`);
      const total = count(rec((await caller.get(`/search/issues?q=${q}&per_page=1`, { root: true })).body).total_count);
      return total;
    } catch (e) {
      log(`GitHub open ${kind === "issue" ? "issues" : "pull requests"}: ${why(e)} Nothing is sent for it.`);
      return null;
    }
  }

  /** Pages of newest-first entries with a creation time, back to a year or the page cap; null when GitHub would not say. */
  async function listed<T>(what: string, path: string, parse: (b: unknown) => T[] | null, created: (x: T) => number): Promise<Listed<T> | null> {
    const since = now() - HISTORY_DAYS * DAY_MS;
    const items: T[] = [];
    try {
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { body } = await caller.get(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
        const parsed = parse(body);
        if (!parsed) throw new Error("GitHub's answer is not as expected.");
        items.push(...parsed);
        if (parsed.length < 100 || (parsed.length && created(parsed[parsed.length - 1]) < since)) break;
      }
    } catch (e) {
      log(`GitHub ${what}: ${why(e)} Nothing is sent for them.`);
      return null;
    }
    // None listed: GitHub may have expired them or there never were any; either way no week can be said to have had none.
    if (!items.length) {
      log(`GitHub lists no ${what} for this repository. Nothing is sent for them.`);
      return null;
    }
    return { items, oldest: Math.min(...items.map(created)) };
  }

  const runs = () => listed("workflow runs", `/actions/runs?status=completed&created=${encodeURIComponent(`>=${day(now() - HISTORY_DAYS * DAY_MS)}`)}`, parseRuns, (r: Run) => r.created);
  const deployments = () => listed("deployments", "/deployments", parseDeployments, (t: number) => t);

  async function health(): Promise<number | null> {
    try {
      const score = count(rec((await caller.get("/community/profile")).body).health_percentage);
      if (score === null || score > 100) throw new Error("GitHub's answer is not as expected.");
      return score;
    } catch (e) {
      log(`GitHub community profile: ${why(e)} Nothing is sent for it.`);
      return null;
    }
  }

  async function languages(): Promise<BreakdownRow[] | null> {
    try {
      const rows = parseLanguages((await caller.get("/languages")).body);
      if (!rows) log("GitHub gave no usable languages for this repository. Nothing is sent for them.");
      return rows;
    } catch (e) {
      log(`GitHub languages: ${why(e)} Nothing is sent for them.`);
      return null;
    }
  }

  // Commit search knows default branches only. The found names go to the job's log alone; Ziffr gets the number.
  async function publicCopies(): Promise<number | null> {
    const unexpected = () => new Error("GitHub's answer is not as expected.");
    const commitAt = async (position: number) => {
      const got = await caller.get(`/commits?per_page=1&page=${position}`);
      const sha = Array.isArray(got.body) ? rec(got.body[0]).sha : null;
      if (typeof sha !== "string" || !/^[0-9a-f]{40,64}$/.test(sha)) throw unexpected();
      return { sha, link: got.link };
    };
    try {
      const newest = await commitAt(1);
      // With one commit per page, the last page's number is the number of commits. No link header: there is one page.
      let total = 1;
      if (newest.link) {
        const last = Number(/[?&]page=(\d{1,8})>; rel="last"/.exec(newest.link)?.[1]);
        if (!last) throw new Error("GitHub does not say where the oldest commit is.");
        total = last;
      }
      const found = new Map<string, string>();
      let sawItself = false;
      for (const position of samplePositions(total)) {
        const { sha } = position === 1 ? newest : await commitAt(position);
        const repos = parseCommitSearch((await caller.get(`/search/commits?q=hash:${sha}&per_page=100`, { root: true })).body);
        if (!repos) throw new Error("GitHub's search answered incompletely, with too many matches or not as expected.");
        for (const r of repos) {
          if (r.name.toLowerCase() === settings.repo.toLowerCase()) sawItself = true;
          else if (!r.fork && !r.isPrivate) found.set(r.name.toLowerCase(), r.name);
        }
      }
      // A public repository that its own commits do not turn up is not indexed: then "none found" says nothing.
      if (!found.size && !sawItself && rec((await caller.get("")).body).private !== true) throw new Error("GitHub's search does not find this repository's own commits yet.");
      for (const name of found.values()) log(`Public copy found: ${name}`);
      return found.size;
    } catch (e) {
      log(`Public copies: ${why(e)} Nothing is sent for it.`);
      return null;
    }
  }

  async function mainRuns(on: string): Promise<Run[] | null> {
    try {
      const out: Run[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { body } = await caller.get(`/actions/workflows/${encodeURIComponent(settings.mainWorkflow!)}/runs?status=completed&created=${on}&per_page=100&page=${page}`);
        const parsed = parseRuns(body);
        if (!parsed) throw new Error("GitHub's answer is not as expected.");
        out.push(...parsed);
        if (parsed.length < 100) return out;
      }
      throw new Error("GitHub lists only the first 1,000.");
    } catch (e) {
      log(`Main workflow ${on}: ${(e as { status?: number }).status === 404 ? `GitHub knows no workflow ${settings.mainWorkflow} in this repository.` : why(e)} Nothing is sent for that day.`);
      return null;
    }
  }

  // Only the creation times are kept: the words and the authors of the issues never leave this function.
  async function feedback(): Promise<{ times: number[]; coveredFrom: number } | null> {
    const since = now() - HISTORY_DAYS * DAY_MS;
    const times: number[] = [];
    try {
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { body } = await caller.get(`/issues?state=all&labels=${encodeURIComponent(settings.feedbackLabel!)}&sort=created&direction=desc&per_page=100&page=${page}`);
        if (!Array.isArray(body) || body.length > 100) throw new Error("GitHub's answer is not as expected.");
        let last = Infinity;
        for (const row of body) {
          const r = rec(row);
          const t = time(r.created_at);
          if (t === null) throw new Error("GitHub's answer is not as expected.");
          last = t;
          if (r.pull_request === undefined) times.push(t);
        }
        if (body.length < 100 || last < since) return { times, coveredFrom: -Infinity };
        // More than the pages read: the list is complete only back to its last entry.
        if (page === MAX_PAGES) return { times, coveredFrom: last + 1 };
      }
      return null;
    } catch (e) {
      log(`GitHub feedback issues: ${why(e)} Nothing is sent for them.`);
      return null;
    }
  }

  // Dependabot alerts: the built-in token cannot read them (it has no Dependabot permission). Only asked when switched on.
  async function alerts(): Promise<number | null> {
    if (!settings.trafficToken) {
      log("Dependency alerts need your own token with read access to Dependabot alerts: set ZIFFR_GITHUB_TRAFFIC_TOKEN (the Action's built-in token cannot read them). Nothing is sent for them.");
      return null;
    }
    try {
      let total = 0;
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { body } = await caller.get(`/dependabot/alerts?state=open&per_page=100&page=${page}`, { token: settings.trafficToken });
        if (!Array.isArray(body) || body.length > 100 || body.some((r) => !r || typeof r !== "object")) throw new Error("GitHub's answer is not as expected.");
        total += body.length;
        if (body.length < 100) return total;
      }
      // More than the pages we read: the count would be wrong, so it is not sent.
      throw new Error("There are more open alerts than the Feed counts.");
    } catch (e) {
      const status = (e as { status?: number }).status;
      log(`GitHub dependency alerts: ${status === 403 || status === 404 ? "GitHub would not give them: the token needs read access to Dependabot alerts (fine-grained) or the security_events scope (classic), and Dependabot alerts must be on for the repository." : why(e)} Nothing is sent for them.`);
      return null;
    }
  }

  return { traffic, code, issues: () => activity("issue"), pulls: () => activity("pr"), openNow, runs, deployments, checkouts, health, languages, publicCopies, alerts: settings.securityAlerts ? alerts : undefined, mainRuns: settings.mainWorkflow ? mainRuns : undefined, feedback: settings.feedbackLabel ? feedback : undefined, now };
}
