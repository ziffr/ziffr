// Pinned Metrics (GLOSSARY: Pinned Metric, Home) against the real database: pinning only what the person may see, the
// limit of six, sight lost, Guests, other people and Workspaces, the demo, and Home showing the pins.
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { DemoReadOnly } from "./demo";
import { keyNumbers } from "./home-key-numbers";
import { createMetric } from "./metrics";
import { isMetricPinned, MAX_HOME_CARDS, MAX_PINNED_METRICS, pinMetric, storedMetricPins, unpinMetric } from "./pinned-metrics";
import { share } from "./sharing";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }

describe("Pinned Metrics", () => {
  it("shows the pins on Home in pin order, and today's rule again once none is left", async () => {
    const w = await ws(); const sara = await w.person("owner"); const a = w.actor(sara);
    const x = await w.metric(sara, { name: "X" }); const y = await w.metric(sara, { name: "Y" }); await w.metric(sara, { name: "Z" });
    await pinMetric(a, y.id); await pinMetric(a, x.id); await pinMetric(a, y.id);
    const k = await keyNumbers(a);
    expect([k.heading, k.rows.map((r) => r.name)]).toEqual(["pinned", ["Y", "X"]]);
    expect(await isMetricPinned(a, x.id)).toBe(true);
    await unpinMetric(a, y.id); await unpinMetric(a, y.id);
    expect((await keyNumbers(a)).rows.map((r) => r.name)).toEqual(["X"]);
    await unpinMetric(a, x.id);
    expect((await keyNumbers(a)).heading).toBe("mine");
  });

  it("is each person's own list, pins only what they may see, and drops what they lose sight of", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const b = w.actor(ben, "member");
    const m = await w.metric(sara, { name: "Payroll" });
    await expect(pinMetric(b, m.id)).rejects.toEqual(expect.any(Forbidden));
    await share(w.actor(sara), "metric", m.id, ben, "viewer");
    await pinMetric(b, m.id);
    expect((await keyNumbers(b)).heading).toBe("pinned");
    expect(await storedMetricPins(w.actor(sara))).toEqual([]);
    await share(w.actor(sara), "metric", m.id, ben, null);
    const after = await keyNumbers(b);
    expect(after.heading).not.toBe("pinned");
    expect(after.rows.map((r) => r.name)).not.toContain("Payroll");
    expect(await isMetricPinned(b, m.id)).toBe(false);
    // The row is still theirs to remove.
    await unpinMetric(b, m.id);
    expect(await storedMetricPins(b)).toEqual([]);
  });

  it("lets a Guest pin what is shared with them only, never another Workspace's, and never a key's", async () => {
    const w = await ws(); const sara = await w.person("owner"); const gus = await w.person("guest"); const g = w.actor(gus, "guest");
    const open = await w.metric(sara, { name: "Open" }); const closed = await w.metric(sara, { name: "Closed" });
    await share(w.actor(sara), "metric", open.id, gus, "viewer");
    await pinMetric(g, open.id);
    await expect(pinMetric(g, closed.id)).rejects.toEqual(expect.any(Forbidden));
    const other = await ws("Other"); const zoe = await other.person("owner");
    const zoes = await other.metric(zoe, { name: "Elsewhere" });
    await expect(pinMetric(w.actor(sara), zoes.id)).rejects.toEqual(expect.any(Forbidden));
    await expect(pinMetric(w.actor(sara), 1.5)).rejects.toEqual(expect.any(Forbidden));
    await expect(pinMetric({ ...w.actor(sara), key: { id: "k", scopes: ["metrics:read"] } } as never, open.id)).rejects.toEqual(expect.any(Forbidden));
  });

  it("holds at six cards, and a place freed by lost sight can be used", async () => {
    const w = await ws(); const sara = await w.person("owner"); const a = w.actor(sara);
    const ids: number[] = [];
    for (let i = 0; i < MAX_HOME_CARDS + 1; i++) ids.push((await w.metric(sara, { name: `M${i}` })).id);
    for (const id of ids.slice(0, MAX_HOME_CARDS)) await pinMetric(a, id);
    await expect(pinMetric(a, ids[MAX_HOME_CARDS])).rejects.toThrow(/up to 6 cards/);
    await db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", ids[0]);
    await pinMetric(a, ids[MAX_HOME_CARDS]);
    expect((await storedMetricPins(a)).length).toBe(MAX_HOME_CARDS);
  });

  it("lets a seventh Metric in when two Ratings, one checked in weekly, share a card, and Home then shows six cards", async () => {
    const w = await ws(); const sara = await w.person("owner"); const a = w.actor(sara);
    const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
    const goal = (name: string, period: "week" | "month") => createMetric(a, { name, kind: "rating", scalePreset: "1-5", period } as never, effects);
    const ids: number[] = [(await goal("Weekly mood", "week")).id, (await goal("Monthly mood", "month")).id];
    for (let i = 0; i < 5; i++) ids.push((await w.metric(sara, { name: `N${i}` })).id);
    for (const id of ids) await pinMetric(a, id);
    expect((await storedMetricPins(a)).length).toBe(MAX_PINNED_METRICS);
    const k = await keyNumbers(a);
    expect(k.rows).toHaveLength(MAX_HOME_CARDS);
    expect(k.rows[0].widget).toMatchObject({ template: "progress", metric_ids: [ids[0], ids[1]] });
    const extra = (await w.metric(sara, { name: "Too many" })).id;
    await expect(pinMetric(a, extra)).rejects.toThrow(/up to 6 cards/);
  });

  it("pins a Rating, which Home draws as its Goal tile when not checked in weekly", async () => {
    const w = await ws(); const sara = await w.person("owner"); const a = w.actor(sara);
    const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
    const rating = await createMetric(a, { name: "Mood", kind: "rating", scalePreset: "1-5" } as never, effects);
    await db().from("metrics").update({ target_min: 4 }).eq("id", rating.id).throwOnError();
    // Without a pin a Rating is no Key number.
    expect((await keyNumbers(a)).rows).toEqual([]);
    await pinMetric(a, rating.id);
    const [row] = (await keyNumbers(a)).rows;
    expect(row).toMatchObject({ hasValue: false, widget: { template: "goal" } });
  });

  it("draws the first pinned weekly Rating and the next pinned Rating as one Progress against target card, and the rest as Goal tiles", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ann = await w.person("member");
    const effects = { recordCreated: async () => undefined, promptSubmitter: async () => false as const };
    const goal = (name: string, period: "week" | "month") => createMetric(w.actor(sara), { name, kind: "rating", scalePreset: "1-5", period } as never, effects);
    const pinned = await goal("Team mood", "week");
    const second = await goal("Monthly mood", "month");
    const third = await goal("Third mood", "month");
    const secret = await goal("Secret morale", "week");
    for (const id of [pinned.id, second.id, third.id]) await w.share(id, ann);
    const a = w.actor(ann, "member");
    for (const id of [pinned.id, second.id, third.id, secret.id]) await pinMetric(a, id).catch(() => undefined);
    const k = await keyNumbers(a);
    expect(k.rows.map((r) => r.widget.template)).toEqual(["progress", "goal"]);
    expect(k.rows[0].widget).toMatchObject({ metric_ids: [pinned.id, second.id], title: "Progress against target" });
    expect(k.rows[1].widget.metric_ids).toEqual([third.id]);
    expect(JSON.stringify(k)).not.toContain("Secret");
  });

  it("saves nothing in the demo", async () => {
    const sara = { workspaceId: DEMO_WORKSPACE_ID, personId: "sara", role: "owner" } as const;
    await expect(pinMetric(sara, 1)).rejects.toEqual(expect.any(DemoReadOnly));
    await expect(unpinMetric(sara, 1)).rejects.toEqual(expect.any(DemoReadOnly));
  });
});
