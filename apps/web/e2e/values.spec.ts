// Area values (GLOSSARY: Observation, Submitter): the admin records values for a Metric by pasting cells and by uploading a sheet, and
// downloads the values as a file. Each test has a Workspace of its own, so it runs alone and beside the others.
import { test, expect } from "./fixtures";

const OCT = "October 2026";

/** After the paste or the file is read: checks the table, takes the screenshot and records the values. */
async function recordRead(people: Parameters<Parameters<typeof test>[2]>[0]["people"], month: string) {
  const { admin } = people;
  await expect(admin.getByRole("cell", { name: month })).toBeVisible();
  await people.shot("read");
  await admin.getByRole("button", { name: "Record 2 values" }).click();
  await expect(admin.getByRole("button", { name: /Paste more/ })).toBeVisible();
}

test.describe("Values", { tag: "@values" }, () => {
  test("@values paste cells from a spreadsheet and record them", async ({ people }) => {
    const { admin } = people;
    const m = await people.metric(`Revenue ${people.world.run}`, { submitters: ["admin"] });
    await admin.goto("/paste-values");
    await admin.getByRole("textbox", { name: "Cells from your spreadsheet" }).fill(`Metric\t2026-09\t2026-10\n${m.name}\t11\t12`);
    await admin.getByRole("button", { name: "Read the paste" }).click();
    await recordRead(people, OCT);
    // The Metrics list shows the newest value.
    await admin.goto(`/metrics?q=${encodeURIComponent(m.name)}`);
    await expect(admin.getByRole("row", { name: new RegExp(`${m.name}.*12 Oct 26`) })).toBeVisible();
  });

  test("@values upload a sheet and record its values", async ({ people }) => {
    const { admin } = people;
    const m = await people.metric(`Costs ${people.world.run}`, { submitters: ["admin"] });
    await admin.goto("/paste-values");
    await admin.locator('input[type="file"]').setInputFiles({ name: "values.csv", mimeType: "text/csv", buffer: Buffer.from(`Metric,2026-09,2026-10\n${m.name},21,22\n`) });
    await recordRead(people, OCT);
    await admin.goto(`/metrics?q=${encodeURIComponent(m.name)}`);
    await expect(admin.getByRole("row", { name: new RegExp(`${m.name}.*22 Oct 26`) })).toBeVisible();
  });

  test("@values download the values of a Metric as a sheet", async ({ people }) => {
    const { admin } = people;
    const m = await people.metric(`Orders ${people.world.run}`, { values: [31, 32, 33] });
    await admin.goto(`/metrics?q=${encodeURIComponent(m.name)}`);
    await admin.getByRole("checkbox", { name: `Select ${m.name}` }).check();
    const [download] = await Promise.all([admin.waitForEvent("download"), admin.getByRole("button", { name: "Download values" }).click()]);
    const file = await (await import("node:fs/promises")).readFile(await download.path(), "utf8");
    expect(download.suggestedFilename()).toMatch(/\.csv$/);
    expect(file).toContain(m.name);
    for (const v of ["31", "32", "33"]) expect(file).toContain(v);
  });
});
