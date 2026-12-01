// A Font Set pick going along (GLOSSARY: Font Set; spec 0078), against the real database: a saved Dashboard Template
// and Deck Template keep it, what is made from them takes it, and a Pack leaves it out and says so.
import { afterEach, describe, expect, it } from "vitest";
import type { Actor } from "./actor";
import { createDashboardFromTemplate, listDashboardTemplates } from "./dashboard-templates";
import { createDashboard, placeWidget, setDashboardFontSet } from "./dashboards";
import { db } from "./db";
import { createDeckFromTemplate } from "./deck-templates";
import { createDeck, setDeckFontSet } from "./decks";
import { exportPack, type ExportManifest } from "./pack-export";
import { saveDashboardTemplate, saveDeckTemplate } from "./templates";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const MANIFEST: ExportManifest = { id: "northwind/board", name: "Board pack", version: "1.0.0", summary: "What our board sees each quarter.", author: "Northwind", license: "CC-BY-4.0" };
const stored = async (table: "dashboards" | "decks", id: number) => (await db().from(table).select("font_set").eq("id", id).single()).data!.font_set as string | null;
const bodyOf = async (id: number) => (await db().from("team_templates").select("body").eq("id", id).single()).data!.body as { fontSet?: string };

/** A dashboard and a deck showing one Metric, each saved as a template after `pick` set their Font Sets. */
async function saved(pick: (ids: { actor: Actor; dashboard: number; deck: number }) => Promise<void>) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const actor = w.actor(sara);
  const m = await w.metric(sara, { name: "Revenue" });
  const dashboard = await createDashboard(actor, "Monthly");
  await placeWidget(actor, dashboard, { type: "metric", id: m.id });
  const deck = await createDeck(actor, "Board");
  const store = {
    "shape:f0": { id: "shape:f0", typeName: "shape", type: "frame", parentId: "page:page", index: "a1", x: 0, y: 0, rotation: 0, opacity: 1, props: { w: 1280, h: 720 } },
    "shape:w": { id: "shape:w", typeName: "shape", type: "ziffr-widget", parentId: "shape:f0", index: "a1", x: 64, y: 150, rotation: 0, opacity: 1, props: { template: "line", metricIds: [m.id], settings: "{}", title: "", w: 600, h: 400 } },
  };
  await db().from("decks").update({ document: { store, schema: {} } }).eq("id", deck);
  await pick({ actor, dashboard, deck });
  const dashboardTemplate = await saveDashboardTemplate(actor, { dashboardId: dashboard, name: "Monthly", description: "", labels: ["Revenue"] });
  const deckTemplate = await saveDeckTemplate(actor, { deckId: deck, name: "Board meeting", description: "", labels: ["Revenue"], choices: {} });
  return { w, actor, m, dashboard, deck, dashboardTemplate, deckTemplate };
}

describe("a saved template and its Font Set", () => {
  it("keeps the pick, and a dashboard or deck made from it takes it", async () => {
    const s = await saved(async ({ actor, dashboard, deck }) => {
      await setDashboardFontSet(actor, dashboard, "editorial");
      await setDeckFontSet(actor, deck, "classic");
    });
    expect((await bodyOf(s.dashboardTemplate)).fontSet).toBe("editorial");
    expect((await bodyOf(s.deckTemplate)).fontSet).toBe("classic");
    // The picker gets the widgets to draw and nothing else of the body.
    const listed = (await listDashboardTemplates(s.actor)).find((t) => t.id === s.dashboardTemplate)!;
    expect(Object.keys(listed.body)).toEqual(["widgets"]);
    const dashboard = await createDashboardFromTemplate(s.actor, { template: s.dashboardTemplate, name: "Copy", fills: [[s.m.id]] });
    expect(await stored("dashboards", dashboard)).toBe("editorial");
    const deck = await createDeckFromTemplate(s.actor, { template: s.deckTemplate, name: "Copy", fills: [[s.m.id]] });
    expect(await stored("decks", deck)).toBe("classic");
  });

  it("keeps and gives none where nothing was picked, or the key is no longer listed", async () => {
    const s = await saved(async ({ dashboard }) => { await db().from("dashboards").update({ font_set: "surveys" }).eq("id", dashboard); });
    expect(await bodyOf(s.dashboardTemplate)).not.toHaveProperty("fontSet");
    expect(await bodyOf(s.deckTemplate)).not.toHaveProperty("fontSet");
    // A template stored with a key this Ziffr does not list makes a dashboard and a deck with no pick.
    for (const id of [s.dashboardTemplate, s.deckTemplate]) await db().from("team_templates").update({ body: { ...(await bodyOf(id)), fontSet: "surveys" } }).eq("id", id);
    expect(await stored("dashboards", await createDashboardFromTemplate(s.actor, { template: s.dashboardTemplate, name: "Copy", fills: [[s.m.id]] }))).toBeNull();
    expect(await stored("decks", await createDeckFromTemplate(s.actor, { template: s.deckTemplate, name: "Copy", fills: [[s.m.id]] }))).toBeNull();
  });
});

describe("Export as Pack and a Font Set", () => {
  it("leaves it out of the file and says so, once for each template that has one", async () => {
    const s = await saved(async ({ dashboard, deck }) => {
      await db().from("dashboards").update({ font_set: "editorial" }).eq("id", dashboard);
      await db().from("decks").update({ font_set: "classic" }).eq("id", deck);
    });
    const { text, leftOut } = await exportPack(s.actor, MANIFEST, { metrics: [s.m.id], dashboards: [s.dashboardTemplate], decks: [s.deckTemplate] });
    expect(text).not.toContain("fontSet");
    expect(text).not.toContain("editorial");
    expect(leftOut.filter((l) => l.why.includes("Fonts")).map((l) => l.name)).toEqual(["Monthly", "Board meeting"]);
  });

  it("says nothing of fonts where nothing was picked", async () => {
    const s = await saved(async () => {});
    const { leftOut } = await exportPack(s.actor, MANIFEST, { metrics: [s.m.id], dashboards: [s.dashboardTemplate], decks: [s.deckTemplate] });
    expect(leftOut.filter((l) => l.why.includes("Fonts"))).toEqual([]);
  });
});
