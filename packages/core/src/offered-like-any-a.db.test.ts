// Offered Metrics like any Metric, batch A (spec 0100; GLOSSARY: Offered Metric, Offer, Deck, Share, Guest, Template, Pack): a Deck with an offered
// slide may be shared with a colleague who is a member, a Guest gets it only while the Offer has Beyond members on, a Workspace template may
// hold an Offered Metric (and keeps no id of the other Workspace), a Pack never does, and a withdrawn Offer goes dark for all of it.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { offeredTiles } from "./offered-dashboards";
import { share } from "./sharing";
import { dashboardAsTemplate, saveDashboardTemplate, saveTemplate } from "./templates";
import { must, offeredSetup, type OfferedSetup } from "./test/offered-fixtures";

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
const slide = (n: number, type: string, metrics: number[]) => ({ id: `sl_${n}`, type, metrics, options: {}, headline: null, hidden: false, answers: [] });
const deckOf = async (s: OfferedSetup) => (await must(db().from("decks").insert({ name: "Offered", made: true, owner_id: s.member, workspace_id: s.target, document: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: [slide(1, "table", [s.metric.id])] } }).select("id").single()))!.id as number;
const withdraw = (s: OfferedSetup) => must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id));

describe("sharing a Deck with an offered slide", () => {
  it("goes to a colleague who is a member", async () => {
    const s = await withOffer();
    const deck = await deckOf(s);
    const colleague = await s.person("member");
    await share(s.mine, "deck", deck, colleague, "viewer");
    const rows = await must(db().from("shares").select("user_id").eq("object_type", "deck").eq("object_id", deck));
    expect(rows?.map((r) => r.user_id)).toEqual([colleague]);
  });

  it("goes to a Guest only while the Offer has Beyond members on, and says nothing of the Workspace", async () => {
    const s = await withOffer();
    const deck = await deckOf(s);
    const guest = await s.person("guest");
    const refused = await share(s.mine, "deck", deck, guest, "viewer").then(() => null, (e) => e);
    expect(refused).toBeInstanceOf(Refused);
    expect(String(refused.message)).not.toContain("Source dept");
    expect(await must(db().from("shares").select("user_id").eq("object_type", "deck").eq("object_id", deck))).toHaveLength(0);
    await must(db().from("offers").update({ beyond_members: true }).eq("metric_id", s.metric.id));
    await share(s.mine, "deck", deck, guest, "viewer");
    expect(await must(db().from("shares").select("user_id").eq("object_type", "deck").eq("object_id", deck))).toHaveLength(1);
  });

  it("is refused once the Offer is withdrawn: nothing is shared with a Guest or a member", async () => {
    const s = await withOffer();
    const deck = await deckOf(s);
    await must(db().from("offers").update({ beyond_members: true }).eq("metric_id", s.metric.id));
    await withdraw(s);
    // Both refuse (a withdrawn Offer leaves the owner without sight of the slide, so the answer is Forbidden or Refused, naming nothing).
    await expect(share(s.mine, "deck", deck, await s.person("guest"), "viewer")).rejects.toThrow();
    await expect(share(s.mine, "deck", deck, await s.person("member"), "viewer")).rejects.toThrow();
    expect(await must(db().from("shares").select("user_id").eq("object_type", "deck").eq("object_id", deck))).toHaveLength(0);
  });
});

describe("a Workspace template holding an Offered Metric", () => {
  const dashboardWith = async (s: OfferedSetup) => { const d = await createDashboard(s.mine, "Group"); const w = await placeWidget(s.mine, d, { type: "metric", id: s.metric.id }); return { d, w }; };

  it("can be saved from a widget or a Dashboard and holds no id of the other Workspace", async () => {
    const s = await withOffer();
    const { d, w } = await dashboardWith(s);
    const one = await saveTemplate(s.mine, { widgetId: w, name: "One", description: "", labels: [], choices: {} });
    const all = await saveDashboardTemplate(s.mine, { dashboardId: d, name: "All", description: "", labels: [] });
    const rows = await must(db().from("team_templates").select("slots, body").in("id", [one, all]));
    for (const r of rows ?? []) for (const slot of (r.slots as { exampleIds?: number[] }[])) expect(slot.exampleIds ?? []).not.toContain(s.metric.id);
  });

  it("is refused for a Guest, for a key and after the Offer is withdrawn, and a Pack leaves it out", async () => {
    const s = await withOffer();
    const { d, w } = await dashboardWith(s);
    await expect(dashboardAsTemplate(s.mine, d, [], { forPack: true })).rejects.toBeInstanceOf(Forbidden);
    await expect(saveTemplate(s.actor(await s.person("guest"), "guest"), { widgetId: w, name: "x", description: "", labels: [], choices: {} })).rejects.toBeInstanceOf(Forbidden);
    await withdraw(s);
    await expect(saveTemplate(s.mine, { widgetId: w, name: "x", description: "", labels: [], choices: {} })).rejects.toBeInstanceOf(Forbidden);
    await expect(saveDashboardTemplate(s.mine, { dashboardId: d, name: "x", description: "", labels: [] })).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("the tiles Present mode and the Front page draw", () => {
  it("are available to a member, beyond-only for a Guest, and dark once withdrawn", async () => {
    const s = await withOffer();
    const member = await offeredTiles(s.mine, [s.metric.id], "member");
    expect(member?.[s.metric.id]?.state).toBe("available");
    const guest = await offeredTiles(s.actor(await s.person("guest"), "guest"), [s.metric.id], "beyond");
    expect(guest?.[s.metric.id]?.state).toBe("not_available");
    await withdraw(s);
    expect((await offeredTiles(s.mine, [s.metric.id], "member"))?.[s.metric.id]?.state).toBe("no_longer_available");
  });
});
