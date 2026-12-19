// Steps of the app that many specs use, written as a person does them: roles and visible words, no sleeps.
import { expect, type Page } from "@playwright/test";
import type { MetricRef } from "./world";

/** Opens a Metric's page. */
export async function openMetric(page: Page, m: MetricRef, tab?: "history" | "settings" | "targets") {
  await page.goto(`/metrics/${m.slug}${tab ? `?tab=${tab}` : ""}`);
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(m.name) })).toBeVisible();
}

/** Clicks a point of the chart (the period as yyyy-mm-01) and assigns a question about it to a person; returns the Action's address. The chart is clicked again until the page has taken the click (a page still loading ignores it). */
export async function askAbout(page: Page, m: MetricRef, period: string, assigneeId: string, question: string): Promise<string> {
  await openMetric(page, m);
  const point = page.getByRole("img", { name: new RegExp(`${m.name}, \\d+ months`) }).locator(`[data-period="${period}"] circle`).last();
  const panel = page.getByText(/New Action about/);
  await expect(async () => { await point.click({ timeout: 3000 }); await expect(panel).toBeVisible({ timeout: 2000 }); }).toPass();
  await page.getByRole("textbox").last().fill(question);
  await page.getByLabel("Assign to").selectOption(assigneeId);
  await page.getByRole("button", { name: "Assign Action" }).click();
  await page.waitForURL(/\/actions\/\d+/);
  return new URL(page.url()).pathname;
}

/** Waits until `check` holds, reloading the page between tries: for what another person's action must show up as. */
export async function eventually(page: Page, check: () => Promise<void>) {
  await expect(async () => { await page.reload(); await check(); }).toPass({ timeout: 30_000 });
}
