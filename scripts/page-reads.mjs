// How often the busiest pages may ask the database (docs/guides/request-reads.md). A page that asks once per Metric or per
// person is quick with the demo's data and slow in a real Workspace; nothing else notices. Opens each page as Sara, a person
// of the demo, on a built app started with scripts/page-reads-counter.mjs, and fails when one asks more often than its limit.
//   ZIFFR_PAGE_READS_FILE=<file> [ZIFFR_TEST_URL=http://localhost:3000] node scripts/page-reads.mjs
import { readFileSync } from "node:fs";

/** Path (or how to find it) and the most reads one load may make. Raise a limit only for a page that shows something new.
 * Each leaves a few reads of room over a run on a fresh demo; the Metric list most.
 * The timed re-read of the stored Installation Settings is not counted (scripts/page-reads-counter.mjs). */
const PAGES = [
  { name: "Home", path: "/", limit: 82 },
  { name: "Metric list", path: "/metrics", limit: 60 },
  { name: "Metric page", path: "/metrics/gross-margin", limit: 93 },
  { name: "Metric page, History", path: "/metrics/gross-margin?tab=history", limit: 92 },
  { name: "Dashboards", path: "/dashboards?all=1", limit: 48 },
  { name: "Dashboard", on: "/dashboards?all=1", link: /href="(\/dashboards\/\d+)"/, limit: 63 }, // one of them asks whether a Locked Kit holds the Dashboard (spec 0006)
];

const file = process.env.ZIFFR_PAGE_READS_FILE;
const base = process.env.ZIFFR_TEST_URL ?? "http://localhost:3000";
if (!file) {
  console.error("ZIFFR_PAGE_READS_FILE is not set: start the app and this check with the same file (see the header).");
  process.exit(2);
}

const lines = () => {
  try {
    return readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};

/** Opens a page and answers its HTML with what the app counted for it. */
async function load(path) {
  const before = lines().length;
  const res = await fetch(base + path, { redirect: "manual", headers: { cookie: "ziffr-demo=1; ziffr-viewer=sara" } });
  const html = await res.text();
  if (res.status !== 200) throw new Error(`${path} answered ${res.status}`);
  for (let i = 0; i < 50; i++) {
    const mine = lines().slice(before).find((l) => l.path === path);
    if (mine) return { html, ...mine };
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`Nothing was counted for ${path}: was the app started with scripts/page-reads-counter.mjs?`);
}

let failed = false;
for (const page of PAGES) {
  const path = page.path ?? page.link.exec((await load(page.on)).html)?.[1];
  if (!path) throw new Error(`${page.name}: no link to it on ${page.on}`);
  // The first load of a page also fills what the app keeps for longer (the Installation's settings): the second one counts.
  await load(path);
  const { reads, most } = await load(path);
  const over = reads > page.limit;
  failed ||= over;
  console.log(`${over ? "TOO MANY" : "ok"}  ${page.name} (${path}): ${reads} reads, at most ${page.limit}`);
  // More than a few times the same question is where to look first.
  if (over || process.argv.includes("--most")) for (const [what, n] of most) console.log(`    ${n} x ${what}`);
}
if (failed) {
  console.error("\nA page asks the database more often than it may. Read a row once per request, or many rows in one read: docs/guides/request-reads.md.");
  process.exit(1);
}
