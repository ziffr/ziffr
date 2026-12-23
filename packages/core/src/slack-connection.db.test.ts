// Connecting Slack and finding people there (spec 0007, tickets #101 and #102), against the database and a fake
// Slack Web API on this machine.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { openSecret, sealSecret } from "./secrets";
import { organisationNameForMember, disconnectSlack, finishSlackInstall, finishSlackInstallNamed, slackBot, slackConnection, slackConnectionEnded, startSlackInstall } from "./slack-connection";
import { linkSlackByCode, mySlackLink, slackUserFor, startSlackLink } from "./slack-people";
import { DEMO_WORKSPACE_ID } from "./team";
import type { Actor } from "./actor";
import { fakeSlack } from "./test/fake-slack";
import { workspace, opened, organisationIdOf, hostedInstallation } from "./test/db-fixtures";
import { forgetWorkspaceKey, isSealed, workspaceCipher } from "./workspace-keys";

let slack: Awaited<ReturnType<typeof fakeSlack>>;
beforeAll(async () => { slack = await fakeSlack(); });
afterAll(async () => { await slack.stop(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const stateOf = (url: string) => new URL(url).searchParams.get("state")!;
async function connect(actor: Actor) {
  slack.newTeam();
  return finishSlackInstall(actor, { code: "code-1234567890", state: stateOf(await startSlackInstall(actor)) });
}
const mail = (who: string) => `${who}-${Math.random().toString(36).slice(2, 8)}@example.test`;

describe("connecting Slack", () => {
  it("connects with Ziffr's own state and keeps the bot token sealed for that workspace only", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const url = await startSlackInstall(w.actor(sara));
    expect(new URL(url).pathname).toBe("/oauth/v2/authorize");
    expect(new URL(url).searchParams.get("scope")).toBe("chat:write,chat:write.customize,im:write,im:history,commands,users:read,users:read.email");
    slack.newTeam();
    expect(await finishSlackInstall(w.actor(sara), { code: "code-1234567890", state: stateOf(url) })).toBe("connected");
    const exchange = slack.of("oauth.v2.access").at(-1)!;
    expect(exchange.params).toMatchObject({ client_id: "111.222", client_secret: "client-secret-for-tests", code: "code-1234567890", redirect_uri: "https://ziffr.example.test/api/slack/oauth" });
    const { data: row } = await db().from("slack_installations").select("*").eq("workspace_id", w.id).single();
    expect(row.bot_token).not.toContain("xoxb-");
    // Sealed with the Workspace Key (spec 0028), so it dies with the Workspace; not with ZIFFR_SECRETS_KEY any more.
    expect(isSealed(row.bot_token)).toBe(true);
    expect(openSecret(row.bot_token, `slack-bot:${w.id}`)).toBeNull();
    expect((await slackBot(w.id))?.token).toBe(slack.install.access_token);
    // Copied to another workspace's row, it does not open.
    const other = await workspace(); cleanups.push(other.cleanup);
    expect((await workspaceCipher(other.id)).open({ table: "slack_installations", column: "bot_token", row: other.id }, row.bot_token)).toBeNull();
    expect((await workspaceCipher(DEMO_WORKSPACE_ID)).open({ table: "slack_installations", column: "bot_token", row: w.id }, row.bot_token)).toBeNull();
    expect(openSecret(sealSecret("x", "a", Buffer.alloc(32, 1)), "a", Buffer.alloc(32, 2))).toBeNull();
    // The page learns the name, never the token.
    const view = await slackConnection(w.actor(sara));
    expect(view).toMatchObject({ enabled: true, canManage: true, team: { name: "Acme", customizes: true } });
    expect(JSON.stringify(view)).not.toContain("xoxb");
    expect((await slackBot(w.id))?.token).toBe(slack.install.access_token);
  });

  it("tells a Guest that Slack is connected, never the Slack workspace's name or when", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const gus = await w.person("guest");
    expect(await connect(w.actor(sara))).toBe("connected");
    const guest = await slackConnection(w.actor(gus, "guest"));
    expect(guest.canManage).toBe(false);
    expect(guest.team).toEqual({ name: "", connectedAt: "", customizes: null, slashCommand: null });
    expect(JSON.stringify(guest)).not.toContain("Acme");
    expect((await slackConnection(w.actor(sara))).team?.name).toBe("Acme");
  });

  it("refuses a used, made-up, old or other person's state, and Members", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const admin = await w.person("admin");
    const ann = await w.person("member");
    await expect(startSlackInstall(w.actor(ann, "member"))).rejects.toThrow();
    const state = stateOf(await startSlackInstall(w.actor(sara)));
    // Another Owner or Admin of the same workspace cannot finish what Sara started.
    expect(await finishSlackInstall(w.actor(admin, "admin"), { code: "code-1234567890", state })).toBe("refused");
    // That attempt used it up.
    expect(await finishSlackInstall(w.actor(sara), { code: "code-1234567890", state })).toBe("refused");
    expect(await finishSlackInstall(w.actor(sara), { code: "code-1234567890", state: "x".repeat(32) })).toBe("refused");
    const old = stateOf(await startSlackInstall(w.actor(sara)));
    await db().from("slack_install_states").update({ created_at: new Date(Date.now() - 11 * 60_000).toISOString() }).eq("state", old);
    expect(await finishSlackInstall(w.actor(sara), { code: "code-1234567890", state: old })).toBe("refused");
    // A state made in another workspace does nothing here.
    const other = await workspace(); cleanups.push(other.cleanup);
    const olga = await other.person("owner");
    const elsewhere = stateOf(await startSlackInstall(other.actor(olga)));
    expect(await finishSlackInstall({ ...w.actor(sara), personId: olga }, { code: "code-1234567890", state: elsewhere })).toBe("refused");
    expect(await slackBot(w.id)).toBeNull();
  });

  it("refuses org installs, a Slack workspace connected to another Ziffr workspace, and the demo", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    slack.newTeam();
    slack.install = { ...slack.install, is_enterprise_install: true };
    expect(await finishSlackInstall(w.actor(sara), { code: "code-1234567890", state: stateOf(await startSlackInstall(w.actor(sara))) })).toBe("org_install");
    slack.install = { ...slack.install, is_enterprise_install: false };
    expect(await finishSlackInstall(w.actor(sara), { code: "code-1234567890", state: stateOf(await startSlackInstall(w.actor(sara))) })).toBe("connected");
    const other = await workspace(); cleanups.push(other.cleanup);
    const olga = await other.person("owner");
    // Same Slack workspace again (no newTeam): it answers to the first Ziffr workspace, whose token stays good.
    expect(await finishSlackInstall(other.actor(olga), { code: "code-1234567890", state: stateOf(await startSlackInstall(other.actor(olga))) })).toBe("elsewhere");
    expect(slack.of("auth.revoke")).toHaveLength(0);
    expect(await slackBot(w.id)).not.toBeNull();
    await expect(startSlackInstall({ personId: "sara", workspaceId: DEMO_WORKSPACE_ID, role: "owner" })).rejects.toThrow();
  });

  it("names the Ziffr workspace that holds the Slack workspace only to a person who belongs to it", async () => {
    // Each Workspace has an Organisation of its own, as on hosted Ziffr.
    const unhost = await hostedInstallation();
    try {
      const holder = await workspace("Holder Co"); cleanups.push(holder.cleanup);
      const sara = await holder.person("owner");
      expect(await connect(holder.actor(sara))).toBe("connected");
      const again = async (w: Awaited<ReturnType<typeof workspace>>, who: string) => finishSlackInstallNamed(w.actor(who), { code: "code-1234567890", state: stateOf(await startSlackInstall(w.actor(who))) });
      // Owner of the second workspace and also a member of the first: told which one.
      const second = await workspace("Second Co"); cleanups.push(second.cleanup);
      const both = await second.person("owner");
      await db().from("memberships").insert({ workspace_id: holder.id, user_id: both, role: "member" });
      expect(await again(second, both)).toEqual({ outcome: "elsewhere", holder: { id: holder.id, name: "Holder Co" } });
      // Owner of a workspace of their own only: the same outcome, nothing more.
      const third = await workspace("Third Co"); cleanups.push(third.cleanup);
      const alone = await third.person("owner");
      expect(await again(third, alone)).toEqual({ outcome: "elsewhere" });
      // A Guest of the holding workspace is not told its name either.
      const fourth = await workspace("Fourth Co"); cleanups.push(fourth.cleanup);
      const guest = await fourth.person("owner");
      await db().from("memberships").insert({ workspace_id: holder.id, user_id: guest, role: "guest" });
      expect(await again(fourth, guest)).toEqual({ outcome: "elsewhere" });
      // A Contact (no membership at all) of the holding workspace is a person there, not a member.
      const fifth = await workspace("Fifth Co"); cleanups.push(fifth.cleanup);
      const contact = await holder.contact({ email: mail("kim") });
      await db().from("memberships").insert({ workspace_id: fifth.id, user_id: contact, role: "owner" });
      expect(await again(fifth, contact)).toEqual({ outcome: "elsewhere" });
    } finally {
      for (const c of cleanups.splice(0)) await c();
      await unhost();
    }
  });

  it("names the holding Organisation to a member of one of its other Workspaces, and to nobody else (spec 0112)", async () => {
    // Without the hosted flag every Workspace made here belongs to the Installation's one implicit Organisation.
    const holder = await workspace("Holder Co"); cleanups.push(holder.cleanup);
    const sara = await holder.person("owner");
    expect(await connect(holder.actor(sara))).toBe("connected");
    const orgId = await organisationIdOf(holder.id);
    await db().from("organisations").update({ name: "Holder Group" }).eq("id", orgId);
    const again = async (w: Awaited<ReturnType<typeof workspace>>, who: string) => finishSlackInstallNamed(w.actor(who), { code: "code-1234567890", state: stateOf(await startSlackInstall(w.actor(who))) });
    // Owner of a sibling Workspace of the same Organisation, in no way a member of the holder: told the Organisation, not the Workspace.
    const sibling = await workspace("Sibling Co"); cleanups.push(sibling.cleanup);
    expect(await organisationIdOf(sibling.id)).toBe(orgId);
    const kim = await sibling.person("owner");
    expect(await again(sibling, kim)).toEqual({ outcome: "elsewhere", organisation: { id: orgId, name: "Holder Group" } });
    // A Workspace of another Organisation (hosted: one of its own): told nothing.
    const unhost = await hostedInstallation();
    try {
      const stranger = await workspace("Stranger Co"); cleanups.push(stranger.cleanup);
      expect(await organisationIdOf(stranger.id)).not.toBe(orgId);
      const lee = await stranger.person("owner");
      expect(await again(stranger, lee)).toEqual({ outcome: "elsewhere" });
      expect(await organisationNameForMember(lee, orgId)).toBeNull();
    } finally {
      for (const c of cleanups.splice(0)) await c();
      await unhost();
    }
  });

  it("opens a token sealed under the previous key and seals it again under the current one (spec 0009)", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    expect(await connect(w.actor(sara))).toBe("connected");
    const oldKey = Buffer.alloc(32, 9);
    const sealedOld = sealSecret(slack.install.access_token, `slack-bot:${w.id}`, oldKey);
    await db().from("slack_installations").update({ bot_token: sealedOld }).eq("workspace_id", w.id);
    expect(await slackBot(w.id)).toBeNull();
    process.env.ZIFFR_SECRETS_KEY_PREVIOUS = oldKey.toString("base64");
    try {
      expect((await slackBot(w.id))?.token).toBe(slack.install.access_token);
      const { data } = await db().from("slack_installations").select("bot_token").eq("workspace_id", w.id).single();
      // Sealed again, now with the Workspace Key.
      expect(data!.bot_token).not.toBe(sealedOld);
      expect(isSealed(data!.bot_token)).toBe(true);
    } finally {
      delete process.env.ZIFFR_SECRETS_KEY_PREVIOUS;
    }
    // Sealed again, it opens without the previous key.
    expect((await slackBot(w.id))?.token).toBe(slack.install.access_token);
  });

  it("asks Slack for no token when the Workspace Key cannot be opened, and still disconnects such a Workspace", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    expect(await connect(w.actor(sara))).toBe("connected");
    await db().from("workspace_keys").delete().eq("workspace_id", w.id);
    forgetWorkspaceKey(w.id);
    const exchanges = slack.of("oauth.v2.access").length;
    expect(await connect(w.actor(sara))).toBe("failed");
    expect(slack.of("oauth.v2.access")).toHaveLength(exchanges);
    await disconnectSlack(w.actor(sara));
    const { data } = await db().from("slack_installations").select("revoked_at").eq("workspace_id", w.id).single();
    expect(data!.revoked_at).not.toBeNull();
  });

  it("moves a token sealed before spec 0028 with ZIFFR_SECRETS_KEY to the Workspace Key on its next use", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    expect(await connect(w.actor(sara))).toBe("connected");
    const before = sealSecret(slack.install.access_token, `slack-bot:${w.id}`);
    await db().from("slack_installations").update({ bot_token: before }).eq("workspace_id", w.id);
    expect((await slackBot(w.id))?.token).toBe(slack.install.access_token);
    const { data } = await db().from("slack_installations").select("bot_token").eq("workspace_id", w.id).single();
    expect(isSealed(data!.bot_token)).toBe(true);
    expect((await slackBot(w.id))?.token).toBe(slack.install.access_token);
  });

  it("disconnects in Ziffr, or when Slack says the app is gone", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    expect(await connect(w.actor(sara))).toBe("connected");
    await expect(disconnectSlack(w.actor(await w.person("member"), "member"))).rejects.toThrow();
    await disconnectSlack(w.actor(sara));
    expect(slack.of("auth.revoke").at(-1)?.token).toBe(slack.install.access_token);
    expect(await slackBot(w.id)).toBeNull();
    expect((await slackConnection(w.actor(sara))).team).toBeNull();
    // The Audit Log has both, with the Slack workspace's name and never its token.
    const events = await opened("audit_events", w.id, (await db().from("audit_events").select("id, kind, details").eq("workspace_id", w.id).order("id")).data, { dropId: true });
    expect(events?.map((e) => e.kind)).toEqual(["slack.connected", "slack.disconnected"]);
    expect(events?.[0].details).toEqual({ slack_team: "Acme" });
    expect(JSON.stringify(events)).not.toContain("xoxb");
    expect(await connect(w.actor(sara))).toBe("connected");
    await slackConnectionEnded(slack.install.team.id);
    expect(await slackBot(w.id)).toBeNull();
  });
});

describe("reconnecting Slack", () => {
  it("keeps the account links of another Workspace that holds the team this one disconnected", async () => {
    // Self-hosted: both Workspaces are in the Installation's one implicit Organisation.
    const a = await workspace(); cleanups.push(a.cleanup);
    const sara = await a.person("owner");
    expect(await connect(a.actor(sara))).toBe("connected");
    const teamId = slack.install.team.id;
    await disconnectSlack(a.actor(sara));
    const b = await workspace(); cleanups.push(b.cleanup);
    const olga = await b.person("owner");
    expect(await finishSlackInstall(b.actor(olga), { code: "code-1234567890", state: stateOf(await startSlackInstall(b.actor(olga))) })).toBe("connected");
    const organisationId = await organisationIdOf(b.id);
    await db().from("slack_account_links").insert({ organisation_id: organisationId, person_id: olga, team_id: teamId, slack_user_id: "U0000OLGA", matched_by: "code" });
    expect(await connect(a.actor(sara))).toBe("connected");
    const { data } = await db().from("slack_account_links").select("person_id").eq("organisation_id", organisationId).eq("team_id", teamId);
    expect(data).toEqual([{ person_id: olga }]);
  });

  it("revokes the old bot token when another Slack workspace is connected, and not when the same one is", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    expect(await connect(w.actor(sara))).toBe("connected");
    const first = slack.install.access_token;
    const revokes = slack.of("auth.revoke").length;
    // The same Slack workspace again (no newTeam): nothing is revoked.
    expect(await finishSlackInstall(w.actor(sara), { code: "code-1234567890", state: stateOf(await startSlackInstall(w.actor(sara))) })).toBe("connected");
    expect(slack.of("auth.revoke")).toHaveLength(revokes);
    expect(await connect(w.actor(sara))).toBe("connected");
    expect(slack.of("auth.revoke").at(-1)?.token).toBe(first);
    expect((await slackBot(w.id))?.token).toBe(slack.install.access_token);
  });
});

describe("finding people on Slack", () => {
  it("forgets the account links of a self-hosted Workspace that disconnects Slack", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    await connect(w.actor(sara));
    const bot = (await slackBot(w.id))!;
    const org = await organisationIdOf(w.id);
    const links = async () => (await db().from("slack_account_links").select("person_id").eq("organisation_id", org).eq("team_id", bot.teamId)).data ?? [];
    await linkSlackByCode(bot, slack.user(mail("sara")), (await startSlackLink(w.actor(sara))).code);
    expect(await links()).toEqual([{ person_id: sara }]);
    await disconnectSlack(w.actor(sara));
    expect(await links()).toEqual([]);
  });

  it("finds a member by their proven address and a Contact by the address kept for them, never by handle", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    await connect(w.actor(sara));
    const bot = (await slackBot(w.id))!;
    const annMail = mail("ann");
    const ann = await w.person("member", { email: annMail, slack_handle: "@ann" });
    const annSlack = slack.user(annMail.toUpperCase());
    expect(await slackUserFor(bot, ann)).toEqual({ userId: annSlack, by: "email" });
    expect(await mySlackLink(w.actor(ann, "member"))).toBe("email");
    // Kept: the second time Slack is not asked.
    const asked = slack.of("users.lookupByEmail").length;
    expect(await slackUserFor(bot, ann)).toEqual({ userId: annSlack, by: "email" });
    expect(slack.of("users.lookupByEmail")).toHaveLength(asked);
    const kimMail = mail("kim");
    const kim = await w.contact({ email: kimMail, slack_handle: "@kim" });
    const kimSlack = slack.user(kimMail);
    expect(await slackUserFor(bot, kim)).toEqual({ userId: kimSlack, by: "email" });
    // A Contact known only by a handle is nobody on Slack.
    const lee = await w.contact({ slack_handle: "@lee" });
    slack.user("lee@example.test", { id: "ULEE" });
    expect((await slackUserFor(bot, lee)).userId).toBeNull();
  });

  it("finds nobody deleted, a bot, of another Slack workspace, or outside the workspace", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    await connect(w.actor(sara));
    const bot = (await slackBot(w.id))!;
    const gone = mail("gone"); slack.user(gone, { deleted: true });
    const robo = mail("robo"); slack.user(robo, { is_bot: true });
    const guest = mail("guest"); slack.user(guest, { team_id: "TOTHER" });
    for (const email of [gone, robo, guest, mail("nobody")]) expect((await slackUserFor(bot, await w.person("member", { email }))).userId).toBeNull();
    const other = await workspace(); cleanups.push(other.cleanup);
    const olgaMail = mail("olga");
    const olga = await other.person("owner", { email: olgaMail });
    slack.user(olgaMail);
    expect((await slackUserFor(bot, olga)).userId).toBeNull();
  });

  it("looks again when the address changes, and one Slack user is one person", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    await connect(w.actor(sara));
    const bot = (await slackBot(w.id))!;
    const first = mail("ann");
    const ann = await w.person("member", { email: first });
    const annSlack = slack.user(first);
    expect((await slackUserFor(bot, ann)).userId).toBe(annSlack);
    const second = mail("ann2");
    await db().from("profiles").update({ email: second }).eq("id", ann);
    expect((await slackUserFor(bot, ann)).userId).toBeNull();
    // A Contact with Ann's old address cannot take her Slack user... once Ann is matched again by a new address.
    const annSlack2 = slack.user(second);
    expect((await slackUserFor(bot, ann)).userId).toBe(annSlack2);
    const twin = await w.contact({ email: second });
    expect(await slackUserFor(bot, twin)).toEqual({ userId: null, why: "Someone else here is that Slack user." });
    // A Contact found first by a member's address gives way to the member, whose address is proven.
    const benMail = mail("ben");
    const benSlack = slack.user(benMail);
    const impostor = await w.contact({ email: benMail });
    expect((await slackUserFor(bot, impostor)).userId).toBe(benSlack);
    const ben = await w.person("member", { email: benMail });
    expect(await slackUserFor(bot, ben)).toEqual({ userId: benSlack, by: "email" });
    expect((await slackUserFor(bot, impostor)).userId).toBeNull();
  });

  it("links a member by a code they send the bot, once, within ten minutes, in their own workspace only", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    await connect(w.actor(sara));
    const bot = (await slackBot(w.id))!;
    const ann = await w.person("member", { email: mail("ann") });
    const { code } = await startSlackLink(w.actor(ann, "member"));
    expect(code).toMatch(/^ZIF-[A-Z2-7]{16}$/);
    // Another Ziffr workspace's bot cannot use it.
    const other = await workspace(); cleanups.push(other.cleanup);
    const olga = await other.person("owner");
    await connect(other.actor(olga));
    expect(await linkSlackByCode((await slackBot(other.id))!, "UANNSLACK", `link ${code}`)).toBeNull();
    expect(await linkSlackByCode(bot, "UANNSLACK", `link ${code.toLowerCase()}`)).toBe("Test");
    expect(await slackUserFor(bot, ann)).toEqual({ userId: "UANNSLACK", by: "code" });
    expect(await linkSlackByCode(bot, "UMALLORY", `link ${code}`)).toBeNull();
    const late = (await startSlackLink(w.actor(ann, "member"))).code;
    await db().from("slack_link_codes").update({ created_at: new Date(Date.now() - 11 * 60_000).toISOString() }).eq("code", late);
    expect(await linkSlackByCode(bot, "UMALLORY", late)).toBeNull();
    expect(await slackUserFor(bot, ann)).toEqual({ userId: "UANNSLACK", by: "code" });
    await expect(startSlackLink({ personId: "sara", workspaceId: DEMO_WORKSPACE_ID, role: "owner" })).rejects.toThrow();
  });
});
