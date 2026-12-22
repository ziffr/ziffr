// An Organisation Admin connects Slack, each Workspace switches it on (spec 0112, ticket 3), against the database and a
// fake Slack. Who may connect, that a second Workspace of the Organisation enables instead of hearing "elsewhere", the
// Workspace switch, one Organisation per Slack team, the end of it all on disconnect, and the list of Workspaces.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden, type Actor } from "./actor";
import { chatWorkspacesOf } from "./chat-current-workspace";
import { db } from "./db";
import { sealSecret, slackBotContext, slackOrganisationContext } from "./secrets";
import { handOverOrganisationSlackResult, revokePracticeSlack, handOverOrganisationSlack, endOrganisationSlackAfter, disconnectSlack, finishSlackInstallNamed, slackBot, slackBotOfTeam, slackConnection, slackWorkspacesOfBot, startSlackInstall, useSlackHere } from "./slack-connection";
import { slackSends } from "./slack-send";
import { fakeSlack } from "./test/fake-slack";
import { hostedInstallation, organisationIdOf, workspace } from "./test/db-fixtures";

const saved = process.env.ZIFFR_SECRETS_KEY;
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 77).toString("base64"); });
afterAll(() => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved; });
let unhost: () => Promise<void>;
let slack: Awaited<ReturnType<typeof fakeSlack>>;
beforeAll(async () => { unhost = await hostedInstallation(); slack = await fakeSlack(); });
afterAll(async () => { await slack.stop(); await unhost(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const stateOf = (url: string) => new URL(url).searchParams.get("state")!;
async function ws(name = "Test") { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
/** A second Workspace in the Organisation of `of`. */
async function sibling(of: string, name: string) {
  const id = randomUUID();
  await db().from("workspaces").insert({ id, name, organisation_id: await organisationIdOf(of) }).throwOnError();
  cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); });
  return id;
}
const join = async (workspaceId: string, personId: string, role: "owner" | "admin" | "member" | "guest") => { await db().from("memberships").insert({ workspace_id: workspaceId, user_id: personId, role }).throwOnError(); };
const asActor = (workspaceId: string, personId: string, role: Actor["role"]): Actor => ({ personId, workspaceId, role } as Actor);
async function admin(organisationId: string, personId: string) { // A hosted Workspace's Owner is made its Organisation's Admin already; this only makes sure.
  await db().from("organisation_admins").upsert({ organisation_id: organisationId, person_id: personId }).throwOnError(); }
/** Runs "Add to Slack" to the end as `actor` for the team the fake Slack answers with now. */
const addToSlack = async (actor: Actor) => finishSlackInstallNamed(actor, { code: "code-1234567890", state: stateOf(await startSlackInstall(actor)) });

describe("an Organisation Admin connects, each Workspace switches it on", () => {
  it("lets only an Organisation Admin connect, stores the install under the Organisation, and starts with the Workspace it was made in", async () => {
    const a = await ws(); const sara = await a.person("owner");
    const ada = await a.person("admin");
    await expect(startSlackInstall(a.actor(ada, "admin"))).rejects.toBeInstanceOf(Forbidden);
    const org = await organisationIdOf(a.id);
    await admin(org, sara);
    slack.newTeam();
    expect((await addToSlack(a.actor(sara))).outcome).toBe("connected");
    const row = (await db().from("slack_installations").select("organisation_id, token_sealed_by, bot_token").eq("workspace_id", a.id).single()).data!;
    expect(row).toMatchObject({ organisation_id: org, token_sealed_by: "organisation" });
    expect(row.bot_token).not.toContain("xoxb-");
    expect((await slackBot(a.id))?.token).toBe(slack.install.access_token);
    expect(await slackSends(a.id)).toBe(true);
    // The view names the Organisation's team and the counts, never the token.
    const view = await slackConnection(a.actor(sara));
    expect(view).toMatchObject({ canManage: false, team: { name: "Acme" }, organisation: { canConnect: true, usedHere: true, using: 1, of: 1, usingNames: [expect.any(String)] } });
    expect(JSON.stringify(view)).not.toContain("xoxb");
  });

  it("makes a second Workspace of the Organisation enable Slack instead of answering 'elsewhere', and nobody else may connect", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    const b = await sibling(a.id, "Second"); await join(b, sara, "owner");
    const bob = (await a.person("member")); await join(b, bob, "admin");
    slack.newTeam();
    expect((await addToSlack(a.actor(sara))).outcome).toBe("connected");
    // Off in the second Workspace until its Owner or Admin switches it on.
    expect(await slackBot(b)).toBeNull();
    expect(await slackSends(b)).toBe(false);
    const again = await addToSlack(asActor(b, sara, "owner"));
    expect(again.outcome).toBe("enabled");
    expect(again.holder).toBeUndefined();
    expect(again.organisation).toBeUndefined();
    expect((await db().from("slack_installations").select("workspace_id").eq("organisation_id", await organisationIdOf(a.id)).is("revoked_at", null)).data).toHaveLength(1);
    expect((await slackBot(b))?.workspaceId).toBe(b);
    // A Workspace Admin who is no Organisation Admin may not connect, only switch.
    await expect(startSlackInstall(asActor(b, bob, "admin"))).rejects.toBeInstanceOf(Forbidden);
    const seen = await slackConnection(asActor(b, bob, "admin"));
    expect(seen.organisation).toMatchObject({ canConnect: false, canSwitch: true, usedHere: true, using: 2, of: 2, usingNames: null });
  });

  it("refuses another Slack team in the same Organisation, and the same team in another Organisation", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    slack.newTeam();
    await addToSlack(a.actor(sara));
    const held = slack.install.team.id;
    // Another team of the same Organisation: refused, the new token revoked.
    slack.newTeam();
    expect((await addToSlack(a.actor(sara))).outcome).toBe("other_team");
    expect(slack.of("auth.revoke").length).toBeGreaterThan(0);
    // The same team in another Organisation: "elsewhere", by the database too (one hosted Organisation per active team).
    const c = await ws(); const carl = await c.person("owner"); await admin(await organisationIdOf(c.id), carl);
    slack.install.team.id = held;
    expect((await addToSlack(c.actor(carl))).outcome).toBe("elsewhere");
    const insert = await db().from("slack_installations").insert({ workspace_id: c.id, team_id: held, team_name: "Acme", app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: sealSecret("xoxb-test-token-0123456789", slackBotContext(c.id)), scopes: "chat:write" });
    expect(insert.error?.code).toBe("23505");
  });

  it("lets a Workspace Owner or Admin, nobody else, switch it on and off, and forgets who was found when off", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    const b = await sibling(a.id, "Second");
    const olga = await a.person("owner"); await join(b, olga, "owner");
    const mia = await a.person("member"); await join(b, mia, "member");
    // Nothing to switch on before the Organisation connected Slack.
    await expect(useSlackHere(asActor(b, olga, "owner"), true)).rejects.toBeInstanceOf(Forbidden);
    slack.newTeam();
    await addToSlack(a.actor(sara));
    await expect(useSlackHere(asActor(b, mia, "member"), true)).rejects.toBeInstanceOf(Forbidden);
    await useSlackHere(asActor(b, olga, "owner"), true);
    expect(await slackBot(b)).not.toBeNull();
    await db().from("slack_links").insert({ workspace_id: b, person_id: mia, team_id: slack.install.team.id, slack_user_id: "UAAAAAAAAA", matched_by: "code" });
    await useSlackHere(asActor(b, olga, "owner"), false);
    expect(await slackBot(b)).toBeNull();
    expect((await db().from("slack_links").select("person_id").eq("workspace_id", b)).data).toEqual([]);
    // The installing Workspace and the events still work for the Workspaces that use it.
    const bot = (await slackBotOfTeam(slack.install.team.id))!;
    expect(await slackWorkspacesOfBot(bot)).toEqual([a.id]);
  });

  it("ends Slack for every Workspace when the Organisation Admin disconnects, and nobody else may", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    const b = await sibling(a.id, "Second"); await join(b, sara, "owner");
    slack.newTeam();
    await addToSlack(a.actor(sara)); await addToSlack(asActor(b, sara, "owner"));
    const other = await a.person("admin");
    await expect(disconnectSlack(a.actor(other, "admin"))).rejects.toBeInstanceOf(Forbidden);
    await disconnectSlack(a.actor(sara));
    expect((await db().from("slack_installations").select("revoked_at").eq("workspace_id", a.id).single()).data!.revoked_at).not.toBeNull();
    expect(await slackBot(a.id)).toBeNull();
    expect(await slackBot(b)).toBeNull();
    expect((await db().from("workspaces").select("slack_used_at").in("id", [a.id, b])).data!.every((w) => w.slack_used_at === null)).toBe(true);
    // Written into each Workspace's Audit Log as an Organisation action.
    expect((await db().from("audit_events").select("id").eq("workspace_id", b).eq("kind", "slack.disconnected")).data?.length).toBe(1);
  });

  it("lists in /workspace only the Workspaces that use Slack", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    const b = await sibling(a.id, "Second"); await join(b, sara, "member");
    slack.newTeam();
    await addToSlack(a.actor(sara));
    const place = { app: "slack" as const, teamKey: slack.install.team.id };
    expect((await chatWorkspacesOf({ personId: sara } as Actor, place)).map((w) => w.id)).toEqual([a.id]);
    await useSlackHere(asActor(b, sara, "member"), true).catch(() => undefined);
    await db().from("memberships").update({ role: "owner" }).eq("workspace_id", b).eq("user_id", sara);
    await useSlackHere(asActor(b, sara, "owner"), true);
    expect((await chatWorkspacesOf({ personId: sara } as Actor, place)).map((w) => w.id).sort()).toEqual([a.id, b].sort());
  });

  it("moves the install to another Workspace that uses Slack when the holder goes, and ends it (token revoked) where there is none", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    const b = await sibling(a.id, "Second"); await join(b, sara, "owner");
    slack.newTeam();
    await addToSlack(a.actor(sara));
    // Nobody else uses Slack yet: the install stays and is returned to be ended.
    const held = await handOverOrganisationSlack(a.id);
    expect(held?.bot?.token).toBe(slack.install.access_token);
    await useSlackHere(asActor(b, sara, "owner"), true);
    expect(await handOverOrganisationSlack(a.id)).toBeNull();
    const row = (await db().from("slack_installations").select("workspace_id, revoked_at").eq("organisation_id", await organisationIdOf(a.id)).single()).data!;
    expect(row).toMatchObject({ workspace_id: b, revoked_at: null });
    expect((await slackBot(b))?.token).toBe(slack.install.access_token);
    // Now b holds it alone: ending revokes the token at Slack and switches everything off.
    await useSlackHere(a.actor(sara), false);
    const before = slack.of("auth.revoke").length;
    await endOrganisationSlackAfter(await handOverOrganisationSlack(b));
    expect(slack.of("auth.revoke").length).toBe(before + 1);
    expect((await db().from("slack_installations").select("revoked_at").eq("workspace_id", b).single()).data!.revoked_at).not.toBeNull();
    expect(await slackBot(b)).toBeNull();
  });

  it("a Practice Workspace that holds the Organisation's install hands it to another Workspace that uses Slack, and revokes it only where none does", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    const b = await sibling(a.id, "Second"); await join(b, sara, "owner");
    slack.newTeam();
    await addToSlack(a.actor(sara));
    await useSlackHere(asActor(b, sara, "owner"), true);
    const before = slack.of("auth.revoke").length;
    await revokePracticeSlack(a.id);
    expect(slack.of("auth.revoke").length).toBe(before);
    expect((await db().from("slack_installations").select("workspace_id, revoked_at").eq("organisation_id", await organisationIdOf(a.id)).single()).data).toMatchObject({ workspace_id: b, revoked_at: null });
    // Nobody else uses it: now the token is cut at Slack.
    const c = await ws(); const cs = await c.person("owner"); await admin(await organisationIdOf(c.id), cs);
    slack.newTeam();
    await addToSlack(c.actor(cs));
    const mid = slack.of("auth.revoke").length;
    await revokePracticeSlack(c.id);
    expect(slack.of("auth.revoke").length).toBe(mid + 1);
  });

  it("tells the hand-over outcomes apart", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    const b = await sibling(a.id, "Second"); await join(b, sara, "owner");
    expect((await handOverOrganisationSlackResult(a.id)).result).toBe("nothing held");
    slack.newTeam();
    await addToSlack(a.actor(sara));
    expect((await handOverOrganisationSlackResult(b)).result).toBe("nothing held");
    expect((await handOverOrganisationSlackResult(a.id)).result).toBe("left in place");
    await useSlackHere(asActor(b, sara, "owner"), true);
    expect((await handOverOrganisationSlackResult(a.id)).result).toBe("moved");
    // b now holds it and a is told "nothing held".
    expect((await handOverOrganisationSlackResult(a.id)).result).toBe("nothing held");
  });

  it("moves the install to a Workspace that still has an old revoked install row, and keeps Slack there", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    const b = await sibling(a.id, "Second"); await join(b, sara, "owner");
    slack.newTeam();
    await addToSlack(a.actor(sara));
    await useSlackHere(asActor(b, sara, "owner"), true);
    // An old, revoked row of b (as a disconnect leaves it).
    await db().from("slack_installations").insert({ workspace_id: b, team_id: "TOLD123", team_name: "Old", app_id: "AOLD123", bot_user_id: "UOLD123", bot_token: "revoked-token-is-no-longer-kept", scopes: "", revoked_at: new Date().toISOString() }).throwOnError();
    expect(await handOverOrganisationSlack(a.id)).toBeNull();
    const rows = (await db().from("slack_installations").select("workspace_id, revoked_at").eq("organisation_id", await organisationIdOf(a.id))).data!;
    expect(rows).toEqual([expect.objectContaining({ workspace_id: b, revoked_at: null })]);
    expect((await slackBot(b))?.token).toBe(slack.install.access_token);
  });

  it("throws and leaves everything as it was when the move fails, never revoking the token", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    const b = await sibling(a.id, "Second"); await join(b, sara, "owner");
    slack.newTeam();
    await addToSlack(a.actor(sara));
    await useSlackHere(asActor(b, sara, "owner"), true);
    const real = db().rpc.bind(db());
    const client = db() as unknown as { rpc: unknown };
    const spy = vi.spyOn(client as { rpc: (...a: unknown[]) => unknown }, "rpc").mockImplementation(((fn: string, ...rest: unknown[]) => fn === "move_slack_install" ? Promise.resolve({ data: null, error: { message: "down" } }) : (real as (...a: unknown[]) => unknown)(fn, ...rest)) as never);
    const before = slack.of("auth.revoke").length;
    try { await expect(handOverOrganisationSlack(a.id)).rejects.toThrow(/could not be moved/); } finally { spy.mockRestore(); }
    expect(slack.of("auth.revoke").length).toBe(before);
    expect((await db().from("slack_installations").select("workspace_id, revoked_at").eq("workspace_id", a.id).single()).data!.revoked_at).toBeNull();
    expect((await db().from("workspaces").select("slack_used_at").eq("id", b).single()).data!.slack_used_at).not.toBeNull();
  });

  it("keeps a Workspace's switch off when the token is sealed again", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    slack.newTeam();
    await addToSlack(a.actor(sara));
    await useSlackHere(a.actor(sara), false);
    await db().from("slack_installations").update({ bot_token: sealSecret(slack.install.access_token, slackOrganisationContext(await organisationIdOf(a.id))) }).eq("workspace_id", a.id).throwOnError();
    expect((await db().from("workspaces").select("slack_used_at").eq("id", a.id).single()).data!.slack_used_at).toBeNull();
  });

  it("stores the new token when the Organisation Admin connects the same team again, leaving the switches as they were", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    const b = await sibling(a.id, "Second"); await join(b, sara, "owner");
    slack.newTeam();
    await addToSlack(a.actor(sara));
    const first = slack.install.access_token;
    const fresh = `xoxb-${randomUUID().replace(/-/g, "")}`;
    slack.install.access_token = fresh;
    expect((await addToSlack(a.actor(sara))).outcome).toBe("connected");
    expect((await slackBot(a.id))?.token).toBe(fresh);
    expect(first).not.toBe(fresh);
    expect(await slackBot(b)).toBeNull(); // b never switched it on
  });

  it("tells a Guest nothing of the Organisation", async () => {
    const a = await ws(); const sara = await a.person("owner"); await admin(await organisationIdOf(a.id), sara);
    const gus = await a.person("guest");
    slack.newTeam();
    await addToSlack(a.actor(sara));
    const view = await slackConnection(a.actor(gus, "guest"));
    expect(view.organisation).toBeNull();
    expect(JSON.stringify(view)).not.toContain("Acme");
  });
});
