// The wireframe data of the Dashboards list against the database: only dashboards the actor may open, geometry only.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { createDashboard } from "./dashboards";
import { dashboardLayouts } from "./dashboard-layouts";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("the layouts of the Dashboards list", () => {
  it("reads every listed dashboard in one go, and nothing of one that is not shared with the actor", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ben = await w.person("member");
    const mine = await createDashboard(w.actor(ben, "member"), "Mine");
    const shared = await createDashboard(w.actor(sara), "Shared");
    const hidden = await createDashboard(w.actor(sara), "Hidden");
    await share(w.actor(sara), "dashboard", shared, ben, "viewer");
    const put = (dashboard_id: number, owner_id: string, template: string, x: number, y: number) =>
      db().from("widgets").insert({ workspace_id: w.id, owner_id, dashboard_id, template, metric_ids: [], title: "Secret title", x, y, w: 3, h: 3 });
    await put(mine, ben, "number", 0, 0); await put(mine, ben, "line", 3, 0);
    await put(shared, sara, "table", 0, 0);
    await put(hidden, sara, "number", 0, 0);
    const layouts = await dashboardLayouts(w.actor(ben, "member"), [mine, shared, hidden]);
    expect([...layouts.keys()].sort()).toEqual([mine, shared].sort());
    expect(layouts.get(mine)?.widgetCount).toBe(2);
    expect(layouts.get(mine)?.blocks.map((b) => b.kind)).toEqual(["stat", "chart"]);
    expect(layouts.get(shared)?.blocks.map((b) => b.kind)).toEqual(["list"]);
    expect(layouts.has(hidden)).toBe(false);
    expect(JSON.stringify([...layouts.values()])).not.toContain("Secret");
  });
});
