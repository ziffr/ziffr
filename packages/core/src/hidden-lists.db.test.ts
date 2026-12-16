// Hidden Metrics leave the lists (GLOSSARY: Hidden Metric; spec 0119, ticket 3), against the real database: Search, `find`, the
// pickers' Metric choices, Heads-ups and the Offer all leave a hidden Metric out; the formula picker keeps it for a person who
// may share it; a Derived Metric over it stays listed; and nobody sees more or less than before (a display setting, never a permission).
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { metricChoices } from "./dashboard-templates";
import { createDerivedMetric, formulaChoices } from "./derived-metrics";
import { headsUpJob, listHeadsUps, resetHeadsUpBudget, scanWorkspace } from "./heads-ups";
import { makeOffer } from "./offers";
import { findMetrics, search } from "./search";
import { organisationIdOf, workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => resetHeadsUpBudget());
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
const saved = process.env.ZIFFR_SECRETS_KEY;
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 92).toString("base64"); });
afterEach(() => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved; });

const hide = async (id: number, on = true) => { const r = await db().from("metrics").update({ hidden_from_lists: on }).eq("id", id); if (r.error) throw new Error(r.error.message); };
const metricNames = (rs: { kind: string; name: string }[]) => rs.filter((r) => r.kind === "metric" || r.kind === "period").map((r) => r.name);

describe("a hidden Metric is left out of every list", () => {
  it("Search, find and the Metric choices of pickers; the formula picker and the Derived Metric keep it", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const secret = await w.metric(sara, { name: "Quokka sales", slug: "quokka-sales" });
    const plain = await w.metric(sara, { name: "Quokka visits", slug: "quokka-visits" });
    await w.value(secret.id, "2026-01-01", 5); await w.value(plain.id, "2026-01-01", 7);
    const actor = w.actor(sara);
    const derived = await createDerivedMetric(actor, { name: "Quokka net", formula: "{quokka-sales} - {quokka-visits}" });
    await hide(secret.id);

    // Search (sidebar, ⌘K): the Metric and its "record a value" result are gone; the other Metric and the Derived one stay.
    const found = metricNames(await search(actor, "quokka"));
    expect(found).toContain("Quokka visits");
    expect(found).toContain("Quokka net");
    expect(found).not.toContain("Quokka sales");
    expect((await search(actor, "quokka sales")).some((r) => "name" in r && r.name === "Quokka sales")).toBe(false);
    // `find`: by name, and by name with a period.
    expect((await findMetrics(actor, "quokka")).map((f) => f.slug).sort()).toEqual([derived.slug, "quokka-visits"].sort());
    expect(await findMetrics(actor, "quokka sales january 2026")).toEqual([]);
    // The Metric choices of the pickers (widgets, decks and analyses fill Slots from them).
    const { choices, seen } = await metricChoices(actor);
    expect(choices.map((c) => c.name).sort()).toEqual(["Quokka net", "Quokka visits"]);
    // It is a display setting: the person still sees it (sight is untouched).
    expect(seen.has(secret.id)).toBe(true);
    // The formula picker keeps it for a person who may share it.
    expect((await formulaChoices(actor)).map((c) => c.slug)).toContain("quokka-sales");
    // Shown again, it is back everywhere.
    await hide(secret.id, false);
    expect(metricNames(await search(actor, "quokka"))).toContain("Quokka sales");
    expect((await findMetrics(actor, "quokka")).map((f) => f.slug)).toContain("quokka-sales");
  });

  it("a person who does not see the Metric still does not see it, hidden or not", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara, { name: "Wombat count", slug: "wombat-count" });
    await hide(m.id);
    expect(await findMetrics(w.actor(ben, "member"), "wombat")).toEqual([]);
    await hide(m.id, false);
    expect(await findMetrics(w.actor(ben, "member"), "wombat")).toEqual([]);
  });
});

/** A deterministic source of numbers in [0, 1). */
function rng(state: number) {
  let a = state;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const normals = (state: number) => { const r = rng(state); return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); };
const month = (k: number) => new Date(Date.UTC(2024, k, 1)).toISOString().slice(0, 10);
const levels = (changes: number[]) => { let v = 100; return changes.map((d) => Math.round((v += d) * 100) / 100); };

describe("Heads-ups never name a hidden Metric", () => {
  it("not on the list at once, and not in the scan after the next run", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const z = normals(11); const base = Array.from({ length: 30 }, z);
    const z2 = normals(12);
    const series: Record<string, number[]> = { visits: levels(base), revenue: levels(base.map((d) => d + 0.1 * z2())), other: levels(Array.from({ length: 30 }, normals(14))) };
    const ids: Record<string, number> = {};
    for (const [name, values] of Object.entries(series)) {
      const m = await w.metric(sara, { name: name[0].toUpperCase() + name.slice(1) }); ids[name] = m.id;
      const { error } = await db().from("observations").insert(values.map((value, k) => ({ metric_id: m.id, period_start: month(k), value, source: "api", workspace_id: w.id })));
      if (error) throw new Error(error.message);
    }
    const owner = w.actor(sara);
    await scanWorkspace(w.id, new Date().toISOString(), "2026-07-15");
    const before = await listHeadsUps(owner);
    expect(before.some((h) => h.metrics.includes(ids.visits))).toBe(true);
    await hide(ids.visits);
    // The list reads through the shared filter, so it is gone before any new scan.
    expect((await listHeadsUps(owner)).some((h) => h.metrics.includes(ids.visits))).toBe(false);
    // And the next scan does not even pair it.
    await scanWorkspace(w.id, new Date().toISOString(), "2026-07-15");
    const { data } = await db().from("heads_up_pairs").select("metric_a, metric_b").eq("workspace_id", w.id);
    expect((data ?? []).some((r) => r.metric_a === ids.visits || r.metric_b === ids.visits)).toBe(false);
    expect(headsUpJob).toBeTypeOf("function");
  });
});

describe("the Offer", () => {
  it("makeOffer refuses a hidden Metric and offers it once shown again", async () => {
    const src = await workspace("Source dept");
    const made: string[] = [];
    cleanups.push(async () => { forgetWorkspaceKey(src.id); for (const id of made) { forgetWorkspaceKey(id); await db().from("workspaces").delete().eq("id", id); } await src.cleanup(); });
    const owner = await src.person("owner");
    const m = await src.metric(owner, { name: "Pipeline" });
    await src.value(m.id, "2026-01-01", 10);
    const target = randomUUID(); made.push(target);
    const ins = await db().from("workspaces").insert({ id: target, name: "Company", organisation_id: await organisationIdOf(src.id), accepts_offers: true });
    if (ins.error) throw new Error(ins.error.message);
    await hide(m.id);
    await expect(makeOffer(src.actor(owner, "owner"), { metricId: m.id, targetWorkspaceId: target })).rejects.toThrow(/hidden from lists/);
    expect((await db().from("offers").select("id").eq("metric_id", m.id)).data).toEqual([]);
    await hide(m.id, false);
    expect((await makeOffer(src.actor(owner, "owner"), { metricId: m.id, targetWorkspaceId: target })).status).toBe("made");
  });
});
