// Other Names from a Pack against the real database (#2507; GLOSSARY: Other Name, Pack): a Metric made from the entry
// answers to the author's words, a word another Metric of the Workspace answers to is left out, and Quick add finds the
// Metric by a Pack-given word.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { createMetric } from "./metrics";
import { installPackFile } from "./packs";
import { otherNamesOfMetrics } from "./submitted-names";
import type { Pack } from "./pack";
import { claimKitWords } from "./pack-other-names";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }

const PACK: Pack = {
  format: "ziffr.pack/1", id: "acme/party", name: "Party", version: "1.0.0", summary: "One number.", author: { name: "Acme" }, license: "CC-BY-4.0", ziffr: ">=0.11",
  contents: { metrics: [{ key: "flowers", metric: { format: "ziffr.metric/2", name: "Flowers and decoration", period: "month", aggregation: "sum", polarity: "lower", otherNames: ["flowers", "florist", "deco"] } }] },
};

describe("Other Names from a Pack", () => {
  it("go onto the new Metric, except a word another Metric of the Workspace answers to", async () => {
    const w = await ws();
    const owner = w.actor(await w.person("owner"));
    await createMetric(owner, { name: "Florist visits", otherNames: ["florist"], period: "month" });
    const install = await installPackFile(owner, JSON.stringify(PACK), { unsigned: true, assistantTexts: true });
    const { data: entry } = await db().from("catalog_metrics").select("id, other_names").eq("pack_install_id", install).single();
    expect(entry!.other_names).toEqual(["flowers", "florist", "deco"]);
    const made = await createMetric(owner, { name: "Flowers and decoration", period: "month", fromCatalogId: entry!.id });
    expect(made.otherNamesLeftOut).toEqual(["florist"]);
    expect((await otherNamesOfMetrics(owner, [made.id])).get(made.id)).toEqual(["flowers", "deco"]);
  });

  it("name a left-out word only when the person sees the Metric that holds it, else only count it", async () => {
    const w = await ws();
    const owner = w.actor(await w.person("owner"));
    const memberId = await w.person("member");
    const member = w.actor(memberId);
    const hidden = await createMetric(owner, { name: "Secret deals", otherNames: ["florist"], period: "month" });
    const seen = await createMetric(owner, { name: "Open deals", otherNames: ["deco"], period: "month" });
    await w.share(seen.id, memberId);
    expect(hidden.id).not.toBe(seen.id);
    const install = await installPackFile(owner, JSON.stringify(PACK), { unsigned: true, assistantTexts: true });
    const { data: entry } = await db().from("catalog_metrics").select("id").eq("pack_install_id", install).single();
    const made = await createMetric(member, { name: "Flowers and decoration", period: "month", fromCatalogId: entry!.id });
    // Both words are kept off the Metric, but the hidden one is only counted, never named.
    expect(made.otherNamesLeftOut).toEqual(["deco"]);
    expect(made.otherNamesHidden).toBe(1);
    expect((await otherNamesOfMetrics(member, [made.id])).get(made.id)).toEqual(["flowers"]);
  });

  it("never reach another Workspace's Metric, and the entry of one Workspace is not read by another", async () => {
    const a = await ws();
    const b = await ws();
    const ownerA = a.actor(await a.person("owner"));
    const ownerB = b.actor(await b.person("owner"));
    const mine = await createMetric(ownerB, { name: "Flower shop", otherNames: ["flowers"], period: "month" });
    const install = await installPackFile(ownerA, JSON.stringify(PACK), { unsigned: true, assistantTexts: true });
    const { data: entry } = await db().from("catalog_metrics").select("id").eq("pack_install_id", install).single();
    const made = await createMetric(ownerA, { name: "Flowers and decoration", period: "month", fromCatalogId: entry!.id });
    expect(made.otherNamesLeftOut).toEqual([]);
    // The other Workspace's Metric is untouched.
    expect((await otherNamesOfMetrics(ownerB, [mine.id])).get(mine.id)).toEqual(["flowers"]);
    // The other Workspace cannot make a Metric from this Workspace's entry: it takes none of its words.
    const stolen = await createMetric(ownerB, { name: "Stolen", period: "month", fromCatalogId: entry!.id });
    expect((await otherNamesOfMetrics(ownerB, [stolen.id])).get(stolen.id)).toEqual([]);
  });

  it("let only one of two kits set up at the same moment take a word", async () => {
    const w = await ws();
    const first = w.actor(await w.person("owner"));
    const second = w.actor(await w.person("member"));
    // The second claim of a word is lost, whichever Metric came first; a word nobody claimed is won.
    expect(await claimKitWords(first, ["flowers", "deco"])).toEqual({ won: ["flowers", "deco"], lost: 0 });
    expect(await claimKitWords(second, ["Flowers", "party"])).toEqual({ won: ["party"], lost: 1 });
    const { data } = await db().from("kit_word_claims").select("word_key").eq("workspace_id", w.id);
    // Only a blind index is stored, never the word.
    expect(data!.every((c) => !/flowers|deco|party/i.test(c.word_key))).toBe(true);
  });

  it("treat look-alike words the matcher folds together as one word", async () => {
    const w = await ws();
    const first = w.actor(await w.person("owner"));
    const second = w.actor(await w.person("member"));
    expect(await claimKitWords(first, ["flowers", "λόγος"])).toEqual({ won: ["flowers", "λόγος"], lost: 0 });
    // Full-width letters, the fl ligature and a final sigma written as a plain one fold to the same words.
    expect(await claimKitWords(second, ["Ｆｌｏｗｅｒｓ", "ﬂowers", "λόγοσ"])).toEqual({ won: [], lost: 3 });
  });

  it("give two people making a Metric from the same entry at once the word to one of them only", async () => {
    const w = await ws();
    const owner = w.actor(await w.person("owner"));
    const install = await installPackFile(owner, JSON.stringify(PACK), { unsigned: true, assistantTexts: true });
    const { data: entry } = await db().from("catalog_metrics").select("id").eq("pack_install_id", install).single();
    const [a, b] = await Promise.all([
      createMetric(owner, { name: "Flowers one", period: "month", fromCatalogId: entry!.id }),
      createMetric(owner, { name: "Flowers two", period: "month", fromCatalogId: entry!.id }),
    ]);
    const words = [...(await otherNamesOfMetrics(owner, [a.id, b.id])).values()].flat();
    expect(words.filter((x) => x === "flowers")).toHaveLength(1);
  });
});
