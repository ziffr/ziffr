// "Take it off dashboards and decks I can't see" (#2958 item 6; GLOSSARY: Metric Owner, Share, Version), against the real database.
import { afterEach, describe, expect, it, vi } from "vitest";
import { visibilityOfMany, visibleMetricIds } from "./access";
import { Forbidden } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { createDeck, saveDeck } from "./decks";
import { db } from "./db";
import { share } from "./sharing";
import { countHiddenPlacements, takeMetricOffHidden } from "./take-off";
import { listVersions } from "./version-history";
import { getMetrics } from "./workspace-data";
import { workspace } from "./test/db-fixtures";

// Counts the Workspace-wide visibility reads (a spy that still calls the real one).
vi.mock("./access", async (orig) => ({ ...(await orig<typeof import("./access")>()), visibilityOfMany: vi.fn((await orig<typeof import("./access")>()).visibilityOfMany) }));

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const frozen = (metric: number) => ({ store: {
  "shape:slide": { id: "shape:slide", typeName: "shape", type: "frame", meta: { snapshot: 7 }, props: {} },
  "shape:kept": { id: "shape:kept", typeName: "shape", type: "ziffr-widget", parentId: "shape:slide", props: { template: "line", metricIds: [metric], settings: "{}" } },
} });
const live = (metric: number) => ({ store: { "shape:w": { id: "shape:w", typeName: "shape", type: "ziffr-widget", props: { template: "line", metricIds: [metric], settings: "{}" } } } });

/** Ben owns the Metric and shared it with Sara, who put it on her own dashboard and deck: Ben cannot see either. */
async function setup() {
  const w = await ws(); const ben = await w.person("member"); const sara = await w.person("member");
  const m = await w.metric(ben);
  await share(w.actor(ben, "member"), "metric", m.id, sara, "editor");
  const d = await createDashboard(w.actor(sara, "member"), "Sara's board");
  await placeWidget(w.actor(sara, "member"), d, { type: "metric", id: m.id });
  const deck = await createDeck(w.actor(sara, "member"), "Sara's deck");
  await saveDeck(w.actor(sara, "member"), deck, live(m.id));
  return { w, ben, sara, m, d, deck };
}
const widgets = async (d: number) => (await db().from("widgets").select("id").eq("dashboard_id", d)).data!.length;

describe("taking a Metric off dashboards and decks its owner cannot see", () => {
  it("counts them, takes the Metric off, writes a count-only Version, and is idempotent", async () => {
    const { w, ben, sara, m, d, deck } = await setup();
    await share(w.actor(ben, "member"), "metric", m.id, sara, null);
    // The owner rule: Sara still sees it through her own dashboard.
    expect((await visibleMetricIds(w.id, sara, await getMetrics(w.id))).has(m.id)).toBe(true);
    expect(await countHiddenPlacements(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 1, decks: 1 });
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 1, decks: 1 });
    expect(await widgets(d)).toBe(0);
    expect((await visibleMetricIds(w.id, sara, await getMetrics(w.id))).has(m.id)).toBe(false);
    for (const [type, id] of [["dashboard", d], ["deck", deck]] as const) {
      const { versions } = await listVersions(w.actor(sara, "member"), type, id);
      expect(versions[0].message).toBe("A Metric was taken off by its owner");
      expect(versions[0].author).toBeNull();
    }
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 0, decks: 0 });
  });

  it("leaves dashboards the owner can see, other Metrics, and slides that keep a Snapshot's numbers", async () => {
    const { w, ben, sara, m, d, deck } = await setup();
    const other = await w.metric(ben);
    await share(w.actor(ben, "member"), "metric", other.id, sara, "viewer");
    await placeWidget(w.actor(sara, "member"), d, { type: "metric", id: other.id });
    const mine = await createDashboard(w.actor(ben, "member"), "Ben's board");
    await placeWidget(w.actor(ben, "member"), mine, { type: "metric", id: m.id });
    const second = await createDeck(w.actor(sara, "member"), "Frozen deck");
    await saveDeck(w.actor(sara, "member"), second, frozen(m.id));
    await share(w.actor(ben, "member"), "metric", m.id, sara, null);
    await takeMetricOffHidden(w.actor(ben, "member"), m.id);
    expect(await widgets(d)).toBe(1);
    expect(await widgets(mine)).toBe(1);
    expect((await db().from("decks").select("document").eq("id", second).single()).data!.document).toEqual(frozen(m.id));
    expect(JSON.stringify((await db().from("decks").select("document").eq("id", deck).single()).data!.document)).not.toContain(`[${m.id}]`);
  });

  it("is for the Metric's owner alone: an Editor of the Metric, an Admin and a stranger are refused and nothing changes", async () => {
    const { w, ben, sara, m, d } = await setup();
    const ad = await w.person("admin");
    for (const actor of [w.actor(sara, "member"), w.actor(ad, "admin")]) {
      await expect(takeMetricOffHidden(actor, m.id)).rejects.toBeInstanceOf(Forbidden);
      await expect(countHiddenPlacements(actor, m.id)).rejects.toBeInstanceOf(Forbidden);
    }
    await expect(takeMetricOffHidden(w.actor(ben, "member"), 999999999)).rejects.toBeInstanceOf(Forbidden);
    expect(await widgets(d)).toBe(1);
  });

  it("answers counts only, never an id or a name", async () => {
    const { w, ben, sara, m } = await setup();
    await share(w.actor(ben, "member"), "metric", m.id, sara, null);
    const out = await takeMetricOffHidden(w.actor(ben, "member"), m.id);
    expect(Object.keys(out).sort()).toEqual(["dashboards", "decks"]);
    expect(Object.values(out).every((n) => typeof n === "number")).toBe(true);
  });

  it("takes nothing off while the object's owner still holds a Share: no count, nothing deleted", async () => {
    const { w, ben, m, d, deck } = await setup();
    expect(await countHiddenPlacements(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 0, decks: 0 });
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 0, decks: 0 });
    expect(await widgets(d)).toBe(1);
    expect(JSON.stringify((await db().from("decks").select("document").eq("id", deck).single()).data!.document)).toContain(`[${m.id}]`);
  });

  it("after the Share is taken back only that widget goes: Sara's other widgets stay", async () => {
    const { w, ben, sara, m, d } = await setup();
    const other = await w.metric(sara);
    await placeWidget(w.actor(sara, "member"), d, { type: "metric", id: other.id });
    await share(w.actor(ben, "member"), "metric", m.id, sara, null);
    expect(await countHiddenPlacements(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 1, decks: 1 });
    await takeMetricOffHidden(w.actor(ben, "member"), m.id);
    expect(await widgets(d)).toBe(1);
  });

  it("still takes it off when Sara shares her board with Ben: whether the owner sees the object is irrelevant", async () => {
    const { w, ben, sara, m, d, deck } = await setup();
    await share(w.actor(ben, "member"), "metric", m.id, sara, null);
    await share(w.actor(sara, "member"), "dashboard", d, ben, "viewer");
    await share(w.actor(sara, "member"), "deck", deck, ben, "viewer");
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 1, decks: 1 });
    expect(await widgets(d)).toBe(0);
  });

  it("works for a deck alone, and a second run finds nothing", async () => {
    const { w, ben, sara, m, d, deck } = await setup();
    await share(w.actor(ben, "member"), "metric", m.id, sara, null);
    await db().from("widgets").delete().eq("dashboard_id", d);
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 0, decks: 1 });
    expect(JSON.stringify((await db().from("decks").select("document").eq("id", deck).single()).data!.document)).not.toContain(`[${m.id}]`);
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 0, decks: 0 });
  });

  it("takes off two boards that kept each other alive (viewers of each other's boards), in one run", async () => {
    const { w, ben, sara, m, d } = await setup();
    const carl = await w.person("member");
    await share(w.actor(ben, "member"), "metric", m.id, carl, "viewer");
    const d2 = await createDashboard(w.actor(carl, "member"), "Carl's board");
    await placeWidget(w.actor(carl, "member"), d2, { type: "metric", id: m.id });
    await share(w.actor(sara, "member"), "dashboard", d, carl, "viewer");
    await share(w.actor(carl, "member"), "dashboard", d2, sara, "viewer");
    await share(w.actor(ben, "member"), "metric", m.id, sara, null);
    await share(w.actor(ben, "member"), "metric", m.id, carl, null);
    expect(await countHiddenPlacements(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 2, decks: 1 });
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 2, decks: 1 });
    expect(await widgets(d)).toBe(0);
    expect(await widgets(d2)).toBe(0);
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 0, decks: 0 });
  });

  it("takes off a chain of boards in one run: the second run finds nothing", async () => {
    const { w, ben, sara, m, d } = await setup();
    const carl = await w.person("member");
    await share(w.actor(ben, "member"), "metric", m.id, carl, "viewer");
    const d2 = await createDashboard(w.actor(carl, "member"), "Carl's board");
    await placeWidget(w.actor(carl, "member"), d2, { type: "metric", id: m.id });
    await share(w.actor(carl, "member"), "dashboard", d2, sara, "viewer");
    await share(w.actor(ben, "member"), "metric", m.id, sara, null);
    await share(w.actor(ben, "member"), "metric", m.id, carl, null);
    expect(await countHiddenPlacements(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 2, decks: 1 });
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 2, decks: 1 });
    expect(await widgets(d)).toBe(0);
    expect(await widgets(d2)).toBe(0);
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 0, decks: 0 });
  });

  it("reads the Workspace's visibility once per round, however many boards and owners there are", async () => {
    const { w, ben, sara, m } = await setup();
    for (let i = 0; i < 3; i++) {
      const p = await w.person("member");
      await share(w.actor(ben, "member"), "metric", m.id, p, "viewer");
      const b = await createDashboard(w.actor(p, "member"), `Board ${i}`);
      await placeWidget(w.actor(p, "member"), b, { type: "metric", id: m.id });
      await share(w.actor(ben, "member"), "metric", m.id, p, null);
    }
    await share(w.actor(ben, "member"), "metric", m.id, sara, null);
    vi.mocked(visibilityOfMany).mockClear();
    const n = (await countHiddenPlacements(w.actor(ben, "member"), m.id));
    expect(n).toEqual({ dashboards: 4, decks: 1 });
    // Five owners, five boards: one round finds all hidden, a second may not be needed; never one read per owner.
    expect(vi.mocked(visibilityOfMany).mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("keeps a board whose owner still holds a Share on the Metric, and the board of a person who sees the Metric through it", async () => {
    const { w, ben, sara, m, d } = await setup();
    const carl = await w.person("member");
    await share(w.actor(ben, "member"), "metric", m.id, carl, "viewer");
    const d2 = await createDashboard(w.actor(carl, "member"), "Carl's board");
    await placeWidget(w.actor(carl, "member"), d2, { type: "metric", id: m.id });
    await share(w.actor(carl, "member"), "dashboard", d2, sara, "viewer");
    await share(w.actor(ben, "member"), "metric", m.id, sara, null);
    // Carl keeps his Share, so his board stays; Sara sees the Metric through it, so her dashboard and deck stay too.
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 0, decks: 0 });
    expect(await widgets(d)).toBe(1);
    expect(await widgets(d2)).toBe(1);
    expect(await takeMetricOffHidden(w.actor(ben, "member"), m.id)).toEqual({ dashboards: 0, decks: 0 });
  });
});
