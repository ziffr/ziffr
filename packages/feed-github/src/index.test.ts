import { describe, expect, it } from "vitest";
import { countBefore, figuresFrom, fileLabel, githubFeed, githubReader, METRICS, readRepo, settingsFrom, type Fetcher } from "./index.js";

const asset = (name: string, download_count: number) => ({ name, download_count });
const releases = [
  { tag_name: "v0.12.1", published_at: "2026-12-05T10:00:00Z", assets: [asset("compose.yml", 69), asset("install.sh", 1), asset("other.zip", 500)] },
  { tag_name: "v0.11.0", published_at: "2026-12-01T10:00:00Z", assets: [asset("compose.yml", 30)] },
  { tag_name: "v0.0.1", draft: true, published_at: "2026-12-01T11:00:00Z", assets: [asset("compose.yml", 9)] },
  { tag_name: "", assets: [asset("compose.yml", 9)] },
];
const repoJson = { stargazers_count: 7, forks_count: 2, subscribers_count: 3 };
const ctx = (period: string, periodEnd: string, current: boolean) => ({ slug: "x", period, periodEnd, current, metric: {} as never });
const today = ctx("2026-12-09", "2026-12-10", true);

describe("figuresFrom", () => {
  it("keeps every release file, not only chosen ones, and leaves out drafts", () => {
    const f = figuresFrom(repoJson, releases);
    expect(f.files).toEqual([
      { tag: "v0.12.1", file: "compose.yml", count: 69 },
      { tag: "v0.12.1", file: "install.sh", count: 1 },
      { tag: "v0.12.1", file: "other.zip", count: 500 },
      { tag: "v0.11.0", file: "compose.yml", count: 30 },
    ]);
    expect(f.releaseTimes).toHaveLength(2);
    expect([f.stars, f.forks, f.watchers]).toEqual([7, 2, 3]);
  });
  it("leaves out what is not a count, and gives no figure rather than zero", () => {
    const f = figuresFrom(null, [{ tag_name: "v1", assets: [asset("a", -3), { name: "b", download_count: "5" }, { name: "", download_count: 1 }, null] }, null, { tag_name: "v2", assets: "x" }]);
    expect(f.stars).toBeNull();
    expect(f.watchers).toBeNull();
    expect(f.files).toEqual([]);
  });
});

describe("fileLabel", () => {
  it("stays within 200 characters", () => expect(fileLabel({ tag: "t".repeat(500), file: "f".repeat(500) }).length).toBeLessThanOrEqual(200));
});

describe("countBefore", () => {
  const day = (d: number) => Date.UTC(2026, 11, d);
  it("takes the later ones from the total", () => expect(countBefore(5, [day(8), day(6), day(2)], true, day(5))).toBe(3));
  it("is absent when the list does not reach back far enough", () => expect(countBefore(500, [day(8), day(6)], false, day(2))).toBeNull());
  it("is known when the list reaches back past the end", () => expect(countBefore(500, [day(8), day(1)], false, day(2))).toBe(499));
});

describe("githubFeed", () => {
  const feed = githubFeed(async () => figuresFrom(repoJson, releases));
  it("sends today's counts, the downloads as a Breakdown by release and file", async () => {
    expect(await feed.metrics[METRICS.downloads.slug].fetch(today)).toEqual({
      value: 600,
      breakdown: [
        { label: "v0.12.1 / compose.yml", value: 69 },
        { label: "v0.12.1 / install.sh", value: 1 },
        { label: "v0.12.1 / other.zip", value: 500 },
        { label: "v0.11.0 / compose.yml", value: 30 },
      ],
    });
    expect(await feed.metrics[METRICS.stars.slug].fetch(today)).toBe(7);
    expect(await feed.metrics[METRICS.forks.slug].fetch(today)).toBe(2);
    expect(await feed.metrics[METRICS.watchers.slug].fetch(today)).toBe(3);
  });
  it("counts the releases published in a period, also in the past", async () => {
    expect(await feed.metrics[METRICS.releases.slug].fetch(ctx("2026-12-05", "2026-12-06", false))).toBe(1);
    expect(await feed.metrics[METRICS.releases.slug].fetch(ctx("2026-12-06", "2026-12-07", false))).toBe(0);
  });
  it("gives downloads and watchers no value for past periods", async () => {
    const past = ctx("2026-12-01", "2026-12-02", false);
    expect(await feed.metrics[METRICS.downloads.slug].fetch(past)).toBeNull();
    expect(await feed.metrics[METRICS.watchers.slug].fetch(past)).toBeNull();
    expect(await feed.metrics[METRICS.stars.slug].fetch(past)).toBeNull();
  });
  it("fills the star and fork history from their dates", async () => {
    const d = (n: number) => Date.UTC(2026, 11, n);
    const withHistory = githubFeed(async () => figuresFrom(repoJson, releases), { stars: async () => ({ times: [d(8), d(3)], complete: false }), forks: async () => { throw new Error("boom"); } });
    expect(await withHistory.metrics[METRICS.stars.slug].fetch(ctx("2026-12-05", "2026-12-06", false))).toBe(6);
    expect(await withHistory.metrics[METRICS.forks.slug].fetch(ctx("2026-12-05", "2026-12-06", false))).toBeNull();
  });
  it("sends nothing for a figure GitHub did not give", async () => {
    const none = githubFeed(async () => figuresFrom({}, releases));
    expect(await none.metrics[METRICS.stars.slug].fetch(today)).toBeNull();
    expect(await none.metrics[METRICS.watchers.slug].fetch(today)).toBeNull();
  });
});

describe("githubReader", () => {
  it("reads the repository and every page of releases, sending the token only to GitHub", async () => {
    const urls: string[] = [];
    const page = (n: number) => Array.from({ length: n }, (_, i) => ({ tag_name: `v${i}`, assets: [asset("compose.yml", 1)] }));
    const fetcher: Fetcher = async (url, init) => {
      urls.push(url);
      expect(url.startsWith("https://api.github.com/repos/ziffr/ziffr")).toBe(true);
      expect(init.headers.authorization).toBe("Bearer t");
      expect(init.redirect).toBe("error");
      const body = url.includes("&page=1") ? page(100) : url.includes("&page=2") ? page(5) : repoJson;
      return { ok: true, status: 200, json: async () => body };
    };
    const f = await readRepo({ repo: "ziffr/ziffr", githubToken: "t" }, { fetcher });
    expect(urls).toHaveLength(3);
    expect(f.files).toHaveLength(105);
  });
  it("reads star dates from the newest page backwards and keeps no login", async () => {
    const urls: string[] = [];
    const fetcher: Fetcher = async (url, init) => {
      urls.push(url);
      expect(init.headers.accept).toBe("application/vnd.github.star+json");
      return { ok: true, status: 200, json: async () => [{ starred_at: "2026-12-01T00:00:00Z", user: { login: "x" } }, { starred_at: "2026-12-02T00:00:00Z", user: { login: "y" } }] };
    };
    const got = await githubReader({ repo: "a/b", githubToken: "" }, { fetcher }).starTimes(150);
    expect(urls[0]).toContain("page=2");
    expect(urls[1]).toContain("page=1");
    expect(got?.complete).toBe(true);
    expect(got?.times[0]).toBe(Date.parse("2026-12-02T00:00:00Z"));
    expect(JSON.stringify(got)).not.toContain("login");
  });
  it("explains a missing repository and a rate limit", async () => {
    const answer = (status: number): Fetcher => async () => ({ ok: false, status, json: async () => ({}) });
    await expect(readRepo({ repo: "a/b", githubToken: "" }, { fetcher: answer(404) })).rejects.toThrow(/does not know/);
    await expect(readRepo({ repo: "a/b", githubToken: "" }, { fetcher: answer(403) })).rejects.toThrow(/rate limit/);
  });
});

describe("settingsFrom", () => {
  const base = { ZIFFR_GITHUB_FEED_KEY: "zk_x", ZIFFR_GITHUB_FEED_URL: "https://a" };
  it("is off without a Feed Key", () => expect(settingsFrom({})).toBeNull());
  it("needs the address of the Workspace and a plausible repository", () => {
    expect(() => settingsFrom({ ZIFFR_GITHUB_FEED_KEY: "zk_x" })).toThrow(/ZIFFR_GITHUB_FEED_URL/);
    expect(() => settingsFrom({ ...base, ZIFFR_GITHUB_REPO: "../x" })).toThrow(/owner\/name/);
  });
  it("takes the repository the Action runs in, else ZIFFR_GITHUB_REPO, else says so", () => {
    expect(settingsFrom({ ...base, GITHUB_REPOSITORY: "me/mine", ZIFFR_GITHUB_REPO: "x/y" })?.repo).toBe("me/mine");
    expect(settingsFrom({ ...base, ZIFFR_GITHUB_REPO: "x/y" })).toEqual({ repo: "x/y", feedUrl: "https://a", feedKey: "zk_x", githubToken: "", trafficToken: "", securityAlerts: false });
    expect(() => settingsFrom(base)).toThrow(/No repository/);
    expect(settingsFrom({ ...base, GITHUB_REPOSITORY: "me/mine", ZIFFR_GITHUB_TRAFFIC_TOKEN: " tt " })?.trafficToken).toBe("tt");
  });
});
