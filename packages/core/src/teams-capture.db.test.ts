// Values sent to the Teams bot without being asked (spec 0077, ticket #1553), against the database and a fake Microsoft
// on this machine: who may send one, the answer with Undo and with buttons, that a choice records once, what is never
// taken, the limit, the open request the value answers, and that a typed number still answers a single request.
import { rememberedTurn } from "./test/db-fixtures";
import { blockInOrganisationOf } from "./test/organisation-admin-fixtures";
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CAPTURE_OFF } from "./capture-chat";
import { CAPTURE_TURNS_PER_MINUTE, takeCaptureTurn } from "./capture-limit";
import { db } from "./db";
import { keepChange, pendingChange } from "./chat-act-state";
import { deliverPrompt } from "./deliveries";
import { listKeptMessages } from "./kept-messages";
import { TEAMS_EXPLAIN_UNKNOWN } from "./teams-explain";
import { startTeamsConnect } from "./teams-connection";
import { receiveTeamsActivity } from "./teams-inbound";
import { forgetTeamsPeople } from "./teams-people";
import { TEAMS_TYPED_HINT } from "./teams-replies";
import { valuesOf, workspace } from "./test/db-fixtures";
import { fakeTeams, TEAMS_SERVICE_URL } from "./test/fake-teams";
import { getMetrics } from "./workspace-data";
import { setQuickAdd } from "./workspace-settings";


// Open questions (spec 0119): the plan, the key and the Installation switch are mocked on; the loop is a fake that records its calls.
vi.mock("./feature-access", async (original) => ({ ...(await original<typeof import("./feature-access")>()), featureAccess: async (a: unknown, k: string) => k === "ask_with_own_key" ? { key: k, kind: "flag", value: true } : (await original<typeof import("./feature-access")>()).featureAccess(a as never, k as never) }));
vi.mock("./model-key", async (original) => ({ ...(await original<typeof import("./model-key")>()), modelKeyStatus: async () => ({ canManage: false, active: true }) }));
vi.mock("./ask-ziffr-switch", () => ({ askZiffrInstallationOn: async () => true }));
import { askAcknowledged } from "./ask-chat";
import { registerAskOwnKey, unregisterAskOwnKey } from "./ask-ziffr-hook";
const OPEN_QUESTION = "What should we focus on next quarter given everything that happened lately";

let teams: Awaited<ReturnType<typeof fakeTeams>>;
beforeAll(async () => { teams = await fakeTeams(); });
afterAll(async () => { await teams.stop(); });
const cleanups: (() => Promise<unknown>)[] = [];
const organisations: string[] = [];
afterEach(async () => {
  unregisterAskOwnKey();
  forgetTeamsPeople();
  for (const c of cleanups.splice(0)) await c();
  for (const t of organisations.splice(0)) await db().from("teams_installs").delete().eq("tenant_id", t);
});

type Chat = ReturnType<typeof teams.member>;
const activity = (c: Chat, change: Record<string, unknown>) => teams.activity({
  conversation: { id: c.conversationId, tenantId: c.tenantId, conversationType: "personal" }, from: { id: c.userId }, ...change,
});
const receive = async (a: ReturnType<typeof activity>) => (await receiveTeamsActivity({ serviceUrl: TEAMS_SERVICE_URL }, a)).outcome;
const send = (c: Chat, text: string, change: Record<string, unknown> = {}) => receive(activity(c, { text, ...change }));
/** A press of a button under an answer to a value sent unasked, from a chat. */
const press = (c: Chat, data: string) => receive(activity(c, { type: "invoke", name: "adaptiveCard/action", text: undefined, value: { action: { type: "Action.Execute", verb: "ziffr_capture", data: { capture: data } } } }));

type Node = { type?: string; text?: string; title?: string; data?: { capture?: string }; body?: Node[]; inlines?: Node[]; actions?: Node[] };
/** What the bot sent to a chat, as words and buttons, oldest first. */
const said = (c: Chat) => teams.calls.filter((call) => call.path === `/emea/v3/conversations/${encodeURIComponent(c.conversationId)}/activities`).map((call) => {
  const sent = JSON.parse(call.body) as { text?: string; attachments?: { content: Node }[] };
  const words: string[] = sent.text ? [sent.text] : [];
  const buttons: { label: string; data: string }[] = [];
  const walk = (n: Node) => {
    if (n.type === "TextRun") words.push(n.text!);
    if (n.type === "Action.Execute" && n.data?.capture) buttons.push({ label: n.title!, data: n.data.capture });
    for (const child of [...(n.body ?? []), ...(n.inlines ?? []), ...(n.actions ?? [])]) walk(child);
  };
  for (const a of sent.attachments ?? []) walk(a.content);
  return { text: words.join("\n"), buttons };
});
const last = (c: Chat) => said(c).at(-1)!;
const count = async (metricId: number) => (await valuesOf(metricId)).length;
const named = async (workspaceId: string, name: string) => (await getMetrics(workspaceId)).filter((m) => m.name === name);

/** A Workspace connected to an organisation, with Ann who has the app and submits to a daily "Calories". */
async function setup(tenantId: string = randomUUID()) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  organisations.push(tenantId);
  await send(teams.member({ tenantId }), `connect ${(await startTeamsConnect(w.actor(sara))).code}`);
  /** A member who proved an address and has the app, with their private chat. */
  const colleague = async (name: string) => {
    const person = await w.person("member");
    const email = `${name}-${randomUUID().slice(0, 8)}@example.test`;
    const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
    await db().from("profiles").update({ auth_user_id: data.user.id }).eq("id", person);
    const chat = teams.member({ tenantId, userPrincipalName: email });
    await send(chat, "", { type: "installationUpdate", action: "add" });
    return { person, chat, authId: data.user.id };
  };
  const ann = await colleague("ann");
  const m = await w.metric(sara, { name: "Calories", period: "day", sources: ["web_form", "teams"], submission_rule: "overwrite" });
  await w.token(m.id, ann.person);
  // The first Delivery is what links the account: a person nothing was ever sent to has no link yet.
  const prompt = async (metricId = m.id) => { await deliverPrompt({ metricId, submitterId: ann.person, senderId: sara, via: "teams" }); };
  await prompt();
  const answered = () => db().from("prompts").update({ answered_at: new Date().toISOString() }).eq("workspace_id", w.id);
  await answered();
  return { w, sara, tenantId, ann, chat: ann.chat, colleague, m, prompt, answered, actor: w.actor(ann.person, "member") };
}

describe("a change waiting for a plain yes lapses on every inbound path, not only an unasked message", () => {
  it("lapses with a typed reply that answers no request and with a button press, and survives a plain yes", async () => {
    const s = await setup();
    const keep = () => keepChange(s.actor, "teams", { actionId: 1, verb: "approve", body: "", language: "en" }, "0".repeat(32));
    const lapsed = async () => { expect(await pendingChange(s.actor, "teams")).toBeNull(); await keep(); };
    await keep();
    await send(s.chat, "thanks 3"); await lapsed();
    await press(s.chat, "not-a-press"); await lapsed();
    await send(s.chat, "yes");
    expect(await pendingChange(s.actor, "teams")).not.toBeNull();
  });
});

describe("a value sent to the Teams bot without being asked", () => {
  it("answers thanks with the fixed words (ticket #3259)", async () => {
    const s = await setup();
    await send(s.chat, "thanks");
    expect(last(s.chat).text).toBe("You are welcome.");
    expect(await count(s.m.id)).toBe(0);
  });

  it("is recorded once per activity, answered with the total and Undo, and taken back by its sender once", async () => {
    const s = await setup();
    const once = activity(s.chat, { text: "Calories 900" });
    expect(await receive(once)).toBe("handled");
    expect(await receive(once)).toBe("duplicate");
    expect((await valuesOf(s.m.id)).map((o) => [o.value, o.source, o.submitter_id])).toEqual([[900, "teams", s.ann.person]]);
    const answer = last(s.chat);
    expect(answer.text).toContain("Total now: ");
    expect(answer.buttons.map((b) => b.label)).toEqual(["Undo"]);
    const [undo] = answer.buttons;
    // Another account, the sender's id in another chat and altered data take nothing back.
    const ben = await s.colleague("ben");
    await press(ben.chat, undo.data);
    await press({ ...s.chat, conversationId: ben.chat.conversationId }, undo.data);
    await press({ ...s.chat, userId: ben.chat.userId }, undo.data);
    await press(s.chat, "u:1:nonsense");
    await press(s.chat, `${undo.data}x`);
    expect(await count(s.m.id)).toBe(1);
    await press(s.chat, undo.data);
    expect(await count(s.m.id)).toBe(0);
    expect(last(s.chat).text).toMatch(/^Undone: Calories, .+ has no value again\.$/);
    await press(s.chat, undo.data);
    expect(await count(s.m.id)).toBe(0);
  });

  it("asks with buttons when unsure, and records the choice once, only for its sender", async () => {
    const s = await setup();
    await send(s.chat, "900");
    expect(await count(s.m.id)).toBe(0);
    const asked = last(s.chat);
    expect(asked.text).toContain("Which Metric is");
    expect(asked.buttons.map((b) => b.label)).toEqual(["Calories"]);
    const [choice] = asked.buttons;
    const ben = await s.colleague("ben");
    await press(ben.chat, choice.data);
    await press(s.chat, choice.data.replace(/[0-9a-f]{8}$/, "00000000"));
    expect(await count(s.m.id)).toBe(0);
    await Promise.all([press(s.chat, choice.data), press(s.chat, choice.data)]);
    await press(s.chat, choice.data);
    expect((await valuesOf(s.m.id)).map((o) => [o.value, o.source])).toEqual([[900, "teams"]]);
    expect(await listKeptMessages(s.actor)).toEqual([]);
  });

  it("offers a new Metric, made only by its sender's Yes", async () => {
    const s = await setup();
    await send(s.chat, "Weight 75");
    const offered = last(s.chat);
    expect(offered.text).toContain("Create a new Metric “Weight”?");
    expect(offered.buttons.map((b) => b.label)).toEqual(["Yes, create it"]);
    const ben = await s.colleague("ben");
    await press(ben.chat, offered.buttons[0].data);
    expect(await named(s.w.id, "Weight")).toEqual([]);
    await press(s.chat, offered.buttons[0].data);
    await press(s.chat, offered.buttons[0].data);
    const made = await named(s.w.id, "Weight");
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ owner_id: s.ann.person });
    expect((await valuesOf(made[0].id)).map((o) => [o.value, o.source])).toEqual([[75, "teams"]]);
  });

  it("keeps a typed number for a single open request as before, and takes words as the sender's own value", async () => {
    const s = await setup();
    const other = await s.w.metric(s.sara, { name: "Steps", period: "day", sources: ["web_form", "teams"], submission_rule: "overwrite" });
    await s.w.token(other.id, s.ann.person);
    await s.prompt();
    await send(s.chat, "900");
    // The answer to the request, not a value sent unasked: no Undo button.
    expect(await count(s.m.id)).toBe(1);
    expect(said(s.chat).flatMap((r) => r.buttons)).toEqual([]);
    await s.prompt(other.id);
    await send(s.chat, "Steps 4000");
    expect(await count(other.id)).toBe(1);
    expect(last(s.chat).buttons.map((b) => b.label)).toEqual(["Undo"]);
    const { data } = await db().from("prompts").select("answered_at").eq("metric_id", other.id);
    expect(data!.length).toBeGreaterThan(0);
    expect(data!.every((p) => p.answered_at !== null)).toBe(true);
  });

  it("is never taken from a team or group chat, or from anything quoted, attached or a command", async () => {
    const s = await setup();
    for (const conversationType of ["channel", "groupChat"]) {
      await send(s.chat, "Calories 900", { conversation: { id: s.chat.conversationId, tenantId: s.tenantId, conversationType } });
    }
    await send(s.chat, "Calories 900", { value: { delivery: 1 } });
    const before = said(s.chat).length;
    for (const change of [
      { attachments: [{ contentType: "image/png", contentUrl: "https://example.test/a.png" }] },
      { attachments: [{ contentType: "text/html", content: "<blockquote>Calories 900</blockquote>" }] },
      { attachments: [{ contentType: "messageReference", content: "{}" }] },
      { attachments: "Calories 900" },
    ]) await send(s.chat, "Calories 900", change);
    await send(s.chat, "/calories 900");
    expect(said(s.chat).slice(before).map((r) => r.text)).toEqual(Array(5).fill(TEAMS_TYPED_HINT));
    expect(await count(s.m.id)).toBe(0);
    // Formatted words come a second time as HTML; they are the sender's own.
    await send(s.chat, "Calories 900", { attachments: [{ contentType: "text/html", content: "<p><b>Calories</b> 900</p>" }] });
    expect(await count(s.m.id)).toBe(1);
  });

  it("answers week, month and my week through the router in the personal chat only, never with a Metric not shared", async () => {
    const s = await setup();
    const secret = await s.w.metric(s.sara, { name: "Secret margin" });
    await s.w.value(secret.id, "2020-01-01", 4321, s.sara);
    for (const ask of ["week", "month", "my week", "help"]) {
      const before = said(s.chat).length;
      await send(s.chat, ask);
      const sent = said(s.chat).slice(before);
      expect(sent.length).toBeGreaterThan(0);
      for (const r of sent) expect(r.text).not.toMatch(/Secret margin|4321|find no number/);
    }
    expect(await count(s.m.id)).toBe(0);
    const before = said(s.chat).length;
    for (const conversationType of ["channel", "groupChat"]) await send(s.chat, "week", { conversation: { id: s.chat.conversationId, tenantId: s.tenantId, conversationType } });
    expect(said(s.chat)).toHaveLength(before);
  });

  it("is taken only from the account that is the person's now, and from nobody who is blocked", async () => {
    const s = await setup();
    const stranger = teams.member({ tenantId: s.tenantId });
    await send(stranger, "Calories 900");
    await send({ ...stranger, userId: s.chat.userId }, "Calories 900");
    expect(said(stranger).map((r) => r.text)).toEqual([TEAMS_EXPLAIN_UNKNOWN, TEAMS_EXPLAIN_UNKNOWN]);
    const { error } = await db().auth.admin.updateUserById(s.ann.authId, { ban_duration: "1h" });
    expect(error).toBeNull();
    const before = said(s.chat).length;
    await send(s.chat, "Calories 900");
    expect(said(s.chat)).toHaveLength(before);
    expect(await count(s.m.id)).toBe(0);
    await db().auth.admin.updateUserById(s.ann.authId, { ban_duration: "none" });
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.ann.person);
    forgetTeamsPeople();
    await send(s.chat, "Calories 900");
    expect(await count(s.m.id)).toBe(0);
  });

  it("records nothing where Quick add is off, by a message or a button", async () => {
    const s = await setup();
    await send(s.chat, "900");
    const [choice] = last(s.chat).buttons;
    await setQuickAdd(s.w.actor(s.sara), false);
    await send(s.chat, "Calories 900");
    expect(last(s.chat).text).toBe(TEAMS_TYPED_HINT);
    await press(s.chat, choice.data);
    expect(last(s.chat).text).toBe(CAPTURE_OFF);
    expect(await count(s.m.id)).toBe(0);
  });

  it("stops at the limit for the person and way", async () => {
    const s = await setup();
    await send(s.chat, "900");
    const [choice] = last(s.chat).buttons;
    const rows = Array.from({ length: CAPTURE_TURNS_PER_MINUTE }, () => ({ workspace_id: s.w.id, person_id: s.ann.person, way: "teams" }));
    expect((await db().from("capture_turns").insert(rows)).error).toBeNull();
    await send(s.chat, "Calories 900");
    expect(last(s.chat).text).toContain("a lot at once");
    await press(s.chat, choice.data);
    expect(await count(s.m.id)).toBe(0);
    // Each way is counted by itself.
    expect(await takeCaptureTurn(s.actor, "telegram")).toBe(true);
  });

  it("records nothing for an account that could send in two Workspaces", async () => {
    const s = await setup();
    const t = await setup(s.tenantId);
    // The same account, linked in the second Workspace too.
    const { data: link } = await db().from("teams_links").select("*").eq("workspace_id", s.w.id).eq("person_id", s.ann.person).single();
    await db().from("teams_links").delete().eq("workspace_id", t.w.id).eq("person_id", t.ann.person);
    const { error } = await db().from("teams_links").insert({ ...link, workspace_id: t.w.id, person_id: t.ann.person, matched_by: "code", address_mark: null });
    expect(error).toBeNull();
    await send(s.chat, "Calories 900");
    expect(last(s.chat).text).toContain("more than one Workspace");
    expect(await count(s.m.id) + await count(t.m.id)).toBe(0);
  });

  it("sends a value to the Workspace chosen with /workspace, for one person in two Workspaces", async () => {
    const s = await setup();
    const t = await setup(s.tenantId);
    await db().from("workspaces").update({ name: "Alpha" }).eq("id", s.w.id);
    await db().from("workspaces").update({ name: "Beta" }).eq("id", t.w.id);
    // Ann of the first Workspace is a member of the second too, with the same account and chat linked there.
    const { data: link } = await db().from("teams_links").select("*").eq("workspace_id", s.w.id).eq("person_id", s.ann.person).single();
    await db().from("teams_links").delete().eq("workspace_id", t.w.id).eq("person_id", t.ann.person);
    expect((await db().from("memberships").insert({ workspace_id: t.w.id, user_id: s.ann.person, role: "member", created_at: new Date(Date.now() + 60_000).toISOString() })).error).toBeNull();
    expect((await db().from("teams_links").insert({ ...link, workspace_id: t.w.id, person_id: s.ann.person, matched_by: "code", address_mark: null })).error).toBeNull();
    await t.w.token(t.m.id, s.ann.person);
    await send(s.chat, "/workspace");
    expect(last(s.chat).text).toBe("You are sending to Alpha.\nYour other Workspaces:\n2. Beta\nSend /workspace and a number or a name to switch, for example /workspace 2.");
    // Nothing chosen and two possible: nothing recorded, and the refusal points to /workspace.
    await send(s.chat, "Calories 900");
    expect(last(s.chat).text).toContain("/workspace");
    expect(await count(s.m.id) + await count(t.m.id)).toBe(0);
    await send(s.chat, "workspace 2");
    expect(last(s.chat).text).toBe("Now sending to Beta. Send a number to record it there.");
    await send(s.chat, "Calories 900");
    expect(await count(s.m.id)).toBe(0);
    expect(await count(t.m.id)).toBe(1);
    expect(last(s.chat).text).toMatch(/^Beta: /);
    // One answer for a number or name that fits none of the person's Workspaces.
    await send(s.chat, "/workspace 9");
    const nine = last(s.chat).text;
    await send(s.chat, "/workspace Gamma");
    expect(last(s.chat).text).toBe(nine);
    expect(nine).toBe("That is not one of your Workspaces here. Your Workspaces:\n1. Alpha\n2. Beta\nSend /workspace and a number or a name to switch.");
  });
});

describe("an open question to the Teams bot", () => {
  it("is acknowledged and answered in the personal chat, and never runs the model in a channel or group", async () => {
    const s = await setup();
    const hook = vi.fn(async (input: unknown) => { void input; return { kind: "answered" as const, text: "Because of the seasons." }; });
    registerAskOwnKey(hook);
    expect(await send(s.chat, OPEN_QUESTION)).toBe("handled");
    expect(said(s.chat).slice(-2).map((m) => m.text)).toEqual([askAcknowledged("en"), "Because of the seasons."]);
    expect(hook).toHaveBeenCalledTimes(1);
    await send(s.chat, OPEN_QUESTION, { conversation: { id: s.chat.conversationId, tenantId: s.chat.tenantId, conversationType: "groupChat" } });
    expect(hook).toHaveBeenCalledTimes(1);
  });
});

describe("\"forget this\" from a person held back (spec 0128)", () => {
  it.each([false, true])("erases either way, and says nothing to a held-back person (held: %s)", async (held) => {
    const s = await setup();
    await rememberedTurn(s.actor, "teams");
    if (held) cleanups.push(await blockInOrganisationOf(s.w.id, s.ann.person));
    const before = said(s.chat).length;
    await send(s.chat, "forget this");
    expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", s.w.id)).data).toEqual([]);
    expect(said(s.chat)).toHaveLength(before + (held ? 0 : 1));
  });
});
