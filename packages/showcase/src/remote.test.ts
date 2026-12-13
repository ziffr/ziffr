// Tests of the remote mode (GLOSSARY: Showcase Key): a folder goes from check to a built Showcase against a stand-in server with no
// database key on the machine, and the key is never printed, never in an address, and only read from a file only its owner may read.
import { chmodSync, cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readKey, runRemote, serverAddress, type RemoteDeps } from "./remote.js";

// Built, not written out, so no secret scanner takes it for a real key.
const PART = "x".repeat(24);
const KEY = ["zsk", "abcd1234", PART].join("_");
const GH_TOKEN = ["fakekey", "gh", "job"].join("-");
const JOB = "11111111-1111-4111-8111-111111111111";
const EXAMPLE = join(__dirname, "../../../docs/guides/examples/showcases/fund");

let server: Server;
let base: string;
let seen: { method: string; url: string; auth: string | undefined; body: Buffer }[];
let formats: string[];
let polls: number;
let made: boolean;
let linkAnswer: string | undefined;
let loginAnswer: ((res: import("node:http").ServerResponse) => void) | undefined;
let evilReport: boolean;
let evilMistake: boolean;
let dryRefusals: string[];
const ESC = "\u001b[31mX\u001b]0;pwn\u0007";
let deps: RemoteDeps;
let progress: string[];

const json = (res: import("node:http").ServerResponse, status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const read = (req: IncomingMessage) => new Promise<Buffer>((r) => { const c: Buffer[] = []; req.on("data", (d) => c.push(d)); req.on("end", () => r(Buffer.concat(c))); });

beforeEach(async () => {
  seen = []; formats = ["ziffr.showcase/1"]; polls = 0; made = false; linkAnswer = undefined; loginAnswer = undefined; evilReport = false; evilMistake = false; progress = []; dryRefusals = [];
  server = createServer(async (req, res) => {
    const body = await read(req);
    seen.push({ method: req.method!, url: req.url!, auth: req.headers.authorization, body });
    const u = req.url!;
    if (u === "/api/showcase/v1/auth/exchange" && req.method === "POST") {
      const sent = JSON.parse(body.toString("utf8")) as { token?: string };
      return sent.token === GH_TOKEN ? json(res, 200, { key: KEY, expiresAt: "2027-01-01T10:15:00Z", showcase: "demo" }) : json(res, 401, { error: { code: "unauthorized", message: "The token is not accepted." } });
    }
    if (req.headers.authorization !== `Bearer ${KEY}`) return json(res, 401, { error: { code: "unauthorized", message: "The key does not work." } });
    if (u === "/api/showcase/v1/status") return json(res, 200, { formats, runnerVersion: 3, partner: { name: "Acme Consulting", slug: "acme" }, quota: { used: 1, max: 10 } });
    if (u === "/api/showcase/v1/showcases" && req.method === "POST") { made = true; return json(res, 201, { showcase: { name: "demo" } }); }
    if (u === "/api/showcase/v1/showcases/demo" && req.method === "GET") return made ? json(res, 200, { showcase: {} }) : json(res, 404, { error: { code: "not_found", message: "No such Showcase." } });
    if (u.startsWith("/api/showcase/v1/kpis?")) return json(res, 200, { kpis: u.includes("industry=energy") ? [] : [{ name: ESC, function: "sales", unit: "count", goodDirection: "up", calculated: false, formula: "", source: "seed", agreed: 0, accepted: 0, changed: 0 }, { name: "Fake number", function: "finance", unit: "EUR", goodDirection: "", calculated: true, formula: "a - b", source: "interviews", agreed: 3, accepted: 0, changed: 0 }] });
    if (u === "/api/showcase/v1/login" && req.method === "POST") return loginAnswer ? loginAnswer(res) : json(res, 201, { url: `${base}/showcase/partner/enter#t=fakekeytoken`, expiresAt: "2027-01-01T10:10:00Z" });
    if (u === "/api/showcase/v1/showcases/demo/links" && linkAnswer !== undefined) return json(res, 200, { link: linkAnswer });
    if (u === "/api/showcase/v1/showcases/demo" && req.method === "PUT" && evilMistake) return json(res, 422, { ok: false, errors: [{ message: ESC, fix: ESC }], mistakes: [{ path: ESC, message: ESC, fix: ESC, line: ESC, allowed: [ESC], limit: ESC, didYouMean: ESC, extra: ESC }] });
    if (u === "/api/showcase/v1/showcases/demo" && req.method === "PUT") return json(res, 201, { status: "stored", digest: req.headers["x-showcase-digest"], workspaces: 2 });
    if (u === "/api/showcase/v1/showcases/demo/apply?dryRun=1") return json(res, 200, { ok: true, wouldApply: dryRefusals.length === 0, refusals: dryRefusals, workspaces: [{ slug: "a", action: "built" }, { slug: "b", action: "unchanged" }], removed: ["c"], changes: ["Added Workspace a."], newVersion: true, live: 3 });
    if (u === "/api/showcase/v1/showcases/demo/apply") return json(res, 202, { job: { id: JOB, kind: "apply", state: "queued" } });
    if (u === "/api/showcase/v1/showcases/demo/verify") return json(res, 202, { job: { id: JOB, kind: "verify", state: "queued" } });
    if (u === "/api/showcase/v1/showcases/demo" && req.method === "DELETE") return json(res, 202, { job: { id: JOB, kind: "delete", state: "queued" } });
    if (u === "/api/showcase/v1/showcases/demo" && req.method === "PATCH") return json(res, 200, { showcase: { expiresAt: "2027-02-01T00:00:00Z" } });
    if (u === `/api/showcase/v1/jobs/${JOB}`) {
      polls++;
      const last = [...seen].reverse().find((s) => s.method !== "GET")!;
      const kind = last.url.endsWith("/verify") ? "verify" : last.method === "DELETE" ? "delete" : "apply";
      if (polls === 1) return json(res, 200, { job: { id: JOB, kind, state: "running", progress: { done: 1, total: 3, step: "Built Workspace 1 of 2" } } });
      const report = evilReport ? { workspaces: { built: ESC, rebuilt: ESC, unchanged: ESC }, todo: [ESC] } : kind === "verify" ? { ok: true, total: 40 } : kind === "delete" ? { deleted: true } : { workspaces: { built: 2, rebuilt: 0, unchanged: 0 }, todo: ["Connect the CRM"] };
      return json(res, 200, { job: { id: JOB, kind, state: "done", progress: { done: 3, total: 3, step: "Built" }, report } });
    }
    res.writeHead(404); res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  deps = { fetch, env: { ZIFFR_SHOWCASE_KEY: KEY }, sleep: async () => {}, progress: (l) => progress.push(l), now: (() => { let t = 0; return () => (t += 1000); })(), checkMode: true };
});
afterEach(() => new Promise<void>((r) => server.close(() => r())));

const go = (...a: string[]) => runRemote([...a, "--server", base], deps);
const everything = (r: { out: string[] }) => [...r.out, ...progress, JSON.stringify(seen.map((s) => [s.method, s.url]))].join("\n");

describe("a folder from check to a built Showcase", () => {
  it("needs no database key on the machine, and never shows the Showcase Key", async () => {
    for (const k of Object.keys(process.env)) if (k.startsWith("SUPABASE_")) vi.stubEnv(k, "");
    for (const k of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_ANON_KEY"]) vi.stubEnv(k, undefined as unknown as string);
    const folder = mkdtempSync(join(tmpdir(), "sc-"));
    cpSync(EXAMPLE, folder, { recursive: true });
    const pushed = await go("push", "demo", folder);
    expect(pushed.code, pushed.out.join("\n")).toBe(0);
    expect(pushed.out[0]).toBe("Stored: demo (2 Workspaces).");
    expect(made).toBe(true);
    const put = seen.find((s) => s.method === "PUT")!;
    expect(put.body.subarray(0, 2).toString()).toBe("PK");
    const applied = await go("apply", "demo");
    expect(applied.code).toBe(0);
    expect(applied.out).toEqual(["Built: 2 new, 0 rebuilt, 0 unchanged Workspaces.", "Left for a person to connect:", "  - Connect the CRM"]);
    expect(progress.some((l) => l.startsWith("Built Workspace 1 of 2 (1 of 3)"))).toBe(true);
    for (const text of [everything(pushed), everything(applied)]) expect(text).not.toContain(PART);
    expect(seen.every((s) => !s.url.includes(PART) && s.auth === `Bearer ${KEY}`)).toBe(true);
  });

  it("--dry-run asks without queueing, tells the plan and ends 1 when an apply would be refused", async () => {
    const folder = mkdtempSync(join(tmpdir(), "sc-"));
    cpSync(EXAMPLE, folder, { recursive: true });
    const r = await go("apply", "--dry-run", "--expect-live", "2", "--source", "orion/showcases@9F3C2AB", "demo", folder);
    expect(r.code, r.out.join("\n")).toBe(0);
    expect(r.out).toEqual(["Dry run: nothing was changed.", "Would be built: 1 new, 0 rebuilt, 1 unchanged Workspaces.", "  a: built", "  b: unchanged", "Would be taken down: c.", "This would be a new Version.", "  Added Workspace a."]);
    const asked = seen.find((s) => s.url.endsWith("?dryRun=1"))!;
    expect(asked.method).toBe("POST");
    expect(asked.body.subarray(0, 2).toString()).toBe("PK");
    expect(seen.some((s) => s.method === "PUT" || s.url.includes("/jobs/"))).toBe(false);
    dryRefusals = ["You expected Version 2 to be live, but Version 3 is live."];
    const refused = await go("apply", "--dry-run", "demo");
    expect(refused.code).toBe(1);
    expect(refused.out.join("\n")).toContain("An apply would be refused:");
  });

  it("--expect-live and --source go with a real apply as its body; bad values and other commands are refused", async () => {
    const r = await go("apply", "--expect-live", "none", "--source", "orion/showcases@9f3c2ab", "demo");
    expect(r.code).toBe(0);
    const queued = seen.find((s) => s.url.endsWith("/demo/apply"))!;
    expect(JSON.parse(queued.body.toString())).toEqual({ expectLive: null, source: { kind: "git", repository: "orion/showcases", commit: "9f3c2ab" } });
    for (const bad of [["apply", "--expect-live", "x", "demo"], ["apply", "--source", "nonsense", "demo"], ["verify", "--dry-run", "demo"]]) expect((await go(...bad)).code, bad.join(" ")).toBe(2);
  });

  it("refuses a file the server does not build, before sending it", async () => {
    formats = ["ziffr.showcase/2"];
    const folder = mkdtempSync(join(tmpdir(), "sc-"));
    cpSync(EXAMPLE, folder, { recursive: true });
    const r = await go("push", "demo", folder);
    expect(r.code).toBe(1);
    expect(r.out[0]).toContain("Update it: npm install -g @ziffr/showcase@latest");
    expect(seen.some((s) => s.method === "PUT")).toBe(false);
  });

  it("does not send a folder with mistakes", async () => {
    const folder = mkdtempSync(join(tmpdir(), "sc-"));
    writeFileSync(join(folder, "showcase.json"), '{"format":"ziffr.showcase/1","bogus":1}');
    const r = await go("push", "demo", folder);
    expect(r.code).toBe(1);
    expect(r.out[0]).toContain("nothing was sent");
    expect(seen.some((s) => s.method === "PUT")).toBe(false);
  });
});

describe("push --oidc (a GitHub Actions job, no key on the machine)", () => {
  const GH = "https://actions.example.test/token";
  const job = (over: Partial<RemoteDeps["env"]> = {}, token: string = GH_TOKEN): RemoteDeps => ({
    ...deps,
    env: { ACTIONS_ID_TOKEN_REQUEST_URL: `${GH}?x=1`, ACTIONS_ID_TOKEN_REQUEST_TOKEN: "fakekeyrequest", ...over },
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).startsWith(GH)) {
        asked.push({ url: String(url), auth: new Headers(init?.headers).get("authorization") });
        return new Response(JSON.stringify({ value: token }), { status: 200 });
      }
      return fetch(url, init);
    }) as typeof fetch,
  });
  let asked: { url: string; auth: string | null }[];
  beforeEach(() => { asked = []; });

  it("asks GitHub for a token for this server, exchanges it, and pushes with the short key, never printing either", async () => {
    const r = await runRemote(["push", "demo", EXAMPLE, "--oidc", "--server", base], job());
    expect(r.code).toBe(0);
    expect(new URL(asked[0].url).searchParams.get("audience")).toBe(base);
    expect(asked[0].auth).toBe("Bearer fakekeyrequest");
    expect(seen.find((x) => x.url === "/api/showcase/v1/auth/exchange")).toBeDefined();
    expect(JSON.parse(seen.find((x) => x.url === "/api/showcase/v1/auth/exchange")!.body.toString())).toEqual({ token: GH_TOKEN, showcase: "demo" });
    expect(seen.some((x) => x.method === "PUT" && x.auth === `Bearer ${KEY}`)).toBe(true);
    expect(everything(r)).not.toContain(KEY);
    expect(everything(r)).not.toContain(GH_TOKEN);
  });
  it("sends the Partner when given", async () => {
    await runRemote(["push", "demo", EXAMPLE, "--oidc", "--partner", "acme", "--server", base], job());
    expect(JSON.parse(seen.find((x) => x.url === "/api/showcase/v1/auth/exchange")!.body.toString())).toMatchObject({ partner: "acme" });
  });
  it("says what is missing outside a job with id-token: write, and refuses a plain-http token address", async () => {
    const none = await runRemote(["push", "demo", EXAMPLE, "--oidc", "--server", base], { ...deps, env: {} });
    expect(none.out.join(" ")).toContain("id-token: write");
    expect(none.code).toBe(2);
    const plain = await runRemote(["push", "demo", EXAMPLE, "--oidc", "--server", base], job({ ACTIONS_ID_TOKEN_REQUEST_URL: "http://actions.example.test/t" }));
    expect(plain.code).toBe(2);
    expect(seen).toEqual([]);
  });
  it("says the server's refusal in one plain sentence", async () => {
    const r = await runRemote(["push", "demo", EXAMPLE, "--oidc", "--server", base], job({}, "fakekey-other"));
    expect(r.code).toBe(1);
    expect(r.out.join(" ")).toContain("did not accept the token");
  });
  it("does not mix with a key file or a command that names no Showcase", async () => {
    expect((await runRemote(["push", "demo", EXAMPLE, "--oidc", "--key-file", "k", "--server", base], job())).code).toBe(2);
    expect((await runRemote(["list", "--oidc", "--server", base], job())).code).toBe(2);
  });
});

describe("the other commands", () => {
  it("status, verify, teardown and extend", async () => {
    expect((await go("status")).out[0]).toBe("Showcase Partner: Acme Consulting (acme)");
    expect((await go("verify", "demo")).out[0]).toBe("The live Showcase matches the file (40 items checked).");
    polls = 0;
    expect((await go("teardown", "demo")).out).toEqual(["Taken down and deleted."]);
    expect((await go("extend", "demo", "30")).out[0]).toBe("demo now ends on 2027-02-01.");
    expect((await go("extend", "demo", "99")).code).toBe(2);
  });

  it("names the Workspace of a sign-in link when asked, and takes --workspace for link only", async () => {
    linkAnswer = `${base}/showcase/enter?t=abc`;
    expect((await go("link", "demo", "anna", "--workspace", "tiny")).code).toBe(0);
    const sent = seen.find((s) => s.url.endsWith("/links"))!;
    expect(JSON.parse(String(sent.body))).toEqual({ person: "anna", workspace: "tiny" });
    expect((await go("verify", "demo", "--workspace", "tiny")).code).toBe(2);
    expect((await go("link", "demo", "anna", "--workspace", "Not A Slug")).code).toBe(2);
  });

  it("says plainly when the server has no sign-in links yet", async () => {
    const r = await go("link", "demo", "anna");
    expect(r).toEqual({ out: ["This server cannot make sign-in links yet."], code: 1 });
  });

  it("login prints the one-time link in plain words and never the key", async () => {
    const r = await go("login");
    expect(r.code).toBe(0);
    expect(r.out[1]).toBe(`${base}/showcase/partner/enter#t=fakekeytoken`);
    expect(r.out.join(" ")).toContain("works once and for ten minutes");
    expect(r.out.join(" ")).not.toContain(KEY);
    expect(seen.at(-1)).toMatchObject({ method: "POST", url: "/api/showcase/v1/login" });
    expect((await go("login", "demo")).code).toBe(2);
  });

  it("login says the server's refusal (too many links, suspended) and refuses an address on another site", async () => {
    loginAnswer = (res) => json(res, 429, { error: { code: "too_many", message: "Too many sign-in links are waiting; use one or wait a few minutes." } });
    expect(await go("login")).toEqual({ out: ["Too many sign-in links are waiting; use one or wait a few minutes."], code: 1 });
    loginAnswer = (res) => json(res, 201, { url: "https://evil.example.com/x#t=a", expiresAt: "x" });
    expect(await go("login")).toEqual({ out: ["The server did not send a link."], code: 1 });
  });

  it("tells a wrong key in the server's one sentence", async () => {
    const r = await runRemote(["status", "--server", base], { ...deps, env: { ZIFFR_SHOWCASE_KEY: ["zsk", "wrongwrong", "0".repeat(8)].join("_") } });
    expect(r).toEqual({ out: ["The key does not work."], code: 1 });
  });
});

describe("text from the server", () => {
  const clean = (text: string) => expect(text).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/);
  it("is cleaned in counts, to-dos and mistakes", async () => {
    evilReport = true;
    const applied = await go("apply", "demo");
    clean(applied.out.join("\n"));
    expect(applied.out[0]).toBe("Built: 0 new, 0 rebuilt, 0 unchanged Workspaces.");
    evilMistake = true; made = true;
    const folder = mkdtempSync(join(tmpdir(), "sc-"));
    cpSync(EXAMPLE, folder, { recursive: true });
    const pushed = await go("push", "demo", folder);
    expect(pushed.code).toBe(1);
    clean(pushed.out.join("\n"));
  });

  it("makes a link only of a plain address on the server's own origin", async () => {
    for (const bad of [`${base}/x${ESC}`, "https://evil.example.com/x", "javascript:alert(1)", "not a link"]) {
      linkAnswer = bad;
      expect(await go("link", "demo", "anna")).toEqual({ out: ["The server did not send a link."], code: 1 });
    }
    linkAnswer = `${base}/visit/abc`;
    const r = await go("link", "demo", "anna");
    expect(r.out[1]).toBe(`${base}/visit/abc`);
  });
});

describe("the key", () => {
  it("is refused from a file others may read, and read from one only its owner may", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "sc-")), "key");
    writeFileSync(file, `${KEY}\n`);
    chmodSync(file, 0o644);
    await expect(readKey(file, deps)).rejects.toThrow("may be read by others");
    chmodSync(file, 0o600);
    expect(await readKey(file, deps)).toBe(KEY);
    const r = await go("status", "--key-file", file);
    expect(r.code).toBe(0);
  });

  it("is never taken from the arguments, and a malformed one is not repeated", async () => {
    const r = await runRemote(["status", "--key", KEY, "--server", base], { ...deps, env: {} });
    expect(r.code).toBe(2);
    expect(r.out.join("\n")).not.toContain(PART);
    const bad = await runRemote(["status", "--server", base], { ...deps, env: { ZIFFR_SHOWCASE_KEY: "hunter2 and more" } });
    expect(bad.out.join("")).not.toContain("hunter2");
  });

  it("goes only over https, or plain http to this machine", () => {
    expect(() => serverAddress("http://showcase.example.com")).toThrow("only over https");
    expect(() => serverAddress("https://user:pw@showcase.example.com")).toThrow();
    expect(serverAddress("https://showcase.example.com/")).toBe("https://showcase.example.com");
    expect(serverAddress("http://localhost:3000")).toBe("http://localhost:3000");
  });
});

describe("kpis", () => {
  it("asks with the three words, shows each suggestion with its source and cuts the server's text", async () => {
    const r = await go("kpis", "--industry", "retail", "--use-type", "project", "--function", "sales");
    expect(r.code, r.out.join("\n")).toBe(0);
    expect(seen.at(-1)!.url).toBe("/api/showcase/v1/kpis?industry=retail&useType=project&function=sales");
    expect(r.out[0]).toContain("starter suggestion");
    expect(r.out[0]).not.toContain("\u001b");
    expect(r.out[1]).toBe("Fake number (finance; EUR; calculated: a - b) [from interviews: agreed 3 or more, accepted as proposed fewer than 3, changed fewer than 3]");
  });
  it("says so when there is nothing", async () => {
    expect((await go("kpis", "--industry", "energy", "--use-type", "project")).out).toEqual(["No suggestions for this industry and kind of use."]);
  });
});
