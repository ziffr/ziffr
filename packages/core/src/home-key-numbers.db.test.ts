// Home's Key numbers against the real database (spec 0080, ticket #1673): the Metrics the person owns, else the most
// recently updated ones they may see; never a Metric they may not see (name, value or count), at most six, archived ones
// left out, nothing from another Workspace, and only the fields Home draws.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { keyNumbers, setPinView } from "./home-key-numbers";
import { pinMetric, unpinMetric, type PinView } from "./pinned-metrics";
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
    expect(r).toMatchObject({ name: "Deals won", slug: m.slug, hasValue: true, widget: { metric_ids: [m.id], title: "Deals won" } });
    expect(k.data.series[m.slug].map((p) => p.value)).toEqual([100, 150]);
    // Only what the cards draw: the chosen Metrics, nothing a Dashboard also sends.
    expect(k.data.metrics.map((x) => x.id)).toEqual([m.id]);
    expect([k.data.templates, k.data.themes, k.data.designs, k.data.groups, k.data.submitters]).toEqual([[], [], [], [], {}]);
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

  it("sends as inputs only the Metrics a formula names whole, not ones whose address is part of another's", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const stem = `cost-${w.id.slice(0, 8)}`;
    const short = await w.metric(sara, { name: "Cost", slug: stem });
    const long = await w.metric(sara, { name: "Cost per order", slug: `${stem}-per-order` });
    const derived = await w.metric(sara, { name: "Twice", formula: `{${long.slug}} * 2` });
    expect(long.slug).toContain(short.slug);
    await pinMetric(w.actor(sara), derived.id);
    const k = await keyNumbers(w.actor(sara));
    expect(k.data.metrics.map((m) => m.id).sort()).toEqual([long.id, derived.id].sort());
  });

  it("sends an Owner's name and nothing else about them", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member");
    const m = await w.metric(ann, { name: "Visits" }); await w.share(m.id, sara);
    await pinMetric(w.actor(sara), m.id);
    const k = await keyNumbers(w.actor(sara));
    expect(k.data.people).toEqual([{ id: ann, name: expect.any(String), role: "", color: "", slack_handle: "", email: "" }]);
  });

  it("says why there is no value, and gives a Feed Key nothing", async () => {
    const w = await ws(); const sara = await w.person("owner");
    await w.metric(sara, { name: "Empty" });
    const k = await keyNumbers(w.actor(sara));
    expect(k.rows[0]).toMatchObject({ hasValue: false });
    await expect(keyNumbers({ ...w.actor(sara), feed: true } as never)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("Show as on a pinned card", () => {
  async function pinned() {
    const w = await ws(); const sara = await w.person("owner");
    const m = await w.metric(sara, { name: "Visits" });
    await w.value(m.id, "2026-01-01", 5, sara);
    const as = w.actor(sara);
    await pinMetric(as, m.id);
    return { w, sara, m, as };
  }
  const card = async (a: ReturnType<W["actor"]>) => (await keyNumbers(a)).rows[0];

  it("offers only the Views that fit, draws the chosen one and goes back to Automatic", async () => {
    const { m, as } = await pinned();
    const before = await card(as);
    expect(before.show).toMatchObject({ chosen: null });
    // No Target, so no gauge; one value, so no usual range.
    expect(before.show!.views.map((v) => v.id)).toEqual(["number", "line", "bars"]);
    await setPinView(as, m.id, "number");
    const after = await card(as);
    expect(after.widget.template).toBe("number");
    expect(after.show!.chosen).toBe("number");
    expect(after.pins).toEqual([{ metricId: m.id, name: "Visits", slug: m.slug }]);
    await setPinView(as, m.id, null);
    expect((await card(as)).widget.template).toBe(before.widget.template);
  });

  it("is dropped with the pin", async () => {
    const { m, as } = await pinned();
    await setPinView(as, m.id, "bars");
    await unpinMetric(as, m.id);
    await pinMetric(as, m.id);
    expect((await card(as)).show!.chosen).toBeNull();
  });

  it("refuses a View that does not fit, one that does not exist, an unpinned Metric and a key", async () => {
    const { w, sara, m, as } = await pinned();
    await expect(setPinView(as, m.id, "gauge")).rejects.toThrow(Forbidden);
    await expect(setPinView(as, m.id, "table" as PinView)).rejects.toThrow(Forbidden);
    await expect(setPinView(as, 1.5, "line")).rejects.toThrow(Forbidden);
    const other = await w.metric(sara, { name: "Other" });
    await expect(setPinView(as, other.id, "line")).rejects.toThrow(Forbidden);
    await expect(setPinView({ ...as, key: { id: 1 } } as never, m.id, "line")).rejects.toThrow(Forbidden);
  });

  it("refuses a Metric the person may no longer see, and keeps each person's choice their own", async () => {
    const { w, m, as } = await pinned();
    const ann = await w.person("member");
    await expect(setPinView(w.actor(ann, "member"), m.id, "line")).rejects.toThrow(Forbidden);
    await w.share(m.id, ann);
    await pinMetric(w.actor(ann, "member"), m.id);
    await setPinView(w.actor(ann, "member"), m.id, "bars");
    expect((await card(as)).show!.chosen).toBeNull();
    await w.unshare(m.id, ann);
    await expect(setPinView(w.actor(ann, "member"), m.id, "line")).rejects.toThrow(Forbidden);
  });

  it("has no menu without pins", async () => {
    const w = await ws(); const sara = await w.person("owner");
    await w.metric(sara, { name: "Mine" });
    const r = (await keyNumbers(w.actor(sara))).rows[0];
    expect([r.pins, r.show]).toEqual([undefined, undefined]);
  });
});
