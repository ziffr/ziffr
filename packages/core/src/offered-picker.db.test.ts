// The Offered Metrics a picker lists (spec 0100 ticket 3; GLOSSARY: Offered Metric, Offer, Guest): who gets the list, what it carries,
// and that a withdrawn Offer, another Organisation and a Deck's cap behave as the spec says.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { placeWidget } from "./dashboards";
import { db } from "./db";
import { MAX_OFFERED_PER_DASHBOARD } from "./offered-limits";
import { listOfferedForPicker } from "./offered-picker";
import { must, offeredSetup, SECRET_NAME } from "./test/offered-fixtures";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 93).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);
const withOffer = async () => { const s = await offeredSetup(cleanups); await s.offer(); return s; };

describe("the picker list", () => {
  it("gives a member the offered Metric by source name, with nothing but what a picker needs", async () => {
    const s = await withOffer();
    const pick = (await listOfferedForPicker(s.mine))!;
    expect(pick.groups).toHaveLength(1);
    expect(pick.groups[0]!.source).toBe("Source dept");
    const [m] = pick.groups[0]!.metrics;
    expect(m).toMatchObject({ id: s.metric.id, name: SECRET_NAME, unit: "EUR", period: "month" });
    expect(Object.keys(m!).sort()).toEqual(["id", "name", "period", "unit"]);
    expect(JSON.stringify(pick)).not.toMatch(/"(10|20)"|value|slug|owner/i);
    expect(pick).toMatchObject({ used: 0, limit: MAX_OFFERED_PER_DASHBOARD });
  });

  it("gives a Guest, an Access Key and a person who may not edit the named Dashboard nothing", async () => {
    const s = await withOffer();
    const guest = await s.person("guest");
    expect(await listOfferedForPicker(s.actor(guest, "guest"))).toBeNull();
    expect(await listOfferedForPicker({ ...s.mine, key: { id: "k", scopes: ["metrics:read"] } } as never)).toBeNull();
    const viewer = await s.person("member");
    await must(db().from("shares").insert({ workspace_id: s.target, object_type: "dashboard", object_id: s.board, user_id: viewer, role: "viewer" }));
    expect(await listOfferedForPicker(s.actor(viewer), { dashboardId: s.board })).toBeNull();
    expect(await listOfferedForPicker(s.mine, { dashboardId: s.board })).not.toBeNull();
  });

  it("gives nothing to a member of another Organisation's Workspace, and nothing when Offers are off", async () => {
    const s = await withOffer();
    const t = await offeredSetup(cleanups);
    const theirs = await listOfferedForPicker(t.mine);
    expect(theirs?.groups ?? []).toEqual([]);
    await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
    expect(await listOfferedForPicker(s.mine)).toBeNull();
  });

  it("drops a withdrawn Offer", async () => {
    const s = await withOffer();
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id));
    expect((await listOfferedForPicker(s.mine))?.groups ?? []).toEqual([]);
  });

  it("counts the offered Metrics a Dashboard already holds", async () => {
    const s = await withOffer();
    await placeWidget(s.mine, s.board, { type: "metric", id: s.metric.id });
    expect((await listOfferedForPicker(s.mine, { dashboardId: s.board }))!.used).toBe(1);
  });
});
