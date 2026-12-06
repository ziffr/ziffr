// People Allowance against the real database (spec 0087 ticket 1c; GLOSSARY: People Allowance, Organisation, Guest): no limit refuses
// nothing; a full Organisation refuses a new person at every path that adds one (accepting an invitation, a Guest made a Member, a join
// request, inviting early) in plain words and the database guard holds on its own; a person counts once across Workspaces; Guests,
// Trial, Practice and cancelled Workspaces and the demo are not counted; lowering below the count removes nobody; a stale low stored
// value never refuses what the pushed value allows; a Cloud push rewrites the stored value and -1 means no limit, 0 none allowed.
import { hashToken } from "./link-token";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { eachOrganisationOnSize, setCloudFeatureOrganisation, setCloudFeatureSize } from "./feature-access";
import { acceptInvitation, createInviteLink, decideJoinRequest, inviteByEmail, setRole } from "./invitations";
import { assertPeopleRoom, PEOPLE_ALLOWANCE_CODE, PeopleAllowanceReached, refreshPeopleAllowance } from "./people-allowance";
import { DEMO_WORKSPACE_ID } from "./team";
import { hostedInstallation, organisationIdOf, workspace } from "./test/db-fixtures";

const KEY = "k".repeat(40);
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  delete process.env.ZIFFR_CLOUD_KEY;
  for (const c of cleanups.splice(0).reverse()) await c();
});

/** A hosted Workspace (its own Organisation) with an Owner, and a way to add Workspaces and people to the same Organisation. */
async function setup() {
  cleanups.push(await hostedInstallation());
  const w = await workspace("People");
  const owner = await w.person("owner");
  const org = await organisationIdOf(w.id);
  const extra: string[] = [];
  const addWorkspace = async (over: Record<string, unknown> = {}) => {
    const id = randomUUID();
    extra.push(id);
    await db().from("workspaces").insert({ id, name: "W2", organisation_id: org, ...over }).throwOnError();
    return id;
  };
  const profile = async (email?: string) => {
    const id = `t-${randomUUID()}`;
    await db().from("profiles").insert({ id, name: "P", role: "", color: "#000", email: email ?? null }).throwOnError();
    cleanups.push(async () => { await db().from("memberships").delete().eq("user_id", id); await db().from("join_requests").delete().eq("person_id", id); await db().from("profiles").delete().eq("id", id); });
    return id;
  };
  const join = (workspaceId: string, userId: string, role: string) => db().from("memberships").insert({ workspace_id: workspaceId, user_id: userId, role });
  cleanups.push(async () => {
    await db().from("invitations").delete().in("workspace_id", [w.id, ...extra]);
    await db().from("memberships").delete().in("workspace_id", extra);
    await db().from("workspaces").delete().in("id", extra);
    await w.cleanup();
    await db().from("feature_access_organisations").delete().eq("organisation_id", org);
  });
  return { w, owner, org, addWorkspace, profile, join };
}
/** Gives the Organisation an allowance the way production does: a Cloud push (the core resolves the allowance again before every
 * check, so writing the stored copy alone would be overwritten). */
async function push(org: string, value: number | null) {
  process.env.ZIFFR_CLOUD_KEY = KEY;
  await setCloudFeatureOrganisation({ cloud: true } as never, org, { size: null, overrides: value === null ? [] : [{ key: "people", value, reason: "Test", endsAt: null }] });
}
const stored = async (org: string) => (await db().from("organisations").select("people_allowance").eq("id", org).single()).data?.people_allowance as number | null;
const invite = async (workspaceId: string, role: string, createdBy: string, email: string | null = null) => {
  const token = `tok${randomUUID().replace(/-/g, "")}`;
  await db().from("invitations").insert({ workspace_id: workspaceId, token, role, email, created_by: createdBy, expires_at: new Date(Date.now() + 864e5).toISOString() }).throwOnError();
  return token;
};

describe("the People Allowance", () => {
  it("refuses nothing while the allowance is no limit", async () => {
    const s = await setup();
    for (let i = 0; i < 4; i++) expect((await s.join(s.w.id, await s.profile(), "member")).error).toBeNull();
    await assertPeopleRoom(s.org, { personId: await s.profile() });
  });

  it("the guard refuses a new person in a full Organisation with its own code, and counts a person once across Workspaces", async () => {
    const s = await setup();
    await push(s.org, 2); // the Owner and one more
    const b = await s.profile();
    expect((await s.join(s.w.id, b, "member")).error).toBeNull();
    const c = await s.profile();
    expect((await s.join(s.w.id, c, "member")).error?.code).toBe(PEOPLE_ALLOWANCE_CODE);
    // The same two people in a second Workspace of the Organisation take no further place.
    const w2 = await s.addWorkspace();
    expect((await s.join(w2, b, "admin")).error).toBeNull();
    expect((await s.join(w2, s.owner, "member")).error).toBeNull();
    expect((await db().rpc("organisation_people_count", { p_org: s.org })).data).toBe(2);
    expect((await s.join(w2, c, "member")).error?.code).toBe(PEOPLE_ALLOWANCE_CODE);
  });

  it("does not count Guests, Trial, Practice and cancelled Workspaces, or the demo", async () => {
    const s = await setup();
    await push(s.org, 1);
    expect((await s.join(s.w.id, await s.profile(), "guest")).error).toBeNull();
    const trial = await s.addWorkspace({ trial_ends_at: new Date(Date.now() + 864e5).toISOString() });
    const practice = await s.addWorkspace({ practice_for: `t-${randomUUID()}` });
    const closed = await s.addWorkspace({ trial_ends_at: new Date(Date.now() - 864e5).toISOString(), closed_because: "cancelled" });
    // A Practice Workspace holds only its one person (its own rule, ZF4P2), so nobody joins it; Trial and cancelled ones are not counted.
    expect(practice).toBeTruthy();
    for (const ws of [trial, closed]) expect((await s.join(ws, await s.profile(), "member")).error).toBeNull();
    expect((await db().rpc("organisation_people_count", { p_org: s.org })).data).toBe(1);
    // The demo is never a counted Workspace (its people live in the Installation's implicit Organisation).
    expect((await db().rpc("people_workspace_org", { p_workspace: DEMO_WORKSPACE_ID })).data).toBeNull();
  });

  it("a Guest made a Member is refused in a full Organisation, in plain words, and nobody is removed", async () => {
    const s = await setup();
    await push(s.org, 1);
    const g = await s.profile();
    await s.join(s.w.id, g, "guest");
    await expect(setRole(s.w.actor(s.owner), g, "member")).rejects.toThrow(/This Ziffr may hold 1 person and has 1\. Nobody is removed/);
    expect((await db().from("memberships").select("role").eq("workspace_id", s.w.id).eq("user_id", g).single()).data?.role).toBe("guest");
    // Role changes among counted people and to Guest take no place.
    await s.join(s.w.id, await s.profile(), "guest");
    await push(s.org, 2);
    await setRole(s.w.actor(s.owner), g, "admin");
    await setRole(s.w.actor(s.owner), g, "guest");
  });

  it("accepting an invitation is refused in a full Organisation and leaves it open; a Guest joins", async () => {
    const s = await setup();
    await push(s.org, 1);
    const a = await s.profile();
    const link = await invite(s.w.id, "member", s.owner);
    await expect(acceptInvitation({ personId: a, verifiedEmail: null }, link)).rejects.toBeInstanceOf(PeopleAllowanceReached);
    expect((await db().from("invitations").select("accepted_at").eq("token_hash", hashToken(link)).single()).data?.accepted_at).toBeNull();
    const email = `${randomUUID()}@invite.test`;
    const byMail = await invite(s.w.id, "member", s.owner, email);
    await expect(acceptInvitation({ personId: a, verifiedEmail: email }, byMail)).rejects.toBeInstanceOf(PeopleAllowanceReached);
    expect((await db().from("invitations").select("accepted_at").eq("token_hash", hashToken(byMail)).single()).data?.accepted_at).toBeNull();
    expect((await db().from("memberships").select("user_id").eq("workspace_id", s.w.id).eq("user_id", a)).data).toEqual([]);
    // A Guest joins.
    const guestLink = await invite(s.w.id, "guest", s.owner);
    await acceptInvitation({ personId: a, verifiedEmail: null }, guestLink);
    // With room it works.
    await push(s.org, 5);
    const b = await s.profile();
    await acceptInvitation({ personId: b, verifiedEmail: null }, await invite(s.w.id, "member", s.owner));
  });

  it("a join request that cannot be approved stays open", async () => {
    const s = await setup();
    await push(s.org, 1);
    const p = await s.profile();
    const { data } = await db().from("join_requests").insert({ workspace_id: s.w.id, person_id: p }).select("id").single();
    await expect(decideJoinRequest(s.w.actor(s.owner), data!.id as number, true)).rejects.toBeInstanceOf(PeopleAllowanceReached);
    expect((await db().from("join_requests").select("status").eq("id", data!.id).single()).data?.status).toBe("open");
    await push(s.org, 2);
    await decideJoinRequest(s.w.actor(s.owner), data!.id as number, true);
    expect((await db().from("memberships").select("role").eq("workspace_id", s.w.id).eq("user_id", p).single()).data?.role).toBe("member");
  });

  it("inviting refuses early in the words of the form, except a Guest or someone already counted", async () => {
    const s = await setup();
    await push(s.org, 1);
    await expect(inviteByEmail(s.w.actor(s.owner), { email: "new@invite.test", role: "member" }, undefined, false)).rejects.toThrow("No room for another person (1 of 1).");
    await expect(createInviteLink(s.w.actor(s.owner), "member")).rejects.toThrow("No room for another person (1 of 1).");
    await inviteByEmail(s.w.actor(s.owner), { email: "guest@invite.test", role: "guest" }, undefined, false);
    await createInviteLink(s.w.actor(s.owner), "guest");
    // The Owner's own address is already counted in the Organisation: inviting it to another Workspace takes no place.
    const ownerEmail = `${randomUUID()}@owner.test`;
    await db().from("profiles").update({ email: ownerEmail }).eq("id", s.owner);
    await inviteByEmail(s.w.actor(s.owner), { email: ownerEmail, role: "member" }, undefined, false);
  });

  it("the early refusal does not tell whether an address is in a Workspace the inviter cannot see", async () => {
    const s = await setup();
    const unseen = await s.addWorkspace();
    const email = `${randomUUID()}@unseen.test`;
    await s.join(unseen, await s.profile(email), "member");
    // A colleague of a Workspace the inviter is in (set up before the Organisation is full).
    const shared = await s.addWorkspace();
    const colleague = `${randomUUID()}@shared.test`;
    await s.join(shared, await s.profile(colleague), "member");
    await s.join(shared, s.owner, "member");
    await push(s.org, 3);
    const refusal = async (e: string) => inviteByEmail(s.w.actor(s.owner), { email: e, role: "member" }, undefined, false).then(() => "sent", (x: Error) => x.message);
    const stranger = await refusal(`${randomUUID()}@stranger.test`);
    expect(stranger).toBe("No room for another person (3 of 3).");
    expect(await refusal(email)).toBe(stranger);
    // A colleague of a Workspace the inviter is in is still let through.
    expect(await refusal(colleague)).toBe("sent");
  });

  it("a Size push reaches every Organisation on it, page by page, and rewrites only what changed", async () => {
    const s = await setup();
    const size = `sz${randomUUID().slice(0, 8)}`;
    process.env.ZIFFR_CLOUD_KEY = KEY;
    await setCloudFeatureSize({ cloud: true } as never, { size, values: { people: 3 } });
    await setCloudFeatureOrganisation({ cloud: true } as never, s.org, { size, overrides: [] });
    expect(await stored(s.org)).toBe(3);
    await setCloudFeatureSize({ cloud: true } as never, { size, values: { people: 7 } });
    expect(await stored(s.org)).toBe(7);
    const seen: string[] = [];
    await eachOrganisationOnSize(size, async (id) => { seen.push(id); }, 1);
    expect(seen).toEqual([s.org]);
  });

  it("lowering below the count removes nobody; only adding waits, and an already counted person may still move", async () => {
    const s = await setup();
    const [b, c] = [await s.profile(), await s.profile()];
    await s.join(s.w.id, b, "member");
    await s.join(s.w.id, c, "member");
    await push(s.org, 1);
    expect((await db().from("memberships").select("user_id").eq("workspace_id", s.w.id)).data).toHaveLength(3);
    await expect(assertPeopleRoom(s.org, { personId: await s.profile() })).rejects.toThrow(/may hold 1 person and has 3/);
    const w2 = await s.addWorkspace();
    expect((await s.join(w2, b, "member")).error).toBeNull();
    await expect(assertPeopleRoom(s.org, { personId: b })).resolves.toBeUndefined();
  });

  it("0 means nobody may be added and -1 means no limit, never a stored -1", async () => {
    const s = await setup();
    await push(s.org, 0);
    expect(await stored(s.org)).toBe(0);
    await expect(assertPeopleRoom(s.org, { personId: await s.profile() })).rejects.toBeInstanceOf(PeopleAllowanceReached);
    await push(s.org, -1);
    expect(await stored(s.org)).toBeNull();
    await assertPeopleRoom(s.org, { personId: await s.profile() });
  });

  it("never lets a stale low stored value refuse what the resolved allowance allows, and a push rewrites it", async () => {
    const s = await setup();
    await db().from("organisations").update({ people_allowance: 0 }).eq("id", s.org);
    expect(await refreshPeopleAllowance(s.org)).toBeNull();
    expect(await stored(s.org)).toBeNull();
    await push(s.org, 7);
    expect(await stored(s.org)).toBe(7);
    await push(s.org, null);
    expect(await stored(s.org)).toBeNull();
  });

  it("two people joining at once take only the last place", async () => {
    const s = await setup();
    await push(s.org, 2);
    const [b, c] = [await s.profile(), await s.profile()];
    const rs = await Promise.all([s.join(s.w.id, b, "member"), s.join(s.w.id, c, "member")]);
    expect(rs.filter((r) => r.error === null)).toHaveLength(1);
    expect(rs.filter((r) => r.error?.code === PEOPLE_ALLOWANCE_CODE)).toHaveLength(1);
  });

  it("lets people join at once in an Organisation with no limit (no deadlock)", async () => {
    const s = await setup();
    const ids = await Promise.all([s.profile(), s.profile(), s.profile()]);
    const rs = await Promise.all(ids.map((p) => s.join(s.w.id, p, "member")));
    expect(rs.map((r) => r.error)).toEqual([null, null, null]);
  });
});
