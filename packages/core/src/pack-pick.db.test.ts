// Picking single Metrics from an installed Pack against the real database (ticket 1568; GLOSSARY: Pack, Derived Metric,
// Repeat): only the ticked entries and what a calculated one needs become Metrics, with nothing else made or sent, only
// by an Owner or Admin with an install of their own Workspace, and a second Metric of an entry only when confirmed,
// counting only what the person sees (ticket 1579).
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

  it("names what was already made and makes it again only when that is confirmed", async () => {
    const { w, sara, install } = await withPack("online-shop");
    const owner = w.actor(sara);
    const of = async (actor: typeof owner, key: string) => (await packMetricChoices(actor))[0]!.entries.find((e) => e.key === key)!.made;
    expect(await of(owner, "orders")).toEqual([]);
    const first = (await pickPackMetrics(owner, install, ["orders"])).metrics[0]!;
    expect(await of(owner, "orders")).toEqual([{ slug: first.slug, name: "Orders" }]);

    // A calculated one needs Orders: refused until Orders is named as confirmed, and nothing is made meanwhile.
    await expect(pickPackMetrics(owner, install, ["aov"])).rejects.toThrow(/Already made: Orders\./);
    await expect(pickPackMetrics(owner, install, ["aov"], ["revenue", "aov"])).rejects.toThrow(/Already made: Orders\./);
    for (const bad of [true, "orders", [1], null]) await expect(pickPackMetrics(owner, install, ["aov"], bad as never)).rejects.toThrow(/Confirm again/);
    expect(await count("metrics", w.id)).toBe(1);
    await pickPackMetrics(owner, install, ["aov"], ["orders"]);
    expect(await count("metrics", w.id)).toBe(4);
    expect(await of(owner, "orders")).toHaveLength(2);

    // An Admin who sees none of them is told of none, neither in the list nor by a refusal.
    const ada = w.actor(await w.person("admin"), "admin");
    expect((await packMetricChoices(ada))[0]!.entries.flatMap((e) => e.made)).toEqual([]);
    const own = (await pickPackMetrics(ada, install, ["orders"])).metrics[0]!;
    expect(await of(ada, "orders")).toEqual([{ slug: own.slug, name: "Orders" }]);
    // With a Share of one, that one counts for them too.
    const { data: shared } = await db().from("metrics").select("id").eq("workspace_id", w.id).eq("slug", first.slug).single();
    await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: shared!.id, user_id: ada.personId, role: "viewer" }).throwOnError();
    expect((await of(ada, "orders")).map((m) => m.slug).sort()).toEqual([first.slug, own.slug].sort());
  });

  it("leaves what is made once for each line of a Repeat to the Pack's set-up", async () => {
    const { w, sara, install } = await withPack("sales-forecast");
    const [offered] = await packMetricChoices(w.actor(sara));
    const repeated = offered!.entries.find((e) => e.onePer !== null && !e.needs.length)!;
    await expect(pickPackMetrics(w.actor(sara), install, [repeated.key])).rejects.toThrow(/at least one/);
    expect(await count("metrics", w.id)).toBe(0);
  });
});
