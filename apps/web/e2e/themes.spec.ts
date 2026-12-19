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

  // Not explored yet: the App Content editor (colours, apply a theme, save as theme) has no steady selectors written down.
  test.fixme("@themes change App Content colours and save them as a theme", async () => {});
});
