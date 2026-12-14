// The Organisation's people list against the real database (GLOSSARY: Organisation, Organisation Admin, Allowance; spec 0114): the
// shape, what is left out, a person in two Organisations, and every way the screens stay off.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { Forbidden, Refused } from "./actor";
import { appointOrganisationAdmin, listOrganisationPeople, readAllRows, stepDownOrganisationAdmin } from "./organisation-people";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { implicitOrganisationId, workspace } from "./test/db-fixtures";
import { organisationAdminScreensOn } from "./organisation-gate";

// The database never lets a hosted Installation with Organisations become unhosted, so the hosted check of the gate is reached only by
// answering "not hosted" for one test: everything else (setting on, feature pushed, an Admin) stays real.
const notHosted = vi.hoisted(() => ({ on: false }));
vi.mock("./organisations", async (importOriginal) => {
  const real = await importOriginal<typeof import("./organisations")>();
  return { ...real, installationIsHosted: async () => (notHosted.on ? false : real.installationIsHosted()) };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
const setup = async (on: Parameters<typeof adminSetup>[0] = {}) => { const s = await adminSetup(on); cleanups.push(s.cleanup); return s; };

describe("listOrganisationPeople", () => {
  it("gives names, roles, Metric counts, invitations and Allowance use, and no Metric name or value", async () => {
    const s = await setup();
    const member = await s.w.person("member", { email: "ben@example.org" });
    const guest = await s.w.person("guest");
    await s.w.metric(member, { name: "Secret revenue" });
    await s.w.metric(member, { name: "Secret margin" });
    await s.w.metric(member, { name: "Gone", archived_at: new Date().toISOString() });
    await db().from("invitations").insert({ workspace_id: s.w.id, token: `tok${randomUUID().replace(/-/g, "")}`, role: "member", email: "new@example.org", created_by: s.owner, expires_at: new Date(Date.now() + 864e5).toISOString() }).throwOnError();
    const list = await listOrganisationPeople({ personId: s.owner, organisationId: s.organisation });
    const ben = list.people.find((p) => p.personId === member)!;
    expect(ben.workspaces).toEqual([{ workspaceId: s.w.id, workspaceName: "People", role: "member", metricsOwned: 2 }]);
    expect(ben.email).toBe("ben@example.org");
    expect(list.people.find((p) => p.personId === guest)!.workspaces[0]!.role).toBe("guest");
    expect(list.people.find((p) => p.personId === s.owner)!.isOrganisationAdmin).toBe(true);
    expect(list.people.every((p) => p.blocked === false)).toBe(true);
    expect(list.invitations).toHaveLength(1);
    expect(list.invitations[0]).toMatchObject({ email: "new@example.org", role: "member", workspaceName: "People", invitedBy: expect.any(String) });
    expect(list.allowances.people.used).toBe(2);
    expect(list.allowances.guests.used).toBe(1);
    expect(list.allowances.workspaces.used).toBe(1);
    expect(JSON.stringify(list)).not.toMatch(/Secret|Gone/);
  });

  it("leaves out made-up people, Contacts, and Practice and Trial Workspaces; searches; pages", async () => {
    const s = await setup();
    const real = await s.w.person("member", { email: "findme@example.org" });
    await s.w.contact({ email: "contact@example.org" });
    const practice = await workspace("Practice", { organisation: s.organisation, practice: true });
    cleanups.push(practice.cleanup);
    const trial = await workspace("Trial", { organisation: s.organisation });
    cleanups.push(trial.cleanup);
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 864e5).toISOString() }).eq("id", trial.id).throwOnError();
    const trialPerson = await trial.person("member");
    const all = await listOrganisationPeople({ personId: s.owner, organisationId: s.organisation });
    expect(all.people.map((p) => p.personId).sort()).toEqual([s.owner, real].sort());
    expect(all.people.map((p) => p.personId)).not.toContain(trialPerson);
    const found = await listOrganisationPeople({ personId: s.owner, organisationId: s.organisation }, { search: "FINDME" });
    expect(found.people.map((p) => p.personId)).toEqual([real]);
    expect(found.total).toBe(1);
    expect((await listOrganisationPeople({ personId: s.owner, organisationId: s.organisation }, { page: 2 })).people).toEqual([]);
  });

  it("shows a person of two Organisations only here, with only this Organisation's Workspaces", async () => {
    const s = await setup();
    const shared = await s.w.person("member");
    const elsewhere = await workspace("Elsewhere");
    cleanups.push(elsewhere.cleanup);
    await db().from("memberships").insert({ workspace_id: elsewhere.id, user_id: shared, role: "member" }).throwOnError();
    const list = await listOrganisationPeople({ personId: s.owner, organisationId: s.organisation });
    expect(list.people.find((p) => p.personId === shared)!.workspaces.map((w) => w.workspaceName)).toEqual(["People"]);
  });

  it("is refused for a non-Admin, for another Organisation's Admin, with the setting off, with the feature missing, and on a self-hosted Installation", async () => {
    const s = await setup();
    const member = await s.w.person("member");
    await expect(listOrganisationPeople({ personId: member, organisationId: s.organisation })).rejects.toBeInstanceOf(Forbidden);
    const foreign = await workspace("Foreign");
    cleanups.push(foreign.cleanup);
    const stranger = await foreign.person("owner");
    await expect(listOrganisationPeople({ personId: stranger, organisationId: s.organisation })).rejects.toBeInstanceOf(Forbidden);
    await db().from("installation_settings").delete().eq("name", "ZIFFR_ORGANISATION_ADMIN");
    await expect(listOrganisationPeople({ personId: s.owner, organisationId: s.organisation })).rejects.toBeInstanceOf(Forbidden);
    const noFeature = await setup({ feature: false, hosted: false });
    await expect(listOrganisationPeople({ personId: noFeature.owner, organisationId: noFeature.organisation })).rejects.toBeInstanceOf(Forbidden);
    // A self-hosted Installation cannot hold an Organisation of its own (the database keeps ZIFFR_HOSTED on then), so the screens
    // are off there for the one Organisation it has: the implicit one.
    expect(await organisationAdminScreensOn(await implicitOrganisationId())).toBe(false);
  });

  it("is off on an Installation that is not hosted even with the setting on and the feature pushed", async () => {
    const s = await setup(); // setting on, feature pushed for the Organisation, hosted
    expect(await organisationAdminScreensOn(s.organisation)).toBe(true);
    notHosted.on = true; // the same Organisation, answered as not hosted
    cleanups.push(async () => { notHosted.on = false; });
    expect(await organisationAdminScreensOn(s.organisation)).toBe(false);
    await expect(listOrganisationPeople({ personId: s.owner, organisationId: s.organisation })).rejects.toBeInstanceOf(Forbidden);
  });

  it("counts every person of an Organisation of more than 1,000 memberships", async () => {
    const s = await setup();
    const ids = Array.from({ length: 1010 }, () => `t-${randomUUID()}`);
    cleanups.push(async () => {
      await db().from("memberships").delete().in("user_id", ids);
      await db().from("profiles").delete().in("id", ids);
    });
    for (let i = 0; i < ids.length; i += 500) {
      const part = ids.slice(i, i + 500);
      await db().from("profiles").insert(part.map((id) => ({ id, name: `Many ${id.slice(2, 8)}`, role: "", color: "#000", email: null }))).throwOnError();
      await db().from("memberships").insert(part.map((id) => ({ workspace_id: s.w.id, user_id: id, role: "member" }))).throwOnError();
    }
    const list = await listOrganisationPeople({ personId: s.owner, organisationId: s.organisation });
    expect(list.total).toBe(1011); // the Owner and the 1,010
  });

  it("reads in pages until an empty one, so a row cap below the page size cuts nothing, and fails closed on an error", async () => {
    const calls: [number, number][] = [];
    const rows = await readAllRows<number>(async (from, to) => { calls.push([from, to]); return { data: Array.from({ length: Math.max(0, Math.min(to + 1, 7) - from) }, (_, i) => from + i), error: null }; }, 3);
    expect(rows).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(calls).toEqual([[0, 2], [3, 5], [6, 8], [7, 9]]);
    const capped = await readAllRows<number>(async (from, to) => ({ data: [0, 1, 2, 3, 4].slice(from, Math.min(to + 1, from + 2)), error: null }), 1000); // the server cuts every page to 2 rows
    expect(capped).toEqual([0, 1, 2, 3, 4]);
    await expect(readAllRows(async () => ({ data: null, error: new Error("x") }))).rejects.toThrow();
  });

  it("refuses an id that is not a uuid, and a Showcase's made-up person as the one to appoint", async () => {
    const s = await setup();
    const actor = { personId: s.owner, organisationId: s.organisation };
    for (const bad of ["", "x", "x".repeat(65), "1' or '1'='1", "t-not-a-uuid", "../etc"]) await expect(appointOrganisationAdmin(actor, bad)).rejects.toBeInstanceOf(Refused);
    const showcase = await workspace("Showcase", { organisation: s.organisation, practice: true });
    cleanups.push(showcase.cleanup);
    const madeUp = await showcase.madeUp("member");
    await expect(appointOrganisationAdmin(actor, madeUp)).rejects.toBeInstanceOf(Refused);
    // A profile without a sign-in that is not made up (a Contact) is refused too, and an unknown id gets the same answer as a person outside the Organisation.
    const contact = await s.w.contact({ email: "contact@example.org" });
    const outsider = await workspace("Elsewhere");
    cleanups.push(outsider.cleanup);
    const outsideId = await outsider.person("owner", { signIn: true }); // has a sign-in, but holds no role here
    const answers = [];
    for (const id of [contact, crypto.randomUUID(), outsideId]) answers.push(await appointOrganisationAdmin(actor, id).catch((e) => (e as Error).message));
    expect(new Set(answers).size).toBe(1);
    expect(answers[0]).toBe("That person holds no role in this Organisation's Workspaces.");
    expect((await db().from("organisation_admins").select("person_id").eq("organisation_id", s.organisation).eq("person_id", madeUp)).data).toEqual([]);
  });

  it("refuses a made-up person who tries to appoint or step down", async () => {
    const s = await setup();
    const showcase = await workspace("Showcase", { organisation: s.organisation, practice: true });
    cleanups.push(showcase.cleanup);
    const madeUp = await showcase.madeUp("member");
    await db().from("organisation_admins").upsert({ organisation_id: s.organisation, person_id: madeUp }).throwOnError();
    const member = await s.w.person("member", { signIn: true });
    await expect(appointOrganisationAdmin({ personId: madeUp, organisationId: s.organisation }, member)).rejects.toBeInstanceOf(Forbidden);
    await expect(stepDownOrganisationAdmin({ personId: madeUp, organisationId: s.organisation })).rejects.toBeInstanceOf(Forbidden);
    expect((await db().from("organisation_admins").select("person_id").eq("organisation_id", s.organisation).eq("person_id", madeUp)).data).toHaveLength(1);
    expect((await db().from("organisation_admins").select("person_id").eq("organisation_id", s.organisation).eq("person_id", member)).data).toEqual([]);
  });
});
