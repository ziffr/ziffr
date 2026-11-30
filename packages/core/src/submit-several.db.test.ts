// Several values in one call against the real database (spec 0077, #1547; GLOSSARY: Access Key, Value Note, Undo): each
// value is answered on its own and a refused one stops no other, a Metric the creator does not see answers as one that
// does not exist, notes are kept with their values, a key that may not read metrics learns nothing from the call, one
// Idempotency-Key covers it, and each recorded value can be undone.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { once, submitObservations, undoObservation, VALUES_PER_CALL } from "./api-submissions";
import { db } from "./db";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import type { SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";
import { noteEntries, NOTE_MAX, NOTES_PER_PERIOD } from "./value-note-store";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const running = () => periodStart(new Date(), "month", JANUARY);
const ended = () => shiftPeriod(running(), "month", -1);

/** Two monthly Metrics a member submits to by API, one of another person's that they do not see, and keys of theirs. */
async function shop() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ben = await w.person("member");
  const over = { submission_rule: "overwrite" as const, sources: ["web_form" as const, "api" as const] };
  const orders = await w.metric(ben, over);
  const once_ = await w.metric(ben, { ...over, submission_rule: "reject" });
  const hidden = await w.metric(sara, over);
  await w.token(orders.id, ben);
  await w.token(once_.id, ben);
  const key = async (scopes: ("metrics:read" | "values:submit")[] = ["metrics:read", "values:submit"]) => {
    const { secret } = await createAccessKey(w.actor(ben), { name: "Assistant", scopes, expiresOn: inDays(30) });
    return (await actorForKey(secret)) as KeyActor;
  };
  return { w, orders, once_, hidden, key };
}

/** The values a Metric holds, oldest period first. */
async function valuesOf(metricId: number) {
  const { data } = await db().from("observations").select("period_start").eq("metric_id", metricId).order("period_start");
  return (data ?? []).map((o) => o.period_start);
}

describe("several values in one call", () => {
  it("answers each on its own, in order, and a refused one stops no other", async () => {
    const { w, orders, once_, hidden, key } = await shop();
    const { results, untouched } = await submitObservations(await key(), [
      { metric: once_.slug, value: 1, period: "last" },
      { metric: once_.slug, value: 2, period: "last" },
      { metric: hidden.slug, value: 3 },
      { metric: "no-such-metric", value: 4 },
      { metric: orders.slug, value: 5, period: "last_week" },
      { metric: orders.slug, value: 6, period: "last", note: "Trade fair week" },
    ], quiet());
    expect(results.map((r) => r.status)).toEqual(["recorded", "refused", "refused", "refused", "refused", "recorded"]);
    expect(results.map((r) => (r.status === "refused" ? r.code : null))).toEqual([null, "unprocessable", "not_found", "not_found", "unprocessable", null]);
    // Hidden and absent are one answer, so the call tells nothing about what exists.
    expect({ ...results[2], metric: "" }).toEqual({ ...results[3], metric: "" });
    expect(results[5]).toMatchObject({ period: ended(), value: 6, note: { saved: true } });
    expect(untouched).toBe(false);
    expect(await valuesOf(once_.id)).toEqual([ended()]);
    expect(await valuesOf(orders.id)).toEqual([ended()]);
    expect(await valuesOf(hidden.id)).toEqual([]);
    expect((await noteEntries(w.id, orders.id, ended())).map((n) => n.words)).toEqual(["Trade fair week"]);
  });

  it("keeps the value of an item whose note is too long, and says the note was not saved", async () => {
    const { w, orders, key } = await shop();
    const { results } = await submitObservations(await key(), [{ metric: orders.slug, value: 7, period: "last", note: "x".repeat(NOTE_MAX + 1) }], quiet());
    expect(results[0]).toMatchObject({ status: "recorded", note: { saved: false } });
    expect(await valuesOf(orders.id)).toEqual([ended()]);
    expect(await noteEntries(w.id, orders.id, ended())).toEqual([]);
  });

  it("tells a key that may not read metrics nothing about what a period holds", { timeout: 120_000 }, async () => {
    const { orders, key } = await shop();
    const reader = await key();
    const filled = await submitObservations(reader, Array.from({ length: NOTES_PER_PERIOD }, (_, i) => ({ metric: orders.slug, value: i, period: "last", note: `Note ${i}` })), quiet());
    expect(filled.results.every((r) => r.status === "recorded" && r.note?.saved)).toBe(true);
    const item = [{ metric: orders.slug, value: 99, period: "last", note: "One more" }];
    const told = (await submitObservations(reader, item, quiet())).results[0]!;
    const blind = (await submitObservations(await key(["values:submit"]), item, quiet())).results[0]!;
    expect(told.note).toMatchObject({ saved: false });
    expect(blind).toEqual({ metric: orders.slug, status: "recorded", period: ended(), value: 99, detail: "Recorded.", note: { saved: false, reason: "The note could not be saved. The value stands." } });
  });

  it("is covered by one Idempotency-Key: a retry replays the answers and records nothing", async () => {
    const { orders, key } = await shop();
    const actor = await key();
    const items = [{ metric: orders.slug, value: 1, period: "last" }, { metric: orders.slug, value: 2, period: "current" }];
    const answer = vi.fn(async () => ({ status: 200, body: await submitObservations(actor, items, quiet()) }));
    const first = await once(actor, "several-1", { items }, answer);
    expect(await once(actor, "several-1", { items }, answer)).toMatchObject({ ...first, replayed: true });
    expect(await once(actor, "several-1", { items: items.slice(1) }, answer)).toEqual({ conflict: "different_body" });
    expect(answer).toHaveBeenCalledTimes(1);
    expect(await valuesOf(orders.id)).toEqual([ended(), running()]);
  });

  it("lets each recorded value be undone on its own", async () => {
    const { orders, key } = await shop();
    const actor = await key();
    await submitObservations(actor, [{ metric: orders.slug, value: 1, period: "last" }, { metric: orders.slug, value: 2, period: "current" }], quiet());
    expect(await undoObservation(actor, orders.slug, { period: ended() }, { type: "api" })).toMatchObject({ empty: true });
    expect(await valuesOf(orders.id)).toEqual([running()]);
  });

  it("says when nothing at all happened, and bounds the list", async () => {
    const { orders, key } = await shop();
    const actor = await key();
    expect(await submitObservations(actor, [{ metric: orders.slug, value: 1, period: "yesterday" }], quiet())).toMatchObject({ untouched: true });
    await expect(submitObservations(actor, [], quiet())).rejects.toThrow(`1 to ${VALUES_PER_CALL}`);
    await expect(submitObservations(actor, Array.from({ length: VALUES_PER_CALL + 1 }, () => ({ metric: orders.slug, value: 1 })), quiet())).rejects.toThrow(`1 to ${VALUES_PER_CALL}`);
    await expect(submitObservations(await key(["metrics:read"]), [{ metric: orders.slug, value: 1 }], quiet())).rejects.toThrow();
    expect(await valuesOf(orders.id)).toEqual([]);
  });
});
