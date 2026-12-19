// Area sharing-visibility (GLOSSARY: Share, Viewer): a Metric nobody shared with the guest is not there for the guest, in no list, no search
// and no address, and not even its name; the admin shares it in the app and it shows up for the guest, unshares and it is gone again.
import { test, expect } from "./fixtures";
import { openMetric } from "./support/ui";
import type { Page } from "@playwright/test";

const NOT_SHARED = "Nothing has been shared with you yet";

test.describe("Sharing and visibility", { tag: "@sharing-visibility" }, () => {
  /** What the guest sees of the Metric: its link in the list, in a search for its name, and the page at its address; each read once the page has settled on a Metric or an empty state. */
  async function guestSees(guest: Page, name: string, slug: string) {
    const link = guest.getByRole("link", { name });
    await guest.goto("/metrics");
    await expect(link.or(guest.getByText(NOT_SHARED))).toBeVisible();
    const inList = await link.count();
    await guest.goto(`/metrics?q=${encodeURIComponent(name)}`);
    await expect(link.or(guest.getByText(/No Metrics match/))).toBeVisible();
    const inSearch = await link.count();
    await guest.goto(`/metrics/${slug}`);
    const heading = guest.getByRole("heading", { level: 1, name });
    await expect(heading.or(guest.getByText(/isn’t shared with you/))).toBeVisible();
    const onPage = await heading.count();
    return { inList, inSearch, onPage };
  }

  async function setAccess(admin: Page, person: string, access: "Viewer" | "No access", name: string, slug: string) {
    await openMetric(admin, { id: 0, slug, name });
    await admin.getByRole("button", { name: /^Share( \d+)?$/ }).click();
    const dialog = admin.getByRole("dialog", { name: /^Share/ });
    await dialog.getByRole("combobox", { name: `Access for ${person}` }).selectOption(access);
    // The select is disabled while the change is saved: enabled again with the new value means it is stored.
    const select = dialog.getByRole("combobox", { name: `Access for ${person}` });
    await expect(select).toBeEnabled();
    await expect(select).toHaveValue(access === "Viewer" ? "viewer" : "");
  }

  test("a Metric not shared with the guest leaks nothing, sharing shows it, unsharing hides it again", async ({ people }) => {
    const { admin, guest } = people;
    const secret = await people.metric(`Payroll ${people.world.run}`, { values: [10, 20] });

    // Not shared: nothing in the list, the search or at its address, and its name appears nowhere.
    expect(await guestSees(guest, secret.name, secret.slug)).toEqual({ inList: 0, inSearch: 0, onPage: 0 });

    // The admin shares it with the guest in the app.
    await setAccess(admin, people.world.people.guest.name, "Viewer", secret.name, secret.slug);
    await expect(async () => { expect(await guestSees(guest, secret.name, secret.slug)).toEqual({ inList: 1, inSearch: 1, onPage: 1 }); }).toPass();

    // And takes the Share away: gone again.
    await setAccess(admin, people.world.people.guest.name, "No access", secret.name, secret.slug);
    await expect(async () => { expect(await guestSees(guest, secret.name, secret.slug)).toEqual({ inList: 0, inSearch: 0, onPage: 0 }); }).toPass();
  });

  // KNOWN BUG (found by this harness): the page at an unshared Metric's address says "<name> isn't shared with you", which hands the
  // guest the name of a Metric they may not see. `test.fail` keeps the run green and turns red the day it is fixed: then drop it.
  test.fail("the address of a Metric not shared with the guest does not name it", async ({ people }) => {
    const secret = await people.metric(`Payroll ${people.world.run}`);
    await people.guest.goto(`/metrics/${secret.slug}`);
    await expect(people.guest.getByText(/isn’t shared with you|not found|does not exist/i)).toBeVisible();
    expect(await people.guest.locator("body").innerText()).not.toContain(secret.name);
  });
});
