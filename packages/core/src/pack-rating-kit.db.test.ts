// A Starter Kit that carries a Goal, against the database (GLOSSARY: Goals, Rating, Starter Kit): set-up makes a Rating
// with its Scale and never a Number, and a plan without Ratings sets everything else up and says what it left out.
import { afterEach, describe, expect, it } from "vitest";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { gatherPack } from "./pack-export";
import { packSetupOptions, setUpFromPack } from "./pack-setup";
import { installPackFile } from "./packs";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const size = `kit goals ${crypto.randomUUID().slice(0, 8)}`;
const caller = { cloud: true } as const;
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});

const metric = (name: string, more: object = {}) => ({ format: "ziffr.metric/4", name, period: "week", aggregation: "last", polarity: "higher", submissionRule: "overwrite", ...more });
const scale = [{ label: "Low", value: 1 }, { label: "High", value: 2 }];
const file = JSON.stringify({
  format: "ziffr.pack/10", id: "test/goals", name: "Goals", version: "1.0.0", summary: "S", author: { name: "A" }, license: "MIT", ziffr: ">=0.61",
  contents: {
    metrics: [{ key: "sales", metric: metric("Sales") }, { key: "ship", metric: metric("Ship it", { kind: "rating", scale }) }],
    dashboards: [{ key: "board", template: { format: "ziffr.dashboard-template/1", name: "Board", slots: [{ label: "Goal", suggests: "ship" }, { label: "Sales", suggests: "sales" }], widgets: [{ view: "goal", slots: [0], x: 0, y: 0, w: 4, h: 3 }, { view: "number", slots: [1], x: 4, y: 0, w: 4, h: 3 }] } }],
  },
});

async function installed() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const actor = w.actor(sara);
  const install = await installPackFile(actor, file, { unsigned: true, assistantTexts: true });
  const made = async () => (await db().from("metrics").select("kind, scale").eq("workspace_id", w.id).order("id")).data ?? [];
  return { w, actor, install, made };
}

describe("a Starter Kit with a Goal", () => {
  it("is set up as a Rating with its Scale and its Goal tile, and taken into a file again", async () => {
    const { w, actor, install, made } = await installed();
    const options = await packSetupOptions(actor, install);
    expect(options.goalsLeftOut).toBeNull();
    const done = await setUpFromPack(actor, install, { metrics: ["sales", "ship"], dashboard: { key: "board" } });
    expect(await made()).toMatchObject([{ kind: "number", scale: null }, { kind: "rating", scale }]);
    const widgets = (await db().from("widgets").select("template").eq("workspace_id", w.id)).data ?? [];
    expect(widgets.map((x) => x.template).sort()).toEqual(["goal", "number"]);
    const dash = await createDashboard(actor, "Mine");
    await placeWidget(actor, dash, { type: "spec", template: "goals-overview" as never, metricIds: [done.metrics[1].id] });
    const out = await gatherPack(actor, { id: "test/again", name: "Again", version: "1.0.0", summary: "S", author: "A" } as never, { metrics: done.metrics.map((m) => m.id), liveDashboards: [dash] });
    expect(out.pack.format).toBe("ziffr.pack/10");
    expect(out.pack.contents.metrics!.find((m) => m.metric.name === "Ship it")!.metric).toMatchObject({ kind: "rating", scale });
    expect(out.pack.contents.dashboards![0].template.widgets.map((x) => x.view)).toEqual(["goals-overview"]);
  });

  it("keeps the Goal widgets of a Goal the Pack Draft holds already", async () => {
    const { actor, install } = await installed();
    const done = await setUpFromPack(actor, install, { metrics: ["sales", "ship"], dashboard: { key: "board" } });
    const ship = done.metrics[1].id;
    const dash = await createDashboard(actor, "Mine");
    await placeWidget(actor, dash, { type: "spec", template: "goals-overview" as never, metricIds: [ship] });
    const out = await gatherPack(actor, { id: "test/more", name: "More", version: "1.0.0", summary: "S", author: "A" } as never, { liveDashboards: [dash] }, {}, { held: new Map([[`metric:${ship}`, "ship"]]) });
    expect(out.pack.contents.dashboards![0].template.widgets.map((x) => x.view)).toEqual(["goals-overview"]);
  });

  it("sets up everything else on a plan without Ratings, and says which Goals it left out", async () => {
    const { actor, install, made } = await installed();
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    await setCloudFeatureSize(caller, { size, values: { goals_ratings: false } });
    await setCloudFeatureAccount(caller, { account: actor.personId, size, overrides: [] });
    const options = await packSetupOptions(actor, install);
    expect(options.goalsLeftOut).toContain("“Ship it”");
    expect(options.entries.map((e) => e.key)).toEqual(["sales"]);
    const done = await setUpFromPack(actor, install, { metrics: ["sales"], dashboard: { key: "board" } });
    expect(done.byHand[0]).toContain("“Ship it”");
    expect((await made()).map((m) => m.kind)).toEqual(["number"]);
  });
});
