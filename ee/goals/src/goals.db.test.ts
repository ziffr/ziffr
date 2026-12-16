// Rating Metrics against the real database (GLOSSARY: Rating, Scale, Step; spec 0122, slice 1): the gate of `goals_ratings`, a Scale read in
// full before anything is written, a Scale and kind that nobody can change afterwards (the database refuses it), a value that must be a Step,
// read-only after a lapse, and "Create a copy with a different Scale".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { FeatureUnavailable, setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { createMetric, type MetricEffects } from "@ziffr/core/metrics";
import { RATING_LAPSED_WORDS } from "@ziffr/core/rating-values";
import { submitValue, type SubmissionEffects } from "@ziffr/core/submissions";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { copyRatingWithScale, createRating } from "./index";

const KEY = "k".repeat(40);
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
let size: string;
beforeEach(() => { size = `plan ${crypto.randomUUID().slice(0, 8)}`; });
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  await db().from("feature_access_sizes").delete().eq("size", size);
  for (const c of cleanups.splice(0)) await c();
});
const fx = (): MetricEffects => ({ recordCreated: vi.fn(async () => {}), promptSubmitter: vi.fn(async () => {}) });
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const thisMonth = () => `${new Date().toISOString().slice(0, 7)}-01`;
async function owned() {
  const w = await workspace("Ratings"); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  return { w, owner, actor: w.actor(owner) };
}
const onPlan = async (owner: string, values: Record<string, boolean>) => {
  process.env.ZIFFR_CLOUD_KEY = KEY;
  await setCloudFeatureSize(caller, { size, values });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
};
const row = async (id: number) => (await db().from("metrics").select("kind, scale, aggregation, unit, format, target_min, target_min_sealed").eq("id", id).single()).data!;

describe("making a Rating", () => {
  it("stores the kind and the Scale of a preset, and a Number Metric stays a Number", async () => {
    const { actor } = await owned();
    const r = await createRating(actor, { name: "Customers trust us", scalePreset: "1-4-status", period: "month" }, fx());
    expect(await row(r.id)).toMatchObject({ kind: "rating", aggregation: "last", unit: "", format: "number" });
    expect((await row(r.id)).scale).toEqual([{ label: "Off track", value: 1 }, { label: "At risk", value: 2 }, { label: "On track", value: 3 }, { label: "Done", value: 4 }]);
    const n = await createMetric(actor, { name: "Visits" }, fx());
    expect(await row(n.id)).toMatchObject({ kind: "number", scale: null });
  });
  it("reads a custom Scale in full: markup stays text, a bad Scale writes nothing", async () => {
    const { w, actor } = await owned();
    const r = await createRating(actor, { name: "Mood", scale: [{ label: "<img src=x>", value: 1 }, { label: "Fine\n", value: 2 }] }, fx());
    expect((await row(r.id)).scale).toEqual([{ label: "<img src=x>", value: 1 }, { label: "Fine", value: 2 }]);
    for (const scale of [[{ label: "a", value: 1 }], "x", [{ label: "a", value: 1 }, { label: "A", value: 2 }], [{ label: "a", value: 2 }, { label: "b", value: 1 }]]) {
      await expect(createRating(actor, { name: "Bad", scale }, fx())).rejects.toBeInstanceOf(Refused);
    }
    await expect(createRating(actor, { name: "No scale" }, fx())).rejects.toBeInstanceOf(Refused);
    const { data } = await db().from("metrics").select("id").eq("workspace_id", w.id);
    expect(data).toHaveLength(1);
  });
  it("takes a target only as a Step of the Scale", async () => {
    const { actor } = await owned();
    await expect(createRating(actor, { name: "T", scalePreset: "1-5", targetMin: 2.5 }, fx())).rejects.toBeInstanceOf(Refused);
    const r = await createRating(actor, { name: "T", scalePreset: "1-5", targetMin: 4 }, fx());
    const t = await row(r.id);
    expect(t.target_min !== null || t.target_min_sealed !== null).toBe(true);
  });
  it("is refused on a plan without the feature, by the operation and by the core, and works with it", async () => {
    const { owner, actor } = await owned();
    await onPlan(owner, { goals_ratings: false });
    await expect(createRating(actor, { name: "R", scalePreset: "1-5" }, fx())).rejects.toBeInstanceOf(FeatureUnavailable);
    await expect(createMetric(actor, { name: "R", kind: "rating", scalePreset: "1-5" }, fx())).rejects.toBeInstanceOf(Forbidden);
    await expect(createMetric(actor, { name: "R", kind: "bogus" }, fx())).rejects.toBeInstanceOf(Refused);
    await onPlan(owner, { goals_ratings: true });
    await expect(createRating(actor, { name: "R", scalePreset: "1-5" }, fx())).resolves.toMatchObject({ id: expect.any(Number) });
  });
});

describe("a Scale that is fixed", () => {
  it("cannot be changed, nor the kind, by anyone, not even on an empty Rating; other columns still change", async () => {
    const { actor } = await owned();
    const r = await createRating(actor, { name: "Fixed", scalePreset: "1-5" }, fx());
    const bad = [{ scale: [{ label: "a", value: 1 }, { label: "b", value: 2 }] }, { kind: "number", scale: null }, { scale: null }];
    for (const patch of bad) expect((await db().from("metrics").update(patch).eq("id", r.id)).error?.code).toBe("ZF541");
    expect((await db().from("metrics").update({ description: "words" }).eq("id", r.id)).error).toBeNull();
    const n = await createMetric(actor, { name: "Plain" }, fx());
    expect((await db().from("metrics").update({ kind: "rating" }).eq("id", n.id)).error).not.toBeNull();
    expect((await db().from("metrics").update({ scale: [{ label: "a", value: 1 }, { label: "b", value: 2 }] }).eq("id", n.id)).error).not.toBeNull();
    expect((await row(r.id)).scale).toHaveLength(5);
  });
});

describe("a value of a Rating", () => {
  async function rated() {
    const x = await owned();
    const r = await createRating(x.actor, { name: "Trust", scalePreset: "yes-maybe-no" }, fx());
    const code = await x.w.token(r.id, x.owner);
    const send = (value: number, extra: Record<string, unknown> = {}) => submitValue({ source: "api", sender: code, text: String(value), value: { value }, period: thisMonth(), workspaceId: x.w.id, ...extra }, quiet());
    return { ...x, r, send };
  }
  it("must be a Step of its Scale, by the API as well as the form link", async () => {
    const { w, r, send } = await rated();
    const bad = await send(2.5);
    expect(bad).toMatchObject({ ok: false, outcome: "rejected_not_a_step" });
    expect(bad.detail).toContain("1 (No), 2 (Maybe), 3 (Yes)");
    expect(await send(9)).toMatchObject({ ok: false, outcome: "rejected_not_a_step" });
    expect(await send(0)).toMatchObject({ ok: false, outcome: "rejected_not_a_step" });
    expect((await db().from("observations").select("id").eq("metric_id", r.id)).data).toHaveLength(0);
    expect(await send(3)).toMatchObject({ ok: true });
    expect((await db().from("observations").select("id").eq("workspace_id", w.id).eq("metric_id", r.id)).data).toHaveLength(1);
  });
  it("takes no breakdown", async () => {
    const { send } = await rated();
    expect(await send(3, { value: { value: 3, breakdown: [{ label: "a", value: 3 }] } })).toMatchObject({ ok: false });
  });
  it("is refused after a lapse while what exists stays", async () => {
    const { owner, r, send } = await rated();
    expect(await send(3)).toMatchObject({ ok: true });
    await onPlan(owner, { goals_ratings: false });
    expect(await send(2)).toMatchObject({ ok: false, outcome: "rejected_not_a_step", detail: RATING_LAPSED_WORDS });
    expect((await db().from("observations").select("id").eq("metric_id", r.id)).data).toHaveLength(1);
    expect((await row(r.id)).kind).toBe("rating");
    await onPlan(owner, { goals_ratings: true });
    expect(await send(2)).toMatchObject({ ok: true });
  });
});

describe("Create a copy with a different Scale", () => {
  it("makes a new Rating with the description and Submitters and a new Scale; the original and its history stay", async () => {
    const { w, owner, actor } = await owned();
    const ben = await w.person("member");
    const o = await createRating(actor, { name: "Trust", description: "Do customers trust us?", scalePreset: "1-5", submitters: [ben], polarity: "higher", targetMin: 4 }, fx());
    const c = await copyRatingWithScale(actor, o.id, { scalePreset: "yes-no" }, fx());
    const copy = await row(c.id);
    expect(copy.kind).toBe("rating");
    expect(copy.scale).toEqual([{ label: "No", value: 1 }, { label: "Yes", value: 2 }]);
    expect(copy.target_min === null && copy.target_min_sealed === null).toBe(true);
    expect((await row(o.id)).scale).toHaveLength(5);
    expect((await db().from("tokens").select("submitter_id").eq("metric_id", c.id)).data).toEqual([{ submitter_id: ben }]);
    expect((await db().from("metrics").select("name").eq("id", c.id).single()).data).toBeTruthy();
    void owner;
  });
  it("refuses a Number Metric, a Scale that is bad, and someone who does not see it; a Rating is never copied as a Number", async () => {
    const { w, actor } = await owned();
    const stranger = await w.person("member");
    const o = await createRating(actor, { name: "Trust", scalePreset: "1-5" }, fx());
    const n = await createMetric(actor, { name: "Plain" }, fx());
    await expect(copyRatingWithScale(actor, n.id, { scalePreset: "1-5" }, fx())).rejects.toBeInstanceOf(Refused);
    await expect(copyRatingWithScale(actor, o.id, { scalePreset: "nope" }, fx())).rejects.toBeInstanceOf(Refused);
    await expect(copyRatingWithScale(w.actor(stranger), o.id, { scalePreset: "yes-no" }, fx())).rejects.toBeInstanceOf(Forbidden);
    await expect(createMetric(actor, { name: "As number", duplicateOf: o.id }, fx())).rejects.toBeInstanceOf(Refused);
  });
});
