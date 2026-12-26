// The PDF service (docker/pdf-render.mjs, ADR 0022): what it takes, whom it answers, and, where a Chromium is at hand
// (ZIFFR_PDF_BROWSER), that a browser gets the pass with the page alone and reaches nothing but the app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { allowed, findBrowser, LIMITS, renderPdf, requestOf, service } from "./pdf-render.mjs";

const SECRET = "s".repeat(32);
const PASS = "p".repeat(43);
const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${server.address().port}`)));

test("takes a deck id and a pass, never an address", () => {
  assert.deepEqual(requestOf(JSON.stringify({ deckId: 3, pass: PASS })), { deckId: 3, pass: PASS });
  for (const body of ["", "null", "[]", JSON.stringify({ deckId: "3", pass: PASS }), JSON.stringify({ deckId: -1, pass: PASS }), JSON.stringify({ deckId: 3, pass: "short" }), JSON.stringify({ deckId: 3, pass: PASS, url: "http://x" })]) {
    assert.equal(requestOf(body), null, body);
  }
});

test("the compose file gives the browser an address it opens: Chromium loads nothing over plain http from a .app host, a bare `app` included", () => {
  const compose = readFileSync(new URL("./compose.yml", import.meta.url), "utf8");
  const host = /ZIFFR_APP_URL: http:\/\/([a-z-]+):3000\n\s+HOME: \/tmp/.exec(compose)?.[1];
  assert.ok(host && host !== "app", `the PDF service opens ${host}`);
  assert.ok(compose.includes(`pdf: { aliases: [${host}] }`), "the app answers to that name on the PDF network");
});

test("lets the browser load only the app's own origin", () => {
  assert.equal(allowed("http://app:3000/_next/x.css", "http://app:3000"), true);
  for (const url of ["http://app:3001/", "https://app:3000/", "http://169.254.169.254/", "https://fonts.googleapis.com/css2", "file:///etc/passwd", "http://app:3000@evil.test/", "not a url"]) {
    assert.equal(allowed(url, "http://app:3000"), false, url);
  }
});

test("answers only with the shared secret, one PDF at a time, and logs nothing of a request", async (t) => {
  const lines = [];
  let release;
  const server = service({ secret: SECRET, log: (l) => lines.push(l), render: () => new Promise((resolve, reject) => (release = { resolve, reject })) });
  const url = await listen(server);
  t.after(() => server.close());
  const ask = (auth, body = JSON.stringify({ deckId: 3, pass: PASS })) => fetch(`${url}/render`, { method: "POST", headers: auth ? { authorization: auth } : {}, body });
  assert.equal((await ask()).status, 401);
  assert.equal((await ask(`Bearer ${"x".repeat(32)}`)).status, 401);
  assert.equal((await ask(`Bearer ${SECRET}`, "{}")).status, 400);
  assert.equal((await ask(`Bearer ${SECRET}`, "x".repeat(LIMITS.maxBody + 1))).status, 413);
  const first = ask(`Bearer ${SECRET}`);
  while (!release) await new Promise((r) => setImmediate(r));
  assert.equal((await ask(`Bearer ${SECRET}`)).status, 429);
  release.resolve({ pdf: Buffer.from("%PDF-1"), pages: 1 });
  assert.equal(await (await first).text(), "%PDF-1");
  release = undefined;
  const failing = ask(`Bearer ${SECRET}`);
  while (!release) await new Promise((r) => setImmediate(r));
  release.reject(new Error(`secret detail ${PASS}`));
  assert.equal((await failing).status, 502);
  assert.equal(lines.length, 2);
  assert.ok(lines.every((l) => !l.includes(PASS) && !l.includes("detail")));
});

test("refuses to start without a proper secret", () => {
  assert.throws(() => service({ secret: "short", render: async () => {} }));
});

const browser = process.env.ZIFFR_PDF_BROWSER && findBrowser();

test("a browser gets the pass with the page alone and reaches nothing but the app", { skip: !browser && "no Chromium: set ZIFFR_PDF_BROWSER" }, async (t) => {
  const outside = [];
  const other = createServer((req, res) => { outside.push(req.url); res.end(); });
  const elsewhere = await listen(other);
  // Also a bare connection, as a preconnect makes one, would be a way out.
  let connections = 0;
  other.on("connection", () => connections++);
  const seen = [];
  const app = createServer((req, res) => {
    seen.push([req.url, req.headers["x-ziffr-print-pass"] ?? null]);
    if (req.url === "/print-pass/4") return res.writeHead(404).end("no");
    // Holds the load back, so that the worker has time to try.
    if (req.url === "/slow.png") return void setTimeout(() => res.writeHead(404).end(), 700);
    res.writeHead(200, { "content-type": "text/html" }).end(req.url === "/style.css" ? "" : `<html><head><link rel="stylesheet" href="/style.css"><link rel="preconnect" href="${elsewhere}"><link rel="stylesheet" href="${elsewhere}/a.css"><style>@page{size:13.3333in 7.5in;margin:0}[data-print-page]{height:7in;break-after:page}[data-print-page]:last-child{break-after:auto}</style></head><body><div data-deck-print><div data-print-page><img src="${elsewhere}/a.png">One</div><div data-print-page>Two</div></div><script>fetch("${elsewhere}/fetch").catch(() => {});new Worker(URL.createObjectURL(new Blob(['fetch("${elsewhere}/worker").catch(() => {})'])));new SharedWorker(URL.createObjectURL(new Blob(['fetch("${elsewhere}/shared").catch(() => {})'])));new WebSocket("${elsewhere.replace("http", "ws")}/socket")</script><img src="/slow.png"></body></html>`);
  });
  const url = await listen(app);
  t.after(() => { app.close(); other.close(); });
  const made = await renderPdf({ deckId: 3, pass: PASS }, { appUrl: url, browser });
  assert.equal(made.pages, 2);
  assert.equal(made.pdf.subarray(0, 5).toString(), "%PDF-");
  assert.deepEqual(seen.filter(([, pass]) => pass), [["/print-pass/3", PASS]]);
  assert.deepEqual(outside, []);
  assert.equal(connections, 0);
  await assert.rejects(renderPdf({ deckId: 4, pass: PASS }, { appUrl: url, browser }), /page_refused/);
  await assert.rejects(renderPdf({ deckId: 3, pass: PASS }, { appUrl: url, browser, limits: { ...LIMITS, maxPages: 1 } }), /too_many_pages/);
  await assert.rejects(renderPdf({ deckId: 3, pass: PASS }, { appUrl: url, browser, limits: { ...LIMITS, timeoutMs: 1 } }), /timed_out/);
});

test("a page the app streams is printed when its slides show, not at the load event; slides that stay hidden are none", { skip: !browser && "no Chromium: set ZIFFR_PDF_BROWSER" }, async (t) => {
  const app = createServer((req, res) => {
    const shows = req.url === "/print-pass/5" ? '<script>addEventListener("load", () => setTimeout(() => { document.querySelector("div").hidden = false; }, 400))</script>' : "";
    res.writeHead(200, { "content-type": "text/html" }).end(`<div hidden><div data-deck-print><p data-print-page>${"One slide with words. ".repeat(60)}</p></div></div>${shows}`);
  });
  const url = await listen(app);
  t.after(() => app.close());
  const made = await renderPdf({ deckId: 5, pass: PASS }, { appUrl: url, browser });
  assert.equal(made.pages, 1);
  // Words bring a font into the file; an empty page has none.
  assert.ok(made.pdf.includes("/Font"), "the page is not empty");
  await assert.rejects(renderPdf({ deckId: 6, pass: PASS }, { appUrl: url, browser, limits: { ...LIMITS, revealMs: 200 } }), /no_slides/);
});
