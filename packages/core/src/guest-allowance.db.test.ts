// Guest Allowance against the real database (ADR 0020; GLOSSARY: Guest Allowance, People Allowance, Guest): a full Organisation
// refuses a new Guest at every way in (inviting early, accepting by link and by email, a Member made a Guest) and the database guard
// holds on its own, also for two at once; a Guest counts once; an Owner, Admin or Member somewhere is not counted as a Guest; lowering
// removes nobody.
import { hashToken } from "./link-token";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { setCloudFeatureOrganisation } from "./feature-access";
import { GUEST_ALLOWANCE_CODE, GuestAllowanceReached } from "./guest-allowance";
import { acceptInvitation, createInviteLink, inviteByEmail, setRole } from "./invitations";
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
  const w = await workspace("Guests");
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
  await setCloudFeatureOrganisation({ cloud: true } as never, org, { size: null, overrides: value === null ? [] : [{ key: "guests", value, reason: "Test", endsAt: null }] });
}
const stored = async (org: string) => (await db().from("organisations").select("guest_allowance").eq("id", org).single()).data?.guest_allowance as number | null;
const invite = async (workspaceId: string, role: string, createdBy: string, email: string | null = null) => {
  const token = `tok${randomUUID().replace(/-/g, "")}`;
  await db().from("invitations").insert({ workspace_id: workspaceId, token, role, email, created_by: createdBy, expires_at: new Date(Date.now() + 864e5).toISOString() }).throwOnError();
  return token;
};

const count = async (org: string) => (await db().rpc("organisation_guest_count", { p_org: org })).data;
const roleOf = async (ws: string, p: string) => (await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", p).maybeSingle()).data?.role;

describe("the Guest Allowance", () => {
  it("is no limit until one is given", async () => {
    const s = await setup();
    for (let i = 0; i < 3; i++) expect((await s.join(s.w.id, await s.profile(), "guest")).error).toBeNull();
  });

  it("the guard counts a Guest once, and not at all when they are a person elsewhere in the Organisation", async () => {
    const s = await setup();
    await push(s.org, 1);
    const g = await s.profile();
    expect((await s.join(s.w.id, g, "guest")).error).toBeNull();
    const w2 = await s.addWorkspace();
    expect((await s.join(w2, g, "guest")).error).toBeNull();
    expect((await s.join(w2, s.owner, "guest")).error).toBeNull(); // an Owner elsewhere
    expect(await count(s.org)).toBe(1);
    expect((await s.join(w2, await s.profile(), "guest")).error?.code).toBe(GUEST_ALLOWANCE_CODE);
    expect((await s.join(w2, await s.profile(), "member")).error).toBeNull(); // the People Allowance is its own
    const trial = await s.addWorkspace({ trial_ends_at: new Date(Date.now() + 864e5).toISOString() });
    expect((await s.join(trial, await s.profile(), "guest")).error).toBeNull();
    expect(await count(s.org)).toBe(1);
  });

  it("two Guests at once for the last place: one gets it", async () => {
    const s = await setup();
    await push(s.org, 1);
    const [a, b] = [await s.profile(), await s.profile()];
    const results = await Promise.all([s.join(s.w.id, a, "guest"), s.join(s.w.id, b, "guest")]);
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.filter((r) => r.error?.code === GUEST_ALLOWANCE_CODE)).toHaveLength(1);
    expect(await count(s.org)).toBe(1);
  });

  it("a Member made a Guest takes a place, also when they are a Guest in another Workspace", async () => {
    const s = await setup();
    const w2 = await s.addWorkspace();
    const [g, m] = [await s.profile(), await s.profile()];
    await s.join(s.w.id, g, "guest");
    await s.join(s.w.id, m, "member");
    await s.join(w2, m, "guest");
    await push(s.org, 1);
    await expect(setRole(s.w.actor(s.owner), m, "guest")).rejects.toThrow(/This Ziffr may hold 1 Guest and has 1\. Nobody is removed/);
    expect(await roleOf(s.w.id, m)).toBe("member");
    expect((await db().from("memberships").update({ role: "guest" }).eq("workspace_id", s.w.id).eq("user_id", m)).error?.code).toBe(GUEST_ALLOWANCE_CODE);
    await push(s.org, 2);
    await setRole(s.w.actor(s.owner), m, "guest");
    // Lowered below the count: nobody is removed, and a Guest may still be made a Member.
    await push(s.org, 0);
    expect(await count(s.org)).toBe(2);
    await setRole(s.w.actor(s.owner), g, "member");
  });

  it("inviting refuses early; accepting checks again, leaves the invitation open and names no numbers", async () => {
    const s = await setup();
    await push(s.org, 0);
    const actor = s.w.actor(s.owner);
    await expect(inviteByEmail(actor, { email: `${randomUUID()}@invite.test`, role: "guest" })).rejects.toThrow("No room for another Guest (0 of 0).");
    await expect(createInviteLink(actor, "guest")).rejects.toBeInstanceOf(GuestAllowanceReached);
    const p = await s.profile();
    const link = await invite(s.w.id, "guest", s.owner);
    await expect(acceptInvitation({ personId: p, verifiedEmail: null }, link)).rejects.toThrow("No room for another Guest here. Ask whoever invited you.");
    const email = `${randomUUID()}@invite.test`;
    const byMail = await invite(s.w.id, "guest", s.owner, email);
    await expect(acceptInvitation({ personId: p, verifiedEmail: email }, byMail)).rejects.toBeInstanceOf(GuestAllowanceReached);
    expect((await db().from("invitations").select("accepted_at").eq("token_hash", hashToken(byMail)).single()).data?.accepted_at).toBeNull();
    expect(await roleOf(s.w.id, p)).toBeUndefined();
    // Someone already in the Workspace accepts without taking a place.
    await acceptInvitation({ personId: s.owner, verifiedEmail: null }, link);
    await push(s.org, 1);
    await acceptInvitation({ personId: p, verifiedEmail: email }, byMail);
    expect(await roleOf(s.w.id, p)).toBe("guest");
  });
});
