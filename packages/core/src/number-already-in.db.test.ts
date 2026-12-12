// A number already in is never asked for again (ticket #2693; GLOSSARY: Prompt, Feed): Ask me now, a queued message and an
// open Prompt all give way to a value that came in some other way, a Feed's included.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setAllowedRange } from "./allowed-range-set";
import { askMeNowBy } from "./ask-now";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { addFeedToMetric, createFeed, createFeedKey, submitFeedObservations } from "./feeds";
import { actorForSecret } from "./access-keys";
import type { FeedActor } from "./actor";
import { NUMBER_ALREADY_IN } from "./internal/delivery-send";
import { sendWaiting } from "./mail";
import { numberIsIn, periodStillAsked } from "./period-still-asked";
import { correctSelfCheck, getState, onValue, sendBack } from "./workflow-engine";
import { submitObservation } from "./api-submissions";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import { undoValue } from "./undo-value";
import { submissionForm } from "./page-data";
import { decideCorrection, submissionEffects, submitValue, type SubmissionEffects } from "./submissions";
import { workspace } from "./test/db-fixtures";

const SETTINGS = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const quiet = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: submissionEffects.afterValue });
const address = () => `p-${randomUUID().slice(0, 8)}@example.test`;

/** A Metric its owner Sara submits, with a second Submitter Ben and a Feed. */
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner", { email: address() });
  const ben = await w.person("member", { email: address() });
  const m = await w.metric(sara, { sources: ["web_form", "mail", "api"] });
  const saraCode = await w.token(m.id, sara);
  const benCode = await w.token(m.id, ben);
  const { id: feedId } = await createFeed(w.actor(sara), "CRM");
  await addFeedToMetric(w.actor(sara), m.id, feedId);
  const { secret } = await createFeedKey(w.actor(sara), feedId, { name: "Nightly", expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
  const feed = (await actorForSecret(secret)) as FeedActor;
  return { w, sara, ben, m, saraCode, benCode, feed };
}
const prompts = async (metricId: number) => (await db().from("prompts").select("id, submitter_id, answered_at").eq("metric_id", metricId).order("id")).data ?? [];

describe("a number already in is never asked for", () => {
  it("is not asked by Ask me now or a Prompt once a Feed's value is in", async () => {
    const { w, sara, m, feed } = await setup();
    expect(await submitFeedObservations(feed, [{ metric: m.slug, value: 7 }], quiet())).toMatchObject([{ status: "recorded" }]);
    expect(await deliverPrompt({ metricId: m.id, submitterId: sara, senderId: null })).toBe(false);
    const [r] = await askMeNowBy(w.actor(sara), m.id, []);
    expect(r).toMatchObject({ state: "failed", note: NUMBER_ALREADY_IN });
    // Nothing was asked, so the ten-minute claim is not used up.
    await expect(askMeNowBy(w.actor(sara), m.id, [])).resolves.toHaveLength(1);
    expect(await prompts(m.id)).toEqual([]);
    const { count } = await db().from("deliveries").select("id", { count: "exact", head: true }).eq("workspace_id", w.id).eq("kind", "prompt");
    expect(count).toBe(0);
  });

  it("counts a value that waits for approval as in, and still asks for a locked period that holds none", async () => {
    const { w, sara, m } = await setup();
    await deliverPrompt({ metricId: m.id, submitterId: sara, senderId: null, queue: true });
    const [open] = await prompts(m.id);
    const { data: p } = await db().from("prompts").select("period_start").eq("id", open.id).single();
    const period = p!.period_start as string;
    // Locked, no value: a late value is welcome (a proposed Correction), so Ask me now still asks; a reminder does not.
    await db().from("period_states").upsert({ workspace_id: w.id, metric_id: m.id, period_start: period, state: "locked" }, { onConflict: "metric_id,period_start" }).throwOnError();
    expect(await periodStillAsked(w.id, m.id, period)).toBe(false);
    expect(await deliverPrompt({ metricId: m.id, submitterId: sara, senderId: null, queue: true })).toBeTruthy();
    // A value that waits for approval is in: nobody is asked again while it waits.
    await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: period, value: 3, source: "web_form" }).throwOnError();
    await db().from("period_states").update({ state: "approval" }).eq("metric_id", m.id).eq("period_start", period).throwOnError();
    expect(await deliverPrompt({ metricId: m.id, submitterId: sara, senderId: null })).toBe(false);
    // The message that was queued before is dropped as not needed when it comes to be sent, and is no failure of the mail.
    await sendWaiting();
    const { data: d } = await db().from("deliveries").select("mail_state, last_error").eq("workspace_id", w.id).eq("kind", "prompt");
    expect(d).toEqual(expect.arrayContaining([{ mail_state: "failed", last_error: NUMBER_ALREADY_IN }]));
  });

  it("asks again after a held value is rejected or sent back", async () => {
    const { w, sara, ben, m, benCode } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    expect(await submitValue({ source: "web_form", sender: benCode, text: "9" }, quiet())).toMatchObject({ ok: true });
    const { data: t } = await db().from("actions").select("id, period_start").eq("metric_id", m.id).not("held_recording_id", "is", null).eq("status", "open").single();
    // While it waits it is in.
    expect(await numberIsIn(w.id, m.id, t!.period_start)).toBe(true);
    expect(await deliverPrompt({ metricId: m.id, submitterId: ben, senderId: null })).toBe(false);
    await sendBack(w.id, t!.id, sara, "a typo?");
    expect(await numberIsIn(w.id, m.id, t!.period_start)).toBe(false);
    expect(await periodStillAsked(w.id, m.id, t!.period_start)).toBe(true);
    expect(await deliverPrompt({ metricId: m.id, submitterId: ben, senderId: null, reminder: true })).toBeTruthy();
    expect((await askMeNowBy(w.actor(sara), m.id, []))[0].note).not.toBe(NUMBER_ALREADY_IN);
  });

  it("fails closed when the period cannot be read: nobody is asked", async () => {
    const broken = async () => { throw new Error("no database"); };
    expect(await numberIsIn("w", 1, "2026-01-01", broken)).toBe(true);
    expect(await periodStillAsked("w", 1, "2026-01-01", broken)).toBe(false);
  });

  it("drops a queued Prompt when a Feed's value arrives, and the form link shows the value, not a question", async () => {
    const { w, sara, m, saraCode, feed } = await setup();
    await deliverPrompt({ metricId: m.id, submitterId: sara, senderId: null, queue: true });
    expect((await prompts(m.id))[0].answered_at).toBeNull();
    expect(await submitFeedObservations(feed, [{ metric: m.slug, value: 7 }], quiet())).toMatchObject([{ status: "recorded" }]);
    expect((await prompts(m.id))[0].answered_at).not.toBeNull();
    await sendWaiting();
    const { data: d } = await db().from("deliveries").select("mail_state").eq("workspace_id", w.id).eq("kind", "prompt");
    expect(d?.map((x) => x.mail_state)).toEqual(["failed"]);
    const form = await submissionForm(saraCode);
    expect(form!.current).toBe(7);
    expect(form!.answeredOn).not.toBeNull();
  });

  it("closes every open Prompt of the Metric and period for everyone when any Submitter's value comes in", async () => {
    const { w, sara, ben, m, benCode } = await setup();
    await deliverPrompt({ metricId: m.id, submitterId: sara, senderId: null, queue: true });
    await deliverPrompt({ metricId: m.id, submitterId: ben, senderId: null, queue: true });
    expect((await prompts(m.id)).map((p) => p.answered_at)).toEqual([null, null]);
    expect(await submitValue({ source: "web_form", sender: benCode, text: "5", workspaceId: w.id }, quiet())).toMatchObject({ ok: true });
    expect((await prompts(m.id)).every((p) => p.answered_at)).toBe(true);
  });
});

/** The stored signs of a send-back or a rejection, and nothing else: a value that is merely `submitted` is in. */
describe("only a value sent back or rejected is asked for again", () => {
  const month = () => periodStart(new Date(), "month", JANUARY);
  const lastMonth = () => shiftPeriod(month(), "month", -1);
  const asked = async (ws: string, metricId: number, period: string) => ({ in: await numberIsIn(ws, metricId, period), again: await periodStillAsked(ws, metricId, period) });
  /** One Metric with a Workflow whose Approver is Ada, and Ben who submits. */
  async function flow(steps: object[]) {
    const { w, sara, ben, m, benCode } = await setup();
    const ada = await w.person("admin");
    await setMetricWorkflow(w.actor(sara), m.id, await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: steps.map((x) => ({ ...x, approvers: [ada] })) as never }));
    return { w, sara, ben, ada, m, benCode };
  }
  const openApproval = async (metricId: number) => (await db().from("actions").select("id").eq("metric_id", metricId).eq("purpose", "approval").eq("status", "open").single()).data!.id as number;

  it("asks again for a value the Workflow sent back", async () => {
    const { w, ada, m, ben, benCode } = await flow([{ type: "approve", values: "every" }, { type: "publish", lock: false }]);
    expect(await submitValue({ source: "web_form", sender: benCode, text: "5" }, quiet())).toMatchObject({ ok: true });
    const period = (await db().from("observations").select("period_start").eq("metric_id", m.id).single()).data!.period_start as string;
    // Waiting for Approval: in.
    expect(await asked(w.id, m.id, period)).toEqual({ in: true, again: false });
    await sendBack(w.id, await openApproval(m.id), ada, "a typo?");
    expect(await getState(m.id, period)).toMatchObject({ state: "submitted", so_far: false, rejected: false });
    expect(await asked(w.id, m.id, period)).toEqual({ in: false, again: true });
    // Known limit, fails closed: a new value writes the period's note and an Undo restores the state only, so a sent-back
    // value that an Undo brings back reads as in until it is judged again (no migration here; the range's rejection is kept
    // by the database and is still asked for).
    expect(await submitObservation(w.actor(ben, "member"), m.slug, { value: 7, period }, quiet())).toMatchObject({ ok: true });
    await undoValue(w.actor(ben, "member"), { metric: m.slug, period });
    expect((await getState(m.id, period))?.state).toBe("submitted");
    expect(await asked(w.id, m.id, period)).toEqual({ in: true, again: false });
  });

  it("asks again for a value the Allowed range rejected", async () => {
    const { w, sara, m, benCode } = await setup();
    await setAllowedRange(w.actor(sara), m.id, { min: 1, max: 5 });
    await submitValue({ source: "web_form", sender: benCode, text: "9" }, quiet());
    const { data: t } = await db().from("actions").select("id, period_start").eq("metric_id", m.id).not("held_recording_id", "is", null).eq("status", "open").single();
    await sendBack(w.id, t!.id, sara, "no");
    expect(await getState(m.id, t!.period_start)).toMatchObject({ state: "submitted", rejected: true });
    expect(await asked(w.id, m.id, t!.period_start)).toEqual({ in: false, again: true });
  });

  it("does not ask again for a value just corrected by an accepted Correction, while it waits to be judged", async () => {
    const { w, sara, m, benCode } = await setup();
    const fx = { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) };
    await submitValue({ source: "web_form", sender: benCode, text: "5" }, fx);
    const period = (await db().from("observations").select("period_start").eq("metric_id", m.id).single()).data!.period_start as string;
    await w.lock(m.id, period);
    await submitValue({ source: "web_form", sender: benCode, text: "6" }, fx);
    const actionId = (fx.notifyCorrection.mock.calls[0] as unknown as [{ actionId: number }])[0].actionId;
    const { data: msg } = await db().from("thread_messages").select("id").eq("action_id", actionId).single();
    // The after-value step is left out, so the period stays as the Correction wrote it.
    await decideCorrection(w.actor(sara), msg!.id, true, { notifyDecision: async () => {}, afterValue: async () => [] });
    expect(await getState(m.id, period)).toMatchObject({ state: "submitted", so_far: false, rejected: false });
    expect(await asked(w.id, m.id, period)).toEqual({ in: true, again: false });
  });

  it("does not ask again for a value a Self-check was corrected, nor for a corrected one whose earlier send-back left its note", async () => {
    const { w, sara, m } = await setup();
    const check = await saveWorkflow(w.actor(sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [sara], values: "every", nobodyElse: "self-check" }, { type: "publish", lock: false }] });
    await setMetricWorkflow(w.actor(sara), m.id, check);
    await w.value(m.id, month(), 1000, sara);
    await onValue(m.id, month(), sara);
    const { data: task } = await db().from("actions").select("id").eq("metric_id", m.id).eq("purpose", "self_check").eq("status", "open").single();
    // A send-back's note from an earlier round is still on the period when the Correction comes.
    await db().from("period_states").update({ note: "Sent back by someone: check" }).eq("metric_id", m.id).eq("period_start", month());
    await correctSelfCheck(w.id, task!.id, sara, 100);
    expect(await asked(w.id, m.id, month())).toEqual({ in: true, again: false });
    // And the rule itself: a `submitted` period without the signs is in, with either sign it is asked for again.
    const read = (state: object) => async () => ({ hasValue: true, state: { state: "submitted", so_far: false, ...state } as never });
    expect(await numberIsIn("w", 1, "p", read({ note: null }))).toBe(true);
    expect(await numberIsIn("w", 1, "p", read({ rejected: true }))).toBe(false);
    expect(await numberIsIn("w", 1, "p", read({ note: "Sent back by x: y" }))).toBe(false);
    void lastMonth;
  });

  it("does not ask again for a value an Undo restored, one the Workflow has not judged yet", async () => {
    const { w, m, ben } = await flow([{ type: "approve", values: "every" }, { type: "publish", lock: false }]);
    await w.share(m.id, ben);
    const period = lastMonth();
    const ann = w.actor(ben, "member");
    expect(await submitObservation(ann, m.slug, { value: 10, period }, { notifyCorrection: vi.fn(async () => {}), afterValue: async () => [] })).toMatchObject({ ok: true });
    expect(await submitObservation(ann, m.slug, { value: 20, period }, quiet())).toMatchObject({ ok: true });
    await undoValue(ann, { metric: m.slug, period });
    // The restored value is judged again at once (here it waits for Approval); `submitted` is the state it passes through.
    expect(["submitted", "approval"]).toContain((await getState(m.id, period))?.state);
    expect(await asked(w.id, m.id, period)).toEqual({ in: true, again: false });
  });
});
