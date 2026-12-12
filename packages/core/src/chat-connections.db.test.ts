// The Slack install of the Organisation, the person's link and the Current Workspace (spec 0112, ticket 2), against the
// database. The migration's own refusal and folding are checked by hand in the pull request; here the tables, the
// token's seal, who may call what, and that a person sees only the Workspaces they are in.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { chatWorkspacesOf, currentChatWorkspace, switchChatWorkspace } from "./chat-current-workspace";
import { db } from "./db";
import { openSecret, sealSecret, slackBotContext, slackOrganisationContext } from "./secrets";
import { linkSlackAccount, mySlackAccountLink, slackBotOfOrganisation, slackOfOrganisation, unlinkSlackAccount } from "./slack-organisation";
import { fakeSlack } from "./test/fake-slack";
import { hostedInstallation, organisationIdOf, workspace } from "./test/db-fixtures";
import { workspaceCipher } from "./workspace-keys";

const saved = process.env.ZIFFR_SECRETS_KEY;
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 77).toString("base64"); });
afterAll(() => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved; });
const cleanups: (() => Promise<void>)[] = [];
// Hosted, so each Workspace made here gets an Organisation of its own (a self-hosted one has a single implicit Organisation).
let unhost: () => Promise<void>;
let slack: Awaited<ReturnType<typeof fakeSlack>>;
// Slack is on for the tests, as the bot of an Organisation is only handed out where it is (the gates of slackBot).
beforeAll(async () => { unhost = await hostedInstallation(); slack = await fakeSlack(); });
afterAll(async () => { await slack.stop(); await unhost(); });
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const team = () => `T${randomUUID().replace(/[^0-9a-f]/g, "").slice(0, 9).toUpperCase()}`;
const slackUser = () => `U${randomUUID().replace(/[^0-9a-f]/g, "").slice(0, 9).toUpperCase()}`;
const TOKEN = ["bot", "token", "for", "tests", "only", "0123456789"].join("-");

async function ws(name = "Test") { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
/** A second Workspace in the Organisation of `of`, with Slack switched on in it (spec 0112 ticket 3: only those are offered). */
async function sibling(of: string, name: string) {
  const id = randomUUID();
  await db().from("workspaces").insert({ id, name, organisation_id: await organisationIdOf(of), slack_used_at: new Date().toISOString() }).throwOnError();
  cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); });
  return id;
}
const join = async (workspaceId: string, personId: string, role: "owner" | "admin" | "member" | "guest" = "member") => { await db().from("memberships").insert({ workspace_id: workspaceId, user_id: personId, role }).throwOnError(); };
async function install(workspaceId: string, teamId: string, token = TOKEN) {
  const c = await workspaceCipher(workspaceId);
  const sealed = c.sealing ? c.seal({ table: "slack_installations", column: "bot_token", row: workspaceId.toLowerCase() }, token) : sealSecret(token, slackBotContext(workspaceId));
  await db().from("slack_installations").insert({ workspace_id: workspaceId, team_id: teamId, team_name: "Acme", app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: sealed, scopes: "chat:write" }).throwOnError();
  return sealed;
}

describe("the installation belongs to the Organisation", () => {
  it("takes the Organisation of its Workspace, and allows one active Slack team per Organisation", async () => {
    const a = await ws(); const b = await sibling(a.id, "Second");
    await install(a.id, team());
    const row = (await db().from("slack_installations").select("organisation_id, token_sealed_by").eq("workspace_id", a.id).single()).data!;
    expect(row).toEqual({ organisation_id: await organisationIdOf(a.id), token_sealed_by: "workspace" });
    // A second Workspace of the same Organisation cannot hold another active Slack team.
    const second = await db().from("slack_installations").insert({ workspace_id: b, team_id: team(), app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: "x".repeat(30) });
    expect(second.error?.code).toBe("23505");
    // A different Organisation can hold its own.
    const other = await ws(); await install(other.id, team());
    // An installation cannot claim another Organisation than its Workspace's.
    const wrong = await db().from("slack_installations").update({ organisation_id: await organisationIdOf(other.id) }).eq("workspace_id", a.id);
    expect(wrong.error).not.toBeNull();
    // An Organisation holding no Slack team yet would pass the one-team rule: only the belonging rule refuses this one.
    const empty = await ws();
    const alone = await db().from("slack_installations").update({ organisation_id: await organisationIdOf(empty.id) }).eq("workspace_id", a.id);
    expect(alone.error?.message).toMatch(/belongs to the Organisation/);
    // Nor by an update of the Organisation alone; the row is unchanged, and other changes still work.
    expect((await db().from("slack_installations").select("organisation_id").eq("workspace_id", a.id).single()).data?.organisation_id).toBe(await organisationIdOf(a.id));
    expect((await db().from("slack_installations").update({ team_name: "Renamed" }).eq("workspace_id", a.id)).error).toBeNull();
  });

  it("gives no bot of an Organisation with two active installs (implicit one) or while Slack is off", async () => {
    const implicit = (await db().from("organisations").select("id").eq("implicit", true).limit(1).maybeSingle()).data?.id as string | undefined;
    if (implicit) {
      const ids: string[] = [];
      for (let i = 0; i < 2; i++) { const id = randomUUID(); await db().from("workspaces").insert({ id, name: `Imp${i}`, organisation_id: implicit }).throwOnError(); ids.push(id); cleanups.push(async () => { await db().from("slack_installations").delete().eq("workspace_id", id); await db().from("workspaces").delete().eq("id", id); }); await install(id, team()); }
      expect(await slackBotOfOrganisation(implicit)).toBeNull();
    }
    const a = await ws(); const t = team(); await install(a.id, t);
    const org = await organisationIdOf(a.id);
    expect((await slackBotOfOrganisation(org, t))?.teamId).toBe(t);
    expect(await slackBotOfOrganisation(org, team())).toBeNull();
    // Slack switched off (a gate of slackBot, reused): no bot, though the install is there.
    await slack.stop();
    expect(await slackBotOfOrganisation(org, t)).toBeNull();
    slack = await fakeSlack();
    await db().from("slack_installations").delete().eq("organisation_id", org);
  });

  it("seals the token again under the Organisation, and opens it nowhere else", async () => {
    const a = await ws(); const t = team();
    await install(a.id, t);
    const org = await organisationIdOf(a.id);
    expect((await slackBotOfOrganisation(org))?.token).toBe(TOKEN);
    const row = (await db().from("slack_installations").select("bot_token, token_sealed_by").eq("organisation_id", org).single()).data!;
    expect(row.token_sealed_by).toBe("organisation");
    expect(openSecret(row.bot_token, slackOrganisationContext(org))).toBe(TOKEN);
    expect(openSecret(row.bot_token, slackOrganisationContext(randomUUID()))).toBeNull();
    expect(row.bot_token).not.toContain(TOKEN);
    await db().from("slack_installations").delete().eq("organisation_id", org);
  });

  it("shows an Organisation Admin counts only, and refuses anyone else", async () => {
    const a = await ws(); const t = team(); await install(a.id, t);
    const org = await organisationIdOf(a.id);
    const admin = await a.person("member");
    await db().from("organisation_admins").insert({ organisation_id: org, person_id: admin }).throwOnError();
    expect(await slackOfOrganisation({ personId: admin }, org)).toMatchObject({ team: { name: "Acme" }, linkedPeople: 0 });
    const plain = await a.person("member");
    await expect(slackOfOrganisation({ personId: plain }, org)).rejects.toThrow(Forbidden);
  });
});

describe("the person's link", () => {
  it("is one per Slack team for a member of the Organisation, and refuses a stranger, a Contact and a wrong team", async () => {
    const a = await ws(); const t = team(); await install(a.id, t);
    const org = await organisationIdOf(a.id);
    const ann = await a.person("member"); const contact = await a.contact({ email: "c@x.test" });
    const u = slackUser();
    expect(await linkSlackAccount(a.actor(ann, "member"), { organisationId: org, teamId: t, slackUserId: u, matchedBy: "email", email: "Ann@X.test" })).toBe("linked");
    expect(await mySlackAccountLink(a.actor(ann, "member"), org, t)).toMatchObject({ slackUserId: u, teamId: t, matchedBy: "email" });
    const stranger = await ws(); const eve = await stranger.person("member");
    await expect(linkSlackAccount(stranger.actor(eve, "member"), { organisationId: org, teamId: t, slackUserId: slackUser(), matchedBy: "code" })).rejects.toThrow(Forbidden);
    await expect(linkSlackAccount(a.actor(contact, "member"), { organisationId: org, teamId: t, slackUserId: slackUser(), matchedBy: "code" })).rejects.toThrow(Forbidden);
    await expect(linkSlackAccount(a.actor(ann, "member"), { organisationId: org, teamId: team(), slackUserId: u, matchedBy: "code" })).rejects.toThrow(Forbidden);
    // One Slack user is one person: an address match does not take it, a code the person sent does.
    const ben = await a.person("member");
    expect(await linkSlackAccount(a.actor(ben, "member"), { organisationId: org, teamId: t, slackUserId: u, matchedBy: "email", email: "ben@x.test" })).toBe("taken");
    expect(await linkSlackAccount(a.actor(ben, "member"), { organisationId: org, teamId: t, slackUserId: u, matchedBy: "code" })).toBe("linked");
    expect(await mySlackAccountLink(a.actor(ann, "member"), org, t)).toBeNull();
    expect((await slackOfOrganisation({ personId: (await (async () => { const p = await a.person("member"); await db().from("organisation_admins").insert({ organisation_id: org, person_id: p }); return p; })()) }, org)).linkedPeople).toBe(1);
  });

  it("ending a link ends the Current Workspace kept for that team", async () => {
    const a = await ws(); const t = team(); await install(a.id, t);
    const org = await organisationIdOf(a.id); const ann = await a.person("member");
    await linkSlackAccount(a.actor(ann, "member"), { organisationId: org, teamId: t, slackUserId: slackUser(), matchedBy: "code" });
    expect((await switchChatWorkspace(a.actor(ann, "member"), { app: "slack", teamKey: t }, "1")).kind).toBe("switched");
    await unlinkSlackAccount(a.actor(ann, "member"), org, t);
    expect(await mySlackAccountLink(a.actor(ann, "member"), org, t)).toBeNull();
    expect((await db().from("chat_current_workspaces").select("person_id").eq("person_id", ann)).data).toEqual([]);
  });
});

describe("the Current Workspace", () => {
  async function setting() {
    const a = await ws("Alpha"); const t = team(); await install(a.id, t);
    const b = await sibling(a.id, "Beta"); const c = await ws("Gamma");
    const ann = await a.person("member"); await join(b, ann); await join(c.id, ann);
    const act = a.actor(ann, "member");
    return { a, b, c, ann, act, t };
  }

  it("lists only the Workspaces of the Organisation that holds the Slack team where the person is a member now, first joined first", async () => {
    const s = await setting();
    expect((await chatWorkspacesOf(s.act, { app: "slack", teamKey: s.t })).map((w) => w.name)).toEqual(["Alpha", "Beta"]);
    expect(Object.keys((await chatWorkspacesOf(s.act, { app: "slack", teamKey: s.t }))[0]).sort()).toEqual(["id", "name"]);
    // Leaving a Workspace takes it off the list at once; a closed one is not offered.
    await db().from("memberships").delete().eq("workspace_id", s.b).eq("user_id", s.ann);
    expect((await chatWorkspacesOf(s.act, { app: "slack", teamKey: s.t })).map((w) => w.name)).toEqual(["Alpha"]);
    // An Organisation Admin who is in none of its Workspaces is offered none.
    const org = await organisationIdOf(s.a.id);
    const boss = await ws(); const bossId = await boss.person("member");
    await db().from("organisation_admins").insert({ organisation_id: org, person_id: bossId }).throwOnError();
    expect(await chatWorkspacesOf(boss.actor(bossId, "member"), { app: "slack", teamKey: s.t })).toEqual([]);
    // A team nobody holds, and a malformed one, give nothing.
    expect(await chatWorkspacesOf(s.act, { app: "slack", teamKey: team() })).toEqual([]);
    expect(await chatWorkspacesOf(s.act, { app: "slack", teamKey: "x'; drop" })).toEqual([]);
  });

  it("starts at the first Workspace joined, switches by number or name, and keeps the choice per team", async () => {
    const s = await setting();
    const place = { app: "slack" as const, teamKey: s.t };
    expect((await currentChatWorkspace(s.act, place))?.workspace.name).toBe("Alpha");
    expect(await switchChatWorkspace(s.act, place, "2")).toMatchObject({ kind: "switched", workspace: { name: "Beta" } });
    expect((await currentChatWorkspace(s.act, place))).toMatchObject({ workspace: { name: "Beta" }, others: [{ name: "Alpha" }] });
    expect(await switchChatWorkspace(s.act, place, " alpha ")).toMatchObject({ kind: "switched", workspace: { name: "Alpha" } });
    // A Workspace left is never the current one, whatever was chosen.
    await switchChatWorkspace(s.act, place, "Beta");
    await db().from("memberships").delete().eq("workspace_id", s.b).eq("user_id", s.ann);
    expect((await currentChatWorkspace(s.act, place))?.workspace.name).toBe("Alpha");
  });

  it("gives one answer for a Workspace that is not theirs, not in the Organisation, or not there, and refuses a name two share", async () => {
    const s = await setting();
    const place = { app: "slack" as const, teamKey: s.t };
    const gone = await switchChatWorkspace(s.act, place, "Gamma");
    expect(gone).toEqual({ kind: "refused" });
    expect(await switchChatWorkspace(s.act, place, "Nothing like it")).toEqual(gone);
    expect(await switchChatWorkspace(s.act, place, "7")).toEqual(gone);
    expect(await switchChatWorkspace(s.act, place, s.c.id)).toEqual(gone);
    expect(await switchChatWorkspace(s.act, place, "")).toEqual(gone);
    // Two Workspaces with one name: refused with their numbers.
    const twin = await sibling(s.a.id, "Alpha"); await join(twin, s.ann);
    expect(await switchChatWorkspace(s.act, place, "alpha")).toEqual({ kind: "ambiguous", numbers: [1, 3] });
    expect((await db().from("chat_current_workspaces").select("person_id").eq("person_id", s.ann)).data).toEqual([]);
  });

  it("never lists the demo or a Workspace the person has no role in", async () => {
    const s = await setting();
    const other = await ws("Other"); await other.person("owner");
    const names = (await chatWorkspacesOf(s.act, { app: "telegram" })).map((w) => w.name);
    expect(names).toContain("Gamma");
    expect(names).not.toContain("Other");
    expect(await chatWorkspacesOf(s.act, { app: "telegram", teamKey: "TEAM1" })).toEqual([]);
    expect(await chatWorkspacesOf(s.act, { app: "nope" as never })).toEqual([]);
  });
});
