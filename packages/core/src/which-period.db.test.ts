// Which period a value without one is for, against the real database (spec 0077, "which period", #1519): while the
// period that ended last has no value although the Metric's Workflow asks for it, an assistant is asked, a program's
// answer names it, a Feed is unchanged, and a key that may not read metrics learns nothing.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FeedActor, KeyActor } from "./actor";
import { actorForKey, actorForSecret, createAccessKey } from "./access-keys";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, submitFeedObservations } from "./feeds";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import type { SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";
import { saveWorkflow, setMetricWorkflow } from "./workflows";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const running = () => periodStart(new Date(), "month", JANUARY);
const ended = () => shiftPeriod(running(), "month", -1);

/** A monthly Metric its Owner submits to, made 100 days ago, with a Workflow unless `dueWorkingDays` is null. At 30
 * working days the Due Date of the month that ended is always still ahead of today. */
async function monthly(dueWorkingDays: number | null = 30) {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const m = await w.metric(sara, { submission_rule: "overwrite", sources: ["web_form", "api"] });
  await w.token(m.id, sara);
  await db().from("metrics").update({ created_at: new Date(Date.now() - 100 * 86_400_000).toISOString() }).eq("id", m.id);
  if (dueWorkingDays !== null) await setMetricWorkflow(w.actor(sara), m.id, await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays, steps: [{ type: "publish", lock: false }] }));
  const key = async (scopes: ("metrics:read" | "values:submit")[] = ["metrics:read", "values:submit"]) => {
    const { secret } = await createAccessKey(w.actor(sara), { name: "Assistant", scopes, expiresOn: inDays(30) });
    return (await actorForKey(secret)) as KeyActor;
  };
  return { w, sara, m, key };
}

/** The periods that hold a value, oldest first. */
async function periodsOf(metricId: number) {
  const { data } = await db().from("observations").select("period_start").eq("metric_id", metricId).order("period_start");
  return (data ?? []).map((o) => o.period_start);
}

describe("a value that names no period, while the last one is missing", () => {
  it("is not recorded for an assistant, which is told both periods", async () => {
    const { m, key } = await monthly();
    const r = await submitObservation(await key(), m.slug, { value: 50, ask_which_period: true }, quiet());
    expect(r).toMatchObject({ ok: false, reason: "which_period" });
    expect(r.detail).toContain(`period ${ended()}`);
    expect(r.detail).toContain(`period ${running()}`);
    expect(await periodsOf(m.id)).toEqual([]);
  });

  it("goes to the running period for a program, which is told the missing one", async () => {
    const { m, key } = await monthly();
    expect(await submitObservation(await key(), m.slug, { value: 50 }, quiet())).toMatchObject({ ok: true, period: running(), missing_period: ended() });
    expect(await periodsOf(m.id)).toEqual([running()]);
  });

  it("goes to the running period for a Feed, whose answer is unchanged", async () => {
    const { w, sara, m } = await monthly();
    const { id: feedId } = await createFeed(w.actor(sara), "CRM");
    await addFeedToMetric(w.actor(sara), m.id, feedId);
    const { secret } = await createFeedKey(w.actor(sara), feedId, { name: "Nightly", expiresOn: inDays(30) });
    const [r] = await submitFeedObservations((await actorForSecret(secret)) as FeedActor, [{ metric: m.slug, value: 50 }], quiet());
    expect(r).toMatchObject({ status: "recorded", period: running() });
    expect(r).not.toHaveProperty("missing_period");
    expect(await periodsOf(m.id)).toEqual([running()]);
  });

  it("tells a key that may not read metrics nothing, and takes its value as before, even when it asks to be asked", async () => {
    const { m, key } = await monthly();
    const r = await submitObservation(await key(["values:submit"]), m.slug, { value: 50, ask_which_period: true }, quiet());
    // The question for a note comes whatever the value is, so it tells this key nothing.
    expect(r).toEqual({ ok: true, status: "recorded", period: running(), value: 50, detail: "Recorded.", value_note_wanted: true });
    expect(await periodsOf(m.id)).toEqual([running()]);
  });

  it("takes a named period as it is", async () => {
    const { m, key } = await monthly();
    const r = await submitObservation(await key(), m.slug, { value: 50, period: running(), ask_which_period: true }, quiet());
    expect(r).toMatchObject({ ok: true, period: running() });
    expect(r).not.toHaveProperty("missing_period");
  });
});

describe("a value that names no period, with nothing asked for", () => {
  /** Both kinds of sender: recorded for the running period, with no word about another one. */
  async function unchanged(m: { id: number; slug: string }, actor: KeyActor) {
    for (const ask_which_period of [true, false]) {
      const r = await submitObservation(actor, m.slug, { value: 50, ask_which_period }, quiet());
      expect(r).toMatchObject({ ok: true, period: running() });
      expect(r).not.toHaveProperty("missing_period");
    }
  }

  it("is unchanged for a Metric without a Workflow", async () => {
    const { m, key } = await monthly(null);
    await unchanged(m, await key());
  });

  it("is unchanged once the last period has a value", async () => {
    const { w, sara, m, key } = await monthly();
    await w.value(m.id, ended(), 40, sara);
    await unchanged(m, await key());
  });

  it("is unchanged when the last period is locked", async () => {
    const { w, m, key } = await monthly();
    await db().from("period_states").insert({ metric_id: m.id, period_start: ended(), state: "locked", workspace_id: w.id });
    await unchanged(m, await key());
  });

  it("is unchanged for a Metric made after the period ended", async () => {
    const { m, key } = await monthly();
    await db().from("metrics").update({ created_at: new Date().toISOString() }).eq("id", m.id);
    await unchanged(m, await key());
  });

  it("is unchanged when the period was due before the Metric began following a Workflow, unless it was asked", async () => {
    const { w, sara, m, key } = await monthly(0);
    const actor = await key();
    await unchanged(m, actor);
    await db().from("prompts").insert({ workspace_id: w.id, metric_id: m.id, submitter_id: sara, source: "web_form", text: "What?", period_start: ended() });
    expect(await submitObservation(actor, m.slug, { value: 60, ask_which_period: true }, quiet())).toMatchObject({ ok: false, reason: "which_period" });
  });
});
