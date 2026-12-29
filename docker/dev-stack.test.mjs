// The developer stack's jobs (docker/dev-stack.mjs, ticket #3821), against a stand-in for n8n.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { test } from "node:test";

const script = readFileSync(new URL("./dev-stack.mjs", import.meta.url), "utf8");
const run = (args, stdin, env = {}) => new Promise((done) => {
  const child = spawn(process.execPath, ["-e", script, ...args], { env: { PATH: process.env.PATH, ...env } });
  let out = "", err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  child.on("close", (status) => done({ status, out, err }));
  child.stdin.end(stdin);
});

test("the n8n version the key is made for is the one compose.yml runs", () => {
  const pinned = /N8N_VERSION = "([\d.]+)"/.exec(script)[1];
  const compose = readFileSync(new URL("./compose.yml", import.meta.url), "utf8");
  assert.ok(compose.includes(`n8nio/n8n:${pinned}@sha256:`), "try dev-stack.sh against the new n8n, then move N8N_VERSION in docker/dev-stack.mjs");
});

test("every image of others in compose.yml is pinned by digest", () => {
  const compose = readFileSync(new URL("./compose.yml", import.meta.url), "utf8");
  const images = [...compose.matchAll(/^ *image: *(?!\$\{ZIFFR_IMAGE)(\S+)$/gm)].map((m) => m[1]);
  assert.ok(images.length >= 8);
  for (const image of images) assert.match(image, /:[\w.-]+@sha256:[0-9a-f]{64}$/);
});

test("a key is made with an end date and only workflow and credential scopes", async () => {
  const seen = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      seen.push({ url: req.url, cookie: req.headers.cookie, body: body && JSON.parse(body) });
      res.setHeader("content-type", "application/json");
      if (req.url === "/rest/login") res.setHeader("set-cookie", "n8n-auth=abc; HttpOnly");
      const data = { "/rest/login": {}, "/rest/api-keys/scopes": ["workflow:read", "credential:create", "user:create"], "/rest/api-keys": { rawApiKey: "k".repeat(30) } }[req.url];
      res.end(JSON.stringify({ data }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const r = await run(["key", base, "a@example.com", "30"], "Secret-password-1", { ZIFFR_N8N_VERSION: "3.7.6" });
    assert.equal(r.status, 0, r.err);
    assert.equal(r.out, "k".repeat(30));
    assert.deepEqual(seen[2].body.scopes, ["workflow:read", "credential:create"]);
    assert.equal(seen[2].cookie, "n8n-auth=abc");
    const days = (seen[2].body.expiresAt - Date.now() / 1000) / 86400;
    assert.ok(days > 29 && days <= 30);
    assert.doesNotMatch(r.err, /Secret-password/);
    const forever = await run(["key", base, "a@example.com", "never"], "x", { ZIFFR_N8N_VERSION: "3.7.6" });
    assert.equal(forever.status, 0, forever.err);
    assert.equal(seen.at(-1).body.expiresAt, null);
    const other = await run(["key", base, "a@example.com", "30"], "x", { ZIFFR_N8N_VERSION: "3.8.0" });
    assert.equal(other.status, 1);
    assert.match(other.err, /3\.7\.6 only/);
  } finally {
    server.close();
  }
});

test("the settings are merged, keep other targets and never take over another n8n's", async () => {
  const args = ["merge", "dev", "http://localhost:5778", "http://localhost:8180"];
  const old = JSON.stringify({ folder: "/mine", targets: { live: { n8nUrl: "https://a.example.com", n8nApiKey: "L" } } });
  const first = await run([...args, "", "/work"], `KEY\n${old}`);
  const out = JSON.parse(first.out);
  assert.equal(out.folder, "/mine");
  assert.equal(out.targets.live.n8nApiKey, "L");
  assert.equal(out.targets.dev.n8nApiKey, "KEY");
  const mark = (await run(["mark"], "KEY\n")).out;
  const second = JSON.parse((await run([...args, "ws-1", "/work", mark], `\n${first.out}`)).out);
  assert.deepEqual(second.targets.dev, { n8nUrl: "http://localhost:5778", ziffrUrl: "http://localhost:8180", n8nApiKey: "KEY", workspaceId: "ws-1" });
  const taken = await run([...args, "", "/work"], `KEY\n${JSON.stringify({ targets: { dev: { n8nUrl: "http://localhost:5678", n8nApiKey: "x" } } })}`);
  assert.equal(taken.status, 1);
  // The same address is not enough: ports are reused.
  const reused = await run([...args, "", "/other", ""], `NEW\n${first.out}`);
  assert.equal(reused.status, 1);
  assert.match(reused.err, /of another stack/);
  const drop = ["drop", "dev", "http://localhost:5778"];
  assert.equal((await run([...drop, "/mine", "0".repeat(64)], first.out)).out, "");
  assert.equal((await run([...drop, "/other"], first.out)).out, "");
  assert.doesNotMatch((await run([...drop, "/elsewhere", mark], first.out)).out, /"dev"/);
});

test("the settings file gives out only this n8n's dev key, and check takes a key alone", async () => {
  const settings = JSON.stringify({ folder: "/work", targets: { dev: { n8nUrl: "http://localhost:5778", n8nApiKey: "MINE" }, live: { n8nUrl: "https://a.example.com", n8nApiKey: "L" } } });
  assert.equal((await run(["own", "dev", "http://localhost:5778", "/work"], settings)).out, "MINE");
  assert.equal((await run(["own", "dev", "http://localhost:5778", "/other"], settings)).out, "");
  assert.equal((await run(["own", "dev", "http://localhost:5999"], settings)).out, "");
  assert.equal((await run(["own", "dev", "http://localhost:5778"], "not JSON")).out, "");
  const server = createServer((req, res) => { res.statusCode = req.headers["x-n8n-api-key"] === "MINE" ? 200 : 401; res.end(); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await run(["check", base], "MINE\n")).out, "");
    assert.equal((await run(["check", base], "ended")).out, "dead");
    assert.equal((await run(["check", base], "")).out, "");
  } finally {
    server.close();
  }
});
