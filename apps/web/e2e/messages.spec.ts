// Area messages (GLOSSARY: Action, Question): the admin asks the member about a value through the point-click box on the Metric page;
// the member finds the question on their Schedule, and the admin sees what they asked.
import { test, expect } from "./fixtures";
import { askAbout } from "./support/ui";
import { recentMonths } from "./support/world";

/** A pattern that matches the text as written (a question mark in a question is not a regex). */
const exactly = (text: string) => new RegExp(text.replaceAll(/[.*+?^$|(){}[\]\\]/g, (c) => `\\${c}`));

test.describe("Messages", { tag: "@messages" }, () => {
  test("@messages a question to the member shows on their Schedule and on the admin's", async ({ people }) => {
    const { admin, member } = people;
    const question = `Why did visits dip? ${people.world.run}`;
    await askAbout(admin, people.world.visits, recentMonths(1)[0], people.world.people.member.id, question);
    await member.goto("/schedule");
    await expect(member.getByRole("button", { name: exactly(`Needs you: Question: ${question}`) })).toBeVisible();
    await people.shot("member schedule");
    await admin.goto("/schedule");
    await expect(admin.getByRole("button", { name: exactly(`${question} You asked Mia Member`) })).toBeVisible();
  });

  test("@messages two requests to the member are both waiting for them", async ({ people }) => {
    const { admin, member } = people;
    const months = recentMonths(2);
    const first = `Is this right? ${people.world.run}`;
    const second = `Please check this month ${people.world.run}`;
    await askAbout(admin, people.world.visits, months[1], people.world.people.member.id, first);
    await askAbout(admin, people.world.visits, months[0], people.world.people.member.id, second);
    await member.goto("/schedule");
    await expect(member.getByText(/2 things need you now/)).toBeVisible();
    await expect(member.getByRole("button", { name: exactly(first) })).toBeVisible();
    await expect(member.getByRole("button", { name: exactly(second) })).toBeVisible();
  });
});
