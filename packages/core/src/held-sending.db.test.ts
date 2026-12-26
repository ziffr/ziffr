// Held Sending (spec 0136, ticket #3662): one test per way out, the tester exception, turning it off, made-up values
// and the Metric limit.
import { afterAll, describe, expect, it, vi } from "vitest";
import { Forbidden, type Actor } from "./actor";
import { fetchCalendar, makeCalendarLink } from "./calendar-links";
import { createDashboard } from "./dashboards";
import { db } from "./db";
import { closedForOutsiders } from "./derived-offered";
import { HELD_REFUSED, holdsBack } from "./held-sending";
import { acceptInvitation, decideJoinRequest } from "./invitations";
import { hashToken } from "./link-token";
import { holdSettings, removeMadeUpValues, setHoldWhatGoesOut, setTesters, wouldBeSent } from "./held-sending-settings";
import { sendMail } from "./mail";
import { createMetric } from "./metrics";
import { makeOffer, setOfferBeyondMembers } from "./offers";
import { readOfferedMetrics } from "./offered-metrics";
import { offeredSetup } from "./test/offered-fixtures";
import { assertMayLeave, heldBack, mayAnswer, type WayOut } from "./practice";
import { makeSpreadsheetLink, readSpreadsheetLink, setSpreadsheetLinks } from "./spreadsheet-links";
import { sendingHeldBack } from "./user-block";
import { createViewLink, openViewLink } from "./view-links";
import { createWebhook } from "./webhooks";

const cleanups: (() => PromiseLike<unknown>)[] = [];
afterAll(async () => { for (const c of cleanups.reverse()) await c(); });
const quiet = { recordCreated: async () => {}, promptSubmitter: async () => {} };

async function person(workspaceId: string, role: "owner" | "member") {
  const personId = `t-${crypto.randomUUID()}`;
  const email = `${personId}@held.example.test`;
  await db().from("profiles").insert({ id: personId, name: `Held ${role}`, role: "", color: "#000", email, slack_handle: null }).throwOnError();
  await db().from("memberships").insert({ workspace_id: workspaceId, user_id: personId, role }).throwOnError();
  cleanups.push(() => db().from("profiles").delete().eq("id", personId).then());
  return { actor: { workspaceId, personId, role } as Actor, email };
}

async function workspace() {
  const { data } = await db().from("workspaces").insert({ name: `held ${crypto.randomUUID()}` }).select("id").single().throwOnError();
  const id = data!.id as string;
  cleanups.push(() => db().from("workspaces").delete().eq("id", id).then());
  const owner = await person(id, "owner");
  const tester = await person(id, "member");
  const other = await person(id, "member");
  return { id, owner, tester, other };
}

async function held() {
  const w = await workspace();
  await setHoldWhatGoesOut(w.owner.actor, true);
  await setTesters(w.owner.actor, [w.tester.actor.personId]);
  return w;
}

describe("a Workspace that holds what goes out", () => {
  it.each(["email", "slack", "telegram", "teams", "whatsapp"] as const)("keeps %s from everyone but a tester", async (way) => {
    const w = await held();
    expect(await heldBack(w.id, way, { recipientId: w.other.actor.personId })).toBe(true);
    expect(await heldBack(w.id, way, { destination: "unknown" })).toBe(true);
    expect(await heldBack(w.id, way)).toBe(true);
    expect(await heldBack(w.id, way, { recipientId: w.tester.actor.personId })).toBe(false);
    if (way !== "email") expect(await mayAnswer(w.id, way, "unknown")).toBe(false);
  });

  it.each(["webhook", "invitation", "view_link", "marketplace_publish", "release"] satisfies WayOut[])("refuses %s, for testers too", async (way) => {
    const w = await held();
    await expect(assertMayLeave(w.id, way, { recipientId: w.tester.actor.personId })).rejects.toThrow(HELD_REFUSED);
  });

  it("keeps a Delivery in the Outbox for anyone but a tester", async () => {
    const w = await held();
    expect(await sendingHeldBack(w.id, w.other.actor.personId)).toMatch(/Held/);
    expect(await sendingHeldBack(w.id, w.tester.actor.personId)).toBeNull();
    // A tester who is no longer a Member is none.
    await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", w.tester.actor.personId).throwOnError();
    expect(await sendingHeldBack(w.id, w.tester.actor.personId)).toMatch(/Held/);
  });

  it("sends mail to a tester's address only", async () => {
    const w = await held();
    const transport = vi.fn(async () => "id");
    const mail = (to: string) => ({ to, subject: "s", text: "t", html: "<p>t</p>" }) as never;
    await expect(sendMail(mail(w.other.email), w.id, transport as never)).rejects.toThrow(HELD_REFUSED);
    expect(transport).not.toHaveBeenCalled();
    // This database has no mail set up, so the tester's mail gets past the hold and stops there.
    await expect(sendMail(mail(w.tester.email), w.id, transport as never)).rejects.toThrow("Email is not set up.");
  });

  it("makes no Webhook, View Link or Offer, and serves no View Link made before", async () => {
    const w = await workspace();
    const dashboard = await createDashboard(w.owner.actor, "Held");
    const expires = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const link = await createViewLink(w.owner.actor, "dashboard", dashboard, { label: "", expires, frozen: false });
    const token = (link as unknown as { token: string }).token ?? (link as unknown as string);
    expect(await openViewLink(token)).not.toBeNull();
    await setHoldWhatGoesOut(w.owner.actor, true);
    expect(await openViewLink(token)).toBeNull();
    await expect(createViewLink(w.owner.actor, "dashboard", dashboard, { label: "", expires, frozen: false })).rejects.toThrow(HELD_REFUSED);
    await expect(createWebhook(w.owner.actor, { name: "n", url: "https://example.com/hook" })).rejects.toThrow(HELD_REFUSED);
    await expect(makeOffer(w.owner.actor, { metricId: 1, targetWorkspaceId: crypto.randomUUID() })).rejects.toThrow(HELD_REFUSED);
  });

  it("serves a Calendar Link and a Spreadsheet Link only to the tester who made them", async () => {
    const w = await workspace();
    const metric = await createMetric(w.owner.actor, { name: "Sheet" }, quiet);
    await setSpreadsheetLinks(w.owner.actor, true);
    const sheet = await makeSpreadsheetLink(w.owner.actor, "s", [(metric as { id: number }).id]);
    const calendar = await makeCalendarLink(w.owner.actor);
    await setHoldWhatGoesOut(w.owner.actor, true);
    expect((await readSpreadsheetLink(sheet.secret)).status).toBe("not_found");
    expect((await fetchCalendar(calendar.secret, "https://ziffr.example.test")).status).toBe("not_found");
    await setTesters(w.owner.actor, [w.owner.actor.personId]);
    expect((await readSpreadsheetLink(sheet.secret)).status).toBe("ok");
    expect((await fetchCalendar(calendar.secret, "https://ziffr.example.test")).status).toBe("ok");
  });

  it("holds nothing of what is not the Workspace's content", async () => {
    const w = await held();
    for (const way of ["billing", "feedback", "ask_ziffr", "marketplace_report"]) expect(await holdsBack(w.id, way)).toBe(false);
  });

  it("is set by an Owner only, with Members as testers", async () => {
    const w = await workspace();
    await expect(setHoldWhatGoesOut(w.other.actor, true)).rejects.toBeInstanceOf(Forbidden);
    await expect(setTesters(w.other.actor, [])).rejects.toBeInstanceOf(Forbidden);
    await expect(setTesters(w.owner.actor, ["nobody"])).rejects.toThrow(/Member/);
    await expect(setTesters(w.owner.actor, "x")).rejects.toThrow(/testers/);
  });

  it("needs a confirmation to be turned off, names what would be sent, and sends nothing held afterwards", async () => {
    const w = await held();
    await expect(setHoldWhatGoesOut(w.owner.actor, false)).rejects.toThrow(/Confirm/);
    expect((await wouldBeSent(w.owner.actor)).join(" ")).toContain("all 3 Members");
    await db().from("deliveries").insert({ workspace_id: w.id, recipient_id: w.other.actor.personId, channel: "email", subject: "s", body: "b", mail_state: "queued" } as never);
    await setHoldWhatGoesOut(w.owner.actor, false, { confirmed: true });
    const { data } = await db().from("deliveries").select("mail_state").eq("workspace_id", w.id).eq("mail_state", "queued");
    expect(data).toEqual([]);
    expect(await heldBack(w.id, "webhook")).toBe(false);
  });

  it("serves none of its Offers and widens none, until the hold ends", async () => {
    const offers: (() => Promise<void>)[] = [];
    cleanups.push(async () => { for (const c of offers.reverse()) await c(); });
    const s = await offeredSetup(offers);
    const offer = await s.offer();
    const source: Actor = { workspaceId: s.src.id, personId: s.owner, role: "owner" };
    const read = async () => (await readOfferedMetrics(s.mine, [s.metric.id], "member"))[s.metric.id];
    expect(await read()).not.toBeNull();
    await setHoldWhatGoesOut(source, true);
    expect(await read()).toBeNull();
    await expect(setOfferBeyondMembers(source, offer.id, true)).rejects.toThrow(HELD_REFUSED);
    expect((await wouldBeSent(source)).join(" ")).toContain("1 Offer shows");
    await setHoldWhatGoesOut(source, false, { confirmed: true });
    expect(await read()).not.toBeNull();
  });

  it("opens no calculated number of another Workspace to outsiders", async () => {
    const offers: (() => Promise<void>)[] = [];
    cleanups.push(async () => { for (const c of offers.reverse()) await c(); });
    const s = await offeredSetup(offers);
    const offer = await s.offer({ allow_calculations: true, beyond_members: true });
    const { data: made } = await db().from("metrics").insert({ slug: "calc-held", name: "Calc", workspace_id: s.mine.workspaceId, owner_id: s.mine.personId, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["web_form"], formula: `{offered:${s.metric.id}}`, uses_offered_inputs: true, offered_inputs: [{ metric: s.metric.id, offer: offer.id }] }).select("id").single().throwOnError();
    const closed = async () => (await closedForOutsiders(s.mine.workspaceId, [made!.id as number])).has(made!.id as number);
    expect(await closed()).toBe(false);
    await setHoldWhatGoesOut({ workspaceId: s.src.id, personId: s.owner, role: "owner" }, true);
    expect(await closed()).toBe(true);
    const write = await db().rpc("write_calculated_values", { p_metric: made!.id, p_workspace: s.mine.workspaceId, p_rows: [{ id: 9_100_000 + Math.floor(Math.random() * 100_000), period: "2026-04-01", value: 1, value_sealed: null, prev: null }] });
    expect(write.data).toBe(0);
  });

  it("lets nobody new in, and names the invitations that open again", async () => {
    const w = await held();
    const newcomer = (await workspace()).other.actor.personId;
    const token = `held${Math.random().toString(36).slice(2)}0123456789abcdef`;
    await db().from("invitations").insert({ workspace_id: w.id, token_hash: hashToken(token), role: "member", created_by: w.owner.actor.personId, expires_at: new Date(Date.now() + 86_400_000).toISOString() }).throwOnError();
    await expect(acceptInvitation({ personId: newcomer, verifiedEmail: null }, token)).rejects.toThrow("holding what goes out");
    const { data: asked } = await db().from("join_requests").insert({ workspace_id: w.id, person_id: newcomer }).select("id").single().throwOnError();
    await expect(decideJoinRequest(w.owner.actor, asked!.id as number, true)).rejects.toThrow("holding what goes out");
    expect(await wouldBeSent(w.owner.actor)).toContain("1 open invitation can be accepted again.");
  });

  it("drops the Webhook send that cancelling a waiting export run queues", async () => {
    const w = await workspace();
    const [webhook, exportId] = [crypto.randomUUID(), crypto.randomUUID()];
    const ws = w.id;
    await db().from("webhooks").insert({ id: webhook, workspace_id: ws, name: "n", url: "sealed", secret: "sealed", events: ["export.ready"] }).throwOnError();
    await db().from("scheduled_exports").insert({ id: exportId, workspace_id: ws, name: "n", schedule: {}, schedule_time_zone: "UTC", format: "csv", webhook_id: webhook }).throwOnError();
    await db().from("export_runs").insert({ workspace_id: ws, export_id: exportId, export_name: "n", number: 1, format: "csv", status: "ready", push_state: "waiting", expires_at: new Date(Date.now() + 86_400_000).toISOString() }).throwOnError();
    await setHoldWhatGoesOut(w.owner.actor, true);
    const { data } = await db().from("webhook_sends").select("state").eq("workspace_id", ws).eq("type", "export.ready").throwOnError();
    expect(data).toEqual([{ state: "dropped" }]);
  });

  it("names to an Owner only the Metrics they see that hold made-up values, whether or not anything is held", async () => {
    const w = await workspace();
    const mine = (await createMetric(w.owner.actor, { name: "Mine" }, quiet)) as { id: number };
    const theirs = (await createMetric(w.other.actor, { name: "Theirs" }, quiet)) as { id: number };
    for (const m of [mine, theirs]) await db().from("observations").insert({ workspace_id: w.id, metric_id: m.id, period_start: "2025-01-06", value: 5, submitter_id: w.owner.actor.personId, source: "web_form", made_up: true }).throwOnError();
    const s = await holdSettings(w.owner.actor);
    expect(s.on).toBe(false);
    expect(s.madeUp).toEqual([{ metricId: mine.id, name: "Mine", values: 1 }]);
    expect(s.madeUpUnseen).toBe(1);
    expect(await removeMadeUpValues(w.owner.actor)).toBe(2);
  });

  it("marks made-up values and removes them again", async () => {
    const w = await held();
    const metric = (await createMetric(w.owner.actor, { name: "Made up" }, quiet)) as { id: number };
    await db().from("observations").insert({ workspace_id: w.id, metric_id: metric.id, period_start: "2025-01-06", value: 5, submitter_id: w.owner.actor.personId, source: "web_form", made_up: true }).throwOnError();
    await expect(removeMadeUpValues(w.other.actor)).rejects.toBeInstanceOf(Forbidden);
    await expect(removeMadeUpValues(w.owner.actor, ["1"])).rejects.toThrow(/again/);
    expect(await removeMadeUpValues(w.owner.actor, [metric.id])).toBe(1);
  });

  it("never removes a made-up value that was changed, even back to the same number", async () => {
    const w = await held();
    const metric = (await createMetric(w.owner.actor, { name: "Changed" }, quiet)) as { id: number };
    const { data } = await db().from("observations").insert({ workspace_id: w.id, metric_id: metric.id, period_start: "2025-01-06", value: 5, submitter_id: w.owner.actor.personId, source: "web_form", made_up: true }).select("id").single().throwOnError();
    const set = async (value: number) => { await db().from("observations").update({ value }).eq("id", data!.id).throwOnError(); };
    await set(9);
    expect(await removeMadeUpValues(w.owner.actor, [metric.id])).toBe(0);
    await set(5);
    expect(await removeMadeUpValues(w.owner.actor, [metric.id])).toBe(0);
  });

  it("does not count its Metrics toward the Organisation's pool, up to the size of the pool", async () => {
    const w = await workspace();
    await createMetric(w.owner.actor, { name: "Counted" }, quiet);
    const { data: ws } = await db().from("workspaces").select("organisation_id, organisations(implicit)").eq("id", w.id).single().throwOnError();
    const org = ws!.organisation_id as string;
    // The implicit Organisation is shared: left as "own", it blocks every later test that removes ZIFFR_HOSTED.
    const { implicit } = (ws as unknown as { organisations: { implicit: boolean } }).organisations;
    cleanups.push(() => db().from("organisations").update({ implicit }).eq("id", org).throwOnError().then());
    await db().from("organisations").update({ implicit: false }).eq("id", org).throwOnError();
    const pool = await db().from("organisation_pools").upsert({ organisation_id: org, metrics: 7 } as never);
    expect(pool.error).toBeNull();
    cleanups.push(() => db().from("organisation_pools").delete().eq("organisation_id", org).then((r) => r));
    const count = async () => (await db().rpc("organisation_pool_count", { p_org: org }).throwOnError()).data as number;
    expect(await count()).toBeGreaterThanOrEqual(1);
    const before = await count();
    await setHoldWhatGoesOut(w.owner.actor, true);
    expect(await count()).toBe(before - 1);
    const limit = (await db().rpc("workspace_limit_of", { p_workspace: w.id }).throwOnError()).data as { metrics: number }[];
    expect(limit[0].metrics).toBe(7);
  });
});
