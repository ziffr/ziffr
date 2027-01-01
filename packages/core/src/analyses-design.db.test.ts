// The Analysis questions a Widget or a View Design asks, against the real database (GLOSSARY: Analysis, Widget, View Design; spec 0116):
// refused on save without the plan, left out of a dashboard made from a template, and kept with a forecast widget that has it.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AnalysisNotIncluded } from "./analyses-gate";
import { createDashboardFromBody } from "./dashboard-templates";
import { createDashboard, placeWidget, updateWidget } from "./dashboards";
import { db } from "./db";
import { setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { openRows } from "./sealed-columns";
import { workspace } from "./test/db-fixtures";
import type { Widget } from "./types";

const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
beforeEach(() => { process.env.ZIFFR_CLOUD_KEY = "k".repeat(40); size = `plan ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});
async function setup() {
  const w = await workspace("Designs");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const actor = w.actor(owner);
  const metric = await w.metric(owner, { name: "Sales" });
  const onPlan = async (values: Record<string, boolean>) => {
    await setCloudFeatureSize(caller, { size, values });
    await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
  };
  const rows = async (board: number) => openRows("widgets", w.id, (await db().from("widgets").select("*").eq("dashboard_id", board).order("id")).data as (Widget & { workspace_id: string })[]);
  return { w, actor, metric, onPlan, rows };
}

describe("widgets that ask an Analysis question", () => {
  it("refuses them and \"Show forecast\" without the plan, and allows them with it", async () => {
    const { actor, metric, onPlan, rows } = await setup();
    const board = await createDashboard(actor, "B");
    const spec = (template: "forecast" | "line", settings = {}) => ({ type: "spec" as const, template, metricIds: [metric.id], settings });
    await expect(placeWidget(actor, board, spec("forecast"))).rejects.toBeInstanceOf(AnalysisNotIncluded);
    await expect(placeWidget(actor, board, spec("line", { showForecast: true }))).rejects.toBeInstanceOf(AnalysisNotIncluded);
    await placeWidget(actor, board, spec("line"));
    const [line] = await rows(board);
    await expect(updateWidget(actor, line!.id, { settings: { showForecast: true } })).rejects.toBeInstanceOf(AnalysisNotIncluded);
    await onPlan({ analyses_basic: true });
    await updateWidget(actor, line!.id, { settings: { showForecast: true } });
    await placeWidget(actor, board, spec("forecast"));
    expect((await rows(board)).at(-1)!.settings.analysis).toMatchObject({ entry: "forecast", kept: expect.anything() });
    // A downgrade keeps what is there editable; only a newly asked question is refused.
    await onPlan({ analyses_basic: false });
    await expect(updateWidget(actor, line!.id, { title: "Still mine" })).resolves.not.toThrow();
  });
  it("leaves them out of a dashboard made from a template, by name, and keeps the plain line", async () => {
    const { actor, metric, rows } = await setup();
    const leftOut: string[] = [];
    const body = { widgets: [
      { view: "forecast", title: "Ahead", metricSlots: [0], settings: {}, x: 0, y: 0, w: 6, h: 6 },
      { view: "line", title: "Plain", metricSlots: [0], settings: { showForecast: true }, x: 6, y: 0, w: 6, h: 6 },
    ] };
    const board = await createDashboardFromBody(actor, { name: "T", slots: [{ label: "The number", multiple: false }], body: body as never }, "B", [[metric.id]], "made", undefined, leftOut);
    expect(leftOut).toEqual(["Ahead"]);
    // A Version's message is stored in clear and titles are sealed, so it counts and never names.
    const { data: versions } = await db().from("versions").select("message").eq("object_type", "dashboard").eq("object_id", board);
    expect(versions!.map((v) => v.message)).toContain("made. 1 widget left out, not in your plan");
    const made = await rows(board);
    expect(made.map((x) => [x.template, !!x.settings.showForecast])).toEqual([["line", false]]);
  });
});
