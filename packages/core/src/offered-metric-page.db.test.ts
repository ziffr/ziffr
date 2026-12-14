// The page of an Offered Metric (spec 0100 ticket 12; GLOSSARY: Offered Metric, Offer, Guest): who may read it, that every refusal is the same
// null, that only final values and display fields leave, the cap on the series, and the counts of the reader's own use.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { placeWidget } from "./dashboards";
import { OFFERED_PAGE_CAP, offeredMetricPage } from "./offered-metric-page";
import { must, offeredSetup, SECRET_NAME } from "./test/offered-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 94).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);
const withOffer = async () => { const s = await offeredSetup(cleanups); await s.offer(); return s; };

describe("the page of an Offered Metric", () => {
  it("gives a member the display fields, the final series and the source's name, and nothing else", async () => {
    const s = await withOffer();
    const p = (await offeredMetricPage(s.mine, s.metric.id))!;
    expect(p).toMatchObject({ id: s.metric.id, name: SECRET_NAME, unit: "EUR", period: "month", source_workspace_name: "Source dept", cut: 0, use: { dashboards: 0, decks: 0, onCanvas: false } });
    expect(p.series).toEqual([{ period: "2026-01-01", value: 10 }, { period: "2026-02-01", value: 20 }]);
    expect(Object.keys(p).sort()).toEqual(["cut", "decimals", "format", "id", "name", "owner_name", "period", "polarity", "series", "source_workspace_name", "target_max", "target_min", "unit", "unit_position", "use"]);
    expect(JSON.stringify(p)).not.toMatch(/slug|workspace_id|777/);
  });

  it("leaves out a period that is not final", async () => {
    const s = await withOffer();
    await must(db().from("period_states").insert({ metric_id: s.metric.id, period_start: "2026-02-01", state: "approval", workspace_id: s.src.id }));
    expect((await offeredMetricPage(s.mine, s.metric.id))!.series).toEqual([{ period: "2026-01-01", value: 10 }]);
  });

  it("answers null to a Guest, an Access Key, its creator, a bad id and an unknown id", async () => {
    const s = await withOffer();
    const guest = await s.person("guest");
    expect(await offeredMetricPage(s.actor(guest, "guest"), s.metric.id)).toBeNull();
    expect(await offeredMetricPage({ ...s.mine, key: { id: "k", scopes: ["metrics:read"] } } as never, s.metric.id)).toBeNull();
    expect(await offeredMetricPage({ ...s.mine, viaKey: "k" } as never, s.metric.id)).toBeNull();
    for (const bad of ["1", 0, -1, 1.5, NaN, null, undefined, {}, 9e15 * 10]) expect(await offeredMetricPage(s.mine, bad)).toBeNull();
    expect(await offeredMetricPage(s.mine, s.metric.id + 99999)).toBeNull();
  });

  it("answers null for another Workspace's Offer, a withdrawn Offer and a switched-off feature, the same for each", async () => {
    const s = await withOffer();
    const t = await offeredSetup(cleanups);
    expect(await offeredMetricPage(t.mine, s.metric.id)).toBeNull();
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id));
    expect(await offeredMetricPage(s.mine, s.metric.id)).toBeNull();
    const u = await withOffer();
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    expect(await offeredMetricPage(u.mine, u.metric.id)).toBeNull();
  });

  it("answers null for a member of the source Workspace, whose own Metric is not offered to it", async () => {
    const s = await withOffer();
    expect(await offeredMetricPage({ personId: s.owner, workspaceId: s.src.id, role: "owner" }, s.metric.id)).toBeNull();
  });

  it("counts the reader's own Dashboards that use it", async () => {
    const s = await withOffer();
    await placeWidget(s.mine, s.board, { type: "metric", id: s.metric.id });
    expect((await offeredMetricPage(s.mine, s.metric.id))!.use.dashboards).toBe(1);
  });

  it("carries at most the latest values and says how many were cut", async () => {
    const s = await withOffer();
    const rows = Array.from({ length: OFFERED_PAGE_CAP + 5 }, (_, i) => ({ metric_id: s.metric.id, period_start: new Date(Date.UTC(1900, i, 1)).toISOString().slice(0, 10), value: i, source: "api", workspace_id: s.src.id }));
    await must(db().from("observations").insert(rows));
    const p = (await offeredMetricPage(s.mine, s.metric.id))!;
    expect(p.series).toHaveLength(OFFERED_PAGE_CAP);
    expect(p.cut).toBe(7);
    expect(p.series.at(-1)).toEqual({ period: "2026-02-01", value: 20 });
  });
});
