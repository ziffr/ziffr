// Forecasts against the real database (ticket #3507; GLOSSARY: Forecast): stored apart from actual values, the words of a
// refusal, and what Undo refuses.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { getThreads } from "./api";
import type { Actor } from "./actor";
import { db } from "./db";
import { heldPeriods } from "./workspace-data";
import { deleteForecasts, withdrawForecasts } from "./forecast-values";
import { updateMetricDetails } from "./metrics";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { recordingOffer, recordOwnValue } from "./record-own-value";
import { decideCorrection, type SubmissionEffects } from "./submissions";
import { valuesOf, workspace } from "./test/db-fixtures";
import { UNDO_REFUSALS, undoValue } from "./undo-value";
import { forecastLines } from "./value-notes";
import { approve, sendBack } from "./workflow-engine";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const effects = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) as never });
const next = () => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", 1);

async function setUp() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ann = await w.person("member"); const gus = await w.person("guest");
  const m = await w.metric(sara, { name: "Pipeline" });
  for (const p of [ann, gus]) { await w.token(m.id, p); await w.share(m.id, p); }
  await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
  const record = (who: string, value: string) => recordOwnValue(w.actor(who), m.id, { value, period: next() }, effects());
  const stored = async () => (await db().from("forecasts").select("id").eq("metric_id", m.id).throwOnError()).data ?? [];
  const undo = () => undoValue(w.actor(ann), { metric: m.slug, period: next() });
  return { w, sara, ann, gus, m, record, stored, undo };
}

describe("forecasts", () => {
  it("leaves the form on the running period, not on the furthest one ahead", async () => {
    const { w, ann, m } = await setUp();
    const offer = (await recordingOffer(w.actor(ann), m.id))!;
    const ahead = offer.periods.filter((p) => p.label.endsWith("(forecast)"));
    expect(ahead).toHaveLength(8);
    expect(offer.current).toBe(offer.periods[ahead.length]!.start);
  });

  it("are no actual value", async () => {
    const { ann, m, record, stored } = await setUp();
    expect(await record(ann, "5")).toMatchObject({ ok: true });
    expect(await stored()).toHaveLength(1);
    expect(await valuesOf(m.id)).toEqual([]);
  });

  /** A range of 1234 to 5678, so that its numbers are recognisable in whatever is told. */
  async function ranged() {
    const s = await setUp();
    await setAllowedRange(s.w.actor(s.sara), s.m.id, { min: 1234, max: 5678 });
    const rows = async () => (await db().from("forecasts").select("id, held, approved_by, approval_action_id").eq("metric_id", s.m.id).order("seq").throwOnError()).data ?? [];
    const task = async () => Number((await rows()).find((r) => r.approval_action_id !== null)!.approval_action_id);
    const asked = async (who: string, role: Actor["role"]) => JSON.stringify(await getThreads(s.w.actor(who, role), s.m.slug, next()));
    return { ...s, rows, task, asked };
  }
  const figures = /1234|1,234|5678|5,678|9999|9,999/;

  it("outside the Allowed range wait for Approval, and no Guest reads the question's figures, before or after", async () => {
    const { w, sara, ann, gus, record, rows, task, asked } = await ranged();
    expect(await record(ann, "9999")).toMatchObject({ ok: true });
    expect(await rows()).toMatchObject([{ held: true, approved_by: null }]);
    const id = await task();
    expect(await asked(sara, "owner")).toMatch(figures);
    expect(await asked(gus, "guest")).toContain("A value to approve.");
    expect(await asked(gus, "guest")).not.toMatch(figures);
    await approve(w.id, id, sara);
    expect(await rows()).toMatchObject([{ held: false, approved_by: sara }]);
    expect(await asked(gus, "guest")).not.toMatch(figures);
  });

  it("sent back are deleted", async () => {
    const { w, sara, ann, record, rows, task } = await ranged();
    await record(ann, "9999");
    await sendBack(w.id, await task(), sara, "Too high.");
    expect(await rows()).toEqual([]);
  });

  it("that somebody approved are not undone by their sender", async () => {
    const { w, sara, ann, record, rows, task, undo } = await ranged();
    await record(ann, "9999");
    await approve(w.id, await task(), sara);
    await expect(undo()).rejects.toThrow(UNDO_REFUSALS.approved);
    await withdrawForecasts(w.id, (await db().from("forecasts").select("metric_id").eq("workspace_id", w.id).limit(1).single().throwOnError()).data!.metric_id, next(), ann);
    expect(await rows()).toHaveLength(1);
  });

  it("held are not named to a Guest, in the answer to the next value or after an Undo", async () => {
    const { w, gus, m, record } = await ranged();
    await record(gus, "9999");
    expect(JSON.stringify(await record(gus, "2000"))).not.toMatch(/9999|9,999/);
    const left = await undoValue(w.actor(gus, "guest"), { metric: m.slug, period: next() });
    expect(left).toMatchObject({ empty: false, value: null });
  });

  it("an accepted out-of-range Correction holds the period for every reader a Guest is", async () => {
    const { w, sara, ann, m, record } = await ranged();
    await record(ann, "2000");
    const action = await w.action({ metric_id: m.id, period_start: next(), asker_id: ann, assignee_id: sara });
    const msg = (await db().from("thread_messages").insert({ workspace_id: w.id, action_id: action, author_id: ann, body: "x", correction_value: 9999, correction_status: "proposed" }).select("id").single().throwOnError()).data!;
    await decideCorrection(w.actor(sara, "owner"), msg.id, true);
    expect([...(await heldPeriods(w.id, m.id))]).toEqual([next()]);
  });

  it("are not decided by Correction by the person who entered them, either way", async () => {
    const { w, sara, ann, m, record } = await setUp();
    await record(ann, "5");
    await db().from("forecasts").update({ entered_by: sara }).eq("metric_id", m.id).throwOnError();
    const action = await w.action({ metric_id: m.id, period_start: next(), asker_id: ann, assignee_id: sara });
    const msg = (await db().from("thread_messages").insert({ workspace_id: w.id, action_id: action, author_id: ann, body: "x", correction_value: 6, correction_status: "proposed" }).select("id").single().throwOnError()).data!;
    for (const accept of [true, false]) await expect(decideCorrection(w.actor(sara, "owner"), msg.id, accept)).rejects.toThrow("You entered this value");
  });

  it("keep their note sealed away from actual values, and go with their Metric and its Retention", async () => {
    const { w, ann, m, stored } = await setUp();
    await recordOwnValue(w.actor(ann), m.id, { value: "5", period: next(), note: "the big deal slips" }, effects());
    expect(await forecastLines(w.actor(ann), m.id)).toMatchObject([{ period: next(), note: "the big deal slips", waiting: null }]);
    expect((await db().from("value_notes").select("id").eq("metric_id", m.id).throwOnError()).data).toEqual([]);
    await deleteForecasts(w.id, m.id, periodStart(new Date(), "month", JANUARY));
    expect(await stored()).toHaveLength(1);
    await deleteForecasts(w.id, m.id, next());
    expect(await stored()).toEqual([]);
  });

  it("are undone by their sender", async () => {
    const { ann, record, stored, undo } = await setUp();
    await record(ann, "5");
    expect(await undo()).toMatchObject({ empty: true });
    expect(await stored()).toEqual([]);
  });

  it.each(["archived", "locked", "corrected"] as const)("are not undone when %s", async (why) => {
    const { w, sara, ann, m, record, stored, undo } = await setUp();
    await record(ann, "5");
    if (why === "archived") await w.patchMetric(m.id, { archived_at: new Date().toISOString() });
    if (why === "locked") await w.lock(m.id, next());
    if (why === "corrected") {
      const id = await w.action({ metric_id: m.id, period_start: next(), asker_id: sara, assignee_id: ann });
      await db().from("thread_messages").insert({ workspace_id: w.id, action_id: id, author_id: ann, body: "x", correction_status: "accepted" }).throwOnError();
    }
    await expect(undo()).rejects.toThrow(UNDO_REFUSALS[why]);
    expect(await stored()).toHaveLength(1);
  });
});
