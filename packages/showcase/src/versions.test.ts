// Tests of the Version commands (GLOSSARY: Showcase Version; spec 0102 ticket 7): where a file came from, the one line that says it, the
// ancestry rule that refuses an older run, a dry run that changes nothing, `diff` of two Versions, `--format github` that lets no text act as a
// command, and that no key or token is ever printed. The server is a stand-in `fetch`; git is a stand-in answer.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkFolder } from "./run.js";
import { plan } from "./plan.js";
import { runRemote, type RemoteDeps } from "./remote.js";
import { readSource, versionLine, type VersionRow } from "./versions.js";

const KEY = ["zsk", "abcd1234", "x".repeat(24)].join("_");
const TOKEN = ["fakekey", "gh", "job"].join("-");
const JOB = "11111111-1111-4111-8111-111111111111";
const EXAMPLE = join(__dirname, "../../../docs/guides/examples/showcases/fund");
const BASE = "http://127.0.0.1:9";
const ghEnv = { GITHUB_ACTIONS: "true", GITHUB_REPOSITORY: "orion-studio/showcases", GITHUB_SHA: "A".repeat(7) + "b2c3d4", GITHUB_REF_NAME: "main", GITHUB_SERVER_URL: "https://github.com", GITHUB_RUN_ID: "77", GITHUB_ACTOR: "anna-k" };

const row = (o: Partial<VersionRow> & { seq: number }): Record<string, unknown> => ({
  digest: "d", state: "superseded", source: { kind: "git", repository: "orion-studio/showcases", commit: "9f3c2ab100000000000000000000000000000000", ref: "main", actor: "anna-k" }, restoredFrom: null,
  provenance: "verified", appliedAt: "2026-03-12T14:02:00Z", format: "ziffr.showcase/1", metaLabel: "Orion fund, second round", pinned: false, bundleKept: true, result: null, ...o,
});

function stand(versions: Record<string, unknown>[], extra: { putStatus?: string; versionPlans?: Record<number, unknown> } = {}) {
  const seen: { method: string; path: string; headers: Record<string, string>; body: string }[] = [];
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fakeFetch = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const path = u.pathname + u.search;
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    seen.push({ method: init.method ?? "GET", path, headers, body: typeof init.body === "string" ? init.body : "" });
    if (u.hostname === "token.github.test") return json(200, { value: TOKEN });
    if (path === "/api/showcase/v1/auth/exchange") return json(200, { key: KEY });
    if (path === "/api/showcase/v1/status") return json(200, { formats: ["ziffr.showcase/1"], runnerVersion: 3, partner: { name: "Acme", slug: "acme" }, quota: { used: 1, max: 5 } });
    if (path === "/api/showcase/v1/showcases") return json(200, { showcases: [{ name: "demo", state: "live", expiresAt: "2027-01-01T00:00:00Z" }] });
    if (path === "/api/showcase/v1/showcases/demo") return json(200, { showcase: {} });
    if (path === "/api/showcase/v1/showcases/demo/versions") return json(200, { versions });
    const vm = /\/versions\/(\d+)$/.exec(path);
    if (vm) return json(200, { version: { seq: Number(vm[1]), plan: extra.versionPlans?.[Number(vm[1])] } });
    if (path === "/api/showcase/v1/showcases/demo" && init.method === "PUT") return json(200, { status: extra.putStatus ?? "stored", workspaces: 2 });
    if (path === "/api/showcase/v1/showcases/demo/apply?dryRun=1") return json(200, { wouldApply: true, workspaces: [{ slug: "a", action: "built" }], newVersion: true, changes: [] });
    if (path === "/api/showcase/v1/showcases/demo/apply" || path === "/api/showcase/v1/showcases/demo/verify") return json(202, { job: { id: JOB, kind: path.endsWith("verify") ? "verify" : "apply", state: "queued" } });
    if (path === `/api/showcase/v1/jobs/${JOB}`) {
      const last = [...seen].reverse().find((s) => s.method === "POST")!;
      const verify = last.path.endsWith("/verify");
      return json(200, { job: { id: JOB, kind: verify ? "verify" : "apply", state: "done", report: verify ? { ok: true, total: 3 } : { workspaces: { built: 1, rebuilt: 0, unchanged: 0 } } } });
    }
    return json(404, { error: { message: "No such page." } });
  }) as unknown as typeof fetch;
  return { seen, fakeFetch };
}

const depsFor = (fakeFetch: typeof fetch, over: Partial<RemoteDeps> = {}): RemoteDeps => ({
  fetch: fakeFetch, env: { ZIFFR_SHOWCASE_KEY: KEY, ...ghEnv }, sleep: async () => {}, progress: () => {}, now: () => 0, checkMode: false, gitIsAncestor: async () => "yes", ...over,
});
const go = (deps: RemoteDeps, ...a: string[]) => runRemote([...a, "--server", BASE], deps);

describe("where a file came from", () => {
  it("is read from GitHub, from GitLab, or from the flags, and a flag wins", () => {
    const g = readSource(ghEnv, {});
    expect(g).toMatchObject({ ok: true, source: { repository: "orion-studio/showcases", commit: "aaaaaaab2c3d4", ref: "main", actor: "anna-k", run: "https://github.com/orion-studio/showcases/actions/runs/77" } });
    const l = readSource({ GITLAB_CI: "true", CI_PROJECT_PATH: "grp/sub/showcases", CI_COMMIT_SHA: "9f3c2ab", CI_COMMIT_REF_NAME: "main", CI_PIPELINE_URL: "https://gitlab.com/grp/sub/showcases/-/pipelines/5", GITLAB_USER_LOGIN: "anna" }, {});
    expect(l).toMatchObject({ ok: true, source: { repository: "grp/sub/showcases", commit: "9f3c2ab" } });
    expect(readSource(ghEnv, { commit: "1234567" })).toMatchObject({ ok: true, source: { commit: "1234567" } });
  });
  it("says what is missing, and leaves out a doubtful value", () => {
    expect(readSource({}, {})).toMatchObject({ ok: false });
    expect(readSource({}, { repository: "a/b", commit: "zzz" })).toMatchObject({ ok: false });
    const odd = readSource({}, { repository: "a/b", commit: "abcdef1", actor: "anna\nk", run: "http://x.test" });
    expect(odd).toMatchObject({ ok: true });
    expect((odd as { source: Record<string, unknown> }).source).not.toHaveProperty("actor");
    expect((odd as { source: Record<string, unknown> }).source).not.toHaveProperty("run");
  });
});

describe("the line of decision 17", () => {
  it("says where, who, when, which Version, and that the live Version is behind", () => {
    const r = row({ seq: 12 }) as unknown as VersionRow;
    const line = versionLine(r, row({ seq: 14 }) as unknown as VersionRow);
    expect(line).toBe("Applied from orion-studio/showcases commit 9f3c2ab (main) by anna-k, 12 Mar 14:02 UTC, Version 12 'Orion fund, second round', check passed, verified. Live is Version 12; the repository is at Version 14");
    expect(versionLine(row({ seq: 3, source: { kind: "rollback" }, restoredFrom: 1, provenance: "stated" }) as unknown as VersionRow)).toContain("Restored from Version 1 by a rollback");
  });
});

describe("apply-from-git", () => {
  const live = row({ seq: 14, state: "live" });
  it("refuses an older run in words and sends nothing", async () => {
    const s = stand([live]);
    const r = await go(depsFor(s.fakeFetch, { gitIsAncestor: async () => "no" }), "apply-from-git", "demo", EXAMPLE);
    expect(r.code).toBe(1);
    expect(r.out.join("\n")).toBe("The live Showcase is already at a newer commit (9f3c2ab). To go back, use showcase rollback.");
    expect(s.seen.some((x) => x.method === "PUT" || x.path.endsWith("/apply"))).toBe(false);
  });
  it("refuses when the live commit is not in the checkout, rather than guess", async () => {
    const s = stand([live]);
    const r = await go(depsFor(s.fakeFetch, { gitIsAncestor: async () => "unknown" }), "apply-from-git", "demo", EXAMPLE);
    expect(r.code).toBe(1);
    expect(r.out.join(" ")).toContain("fetch-depth: 0");
  });
  it("refuses a short live commit, which a tag in the checkout could stand in for", async () => {
    const s = stand([row({ seq: 14, state: "live", source: { kind: "git", repository: "orion-studio/showcases", commit: "9f3c2ab1", ref: "main" } })]);
    const r = await go(depsFor(s.fakeFetch, { gitIsAncestor: async () => { throw new Error("not asked"); } }), "apply-from-git", "demo", EXAMPLE);
    expect(r.code).toBe(1);
    expect(r.out.join(" ")).toContain("not one that can be compared");
  });
  it("sends progress lines through the GitHub escaping with --format github", async () => {
    const evil = "o/r::%0A\n##[error]x";
    const s = stand([row({ seq: 4, state: "live", source: { kind: "git", repository: evil, commit: "abcdef1", ref: "main" } })]);
    const lines: string[] = [];
    const d = depsFor(s.fakeFetch);
    await go({ ...d, progress: (l: string) => lines.push(l) }, "apply-from-git", "demo", EXAMPLE, "--format", "github");
    const text = lines.join("\n");
    expect(text).toContain("not from");
    expect(text).not.toContain("::");
    expect(text).not.toContain("##[");
    expect(lines.every((l) => !l.includes("\n"))).toBe(true);
  });
  it("refuses to undo a rollback", async () => {
    const s = stand([row({ seq: 15, state: "live", source: { kind: "rollback" }, restoredFrom: 12 })]);
    const r = await go(depsFor(s.fakeFetch), "apply-from-git", "demo", EXAMPLE);
    expect(r.code).toBe(1);
    expect(r.out.join(" ")).toContain("undo it");
  });
  it("stores with its source, applies expecting the live Version, reads back, and prints no key", async () => {
    const asked: string[] = [];
    const s = stand([live]);
    const r = await go(depsFor(s.fakeFetch, { gitIsAncestor: async (c) => { asked.push(c); return "yes"; } }), "apply-from-git", "demo", EXAMPLE);
    expect(r.code).toBe(0);
    expect(asked).toEqual(["9f3c2ab100000000000000000000000000000000"]);
    const put = s.seen.find((x) => x.method === "PUT")!;
    expect(JSON.parse(put.headers["x-showcase-source"]!)).toMatchObject({ kind: "git", repository: "orion-studio/showcases", ref: "main", actor: "anna-k" });
    expect(put.headers["x-showcase-expect-live"]).toBe("14");
    const apply = s.seen.find((x) => x.method === "POST" && x.path.endsWith("/apply"))!;
    expect(JSON.parse(apply.body)).toMatchObject({ expectLive: 14, source: { commit: "aaaaaaab2c3d4" } });
    expect(s.seen.some((x) => x.path.endsWith("/verify"))).toBe(true);
    expect(r.out.join("\n")).not.toContain(KEY);
    expect(JSON.stringify(s.seen.map((x) => x.path))).not.toContain(KEY);
  });
  it("on a first apply expects no Version", async () => {
    const s = stand([]);
    const r = await go(depsFor(s.fakeFetch), "apply-from-git", "demo", EXAMPLE);
    expect(r.code).toBe(0);
    expect(s.seen.find((x) => x.method === "PUT")!.headers["x-showcase-expect-live"]).toBe("none");
  });
  it("reports a live Version from another repository and goes on, expecting it", async () => {
    const s = stand([row({ seq: 4, state: "live", source: { kind: "git", repository: "other/repo", commit: "abcdef1", ref: "main" } })]);
    const r = await go(depsFor(s.fakeFetch, { gitIsAncestor: async () => { throw new Error("not asked"); } }), "apply-from-git", "demo", EXAMPLE);
    expect(r.code).toBe(0);
    expect(r.out.join("\n")).toContain("not from orion-studio/showcases");
    expect(s.seen.find((x) => x.method === "PUT")!.headers["x-showcase-expect-live"]).toBe("4");
  });
  it("with --dry-run changes nothing", async () => {
    const s = stand([live]);
    const r = await go(depsFor(s.fakeFetch), "apply-from-git", "demo", EXAMPLE, "--dry-run");
    expect(r.code).toBe(0);
    expect(r.out[0]).toBe("Dry run: nothing was changed.");
    expect(s.seen.some((x) => x.method === "PUT" || x.path.endsWith("/apply"))).toBe(false);
    expect(s.seen.find((x) => x.path.endsWith("dryRun=1"))!.headers["x-showcase-expect-live"]).toBe("14");
  });
  it("says what is missing before any key is asked for", async () => {
    const s = stand([live]);
    const r = await go(depsFor(s.fakeFetch, { env: {} }), "apply-from-git", "demo", EXAMPLE);
    expect(r.code).toBe(2);
    expect(r.out.join(" ")).toContain("--source-repository");
    expect(s.seen).toHaveLength(0);
  });
  it("takes the job's own token when there is no key, and never prints either", async () => {
    const s = stand([live]);
    const env = { ...ghEnv, ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.github.test/token?x=1", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "fakekey-bearer" };
    const r = await go(depsFor(s.fakeFetch, { env }), "apply-from-git", "demo", EXAMPLE);
    expect(r.code).toBe(0);
    expect(s.seen.some((x) => x.path === "/api/showcase/v1/auth/exchange")).toBe(true);
    expect([...r.out, ...s.seen.map((x) => x.path)].join("\n")).not.toMatch(new RegExp(`${KEY}|${TOKEN}|fakekey-bearer`));
  });
});

describe("versions, status, list and diff", () => {
  const rows = [row({ seq: 15, state: "held" }), row({ seq: 14, state: "live" }), row({ seq: 13 })];
  it("prints the line for each Version, in status and in list", async () => {
    const s = stand(rows);
    const v = await go(depsFor(s.fakeFetch), "versions", "demo");
    expect(v.out).toHaveLength(3);
    expect(v.out[1]).toContain("Version 14 'Orion fund, second round', check passed, verified. Live is Version 14; the repository is at Version 15");
    expect((await go(depsFor(s.fakeFetch), "status", "demo")).out.join("\n")).toContain("Applied from orion-studio/showcases commit 9f3c2ab");
    expect((await go(depsFor(s.fakeFetch), "list")).out.join("\n")).toContain("  Applied from orion-studio/showcases commit 9f3c2ab");
  });
  it("says in words what live and previous build differently, from the plans alone", async () => {
    const checked = checkFolder(EXAMPLE);
    if (typeof checked === "string" || !checked.expanded) throw new Error("fixture");
    const a = plan(checked.expanded);
    const b = { ...a, organisation: "Orion Logistics" };
    const s = stand(rows, { versionPlans: { 13: a, 14: b } });
    const r = await go(depsFor(s.fakeFetch), "diff", "demo", "previous", "live");
    expect(r.code).toBe(0);
    expect(r.out[0]).toBe("Version 13 compared with Version 14:");
    expect(r.out.join("\n")).toContain("Orion Logistics");
    expect((await go(depsFor(s.fakeFetch), "diff", "demo", "99", "live")).out.join(" ")).toContain("There is no Version 99");
    const folder = await go(depsFor(s.fakeFetch), "diff", "demo", "13", EXAMPLE);
    expect(folder.out.join("\n")).toContain("No difference");
  });
});

describe("--format github", () => {
  it("makes a failure an annotation, and no text of a file or a server can start a command", async () => {
    const s = stand([row({ seq: 14, state: "live", metaLabel: "::set-output name=x::y" })]);
    const failed = await go(depsFor(s.fakeFetch, { gitIsAncestor: async () => "no" }), "apply-from-git", "demo", EXAMPLE, "--format", "github");
    expect(failed.code).toBe(1);
    expect(failed.out[0]).toMatch(/^::error title=Showcase::The live Showcase is already at a newer commit/);
    const v = await go(depsFor(s.fakeFetch), "versions", "demo", "--format", "github");
    for (const line of v.out) expect(line).not.toMatch(/(^|\s)::/);
    expect(v.out.join("\n")).toContain(": :set-output");
  });
});
