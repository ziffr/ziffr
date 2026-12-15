// Sending by Microsoft Teams (spec 0076, ticket #1510), against the database and a fake Microsoft on this machine:
// a card goes to the matched person; nothing goes to someone not matched, after disconnecting, to someone who stopped
// or in the demo; a 429 waits without using an attempt, and another refusal uses one.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { STOPPED_REASON } from "./prompt-route";
import { ask } from "./questions";
import { DEMO_WORKSPACE_ID } from "./team";
import { disconnectTeams, startTeamsConnect } from "./teams-connection";
import { receiveTeamsActivity } from "./teams-inbound";
import { forgetTeamsPeople, TEAMS_NOT_FOUND } from "./teams-people";
import { sendTeamsDelivery, sendWaitingTeams, teamsSends } from "./teams-send";
import { TEAMS_NOT_CONNECTED } from "./teams-words";
import { rowsOf, workspace } from "./test/db-fixtures";
import { offeredAlertIn } from "./test/offered-alert-fixture";
import { deliverAlert } from "./deliveries";
import { fakeTeams, TEAMS_SERVICE_URL } from "./test/fake-teams";

let teams: Awaited<ReturnType<typeof fakeTeams>>;
beforeAll(async () => { teams = await fakeTeams(); });
afterAll(async () => { await teams.stop(); });
const cleanups: (() => Promise<void>)[] = [];
const organisations: string[] = [];
afterEach(async () => {
  forgetTeamsPeople();
  teams.state.activityStatus = null;
  for (const c of cleanups.splice(0)) await c();
  for (const t of organisations.splice(0)) await db().from("teams_installs").delete().eq("tenant_id", t);
});

type Chat = ReturnType<typeof teams.member>;
const send = (c: Chat, change: Record<string, unknown>) => receiveTeamsActivity({ serviceUrl: TEAMS_SERVICE_URL }, teams.activity({
  conversation: { id: c.conversationId, tenantId: c.tenantId, conversationType: "personal" }, from: { id: c.userId }, ...change,
}));

/** A Workspace connected to an organisation, with a member who proved an address, a Metric they submit to and, unless
 * `installed` is false, the app. */
async function setup(over: { installed?: boolean } = {}) {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const tenantId = randomUUID();
  organisations.push(tenantId);
  await send(teams.member({ tenantId }), { text: `connect ${(await startTeamsConnect(w.actor(sara))).code}` });
  const ann = await w.person("member");
  const email = `ann-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
  await db().from("profiles").update({ auth_user_id: data.user.id }).eq("id", ann);
  const chat = teams.member({ tenantId, userPrincipalName: email });
  if (over.installed !== false) await send(chat, { type: "installationUpdate", action: "add" });
  const m = await w.metric(sara, { name: "Field visits" });
  await w.share(m.id, ann);
  await w.token(m.id, ann);
  const prompt = (queue = false) => deliverPrompt({ metricId: m.id, submitterId: ann, senderId: sara, via: "teams", queue });
  return { w, sara, ann, chat, m, prompt };
}

const latest = async (workspaceId: string, recipient: string) =>
  (await db().from("deliveries").select("*").eq("workspace_id", workspaceId).eq("recipient_id", recipient).eq("connector", "teams").order("id", { ascending: false }).limit(1).single()).data!;
/** The cards the fake received for one chat. */
const cards = (c: Chat) => teams.calls.filter((call) => call.path === `/emea/v3/conversations/${encodeURIComponent(c.conversationId)}/activities` && call.body.includes("AdaptiveCard"));

describe("sending by Teams", () => {
  it("sends a Prompt as a card with a number field to the matched person", async () => {
    const { w, ann, chat, prompt } = await setup();
    expect(await prompt()).toBeTruthy();
    const d = await latest(w.id, ann);
    expect(d).toMatchObject({ mail_state: "sent", attempts: 1, last_error: null });
    expect(d.provider_id).toBeTruthy();
    expect(cards(chat)).toHaveLength(1);
    expect(cards(chat)[0].body).toContain("Input.Number");
    expect(cards(chat)[0].body).toContain("Field visits");
  });

  it("sends nothing to someone not matched, and says why", async () => {
    const { w, sara, ann, chat, m } = await setup({ installed: false });
    await ask(w.actor(sara), { metricId: m.id, period: "2026-10-01", assigneeId: ann, text: "Why?", via: "teams" });
    expect(await latest(w.id, ann)).toMatchObject({ mail_state: "failed", last_error: TEAMS_NOT_FOUND });
    expect(cards(chat)).toEqual([]);
  });

  it("fails what waits when Teams is disconnected, and sends nothing after", async () => {
    const { w, sara, ann, chat, prompt } = await setup();
    await prompt(true);
    await disconnectTeams(w.actor(sara));
    expect(await latest(w.id, ann)).toMatchObject({ mail_state: "failed", last_error: TEAMS_NOT_CONNECTED });
    await sendWaitingTeams();
    expect(cards(chat)).toEqual([]);
    expect(await teamsSends(w.id)).toBe(false);
    expect(await teamsSends(DEMO_WORKSPACE_ID)).toBe(false);
  });

  it("sends no Prompt that was queued before the person stopped them", async () => {
    const { w, ann, chat, prompt } = await setup();
    await prompt(true);
    await db().from("teams_opt_outs").insert({ workspace_id: w.id, person_id: ann });
    await sendTeamsDelivery((await latest(w.id, ann)).id);
    expect(await latest(w.id, ann)).toMatchObject({ mail_state: "failed", last_error: STOPPED_REASON.teams });
    expect(cards(chat)).toEqual([]);
  });

  it("waits as long as a 429 asks, using no attempt and counting no send", async () => {
    const { w, ann, prompt } = await setup();
    await prompt(true);
    const { id } = await latest(w.id, ann);
    teams.state.activityStatus = 429;
    expect(await sendTeamsDelivery(id)).toBe("waiting");
    const d = await latest(w.id, ann);
    expect(d).toMatchObject({ mail_state: "queued", attempts: 0, last_error: "Teams asked to wait." });
    expect(new Date(d.not_before as string).getTime()).toBeGreaterThan(Date.now());
    expect(await rowsOf("teams_sends", { delivery_id: id })).toEqual([]);
  });

  it("counts another refusal as an attempt and keeps the Delivery for a retry", async () => {
    const { w, ann, prompt } = await setup();
    await prompt(true);
    const { id } = await latest(w.id, ann);
    teams.state.activityStatus = 500;
    expect(await sendTeamsDelivery(id)).toBe("failed");
    const d = await latest(w.id, ann);
    expect(d).toMatchObject({ mail_state: "queued", attempts: 1 });
    expect(d.last_error).toMatch(/^Teams refused it \(/);
  });

  it("sends an Alert on an Offered Metric while its Offer stands and refuses a message when it does not (spec 0088 ticket 8)", async () => {
    const { w, ann } = await setup();
    const o = await offeredAlertIn(w, ann, "teams"); cleanups.push(o.done);
    await o.fire();
    const fired = await latest(w.id, ann);
    expect(fired).toMatchObject({ kind: "alert", alert_id: o.alertId, alert_metric_id: o.metricId });
    await sendTeamsDelivery(fired.id);
    expect((await db().from("deliveries").select("connector, mail_state, last_error").eq("id", fired.id).single()).data).toMatchObject({ mail_state: "sent", last_error: null });
    // The Offer ends before the next message of the same Alert leaves: refused at the send, whatever was queued.
    await o.withdraw();
    const id = (await deliverAlert(w.id, { recipientId: ann, subject: "Alert: Pipeline", text: "Pipeline is at 20", link: "/settings/alerts", via: "teams", metricId: o.metricId, alertId: o.alertId }))!;
    await sendTeamsDelivery(id);
    expect((await db().from("deliveries").select("mail_state, last_error").eq("id", id).single()).data).toEqual({ mail_state: "failed", last_error: "Not sent." });
  });
});
