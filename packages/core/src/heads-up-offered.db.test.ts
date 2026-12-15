// Heads-ups on an Offered Metric against the real database (spec 0088 ticket 10, #1999; GLOSSARY: Heads-up, Offer, Offered Metric):
// the target's scan pairs an Offered Metric with the target's own, the database refuses any other foreign pair, the pairs go with the
// Offer (purged) or are only hidden while the cause can pass, and who is told: a member, a key only with the beyond switch, never a Guest.
import { setHeadsUpSettings } from "./heads-up-state";
import { deliverHeadsUpsTo } from "./heads-up-delivery";
import { archivedMetricHolds } from "./internal/delivery-send";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";
import { db } from "./db";
import { markNotUseful, muteMetric, mutedMetrics, myHeadsUps } from "./heads-up-state";
import { listHeadsUps, resetHeadsUpBudget, scanWorkspace } from "./heads-ups";
import { organisationIdOf, workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const gate = async (on: boolean) => { if (on) await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" })); else await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); };
beforeEach(async () => { resetHeadsUpBudget(); await gate(true); });
afterEach(async () => { await gate(false); for (const c of cleanups.splice(0).reverse()) await c(); });

// Deterministic walks: the source's Visits and the target's Revenue move together a month apart.
const normals = (state: number) => {
  let a = state;
  const r = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
};
const month = (k: number) => new Date(Date.UTC(2024, k, 1)).toISOString().slice(0, 10);
const levels = (changes: number[]) => { let v = 100; return changes.map((d) => Math.round((v += d) * 100) / 100); };
const TODAY = "2026-07-15";
const SECRET = "Inside words about the zebra herd";

async function setup() {
  const src = await workspace("Source dept");
  cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner");
  const z = normals(11);
  const base = Array.from({ length: 30 }, z);
  const z2 = normals(12);
  const follows = base.map((_, t) => (t >= 1 ? base[t - 1] : z2()) + 0.2 * z2());
  const visits = await src.metric(owner, { name: "Visits", description: SECRET });
  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: await organisationIdOf(src.id), accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const person = async (role: Actor["role"]) => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: target, user_id: id, role }));
    return id;
  };
  const tOwner = await person("owner");
  const guest = await person("guest");
  const slug = () => `m-${randomUUID().slice(0, 8)}`;
  const own = (await must(db().from("metrics").insert({ slug: slug(), name: "Revenue", owner_id: tOwner, workspace_id: target, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["api"] }).select("id").single())) as { id: number };
  const put = async (ws: string, metric: number, values: number[]) => { await must(db().from("observations").insert(values.map((value, k) => ({ metric_id: metric, period_start: month(k), value, source: "api", workspace_id: ws })))); };
  await put(src.id, visits.id, levels(base));
  await put(target, own.id, levels(follows));
  const actor = (id: string, role: Actor["role"] = "owner"): Actor => ({ personId: id, workspaceId: target, role });
  const offer = async (over: Record<string, unknown> = {}) => must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: visits.id, created_by: owner, ...over }).select("*").single());
  const scan = () => scanWorkspace(target, new Date().toISOString(), TODAY);
  const rows = async () => (await must(db().from("heads_up_pairs").select("*").eq("workspace_id", target))) as Record<string, unknown>[];
  const offeredRows = async () => (await rows()).filter((r) => r.source_workspace_id !== null);
  const told = async (who: Actor, audience?: "member" | "beyond" | "none") => (await listHeadsUps(who, { audience })).filter((h) => h.metrics.includes(visits.id));
  return { src, owner, visits, target, tOwner, guest, own, actor, offer, scan, rows, offeredRows, told, mine: actor(tOwner), person };
}
type S = Awaited<ReturnType<typeof setup>>;
const pair = (s: S, over: Record<string, unknown> = {}) => ({ workspace_id: s.target, metric_a: Math.min(s.own.id, s.visits.id), metric_b: Math.max(s.own.id, s.visits.id), source_workspace_id: s.src.id, span: "month", through: "2026-06-01", n: 20, n_eff: 15, tries: 1, n_first: 10, n_second: 10, r: 0.9, p: 0.01, p_delays: 0.01, lag: 1, meets: true, scanned_at: new Date().toISOString(), ...over });

describe("the scan and who is told", () => {
  it("pairs an Offered Metric with the target's own, recording where it lives; a member is told, with the Offered Metric's name and nothing of its source", async () => {
    const s = await setup(); await s.offer();
    const result = await s.scan();
    expect(result.metrics).toBe(2);
    const stored = await s.offeredRows();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ source_workspace_id: s.src.id });
    const heads = await s.told(s.mine, "member");
    expect(heads.length).toBeGreaterThan(0);
    expect(JSON.stringify(heads) + JSON.stringify(stored)).not.toContain(SECRET);
    expect(JSON.stringify(heads)).not.toContain(s.src.id);
  });

  it("tells no one without an audience, a Guest never, and nothing at all with the gate off", async () => {
    const s = await setup(); await s.offer(); await s.scan();
    expect((await s.told(s.mine, "member")).length).toBeGreaterThan(0); // the control: it is there to be told
    expect(await s.told(s.mine)).toEqual([]);
    expect(await s.told(s.mine, "none")).toEqual([]);
    expect(await s.told(s.actor(s.guest, "guest"), "member")).toEqual([]);
    await gate(false);
    expect(await s.told(s.mine, "member")).toEqual([]);
    await s.scan(); // the scan at the gate off leaves no Offered Metric in its pairs
    expect(await s.offeredRows()).toEqual([]);
  });

  it("tells a key only with the beyond switch on, and then only the Metrics' names", async () => {
    const s = await setup(); await s.offer(); await s.scan();
    expect(await s.told(s.mine, "beyond")).toEqual([]);
    await must(db().from("offers").update({ beyond_members: true }).eq("metric_id", s.visits.id));
    const heads = await s.told(s.mine, "beyond");
    expect(heads.length).toBeGreaterThan(0);
    expect(JSON.stringify(heads)).not.toContain(SECRET);
    await must(db().from("offers").update({ beyond_members: false }).eq("metric_id", s.visits.id));
    expect(await s.told(s.mine, "beyond")).toEqual([]);
  });
});

describe("a message", () => {
  it("is made for a member, never for a Guest, and does not leave once the Offer is withdrawn", async () => {
    const s = await setup(); await s.offer(); await s.scan();
    await setHeadsUpSettings(s.mine, { byMessage: true });
    await setHeadsUpSettings(s.actor(s.guest, "guest"), { byMessage: true });
    expect(await deliverHeadsUpsTo(s.target, s.guest)).toBe(0);
    expect(await deliverHeadsUpsTo(s.target, s.tOwner)).toBeGreaterThan(0);
    const sent = (await must(db().from("deliveries").select("*").eq("workspace_id", s.target).eq("kind", "heads_up")))![0] as unknown as Parameters<typeof archivedMetricHolds>[0] & { id: number };
    expect(await archivedMetricHolds(sent)).toBeNull();
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.visits.id));
    expect(await archivedMetricHolds(sent)).toBe("Not sent.");
    await must(db().from("deliveries").update({ mail_state: "failed" }).eq("id", sent.id)); // the trigger lets it be marked
  });
});

describe("what the database refuses", () => {
  it("refuses a foreign pair without a live Offer, then takes it with one", async () => {
    const s = await setup();
    const refusal = async () => (await db().from("heads_up_pairs").insert(pair(s))).error;
    expect((await refusal())?.message).toContain("No live Offer");
    await s.offer();
    expect(await refusal()).toBeNull();
    expect(await s.offeredRows()).toHaveLength(1);
  });

  it("refuses a pair of two foreign Metrics, a pair naming another source, and an Offered pair moved", async () => {
    const s = await setup(); await s.offer();
    const other = await workspace("Other dept"); cleanups.push(other.cleanup);
    const stranger = await other.metric(await other.person("owner"), { name: "Stranger" });
    expect((await db().from("heads_up_pairs").insert(pair(s, { metric_a: Math.min(s.visits.id, stranger.id), metric_b: Math.max(s.visits.id, stranger.id) }))).error?.message).toContain("one Metric of its own");
    expect((await db().from("heads_up_pairs").insert(pair(s, { source_workspace_id: other.id }))).error?.message).toContain("No live Offer");
    expect((await db().from("heads_up_pairs").insert(pair(s))).error).toBeNull();
    const moved = await db().from("heads_up_pairs").update({ source_workspace_id: null }).eq("workspace_id", s.target);
    expect(moved.error?.message).toContain("never moved");
    const plain = await db().from("heads_up_pairs").insert(pair(s, { source_workspace_id: null }));
    expect(plain.error?.message).toContain("must belong to its Workspace");
  });

  it("refuses an Offered pair when the target stopped accepting Offers or the Metric is archived", async () => {
    const s = await setup(); await s.offer();
    await archive(s, true);
    expect((await db().from("heads_up_pairs").insert(pair(s))).error?.message).toContain("No live Offer");
    await archive(s, false);
    await must(db().from("workspaces").update({ accepts_offers: false }).eq("id", s.target));
    expect((await db().from("heads_up_pairs").insert(pair(s))).error?.message).toContain("No live Offer");
  });
});

const archive = async (s: S, on: boolean) => { await must(db().from("metrics").update({ archived_at: on ? new Date().toISOString() : null }).eq("id", s.visits.id)); };

describe("when the Offer ends", () => {
  it("purges the pairs at once when the Offer is withdrawn, and does not tell them", async () => {
    const s = await setup(); await s.offer(); await s.scan();
    expect(await s.offeredRows()).toHaveLength(1);
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.visits.id));
    expect(await s.offeredRows()).toEqual([]);
    expect(await s.told(s.mine, "member")).toEqual([]);
  });

  it("purges when the Offer row is removed, when the target stops accepting, and when the Metric is deleted", async () => {
    const s = await setup(); await s.offer(); await s.scan();
    await must(db().from("offers").delete().eq("metric_id", s.visits.id));
    expect(await s.offeredRows()).toEqual([]);
    await s.offer(); await s.scan();
    expect(await s.offeredRows()).toHaveLength(1);
    await must(db().from("workspaces").update({ accepts_offers: false }).eq("id", s.target));
    expect(await s.offeredRows()).toEqual([]);
    await must(db().from("workspaces").update({ accepts_offers: true }).eq("id", s.target));
    await s.scan(); // switched back on with the Offer row still live (the plain update does not withdraw it): the next scan pairs again
    expect(await s.offeredRows()).toHaveLength(1);
    const t = await setup(); await t.offer(); await t.scan();
    expect(await t.offeredRows()).toHaveLength(1);
    await must(db().from("metrics").delete().eq("id", t.visits.id));
    expect(await t.offeredRows()).toEqual([]);
  });

  it("only hides an archived Metric's pairs, and shows them again when it is back; a scan in between keeps them", async () => {
    const s = await setup(); await s.offer(); await s.scan();
    expect((await s.told(s.mine, "member")).length).toBeGreaterThan(0);
    await archive(s, true);
    expect(await s.told(s.mine, "member")).toEqual([]);
    expect(await s.offeredRows()).toHaveLength(1);
    await s.scan();
    expect(await s.offeredRows()).toHaveLength(1);
    await archive(s, false);
    expect((await s.told(s.mine, "member")).length).toBeGreaterThan(0);
  });

  it("hides at read time a pair whose Offer is not served now (the maker is gone), and a scan keeps it", async () => {
    // The Offer's maker was erased (created_by null): the Offer stands as a row but is not served, so its pair is not told. That can pass (a hide, not an end), so a scan keeps the pair.
    const s = await setup(); await s.offer(); await s.scan();
    expect((await s.told(s.mine, "member")).length).toBeGreaterThan(0);
    await must(db().from("offers").update({ created_by: null }).eq("metric_id", s.visits.id).eq("target_workspace_id", s.target));
    expect(await s.told(s.mine, "member")).toEqual([]);
    expect(await s.offeredRows()).toHaveLength(1); // hidden by the read, not removed
    await s.scan();
    expect(await s.offeredRows()).toHaveLength(1); // a hide is not an end: kept
    expect(await s.told(s.mine, "member")).toEqual([]); // still hidden after the scan
  });
});

describe("Not useful and Mute", () => {
  it("a member mutes an Offered Metric and marks its Heads-up Not useful; a Guest and a Metric not offered are refused alike", async () => {
    const s = await setup(); await s.offer(); await s.scan();
    const list = async () => (await myHeadsUps(s.mine, { audience: "member" })).items.filter((h) => h.metrics.includes(s.visits.id));
    const [head] = await list();
    const gone = "That Heads-up is not there any more.";
    await expect(muteMetric(s.actor(s.guest, "guest"), s.visits.id)).rejects.toThrow(gone);
    const unoffered = await s.src.metric(s.owner, { name: "Private" });
    await expect(muteMetric(s.mine, unoffered.id)).rejects.toThrow(gone);
    await markNotUseful(s.mine, head.key);
    expect((await list()).map((h) => h.key)).not.toContain(head.key);
    await muteMetric(s.mine, s.visits.id);
    expect(await list()).toEqual([]);
    expect(await mutedMetrics(s.mine)).toEqual([{ id: s.visits.id, name: "Visits (Source dept)" }]);
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.visits.id));
    expect(await mutedMetrics(s.mine)).toEqual([]);
    await expect(markNotUseful(s.mine, head.key)).rejects.toThrow(gone);
  });
});
