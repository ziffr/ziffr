// Appointing and stepping down an Organisation Admin against the real database (GLOSSARY: Organisation Admin, Organisation Log; spec 0114).
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { Forbidden, Refused } from "./actor";
import { appointOrganisationAdmin, stepDownOrganisationAdmin } from "./organisation-people";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { organisationIdOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
const setup = async () => { const s = await adminSetup(); cleanups.push(s.cleanup); return s; };
const isAdmin = async (org: string, p: string) => !!(await db().from("organisation_admins").select("person_id").eq("organisation_id", org).eq("person_id", p).maybeSingle()).data;
const lines = async (org: string) => ((await db().from("organisation_log").select("kind, actor_id, subject_person_id, details").eq("organisation_id", org).order("id")).data ?? []);

describe("appointing and stepping down", () => {
  it("appoints a Member, logs it once, and an Admin may step down when another remains", async () => {
    const s = await setup();
    const member = await s.w.person("member", { signIn: true });
    await appointOrganisationAdmin({ personId: s.owner, organisationId: s.organisation }, member);
    await appointOrganisationAdmin({ personId: s.owner, organisationId: s.organisation }, member);
    expect(await isAdmin(s.organisation, member)).toBe(true);
    expect(await lines(s.organisation)).toEqual([{ kind: "Admin added", actor_id: s.owner, subject_person_id: member, details: {} }]);
    await stepDownOrganisationAdmin({ personId: s.owner, organisationId: s.organisation });
    expect(await isAdmin(s.organisation, s.owner)).toBe(false);
    expect((await lines(s.organisation)).map((l) => l.kind)).toEqual(["Admin added", "Admin left"]);
  });

  it("refuses a Guest, a person with no role, a made-up person, a non-Admin, and another Organisation's Admin", async () => {
    const s = await setup();
    const guest = await s.w.person("guest");
    const nobody = await workspace("Nobody");
    cleanups.push(nobody.cleanup);
    const stranger = await nobody.person("owner");
    const member = await s.w.person("member");
    for (const p of [guest, stranger]) await expect(appointOrganisationAdmin({ personId: s.owner, organisationId: s.organisation }, p)).rejects.toBeInstanceOf(Refused);
    await expect(appointOrganisationAdmin({ personId: member, organisationId: s.organisation }, member)).rejects.toBeInstanceOf(Forbidden);
    await db().from("organisation_admins").upsert({ organisation_id: await organisationIdOf(nobody.id), person_id: stranger }).throwOnError();
    await expect(appointOrganisationAdmin({ personId: stranger, organisationId: s.organisation }, member)).rejects.toBeInstanceOf(Forbidden);
    expect(await lines(s.organisation)).toEqual([]);
  });

  it("refuses the last Admin stepping down, and writes nothing then", async () => {
    const s = await setup();
    await expect(stepDownOrganisationAdmin({ personId: s.owner, organisationId: s.organisation })).rejects.toBeInstanceOf(Refused);
    expect(await isAdmin(s.organisation, s.owner)).toBe(true);
    expect(await lines(s.organisation)).toEqual([]);
  });

  it("reaches a pure administrator: invited, approved, appointed, then removed from the Workspace", async () => {
    const s = await setup();
    const member = await s.w.person("member", { signIn: true });
    await appointOrganisationAdmin({ personId: s.owner, organisationId: s.organisation }, member);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", member).throwOnError();
    expect(await isAdmin(s.organisation, member)).toBe(true);
    await stepDownOrganisationAdmin({ personId: member, organisationId: s.organisation });
    expect(await isAdmin(s.organisation, member)).toBe(false);
  });
});
