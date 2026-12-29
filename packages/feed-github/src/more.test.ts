import { describe, expect, it } from "vitest";
import { githubCaller, githubFeed, figuresFrom, METRICS, type Fetcher } from "./index.js";
import { countCheckouts, extraMetrics, githubExtras, median, parseCode, parseDaily, parseItems, parseTop, samplePositions } from "./more.js";

const NOW = Date.parse("2026-12-09T12:00:00Z");
const ctx = (period: string, periodEnd: string, current: boolean) => ({ slug: "x", period, periodEnd, current, metric: {} as never });
const week = ctx("2026-12-07", "2026-12-14", true);
const lastWeek = ctx("2026-11-30", "2026-12-07", false);
const answers = (routes: Record<string, { status?: number; body?: unknown; headers?: Record<string, string> } | (() => { status?: number; body?: unknown })>, urls: string[] = [], tokens: (string | undefined)[] = []): Fetcher => async (url, init) => {
  urls.push(url);
  tokens.push(init.headers.authorization);
  const key = Object.keys(routes).find((k) => url.includes(k));
  if (!key) return { ok: false, status: 404, json: async () => ({}) };
  const r = typeof routes[key] === "function" ? (routes[key] as () => { status?: number; body?: unknown })() : (routes[key] as { status?: number; body?: unknown; headers?: Record<string, string> });
  const status = r.status ?? 200;
  const h = (r as { headers?: Record<string, string> }).headers ?? {};
  return { ok: status < 400, status, json: async () => r.body, headers: { get: (n: string) => h[n] ?? null } };
};
const settings = (trafficToken = "", securityAlerts = false) => ({ repo: "a/b", githubToken: "gh", trafficToken, securityAlerts });
const feedWith = (fetcher: Fetcher, trafficToken = "tt", lines: string[] = []) => {
  const extras = githubExtras(githubCaller(settings(trafficToken), { fetcher }), settings(trafficToken), { log: (l) => lines.push(l), wait: async () => {}, now: () => NOW });
  return githubFeed(async () => figuresFrom({}, []), undefined, extras);
};

describe("traffic", () => {
  const routes = {
    "/traffic/views": { body: { count: 9, uniques: 4, views: [{ timestamp: "2026-12-06T00:00:00Z", count: 5, uniques: 3 }, { timestamp: "2026-12-07T00:00:00Z", count: 4, uniques: 2 }] } },
    "/traffic/clones": { body: { clones: [{ timestamp: "2026-12-06T00:00:00Z", count: 7, uniques: 6 }] } },
    "/popular/referrers": { body: [{ referrer: "news.ycombinator.com", count: 30, uniques: 20 }, { referrer: "x".repeat(500), count: 2, uniques: 1 }] },
    "/popular/paths": { body: [{ path: "/a/b", title: "secret title", count: 12, uniques: 5 }] },
  };
  it("sends days, and the top lists as Breakdowns for today only, using the traffic token for traffic only", async () => {
    const tokens: (string | undefined)[] = [];
    const f = feedWith(answers(routes, [], tokens));
    expect(await f.metrics[METRICS.views.slug].fetch(ctx("2026-12-06", "2026-12-07", false))).toBe(5);
    expect(await f.metrics[METRICS.uniqueVisitors.slug].fetch(ctx("2026-12-07", "2026-12-08", true))).toBe(2);
    expect(await f.metrics[METRICS.clones.slug].fetch(ctx("2026-12-06", "2026-12-07", false))).toBe(7);
    expect(await f.metrics[METRICS.uniqueCloners.slug].fetch(ctx("2026-12-05", "2026-12-06", false))).toBe(0);
    expect(await f.metrics[METRICS.views.slug].fetch(ctx("2026-11-20", "2026-11-21", false))).toBeNull();
    const refs = (await f.metrics[METRICS.topReferrers.slug].fetch(ctx("2026-12-07", "2026-12-08", true))) as { value: number; breakdown: { label: string }[] };
    expect(refs.value).toBe(32);
    expect(refs.breakdown[1].label).toHaveLength(200);
    const pages = await f.metrics[METRICS.topPages.slug].fetch(ctx("2026-12-07", "2026-12-08", true));
    expect(JSON.stringify(pages)).not.toContain("secret title");
    expect(await f.metrics[METRICS.topPages.slug].fetch(ctx("2026-12-06", "2026-12-07", false))).toBeNull();
    expect(tokens.every((t) => t === "Bearer tt")).toBe(true);
  });
  it("sends nothing without the token, with one clear line, and makes no traffic call", async () => {
    const urls: string[] = [];
    const lines: string[] = [];
    const f = feedWith(answers(routes, urls), "", lines);
    expect(await f.metrics[METRICS.views.slug].fetch(ctx("2026-12-06", "2026-12-07", false))).toBeNull();
    expect(await f.metrics[METRICS.topPages.slug].fetch(ctx("2026-12-07", "2026-12-08", true))).toBeNull();
    expect(urls).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("ZIFFR_GITHUB_TRAFFIC_TOKEN");
  });
  it("explains a token that may not read traffic, without printing it", async () => {
    const lines: string[] = [];
    const f = feedWith(answers({ "/traffic": { status: 403, body: {} } }), "secret-token-value", lines);
    expect(await f.metrics[METRICS.views.slug].fetch(ctx("2026-12-06", "2026-12-07", false))).toBeNull();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/Administration/);
    expect(lines[0]).not.toContain("secret-token-value");
  });
  it("treats odd shapes as absent", () => {
    expect(parseDaily({ views: [{ timestamp: "x", count: 1, uniques: 1 }] }, "views")).toBeNull();
    expect(parseDaily({ views: "no" }, "views")).toBeNull();
    expect(parseDaily({ views: [{ timestamp: "2026-12-08T00:00:00Z", count: -1, uniques: 1 }] }, "views")).toBeNull();
    expect(parseTop([{ referrer: "", count: 1 }], "referrer")).toBeNull();
    expect(parseTop({}, "path")).toBeNull();
  });
});

describe("code", () => {
  const sunday = Date.parse("2026-12-06T00:00:00Z") / 1000;
  const body = [
    { total: 5, author: { login: "alice" }, weeks: [{ w: sunday - 604800, a: 1, d: 1, c: 1 }, { w: sunday, a: 10, d: 4, c: 3 }] },
    { total: 2, author: { login: "bob" }, weeks: [{ w: sunday - 604800, a: 0, d: 0, c: 0 }, { w: sunday, a: 5, d: 1, c: 2 }] },
  ];
  it("sums per week, counts contributors only, and keeps no names", async () => {
    const f = feedWith(answers({ "/stats/contributors": { body } }));
    expect(await f.metrics[METRICS.commits.slug].fetch(week)).toBe(5);
    expect(await f.metrics[METRICS.linesAdded.slug].fetch(week)).toBe(15);
    expect(await f.metrics[METRICS.linesRemoved.slug].fetch(week)).toBe(5);
    expect(await f.metrics[METRICS.activeContributors.slug].fetch(week)).toBe(2);
    expect(await f.metrics[METRICS.activeContributors.slug].fetch(lastWeek)).toBe(1);
    expect(await f.metrics[METRICS.commits.slug].fetch(ctx("2020-01-06", "2020-01-13", false))).toBeNull();
    expect(JSON.stringify([...parseCode(body)!])).not.toMatch(/alice|bob/);
  });
  it("sends nothing, not zero, while GitHub is still computing (202), after retrying", async () => {
    let calls = 0;
    const lines: string[] = [];
    const f = feedWith(answers({ "/stats/contributors": () => (calls++, { status: 202, body: {} }) }), "tt", lines);
    expect(await f.metrics[METRICS.commits.slug].fetch(week)).toBeNull();
    expect(await f.metrics[METRICS.linesAdded.slug].fetch(week)).toBeNull();
    expect(calls).toBe(3);
    expect(lines.filter((l) => l.includes("still computing"))).toHaveLength(1);
  });
  it("uses the answer when it is ready on the second try", async () => {
    let calls = 0;
    const f = feedWith(answers({ "/stats/contributors": () => (++calls === 1 ? { status: 202, body: {} } : { body }) }));
    expect(await f.metrics[METRICS.commits.slug].fetch(week)).toBe(5);
  });
  it("treats odd shapes as absent", () => {
    expect(parseCode([{ weeks: [{ w: "x", a: 1, d: 1, c: 1 }] }])).toBeNull();
    expect(parseCode({})).toBeNull();
  });
});

describe("issues and pull requests", () => {
  const iso = (d: string) => `${d}T10:00:00Z`;
  const issue = (number: number, created: string, closed: string | null, comments: number, extra: object = {}) => ({ number, created_at: iso(created), updated_at: iso(closed ?? created), closed_at: closed && iso(closed), comments, user: { login: "opener" }, ...extra });
  const issueRows = [
    issue(4, "2026-12-08", null, 1),
    issue(3, "2026-12-07", "2026-12-08", 0),
    issue(2, "2026-12-01", "2026-12-08", 2),
    issue(9, "2026-12-08", null, 0, { pull_request: {} }),
  ];
  const pullRows = [
    { number: 7, created_at: iso("2026-12-08"), updated_at: iso("2026-12-09"), closed_at: null, merged_at: null, user: { login: "dev" } },
    { number: 6, created_at: iso("2026-12-01"), updated_at: iso("2026-12-08"), closed_at: iso("2026-12-08"), merged_at: iso("2026-12-08"), user: { login: "dev" } },
  ];
  const routes = {
    "/repos/a/b/issues?": { body: issueRows },
    "/issues/4/comments": { body: [{ created_at: "2026-12-08T12:00:00Z", user: { login: "opener" } }, { created_at: "2026-12-08T22:00:00Z", user: { login: "helper", type: "User" } }] },
    "/issues/2/comments": { body: [{ created_at: "2026-12-02T10:00:00Z", user: { login: "bot", type: "Bot" } }, { created_at: "2026-12-01T16:00:00Z", user: { login: "helper" } }] },
    "/repos/a/b/pulls?": { body: pullRows },
    "/pulls/7/reviews": { body: [{ submitted_at: "2026-12-08T11:00:00Z", state: "COMMENTED", user: { login: "rev" } }] },
    "/pulls/6/reviews": { body: [{ submitted_at: "2026-12-02T10:00:00Z", state: "PENDING", user: { login: "rev" } }, { submitted_at: "2026-12-04T10:00:00Z", state: "APPROVED", user: { login: "rev" } }] },
    "/search/issues": () => ({ body: { total_count: 12 } }),
  };
  it("counts issues without pull requests, medians, and keeps no login", async () => {
    const f = feedWith(answers(routes));
    expect(await f.metrics[METRICS.issuesOpened.slug].fetch(week)).toBe(2);
    expect(await f.metrics[METRICS.issuesClosed.slug].fetch(week)).toBe(2);
    expect(await f.metrics[METRICS.issueCloseHours.slug].fetch(week)).toBe(median([24 * 7 - 0, 24]));
    expect(await f.metrics[METRICS.issuesOpen.slug].fetch(week)).toBe(12);
    // A week back: #4 was not open yet, #2 still was.
    expect(await f.metrics[METRICS.issuesOpen.slug].fetch(lastWeek)).toBe(12);
    expect(await f.metrics[METRICS.issuesOpen.slug].fetch(ctx("2020-01-06", "2020-01-13", false))).toBeNull();
    // Issue 4: first answer by someone else after 12 hours; issue 3 has no comments; the median is of those that have one.
    expect(await f.metrics[METRICS.issueFirstAnswerHours.slug].fetch(week)).toBe(12);
  });
  it("works back what was open in a past week, and sends nothing without today's count", async () => {
    const rows = [issue(1, "2026-12-08", null, 0), issue(2, "2026-12-09", null, 0), issue(3, "2026-12-01", null, 0)];
    const past = (search: object) => feedWith(answers({ "/repos/a/b/issues?": { body: rows }, "/search/issues": search })).metrics[METRICS.issuesOpen.slug].fetch(lastWeek);
    expect(await past({ body: { total_count: 12 } })).toBe(10);
    expect(await past({ body: { total_count: 1 } })).toBeNull();
    expect(await past({ status: 500, body: {} })).toBeNull();
  });
  it("counts pull requests, reviews (ignoring pending ones) and merge time", async () => {
    const f = feedWith(answers(routes));
    expect(await f.metrics[METRICS.prsOpened.slug].fetch(week)).toBe(1);
    expect(await f.metrics[METRICS.prsMerged.slug].fetch(week)).toBe(1);
    expect(await f.metrics[METRICS.prMergeHours.slug].fetch(week)).toBe(168);
    expect(await f.metrics[METRICS.prFirstReviewHours.slug].fetch(week)).toBe(1);
    expect(await f.metrics[METRICS.prsOpen.slug].fetch(week)).toBe(12);
    expect(await f.metrics[METRICS.prMergeHours.slug].fetch(ctx("2025-01-06", "2025-01-13", false))).toBeNull();
  });
  it("sends nothing for odd shapes", async () => {
    const lines: string[] = [];
    const f = feedWith(answers({ "/repos/a/b/issues?": { body: [{ number: "x" }] } }), "tt", lines);
    expect(await f.metrics[METRICS.issuesOpened.slug].fetch(week)).toBeNull();
    expect(lines).toHaveLength(1);
    expect(parseItems([{ number: 1, created_at: "bad", updated_at: "bad", user: { login: "a" } }], "pr")).toBeNull();
  });
  it("stops politely at a rate limit and sends nothing for what was not read", async () => {
    const lines: string[] = [];
    const urls: string[] = [];
    const f = feedWith(answers({ "/repos/a/b/issues?": { body: issueRows, headers: { "x-ratelimit-remaining": "3" } }, "/issues/": { body: [] } }, urls), "tt", lines);
    expect(await f.metrics[METRICS.issuesOpened.slug].fetch(week)).toBe(2);
    // The first lookup is refused by the stop: no further call reached GitHub, and the median is empty, not zero.
    expect(await f.metrics[METRICS.issueFirstAnswerHours.slug].fetch(week)).toBeNull();
    expect(urls).toHaveLength(1);
    expect(lines.some((l) => l.includes("nearly used up"))).toBe(true);
  });
  it("reports a 403 rate limit as one line and nothing sent", async () => {
    const lines: string[] = [];
    const f = feedWith(answers({ "/repos/a/b/pulls?": { status: 403, body: {} } }), "tt", lines);
    expect(await f.metrics[METRICS.prsOpened.slug].fetch(week)).toBeNull();
    expect(lines[0]).toMatch(/rate limit/);
  });
});

describe("CI checkouts", () => {
  const step = (name: string, conclusion = "success") => ({ name, conclusion });

  it("counts successful checkout steps, not their clean-up, and a repeated job once", () => {
    const job = { run_id: 1, name: "a", started_at: "t", steps: [step("Run actions/checkout@v4"), step("Post Run actions/checkout@v4"), step("Run tests")] };
    const failed = { run_id: 1, name: "b", started_at: "t", steps: [step("Run actions/checkout@v4", "failure")] };
    expect(countCheckouts([job, { ...job }, failed])).toBe(1);
  });

  const day = "2026-12-08";
  const actions = (refuse: (token?: string) => boolean, runs = 1) => {
    const seen: { url: string; token?: string }[] = [];
    const fetcher: Fetcher = async (url, init) => {
      const token = init.headers.authorization;
      seen.push({ url, token });
      const status = refuse(token) ? 403 : 200;
      const body = url.includes("/jobs?") ? { jobs: [{ run_id: Number(url.split("/runs/")[1].split("/")[0]), steps: [step("Run actions/checkout@v4")] }] } : { workflow_runs: Array.from({ length: Math.min(100, runs - 100 * (Number(url.split("&page=")[1]) - 1)) }, (_, i) => ({ id: 100 * (Number(url.split("&page=")[1]) - 1) + i + 1 })) };
      return { ok: status < 400, status, json: async () => body };
    };
    return { fetcher, seen };
  };
  const counted = async (fetcher: Fetcher, trafficToken: string, lines: string[] = []) => githubExtras(githubCaller(settings(trafficToken), { fetcher }), settings(trafficToken), { log: (l) => lines.push(l) }).checkouts!(day);

  it("uses the job's token when the traffic token is empty", async () => {
    const { fetcher, seen } = actions(() => false);
    expect(await counted(fetcher, "")).toBe(1);
    expect(seen.map((s) => s.token)).toEqual(["Bearer gh", "Bearer gh"]);
  });
  it("uses the traffic token, and the job's once GitHub refuses it", async () => {
    const ok = actions(() => false);
    expect(await counted(ok.fetcher, "tt")).toBe(1);
    expect(ok.seen.map((s) => s.token)).toEqual(["Bearer tt", "Bearer tt"]);
    const refused = actions((t) => t === "Bearer tt");
    expect(await counted(refused.fetcher, "tt")).toBe(1);
    expect(refused.seen.map((s) => s.token)).toEqual(["Bearer tt", "Bearer gh", "Bearer gh"]);
  });
  it("stops at the cap of calls, and sends nothing for that day", async () => {
    const { fetcher, seen } = actions(() => false, 600);
    const lines: string[] = [];
    expect(await counted(fetcher, "", lines)).toBeNull();
    expect(seen).toHaveLength(500);
    expect(lines[0]).toContain("500");
  });

  it("counts two busy days, 1,500 calls, with the traffic token, and stops at 2,000", async () => {
    const { fetcher, seen } = actions(() => false, 750);
    const lines: string[] = [];
    const { checkouts } = githubExtras(githubCaller(settings("tt"), { fetcher }), settings("tt"), { log: (l) => lines.push(l) });
    expect([await checkouts!(day), await checkouts!("2026-12-07")]).toEqual([750, 750]);
    expect(seen.length).toBeGreaterThan(1500);
    expect(await checkouts!("2026-12-06")).toBeNull();
    expect(seen).toHaveLength(2000);
    expect(lines.join()).toContain("2000");
  });

  it("counts only the last finished days", async () => {
    const asked: string[] = [];
    const source = extraMetrics({ now: () => Date.parse("2026-12-29T05:00:00Z"), checkouts: async (d) => (asked.push(d), 7) })[METRICS.ciCheckouts.slug];
    const ask = (period: string, current = false) => source.fetch({ period, current } as Parameters<typeof source.fetch>[0]);
    expect([await ask("2026-12-29", true), await ask("2026-12-28"), await ask("2026-12-20")]).toEqual([null, 7, null]);
    expect(asked).toEqual(["2026-12-28"]);
  });
});

it("takes traffic only for days two days old, and checkouts from yesterday", async () => {
  const metrics = extraMetrics({});
  expect([METRICS.views, METRICS.uniqueVisitors, METRICS.clones, METRICS.uniqueCloners].map((m) => [metrics[m.slug].settle, metrics[m.slug].lookBack])).toEqual(Array(4).fill([2, 3]));
  expect([metrics[METRICS.ciCheckouts.slug].settle, metrics[METRICS.ciCheckouts.slug].lookBack]).toEqual([1, 2]);
  const views = extraMetrics({ now: () => Date.parse("2026-12-10T05:00:00Z"), traffic: async () => ({ views: new Map(), clones: null, referrers: null, pages: null, fromDay: "2026-11-27" }) })[METRICS.views.slug];
  const ask = (period: string) => views.fetch({ period } as Parameters<typeof views.fetch>[0]);
  expect([await ask("2026-12-10"), await ask("2026-12-09"), await ask("2026-12-08")]).toEqual([null, null, 0]);
});

describe("public copies", () => {
  const sha = (n: number) => String(n).padStart(40, "0");
  const repo = (full_name: string, extra: object = {}) => ({ repository: { full_name, fork: false, private: false, ...extra } });
  const found = (...items: object[]) => ({ body: { total_count: items.length, incomplete_results: false, items } });
  const commits = (total: number) => ({ body: [{ sha: sha(1) }], headers: (total > 1 ? { link: `<https://api.github.com/x?per_page=1&page=2>; rel="next", <https://api.github.com/x?per_page=1&page=${total}>; rel="last"` } : {}) as Record<string, string> });
  const ask = (routes: Parameters<typeof answers>[0], lines: string[] = [], urls: string[] = [], current = true) =>
    feedWith(answers(routes, urls), "", lines).metrics[METRICS.publicCopies.slug].fetch(ctx("2026-12-07", "2026-12-14", current));

  it("searches at most five commits, the oldest among them", () => {
    expect(samplePositions(2000)).toEqual([2000, 1500, 1000, 500, 200]);
    expect(samplePositions(1)).toEqual([1]);
  });
  it("counts other public repositories once, without forks or itself, and prints their names", async () => {
    const lines: string[] = [];
    const urls: string[] = [];
    const items = found(repo("a/b"), repo("x/copy"), repo("X/Copy"), repo("y/fork", { fork: true }), repo("z/hidden", { private: true }));
    expect(await ask({ "/search/commits": items, "/commits?": commits(40) }, lines, urls)).toBe(1);
    expect(urls.filter((u) => u.startsWith("https://api.github.com/search/commits?q=hash:"))).toHaveLength(5);
    expect(urls.some((u) => u.includes("page=40"))).toBe(true);
    expect(lines).toEqual(["Public copy found: X/Copy"]);
  });
  it("says 0 when only the repository itself is found", async () => {
    expect(await ask({ "/search/commits": found(repo("a/b")), "/commits?": commits(1) })).toBe(0);
  });
  it("says 0 for a private repository that nothing finds, and nothing for a public one", async () => {
    const routes = (isPrivate: boolean) => ({ "/search/commits": found(), "/commits?": commits(1), "/repos/a/b": { body: { private: isPrivate } } });
    expect(await ask(routes(true))).toBe(0);
    expect(await ask(routes(false))).toBeNull();
  });
  it("sends nothing for an incomplete, cut, odd or failed answer, and prints no unsafe name", async () => {
    const bad = [
      { body: { total_count: 0, incomplete_results: true, items: [] } },
      { body: { total_count: 101, incomplete_results: false, items: [repo("x/copy")] } },
      found(repo("x/copy\n::add-mask::y")),
      found({ repository: { full_name: "x/copy" } }),
      { status: 403, body: {} },
    ];
    for (const answer of bad) {
      const lines: string[] = [];
      expect(await ask({ "/search/commits": answer, "/commits?": commits(1) }, lines)).toBeNull();
      expect(lines.join("")).not.toContain("add-mask");
    }
  });
  it("has no history: a past period reads nothing", async () => {
    const urls: string[] = [];
    expect(await ask({}, [], urls, false)).toBeNull();
    expect(urls).toEqual([]);
  });
});
