// A figure made from several people's values (GLOSSARY: In-period Aggregation) is not told to the sender of one of them:
// not by the Undo offer, not by the Period Record, not before a Chat Proposal and not in the task asked after a range approval.
import { afterAll, describe, expect, it } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { submitObservation } from "./api-submissions";
import { chatRecordState } from "./chat-proposal-state";
import { db } from "./db";
import { periodRecord } from "./period-record";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { share } from "./sharing";
import { submissionEffects, submitValue, type SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";
import { undoOffers } from "./undo-offer";
import { undoValue } from "./undo-value";
import { approve } from "./workflow-engine";
import { saveWorkflow, setMetricWorkflow } from "./workflows";

const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const quiet = (): SubmissionEffects => ({ notifyCorrection: async () => {}, afterValue: submissionEffects.afterValue });
const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace("Combined figures"); cleanups.push(w.cleanup);
  const owner = await w.person("owner"); const ann = await w.person("member"); const ben = await w.person("member");
  const m = await w.metric(owner, { in_period_aggregation: "average" });
  for (const p of [ann, ben]) { await w.token(m.id, p); await w.share(m.id, p); }
  const send = async (who: string, value: number) => expect(await submitObservation(w.actor(who, "member"), m.slug, { value, period }, quiet())).toMatchObject({ ok: true });
  return { w, owner, ann, ben, m, send };
}

describe("an average is not told to the sender of one value", () => {
  it("is not in the Undo offer, the state before a Chat Proposal or the Period Record", async () => {
    const s = await setup();
    const ann = s.w.actor(s.ann, "member");
    await s.send(s.ben, 90);
    await s.send(s.ann, 10);
    expect(await undoOffers(ann, s.m.id, period)).toMatchObject([{ value: null }]);
    expect(await chatRecordState(ann, s.m.slug, period)).toMatchObject({ ok: true, before: { kind: "unknown" }, mayReadBefore: false, seen: { seen: "unknown" } });
    const added = (await periodRecord(ann, s.m.slug, period))!.steps;
    expect(added.map((x) => x.kind)).toEqual(["submitted", "changed"]);
    await undoValue(ann, { metric: s.m.slug, period });
    const undone = (await periodRecord(ann, s.m.slug, period))!.steps.filter((x) => x.kind === "undone");
    expect(undone).toMatchObject([{ value: null }]);
  });

  it("is withheld from the Approval asked after a range approval", async () => {
    const w = await workspace("Combined range"); cleanups.push(w.cleanup);
    const owner = await w.person("owner"); const ed = await w.person("member"); const kim = await w.person("member"); const lee = await w.person("member");
    const m = await w.metric(owner, { in_period_aggregation: "average", sources: ["web_form"] });
    for (const p of [ed, kim, lee]) await share(w.actor(owner), "metric", m.id, p, "editor");
    const code = await w.token(m.id, ed);
    await setMetricWorkflow(w.actor(owner), m.id, await saveWorkflow(w.actor(owner), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [kim, lee], values: "every" }, { type: "publish", lock: false }] }));
    await setAllowedRange(w.actor(owner), m.id, { min: 1, max: 5 });
    await submitValue({ source: "web_form", sender: code, text: "9" }, quiet());
    const tasks = async () => (await db().from("actions").select("id, held_recording_id, assignee_id, asker_id").eq("metric_id", m.id).eq("status", "open").eq("purpose", "approval")).data ?? [];
    const held = (await tasks()).find((t) => t.held_recording_id != null)!;
    await approve(w.id, held.id as number, held.assignee_id as string);
    expect((await tasks()).filter((t) => t.held_recording_id == null)).toMatchObject([{ assignee_id: lee, asker_id: owner }]);
  });
});
