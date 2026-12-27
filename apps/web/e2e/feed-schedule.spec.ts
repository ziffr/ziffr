// "How often it runs" on a Feed (spec 0130; GLOSSARY: Feed): every choice saves in the browser through the server action.
import { test, expect } from "./fixtures";

test.describe("Feed schedule", { tag: "@feeds" }, () => {
  test("an Admin saves every hour, every day, every few days and chosen weekdays", async ({ people }) => {
    const { admin } = people;
    await admin.goto("/connectors/coming-in/feeds");
    await admin.locator("#new-feed-name").fill("CRM");
    await admin.getByRole("button", { name: "Create Feed" }).click();
    await admin.getByRole("button", { name: "Done" }).click();
    await admin.getByRole("table", { name: "Feeds" }).getByRole("button", { name: "CRM" }).click();
    await admin.getByRole("button", { name: "Schedule and file" }).click();
    const box = admin.getByRole("group", { name: "How often it runs" });
    await expect(box).toBeVisible();
    for (const [choice, says] of [["every hour", "Every hour"], ["every day", "Every day at"], ["every few days", "Every 2 days at"], ["on chosen weekdays", "Mondays at"]] as const) {
      await box.getByLabel("Runs").selectOption({ label: choice });
      await box.getByLabel("Time zone").selectOption("Europe/Berlin");
      await box.getByRole("button", { name: "Save schedule" }).click();
      await expect(admin.getByText("Saved. Download the file again to use it.").first()).toBeVisible();
      await expect(box.getByText(says).first()).toBeVisible();
      await expect(admin.getByText("Not saved")).toHaveCount(0);
    }
  });
});
