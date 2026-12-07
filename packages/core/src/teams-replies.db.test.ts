// What comes back from Microsoft Teams (spec 0076, ticket #1511), against the database and a fake Microsoft on this
// machine: a value, a Thread reply, a Correction, an approval and a stop work from the account the message went to;
// another account, an old Delivery, too many answers and a typed number with none or several Prompts open do not.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { submitValue } from "./submissions";
import { startTeamsConnect } from "./teams-connection";
import { TEAMS_EXPLAIN_UNKNOWN } from "./teams-explain";
import { receiveTeamsActivity } from "./teams-inbound";
import { forgetTeamsPeople, teamsOptBackIn, teamsOptedOut } from "./teams-people";
import { TEAMS_APPROVAL_DONE, TEAMS_REPLIES_PER_DELIVERY, TEAMS_STOPPED, TEAMS_TOO_OLD, TEAMS_TYPED_HINT } from "./teams-replies";
import { rowsOf, workspace } from "./test/db-fixtures";
import { fakeTeams, TEAMS_SERVICE_URL } from "./test/fake-teams";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import { setQuickAdd } from "./workspace-settings";

let teams: Awaited<ReturnType<typeof fakeTeams>>;
beforeAll(async () => { teams = await fakeTeams(); });
afterAll(async () => { await teams.stop(); });
const cleanups: (() => Promise<void>)[] = [];
const organisations: string[] = [];
afterEach(async () => {
  forgetTeamsPeople();
  for (const c of cleanups.splice(0)) await c();
  for (const t of organisations.splice(0)) await db().from("teams_installs").delete().eq("tenant_id", t);
});

type Chat = ReturnType<typeof teams.member>;
const send = (c: Chat, change: Record<string, unknown>) => receiveTeamsActivity({ serviceUrl: TEAMS_SERVICE_URL }, teams.activity({
  conversation: { id: c.conversationId, tenantId: c.tenantId, conversationType: "personal" }, from: { id: c.userId }, ...change,
}));
/** A card's button, pressed in a chat. */
const press = (c: Chat, delivery: number, verb: "send" | "approve" | "stop", fields: Record<string, string> = {}) =>
  send(c, { type: "invoke", name: "adaptiveCard/action", text: undefined, value: { action: { type: "Action.Execute", verb: `ziffr_${verb}`, data: { delivery, ...fields } } } });

/** A Workspace connected to an organisation, with a member who has the app and submits to a Metric. */
async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const tenantId = randomUUID();
  organisations.push(tenantId);
  await send(teams.member({ tenantId }), { text: `connect ${(await startTeamsConnect(w.actor(sara))).code}` });
  /** A member who proved an address and has the app, with their private chat. */
  const colleague = async (name: string) => {
    const id = await w.person("member");
    const email = `${name}-${randomUUID().slice(0, 8)}@example.test`;
    const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
    await db().from("profiles").update({ auth_user_id: data.user.id }).eq("id", id);
    const chat = teams.member({ tenantId, userPrincipalName: email });
    await send(chat, { type: "installationUpdate", action: "add" });
    return { id, chat };
  };
  const ann = await colleague("ann");
  const m = await w.metric(sara, { name: "Field visits" });
  await w.token(m.id, ann.id);
  const prompt = async (metricId = m.id) => {
    await deliverPrompt({ metricId, submitterId: ann.id, senderId: sara, via: "teams" });
    return latest(w.id, ann.id);
  };
  return { w, sara, ann: ann.id, chat: ann.chat, m, prompt, colleague, tenantId };
}

const latest = async (workspaceId: string, recipient: string) =>
  (await db().from("deliveries").select("*").eq("workspace_id", workspaceId).eq("recipient_id", recipient).eq("connector", "teams").order("id", { ascending: false }).limit(1).single()).data!;
const values = async (metricId: number) => (await rowsOf("observations", { metric_id: metricId })) as { source: string }[];
/** The path of a chat's activities at the fake. */
const path = (c: Chat) => `/emea/v3/conversations/${encodeURIComponent(c.conversationId)}/activities`;
/** What the bot sent to a chat, cards and messages alike. */
const posted = (c: Chat) => teams.calls.filter((call) => call.path === path(c)).map((call) => call.body);
/** The cards of a chat that were changed after they were sent. */
const changed = (c: Chat) => teams.calls.filter((call) => call.path.startsWith(`${path(c)}/`)).map((call) => call.body);

describe("card answers from Teams", () => {
  it("records a value, then replaces the card by what was recorded, with no field left", async () => {
    const { chat, m, prompt } = await setup();
    const d = await prompt();
    await press(chat, d.id, "send", { value: "12" });
    expect(await values(m.id)).toMatchObject([{ source: "teams" }]);
    expect(changed(chat)).toHaveLength(1);
    expect(changed(chat)[0]).toContain("12");
    expect(changed(chat)[0]).not.toContain("Input.");
    expect(changed(chat)[0]).not.toContain("Action.Execute");
  });

  it("takes nothing from another account, even a colleague's in the same organisation, and answers nothing", async () => {
    const { chat, m, prompt, colleague } = await setup();
    const d = await prompt();
    const ben = await colleague("ben");
    const before = posted(ben.chat).length;
    await press(ben.chat, d.id, "send", { value: "12" });
    // The recipient's id in a body that names another chat, and the other way round.
    await press({ ...chat, conversationId: ben.chat.conversationId }, d.id, "send", { value: "12" });
    await press({ ...chat, userId: ben.chat.userId }, d.id, "stop");
    await press(chat, d.id + 100000, "send", { value: "12" });
    expect(await values(m.id)).toEqual([]);
    expect(posted(ben.chat)).toHaveLength(before);
    expect(changed(chat)).toEqual([]);
  });

  it("takes nothing for a Delivery older than 30 days", async () => {
    const { chat, m, prompt } = await setup();
    const d = await prompt();
    await db().from("deliveries").update({ created_at: new Date(Date.now() - 31 * 86_400_000).toISOString() }).eq("id", d.id);
    await press(chat, d.id, "send", { value: "12" });
    expect(await values(m.id)).toEqual([]);
    expect(posted(chat).at(-1)).toContain(TEAMS_TOO_OLD);
  });

  it("takes no more answers for one Delivery than its limit", async () => {
    const { chat, m, prompt } = await setup();
    const d = await prompt();
    for (let i = 0; i < TEAMS_REPLIES_PER_DELIVERY; i++) await press(chat, d.id, "send", { value: "" });
    await press(chat, d.id, "send", { value: "12" });
    expect(await values(m.id)).toEqual([]);
  });

  it("acts once on an activity that arrives twice", async () => {
    const { chat, m, prompt } = await setup();
    const d = await prompt();
    const once = teams.activity({
      type: "invoke", name: "adaptiveCard/action", conversation: { id: chat.conversationId, tenantId: chat.tenantId, conversationType: "personal" }, from: { id: chat.userId },
      value: { action: { verb: "ziffr_send", data: { delivery: d.id, value: "12" } } },
    });
    await receiveTeamsActivity({ serviceUrl: TEAMS_SERVICE_URL }, once);
    expect((await receiveTeamsActivity({ serviceUrl: TEAMS_SERVICE_URL }, once)).outcome).toBe("duplicate");
    expect(await values(m.id)).toHaveLength(1);
  });

  it("stops requests in Teams for this person and Workspace, until they turn them on again", async () => {
    const { w, ann, chat, prompt } = await setup();
    const d = await prompt();
    await press(chat, d.id, "stop");
    expect(await teamsOptedOut(w.actor(ann))).toBe(true);
    expect(posted(chat).at(-1)).toContain(TEAMS_STOPPED);
    await teamsOptBackIn(w.actor(ann));
    expect(await teamsOptedOut(w.actor(ann))).toBe(false);
  });

  it("approves only from the approver's own account, once, and takes a reply and a Correction into the Thread", async () => {
    const { w, sara, chat, m, prompt, colleague } = await setup();
    const ben = await colleague("ben");
    await db().from("metrics").update({ target_max: 10 }).eq("id", m.id);
    await db().from("delivery_preferences").insert({ workspace_id: w.id, user_id: ben.id, kind: "task", connector: "teams" });
    const wf = await saveWorkflow(w.actor(sara), null, "Check", { dueWorkingDays: 2, steps: [{ type: "check", changePct: 50, outsideTarget: true }, { type: "approve", approvers: [ben.id] }, { type: "publish", lock: true }] });
    await setMetricWorkflow(w.actor(sara), m.id, wf);
    await prompt();
    const { data: tok } = await db().from("tokens").select("code").eq("metric_id", m.id).single();
    await submitValue({ source: "web_form", sender: tok!.code, text: "500" });
    const task = await latest(w.id, ben.id);
    expect(task.kind).toBe("task");
    const thread = async () => (await db().from("thread_messages").select("author_id, correction_value, correction_value_sealed").eq("action_id", task.action_id!).order("id")).data!;
    const before = (await thread()).length;
    await press(ben.chat, task.id, "send", { text: "Is that right?" });
    await press(ben.chat, task.id, "send", { text: "Correction: 50" });
    const added = (await thread()).slice(before);
    expect(added).toMatchObject([{ author_id: ben.id }, { author_id: ben.id }]);
    expect(added[1].correction_value ?? added[1].correction_value_sealed).not.toBeNull();
    // A comment leaves the Approve button in place.
    expect(changed(ben.chat)).toEqual([]);
    const state = async () => (await db().from("actions").select("status").eq("id", task.action_id).single()).data!.status;
    await press(chat, task.id, "approve");
    expect(await state()).toBe("open");
    await press(ben.chat, task.id, "approve");
    expect(await state()).not.toBe("open");
    expect(changed(ben.chat).at(-1)).toContain("Approved.");
    await press(ben.chat, task.id, "approve");
    expect(posted(ben.chat).at(-1)).toContain(TEAMS_APPROVAL_DONE);
  });
});

describe("a number typed to the Teams bot", () => {
  it("is taken while exactly one request is open, and the answer names the Workspace and Metric", async () => {
    const { w, chat, m, prompt } = await setup();
    await prompt();
    await send(chat, { text: "14" });
    expect(await values(m.id)).toMatchObject([{ source: "teams" }]);
    expect(posted(chat).at(-1)).toContain("Field visits");
    const { data } = await db().from("workspaces").select("name").eq("id", w.id).single();
    expect(posted(chat).at(-1)).toContain(String(data!.name));
  });

  it("is refused while no request is open, where values are not taken unasked", async () => {
    const { w, sara, chat, m } = await setup();
    await setQuickAdd(w.actor(sara), false);
    await send(chat, { text: "14" });
    expect(await values(m.id)).toEqual([]);
    expect(posted(chat).filter((b) => b.includes("Field visits"))).toEqual([]);
  });

  it("is refused while several requests are open, and the account is told at most ten times a minute", async () => {
    const { w, sara, ann, chat, m, prompt } = await setup();
    const other = await w.metric(sara, { name: "Calls" });
    await w.token(other.id, ann);
    await setQuickAdd(w.actor(sara), false);
    await prompt();
    await prompt(other.id);
    for (let i = 0; i < 12; i++) await send(chat, { text: "14" });
    expect(await values(m.id)).toEqual([]);
    expect(await values(other.id)).toEqual([]);
    const hints = posted(chat).filter((b) => b.includes(TEAMS_TYPED_HINT.slice(0, 30)));
    expect(hints.length).toBeGreaterThan(0);
    expect(hints.length).toBeLessThanOrEqual(10);
  });

  it("takes nothing from an account nobody is linked to, and tells it only how to link", async () => {
    const { chat, m, prompt, tenantId } = await setup();
    await prompt();
    const stranger = teams.member({ tenantId });
    await send(stranger, { text: "14" });
    await send({ ...stranger, userId: chat.userId }, { text: "14" });
    expect(await values(m.id)).toEqual([]);
    expect(posted(stranger)).toHaveLength(2);
    for (const said of posted(stranger)) expect(JSON.parse(said).text).toBe(TEAMS_EXPLAIN_UNKNOWN);
  });
});
