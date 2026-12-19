// Area menus (GLOSSARY: Dashboard, Metric, Deck, Snapshot, Widget): every menu, popover, dropdown and dialog a screen can open,
// and the ask-and-assign box of a chart point, opens fully on the screen at every window size, light and dark. One walk, no list of
// menus: the triggers are found on the page (support/on-screen.ts), so a new menu is walked by the next run.
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { stack } from "./support/stack";
import { adminClient } from "./support/world";
import { seedMenuScreens, setAppearance, type MenuScreens } from "./support/screens";
import { walkChartPoints, walkMenus, type Defect } from "./support/on-screen";

const SIZES = [
  { name: "desktop-1280x800", width: 1280, height: 800 },
  { name: "narrow-900x700", width: 900, height: 700 },
  { name: "phone-390x844", width: 390, height: 844 },
  { name: "small-phone-320x640", width: 320, height: 640 },
] as const;
const PRESENTER = { name: "presenter-1920x1080", width: 1920, height: 1080 } as const;
const THEMES = ["light", "dark"] as const;

type Screen = { name: string; open: (s: MenuScreens, p: Page, slug: string) => Promise<string>; presenter?: boolean; only?: "presenter" };
const SCREENS: Screen[] = [
  { name: "dashboard", open: async (s) => `/dashboards/${s.dashboardId}` },
  { name: "metrics-list", open: async () => "/metrics" },
  { name: "metric", open: async (_s, _p, slug) => `/metrics/${slug}` },
  { name: "dashboards-list", open: async () => "/dashboards?all=1" },
  { name: "deck", open: async (s) => `/decks/${s.deckId}` },
  { name: "snapshot", open: async (s, p) => takeSnapshot(p, s.dashboardId) },
  { name: "dashboard-presenter", only: "presenter", open: async (s) => `/dashboards/${s.dashboardId}/present` },
  { name: "deck-presenter", only: "presenter", open: async (s) => `/decks/${s.deckId}/present` },
];

/**
 * A menu that is known to open off the screen: the combination is not asserted (it is `fixme`) until the product is fixed.
 * A line names the screen, the menu (its name on the page), the size and theme (or "any"), and one line why.
 * If the menu measures clean, the run fails so the line is removed.
 */
const FIXME: { screen: string; menu: string; size: string; theme: string; reason: string }[] = [
  { screen: "metric", menu: "chart point", size: "desktop-1280x800", theme: "any", reason: "The ask-and-assign box opens below the window and the page does not scroll it into view (up to 13 px below the window)" },
  { screen: "metric", menu: "chart point", size: "narrow-900x700", theme: "any", reason: "The ask-and-assign box opens below the window and the page does not scroll it into view (up to 133 px below the window)" },
  { screen: "metric", menu: "chart point", size: "phone-390x844", theme: "any", reason: "The ask-and-assign box opens below the window and the page does not scroll it into view (up to 324 px below the window)" },
  { screen: "metric", menu: "chart point", size: "small-phone-320x640", theme: "any", reason: "The ask-and-assign box opens below the window and the page does not scroll it into view (up to 134 to 202 px below the window)" },
];

/** Takes a Snapshot the way a person does (dashboard, More, Snapshots, Take a Snapshot…) in a desktop window, and returns its address. */
async function takeSnapshot(page: Page, dashboardId: number): Promise<string> {
  const back = page.viewportSize()!;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/dashboards/${dashboardId}`);
  await page.locator('[data-slot="dropdown-menu-trigger"][aria-label="More for this dashboard"]').click();
  await page.getByRole("menuitem", { name: /^Snapshots/ }).click();
  await page.getByRole("menuitem", { name: /Take a Snapshot/ }).click();
  await page.getByRole("button", { name: "Take Snapshot" }).click();
  await page.waitForURL(/\/snapshots\/\d+/);
  const path = new URL(page.url()).pathname;
  await page.setViewportSize(back);
  return path;
}

const known = (d: Defect) => FIXME.find((f) => f.screen === d.screen && d.menu.startsWith(f.menu) && (f.size === "any" || f.size === d.size) && (f.theme === "any" || f.theme === d.theme));

for (const screen of SCREENS) {
  const sizes = screen.only === "presenter" ? [PRESENTER] : screen.presenter ? [...SIZES, PRESENTER] : SIZES;
  for (const size of sizes) {
    for (const theme of THEMES) {
      test.describe(`Menus on screen: ${screen.name} ${size.name} ${theme}`, { tag: "@menus" }, () => {
        test.use({ viewport: { width: size.width, height: size.height } });
        test(`every menu of the ${screen.name} opens on the screen`, async ({ people }) => {
          test.setTimeout(300_000);
          const db = adminClient(stack());
          const s = await seedMenuScreens(db, people.world);
          await setAppearance(db, people.world.people.admin.id, theme);
          const page = people.admin;
          const path = await screen.open(s, page, people.world.visits.slug);
          await page.goto(path);
          await page.waitForLoadState("networkidle");
          await expect(page.locator("html")).toHaveAttribute("data-appearance", theme);

          const step = { screen: screen.name, size: size.name, theme, info: test.info(), run: people.world.run };
          const a = await walkMenus(page, step);
          await page.goto(path); await page.waitForLoadState("networkidle");
          const b = await walkChartPoints(page, step);
          const all = [...a.defects, ...b.defects];
          const walked = [...a.walked, ...b.walked];
          test.info().annotations.push({ type: "walked", description: walked.join(" | ") || "nothing opened" });

          const open = all.filter((d) => !known(d));
          const stale = FIXME.filter((f) => f.screen === screen.name && (f.size === "any" || f.size === size.name) && (f.theme === "any" || f.theme === theme) && !all.some((d) => known(d) === f));
          expect(stale.map((f) => `${f.screen} / ${f.menu}: measures clean now, remove it from FIXME`), "known defects that are fixed").toEqual([]);
          expect(open.map((d) => `${d.screen} / ${d.menu} / ${d.size} / ${d.theme}: ${d.what}`), "menus off the screen").toEqual([]);
        });
      });
    }
  }
}
