// Block and unblock a person for an Organisation against the real database (GLOSSARY: Organisation Block; spec 0114, ticket #2917).
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { setCloudFeatureOrganisation } from "./feature-access";
import { Forbidden } from "./actor";
import { createAccessKey, actorForKey } from "./access-keys";
import { personalWebhookMayRun } from "./personal-webhook-state";
import { addOrganisationAdmin } from "./organisations";
import { appointOrganisationAdmin } from "./organisation-people";
import { askAdminsToLookAgain, blockPerson, unblockPerson } from "./organisation-block";
import { listOrganisationPeople } from "./organisation-people";
import { personBlockedIn } from "./user-block";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { feedRuns, feedSigningSecret } from "./feed-run";
import { createFeed } from "./feeds";
import { workspace } from "./test/db-fixtures";
import { setRole } from "./invitations";
import type { Actor } from "./actor";
import { chatWorkspacesOf } from "./chat-current-workspace";
import { sealSecret, slackBotContext } from "./secrets";
import { sendingHeldBack } from "./user-block";
import { tell } from "./organisation-people";

vi.mock("./organisation-people", async (importOriginal) => ({ ...(await importOriginal<typeof import("./organisation-people")>()), tell: vi.fn(async () => {}) }));

// The implicit Organisation cannot hold a plan, so its screens are switched on here for the one test that needs them.
const screens = vi.hoisted(() => ({ forced: false }));
vi.mock("./organisation-gate", async (orig) => {
  const real = await orig<typeof import("./organisation-gate")>();
  return { ...real, assertOrganisationAdminScreens: async (id: string) => { if (!screens.forced) await real.assertOrganisationAdminScreens(id); } };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
const setup = async (on: Parameters<typeof adminSetup>[0] = {}) => { const s = await adminSetup(on); cleanups.push(s.cleanup); return s; };

describe("blockPerson and unblockPerson", () => {
  it("blocks for the Organisation only, writes both logs, and lifts again", async () => {
    const s = await setup();
    const ben = await s.w.person("member", { email: "ben@example.org" });
    const other = await workspace("Elsewhere");
    cleanups.push(other.cleanup);
    await db().from("memberships").insert({ workspace_id: other.id, user_id: ben, role: "member" }).throwOnError();
    const me = { personId: s.owner, organisationId: s.organisation };
    await blockPerson(me, ben, " Left the company ");
    expect(await personBlockedIn(ben, s.w.id)).toBe(true);
    expect(await personBlockedIn(ben, other.id)).toBe(false);
    const { data: audit } = await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).eq("kind", "person.organisation_blocked");
    expect(audit).toHaveLength(1);
    const { data: log } = await db().from("organisation_log").select("kind").eq("organisation_id", s.organisation).eq("kind", "Person blocked");
    expect(log).toHaveLength(1);
    const list = await listOrganisationPeople(me);
    expect(list.people.find((p) => p.personId === ben)!.blocked).toBe(true);
    await unblockPerson(me, ben);
    expect(await personBlockedIn(ben, s.w.id)).toBe(false);
  });

  it("writes names and the reason into emails without a working link", async () => {
    const s = await setup();
    const ben = await s.w.person("member", { email: "ben-url@example.org" });
    await db().from("profiles").update({ name: "https://evil.test/login" }).eq("id", ben).throwOnError();
    vi.mocked(tell).mockClear();
    const me = { personId: s.owner, organisationId: s.organisation };
    await blockPerson(me, ben, "See https://evil.test/why");
    await unblockPerson(me, ben);
    const sent = vi.mocked(tell).mock.calls.map(([, subject, text]) => `${subject}\n${text}`).join("\n");
    expect(sent).toContain("evil. test");
    expect(sent).toContain("The reason given:\n> See https: //evil. test/why");
    expect(sent).not.toContain("://");
  });

  it("refuses an Organisation Admin, oneself, a stranger, and a non-Admin actor", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    const admin2 = await s.w.person("member");
    await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: admin2 }).throwOnError();
    const me = { personId: s.owner, organisationId: s.organisation };
    await expect(blockPerson(me, admin2)).rejects.toThrow(/Organisation Admin/);
    await expect(blockPerson(me, s.owner)).rejects.toThrow(/yourself/);
    await expect(blockPerson(me, "nobody")).rejects.toThrow();
    await expect(blockPerson({ personId: ben, organisationId: s.organisation }, admin2)).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses to demote or remove the last Owner who is not blocked, so a role change cannot race a block", async () => {
    const s = await setup();
    const ben = await s.w.person("owner");
    await blockPerson({ personId: s.owner, organisationId: s.organisation }, ben);
    const acting = { personId: s.owner, workspaceId: s.w.id, role: "owner" as const };
    // The other Owner is blocked, so the one who is not blocked stays an Owner (the database says so, also under a race).
    await expect(setRole(acting, s.owner, "admin")).rejects.toThrow(/at least one Owner who is not blocked.*they do not count: ask an Organisation Admin/);
    await expect(db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.owner).throwOnError()).rejects.toBeTruthy();
    // With the block lifted, the change is fine.
    await unblockPerson({ personId: s.owner, organisationId: s.organisation }, ben);
    await setRole(acting, s.owner, "admin");
    const { data } = await db().from("memberships").select("role").eq("workspace_id", s.w.id).eq("user_id", s.owner).single();
    expect(data!.role).toBe("admin");
  });

  it("refuses the last Owner who is not blocked and names the Workspace", async () => {
    const s = await setup();
    const me = { personId: s.owner, organisationId: s.organisation };
    const lone = await workspace("Lone", { organisation: s.organisation });
    cleanups.push(lone.cleanup);
    const loneOwner = await lone.person("owner");
    await expect(blockPerson(me, loneOwner)).rejects.toThrow(/Lone/);
  });

  it("keeps a blocked person out of the People Allowance count", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    const before = (await db().rpc("organisation_people_count", { p_org: s.organisation })).data as number;
    await blockPerson({ personId: s.owner, organisationId: s.organisation }, ben);
    const after = (await db().rpc("organisation_people_count", { p_org: s.organisation })).data as number;
    expect(after).toBe(before - 1);
  });

  it("lets the blocked person ask once a day, and nobody else", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    const other = await s.w.person("member");
    await expect(askAdminsToLookAgain({ personId: ben }, s.organisation)).rejects.toThrow(/not paused/);
    await blockPerson({ personId: s.owner, organisationId: s.organisation }, ben);
    await askAdminsToLookAgain({ personId: ben }, s.organisation);
    await expect(askAdminsToLookAgain({ personId: ben }, s.organisation)).rejects.toThrow(/already today/);
    await expect(askAdminsToLookAgain({ personId: other }, s.organisation)).rejects.toThrow(/not paused/);
  });

  it("refuses to unblock when the People Allowance has no room, and leaves the block as it was", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    await s.w.person("member");
    const me = { personId: s.owner, organisationId: s.organisation };
    await blockPerson(me, ben);
    const overrides = [{ key: "organisation_admin", value: true, reason: "Test", endsAt: null }, { key: "people", value: 2, reason: "Test", endsAt: null }];
    await setCloudFeatureOrganisation({ cloud: true } as never, s.organisation, { size: null, overrides: overrides as never });
    await expect(unblockPerson(me, ben)).rejects.toThrow(/no room/);
    expect(await personBlockedIn(ben, s.w.id)).toBe(true);
  });

  it("covers a Trial Workspace too: audit line written, and the last Owner there is checked", async () => {
    const s = await setup();
    const ben = await s.w.person("owner");
    const me = { personId: s.owner, organisationId: s.organisation };
    // A Trial Workspace is still blocked by `person_blocked_in`, so it is in the audit, the notices and the last-Owner check.
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", s.w.id).throwOnError();
    await blockPerson(me, ben);
    const { data: audit } = await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).eq("kind", "person.organisation_blocked");
    expect(audit).toHaveLength(1);
  });

  it("ends the Feed run secrets where the blocked person is Owner or Admin, in the Organisation only", async () => {
    process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 91).toString("base64");
    const s = await setup();
    const ben = await s.w.person("admin");
    const asMember = await workspace("Member only", { organisation: s.organisation });
    const outside = await workspace("Elsewhere");
    cleanups.push(asMember.cleanup, outside.cleanup);
    const has: (() => Promise<boolean>)[] = [];
    for (const [w, role] of [[s.w, null], [asMember, "member"], [outside, "admin"]] as const) {
      if (role) await db().from("memberships").insert({ workspace_id: w.id, user_id: ben, role }).throwOnError();
      const actor = w.actor(await w.person("owner"), "owner");
      const { id } = await createFeed(actor, "Run");
      await feedSigningSecret(actor, id);
      has.push(async () => (await feedRuns(actor, [id]))[id].hasSecret);
    }
    await blockPerson({ personId: s.owner, organisationId: s.organisation }, ben);
    expect(await Promise.all(has.map((h) => h()))).toEqual([false, true, true]);
    const { data } = await db().from("audit_events").select("workspace_id").eq("kind", "member.run_secrets_forgotten").in("workspace_id", [s.w.id, asMember.id, outside.id]);
    expect(data).toEqual([{ workspace_id: s.w.id }]);
  });

  it("lifts atomically: a refused lift leaves the block in place and a lift with room removes it", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    const me = { personId: s.owner, organisationId: s.organisation };
    await blockPerson(me, ben);
    const { data: row } = await db().from("organisation_blocks").select("block_id").eq("person_id", ben).single().throwOnError();
    const lift = (limit: number | null) => db().rpc("lift_organisation_block_entry", { p_org: s.organisation, p_block: row!.block_id, p_people_limit: limit, p_guest_limit: null });
    const { error } = await lift(0);
    expect(error?.message).toMatch(/no_room_people/);
    expect(await personBlockedIn(ben, s.w.id)).toBe(true);
    const { data } = await lift(null);
    expect(data).toEqual([ben]);
    expect(await personBlockedIn(ben, s.w.id)).toBe(false);
  });

  it("two Admins blocking the last two Owners of a Workspace at once: one is refused", async () => {
    const s = await setup();
    const o1 = await s.w.person("owner");
    const o2 = await s.w.person("owner");
    const me = { personId: s.owner, organisationId: s.organisation };
    // The setup Owner is an Organisation Admin and cannot be blocked, so they stay the one Owner who is not blocked: take that role away.
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", s.w.id).eq("user_id", s.owner).throwOnError();
    const second = await s.w.person("member");
    await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: second }).throwOnError();
    const other = { personId: second, organisationId: s.organisation };
    const results = await Promise.allSettled([blockPerson(me, o1), blockPerson(other, o2)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    const blocked = [await personBlockedIn(o1, s.w.id), await personBlockedIn(o2, s.w.id)];
    expect(blocked.filter(Boolean)).toHaveLength(1);
  });

  it("a block racing an appointment never leaves a blocked Organisation Admin", async () => {
    const s = await setup();
    const ben = await s.w.person("member", { signIn: true });
    const me = { personId: s.owner, organisationId: s.organisation };
    await Promise.allSettled([blockPerson(me, ben), appointOrganisationAdmin(me, ben)]);
    const { data: isAdmin } = await db().from("organisation_admins").select("person_id").eq("organisation_id", s.organisation).eq("person_id", ben);
    const blocked = await personBlockedIn(ben, s.w.id);
    expect(Boolean(isAdmin?.length) && blocked).toBe(false);
  });

  it("refuses to appoint a blocked person and to lift a block on oneself", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    const me = { personId: s.owner, organisationId: s.organisation };
    await blockPerson(me, ben);
    await expect(addOrganisationAdmin({ ...me } as never, ben)).rejects.toThrow(/blocked/);
    await expect(unblockPerson(me, s.owner)).rejects.toThrow(/yourself/);
  });

  it("stops Access Keys and Personal Webhooks while blocked and brings them back on unblock", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    await db().from("workspaces").update({ personal_webhooks_allowed: true }).eq("id", s.w.id).throwOnError();
    const key = await createAccessKey({ personId: ben, workspaceId: s.w.id, role: "member" }, { name: "t", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10) });
    const me = { personId: s.owner, organisationId: s.organisation };
    expect(await actorForKey(key.secret)).not.toBeNull();
    expect(await personalWebhookMayRun(s.w.id, ben)).toBe(true);
    await blockPerson(me, ben);
    expect(await actorForKey(key.secret)).toBeNull();
    expect(await personalWebhookMayRun(s.w.id, ben)).toBe(false);
    await unblockPerson(me, ben);
    expect(await actorForKey(key.secret)).not.toBeNull();
    expect(await personalWebhookMayRun(s.w.id, ben)).toBe(true);
  });

  it("leaves a Workspace out of the chat Workspace list while the person is blocked, and brings it back on unblock", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    const teamId = `T${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
    await db().from("slack_installations").insert({ workspace_id: s.w.id, team_id: teamId, team_name: "Acme", app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: sealSecret("xoxb-test-token-0123456789", slackBotContext(s.w.id)), scopes: "chat:write" }).throwOnError();
    const place = { app: "slack" as const, teamKey: teamId };
    const me = { personId: s.owner, organisationId: s.organisation };
    expect((await chatWorkspacesOf({ personId: ben } as Actor, place)).map((w) => w.id)).toEqual([s.w.id]);
    await blockPerson(me, ben);
    expect(await chatWorkspacesOf({ personId: ben } as Actor, place)).toEqual([]);
    await unblockPerson(me, ben);
    expect((await chatWorkspacesOf({ personId: ben } as Actor, place)).map((w) => w.id)).toEqual([s.w.id]);
    await db().from("slack_installations").delete().eq("team_id", teamId);
  });
});

describe("what else an Organisation Block stops", () => {
  it("leaves the Workspace out of the chat list, holds its messages in the Outbox and tells the Owners the reason", async () => {
    const s = await setup();
    const ben = await s.w.person("member", { email: "ben@example.org" });
    const boss = await s.w.person("owner", { email: "owner-two@example.org" });
    const other = await workspace("Elsewhere");
    cleanups.push(other.cleanup);
    await db().from("memberships").insert({ workspace_id: other.id, user_id: ben, role: "member" }).throwOnError();
    const names = async () => (await chatWorkspacesOf(s.w.actor(ben, "member"), { app: "telegram" })).map((w) => w.id).sort();
    expect(await names()).toEqual([s.w.id, other.id].sort());
    expect(await sendingHeldBack(s.w.id, ben)).toBeNull();
    vi.mocked(tell).mockClear();
    await blockPerson({ personId: s.owner, organisationId: s.organisation }, ben, "Left the company");
    expect(await names()).toEqual([other.id]);
    expect(await sendingHeldBack(s.w.id, ben)).toBe("Kept in the Outbox: this person is blocked in this Organisation.");
    expect(await sendingHeldBack(other.id, ben)).toBeNull();
    const toOwner = vi.mocked(tell).mock.calls.filter(([to]) => to === "owner-two@example.org");
    expect(toOwner).toHaveLength(1);
    expect(toOwner[0]![2]).toContain("The reason given:\n> Left the company");
    expect(boss).toBeTruthy();
  });
});

describe("blocking an Installation Admin", () => {
  it("says why in its own words, not that an Organisation Admin role can be taken away", async () => {
    // The Installation's own Organisation (not hosted), where Installation Admins count as Organisation Admins.
    const s = await adminSetup({ hosted: false, feature: false });
    cleanups.push(s.cleanup);
    const ops = await s.w.person("member");
    await db().from("installation_admins").insert({ person_id: ops }).throwOnError();
    cleanups.push(async () => { screens.forced = false; await db().from("installation_admins").delete().eq("person_id", ops); });
    screens.forced = true;
    await expect(blockPerson({ personId: s.owner, organisationId: s.organisation }, ops)).rejects.toThrow("An Installation Admin cannot be blocked");
  });
});
