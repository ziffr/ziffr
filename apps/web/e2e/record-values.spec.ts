// Area record-values (GLOSSARY: Value, Submitter): the member records a value in the app's dialog and the admin sees it in the Metric's History.
import { test, expect } from "./fixtures";
import { openMetric } from "./support/ui";

test.describe("Record values", { tag: "@record-values" }, () => {
  test("a value the member records shows up for the admin in the History", async ({ people }) => {
    const { admin, member } = people;
    // A Metric with no values yet, so the number below can only come from this test.
    const m = await people.metric(`Signups ${people.world.run}`, { submitters: ["member"], values: [] });

    await openMetric(member, m);
    await member.getByRole("button", { name: "Record a value" }).first().click();
    const dialog = member.getByRole("dialog", { name: /Record a value for/ });
    await dialog.getByRole("textbox", { name: "Value" }).fill("1234");
    await dialog.getByRole("button", { name: "Record the value" }).click();
    // The dialog stays open and now says the period already has the value.
    await expect(dialog.getByRole("combobox", { name: /Period.*Already has 1,234/ })).toBeVisible();

    await openMetric(admin, m, "history");
    await expect(admin.getByText("1,234").or(admin.getByText("1234")).first()).toBeVisible();
  });
});
