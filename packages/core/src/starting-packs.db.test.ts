// The fourteen starting Packs installed (spec 0030, #279): all of them into one Workspace, by upload, as a self-hoster
// without the Marketplace would. They add catalog entries, templates, designs and a Theme, and make no Metric.
import { DECK_TEMPLATE_FORMAT_4 } from "@ziffr/pack/described-deck-template";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { MADE_DECKS_ON } from "./made-decks-on";
import { installPackFile, listInstalledPacks } from "./packs";
import { packSetupOptions, setUpFromPack } from "./pack-setup";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { metricCatalog } from "./page-data";
import { STARTING_PACKS, startingPack } from "./starting-packs.test";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("installing the starting Packs", () => {
  it("installs all fourteen into one Workspace, shared names and all, and makes no Metric", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const ann = await w.person("owner");
    for (const file of STARTING_PACKS) await installPackFile(w.actor(ann), startingPack(file), { unsigned: true, assistantTexts: true });
    const installed = await listInstalledPacks(w.actor(ann));
    expect(installed.map((p) => p.packId).sort()).toEqual(STARTING_PACKS.map((f) => `ziffr/${f.replace(".pack.json", "")}`).sort());
    // Several describe Revenue; the catalog has each, under its Pack.
    const parsed = STARTING_PACKS.map((f) => JSON.parse(startingPack(f)) as { contents: { metrics?: { metric: { name: string } }[]; dashboards?: unknown[]; decks?: { template: { format: string } }[]; workflows?: unknown[] } });
    const own = (await metricCatalog(w.actor(ann))).filter((c) => c.pack_install_id);
    expect(own.filter((c) => c.name === "Revenue")).toHaveLength(parsed.filter((p) => p.contents.metrics?.some((e) => e.metric.name === "Revenue")).length);
    for (const t of ["metrics", "dashboards", "decks", "workflows"]) expect((await db().from(t).select("id", { count: "exact", head: true }).eq("workspace_id", w.id)).count, t).toBe(0);
    expect((await db().from("team_templates").select("kind").eq("workspace_id", w.id)).data!.map((r) => r.kind).sort()).toEqual([
      ...parsed.flatMap((p) => (p.contents.dashboards ?? []).map(() => "dashboard")), ...parsed.flatMap((p) => (p.contents.decks ?? []).filter((d) => MADE_DECKS_ON || d.template.format !== DECK_TEMPLATE_FORMAT_4).map(() => "deck")), ...parsed.flatMap((p) => (p.contents.workflows ?? []).map(() => "workflow")),
    ].sort());
  });

  it("sets up SaaS metrics 2.0 whole: its Metrics, the monthly dashboard and the quarter's Workflow", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const ann = await w.person("owner");
    const install = await installPackFile(w.actor(ann), startingPack("saas-metrics.pack.json"), { unsigned: true, assistantTexts: true });
    const keys = ["mrr", "arr", "new-mrr", "expansion-mrr", "churned-mrr", "customers", "logo-churn", "nrr", "cac", "cac-payback", "arpa", "cash", "runway", "happy-customers"];
    const made = await setUpFromPack(w.actor(ann), install, { metrics: keys, dashboard: { key: "saas-monthly" }, workflow: { key: "quarter-close", approvers: [ann] } });
    expect(made.metrics).toHaveLength(keys.length);
    expect(made.tagsLeftOut).toEqual([]);
    const { data: widgets } = await db().from("widgets").select("id").eq("dashboard_id", made.dashboardId!);
    expect(widgets!.length).toBe(22);
    expect(made.workflowId).not.toBeNull();
  });

  // Sales forecast asks who does what, so it is set up in forecast-pack.db.test.ts.
  it.each(["sales", "finance", "people", "customer-support", "fulfilment"])("sets up the %s Pack whole: every Metric, its dashboard with all its widgets and its Workflow", async (id) => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const ann = await w.person("owner");
    const file = `${id}.pack.json`;
    const pack = JSON.parse(startingPack(file)) as { contents: { metrics: { key: string }[]; dashboards: { key: string; template: { widgets: unknown[] } }[]; workflows: { key: string; template: { steps: { type: string }[] } }[] } };
    const install = await installPackFile(w.actor(ann), startingPack(file), { unsigned: true, assistantTexts: true });
    const made = await setUpFromPack(w.actor(ann), install, { metrics: pack.contents.metrics.map((m) => m.key), dashboard: { key: pack.contents.dashboards[0].key }, workflow: { key: pack.contents.workflows[0].key, approvers: pack.contents.workflows[0].template.steps.some((t) => t.type === "approve") ? [ann] : [] } });
    expect(made.metrics).toHaveLength(pack.contents.metrics.length);
    expect(made.tagsLeftOut).toEqual([]);
    const { data: widgets } = await db().from("widgets").select("id").eq("dashboard_id", made.dashboardId!);
    expect(widgets!.length).toBe(pack.contents.dashboards[0].template.widgets.length);
    expect(made.workflowId).not.toBeNull();
  });

  it("sets the sales Pack up without its Goal on a plan without Goals, and leaves no heading over nothing", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const actor = w.actor(await w.person("owner"));
    const pack = JSON.parse(startingPack("sales.pack.json")) as { contents: { metrics: { key: string }[]; dashboards: { key: string; template: { widgets: { view: string }[] } }[] } };
    const install = await installPackFile(actor, startingPack("sales.pack.json"), { unsigned: true, assistantTexts: true });
    const caller = { cloud: true } as const;
    const size = `no-goals-${w.id}`;
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    cleanups.push(async () => { delete process.env.ZIFFR_CLOUD_KEY; await db().from("feature_access_sizes").delete().eq("size", size); });
    await setCloudFeatureSize(caller, { size, values: { goals_ratings: false } });
    await setCloudFeatureAccount(caller, { account: actor.personId, size, overrides: [] });
    const options = await packSetupOptions(actor, install);
    expect(options.goalsLeftOut).toContain("“Enough in the pipeline for next quarter”");
    const keys = options.entries.map((e) => e.key);
    expect(keys).toEqual(pack.contents.metrics.map((m) => m.key).filter((k) => k !== "enough-pipeline"));
    const made = await setUpFromPack(actor, install, { metrics: keys, dashboard: { key: pack.contents.dashboards[0].key } });
    expect(made.metrics).toHaveLength(keys.length);
    const { data: widgets } = await db().from("widgets").select("id").eq("dashboard_id", made.dashboardId!);
    // The Goal tile and the heading over it are gone.
    expect(widgets!.length).toBe(pack.contents.dashboards[0].template.widgets.length - 2);
  });
});
