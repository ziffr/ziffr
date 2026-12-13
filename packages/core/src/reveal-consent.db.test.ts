// Dashboard owner sees every Metric on their dashboard; the Editor confirms before revealing one (#2949), against the real database.
import { afterEach, describe, expect, it } from "vitest";
import { visibleMetricIds } from "./access";
import { actorForKey, createAccessKey } from "./access-keys";
import { addWidgetWithKey, updateWidgetWithKey } from "./api-dashboards";
import { applyTemplate, createDashboard, placeWidget, updateWidget } from "./dashboards";
import { listVersions, restoreVersion } from "./version-history";
import { db } from "./db";
import { makeDeckFromWidget, addWidgetToMadeDeck } from "./deck-write";
import { RevealNeedsConfirm, revealAsk } from "./reveal-consent";
import { share, shareWithGroup } from "./sharing";
import { createGroup, setGroupMember } from "./team";
import { createDeck, saveDeck } from "./decks";
import { getMetrics } from "./workspace-data";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
type W = Awaited<ReturnType<typeof ws>>;
const sees = async (w: W, p: string, id: number) => (await visibleMetricIds(w.id, p, await getMetrics(w.id))).has(id);

/** Sara owns a dashboard, Ben edits it, Gus (a Guest) views it. */
async function board() {
  const w = await ws(); const sara = await w.person("member"); const ben = await w.person("member"); const gus = await w.person("guest");
  const d = await createDashboard(w.actor(sara, "member"), "Board");
  await share(w.actor(sara, "member"), "dashboard", d, ben, "editor");
  await share(w.actor(sara, "member"), "dashboard", d, gus, "viewer");
  return { w, sara, ben, gus, d };
}

describe("owner sees what is on their dashboard", () => {
  it("the owner of a dashboard sees its Metrics, and a Metric nobody put there stays hidden", async () => {
    const { w, sara, ben, d } = await board();
    const m = await w.metric(ben); const other = await w.metric(ben);
    expect(await sees(w, sara, m.id)).toBe(false);
    await placeWidget(w.actor(ben, "member"), d, { type: "metric", id: m.id }, undefined, { confirmReveal: true });
    expect(await sees(w, sara, m.id)).toBe(true);
    expect(await sees(w, sara, other.id)).toBe(false);
  });
});

describe("the Editor confirms before revealing a Metric", () => {
  it("refuses without confirmReveal, naming only a count, and succeeds with it", async () => {
    const { w, sara, ben, gus, d } = await board();
    const m = await w.metric(ben);
    const err = await placeWidget(w.actor(ben, "member"), d, { type: "metric", id: m.id }).catch((e) => e);
    expect(err).toBeInstanceOf(RevealNeedsConfirm);
    expect(err.message).toMatch(/^2 people/);
    expect(err.message).not.toContain(sara);
    expect(await sees(w, gus, m.id)).toBe(false);
    // The Editor's own screen may name people the Editor may see; a Guest is counted.
    const ask = await revealAsk(w.actor(ben, "member"), err);
    expect(ask.count).toBe(2);
    expect(ask.guests).toBe(1);
    await placeWidget(w.actor(ben, "member"), d, { type: "metric", id: m.id }, undefined, { confirmReveal: true });
    expect(await sees(w, gus, m.id)).toBe(true);
  });

  it("asks nothing when nobody newly sees the Metric", async () => {
    const { w, sara, ben, gus, d } = await board();
    const m = await w.metric(ben); await w.share(m.id, sara); await w.share(m.id, gus);
    await expect(placeWidget(w.actor(ben, "member"), d, { type: "metric", id: m.id })).resolves.toBeDefined();
  });

  it("asks nothing on a dashboard nobody else sees", async () => {
    const w = await ws(); const ben = await w.person("member"); const m = await w.metric(ben);
    const d = await createDashboard(w.actor(ben, "member"), "Mine");
    await expect(placeWidget(w.actor(ben, "member"), d, { type: "metric", id: m.id })).resolves.toBeDefined();
  });

  it("does not let a Metric of another Workspace be attached", async () => {
    const { w, ben, d } = await board();
    const o = await ws("Other"); const theirs = await o.metric(await o.person("owner"));
    await expect(placeWidget(w.actor(ben, "member"), d, { type: "metric", id: theirs.id }, undefined, { confirmReveal: true })).rejects.toThrow();
  });
});

describe("every other way of drawing a Metric asks as well", () => {
  it("changing a widget to draw another Metric asks, and succeeds when confirmed", async () => {
    const { w, ben, d } = await board();
    const a = await w.metric(ben); const b = await w.metric(ben);
    await w.share(a.id, (await db().from("shares").select("user_id").eq("object_id", d).eq("object_type", "dashboard").eq("role", "viewer")).data![0].user_id as string);
    await placeWidget(w.actor(ben, "member"), d, { type: "metric", id: a.id }, undefined, { confirmReveal: true });
    const wid = ((await db().from("widgets").select("id").eq("dashboard_id", d).single()).data as { id: number }).id;
    await expect(updateWidget(w.actor(ben, "member"), wid, { metricIds: [b.id] })).rejects.toBeInstanceOf(RevealNeedsConfirm);
    await updateWidget(w.actor(ben, "member"), wid, { metricIds: [b.id] }, { confirmReveal: true });
  });

  it("restoring a widget Version that brings a Metric back asks, and succeeds when confirmed", async () => {
    const { w, ben, d } = await board();
    const a = await w.metric(ben); const b = await w.metric(ben);
    await placeWidget(w.actor(ben, "member"), d, { type: "metric", id: a.id }, undefined, { confirmReveal: true });
    const wid = ((await db().from("widgets").select("id").eq("dashboard_id", d).single()).data as { id: number }).id;
    await updateWidget(w.actor(ben, "member"), wid, { metricIds: [b.id] }, { confirmReveal: true });
    const versions = (await listVersions(w.actor(ben, "member"), "widget", wid)).versions;
    // Every Version brings back Metric a or b; those showing a are refused until confirmed.
    const withA = [];
    for (const v of versions) { try { await restoreVersion(w.actor(ben, "member"), v.id); } catch (e) { if (e instanceof RevealNeedsConfirm) withA.push(v); else throw e; } }
    expect(withA.length).toBeGreaterThan(0);
    await restoreVersion(w.actor(ben, "member"), withA[0].id, undefined, { confirmReveal: true });
  });

  it("adding a slide to a shared deck asks", async () => {
    const w = await ws(); const sara = await w.person("member"); const ben = await w.person("member");
    const m = await w.metric(sara);
    const d = await createDashboard(w.actor(sara, "member"), "Mine");
    await placeWidget(w.actor(sara, "member"), d, { type: "metric", id: m.id });
    const wid = ((await db().from("widgets").select("id").eq("dashboard_id", d).single()).data as { id: number }).id;
    const deck = await makeDeckFromWidget(w.actor(sara, "member"), wid);
    await w.share(m.id, ben);
    await share(w.actor(sara, "member"), "deck", deck, ben, "viewer");
    // Ben already sees the Metric: nothing new, nothing to confirm.
    await addWidgetToMadeDeck(w.actor(sara, "member"), deck, wid);
    const m2 = await w.metric(sara);
    await placeWidget(w.actor(sara, "member"), d, { type: "metric", id: m2.id });
    const wid2 = ((await db().from("widgets").select("id").eq("dashboard_id", d).order("id", { ascending: false }).limit(1).single()).data as { id: number }).id;
    await expect(addWidgetToMadeDeck(w.actor(sara, "member"), deck, wid2)).rejects.toBeInstanceOf(RevealNeedsConfirm);
    await addWidgetToMadeDeck(w.actor(sara, "member"), deck, wid2, { confirmReveal: true });
  });
});

describe("who is asked about, and who is told (#2949)", () => {
  it("saving a shared deck that draws a new Metric asks, and succeeds when confirmed", async () => {
    const w = await ws(); const sara = await w.person("member"); const ben = await w.person("member");
    const m = await w.metric(sara);
    const deck = await createDeck(w.actor(sara, "member"), "Board");
    await share(w.actor(sara, "member"), "deck", deck, ben, "viewer");
    const doc = { store: { "shape:1": { type: "ziffr-widget", props: { metricIds: [m.id], settings: "{}" } } } };
    await expect(saveDeck(w.actor(sara, "member"), deck, doc)).rejects.toBeInstanceOf(RevealNeedsConfirm);
    await saveDeck(w.actor(sara, "member"), deck, doc, { confirmReveal: true });
    expect(await sees(w, ben, m.id)).toBe(true);
  });

  it("a Group the dashboard is shared with counts as its members", async () => {
    const { w, sara, ben, d } = await board();
    const kim = await w.person("member"); const lou = await w.person("member");
    const g = await createGroup(w.actor(sara, "admin"), "Ops");
    await setGroupMember(w.actor(sara, "admin"), g, kim, true);
    await setGroupMember(w.actor(sara, "admin"), g, lou, true);
    await shareWithGroup(w.actor(sara, "member"), "dashboard", d, g, "viewer");
    const m = await w.metric(ben);
    const err = await placeWidget(w.actor(ben, "member"), d, { type: "metric", id: m.id }).catch((e) => e);
    expect(err).toBeInstanceOf(RevealNeedsConfirm);
    expect(err.people).toEqual(expect.arrayContaining([kim, lou, sara]));
  });

  it("a Guest who asks is told a count and no names", async () => {
    const { w, ben, gus, d } = await board();
    const m = await w.metric(ben);
    const err = await placeWidget(w.actor(ben, "member"), d, { type: "metric", id: m.id }).catch((e) => e);
    const ask = await revealAsk(w.actor(gus, "guest"), err);
    expect(ask.count).toBe(2);
    // The Guest sees only themselves: no other person's name leaves with the count.
    expect(ask.names.length).toBeLessThanOrEqual(1);
    expect(ask.owner).toBeNull();
  });
});

describe("a confirmation bound to the count the person saw", () => {
  it("accepts it while the count is the same, refuses it once more people would see the Metric", async () => {
    const { w, ben, d } = await board();
    const m = await w.metric(ben);
    const ben2 = w.actor(ben, "member");
    // Two people (Sara, Gus) would see it: a yes for 2 holds, a yes for 1 is stale.
    await expect(placeWidget(ben2, d, { type: "metric", id: m.id }, undefined, { confirmReveal: true, expectedCount: 1 })).rejects.toBeInstanceOf(RevealNeedsConfirm);
    await expect(placeWidget(ben2, d, { type: "metric", id: m.id }, undefined, { confirmReveal: true, expectedCount: 2 })).resolves.toBeDefined();
  });
});

describe("the Key and template paths", () => {
  it("applyTemplate asks, and goes through when confirmed", async () => {
    const { w, ben, d } = await board();
    const a = await w.metric(ben); const b = await w.metric(ben);
    await placeWidget(w.actor(ben, "member"), d, { type: "metric", id: a.id }, undefined, { confirmReveal: true });
    const wid = ((await db().from("widgets").select("id").eq("dashboard_id", d).single()).data as { id: number }).id;
    const t = await db().from("team_templates").insert({ workspace_id: w.id, owner_id: ben, kind: "widget", name: "T", description: "", view: "number", slots: [{ label: "The number", multiple: false }], body: { metricSlots: [0], settings: {} }, w: 3, h: 4 }).select("id").single();
    if (t.error) throw new Error(t.error.message);
    await expect(applyTemplate(w.actor(ben, "member"), wid, t.data!.id as number, [[b.id]])).rejects.toBeInstanceOf(RevealNeedsConfirm);
    await applyTemplate(w.actor(ben, "member"), wid, t.data!.id as number, [[b.id]], { confirmReveal: true });
  });

  it("updateWidgetWithKey asks without confirmReveal and goes through with it", async () => {
    const { w, ben, d } = await board();
    const a = await w.metric(ben); const b = await w.metric(ben);
    const { secret } = await createAccessKey(w.actor(ben, "member"), { name: "Assistant", scopes: ["dashboards:read", "dashboards:write", "metrics:read"], expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
    const key = (await actorForKey(secret)) as import("./actor").KeyActor;
    const first = await addWidgetWithKey(key, d, { view: "number", metrics: [a.slug], confirmReveal: true });
    await expect(updateWidgetWithKey(key, d, first.id, { metrics: [b.slug] })).rejects.toBeInstanceOf(RevealNeedsConfirm);
    await expect(updateWidgetWithKey(key, d, first.id, { metrics: [b.slug], confirmReveal: true })).resolves.toBeDefined();
  });
});
