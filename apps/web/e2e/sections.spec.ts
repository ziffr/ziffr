// Sections on a dashboard (GLOSSARY: Section): the admin adds one, says what stands beside its heading, moves it with its cards and folds it; the member it is shared with folds it for
// themselves only, and reads a line that counts only the Metrics they may see.
import { test, expect, type People } from "./fixtures";
import { adminClient, type MetricRef } from "./support/world";
import { stack } from "./support/stack";

const db = () => adminClient(stack());
const ok = <T,>({ data, error }: { data: T; error: { message: string } | null }) => { if (error) throw new Error(error.message); return data; };

/** The admin's dashboard with a card per Metric, two in a row, shared with the member. */
async function dashboardOf(people: People, metrics: MetricRef[]) {
  const owner = people.world.people.admin.id, workspace_id = people.world.workspaceId;
  const dash = ok(await db().from("dashboards").insert({ workspace_id, owner_id: owner, name: `Month ${people.world.run}` }).select("id").single()) as { id: number };
  ok(await db().from("widgets").insert(metrics.map((m, i) => ({ workspace_id, owner_id: owner, dashboard_id: dash.id, template: "number", metric_ids: [m.id], x: (i % 2) * 6, y: Math.floor(i / 2) * 4, w: 6, h: 4 }))));
  ok(await db().from("shares").insert({ workspace_id, object_type: "dashboard", object_id: dash.id, user_id: people.world.people.member.id, role: "viewer" }));
  return dash.id;
}
const target = async (m: MetricRef, target_min: number) => ok(await db().from("metrics").update({ target_min }).eq("id", m.id));
const top = async (people: People, dash: number) =>
  ok(await db().from("widgets").select("template, title, y").eq("dashboard_id", dash).order("y")) as { template: string; title: string | null; y: number }[];

test.describe("Sections", { tag: "@dashboards" }, () => {
  test("@dashboards add a Section, choose its line, move and fold it", async ({ people }) => {
    const { admin, member } = people;
    const revenue = await people.metric(`Revenue ${people.world.run}`, { values: [100, 120, 90] });
    const costs = await people.metric(`Costs ${people.world.run}`, { values: [40, 50, 60] });
    await target(revenue, 150);
    await target(costs, 10);
    const id = await dashboardOf(people, [revenue, costs]);
    await admin.goto(`/dashboards/${id}`);
    await admin.getByRole("button", { name: "Edit", exact: true }).click();
    await admin.getByRole("button", { name: /Add widget/ }).first().click();
    await admin.getByRole("searchbox").or(admin.getByRole("textbox", { name: /search/i })).first().fill("section");
    await people.shot("panel");
    await admin.getByRole("button", { name: /Add section/i }).first().click();
    await admin.getByRole("button", { name: "Close Add widget" }).click();
    await admin.getByRole("button", { name: "Options for Section without a heading" }).click();
    await people.shot("menu");
    await admin.getByRole("menuitem", { name: "Edit section…" }).click();
    await admin.getByRole("textbox", { name: "Heading" }).fill("Sales");
    await people.shot("form");
    await admin.getByRole("button", { name: "Save", exact: true }).click();
    await expect(admin.getByRole("heading", { name: "Sales" })).toBeVisible();
    // Added at the end; moved up it stands above the cards, which then belong to it.
    await admin.getByRole("button", { name: "Options for Sales" }).click();
    await admin.getByRole("menuitem", { name: "Move up" }).click();
    await expect(admin.getByText("1 of 2 below target")).toBeVisible();
    await expect.poll(async () => (await top(people, id))[0]).toMatchObject({ template: "section", y: 0 });
    await people.shot("below-target");
    await admin.getByRole("button", { name: "Hide the cards of Sales" }).click();
    await expect(admin.getByRole("button", { name: "Show the cards of Sales" })).toHaveAttribute("aria-expanded", "false");
    await expect(admin.getByRole("button", { name: `Options for ${revenue.name}` })).toHaveCount(0);
    await people.shot("folded");
    // Folding changes nothing for anyone else.
    await member.goto(`/dashboards/${id}`);
    await expect(member.getByRole("button", { name: "Hide the cards of Sales" })).toBeVisible();
    await expect(member.getByRole("button", { name: "Options for Sales" })).toHaveCount(0);
  });
});
