// Tests that a lineage id (GLOSSARY: Lineage id; spec 0136) stays inside the core and that a restored widget keeps it.
import { afterEach, describe, expect, it } from "vitest";
import { getCanvasData, visibleDashboards } from "./access";
import { db } from "./db";
import { createDashboard, placeWidget, removeWidget } from "./dashboards";
import { createDeck } from "./decks";
import { createMetric, metricEffects, type MetricEffects } from "./metrics";
import { dashboardWidgets, deckView, metricExtras, savedWidgets, workflowsView } from "./page-data";
import { insertRow, rowsOf, workspace } from "./test/db-fixtures";
import { listVersions, restoreVersion, saveNamedVersion } from "./version-history";
import { createViewLink, openViewLink } from "./view-links";

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});
const quiet: MetricEffects = { ...metricEffects, promptSubmitter: async () => false };
const expires = () => new Date(Date.now() + 86_400_000 * 5).toISOString().slice(0, 10);

/** A Workspace with two Metrics, each on its own widget of one dashboard. */
async function made() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const a = await createMetric(w.actor(sara), { name: "Orders" }, quiet);
  const b = await createMetric(w.actor(sara), { name: "Leads" }, quiet);
  const dash = await createDashboard(w.actor(sara), "Board");
  const first = await placeWidget(w.actor(sara), dash, { type: "metric", id: a.id });
  await placeWidget(w.actor(sara), dash, { type: "metric", id: b.id });
  return { w, sara, a, b, dash, first };
}

describe("a lineage id", () => {
  it("is in no row the core answers, nor in a View Link", async () => {
    const { w, sara, a, dash } = await made();
    const actor = w.actor(sara);
    await insertRow("workflows", { workspace_id: w.id, owner_id: sara, name: "Check", config: { steps: [] } });
    const deck = await createDeck(actor, "Monthly");
    await db().from("widgets").update({ saved: true }).eq("workspace_id", w.id);

    const answers: Record<string, unknown> = {
      canvas: await getCanvasData(w.id, sara),
      widgets: await dashboardWidgets(actor, dash),
      saved: await savedWidgets(actor),
      dashboards: await visibleDashboards(w.id, sara),
      deck: await deckView(actor, deck),
      workflows: await workflowsView(actor),
      metric: await metricExtras(actor, a.id, "month"),
    };
    for (const frozen of [false, true]) {
      answers[`link ${frozen}`] = await openViewLink(await createViewLink(actor, "dashboard", dash, { label: "", expires: expires(), frozen }));
      answers[`deck link ${frozen}`] = await openViewLink(await createViewLink(actor, "deck", deck, { label: "", expires: expires(), frozen }));
    }
    // The rows do carry one: it is taken off, not missing.
    const [stored] = await rowsOf("metrics", { id: a.id });
    expect(stored.lineage_id).toBeTruthy();
    for (const [name, answer] of Object.entries(answers)) {
      expect(answer, name).toBeTruthy();
      expect(JSON.stringify(answer), name).not.toContain("lineage_id");
    }
  });

  it("stays with a widget that a Version brings back", async () => {
    const { w, sara, dash, first } = await made();
    const actor = w.actor(sara);
    const pairs = async () => (await rowsOf("widgets", { dashboard_id: dash })).map((r) => `${JSON.stringify(r.metric_ids)} ${r.lineage_id}`).sort();
    const before = await pairs();
    await saveNamedVersion(actor, "dashboard", dash, "both");
    const named = (await listVersions(actor, "dashboard", dash)).versions.find((v) => v.name === "both")!;

    await removeWidget(actor, first);
    await restoreVersion(actor, named.id);
    expect(await pairs()).toEqual(before);

    // And again, while the widgets it replaces still hold the same ids.
    await restoreVersion(actor, named.id);
    expect(await pairs()).toEqual(before);
  });
});
