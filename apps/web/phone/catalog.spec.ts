// That a card of the Metric Catalog opens its form in the production app (#1335; GLOSSARY: Metric Catalog). The walk
// opens pages by their address; this one taps, as a person does, because only a tap goes through the app's own
// navigation. The fault it watches for (patches/next@15.5.29.patch) shows in a built app, not on the development
// server, and not on every tap, so it taps several cards.
import { expect, test } from "@playwright/test";

/** How many cards are tapped, one after another, in one visit. */
const CARDS = 4;

test("tapping a Metric Catalog card opens its form", async ({ page, context, baseURL }) => {
  await context.addCookies(Object.entries({ "ziffr-demo": "1", "ziffr-viewer": "sara" }).map(([name, value]) => ({ name, value, url: baseURL! })));
  await page.goto("/metrics/new");
  for (let nth = 0; nth < CARDS; nth++) {
    // The catalog is the Examples panel (spec 0080), opened from "Start from:" (spec 0150); its cards are links in it.
    await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    await page.getByRole("button", { name: "an example" }).tap();
    const card = page.getByRole("dialog").locator('a[href*="/metrics/new?catalog="]').nth(nth);
    const name = (await card.locator("div").first().innerText()).trim();
    await card.tap();
    // The form starts afresh from the chosen example: its Name is the example's.
    await expect(page.locator('input[name="name"]')).toHaveValue(name);
    await expect(page.getByRole("dialog")).toBeHidden();
  }
});
