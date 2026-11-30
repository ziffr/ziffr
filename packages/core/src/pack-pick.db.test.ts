// Picking single Metrics from an installed Pack against the real database (ticket 1568; GLOSSARY: Pack, Derived Metric,
// Repeat): only the ticked entries and what a calculated one needs become Metrics, with nothing else made or sent, only
// by an Owner or Admin with an install of their own Workspace.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { installPackFile } from "./packs";
import { packMetricChoices, pickPackMetrics } from "./pack-pick";
import { repoFile } from "./test/repo-file";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const pack = (name: string) => readFileSync(repoFile(`packs/${name}.pack.json`), "utf8");

async function withPack(name: string) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const install = await installPackFile(w.actor(sara), pack(name), { unsigned: true, assistantTexts: true });
  return { w, sara, install };
}
const count = async (table: string, ws: string) => (await db().from(table).select("id", { count: "exact", head: true }).eq("workspace_id", ws)).count ?? 0;

describe("picking single Metrics from a Pack", () => {
  it("offers the installed Packs' entries, each with what it needs", async () => {
    const { w, sara, install } = await withPack("online-shop");
    const [offered] = await packMetricChoices(w.actor(sara));
    expect(offered!.installId).toBe(install);
    const aov = offered!.entries.find((e) => e.key === "aov")!;
    expect([...aov.needs].sort()).toEqual(["orders", "revenue"]);
    expect(aov.onePer).toBeNull();
  });

  it("makes only what is ticked and what a calculated one needs, and nothing else", async () => {
    const { w, sara, install } = await withPack("online-shop");
    const others = ["dashboards", "workflows", "tokens", "deliveries", "shares", "pack_setups"];
    const counts = () => Promise.all(others.map(async (t) => [t, await count(t, w.id)]));
    const before = await counts();
    const made = await pickPackMetrics(w.actor(sara), install, ["aov"]);
    expect(made.metrics.map((m) => m.name)).toEqual(["Orders", "Online revenue", "Average order value"]);
    expect(await count("metrics", w.id)).toBe(3);
    expect(await counts()).toEqual(before);
    const { data: rows } = await db().from("metrics").select("workflow_id").eq("workspace_id", w.id);
    expect(rows!.every((m) => m.workflow_id === null)).toBe(true);
  });

  it("refuses a Member, another Workspace's install, a key the Pack lacks and an empty pick, making nothing", async () => {
    const { w, sara, install } = await withPack("online-shop");
    const mia = await w.person("member");
    await expect(packMetricChoices(w.actor(mia, "member"))).rejects.toThrow(/Owners and Admins/);
    await expect(pickPackMetrics(w.actor(mia, "member"), install, ["orders"])).rejects.toThrow(/Owners and Admins/);
    await expect(pickPackMetrics({ ...w.actor(sara), key: {} } as never, install, ["orders"])).rejects.toThrow();
    const other = await withPack("online-shop");
    await expect(pickPackMetrics(w.actor(sara), other.install, ["orders"])).rejects.toThrow();
    await expect(pickPackMetrics(w.actor(sara), install, ["nothing-here"])).rejects.toThrow(/Metric Catalog/);
    await expect(pickPackMetrics(w.actor(sara), install, [])).rejects.toThrow(/at least one/);
    expect(await count("metrics", w.id)).toBe(0);
  });

  it("leaves what is made once for each line of a Repeat to the Pack's set-up", async () => {
    const { w, sara, install } = await withPack("sales-forecast");
    const [offered] = await packMetricChoices(w.actor(sara));
    const repeated = offered!.entries.find((e) => e.onePer !== null && !e.needs.length)!;
    await expect(pickPackMetrics(w.actor(sara), install, [repeated.key])).rejects.toThrow(/at least one/);
    expect(await count("metrics", w.id)).toBe(0);
  });
});
