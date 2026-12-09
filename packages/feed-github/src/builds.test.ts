import { describe, expect, it } from "vitest";
import { githubCaller, githubFeed, figuresFrom, METRICS, type Fetcher } from "./index.js";
import { githubExtras, parseDeployments, parseLanguages, parseRuns } from "./more.js";

const NOW = Date.parse("2026-12-09T12:00:00Z");
const ctx = (period: string, periodEnd: string, current: boolean) => ({ slug: "x", period, periodEnd, current, metric: {} as never });
const week = ctx("2026-12-07", "2026-12-14", true);
const lastWeek = ctx("2026-11-30", "2026-12-07", false);
const oldWeek = ctx("2026-09-07", "2026-09-14", false);
type Route = { status?: number; body?: unknown };
const answers = (routes: Record<string, Route | (() => Route)>, urls: string[] = [], tokens: (string | undefined)[] = []): Fetcher => async (url, init) => {
  urls.push(url);
  tokens.push(init.headers.authorization);
  const key = Object.keys(routes).find((k) => url.includes(k));
  if (!key) return { ok: false, status: 404, json: async () => ({}) };
  const r = typeof routes[key] === "function" ? (routes[key] as () => Route)() : (routes[key] as Route);
  const status = r.status ?? 200;
  return { ok: status < 400, status, json: async () => r.body, headers: { get: () => null } };
};
const feedWith = (fetcher: Fetcher, o: { token?: string; security?: boolean; lines?: string[] } = {}) => {
  const s = { repo: "a/b", githubToken: "gh", trafficToken: o.token ?? "", securityAlerts: o.security ?? false };
  const extras = githubExtras(githubCaller(s, { fetcher }), s, { log: (l) => (o.lines ?? []).push(l), wait: async () => {}, now: () => NOW });
  return githubFeed(async () => figuresFrom({}, []), undefined, extras);
};
const run = (created: string, conclusion: string | null, minutes: number | null) => ({
  created_at: `${created}T10:00:00Z`,
  run_started_at: minutes === null ? null : `${created}T10:00:00Z`,
  updated_at: new Date(Date.parse(`${created}T10:00:00Z`) + (minutes ?? 0) * 60_000).toISOString(),
  conclusion,
});
const runsBody = { workflow_runs: [run("2026-12-08", "success", 4), run("2026-12-08", "failure", 10), run("2026-12-07", "cancelled", 1), run("2026-12-07", "success", 6), run("2026-12-02", "success", 2), run("2026-11-20", "success", 2)] };

describe("builds", () => {
  const routes = { "/actions/runs": { body: runsBody }, "/deployments": { body: [{ created_at: "2026-12-08T10:00:00Z" }, { created_at: "2026-12-01T10:00:00Z" }, { created_at: "2026-10-01T10:00:00Z" }] } };
  it("counts runs, the share that failed (cancelled ones leave out), median minutes and deployments per week", async () => {
    const f = feedWith(answers(routes));
    expect(await f.metrics[METRICS.workflowRuns.slug].fetch(week)).toBe(4);
    expect(await f.metrics[METRICS.failedRunShare.slug].fetch(week)).toBe(33.3);
    expect(await f.metrics[METRICS.runMinutes.slug].fetch(week)).toBe(5);
    expect(await f.metrics[METRICS.workflowRuns.slug].fetch(lastWeek)).toBe(1);
    expect(await f.metrics[METRICS.failedRunShare.slug].fetch(lastWeek)).toBe(0);
    expect(await f.metrics[METRICS.deployments.slug].fetch(week)).toBe(1);
    expect(await f.metrics[METRICS.deployments.slug].fetch(lastWeek)).toBe(1);
  });
  it("sends nothing, not zero, for weeks GitHub no longer lists", async () => {
    const f = feedWith(answers(routes));
    expect(await f.metrics[METRICS.workflowRuns.slug].fetch(oldWeek)).toBeNull();
    expect(await f.metrics[METRICS.failedRunShare.slug].fetch(oldWeek)).toBeNull();
    expect(await f.metrics[METRICS.deployments.slug].fetch(ctx("2026-09-07", "2026-09-14", false))).toBeNull();
  });
  it("sends no share when no run was a pass or a failure", async () => {
    const f = feedWith(answers({ "/actions/runs": { body: { workflow_runs: [run("2026-12-08", "cancelled", 1), run("2026-11-01", "success", 1)] } } }));
    expect(await f.metrics[METRICS.workflowRuns.slug].fetch(week)).toBe(1);
    expect(await f.metrics[METRICS.failedRunShare.slug].fetch(week)).toBeNull();
  });
  it("sends nothing when nothing is listed, when GitHub refuses, or for odd shapes", async () => {
    const lines: string[] = [];
    expect(await feedWith(answers({ "/actions/runs": { body: { workflow_runs: [] } } }), { lines }).metrics[METRICS.workflowRuns.slug].fetch(week)).toBeNull();
    expect(await feedWith(answers({ "/deployments": { status: 403, body: {} } }), { lines }).metrics[METRICS.deployments.slug].fetch(week)).toBeNull();
    expect(await feedWith(answers({ "/actions/runs": { status: 202, body: {} } }), { lines }).metrics[METRICS.workflowRuns.slug].fetch(week)).toBeNull();
    expect(await feedWith(answers({ "/actions/runs": { body: { workflow_runs: [{ created_at: "bad" }] } } }), { lines }).metrics[METRICS.runMinutes.slug].fetch(week)).toBeNull();
    expect(lines).toHaveLength(4);
    expect(parseRuns({ workflow_runs: "x" })).toBeNull();
    expect(parseDeployments([{ created_at: 5 }])).toBeNull();
    expect(parseDeployments({})).toBeNull();
  });
});

describe("health", () => {
  it("sends the community score and the languages as a Breakdown for today only", async () => {
    const f = feedWith(answers({ "/community/profile": { body: { health_percentage: 85 } }, "/languages": { body: { TypeScript: 900, CSS: 100, Shell: 0 } } }));
    expect(await f.metrics[METRICS.communityHealth.slug].fetch(week)).toBe(85);
    expect(await f.metrics[METRICS.communityHealth.slug].fetch(lastWeek)).toBeNull();
    expect(await f.metrics[METRICS.codeLanguages.slug].fetch(week)).toEqual({ value: 1000, breakdown: [{ label: "TypeScript", value: 900 }, { label: "CSS", value: 100 }, { label: "Shell", value: 0 }] });
    expect(await f.metrics[METRICS.codeLanguages.slug].fetch(lastWeek)).toBeNull();
  });
  it("sends nothing for refusals and odd shapes, and cuts long labels", async () => {
    const lines: string[] = [];
    const f = feedWith(answers({ "/community/profile": { body: { health_percentage: 150 } }, "/languages": { status: 404, body: {} } }), { lines });
    expect(await f.metrics[METRICS.communityHealth.slug].fetch(week)).toBeNull();
    expect(await f.metrics[METRICS.codeLanguages.slug].fetch(week)).toBeNull();
    expect(lines).toHaveLength(2);
    expect(parseLanguages({ a: "x" })).toBeNull();
    expect(parseLanguages([])).toBeNull();
    expect(parseLanguages({})).toBeNull();
    expect(parseLanguages({ ["x".repeat(300)]: 5 })![0].label).toHaveLength(200);
  });
});

describe("security", () => {
  const alert = { number: 1 };
  it("has no Metric unless switched on", () => {
    expect(METRICS.dependencyAlerts.slug in feedWith(answers({})).metrics).toBe(false);
    expect(METRICS.dependencyAlerts.slug in feedWith(answers({}), { security: true }).metrics).toBe(true);
  });
  it("counts open alerts with the own token only, for today only", async () => {
    const tokens: (string | undefined)[] = [];
    const f = feedWith(answers({ "/dependabot/alerts": { body: [alert, alert, alert] } }, [], tokens), { token: "own-token", security: true });
    expect(await f.metrics[METRICS.dependencyAlerts.slug].fetch(week)).toBe(3);
    expect(await f.metrics[METRICS.dependencyAlerts.slug].fetch(lastWeek)).toBeNull();
    expect(tokens.every((t) => t === "Bearer own-token")).toBe(true);
  });
  it("is empty, not zero, without the token, without permission, and when there are too many to count", async () => {
    const lines: string[] = [];
    const urls: string[] = [];
    expect(await feedWith(answers({}, urls), { security: true, lines }).metrics[METRICS.dependencyAlerts.slug].fetch(week)).toBeNull();
    expect(urls).toHaveLength(0);
    expect(lines[0]).toContain("ZIFFR_GITHUB_TRAFFIC_TOKEN");
    expect(await feedWith(answers({ "/dependabot/alerts": { status: 403, body: {} } }), { token: "secret-token-value", security: true, lines }).metrics[METRICS.dependencyAlerts.slug].fetch(week)).toBeNull();
    expect(lines[1]).toMatch(/Dependabot/);
    expect(lines.join("\n")).not.toContain("secret-token-value");
    const many = Array.from({ length: 100 }, () => alert);
    expect(await feedWith(answers({ "/dependabot/alerts": { body: many } }), { token: "t", security: true, lines }).metrics[METRICS.dependencyAlerts.slug].fetch(week)).toBeNull();
    expect(await feedWith(answers({ "/dependabot/alerts": { body: [1] } }), { token: "t", security: true, lines }).metrics[METRICS.dependencyAlerts.slug].fetch(week)).toBeNull();
  });
});
