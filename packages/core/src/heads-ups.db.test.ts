// Heads-ups against the real database (spec 0041, ticket 13; GLOSSARY: Heads-up): the job fills the pair table once per Workspace
// and never for the demo; nothing but the core can read it; and what a person is told depends on the Metrics they may see and
// on nothing else: a person who sees A but not B is never given a Heads-up that names B or changes when B changes, the
// correction counts only their own pairs, a Metric hidden, archived or deleted after a scan is gone from the list the same day,
// and the sentences are the ones the pure rules write.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { createMetric } from "./metrics";
import { deliverHeadsUpsTo } from "./heads-up-delivery";
import { headsUpOnCanvas } from "./heads-up-canvas";
import { worthALook } from "./home-worth-a-look";
import { markNotUseful, muteMetric, setHeadsUpSettings } from "./heads-up-state";
import { opened } from "./test/db-fixtures";
import { headsUpJob, listHeadsUps, resetHeadsUpBudget, rowFromDb, rowsFromLists, scanWorkspace } from "./heads-ups";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";
import { getMetrics } from "./workspace-data";

const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => resetHeadsUpBudget());
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

// A capped Workspace's Heads-ups are worked out while they are read, by the Workspace's day. The tests that scan fixed
// data on a fixed day set this to that day; everywhere else it stays the real one.
const clock = vi.hoisted(() => ({ today: null as string | null }));
vi.mock("./workspace-clock", async (importOriginal) => {
  const real = await importOriginal<typeof import("./workspace-clock")>();
  return { ...real, workspaceToday: async (ws: string, now?: Date) => clock.today ?? real.workspaceToday(ws, now) };
});

/** A deterministic source of numbers in [0, 1). */
function rng(state: number) {
  let a = state;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const normals = (state: number) => { const r = rng(state); return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); };
const MONTHS = 30;
const TODAY = "2026-07-15";
const month = (k: number) => new Date(Date.UTC(2024, k, 1)).toISOString().slice(0, 10);
/** A random walk of 30 months as stored (two decimals). */
const walk = (seed: number) => { const z = normals(seed); let v = 100; return Array.from({ length: MONTHS }, () => Math.round((v += z()) * 100) / 100); };
/** Levels whose changes are the given changes. */
const levels = (changes: number[]) => { let v = 100; return changes.map((d) => Math.round((v += d) * 100) / 100); };
const changesOf = (seed: number, n = MONTHS) => { const z = normals(seed); return Array.from({ length: n }, z); };
/** y follows x by `lag` months with a little noise. */
const followed = (x: number[], lag: number, seed: number) => { const z = normals(seed); return x.map((_, t) => (t - lag >= 0 ? x[t - lag] : z()) + 0.2 * z()); };

/** A workspace of five Metrics: Visits and Revenue move together (Visits first, a month ahead), Cost moves with Visits at once, and Notes and Margin are noise;
 * three people: the Owner sees everything, Ben sees Visits and Notes (shared), Cleo sees Revenue and Notes. */
async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const [sara, ben, cleo] = [await w.person("owner"), await w.person("member"), await w.person("member")];
  const base = changesOf(11);
  const series = { visits: levels(base), revenue: levels(followed(base, 1, 12)), cost: levels(followed(base, 0, 13)), notes: walk(14), margin: walk(15) };
  const ids: Record<string, number> = {};
  for (const [name, values] of Object.entries(series)) {
    const m = await w.metric(sara, { name: name[0].toUpperCase() + name.slice(1) });
    ids[name] = m.id;
    const { error } = await db().from("observations").insert(values.map((value, k) => ({ metric_id: m.id, period_start: month(k), value, source: "api", workspace_id: w.id })));
    if (error) throw new Error(error.message);
  }
  const owner = w.actor(sara);
  const scan = async (at = new Date().toISOString()) => scanWorkspace(w.id, at, TODAY);
  const mine = (id: string) => w.actor(id, "member");
  return { w, sara, ben, cleo, ids, owner, scan, mine, series };
}
const series_of = (metricId: number, ws: string) => walk(77).map((value, k) => ({ metric_id: metricId, period_start: month(k), value, source: "api", workspace_id: ws }));
const names = (ups: { metrics: number[] }[], ids: Record<string, number>) => ups.map((u) => u.metrics.map((id) => Object.keys(ids).find((k) => ids[k] === id)));

describe("the job", () => {
  it("scans a Workspace into the pair table once, with every pair that can be compared and nothing else", async () => {
    const { w, ids, scan } = await setup();
    const result = await scan();
    expect(result).toEqual({ metrics: 5, pairs: 10, capped: false });
    const { data } = await db().from("heads_up_pairs").select("*").eq("workspace_id", w.id).order("metric_a").order("metric_b");
    expect(data).toHaveLength(10);
    for (const r of data!) {
      expect(r.metric_a).toBeLessThan(r.metric_b);
      expect(r.span).toBe("month");
      expect(r.through).toBe("2026-06-01");
      expect(r.n).toBeGreaterThanOrEqual(12);
      expect(Math.abs(r.r)).toBeLessThanOrEqual(1);
      expect(r.p).toBeGreaterThanOrEqual(r.p_delays);
    }
    const visitsRevenue = data!.find((r) => r.metric_a === Math.min(ids.visits, ids.revenue) && r.metric_b === Math.max(ids.visits, ids.revenue))!;
    expect(visitsRevenue.meets).toBe(true);
    expect(visitsRevenue.r).toBeGreaterThan(0.9);
    // Visits moves a month before Revenue: positive where Visits has the lower id (it was made first).
    expect(visitsRevenue.lag).toBe(ids.visits < ids.revenue ? 1 : -1);
    const noise = data!.find((r) => r.metric_a === ids.notes && r.metric_b === ids.margin)!;
    expect(noise.meets).toBe(false);
    // A second scan of the same data replaces the rows: no duplicates.
    await scan(new Date(Date.now() + 1000).toISOString());
    expect((await db().from("heads_up_pairs").select("metric_a", { count: "exact", head: true }).eq("workspace_id", w.id)).count).toBe(10);
  });

  it("claims a Workspace's scan for six hours, and never scans the demo", async () => {
    const { w, scan } = await setup();
    // The demo's reset looks at the demo itself (demo-reset.ts); the job never does, so it leaves whatever the reset wrote as it was.
    const demoRows = async () => ({
      scans: (await db().from("heads_up_scans").select("scanned_at").eq("workspace_id", DEMO_WORKSPACE_ID)).data,
      pairs: (await db().from("heads_up_pairs").select("metric_a", { count: "exact", head: true }).eq("workspace_id", DEMO_WORKSPACE_ID)).count,
    });
    const demoBefore = await demoRows();
    const claim = async () => (await db().rpc("claim_heads_up_scan", { p_ws: w.id })).data as string | null;
    const first = await claim();
    expect(first).not.toBeNull();
    expect(await claim()).toBeNull();
    await db().from("heads_up_scans").update({ scanned_at: new Date(Date.now() - 7 * 3_600_000).toISOString() }).eq("workspace_id", w.id);
    expect(await claim()).not.toBeNull();
    await scan();
    const job = await headsUpJob({ today: TODAY });
    expect(job.workspaces).toBeGreaterThanOrEqual(1);
    expect(job.skipped).toBeGreaterThanOrEqual(1);
    // The scan above was claimed a moment ago, so this call left the Workspace alone, and the demo's rows are as they were.
    expect(await demoRows()).toEqual(demoBefore);
  });

  it("leaves a Workspace that is still being imported alone", async () => {
    const { w } = await setup();
    await db().from("workspaces").update({ importing_at: new Date().toISOString() }).eq("id", w.id).throwOnError();
    await headsUpJob({ today: TODAY });
    expect((await db().from("heads_up_scans").select("scanned_at").eq("workspace_id", w.id)).data).toEqual([]);
  });

  it("scans a Workspace the job reaches, then leaves it alone for six hours, and drops rows older than 90 days", async () => {
    const { w } = await setup();
    const first = await headsUpJob({ today: TODAY });
    expect(first.scanned).toBeGreaterThanOrEqual(1);
    expect(first.failed).toBe(0);
    const count = async () => (await db().from("heads_up_pairs").select("metric_a", { count: "exact", head: true }).eq("workspace_id", w.id)).count;
    expect(await count()).toBe(10);
    const stamp = (await db().from("heads_up_scans").select("scanned_at").eq("workspace_id", w.id).single()).data!.scanned_at;
    await headsUpJob({ today: TODAY });
    expect((await db().from("heads_up_scans").select("scanned_at").eq("workspace_id", w.id).single()).data!.scanned_at).toBe(stamp);
    // A row no scan has refreshed for 100 days goes, while the Workspace's scan is not due.
    const one = (await db().from("heads_up_pairs").select("metric_a, metric_b").eq("workspace_id", w.id).order("metric_a").order("metric_b").limit(1).single()).data!;
    await db().from("heads_up_pairs").update({ scanned_at: new Date(Date.now() - 100 * 86_400_000).toISOString() }).eq("workspace_id", w.id).eq("metric_a", one.metric_a).eq("metric_b", one.metric_b);
    const expired = await headsUpJob({ today: TODAY });
    expect(expired.expired).toBeGreaterThanOrEqual(1);
    expect(await count()).toBeLessThanOrEqual(9);
  });

  it("looks at no more than the 200 most recently updated Metrics of a Workspace, and says it was capped; a call out of time leaves the rest for the next", async () => {
    const w = await workspace();
    cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const rows = Array.from({ length: 201 }, (_, i) => ({ slug: `cap-${i}`, name: `Cap ${i}`, owner_id: sara, workspace_id: w.id, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["api"] }));
    const { data: metrics, error } = await db().from("metrics").insert(rows).select("id, slug");
    if (error) throw new Error(error.message);
    const stale = metrics!.find((m) => m.slug === "cap-0")!;
    const values = metrics!.flatMap((m) => walk(Number(m.slug.slice(4)) + 500).slice(0, 14).map((value, k) => ({ metric_id: m.id, period_start: month(k), value, source: "api", workspace_id: w.id, created_at: m.id === stale.id ? "2020-01-01T00:00:00Z" : "2026-06-01T00:00:00Z" })));
    for (let i = 0; i < values.length; i += 500) {
      const { error: e } = await db().from("observations").insert(values.slice(i, i + 500));
      if (e) throw new Error(e.message);
    }
    const claimed = (await db().rpc("claim_heads_up_scan", { p_ws: w.id })).data as string;
    const result = await scanWorkspace(w.id, claimed, "2025-03-15");
    expect(result).toMatchObject({ metrics: 200, capped: true });
    // The Metric whose values were recorded longest ago is the one left out.
    const { data: pairs } = await db().from("heads_up_pairs").select("metric_a, metric_b").eq("workspace_id", w.id);
    expect(pairs!.length).toBeGreaterThan(10_000);
    expect(pairs!.some((r) => r.metric_a === stale.id || r.metric_b === stale.id)).toBe(false);
    expect((await db().from("heads_up_scans").select("metrics, capped").eq("workspace_id", w.id)).data).toEqual([{ metrics: 200, capped: true }]);
    // A call whose time is up starts nothing and says how many Workspaces wait.
    const out = await headsUpJob({ today: "2025-03-15", budgetMs: -1 });
    expect(out.scanned).toBe(0);
    expect(out.left).toBeGreaterThanOrEqual(1);
  }, 120_000);

  it("reads every period waiting for Approval, not only the first 1,000 rows", async () => {
    const { w, ids, scan, sara } = await setup();
    const last = await w.metric(sara, { name: "Last made" });
    await db().from("observations").insert(series_of(last.id, w.id));
    // 1,100 states on an older Metric at old dates, then the one that matters on the Metric with the highest id.
    await db().from("period_states").insert(Array.from({ length: 1100 }, (_, i) => ({ metric_id: ids.visits, period_start: new Date(Date.UTC(1990, 0, 1 + i)).toISOString().slice(0, 10), state: "approval", workspace_id: w.id })));
    await db().from("period_states").insert({ metric_id: last.id, period_start: month(MONTHS - 1), state: "approval", workspace_id: w.id });
    await scan();
    const row = (await db().from("heads_up_pairs").select("through").eq("workspace_id", w.id).eq("metric_a", ids.notes).eq("metric_b", last.id).single()).data!;
    expect(row.through).toBe("2026-05-01");
  }, 60_000);

  it("leaves a safe state when a scan is killed part-way: the old rows stand, the flag is not loosened, a reader is told what a safe read gives, and the next scan completes", async () => {
    const { w, ben, ids, scan } = await setup();
    await scan();
    await w.share(ids.visits, ben);
    await w.share(ids.revenue, ben);
    const before = JSON.stringify(await listHeadsUps(w.actor(ben, "member")));
    await expect(scanWorkspace(w.id, new Date(Date.now() + 4000).toISOString(), TODAY, { afterFlag: async () => { throw new Error("killed"); } })).rejects.toThrow("killed");
    expect(JSON.stringify(await listHeadsUps(w.actor(ben, "member")))).toBe(before);
    await expect(scanWorkspace(w.id, new Date(Date.now() + 6000).toISOString(), TODAY, { afterRows: async () => { throw new Error("killed"); } })).rejects.toThrow("killed");
    expect(JSON.stringify(await listHeadsUps(w.actor(ben, "member")))).toBe(before);
    expect(await scan(new Date(Date.now() + 8000).toISOString())).toMatchObject({ pairs: 10 });
  });

  it.each(["approval", "submitted"])("rests on no value whose period is in the state %s (not final, the rule Alerts read): the period is left out until it is final", async (state) => {
    const { w, ids, scan } = await setup();
    const through = async () => (await db().from("heads_up_pairs").select("through").eq("workspace_id", w.id).eq("metric_a", Math.min(ids.visits, ids.notes)).eq("metric_b", Math.max(ids.visits, ids.notes)).single()).data!.through;
    await scan();
    expect(await through()).toBe("2026-06-01");
    await db().from("period_states").insert({ metric_id: ids.visits, period_start: month(MONTHS - 1), state, workspace_id: w.id });
    await scan(new Date(Date.now() + 5000).toISOString());
    expect(await through()).toBe("2026-05-01");
    // A Derived Metric of Visits loses that period too.
    for (const final of ["locked", "asked"]) {
      await db().from("period_states").update({ state: final }).eq("metric_id", ids.visits).eq("period_start", month(MONTHS - 1));
      await scan(new Date(Date.now() + (final === "locked" ? 9000 : 13000)).toISOString());
      expect(await through(), final).toBe("2026-06-01");
    }
  });

  it("leaves out an archived Metric, takes a pair away that can no longer be compared, and never pairs a Derived Metric with what it is worked out from", async () => {
    const { w, sara, ids, scan, owner } = await setup();
    // Derived from Visits, and another derived from Visits too, and one derived from that: none of them pairs with Visits or with each other.
    const slug = async (id: number) => (await db().from("metrics").select("slug").eq("id", id).single()).data!.slug as string;
    const d1 = await w.metric(sara, { name: "Visits doubled", formula: `{${await slug(ids.visits)}}*2`, aggregation: "none" });
    const d2 = await w.metric(sara, { name: "Visits plus one", formula: `{${await slug(ids.visits)}}+1`, aggregation: "none" });
    const d3 = await w.metric(sara, { name: "Doubled plus one", formula: `{${await slug(d1.id)}}+1`, aggregation: "none" });
    await scan();
    const pairs = async () => ((await db().from("heads_up_pairs").select("metric_a, metric_b").eq("workspace_id", w.id)).data ?? []).map((r) => [r.metric_a as number, r.metric_b as number]);
    const has = (a: number, b: number) => pairs().then((all) => all.some(([x, y]) => (x === a && y === b) || (x === b && y === a)));
    // The table holds every pair (who is related is decided per person); the Owner's list leaves the related ones out.
    expect(await has(d1.id, ids.visits)).toBe(true);
    // No Heads-up pairs two of Visits and the three Derived Metrics (they all come from Visits); a Derived Metric still pairs with others.
    const family = new Set([ids.visits, d1.id, d2.id, d3.id]);
    for (const h of await listHeadsUps(owner)) expect(h.metrics.every((id) => family.has(id)), `${h.metrics}`).toBe(false);
    expect(await has(d1.id, ids.notes)).toBe(true);
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", ids.notes);
    await scan(new Date(Date.now() + 2000).toISOString());
    expect((await pairs()).some(([a, b]) => a === ids.notes || b === ids.notes)).toBe(false);
  });
});

describe("what a person is told", () => {
  it("is the Heads-up of the pair, in the leader's order, for a person who sees both Metrics", async () => {
    const { w, ben, ids, scan } = await setup();
    await scan();
        await w.share(ids.visits, ben);
    await w.share(ids.revenue, ben);
    const ups = await listHeadsUps(w.actor(ben, "member"));
    expect(ups).toHaveLength(1);
    expect(ups[0].takeaway.sentence).toBe("Visits and Revenue have started moving together: when Visits rises, Revenue follows 1 month later (strong, over 28 months).");
    expect(ups[0].takeaway.footer).toBe("This shows what has gone together, not what caused what.");
    expect(ups[0].kind).toBe("moving-together");
    // Pairs looked at: the two Metrics Ben sees have one pair between them.
    expect(ups[0].takeaway.numbers.find((n) => n.label === "Pairs of Metrics looked at")!.text).toBe("1");
  });

  it("names no Metric the person may not see, and none that is not in their own pairs: A without B gets nothing about B", async () => {
    const { w, owner, ben, ids, scan } = await setup();
    await scan();
    // Ben sees Visits and Notes only. Revenue and Cost (which move with Visits) are hidden from him.
    await w.share(ids.visits, ben);
    await w.share(ids.notes, ben);
    const mine = await listHeadsUps(w.actor(ben, "member"));
    expect(mine).toEqual([]);
    const owners = await listHeadsUps(owner);
    expect(names(owners, ids).map((p) => [...p].sort().join("+")).sort()).toEqual(["cost+revenue", "cost+visits", "revenue+visits"]);
    expect(JSON.stringify(mine)).not.toMatch(/Revenue|Cost|Margin/);
  });

  it("does not depend on a Metric the person may not see: rewrite the hidden Metrics' values, scan again, and their Heads-ups are the same to the byte", async () => {
    const { w, ben, ids, scan, series } = await setup();
    // Ben sees Visits, Revenue and Notes; Cost and Margin are hidden. Visits and Revenue move together.
    for (const k of ["visits", "revenue", "notes"] as const) await w.share(ids[k], ben);
    await scan();
    const before = await listHeadsUps(w.actor(ben, "member"));
    expect(before.map((h) => h.key)).toHaveLength(1);
    // Cost becomes noise and Margin follows Visits closely: very different hidden Metrics, and a pair of them that matters to the Owner.
    const rewrite = async (id: number, values: number[]) => { for (let k = 0; k < values.length; k++) await db().from("observations").update({ value: values[k] }).eq("metric_id", id).eq("period_start", month(k)); };
    await rewrite(ids.cost, walk(99));
    await rewrite(ids.margin, series.visits.map((v) => v * 1.5));
    await scan(new Date(Date.now() + 3000).toISOString());
    const after = await listHeadsUps(w.actor(ben, "member"));
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
    // The Owner's list did change, so the rewrite was visible to someone.
    const owner = await listHeadsUps(w.actor((await db().from("memberships").select("user_id").eq("workspace_id", w.id).eq("role", "owner").single()).data!.user_id as string));
    expect(names(owner, ids).some((p) => p.includes("margin"))).toBe(true);
  });

  it("counts only the person's own pairs in the correction, and gives the Owner their own count", async () => {
    const { w, owner, ben, ids, scan } = await setup();
    await scan();
    for (const k of ["visits", "revenue"] as const) await w.share(ids[k], ben);
    const [bens, owners] = [await listHeadsUps(w.actor(ben, "member")), await listHeadsUps(owner)];
    const looked = (ups: typeof bens) => ups[0].takeaway.numbers.find((n) => n.label === "Pairs of Metrics looked at")!.text;
    expect(looked(bens)).toBe("1");
    expect(looked(owners)).toBe("10");
  });

  it("is gone the same day when a Metric is hidden, archived or deleted, without a new scan", async () => {
    const { w, ben, ids, scan } = await setup();
    await scan();
    await w.share(ids.visits, ben);
    await w.share(ids.revenue, ben);
    const ask = async () => (await listHeadsUps(w.actor(ben, "member"))).length;
    expect(await ask()).toBe(1);
    await w.unshare(ids.revenue, ben);
    expect(await ask()).toBe(0);
    await w.share(ids.revenue, ben);
    expect(await ask()).toBe(1);
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", ids.revenue);
    expect(await ask()).toBe(0);
    await db().from("metrics").update({ archived_at: null }).eq("id", ids.revenue);
    expect(await ask()).toBe(1);
    // Deleted: the rows go with the Metric.
    await db().from("metrics").delete().eq("id", ids.revenue);
    expect(await ask()).toBe(0);
    expect((await db().from("heads_up_pairs").select("metric_a", { count: "exact", head: true }).or(`metric_a.eq.${ids.revenue},metric_b.eq.${ids.revenue}`)).count).toBe(0);
  });

  it("is what a Token gives sight of: a Submitter who may submit to a Metric sees the Heads-ups of the pairs that include it", async () => {
    const { w, ben, cleo, ids, scan } = await setup();
    await scan();
    await w.share(ids.visits, ben);
    expect(await listHeadsUps(w.actor(ben, "member"))).toEqual([]);
    await w.token(ids.revenue, ben);
    expect((await listHeadsUps(w.actor(ben, "member"))).map((h) => h.key)).toHaveLength(1);
    expect(await listHeadsUps(w.actor(cleo, "member"))).toEqual([]);
  });

  it("is nothing for a person who sees fewer than two Metrics, and nothing from another Workspace", async () => {
    const { w, ben, ids, scan } = await setup();
    await scan();
    await w.share(ids.visits, ben);
    expect(await listHeadsUps(w.actor(ben, "member"))).toEqual([]);
    const other = await workspace();
    cleanups.push(other.cleanup);
    const zoe = await other.person("owner");
    expect(await listHeadsUps(other.actor(zoe))).toEqual([]);
  });

  it("is quiet where nothing stands out: two Metrics of noise give an empty list", async () => {
    const w = await workspace();
    cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    for (const seed of [201, 202]) {
      const m = await w.metric(sara, { name: `Noise ${seed}` });
      await db().from("observations").insert(walk(seed).map((value, k) => ({ metric_id: m.id, period_start: month(k), value, source: "api", workspace_id: w.id })));
    }
    await scanWorkspace(w.id, new Date().toISOString(), TODAY);
    expect(await listHeadsUps(w.actor(sara))).toEqual([]);
  });
});

describe("what is scanned does not depend on Metrics a person may not see", () => {
  beforeEach(() => { clock.today = TODAY; });
  afterEach(() => { clock.today = null; });
  /** A workspace with Visits, Revenue and Notes (seen by Ben), and `extra` more Metrics he may not see, made after and so more recently updated. */
  async function withHidden(extra: number) {
    const w = await workspace();
    cleanups.push(w.cleanup);
    const [sara, ben] = [await w.person("owner"), await w.person("member")];
    const base = changesOf(11);
    const mine = { visits: levels(base), revenue: levels(followed(base, 1, 12)), notes: walk(14) };
    const ids: Record<string, number> = {};
    for (const [name, values] of Object.entries(mine)) {
      const m = await w.metric(sara, { name: name[0].toUpperCase() + name.slice(1) });
      ids[name] = m.id;
      await db().from("observations").insert(values.map((value, k) => ({ metric_id: m.id, period_start: month(k), value, source: "api", workspace_id: w.id, created_at: "2026-01-01T00:00:00Z" })));
      await w.share(m.id, ben);
    }
    if (extra > 0) {
      const rows = Array.from({ length: extra }, (_, i) => ({ slug: `hid-${i}`, name: `Hidden ${i}`, owner_id: sara, workspace_id: w.id, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["api"] }));
      const { data } = await db().from("metrics").insert(rows).select("id, slug");
      const values = data!.flatMap((m) => walk(Number(m.slug.slice(4)) + 700).map((value, k) => ({ metric_id: m.id, period_start: month(k), value, source: "api", workspace_id: w.id, created_at: "2026-06-01T00:00:00Z" })));
      for (let i = 0; i < values.length; i += 500) await db().from("observations").insert(values.slice(i, i + 500));
    }
    const claimed = (await db().rpc("claim_heads_up_scan", { p_ws: w.id })).data as string;
    await scanWorkspace(w.id, claimed, TODAY);
    return { w, ben, ids };
  }
  /** What Ben is told, without anything that is an id of this Workspace. */
  const told = async (w: Awaited<ReturnType<typeof withHidden>>) => (await listHeadsUps(w.w.actor(w.ben, "member"))).map((h) => ({ kind: h.kind, span: h.span, through: h.through, rank: h.rank, takeaway: h.takeaway }));

  it("gives the same Heads-ups, in the same order, counts and words, with 250 hidden Metrics that push his out of the Workspace's scan", async () => {
    const [alone, crowded] = [await withHidden(0), await withHidden(250)];
    expect((await db().from("heads_up_scans").select("capped").eq("workspace_id", crowded.w.id).single()).data!.capped).toBe(true);
    const [a, b] = [await told(alone), await told(crowded)];
    expect(a).toHaveLength(1);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  }, 180_000);

  it("never lets a reader see rows and flag that disagree: a scan interrupted after the flag, and after the rows, gives what a scan of the person's own Metrics gives, in both directions of the cap", async () => {
    const crowded = await withHidden(250);
    const alone = await told(await withHidden(0));
    const hiddenIds = (await db().from("metrics").select("id").eq("workspace_id", crowded.w.id).like("slug", "hid-%")).data!.map((m) => m.id as number);
    const seenAt: string[] = [];
    const reader = (label: string) => async () => { seenAt.push(label); expect(JSON.stringify(await told(crowded)), label).toBe(JSON.stringify(alone)); };
    const rescan = async (at: number, label: string) => scanWorkspace(crowded.w.id, new Date(Date.now() + at).toISOString(), TODAY, { afterFlag: reader(`${label}: after the flag`), afterRows: reader(`${label}: after the rows`) });
    const flag = async () => (await db().from("heads_up_scans").select("capped").eq("workspace_id", crowded.w.id).single()).data!.capped;
    expect(await flag()).toBe(true);
    // Capped to not capped: the flag stays true until the rows are done.
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).in("id", hiddenIds);
    await rescan(10_000, "true to false");
    expect(await flag()).toBe(false);
    expect(JSON.stringify(await told(crowded))).toBe(JSON.stringify(alone));
    // Not capped to capped: the flag is true before any row changes.
    await db().from("metrics").update({ archived_at: null }).in("id", hiddenIds);
    await rescan(20_000, "false to true");
    expect(await flag()).toBe(true);
    expect(seenAt).toHaveLength(4);
  }, 300_000);

  it("leaves a pair out as related only through Metrics the person sees: two Derived Metrics whose formulas name the same Metric are related whether or not the person sees it", async () => {
    const w = await workspace();
    cleanups.push(w.cleanup);
    const [sara, ben] = [await w.person("owner"), await w.person("member")];
    const hidden = await w.metric(sara, { name: "Hidden source" });
    const slug = (await db().from("metrics").select("slug").eq("id", hidden.id).single()).data!.slug as string;
    await db().from("observations").insert(walk(31).map((value, k) => ({ metric_id: hidden.id, period_start: month(k), value, source: "api", workspace_id: w.id })));
    const d1 = await w.metric(sara, { name: "Source doubled", formula: `{${slug}}*2`, aggregation: "none" });
    const d2 = await w.metric(sara, { name: "Source plus one", formula: `{${slug}}+1`, aggregation: "none" });
    await w.share(d1.id, ben);
    await w.share(d2.id, ben);
    await scanWorkspace(w.id, new Date().toISOString(), TODAY);
    const benActor = w.actor(ben, "member");
    // The formulas Ben reads both name the same Metric, hidden or not, so the pair is related either way and no Heads-up says they moved together.
    expect(await listHeadsUps(benActor)).toEqual([]);
    await w.share(hidden.id, ben);
    expect(await listHeadsUps(benActor)).toEqual([]);
  });
});

describe("the pair table is the core's alone", () => {
  it("is not readable by the public roles, nor its function", async () => {
    const { w, scan } = await setup();
    await scan();
    const { createClient } = await import("@supabase/supabase-js");
    const { execFileSync } = await import("node:child_process");
    let anon = process.env.SUPABASE_ANON_KEY;
    if (!anon) {
      try { anon = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })).ANON_KEY; } catch { anon = undefined; }
    }
    if (!anon) return;
    const pub = createClient(process.env.SUPABASE_URL!, anon, { auth: { persistSession: false } });
    for (const table of ["heads_up_pairs", "heads_up_scans"]) {
      const { data } = await pub.from(table).select("*");
      expect(data ?? [], table).toEqual([]);
    }
    expect((await pub.rpc("visible_heads_up_pairs", { p_ws: w.id, p_ids: [1, 2, 3] })).error).not.toBeNull();
    expect((await pub.rpc("visible_heads_up_pairs_light", { p_ws: w.id, p_ids: [1, 2, 3] })).error).not.toBeNull();
    expect((await pub.rpc("claim_heads_up_scan", { p_ws: w.id })).error).not.toBeNull();
    // And not written by them either.
    expect((await pub.from("heads_up_pairs").insert({ workspace_id: w.id })).error).not.toBeNull();
  });

  it("reads the same pairs in the light form as in the full one, and only those of the Metrics asked for", async () => {
    const { w, ids, scan } = await setup();
    await scan();
    const all = Object.values(ids) as number[];
    for (const asked of [all, all.slice(0, 2), all.slice(0, 1), []]) {
      const full = (await db().rpc("visible_heads_up_pairs", { p_ws: w.id, p_ids: asked })).data as { capped: boolean; rows: Record<string, unknown>[] };
      const light = (await db().rpc("visible_heads_up_pairs_light", { p_ws: w.id, p_ids: asked })).data as { capped: boolean; columns: string[]; rows: unknown[][] };
      expect(light.capped).toBe(full.capped);
      if (asked === all) expect(light.rows.length).toBeGreaterThan(0);
      expect(rowsFromLists(light.columns, light.rows)).toEqual(full.rows.map(rowFromDb));
    }
  });

  it("refuses a row that no scan would write, and a pair of Metrics that are not the Workspace's", async () => {
    const { w, ids, scan } = await setup();
    await scan();
    const other = await workspace();
    cleanups.push(other.cleanup);
    const zoe = await other.person("owner");
    const foreign = await other.metric(zoe);
    const { data: sample } = await db().from("heads_up_pairs").select("*").eq("workspace_id", w.id).limit(1).single();
    const row = { ...(sample as Record<string, unknown>) };
    const tries = async (over: Record<string, unknown>) => (await db().from("heads_up_pairs").upsert({ ...row, ...over }, { onConflict: "workspace_id,metric_a,metric_b" })).error;
    expect(await tries({})).toBeNull();
    expect(await tries({ r: 1.5 })).not.toBeNull();
    expect(await tries({ r: null })).not.toBeNull();
    expect(await tries({ p: 2 })).not.toBeNull();
    expect(await tries({ p_delays: 0.9, p: 0.1 })).not.toBeNull();
    expect(await tries({ lag: 4 })).not.toBeNull();
    expect(await tries({ n: 11, n_first: 5, n_second: 6 })).not.toBeNull();
    expect(await tries({ n_first: 1, n_second: 1 })).not.toBeNull();
    expect(await tries({ tries: 0 })).not.toBeNull();
    expect(await tries({ span: "decade" })).not.toBeNull();
    // The earlier history is all there or all absent; the last periods are all there or all absent, and need the earlier history.
    expect(await tries({ before_r: null })).not.toBeNull();
    expect(await tries({ recent_r: 0.1, recent_n: 6, recent_low: null, recent_drop_p: 0.5 })).not.toBeNull();
    expect(await tries({ before_lag: null, before_r: null, before_n: null, before_n_eff: null, before_p_delays: null, before_p: null, before_tries: null, before_meets: null, before_n_first: null, before_n_second: null, recent_r: 0.1, recent_n: 6, recent_low: true, recent_drop_p: 0.5 })).not.toBeNull();
    expect(await tries({ recent_r: 0.1, recent_n: 5, recent_low: true, recent_drop_p: 0.5 })).not.toBeNull();
    // A pair of Metrics of another Workspace, or one of each, is refused by the database as well.
    expect(await tries({ metric_a: foreign.id, metric_b: Number(row.metric_b) })).not.toBeNull();
    expect(await tries({ workspace_id: other.id })).not.toBeNull();
    expect(await tries({ metric_a: Number(row.metric_b), metric_b: Number(row.metric_a) })).not.toBeNull();
    void ids;
  });
});

describe("Heads-ups about one Metric (spec 0041, ticket 15)", () => {
  // Months counted back from now, the latest two months ago, so that the periods are over and current whatever day the test runs.
  const recent = (k: number, n: number) => { const now = new Date(); return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1 - (n - k), 1)).toISOString().slice(0, 10); };
  const N = 36;
  const noise = (k: number) => ((k * 7) % 5) - 2;
  // Up 10 a month, and down 10 a month over the last 6.
  const turning = Array.from({ length: N }, (_, k) => (k < N - 6 ? 10 * k : 10 * (N - 6) - 10 * (k - (N - 6))) + noise(k));
  const quiet = (i: number) => Array.from({ length: N }, (_, k) => 100 + (((k + 3 * i) * 7919) % 13) - 6);

  async function room() {
    const w = await workspace();
    cleanups.push(w.cleanup);
    const [sara, ben] = [await w.person("owner"), await w.person("member")];
    const ids: Record<string, number> = {};
    const add = async (name: string, values: number[], over: Record<string, unknown> = {}) => {
      const m = await w.metric(sara, { name, ...over });
      ids[name] = m.id;
      const { error } = await db().from("observations").insert(values.map((value, k) => ({ metric_id: m.id, period_start: recent(k, values.length), value, source: "api", workspace_id: w.id })));
      if (error) throw new Error(error.message);
      return m.id;
    };
    await add("Signups", turning);
    for (let i = 0; i < 4; i++) await add(`Quiet ${i}`, quiet(i));
    return { w, sara, ben, ids, add, owner: w.actor(sara), mine: w.actor(ben, "member") };
  }
  const kinds = (ups: { kind: string; key: string }[]) => ups.map((u) => u.kind);

  it("tells a person whose Metric turned around, in the sentence of the spec with the footer of a change point, and a person who may not see it nothing about it", async () => {
    const { w, ben, ids, owner, mine } = await room();
    const told = await listHeadsUps(owner);
    expect(kinds(told)).toEqual(["direction-change"]);
    expect(told[0]).toMatchObject({ key: `direction-change:${ids.Signups}`, metrics: [ids.Signups], span: "month" });
    expect(told[0].takeaway.sentence).toMatch(/^Signups turned around in [A-Z][a-z]+ 20\d\d: up 10 a month before, down 1\d a month since\.$/);
    expect(told[0].takeaway.footer).toBe("This shows when the numbers changed, not what made them change.");
    // Ben sees one quiet Metric: nothing about Signups, in no word and no count.
    await w.share(ids["Quiet 0"], ben);
    const hidden = await listHeadsUps(mine);
    expect(hidden).toEqual([]);
    expect(JSON.stringify(hidden)).not.toMatch(/Signups/);
    // Once he sees it too, he is told, and the checks looked at are his own (two Metrics, two kinds of test for each).
    await w.share(ids.Signups, ben);
    const both = await listHeadsUps(mine);
    expect(kinds(both)).toEqual(["direction-change"]);
    const checks = (u: (typeof both)[number]) => Number(u.takeaway.numbers.find((n) => n.label === "Checks looked at")!.text);
    expect(checks(both[0])).toBeLessThan(checks(told[0]));
  }, 60_000);

  it("is not changed by a Metric the person may not see: rewrite the hidden Metrics' values and their Heads-ups are the same to the byte", async () => {
    const { w, ben, ids, add, mine } = await room();
    await w.share(ids.Signups, ben);
    await w.share(ids["Quiet 0"], ben);
    const before = JSON.stringify(await listHeadsUps(mine));
    for (let i = 1; i < 4; i++) await db().from("observations").update({ value: 999 }).eq("metric_id", ids[`Quiet ${i}`]);
    await add("Another hidden", turning);
    expect(JSON.stringify(await listHeadsUps(mine))).toBe(before);
  }, 60_000);

  it("rests on final values only: a value waiting for Approval or sent back leaves its period out, so the turn goes, and comes back when the periods are final", async () => {
    const { w, ids, owner } = await room();
    for (const state of ["approval", "submitted"]) {
      await db().from("period_states").insert(Array.from({ length: 5 }, (_, i) => ({ metric_id: ids.Signups, period_start: recent(N - 1 - i, N), state, workspace_id: w.id })));
      expect(kinds(await listHeadsUps(owner)), state).toEqual([]);
      await db().from("period_states").delete().eq("metric_id", ids.Signups);
    }
    expect(kinds(await listHeadsUps(owner))).toEqual(["direction-change"]);
    await db().from("period_states").insert({ metric_id: ids.Signups, period_start: recent(N - 1, N), state: "locked", workspace_id: w.id });
    expect(kinds(await listHeadsUps(owner))).toEqual(["direction-change"]);
  }, 60_000);

  it("is gone at once for an archived Metric, and tells a Target out of reach for a falling Metric with a Target Range", async () => {
    const { ids, add, owner } = await room();
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", ids.Signups);
    expect(await listHeadsUps(owner)).toEqual([]);
    await add("Revenue", Array.from({ length: N }, (_, k) => 1000 - 15 * k + noise(k)), { polarity: "higher", target_min: 600 });
    const told = await listHeadsUps(owner);
    expect(kinds(told)).toEqual(["target-out-of-reach"]);
    expect(told[0].takeaway.sentence).toMatch(/^Revenue is unlikely to reach 600 or more in [A-Z][a-z]+ 20\d\d \(under 1 in 20\)\.$/);
    expect(told[0].takeaway.footer).toBe("This carries the past forward; it is not a promise.");
  }, 60_000);

  it("opens a Heads-up about one Metric on the canvas with its question answered, and gives nothing to a person who may not see the Metric", async () => {
    const { ids, owner, mine } = await room();
    const key = `direction-change:${ids.Signups}`;
    expect(await headsUpOnCanvas(owner, key)).toMatchObject({ ids: [ids.Signups], entry: "change-point", answer: { about: ["Signups"], done: { ok: true, entry: "change-point" } } });
    const { slug } = (await getMetrics(owner.workspaceId)).find((m) => m.id === ids.Signups)!;
    expect((await worthALook(owner)).items.find((i) => i.key === key)).toMatchObject({ look: `/analyze?headsup=${encodeURIComponent(key)}`, phoneLook: `/metrics/${slug}` });
    expect(await headsUpOnCanvas(mine, key)).toBeNull();
  }, 60_000);

  it("tells a person with a single Metric about it, and a person with none nothing", async () => {
    const { w, ben, ids, mine } = await room();
    expect(await listHeadsUps(mine)).toEqual([]);
    await w.share(ids.Signups, ben);
    expect(kinds(await listHeadsUps(mine))).toEqual(["direction-change"]);
  }, 60_000);
});

describe("Heads-ups about one Metric by message (spec 0041, ticket 15)", () => {
  const recent = (k: number, n: number) => { const now = new Date(); return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1 - (n - k), 1)).toISOString().slice(0, 10); };
  const noise = (k: number) => ((k * 7) % 5) - 2;
  const turning = Array.from({ length: 36 }, (_, k) => (k < 30 ? 10 * k : 300 - 10 * (k - 30)) + noise(k));
  const falling = Array.from({ length: 36 }, (_, k) => 1000 - 15 * k + noise(k));
  const seasonal = Array.from({ length: 106 }, (_, k) => 100 + 20 * Math.sin((2 * Math.PI * k) / 12) + noise(k) * 2 + (k === 105 ? 40 : 0));
  const quiet = (i: number) => Array.from({ length: 36 }, (_, k) => 100 + (((k + 3 * i) * 7919) % 13) - 6);
  const FOOTERS: Record<string, string> = { "direction-change": "This shows when the numbers changed, not what made them change.", "target-out-of-reach": "This carries the past forward; it is not a promise.", "unusual-for-season": "This compares the value with the earlier ones at this time of year; it does not show what made it differ." };

  async function room(hidden = 0) {
    const w = await workspace();
    cleanups.push(w.cleanup);
    const [sara, ben, cleo] = [await w.person("owner"), await w.person("member"), await w.person("member")];
    const ids: Record<string, number> = {};
    const add = async (name: string, values: number[], over: Record<string, unknown> = {}) => {
      const m = await w.metric(sara, { name, ...over });
      ids[name] = m.id;
      const { error } = await db().from("observations").insert(values.map((value, k) => ({ metric_id: m.id, period_start: recent(k, values.length), value, source: "api", workspace_id: w.id })));
      if (error) throw new Error(error.message);
    };
    await add("Signups", turning);
    await add("Revenue", falling, { polarity: "higher", target_min: 600 });
    await add("Visits", seasonal);
    await add("Quiet 0", quiet(0));
    for (let i = 0; i < hidden; i++) await add(`Hidden ${i}`, i % 2 ? turning : quiet(i + 5));
    const messages = async (id: string) => (await opened("deliveries", w.id, (await db().from("deliveries").select("id, subject, body, kind, heads_up_metric_a, heads_up_metric_b").eq("recipient_id", id).eq("kind", "heads_up").order("id")).data ?? [])) as { subject: string; body: string; heads_up_metric_a: number; heads_up_metric_b: number | null }[];
    return { w, sara, ben, cleo, ids, messages, add };
  }

  it("tells a person who may see the Metrics, once each, with the footer of each kind, and the message names only that one Metric", async () => {
    const { w, ben, ids, messages } = await room();
    for (const n of ["Signups", "Revenue", "Visits", "Quiet 0"]) await w.share(ids[n], ben);
    await setHeadsUpSettings(w.actor(ben, "member"), { byMessage: true });
    expect(await deliverHeadsUpsTo(w.id, ben)).toBe(3);
    const sent = await messages(ben);
    expect(sent.map((m) => m.subject).sort()).toEqual(["Heads-up: Revenue", "Heads-up: Signups", "Heads-up: Visits"]);
    for (const m of sent) {
      expect(m.heads_up_metric_b).toBeNull();
      expect(Object.values(FOOTERS).some((f) => m.body.includes(f))).toBe(true);
      expect(m.body).not.toMatch(/Hidden|Quiet/);
    }
    expect(sent.find((m) => m.subject.includes("Signups"))!.body).toContain(FOOTERS["direction-change"]);
    expect(sent.find((m) => m.subject.includes("Revenue"))!.body).toContain(FOOTERS["target-out-of-reach"]);
    expect(sent.find((m) => m.subject.includes("Visits"))!.body).toContain(FOOTERS["unusual-for-season"]);
    // Told once: the next run makes nothing while they stand.
    expect(await deliverHeadsUpsTo(w.id, ben)).toBe(0);
  }, 120_000);

  it("tells a person who may not see them nothing, no message and no trace, and a person who sees one of them is told only about that one", async () => {
    const { w, ben, cleo, ids, messages } = await room();
    await w.share(ids["Quiet 0"], cleo);
    await w.share(ids.Signups, ben);
    for (const who of [ben, cleo]) await setHeadsUpSettings(w.actor(who, "member"), { byMessage: true });
    expect(await deliverHeadsUpsTo(w.id, cleo)).toBe(0);
    expect(await messages(cleo)).toEqual([]);
    expect(await deliverHeadsUpsTo(w.id, ben)).toBe(1);
    const only = await messages(ben);
    expect(only.map((m) => m.subject)).toEqual(["Heads-up: Signups"]);
    expect(only[0].heads_up_metric_a).toBe(ids.Signups);
  }, 120_000);

  it("gives a person the same message with and without Metrics they may not see", async () => {
    const [plain, crowded] = await Promise.all([room(0), room(6)]);
    const run = async (r: Awaited<ReturnType<typeof room>>) => {
      for (const n of ["Signups", "Revenue", "Visits", "Quiet 0"]) await r.w.share(r.ids[n], r.ben);
      await setHeadsUpSettings(r.w.actor(r.ben, "member"), { byMessage: true });
      await deliverHeadsUpsTo(r.w.id, r.ben);
      return (await r.messages(r.ben)).map((m) => m.body.replace(/\d+ checks/, "").replace(/\/metrics\/m-[0-9a-f]+/g, "/metrics/m-ID")).sort();
    };
    const [a, b] = [await run(plain), await run(crowded)];
    expect(b).toEqual(a);
  }, 180_000);

  it("tells at most 3 in 7 days across the kinds, once each until ended, and again when it has ended and returned", async () => {
    const { w, ben, ids, add, messages } = await room();
    await add("Signups B", turning);
    for (const n of ["Signups", "Signups B", "Revenue", "Visits"]) await w.share(ids[n], ben);
    await setHeadsUpSettings(w.actor(ben, "member"), { byMessage: true });
    const day = (d: number) => ({ now: new Date(Date.now() + d * 86_400_000) });
    expect(await deliverHeadsUpsTo(w.id, ben, day(0))).toBe(3);
    expect(await deliverHeadsUpsTo(w.id, ben, day(1))).toBe(0);
    // A week later the fourth is told, and then nothing: each is told once while it stands.
    expect(await deliverHeadsUpsTo(w.id, ben, day(8))).toBe(1);
    expect(await deliverHeadsUpsTo(w.id, ben, day(9))).toBe(0);
    expect((await messages(ben)).length).toBe(4);
    // Signups ends (its latest periods wait for Approval), is seen to have ended, returns, and is told again.
    resetHeadsUpBudget();
    await db().from("period_states").insert(Array.from({ length: 5 }, (_, i) => ({ metric_id: ids.Signups, period_start: recent(35 - i, 36), state: "approval", workspace_id: w.id })));
    expect(await deliverHeadsUpsTo(w.id, ben, day(16))).toBe(0);
    await db().from("period_states").delete().eq("metric_id", ids.Signups);
    resetHeadsUpBudget();
    expect(await deliverHeadsUpsTo(w.id, ben, day(17))).toBe(1);
    expect((await messages(ben)).filter((m) => m.subject === "Heads-up: Signups").length).toBe(2);
  }, 180_000);

  it("stops a waiting message when the Metric is muted or the Heads-up marked Not useful, and for a Metric no longer shared or archived", async () => {
    const { w, ben, ids, messages } = await room();
    for (const n of ["Signups", "Revenue", "Visits"]) await w.share(ids[n], ben);
    const actor = w.actor(ben, "member");
    await setHeadsUpSettings(actor, { byMessage: true });
    await muteMetric(actor, ids.Revenue);
    await markNotUseful(actor, `unusual-for-season:${ids.Visits}`);
    await w.unshare(ids.Signups, ben);
    expect(await deliverHeadsUpsTo(w.id, ben)).toBe(0);
    expect(await messages(ben)).toEqual([]);
    // Shared again, but archived before the send: nothing either.
    await w.share(ids.Signups, ben);
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", ids.Signups);
    resetHeadsUpBudget();
    expect(await deliverHeadsUpsTo(w.id, ben)).toBe(0);
    expect(await messages(ben)).toEqual([]);
  }, 180_000);

  it("keeps what it worked out for a few minutes, and never for values that have changed since", async () => {
    const { w, ben, ids } = await room();
    await w.share(ids.Signups, ben);
    const actor = w.actor(ben, "member");
    const first = await listHeadsUps(actor);
    expect(first.map((u) => u.kind)).toEqual(["direction-change"]);
    // A value of the latest periods waits for Approval: the answer is worked out again, not taken from what was kept.
    await db().from("period_states").insert(Array.from({ length: 5 }, (_, i) => ({ metric_id: ids.Signups, period_start: recent(35 - i, 36), state: "approval", workspace_id: w.id })));
    expect(await listHeadsUps(actor)).toEqual([]);
    await db().from("period_states").delete().eq("metric_id", ids.Signups);
    expect((await listHeadsUps(actor)).map((u) => u.kind)).toEqual(["direction-change"]);
  }, 120_000);
});

describe("a Heads-up opened on the Analysis Canvas", () => {
  it("puts the pair on the canvas with the one that moved first first, and asks which comes first, or whether they move together", async () => {
    const { ids, owner, scan } = await setup();
    await scan();
    const key = (kind: string, x: number, y: number) => `${kind}:${Math.min(x, y)}:${Math.max(x, y)}`;
    const delayed = await headsUpOnCanvas(owner, key("moving-together", ids.visits, ids.revenue));
    expect(delayed).toMatchObject({ ids: [ids.visits, ids.revenue], entry: "lag", answer: { about: ["Visits", "Revenue"], done: { ok: true, entry: "lag" } } });
    expect(delayed!.sentence).toContain("Visits");
    expect(await headsUpOnCanvas(owner, key("moving-together", ids.visits, ids.cost))).toMatchObject({ entry: "correlation", answer: { done: { ok: true } } });
  }, 60_000);

  it("is nothing for a key that is not one of the person's own Heads-ups: hidden, unknown, set aside or not a key", async () => {
    const { ids, owner, ben, mine, scan } = await setup();
    await scan();
    const key = `moving-together:${Math.min(ids.visits, ids.revenue)}:${Math.max(ids.visits, ids.revenue)}`;
    expect(await headsUpOnCanvas(owner, key)).not.toBeNull();
    expect(await headsUpOnCanvas(mine(ben), key)).toBeNull();
    for (const bad of ["moving-together:999999999:999999998", "../x", `${key}:1`, "a".repeat(200), [key], undefined]) expect(await headsUpOnCanvas(owner, bad)).toBeNull();
    await markNotUseful(owner, key);
    expect(await headsUpOnCanvas(owner, key)).toBeNull();
  }, 60_000);
});

describe("a Rating (spec 0122)", () => {
  it("is in no Heads-up pair: Heads-ups do not run on Steps", async () => {
    const { w, owner, sara, ids, scan } = await setup();
    const rating = await createMetric(owner, { name: "Mood", kind: "rating", scalePreset: "1-5" } as never, { recordCreated: async () => undefined, promptSubmitter: async () => false as const });
    const { error } = await db().from("observations").insert(walk(5).map((v, k) => ({ metric_id: rating.id, period_start: month(k), value: Math.min(5, Math.max(1, Math.round(v) % 5 + 1)), source: "api", workspace_id: w.id })));
    expect(error).toBeNull();
    const result = await scan();
    expect(result).toEqual({ metrics: 5, pairs: 10, capped: false });
    const { data } = await db().from("heads_up_pairs").select("metric_a, metric_b").eq("workspace_id", w.id);
    expect(data!.some((r) => r.metric_a === rating.id || r.metric_b === rating.id)).toBe(false);
    void sara; void ids;
  });
});
