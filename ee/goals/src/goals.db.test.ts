// Rating Metrics against the real database (GLOSSARY: Rating, Scale, Step; spec 0122, slice 1): the gate of `goals_ratings`, a Scale read in
// full before anything is written, a Scale and kind that nobody can change afterwards (the database refuses it), a value that must be a Step,
// read-only after a lapse, and "Create a copy with a different Scale".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { FeatureUnavailable, setCloudFeatureAccount, setCloudFeatureSize } from "@ziffr/core/feature-access";
import { createMetric, updateMetricDetails, type MetricEffects } from "@ziffr/core/metrics";
import { postReply } from "@ziffr/core/threads";
import { addCorrectedValue, readForReplacing, replaceValue } from "@ziffr/core/replace-value";
import { recordObservation } from "@ziffr/core/record-value";
import { correctSelfCheck } from "@ziffr/core/workflow-engine";
import { restoreVersion } from "@ziffr/core/version-history";
import type { Metric } from "@ziffr/core/types";
import { recordVersion } from "@ziffr/core/versions";
import { RATING_LAPSED_WORDS } from "@ziffr/core/rating-values";
import { decideCorrection, submitValue, type SubmissionEffects } from "@ziffr/core/submissions";
import { saveWorkflow } from "@ziffr/core/workflows";
import { actorForKey, createAccessKey } from "@ziffr/core/access-keys";
import { createMetricWithKey, MetricChangeRefused, setSeriesWithKey } from "@ziffr/core/api-metrics";
import { getMetric } from "@ziffr/core/api";
import type { KeyActor } from "@ziffr/core/actor";
import { createAlert } from "@ziffr/core/alerts";
import { createDerivedMetric, setMetricFormula } from "@ziffr/core/derived-metrics";
import { saveSeriesRows } from "@ziffr/core/metrics";
import { assertAnalysisAllowed } from "@ziffr/core/analyses-gate";
import { unusualWarning } from "@ziffr/core/workflow-engine";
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

describe("a Rating through the API", () => {
  it("is made with a preset or Steps, shown with kind and scale, and refused in words when wrong or off the plan", async () => {
    const { owner, actor } = await owned();
    const expires = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const key = (await actorForKey((await createAccessKey(actor, { name: "S", scopes: ["metrics:write", "metrics:read"] as never, expiresOn: expires })).secret)) as KeyActor;
    const made = await createMetricWithKey(key, { name: "Mood", kind: "rating", scale: "1-4-status" }, fx());
    expect(made).toMatchObject({ kind: "rating", scale: [{ label: "Off track", value: 1 }, { label: "At risk", value: 2 }, { label: "On track", value: 3 }, { label: "Done", value: 4 }] });
    expect(await getMetric(key, made.slug)).toMatchObject({ kind: "rating" });
    const custom = await createMetricWithKey(key, { name: "Own", kind: "rating", scale: [{ label: "Low", value: 1 }, { label: "High", value: 5 }, { label: "n/a", value: null }] }, fx());
    expect(custom.scale).toHaveLength(3);
    expect(await createMetricWithKey(key, { name: "Plain" }, fx())).toMatchObject({ kind: "number", scale: null });
    for (const bad of [{ kind: "rating" }, { scale: "1-5" }, { kind: "rating", scale: "nope" }, { kind: "rating", scale: [{ label: "a", value: 2 }, { label: "b", value: 1 }] }, { kind: "bogus" }, { kind: "rating", scale: "1-5", formula: "1+1" }, { kind: "rating", scale: "1-5", submission_rule: "add" }]) {
      await expect(createMetricWithKey(key, { name: "Bad", ...bad } as never, fx())).rejects.toBeInstanceOf(MetricChangeRefused);
    }
    await onPlan(owner, { goals_ratings: false });
    await expect(createMetricWithKey(key, { name: "Off", kind: "rating", scale: "1-5" }, fx())).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("what only a Number has", () => {
  it("is refused or switched off for a Rating: Alert, forecast, calculation, Analysis, Unusual Value check", async () => {
    const { actor } = await owned();
    const r = await createRating(actor, { name: "Mood", scalePreset: "1-5" }, fx());
    const n = await createMetric(actor, { name: "Plain" }, fx());
    await expect(createAlert(actor, { metricId: r.id, condition: { kind: "at_or_above", value: "3" } } as never)).rejects.toThrow(/Rating takes no Alert/);
    await expect(createDerivedMetric(actor, { name: "Calc", formula: `{${r.slug}} * 2` } as never, fx())).rejects.toBeInstanceOf(Refused);
    await expect(saveSeriesRows(actor, r.id, "projection", [{ period: thisMonth(), value: 3 }], "")).rejects.toBeInstanceOf(Refused);
    await expect(saveSeriesRows(actor, r.id, "target", [{ period: thisMonth(), value: 3.5 }], "")).rejects.toBeInstanceOf(Refused);
    await expect(assertAnalysisAllowed(actor, "forecast", [r.id])).rejects.toBeInstanceOf(Refused);
    await expect(assertAnalysisAllowed(actor, "forecast", [n.id])).resolves.toBeUndefined();
    expect(await unusualWarning(r.id, thisMonth(), 5)).toBeNull();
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

describe("a Rating through Corrections and the recording itself", () => {
  async function rated() {
    const x = await owned();
    const r = await createRating(x.actor, { name: "Trust", scalePreset: "1-5" }, fx());
    const code = await x.w.token(r.id, x.owner);
    const place = { workspaceId: x.w.id, metricId: r.id, period: thisMonth() };
    const send = (value: number) => submitValue({ source: "api", sender: code, text: String(value), value: { value }, period: thisMonth(), workspaceId: x.w.id }, quiet());
    return { ...x, r, place, send };
  }
  const stored = async (id: number) => ((await db().from("observations").select("value, value_sealed").eq("metric_id", id)).data ?? []).length;
  it("refuses a number that is no Step when replacing or adding a corrected value", async () => {
    const { owner, place, send } = await rated();
    expect(await send(3)).toMatchObject({ ok: true });
    const was = (await readForReplacing(place, (await db().from("observations").select("id").eq("metric_id", place.metricId).single()).data!.id))!;
    await expect(replaceValue(place, was, 3.5, false)).rejects.toBeInstanceOf(Refused);
    await expect(replaceValue(place, was, 99, false)).rejects.toBeInstanceOf(Refused);
    await expect(addCorrectedValue(place, 7, owner, false)).rejects.toBeInstanceOf(Refused);
    await expect(addCorrectedValue(place, 0, owner, true)).rejects.toBeInstanceOf(Refused);
    await replaceValue(place, was, 4, false);
    expect(await stored(place.metricId)).toBe(1);
  });
  it("refuses a Correction that is no Step when it is proposed and when it is decided", async () => {
    const { w, owner, r } = await rated();
    const ben = await w.person("member");
    const { data: a } = await db().from("actions").insert({ metric_id: r.id, period_start: thisMonth(), asker_id: ben, assignee_id: owner, kind: "question", purpose: "approval", question: "Late", workspace_id: w.id }).select("id").single();
    await expect(postReply(w.id, a!.id, ben, "Correction", 8)).rejects.toBeInstanceOf(Refused);
    await expect(postReply(w.id, a!.id, ben, "Correction", 2.5)).rejects.toBeInstanceOf(Refused);
    expect((await db().from("thread_messages").select("id").eq("action_id", a!.id)).data).toHaveLength(0);
    // One that got in before the rule (stored by hand) is not accepted; it stays proposed.
    const { data: msg } = await db().from("thread_messages").insert({ action_id: a!.id, author_id: ben, body: "x", correction_value: 8, correction_status: "proposed", workspace_id: w.id }).select("id").single();
    const effects = { notifyDecision: vi.fn(async () => {}), afterValue: vi.fn(async () => []) };
    await expect(decideCorrection(w.actor(owner), msg!.id, true, effects)).rejects.toBeInstanceOf(Refused);
    expect((await db().from("thread_messages").select("correction_status").eq("id", msg!.id).single()).data?.correction_status).toBe("proposed");
    expect(await stored(r.id)).toBe(0);
    await postReply(w.id, a!.id, ben, "Correction", 4);
  });
  it("refuses a Self-check corrected to a number that is no Step", async () => {
    const { w, owner, r, send, place } = await rated();
    expect(await send(3)).toMatchObject({ ok: true });
    const obs = (await db().from("observations").select("id").eq("metric_id", r.id).single()).data!.id;
    const { data: a } = await db().from("actions").insert({ metric_id: r.id, period_start: thisMonth(), asker_id: owner, assignee_id: owner, kind: "question", purpose: "self_check", question: "Check", observation_id: obs, workspace_id: w.id }).select("id").single();
    const wf = await saveWorkflow(w.actor(owner), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [owner], values: "every" }, { type: "publish", lock: false }] });
    await db().from("metrics").update({ workflow_id: wf }).eq("id", r.id);
    const set = await db().from("period_states").upsert({ workspace_id: w.id, metric_id: r.id, period_start: thisMonth(), state: "approval", approval_step: 0, approval_action_id: a!.id, approval_for: owner }, { onConflict: "metric_id,period_start" });
    expect(set.error).toBeNull();
    await expect(correctSelfCheck(w.id, a!.id, owner, 4.5)).rejects.toBeInstanceOf(Refused);
    await expect(postReply(w.id, a!.id, owner, "Correction: 11", 11)).rejects.toBeInstanceOf(Refused);
    expect((await db().from("actions").select("status").eq("id", a!.id).single()).data?.status).toBe("open");
  });
  it("tells a non-participant nothing of the Scale: the same refusal for a Rating and a Number", async () => {
    const { w, owner, r } = await rated();
    const stranger = await w.person("member");
    const number = await w.metric(owner, { name: "Plain" });
    const ask = async (metricId: number) => (await db().from("actions").insert({ metric_id: metricId, period_start: thisMonth(), asker_id: owner, assignee_id: owner, kind: "question", question: "Q", workspace_id: w.id }).select("id").single()).data!.id as number;
    const words = async (metricId: number) => postReply(w.id, await ask(metricId), stranger, "Correction", 2.5).then(() => "no refusal", (e: Error) => e.message);
    expect(await words(r.id)).toBe("Only the people on this thread can reply.");
    expect(await words(number.id)).toBe("Only the people on this thread can reply.");
  });
  it("records through recordObservation only a Step, never adds, and checks the figure", async () => {
    const { w, r } = await rated();
    const metric = { id: r.id, submission_rule: "add" } as Metric;
    const who = { submitter_id: null, source: "api", access_key_id: null };
    const bad = await recordObservation(w.id, metric, thisMonth(), 2.5, who, false, []);
    expect(bad.data).toBeNull();
    const rows = await recordObservation(w.id, metric, thisMonth(), 2, who, false, [{ label: "a", value: 2 }]);
    expect(rows.data).toBeNull();
    expect((await recordObservation(w.id, metric, thisMonth(), 2, who, false, [])).data).not.toBeNull();
    // A second one under a rule that adds would make 4, a Step by chance: it is refused all the same.
    expect((await recordObservation(w.id, metric, thisMonth(), 2, who, false, [])).data).toBeNull();
    expect(await stored(r.id)).toBe(1);
  });
});

describe("changing a Rating's description", () => {
  async function rated() {
    const x = await owned();
    const r = await createRating(x.actor, { name: "Trust", scalePreset: "1-5", targetMin: 3 }, fx());
    return { ...x, r };
  }
  it("takes one Step as target, in the bound its Polarity fits, and refuses the rest", async () => {
    const { actor, r } = await rated();
    // Higher is better (the default): the target is the lowest Step that counts, in target_min.
    await updateMetricDetails(actor, r.id, { targetMin: 4 });
    await expect(updateMetricDetails(actor, r.id, { targetMin: 4.5 })).rejects.toBeInstanceOf(Refused);
    await expect(updateMetricDetails(actor, r.id, { targetMin: 6 })).rejects.toBeInstanceOf(Refused);
    await expect(updateMetricDetails(actor, r.id, { targetMin: -1 })).rejects.toBeInstanceOf(Refused);
    // The upper bound does not fit higher is better, and both ends at once are refused.
    await expect(updateMetricDetails(actor, r.id, { targetMax: 5 })).rejects.toBeInstanceOf(Refused);
    await expect(updateMetricDetails(actor, r.id, { targetMin: null, targetMax: 5 })).rejects.toBeInstanceOf(Refused);
    await updateMetricDetails(actor, r.id, { targetMin: null, targetMax: null });
  });
  it("refuses a change of aggregation, unit, side, format or decimals; the same sent back is no change", async () => {
    const { actor, r } = await rated();
    for (const patch of [{ aggregation: "sum" }, { unit: "kg" }, { unitPosition: "before" }, { format: "percent" }, { decimals: 2 }]) await expect(updateMetricDetails(actor, r.id, patch)).rejects.toBeInstanceOf(Refused);
    await updateMetricDetails(actor, r.id, { aggregation: "last", unit: "", unitPosition: "after", format: "number", decimals: 0, name: "Trust 2" });
    const m = (await db().from("metrics").select("name, aggregation, unit, format, decimals").eq("id", r.id).single()).data!;
    expect(m).toMatchObject({ aggregation: "last", unit: "", format: "number", decimals: 0 });
  });
  it("allows only overwrite or reject as the rule, at creation and later, and the database holds it too", async () => {
    const { actor, r } = await rated();
    await expect(createRating(actor, { name: "R2", scalePreset: "1-5", submissionRule: "add" }, fx())).rejects.toBeInstanceOf(Refused);
    await expect(createRating(actor, { name: "R3", scalePreset: "1-5", submissionRule: "keep_both" }, fx())).rejects.toBeInstanceOf(Refused);
    await createRating(actor, { name: "R4", scalePreset: "1-5", submissionRule: "reject" }, fx());
    await expect(updateMetricDetails(actor, r.id, { submissionRule: "add" })).rejects.toBeInstanceOf(Refused);
    await updateMetricDetails(actor, r.id, { submissionRule: "reject" });
    expect((await db().from("metrics").update({ submission_rule: "add" }).eq("id", r.id)).error).not.toBeNull();
    expect((await db().from("metrics").update({ in_period_aggregation: "sum" }).eq("id", r.id)).error).not.toBeNull();
  });
  it("does not restore a Version that would change what goes with the Scale", async () => {
    const { actor, r } = await rated();
    await recordVersion("metric", r.id, actor.personId, { message: "first", always: true });
    const { data: versions } = await db().from("versions").select("id, version, snapshot").eq("object_type", "metric").eq("object_id", r.id).order("version");
    const first = versions![0]!;
    const add = async (snapshot: Record<string, unknown>) => {
      const { data } = await db().from("versions").insert({ workspace_id: actor.workspaceId, object_type: "metric", object_id: r.id, version: first.version + 1 + Math.floor(Math.random() * 1e6), snapshot: { ...(first.snapshot as object), ...snapshot }, author_id: actor.personId, message: "by hand" }).select("id").single();
      return data!.id as number;
    };
    // A Version as it was is restored; one that carries a sum, a unit, a rule that adds or a target that is no Step is refused.
    await restoreVersion(actor, first.id, undefined);
    for (const bad of [{ aggregation: "sum" }, { unit: "kg" }, { format: "percent" }, { decimals: 3 }, { submission_rule: "add" }, { target_min: 3.5 }, { target_max: 9 }]) {
      await expect(restoreVersion(actor, await add(bad), undefined)).rejects.toBeInstanceOf(Refused);
    }
    expect(await row(r.id)).toMatchObject({ kind: "rating", aggregation: "last", unit: "", format: "number" });
  });
});

describe("a Rating's series and formula, whichever way they are written", () => {
  it("takes no Projection and no Target Series through the API too, writing nothing when refused", async () => {
    const { actor } = await owned();
    const expires = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const key = (await actorForKey((await createAccessKey(actor, { name: "S", scopes: ["metrics:write", "metrics:read", "metrics:edit"] as never, expiresOn: expires })).secret)) as KeyActor;
    const r = await createRating(actor, { name: "Mood", scalePreset: "1-5" }, fx());
    await expect(setSeriesWithKey(key, r.slug, "projection", [{ period: thisMonth(), value: 3 }])).rejects.toBeInstanceOf(MetricChangeRefused);
    await expect(setSeriesWithKey(key, r.slug, "target", [{ period: thisMonth(), value: 3.5 }])).rejects.toBeInstanceOf(MetricChangeRefused);
    await expect(setSeriesWithKey(key, r.slug, "target", [{ period: thisMonth(), value: 4 }])).rejects.toBeInstanceOf(MetricChangeRefused);
    expect((await db().from("series_values").select("period_start").eq("metric_id", r.id)).data ?? []).toHaveLength(0);
  });
  it("is kept out of a formula when a Number's formula is changed", async () => {
    const { actor } = await owned();
    const r = await createRating(actor, { name: "Mood", scalePreset: "1-5" }, fx());
    const n = await createMetric(actor, { name: "Plain" }, fx());
    const d = await createDerivedMetric(actor, { name: "Calc", formula: `{${n.slug}} * 2` } as never, fx());
    await expect(setMetricFormula(actor, d.id, `{${r.slug}} * 2`)).rejects.toBeInstanceOf(Refused);
  });
});
