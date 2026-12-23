// The /workspace slash command of Slack (spec 0112, ticket 4), against the database: what it tells, who it tells it to,
// and that it never names a Workspace the person is not a member of.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { currentChatWorkspace } from "./chat-current-workspace";
import { receiveSlackCommand, slackCommandReply } from "./slack-command";
import { fakeSlack } from "./test/fake-slack";
import { hostedInstallation, opened } from "./test/db-fixtures";
import { DISCONNECT_PATH } from "./connection-notice-words";
import { disconnectByLink } from "./connection-notices";
import { slackBotOfTeam } from "./slack-connection";
import { linkSlackByCode, slackUserFor, startSlackLink, unlinkSlack } from "./slack-people";
import { keepSlackAccountLink } from "./slack-account-links";
import { slackCommandFixture } from "./test/slack-command-fixture";

let unhost: () => Promise<void>;
let slack: Awaited<ReturnType<typeof fakeSlack>>;
// Slack is on for the tests: the command answers nothing where it is off.
beforeAll(async () => { unhost = await hostedInstallation(); slack = await fakeSlack(); });
afterAll(async () => { await slack.stop(); await unhost(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const id = (p: string) => `${p}${randomUUID().replace(/[^0-9a-f]/g, "").slice(0, 9).toUpperCase()}`;
const setup = (names: string[], of: number[]) => slackCommandFixture(names, of, cleanups);

describe("/workspace", () => {
  it("alone names the current Workspace, lists the others by number and never one the person is not in", async () => {
    const s = await setup(["Club", "Shop", "Garage", "Secret Vault"], [0, 1, 2]);
    const a = await receiveSlackCommand(s.form(""));
    expect(a.outcome).toBe("listed");
    expect(a.text).toContain("You are sending to Club.");
    expect(a.text).toContain("2. Shop");
    expect(a.text).toContain("3. Garage");
    expect(a.text).toContain("/workspace");
    expect(a.text).not.toContain("Secret Vault");
    expect(a.text).not.toContain("1. Club");
  });

  it("switches by number and by name in any case, confirms, and holds until changed", async () => {
    const s = await setup(["Club", "Shop", "Garage"], [0, 1, 2]);
    const byNumber = await receiveSlackCommand(s.form("3"));
    expect(byNumber).toMatchObject({ outcome: "switched" });
    expect(byNumber.text).toContain("Now using Garage.");
    expect((await currentChatWorkspace({ personId: s.ann, workspaceId: "", role: "member" }, { app: "slack", teamKey: s.team }))?.workspace.name).toBe("Garage");
    expect((await receiveSlackCommand(s.form(""))).text).toContain("You are sending to Garage.");
    expect((await receiveSlackCommand(s.form("  sHoP "))).text).toContain("Now using Shop.");
    expect((await receiveSlackCommand(s.form(""))).text).toContain("You are sending to Shop.");
  });

  it("gives the same answer for a Workspace the person may not use, one that does not exist and a bad number", async () => {
    const s = await setup(["Club", "Shop", "Secret Vault"], [0, 1]);
    const never = await receiveSlackCommand(s.form("Secret Vault"));
    const none = await receiveSlackCommand(s.form("Nowhere At All"));
    const bad = await receiveSlackCommand(s.form("9"));
    for (const r of [never, none, bad]) { expect(r.outcome).toBe("refused"); expect(r.text).not.toContain("Secret Vault"); expect(r.text).toContain("2. Shop"); }
    expect(never.text).toBe(none.text);
    expect(never.text).toBe(bad.text);
    // Nothing changed.
    expect((await receiveSlackCommand(s.form(""))).text).toContain("You are sending to Club.");
  });

  it("refuses two Workspaces with the same name, naming their numbers", async () => {
    const s = await setup(["Club", "Shop", "shop"], [0, 1, 2]);
    const r = await receiveSlackCommand(s.form("Shop"));
    expect(r.outcome).toBe("ambiguous");
    expect(r.text).toContain("2. Shop");
    expect(r.text).toContain("3. shop");
    expect((await receiveSlackCommand(s.form("3"))).outcome).toBe("switched");
  });

  it("tells a person with one Workspace so, and a person with none that nothing is open to them", async () => {
    const one = await setup(["Club", "Other"], [0]);
    expect((await receiveSlackCommand(one.form(""))).text).toBe("You only have one Workspace, Club.");
    expect((await receiveSlackCommand(one.form("Other"))).text).not.toContain("Other\n");
    await db().from("memberships").delete().eq("user_id", one.ann);
    const gone = await receiveSlackCommand(one.form(""));
    expect(gone.outcome).toBe("refused");
    expect(gone.text).not.toContain("Club");
  });

  it("drops a Workspace from the list at once when the person leaves it or Slack is off there", async () => {
    const s = await setup(["Club", "Shop"], [0, 1]);
    await receiveSlackCommand(s.form("Shop"));
    await db().from("memberships").delete().eq("workspace_id", s.ids[1]).eq("user_id", s.ann);
    expect((await receiveSlackCommand(s.form(""))).text).toBe("You only have one Workspace, Club.");
  });

  it("says nothing for an unknown Slack team, another app, an unknown or stale Slack user, a channel or another command", async () => {
    const s = await setup(["Club", "Shop"], [0, 1]);
    expect(await receiveSlackCommand(s.form("", { team_id: id("T") }))).toMatchObject({ outcome: "unknown_team" });
    expect((await receiveSlackCommand(s.form("", { api_app_id: "A0OTHER" }))).outcome).toBe("unknown_team");
    const stranger = await receiveSlackCommand(s.form("", { user_id: id("U") }));
    expect(stranger.outcome).toBe("not_linked");
    expect(stranger.text).not.toMatch(/Club|Shop/);
    for (const channel of ["C0123456789", "G0123456789"]) {
      const r = await receiveSlackCommand(s.form("Shop", { channel_id: channel }));
      expect(r.outcome).toBe("not_private");
      expect(r.text).not.toMatch(/Club|Shop/);
    }
    // The channel did not switch anything.
    expect((await receiveSlackCommand(s.form(""))).text).toContain("You are sending to Club.");
    expect((await receiveSlackCommand(s.form("", { command: "/other" }))).outcome).toBe("ignored");
    expect((await receiveSlackCommand(s.form("", { user_id: "bad id" }))).outcome).toBe("ignored");
    // A revoked install answers nothing about the team.
    await db().from("slack_installations").update({ revoked_at: new Date().toISOString() }).eq("team_id", s.team);
    expect((await receiveSlackCommand(s.form(""))).outcome).toBe("unknown_team");
  });

  it("formats nothing: a Workspace's name cannot mention anyone", async () => {
    const s = await setup(["Club", "<!channel> *Loud*"], [0, 1]);
    const r = slackCommandReply(await receiveSlackCommand(s.form("")));
    expect(r.response_type).toBe("ephemeral");
    expect(r.text).toContain("&lt;!channel&gt;");
    expect(r.blocks[0].text.type).toBe("plain_text");
  });
});

describe("/ziffr", () => {
  const form = (s: Awaited<ReturnType<typeof setup>>, text: string, over: Record<string, string> = {}) => s.form(text, { command: "/ziffr", ...over });
  const sentTo = (channel: string) => slack.of("chat.postMessage").filter((c) => c.params.channel === channel);

  it("typed in a channel answers only with the fixed line: no data, no name, no message", async () => {
    const s = await setup(["Club", "Shop"], [0, 1]);
    const a = await receiveSlackCommand(form(s, "", { channel_id: "C0123456789" }), { later: () => { throw new Error("must not run"); } });
    expect(a).toEqual({ outcome: "not_private", text: "Use /ziffr in your direct message with Ziffr." });
    for (const name of ["Club", "Shop"]) expect(a.text).not.toContain(name);
    expect(sentTo("C0123456789")).toHaveLength(0);
  });

  it("answers at once with nothing, then sends the person's own Round-up as a message to their direct message, never naming a Metric they cannot see", async () => {
    const s = await setup(["Club"], [0]);
    await db().from("workspaces").update({ quick_add: true }).eq("id", s.ids[0]).throwOnError();
    // The Workspace's own link, as a person linked by a code has one in each Workspace that uses Slack.
    await db().from("slack_links").insert({ workspace_id: s.ids[0], person_id: s.ann, team_id: s.team, slack_user_id: s.user, matched_by: "code" }).throwOnError();
    const owner = await s.first.person("owner");
    const seen = await s.first.metric(owner, { name: "Visible Orders", period: "day", sources: ["web_form", "slack"], submission_rule: "overwrite" });
    await s.first.token(seen.id, s.ann);
    await s.first.metric(owner, { name: "Secret Margin", period: "day", sources: ["web_form"], submission_rule: "overwrite" });
    const channel = s.newId("D");
    const work: (() => Promise<void>)[] = [];
    const ack = await receiveSlackCommand(form(s, "week", { channel_id: channel }), { later: (w) => { work.push(w); } });
    expect(ack).toEqual({ outcome: "queued", text: "" });
    expect(sentTo(channel)).toHaveLength(0);
    for (const w of work) await w();
    const sent = sentTo(channel);
    expect(sent).toHaveLength(1);
    expect(String(sent[0].params.text)).toMatch(/Round-up/);
    expect(String(sent[0].params.text)).not.toContain("Secret Margin");
    expect(String(sent[0].params.blocks)).not.toContain("Secret Margin");
  });

  it("takes only fixed asks and sends nothing for another", async () => {
    const s = await setup(["Club"], [0]);
    const a = await receiveSlackCommand(form(s, "tell me a joke"), { later: () => { throw new Error("must not run"); } });
    expect(a.outcome).toBe("refused");
    expect(a.text).toContain("/ziffr week");
  });
});

// The ways the app really links (slack-people.ts), not the fixture's direct call.
describe("/workspace after linking as the app links", () => {
  async function unlinked(names = ["Club", "Shop"], of = [0, 1]) {
    const s = await slackCommandFixture(names, of, cleanups, false);
    // The fixture's stored token is made up; the fake answers only to one it handed out itself.
    await fetch(`${process.env.ZIFFR_SLACK_API_URL}/oauth.v2.access`, { method: "POST" });
    return { s, bot: { ...(await slackBotOfTeam(s.team))!, token: slack.install.access_token } };
  }

  it("knows a person who linked with a code", async () => {
    const { s, bot } = await unlinked();
    const { code } = await startSlackLink({ personId: s.ann, workspaceId: s.ids[0], role: "member" });
    expect(await linkSlackByCode(bot, s.user, `link ${code}`)).toBe("Club");
    expect(await receiveSlackCommand(s.form(""))).toMatchObject({ outcome: "listed" });
  });

  it("knows a person found by their email address", async () => {
    const { s, bot } = await unlinked();
    const email = `ann-${randomUUID()}@example.test`;
    await db().from("profiles").update({ email }).eq("id", s.ann).throwOnError();
    const user = slack.user(email, { team_id: s.team });
    expect(await slackUserFor(bot, s.ann)).toEqual({ userId: user, by: "email" });
    expect(await receiveSlackCommand(s.form("", { user_id: user }))).toMatchObject({ outcome: "listed" });
  });

  const owner = async (team: string, user: string) => (await db().from("slack_account_links").select("person_id").eq("team_id", team).eq("slack_user_id", user)).data?.map((r) => r.person_id);

  it("gives the Slack user to whoever proves it by code, and to nobody after they disconnect", async () => {
    const { s, bot } = await unlinked();
    const actor = (personId: string) => ({ personId, workspaceId: s.ids[1], role: "member" as const });
    const ben = await s.first.person("member");
    await db().from("memberships").insert({ workspace_id: s.ids[1], user_id: ben, role: "member" }).throwOnError();
    const code = async (personId: string, workspaceId: string) => (await startSlackLink({ personId, workspaceId, role: "member" })).code;
    await linkSlackByCode(bot, s.user, await code(s.ann, s.ids[0]));
    // Proven in another Workspace of the Organisation: the account link moves, one per Slack user.
    await linkSlackByCode(bot, s.user, await code(ben, s.ids[1]));
    expect(await owner(s.team, s.user)).toEqual([ben]);
    await unlinkSlack(actor(ben));
    expect(await receiveSlackCommand(s.form(""))).toMatchObject({ outcome: "not_linked" });
  });

  it("tells a person who lost their Slack user from a Workspace they are in, never naming one they are not in", async () => {
    const { s, bot } = await unlinked(["Club", "Secret Vault"], [0]);
    const code = async (personId: string, workspaceId: string) => (await startSlackLink({ personId, workspaceId, role: "member" })).code;
    await linkSlackByCode(bot, s.user, await code(s.ann, s.ids[0]));
    const ben = await s.first.person("member");
    await db().from("memberships").delete().eq("user_id", ben);
    await db().from("memberships").insert({ workspace_id: s.ids[1], user_id: ben, role: "member" }).throwOnError();
    expect(await linkSlackByCode(bot, s.user, await code(ben, s.ids[1]))).toBe("Secret Vault");
    const to = async (ws: string) => {
      const { data } = await db().from("deliveries").select("*").eq("workspace_id", ws).eq("recipient_id", s.ann);
      return opened("deliveries", ws, (data ?? []) as never[]) as unknown as Promise<{ subject: string; body: string }[]>;
    };
    expect(await to(s.ids[1])).toEqual([]);
    const lost = (await to(s.ids[0])).filter((m) => m.subject.includes("disconnected"));
    expect(lost).toHaveLength(1);
    expect(lost[0].body).toContain("Club");
    expect(lost[0].body).not.toContain("Secret Vault");
  });

  it("writes no account link once the link behind it has been disconnected", async () => {
    const { s, bot } = await unlinked(["Club"], [0]);
    await linkSlackByCode(bot, s.user, (await startSlackLink({ personId: s.ann, workspaceId: s.ids[0], role: "member" })).code);
    await unlinkSlack({ personId: s.ann, workspaceId: s.ids[0], role: "member" });
    expect(await keepSlackAccountLink(s.ids[0], { personId: s.ann, teamId: s.team, slackUserId: s.user, matchedBy: "code", email: null })).toBeNull();
    expect((await db().from("slack_account_links").select("person_id").eq("person_id", s.ann)).data).toEqual([]);
  });

  it("forgets an address match Slack no longer knows, and keeps a code link over a match", async () => {
    const { s, bot } = await unlinked();
    const email = `ann-${randomUUID()}@example.test`;
    await db().from("profiles").update({ email }).eq("id", s.ann).throwOnError();
    const found = slack.user(email, { team_id: s.team });
    await slackUserFor(bot, s.ann);
    // The address changes to one nobody on Slack has: the match and its account link go.
    await db().from("profiles").update({ email: `gone-${randomUUID()}@example.test` }).eq("id", s.ann).throwOnError();
    await slackUserFor(bot, s.ann);
    expect(await owner(s.team, found)).toEqual([]);
    await linkSlackByCode(bot, s.user, (await startSlackLink({ personId: s.ann, workspaceId: s.ids[0], role: "member" })).code);
    await db().from("profiles").update({ email }).eq("id", s.ann).throwOnError();
    await slackUserFor({ ...bot, workspaceId: s.ids[1] }, s.ann);
    expect(await owner(s.team, s.user)).toEqual([s.ann]);
    expect(await owner(s.team, found)).toEqual([]);
  });

  it("answers not linked after the disconnect link in the connection email", async () => {
    vi.stubEnv("ZIFFR_SMTP_URL", process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425");
    vi.stubEnv("ZIFFR_MAIL_FROM", "Ziffr <ziffr@example.test>");
    cleanups.push(async () => { vi.unstubAllEnvs(); });
    const { s, bot } = await unlinked();
    await linkSlackByCode(bot, s.user, (await startSlackLink({ personId: s.ann, workspaceId: s.ids[0], role: "member" })).code);
    expect(await receiveSlackCommand(s.form(""))).toMatchObject({ outcome: "listed" });
    const token = async () => {
      const { data } = await db().from("deliveries").select("*").eq("workspace_id", s.ids[0]).eq("recipient_id", s.ann);
      const mails = await opened("deliveries", s.ids[0], (data ?? []) as never[]) as unknown as { body: string }[];
      return new RegExp(`${DISCONNECT_PATH}(\\S+)$`, "m").exec(mails.map((m) => m.body).join("\n"))?.[1];
    };
    const link = await token();
    expect(link).toBeDefined();
    expect(await disconnectByLink(link!)).toMatchObject({ service: "slack" });
    expect(await receiveSlackCommand(s.form(""))).toMatchObject({ outcome: "not_linked" });
    expect(await owner(s.team, s.user)).toEqual([]);
  });
});
