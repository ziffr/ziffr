// What the Teams app says about itself (ticket #2169), against the database and a fake Microsoft on this machine: not
// connected, an unknown account, a known person's greeting; a value stays a value; one chat is told only so often.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { startTeamsConnect } from "./teams-connection";
import {
  isTeamsGreeting, TEAMS_EXPLAIN_UNKNOWN, TEAMS_EXPLAINS_PER_HOUR, teamsGreeting,
} from "./teams-explain";
import { receiveTeamsActivity } from "./teams-inbound";
import { forgetTeamsPeople, startTeamsLink } from "./teams-people";
import { cannotAnswerHere } from "./chat-router";
import { rowsOf, workspace } from "./test/db-fixtures";
import { fakeTeams, TEAMS_SERVICE_URL } from "./test/fake-teams";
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
const send = (c: Chat, text: string, conversationType = "personal") => receiveTeamsActivity({ serviceUrl: TEAMS_SERVICE_URL }, teams.activity({
  conversation: { id: c.conversationId, tenantId: c.tenantId, conversationType }, from: { id: c.userId }, text,
}));
/** The words the bot sent to a chat; empty for a card. */
const said = (c: Chat): string[] => teams.calls.filter((call) => call.path === `/emea/v3/conversations/${encodeURIComponent(c.conversationId)}/activities`)
  .map((call) => JSON.parse(call.body).text as string);

/** A Workspace connected to an organisation, with an Owner who linked their account. */
async function setup() {
  const w = await workspace();
  cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const tenantId = randomUUID();
  organisations.push(tenantId);
  await send(teams.member({ tenantId }), `connect ${(await startTeamsConnect(w.actor(sara))).code}`);
  const chat = teams.member({ tenantId });
  await send(chat, `link ${(await startTeamsLink(w.actor(sara))).code}`);
  const m = await w.metric(sara, { name: "Orders" });
  await w.token(m.id, sara);
  return { w, sara, chat, m, tenantId, before: said(chat).length };
}

describe("the Teams app explains itself", () => {
  it("answers an organisation that is not connected like an unknown account, three times an hour to one chat whoever the body names", async () => {
    const chat = teams.member({ tenantId: randomUUID() });
    for (let i = 0; i < TEAMS_EXPLAINS_PER_HOUR + 2; i++) await send({ ...chat, userId: `29:${randomUUID()}` }, "hello");
    expect(said(chat)).toEqual(Array(TEAMS_EXPLAINS_PER_HOUR).fill(TEAMS_EXPLAIN_UNKNOWN));
  });

  it("says nothing outside a private chat", async () => {
    const chat = teams.member({ tenantId: randomUUID() });
    await send(chat, "hello", "groupChat");
    await send(chat, "hello", "channel");
    expect(said(chat)).toEqual([]);
  });

  it("tells an unknown account of a connected organisation how to link, naming nothing", async () => {
    const { tenantId } = await setup();
    const stranger = teams.member({ tenantId });
    await send(stranger, "good morning");
    await send(stranger, "help");
    expect(said(stranger)).toEqual([TEAMS_EXPLAIN_UNKNOWN, `${teamsGreeting(true)}\n\n${TEAMS_EXPLAIN_UNKNOWN}`]);
  });

  it("tells a known person what it does, and still records a value", async () => {
    const { chat, m, before } = await setup();
    await send(chat, "Hello!");
    expect(said(chat).slice(before)).toEqual([teamsGreeting(true)]);
    await send(chat, "Orders 128");
    expect(await rowsOf("observations", { metric_id: m.id })).toHaveLength(1);
    // What became of the value follows, as it did before.
    expect(said(chat)).toHaveLength(before + 2);
  });

  it("does not offer sending unasked where the Workspace does not take it", async () => {
    const { w, sara, chat, before } = await setup();
    await setQuickAdd(w.actor(sara), false);
    await send(chat, "help");
    expect(said(chat).slice(before)).toEqual([teamsGreeting(false)]);
    expect((await db().from("teams_links").select("person_id").eq("workspace_id", w.id)).data).toHaveLength(1);
  });

  it("greets once when the app is added, not again for the second event or an upgrade", async () => {
    const chat = teams.member({ tenantId: randomUUID() });
    organisations.push(chat.tenantId);
    const added = (change: Record<string, unknown>) => receiveTeamsActivity({ serviceUrl: TEAMS_SERVICE_URL }, teams.activity({
      conversation: { id: chat.conversationId, tenantId: chat.tenantId, conversationType: "personal" }, from: { id: chat.userId }, text: undefined, ...change,
    }));
    await added({ type: "installationUpdate", action: "add" });
    await added({ type: "conversationUpdate", membersAdded: [{ id: `28:${teams.appId}` }] });
    await added({ type: "installationUpdate", action: "add-upgrade" });
    expect(said(chat)).toEqual([teamsGreeting(true)]);
  });

  it("gives the one fixed reply to words without a number or a Metric, and records nothing", async () => {
    const { chat, m, before } = await setup();
    await send(chat, "how are sales going?");
    expect(said(chat).slice(before)).toEqual([cannotAnswerHere("en")]);
    expect(await rowsOf("observations", { metric_id: m.id })).toHaveLength(0);
  });

  it("knows a greeting from a value", () => {
    for (const text of ["hi", "Hello there!", "hey, what can you do?", "help", "/help", "?", "Good morning", "How can you help me"]) expect(isTeamsGreeting(text), text).toBe(true);
    for (const text of ["", "14", "Orders 128", "hello 14", "help desk tickets 4", "Hi-score 12", "thanks"]) expect(isTeamsGreeting(text), text).toBe(false);
  });
});
