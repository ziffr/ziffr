// The Sections of the demo's dashboards (GLOSSARY: Section, Demo Mode): after a reset and its later seeds, each dashboard that should have them does,
// every card stands under one, no two overlap, and seeding them again changes nothing.
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { seedDemoRolePacks } from "./demo-role-packs";
import { sectionGroups } from "./section-rules";
import { DEMO_WORKSPACE_ID as demo } from "./team";

const SECTIONS: Record<string, string[]> = {
  "Goals": ["Where we stand", "Needs attention", "Over time", "Each Goal"],
  "Monthly overview": ["This month", "Detail"],
  "Finance monthly": ["This month", "Over the months", "Against target", "Goal"],
  "Sales monthly": ["This month", "Over the months", "Goal"],
  "Weekly forecast meeting": ["This quarter", "Week by week", "Coverage and commit", "Goal"],
  "Operations weekly": ["This week", "Shipping", "Production", "Goal"],
  "Support weekly": ["Right now", "Over the weeks", "Tickets in and out", "Goal"],
  "People monthly": ["This month", "Team over time", "Goal"],
};

type Row = { id: number; dashboard_id: number; template: string; title: string | null; settings: { sectionFolded?: boolean }; x: number; y: number; w: number; h: number };
const read = async () => ({
  dashboards: ((await db().from("dashboards").select("id, name").eq("workspace_id", demo).throwOnError()).data ?? []) as { id: number; name: string }[],
  widgets: ((await db().from("widgets").select("id, dashboard_id, template, title, settings, x, y, w, h").eq("workspace_id", demo).throwOnError()).data ?? []) as Row[],
});

beforeAll(async () => {
  await db().rpc("demo_reset", { min_gap: "0 seconds" }).throwOnError();
  await db().rpc("prototype_seed_history").throwOnError();
  await seedDemoRolePacks();
  await db().rpc("prototype_seed_goals").throwOnError();
  await db().rpc("prototype_seed_sections").throwOnError();
  await db().rpc("prototype_seed_calm_cards").throwOnError();
}, 600_000);

describe("the demo's Sections", () => {
  it("group every card of each dashboard under its headings, without overlap", async () => {
    const { dashboards, widgets } = await read();
    for (const [name, titles] of Object.entries(SECTIONS)) {
      const own = widgets.filter((w) => w.dashboard_id === dashboards.find((d) => d.name === name)?.id);
      const groups = sectionGroups(own);
      expect(groups.map((g) => g.bar?.title), name).toEqual(titles);
      for (const g of groups) expect(g.cards.length, `${name}: ${g.bar?.title}`).toBeGreaterThan(0);
      for (const a of own) for (const b of own) if (a.id < b.id) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${name} ${a.id} ${b.id}`).toBe(false);
      expect(groups.filter((g) => g.bar?.settings.sectionFolded).map((g) => g.bar!.title)).toEqual(name === "Goals" ? ["Each Goal"] : []);
    }
  });

  it("leaves the other dashboards without, and a second call changes nothing", async () => {
    const before = await read();
    for (const name of ["Operations", "October in short", "Weekly numbers"]) {
      const id = before.dashboards.find((d) => d.name === name)?.id;
      expect(before.widgets.filter((w) => w.dashboard_id === id && w.template === "section"), name).toEqual([]);
    }
    await db().rpc("prototype_seed_sections").throwOnError();
    expect((await read()).widgets).toHaveLength(before.widgets.length);
  });

  it("keeps the Calm look on the top row of number cards, which stands below the first heading", async () => {
    const { dashboards, widgets } = await read();
    const id = dashboards.find((d) => d.name === "Monthly overview")?.id;
    const top = widgets.filter((w) => w.dashboard_id === id && w.template === "number" && w.y === 1);
    expect(top.length).toBeGreaterThan(0);
    for (const w of top) expect((w.settings as { numberLook?: string }).numberLook).toBe("calm");
  });
});
