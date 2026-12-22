// Forecasts against the real database (ticket #3507; GLOSSARY: Forecast): stored apart from actual values, the words of a
// refusal, and what Undo refuses.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { submitObservation } from "./api-submissions";
import type { Actor } from "./actor";
import { db } from "./db";
import { updateMetricDetails } from "./metrics";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { recordOwnValue } from "./record-own-value";
import type { SubmissionEffects } from "./submissions";
import { valuesOf, workspace } from "./test/db-fixtures";
import { UNDO_REFUSALS, undoValue } from "./undo-value";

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
  it("are no actual value", async () => {
    const { ann, m, record, stored } = await setUp();
    expect(await record(ann, "5")).toMatchObject({ ok: true });
    expect(await stored()).toHaveLength(1);
    expect(await valuesOf(m.id)).toEqual([]);
  });

  it("outside the Allowed range are refused, with its numbers for a member only", async () => {
    const { w, sara, ann, gus, m, record, stored } = await setUp();
    await setAllowedRange(w.actor(sara), m.id, { min: 1234, max: 5678 });
    expect(JSON.stringify(await record(ann, "9"))).toContain("1234");
    const told = JSON.stringify(await record(gus, "9"));
    expect(told).toContain("outside the range");
    expect(told).not.toMatch(/1234|1,234|5678|5,678/);
    const key = { ...w.actor(ann), key: { id: "1", scopes: ["values:submit"] } } as unknown as Actor;
    const api = JSON.stringify(await submitObservation(key, m.slug, { value: 9, period: next() }, effects()));
    expect(api).toContain('"ok":false');
    expect(api).not.toMatch(/1234|1,234|5678|5,678/);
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
