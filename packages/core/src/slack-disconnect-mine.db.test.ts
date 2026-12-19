import { Forbidden } from "./actor";
// "Disconnect my Slack account" (GLOSSARY: Chat Connection; spec 0007, spec 0095), against the database and a fake Slack:
// a person ends their own link and only that, and the match by email address does not bring it back.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { auditLog } from "./audit-log";
import { db } from "./db";
import { finishSlackInstall, slackBot, startSlackInstall } from "./slack-connection";
import { linkSlackByCode, mySlackLink, slackUserFor, startSlackLink, unlinkSlack } from "./slack-people";
import { linkSlackAccount, mySlackAccountLink } from "./slack-organisation";
import type { Actor } from "./actor";
import { fakeSlack } from "./test/fake-slack";
import { hostedInstallation, organisationIdOf, workspace } from "./test/db-fixtures";

let slack: Awaited<ReturnType<typeof fakeSlack>>;
beforeAll(async () => { slack = await fakeSlack(); });
afterAll(async () => { await slack.stop(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const mail = (who: string) => `${who}-${Math.random().toString(36).slice(2, 8)}@example.test`;
const stateOf = (url: string) => new URL(url).searchParams.get("state")!;
async function connect(actor: Actor) { slack.newTeam(); return finishSlackInstall(actor, { code: "code-1234567890", state: stateOf(await startSlackInstall(actor)) }); }

/** A connected Workspace with an Owner, and two members each linked with a code. */
async function setting(role: "member" | "guest" = "member") {
  const w = await workspace(); cleanups.push(w.cleanup);
  await connect(w.actor(await w.person("owner")));
  const bot = (await slackBot(w.id))!;
  const ann = await w.person(role, { email: mail("ann") });
  const ben = await w.person("member", { email: mail("ben") });
  const link = async (p: string, user: string) => { const { code } = await startSlackLink(w.actor(p, role === "guest" && p === ann ? "guest" : "member")); await linkSlackByCode(bot, user, `link ${code}`); };
  await link(ann, "UANN"); await link(ben, "UBEN");
  return { w, bot, ann, ben, act: w.actor(ann, role) };
}

describe("Disconnect my Slack account", () => {
  it("ends only the person's own link, clears what waits and what Ask Ziffr kept, and is harmless twice", async () => {
    const s = await setting();
    await startSlackLink(s.act);
    await db().from("ask_dialog_turns").insert({ id: randomUUID(), workspace_id: s.w.id, person_id: s.ann, app: "slack", words: "x", delete_after: new Date(Date.now() + 3600_000).toISOString() }).throwOnError();
    await db().from("ask_dialog_turns").insert({ id: randomUUID(), workspace_id: s.w.id, person_id: s.ben, app: "slack", words: "x", delete_after: new Date(Date.now() + 3600_000).toISOString() }).throwOnError();
    await unlinkSlack(s.act);
    expect(await mySlackLink(s.act)).toBeNull();
    expect(await mySlackLink(s.w.actor(s.ben, "member"))).toBe("code");
    expect((await db().from("slack_link_codes").select("person_id").eq("workspace_id", s.w.id).eq("person_id", s.ann)).data).toEqual([]);
    expect((await db().from("ask_dialog_turns").select("person_id").eq("workspace_id", s.w.id)).data).toEqual([{ person_id: s.ben }]);
    // The Slack connection itself stands.
    expect(await slackBot(s.w.id)).not.toBeNull();
    await unlinkSlack(s.act);
    const events = (await auditLog(s.w.actor(s.ann, "owner"), { kind: "slack.account_left" })).events;
    expect(events).toHaveLength(1);
  });

  it("is not undone by the match on the email address, until the person links an account themselves", async () => {
    const s = await setting();
    slack.user((await db().from("profiles").select("email").eq("id", s.ann).maybeSingle()).data?.email ?? "", { id: "UANNMAIL" });
    await unlinkSlack(s.act);
    expect((await slackUserFor(s.bot, s.ann)).userId).toBeNull();
    expect(await mySlackLink(s.act)).toBeNull();
    const { code } = await startSlackLink(s.act);
    await linkSlackByCode(s.bot, "UANN2", `link ${code}`);
    expect(await slackUserFor(s.bot, s.ann)).toEqual({ userId: "UANN2", by: "code" });
    // A stop once cleared lets the address find them again after a later disconnect-free link is removed by hand.
    expect((await db().from("slack_auto_link_stops").select("person_id").eq("workspace_id", s.w.id)).data).toEqual([]);
  });

  it("refuses a match by address in the database itself while the stop stands, and an old match is not honoured", async () => {
    const s = await setting();
    await unlinkSlack(s.act);
    const row = { workspace_id: s.w.id, person_id: s.ann, team_id: s.bot.teamId, slack_user_id: "UANNEMAIL", matched_by: "email", email: "x@example.test" };
    expect((await db().from("slack_links").insert(row)).error?.code).toBe("ZF001");
    // A code link is the person's own and is let through.
    expect((await db().from("slack_links").insert({ ...row, matched_by: "code", email: null })).error).toBeNull();
  });

  it("does not fail in a Practice Workspace, where no stop row can be written", async () => {
    const s = await setting();
    // A Practice Workspace is fixed when it is made, so one is made here with a code link in it.
    const pw = randomUUID();
    await db().from("workspaces").insert({ id: pw, name: "Practice", practice_for: s.ben }).throwOnError();
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", pw); });
    await unlinkSlack({ ...s.act, workspaceId: pw });
    // (A Practice Workspace refuses links too, so there is nothing to delete; the disconnect must still not fail on the stop row.)
    expect((await db().from("slack_auto_link_stops").select("person_id").eq("workspace_id", pw)).data).toEqual([]);
  });

  it("refuses an Access Key, and in an implicit Organisation ends this Workspace's team link and leaves other teams' account links alone", async () => {
    const s = await setting();
    await expect(unlinkSlack({ ...s.act, viaKey: true, viaKeyName: "k" } as typeof s.act)).rejects.toBeInstanceOf(Forbidden);
    const { data: w } = await db().from("workspaces").select("organisation_id").eq("id", s.w.id).single();
    await db().from("slack_account_links").insert({ organisation_id: w!.organisation_id, person_id: s.ann, team_id: "TOTHER1", slack_user_id: "UOTHER1", matched_by: "code" }).throwOnError();
    await db().from("slack_account_links").insert({ organisation_id: w!.organisation_id, person_id: s.ann, team_id: s.bot.teamId, slack_user_id: "UANNACC", matched_by: "code" }).throwOnError();
    await unlinkSlack(s.act);
    expect((await db().from("slack_account_links").select("team_id").eq("person_id", s.ann)).data).toEqual([{ team_id: "TOTHER1" }]);
  });

  it("keeps the stop when no link is made, and ends it when one is", async () => {
    const s = await setting();
    await unlinkSlack(s.act);
    // A link that does not happen leaves the stop standing; a real one ends it (only after the link stands).
    expect(await linkSlackByCode(s.bot, "UANN", "link 000000")).toBeNull();
    expect((await db().from("slack_auto_link_stops").select("person_id").eq("workspace_id", s.w.id).eq("person_id", s.ann)).data).toHaveLength(1);
    const { code } = await startSlackLink(s.act);
    expect(await linkSlackByCode(s.bot, "UANN", `link ${code}`)).not.toBeNull();
    expect((await db().from("slack_auto_link_stops").select("person_id").eq("person_id", s.ann)).data).toEqual([]);
  });

  it("works for a Guest, and a pending Chat Proposal of that Slack account is ended", async () => {
    const s = await setting("guest");
    const id = randomUUID();
    await db().from("chat_proposals").insert({ id, workspace_id: s.w.id, person_id: s.ann, app: "slack", conversation_id: "D1", source_message_id: "m1", kind: "record_values", args: "x", before: "x", args_hash: "h", state: "preparing", reserved_day: new Date().toISOString().slice(0, 10) }).throwOnError();
    await db().from("chat_proposals").update({ state: "open" }).eq("id", id).throwOnError();
    await unlinkSlack(s.act);
    expect((await db().from("chat_proposals").select("state").eq("id", id).maybeSingle()).data?.state).toBe("expired");
    expect(await mySlackLink(s.act)).toBeNull();
  });
});

describe("Disconnect my Slack account in an Organisation", () => {
  let unhost: () => Promise<void>;
  beforeAll(async () => { unhost = await hostedInstallation(); });
  afterAll(async () => { await unhost(); });
  it("ends the person's own Organisation link and not another person's", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const org = await organisationIdOf(w.id);
    const team = `T${randomUUID().replace(/[^0-9a-f]/g, "").slice(0, 9).toUpperCase()}`;
    await db().from("slack_installations").insert({ workspace_id: w.id, team_id: team, team_name: "Acme", app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: "x".repeat(30) }).throwOnError();
    cleanups.push(async () => { await db().from("slack_installations").delete().eq("workspace_id", w.id); });
    const ann = await w.person("member"), ben = await w.person("member");
    await linkSlackAccount(w.actor(ann, "member"), { organisationId: org, teamId: team, slackUserId: "UANNORG", matchedBy: "code" });
    await linkSlackAccount(w.actor(ben, "member"), { organisationId: org, teamId: team, slackUserId: "UBENORG", matchedBy: "code" });
    // A second Workspace of the Organisation the person belongs to, with its own link.
    const second = randomUUID();
    await db().from("workspaces").insert({ id: second, name: "Second", organisation_id: org }).throwOnError();
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", second); });
    await db().from("memberships").insert({ workspace_id: second, user_id: ann, role: "member" }).throwOnError();
    await db().from("slack_links").insert({ workspace_id: second, person_id: ann, team_id: team, slack_user_id: "UANNORG", matched_by: "code" }).throwOnError();
    await db().from("slack_links").insert({ workspace_id: second, person_id: ben, team_id: team, slack_user_id: "UBENORG", matched_by: "code" }).throwOnError();
    await unlinkSlack(w.actor(ann, "member"));
    // Every Workspace of the Organisation the person belongs to: links gone and stops set, in one step; Ben's stay.
    expect((await db().from("slack_links").select("workspace_id, person_id").eq("person_id", ann)).data).toEqual([]);
    expect((await db().from("slack_links").select("workspace_id").eq("person_id", ben)).data).toHaveLength(1);
    expect((await db().from("slack_auto_link_stops").select("workspace_id").eq("person_id", ann)).data).toHaveLength(2);
    expect(await mySlackAccountLink(w.actor(ann, "member"), org, team)).toBeNull();
    expect(await mySlackAccountLink(w.actor(ben, "member"), org, team)).not.toBeNull();
    expect(await linkSlackAccount(w.actor(ann, "member"), { organisationId: org, teamId: team, slackUserId: "UANNORG", matchedBy: "email", email: "ann@example.test" })).toBe("stopped");
    expect(await linkSlackAccount(w.actor(ann, "member"), { organisationId: org, teamId: team, slackUserId: "UANNORG", matchedBy: "code" })).toBe("linked");
  });
});
