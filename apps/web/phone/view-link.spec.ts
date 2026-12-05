// That an address /v/<token> on a phone ends on a page that keeps the phone rules (#1846; GLOSSARY: View Link, Route Tier).
// /v/[token] is a route that only sends the browser on, so it has no entry of its own in walk.ts (one per page); the
// page it ends on, /v/open/[key], is walked there. A made-up token is the one case the demo can show: the dead-link page.
import { expect, test } from "@playwright/test";
import { phoneProblems } from "./measure";

test("/v/[token] with a made-up token ends on the dead-link page, which keeps the phone rules", async ({ page }) => {
  const response = await page.goto("/v/not-a-real-link");
  expect(response?.status()).toBeLessThan(400);
  expect(new URL(page.url()).pathname).toMatch(/^\/v\/open\//);
  await expect(page.locator("body")).toContainText("This link does not work");
  expect(await phoneProblems(page)).toEqual([]);
});
