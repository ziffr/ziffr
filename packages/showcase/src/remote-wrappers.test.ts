// Tests of the wrappers `showcase run`, `doctor` and `new` (GLOSSARY: Showcase Key, Access Word): a folder goes from check to a link with
// the word shown once, and the doctor names each failure of a deliberately broken set-up with its fix. A stand-in server answers; the
// Showcase Key is never printed, never in an address, and the word is in exactly one line of the output.
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runRemote, type RemoteDeps } from "./remote.js";
import { run } from "./run.js";
import { newFolder } from "./wrapper.js";

// Built, not written out, so no secret scanner takes it for a real key.
const PART = "y".repeat(24);
const KEY = ["zsk", "abcd1234", PART].join("_");
const JOB = "22222222-2222-4222-8222-222222222222";
const WORD = "ab12 cd34 ef56 gh78 jk90";
const ESC = "\u001b[31mX\u001b]0;pwn\u0007";

let server: Server;
let base: string;
let seen: { method: string; url: string; body: string }[];
let stored: boolean;
let liveWords: number;
let linkMode: "good" | "evil" | "none" | "one";
let dateHeader: string | undefined;
let formats: string[];
let quota: { used: number; max: number };
let rows: { name: string; state: string; expiresAt: string; attention?: string }[];
let wordsScope: boolean;
let progress: string[];
let deps: RemoteDeps;

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json", ...(dateHeader ? { date: dateHeader } : {}) });
  res.end(JSON.stringify(body));
};
const read = (req: IncomingMessage) => new Promise<string>((r) => { const c: Buffer[] = []; req.on("data", (d) => c.push(d)); req.on("end", () => r(Buffer.concat(c).toString())); });

beforeEach(async () => {
  seen = []; stored = false; liveWords = 0; linkMode = "good"; dateHeader = undefined; formats = ["ziffr.showcase/1"]; quota = { used: 1, max: 10 };
  rows = [{ name: "demo", state: "built", expiresAt: new Date(Date.now() + 40 * 86_400_000).toISOString() }]; wordsScope = true; progress = [];
  server = createServer(async (req, res) => {
    const body = await read(req);
    seen.push({ method: req.method!, url: req.url!, body });
    const u = req.url!;
    if (req.headers.authorization !== `Bearer ${KEY}`) return json(res, 401, { error: { code: "unauthorized", message: "The key does not work." } });
    if (u === "/api/showcase/v1/status") return json(res, 200, { formats, runnerVersion: 3, partner: { name: "Acme Consulting", slug: "acme" }, quota });
    if (u === "/api/showcase/v1/showcases" && req.method === "GET") return json(res, 200, { showcases: rows, quota });
    if (u === "/api/showcase/v1/showcases" && req.method === "POST") { stored = true; return json(res, 201, { showcase: { name: "demo" } }); }
    if (u === "/api/showcase/v1/showcases/demo" && req.method === "GET") return stored ? json(res, 200, { showcase: { expiresAt: "2027-03-01T00:00:00Z" } }) : json(res, 404, { error: { code: "not_found", message: "No such Showcase." } });
    if (u === "/api/showcase/v1/showcases/demo" && req.method === "PUT") return json(res, 201, { status: "stored", workspaces: 2 });
    if (u === "/api/showcase/v1/showcases/demo/apply" || u === "/api/showcase/v1/showcases/demo/verify") return json(res, 202, { job: { id: JOB, kind: u.endsWith("apply") ? "apply" : "verify", state: "queued" } });
    if (u === `/api/showcase/v1/jobs/${JOB}`) {
      const kind = [...seen].reverse().find((s) => s.method === "POST" && /\/(apply|verify)$/.test(s.url))!.url.endsWith("verify") ? "verify" : "apply";
      return json(res, 200, { job: { id: JOB, kind, state: "done", progress: { done: 3, total: 3, step: "Built" }, report: kind === "verify" ? { ok: true, total: 40 } : { workspaces: { built: 2, rebuilt: 0, unchanged: 0 }, todo: [] } } });
    }
    if (u === "/api/showcase/v1/showcases/demo/words" && !wordsScope) return json(res, 403, { error: { code: "forbidden", message: "This key may not do that." } });
    if (u === "/api/showcase/v1/showcases/demo/words" && req.method === "GET") return json(res, 200, { words: Array.from({ length: liveWords }, () => ({ revoked: false, expiresAt: new Date(Date.now() + 86_400_000).toISOString() })) });
    if (u === "/api/showcase/v1/showcases/demo/words" && req.method === "POST") return json(res, 201, { id: "w1", word: WORD, expiresAt: "2027-01-01T00:00:00Z", person: "Anna" });
    if (u === "/api/showcase/v1/showcases/demo/links") {
      if (linkMode === "one" && seen.filter((s) => s.url === u).length > 1) return json(res, 429, { error: { code: "too_many", message: "Too many links are waiting for this Showcase; use one or wait a few minutes." } });
      if (linkMode === "none") return json(res, 404, { error: { code: "not_found", message: "No such page." } });
      return json(res, 201, { url: linkMode !== "evil" ? `${base}/showcase/enter?t=tok${seen.length}` : `https://evil.example.com/x${ESC}` });
    }
    res.writeHead(404); res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  deps = { fetch, env: { ZIFFR_SHOWCASE_KEY: KEY }, sleep: async () => {}, progress: (l) => progress.push(l), now: (() => { let t = 0; return () => (t += 1000); })(), checkMode: true };
});
afterEach(() => new Promise<void>((r) => server.close(() => r())));

const fresh = () => join(mkdtempSync(join(tmpdir(), "sc-wrap-")), "demo");
/** A folder made by `new`, so the run starts where a consultant does. */
const made = () => { const dir = fresh(); expect(run(["new", dir]).code).toBe(0); return dir; };
const go = (...a: string[]) => runRemote([...a, "--server", base], deps);
const everything = (r: { out: string[] }) => [...r.out, ...progress, JSON.stringify(seen.map((s) => [s.method, s.url]))].join("\n");
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe("showcase new", () => {
  it("makes a folder that passes check, with a .gitignore that keeps keys and words out", () => {
    const dir = fresh();
    expect(run(["new", dir]).code).toBe(0);
    expect(run(["check", dir]).code).toBe(0);
    expect(readFileSync(join(dir, ".gitignore"), "utf8")).toContain("zsk_*");
    expect(existsSync(join(dir, "brief.md"))).toBe(true);
  }, 30_000);

  it("works from the package alone, where the docs folder is not there", () => {
    const dir = fresh();
    expect(newFolder(dir, "fund", "/nowhere/at/all").code).toBe(0);
    expect(run(["check", dir]).code).toBe(0);
  }, 30_000);
});

describe("showcase run", () => {
  it("ends at links with the Access Word printed once, and never shows the key", async () => {
    const dir = made();
    const r = await go("run", dir, "--name", "demo");
    expect(r.code, r.out.join("\n")).toBe(0);
    const text = everything(r);
    expect(count(r.out.join("\n"), WORD)).toBe(1);
    expect(progress.join("\n")).not.toContain(WORD);
    expect(r.out.some((l) => l.includes("shown only now"))).toBe(true);
    expect(r.out.some((l) => l.includes(`${base}/showcase/enter?t=`))).toBe(true);
    expect(r.out.some((l) => /ends on 2027-03-01/.test(l))).toBe(true);
    expect(text).not.toContain(PART);
    expect(seen.some((s) => s.method === "PUT")).toBe(true);
    // The word is asked for after the build has been read back, never before.
    const order = seen.map((s) => `${s.method} ${s.url}`);
    expect(order.findIndex((o) => o.endsWith("/verify"))).toBeLessThan(order.findIndex((o) => o.endsWith("/words") && o.startsWith("POST")));
  }, 30_000);

  it("asks for one link per person per Workspace", async () => {
    const dir = made();
    const r = await go("run", dir, "--name", "demo");
    const asked = seen.filter((s) => s.url.endsWith("/links")).map((s) => s.body);
    expect(asked.length).toBeGreaterThan(1);
    expect(new Set(asked).size).toBe(asked.length);
    expect(count(r.out.join("\n"), "/showcase/enter?t=")).toBe(asked.length);
  }, 30_000);

  it("keeps the Access Word and the links made when the server takes no more", async () => {
    linkMode = "one";
    const r = await go("run", made(), "--name", "demo");
    const text = r.out.join("\n");
    expect(r.code, text).toBe(0);
    expect(text).toContain(WORD);
    expect(count(text, "/showcase/enter?t=")).toBe(1);
    expect(text).toContain("No more links were made");
    expect(text).toContain("showcase link demo <person> --workspace <slug>");
  }, 30_000);

  it("does not make a second word on a second run, and says why", async () => {
    liveWords = 1;
    const r = await go("run", made(), "--name", "demo");
    expect(r.code).toBe(0);
    expect(r.out.join("\n")).not.toContain(WORD);
    expect(r.out.join("\n")).toContain("not shown again");
    expect(seen.some((s) => s.method === "POST" && s.url.endsWith("/words"))).toBe(false);
    liveWords = 1;
    expect((await go("run", made(), "--name", "demo", "--new-word")).out.join("\n")).toContain(WORD);
  }, 30_000);

  it("prints a link only for the server's own origin, and nothing from the server with control characters", async () => {
    linkMode = "evil";
    const r = await go("run", made(), "--name", "demo");
    expect(r.code).toBe(0);
    const text = r.out.join("\n");
    expect(text).not.toContain("evil.example.com");
    expect(text).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/);
  }, 30_000);

  it("stops before any call when the folder has mistakes", async () => {
    const dir = made();
    const file = join(dir, "showcase.json");
    const { writeFileSync } = await import("node:fs");
    writeFileSync(file, '{"format":"ziffr.showcase/1","bogus":1}');
    const r = await go("run", dir, "--name", "demo");
    expect(r.code).toBe(1);
    expect(seen).toEqual([]);
  }, 30_000);

  it("says the Showcase stands when the last step fails, and shows no word", async () => {
    wordsScope = false;
    const r = await go("run", made(), "--name", "demo");
    expect(r.code).toBe(1);
    expect(r.out.join("\n")).toContain("The Showcase is built, but the last step did not work");
    expect(r.out.join("\n")).not.toContain(WORD);
  }, 30_000);
});

describe("showcase doctor", () => {
  const lines = (r: { out: string[] }) => r.out.join("\n");
  const everyFailureHasAFix = (r: { out: string[] }) => {
    r.out.forEach((l, i) => { if (l.startsWith("NOT OK")) expect(r.out[i + 1]).toMatch(/^\s+Fix: \S/); });
  };

  it("says everything is in place on a good set-up, and changes nothing", async () => {
    const r = await go("doctor", made());
    expect(r.code, lines(r)).toBe(0);
    expect(lines(r)).toContain("Everything a run needs is in place.");
    expect(seen.every((s) => s.method === "GET")).toBe(true);
    expect(lines(r)).not.toContain(PART);
  }, 30_000);

  it("names each failure of a broken set-up with its fix", async () => {
    // A wrong key.
    const wrong = await runRemote(["doctor", "--server", base], { ...deps, env: { ZIFFR_SHOWCASE_KEY: ["zsk", "wrongwrong", "0".repeat(8)].join("_") } });
    expect(wrong.code).toBe(1);
    expect(lines(wrong)).toContain("does not accept the key");
    everyFailureHasAFix(wrong);
    // No key at all, and an address that is not https.
    const none = await runRemote(["doctor", "--server", "http://showcase.example.com"], { ...deps, env: {} });
    expect(none.code).toBe(1);
    expect(lines(none)).toContain("No Showcase Key");
    expect(lines(none)).toContain("only over https");
    everyFailureHasAFix(none);
    // A format newer than the client, a full quota, a clock far off, a Showcase about to end, a key without the words scope.
    formats = ["ziffr.showcase/9"]; quota = { used: 10, max: 10 }; dateHeader = new Date(Date.now() - 3 * 3_600_000).toUTCString(); wordsScope = false;
    rows = [{ name: "demo", state: "built", expiresAt: new Date(Date.now() + 2 * 86_400_000).toISOString(), attention: `${ESC}check the seed` }];
    const r = await go("doctor", made());
    const text = lines(r);
    expect(r.code).toBe(1);
    for (const part of ["newer than this client", "All 10 Showcases", "clock differs", "ends in", "needs attention", "may not make Access Words"]) expect(text).toContain(part);
    expect(text).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/);
    everyFailureHasAFix(r);
    expect(seen.every((s) => s.method === "GET")).toBe(true);
  }, 30_000);

  it("says when the server does not answer at all", async () => {
    const r = await runRemote(["doctor", "--server", "http://127.0.0.1:1"], deps);
    expect(r.code).toBe(1);
    expect(lines(r)).toContain("did not answer");
    everyFailureHasAFix(r);
  });
});
