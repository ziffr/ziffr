// Area dashboards (GLOSSARY: Dashboard, Widget, Snapshot, View Link): the admin builds a dashboard from a Metric, adds and removes
// Widgets, opens the Snapshot dialog and makes a View Link. Each test has a Workspace of its own.
import { test, expect } from "./fixtures";
import { openMetric } from "./support/ui";
import type { Page } from "@playwright/test";

/** Opens the Metric's page and makes a new dashboard with it; returns once the dashboard shows. */
async function dashboardFrom(page: Page, m: Parameters<typeof openMetric>[1]) {
  await openMetric(page, m);
  await page.getByRole("button", { name: "More for this metric" }).click();
  await page.getByRole("menuitem", { name: "Add to dashboard" }).click();
  await page.getByRole("menuitem", { name: "New dashboard with this Metric" }).click();
  await page.waitForURL(/\/dashboards\/\d+/);
  await expect(page.getByRole("button", { name: `Options for ${m.name}` })).toBeVisible();
}

test.describe("Dashboards", { tag: "@dashboards" }, () => {
  test("@dashboards add a Metric to a dashboard and take it off again", async ({ people }) => {
    const { admin } = people;
    const revenue = await people.metric(`Revenue ${people.world.run}`, { values: [1, 2, 3] });
    const costs = await people.metric(`Costs ${people.world.run}`, { values: [4, 5, 6] });
    await dashboardFrom(admin, revenue);
    await admin.getByRole("button", { name: "Add widget Show another number" }).click();
    await admin.getByRole("button", { name: "Add Number", exact: true }).click();
    await admin.getByRole("button", { name: "Add", exact: true }).click();
    await expect(admin.getByRole("button", { name: `Options for ${costs.name}` })).toBeVisible();
    await admin.getByRole("button", { name: "Close Add widget" }).click();
    await people.shot("two-widgets");
    // Taking a Widget off is a choice in Edit mode.
    await admin.getByRole("button", { name: "Edit", exact: true }).click();
    await admin.getByRole("button", { name: `Options for ${costs.name}` }).click();
    await admin.getByRole("menuitem", { name: "Remove from dashboard" }).click();
    await expect(admin.getByRole("button", { name: `Options for ${costs.name}` })).toHaveCount(0);
    await expect(admin.getByRole("button", { name: `Options for ${revenue.name}` })).toBeVisible();
  });

  test("@dashboards the Snapshot dialog freezes a dashboard by period", async ({ people }) => {
    const { admin } = people;
    const m = await people.metric(`Orders ${people.world.run}`, { values: [7, 8, 9] });
    await dashboardFrom(admin, m);
    await admin.getByRole("button", { name: "More for this dashboard" }).click();
    await admin.getByRole("menuitem", { name: "Snapshots" }).click();
    await admin.getByRole("menuitem", { name: "None yet" }).waitFor();
    await admin.getByRole("menuitem", { name: "Take a Snapshot…" }).click();
    const dialog = admin.getByRole("dialog", { name: "Take a Snapshot" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: "Period length" })).toBeVisible();
    await people.shot("snapshot-dialog");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
  });

  test("@dashboards make a View Link for someone outside", async ({ people }) => {
    const { admin } = people;
    const m = await people.metric(`Margin ${people.world.run}`, { values: [1, 2, 3] });
    await dashboardFrom(admin, m);
    await admin.getByRole("button", { name: "More for this dashboard" }).click();
    await admin.getByRole("menuitem", { name: "View links…" }).click();
    const dialog = admin.getByRole("dialog", { name: "View links" });
    await dialog.getByRole("textbox", { name: "For" }).fill("Advisory board");
    await dialog.getByRole("button", { name: "Make link and copy it" }).click();
    await expect(dialog.getByRole("listitem").filter({ hasText: "Advisory board" })).toBeVisible({ timeout: 45_000 });
    await people.shot("view-link");
  });
});
