// A Stand-in is asked in the absent person's place whatever Tokens they already hold, against the real database (ticket
// #3652; GLOSSARY: Stand-in, Token, Prompt, Submitter, Escalation).
import { afterEach, describe, expect, it, vi } from "vitest";
import { submitCombinedForm } from "./combined-form";
import { db } from "./db";
import * as deliveries from "./deliveries";
import { deliverPrompt } from "./deliveries";
import { withFormLink } from "./internal/delivery-send";
import { addSubmitters, removeSubmitters } from "./metrics";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { recordOwnValue } from "./record-own-value";
import { routeReply, type RepliedDelivery } from "./reply-routing";
import { submissionEffects, submitValue, type SubmissionEffects } from "./submissions";
import { opened, workspace } from "./test/db-fixtures";
import { runWorkflows } from "./workflow-engine";
import { saveWorkflow, setAway, setStandIn } from "./workflows";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const thisMonth = () => periodStart(new Date(), "month", JANUARY);
const ago = (n: number) => shiftPeriod(thisMonth(), "month", -n);
const mail = (who: string) => `${who}-${Math.random().toString(36).slice(2, 8)}@example.test`;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Ben owns the Metric, Sara and Uma may submit it, Tom is Sara's Stand-in (and Uma's where a test says so). */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ben = await w.person("member"); const mia = await w.person("member");
  const sara = await w.person("member", { email: mail("sara") }); const tom = await w.person("member", { email: mail("tom") });
  const uma = await w.person("member", { email: mail("uma") });
  const m = await w.metric(ben, { name: "Cost" });
  for (const p of [mia, sara, tom, uma]) await w.share(m.id, p);
  // A Workflow gives a Due Date: a Stand-in may answer for a period that is overdue (spec 0046).
  const wf = await saveWorkflow(w.actor(mia, "member"), null, "Close", { dueWorkingDays: 2, steps: [{ type: "publish", lock: false }] });
  await w.patchMetric(m.id, { workflow_id: wf, created_at: new Date(Date.now() - 200 * 86_400_000).toISOString() });
  const saraCode = await w.token(m.id, sara);
  await standIn(m.id, sara, tom);
  return { w, ben, mia, sara, tom, uma, m, saraCode, as: (p: string) => w.actor(p, "member") };
}
const standIn = async (metricId: number, submitter: string, who: string | null) => { await db().from("tokens").update({ stand_in_id: who }).eq("metric_id", metricId).eq("submitter_id", submitter).is("stands_in_for", null); };
const tokensOf = async (metricId: number, person: string) => (await db().from("tokens").select("id, code, stands_in_for, expires_at").eq("metric_id", metricId).eq("submitter_id", person).order("id")).data ?? [];
const tokenFor = async (metricId: number, person: string, standsInFor: string | null) => (await tokensOf(metricId, person)).find((t) => t.stands_in_for === standsInFor)!;
const rowsOf = async (metricId: number) => (await db().from("observations").select("submitter_id, entered_by").eq("metric_id", metricId).order("id")).data ?? [];
const promptsOf = async (metricId: number) => (await db().from("prompts").select("id, submitter_id, stands_in_for").eq("metric_id", metricId).order("id")).data ?? [];
const sentTo = async (ws: string, person: string) => (await db().from("deliveries").select("*").eq("workspace_id", ws).eq("recipient_id", person).eq("kind", "prompt").order("id")).data ?? [];
const ask = (metricId: number, tom: string, sara: string, back = 2) => deliverPrompt({ metricId, submitterId: tom, standingInFor: sara, period: ago(back), queue: true });
const byMail = (d: unknown, text: string, who: string) => routeReply(d as RepliedDelivery, text, { source: "mail", sender: "x@example.test", provenPersonId: who, answer: async () => {} }, quiet());
const byLink = async (ws: string, code: string, text: string, promptId?: number) => {
  return submitValue({ source: "web_form", sender: code, text, promptId, workspaceId: ws }, quiet());
};

describe("asking a Stand-in (ticket #3652)", () => {
  it("asks a Stand-in who holds nothing else, and their answer is the absent person's", async () => {
    const { w, sara, tom, m } = await setup();
    const sent = await ask(m.id, tom, sara);
    expect(sent && sent.state).not.toBe("failed");
    const [p] = await promptsOf(m.id);
    expect(p).toMatchObject({ submitter_id: tom, stands_in_for: sara });
    expect(await byLink(w.id, (await tokenFor(m.id, tom, sara)).code, "42", p.id)).toMatchObject({ ok: true });
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: sara, entered_by: tom }]);
  });

  it("asks a Stand-in who also submits the Metric, by a second Token; their own link records their own value", async () => {
    const { w, sara, tom, m } = await setup();
    const own = await w.token(m.id, tom);
    await ask(m.id, tom, sara);
    await deliverPrompt({ metricId: m.id, submitterId: tom, queue: true });
    const held = await tokensOf(m.id, tom);
    expect(held).toHaveLength(2);
    expect(held[0]).toMatchObject({ code: own, stands_in_for: null, expires_at: null });
    expect((await promptsOf(m.id)).map((p) => p.stands_in_for)).toEqual([sara, null]);
    expect(new Set((await sentTo(w.id, tom)).map((d) => d.form_token_id))).toEqual(new Set(held.map((t) => t.id)));
    expect(await byLink(w.id, own, "1")).toMatchObject({ ok: true });
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: tom, entered_by: null }]);
  });

  it("answers for the absent person by the Stand-in link while holding an own one", async () => {
    const { w, sara, tom, m } = await setup();
    await w.token(m.id, tom);
    await ask(m.id, tom, sara);
    const [p] = await promptsOf(m.id);
    expect(await byLink(w.id, (await tokenFor(m.id, tom, sara)).code, "7", p.id)).toMatchObject({ ok: true });
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: sara, entered_by: tom }]);
  });

  it("takes a mail reply to the request as the absent person's", async () => {
    const { w, sara, tom, m } = await setup();
    await w.token(m.id, tom);
    await ask(m.id, tom, sara);
    const [d] = await sentTo(w.id, tom);
    expect(await byMail(d, "11", tom)).toBe("recorded");
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: sara, entered_by: tom }]);
  });

  it("takes a mail reply to their own request as their own", async () => {
    const { w, tom, m } = await setup();
    await w.token(m.id, tom);
    await deliverPrompt({ metricId: m.id, submitterId: tom, queue: true });
    const [d] = await sentTo(w.id, tom);
    expect(await byMail(d, "12", tom)).toBe("recorded");
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: tom, entered_by: null }]);
  });

  it("asks a Stand-in of two over a leftover expired Token, and each answer lands under its person", async () => {
    const { w, sara, tom, uma, m } = await setup();
    await w.token(m.id, uma);
    await standIn(m.id, uma, tom);
    await w.token(m.id, tom, { stands_in_for: uma, expires_at: day(-3) });
    await ask(m.id, tom, sara);
    const [first] = await promptsOf(m.id);
    expect(first).toMatchObject({ submitter_id: tom, stands_in_for: sara });
    // Nothing of Uma's is renewed by asking for Sara.
    expect((await tokenFor(m.id, tom, uma)).expires_at).toBe(day(-3));
    expect(await byLink(w.id, (await tokenFor(m.id, tom, sara)).code, "3", first.id)).toMatchObject({ ok: true });
    // Another period: Sara's number is in for the first.
    await ask(m.id, tom, uma, 3);
    const second = (await promptsOf(m.id)).at(-1)!;
    expect(second).toMatchObject({ stands_in_for: uma });
    const forUma = await tokenFor(m.id, tom, uma);
    expect(forUma.expires_at! > day(0)).toBe(true);
    await byLink(w.id, forUma.code, "4", second.id);
    expect((await rowsOf(m.id)).map((r) => r.submitter_id)).toContain(sara);
    expect((await rowsOf(m.id)).at(-1)).toEqual({ submitter_id: uma, entered_by: tom });
    expect(await tokensOf(m.id, tom)).toHaveLength(2);
  });

  it("never guesses for whom when a Stand-in of two records in the app", async () => {
    const { w, sara, tom, uma, m, as } = await setup();
    await w.token(m.id, uma);
    await standIn(m.id, uma, tom);
    await ask(m.id, tom, sara);
    await ask(m.id, tom, uma);
    const refused = await recordOwnValue(as(tom), m.id, { value: "5" }, quiet()).then((r) => r.ok, () => false);
    expect(refused).toBe(false);
    expect(await rowsOf(m.id)).toEqual([]);
  });

  it("asks, reminds and escalates to a Stand-in who also submits, in a scheduled run", async () => {
    const { w, mia, sara, tom, m } = await setup();
    await w.token(m.id, tom);
    const wf = await saveWorkflow(w.actor(mia, "member"), null, "Chase", { dueWorkingDays: 1, steps: [{ type: "remind", daysBefore: 0 }, { type: "escalate", daysAfter: 1, to: "stand-in" }, { type: "publish", lock: false }] });
    await w.patchMetric(m.id, { workflow_id: wf });
    // A second Metric that is Tom's own, in the same run.
    const visits = await w.metric(mia, { name: "Visits" });
    await w.share(visits.id, tom);
    await w.token(visits.id, tom);
    await w.patchMetric(visits.id, { workflow_id: wf, created_at: new Date(Date.now() - 200 * 86_400_000).toISOString() });
    const log = await runWorkflows(w.id, shiftPeriod(thisMonth(), "day", 25), mia, { queue: true });
    expect(log.join("\n")).toMatch(/asked the stand-in/);
    expect((await promptsOf(m.id)).filter((p) => p.submitter_id === tom && p.stands_in_for === sara)).toHaveLength(1);
    // The run asks Tom for everything in one Combined Prompt, each figure with its own Token.
    const [d] = await sentTo(w.id, tom);
    expect(d.combined).toBe(true);
    const figures = (await db().from("delivery_prompts").select("position, prompt_id, token_id").eq("delivery_id", d.id).order("position")).data ?? [];
    const t = await tokenFor(m.id, tom, sara);
    const own = await tokenFor(m.id, tom, null);
    const visit = await tokenFor(visits.id, tom, null);
    expect(figures.map((f) => f.token_id).sort()).toEqual([own.id, t.id, visit.id].sort());
    const position = (tokenId: number) => figures.find((f) => f.token_id === tokenId)!.position as number;
    const stored = (await opened("deliveries", w.id, [d as { id: number; body: unknown }]))[0];
    const text = await withFormLink(String(stored.body), { id: d.id, workspace_id: w.id, form_token_id: null, combined: true }, "https://ziffr.example.test");
    const code = /\/submit\/all\/([A-Za-z0-9_-]{43})/.exec(text)![1];
    const sent = await submitCombinedForm(code, [{ position: position(t.id), value: "9" }, { position: position(visit.id), value: "8" }], quiet());
    expect(Object.values(sent.rows).map((r) => (r.ok ? true : r.detail))).toEqual([true, true]);
    expect(await rowsOf(m.id)).toEqual([{ submitter_id: sara, entered_by: tom }]);
    expect(await rowsOf(visits.id)).toEqual([{ submitter_id: tom, entered_by: null }]);
  });

  it("asks the Stand-in of an Away Submitter in the run", async () => {
    const { w, mia, sara, tom, m, as } = await setup();
    await w.token(m.id, tom);
    await setAway(as(sara), sara, day(-1), day(40));
    await runWorkflows(w.id, day(0), mia, { queue: true });
    expect((await promptsOf(m.id)).some((p) => p.submitter_id === tom && p.stands_in_for === sara)).toBe(true);
  });

  it("never logs or records as sent what could not be sent, and tries again", async () => {
    const { w, mia, sara, tom, m, as } = await setup();
    await setAway(as(sara), sara, day(-1), day(40));
    const failing = vi.spyOn(deliveries, "deliverPrompt").mockRejectedValue(new Error("boom"));
    const log = (await runWorkflows(w.id, day(0), mia, { queue: true })).join("\n");
    failing.mockRestore();
    expect(log).toContain(`could not ask ${tom}`);
    expect(log).not.toMatch(/: asked /);
    expect((await db().from("period_states").select("state").eq("metric_id", m.id)).data).toEqual([]);
    await runWorkflows(w.id, day(0), mia, { queue: true });
    expect((await promptsOf(m.id)).some((p) => p.submitter_id === tom && p.stands_in_for === sara)).toBe(true);
  });

  it("takes the access away when the Stand-in changes or the Submitter is removed", async () => {
    const { w, ben, sara, tom, uma, m, as } = await setup();
    await w.token(m.id, tom);
    await ask(m.id, tom, sara);
    const code = (await tokenFor(m.id, tom, sara)).code;
    const [p] = await promptsOf(m.id);
    await setStandIn(as(ben), m.id, sara, uma);
    expect(await tokensOf(m.id, tom)).toEqual([expect.objectContaining({ stands_in_for: null })]);
    expect((await byLink(w.id, code, "5", p.id)).ok).toBe(false);
    await setStandIn(as(ben), m.id, sara, tom);
    await ask(m.id, tom, sara);
    const again = (await tokenFor(m.id, tom, sara)).code;
    await removeSubmitters(as(ben), m.id, [sara]);
    expect(await tokensOf(m.id, tom)).toEqual([expect.objectContaining({ stands_in_for: null })]);
    expect((await byLink(w.id, again, "5", p.id)).ok).toBe(false);
    expect(await rowsOf(m.id)).toEqual([]);
  });

  it("keeps a Stand-in Token temporary when the Stand-in is named a Submitter later", async () => {
    const { ben, sara, tom, m, as } = await setup();
    await ask(m.id, tom, sara);
    await addSubmitters(as(ben), m.id, [tom]);
    const held = await tokensOf(m.id, tom);
    expect(held).toHaveLength(2);
    expect(held.find((t) => t.stands_in_for === sara)!.expires_at).not.toBeNull();
    expect(held.find((t) => !t.stands_in_for)!.expires_at).toBeNull();
  });
});
