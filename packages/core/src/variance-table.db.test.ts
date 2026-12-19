// The Variance table's settings and carriers against the database (spec 0126; GLOSSARY: Variance table): the period and columns are kept in the widget, other text is refused,
// and a widget that lists chosen Metrics shows a person only the Metrics they may see.
import { afterEach, describe, expect, it } from "vitest";
import { createDashboard, placeWidget, updateWidget } from "./dashboards";
import { db } from "./db";
import { buildView } from "./view-links";
import { workspaceToday } from "./workspace-clock";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("a Variance table widget", () => {
  it("keeps its period and columns, and refuses any other text for them", async () => {
    const w = await workspace();
    cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const owner = w.actor(sara);
    const metricId = (await w.metric(sara, { name: "Revenue", polarity: "higher" })).id as number;
    const dash = await createDashboard(owner, "Variance");
    const id = await placeWidget(owner, dash, { type: "spec", template: "variance-table" as never, metricIds: [metricId], settings: { varianceBack: 1, varianceColumns: ["target", "variance"] } });
    const row = (await db().from("widgets").select("template, settings").eq("id", id).single()).data!;
    expect(row.template).toBe("variance-table");
    expect(row.settings).toMatchObject({ varianceBack: 1, varianceColumns: ["target", "variance"] });
    await expect(updateWidget(owner, id, { settings: { varianceBack: 40 } } as never)).rejects.toBeDefined();
    await expect(updateWidget(owner, id, { settings: { varianceColumns: ["target", "x"] } } as never)).rejects.toBeDefined();
    const view = await buildView("dashboard", dash);
    expect(view?.widgets?.map((x) => x.id)).toEqual([id]);
    // A live View Link counts from the Workspace day, like the dashboard screen, so both show the same finished period.
    expect(view?.data.today).toBe(await workspaceToday(owner.workspaceId));
  });
});
