// Forecasts in their own table, the ways around them that a review found (ticket #3507; GLOSSARY: Forecast, Contact,
// Metric Record, Retention, Correction, Allowed range).
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { db } from "./db";
import { buildMetricRecord } from "./metric-record";
import { updateMetricDetails } from "./metrics";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { recordOwnValue } from "./record-own-value";
import { retentionJob } from "./retention-job";
import { retentionPreview } from "./retention-setting";
import { decideCorrection, type SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";
import { undoValue } from "./undo-value";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const effects = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) as never });
const next = () => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", 1);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function setUp(metric: Record<string, unknown> = {}) {
  const w = await workspace(); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const sara = await w.person("owner"); const ann = await w.person("member");
  const m = await w.metric(sara, { name: "Pipeline", ...metric });
  await w.token(m.id, ann); await w.share(m.id, ann);
  await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
  const record = (value: string, note?: string) => recordOwnValue(w.actor(ann), m.id, { value, period: next(), note }, effects());
  const rows = async () => (await db().from("forecasts").select("*").eq("metric_id", m.id).order("seq").throwOnError()).data ?? [];
  const insert = (period: string, more: Record<string, unknown> = {}) => db().from("forecasts").insert({ id: randomUUID(), workspace_id: w.id, metric_id: m.id, period_start: period, value: 2, source: "api", ...more }).throwOnError();
  return { w, sara, ann, m, record, rows, insert };
}

describe("a forecast", () => {
  it("follows a Contact merged into a person, who then cannot approve it as another", async () => {
    const { w, sara, m, rows, insert } = await setUp();
    const contact = await w.contact({ email: `${m.slug}@practice.invalid` });
    await insert(next(), { submitter_id: contact, entered_by: sara, approved_by: contact, held: true });
    await insert(next(), { submitter_id: sara, entered_by: contact });
    expect((await db().rpc("merge_contact", { ws: w.id, contact, person: sara })).error).toBeNull();
    expect(await rows()).toMatchObject([{ submitter_id: sara, entered_by: null, approved_by: sara }, { submitter_id: sara, entered_by: null }]);
  });

  it("alone makes somebody without a membership a former person", async () => {
    const { w, m, insert } = await setUp();
    const gone = await w.contact({ email: `gone-${m.slug}@practice.invalid` });
    await insert(next(), { submitter_id: gone });
    const { data } = await db().rpc("former_person_ids", { ws: w.id }).throwOnError();
    expect((data as { person_id: string }[]).map((r) => r.person_id)).toContain(gone);
  });

  it("is in the Metric Record, with its note, state and parts, and changes the fingerprint", async () => {
    const { w, sara, m, record } = await setUp();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 100 });
    const before = (await buildMetricRecord(w.actor(sara, "owner"), [m.id])).digest;
    await record("999", "the big deal slips");
    const after = await buildMetricRecord(w.actor(sara, "owner"), [m.id]);
    const text = after.metrics[0]!.files.find((f) => f.name === "forecasts.csv")!.text;
    expect(text).toContain("999");
    expect(text).toContain("the big deal slips");
    expect(text).toContain("waiting for approval");
    expect(after.digest).not.toBe(before);
  });

  it("of an old period without any value goes in the Retention job", async () => {
    const { w, sara, m, rows, insert } = await setUp({ period: "day", aggregation: "sum" });
    await w.value(m.id, inDays(-10), 1, sara);
    const actor = w.actor(sara, "owner");
    const retention = { keep_months: 25, then: "delete" } as const;
    const p = await retentionPreview(actor, m.id, retention);
    const cap = { id: randomUUID(), confirmed_on: inDays(0), periods: p.periods, values: p.values, held_back_periods: p.heldBack, held_back_values: p.heldBackValues };
    await db().from("metrics").update({ retention, retention_pending: null, retention_cap: cap }).eq("id", m.id).throwOnError();
    await insert(inDays(-900));
    await insert(inDays(30));
    await retentionJob(undefined, { workspaceId: w.id });
    expect((await rows()).map((r) => r.period_start)).toEqual([inDays(30)]);
  });

  it("leaves a Correction proposed when it cannot be saved", async () => {
    const { w, sara, ann, m, record, rows } = await setUp();
    await record("5");
    const action = await w.action({ metric_id: m.id, period_start: next(), asker_id: ann, assignee_id: sara });
    const { data } = await db().from("thread_messages").insert({ workspace_id: w.id, action_id: action, author_id: ann, body: "Rather this.", correction_value: 7, correction_status: "proposed" }).select("id").single().throwOnError();
    const client = db();
    const from = client.from.bind(client);
    const spy = vi.spyOn(client, "from").mockImplementation(((table: string) => {
      const query = from(table);
      if (table === "forecasts") query.insert = (() => Promise.resolve({ error: { message: "no", code: "x" } })) as never;
      return query;
    }) as never);
    cleanups.unshift(async () => { spy.mockRestore(); });
    await expect(decideCorrection(w.actor(sara, "owner"), Number(data!.id), true, { notifyDecision: vi.fn(async () => {}), afterValue: vi.fn(async () => []) as never })).rejects.toThrow("could not be saved");
    spy.mockRestore();
    expect((await db().from("thread_messages").select("correction_status").eq("id", data!.id).single().throwOnError()).data).toEqual({ correction_status: "proposed" });
    expect(await rows()).toHaveLength(1);
  });

  it("brought back by Undo is held when the Allowed range no longer takes it", async () => {
    const { w, sara, ann, m, record, rows } = await setUp();
    await record("500");
    await record("50");
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 100 });
    await undoValue(w.actor(ann), { metric: m.slug, period: next() });
    const left = await rows();
    expect(left).toMatchObject([{ held: true, approved_by: null }]);
    expect(left[0].approval_action_id).not.toBeNull();
  });
});
