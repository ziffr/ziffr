// The Sections of a Practice Workspace (GLOSSARY: Practice Workspace, Section), against the database: a new and a started-over copy
// have the demo's, an older untouched copy gets them once, and a changed dashboard is left alone.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { seedDemoRolePacks } from "./demo-role-packs";
import { makePracticeWorkspace, startOverPracticeWorkspace } from "./practice-workspace";
import { PRACTICE_EARLIER_PLACES, PRACTICE_SECTION_PLACES } from "./practice-section-places";
import { placePracticeSections } from "./practice-sections";
import { sectionGroups } from "./section-rules";
import { openRows } from "./sealed-columns";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<unknown>)[] = [];
let person = "";

beforeAll(async () => {
  process.env.ZIFFR_SECRETS_KEY ??= randomBytes(32).toString("base64");
  await db().rpc("demo_reset", { min_gap: "0 seconds" }).throwOnError();
  await db().rpc("prototype_seed_history").throwOnError();
  await seedDemoRolePacks();
  await db().rpc("prototype_seed_goals").throwOnError();
  await db().rpc("prototype_seed_sections").throwOnError();
  // Lists what the seed made, as the end of a reset does.
  await db().rpc("prototype_seed_showcase").throwOnError();
  const w = await workspace("Home");
  cleanups.push(w.cleanup);
  person = await w.person("owner", { email: `sections-${randomUUID().slice(0, 8)}@example.test`, signIn: true });
  cleanups.unshift(async () => {
    const { data } = await db().from("workspaces").select("id").eq("practice_for", person).maybeSingle();
    if (data) await db().rpc("delete_practice_workspace", { p_workspace: data.id, p_person: person });
  });
});
afterAll(async () => {
  for (const c of cleanups) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
});

/** A dashboard's cards as practice-section-places.ts writes them, headings apart. */
async function places(workspaceId: string) {
  const dashboards = (await db().from("dashboards").select("id, name").eq("workspace_id", workspaceId).throwOnError()).data ?? [];
  const rows = (await db().from("widgets").select("id, dashboard_id, template, title, metric_ids, settings, x, y, w, h").eq("workspace_id", workspaceId).throwOnError()).data ?? [];
  const widgets = await openRows("widgets", workspaceId, rows);
  const metrics = await openRows("metrics", workspaceId, (await db().from("metrics").select("id, name").eq("workspace_id", workspaceId).throwOnError()).data ?? []);
  const name = new Map(metrics.map((m) => [Number(m.id), String(m.name)]));
  return Object.fromEntries(dashboards.filter((d) => Object.hasOwn(PRACTICE_SECTION_PLACES, d.name as string)).map((d) => {
    const own = widgets.filter((w) => w.dashboard_id === d.id).sort((a, b) => Number(a.y) - Number(b.y) || Number(a.x) - Number(b.x));
    return [d.name as string, {
      sections: own.filter((w) => w.template === "section").map((w) => [w.title, w.y, ...((w.settings as { sectionFolded?: boolean }).sectionFolded ? [true] : [])]),
      cards: own.filter((w) => w.template !== "section").map((w) => [w.template, name.get(Number((w.metric_ids as number[] | null)?.[0])) ?? "", w.x, w.y, w.w, w.h]),
    }];
  }));
}

/** Each dashboard with Sections: its headings in order, and under each the number of cards. */
async function sections(workspaceId: string): Promise<Record<string, string[]>> {
  const dashboards = (await db().from("dashboards").select("id, name").eq("workspace_id", workspaceId).throwOnError()).data ?? [];
  const rows = (await db().from("widgets").select("id, dashboard_id, template, title, x, y, w, h").eq("workspace_id", workspaceId).throwOnError()).data ?? [];
  const widgets = await openRows("widgets", workspaceId, rows);
  return Object.fromEntries(dashboards.flatMap((d) => {
    const groups = sectionGroups(widgets.filter((w) => w.dashboard_id === d.id) as { id: number; template: string; title: string; x: number; y: number; w: number; h: number }[]);
    return groups.some((g) => g.bar) ? [[d.name as string, groups.map((g) => `${g.bar?.title}: ${g.cards.length}`)]] : [];
  }));
}

describe("a Practice Workspace's Sections", () => {
  it("are the demo's in a new and a started-over copy, and an older untouched copy gets them once", async () => {
    const want = await sections(DEMO_WORKSPACE_ID);
    expect(Object.keys(want).sort()).toEqual(Object.keys(PRACTICE_SECTION_PLACES).sort());
    // The fixed places are the demo's own.
    expect(await places(DEMO_WORKSPACE_ID)).toEqual(PRACTICE_SECTION_PLACES);
    const first = await makePracticeWorkspace({ personId: person });
    expect(await sections(first)).toEqual(want);
    const ws = await startOverPracticeWorkspace({ personId: person }, first);
    expect(await sections(ws)).toEqual(want);

    expect(await places(ws)).toEqual(PRACTICE_SECTION_PLACES);

    // As a copy made before the Sections: none, made a day ago, with one dashboard its Owner changed since.
    await db().from("widgets").delete().eq("workspace_id", ws).eq("template", "section").throwOnError();
    const dashboards = (await db().from("dashboards").select("id, name").eq("workspace_id", ws).throwOnError()).data!;
    const idOf = (name: string) => dashboards.find((d) => d.name === name)!.id as number;
    await db().from("workspaces").update({ created_at: new Date(Date.now() - 86_400_000).toISOString() }).eq("id", ws).throwOnError();
    await db().from("versions").delete().eq("object_type", "dashboard").in("object_id", dashboards.map((d) => d.id as number)).throwOnError();
    await db().from("versions").insert({ object_type: "dashboard", object_id: idOf("Sales monthly"), version: 1, snapshot: {}, author_id: person }).throwOnError();
    // And one with a card of their own removed (not the Goal tile: without it the cards are an older copy's).
    const card = (await db().from("widgets").select("id").eq("dashboard_id", idOf("Support weekly")).neq("template", "goal").limit(1).single().throwOnError()).data!;
    await db().from("widgets").delete().eq("id", card.id).throwOnError();
    const cards = async () => (await db().from("widgets").select("id", { count: "exact", head: true }).eq("workspace_id", ws).neq("template", "section")).count;
    const before = await cards();

    await db().from("workspaces").update({ practice_sections_due: true }).eq("id", ws).throwOnError();
    expect((await placePracticeSections()).failed).toBe(0);
    const untouched = Object.fromEntries(Object.entries(want).filter(([name]) => name !== "Sales monthly" && name !== "Support weekly"));
    expect(await sections(ws)).toEqual(untouched);
    expect(await cards()).toBe(before);
    const placed = await places(ws);
    for (const name of Object.keys(untouched)) expect(placed[name]).toEqual(PRACTICE_SECTION_PLACES[name]);

    // The mark is off: a Section removed afterwards stays removed.
    await db().from("widgets").delete().eq("dashboard_id", idOf("Finance monthly")).eq("template", "section").throwOnError();
    await placePracticeSections();
    expect((await sections(ws))["Finance monthly"]).toBeUndefined();

    // A copy from before "Finance monthly" had its newest cards gets the places of the cards it holds.
    await db().from("widgets").delete().eq("dashboard_id", idOf("Finance monthly")).in("template", ["variance-table", "streak", "running-total", "goal"]).throwOnError();
    await db().from("workspaces").update({ practice_sections_due: true }).eq("id", ws).throwOnError();
    expect((await placePracticeSections()).failed).toBe(0);
    expect((await places(ws))["Finance monthly"]).toEqual(PRACTICE_EARLIER_PLACES[1]!["Finance monthly"]);
  });
});
