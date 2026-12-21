// Home's Key numbers against the real database (spec 0080, ticket #1673): the Metrics the person owns, else the most
// recently updated ones they may see; never a Metric they may not see (name, value or count), at most six, archived ones
// left out, nothing from another Workspace, and only the fields Home draws.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { keyNumbers } from "./home-key-numbers";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
type W = Awaited<ReturnType<typeof ws>>;

/** A value recorded at a given instant, so that "most recently updated" is known. */
async function valueAt(w: W, metricId: number, period: string, v: number, createdAt: string) {
  const { error } = await db().from("observations").insert({ metric_id: metricId, period_start: period, value: v, submitter_id: null, source: "api", workspace_id: w.id, created_at: createdAt });
  if (error) throw new Error(error.message);
}
const names = async (a: ReturnType<W["actor"]>) => (await keyNumbers(a)).rows.map((r) => r.name);

describe("Home's Key numbers", () => {
  it("shows an owner their Metric with the latest value, the change against the period before and the target", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara, { name: "Deals won", target_min: 100 });
    await w.value(m.id, "2026-01-01", 100, sara); await w.value(m.id, "2026-02-01", 150, sara);
    const k = await keyNumbers(w.actor(sara));
    expect(k.heading).toBe("mine");
    expect(k.rows).toHaveLength(1);
    const r = k.rows[0];
    expect(r).toMatchObject({ name: "Deals won", slug: m.slug, value: 150, valueWords: "150", change: 0.5 });
    expect(Number(r.target_min)).toBe(100);
    expect(r.trend.map((p) => p.value)).toEqual([100, 150]);
    // Only what the row draws: no id, no owner, no description.
    expect(Object.keys(r).sort()).toEqual(["card", "change", "decimals", "name", "periodWords", "polarity", "previousWords", "rating", "slug", "targetWords", "target_max", "target_min", "trend", "unit", "unit_position", "usual", "value", "valueWords", "weeks", "yearAgo"]);
  });

  it("shows a person who owns none the Metrics they may see, and never one they may not", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member");
    const seen = await w.metric(sara, { name: "Visible" }); await w.metric(sara, { name: "Payroll" });
    await w.value(seen.id, "2026-01-01", 7, sara);
    await w.share(seen.id, ann);
    const k = await keyNumbers(w.actor(ann, "member"));
    expect(k.heading).toBe("recent");
    expect(k.rows.map((r) => r.name)).toEqual(["Visible"]);
    expect(JSON.stringify(k)).not.toContain("Payroll");
  });

  it("shows an owner only the Metrics they own, not others shared with them, and drops a Share that ends", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member");
    await w.metric(ann, { name: "Mine" });
    const theirs = await w.metric(sara, { name: "Theirs" }); await w.share(theirs.id, ann);
    expect(await names(w.actor(ann, "member"))).toEqual(["Mine"]);
    const hidden = await w.person("member");
    expect(await names(w.actor(hidden, "member"))).toEqual([]);
    await w.share(theirs.id, hidden);
    expect(await names(w.actor(hidden, "member"))).toEqual(["Theirs"]);
    await w.unshare(theirs.id, hidden);
    expect(await names(w.actor(hidden, "member"))).toEqual([]);
  });

  it("shows a Guest only what is shared with them", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gus = await w.person("guest");
    const a = await w.metric(sara, { name: "Shared" }); await w.metric(sara, { name: "Private" });
    expect(await names(w.actor(gus, "guest"))).toEqual([]);
    await w.share(a.id, gus);
    expect(await names(w.actor(gus, "guest"))).toEqual(["Shared"]);
  });

  it("shows at most six, the most recently updated first", async () => {
    const w = await ws(); const sara = await w.person("owner");
    for (let i = 1; i <= 8; i++) {
      const m = await w.metric(sara, { name: `Metric ${i}` });
      await valueAt(w, m.id, "2026-01-01", i, `2026-03-0${i}T10:00:00Z`);
    }
    expect(await names(w.actor(sara))).toEqual(["Metric 8", "Metric 7", "Metric 6", "Metric 5", "Metric 4", "Metric 3"]);
  });

  it("leaves out Archived Metrics and Metrics of another Workspace", async () => {
    const w = await ws(); const other = await ws(); const sara = await w.person("owner"); const eve = await other.person("owner");
    await w.metric(sara, { name: "Kept" });
    await w.metric(sara, { name: "Set aside", archived_at: "2026-01-05T00:00:00Z" });
    await other.metric(eve, { name: "Elsewhere" });
    expect(await names(w.actor(sara))).toEqual(["Kept"]);
    expect(await names(w.actor(sara, "owner"))).not.toContain("Elsewhere");
  });

  it("says why there is no value, and gives a Feed Key nothing", async () => {
    const w = await ws(); const sara = await w.person("owner");
    await w.metric(sara, { name: "Empty" });
    const k = await keyNumbers(w.actor(sara));
    expect(k.rows[0]).toMatchObject({ value: null, valueWords: "–", change: null, periodWords: "No values yet" });
    await expect(keyNumbers({ ...w.actor(sara), feed: true } as never)).rejects.toBeInstanceOf(Forbidden);
  });
});
