// The GitHub Feed's two switched-on extras (spec 0084 Part A, GLOSSARY: Feed, Feedback): the main workflow's pass rate and
// duration, and the Feedback filed as issues, each per day, against recorded GitHub answers.
import { describe, expect, it } from "vitest";
import { figuresFrom, githubCaller, githubFeed, METRICS, settingsFrom, type Fetcher } from "./index.js";
import { githubExtras } from "./more.js";

const NOW = Date.parse("2026-12-09T12:00:00Z");
const ctx = (period: string, periodEnd: string) => ({ slug: "x", period, periodEnd, current: false, metric: {} as never });
const yesterday = ctx("2026-12-08", "2026-12-09");
const today = ctx("2026-12-09", "2026-12-10");
const run = (conclusion: string, minutes: number) => ({
  created_at: "2026-12-08T10:00:00Z",
  run_started_at: "2026-12-08T10:00:00Z",
  updated_at: new Date(Date.parse("2026-12-08T10:00:00Z") + minutes * 60_000).toISOString(),
  conclusion,
});
const issue = (day: string, extra: object = {}) => ({ created_at: `${day}T08:00:00Z`, title: "private words", ...extra });

const feed = (body: unknown, o: { status?: number; urls?: string[]; lines?: string[] } = {}) => {
  const s = { repo: "a/b", githubToken: "gh", trafficToken: "", securityAlerts: false, mainWorkflow: "ci.yml", feedbackLabel: "feedback" };
  const fetcher: Fetcher = async (url) => {
    o.urls?.push(url);
    const status = o.status ?? 200;
    return { ok: status < 400, status, json: async () => body, headers: { get: () => null } };
  };
  const extras = githubExtras(githubCaller(s, { fetcher }), s, { log: (l) => o.lines?.push(l), wait: async () => {}, now: () => NOW });
  return githubFeed(async () => figuresFrom({}, []), undefined, extras);
};

describe("main workflow", () => {
  const body = { workflow_runs: [run("success", 4), run("success", 8), run("failure", 12), run("cancelled", 1), run("skipped", 0)] };
  it("sends the pass rate and median minutes of the runs that passed or failed, with one call a day", async () => {
    const urls: string[] = [];
    const f = feed(body, { urls });
    expect(await f.metrics[METRICS.mainPassRate.slug].fetch(yesterday)).toBe(66.7);
    expect(await f.metrics[METRICS.mainMinutes.slug].fetch(yesterday)).toBe(8);
    expect(urls).toEqual(["https://api.github.com/repos/a/b/actions/workflows/ci.yml/runs?status=completed&created=2026-12-08&per_page=100&page=1"]);
  });
  it("sends nothing for today, for days GitHub no longer keeps, for days without a run or for an unknown workflow", async () => {
    const urls: string[] = [];
    const lines: string[] = [];
    expect(await feed(body, { urls }).metrics[METRICS.mainPassRate.slug].fetch(today)).toBeNull();
    expect(await feed(body, { urls }).metrics[METRICS.mainPassRate.slug].fetch(ctx("2026-08-01", "2026-08-02"))).toBeNull();
    expect(urls).toHaveLength(0);
    expect(await feed({ workflow_runs: [] }).metrics[METRICS.mainPassRate.slug].fetch(yesterday)).toBeNull();
    expect(await feed({ workflow_runs: [] }).metrics[METRICS.mainMinutes.slug].fetch(yesterday)).toBeNull();
    expect(await feed({}, { status: 404, lines }).metrics[METRICS.mainPassRate.slug].fetch(yesterday)).toBeNull();
    expect(lines[0]).toContain("no workflow ci.yml");
  });
});

describe("feedback issues", () => {
  it("counts the labelled issues of a day, pull requests left out, and a quiet day is zero", async () => {
    const urls: string[] = [];
    const f = feed([issue("2026-12-09"), issue("2026-12-08"), issue("2026-12-08"), issue("2026-12-08", { pull_request: {} })], { urls });
    expect(await f.metrics[METRICS.feedbackIssues.slug].fetch(yesterday)).toBe(2);
    expect(await f.metrics[METRICS.feedbackIssues.slug].fetch(ctx("2026-12-07", "2026-12-08"))).toBe(0);
    expect(await f.metrics[METRICS.feedbackIssues.slug].fetch(today)).toBeNull();
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("labels=feedback");
  });
  it("sends nothing when GitHub refuses or answers oddly", async () => {
    for (const bad of [feed({}), feed([{ created_at: "bad" }]), feed([], { status: 403 })]) expect(await bad.metrics[METRICS.feedbackIssues.slug].fetch(yesterday)).toBeNull();
  });
});

describe("switched on by the environment only", () => {
  const base = { ZIFFR_GITHUB_FEED_KEY: "zk_x", ZIFFR_GITHUB_FEED_URL: "https://a", ZIFFR_GITHUB_REPO: "a/b" };
  it("has none of the three Metrics without the settings", () => {
    const s = settingsFrom(base)!;
    const f = githubFeed(async () => figuresFrom({}, []), undefined, githubExtras(githubCaller(s), s));
    for (const m of [METRICS.mainPassRate, METRICS.mainMinutes, METRICS.feedbackIssues]) expect(m.slug in f.metrics).toBe(false);
  });
  it("takes a workflow file name and a label, and refuses anything else", () => {
    expect(settingsFrom({ ...base, ZIFFR_GITHUB_MAIN_WORKFLOW: "ci.yml", ZIFFR_GITHUB_FEEDBACK_LABEL: "feedback" })).toMatchObject({ mainWorkflow: "ci.yml", feedbackLabel: "feedback" });
    expect(() => settingsFrom({ ...base, ZIFFR_GITHUB_MAIN_WORKFLOW: "../x.yml" })).toThrow(/ci\.yml/);
    expect(() => settingsFrom({ ...base, ZIFFR_GITHUB_FEEDBACK_LABEL: "a&state=open" })).toThrow(/label/);
  });
});
