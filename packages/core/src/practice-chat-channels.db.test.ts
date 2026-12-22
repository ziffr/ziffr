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
import { fakeSlack, SLACK_SETTINGS } from "./test/fake-slack";
import { finishSlackInstall, startSlackInstall } from "./slack-connection";
import { linkSlackByCode, startSlackLink } from "./slack-people";
import { PRACTICE_NOT_YOURS } from "./practice";
import { teamsTenantOf } from "./teams-confirm";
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
const mailOf = async (id: string) => (await db().from("profiles").select("email").eq("id", id).single()).data!.email as string;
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
    const own = teams.member({ tenantId: t.tenantId, userPrincipalName: await mailOf(t.me) });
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
    const own = teams.member({ tenantId: t.tenantId, userPrincipalName: await mailOf(t.me) });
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
    const own = teams.member({ tenantId: t.tenantId, userPrincipalName: await mailOf(t.me) });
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

  it("shares the home's monthly cap: counts a send under the home's id, so the cap is the home's", async () => {
    const t = await ready();
    await switchPracticeWay(t.inPractice, "whatsapp", true);
    await t.say(phone(), codeOf((await startWhatsAppLink(t.inPractice)).url));
    expect((await wayRow(t.practice.id, "whatsapp"))?.home_workspace_id).toBe(t.real.id);
    const mark = (await wayRow(t.practice.id, "whatsapp"))!.destination as string;
    const d = await queue(t.practice.id, t.me, "whatsapp");
    const claim = (ws: string, cap: number, delivery: number | null = d.id) => db().rpc("claim_whatsapp_send", { p_workspace: ws, p_delivery: delivery, p_recipient: mark, p_per_recipient: 100, p_per_sender: 100, p_cap: cap, p_max_attempts: 5 });
    const month = new Date().toISOString().slice(0, 7) + "-01";
    const first = await claim(t.practice.id, 1);
    expect(first.error).toBeNull();
    expect(first.data).toMatchObject({ r: "ok" });
    const homeRow = (await db().from("whatsapp_month_counts").select("sent").eq("workspace_id", t.real.id).eq("month", month).maybeSingle()).data;
    const ownRow = (await db().from("whatsapp_month_counts").select("sent").eq("workspace_id", t.practice.id).eq("month", month).maybeSingle()).data;
    expect(homeRow?.sent).toBe(1);
    expect(ownRow).toBeNull();
    expect((await claim(t.practice.id, 1, (await queue(t.practice.id, t.me, "whatsapp")).id)).data).toMatchObject({ r: "cap" });
    expect((await claim(t.real.id, 1, null)).data).toMatchObject({ r: "cap" });
  });

  it("tells the home's Owners and Admins when the shared cap is reached, whoever hit it", async () => {
    const t = await ready();
    await switchPracticeWay(t.inPractice, "whatsapp", true);
    await t.say(phone(), codeOf((await startWhatsAppLink(t.inPractice)).url));
    await db().from("whatsapp_connections").update({ monthly_cap: 0 }).eq("workspace_id", t.real.id).throwOnError();
    const noticesBefore = ((await db().from("deliveries").select("id").eq("workspace_id", t.real.id).eq("recipient_id", t.me).eq("kind", "notice")).data ?? []).length;
    const d = await queue(t.practice.id, t.me, "whatsapp");
    const practiceBefore = ((await db().from("deliveries").select("id").eq("workspace_id", t.practice.id).eq("recipient_id", t.me).eq("kind", "notice")).data ?? []).length;
    await sendWhatsAppDelivery(d.id);
    const month = new Date().toISOString().slice(0, 7) + "-01";
    expect((await db().from("whatsapp_month_counts").select("cap_told_at").eq("workspace_id", t.real.id).eq("month", month).single()).data?.cap_told_at).not.toBeNull();
    expect((await db().from("whatsapp_month_counts").select("cap_told_at").eq("workspace_id", t.practice.id).eq("month", month).maybeSingle()).data).toBeNull();
    // The subject is sealed: the notice is found by who it is for and where it is kept.
    const noticesTo = async (ws: string) => (await db().from("deliveries").select("id").eq("workspace_id", ws).eq("recipient_id", t.me).eq("kind", "notice")).data ?? [];
    expect((await noticesTo(t.real.id)).length).toBe(1 + noticesBefore);
    expect((await noticesTo(t.practice.id)).length).toBe(practiceBefore);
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

describe("A code proves only who typed it: the account must be the person's own", () => {
  let slack: Awaited<ReturnType<typeof fakeSlack>>;
  beforeAll(async () => { slack = await fakeSlack(); });
  afterAll(async () => { await slack.stop(); });

  it("links a Slack account with the person's verified address, and refuses a colleague who uses the code", async () => {
    const t = await both();
    slack.newTeam();
    const state = new URL(await startSlackInstall(t.inReal)).searchParams.get("state")!;
    expect(await finishSlackInstall(t.inReal, { code: "code-1234567890", state })).toBe("connected");
    await switchPracticeWay(t.inPractice, "slack", true);
    const bot = (await slackBot(t.practice.id))!;
    const colleague = slack.user(`colleague-${randomUUID().slice(0, 6)}@example.test`);
    await expect(linkSlackByCode(bot, colleague, (await startSlackLink(t.inPractice)).code)).rejects.toThrow(PRACTICE_NOT_YOURS);
    expect((await db().from("slack_links").select("slack_user_id").eq("workspace_id", t.practice.id)).data).toEqual([]);
    const own = slack.user((await mailOf(t.me)).toUpperCase());
    expect(await linkSlackByCode(bot, own, (await startSlackLink(t.inPractice)).code)).not.toBeNull();
    expect((await db().from("slack_links").select("slack_user_id").eq("workspace_id", t.practice.id)).data).toEqual([{ slack_user_id: own }]);
  });

  describe("Teams", () => {
    let teams: Awaited<ReturnType<typeof fakeTeams>>;
    beforeAll(async () => { teams = await fakeTeams(); });
    afterAll(async () => { await teams.stop(); });
    type Chat = ReturnType<typeof teams.member>;
    const say = (c: Chat, change: Record<string, unknown>) => receiveTeamsActivity({ serviceUrl: TEAMS_SERVICE_URL }, teams.activity({ conversation: { id: c.conversationId, tenantId: c.tenantId, conversationType: "personal" }, from: { id: c.userId }, ...change }));
    async function ready() {
      const t = await both();
      const tenantId = randomUUID(); organisations.push(tenantId);
      await say(teams.member({ tenantId }), { text: `connect ${(await startTeamsConnect(t.inReal)).code}` });
      await switchPracticeWay(t.inPractice, "teams", true);
      return { ...t, tenantId };
    }

    it("refuses a colleague who uses the owner's code, and links the account with the person's own address", async () => {
      const t = await ready();
      const colleague = teams.member({ tenantId: t.tenantId, userPrincipalName: `colleague-${randomUUID().slice(0, 6)}@example.test` });
      await say(colleague, { type: "installationUpdate", action: "add" });
      await say(colleague, { text: `link ${(await startTeamsLink(t.inPractice)).code}` });
      expect((await myTeamsLink(t.inPractice))!.linked).toBeNull();
      expect(await wayRow(t.practice.id, "teams")).toMatchObject({ destination: null });
      expect(teams.calls.some((c) => c.body.includes(PRACTICE_NOT_YOURS.slice(0, 30)))).toBe(true);
      const own = teams.member({ tenantId: t.tenantId, userPrincipalName: await mailOf(t.me) });
      await say(own, { type: "installationUpdate", action: "add" });
      await say(own, { text: `link ${(await startTeamsLink(t.inPractice)).code}` });
      expect((await myTeamsLink(t.inPractice))!.linked).not.toBeNull();
    });

    it("holds the practice Teams send once the person is no Admin of the home, or the home loses Teams", async () => {
      const t = await ready();
      const own = teams.member({ tenantId: t.tenantId, userPrincipalName: await mailOf(t.me) });
      await say(own, { type: "installationUpdate", action: "add" });
      await say(own, { text: `link ${(await startTeamsLink(t.inPractice)).code}` });
      expect(await practiceHome(t.practice.id, "teams")).toBe(t.real.id);
      expect(await teamsTenantOf(t.practice.id)).toBe(t.tenantId);
      // Another Owner takes over, then the person is only a member of the home.
      await t.real.person("owner");
      await db().from("memberships").update({ role: "member" }).eq("workspace_id", t.real.id).eq("user_id", t.me).throwOnError();
      expect(await practiceHome(t.practice.id, "teams")).toBeNull();
      expect(await teamsTenantOf(t.practice.id)).toBeNull();
      const d = await queue(t.practice.id, t.me, "teams");
      expect(await sendTeamsDelivery(d.id)).not.toBe("sent");
      expect(cards(teams, own)).toHaveLength(0);
    });

    it("sends nothing when the home's Teams connection is gone or points at another organisation", async () => {
      const t = await ready();
      const own = teams.member({ tenantId: t.tenantId, userPrincipalName: await mailOf(t.me) });
      await say(own, { type: "installationUpdate", action: "add" });
      await say(own, { text: `link ${(await startTeamsLink(t.inPractice)).code}` });
      await db().from("teams_connections").update({ tenant_id: randomUUID() }).eq("workspace_id", t.real.id).throwOnError();
      expect(await teamsTenantOf(t.practice.id)).toBeNull();
      const d = await queue(t.practice.id, t.me, "teams");
      expect(await sendTeamsDelivery(d.id)).not.toBe("sent");
      expect(cards(teams, own)).toHaveLength(0);
    });
    const cards = (tm: typeof teams, c: Chat) => tm.calls.filter((call) => call.path === `/emea/v3/conversations/${encodeURIComponent(c.conversationId)}/activities` && call.body.includes("Hello"));
  });
});

describe("A home that is closed, importing or has blocked the person lends nothing", () => {
  const saved: Record<string, string | undefined> = {};
  beforeAll(() => { for (const [k, v] of Object.entries(SLACK_SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
  afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  const setup = async () => {
    const t = await both();
    await db().from("slack_installations").insert({ workspace_id: t.real.id, team_id: `T${Math.random().toString(36).slice(2, 9).toUpperCase()}`, team_name: "Acme", app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: sealSecret("xoxb-test-token-0123456789", slackBotContext(t.real.id)), scopes: "chat:write", installed_by: t.me }).throwOnError();
    await switchPracticeWay(t.inPractice, "slack", true);
    expect(await practiceHome(t.practice.id, "slack")).toBe(t.real.id);
    return t;
  };
  it("is no home while closed by an administrator", async () => {
    const t = await setup();
    await db().from("workspaces").update({ closed_by_admin_at: new Date().toISOString() }).eq("id", t.real.id).throwOnError();
    expect(await practiceHome(t.practice.id, "slack")).toBeNull();
  });
  it("is no home once its trial ended or it was closed for a cancelled plan", async () => {
    const t = await setup();
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() - 86_400_000).toISOString() }).eq("id", t.real.id).throwOnError();
    expect(await practiceHome(t.practice.id, "slack")).toBeNull();
    await db().from("workspaces").update({ trial_ends_at: null }).eq("id", t.real.id).throwOnError();
    expect(await practiceHome(t.practice.id, "slack")).toBe(t.real.id);
    await db().from("workspaces").update({ trial_closed_at: new Date().toISOString() }).eq("id", t.real.id).throwOnError();
    expect(await practiceHome(t.practice.id, "slack")).toBeNull();
    await db().from("workspaces").update({ trial_closed_at: null, trial_ends_at: new Date(Date.now() - 1000).toISOString(), closed_because: "cancelled" }).eq("id", t.real.id).throwOnError();
    expect(await practiceHome(t.practice.id, "slack")).toBeNull();
  });
  it("switching the practice way off never disconnects the home's Slack, even when the home is closed or blocks the person", async () => {
    const t = await setup();
    await db().from("slack_links").insert({ workspace_id: t.real.id, person_id: t.me, team_id: "TABCDEF12", slack_user_id: "U1ABCDEF1", matched_by: "code" }).throwOnError();
    await db().from("workspaces").update({ closed_by_admin_at: new Date().toISOString() }).eq("id", t.real.id).throwOnError();
    expect(await practiceHome(t.practice.id, "slack")).toBeNull();
    await switchPracticeWay(t.inPractice, "slack", false);
    expect(await wayRow(t.practice.id, "slack")).toBeNull();
    expect((await db().from("slack_installations").select("revoked_at").eq("workspace_id", t.real.id).single()).data?.revoked_at).toBeNull();
    expect((await db().from("slack_links").select("slack_user_id").eq("workspace_id", t.real.id)).data).toHaveLength(1);
  });
  it("is no home while importing", async () => {
    const t = await setup();
    await db().from("workspaces").update({ importing_at: new Date().toISOString() }).eq("id", t.real.id).throwOnError();
    expect(await practiceHome(t.practice.id, "slack")).toBeNull();
  });
  it("is no home once the person is blocked in it", async () => {
    const t = await setup();
    const authId = (await db().from("profiles").select("auth_user_id").eq("id", t.me).single()).data!.auth_user_id as string;
    await db().auth.admin.updateUserById(authId, { ban_duration: "1h" });
    expect(await practiceHome(t.practice.id, "slack")).toBeNull();
  });
});
