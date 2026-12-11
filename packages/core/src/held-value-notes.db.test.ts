// The reason for a decision on a held value, a question and its answer are kept as Value Notes beside the value (GLOSSARY:
// Value Note, Allowed range; spec 0107, #2620), with no Workflow, read by whoever sees the value and nobody else.
// DB test: needs the local database.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { db } from "./db";
import { answerAboutHeldValue, askAboutHeldValue } from "./held-value-notes";
import { insertSealed } from "./sealed-columns";
import { saveWorkflow } from "./workflows";
import { share } from "./sharing";
import { submitValue, type SubmissionEffects } from "./submissions";
import { periodValueNotes } from "./value-notes";
import { postReply } from "./threads";
import { approve, sendBack } from "./workflow-engine";
import { workspace } from "./test/db-fixtures";
import { Forbidden } from "./actor";
import { periodStart, JANUARY } from "./periods";

const effects = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const thisMonth = () => periodStart(new Date(), "month", JANUARY);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ed = await w.person("member"); const gus = await w.person("guest"); const eve = await w.person("member");
  const m = await w.metric(sara, { name: "Satisfaction", period: "month" });
  await share(w.actor(sara), "metric", m.id, ed, "editor");
  await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
  const code = await w.token(m.id, ed);
  await submitValue({ source: "web_form", sender: code, text: "9" }, effects());
  const task = async () => (await db().from("actions").select("id, assignee_id").eq("metric_id", m.id).not("held_recording_id", "is", null).eq("status", "open").single()).data!;
  const words = async (who: string) => (await periodValueNotes(w.actor(who), m.id, thisMonth()))?.current.map((n) => n.words) ?? null;
  return { w, sara, ed, gus, eve, m, task, words };
}

describe("a decision on a held value keeps its reason beside the value", () => {
  it("an approval with a reason, with no Workflow, is a note the Owner and the sender read, not a Guest or a stranger", async () => {
    const t = await setup();
    const a = await t.task();
    await approve(t.w.id, a.id, t.sara, { type: "app" }, "New price list explains it");
    expect(await t.words(t.sara)).toEqual(["New price list explains it"]);
    expect(await t.words(t.ed)).toEqual(["New price list explains it"]);
    expect(await t.words(t.gus)).toBeNull();
    expect(await t.words(t.eve)).toBeNull();
  });
  it("an approval without a reason adds no note, and a send-back keeps its comment as a note", async () => {
    const t = await setup();
    await approve(t.w.id, (await t.task()).id, t.sara);
    expect(await t.words(t.sara)).toEqual([]);
    const u = await setup();
    await sendBack(u.w.id, (await u.task()).id, u.sara, "Is it 9 or 4?");
    expect(await u.words(u.sara)).toEqual(["Is it 9 or 4?"]);
  });
  it("the number of the held value is stored on no note, and no reader's history carries one", async () => {
    const t = await setup();
    await askAboutHeldValue(t.w.actor(t.sara), t.m.id, thisMonth(), "Is 9 right?");
    await answerAboutHeldValue(t.w.actor(t.ed), t.m.id, thisMonth(), "Yes, a big launch");
    await sendBack(t.w.id, (await t.task()).id, t.sara, "Please check");
    const { data: rows } = await db().from("value_notes").select("said_of, said_of_sealed").eq("metric_id", t.m.id);
    expect(rows!.length).toBeGreaterThanOrEqual(3);
    for (const r of rows!) expect(r.said_of).toBeNull();
    for (const who of [t.sara, t.ed, t.gus, t.eve]) {
      const read = await periodValueNotes(t.w.actor(who), t.m.id, thisMonth());
      for (const e of read?.history ?? []) expect(e.saidOf).toBeNull();
      for (const n of read?.current ?? []) expect(n.writtenWhenItShowed).toBeNull();
    }
    expect((await periodValueNotes(t.w.actor(t.sara), t.m.id, thisMonth()))!.history.map((e) => e.words).sort()).toEqual(["Is 9 right?", "Please check", "Yes, a big launch"]);
  });
  it("a reply 'approved: why' from a channel keeps the reason, one line only", async () => {
    const t = await setup();
    const a = await t.task();
    await postReply(t.w.id, a.id, t.sara, "approved: seasonal sale\nsecond line", null, { type: "slack" });
    expect(await t.words(t.sara)).toEqual(["seasonal sale"]);
    const [row] = (await db().from("value_notes").select("source").eq("metric_id", t.m.id)).data!;
    expect(row.source).toBe("slack");
  });
});

describe("a question about a held value and its answer", () => {
  it("the approver asks, the sender answers, the value stays held, and a guest sees none of it", async () => {
    const t = await setup();
    await askAboutHeldValue(t.w.actor(t.sara), t.m.id, thisMonth(), "Is 9 right?");
    await answerAboutHeldValue(t.w.actor(t.ed), t.m.id, thisMonth(), "Yes, a big launch");
    const read = (await t.words(t.ed))!;
    expect(read.sort()).toEqual(["Is 9 right?", "Yes, a big launch"].sort());
    expect(await t.words(t.gus)).toBeNull();
    expect(await t.words(t.eve)).toBeNull();
    const { data: st } = await db().from("period_states").select("state, held_for_range").eq("metric_id", t.m.id).single();
    expect(st).toMatchObject({ state: "approval", held_for_range: true });
    expect((await t.task()).assignee_id).toBe(t.sara);
  });
  it("an open Task with no Metric in the same period is never taken for the held value's approval", async () => {
    const t = await setup();
    const wf = await saveWorkflow(t.w.actor(t.sara, "owner"), null, "Close", { dueWorkingDays: 3, steps: [{ type: "publish", lock: false }] });
    await insertSealed("actions", t.w.id, [{
      metric_id: null, workflow_id: wf, checklist_item_id: "tick-bank-aaaa", period_start: thisMonth(), asker_id: t.sara, assignee_id: t.eve,
      question: "Reconcile the bank", kind: "task", purpose: "checklist",
    }]);
    await askAboutHeldValue(t.w.actor(t.sara), t.m.id, thisMonth(), "Is 9 right?");
    await answerAboutHeldValue(t.w.actor(t.ed), t.m.id, thisMonth(), "Yes");
    expect((await t.words(t.ed))!.sort()).toEqual(["Is 9 right?", "Yes"]);
    expect(await t.words(t.eve)).toBeNull();
  });
  it("only the person the task is asked of may ask, only the sender may answer, and only while it waits", async () => {
    const t = await setup();
    await expect(askAboutHeldValue(t.w.actor(t.ed), t.m.id, thisMonth(), "x")).rejects.toBeInstanceOf(Forbidden);
    await expect(askAboutHeldValue(t.w.actor(t.eve), t.m.id, thisMonth(), "x")).rejects.toBeInstanceOf(Forbidden);
    await expect(answerAboutHeldValue(t.w.actor(t.sara), t.m.id, thisMonth(), "x")).rejects.toBeInstanceOf(Forbidden);
    await expect(answerAboutHeldValue(t.w.actor(t.gus), t.m.id, thisMonth(), "x")).rejects.toBeInstanceOf(Forbidden);
    await approve(t.w.id, (await t.task()).id, t.sara);
    await expect(askAboutHeldValue(t.w.actor(t.sara), t.m.id, thisMonth(), "x")).rejects.toBeInstanceOf(Forbidden);
    await expect(answerAboutHeldValue(t.w.actor(t.ed), t.m.id, thisMonth(), "x")).rejects.toBeInstanceOf(Forbidden);
  });
  it("the sender is told there is a question, never its words", async () => {
    const t = await setup();
    await askAboutHeldValue(t.w.actor(t.sara), t.m.id, thisMonth(), "SECRET-QUESTION-WORDS");
    const { data } = await db().from("deliveries").select("*").eq("workspace_id", t.w.id).eq("recipient_id", t.ed);
    expect(JSON.stringify(data ?? [])).not.toContain("SECRET-QUESTION-WORDS");
  });
});
