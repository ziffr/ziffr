// Area metrics (GLOSSARY: Metric, Dashboard): the admin creates several Metrics in a row from the form and puts a Metric on dashboards
// from the Metric page. Each test has a Workspace of its own.
import { test, expect } from "./fixtures";
import { openMetric, eventually } from "./support/ui";

test.describe("Metrics", { tag: "@metrics" }, () => {
  test("@metrics create several Metrics in a row", async ({ people }) => {
    const { admin } = people;
    const names = ["Alpha", "Beta", "Gamma"].map((n) => `${n} ${people.world.run}`);
    for (const name of names) {
      await admin.goto("/metrics/new");
      await admin.getByPlaceholder("e.g. Customer satisfaction").fill(name);
      await admin.getByRole("button", { name: "Next", exact: true }).click();
      await admin.getByRole("button", { name: "Next", exact: true }).click();
      await admin.getByRole("button", { name: "Create metric" }).click();
      await admin.waitForURL((u) => !u.pathname.startsWith("/metrics/new"));
    }
    await admin.goto(`/metrics?q=${encodeURIComponent(people.world.run)}`);
    for (const name of names) await expect(admin.getByRole("checkbox", { name: `Select ${name}` })).toBeVisible();
    await people.shot("list");
  });

  test("@metrics add a Metric to a new dashboard and to an existing one", async ({ people }) => {
    const { admin } = people;
    const a = await people.metric(`Revenue ${people.world.run}`, { values: [1, 2, 3] });
    const b = await people.metric(`Costs ${people.world.run}`, { values: [4, 5, 6] });
    await openMetric(admin, a);
    await admin.getByRole("button", { name: "More for this metric" }).click();
    await admin.getByRole("menuitem", { name: "Add to dashboard" }).click();
    await admin.getByRole("menuitem", { name: "New dashboard with this Metric" }).click();
    await admin.waitForURL(/\/dashboards\/\d+/);
    const dashboard = admin.url();
    await openMetric(admin, b);
    await admin.getByRole("button", { name: "More for this metric" }).click();
    await admin.getByRole("menuitem", { name: "Add to dashboard" }).click();
    await admin.getByRole("menuitem", { name: new RegExp(a.name) }).click();
    await admin.goto(dashboard);
    await eventually(admin, async () => {
      await expect(admin.getByRole("button", { name: `Options for ${b.name}` })).toBeVisible({ timeout: 3000 });
    });
    await expect(admin.getByRole("button", { name: `Options for ${a.name}` })).toBeVisible();
  });
});
