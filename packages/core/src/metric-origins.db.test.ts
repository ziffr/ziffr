// A Metric's Origin against the real database (GLOSSARY: Origin, Pack): named only for a Metric made from an installed
// Pack's entry, only for Metrics the person sees, never to a Guest or an Access Key, and gone with the Pack.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { createMetric } from "./metrics";
import { metricOrigins } from "./metric-origins";
import { installPackFile } from "./packs";
import { uninstallPack } from "./pack-updates";
import type { Pack } from "./pack";
import type { Actor } from "./actor";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

const PACK: Pack = {
  format: "ziffr.pack/1", id: "ziffr/people", name: "People and HR", version: "1.0.0", summary: "One number.", author: { name: "Ziffr" }, license: "CC-BY-4.0", ziffr: ">=0.11",
  contents: { metrics: [{ key: "leavers", metric: { format: "ziffr.metric/1", name: "Leavers", period: "month", aggregation: "sum", polarity: "lower" } }] },
};

describe("the Origin of a Metric", () => {
  it("is the Pack, only for Metrics the person sees, never for a Guest or an Access Key, until the Pack is uninstalled", async () => {
    const w = await ws();
    const [ann, mona, gus] = [await w.person("owner"), await w.person("member"), await w.person("guest")];
    const owner = w.actor(ann);
    const install = await installPackFile(owner, JSON.stringify(PACK), { unsigned: true, assistantTexts: true });
    const { data: entry } = await db().from("catalog_metrics").select("id").eq("pack_install_id", install).single();
    const fromPack = await createMetric(owner, { name: "Leavers", period: "month", fromCatalogId: entry!.id });
    const byHand = await createMetric(owner, { name: "Leavers", period: "month" });
    const named = { packId: "ziffr/people", name: "People and HR" };

    expect(await metricOrigins(owner)).toEqual(new Map([[fromPack.id, named]]));
    expect((await metricOrigins(owner))!.has(byHand.id)).toBe(false);
    // A Member who does not see the Metric is told nothing of it; with a Share, they are.
    expect(await metricOrigins(w.actor(mona, "member"))).toEqual(new Map());
    for (const who of [mona, gus]) await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: fromPack.id, user_id: who, role: "viewer" }).throwOnError();
    expect(await metricOrigins(w.actor(mona, "member"))).toEqual(new Map([[fromPack.id, named]]));
    // A Guest sees the Metric and still no Origin, and neither does a program.
    expect(await metricOrigins(w.actor(gus, "guest"))).toBeNull();
    expect(await metricOrigins({ ...owner, key: { id: 1 } } as unknown as Actor)).toBeNull();
    // Another Workspace learns nothing of this one.
    const other = await ws();
    expect(await metricOrigins(other.actor(await other.person("owner")))).toEqual(new Map());

    await uninstallPack(owner, install);
    expect(await metricOrigins(owner)).toEqual(new Map());
  });
});
