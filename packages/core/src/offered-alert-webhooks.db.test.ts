// A Personal Webhook on an Alert on an Offered Metric (GLOSSARY: Offer, Offered Metric, Alert, Personal Webhook; spec 0088 ticket
// 11, #2000): only while the Offer's beyond-members switch is on, checked by the core and again by the database, and at every send.
// Real sends to a TLS receiver of the test's own. Every refusal is proven after the same call worked once.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { checkAlerts, checkMissingAlerts } from "./alert-firing";
import { AlertRefused, createOfferedAlert, listMyAlerts, updateAlert } from "./alerts";
import { db } from "./db";
import { createPersonalWebhook, ownPersonalWebhookLog, setPersonalWebhooksAllowed } from "./personal-webhooks";
import { organisationIdOf, workspace } from "./test/db-fixtures";
import { hasOpenssl, startReceiver } from "./test/tls-receiver";
import { reserveIds, sealRow } from "./sealed-columns";
import { sendWaitingWebhooks } from "./webhook-send";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
const saved = { key: process.env.ZIFFR_SECRETS_KEY, hosts: process.env.ZIFFR_WEBHOOK_PRIVATE_HOSTS };
const cleanups: (() => Promise<void>)[] = [];
let rx: Awaited<ReturnType<typeof startReceiver>>;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const gate = async (on: boolean) => { if (on) await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" })); else await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); };
beforeAll(async () => { if (hasOpenssl) rx = await startReceiver(); });
afterAll(() => rx?.stop());
beforeEach(async () => {
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 85).toString("base64");
  process.env.ZIFFR_WEBHOOK_PRIVATE_HOSTS = "localhost";
  if (rx) rx.seen.length = 0;
  await gate(true);
});
afterEach(async () => {
  await gate(false);
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved.key === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved.key;
  if (saved.hosts === undefined) delete process.env.ZIFFR_WEBHOOK_PRIVATE_HOSTS; else process.env.ZIFFR_WEBHOOK_PRIVATE_HOSTS = saved.hosts;
});

const SECRET = "Inside words about the zebra herd";
const above = (value: string) => ({ kind: "at_or_above" as const, value });
/** A source with a Metric (values 10 and 20, an inside description) offered to a target whose member has a Personal Webhook. */
async function setup(beyond: boolean) {
  const src = await workspace("Offer source"); cleanups.push(src.cleanup);
  const owner = await src.person("owner");
  const metric = await src.metric(owner, { name: "Pipeline", description: SECRET, unit: "EUR", formula: null });
  await src.value(metric.id, "2026-01-01", 10); await src.value(metric.id, "2026-02-01", 20);
  const target = await workspace("Offer target"); cleanups.push(target.cleanup);
  const boss = await target.person("owner");
  const member = await target.person("member");
  const other = await target.person("member");
  await must(db().from("workspaces").update({ organisation_id: await organisationIdOf(src.id), accepts_offers: true }).eq("id", target.id));
  const offer = await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target.id, metric_id: metric.id, created_by: owner, beyond_members: beyond }).select("id").single()) as { id: string };
  await setPersonalWebhooksAllowed(target.actor(boss, "owner"), true);
  const A = target.actor(member, "member");
  const hook = await createPersonalWebhook(A, { name: "Mine", url: `https://localhost:${rx?.port ?? 1}/mine`, events: ["alert.fired"] });
  const theirs = await createPersonalWebhook(target.actor(other, "member"), { name: "Theirs", url: `https://localhost:${rx?.port ?? 1}/theirs`, events: ["alert.fired"] });
  const alertRow = async (id: number) => (await must(db().from("alerts").select("*").eq("id", id).single())) as Record<string, unknown>;
  const sends = async () => ((await db().from("webhook_sends").select("id, state, failure, alert_id, metric_id").eq("webhook_id", hook.id)).data ?? []);
  const setSwitch = async (on: boolean) => { await must(db().from("offers").update({ beyond_members: on }).eq("id", offer.id)); };
  const run = async () => { await checkAlerts(metric.id); await sendWaitingWebhooks(50, target.id); };
  return { src, owner, metric, target, A, member, other, hook, theirs, alertRow, sends, setSwitch, run, offer };
}
type S = Awaited<ReturnType<typeof setup>>;
const make = (s: S, webhookIds?: string[]) => createOfferedAlert(s.A, { metricId: s.metric.id, condition: above("15"), webhookIds });
const words = async (p: Promise<unknown>) => (await p.then(() => null, (e: Error) => e));

describe.skipIf(!hasOpenssl)("making an offered Alert that also goes to a Webhook", () => {
  it("with the switch on the person's own Webhook is taken; the row holds it", async () => {
    const s = await setup(true);
    const id = await make(s, [s.hook.id]);
    expect((await s.alertRow(id)).webhook_ids).toEqual([s.hook.id]);
    expect((await listMyAlerts(s.A, undefined, { offered: true })).find((a) => a.id === id)?.webhookIds).toEqual([s.hook.id]);
  });

  it("with the switch off it is refused in plain words by the core, and the same call without a Webhook works", async () => {
    const s = await setup(false);
    const id = await make(s);
    expect((await s.alertRow(id)).webhook_ids).toEqual([]);
    const e = await words(make(s, [s.hook.id]));
    expect(e).toBeInstanceOf(AlertRefused);
    expect(e?.message).toContain("does not allow sending it outside the Workspace members");
    expect((await db().from("alerts").select("id").eq("person_id", s.member).eq("workspace_id", s.target.id)).data).toHaveLength(1);
  });

  it("another person's Webhook is refused in the words of one that is not there, with the switch on", async () => {
    const s = await setup(true);
    expect(await make(s, [s.hook.id])).toBeGreaterThan(0);
    const other = await words(make(s, [s.theirs.id]));
    const none = await words(make(s, [randomUUID()]));
    expect(other).toBeInstanceOf(Forbidden);
    expect(other?.message).toBe(none?.message);
  });

  it("the database refuses a Webhook on an offered row with the switch off, another's Webhook with it on, and takes the own one", async () => {
    const s = await setup(false);
    const id = await make(s);
    const row = { workspace_id: s.target.id, person_id: s.member, metric_id: s.metric.id, kind: "at_or_above", level: "99", delivery: "usual", source_workspace_id: s.src.id };
    expect((await db().from("alerts").insert(row)).error).toBeNull();
    expect((await db().from("alerts").insert({ ...row, webhook_ids: [s.hook.id] })).error?.message).toContain("outside the Workspace members");
    expect((await db().from("alerts").update({ webhook_ids: [s.hook.id] }).eq("id", id)).error?.message).toContain("outside the Workspace members");
    await s.setSwitch(true);
    expect((await db().from("alerts").update({ webhook_ids: [s.theirs.id] }).eq("id", id)).error?.message).toContain("its person's own");
    expect((await db().from("alerts").insert({ ...row, webhook_ids: [s.theirs.id] })).error?.message).toContain("its person's own");
    expect((await db().from("alerts").update({ webhook_ids: [s.hook.id] }).eq("id", id)).error).toBeNull();
    expect((await db().from("alerts").insert({ ...row, webhook_ids: [s.hook.id] })).error).toBeNull();
  });

  it("the create function itself refuses it with the switch off", async () => {
    const s = await setup(false);
    const call = async (hooks: string[]) => { const [id] = await reserveIds("alerts", 1); const row = await sealRow("alerts", s.target.id, { id, level: "15" }); return db().rpc("create_offered_alert", { p_ws: s.target.id, p_person: s.member, p_metric: s.metric.id, p_id: id, p_kind: "at_or_above", p_level: row.level ?? null, p_delivery: "usual", p_include: false, p_per_person: 1000, p_per_metric: 1000, p_per_workspace: 1000, p_webhooks: hooks }); };
    { const r = await call([]); expect(r.error?.message ?? r.data).toBe("ok"); }
    expect((await call([s.hook.id])).data).toBe("no_beyond");
    await s.setSwitch(true);
    expect((await call([s.theirs.id])).data).toBe("no_webhook");
    expect((await call([s.hook.id])).data).toBe("ok");
  });

  it("an offered Alert's Webhooks are changed later under the same rule, and taken off whatever the switch says", async () => {
    const s = await setup(false);
    const id = await make(s);
    const refusal = await words(updateAlert(s.A, id, { webhookIds: [s.hook.id] }));
    expect(refusal).toBeInstanceOf(AlertRefused);
    await s.setSwitch(true);
    await updateAlert(s.A, id, { webhookIds: [s.hook.id] });
    expect((await s.alertRow(id)).webhook_ids).toEqual([s.hook.id]);
    await s.setSwitch(false);
    await updateAlert(s.A, id, { webhookIds: [] });
    expect((await s.alertRow(id)).webhook_ids).toEqual([]);
  });
});

describe.skipIf(!hasOpenssl)("who may name a Webhook, and taking some off", () => {
  it("a member demoted to Guest cannot attach their own Webhook to an Alert they made; a member can", async () => {
    const s = await setup(true);
    const id = await make(s);
    await updateAlert(s.A, id, { webhookIds: [s.hook.id] });
    expect((await s.alertRow(id)).webhook_ids).toEqual([s.hook.id]);
    await updateAlert(s.A, id, { webhookIds: [] });
    // Demoting a person removes their Webhooks, so the row is put back as it was (a Webhook a Guest still owns, by some other way).
    const kept = await must(db().from("webhooks").select("*").eq("id", s.hook.id).single()) as Record<string, unknown>;
    await must(db().from("memberships").update({ role: "guest" }).eq("workspace_id", s.target.id).eq("user_id", s.member));
    await must(db().from("webhooks").insert(kept).select("id"));
    const e = await words(updateAlert(s.A, id, { webhookIds: [s.hook.id] }));
    expect(e).toBeInstanceOf(AlertRefused);
    expect((await s.alertRow(id)).webhook_ids).toEqual([]);
  });

  it("with the switch off, taking some Webhooks off works, naming a new one does not (core and database)", async () => {
    const s = await setup(true);
    const second = await createPersonalWebhook(s.A, { name: "Second", url: `https://localhost:${rx?.port ?? 1}/second`, events: ["alert.fired"] });
    const id = await make(s, [s.hook.id, second.id]);
    await s.setSwitch(false);
    await updateAlert(s.A, id, { webhookIds: [s.hook.id] });
    expect((await s.alertRow(id)).webhook_ids).toEqual([s.hook.id]);
    expect(await words(updateAlert(s.A, id, { webhookIds: [second.id] }))).toBeInstanceOf(AlertRefused);
    expect((await db().from("alerts").update({ webhook_ids: [second.id] }).eq("id", id)).error?.message).toContain("outside the Workspace members");
    expect((await s.alertRow(id)).webhook_ids).toEqual([s.hook.id]);
    await updateAlert(s.A, id, { webhookIds: [] });
    expect((await s.alertRow(id)).webhook_ids).toEqual([]);
    expect(await words(updateAlert(s.A, id, { webhookIds: [s.hook.id] }))).toBeInstanceOf(AlertRefused);
    expect((await db().from("alerts").update({ webhook_ids: [s.hook.id] }).eq("id", id)).error?.message).toContain("outside the Workspace members");
    expect((await s.alertRow(id)).webhook_ids).toEqual([]);
  });

  it("a switch turned off and committed before the attach is seen by the guard (a true interleaving of two sessions is not tested here)", async () => {
    const s = await setup(true);
    const id = await make(s);
    await s.setSwitch(false);
    expect((await db().from("alerts").update({ webhook_ids: [s.hook.id] }).eq("id", id)).error?.message).toContain("outside the Workspace members");
    await s.setSwitch(true);
    expect((await db().from("alerts").update({ webhook_ids: [s.hook.id] }).eq("id", id)).error).toBeNull();
  });
});

describe.skipIf(!hasOpenssl)("what a Webhook hears of an offered Alert", () => {
  it("with the switch on: name, value and period of the tile, and nothing of the source", async () => {
    const s = await setup(true);
    await make(s, [s.hook.id]);
    await s.run();
    expect(rx.seen).toHaveLength(1);
    const text = rx.seen[0].body;
    const body = JSON.parse(text);
    expect(body).toMatchObject({ type: "alert.fired", data: { metric: { name: "Pipeline" }, period: "2026-02-01", condition: { kind: "at_or_above" } } });
    expect(body.data.value).toContain("20");
    expect(Object.keys(body.data.metric).sort()).toEqual(["id", "name"]);
    for (const leak of [SECRET, "Offer source", String(s.src.id), "formula", "owner", "description"]) expect(text.toLowerCase()).not.toContain(leak.toLowerCase());
    expect((await s.sends()).map((r) => r.state)).toEqual(["delivered"]);
  });

  it("a missing value is told with an empty value, and not once the value is in", async () => {
    for (const arrives of [false, true]) {
      if (rx) rx.seen.length = 0;
      const s = await setup(true);
      await createOfferedAlert(s.A, { metricId: s.metric.id, condition: { kind: "missing_after_due" }, webhookIds: [s.hook.id] });
      await checkMissingAlerts(s.src.id, s.metric.id, "2026-03-01", "2026-03-10", "2026-03-11");
      expect(await s.sends()).toHaveLength(1);
      if (arrives) await s.src.value(s.metric.id, "2026-03-01", 30);
      await sendWaitingWebhooks(50, s.target.id);
      expect(rx.seen).toHaveLength(arrives ? 0 : 1);
      if (!arrives) {
        expect(JSON.parse(rx.seen[0].body)).toMatchObject({ type: "alert.fired", data: { period: "2026-03-01", value: "", condition: { kind: "missing_after_due" } } });
        expect(rx.seen[0].body).not.toContain(SECRET);
      }
    }
  });

  it("with the switch off at the send: nothing leaves, the log says why in plain words, the Alert stays and its other channel is unaffected", async () => {
    const s = await setup(true);
    const id = await make(s, [s.hook.id]);
    await s.setSwitch(false);
    await s.run();
    expect(rx.seen).toHaveLength(0);
    expect((await s.sends()).map((r) => [r.state, r.failure])).toEqual([["dropped", "offer_outside"]]);
    const log = await ownPersonalWebhookLog(s.A, s.hook.id);
    expect(log.map((e) => [e.state, e.failure])).toEqual([["dropped", "offer_outside"]]);
    expect(log[0].about).toBeNull();
    const row = await s.alertRow(id);
    expect(row.paused).toBeNull();
    expect(row.webhook_ids).toEqual([s.hook.id]);
    const usual = await db().from("deliveries").select("id").eq("workspace_id", s.target.id).eq("recipient_id", s.member).eq("kind", "alert");
    expect((usual.data ?? []).length).toBeGreaterThan(0);
  });

  it("turned on again, a later crossing is sent; the earlier held one stays held", async () => {
    const s = await setup(true);
    const id = await make(s, [s.hook.id]);
    await s.setSwitch(false);
    await s.run();
    expect(rx.seen).toHaveLength(0);
    await s.setSwitch(true);
    await must(db().from("alerts").update({ state: "armed", fired_period: null }).eq("id", id));
    await s.run();
    expect(rx.seen).toHaveLength(1);
    expect((await s.sends()).map((r) => r.state).sort()).toEqual(["delivered", "dropped"]);
  });

  it("when the Offer is withdrawn: nothing is sent and the Alert is not deleted", async () => {
    const s = await setup(true);
    const id = await make(s, [s.hook.id]);
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", s.offer.id));
    await s.run();
    expect(rx.seen).toHaveLength(0);
    expect((await s.sends()).filter((r) => r.state === "delivered")).toEqual([]);
    expect((await s.alertRow(id)).id).toBe(id);
  });

  it("with the gate off nothing is sent", async () => {
    const s = await setup(true);
    await make(s, [s.hook.id]);
    await gate(false);
    await sendWaitingWebhooks(50, s.target.id);
    await checkAlerts(s.metric.id);
    await sendWaitingWebhooks(50, s.target.id);
    expect(rx.seen).toHaveLength(0);
  });

  it("a queued send is judged again when the person leaves the Workspace or becomes a Guest", async () => {
    const s = await setup(true);
    await make(s, [s.hook.id]);
    await checkAlerts(s.metric.id);
    expect((await s.sends()).map((r) => r.state)).toEqual(["queued"]);
    await must(db().from("memberships").update({ role: "guest" }).eq("workspace_id", s.target.id).eq("user_id", s.member));
    await sendWaitingWebhooks(50, s.target.id);
    expect(rx.seen).toHaveLength(0);
  });

  /** Queues one send (the crossing fired, the Webhook waits), proves it is queued, then lets `change` happen before the sender runs. */
  const queuedThen = async (change: (s: S) => Promise<void>) => {
    const s = await setup(true);
    await make(s, [s.hook.id]);
    await checkAlerts(s.metric.id);
    expect((await s.sends()).map((r) => r.state)).toEqual(["queued"]);
    await change(s);
    await sendWaitingWebhooks(50, s.target.id);
    expect(rx.seen).toHaveLength(0);
    expect((await s.sends()).map((r) => r.state)).not.toContain("delivered");
  };

  it("the gate turned off while a send is queued: nothing leaves", async () => { await queuedThen(async () => { await gate(false); }); });
  it("the target stopped accepting Offers while a send is queued: nothing leaves", async () => {
    await queuedThen(async (s) => { await must(db().from("workspaces").update({ accepts_offers: false }).eq("id", s.target.id)); });
  });
  it("the Metric was archived while a send is queued: nothing leaves", async () => {
    await queuedThen(async (s) => { await must(db().from("metrics").update({ archived_at: new Date().toISOString() }).eq("id", s.metric.id)); });
  });
  it("the maker lost the right while a send is queued: nothing leaves", async () => {
    await queuedThen(async (s) => { const heir = await s.src.person("owner"); await must(db().from("metrics").update({ owner_id: heir }).eq("id", s.metric.id)); await must(db().from("memberships").update({ role: "guest" }).eq("workspace_id", s.src.id).eq("user_id", s.owner)); });
  });
});
