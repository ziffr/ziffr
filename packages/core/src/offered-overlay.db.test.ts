// The overlay of an Offered Metric against the real database (spec 0100 tickets 1-2; GLOSSARY: Offer, Offered Metric): what a
// Widget draws, that the key never reaches the Workspace's own data, that nothing mixes with an own Metric of the same slug, and
// the caps and the refusal of a View that cannot draw one.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Refused } from "./actor";
import { db } from "./db";
import { getCanvasData } from "./access";
import { assertOfferedFit, offeredTiles } from "./offered-dashboards";
import { OFFERED_WINDOW } from "./offered-limits";
import { isOfferedKey, overlayData } from "./offered-overlay";
import { must, offeredSetup, type OfferedSetup } from "./test/offered-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);
const withOffer = async (): Promise<OfferedSetup> => { const s = await offeredSetup(cleanups); await s.offer(); return s; };

/** The canvas data of the member with the offered block of one source id laid in, as the Widget body receives it. */
async function dataWith(s: OfferedSetup, ids: number[]) {
  const data = await getCanvasData(s.target, s.member);
  return { ...data, offered: (await offeredTiles(s.mine, ids, "member")) ?? undefined };
}

describe("the overlay of an Offered Metric", () => {
  it("draws the offered series next to the own Metric of the same slug without mixing the two", async () => {
    const s = await withOffer();
    const data = await dataWith(s, [s.metric.id]);
    const over = overlayData(data, [s.metric.id]);
    expect(over.problem).toBeUndefined();
    expect(over.shown).toHaveLength(1);
    const key = over.data.metrics.find((m) => isOfferedKey(m.slug))!.slug;
    expect(over.data.series[key].map((p) => p.value)).toEqual([10, 20]);
    expect(over.data.series[s.own.slug].map((p) => p.value)).toEqual([777]);
    expect(over.data.metrics.filter((m) => m.slug === s.own.slug)).toHaveLength(1);
  });

  it("never puts the key into the data other readers get, and leaves the input untouched", async () => {
    const s = await withOffer();
    const data = await dataWith(s, [s.metric.id]);
    const before = data.metrics.length;
    overlayData(data, [s.metric.id]);
    expect(data.metrics).toHaveLength(before);
    expect(data.metrics.some((m) => isOfferedKey(m.slug))).toBe(false);
    expect(Object.keys(data.series).some(isOfferedKey)).toBe(false);
    expect(Object.keys((await getCanvasData(s.target, s.member)).series).some(isOfferedKey)).toBe(false);
  });

  it("shows nothing for a withdrawn Offer, and counts it as not available", async () => {
    const s = await offeredSetup(cleanups);
    const o = await s.offer();
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", o.id));
    const over = overlayData(await dataWith(s, [s.metric.id]), [s.metric.id]);
    expect(over.shown).toHaveLength(0);
    expect(over.data.metrics.some((m) => isOfferedKey(m.slug))).toBe(false);
  });

  it("keeps at most the last 120 points of a series", async () => {
    const s = await withOffer();
    for (let i = 0; i < OFFERED_WINDOW + 5; i++) {
      const d = new Date(Date.UTC(2010, i, 1)).toISOString().slice(0, 10);
      await must(db().from("observations").upsert({ metric_id: s.metric.id, period_start: d, value: i, source: "api", workspace_id: s.src.id }));
    }
    const over = overlayData(await dataWith(s, [s.metric.id]), [s.metric.id]);
    const key = over.data.metrics.find((m) => isOfferedKey(m.slug))!.slug;
    expect(over.data.series[key].length).toBeLessThanOrEqual(OFFERED_WINDOW);
  });
});

describe("the caps and the views", () => {
  it("refuses more than 12 offered Metrics in one Widget, in words, naming no Metric", async () => {
    const s = await withOffer();
    const ids = Array.from({ length: 13 }, (_, i) => 900_000_000 + i);
    await expect(assertOfferedFit(s.mine, ids, s.board)).rejects.toBeInstanceOf(Refused);
    await expect(assertOfferedFit(s.mine, ids.slice(0, 12), s.board)).resolves.toBeUndefined();
  });

  it("gives a too_many tile for every foreign id once a read exceeds its limit, without reading", async () => {
    const s = await withOffer();
    const tiles = await offeredTiles(s.mine, [s.metric.id], "member", 0);
    expect(tiles![s.metric.id]).toEqual({ state: "too_many" });
    // Nobody outside the members is told that Offers exist: a Guest gets the one wording.
    const guest = await s.person("guest");
    expect((await offeredTiles(s.actor(guest, "guest"), [s.metric.id], "beyond", 0))![s.metric.id]).toEqual({ state: "not_available" });
  });

  it("refuses a Widget with more than 12 offered ids on read: no data, only a problem", async () => {
    const s = await withOffer();
    const data = await dataWith(s, [s.metric.id]);
    const ids = Array.from({ length: 13 }, (_, i) => s.metric.id + i);
    const over = overlayData({ ...data, offered: Object.fromEntries(ids.map((i) => [i, { state: "not_available" as const }])) }, ids);
    expect(over.problem).toBeTruthy();
    expect(over.shown).toHaveLength(0);
  });
});

describe("a slug can never equal the reserved key", () => {
  it("a Metric named like the key gets a slug without the colon", async () => {
    const s = await withOffer();
    const m = await s.src.metric(s.owner, { name: `offered:${s.metric.id}`, unit: "" });
    expect(isOfferedKey(m.slug)).toBe(false);
    expect(m.slug).not.toContain(":");
  });
});
