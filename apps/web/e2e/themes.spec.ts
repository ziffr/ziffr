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
    await admin.getByRole("tab", { name: "App", exact: true }).click();
    await expect(admin).toHaveURL(/[?&]tab=app/);
    await expect(admin.getByRole("textbox", { name: "Menu colour as text" })).toBeVisible();
  });

  test("@themes the three tabs move with the arrow keys and a Guest changes nothing", async ({ people }) => {
    const { admin, guest } = people;
    await admin.goto("/settings/appearance");
    // The keys work once the page has come alive in the browser.
    await admin.waitForLoadState("networkidle");
    await admin.getByRole("tab", { name: "User" }).click();
    await admin.keyboard.press("ArrowRight");
    await admin.keyboard.press("Enter");
    await expect(admin.getByRole("tab", { name: "App", exact: true })).toHaveAttribute("aria-selected", "true");
    await guest.goto("/settings/appearance?tab=content");
    await expect(guest.getByRole("tab", { name: "User" })).toHaveAttribute("aria-selected", "true");
    await expect(guest.getByRole("tab", { name: "Content" })).toHaveCount(0);
  });

  test("@themes App Content is edited in the page, saved and kept", async ({ people }) => {
    const { admin } = people;
    await admin.goto("/settings/appearance?standard=oslo");
    await admin.getByRole("button", { name: "Add to this Workspace" }).click();
    await admin.waitForURL(/[?&]id=/);
    const save = admin.getByRole("button", { name: "Save App Content" });
    await expect(save).toBeDisabled();
    await admin.getByRole("textbox", { name: "Name" }).fill("Oslo of our own");
    await expect(admin.getByRole("group", { name: "Preview", exact: true })).toBeVisible();
    await save.click();
    await expect(admin.getByRole("region", { name: "App Content" }).getByRole("button", { name: "Oslo of our own", exact: true })).toHaveAttribute("aria-current", "true");
    await expect(save).toBeDisabled();
    await admin.reload();
    await expect(admin.getByRole("textbox", { name: "Name" })).toHaveValue("Oslo of our own");
  });
});
