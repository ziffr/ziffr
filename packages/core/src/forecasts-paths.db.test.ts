// Forecasts against the real database (ticket #3507; GLOSSARY: Forecast): the other ways in and out of their table,
// that is what a row holds, a Feed, an access key, Retention and the personal data download.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { actorForSecret, createAccessKey } from "./access-keys";
import type { FeedActor, KeyActor } from "./actor";
import { submitObservation } from "./api-submissions";
import { db } from "./db";
import { addFeedToMetric, createFeed, createFeedKey, submitFeedObservations } from "./feeds";
import { JANUARY, periodStart, shiftPeriod } from "./periods";
import { downloadMyData } from "./personal-data";
import { recordOwnValue } from "./record-own-value";
import { retentionJob } from "./retention-job";
import { retentionPreview } from "./retention-setting";
import type { SubmissionEffects } from "./submissions";
import { updateMetricDetails } from "./metrics";
import { valuesOf, workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const effects = (): SubmissionEffects => ({ notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) as never });
const next = () => shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", 1);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Gives a person a sign-in of their own, signed in just now, which the download asks for. */
async function account(personId: string) {
  const email = `me-${randomUUID().slice(0, 8)}@example.test`;
  const password = randomUUID();
  const { data, error } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
  await db().from("profiles").update({ auth_user_id: data.user!.id, email }).eq("id", personId).throwOnError();
  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { error: failed } = await client.auth.signInWithPassword({ email, password });
  if (failed) throw failed;
}

async function setUp() {
  const w = await workspace(); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  const sara = await w.person("owner"); const ann = await w.person("member");
  const m = await w.metric(sara, { name: "Pipeline", sources: ["web_form", "api"] });
  await w.token(m.id, ann); await w.share(m.id, ann);
  await updateMetricDetails(w.actor(sara, "owner"), m.id, { acceptsFuture: true });
  const rows = async () => (await db().from("forecasts").select("*").eq("metric_id", m.id).order("seq").throwOnError()).data ?? [];
  return { w, sara, ann, m, rows };
}

describe("a forecast", () => {
  it("is stored without its value or note in plain words", async () => {
    const { w, ann, m, rows } = await setUp();
    await recordOwnValue(w.actor(ann), m.id, { value: "4711", period: next(), note: "the big deal slips" }, effects());
    const [row] = await rows();
    expect(row.value).toBeNull();
    expect(row.value_sealed).toEqual(expect.any(String));
    expect(JSON.stringify(row)).not.toMatch(/4711|the big deal slips/);
  });

  it("comes from a Feed, and a locked period keeps the one it had", async () => {
    const { w, sara, m, rows } = await setUp();
    const actor = w.actor(sara, "owner");
    const { id } = await createFeed(actor, "Shop system");
    await addFeedToMetric(actor, m.id, id);
    const { secret } = await createFeedKey(actor, id, { name: "Nightly", expiresOn: inDays(30) });
    const feed = (await actorForSecret(secret)) as FeedActor;
    const send = async (value: number) => (await submitFeedObservations(feed, [{ metric: m.slug, period: next(), value }], effects()))[0].status;
    expect(await send(5)).toBe("recorded");
    expect(await rows()).toHaveLength(1);
    expect(await valuesOf(m.id)).toEqual([]);
    await w.lock(m.id, next());
    expect(await send(6)).toBe("locked");
    expect(await rows()).toHaveLength(1);
  });

  it("comes from an access key, which the row names", async () => {
    const { w, sara, m, rows } = await setUp();
    const { id, secret } = await createAccessKey(w.actor(sara, "owner"), { name: "Program", scopes: ["values:submit", "metrics:read"], expiresOn: inDays(30) });
    await w.token(m.id, sara);
    const key = (await actorForSecret(secret)) as KeyActor;
    await submitObservation(key, m.slug, { value: 5, period: next() }, effects());
    expect(await rows()).toMatchObject([{ access_key_id: id }]);
    expect(await valuesOf(m.id)).toEqual([]);
  });

  it("goes with its period in the Retention job", async () => {
    const w = await workspace(); cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    const ben = await w.person("member");
    const m = await w.metric(ben, { name: "Field visits", period: "day", aggregation: "sum" });
    const old = inDays(-900);
    await w.value(m.id, old, 1, ben);
    const forecast = async (period: string) => db().from("forecasts").insert({ id: randomUUID(), workspace_id: w.id, metric_id: m.id, period_start: period, value: 2, submitter_id: ben, source: "api" }).throwOnError();
    await forecast(old);
    await forecast(inDays(30));
    const actor = w.actor(ben, "member");
    const retention = { keep_months: 25, then: "delete" } as const;
    const p = await retentionPreview(actor, m.id, retention);
    const cap = { id: randomUUID(), confirmed_on: inDays(0), periods: p.periods, values: p.values, held_back_periods: p.heldBack, held_back_values: p.heldBackValues };
    await db().from("metrics").update({ retention, retention_pending: null, retention_cap: cap }).eq("id", m.id).throwOnError();
    await retentionJob(undefined, { workspaceId: w.id });
    const left = (await db().from("forecasts").select("period_start").eq("metric_id", m.id).throwOnError()).data;
    expect(left).toEqual([{ period_start: inDays(30) }]);
  });

  it("is in its writer's personal data download with the note, and in nobody else's", async () => {
    const { w, sara, ann, m } = await setUp();
    await recordOwnValue(w.actor(ann), m.id, { value: "4711", period: next(), note: "the big deal slips" }, effects());
    for (const personId of [ann, sara]) await account(personId);
    const mine = async (personId: string) => (await downloadMyData({ personId }, { sessionStartedAt: new Date() })).json;
    const own = JSON.parse(await mine(ann));
    expect(own.workspaces[0].values).toEqual([expect.objectContaining({ forecast: true, value: 4711, note: "the big deal slips" })]);
    expect(await mine(sara)).not.toContain("the big deal slips");
  });
});
