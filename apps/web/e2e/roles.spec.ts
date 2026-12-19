// Area roles (GLOSSARY: Admin, Guest): what each role is offered. The admin may create Metrics, the guest may not.
import { test, expect } from "./fixtures";

test.describe("Roles", { tag: "@roles" }, () => {
  test("the admin is offered New metric, the guest is not", async ({ people }) => {
    const { admin, guest } = people;
    await people.share(people.world.visits, "guest");

    await admin.goto("/metrics");
    await expect(admin.getByRole("link", { name: /New metric/ }).or(admin.getByRole("button", { name: /New metric/ })).first()).toBeVisible();

    await guest.goto("/metrics");
    await expect(guest.getByRole("link", { name: people.world.visits.name })).toBeVisible();
    await expect(guest.getByRole("link", { name: /New metric/ })).toHaveCount(0);
    await expect(guest.getByRole("button", { name: /New metric/ })).toHaveCount(0);
    await expect(guest.getByRole("link", { name: /Create from a file/ })).toHaveCount(0);
  });

  test("the guest sees a shared Metric but cannot change it", async ({ people }) => {
    const { guest } = people;
    await people.share(people.world.visits, "guest");
    await guest.goto(`/metrics/${people.world.visits.slug}`);
    await expect(guest.getByRole("heading", { level: 1, name: people.world.visits.name })).toBeVisible();
    await expect(guest.getByRole("button", { name: "Record a value" })).toHaveCount(0);
    await expect(guest.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
    await expect(guest.getByRole("button", { name: /^Share/ })).toHaveCount(0);
  });
});
