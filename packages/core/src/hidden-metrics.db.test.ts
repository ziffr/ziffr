// Hidden Metrics against the real database (GLOSSARY: Hidden Metric; spec 0119, ticket 1): who sets the switch, what
// refuses it, that a hidden Metric keeps working (Derived Metric, Submitter's Prompt), and that switching off always works.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { createDerivedMetric } from "./derived-metrics";
import { describedFrom } from "./deck-edits";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { HideRefused, listable, setMetricHidden } from "./hidden-metrics";
import { createMetric } from "./metrics";
import { share } from "./sharing";
import { workspace } from "./test/db-fixtures";
import { offeredSetup } from "./test/offered-fixtures";
import { buildSeries } from "./series";
import { getMetrics, getObservations } from "./workspace-data";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const hiddenOf = async (id: number) => (await db().from("metrics").select("hidden_from_lists").eq("id", id).single()).data!.hidden_from_lists as boolean;
const kinds = async (ws: string) => ((await db().from("audit_events").select("kind").eq("workspace_id", ws).order("id")).data ?? []).map((e) => e.kind as string).filter((k) => k.startsWith("metric.") && k.endsWith("hidden"));

/** A workspace with two Owners, an Admin, a Member who owns a Metric, another Member and a Guest, and a Contact who submits. */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const olga = await w.person("owner"); const adam = await w.person("admin");
  const ben = await w.person("member"); const dan = await w.person("member"); const gus = await w.person("guest");
  const cleo = await w.contact({ email: "cleo@field.test" });
  const m = await w.metric(ben, { name: "Cost line", slug: "cost-line" });
  const code = await w.token(m.id, cleo);
  // Owners and Admins see only what is theirs or shared with them: the Workspace Owners here see it through a Share.
  for (const p of [sara, olga, adam]) await share(w.actor(ben, "member"), "metric", m.id, p, "viewer");
  return { w, sara, olga, adam, ben, dan, gus, cleo, m, code };
}

describe("setMetricHidden: who may", () => {
  it("is for the Metric Owner and the Workspace Owners only", async () => {
    const { w, adam, dan, gus, m } = await setup();
    // The Admin sees it (shared) but does not own it; a Member who does not own it and a Guest are refused alike.
    await expect(setMetricHidden(w.actor(adam, "admin"), m.id, true)).rejects.toThrow(Forbidden);
    await expect(setMetricHidden(w.actor(dan, "member"), m.id, true)).rejects.toThrow(Forbidden);
    await expect(setMetricHidden(w.actor(gus, "guest"), m.id, true)).rejects.toThrow(Forbidden);
    // A Stand-in is a Member who stands in for a submitter: that gives no right over the Metric.
    await expect(setMetricHidden({ ...w.actor(dan, "member"), viaKey: true }, m.id, true)).rejects.toThrow(Forbidden);
    // Another Workspace's Owner is refused like for a missing Metric.
    const other = await workspace(); cleanups.push(other.cleanup);
    const zoe = await other.person("owner");
    await expect(setMetricHidden(other.actor(zoe), m.id, true)).rejects.toEqual(new Forbidden());
    expect(await hiddenOf(m.id)).toBe(false);
    // Nothing was written for the refusals.
    expect(await kinds(w.id)).toEqual([]);
  });

  it("works for the Metric Owner and for a Workspace Owner (who sees it), and writes the Audit Log and the history", async () => {
    // Only shared Metrics are in the way: remove the Shares first, the Owner then sees every own Metric only if it owns it.
    const { w, sara, ben } = await setup();
    await db().from("shares").delete().eq("workspace_id", w.id);
    expect(await setMetricHidden(w.actor(ben, "member"), (await db().from("metrics").select("id").eq("workspace_id", w.id).single()).data!.id as number, true)).toEqual({ changed: true });
    const mine = await w.metric(sara, { name: "Rate", slug: "rate" });
    expect(await setMetricHidden(w.actor(sara), mine.id, true)).toEqual({ changed: true });
    expect(await hiddenOf(mine.id)).toBe(true);
    // A second press changes and records nothing.
    expect(await setMetricHidden(w.actor(sara), mine.id, true)).toEqual({ changed: false });
    expect(await setMetricHidden(w.actor(sara), mine.id, false)).toEqual({ changed: true });
    expect(await kinds(w.id)).toEqual(["metric.hidden", "metric.hidden", "metric.unhidden"]);
    const { data: versions } = await db().from("versions").select("message").eq("object_type", "metric").eq("object_id", mine.id).order("version");
    expect((versions ?? []).map((v) => v.message)).toEqual(expect.arrayContaining(["Hidden from lists", "Shown in lists again"]));
  });

  it("lets a Workspace Owner who sees a Metric of someone else hide it", async () => {
    const { w, sara, ben, m } = await setup();
    await db().from("shares").delete().eq("workspace_id", w.id).eq("object_id", m.id);
    await share(w.actor(ben, "member"), "metric", m.id, sara, "viewer");
    // Shared: refused. Without the Share the Owner does not see it, so the switch is refused like for a missing Metric.
    await expect(setMetricHidden(w.actor(sara), m.id, true)).rejects.toBeInstanceOf(HideRefused);
    await db().from("shares").delete().eq("workspace_id", w.id).eq("object_id", m.id);
    await expect(setMetricHidden(w.actor(sara), m.id, true)).rejects.toThrow(Forbidden);
  });
});

describe("setMetricHidden: what is in the way", () => {
  it("is refused while shared, naming it, and works after the Share ends; off always works", async () => {
    const { w, ben, dan, m } = await setup();
    const err = await setMetricHidden(w.actor(ben, "member"), m.id, true).catch((e) => e);
    expect(err).toBeInstanceOf(HideRefused);
    expect(err.message).toMatch(/shared/);
    expect(err.message).not.toMatch(/dashboard|deck|offered/);
    await db().from("shares").delete().eq("workspace_id", w.id);
    await share(w.actor(ben, "member"), "metric", m.id, dan, "viewer");
    await expect(setMetricHidden(w.actor(ben, "member"), m.id, true)).rejects.toThrow(/shared/);
    await db().from("shares").delete().eq("workspace_id", w.id);
    expect(await setMetricHidden(w.actor(ben, "member"), m.id, true)).toEqual({ changed: true });
    // Switching off is always allowed, also when the Metric has been shared meanwhile (by a Workspace Owner's Group, say).
    await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: m.id, user_id: dan, role: "viewer" });
    expect(await setMetricHidden(w.actor(ben, "member"), m.id, false)).toEqual({ changed: true });
    expect(await hiddenOf(m.id)).toBe(false);
  });

  it("is refused while drawn on a dashboard or a deck, naming each", async () => {
    const { w, ben, m } = await setup();
    await db().from("shares").delete().eq("workspace_id", w.id);
    const a = w.actor(ben, "member");
    const { data: board } = await db().from("dashboards").insert({ name: "Board", owner_id: ben, workspace_id: w.id }).select("id").single();
    const { data: widget } = await db().from("widgets").insert({ owner_id: ben, workspace_id: w.id, dashboard_id: board!.id, template: "number", metric_ids: [m.id] }).select("id").single();
    await expect(setMetricHidden(a, m.id, true)).rejects.toThrow(/dashboard/);
    await db().from("widgets").delete().eq("id", widget!.id);
    const { data: deck } = await db().from("decks").insert({ name: "Board", document: describedFrom([m.id]), made: true, owner_id: ben, workspace_id: w.id }).select("id").single();
    const err = await setMetricHidden(a, m.id, true).catch((e) => e);
    expect(err).toBeInstanceOf(HideRefused);
    expect(err.message).toMatch(/deck/);
    expect(err.message).not.toMatch(/dashboard/);
    await db().from("decks").delete().eq("id", deck!.id);
    expect(await setMetricHidden(a, m.id, true)).toEqual({ changed: true });
  });

  it("is refused when a widget names the Metric only in its settings: story panel, pinned analysis, free layout", async () => {
    const { w, ben, m } = await setup();
    await db().from("shares").delete().eq("workspace_id", w.id);
    const a = w.actor(ben, "member");
    const { data: board } = await db().from("dashboards").insert({ name: "Board", owner_id: ben, workspace_id: w.id }).select("id").single();
    const shapes: Record<string, unknown> = {
      "story panel": { panels: [{ metricIds: [m.id] }] },
      "pinned analysis": { analysis: { entry: "correlation", slots: { first: [m.id], second: [] }, settings: {} } },
      "free layout": { canvas: { document: { store: { "shape:1": { type: "ziffr-widget", props: { metricIds: [m.id], settings: {} } } } } } },
    };
    for (const [kind, settings] of Object.entries(shapes)) {
      const { data: widget } = await db().from("widgets").insert({ owner_id: ben, workspace_id: w.id, dashboard_id: board!.id, template: "number", metric_ids: [], settings }).select("id").single();
      const err = await setMetricHidden(a, m.id, true).catch((e) => e);
      expect(err, kind).toBeInstanceOf(HideRefused);
      expect(err.message, kind).toMatch(/dashboard/);
      await db().from("widgets").delete().eq("id", widget!.id);
    }
    expect(await setMetricHidden(a, m.id, true)).toEqual({ changed: true });
  });

  it("is refused while offered to another Workspace, and works once the Offer is withdrawn", async () => {
    const cleanups2: (() => Promise<void>)[] = [];
    try {
      const s = await offeredSetup(cleanups2);
      await s.offer();
      const owner = s.src.actor(s.owner);
      const err = await setMetricHidden(owner, s.metric.id, true).catch((e) => e);
      expect(err).toBeInstanceOf(HideRefused);
      expect(err.message).toMatch(/offered/);
      await db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("source_workspace_id", s.src.id);
      expect(await setMetricHidden(owner, s.metric.id, true)).toEqual({ changed: true });
    } finally { for (const c of cleanups2.reverse()) await c(); }
  });
});

describe("a hidden Metric keeps working", () => {
  it("still feeds a Derived Metric and still asks its Submitter; the filter leaves it out of lists", async () => {
    const { w, ben, cleo, m } = await setup();
    await db().from("shares").delete().eq("workspace_id", w.id);
    const revenue = await w.metric(ben, { name: "Revenue", slug: "revenue" });
    const made = await createDerivedMetric(w.actor(ben, "member"), { name: "Profit", formula: "{revenue} - {cost-line}" });
    await w.value(revenue.id, "2026-01-01", 100); await w.value(m.id, "2026-01-01", 60);
    expect(await setMetricHidden(w.actor(ben, "member"), m.id, true)).toEqual({ changed: true });
    // The Derived Metric over it keeps its values, also for a value that arrives after the Metric is hidden.
    await w.value(revenue.id, "2026-02-01", 90); await w.value(m.id, "2026-02-01", 50);
    const series = buildSeries(await getMetrics(w.id), await getObservations(w.id));
    expect(series.profit).toEqual([{ period: "2026-01-01", value: 40 }, { period: "2026-02-01", value: 40 }]);
    // A Submitter is asked as for any Metric.
    expect(await deliverPrompt({ metricId: m.id, submitterId: cleo, senderId: ben, queue: true })).toMatchObject({ connector: "email" });
    // The shared filter: the hidden one is left out, the result of the calculation is not.
    const all = await getMetrics(w.id);
    expect(all.find((x) => x.id === m.id)!.hidden_from_lists).toBe(true);
    expect(listable(all).map((x) => x.id).sort()).toEqual([revenue.id, made.id].sort());
  });

  it("a new Metric is hidden from the start only when asked", async () => {
    const { w, ben } = await setup();
    const actor = w.actor(ben, "member");
    const plain = await createMetric(actor, { name: "Plain" });
    const falsy = await createMetric(actor, { name: "Not asked", hidden: false });
    const asked = await createMetric(actor, { name: "Asked", hidden: true });
    expect([await hiddenOf(plain.id), await hiddenOf(falsy.id), await hiddenOf(asked.id)]).toEqual([false, false, true]);
  });

  it("listable is pure: a Metric without the field is listed", () => {
    expect(listable([{ id: 1 }, { id: 2, hidden_from_lists: null }, { id: 3, hidden_from_lists: false }, { id: 4, hidden_from_lists: true }]).map((x) => x.id)).toEqual([1, 2, 3]);
  });
});
