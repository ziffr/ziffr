// Alerts on an Offered Metric against the real database (spec 0088 ticket 8, #1997; GLOSSARY: Alert, Offer, Offered Metric):
// who may make one, what the database itself refuses, that it fires once per value through the target's limits and
// preferences, what its message carries, and when it stops. Alerts send messages, so every refusal is proved.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor, KeyActor } from "./actor";
import { creatorOf, Forbidden } from "./actor";
import { ALERT_MESSAGES_PER_PERSON_PER_DAY } from "./alert-limits";
import { checkAlerts, checkMissingAlerts } from "./alert-firing";
import { updateAlertWithKey } from "./api-alerts";
import { AlertRefused, createAlert, createOfferedAlert, listMyAlerts, refreshAlertSight, updateAlert, deleteAlert } from "./alerts";
import { db } from "./db";
import { archivedMetricHolds } from "./internal/delivery-send";
import { OFFER_ENDED_NOTICE } from "./offered-alert-stop";
import { createPersonalWebhook, setPersonalWebhooksAllowed } from "./personal-webhooks";
import * as offeredMetrics from "./offered-metrics";
import { setMyQuietHours } from "./quiet-hours";
import { opened, organisationIdOf, workspace } from "./test/db-fixtures";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
const saved = process.env.ZIFFR_SECRETS_KEY;
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };
const gate = async (on: boolean) => { if (on) await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" })); else await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS"); };
// Email is a Connector only where the Installation can send it (as in quiet-hours.db.test.ts).
const SETTINGS = { ZIFFR_SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const savedSettings: Record<string, string | undefined> = {};
beforeEach(async () => { for (const [k, v] of Object.entries(SETTINGS)) { savedSettings[k] = process.env[k]; process.env[k] = v; } });
afterEach(() => { for (const [k, v] of Object.entries(savedSettings)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const savedHosts = process.env.ZIFFR_WEBHOOK_PRIVATE_HOSTS;
beforeEach(async () => { process.env.ZIFFR_SECRETS_KEY = saved ?? Buffer.alloc(32, 95).toString("base64"); process.env.ZIFFR_WEBHOOK_PRIVATE_HOSTS = "localhost"; await gate(true); });
afterEach(async () => {
  await gate(false);
  for (const c of cleanups.splice(0).reverse()) await c();
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
  if (savedHosts === undefined) delete process.env.ZIFFR_WEBHOOK_PRIVATE_HOSTS; else process.env.ZIFFR_WEBHOOK_PRIVATE_HOSTS = savedHosts;
});

const SECRET_DESCRIPTION = "Inside words about the zebra herd";
/** A source Workspace (Owner = Metric Owner, a Metric with values 10 and 20) and a target of the same Organisation that accepts Offers. */
async function setup() {
  const src = await workspace("Zebra source dept"); cleanups.push(async () => { forgetWorkspaceKey(src.id); await src.cleanup(); });
  const owner = await src.person("owner");
  await src.person("owner");
  const metric = await src.metric(owner, { name: "Pipeline", description: SECRET_DESCRIPTION, unit: "EUR", formula: null });
  await src.value(metric.id, "2026-01-01", 10); await src.value(metric.id, "2026-02-01", 20);
  const target = randomUUID();
  await must(db().from("workspaces").insert({ id: target, name: "Company", organisation_id: await organisationIdOf(src.id), accepts_offers: true }));
  const people: string[] = [];
  cleanups.push(async () => { forgetWorkspaceKey(target); await db().from("workspaces").delete().eq("id", target); if (people.length) await db().from("profiles").delete().in("id", people); });
  const person = async (role: Actor["role"], ws = target) => {
    const id = `t-${randomUUID()}`; people.push(id);
    await must(db().from("profiles").insert({ id, name: `${role} ${id.slice(2, 6)}`, role: "", color: "#000" }));
    await must(db().from("memberships").insert({ workspace_id: ws, user_id: id, role }));
    return id;
  };
  const member = await person("member");
  const actor = (id: string, role: Actor["role"] = "member"): Actor => ({ personId: id, workspaceId: target, role });
  const offer = async (over: Record<string, unknown> = {}) => (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: target, metric_id: metric.id, created_by: owner, ...over }).select("*").single())) as { id: string };
  const patchOffer = async (patch: Record<string, unknown>) => { await must(db().from("offers").update(patch).eq("metric_id", metric.id)); };
  const patchTarget = async (patch: Record<string, unknown>) => { await must(db().from("workspaces").update(patch).eq("id", target)); };
  const above = (value: string) => ({ kind: "at_or_above", value }) as const;
  const make = (a: Actor, value = "15") => createOfferedAlert(a, { metricId: metric.id, condition: above(value) });
  const fire = () => checkAlerts(metric.id);
  const messages = async (who = member) => opened("deliveries", target, (await must(db().from("deliveries").select("id, kind, subject, body, connector, recipient_id, mail_state, not_before, alert_id, alert_metric_id").eq("workspace_id", target).eq("recipient_id", who).eq("kind", "alert").order("id"))));
  const address = async () => { await must(db().from("profiles").update({ email: `m-${randomUUID().slice(0, 8)}@example.test` }).eq("id", member)); };
  const alertRow = async (id: number) => (await must(db().from("alerts").select("*").eq("id", id).single())) as Record<string, unknown>;
  return { address, src, owner, metric, target, member, person, actor, offer, patchOffer, patchTarget, above, make, fire, messages, alertRow, mine: actor(member) };
}
type S = Awaited<ReturnType<typeof setup>>;
const refused = async (p: Promise<unknown>) => { let e: unknown = null; try { await p; } catch (x) { e = x; } expect(e).toBeInstanceOf(Forbidden); };

describe("an Access Key", () => {
  it("cannot change an offered Alert in any way: nothing is written", async () => {
    const s = await setup(); await s.offer();
    const id = await s.make(s.mine);
    const before = await s.alertRow(id);
    const key: KeyActor = { ...s.mine, key: { id: randomUUID(), scopes: ["alerts:write", "metrics:read"] } };
    await refused(updateAlertWithKey(key, id, { condition: s.above("1") }));
    await refused(updateAlertWithKey(key, id, { paused: true }));
    await refused(updateAlert(creatorOf(key), id, { condition: s.above("1") }));
    expect(await s.alertRow(id)).toEqual(before);
  });
});

describe("who may make one", () => {
  it("a non-Guest member of the target, with a live Offer served to them, can; the row is in the target and names the source", async () => {
    const s = await setup(); await s.offer();
    const id = await s.make(s.mine);
    expect(await s.alertRow(id)).toMatchObject({ workspace_id: s.target, source_workspace_id: s.src.id, metric_id: s.metric.id, person_id: s.member, paused: null, webhook_ids: [] });
  });

  it("refuses a Guest, a person who is no member, a person only in the source, and a key", async () => {
    const s = await setup(); await s.offer();
    await refused(s.make(s.actor(await s.person("guest"), "guest")));
    await refused(s.make(s.actor(`t-${randomUUID()}`)));
    const sourceOnly = await s.person("member", s.src.id);
    await refused(s.make(s.actor(sourceOnly)));
    const key: KeyActor = { personId: s.member, workspaceId: s.target, role: "member", key: { id: "k", scopes: ["write"] } };
    await refused(s.make(key as unknown as Actor));
    expect(await must(db().from("alerts").select("id").eq("workspace_id", s.target))).toEqual([]);
  });

  it("refuses without a live Offer, with an Offer to another target, a withdrawn Offer, a target that stopped accepting, and an archived Metric", async () => {
    const s = await setup();
    await refused(s.make(s.mine)); // no Offer at all
    const other = randomUUID();
    await must(db().from("workspaces").insert({ id: other, name: "Other", organisation_id: await organisationIdOf(s.src.id), accepts_offers: true }));
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", other); });
    await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: other, metric_id: s.metric.id, created_by: s.owner }));
    await refused(s.make(s.mine)); // an Offer, but to someone else
    await db().from("offers").delete().eq("target_workspace_id", other);
    await s.offer({ withdrawn_at: new Date().toISOString() });
    await refused(s.make(s.mine));
    await s.offer(); // a new live Offer
    await s.patchTarget({ accepts_offers: false });
    await refused(s.make(s.mine));
    await s.patchTarget({ accepts_offers: true });
    await s.src.patchMetric(s.metric.id, { archived_at: new Date().toISOString() });
    await refused(s.make(s.mine));
    await s.src.patchMetric(s.metric.id, { archived_at: null });
    expect(await s.make(s.mine)).toBeGreaterThan(0); // and it works again with everything in place
  });

  it("refuses a Webhook-like or share-of-target condition and an unknown one, with words", async () => {
    const s = await setup(); await s.offer();
    await expect(createOfferedAlert(s.mine, { metricId: s.metric.id, condition: { kind: "share_of_target", value: "50" } as never })).rejects.toBeInstanceOf(AlertRefused);
    await expect(createOfferedAlert(s.mine, { metricId: s.metric.id, condition: { kind: "nonsense", value: "1" } as never })).rejects.toBeInstanceOf(AlertRefused);
  });

  it("with the gate off nothing is creatable, and an own Alert is made as before", async () => {
    const s = await setup(); await s.offer();
    await gate(false);
    await refused(s.make(s.mine));
    const own = await s.src.metric(s.owner, { name: "Own" });
    const sara = s.owner;
    expect(await createAlert(s.src.actor(sara, "owner"), { metricId: own.id, condition: s.above("5") })).toBeGreaterThan(0);
  });
});

describe("the database guard", () => {
  const raw = (s: S, over: Record<string, unknown> = {}) => db().from("alerts").insert({ workspace_id: s.target, person_id: s.member, metric_id: s.metric.id, kind: "at_or_above", level: "15", delivery: "usual", ...over }).select("id");

  it("refuses a row naming a source Workspace with no live Offer, and one with another source", async () => {
    const s = await setup();
    expect((await raw(s, { source_workspace_id: s.src.id })).error).not.toBeNull();
    await s.offer({ withdrawn_at: new Date().toISOString() });
    expect((await raw(s, { source_workspace_id: s.src.id })).error).not.toBeNull();
    await s.offer();
    expect((await raw(s, { source_workspace_id: randomUUID() })).error).not.toBeNull();
    expect(await must(db().from("alerts").select("id").eq("workspace_id", s.target))).toEqual([]);
    expect((await raw(s, { source_workspace_id: s.src.id })).error).toBeNull(); // with the live Offer it is allowed
  });

  it("keeps own Alerts as they were", async () => {
    const s = await setup(); await s.offer();
    const own = await s.src.metric(s.owner, { name: "Own" });
    const ownRow = await db().from("alerts").insert({ workspace_id: s.src.id, person_id: s.owner, metric_id: own.id, kind: "at_or_above", level: "1", delivery: "usual" }).select("id");
    expect(ownRow.error).toBeNull();
  });

  it("refuses a Webhook on an offered row, moving an offered row, and bringing a stopped one back", async () => {
    const s = await setup(); await s.offer();
    const id = await s.make(s.mine);
    // A real Personal Webhook of the person (never an invalid id, which would fail for any reason).
    const owner = await s.person("owner");
    await setPersonalWebhooksAllowed(s.actor(owner, "owner"), true);
    const hook = await createPersonalWebhook(s.actor(s.member), { name: "Mine", url: "https://localhost:1/mine", events: ["alert.fired"] });
    expect((await db().from("alerts").update({ webhook_ids: [hook.id] }).eq("id", id)).error?.message).toContain("outside the Workspace members");
    expect((await db().from("alerts").update({ webhook_ids: [hook.id], source_workspace_id: s.src.id }).eq("id", id)).error?.message).toContain("outside the Workspace members");
    // Inserting an offered row with a Webhook is refused too, and the same row without one goes in.
    const row = { workspace_id: s.target, person_id: s.member, metric_id: s.metric.id, kind: "at_or_above", level: "99", delivery: "usual", source_workspace_id: s.src.id };
    expect((await db().from("alerts").insert({ ...row, webhook_ids: [hook.id] })).error?.message).toContain("outside the Workspace members");
    expect((await db().from("alerts").insert(row)).error).toBeNull();
    // An own Alert with a Webhook still works (in the source Workspace, whose owner has one).
    await setPersonalWebhooksAllowed(s.src.actor(s.owner, "owner"), true);
    const ownHook = await createPersonalWebhook(s.src.actor(s.owner, "owner"), { name: "Own", url: "https://localhost:1/own", events: ["alert.fired"] });
    const ownMetric = await s.src.metric(s.owner, { name: "Own two" });
    const ownId = await createAlert(s.src.actor(s.owner, "owner"), { metricId: ownMetric.id, condition: s.above("1"), webhookIds: [ownHook.id] });
    expect((await db().from("alerts").select("webhook_ids").eq("id", ownId).single()).data?.webhook_ids).toEqual([ownHook.id]);
    expect((await db().from("alerts").update({ source_workspace_id: null }).eq("id", id)).error).not.toBeNull();
    expect((await db().from("alerts").update({ metric_id: (await s.src.metric(s.owner, { name: "Else" })).id }).eq("id", id)).error).not.toBeNull();
    await s.patchOffer({ withdrawn_at: new Date().toISOString() });
    await s.fire(); // the fire-time check stops it
    expect(await s.alertRow(id)).toMatchObject({ paused: "offer_ended" });
    expect((await db().from("alerts").update({ paused: null }).eq("id", id)).error).not.toBeNull();
  });

  it("is untouched for existing Alerts: the column is null on all of them", async () => {
    const s = await setup();
    const own = await s.src.metric(s.owner, { name: "Own" });
    const id = await createAlert(s.src.actor(s.owner, "owner"), { metricId: own.id, condition: s.above("1") });
    expect((await s.alertRow(id)).source_workspace_id).toBeNull();
  });
});

describe("firing", () => {
  it("fires once for the value, however often it is checked, and not again for the same crossing", async () => {
    const s = await setup(); await s.offer();
    const id = await s.make(s.mine, "15");
    await s.fire(); await s.fire(); await Promise.all([s.fire(), s.fire()]);
    const got = await s.messages();
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ alert_id: id, alert_metric_id: s.metric.id });
    expect(await s.alertRow(id)).toMatchObject({ state: "fired" });
  });

  it("does not fire below the level", async () => {
    const s = await setup(); await s.offer();
    await s.make(s.mine, "50");
    await s.fire();
    expect(await s.messages()).toHaveLength(0);
  });

  it("carries the offered Metric's name and value and nothing of the source", async () => {
    const s = await setup(); await s.offer();
    await s.make(s.mine, "15");
    await s.fire();
    const [m] = await s.messages();
    const text = `${m.subject}\n${m.body}`;
    expect(text).toContain("Pipeline");
    expect(text).toContain("20");
    for (const leak of [SECRET_DESCRIPTION, "Zebra", "source dept", s.metric.slug, s.owner, s.src.id]) expect(text).not.toContain(leak);
    expect(text).not.toMatch(/\/metrics\/m-/);
    expect(text).toContain("/settings/alerts");
  });

  it("hears a missing value once a period, without the source's Due Date, and not for a period that has a value or a held target", async () => {
    const s = await setup(); await s.offer();
    await createOfferedAlert(s.mine, { metricId: s.metric.id, condition: { kind: "missing_after_due" } });
    const missing = (period: string) => checkMissingAlerts(s.src.id, s.metric.id, period, "2026-03-10", "2026-03-11");
    await missing("2026-02-01"); // has a value
    await s.patchTarget({ closed_by_admin_at: new Date().toISOString() });
    await missing("2026-03-01");
    expect(await s.messages()).toEqual([]);
    await s.patchTarget({ closed_by_admin_at: null });
    await missing("2026-03-01");
    await missing("2026-03-01");
    const sent = await s.messages();
    expect(sent).toHaveLength(1);
    expect(`${sent[0].body}`).toContain("Its Due Date has passed.");
    expect(`${sent[0].body}`).not.toContain("10 March");
    await s.patchOffer({ withdrawn_at: new Date().toISOString() });
    await missing("2026-04-01"); // only the notice that the Offer ended
    expect((await s.messages()).filter((m) => `${m.body}`.includes("No value yet"))).toHaveLength(1);
  });

  it("waits out the person's Quiet Hours, as an own Alert does", async () => {
    const s = await setup(); await s.offer();
    const h = new Date().getUTCHours();
    await s.address();
    await setMyQuietHours(s.mine, { fromHour: (h + 23) % 24, toHour: (h + 2) % 24, days: [], timeZone: null });
    await s.make(s.mine, "15");
    await s.fire();
    const [m] = await s.messages();
    expect(m.not_before).not.toBeNull();
    expect(new Date(String(m.not_before)).getTime()).toBeGreaterThan(Date.now());
  });

  it("is held to the target's daily limit: the rest turn into one note and then nothing", async () => {
    const s = await setup(); await s.offer();
    const day = new Date().toISOString().slice(0, 10);
    for (let i = 0; i < ALERT_MESSAGES_PER_PERSON_PER_DAY; i++) await must(db().rpc("claim_alert_message", { p_ws: s.target, p_person: s.member, p_day: day, p_per_person: ALERT_MESSAGES_PER_PERSON_PER_DAY, p_per_workspace: 2000 }));
    await s.make(s.mine, "15");
    await s.fire();
    const got = await s.messages();
    expect(got).toHaveLength(1);
    expect(got[0].body).not.toContain("Pipeline"); // the one last note, not the Alert itself
  });

  it("never fires for a Guest or a person who left, and does not stop it either", async () => {
    const s = await setup(); await s.offer();
    const id = await s.make(s.mine, "15");
    await must(db().from("memberships").update({ role: "guest" }).eq("workspace_id", s.target).eq("user_id", s.member));
    await s.fire();
    expect(await s.messages()).toHaveLength(0);
    expect((await s.alertRow(id)).paused).toBeNull();
    // Someone who left has no Alert left (it ends with the membership), so nothing can fire for them.
    await must(db().from("memberships").delete().eq("workspace_id", s.target).eq("user_id", s.member));
    await s.fire();
    expect(await s.messages()).toHaveLength(0);
  });

  it("does nothing with the gate off", async () => {
    const s = await setup(); await s.offer();
    await s.make(s.mine, "15");
    await gate(false);
    await s.fire();
    expect(await s.messages()).toHaveLength(0);
  });

  it("with the gate off the list shows the neutral name, with it on the offered name", async () => {
    const s = await setup(); await s.offer();
    await s.make(s.mine, "15");
    expect((await listMyAlerts(s.mine, undefined, { offered: true }))[0].metric.name).toBe("Pipeline");
    await gate(false);
    const off = await listMyAlerts(s.mine, undefined, { offered: true });
    expect(off).toHaveLength(1);
    expect(off[0].metric.name).toBe("An offered Metric");
  });

  it("leaves own Alerts as they were: the own list never shows an offered one", async () => {
    const s = await setup(); await s.offer();
    await s.make(s.mine, "15");
    expect(await listMyAlerts(s.mine)).toEqual([]);
    const shown = await listMyAlerts(s.mine, undefined, { offered: true });
    expect(shown).toEqual([expect.objectContaining({ offered: true })]);
    expect(JSON.stringify(shown)).not.toContain(s.metric.slug);
    expect(JSON.stringify(shown)).not.toContain(SECRET_DESCRIPTION);
  });
});

describe("when it stops", () => {
  const ENDINGS: [string, (s: S & { maker?: string }) => Promise<void>][] = [
    ["the Offer is withdrawn", (s) => s.patchOffer({ withdrawn_at: new Date().toISOString() })],
    ["the target stopped accepting", (s) => s.patchTarget({ accepts_offers: false })],
  ];
  for (const [name, end] of ENDINGS) {
    it(`when ${name}: nothing fires, it is paused with a notice, and a new Offer does not revive it`, async () => {
      const s: S & { maker?: string } = await setup(); const maker = await s.person("owner", s.src.id);
      await s.src.share(s.metric.id, maker);
      await s.offer({ created_by: maker }); s.maker = maker;
      const id = await s.make(s.mine, "15");
      await end(s);
      await s.fire(); await refreshAlertSight(s.target);
      expect(await s.messages()).toEqual([expect.objectContaining({ body: expect.stringContaining(OFFER_ENDED_NOTICE), alert_id: null })]);
      expect(await s.alertRow(id)).toMatchObject({ paused: "offer_ended" });
      // Everything in place again, with a new Offer: still stopped, still quiet, and no second notice.
      await must(db().from("memberships").update({ role: "owner" }).eq("workspace_id", s.src.id).eq("user_id", maker));
      await s.patchTarget({ accepts_offers: true });
      await db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("metric_id", s.metric.id).is("withdrawn_at", null);
      await s.offer({ created_by: s.owner });
      await s.fire(); await refreshAlertSight(s.target);
      expect(await s.messages()).toHaveLength(1);
      expect((await s.alertRow(id)).paused).toBe("offer_ended");
      expect(await listMyAlerts(s.mine, undefined, { offered: true })).toEqual([expect.objectContaining({ paused: "offer_ended" })]);
    });
  }

  // Refusals that may pass only skip the fire: nothing is sent, nothing is marked ended, and it fires again when the cause passes.
  const PASSING: [string, (s: S & { maker?: string }) => Promise<void>, (s: S & { maker?: string }) => Promise<void>][] = [
    ["the Metric is archived in the source", (s) => s.src.patchMetric(s.metric.id, { archived_at: new Date().toISOString() }), (s) => s.src.patchMetric(s.metric.id, { archived_at: null })],
    ["the maker lost the right to offer", async (s) => { await must(db().from("memberships").update({ role: "member" }).eq("workspace_id", s.src.id).eq("user_id", s.maker)); }, async (s) => { await must(db().from("memberships").update({ role: "owner" }).eq("workspace_id", s.src.id).eq("user_id", s.maker)); }],
    ["the maker briefly loses sight of the Metric", (s) => s.src.unshare(s.metric.id, s.maker!), (s) => s.src.share(s.metric.id, s.maker!)],
  ];
  for (const [name, start, pass] of PASSING) {
    it(`when ${name}: that fire is skipped without a message or a stop, and it fires once the cause passes`, async () => {
      const s: S & { maker?: string } = await setup(); const maker = await s.person("owner", s.src.id);
      await s.src.share(s.metric.id, maker);
      await s.offer({ created_by: maker }); s.maker = maker;
      const id = await s.make(s.mine, "15");
      await start(s);
      await s.fire(); await refreshAlertSight(s.target);
      expect(await s.messages()).toEqual([]);
      expect(await s.alertRow(id)).toMatchObject({ paused: null, state: "armed" });
      await pass(s);
      await s.fire();
      expect(await s.messages()).toHaveLength(1);
      expect(await s.alertRow(id)).toMatchObject({ paused: null, state: "fired" });
    });
  }

  it("the daily sweep stops it too, without a new value", async () => {
    const s = await setup(); await s.offer();
    const id = await s.make(s.mine, "15");
    await s.patchOffer({ withdrawn_at: new Date().toISOString() });
    await refreshAlertSight(s.target);
    expect((await s.alertRow(id)).paused).toBe("offer_ended");
    expect(await s.messages()).toHaveLength(1);
  });

  it("a message queued before the Offer ended is not sent when it leaves", async () => {
    const s = await setup(); await s.offer();
    const h = new Date().getUTCHours();
    await s.address();
    await setMyQuietHours(s.mine, { fromHour: (h + 23) % 24, toHour: (h + 2) % 24, days: [], timeZone: null });
    const id = await s.make(s.mine, "15");
    await s.fire();
    const [queued] = await s.messages();
    expect(queued.mail_state).toBe("queued");
    const row = async () => (await must(db().from("deliveries").select("*").eq("workspace_id", s.target).eq("alert_id", id).single())) as never;
    expect(await archivedMetricHolds(await row())).toBeNull(); // while the Offer stands it may leave
    await s.patchOffer({ withdrawn_at: new Date().toISOString() });
    expect(await archivedMetricHolds(await row())).toBe("Not sent.");
    await must(db().from("deliveries").update({ not_before: new Date(Date.now() - 1000).toISOString() }).eq("workspace_id", s.target).eq("alert_id", id));
    const { sendWaiting } = await import("./mail");
    await sendWaiting();
    expect(await must(db().from("deliveries").select("mail_state, last_error").eq("workspace_id", s.target).eq("alert_id", id).single())).toMatchObject({ mail_state: "failed", last_error: "Not sent." });
  });

  it("a queued message is not sent while the source or the target is closed or importing, nor a 'not in' one once the value is in", async () => {
    const s = await setup(); await s.offer();
    const id = await s.make(s.mine, "15");
    await s.fire();
    const missing = await createOfferedAlert(s.mine, { metricId: s.metric.id, condition: { kind: "missing_after_due" } });
    await checkMissingAlerts(s.src.id, s.metric.id, "2026-03-01", "2026-03-10", "2026-03-11");
    const row = async (alert: number) => (await must(db().from("deliveries").select("*").eq("workspace_id", s.target).eq("alert_id", alert).single())) as never;
    for (const ws of [s.src.id, s.target]) {
      for (const column of ["closed_by_admin_at", "importing_at"]) {
        await must(db().from("workspaces").update({ [column]: new Date().toISOString() }).eq("id", ws));
        expect(await archivedMetricHolds(await row(id))).toBe("Not sent.");
        expect(await archivedMetricHolds(await row(missing))).toBe("Not sent.");
        await must(db().from("workspaces").update({ [column]: null }).eq("id", ws));
      }
    }
    expect(await archivedMetricHolds(await row(id))).toBeNull();
    expect(await archivedMetricHolds(await row(missing))).toBeNull();
    await s.src.value(s.metric.id, "2026-03-01", 30);
    expect(await archivedMetricHolds(await row(missing))).toBe("Not sent.");
  });

  it("an offered Alert changes what it waits for like any other, never to values not approved, and can be deleted", async () => {
    const s = await setup(); await s.offer();
    const id = await s.make(s.mine, "15");
    await updateAlert(s.mine, id, { condition: s.above("99") });
    expect((await listMyAlerts(s.mine, undefined, { offered: true })).find((a) => a.id === id)?.condition).toEqual(s.above("99"));
    await expect(updateAlert(s.mine, id, { includeUnapproved: true })).rejects.toBeInstanceOf(AlertRefused);
    await updateAlert(s.mine, id, { paused: true } as never);
    expect((await s.alertRow(id)).paused_by_person).toBe(true);
    // Once the Offer is withdrawn the condition cannot be changed: the Metric is not there to be seen.
    await s.patchOffer({ withdrawn_at: new Date().toISOString() });
    await refused(updateAlert(s.mine, id, { condition: s.above("1") }));
    await deleteAlert(s.mine, id);
    expect(await must(db().from("alerts").select("id").eq("id", id))).toEqual([]);
  });

  it("waits for a share of the carried target: the Target Series of final periods only, never a plan ahead", async () => {
    const s = await setup(); await s.offer();
    const share = { kind: "share_of_target", share: "100" } as const;
    await expect(createOfferedAlert(s.mine, { metricId: s.metric.id, condition: share })).rejects.toBeInstanceOf(AlertRefused);
    const put = (period_start: string, value: number) => must(db().from("series_values").insert({ workspace_id: s.src.id, metric_id: s.metric.id, kind: "target", period_start, value }));
    await put("2026-02-01", 20); await put("2027-01-01", 500);
    const carried = (await offeredMetrics.readOfferedMetrics(s.mine, [s.metric.id], "member"))[s.metric.id]!;
    expect(carried.target_series).toEqual([{ period: "2026-02-01", value: 20 }]);
    const id = await createOfferedAlert(s.mine, { metricId: s.metric.id, condition: share });
    await s.fire();
    expect((await s.alertRow(id)).fired_period).toBe("2026-02-01");
    expect(await s.messages()).toHaveLength(1);
  });
});

describe("the fan-out from a value", () => {
  it("fires only the Alerts on the Metric the value reaches, once each, and reads each offered Metric once per target Workspace", async () => {
    const s = await setup(); await s.offer();
    const other = await s.src.metric(s.owner, { name: "Churn", formula: null });
    await s.src.value(other.id, "2026-01-01", 10); await s.src.value(other.id, "2026-02-01", 20);
    await must(db().from("offers").insert({ source_workspace_id: s.src.id, target_workspace_id: s.target, metric_id: other.id, created_by: s.owner }));
    // A second target Workspace of the same Organisation, with its own Alerts on both Metrics.
    const target2 = randomUUID();
    await must(db().from("workspaces").insert({ id: target2, name: "Company two", organisation_id: await organisationIdOf(s.src.id), accepts_offers: true }));
    cleanups.push(async () => { forgetWorkspaceKey(target2); await db().from("workspaces").delete().eq("id", target2); });
    const people = [s.member, await s.person("member"), await s.person("member")];
    const people2: string[] = [];
    for (let i = 0; i < 2; i++) {
      const id = `t-${randomUUID()}`; people2.push(id);
      await must(db().from("profiles").insert({ id, name: `p2 ${i}`, role: "", color: "#000" }));
      await must(db().from("memberships").insert({ workspace_id: target2, user_id: id, role: "member" }));
      cleanups.push(async () => { await db().from("profiles").delete().eq("id", id); });
    }
    await must(db().from("offers").insert([{ source_workspace_id: s.src.id, target_workspace_id: target2, metric_id: s.metric.id, created_by: s.owner }, { source_workspace_id: s.src.id, target_workspace_id: target2, metric_id: other.id, created_by: s.owner }]));
    const ids: Record<string, number[]> = { pipeline: [], churn: [] };
    for (const p of people) { ids.pipeline.push(await createOfferedAlert(s.actor(p), { metricId: s.metric.id, condition: s.above("15") })); ids.churn.push(await createOfferedAlert(s.actor(p), { metricId: other.id, condition: s.above("15") })); }
    for (const p of people2) { ids.pipeline.push(await createOfferedAlert({ personId: p, workspaceId: target2, role: "member" }, { metricId: s.metric.id, condition: s.above("15") })); ids.churn.push(await createOfferedAlert({ personId: p, workspaceId: target2, role: "member" }, { metricId: other.id, condition: s.above("15") })); }
    // Count the reads of the offered Metric from here on: the fan-out must read once per (target, Metric), not once per Alert.
    const spy = vi.spyOn(offeredMetrics, "readOfferedMetrics");
    await s.fire();
    const reads = spy.mock.calls.length;
    spy.mockRestore();
    expect(reads).toBeLessThanOrEqual(2); // two targets, one reached Metric
    const state = async (list: number[]) => (await must(db().from("alerts").select("id, state").in("id", list))) as { id: number; state: string }[];
    expect((await state(ids.pipeline)).every((a) => a.state === "fired")).toBe(true);
    expect((await state(ids.churn)).every((a) => a.state === "armed")).toBe(true);
    const sent = async (ws: string) => (await must(db().from("deliveries").select("alert_id").eq("workspace_id", ws).eq("kind", "alert"))) as { alert_id: number }[];
    const got = [...(await sent(s.target)), ...(await sent(target2))].map((d) => d.alert_id);
    expect(got.filter((a) => ids.pipeline.includes(a)).sort()).toEqual([...ids.pipeline].sort());
    expect(got.filter((a) => ids.churn.includes(a))).toEqual([]);
  });
});
