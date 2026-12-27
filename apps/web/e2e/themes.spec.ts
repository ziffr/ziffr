// Area themes (GLOSSARY: Appearance, Theme, App Content): the admin picks a Look and sees the App Look choice. Each test has a Workspace of its own.
import { test, expect } from "./fixtures";

test.describe("Themes", { tag: "@themes" }, () => {
  test("@themes the Appearance chosen in the account menu is kept after a reload", async ({ people }) => {
    const { admin } = people;
    await admin.goto("/dashboards");
    await admin.waitForLoadState("networkidle");
    await admin.locator('[data-slot="sidebar-footer"]').getByRole("button").last().click();
    await admin.getByRole("menuitemradio", { name: "Dark" }).click();
    await expect(admin.locator("html")).toHaveAttribute("data-appearance", "dark");
    await people.shot("dark");
    await admin.reload();
    await expect(admin.locator("html")).toHaveAttribute("data-appearance", "dark");
  });

  test("@themes each look is listed once, with one's own pick beside it, and a loaded one is kept", async ({ people }) => {
    const { admin } = people;
    await admin.goto("/settings/appearance?tab=user");
    await admin.waitForLoadState("networkidle");
    await expect(admin.getByRole("tab", { name: "App", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(admin.getByRole("button", { name: "Duplicate to edit" })).toBeVisible();
    const looks = admin.getByRole("dialog", { name: /^App Looks/ });
    await admin.getByRole("button", { name: "All looks" }).click();
    await expect(looks.getByRole("radio", { name: "Use Ziffr's look for me" })).toBeChecked();
    await looks.getByRole("button", { name: "Load a look file" }).click();
    await admin.getByRole("textbox", { name: "The look file" }).fill(JSON.stringify({ light: { "--color-primary": "#8A1538", "--color-primary-foreground": "#FFFFFF" } }));
    await admin.getByRole("button", { name: "Add to the Workspace" }).click();
    const mine = looks.getByRole("radio", { name: "Use Loaded look for me" });
    await mine.check();
    await expect(mine).toBeEnabled();
    await looks.getByRole("button", { name: "Close" }).click();
    await expect(admin.getByRole("textbox", { name: "Name" })).toHaveValue("Loaded look");
    await admin.reload();
    await admin.waitForLoadState("networkidle");
    await admin.getByRole("button", { name: "All looks" }).click();
    await expect(mine).toBeChecked();
  });

  test("@themes the two tabs move with the arrow keys and a Guest has none", async ({ people }) => {
    const { admin, guest } = people;
    await admin.goto("/settings/appearance");
    // The keys work once the page has come alive in the browser.
    await admin.waitForLoadState("networkidle");
    await admin.getByRole("tab", { name: "App", exact: true }).click();
    await admin.keyboard.press("ArrowRight");
    await admin.keyboard.press("Enter");
    await expect(admin.getByRole("tab", { name: "Content" })).toHaveAttribute("aria-selected", "true");
    await expect(admin).toHaveURL(/[?&]tab=content/);
    await guest.goto("/settings/appearance?tab=content");
    await expect(guest.getByRole("radiogroup", { name: "Look" })).toBeVisible();
    await expect(guest.getByRole("tab")).toHaveCount(0);
  });

  test("@themes App Content is edited in the page, saved and kept", async ({ people }) => {
    const { admin } = people;
    await admin.goto("/settings/appearance?standard=oslo");
    await admin.waitForLoadState("networkidle");
    await admin.getByRole("button", { name: "Add to this Workspace" }).click();
    await admin.waitForURL(/[?&]id=/);
    const save = admin.getByRole("button", { name: "Save", exact: true });
    await expect(save).toBeDisabled();
    await admin.getByRole("textbox", { name: "Name" }).fill("Oslo of our own");
    await expect(admin.getByRole("group", { name: "Preview", exact: true })).toBeVisible();
    await save.click();
    await expect(save).toBeDisabled();
    await admin.getByRole("button", { name: "All looks" }).click();
    const looks = admin.getByRole("dialog", { name: /^App Content/ });
    await expect(looks.getByRole("button", { name: "Oslo of our own", exact: true })).toHaveAttribute("aria-current", "true");
    // Choosing another look shows it in the editor and leaves the panel open.
    await looks.getByRole("button", { name: "Oslo", exact: true }).click();
    await expect(admin).toHaveURL(/[?&]standard=oslo/);
    await expect(looks.getByRole("button", { name: "Oslo", exact: true })).toHaveAttribute("aria-current", "true");
    // The editor takes up whichever look is chosen.
    await looks.getByRole("button", { name: "Oslo of our own", exact: true }).click();
    await expect(admin).toHaveURL(/[?&]id=/);
    await looks.getByRole("button", { name: "Close" }).click();
    await expect(admin.getByRole("textbox", { name: "Name" })).toHaveValue("Oslo of our own");
    await admin.reload();
    await expect(admin.getByRole("textbox", { name: "Name" })).toHaveValue("Oslo of our own");
  });
});
