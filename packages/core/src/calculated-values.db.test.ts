// Calculated Metrics over offered inputs, stored (spec 0104 ticket 3 and the write-side gates of ticket 5; GLOSSARY: Derived Metric, Offered Metric,
// Offer): computed per period from final values only, recomputed on a correction, written only while the Offer is live, never written by a person,
// hidden from outsiders while an input lacks Beyond members, and kept out of what a Guest holds.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Refused, type Actor } from "./actor";
import { db } from "./db";
import { visibleMetricIds, visibleToPrograms } from "./access";
import { createAlert } from "./alerts";
import { deleteMetric } from "./metrics";
import { getSnapshotWithKey } from "./api-snapshots";
import { listHeadsUpsWithKey, listTakeawaysWithKey, runAnalysisWithKey } from "./api-analysis";
import { submitObservation } from "./api-submissions";
import { closedForOutsiders } from "./derived-offered";
import { replaceValue } from "./replace-value";
import { openSnapshot, showSnapshot, takeSnapshot } from "./snapshots";
import { createViewLink, openViewLink } from "./view-links";
import type { KeyActor } from "./actor";
import { recomputeCalculatedMetric } from "./calculated-values";
import { CALCULATED_REFUSAL } from "./calculated-words";
import { createDashboard, placeWidget, removeWidget } from "./dashboards";
import { createDeck, saveDeck } from "./decks";
import { createDerivedMetric, setMetricFormula } from "./derived-metrics";
import { setRole } from "./invitations";
import { getMetrics } from "./workspace-data";
import { createGroup, setGroupMember } from "./team";
import { workspace, opened } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 95).toString("base64");
  await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
});
afterEach(async () => {
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
}, 120_000);

/** A source Workspace with an offered Metric (10, 20 in January and February) and a target that accepts Offers, with an Owner and a Guest. */
async function setup(over: { beyond?: boolean } = {}) {
  const src = await workspace("Alder dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner");
  const metric = await src.metric(owner, { name: "Zebra pipeline", unit: "EUR" });
  await src.value(metric.id, "2026-01-01", 10); await src.value(metric.id, "2026-02-01", 20);
  const orgId = (await must(db().from("workspaces").select("organisation_id").eq("id", src.id).single()))!.organisation_id;
  const targetId = randomUUID();
  await must(db().from("workspaces").insert({ id: targetId, name: "Company", organisation_id: orgId, accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(targetId); await db().from("workspaces").delete().eq("id", targetId); if (people.length) await db().from("profiles").delete().in("id", people); });
  const add = async (role: "owner" | "member" | "guest") => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: targetId, user_id: id, role }));
    return { personId: id, workspaceId: targetId, role } as Actor;
  };
  const offerRow = (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: targetId, metric_id: metric.id, created_by: owner, allow_calculations: true, beyond_members: over.beyond ?? false }).select("*").single())) as { id: string };
  const member = await add("owner"), guest = await add("guest");
  const made = await createDerivedMetric(member, { name: "Doubled", formula: `{offered:${metric.id}} * 2` });
  return { src, metric, targetId, offerRow, member, guest, add, made };
}

/** The latest stored value of each period of a Metric. */
async function latest(metricId: number) {
  const { data } = await db().from("observations").select("*").eq("metric_id", metricId).order("id");
  const ws = data?.[0]?.workspace_id as string | undefined;
  const rows = ws ? await opened("observations", ws, data, { dropId: false }) : [];
  const byPeriod: Record<string, number> = {};
  for (const r of rows) byPeriod[String(r.period_start)] = Number(r.value);
  return { byPeriod, rows };
}

describe("computing and recomputing", () => {
  it("stores the target's own values per period from final values only, marked calculated, and recomputes a correction", async () => {
    const s = await setup();
    await s.src.value(s.metric.id, "2026-03-01", 30);
    await must(db().from("period_states").insert({ metric_id: s.metric.id, period_start: "2026-03-01", state: "approval", workspace_id: s.src.id }));
    expect(await recomputeCalculatedMetric(s.made.id)).toEqual({ written: 2, reason: "ok" });
    const first = await latest(s.made.id);
    expect(first.byPeriod).toEqual({ "2026-01-01": 20, "2026-02-01": 40 });
    expect(first.rows.every((r) => r.source === "calculated" && r.submitter_id === null)).toBe(true);
    // Nothing changed: nothing written.
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(0);
    // The source corrects February: the target's value follows.
    await s.src.value(s.metric.id, "2026-02-01", 25);
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(1);
    expect((await latest(s.made.id)).byPeriod["2026-02-01"]).toBe(50);
  });

  it("writes nothing when the Offer is withdrawn, the switch is off, or the Workspace is a Trial, also inside the write", async () => {
    const s = await setup();
    // The write function itself refuses between a read and a write.
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", s.offerRow.id));
    const direct = await db().rpc("write_calculated_values", { p_metric: s.made.id, p_workspace: s.targetId, p_rows: [{ period_start: "2026-01-01", value: 1 }] });
    expect(direct.data).toBe(0);
    expect((await recomputeCalculatedMetric(s.made.id)).reason).toBe("not-live");
    expect((await latest(s.made.id)).rows).toHaveLength(0);
    const off = await setup();
    await must(db().from("offers").update({ allow_calculations: false }).eq("id", off.offerRow.id));
    expect((await recomputeCalculatedMetric(off.made.id)).written).toBe(0);
    const trial = await setup();
    await must(db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", trial.targetId));
    expect((await recomputeCalculatedMetric(trial.made.id)).written).toBe(0);
    expect((await latest(trial.made.id)).rows).toHaveLength(0);
  });

  it("keeps the history and the flag once values exist, and writes no new values after the Offer ends", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", s.offerRow.id));
    await s.src.value(s.metric.id, "2026-02-01", 99);
    expect((await recomputeCalculatedMetric(s.made.id)).written).toBe(0);
    expect((await latest(s.made.id)).byPeriod).toEqual({ "2026-01-01": 20, "2026-02-01": 40 });
    const ownSlug = `own-${randomUUID().slice(0, 8)}`;
    await must(db().from("metrics").insert({ slug: ownSlug, name: "Own", owner_id: s.member.personId, workspace_id: s.targetId, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["api"] }));
    await setMetricFormula(s.member, s.made.id, `{${ownSlug}} * 3`);
    const row = await must(db().from("metrics").select("uses_offered_inputs").eq("id", s.made.id).single());
    expect(row!.uses_offered_inputs).toBe(true);
  });
});

describe("a person never writes a calculated value", () => {
  it("is refused by the database for an insert and an update, and the words name nothing", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    const ins = await db().from("observations").insert({ metric_id: s.made.id, period_start: "2026-05-01", value: 1, submitter_id: s.member.personId, source: "api", workspace_id: s.targetId });
    expect(ins.error?.code).toBe("ZF455");
    const upd = await db().from("observations").update({ value: 7 }).eq("metric_id", s.made.id).eq("period_start", "2026-01-01");
    expect(upd.error?.code).toBe("ZF455");
    expect(CALCULATED_REFUSAL).not.toMatch(/Zebra|Alder/);
    expect((await latest(s.made.id)).byPeriod).toEqual({ "2026-01-01": 20, "2026-02-01": 40 });
  });
});

describe("stored values are hidden from outsiders while an input lacks Beyond members", () => {
  it("hides the Metric from a Guest it is shared with, and shows it once Beyond members is on", async () => {
    const s = await setup({ beyond: false });
    await recomputeCalculatedMetric(s.made.id);
    await must(db().from("shares").insert({ workspace_id: s.targetId, object_type: "metric", object_id: s.made.id, user_id: s.guest.personId, role: "viewer" }));
    const metrics = await getMetrics(s.targetId);
    expect((await visibleMetricIds(s.targetId, s.guest.personId, metrics)).has(s.made.id)).toBe(false);
    expect((await visibleMetricIds(s.targetId, s.member.personId, metrics)).has(s.made.id)).toBe(true);
    await must(db().from("offers").update({ beyond_members: true }).eq("id", s.offerRow.id));
    expect((await visibleMetricIds(s.targetId, s.guest.personId, metrics)).has(s.made.id)).toBe(true);
  });
});

describe("the write-side gates", () => {
  it("(a) refuses a closed calculated Metric on a Dashboard a Guest holds, and allows it on a private one", async () => {
    const s = await setup({ beyond: false });
    const priv = await createDashboard(s.member, "Private");
    await placeWidget(s.member, priv, { type: "spec", template: "number", metricIds: [s.made.id] });
    const dash = await createDashboard(s.member, "Shared");
    await must(db().from("shares").insert({ workspace_id: s.targetId, object_type: "dashboard", object_id: dash, user_id: s.guest.personId, role: "viewer" }));
    const err = await placeWidget(s.member, dash, { type: "spec", template: "number", metricIds: [s.made.id] }, undefined, { confirmReveal: true }).catch((e) => e);
    expect(err).toBeInstanceOf(Refused);
    expect((err as Error).message).not.toMatch(/Zebra|Alder/);
    await must(db().from("offers").update({ beyond_members: true }).eq("id", s.offerRow.id));
    await placeWidget(s.member, dash, { type: "spec", template: "number", metricIds: [s.made.id] }, undefined, { confirmReveal: true });
  });

  it("(b) refuses it in a Deck a Guest holds", async () => {
    const s = await setup({ beyond: false });
    const deck = await createDeck(s.member, "Deck", { derived: true });
    await must(db().from("shares").insert({ workspace_id: s.targetId, object_type: "deck", object_id: deck, user_id: s.guest.personId, role: "viewer" }));
    const shape = (id: string, type: string, props: Record<string, unknown>) => ({ id, typeName: "shape", type, parentId: id === "shape:f" ? "page:page" : "shape:f", x: 0, y: 0, meta: {}, props });
    const document = { store: { "shape:f": shape("shape:f", "frame", { w: 1280, h: 720, name: "f" }), "shape:w": shape("shape:w", "ziffr-widget", { w: 600, h: 300, template: "line", metricIds: [s.made.id], settings: "{}", title: "" }) } };
    await expect(saveDeck(s.member, deck, document)).rejects.toBeInstanceOf(Refused);
  });

  it("(c) refuses a Guest joining a Group that holds it, and a member made Guest while a Group of theirs holds it", async () => {
    const s = await setup({ beyond: false });
    const group = await createGroup(s.member, "Sales");
    await must(db().from("shares").insert({ workspace_id: s.targetId, object_type: "metric", object_id: s.made.id, group_id: group, role: "viewer" }));
    await expect(setGroupMember(s.member, group, s.guest.personId, true)).rejects.toBeInstanceOf(Refused);
    const other = await s.add("member");
    await setGroupMember(s.member, group, other.personId, true);
    await expect(setRole(s.member, other.personId, "guest")).rejects.toBeInstanceOf(Refused);
    await must(db().from("offers").update({ beyond_members: true }).eq("id", s.offerRow.id));
    await setGroupMember(s.member, group, s.guest.personId, true);
  });
});

const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const keyFor = (a: Actor): KeyActor => ({ ...a, key: { id: "k", scopes: ["metrics:read", "values:submit"] } });
const beyond = (id: string, on: boolean) => must(db().from("offers").update({ beyond_members: on }).eq("id", id));

describe("review fixes: outward paths fail closed", () => {
  it("a Snapshot link is refused at creation and dropped on every read; a frozen link goes dark, once the Offer is not beyond members", async () => {
    const s = await setup({ beyond: true });
    await recomputeCalculatedMetric(s.made.id);
    const dash = await createDashboard(s.member, "Board");
    await placeWidget(s.member, dash, { type: "spec", template: "number", metricIds: [s.made.id] });
    const snap = await takeSnapshot(s.member, dash, { kind: "month", start: "2026-01-01" });
    await showSnapshot(s.member, snap);
    const snapLink = await createViewLink(s.member, "dashboard", dash, { label: "S", expires: inDays(5), frozen: true, snapshotId: snap });
    const frozenLink = await createViewLink(s.member, "dashboard", dash, { label: "F", expires: inDays(5), frozen: true });
    const has = async (token: string) => JSON.stringify((await openViewLink(token))?.data.metrics ?? []).includes(`"id":${s.made.id},`);
    expect(await has(frozenLink)).toBe(true);
    await beyond(s.offerRow.id, false);
    expect(await has(snapLink)).toBe(false);
    expect(await has(frozenLink)).toBe(false);
    const err = await createViewLink(s.member, "dashboard", dash, { label: "S2", expires: inDays(5), frozen: true, snapshotId: snap }).catch((e) => e);
    expect(err).toBeInstanceOf(Refused);
    expect((err as Error).message).not.toMatch(/Zebra|Alder/);
  });

  it("a key gets nothing of a closed calculated Metric: analysis, takeaways, heads-ups, and the program-visible set", async () => {
    const s = await setup({ beyond: false });
    await recomputeCalculatedMetric(s.made.id);
    const key = keyFor(s.member);
    await expect(runAnalysisWithKey(key, { method: "trend", slots: { metric: [s.made.slug] } })).rejects.toThrow();
    await expect(listTakeawaysWithKey(key, s.made.slug)).rejects.toThrow();
    const heads = await listHeadsUpsWithKey(key);
    expect(JSON.stringify(heads)).not.toContain(s.made.slug);
    const metrics = await getMetrics(s.targetId);
    expect((await visibleToPrograms(s.targetId, s.member.personId, metrics)).has(s.made.id)).toBe(false);
    expect((await visibleMetricIds(s.targetId, s.member.personId, metrics)).has(s.made.id)).toBe(true);
    // Opened beyond members, the key may name it (then it is an ordinary Metric to it).
    await beyond(s.offerRow.id, true);
    expect((await visibleToPrograms(s.targetId, s.member.personId, await getMetrics(s.targetId))).has(s.made.id)).toBe(true);
  });

  it("a key reads a Snapshot without a closed calculated Metric, and a member still sees it", async () => {
    const s = await setup({ beyond: true });
    await recomputeCalculatedMetric(s.made.id);
    const dash = await createDashboard(s.member, "Board");
    await placeWidget(s.member, dash, { type: "spec", template: "number", metricIds: [s.made.id] });
    const snap = await takeSnapshot(s.member, dash, { kind: "month", start: "2026-01-01" });
    await showSnapshot(s.member, snap);
    const key = { ...s.member, key: { id: "k", scopes: ["dashboards:read"] } } as KeyActor;
    // Beyond members on: the key sees it like any outsider rule allows.
    expect(JSON.stringify(await getSnapshotWithKey(key, snap))).toContain(s.made.slug);
    await beyond(s.offerRow.id, false);
    const read = await getSnapshotWithKey(key, snap);
    const text = JSON.stringify(read);
    expect(text).not.toContain(s.made.slug);
    expect(text).not.toContain("Doubled");
    expect(read.metrics).toEqual([]);
    expect(read.widgets).toEqual([]);
    expect(read.hiddenWidgets).toBe(0);
    // A member still reads it in the app.
    expect((await openSnapshot(s.member, snap)).data.metrics.map((m) => m.id)).toContain(s.made.id);
  });

  it("a key reads nothing of a calculated Metric deleted since the Snapshot; the person still sees it marked deleted", async () => {
    const s = await setup({ beyond: true });
    await recomputeCalculatedMetric(s.made.id);
    const dash = await createDashboard(s.member, "Board");
    const widget = await placeWidget(s.member, dash, { type: "spec", template: "number", metricIds: [s.made.id] });
    const snap = await takeSnapshot(s.member, dash, { kind: "month", start: "2026-01-01" });
    await showSnapshot(s.member, snap);
    await removeWidget(s.member, widget);
    await deleteMetric(s.member, s.made.id, "Doubled");
    const key = { ...s.member, key: { id: "k", scopes: ["dashboards:read"] } } as KeyActor;
    const text = JSON.stringify(await getSnapshotWithKey(key, snap));
    expect(text).not.toContain(s.made.slug);
    expect(text).not.toContain("Doubled");
    expect((await getSnapshotWithKey(key, snap)).widgets).toEqual([]);
    expect(JSON.stringify((await openSnapshot(s.member, snap)).data.metrics)).toContain("Doubled");
  });

  it("an Alert on a calculation over offered numbers is refused in plain words", async () => {
    const s = await setup({ beyond: true });
    const err = await createAlert(s.member, { metricId: s.made.id, condition: { kind: "below", value: "5" } }).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/cannot have an Alert/);
    expect((err as Error).message).not.toMatch(/Zebra|Alder|Doubled/);
  });

  it("a formula switched to another Offer (Beyond on) keeps the first Offer's entry, so the history stays closed to outsiders", async () => {
    const s = await setup({ beyond: false });
    await recomputeCalculatedMetric(s.made.id);
    const other = await s.src.metric((await must(db().from("metrics").select("owner_id").eq("id", s.metric.id).single()))!.owner_id as string, { name: "Birch pipeline", unit: "EUR" });
    await s.src.value(other.id, "2026-01-01", 5);
    await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.targetId, metric_id: other.id, created_by: (await must(db().from("metrics").select("owner_id").eq("id", other.id).single()))!.owner_id, allow_calculations: true, beyond_members: true }));
    await setMetricFormula(s.member, s.made.id, `{offered:${other.id}} * 2`);
    const row = await must(db().from("metrics").select("uses_offered_inputs, offered_inputs").eq("id", s.made.id).single());
    expect(row!.uses_offered_inputs).toBe(true);
    expect((row!.offered_inputs as unknown[]).length).toBe(2);
    expect((await closedForOutsiders(s.targetId, [s.made.id])).has(s.made.id)).toBe(true);
    const metrics = await getMetrics(s.targetId);
    expect((await visibleToPrograms(s.targetId, s.member.personId, metrics)).has(s.made.id)).toBe(false);
    // The recompute still serves the new input, and the old entry does not stop it.
    expect((await recomputeCalculatedMetric(s.made.id)).reason).toBe("ok");
  });
});

describe("review fixes: the write function and the trigger", () => {
  it("writes nothing when the source Metric is archived or the source Workspace is a Trial, and skips a period another run wrote first", async () => {
    const s = await setup();
    await recomputeCalculatedMetric(s.made.id);
    const rows = [{ id: 9_000_001, period: "2026-04-01", value: 1, value_sealed: null, prev: null }];
    await must(db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", s.metric.id));
    expect((await db().rpc("write_calculated_values", { p_metric: s.made.id, p_workspace: s.targetId, p_rows: rows })).data).toBe(0);
    await must(db().from("metrics").update({ archived_at: null }).eq("id", s.metric.id));
    await must(db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", s.src.id));
    expect((await db().rpc("write_calculated_values", { p_metric: s.made.id, p_workspace: s.targetId, p_rows: rows })).data).toBe(0);
    await must(db().from("workspaces").update({ trial_ends_at: null }).eq("id", s.src.id));
    // prev says "no value yet" but January already has one: skipped, not doubled.
    const stale = [{ id: 9_000_002, period: "2026-01-01", value: 3, value_sealed: null, prev: null }];
    expect((await db().rpc("write_calculated_values", { p_metric: s.made.id, p_workspace: s.targetId, p_rows: stale })).data).toBe(0);
    expect((await latest(s.made.id)).byPeriod["2026-01-01"]).toBe(20);
  });

  it("refuses every write of a value to a calculated Metric: API submission, replacing, stand-in and import rows, and moving a row in or out", async () => {
    const s = await setup({ beyond: true });
    await recomputeCalculatedMetric(s.made.id);
    const sent = await submitObservation(keyFor(s.member), s.made.slug, { value: 5, period: "2026-06-01" }).catch((e) => e);
    expect(sent instanceof Error || sent.ok === false).toBe(true);
    const row = await must(db().from("observations").select("id").eq("metric_id", s.made.id).eq("period_start", "2026-01-01").single());
    await expect(replaceValue({ workspaceId: s.targetId, metricId: s.made.id, period: "2026-01-01" }, { id: Number(row!.id), value: 20, original: 20, submitterId: null, stored: { plain: "20" } } as never, 9, true)).rejects.toThrow(/calculated by Ziffr/);
    for (const source of ["standin", "import", "web_form"]) {
      const ins = await db().from("observations").insert({ metric_id: s.made.id, period_start: "2026-07-01", value: 1, submitter_id: s.member.personId, source, workspace_id: s.targetId });
      expect(ins.error?.code, source).toBe("ZF455");
    }
    // A row cannot be moved out of a calculated Metric, nor another one into it.
    const out = await db().from("observations").update({ metric_id: s.metric.id }).eq("id", Number(row!.id));
    expect(out.error?.code).toBe("ZF455");
    expect((await latest(s.made.id)).byPeriod).toEqual({ "2026-01-01": 20, "2026-02-01": 40 });
  });
});
