// Area themes (GLOSSARY: Appearance, Theme, App Content): the admin picks a Look and sees the App Look choice. Each test has a Workspace of its own.
import { test, expect } from "./fixtures";

test.describe("Themes", { tag: "@themes" }, () => {
  test("@themes the chosen Look is kept after a reload", async ({ people }) => {
    const { admin } = people;
    await admin.goto("/settings/appearance");
    const look = admin.getByRole("radiogroup", { name: "Look" });
    await look.getByRole("radio", { name: /^Dark/ }).click();
    await expect(look.getByRole("radio", { name: /^Dark/ })).toBeChecked();
    await people.shot("dark");
    await admin.reload();
    await expect(admin.getByRole("radiogroup", { name: "Look" }).getByRole("radio", { name: /^Dark/ })).toBeChecked();
  });

  test("@themes the App Look can be Ziffr's or the Workspace's", async ({ people }) => {
    const { admin } = people;
    await admin.goto("/settings/appearance");
    const appLook = admin.getByRole("radiogroup", { name: "App Look" });
    await expect(appLook.getByRole("radio", { name: /^Ziffr's look/ })).toBeVisible();
    await expect(admin.getByRole("link", { name: "Start the Workspace's look" })).toBeVisible();
  });

  test("@themes the App Content panel opens only on a click and stays closed", async ({ people }) => {
    const { admin } = people;
    await admin.goto("/settings/appearance?standard=oslo");
    await admin.getByRole("button", { name: "Add to this Workspace" }).click();
    await admin.waitForURL(/[?&]id=/);
    const panel = admin.getByRole("complementary", { name: "Edit App Content" });
    const edit = admin.getByRole("button", { name: /^Edit App Content/ });
    const closed = async () => { await expect(edit).toBeVisible(); await expect(panel).toBeHidden(); };
    await closed();
    await edit.click();
    // Saving keeps the panel open.
    await panel.getByRole("textbox", { name: "Name" }).fill("Oslo of our own");
    await panel.getByRole("button", { name: "Save App Content" }).click();
    // The list shows the new name once the saved Theme is back from the server.
    await expect(admin.getByRole("navigation", { name: "App Content" }).getByRole("link", { name: /^Oslo of our own/ })).toBeVisible();
    await expect(panel.getByRole("button", { name: "Save App Content" })).toBeDisabled();
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Close without saving" }).click();
    await closed();
    await edit.click();
    await admin.keyboard.press("Escape");
    await closed();
    await admin.goto("/settings/appearance?panel=app-content#app-content");
    await closed();
    await admin.reload();
    await closed();
    await admin.goto("/metrics");
    await admin.goBack();
    await closed();
  });

  // Not explored yet: the App Content editor (colours, apply a theme, save as theme) has no steady selectors written down.
  test.fixme("@themes change App Content colours and save them as a theme", async () => {});
});
