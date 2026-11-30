// Period words against the real database (spec 0077, #1558; GLOSSARY: Period, Access Key, Undo): a value, an Undo and a
// Thread read take the person's word, a word of another unit records nothing, a key that may not read metrics learns no
// name from it, and a retry under the same Idempotency-Key never records a second value, whatever day it comes on.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { getThreads } from "./api";
import { once, submitObservation, undoObservation } from "./api-submissions";
import { db } from "./db";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import type { SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const running = () => periodStart(new Date(), "month", JANUARY);
const ended = () => shiftPeriod(running(), "month", -1);

/** A monthly Metric its Owner submits to by API, and keys of theirs. */
async function monthly() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const m = await w.metric(sara, { submission_rule: "overwrite", sources: ["web_form", "api"] });
  await w.token(m.id, sara);
  const key = async (scopes: ("metrics:read" | "values:submit")[] = ["metrics:read", "values:submit"]) => {
    const { secret } = await createAccessKey(w.actor(sara), { name: "Assistant", scopes, expiresOn: inDays(30) });
    return (await actorForKey(secret)) as KeyActor;
  };
  return { m, key };
}

/** The periods that hold a value, one entry per value, oldest first. */
async function periodsOf(metricId: number) {
  const { data } = await db().from("observations").select("period_start").eq("metric_id", metricId).order("period_start");
  return (data ?? []).map((o) => o.period_start);
}

describe("a value named by a word", () => {
  it("goes to the period the word means, with no question about another", async () => {
    const { m, key } = await monthly();
    const actor = await key();
    expect(await submitObservation(actor, m.slug, { value: 40, period: "last_month", ask_which_period: true }, quiet())).toMatchObject({ ok: true, period: ended() });
    expect(await submitObservation(actor, m.slug, { value: 41, period: "current" }, quiet())).toMatchObject({ ok: true, period: running() });
    expect(await periodsOf(m.id)).toEqual([ended(), running()]);
  });

  it("records nothing for a word of another unit, and names the Metric's Period", async () => {
    const { m, key } = await monthly();
    const r = await submitObservation(await key(), m.slug, { value: 40, period: "last_week" }, quiet());
    expect(r).toMatchObject({ ok: false, reason: "wrong_unit" });
    expect(r.detail).toContain("one value a month");
    expect(await periodsOf(m.id)).toEqual([]);
  });

  it("tells a key that may not read metrics the Period it must name, and no name of the Metric", async () => {
    const { m, key } = await monthly();
    const { data } = await db().from("metrics").select("name").eq("id", m.id).single();
    const r = await submitObservation(await key(["values:submit"]), m.slug, { value: 40, period: "yesterday" }, quiet());
    expect(r).toMatchObject({ ok: false, reason: "wrong_unit" });
    expect(r.detail).toContain("this Metric");
    expect(r.detail).not.toContain(data!.name);
    expect(await periodsOf(m.id)).toEqual([]);
  });

  it("is answered once under an Idempotency-Key: a retry replays it and records nothing", async () => {
    const { m, key } = await monthly();
    const actor = await key();
    const body = { slug: m.slug, value: 40, period: "last" };
    const answer = vi.fn(async () => {
      const r = await submitObservation(actor, m.slug, { value: 40, period: "last" }, quiet());
      return { status: 201, body: { period: r.ok ? r.period : null } };
    });
    expect(await once(actor, "retry-1", body, answer)).toMatchObject({ status: 201, body: { period: ended() } });
    // The stored answer is found by the words as sent, so a day on which "last" means something else changes nothing.
    expect(await once(actor, "retry-1", body, answer)).toMatchObject({ status: 201, body: { period: ended() }, replayed: true });
    expect(answer).toHaveBeenCalledTimes(1);
    expect(await periodsOf(m.id)).toEqual([ended()]);
  });

  it("names the period of an Undo and of a Thread read, and refuses another unit", async () => {
    const { m, key } = await monthly();
    const actor = await key();
    await submitObservation(actor, m.slug, { value: 40, period: "last" }, quiet());
    expect(await getThreads(actor, m.slug, "last_month")).toMatchObject({ period: ended(), threads: [] });
    await expect(getThreads(actor, m.slug, "last_week")).rejects.toThrow("one value a month");
    await expect(undoObservation(actor, m.slug, { period: "last_week" }, { type: "api" })).rejects.toThrow("Nothing was undone.");
    expect(await undoObservation(actor, m.slug, { period: "last_month" }, { type: "api" })).toMatchObject({ period: ended(), empty: true });
  });
});
