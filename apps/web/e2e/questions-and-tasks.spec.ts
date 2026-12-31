// Area questions-and-tasks (GLOSSARY: Action, Question): the admin asks the member about a value, the member sees and
// answers it, the admin sees the answer and the new status. Two people, two contexts, one Workspace made for this test.
import { test, expect } from "./fixtures";
import { askAbout, eventually, openMetric } from "./support/ui";
import { recentMonths } from "./support/world";

test.describe("Questions and tasks", { tag: "@questions-and-tasks" }, () => {
  test("a question to the member arrives, is answered, and the admin sees the answer", async ({ people }) => {
    const { admin, member } = people;
    const visits = people.world.visits;
    const november = recentMonths(1)[0];
    const question = `Why did visits move? ${people.world.run}`;
    const answer = `A campaign ran. ${people.world.run}`;

    const actionPath = await askAbout(admin, visits, november, people.world.people.member.id, question);

    // The member never had this page open before: it must be there when they look.
    await openMetric(member, visits, "history");
    const row = member.getByRole("region", { name: "Questions and tasks" }).getByRole("button", { name: question });
    await expect(row).toBeVisible();
    await expect(row).toHaveAccessibleName(/Open/);
    await row.click();
    await member.getByRole("link", { name: "Open the question page" }).click();
    await member.waitForURL(`**${actionPath}`);

    await member.getByRole("textbox", { name: "Explain what happened…" }).fill(answer);
    await member.getByRole("button", { name: "Reply" }).click();
    await expect(member.getByText(answer)).toBeVisible();

    // The admin's page was open on the question: after a reload it shows the answer and the question is no longer open.
    await eventually(admin, async () => { await expect(admin.getByText(answer)).toBeVisible({ timeout: 2000 }); });
    await expect(admin.getByText("Answered", { exact: true })).toBeVisible();
    await expect(admin.getByText("Open question")).toHaveCount(0);
  });
});
