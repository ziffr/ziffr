// A starter kit's suggested Allowed range against the real database (spec 0107, #2585; GLOSSARY: Allowed range, Pack):
// it is kept on the Metric Catalog entry, an update offers a changed one in its plan, and a Metric made from the entry
// gets no range while the range is off for people.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { createMetric } from "./metrics";
import { installPackFile } from "./packs";
import { readPackUpdate, updatePackFile } from "./pack-updates";
import type { Pack } from "./pack";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

const kit = (version: string, range: object): Pack => ({
  format: "ziffr.pack/1", id: "acme/share", name: "Share", version, summary: "One number.", author: { name: "Acme" }, license: "CC-BY-4.0", ziffr: ">=0.11",
  contents: { metrics: [{ key: "share", metric: { format: "ziffr.metric/3", name: "Return share", period: "month", aggregation: "average", polarity: "lower", ...range } }] },
});

describe("a starter kit's suggested range", () => {
  it("is kept on the entry, offered by an update, and never put on a Metric", async () => {
    const w = await ws();
    const owner = w.actor(await w.person("owner"));
    const install = await installPackFile(owner, JSON.stringify(kit("1.0.0", {})), { unsigned: true, assistantTexts: true });
    const entry = () => db().from("catalog_metrics").select("id, allowed_min, allowed_max").eq("pack_install_id", install).single();
    expect((await entry()).data).toMatchObject({ allowed_min: null, allowed_max: null });

    const next = JSON.stringify(kit("1.1.0", { allowedMin: 0, allowedMax: 100 }));
    const read = await readPackUpdate(owner, install, next);
    if (!read.ok) throw new Error("plan failed");
    expect(read.plan.items[0]).toMatchObject({ key: "share", change: "changed", suggestedRange: { min: 0, max: 100 } });
    await updatePackFile(owner, install, next, { unsigned: true, assistantTexts: true });
    const { data: e } = await entry();
    expect(e).toMatchObject({ allowed_min: 0, allowed_max: 100 });

    const made = await createMetric(owner, { name: "Return share", period: "month", fromCatalogId: e!.id });
    const { data: m } = await db().from("metrics").select("allowed_min, allowed_max, allowed_min_sealed, allowed_max_sealed").eq("id", made.id).single();
    expect(m).toEqual({ allowed_min: null, allowed_max: null, allowed_min_sealed: null, allowed_max_sealed: null });
  });

  it("is dropped again when a later version suggests none", async () => {
    const w = await ws();
    const owner = w.actor(await w.person("owner"));
    const install = await installPackFile(owner, JSON.stringify(kit("1.0.0", { allowedMin: 0, allowedMax: 100 })), { unsigned: true, assistantTexts: true });
    await updatePackFile(owner, install, JSON.stringify(kit("1.1.0", {})), { unsigned: true, assistantTexts: true });
    const { data } = await db().from("catalog_metrics").select("allowed_min, allowed_max").eq("pack_install_id", install).single();
    expect(data).toEqual({ allowed_min: null, allowed_max: null });
  });

  it("is shown to no one but an Owner or Admin", async () => {
    const w = await ws();
    const owner = w.actor(await w.person("owner"));
    const member = w.actor(await w.person("member"), "member");
    const install = await installPackFile(owner, JSON.stringify(kit("1.0.0", {})), { unsigned: true, assistantTexts: true });
    await expect(readPackUpdate(member, install, JSON.stringify(kit("1.1.0", { allowedMin: 0 })))).rejects.toThrow();
  });
});
