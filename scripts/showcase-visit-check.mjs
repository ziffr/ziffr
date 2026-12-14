// A repeatable check of the Showcase Visit (GLOSSARY: Showcase Visit; spec 0098, #2400) in a real browser: a one-time link printed on the
// server signs a made-up person in; the visit line, the person's Metrics, the switcher and the closed paths are what a visit shows.
// Run it against a running app and its database, with the Showcase file already applied (`pnpm showcase apply <folder> --as <admin>`):
//
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… SHOWCASE_ADMIN=admin@example.com node scripts/showcase-visit-check.mjs
//
// Optional: APP_URL (default http://localhost:3000, also ZIFFR_SITE_URL of the link), SHOWCASE_FOLDER (default the fund example),
// SHOWCASE_PERSON (default partner), SHOWCASE_METRIC (a Metric name the person must see, default Portfolio ARR), SHOT (a .png path
// for a 390 wide screenshot). The Showcases switch must be on and the admin an Installation Admin. Needs Playwright's Chromium.
// Prints one line per check and exits 1 if any failed. It makes links; it changes nothing else.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const need = (name) => process.env[name] || (console.error(`Set ${name}.`), process.exit(2));
need("SUPABASE_URL"); need("SUPABASE_SERVICE_ROLE_KEY");
const admin = need("SHOWCASE_ADMIN");
const app = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const folder = process.env.SHOWCASE_FOLDER ?? "docs/guides/examples/showcases/fund";
const person = process.env.SHOWCASE_PERSON ?? "partner";
const metric = process.env.SHOWCASE_METRIC ?? "Portfolio ARR";
const { chromium } = createRequire(resolve(root, "apps/web/package.json"))("@playwright/test");

const signin = (who) => spawnSync("node", ["scripts/showcase.mjs", "signin", folder, who, "--as", admin], { cwd: root, encoding: "utf8", env: { ...process.env, ZIFFR_SITE_URL: app } });
const linkOf = (r) => (r.stdout.match(/https?:\/\/\S+\/showcase\/enter\?t=[A-Za-z0-9_-]+/) ?? [])[0];

let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || !detail ? "" : `: ${detail}`}`); if (!ok) failed++; };

// On the server: a person the file does not have gets no link.
const wrong = signin("nobody-of-this-file");
check("a person who is not in the file gets no link", wrong.status === 1 && !linkOf(wrong), wrong.stderr || wrong.stdout);

const made = signin(person);
const link = linkOf(made);
check("the server prints a link for the made-up person", !!link, made.stderr || made.stdout);
if (!link) process.exit(1);

// Opening a link uses nothing up: the page's button does.
const open = async (page, address) => {
  await page.goto(address);
  await page.getByRole("button", { name: "Open the Showcase" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/showcase/enter"));
  await page.waitForLoadState("networkidle");
};

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(link);
  await page.waitForLoadState("networkidle");
  check("opening the link signs nobody in", !(await ctx.cookies()).some((c) => c.name === "ziffr-showcase"));
  await open(page, link);
  check("the link ends on the app's front page, not the sign-in page", new URL(page.url()).pathname !== "/login", page.url());
  const bar = page.getByRole("status").filter({ hasText: "Showcase:" });
  check("the visit line shows who is signed in", (await bar.count()) > 0 && /signed in as/.test(await bar.first().innerText()), await page.locator("body").innerText().then((t) => t.slice(0, 200)));

  await page.goto(`${app}/metrics`);
  await page.waitForLoadState("networkidle");
  const text = await page.locator("body").innerText();
  check(`the person sees the file's Metric "${metric}"`, text.includes(metric), text.slice(0, 200));

  // The switcher lists the file's people of this Showcase only, and the way out of the visit; no sign out, no New workspace.
  await page.getByRole("button", { name: /Showcase/ }).first().click();
  const menu = await page.getByRole("menu").first().innerText();
  check("the switcher lists the Showcase's people and a way out", /Sign in to .* as/.test(menu) && /Leave the Showcase/.test(menu), menu);
  check("the switcher has no sign out, no new Workspace, no demo", !/Sign out|New workspace|The demo/i.test(menu), menu);
  await page.keyboard.press("Escape");

  // The paths a visit never opens go back to the front page.
  for (const path of ["/settings/keys", "/settings/your-webhooks", "/settings/assistants", "/settings/profile", "/settings/plan", "/installation", "/my-data", "/first-steps", "/welcome", "/oauth/authorize"]) {
    await page.goto(`${app}${path}`);
    check(`${path} is closed to a visit`, new URL(page.url()).pathname === "/", page.url());
  }

  // The link works once.
  const again = await browser.newContext();
  const p2 = await again.newPage();
  await open(p2, link);
  check("the link cannot be used twice", new URL(p2.url()).pathname === "/login", p2.url());
  const cookies = (await again.cookies()).map((c) => c.name);
  check("the second use sets no visit cookie", !cookies.includes("ziffr-showcase"), cookies.join(","));
  await again.close();

  // A forged cookie of the right shape is no visit.
  const forged = await browser.newContext();
  await forged.addCookies([{ name: "ziffr-showcase", value: "A".repeat(43), url: app }]);
  const p3 = await forged.newPage();
  await p3.goto(`${app}/`);
  await p3.waitForLoadState("networkidle");
  check("a made-up cookie signs nobody in", new URL(p3.url()).pathname === "/login", p3.url());
  await forged.close();

  // The phone, once.
  if (process.env.SHOT) {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const link2 = linkOf(signin(person));
    const p4 = await phone.newPage();
    await open(p4, link2);
    check("on a phone the page does not scroll sideways", !(await p4.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await p4.screenshot({ path: process.env.SHOT, fullPage: true });
    await phone.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `${failed} check(s) failed.` : "All checks passed.");
process.exit(failed ? 1 : 0);
