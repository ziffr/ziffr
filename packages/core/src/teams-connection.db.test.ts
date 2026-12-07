// Connecting Microsoft Teams (spec 0076, ticket #1508), against the database and a fake Microsoft on this machine: a
// fresh code connects once; an expired or used code, or one whose person may no longer manage that Workspace, connects
// nothing; a Member cannot connect; and removing the app deletes what installing it told Ziffr.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { DemoReadOnly } from "./demo";
import { DEMO_WORKSPACE_ID } from "./team";
import { disconnectTeams, startTeamsConnect, teamsAppFile, teamsConnection, TEAMS_CODE_MINUTES } from "./teams-connection";
import { receiveTeamsActivity, TEAMS_CODE_REFUSED, teamsConnectedWords } from "./teams-inbound";
import { teamsGreeting } from "./teams-explain";
import { pruneTeamsInstalls } from "./teams-installs";
import { startTeamsLink, teamsAccountFor } from "./teams-people";
import { workspace } from "./test/db-fixtures";
import { fakeTeams, TEAMS_SERVICE_URL } from "./test/fake-teams";

let teams: Awaited<ReturnType<typeof fakeTeams>>;
beforeAll(async () => { teams = await fakeTeams(); });
afterAll(async () => { await teams.stop(); });
const cleanups: (() => Promise<void>)[] = [];
const organisations: string[] = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
  for (const t of organisations.splice(0)) await db().from("teams_installs").delete().eq("tenant_id", t);
});

const REQUEST = { serviceUrl: TEAMS_SERVICE_URL };

/** A Workspace with an Owner, removed after the test. */
async function owned(name = "Acme") {
  const w = await workspace(name);
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  return { w, owner, actor: w.actor(owner) };
}

/** A private chat of a person of a new organisation with the bot. */
function chat(tenantId: string = randomUUID()) {
  organisations.push(tenantId);
  const conversation = { id: `a:${randomUUID()}`, tenantId, conversationType: "personal" };
  const send = (change: Record<string, unknown>) => receiveTeamsActivity(REQUEST, teams.activity({ conversation, ...change }));
  return { tenantId, conversation, send, connect: (code: string) => send({ text: `connect ${code}` }) };
}

/** What the bot answered in a chat, oldest first. */
const answers = (c: ReturnType<typeof chat>) => teams.calls
  .filter((call) => call.path === `/emea/v3/conversations/${encodeURIComponent(c.conversation.id)}/activities`)
  .map((call) => (JSON.parse(call.body) as { text: string }).text);

const connectionsOf = async (...ids: string[]) => (await db().from("teams_connections").select("workspace_id, tenant_id, connected_by").in("workspace_id", ids)).data!;
const installsOf = async (tenantId: string) => (await db().from("teams_installs").select("*").eq("tenant_id", tenantId)).data!;
const kinds = async (id: string) => (await db().from("audit_events").select("kind").eq("workspace_id", id).order("id")).data!.map((e) => e.kind);
const ageInstalls = async (tenantId: string, days: number) => {
  const { error } = await db().from("teams_installs").update({ kept_from: new Date(Date.now() - days * 86_400_000).toISOString() }).eq("tenant_id", tenantId);
  if (error) throw error;
};

const linksOf = async (workspaceId: string) => (await db().from("teams_links").select("person_id, teams_user_id, matched_by").eq("workspace_id", workspaceId)).data!;

describe("connecting a Teams organisation", () => {
  /** An Owner who proved an address by signing in. */
  async function signedInOwner() {
    const made = await owned();
    const email = `owner-${randomUUID().slice(0, 8)}@example.test`;
    const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
    await db().from("profiles").update({ auth_user_id: data.user.id }).eq("id", made.owner);
    return { ...made, email };
  }
  /** Sends the bot a message from an account Microsoft knows. */
  const sendFrom = (who: ReturnType<typeof teams.member>, text: string) =>
    chat(who.tenantId).send({ conversation: { id: who.conversationId, tenantId: who.tenantId, conversationType: "personal" }, from: { id: who.userId }, text });

  it("links whoever made the code when the sending account carries their sign-in address", async () => {
    const { w, owner, actor, email } = await signedInOwner();
    const member = teams.member({ tenantId: randomUUID(), userPrincipalName: email.toUpperCase() });
    await sendFrom(member, `connect ${(await startTeamsConnect(actor)).code}`);
    expect(await linksOf(w.id)).toEqual([{ person_id: owner, teams_user_id: member.userId, matched_by: "email" }]);
    expect(await teamsAccountFor(w.id, owner)).toMatchObject({ userId: member.userId, by: "email" });

    // A later connect from another account of the organisation does not move the link.
    const other = teams.member({ tenantId: member.tenantId });
    await sendFrom(other, `connect ${(await startTeamsConnect(actor)).code}`);
    expect(await linksOf(w.id)).toEqual([{ person_id: owner, teams_user_id: member.userId, matched_by: "email" }]);
  });

  it("does not link a colleague who sends the maker's code, only connects the organisation", async () => {
    const { w, actor } = await signedInOwner();
    const colleague = teams.member({ tenantId: randomUUID(), userPrincipalName: `colleague-${randomUUID().slice(0, 8)}@example.test` });
    await sendFrom(colleague, `connect ${(await startTeamsConnect(actor)).code}`);
    expect(await connectionsOf(w.id)).toHaveLength(1);
    expect(await linksOf(w.id)).toEqual([]);
    const said = teams.calls.filter((call) => call.path.includes(encodeURIComponent(colleague.conversationId))).map((call) => (JSON.parse(call.body) as { text: string }).text);
    expect(said).toEqual([teamsConnectedWords("Acme")]);
  });

  it("never takes an account someone else linked with their code", async () => {
    const { w, actor, email } = await signedInOwner();
    const holder = await w.person("member");
    const member = teams.member({ tenantId: randomUUID(), userPrincipalName: email });
    await chat(member.tenantId).connect((await startTeamsConnect(actor)).code);
    await sendFrom(member, `link ${(await startTeamsLink(w.actor(holder))).code}`);
    await sendFrom(member, `connect ${(await startTeamsConnect(actor)).code}`);
    expect(await linksOf(w.id)).toEqual([{ person_id: holder, teams_user_id: member.userId, matched_by: "code" }]);
  });

  it("links nobody when Microsoft does not know the account the body names", async () => {
    const { w, actor } = await owned();
    const c = chat();
    await c.send({ from: { id: `29:${randomUUID()}` }, text: `connect ${(await startTeamsConnect(actor)).code}` });
    expect(await connectionsOf(w.id)).toHaveLength(1);
    expect(await linksOf(w.id)).toEqual([]);
    expect(answers(c)).toEqual([expect.stringContaining("Connected.")]);
  });

  it("connects with a fresh code, once, and says who connected and when", async () => {
    const { w, owner, actor } = await owned();
    const { code, minutes } = await startTeamsConnect(actor);
    expect(code).toMatch(/^[A-Z2-7]{16}$/);
    expect(minutes).toBe(TEAMS_CODE_MINUTES);
    // Only a hash is kept.
    const kept = (await db().from("teams_connect_codes").select("code_hash").eq("workspace_id", w.id)).data!;
    expect(kept).toHaveLength(1);
    expect(kept[0].code_hash).not.toContain(code);

    const c = chat();
    expect(await c.connect(code.toLowerCase())).toEqual({ outcome: "handled" });
    expect(await connectionsOf(w.id)).toEqual([{ workspace_id: w.id, tenant_id: c.tenantId, connected_by: owner }]);
    expect(answers(c)).toEqual([expect.stringContaining("“Acme”")]);
    const view = await teamsConnection(actor);
    expect(view.connection).toMatchObject({ connectedBy: expect.stringContaining("owner"), connectedAt: expect.any(String) });
    expect(JSON.stringify(view)).not.toContain(c.tenantId);
    expect(await kinds(w.id)).toEqual(["teams.connected"]);
    // A Guest is told nothing of the connection: not who connected it, not when.
    const gus = await w.person("guest");
    const seen = await teamsConnection(w.actor(gus, "guest"));
    expect(seen.connection).toBeNull();
    expect(JSON.stringify(seen)).not.toContain("owner");

    // The same code from another organisation changes nothing.
    const other = chat();
    await other.connect(code);
    expect(answers(other)).toEqual([TEAMS_CODE_REFUSED]);
    expect((await connectionsOf(w.id))[0].tenant_id).toBe(c.tenantId);
  });

  it("acts on a repeated activity only once", async () => {
    const { actor } = await owned();
    const { code } = await startTeamsConnect(actor);
    const c = chat();
    const activity = teams.activity({ conversation: c.conversation, text: `connect ${code}` });
    expect(await receiveTeamsActivity(REQUEST, activity)).toEqual({ outcome: "handled" });
    expect(await receiveTeamsActivity(REQUEST, activity)).toEqual({ outcome: "duplicate" });
    expect(answers(c)).toHaveLength(1);
  });

  it("refuses a code older than ten minutes, and an earlier code once a new one is made", async () => {
    const { w, actor } = await owned();
    const first = (await startTeamsConnect(actor)).code;
    const second = (await startTeamsConnect(actor)).code;
    const c = chat();
    await c.connect(first);
    await db().from("teams_connect_codes").update({ created_at: new Date(Date.now() - (TEAMS_CODE_MINUTES + 1) * 60_000).toISOString() }).eq("workspace_id", w.id);
    await c.connect(second);
    expect(answers(c)).toEqual([TEAMS_CODE_REFUSED, TEAMS_CODE_REFUSED]);
    expect(await connectionsOf(w.id)).toEqual([]);
  });

  it("connects only the Workspace the code was made in, and only while its maker may manage that one", async () => {
    // B first, so it is removed first, with the membership that names A's Owner.
    const b = await owned("B");
    const a = await owned("A");
    // The same person is also a Member of B: their code of A says nothing about B.
    const joined = await db().from("memberships").insert({ workspace_id: b.w.id, user_id: a.owner, role: "member" });
    expect(joined.error).toBeNull();
    const code = (await startTeamsConnect(a.actor)).code;
    // The code is moved to B, where its maker is only a Member: refused there.
    await db().from("teams_connect_codes").update({ workspace_id: b.w.id }).eq("person_id", a.owner);
    const c = chat();
    await c.connect(code);
    expect(answers(c)).toEqual([TEAMS_CODE_REFUSED]);
    expect(await connectionsOf(a.w.id, b.w.id)).toEqual([]);
  });

  it("refuses the code of someone who is no longer an Owner or Admin, or gone", async () => {
    const { w, actor } = await owned();
    const admin = await w.person("admin");
    const demoted = (await startTeamsConnect(w.actor(admin, "admin"))).code;
    await w.setRole(admin, "member");
    const c = chat();
    await c.connect(demoted);
    await w.setRole(admin, "admin");
    const gone = (await startTeamsConnect(w.actor(admin, "admin"))).code;
    await w.dropMember(admin);
    await c.connect(gone);
    expect(answers(c)).toEqual([TEAMS_CODE_REFUSED, TEAMS_CODE_REFUSED]);
    expect(await connectionsOf(w.id)).toEqual([]);
    expect(await teamsConnection(actor)).toMatchObject({ enabled: true, connection: null });
  });

  it("lets neither a Member nor a Guest connect, disconnect, see it or take the app file, and never the demo", async () => {
    const { w, actor } = await owned();
    await chat().connect((await startTeamsConnect(actor)).code);
    for (const role of ["member", "guest"] as const) {
      const who = w.actor(await w.person(role), role);
      await expect(startTeamsConnect(who)).rejects.toThrow();
      await expect(disconnectTeams(who)).rejects.toThrow();
      await expect(teamsAppFile(who, { color: Buffer.from("c"), outline: Buffer.from("o") })).rejects.toThrow();
      expect(await teamsConnection(who)).toMatchObject({ enabled: false, connection: null });
    }
    expect(await connectionsOf(w.id)).toHaveLength(1);

    const demoOwner = { personId: "demo-owner", workspaceId: DEMO_WORKSPACE_ID, role: "owner" as const };
    await expect(startTeamsConnect(demoOwner)).rejects.toBeInstanceOf(DemoReadOnly);
    expect(await teamsConnection(demoOwner)).toMatchObject({ enabled: false, connection: null });
  });

  it("connects one organisation to several Workspaces, and disconnects each on its own", async () => {
    const a = await owned("A");
    const b = await owned("B");
    const c = chat();
    await c.connect((await startTeamsConnect(a.actor)).code);
    await c.connect((await startTeamsConnect(b.actor)).code);
    expect((await connectionsOf(a.w.id, b.w.id)).map((r) => r.tenant_id)).toEqual([c.tenantId, c.tenantId]);

    const waiting = (await startTeamsConnect(a.actor)).code;
    await disconnectTeams(a.actor);
    await c.connect(waiting);
    expect((await connectionsOf(a.w.id, b.w.id)).map((r) => r.workspace_id)).toEqual([b.w.id]);
    expect(await kinds(a.w.id)).toEqual(["teams.connected", "teams.disconnected"]);
  });

  it("does nothing in a Practice Workspace, which also answers nothing", async () => {
    const w = await workspace("Practice", { practice: true });
    cleanups.push(w.cleanup);
    const owner = await w.person("owner", { id: w.practiceFor! });
    await expect(startTeamsConnect(w.actor(owner))).rejects.toThrow();
    expect(await teamsConnection(w.actor(owner))).toMatchObject({ enabled: false });
    expect(await teamsAppFile(w.actor(owner), { color: Buffer.from("c"), outline: Buffer.from("o") })).toBeNull();
  });

  it("gives an Owner the app file, and nobody anything while Teams is off", async () => {
    const { actor } = await owned();
    const icons = { color: Buffer.from("color-picture"), outline: Buffer.from("outline-picture") };
    const file = (await teamsAppFile(actor, icons))!;
    expect(file.subarray(0, 2).toString()).toBe("PK");
    for (const name of ["manifest.json", "color.png", "outline.png"]) expect(file.includes(name)).toBe(true);
    expect(file.includes(teams.secret)).toBe(false);

    const preview = process.env.ZIFFR_TEAMS_PREVIEW;
    delete process.env.ZIFFR_TEAMS_PREVIEW;
    try {
      expect(await teamsAppFile(actor, icons)).toBeNull();
      expect(await teamsConnection(actor)).toMatchObject({ enabled: false });
      await expect(startTeamsConnect(actor)).rejects.toThrow(/not set up/);
    } finally {
      process.env.ZIFFR_TEAMS_PREVIEW = preview;
    }
  });
});

describe("installing and removing the app", () => {
  it("keeps only the ids, with the token's service address, and removing deletes them", async () => {
    const c = chat();
    expect(await c.send({ type: "installationUpdate", action: "add", text: undefined, from: { id: "29:installer", name: "Somebody" } })).toEqual({ outcome: "handled" });
    expect(await installsOf(c.tenantId)).toEqual([{ tenant_id: c.tenantId, conversation_id: c.conversation.id, teams_user_id: "29:installer", service_url: TEAMS_SERVICE_URL, kept_from: expect.any(String) }]);
    // A body naming another service address is not for this token.
    expect(await c.send({ type: "installationUpdate", action: "remove", serviceUrl: "https://smba.trafficmanager.net/amer/" })).toEqual({ outcome: "refused" });
    expect(await installsOf(c.tenantId)).toHaveLength(1);

    expect(await c.send({ type: "installationUpdate", action: "remove", text: undefined })).toEqual({ outcome: "handled" });
    expect(await installsOf(c.tenantId)).toEqual([]);
    // Added, it was greeted once; nothing is said when it is removed.
    expect(answers(c)).toEqual([teamsGreeting(true)]);
  });

  it("deletes what was kept after 90 days, unless the organisation is connected, and counts again once it no longer is", async () => {
    const { actor } = await owned();
    const connected = chat();
    const unconnected = chat();
    for (const c of [connected, unconnected]) await c.send({ type: "conversationUpdate", membersAdded: [{ id: `28:${teams.appId}` }], text: undefined });
    await connected.connect((await startTeamsConnect(actor)).code);
    for (const c of [connected, unconnected]) await ageInstalls(c.tenantId, 91);
    await pruneTeamsInstalls();
    expect(await installsOf(connected.tenantId)).toHaveLength(1);
    expect(await installsOf(unconnected.tenantId)).toEqual([]);

    await disconnectTeams(actor);
    await pruneTeamsInstalls();
    expect(await installsOf(connected.tenantId)).toHaveLength(1);
    await ageInstalls(connected.tenantId, 91);
    await pruneTeamsInstalls();
    expect(await installsOf(connected.tenantId)).toEqual([]);
  });

  it("keeps an install younger than 90 days", async () => {
    const c = chat();
    await c.send({ type: "installationUpdate", action: "add", text: undefined });
    await ageInstalls(c.tenantId, 89);
    await pruneTeamsInstalls();
    expect(await installsOf(c.tenantId)).toHaveLength(1);
  });
});
