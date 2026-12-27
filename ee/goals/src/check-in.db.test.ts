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
import { NOT_A_STEP, RATING_LAPSED_WORDS, ratingValueRefusal } from "@ziffr/core/rating-values";
import { rangeForWrite } from "@ziffr/core/range-hold";
import { updateMetricDetails } from "@ziffr/core/metrics";
import { saveWorkflow, setMetricWorkflow } from "@ziffr/core/workflows";
import { submissionEffects } from "@ziffr/core/submissions";
import { getState } from "@ziffr/core/workflow-engine";
import { JANUARY, periodStart } from "@ziffr/core/periods";
import { recordingOffer } from "@ziffr/core/record-own-value";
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
  return rows.length ? (await openRows("observations", rows[0].workspace_id as string, rows, "complete")).map((o) => o.value) : [];
};

describe("who may check in on a new Rating", () => {
  it("a Rating made with its creator as Submitter offers the creator the Check in button; without one, nobody gets it", async () => {
    const { w, owner, stranger } = await setup();
    const mine = await createRating(w.actor(owner), { name: "Mine", scalePreset: "1-5", period: "week", submitters: [owner] }, fx());
    expect(await recordingOffer(w.actor(owner), mine.id)).not.toBeNull();
    expect(await recordingOffer(w.actor(stranger), mine.id)).toBeNull();
    const nobody = await createRating(w.actor(owner), { name: "Nobody", scalePreset: "1-5", period: "week" }, fx());
    expect(await recordingOffer(w.actor(owner), nobody.id)).toBeNull();
  });
});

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

describe("a Rating and the checks that compare numbers (security review of #3237)", () => {
  it("is never held as Unusual: a Step then Not applicable (-1) records without waiting for Approval, even outside the target", async () => {
    const { w, owner, ben, asBen } = await setup();
    const na = await createRating(w.actor(owner), { name: "Trust", scalePreset: "yes-maybe-no", period: "week", submitters: [ben], targetMin: 2 } as never, fx());
    const approver = await w.person("admin");
    const wf = await saveWorkflow(w.actor(owner), null, "Close", { dueWorkingDays: 2, steps: [{ type: "check", changePct: 10, outsideTarget: true }, { type: "approve", approvers: [approver], values: "unusual" }, { type: "publish", lock: false }] } as never);
    await setMetricWorkflow(w.actor(owner), na.id, wf);
    const real = { notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue };
    const period = periodStart(new Date(Date.now() - 7 * 86400000), "week", JANUARY);
    expect(await recordCheckIn(asBen, na.id, { step: 3, period }, real)).toMatchObject({ ok: true });
    expect(await recordCheckIn(asBen, na.id, { step: -1, period }, real)).toMatchObject({ ok: true });
    expect((await getState(na.id, period))?.state).not.toBe("awaiting_approval");
    expect((await db().from("actions").select("id").eq("metric_id", na.id).eq("purpose", "approval")).data).toEqual([]);
  });
});

describe("a Rating takes no allowed range (security review of #3237)", () => {
  it("refuses setting one by the editor, and never judges a value against one stored anyway", async () => {
    const { w, owner, r } = await setup();
    await expect(updateMetricDetails(w.actor(owner), r.id, { allowedMin: 0, allowedMax: 10 })).rejects.toThrow(/no allowed range/);
    // A range written into the row by any other way is not used: -1 (Not applicable) is never "outside".
    await db().from("metrics").update({ allowed_min: 0, allowed_max: 10 }).eq("id", r.id);
    expect(await rangeForWrite(w.id, r.id)).toEqual({ min: null, max: null });
    // The range can be cleared.
    await updateMetricDetails(w.actor(owner), r.id, { allowedMin: null, allowedMax: null });
  });
});

describe("after a lapse a wrong value teaches nothing about the Scale (security review of #3237)", () => {
  it("answers a wrong value with the plan words only, and a right one on a live plan with the Steps", async () => {
    const { r, owner, w } = await setup();
    const row = { kind: "rating" as const, scale: (await db().from("metrics").select("scale").eq("id", r.id).single()).data!.scale, name: "Customers trust us" };
    const live = await ratingValueRefusal(row as never, w.id, 9, false, true);
    expect(live?.detail).toMatch(/Steps/);
    await onPlan(owner, { goals_ratings: false });
    expect(await ratingValueRefusal(row as never, w.id, 9, false, true)).toEqual({ outcome: NOT_A_STEP, detail: RATING_LAPSED_WORDS });
  });
});
