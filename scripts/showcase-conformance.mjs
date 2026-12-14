// Proves a built Showcase in a real browser (GLOSSARY: Showcase, Showcase File, Showcase Visit; spec 0098 ticket 13, #2391): the file is
// checked, applied and verified against the database; then EVERY made-up person of EVERY Workspace of the file signs in with a one-time
// link from the server, and what their browser shows is compared with what the file implies: the Metrics they see (and none of another
// Workspace), every value of each, its latest value, unit, period, channel and target, dashboards, people and roles, Groups, the Metrics
// other Workspaces offered, and the Theme (the colours the app derives, the fonts, the logo's bytes). Screenshots at 390 and 1280 wide,
// light and dark, go to a folder that git ignores; a page that scrolls sideways at 390 is a difference.
//
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… ZIFFR_SITE_URL=http://localhost:3000 node scripts/showcase-conformance.mjs <folder> [--as <admin email>]
//     [--id <showcase id>] [--today YYYY-MM-DD] [--skip-apply] [--skip-verify] [--only <workspace slug>] [--shots <folder>] [--json]
//
// The app must run at ZIFFR_SITE_URL against that database, Showcases (ZIFFR_SHOWCASES) and Offers (ZIFFR_OFFERS) switched on, and the
// admin an Installation Admin (scripts/showcase-conformance-app.sh and scripts/showcase-conformance.sh set this up). Prints a report
// (every compared item counted, every difference named with what the file says and what the browser showed); exits 1 on any difference.
// What it reads is only what a person sees on their own screens; it makes links and, unless --skip-apply, builds the Showcase.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const folder = args[0] && !args[0].startsWith("--") ? args[0] : undefined;
if (!folder) { console.error("Usage: node scripts/showcase-conformance.mjs <folder> [--as <admin email>] [--id <id>] [--today <day>] [--skip-apply] [--skip-verify] [--only <workspace>] [--shots <folder>] [--json]"); process.exit(2); }
for (const n of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) if (!process.env[n]) { console.error(`Set ${n}.`); process.exit(2); }
const admin = flag("--as") ?? "sara@northwind.example";
const site = (process.env.ZIFFR_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
process.env.ZIFFR_SITE_URL = site;
const asJson = args.includes("--json");
const shots = resolve(root, flag("--shots") ?? "showcase-conformance-shots");
const say = (...a) => { if (!asJson) console.log(...a); };
const { chromium } = createRequire(resolve(root, "apps/web/package.json"))("@playwright/test");

// 1. The file is checked on its own, then loaded the way `pnpm showcase` loads the core.
const checked = spawnSync("node", ["scripts/showcase.mjs", "check", folder], { cwd: root, encoding: "utf8" });
if (checked.status !== 0) { console.error(checked.stdout + checked.stderr); process.exit(1); }
say("check: the file has no mistakes");

const { createServer } = await import("vite");
const server = await createServer({
  root, configFile: false, appType: "custom", logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null },
  ssr: { noExternal: [/^@ziffr\//] },
  optimizeDeps: { noDiscovery: true, include: [] },
});

let code = 1;
try {
  const cli = await server.ssrLoadModule("/packages/core/src/showcase-cli.ts");
  const conf = await server.ssrLoadModule("/packages/core/src/showcase-conformance.ts");
  const cmp = await server.ssrLoadModule("/packages/core/src/showcase-conformance-compare.ts");
  const fmt = await server.ssrLoadModule("/packages/core/src/format.ts");
  const roleWords = await server.ssrLoadModule("/packages/core/src/role-words.ts");
  const today = flag("--today");
  const ids = flag("--id") ? ["--id", flag("--id")] : [];
  const todayArgs = today ? ["--today", today] : [];

  // 2. Build and verify: the database must hold exactly what the file says before the browser is asked anything.
  if (!args.includes("--skip-apply")) {
    const applied = await cli.runRunner(["apply", folder, "--as", admin, ...ids]);
    if (applied.code !== 0) { console.error(applied.out.join("\n")); process.exit(1); }
    say("apply: built");
  }
  // --skip-verify goes straight to the browser (to prove that it, too, finds what was changed behind the Runner's back).
  const verified = args.includes("--skip-verify") ? { code: 0, out: [JSON.stringify({ differences: [], total: 0 })] } : await cli.runRunner(["verify", folder, "--as", admin, "--json", ...ids, ...todayArgs]);
  const vr = JSON.parse(verified.out.join("\n"));
  say(`verify: ${vr.differences.length} differences in ${vr.total} items compared`);
  if (verified.code !== 0) { console.error(JSON.stringify(vr.differences, null, 2)); process.exit(1); }

  // 3. What a browser should show, from the file by the Runner's own compile (no number is typed in here).
  const { showcase, file, ctx: runCtx } = conf.readShowcaseFolder(folder, flag("--id"), today);
  let wanted = await conf.wantedOf(showcase, file, runCtx);
  if (flag("--only")) wanted = wanted.filter((w) => w.slug === flag("--only"));

  // 4. Every person of every Workspace, signed in with their own link.
  const browser = await chromium.launch();
  const visits = [];
  const sha = (buf) => createHash("sha256").update(buf).digest("hex");
  const lines = (t) => t.split("\n").map((l) => l.trim()).filter(Boolean);
  const ROLE_LABELS = new Set(Object.values(roleWords.WORKSPACE_ROLE_WORDS).map((r) => r.label));
  try {
    for (const ws of wanted) {
      mkdirSync(shots, { recursive: true });
      let first = true;
      for (const person of ws.people) {
        const link = await conf.linkFor(admin, showcase, ws.slug, person.email);
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        const page = await context.newPage();
        const visit = { workspace: ws.slug, person: person.email, metrics: null, offered: null, dashboards: null, people: null, groups: null, look: null, sidewaysScroll: null };
        const go = async (path) => { await page.goto(site + path); await page.waitForLoadState("networkidle"); };
        try {
          // Opening a link uses nothing up: the page's button does.
          await page.goto(link);
          await page.getByRole("button", { name: "Open the Showcase" }).click();
          await page.waitForURL((u) => !u.pathname.startsWith("/showcase/enter")); await page.waitForLoadState("networkidle");
          // The look the frame wears: custom properties on the body, font stylesheets, and the logo's bytes fetched as the browser does.
          await go("/metrics");
          visit.look = await page.evaluate(() => {
            const vars = {};
            for (const part of (document.body.getAttribute("style") ?? "").split(";")) { const i = part.indexOf(":"); if (i > 0) vars[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
            const logo = [...document.querySelectorAll("img")].map((i) => i.getAttribute("src")).find((s) => s && s.startsWith("/api/brand/logo/")) ?? null;
            return { vars, fonts: [...document.querySelectorAll("link[data-theme-font]")].map((l) => l.getAttribute("data-theme-font")), logoSrc: logo };
          });
          if (visit.look.logoSrc) { const res = await context.request.get(site + visit.look.logoSrc); visit.look.logoSha256 = res.ok() ? sha(await res.body()) : null; } else visit.look.logoSha256 = null;
          // The Metrics list.
          const rows = await page.$$eval("main tbody tr", (trs) => trs.map((tr) => ({ href: (tr.querySelector("a[href^='/metrics/']")?.getAttribute("href") ?? ""), cells: [...tr.children].map((c) => c.innerText) })).filter((r) => r.href));
          const found = rows.map((r) => ({ name: lines(r.cells[1])[0] ?? "", slug: r.href.split("/")[2].split("?")[0], latest: lines(r.cells[2])[0] ?? null, target: r.cells[7] ? lines(r.cells[7])[0] ?? null : null, unit: null, period: null, values: null }));
          if (found.length) {
            const url = site + "/metric-values?" + found.map((m) => `metric=${encodeURIComponent(m.slug)}`).join("&");
            const csv = await context.request.get(url);
            if (csv.ok()) {
              const parsed = parseCsv((await csv.text()).replace(/^﻿/, ""));
              const head = parsed[0]; const col = (n) => head.indexOf(n);
              for (const m of found) {
                const mine = parsed.slice(1).filter((r) => r[col("metric")] === m.slug);
                m.unit = mine[0]?.[col("unit")] ?? null; // a Metric with no stored values (Derived) has no download row, so no unit to read m.period = mine[0]?.[col("period")] ?? null;
                m.values = mine.map((r) => ({ period: r[col("period_start")], value: Number(r[col("value")]), source: r[col("source")] }));
              }
            }
          }
          visit.metrics = found;
          // Offered Metrics: what the Analysis Canvas lets this person take in from another team.
          await go("/analyze");
          visit.offered = (await page.$$eval("section[aria-label='From another team'] button", (bs) => bs.map((b) => b.innerText))).flatMap((t) => { const m = /^Add (.+?)\s*\n?\s*from (.+)$/s.exec(t.trim()); return m ? [{ name: m[1].trim(), from: m[2].trim() }] : []; });
          // Dashboards: the list, then each one's text.
          await go("/dashboards");
          const dlinks = await page.$$eval("main a[href^='/dashboards/']", (as) => as.map((a) => ({ href: a.getAttribute("href"), text: a.innerText })).filter((a) => /^\/dashboards\/\d+$/.test(a.href)));
          visit.dashboards = [];
          for (const d of dlinks) {
            await go(d.href);
            // Tiles far down the page draw only when they come near the screen: a tall window brings them all near, then wait for them.
            await page.setViewportSize({ width: 1280, height: 4000 });
            await page.waitForTimeout(1500);
            await page.waitForLoadState("networkidle");
            visit.dashboards.push({ name: lines(d.text)[0], metrics: lines(await page.locator("main").first().innerText()) });
            if (first) await page.screenshot({ path: `${shots}/${ws.slug}-dashboard-${d.href.split("/").pop()}-1280.png`, fullPage: true });
            await page.setViewportSize({ width: 1280, height: 900 });
          }
          // The People and Groups tabs, for a person who may see them.
          if (person.role !== "guest") {
            await go("/team");
            visit.people = await page.$$eval("main li", (lis) => lis.map((li) => li.innerText.split("\n").map((l) => l.trim()).filter(Boolean)));
            visit.people = visit.people.filter((l) => l.length >= 2 && l.slice(1).some((x) => ROLE_LABELS.has(x))).map((l) => ({ name: l[0], role: l.slice(1).find((x) => ROLE_LABELS.has(x)) }));
            await go("/team?tab=groups");
            visit.groups = (await page.$$eval("main li", (lis) => lis.map((li) => li.innerText.split("\n").map((l) => l.trim()).filter(Boolean)))).filter((l) => /^(\d+ (people|person)|No one|Nobody)/i.test(l[1] ?? "") && l[0] !== "Everyone in the workspace").map((l) => l[0]);
          }
          // Phone width, both colour schemes: no sideways scroll, and a screenshot of each size and scheme for the first person of a Workspace.
          const scroll = { light: false, dark: false };
          for (const scheme of ["light", "dark"]) {
            await page.emulateMedia({ colorScheme: scheme });
            await page.setViewportSize({ width: 390, height: 800 });
            for (const path of ["/metrics", "/dashboards"]) {
              await go(path);
              if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) scroll[scheme] = true;
              if (first) await page.screenshot({ path: `${shots}/${ws.slug}-${path.slice(1)}-390-${scheme}.png`, fullPage: true });
            }
            await page.setViewportSize({ width: 1280, height: 900 });
            if (first) { await go("/metrics"); await page.screenshot({ path: `${shots}/${ws.slug}-metrics-1280-${scheme}.png`, fullPage: true }); }
          }
          visit.sidewaysScroll = scroll;
        } catch (e) {
          console.error(`${ws.slug} / ${person.name}: ${e.message}`);
        }
        first = false;
        await context.close();
        visits.push(visit);
        say(`visited ${ws.slug} / ${person.name}`);
      }
    }
  } finally {
    await browser.close();
  }

  // 5. Compare, Workspace by Workspace (each writes its numbers in its own Number Style).
  const report = { showcase, ok: true, compared: {}, total: 0, differences: [] };
  for (const ws of wanted) {
    const words = {
      role: (r) => roleWords.WORKSPACE_ROLE_WORDS[r]?.label ?? r,
      format: (m, v) => fmt.formatValue({ decimals: m.decimals ?? 0, unit: m.unit, unit_position: m.unitPosition }, v, ws.numberStyle),
    };
    const r = cmp.compareConformance(showcase, [ws], visits.filter((v) => v.workspace === ws.slug), words);
    for (const [k, n] of Object.entries(r.compared)) report.compared[k] = (report.compared[k] ?? 0) + n;
    report.total += r.total; report.differences.push(...r.differences);
  }
  report.ok = report.differences.length === 0;
  console.log(asJson ? JSON.stringify(report, null, 2) : cmp.conformanceWords(report).join("\n"));
  code = report.ok ? 0 : 1;
} finally {
  await server.close();
}
process.exit(code);

/** A small CSV reader: quoted fields, doubled quotes, commas and line breaks inside quotes. */
function parseCsv(text) {
  const rows = []; let row = []; let cell = ""; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((x) => x !== "")) rows.push(row); row = []; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
