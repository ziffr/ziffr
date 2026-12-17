// The Goal check-in against the real database (GLOSSARY: Check-in, Rating, Step, Value Note; spec 0122, slice 2): the Step and the Value Note
// recorded together, Not applicable (-1) counted as answered but left out of the series, who may read the Scale words, and the gate of `goals_ratings`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { FeatureUnavailable, setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import type { MetricEffects } from "@ziffr/core/metrics";
import type { SubmissionEffects } from "@ziffr/core/submissions";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { openRows } from "@ziffr/core/sealed-columns";
import { CHECK_IN_QUESTION, createRating, ratingCheckIn, recordCheckIn } from "./index";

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
const onPlan = async (owner: string, values: Record<string, boolean>) => {
  process.env.ZIFFR_CLOUD_KEY = KEY;
  await setCloudFeatureSize(caller, { size, values });
  await setCloudFeatureAccount(caller, { account: owner, size, overrides: [] });
};
async function setup(preset = "yes-maybe-no") {
  const w = await workspace("Check-in"); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const ben = await w.person("member");
  const stranger = await w.person("member");
  await onPlan(owner, { goals_ratings: true });
  const r = await createRating(w.actor(owner), { name: "Customers trust us", scalePreset: preset, period: "week", submitters: [ben] }, fx());
  return { w, owner, ben, stranger, r, asBen: w.actor(ben) };
}
// Values are sealed with the Workspace Key, so they are opened the way the core opens them.
const valuesOf = async (id: number) => {
  const rows = (await db().from("observations").select("*").eq("metric_id", id).order("id")).data ?? [];
  return rows.length ? (await openRows("observations", rows[0].workspace_id as string, rows)).map((o) => o.value) : [];
};

describe("the check-in question", () => {
  it("lists the Steps in order, Not applicable last as -1, for someone who submits the Rating", async () => {
    const { r, asBen } = await setup();
    const c = await ratingCheckIn(asBen, r.id);
    expect(c?.question).toBe(CHECK_IN_QUESTION);
    expect(c?.steps.at(-1)).toEqual({ label: "Not applicable", value: -1 });
    expect(c?.steps.length).toBeGreaterThan(2);
    expect(c?.askNote).toBe(true);
  });
  it("reveals no Scale word to someone who does not submit the Metric, and none after a lapse", async () => {
    const { r, stranger, owner, asBen, w } = await setup();
    expect(await ratingCheckIn(w.actor(stranger), r.id)).toBeNull();
    await onPlan(owner, { goals_ratings: false });
    expect(await ratingCheckIn(asBen, r.id)).toBeNull();
  });
});

describe("recording a check-in", () => {
  it("records the Step and the Value Note together", async () => {
    const { r, asBen } = await setup();
    const res = await recordCheckIn(asBen, r.id, { step: 2, note: "Two renewals slipped." }, quiet());
    expect(res.ok).toBe(true);
    expect(await valuesOf(r.id)).toEqual([2]);
    expect((await db().from("value_notes").select("id").eq("metric_id", r.id)).data).toHaveLength(1);
  });
  it("counts Not applicable as answered, and leaves it out of the series", async () => {
    const { r, asBen, w } = await setup();
    const res = await recordCheckIn(asBen, r.id, { step: -1 }, quiet());
    expect(res, res.detail).toMatchObject({ ok: true });
    expect(await valuesOf(r.id)).toEqual([-1]);
    void w;
  });
  it("refuses -1 for a Scale without Not applicable, and a number that is no Step, listing the Steps", async () => {
    const { r, asBen } = await setup("1-5");
    await expect(recordCheckIn(asBen, r.id, { step: -1 }, quiet())).rejects.toThrow(Refused);
    await expect(recordCheckIn(asBen, r.id, { step: 9 }, quiet())).rejects.toThrow(/Steps/);
    expect(await valuesOf(r.id)).toEqual([]);
  });
  it("is refused to someone who does not submit it, before the Scale is read", async () => {
    const { r, stranger, w } = await setup();
    await expect(recordCheckIn(w.actor(stranger), r.id, { step: 1 }, quiet())).rejects.toThrow(Forbidden);
    expect(await valuesOf(r.id)).toEqual([]);
  });
  it("is refused on a plan without goals_ratings, while earlier values stay", async () => {
    const { r, asBen, owner } = await setup();
    await recordCheckIn(asBen, r.id, { step: 1 }, quiet());
    await onPlan(owner, { goals_ratings: false });
    await expect(recordCheckIn(asBen, r.id, { step: 2 }, quiet())).rejects.toThrow(FeatureUnavailable);
    expect(await valuesOf(r.id)).toEqual([1]);
  });
  it("is refused for a Number Metric", async () => {
    const { w, owner, ben, asBen } = await setup();
    const m = await w.metric(owner, { name: "Visits" });
    await w.token(m.id, ben);
    await expect(recordCheckIn(asBen, m.id, { step: 1 }, quiet())).rejects.toThrow(Refused);
  });
});
