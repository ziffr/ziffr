// Widgets in a Pack against the real database (spec 0073, #1427): a Widget Template of a ziffr.pack/4 Pack installs with
// its view and size, is offered under the Pack's name, is added to a dashboard, and updates and uninstalls like the
// other templates.
import { afterEach, describe, expect, it } from "vitest";
import { getCanvasData } from "./access";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { createMetric } from "./metrics";
import type { Pack } from "./pack";
import { PACK } from "./pack.test";
import { readPackUpdate, takeNewVersion, uninstallPack, updatePackFile } from "./pack-updates";
import { installPackFile, readPackFile } from "./packs";
import { renameTemplate } from "./templates";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const TREND = { format: "ziffr.widget-template/1" as const, name: "Revenue trend", slots: [{ label: "Revenue", suggests: "mrr" }], widget: { view: "line" as const, slots: [0], w: 6, h: 4 } };
const WIDGETS: Pack = {
  ...PACK,
  format: "ziffr.pack/4",
  ziffr: ">=0.22",
  contents: { metrics: PACK.contents.metrics, widgets: [{ key: "trend", template: TREND }] },
};
/** The next version, with the widget drawn another way and at another size. */
const NEXT: Pack = { ...WIDGETS, version: "9.0.0", contents: { ...WIDGETS.contents, widgets: [{ key: "trend", template: { ...TREND, widget: { ...TREND.widget, view: "bars", w: 12, h: 6 } } }] } };
const yes = { unsigned: true, assistantTexts: true };
const file = (p: Pack) => JSON.stringify(p);

async function setUp() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const ann = await w.person("owner");
  const actor = w.actor(ann);
  const id = await installPackFile(actor, file(WIDGETS), yes);
  const template = async () => (await db().from("team_templates").select("*").eq("workspace_id", w.id).eq("pack_key", "trend").maybeSingle()).data;
  return { w, ann, actor, id, template };
}

describe("a widget from a Pack", () => {
  it("is shown before installing, installs, is offered under the Pack's name and is added to a dashboard", async () => {
    const { w, ann, actor, id, template } = await setUp();
    const other = await workspace();
    cleanups.push(other.cleanup);
    const read = await readPackFile(other.actor(await other.person("owner")), file(WIDGETS));
    expect(read.ok && read.preview.items.find((i) => i.kind === "widget")).toMatchObject({ name: "Revenue trend", view: "line", w: 6, h: 4 });

    const row = (await template())!;
    expect(row).toMatchObject({ kind: "widget", view: "line", w: 6, h: 4, pack_install_id: id });
    const offered = (await getCanvasData(w.id, ann)).templates.find((t) => t.id === row.id)!;
    expect(offered).toMatchObject({ name: "Revenue trend", pack: PACK.name });
    expect(offered).not.toHaveProperty("pack_install_id");

    const metric = await createMetric(actor, { name: "Revenue" });
    const dashboard = await createDashboard(actor, "Board");
    const placed = await placeWidget(actor, dashboard, { type: "template", id: row.id, fills: [[metric.id]] });
    const widget = (await db().from("widgets").select("template, metric_ids, w, h").eq("id", placed).single()).data;
    expect(widget).toEqual({ template: "line", metric_ids: [metric.id], w: 6, h: 4 });
  });

  it("updates an unchanged widget, offers the new version beside a changed one, and uninstalls", async () => {
    const { actor, id, template } = await setUp();
    const same = await readPackUpdate(actor, id, file({ ...WIDGETS, version: "8.0.0" }));
    expect(same.ok && same.plan.items.find((i) => i.key === "trend")).toMatchObject({ change: "same", changedHere: false });

    await updatePackFile(actor, id, file(NEXT), yes);
    expect(await template()).toMatchObject({ view: "bars", w: 12, h: 6, pack_offer: null });

    const row = (await template())!;
    await renameTemplate(actor, row.id, "Ours", "");
    await updatePackFile(actor, id, file({ ...WIDGETS, version: "10.0.0" }), yes);
    expect(await template()).toMatchObject({ name: "Ours", view: "bars", w: 12, h: 6 });
    await takeNewVersion(actor, "templates", row.id);
    expect(await template()).toMatchObject({ name: "Revenue trend", view: "line", w: 6, h: 4, pack_offer: null });

    await uninstallPack(actor, id);
    expect(await template()).toBeNull();
  });
});
