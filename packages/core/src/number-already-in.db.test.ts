// A number already in is never asked for again (ticket #2693; GLOSSARY: Prompt, Feed): Ask me now, a queued message and an
// open Prompt all give way to a value that came in some other way, a Feed's included.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { askMeNowBy } from "./ask-now";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { addFeedToMetric, createFeed, createFeedKey, submitFeedObservations } from "./feeds";
import { actorForSecret } from "./access-keys";
import type { FeedActor } from "./actor";
import { NUMBER_ALREADY_IN } from "./internal/delivery-send";
import { sendWaiting } from "./mail";
import { submissionForm } from "./page-data";
import { submissionEffects, submitValue, type SubmissionEffects } from "./submissions";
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
    expect(r.state).toBe("failed");
    expect(await prompts(m.id)).toEqual([]);
    const { count } = await db().from("deliveries").select("id", { count: "exact", head: true }).eq("workspace_id", w.id).eq("kind", "prompt");
    expect(count).toBe(0);
  });

  it("is not asked while the period waits for something else than a value (its state is not asked)", async () => {
    const { w, sara, m } = await setup();
    await deliverPrompt({ metricId: m.id, submitterId: sara, senderId: null, queue: true });
    const [open] = await prompts(m.id);
    const { data: p } = await db().from("prompts").select("period_start").eq("id", open.id).single();
    await db().from("period_states").upsert({ workspace_id: w.id, metric_id: m.id, period_start: p!.period_start, state: "approval" }, { onConflict: "metric_id,period_start" }).throwOnError();
    expect(await deliverPrompt({ metricId: m.id, submitterId: sara, senderId: null })).toBe(false);
    // The message that was queued before is dropped as not needed when it comes to be sent, and is no failure of the mail.
    await sendWaiting();
    const { data: d } = await db().from("deliveries").select("mail_state, last_error").eq("workspace_id", w.id).eq("kind", "prompt");
    expect(d).toEqual([{ mail_state: "failed", last_error: NUMBER_ALREADY_IN }]);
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
