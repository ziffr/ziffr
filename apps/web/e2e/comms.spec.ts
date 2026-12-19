// Area comms (GLOSSARY: Delivery Preference, Channel): "Your channels" is chosen for all of a person's Workspaces and may differ in one;
// what one person chooses is stored for them and does not change another person's page.
import { test, expect } from "./fixtures";

test.describe("Your channels", { tag: "@comms" }, () => {
  test("@comms the account-wide choice is saved and is only the admin's", async ({ people }) => {
    const { admin, member } = people;
    await admin.goto("/settings/deliveries");
    const everything = admin.getByRole("combobox", { name: "Send everything to" });
    await expect(everything).toHaveValue("");
    await everything.selectOption("email");
    await expect(admin.getByText("Saved", { exact: true })).toBeVisible();
    await admin.reload();
    await expect(admin.getByRole("combobox", { name: "Send everything to" })).toHaveValue("email");
    await member.goto("/settings/deliveries");
    await expect(member.getByRole("combobox", { name: "Send everything to" })).toHaveValue("");
  });

  test("@comms a choice for this Workspace only is saved and can be taken back", async ({ people }) => {
    const { admin } = people;
    await admin.goto("/settings/deliveries");
    await admin.getByText(/^Different in E2E run/).click();
    await admin.locator("#where-workspace-question").selectOption("email");
    await expect(admin.getByRole("button", { name: "Use my usual choice here" })).toBeVisible();
    await admin.reload();
    await expect(admin.locator("#where-workspace-question")).toHaveValue("email");
    await people.shot("override saved");
    await admin.getByRole("button", { name: "Use my usual choice here" }).click();
    await expect(admin.getByRole("button", { name: "Use my usual choice here" })).toHaveCount(0);
    await admin.reload();
    await admin.getByText(/^Different in E2E run/).click();
    await expect(admin.locator("#where-workspace-question")).toHaveValue("");
  });
});
