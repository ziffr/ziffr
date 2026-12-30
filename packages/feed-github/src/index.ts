// The GitHub Feed (spec 0031 and 0096, GLOSSARY: Feed, Feed Key, Breakdown): a Feed built on @ziffr/feed-kit that runs as
// a GitHub Action in the developer's repository, reads GitHub there and sends counts with a Feed Key to the developer's
// Workspace. Ziffr never calls GitHub and holds no GitHub token. The default repository is the one the Action runs in.
// Counts only: no figure per person (no logins, no names). Release tags and file names go as Breakdown labels, which
// everyone who sees the Metric sees. Absent is absent: what GitHub will not give is sent as nothing, never as zero.
// GitHub's answers are untrusted: shapes, sizes and label lengths are checked. No state; the only outgoing request goes
// to api.github.com.
import { extraMetrics, type Extras } from "./more.js";
import { defineFeed, type FeedDefinition, type MetricSource } from "@ziffr/feed-kit";

/** The Metrics this Feed fills: the slug each Metric must have in the Workspace, and its name. Fixed; the Pack and its
 * test use these. */
export const METRICS = {
  stars: { slug: "github-stars", name: "Stars" },
  forks: { slug: "github-forks", name: "Forks" },
  watchers: { slug: "github-watchers", name: "Watchers" },
  downloads: { slug: "github-downloads", name: "Downloads" },
  releases: { slug: "github-releases-published", name: "Releases published" },
  // Traffic (day; needs the traffic token): the last 14 days.
  views: { slug: "github-views", name: "Views" },
  uniqueVisitors: { slug: "github-unique-visitors", name: "Unique visitors" },
  clones: { slug: "github-clones", name: "Clones" },
  uniqueCloners: { slug: "github-unique-cloners", name: "Unique cloners" },
  // Our own checkouts (day): GitHub counts each as a clone, so a calculated Metric can take them off the clones.
  ciCheckouts: { slug: "github-ci-checkouts", name: "CI checkouts" },
  topReferrers: { slug: "github-top-referrers", name: "Top referring sites" },
  topPages: { slug: "github-top-pages", name: "Top pages" },
  // Code (week): about a year.
  commits: { slug: "github-commits", name: "Commits" },
  linesAdded: { slug: "github-lines-added", name: "Lines added" },
  linesRemoved: { slug: "github-lines-removed", name: "Lines removed" },
  activeContributors: { slug: "github-active-contributors", name: "Active contributors" },
  // Issues (week).
  issuesOpened: { slug: "github-issues-opened", name: "Issues opened" },
  issuesClosed: { slug: "github-issues-closed", name: "Issues closed" },
  issuesOpen: { slug: "github-issues-open", name: "Issues open now" },
  issueFirstAnswerHours: { slug: "github-issues-first-answer-hours", name: "Median hours to first answer" },
  issueCloseHours: { slug: "github-issues-close-hours", name: "Median hours to close an issue" },
  // Pull requests (week).
  prsOpened: { slug: "github-prs-opened", name: "Pull requests opened" },
  prsMerged: { slug: "github-prs-merged", name: "Pull requests merged" },
  prsOpen: { slug: "github-prs-open", name: "Pull requests open now" },
  prFirstReviewHours: { slug: "github-prs-first-review-hours", name: "Median hours to first review" },
  prMergeHours: { slug: "github-prs-merge-hours", name: "Median hours to merge" },
  // Builds (week): what GitHub still lists of workflow runs (90 days unless the repository keeps them longer) and deployments.
  workflowRuns: { slug: "github-workflow-runs", name: "Workflow runs" },
  failedRunShare: { slug: "github-failed-run-share", name: "Share of workflow runs that failed" },
  runMinutes: { slug: "github-workflow-median-minutes", name: "Median minutes of a workflow run" },
  deployments: { slug: "github-deployments", name: "Deployments" },
  // The main workflow (day; off unless one is named).
  mainPassRate: { slug: "github-main-workflow-pass-rate", name: "Pass rate of the main workflow" },
  mainMinutes: { slug: "github-main-workflow-median-minutes", name: "Median minutes of the main workflow" },
  // Feedback filed as issues (day; off unless a label is named).
  feedbackIssues: { slug: "github-feedback-issues", name: "Feedback filed as issues" },
  // Health (week): as of now, no history.
  communityHealth: { slug: "github-community-health", name: "Community health score" },
  codeLanguages: { slug: "github-code-languages", name: "Code by language" },
  // Copies (week): as of now, no history.
  publicCopies: { slug: "github-public-copies", name: "Public copies found" },
  // Security (week, off unless switched on): as of now, no history.
  dependencyAlerts: { slug: "github-open-dependency-alerts", name: "Open dependency alerts" },
} as const;

/** Where the Feed reads and where it sends. */
export type GithubSettings = {
  /** The repository, `owner/name`: GITHUB_REPOSITORY (set by the Action), else ZIFFR_GITHUB_REPO. */
  repo: string;
  /** Where the Workspace runs (ZIFFR_GITHUB_FEED_URL). */
  feedUrl: string;
  /** The Feed Key of the Feed in that Workspace (ZIFFR_GITHUB_FEED_KEY). */
  feedKey: string;
  /** An optional GitHub token (GITHUB_TOKEN) that lifts the rate limit; it is sent to api.github.com alone. */
  githubToken: string;
  /** The developer's own read-only token (ZIFFR_GITHUB_TRAFFIC_TOKEN) for traffic, which the built-in token cannot read.
   * Used for traffic, the opt-in dependency alerts and the CI checkouts count, sent to api.github.com alone, never
   * logged, never sent to Ziffr. */
  trafficToken: string;
  /** Whether to send the open dependency alerts (ZIFFR_GITHUB_SECURITY=1). Off by default: a shared dashboard would show
   * them. Read with the same own token as traffic, which then also needs read access to Dependabot alerts. */
  securityAlerts: boolean;
  /** The file name of the repository's main workflow, such as `ci.yml` (ZIFFR_GITHUB_MAIN_WORKFLOW): its pass rate and
   * duration are sent per day. Absent: neither is sent. */
  mainWorkflow?: string;
  /** The label of the issues that are filed Feedback (ZIFFR_GITHUB_FEEDBACK_LABEL, `feedback` for Ziffr's bridge): they
   * are counted per day. Absent: nothing is sent. */
  feedbackLabel?: string;
};

const REPO_SHAPE = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/;

const WORKFLOW_SHAPE = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}\.ya?ml$/;
const LABEL_SHAPE = /^[A-Za-z0-9][A-Za-z0-9 _.:-]{0,49}$/;

/** The settings from an environment, or null while the Feed Key is missing: then the Feed is off and does nothing. */
export function settingsFrom(vars: Record<string, string | undefined>): GithubSettings | null {
  const given = (k: string) => (vars[k] ?? "").trim();
  const feedKey = given("ZIFFR_GITHUB_FEED_KEY");
  if (!feedKey) return null;
  const feedUrl = given("ZIFFR_GITHUB_FEED_URL");
  if (!feedUrl) throw new Error("Set ZIFFR_GITHUB_FEED_URL to where the Workspace runs, such as https://app.ziffr.net.");
  const repo = given("GITHUB_REPOSITORY") || given("ZIFFR_GITHUB_REPO");
  if (!repo) throw new Error("No repository: run this in a GitHub Action (GITHUB_REPOSITORY is set there) or set ZIFFR_GITHUB_REPO to owner/name.");
  if (!REPO_SHAPE.test(repo)) throw new Error("The repository must look like owner/name.");
  const mainWorkflow = given("ZIFFR_GITHUB_MAIN_WORKFLOW");
  if (mainWorkflow && !WORKFLOW_SHAPE.test(mainWorkflow)) throw new Error("ZIFFR_GITHUB_MAIN_WORKFLOW must be a workflow file name, such as ci.yml.");
  const feedbackLabel = given("ZIFFR_GITHUB_FEEDBACK_LABEL");
  if (feedbackLabel && !LABEL_SHAPE.test(feedbackLabel)) throw new Error("ZIFFR_GITHUB_FEEDBACK_LABEL must be one label of up to 50 letters, numbers, spaces or _.:-");
  return { repo, feedUrl, feedKey, githubToken: given("GITHUB_TOKEN"), trafficToken: given("ZIFFR_GITHUB_TRAFFIC_TOKEN"), securityAlerts: ["1", "true"].includes(given("ZIFFR_GITHUB_SECURITY").toLowerCase()), ...(mainWorkflow && { mainWorkflow }), ...(feedbackLabel && { feedbackLabel }) };
}

/** One release file's download count. */
export type ReleaseFile = { tag: string; file: string; count: number };

/** What the Feed knows about the repository after one read. A figure is null when GitHub did not give it. */
export type RepoFigures = {
  stars: number | null;
  forks: number | null;
  watchers: number | null;
  /** Every file of every published release, newest release first. */
  files: ReleaseFile[];
  /** When each published release went out (ms since 1970), newest first. */
  releaseTimes: number[];
};

/** How GitHub is called: a fetch, so tests can stand in for it. */
export type Fetcher = (url: string, init: { headers: Record<string, string>; signal: AbortSignal; redirect: "error" }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; headers?: { get(name: string): string | null } }>;

/** A GitHub answer that is not a usable one; `status` is the HTTP status (429 for a polite stop). */
export class GithubError extends Error {
  /** Builds the error with the status GitHub gave. */
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Calls api.github.com for one repository. It reads the rate-limit headers and stops politely, with one clear message
 * and no further calls, once few calls are left. The token goes only to the address named, and never into a message. */
export type GithubCaller = {
  /** GET one path (under the repository, or `root` for GitHub's own root); a 202 or 204 gives a null body. */
  get(path: string, o?: { token?: string; accept?: string; root?: boolean }): Promise<{ status: number; body: unknown; link?: string | null }>;
};

/** Calls left at which the Feed stops: enough for the next person using the same token. */
const RATE_RESERVE = 5;

/** The caller for a repository; `fetcher` stands in for fetch in tests. */
export function githubCaller(settings: Pick<GithubSettings, "repo" | "githubToken">, options: { fetcher?: Fetcher } = {}): GithubCaller {
  const call = options.fetcher ?? ((u, init) => fetch(u, init));
  let paused: string | null = null;
  return {
    async get(path, o = {}) {
      if (paused) throw new GithubError(paused, 429);
      const headers: Record<string, string> = { accept: o.accept ?? "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "ziffr-feed-github" };
      const token = o.token ?? settings.githubToken;
      if (token) headers.authorization = `Bearer ${token}`;
      // No redirects: the token goes only to the address that was named.
      const res = await call(`https://api.github.com${o.root ? "" : `/repos/${settings.repo}`}${path}`, { headers, signal: AbortSignal.timeout(30_000), redirect: "error" });
      const left = Number(res.headers?.get("x-ratelimit-remaining") ?? NaN);
      if (Number.isFinite(left) && left <= RATE_RESERVE) paused = "GitHub's rate limit is nearly used up, so the Feed stops asking; the next run continues.";
      if (res.status === 404) throw new GithubError(`GitHub does not know the repository ${settings.repo}, or the token may not read it (404).`, 404);
      if (res.status === 403 || res.status === 429) throw new GithubError("GitHub's rate limit is reached, or it refuses this; the next run tries again.", res.status);
      if (!res.ok) throw new GithubError(`GitHub answered ${res.status}.`, res.status);
      if (res.status === 202 || res.status === 204) return { status: res.status, body: null };
      return { status: res.status, body: await res.json(), link: res.headers?.get("link") ?? null };
    },
  };
}

const count = (x: unknown): number | null => (typeof x === "number" && Number.isInteger(x) && x >= 0 ? x : null);
const time = (x: unknown): number | null => {
  const t = typeof x === "string" ? Date.parse(x) : NaN;
  return Number.isFinite(t) ? t : null;
};
/** Most Breakdown rows a Metric gets: the newest files first; the total still counts all of them. */
const MAX_ROWS = 200;

/** Maps GitHub's answers (the repository and its releases) to the figures. Draft releases and releases without a tag
 * are left out; a file without a name or a count is left out, never counted as zero; anything unexpected is ignored. */
export function figuresFrom(repo: unknown, releases: unknown[] | null): RepoFigures {
  const r = (repo ?? {}) as Record<string, unknown>;
  const files: ReleaseFile[] = [];
  const releaseTimes: number[] = [];
  for (const rel of releases ?? []) {
    const release = (rel ?? {}) as Record<string, unknown>;
    if (release.draft === true || typeof release.tag_name !== "string" || !release.tag_name) continue;
    const published = time(release.published_at);
    if (published !== null) releaseTimes.push(published);
    const assets = Array.isArray(release.assets) ? (release.assets as Record<string, unknown>[]) : [];
    for (const a of assets) {
      const n = count(a?.download_count);
      if (typeof a?.name !== "string" || !a.name || n === null) continue;
      files.push({ tag: release.tag_name, file: a.name, count: n });
    }
  }
  return { stars: count(r.stargazers_count), forks: count(r.forks_count), watchers: count(r.subscribers_count), files: releases === null ? [] : files, releaseTimes };
}

/** The Breakdown label of a release file: tag and file name, cut so the whole stays within 200 characters. */
export function fileLabel(f: Pick<ReleaseFile, "tag" | "file">): string {
  return `${f.tag.slice(0, 80)} / ${f.file.slice(0, 115)}`;
}

/** Counts "as of the end of a period" from a list of timestamps, newest first, that may cover only the newest ones:
 * the total now, less the ones at or after the end. Null when the list does not reach back far enough to know. */
export function countBefore(total: number, newestFirst: number[], complete: boolean, end: number): number | null {
  const later = newestFirst.filter((t) => t >= end).length;
  const oldest = newestFirst.length ? newestFirst[newestFirst.length - 1] : Infinity;
  if (!complete && oldest >= end) return null;
  return Math.max(total - later, 0);
}

/** The history GitHub still offers, read only when a past period asks for it. A failure leaves the history absent. */
export type History = {
  /** When the stars were given, newest first, and whether that is every star. */
  stars: () => Promise<{ times: number[]; complete: boolean } | null>;
  /** When the forks that still exist were made, newest first, and whether that is every fork. */
  forks: () => Promise<{ times: number[]; complete: boolean } | null>;
};

/** Reads one repository from api.github.com: a few calls per run, well under the 60 an hour that need no token. */
export function githubReader(settings: Pick<GithubSettings, "repo" | "githubToken">, options: { fetcher?: Fetcher } = {}) {
  const caller = githubCaller(settings, options);
  const get = async (path: string, accept = "application/vnd.github+json"): Promise<unknown> => (await caller.get(path, { accept })).body;
  const list = async (path: string): Promise<unknown[]> => {
    const got = await get(path);
    if (!Array.isArray(got)) throw new Error("GitHub's answer is not a list.");
    return got;
  };

  /** The repository and its releases (up to 10 pages of 100). */
  async function read(): Promise<{ repo: unknown; figures: RepoFigures }> {
    const repo = await get("");
    const releases: unknown[] = [];
    for (let page = 1; page <= 10; page++) {
      const got = await list(`/releases?per_page=100&page=${page}`);
      releases.push(...got);
      if (got.length < 100) break;
    }
    return { repo, figures: figuresFrom(repo, releases) };
  }

  /** The newest stars with their dates (up to 10 pages), reading from the last page backwards: GitHub lists them oldest
   * first. The login in each row is never kept, only the date. */
  async function starTimes(total: number): Promise<{ times: number[]; complete: boolean } | null> {
    const pages = Math.ceil(total / 100);
    const times: number[] = [];
    for (let page = pages; page >= 1 && pages - page < 10; page--) {
      const got = await get(`/stargazers?per_page=100&page=${page}`, "application/vnd.github.star+json");
      if (!Array.isArray(got)) return null;
      const dates = got.map((s) => time((s as Record<string, unknown> | null)?.starred_at));
      if (dates.some((d) => d === null)) return null;
      times.push(...(dates as number[]).reverse());
    }
    return { times, complete: pages <= 10 };
  }

  /** The newest forks that still exist (up to 10 pages) with their dates. */
  async function forkTimes(total: number): Promise<{ times: number[]; complete: boolean } | null> {
    const times: number[] = [];
    let complete = false;
    for (let page = 1; page <= 10; page++) {
      const got = await list(`/forks?sort=newest&per_page=100&page=${page}`);
      const dates = got.map((f) => time((f as Record<string, unknown> | null)?.created_at));
      if (dates.some((d) => d === null)) return null;
      times.push(...(dates as number[]));
      if (got.length < 100) { complete = true; break; }
    }
    return { times, complete: complete || times.length >= total };
  }
  return { read, starTimes, forkTimes, caller };
}

/** Reads the repository and its releases once, for the dry run and the tests. */
export async function readRepo(settings: Pick<GithubSettings, "repo" | "githubToken">, options: { fetcher?: Fetcher } = {}): Promise<RepoFigures> {
  return (await githubReader(settings, options).read()).figures;
}

/** The Feed. Today's period gets the counts as of now. A past period gets what GitHub's history can still say: stars
 * and forks from their dates, releases published from release dates; downloads and watchers have no history and give
 * nothing. `read` is called at most once per run. */
export function githubFeed(read: () => Promise<RepoFigures>, history: History = { stars: async () => null, forks: async () => null }, extras: Extras = {}): FeedDefinition {
  let figures: Promise<RepoFigures> | null = null;
  const once = () => (figures ??= read());
  const lazy = <T>(f: () => Promise<T>) => {
    let p: Promise<T> | null = null;
    // A failure of the optional history means no history, not a failed run.
    return () => (p ??= f().catch(() => null as T));
  };
  const stars = lazy(history.stars);
  const forks = lazy(history.forks);
  const endMs = (periodEnd: string) => Date.parse(`${periodEnd}T00:00:00Z`);

  const metrics: Record<string, MetricSource> = {
    [METRICS.stars.slug]: {
      fetch: async ({ current, periodEnd }) => {
        const f = await once();
        if (f.stars === null) return null;
        if (current) return f.stars;
        const h = await stars();
        return h ? countBefore(f.stars, h.times, h.complete, endMs(periodEnd)) : null;
      },
    },
    [METRICS.forks.slug]: {
      fetch: async ({ current, periodEnd }) => {
        const f = await once();
        if (f.forks === null) return null;
        if (current) return f.forks;
        const h = await forks();
        return h ? countBefore(f.forks, h.times, h.complete, endMs(periodEnd)) : null;
      },
    },
    [METRICS.watchers.slug]: { fetch: async ({ current }) => (current ? (await once()).watchers : null) },
    [METRICS.downloads.slug]: {
      fetch: async ({ current }) => {
        if (!current) return null;
        const f = await once();
        const total = f.files.reduce((s, x) => s + x.count, 0);
        return { value: total, breakdown: f.files.slice(0, MAX_ROWS).map((x) => ({ label: fileLabel(x), value: x.count })) };
      },
    },
    [METRICS.releases.slug]: {
      fetch: async ({ period, periodEnd }) => {
        const f = await once();
        const from = endMs(period);
        const to = endMs(periodEnd);
        return f.releaseTimes.filter((t) => t >= from && t < to).length;
      },
    },
  };
  return defineFeed({ name: "GitHub", metrics: { ...metrics, ...extraMetrics(extras) } });
}
