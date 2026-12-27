// The optional PDF service (GLOSSARY: Deck, Print Pass; ticket #2732, ADR 0022): it turns one of Ziffr's own print pages
// into a PDF. No packages, only Node and a Chromium it drives over a pipe (no debugging port). It has no database access
// and knows one secret, the one it shares with the app. It is given a deck id and a Print Pass, never an address: the page
// it opens is built from its own setting, the browser can reach that origin and nothing else, one PDF is made at a time,
// with a limit on time, pages and size. Nothing of a request is logged but its outcome and how long it took.
import { spawn } from "node:child_process";
import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** The limits of one PDF. */
export const LIMITS = { timeoutMs: 45_000, revealMs: 15_000, maxPages: 100, maxBytes: 10 * 1024 * 1024, maxBody: 512 };

/** A request this service takes: a deck id and a Print Pass, nothing else. Null for anything else. */
export function requestOf(body) {
  let value;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Object.keys(value).sort().join() !== "deckId,pass") return null;
  const { deckId, pass } = value;
  if (!Number.isSafeInteger(deckId) || deckId <= 0 || typeof pass !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(pass)) return null;
  return { deckId, pass };
}

/** Whether the browser may load this address: only the app's own origin. */
export function allowed(address, origin) {
  try {
    return new URL(address).origin === origin;
  } catch {
    return false;
  }
}

/** A failure this service names in its log: a fixed word, never anything of the request. */
class Failed extends Error {}

/** The Chromium of the Playwright image, or the one ZIFFR_PDF_BROWSER names. */
export function findBrowser(env = process.env) {
  if (env.ZIFFR_PDF_BROWSER) return env.ZIFFR_PDF_BROWSER;
  const root = env.PLAYWRIGHT_BROWSERS_PATH || "/ms-playwright";
  if (!existsSync(root)) return null;
  // The small headless build where the image has it, else the whole browser; each is named by the processor it is for.
  for (const [prefix, bins] of [
    ["chromium_headless_shell-", ["chrome-headless-shell-linux64/chrome-headless-shell", "chrome-headless-shell-linux-arm64/chrome-headless-shell"]],
    ["chromium-", ["chrome-linux64/chrome", "chrome-linux-arm64/chrome", "chrome-linux/chrome"]],
  ]) {
    for (const dir of readdirSync(root).filter((d) => d.startsWith(prefix)).sort().reverse()) {
      const bin = bins.map((b) => join(root, dir, b)).find((b) => existsSync(b));
      if (bin) return bin;
    }
  }
  return null;
}

/** The browser's DevTools protocol over its two pipes: messages are JSON, ended by a zero byte. */
function protocol(child, onEvent) {
  const [, , , input, output] = child.stdio;
  const waiting = new Map();
  let id = 0;
  let rest = "";
  const end = () => {
    for (const { reject } of waiting.values()) reject(new Failed("browser_ended"));
    waiting.clear();
  };
  input.on("error", end);
  output.setEncoding("utf8");
  output.on("data", (chunk) => {
    const parts = (rest + chunk).split("\0");
    rest = parts.pop();
    for (const part of parts) {
      const message = JSON.parse(part);
      const call = message.id && waiting.get(message.id);
      if (call) {
        waiting.delete(message.id);
        if (message.error) call.reject(new Failed("browser_refused"));
        else call.resolve(message.result);
      } else if (message.method) onEvent(message);
    }
  });
  output.on("close", end);
  child.on("error", end);
  child.on("exit", end);
  return (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (child.exitCode !== null || child.signalCode !== null) return reject(new Failed("browser_ended"));
    waiting.set(++id, { resolve, reject });
    input.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
}

/** How Chromium is started. Besides the request interception, two rules keep it on the app's origin also for what
 * interception never sees (workers, addresses written as numbers): no other name resolves, and everything but the app's
 * host and port goes to a proxy that is not there. `<-loopback>` drops Chromium's own exception for this machine. */
export function browserArgs(app, profile, sandbox = false) {
  const port = app.port || (app.protocol === "https:" ? "443" : "80");
  return [
    "--headless", "--remote-debugging-pipe", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-component-update", "--disable-default-apps", "--disable-extensions",
    "--disable-sync", "--disable-gpu", "--disable-dev-shm-usage", "--mute-audio", "--hide-scrollbars",
    `--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${app.hostname}`,
    "--proxy-server=127.0.0.1:9", `--proxy-bypass-list=<-loopback>;${app.hostname}:${port}`,
    // A container without extra rights cannot start Chromium's own sandbox (ADR 0022).
    ...(sandbox ? [] : ["--no-sandbox"]),
    "about:blank",
  ];
}

/** What the page runs before it is printed; it answers how many slides are drawn. The app streams the page: the slides arrive
 * in a hidden element, and React shows them a moment after the load event. Printed before that, the file is one empty page. So
 * it waits until they are shown (at most `revealMs`), then for the fonts and pictures; slides still hidden count as none. */
export const pageReady = (revealMs) => `(async () => {
  const shown = () => document.querySelector("[data-deck-print]")?.checkVisibility() ?? false;
  for (const end = Date.now() + ${revealMs}; !shown() && Date.now() < end;) await new Promise((next) => setTimeout(next, 25));
  if (!shown()) return 0;
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
  return document.querySelectorAll("[data-deck-print] [data-print-page]").length;
})()`;

/** Opens the print page of one deck with its pass in a browser of its own and returns the PDF and its page count. */
export async function renderPdf({ deckId, pass }, { appUrl, browser, limits = LIMITS, sandbox = false }) {
  const app = new URL(appUrl);
  const page = `${app.origin}/print-pass/${deckId}`;
  const profile = await mkdtemp(join(tmpdir(), "ziffr-pdf-"));
  const child = spawn(browser, browserArgs(app, profile, sandbox), { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], detached: true, env: { PATH: process.env.PATH, HOME: profile } });
  const stop = () => {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  };
  let timer;
  try {
    const work = (async () => {
      let session, status, passGiven = false, loaded;
      const load = new Promise((resolve) => (loaded = resolve));
      const send = protocol(child, ({ method, params, sessionId }) => {
        if (method === "Fetch.requestPaused") {
          const { requestId, request, resourceType } = params;
          if (!allowed(request.url, app.origin)) return void send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }, sessionId).catch(() => {});
          // The pass goes with the page itself, once, and with nothing the page loads.
          const first = !passGiven && resourceType === "Document" && request.url === page;
          passGiven ||= first;
          const headers = first ? [...Object.entries(request.headers).map(([name, value]) => ({ name, value })), { name: "x-ziffr-print-pass", value: pass }] : undefined;
          send("Fetch.continueRequest", { requestId, ...(headers ? { headers } : {}) }, sessionId).catch(() => {});
        } else if (method === "Network.responseReceived" && params.type === "Document") status ??= params.response.status;
        else if (method === "Page.loadEventFired") loaded();
      });
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      session = (await send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
      await send("Page.enable", {}, session);
      await send("Network.enable", {}, session);
      await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] }, session);
      await send("Page.navigate", { url: page }, session);
      await load;
      if (status !== 200) throw new Failed("page_refused");
      const { result } = await send("Runtime.evaluate", {
        returnByValue: true, awaitPromise: true,
        expression: pageReady(limits.revealMs),
      }, session);
      const pages = result.value;
      if (!pages) throw new Failed("no_slides");
      if (pages > limits.maxPages) throw new Failed("too_many_pages");
      const printed = await send("Page.printToPDF", { preferCSSPageSize: true, printBackground: true }, session);
      const pdf = Buffer.from(printed.data, "base64");
      if (pdf.length > limits.maxBytes) throw new Failed("too_large");
      return { pdf, pages };
    })();
    const late = new Promise((_, reject) => (timer = setTimeout(() => reject(new Failed("timed_out")), limits.timeoutMs)));
    work.catch(() => {});
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
    stop();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
  }
}

const digest = (text) => createHash("sha256").update(text).digest();

/** The service: `POST /render` with the shared secret, `GET /health`. `render` makes the file. */
export function service({ secret, render, log = console.log }) {
  if (!secret || secret.length < 32) throw new Error("The PDF service needs a shared secret of at least 32 characters.");
  const expected = digest(`Bearer ${secret}`);
  let busy = false;
  const server = createServer(async (req, res) => {
    const answer = (status, headers = {}, body) => res.writeHead(status, { "cache-control": "no-store", connection: "close", ...headers }).end(body);
    if (req.method === "GET" && req.url === "/health") return answer(200);
    if (req.method !== "POST" || req.url !== "/render") return answer(404);
    if (!timingSafeEqual(digest(req.headers.authorization ?? ""), expected)) return answer(401);
    let body = "";
    try {
      for await (const chunk of req) {
        body += chunk;
        if (body.length > LIMITS.maxBody) return answer(413);
      }
    } catch {
      return;
    }
    const wanted = requestOf(body);
    if (!wanted) return answer(400);
    // One at a time: a browser takes much of the memory this service has. The app says to try again.
    if (busy) return answer(429, { "retry-after": "30" });
    busy = true;
    const from = Date.now();
    try {
      const { pdf, pages } = await render(wanted);
      log(`pdf: made ${pages} pages in ${Date.now() - from} ms`);
      answer(200, { "content-type": "application/pdf", "content-length": pdf.length }, pdf);
    } catch (err) {
      log(`pdf: failed (${err instanceof Failed ? err.message : "error"}) after ${Date.now() - from} ms`);
      answer(502);
    } finally {
      busy = false;
    }
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 5_000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const secret = env.ZIFFR_PDF_SECRET || (env.ZIFFR_PDF_SECRET_FILE ? readFileSync(env.ZIFFR_PDF_SECRET_FILE, "utf8").trim() : "");
  const browser = findBrowser(env);
  if (!browser) {
    console.error("pdf: no Chromium found (ZIFFR_PDF_BROWSER).");
    process.exit(1);
  }
  const options = { appUrl: env.ZIFFR_APP_URL || "http://ziffr-app:3000", browser, sandbox: env.ZIFFR_PDF_SANDBOX === "1" };
  service({ secret, render: (wanted) => renderPdf(wanted, options) }).listen(Number(env.ZIFFR_PDF_PORT || 3100), "0.0.0.0", () => console.log("pdf: ready"));
}
