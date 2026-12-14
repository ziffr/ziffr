// Consolidating a period by hand (GLOSSARY: Raw Record, Period Figure, In-period Aggregation, Undo; spec 0110, ticket 5): the preview
// writes nothing, the confirmation folds and is audited, who may not is refused, a locked, waiting or rejected period, a reading that arrives
// between preview and confirmation, and no Undo offer afterwards. Against the real database.
import { afterAll, describe, expect, it } from "vitest";
import "./workflow-engine";
import type { Actor } from "./actor";
import { submitObservation } from "./api-submissions";
import { consolidatePeriod, consolidationPreview, canConsolidate } from "./consolidate-period";
import { db } from "./db";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { undoOffers } from "./undo-offer";
import { opened, workspace } from "./test/db-fixtures";
import { figureOf } from "./period-aggregation";

const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup(kind = "average", over: Record<string, unknown> = {}) {
  const w = await workspace("Consolidate");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  const m = await w.metric(owner, { submission_rule: "overwrite" });
  await w.token(m.id, ann); await w.share(m.id, ann);
  expect((await db().from("metrics").update({ in_period_aggregation: kind, raw_keep_newest: 500, ...over }).eq("id", m.id)).error).toBeNull();
  const annActor = w.actor(ann, "member"), ownerActor = w.actor(owner, "owner");
  const send = async (v: number) => expect((await submitObservation(annActor, m.slug, { value: v, period })).ok).toBe(true);
  const raw = async () => opened("raw_records", w.id, (await db().from("raw_records").select("id, value, value_sealed, state, summary_part").eq("metric_id", m.id).eq("period_start", period).order("id")).data ?? []);
  const figure = async () => (await opened("observations", w.id, (await db().from("observations").select("id, value, value_sealed").eq("metric_id", m.id).eq("period_start", period).order("id")).data ?? [])).map((r) => Number(r.value));
  return { w, m, annActor, ownerActor, send, raw, figure };
}

describe("consolidating the readings of a period", () => {
  it("previews without writing, then folds on confirmation, keeps the figure, audits and offers no Undo", async () => {
    const s = await setup("average");
    const sent = [4, 8, 9, 1, 2, 5.5];
    for (const v of sent) await s.send(v);
    expect(await undoOffers(s.annActor, s.m.id, period)).toHaveLength(1);
    const rowsBefore = await s.raw(); const figBefore = await s.figure();

    const p = await consolidationPreview(s.ownerActor, s.m.id, period);
    if (!p.ok) throw new Error(p.why);
    expect(p).toMatchObject({ readings: 6, alreadyFolded: 0, kind: "average", figure: figureOf("average", sent), open: false });
    expect(p.stays).toMatchObject({ first: 4, last: 5.5, min: 1, max: 9, count: 6 });
    expect(await s.raw()).toEqual(rowsBefore); // the preview wrote nothing
    expect(await s.figure()).toEqual(figBefore);

    const done = await consolidatePeriod(s.ownerActor, s.m.id, period, p.token);
    expect(done).toEqual({ ok: true, readings: 6, figure: figureOf("average", sent) });
    const after = await s.raw();
    expect(after.filter((r) => r.summary_part === null && r.state === "live")).toHaveLength(0);
    expect(after.filter((r) => r.summary_part !== null)).toHaveLength(8);
    expect(await s.figure()).toEqual(figBefore); // the figure does not change
    expect(await undoOffers(s.annActor, s.m.id, period)).toEqual([]); // reuses the folded rule: no Undo offer
    const { data: events } = await db().from("audit_events").select("kind, details").eq("workspace_id", s.w.id).eq("kind", "metric.readings_consolidated");
    expect(events).toHaveLength(1);
    // Nothing left to consolidate: refused in words, nothing written.
    const again = await consolidationPreview(s.ownerActor, s.m.id, period);
    expect(again).toMatchObject({ ok: false });
  });

  it("refuses who may not change the Metric, a foreign Workspace, a key and a bad period or token", async () => {
    const s = await setup("sum");
    for (const v of [1, 2, 3]) await s.send(v);
    await expect(consolidationPreview(s.annActor, s.m.id, period)).rejects.toThrow(/Only Owners/);
    expect(await canConsolidate(s.annActor, s.m.id)).toBe(false);
    expect(await canConsolidate(s.ownerActor, s.m.id)).toBe(true);
    const other = await setup("sum");
    await expect(consolidationPreview(other.ownerActor, s.m.id, period)).rejects.toThrow();
    expect(await consolidationPreview(s.ownerActor, s.m.id, "2020-13-45")).toMatchObject({ ok: false });
    expect(await consolidationPreview(s.ownerActor, s.m.id, "2020-01-02")).toMatchObject({ ok: false }); // not a month start
    expect(await consolidatePeriod(s.ownerActor, s.m.id, period, "1; drop table")).toMatchObject({ ok: false });
    expect((await s.raw()).filter((r) => r.summary_part === null)).toHaveLength(3);
  });

  it("refuses when a reading arrived after the preview, and folds after a new preview", async () => {
    const s = await setup("sum");
    for (const v of [1, 2, 3]) await s.send(v);
    const p = await consolidationPreview(s.ownerActor, s.m.id, period);
    if (!p.ok) throw new Error(p.why);
    await s.send(4);
    expect(await consolidatePeriod(s.ownerActor, s.m.id, period, p.token)).toMatchObject({ ok: false });
    expect((await s.raw()).filter((r) => r.summary_part === null)).toHaveLength(4);
    const q = await consolidationPreview(s.ownerActor, s.m.id, period);
    if (!q.ok) throw new Error(q.why);
    expect(q.readings).toBe(4);
    expect(await consolidatePeriod(s.ownerActor, s.m.id, period, q.token)).toMatchObject({ ok: true, readings: 4, figure: 10 });
    expect(await s.figure()).toEqual([10]);
  });

  it("works on an open period with the warning flag, and a later reading counts again from the figure", async () => {
    const s = await setup("sum");
    const thisMonth = periodStart(new Date(), "month", JANUARY);
    const send = async (v: number) => expect((await submitObservation(s.annActor, s.m.slug, { value: v, period: thisMonth })).ok).toBe(true);
    await send(5); await send(7);
    const p = await consolidationPreview(s.ownerActor, s.m.id, thisMonth);
    if (!p.ok) throw new Error(p.why);
    expect(p.open).toBe(true);
    expect(await consolidatePeriod(s.ownerActor, s.m.id, thisMonth, p.token)).toMatchObject({ ok: true });
    await send(1);
    const { data } = await db().from("observations").select("id, value, value_sealed").eq("metric_id", s.m.id).eq("period_start", thisMonth);
    expect((await opened("observations", s.w.id, data ?? [])).map((r) => Number(r.value))).toEqual([13]);
  });

  it("consolidates a locked period that still holds readings, and refuses one waiting for Approval", async () => {
    const s = await setup("average");
    for (const v of [2, 4, 6]) await s.send(v);
    const set = (state: string) => db().from("period_states").upsert({ metric_id: s.m.id, period_start: period, state });
    expect((await set("approval")).error).toBeNull();
    expect(await consolidationPreview(s.ownerActor, s.m.id, period)).toMatchObject({ ok: false, why: expect.stringMatching(/Approval/) });
    expect((await set("locked")).error).toBeNull();
    const p = await consolidationPreview(s.ownerActor, s.m.id, period);
    if (!p.ok) throw new Error(p.why);
    expect(await consolidatePeriod(s.ownerActor, s.m.id, period, p.token)).toMatchObject({ ok: true, readings: 3, figure: 4 });
  });

  it("refuses a period whose value was rejected, also with a preview taken before", async () => {
    const s = await setup("sum");
    for (const v of [1, 2, 3]) await s.send(v);
    const p = await consolidationPreview(s.ownerActor, s.m.id, period);
    if (!p.ok) throw new Error(p.why);
    expect((await db().from("period_states").upsert({ metric_id: s.m.id, period_start: period, state: "submitted", rejected: true })).error).toBeNull();
    const refused = { ok: false, why: expect.stringMatching(/rejected/) };
    expect(await consolidationPreview(s.ownerActor, s.m.id, period)).toEqual(refused);
    expect(await consolidatePeriod(s.ownerActor, s.m.id, period, p.token)).toEqual(refused);
    expect((await s.raw()).filter((r) => r.summary_part === null)).toHaveLength(3);
  });

  it("refuses a Guest, even one who owns the Metric, and an Access Key", async () => {
    const s = await setup("sum");
    for (const v of [1, 2, 3]) await s.send(v);
    // The database gives a Guest no Metric to own, so the owner here is a member who acts with a Guest's role.
    const guest = await s.w.person("member");
    await s.w.share(s.m.id, guest);
    expect((await db().from("metrics").update({ owner_id: guest }).eq("id", s.m.id)).error).toBeNull();
    expect(await canConsolidate(s.w.actor(guest, "member"), s.m.id)).toBe(true);
    const guestActor = s.w.actor(guest, "guest");
    await expect(consolidationPreview(guestActor, s.m.id, period)).rejects.toThrow(/Only Owners/);
    await expect(consolidatePeriod(guestActor, s.m.id, period, "3:1")).rejects.toThrow(/Only Owners/);
    // A key's Actor is its own type, so no caller can pass one; the check holds all the same.
    const keyActor = { ...s.ownerActor, key: {} } as unknown as Actor;
    expect(await canConsolidate(keyActor, s.m.id)).toBe(false);
    await expect(consolidatePeriod(keyActor, s.m.id, period, "3:1")).rejects.toThrow();
    expect((await s.raw()).filter((r) => r.summary_part === null)).toHaveLength(3);
  });
});
