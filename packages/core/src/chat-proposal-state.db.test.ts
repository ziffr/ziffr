// The state a Chat Proposal reads before it is made, against the real database (GLOSSARY: Chat Proposal, Undo, In-period Aggregation):
// what a person may read of what stands there, the add-up Metric that shows nothing, the rule for a second value and the recording an Undo takes back.
import { afterEach, describe, expect, it } from "vitest";
import "./workflow-engine";
import { submitObservation } from "./api-submissions";
import { chatPeriodsNamed, chatRecordState, chatUndoTarget } from "./chat-proposal-state";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";
import type { SubmissionRule } from "./types";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const quiet = (): SubmissionEffects => ({ notifyCorrection: async () => {}, afterValue: submissionEffects.afterValue });

async function setup(rule: SubmissionRule = "overwrite") {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member");
  const m = await w.metric(owner, { submission_rule: rule });
  await w.token(m.id, ann);
  await w.share(m.id, ann);
  const actor = w.actor(ann, "member");
  const send = async (value: number) => expect(await submitObservation(actor, m.slug, { value, period }, quiet())).toMatchObject({ ok: true });
  return { w, m, actor, send };
}

describe("chatRecordState", () => {
  it("reads an empty period and a value the asker may read, as the asker", async () => {
    const s = await setup();
    expect(await chatRecordState(s.actor, s.m.slug, period)).toMatchObject({ ok: true, addsUp: false, waits: false, before: { kind: "empty" }, seen: { seen: "empty" } });
    await s.send(40);
    expect(await chatRecordState(s.actor, s.m.slug, period)).toMatchObject({ ok: true, before: { kind: "value", value: 40 }, mayReadBefore: true, seen: { seen: "value", value: 40 } });
  });
  it("says it adds up and shows no total for an add-up Metric", async () => {
    const s = await setup("add");
    await s.send(40);
    const state = await chatRecordState(s.actor, s.m.slug, period);
    expect(state).toMatchObject({ ok: true, addsUp: true, before: { kind: "unknown" }, mayReadBefore: false, seen: { seen: "unknown" } });
    expect(JSON.stringify(state)).not.toContain("40");
  });
  it("refuses a second value where the rule rejects it", async () => {
    const s = await setup("reject");
    await s.send(40);
    expect(await chatRecordState(s.actor, s.m.slug, period)).toMatchObject({ ok: false });
  });
  it("finds nothing of a Metric the asker may not see", async () => {
    const s = await setup();
    const stranger = s.w.actor(await s.w.person("member"), "member");
    expect(await chatRecordState(stranger, s.m.slug, period)).toMatchObject({ ok: false });
    expect(await chatUndoTarget(stranger, s.m.slug, null)).toBeNull();
  });
});

describe("chatUndoTarget", () => {
  it("is the asker's latest recording, for a period or for the last one, and null where there is none", async () => {
    const s = await setup();
    expect(await chatUndoTarget(s.actor, s.m.slug, null)).toBeNull();
    await s.send(40);
    const last = await chatUndoTarget(s.actor, s.m.slug, null);
    expect(last).toMatchObject({ period });
    expect(last!.recording).toBeGreaterThanOrEqual(1);
    expect(await chatUndoTarget(s.actor, s.m.slug, period)).toMatchObject({ recording: last!.recording });
  });
});

describe("chatPeriodsNamed", () => {
  it("is empty for a message without a period word", async () => {
    const s = await setup();
    expect(await chatPeriodsNamed(s.actor, s.m.slug, "revenue 42")).toEqual([]);
  });
});
