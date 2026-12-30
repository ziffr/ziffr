// The last Organisation Admin cannot delete their account while the Organisation still has Workspaces (spec 0086 decision
// 12; GLOSSARY: Organisation Admin), against the real database: the plan, the database's own refusal, naming another
// Admin from the delete-account card, and what the Installation pages show of an Organisation.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { planAccountDeletion } from "./account-deletion";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { assertCanBeOrganisationAdmin } from "./organisations";
import { installationEvents } from "./installation-admins";
import { installationUserDetail, installationWorkspaceDetail } from "./installation-details";
import { adminSuccessors, appointAdminSuccessor, installationNameSuccessor, installationSuccessorCandidates } from "./organisation-people";
import { installationAdmin, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function signsIn(personId: string) {
  const email = `org-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user.id); });
  await db().from("profiles").update({ auth_user_id: data.user.id, email }).eq("id", personId).throwOnError();
}
/** An Organisation whose one Admin is a plain Member of its one Workspace, which somebody else owns. */
async function setup() {
  const name = `Acme ${randomUUID().slice(0, 8)}`;
  const organisation = (await db().from("organisations").insert({ name, implicit: false }).select("id").single().throwOnError()).data!.id as string;
  cleanups.push(async () => { await db().from("organisations").delete().eq("id", organisation); });
  const w = await workspace("Org Workspace", { organisation }); cleanups.unshift(w.cleanup);
  const owner = await w.person("owner"); const admin = await w.person("member"); const next = await w.person("member"); const guest = await w.person("guest");
  await db().from("organisation_admins").insert({ organisation_id: organisation, person_id: admin }).throwOnError();
  return { w, owner, admin, next, guest, organisation, name };
}

describe("the last Organisation Admin", () => {
  it("is blocked in the plan and refused by the database, until another Admin is named", async () => {
    const s = await setup();
    for (const p of [s.admin, s.next, s.guest]) await signsIn(p);
    const plan = await planAccountDeletion(s.w.actor(s.admin));
    expect(plan.path).toBeNull();
    expect(plan.onlyAdminOf).toEqual([{ organisationId: s.organisation, name: s.name }]);
    expect(plan.blocked).toContain(s.name);
    // The job takes them out of their Workspaces before it erases: the database itself then still refuses.
    const leaves = (p: string) => db().from("memberships").delete().eq("user_id", p).eq("workspace_id", s.w.id).throwOnError();
    expect((await db().rpc("delete_lone_person", { p_person: s.admin })).data).toBeFalsy();
    expect((await db().from("profiles").select("auth_user_id").eq("id", s.admin).single()).data?.auth_user_id).toBeTruthy();

    await db().from("memberships").delete().eq("user_id", s.admin).throwOnError();
    await expect(erasePerson({ personId: s.admin })).rejects.toThrow(/last Organisation Admin/);
    await db().from("memberships").insert({ workspace_id: s.w.id, user_id: s.admin, role: "member" }).throwOnError();

    // Offered: people with a sign-in who are Owner, Admin or Member. Not the Guest, not the Owner without a sign-in.
    const [offer] = await adminSuccessors(s.w.actor(s.admin));
    expect(offer.people.map((p) => p.personId)).toEqual([s.next]);
    // Somebody who is not the last Admin gets nothing and can appoint nobody.
    expect(await adminSuccessors(s.w.actor(s.next))).toEqual([]);
    await expect(appointAdminSuccessor(s.w.actor(s.next), s.organisation, s.next)).rejects.toBeInstanceOf(Refused);
    await expect(appointAdminSuccessor(s.w.actor(s.admin), s.organisation, s.guest)).rejects.toBeInstanceOf(Refused);
    // A Role in a Practice Workspace alone gives no place in the Organisation.
    const practice = (await db().from("workspaces").insert({ name: "Practice", organisation_id: s.organisation, practice_for: s.next }).select("id").single().throwOnError()).data!.id as string;
    cleanups.unshift(async () => { await db().from("workspaces").delete().eq("id", practice); });
    await db().from("memberships").insert({ workspace_id: practice, user_id: s.next, role: "owner" }).throwOnError();
    await db().from("memberships").delete().eq("user_id", s.next).eq("workspace_id", s.w.id).throwOnError();
    await expect(assertCanBeOrganisationAdmin(s.organisation, s.next)).rejects.toBeInstanceOf(Refused);
    await db().from("memberships").insert({ workspace_id: s.w.id, user_id: s.next, role: "member" }).throwOnError();
    await db().from("workspaces").delete().eq("id", practice).throwOnError();
    await expect(adminSuccessors({ ...s.w.actor(s.admin), key: { id: randomUUID() } as never })).rejects.toBeInstanceOf(Forbidden);

    await appointAdminSuccessor(s.w.actor(s.admin), s.organisation, s.next);
    expect(await planAccountDeletion(s.w.actor(s.admin))).toMatchObject({ path: "later", blocked: null, onlyAdminOf: [] });
    // And now it is the other one who is the last: the two cannot both go.
    await leaves(s.admin); await erasePerson({ personId: s.admin });
    await leaves(s.next);
    await expect(erasePerson({ personId: s.next })).rejects.toThrow(/last Organisation Admin/);
  });

  it("is shown on the Installation pages by name and counts", async () => {
    const s = await setup();
    await signsIn(s.admin);
    const root = await installationAdmin(); cleanups.unshift(root.cleanup);
    const account = (await db().from("profiles").select("auth_user_id").eq("id", s.admin).single().throwOnError()).data!.auth_user_id as string;
    const workspaceDetail = await installationWorkspaceDetail(root.actor, s.w.id);
    expect(workspaceDetail.workspace.organisation).toEqual({ organisationId: s.organisation, name: s.name });
    expect(workspaceDetail.organisationAdmins).toHaveLength(1);
    const userDetail = await installationUserDetail(root.actor, account);
    expect(userDetail.organisations).toEqual([{ organisationId: s.organisation, name: s.name, workspaces: 1, admins: 1, needsAdmin: true, canNameSuccessor: false }]);
  });

  it("does not count a blocked Admin, and an Installation Admin names the successor of a blocked sole one", async () => {
    const s = await setup();
    for (const p of [s.admin, s.next]) await signsIn(p);
    const root = await installationAdmin(); cleanups.unshift(root.cleanup);
    const accountOf = async (p: string) => (await db().from("profiles").select("auth_user_id").eq("id", p).single().throwOnError()).data!.auth_user_id as string;
    const account = await accountOf(s.admin); const nextAccount = await accountOf(s.next);
    const block = async (id: string, ban: string) => { const { error } = await db().auth.admin.updateUserById(id, { ban_duration: ban }); if (error) throw error; };
    // A blocked co-Admin does not count: the other is the last one again, and may not step down.
    await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: s.next }).throwOnError();
    // Not where another Admin can act: the Installation Admin is no way around them.
    await expect(installationNameSuccessor(root.actor, account, s.organisation, s.owner)).rejects.toBeInstanceOf(Refused);
    await block(nextAccount, "24h");
    expect((await planAccountDeletion(s.w.actor(s.admin))).onlyAdminOf).toHaveLength(1);
    expect((await db().rpc("organisation_admin_leave", { p_organisation: s.organisation, p_person: s.admin })).data).toBe("last");
    await block(nextAccount, "none");
    await db().from("organisation_admins").delete().eq("organisation_id", s.organisation).eq("person_id", s.next).throwOnError();

    // Not while the sole Admin can name one themselves.
    await expect(installationSuccessorCandidates(root.actor, account, s.organisation)).rejects.toBeInstanceOf(Refused);
    await expect(installationNameSuccessor(root.actor, account, s.organisation, s.next)).rejects.toBeInstanceOf(Refused);
    await block(account, "24h");
    expect((await installationUserDetail(root.actor, account)).organisations[0]).toMatchObject({ canNameSuccessor: true });
    // The operator is a plain Member here: never offered, never named by themselves.
    await db().from("memberships").insert({ workspace_id: s.w.id, user_id: root.actor.personId, role: "member" }).throwOnError();
    cleanups.unshift(async () => { await db().from("memberships").delete().eq("user_id", root.actor.personId).eq("workspace_id", s.w.id); });
    await expect(installationNameSuccessor(root.actor, account, s.organisation, root.actor.personId)).rejects.toThrow(/yourself/);
    await expect(installationNameSuccessor({ ...root.actor, personId: s.owner }, account, s.organisation, s.next)).rejects.toBeInstanceOf(Forbidden);
    expect((await installationSuccessorCandidates(root.actor, account, s.organisation)).map((p) => [p.personId, p.email])).toEqual([[s.next, null]]);
    // Two equal names are told apart by address.
    await signsIn(s.owner);
    await db().from("profiles").update({ name: "Same Name" }).in("id", [s.next, s.owner]).throwOnError();
    expect((await installationSuccessorCandidates(root.actor, account, s.organisation)).every((p) => p.email?.includes("@"))).toBe(true);
    await installationNameSuccessor(root.actor, account, s.organisation, s.next);
    const audit = await db().from("installation_audit_events").select("subject").eq("kind", "organisation.admin_named").like("subject", `${account}%`).throwOnError();
    expect(audit.data?.map((e) => e.subject)).toEqual([`${account} ${s.organisation} ${nextAccount}`]);
    const [line] = (await installationEvents(root.actor, 200)).filter((e) => e.kind === "organisation.admin_named");
    expect(line.subject).toBe(`Same Name for ${s.name}`);
    expect((await installationUserDetail(root.actor, account)).audit.map((e) => e.kind)).toContain("organisation.admin_named");
    expect((await installationUserDetail(root.actor, account)).organisations[0]).toMatchObject({ admins: 2 });
  });
});
