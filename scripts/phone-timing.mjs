#!/usr/bin/env node
// The phone timing budget (phone-first ticket #1836; GLOSSARY: Metric, Workspace): the five jobs of the phone walk
// (docs/guides/phone-screens.md) timed on a PRODUCTION build with a throttled phone: 390x844, touch, 4x CPU, Fast 4G
// (170 ms, 9 Mbit/s). Dev timings are only relative and are not the gate. A release checklist runs it (CONTRIBUTING.md,
// "Versions and releases"); it is not part of CI, because a shared runner is too noisy for a tight budget.
//
//   pnpm --filter @ziffr/web build && pnpm --filter @ziffr/web start        (a production build, with a Workspace that has data)
//   node scripts/phone-timing.mjs --state owner.json [--url http://localhost:3000] [--runs 5]
//        [--first 300] [--done 1000] [--glance /] [--give /schedule/submit/<slug>] [--approve /actions/<id>]
//        [--thread /actions/<id>] [--metric /metrics/<id>]
//
// --state is a Playwright storage state of a signed-in person (page.context().storageState({ path })); use one who
// has a row waiting to give, one waiting to approve and at least one Metric, e.g. the rich reference Workspace. A job
// whose page is not given is found from the links on Home (and the Metrics list); one that cannot be found fails the run
// rather than passing unmeasured. Per job it reports the median of --runs loads (the first, cold one is dropped):
//   first = first contentful paint (the first visible response), done = the page has stopped changing (a skeleton or
//   aria-busy region gone, and no change to the page for 800 ms).
// Exit code 1 when any job's first or done median is over its budget (defaults: 300 ms and 1000 ms), or a page could
// not be measured. The first-paint default is 300 ms, not the 100 ms target of the phone-first plan: the emulated Fast 4G
// adds ~170 ms of latency to every request, so 100 ms can never pass here. 100 ms stays the target for a real phone;
// pass --first 100 to check against it. The URL must be localhost or https, and only that origin is visited.
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const JOBS = ["glance", "give", "approve", "thread", "metric"];
const QUIET_MS = 800;

/** The give page among some links: a Schedule form lives under /schedule/submit/, a personal form link under /submit/. */
export function giveLink(hrefs) {
  return hrefs.find((h) => h.startsWith("/schedule/submit/")) ?? hrefs.find((h) => h.startsWith("/submit/")) ?? null;
}

/** Median of the numbers in a list, rounded; null when there are none. */
export function median(values) {
  const s = values.filter((v) => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
  return s.length ? Math.round(s[Math.floor(s.length / 2)]) : null;
}

/** Reads --name value pairs; unknown names are an error so a typo does not silently use a default. */
export function parseArgs(argv) {
  const known = new Set(["state", "url", "runs", "first", "done", ...JOBS]);
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i]?.replace(/^--/, "");
    if (!argv[i]?.startsWith("--") || !known.has(name) || argv[i + 1] === undefined) throw new Error(`Unknown or incomplete option ${argv[i]}`);
    out[name] = argv[i + 1];
  }
  return out;
}

/** Judges one job's medians against the budget; the reasons are plain sentences. */
export function judge(job, { first, done }, budget) {
  const reasons = [];
  if (first == null || done == null) reasons.push("could not be measured");
  else {
    if (first > budget.first) reasons.push(`first paint ${first} ms is over ${budget.first} ms`);
    if (done > budget.done) reasons.push(`finished ${done} ms is over ${budget.done} ms`);
  }
  return { job, first, done, ok: reasons.length === 0, reasons };
}

/** Only a local or https address may be visited, with a path that stays on that origin. */
export function safeUrl(base, path) {
  const origin = new URL(base);
  if (!(origin.protocol === "https:" || origin.hostname === "localhost" || origin.hostname === "127.0.0.1")) throw new Error("The URL must be https, or localhost");
  const url = new URL(path, origin);
  if (url.origin !== origin.origin) throw new Error(`${path} leaves ${origin.origin}`);
  return url.toString();
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.state || !existsSync(args.state)) throw new Error("--state <storage state file of a signed-in person> is required");
  const base = args.url || "http://localhost:3000";
  const runs = Math.max(2, Number(args.runs || 5));
  const budget = { first: Number(args.first || 300), done: Number(args.done || 1000) };
  const { chromium, devices } = createRequire(`${ROOT}apps/web/package.json`)("@playwright/test");

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, storageState: args.state });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 170, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (3 * 1024 * 1024) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.addInitScript(() => {
    window.__last = 0;
    const watch = () => new MutationObserver(() => { window.__last = performance.now(); }).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });
    if (document.documentElement) watch(); else document.addEventListener("DOMContentLoaded", watch);
  });

  /** One load: first contentful paint, and the time the page stopped changing. */
  async function load(path) {
    // Only a shown placeholder in view counts as busy: a lazy chart below the fold or in a hidden box waits on purpose.
    await page.goto(safeUrl(base, path), { waitUntil: "commit" });
    for (let i = 0; i < 120; i++) {
      await page.waitForTimeout(100);
      const r = await page.evaluate(() => ({ now: performance.now(), last: window.__last, busy: [...document.querySelectorAll('[aria-busy="true"],[data-slot="skeleton"]')].some((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.top < innerHeight; }), ready: document.readyState === "complete" })).catch(() => null);
      if (r?.ready && !r.busy && r.now - r.last > QUIET_MS) {
        const first = await page.evaluate(() => Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? NaN));
        return { first: Number.isFinite(first) ? first : null, done: Math.round(r.last) };
      }
    }
    return { first: null, done: null };
  }

  // Pages not given are found from Home and the Metrics list, with the same eyes a person has.
  const found = { glance: args.glance || "/", give: args.give, approve: args.approve, thread: args.thread, metric: args.metric };
  const firstLinks = async (from, prefix) => {
    await page.goto(safeUrl(base, from), { waitUntil: "load" });
    await page.waitForTimeout(1500);
    return page.evaluate((p) => [...new Set([...document.querySelectorAll(`a[href^="${p}"]`)].map((a) => a.getAttribute("href")))], prefix);
  };
  if (!found.give) found.give = giveLink([...(await firstLinks("/", "/")), ...(await firstLinks("/schedule", "/"))]);
  if (!found.approve || !found.thread) {
    const actions = await firstLinks("/", "/actions/");
    found.approve ||= actions[0];
    found.thread ||= actions[1] || actions[0];
  }
  if (!found.metric) found.metric = (await firstLinks("/metrics", "/metrics/")).find((h) => /^\/metrics\/(?!new(?:[?#]|$))[^/?#]+$/.test(h));

  const results = [];
  for (const job of JOBS) {
    if (!found[job]) { results.push(judge(job, { first: null, done: null }, budget)); continue; }
    const firsts = [], dones = [];
    for (let i = 0; i < runs; i++) {
      const r = await load(found[job]);
      if (i === 0) continue; // the cold load fills the server's and the browser's caches; a person's second visit is the normal one
      firsts.push(r.first); dones.push(r.done);
    }
    results.push(judge(job, { first: median(firsts), done: median(dones) }, budget));
  }
  await browser.close();

  console.log(`Phone timing on ${base}: 390x844, 4x CPU, Fast 4G, median of ${runs - 1} loads. Budget: first paint ${budget.first} ms, finished ${budget.done} ms.`);
  for (const r of results) console.log(`${r.ok ? "ok  " : "OVER"} ${r.job.padEnd(8)} first ${String(r.first ?? "-").padStart(5)} ms  finished ${String(r.done ?? "-").padStart(5)} ms  ${found[r.job] ?? "(page not found)"}${r.ok ? "" : `  <- ${r.reasons.join("; ")}`}`);
  if (results.some((r) => !r.ok)) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(`phone-timing: ${error.message}`); process.exit(1); });
}
