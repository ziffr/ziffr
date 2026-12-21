// Teams, WhatsApp and Slack as ways to oneself in a Practice Workspace (spec 0063; GLOSSARY: Practice Workspace, Chat
// Connection, Current Workspace): the person links only their own account, by a code, on the connection of their own
// real Workspace; every send goes only to that one recorded account; nothing reaches anyone else.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Actor } from "./actor";
import { chatWorkspacesOf } from "./chat-current-workspace";
import { db } from "./db";
import { practiceHome, practicesUsing } from "./practice-homes";
import { switchPracticeWay } from "./practice-ways";
import { sealSecret, slackBotContext } from "./secrets";
import { slackBot } from "./slack-connection";
import { startTeamsConnect } from "./teams-connection";
import { receiveTeamsActivity } from "./teams-inbound";
import { forgetTeamsPeople, myTeamsLink, startTeamsLink } from "./teams-people";
import { sendTeamsDelivery } from "./teams-send";
import { connectWhatsApp } from "./whatsapp-connection";
import { receiveWhatsApp } from "./whatsapp-inbound";
import { myWhatsAppLink, startWhatsAppLink } from "./whatsapp-people";
import { sendWhatsAppDelivery } from "./whatsapp-send";
import { workspace } from "./test/db-fixtures";
import { fakeTeams, TEAMS_SERVICE_URL } from "./test/fake-teams";
import { fakeWhatsApp } from "./test/fake-whatsapp";
import { SLACK_SETTINGS } from "./test/fake-slack";
import { createHmac } from "node:crypto";

vi.setConfig({ testTimeout: 120_000 });
const cleanups: (() => Promise<void>)[] = [];
const organisations: string[] = [];
afterEach(async () => {
  forgetTeamsPeople();
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  for (const t of organisations.splice(0)) await db().from("teams_installs").delete().eq("tenant_id", t);
});

/** One person: an Installation Admin, Owner of a real Workspace, and the person of a Practice Workspace. */
async function both(role: "owner" | "admin" = "owner") {
  const practice = await workspace("Practice", { practice: true }); cleanups.push(practice.cleanup);
  const mail = `me-${randomUUID().slice(0, 8)}@example.test`;
  const me = await practice.person("owner", { id: practice.practiceFor!, email: mail });
  const { data } = await db().auth.admin.createUser({ email: mail, email_confirm: true });
  cleanups.push(async () => void (await db().auth.admin.deleteUser(data.user!.id)));
  await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", me).throwOnError();
  await db().from("installation_admins").insert({ person_id: me }).throwOnError();
  cleanups.push(async () => void (await db().from("installation_admins").delete().eq("person_id", me)));
  const real = await workspace("Real"); cleanups.push(real.cleanup);
  await db().from("memberships").insert({ workspace_id: real.id, user_id: me, role }).throwOnError();
  return { practice, real, me, inReal: real.actor(me) as Actor, inPractice: practice.actor(me) as Actor };
}
const queue = async (workspaceId: string, recipient: string, connector: string) => {
  const { data } = await db().from("deliveries").insert({ workspace_id: workspaceId, connector, recipient_id: recipient, kind: "notice", subject: "Hello", body: "Hello", mail_state: "queued" }).select("id, mail_state").single();
  return data as { id: number; mail_state: string };
};
const wayRow = async (ws: string, way: string) => (await db().from("practice_ways").select("*").eq("workspace_id", ws).eq("way", way).maybeSingle()).data;

describe("Teams to oneself in a Practice Workspace", () => {
  let teams: Awaited<ReturnType<typeof fakeTeams>>;
  beforeAll(async () => { teams = await fakeTeams(); });
  afterAll(async () => { await teams.stop(); });
  type Chat = ReturnType<typeof teams.member>;
  const say = (c: Chat, change: Record<string, unknown>) => receiveTeamsActivity({ serviceUrl: TEAMS_SERVICE_URL }, teams.activity({ conversation: { id: c.conversationId, tenantId: c.tenantId, conversationType: "personal" }, from: { id: c.userId }, ...change }));
  const cardsTo = (c: Chat) => teams.calls.filter((call) => call.path === `/emea/v3/conversations/${encodeURIComponent(c.conversationId)}/activities` && call.body.includes("Hello"));

  async function ready() {
    const t = await both();
    const tenantId = randomUUID(); organisations.push(tenantId);
    await say(teams.member({ tenantId }), { text: `connect ${(await startTeamsConnect(t.inReal)).code}` });
    return { ...t, tenantId };
  }

  it("cannot be switched on before Teams is connected in a Workspace of the person's own", async () => {
    const t = await both();
    await expect(switchPracticeWay(t.inPractice, "teams", true)).rejects.toThrow();
    expect(await wayRow(t.practice.id, "teams")).toBeNull();
  });

  it("links the person's own account by a code, records it, and sends only there", async () => {
    const t = await ready();
    await switchPracticeWay(t.inPractice, "teams", true);
    const own = teams.member({ tenantId: t.tenantId });
    await say(own, { type: "installationUpdate", action: "add" });
    await say(own, { text: `link ${(await startTeamsLink(t.inPractice)).code}` });
    expect((await myTeamsLink(t.inPractice))!.linked).not.toBeNull();
    const row = await wayRow(t.practice.id, "teams");
    expect(row?.destination).toBe(`${t.tenantId}:${own.userId}`.toLowerCase());
    expect(row?.home_workspace_id).toBe(t.real.id);
    const d = await queue(t.practice.id, t.me, "teams");
    expect(await sendTeamsDelivery(d.id)).toBe("sent");
    expect(cardsTo(own).length).toBe(1);
  });

  it("sends nothing once the linked account differs from the recorded one", async () => {
    const t = await ready();
    await switchPracticeWay(t.inPractice, "teams", true);
    const own = teams.member({ tenantId: t.tenantId });
    await say(own, { type: "installationUpdate", action: "add" });
    await say(own, { text: `link ${(await startTeamsLink(t.inPractice)).code}` });
    await db().from("practice_ways").update({ destination: `${t.tenantId}:someone-else` }).eq("workspace_id", t.practice.id).eq("way", "teams").throwOnError();
    const d = await queue(t.practice.id, t.me, "teams");
    expect(await sendTeamsDelivery(d.id)).not.toBe("sent");
    expect(cardsTo(own)).toHaveLength(0);
  });

  it("is not linked by an address, and a message to anyone but the person stays in the Outbox", async () => {
    const t = await ready();
    await switchPracticeWay(t.inPractice, "teams", true);
    // A Teams user whose sign-in name is the person's own address is not matched: only the code links.
    const byName = teams.member({ tenantId: t.tenantId, userPrincipalName: (await db().from("profiles").select("email").eq("id", t.me).single()).data!.email as string });
    await say(byName, { type: "installationUpdate", action: "add" });
    expect((await myTeamsLink(t.inPractice))!.linked).toBeNull();
    const other = await t.real.person("member");
    // A message to anyone else is not refused outright but forced into the Outbox, and no send picks it up.
    const stray = await queue(t.practice.id, other, "teams");
    expect(stray.mail_state).toBe("outbox");
    const own = await queue(t.practice.id, t.me, "teams");
    expect(await sendTeamsDelivery(own.id)).not.toBe("sent");
    expect(cardsTo(byName)).toHaveLength(0);
  });

  it("holds the practice way closed for the organisation-wide connect and the form link", async () => {
    const t = await ready();
    await switchPracticeWay(t.inPractice, "teams", true);
    await expect(startTeamsConnect(t.inPractice)).rejects.toThrow();
  });

  it("switching off removes the link, the copy of the organisation and the way, and not the real Workspace's connection", async () => {
    const t = await ready();
    await switchPracticeWay(t.inPractice, "teams", true);
    const own = teams.member({ tenantId: t.tenantId });
    await say(own, { type: "installationUpdate", action: "add" });
    await say(own, { text: `link ${(await startTeamsLink(t.inPractice)).code}` });
    await switchPracticeWay(t.inPractice, "teams", false);
    expect(await wayRow(t.practice.id, "teams")).toBeNull();
    expect((await db().from("teams_links").select("person_id").eq("workspace_id", t.practice.id)).data).toEqual([]);
    expect((await db().from("teams_connections").select("workspace_id").eq("workspace_id", t.practice.id)).data).toEqual([]);
    expect((await db().from("teams_connections").select("workspace_id").eq("workspace_id", t.real.id)).data).toHaveLength(1);
  });
});

describe("WhatsApp to oneself in a Practice Workspace", () => {
  let meta: Awaited<ReturnType<typeof fakeWhatsApp>>;
  beforeAll(async () => { meta = await fakeWhatsApp(); });
  afterAll(async () => { await meta.stop(); });

  async function ready() {
    const t = await both();
    const account = meta.account();
    await connectWhatsApp(t.inReal, { appId: account.appId, appSecret: account.appSecret, token: account.token });
    const { data } = await db().from("whatsapp_connections").select("webhook_key, waba_id, phone_number_id").eq("workspace_id", t.real.id).single();
    const say = (from: string, text: string) => {
      const raw = Buffer.from(JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: data!.waba_id, changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "15550100100", phone_number_id: data!.phone_number_id }, contacts: [{ wa_id: from, profile: { name: "Me" } }], messages: [{ from, id: `wamid.${randomUUID()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: text } }] } }] }] }));
      return receiveWhatsApp(data!.webhook_key, raw, `sha256=${createHmac("sha256", account.appSecret).update(raw).digest("hex")}`);
    };
    return { ...t, say };
  }
  const phone = () => `4915${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
  const codeOf = (url: string) => new URL(url).searchParams.get("text")!;

  it("cannot be switched on before WhatsApp is connected in a Workspace of the person's own", async () => {
    const t = await both();
    await expect(switchPracticeWay(t.inPractice, "whatsapp", true)).rejects.toThrow();
  });

  it("links the person's own number by a code, records it, and sends only there", async () => {
    const t = await ready();
    await switchPracticeWay(t.inPractice, "whatsapp", true);
    const number = phone();
    await t.say(number, codeOf((await startWhatsAppLink(t.inPractice)).url));
    expect(await myWhatsAppLink(t.inPractice)).not.toBeNull();
    const row = await wayRow(t.practice.id, "whatsapp");
    expect(row?.destination).toBeTruthy();
    expect(row?.home_workspace_id).toBe(t.real.id);
    const before = meta.sent.length;
    const d = await queue(t.practice.id, t.me, "whatsapp");
    await sendWhatsAppDelivery(d.id);
    const goneTo = meta.sent.slice(before).map((s) => s.to);
    expect(goneTo.every((to) => to === number)).toBe(true);
  });

  it("sends nothing once the recorded destination is not the linked number", async () => {
    const t = await ready();
    await switchPracticeWay(t.inPractice, "whatsapp", true);
    await t.say(phone(), codeOf((await startWhatsAppLink(t.inPractice)).url));
    await db().from("practice_ways").update({ destination: "491500000000" }).eq("workspace_id", t.practice.id).eq("way", "whatsapp").throwOnError();
    const before = meta.sent.length;
    const d = await queue(t.practice.id, t.me, "whatsapp");
    await sendWhatsAppDelivery(d.id);
    expect(meta.sent.length).toBe(before);
  });

  it("holds anything for anyone but the person, and refuses a link by a typed number", async () => {
    const t = await ready();
    await switchPracticeWay(t.inPractice, "whatsapp", true);
    const other = await t.real.person("member");
    expect((await queue(t.practice.id, other, "whatsapp")).mail_state).toBe("outbox");
    const { error: linkError } = await db().from("whatsapp_links").insert({ workspace_id: t.practice.id, person_id: other, wa_id: "x", wa_index: "x" });
    expect(linkError).not.toBeNull();
  });

  it("switching off removes the practice link and keeps the real Workspace's connection", async () => {
    const t = await ready();
    await switchPracticeWay(t.inPractice, "whatsapp", true);
    await t.say(phone(), codeOf((await startWhatsAppLink(t.inPractice)).url));
    await switchPracticeWay(t.inPractice, "whatsapp", false);
    expect(await wayRow(t.practice.id, "whatsapp")).toBeNull();
    expect((await db().from("whatsapp_links").select("id").eq("workspace_id", t.practice.id)).data).toEqual([]);
    expect((await db().from("whatsapp_connections").select("workspace_id").eq("workspace_id", t.real.id)).data).toHaveLength(1);
  });
});

describe("Slack on the install the person already has", () => {
  const saved: Record<string, string | undefined> = {};
  beforeAll(() => { for (const [k, v] of Object.entries(SLACK_SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
  afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  const team = () => `T${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
  async function installed(t: Awaited<ReturnType<typeof both>>) {
    const teamId = team();
    await db().from("slack_installations").insert({ workspace_id: t.real.id, team_id: teamId, team_name: "Acme", app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: sealSecret("xoxb-test-token-0123456789", slackBotContext(t.real.id)), scopes: "chat:write", installed_by: t.me }).throwOnError();
    return teamId;
  }

  it("borrows the install of a real Workspace of the person, and sends as the Practice Workspace", async () => {
    const t = await both();
    const teamId = await installed(t);
    await switchPracticeWay(t.inPractice, "slack", true);
    expect(await practiceHome(t.practice.id, "slack")).toBe(t.real.id);
    const bot = await slackBot(t.practice.id);
    expect(bot).toMatchObject({ workspaceId: t.practice.id, teamId });
    expect(await practicesUsing("slack", [t.real.id])).toContain(t.practice.id);
  });

  it("lists the real Workspace first for /workspace, so unasked messages stay with it", async () => {
    const t = await both();
    const teamId = await installed(t);
    await switchPracticeWay(t.inPractice, "slack", true);
    const listed = await chatWorkspacesOf(t.inReal, { app: "slack", teamKey: teamId } as never);
    expect(listed.map((w) => w.id)).toEqual([t.real.id, t.practice.id]);
  });

  it("fails closed once the person is no Owner or Admin of the real Workspace any more", async () => {
    const t = await both();
    await installed(t);
    await switchPracticeWay(t.inPractice, "slack", true);
    await t.real.person("owner");
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", t.real.id).eq("user_id", t.me).throwOnError();
    expect(await practiceHome(t.practice.id, "slack")).toBeNull();
    expect(await practicesUsing("slack", [t.real.id])).not.toContain(t.practice.id);
  });

  it("has no home where the person has no install of their own: nothing is borrowed", async () => {
    const t = await both();
    expect(await practiceHome(t.practice.id, "slack")).toBeNull();
    // A Workspace of someone else with an install is no home.
    const stranger = await workspace("Stranger"); cleanups.push(stranger.cleanup);
    await db().from("slack_installations").insert({ workspace_id: stranger.id, team_id: team(), team_name: "X", app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: sealSecret("xoxb-test-token-0123456789", slackBotContext(stranger.id)), scopes: "chat:write" }).throwOnError();
    expect(await practiceHome(t.practice.id, "slack")).toBeNull();
  });

  it("is closed to a person's link of another person, and to an address match", async () => {
    const t = await both();
    await installed(t);
    await switchPracticeWay(t.inPractice, "slack", true);
    const other = await t.real.person("member");
    const { error } = await db().from("slack_links").insert({ workspace_id: t.practice.id, person_id: other, team_id: "T1", slack_user_id: "U1", matched_by: "code" });
    expect(error).not.toBeNull();
    const { error: byAddress } = await db().from("slack_links").insert({ workspace_id: t.practice.id, person_id: t.me, team_id: "T1", slack_user_id: "U1", matched_by: "email" });
    expect(byAddress).not.toBeNull();
  });
});
