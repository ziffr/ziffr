// Organisations (GLOSSARY: Organisation, Organisation Admin; spec 0086 step 1), against the real database: every Workspace has
// one, made on the spot when an insert names none; the link is fixed; the first Owner is the first Admin; the last Admin
// cannot leave; and an Organisation Admin reads no Workspace content.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "./actor";
import { visibleMetricIds } from "./access";
import { db } from "./db";
import {
  addOrganisationAdmin, createOrganisation, defaultOrganisationName, leaveOrganisation, listOrganisationAdmins, listOrganisationWorkspaces,
  organisationActor, organisationForNewWorkspace, organisationOfWorkspace, organisationsAdministeredBy,
} from "./organisations";
import { INSTALLATION_SETTINGS } from "./installation-catalogue";
import { saveInstallationSettings } from "./installation-settings";
import { workspace } from "./test/db-fixtures";
import { getMetrics } from "./workspace-data";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
/** Tells the Installation it is hosted (ZIFFR_HOSTED), for the rest of the test; removed again afterwards. */
async function hostedMode() {
  await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
  cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED"); });
}
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const orgOf = async (workspaceId: string) => (await db().from("workspaces").select("organisation_id").eq("id", workspaceId).single().throwOnError()).data!.organisation_id as string;
/** A person with a profile, removed with the test. */
async function somebody(): Promise<string> {
  const id = `t-${randomUUID()}`;
  await db().from("profiles").insert({ id, name: `Org ${id.slice(2, 6)}`, role: "", color: "#000" }).throwOnError();
  cleanups.push(async () => { await db().from("profiles").delete().eq("id", id); });
  return id;
}
async function anOrganisation(personId: string) {
  const o = await createOrganisation({ personId }, "Test Organisation");
  cleanups.push(async () => { await db().from("organisations").delete().eq("id", o.id); });
  return o;
}

describe("a self-hosted Installation has one implicit Organisation (spec 0086 decision 11)", () => {
  const implicitId = async () => (await db().from("organisations").select("id").eq("implicit", true).order("created_at").limit(1).single().throwOnError()).data!.id as string;

  it("puts every new Workspace in the implicit Organisation and makes its creator no Admin", async () => {
    const w = await ws();
    const creator = await w.person("owner");
    const org = await orgOf(w.id);
    expect(org).toBe(await implicitId());
    expect((await db().from("organisation_admins").select("person_id").eq("organisation_id", org)).data).toEqual([]);
    expect(await organisationsAdministeredBy({ personId: creator })).toEqual([]);
    expect((await db().from("organisations").select("id").eq("implicit", true)).data).toHaveLength(1);
  });

  it("the Workspace helper for new Workspaces answers the implicit Organisation", async () => {
    const p = await somebody();
    expect(await organisationForNewWorkspace({ personId: p }, "Fresh")).toBe(await implicitId());
    await expect(organisationForNewWorkspace({ personId: p }, "x", randomUUID())).rejects.toBeInstanceOf(Forbidden);
  });

  it("an Installation Admin counts as its Admin and reads no Workspace content; others are Forbidden", async () => {
    const w = await ws();
    const owner = await w.person("owner");
    const metric = await w.metric(owner, { name: "Secret revenue" });
    await w.value(metric.id, "2026-10-01", 1234, owner);
    const op = await somebody(); const other = await somebody();
    await db().from("installation_admins").insert({ person_id: op }).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", op); });
    const org = await implicitId();
    const actor = await organisationActor({ personId: op }, org);
    expect(actor.organisationId).toBe(org);
    await expect(organisationActor({ personId: other }, org)).rejects.toBeInstanceOf(Forbidden);
    const admins = await listOrganisationAdmins(actor);
    expect(admins.map((a) => a.personId)).toContain(op);
    const rows = await listOrganisationWorkspaces(actor);
    expect(rows.some((r) => r.id === w.id)).toBe(true);
    expect(JSON.stringify([rows, admins])).not.toContain("Secret revenue");
    expect(JSON.stringify([rows, admins])).not.toContain("1234");
    const metrics = await getMetrics(w.id);
    expect((await visibleMetricIds(w.id, op, metrics)).size).toBe(0);
    // Being an Installation Admin does not make the operator an Admin of a hosted-style Organisation.
    const hostedStyle = (await db().from("organisations").insert({ name: "Hosted style" }).select("id").single().throwOnError()).data!;
    cleanups.push(async () => { await db().from("organisations").delete().eq("id", hostedStyle.id); });
    await expect(organisationActor({ personId: op }, hostedStyle.id)).rejects.toBeInstanceOf(Forbidden);
  });

  it("an Installation Admin whose account is blocked is refused on the operator path (a check, not only the sign-in ban)", async () => {
    const op = await somebody();
    await db().from("installation_admins").insert({ person_id: op }).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", op); });
    const org = await implicitId();
    expect((await organisationActor({ personId: op }, org)).organisationId).toBe(org);
    const { data: made, error } = await db().auth.admin.createUser({ email: `op-${randomUUID().slice(0, 8)}@blocked.test`, password: randomUUID(), email_confirm: true });
    if (error || !made.user) throw new Error("test account not made");
    cleanups.push(async () => { await db().from("profiles").update({ auth_user_id: null }).eq("id", op); await db().auth.admin.deleteUser(made.user!.id); });
    await db().from("profiles").update({ auth_user_id: made.user.id }).eq("id", op).throwOnError();
    await db().auth.admin.updateUserById(made.user.id, { ban_duration: "876000h" });
    await expect(organisationActor({ personId: op }, org)).rejects.toBeInstanceOf(Forbidden);
  });

  it("an Installation Admin with an Organisation Block row is refused on the operator path, and the block function refuses to block one", async () => {
    const op = await somebody();
    await db().from("installation_admins").insert({ person_id: op }).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", op); });
    const org = await implicitId();
    // The screens' own block function treats the operator as an Admin: nothing is written.
    const { data: answer } = await db().rpc("block_organisation_person", { p_org: org, p_person: op, p_by: op, p_note: "x" });
    expect(answer).toBe("admin");
    // Blocked first, made an Installation Admin later: the row exists, so the operator path refuses.
    await db().from("organisation_blocks").insert({ organisation_id: org, person_id: op, blocked_by: op, note: "x" }).throwOnError();
    cleanups.push(async () => { await db().from("organisation_blocks").delete().eq("person_id", op); });
    await expect(organisationActor({ personId: op }, org)).rejects.toBeInstanceOf(Forbidden);
  });

  it("ZIFFR_HOSTED cannot be set on the Installation Settings page or by any core operation", async () => {
    expect(INSTALLATION_SETTINGS.some((d) => d.name === "ZIFFR_HOSTED")).toBe(false);
    const op = await somebody();
    await db().from("installation_admins").insert({ person_id: op }).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", op); });
    for (const section of ["trials", "trial_limits", "feedback", "mail", "general", "usage"]) {
      await expect(saveInstallationSettings({ personId: op }, section, { ZIFFR_HOSTED: "true" })).rejects.toThrow();
    }
    expect((await db().from("installation_settings").select("name").eq("name", "ZIFFR_HOSTED")).data).toEqual([]);
  });
});

describe("the hosted flag and what depends on it (spec 0086 decision 11)", () => {
  it("makes no Organisation on a self-hosted Installation", async () => {
    const p = await somebody();
    await expect(createOrganisation({ personId: p }, "Nope")).rejects.toBeInstanceOf(Refused);
  });

  it("makes one once the Installation is hosted", async () => {
    await hostedMode();
    const o = await anOrganisation(await somebody());
    expect(o.name).toBe("Test Organisation");
  });

  it("a Ziffr Cloud deployment without the stored flag refuses to place a Workspace", async () => {
    vi.stubEnv("ZIFFR_CLOUD_KEY", "k".repeat(32));
    try {
      await expect(organisationForNewWorkspace({ personId: await somebody() }, "Fresh")).rejects.toThrow(/ZIFFR_HOSTED is not set/);
    } finally { vi.unstubAllEnvs(); }
  });

  it("ZIFFR_HOSTED is written once; with Organisations of its own it cannot be deleted or switched off", async () => {
    await db().from("installation_settings").insert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
    cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED"); });
    // Only the implicit Organisation so far: a change is harmless.
    await db().from("installation_settings").update({ value: "yes" }).eq("name", "ZIFFR_HOSTED").throwOnError();
    await anOrganisation(await somebody());
    expect((await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED")).error).not.toBeNull();
    expect((await db().from("installation_settings").update({ value: "false" }).eq("name", "ZIFFR_HOSTED")).error).not.toBeNull();
    expect((await db().from("installation_settings").update({ value: "1" }).eq("name", "ZIFFR_HOSTED")).error).toBeNull();
    expect((await db().from("installation_settings").select("value").eq("name", "ZIFFR_HOSTED").single()).data?.value).toBe("1");
  });

  it("the migration guard sees a trace only Ziffr Cloud writes when the flag is missing", async () => {
    const trace = async () => (await db().rpc("hosted_trace_without_flag")).data;
    expect(await trace()).toBe(false);
    await db().from("installation_settings").insert({ name: "ZIFFR_TRIAL_LIMIT_FEEDS", value: "3", set_by: "cloud" }).throwOnError();
    expect(await trace()).toBe(true);
    await db().from("installation_settings").insert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
    expect(await trace()).toBe(false);
    await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED").throwOnError();
    await db().rpc("set_cloud_trial_limits", { p_values: { ZIFFR_TRIAL_LIMIT_FEEDS: null }, p_env: {} }).throwOnError();
    expect(await trace()).toBe(false);
  });
});

describe("a Workspace always has an Organisation", () => {
  beforeEach(hostedMode);
  it("makes one on the spot when an insert names none, so every older insert still works", async () => {
    const w = await ws();
    const org = await orgOf(w.id);
    expect(org).toBeTruthy();
    const { data } = await db().from("organisations").select("implicit").eq("id", org).single();
    expect(data!.implicit).toBe(false);
  });

  it("keeps the Organisation an insert names", async () => {
    const p = await somebody();
    const o = await anOrganisation(p);
    const id = randomUUID();
    await db().from("workspaces").insert({ id, name: "Named", organisation_id: o.id }).throwOnError();
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); });
    expect(await orgOf(id)).toBe(o.id);
  });

  it("puts the demo Workspace in the one implicit Organisation", async () => {
    const demo = "d3e00000-0000-4000-8000-000000000001";
    const { data } = await db().from("workspaces").select("organisations(implicit)").eq("id", demo).single();
    expect((data!.organisations as unknown as { implicit: boolean }).implicit).toBe(true);
  });

  it("never moves a Workspace to another Organisation", async () => {
    const w = await ws(); const p = await somebody();
    const o = await anOrganisation(p);
    const { error } = await db().from("workspaces").update({ organisation_id: o.id }).eq("id", w.id);
    expect(error?.code).toBe("ZF0O1");
  });

  it("removes an Organisation made on the spot with its last Workspace, and keeps one that still has another", async () => {
    const p = await somebody();
    const o = await anOrganisation(p);
    const a = randomUUID(); const b = randomUUID();
    await db().from("workspaces").insert([{ id: a, name: "A", organisation_id: o.id }, { id: b, name: "B", organisation_id: o.id }]).throwOnError();
    await db().from("workspaces").delete().eq("id", a).throwOnError();
    expect((await db().from("organisations").select("id").eq("id", o.id)).data).toHaveLength(1);
    await db().from("workspaces").delete().eq("id", b).throwOnError();
    expect((await db().from("organisations").select("id").eq("id", o.id)).data).toHaveLength(0);
    const demo = await db().from("organisations").select("id").eq("implicit", true);
    expect(demo.data!.length).toBeGreaterThan(0);
  });
});

describe("the first Owner is the first Organisation Admin", () => {
  beforeEach(hostedMode);
  it("makes the creator an Admin of the Organisation made on the spot, and a later Owner none", async () => {
    const w = await ws();
    const first = await w.person("owner"); const second = await w.person("owner");
    const org = await orgOf(w.id);
    const admins = (await db().from("organisation_admins").select("person_id").eq("organisation_id", org)).data!.map((r) => r.person_id);
    expect(admins).toEqual([first]);
    expect(admins).not.toContain(second);
    expect(await organisationsAdministeredBy({ personId: first })).toHaveLength(1);
  });

  const adminsOf = async (org: string) => (await db().from("organisation_admins").select("person_id").eq("organisation_id", org)).data!.map((r) => r.person_id as string);

  it("a new Owner of a Workspace in an Organisation with no Admin left becomes no Admin (an erased consultant, a Workspace handed on)", async () => {
    const w = await ws();
    await w.person("owner");
    const org = await orgOf(w.id);
    await db().from("organisation_admins").delete().eq("organisation_id", org).throwOnError();
    const mallory = await w.person("owner");
    expect(await adminsOf(org)).toEqual([]);
    expect(await organisationsAdministeredBy({ personId: mallory })).toEqual([]);
  });

  it("a backfilled-style Organisation (named by the insert, no marker) with no Admin grants no new Owner", async () => {
    const p = await somebody();
    const o = await anOrganisation(p);
    await db().from("organisation_admins").delete().eq("organisation_id", o.id).throwOnError();
    const id = randomUUID();
    await db().from("workspaces").insert({ id, name: "Named", organisation_id: o.id }).throwOnError();
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); });
    const mallory = await somebody();
    await db().from("memberships").insert({ workspace_id: id, user_id: mallory, role: "owner" }).throwOnError();
    expect(await adminsOf(o.id)).toEqual([]);
    expect(await organisationsAdministeredBy({ personId: mallory })).toEqual([]);
  });

  it("the creator of a fresh Workspace becomes Admin of its on-the-spot Organisation; a second Owner of it does not, even after the first leaves", async () => {
    const w = await ws();
    const creator = await w.person("owner");
    const org = await orgOf(w.id);
    expect(await adminsOf(org)).toEqual([creator]);
    const second = await w.person("owner");
    expect(await adminsOf(org)).toEqual([creator]);
    await db().from("organisation_admins").delete().eq("organisation_id", org).throwOnError();
    await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", creator).throwOnError();
    await w.person("owner");
    expect(await adminsOf(org)).toEqual([]);
    expect(second).not.toBe(creator);
  });

  it("a new Workspace takes the creator's Organisation, or makes one", async () => {
    const p = await somebody();
    const made = await organisationForNewWorkspace({ personId: p }, "Fresh");
    cleanups.push(async () => { await db().from("organisations").delete().eq("id", made); });
    expect(await organisationForNewWorkspace({ personId: p }, "Other")).toBe(made);
    await expect(organisationForNewWorkspace({ personId: p }, "x", randomUUID())).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("creation and the Admins", () => {
  beforeEach(hostedMode);
  it("creates an Organisation with its creator as the first Admin; a stranger is Forbidden", async () => {
    const p = await somebody(); const stranger = await somebody();
    const o = await anOrganisation(p);
    const actor = await organisationActor({ personId: p }, o.id);
    expect((await listOrganisationAdmins(actor)).map((a) => a.personId)).toEqual([p]);
    await expect(organisationActor({ personId: stranger }, o.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(createOrganisation({ personId: p }, "   ")).rejects.toBeInstanceOf(Refused);
  });

  it("adds only a person who holds a role in one of its Workspaces; a Guest does not count", async () => {
    const w = await ws();
    const owner = await w.person("owner"); const member = await w.person("member"); const guest = await w.person("guest"); const outsider = await somebody();
    const actor = await organisationActor({ personId: owner }, await orgOf(w.id));
    await addOrganisationAdmin(actor, member);
    await expect(addOrganisationAdmin(actor, guest)).rejects.toBeInstanceOf(Refused);
    await expect(addOrganisationAdmin(actor, outsider)).rejects.toBeInstanceOf(Refused);
    expect((await listOrganisationAdmins(actor)).map((a) => a.personId).sort()).toEqual([owner, member].sort());
    // Being an Admin made nobody an Owner, Admin or Member of anything more than they were.
    const { data } = await db().from("memberships").select("role").eq("workspace_id", w.id).eq("user_id", member).single();
    expect(data!.role).toBe("member");
  });

  it("lets an Admin leave while another remains, and refuses the last", async () => {
    const w = await ws();
    const owner = await w.person("owner"); const member = await w.person("member");
    const org = await orgOf(w.id);
    const actor = await organisationActor({ personId: owner }, org);
    await expect(leaveOrganisation(actor)).rejects.toBeInstanceOf(Refused);
    await addOrganisationAdmin(actor, member);
    await leaveOrganisation(actor);
    const last = await organisationActor({ personId: member }, org);
    await expect(leaveOrganisation(last)).rejects.toBeInstanceOf(Refused);
    expect((await listOrganisationAdmins(last)).map((a) => a.personId)).toEqual([member]);
    // Somebody who left is nobody's Admin any more.
    await expect(listOrganisationAdmins(actor)).rejects.toBeInstanceOf(Forbidden);
    await expect(leaveOrganisation(actor)).rejects.toBeInstanceOf(Forbidden);
  });

  it("two Admins leaving at the same moment cannot both succeed", async () => {
    const w = await ws();
    const a = await w.person("owner"); const b = await w.person("member");
    const org = await orgOf(w.id);
    await addOrganisationAdmin(await organisationActor({ personId: a }, org), b);
    const results = await Promise.allSettled([leaveOrganisation({ personId: a, organisationId: org }), leaveOrganisation({ personId: b, organisationId: org })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await db().from("organisation_admins").select("person_id").eq("organisation_id", org)).data).toHaveLength(1);
  });
});

describe("an Organisation Admin reads no Workspace content", () => {
  beforeEach(hostedMode);
  it("sees no Metric of a Workspace they hold no role in, and the roster lists names only", async () => {
    const w = await ws();
    const owner = await w.person("owner");
    const metric = await w.metric(owner, { name: "Secret revenue" });
    await w.value(metric.id, "2026-10-01", 1234, owner);
    // The Admin administers the Organisation but is a member of no Workspace in it.
    const admin = await somebody();
    const org = await orgOf(w.id);
    await db().from("organisation_admins").insert({ organisation_id: org, person_id: admin }).throwOnError();
    const actor = await organisationActor({ personId: admin }, org);

    const metrics = await getMetrics(w.id);
    expect(metrics.some((m) => m.id === metric.id)).toBe(true); // it exists...
    expect((await visibleMetricIds(w.id, admin, metrics)).size).toBe(0); // ...and the Admin sees none of it
    expect((await db().from("memberships").select("role").eq("workspace_id", w.id).eq("user_id", admin)).data).toHaveLength(0);

    // What the Organisation's own operations return carries no content at all.
    const rows = await listOrganisationWorkspaces(actor);
    expect(rows).toEqual([{ id: w.id, name: "Test" }]);
    const everything = JSON.stringify([rows, await listOrganisationAdmins(actor)]);
    expect(everything).not.toContain("Secret revenue");
    expect(everything).not.toContain("1234");
    // Their own Workspaces outside the Organisation are not listed either.
    expect((await listOrganisationWorkspaces(actor)).every((r) => r.id === w.id)).toBe(true);
  });

  it("a Guest does not see the Organisation of a Workspace; a member sees its name only", async () => {
    const w = await ws();
    const owner = await w.person("owner"); const guest = await w.person("guest");
    expect((await organisationOfWorkspace(w.actor(owner))).name).toBe(defaultOrganisationName(...(await (async () => { const r = (await db().from("profiles").select("name, email").eq("id", owner).single().throwOnError()).data!; return [r.name as string, r.email as string | null] as const; })())));
    await expect(organisationOfWorkspace(w.actor(guest, "guest"))).rejects.toBeInstanceOf(Forbidden);
  });

  it("the tables are closed to every signed-in route: only the service role reads them", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY ?? "anon", { auth: { persistSession: false } });
    for (const t of ["organisations", "organisation_admins"]) {
      const { data } = await anon.from(t).select("*").limit(1);
      expect(data ?? []).toHaveLength(0);
    }
  });

  it("the demo does not let a visitor write them (listed closed)", async () => {
    const { data } = await db().from("demo_closed_tables").select("table_name").in("table_name", ["organisations", "organisation_admins"]);
    expect(data).toHaveLength(2);
  });
});

describe("the default Organisation name is clean and does not outlive the person (ticket #2123)", () => {
  const nameFor = async (name: string | null, email: string | null) => (await db().rpc("organisation_default_name", { p_name: name, p_email: email })).data as string;

  it("uses a display name, but not hidden characters, an email local part or the placeholder", async () => {
    expect(await nameFor("Ada Lovelace", "ada@example.com")).toBe("Ada Lovelace's Organisation");
    expect(await nameFor("Ada ‮Lovelace", null)).toBe("Your Organisation");
    expect(await nameFor("Ada​", null)).toBe("Your Organisation");
    expect(await nameFor("ada.lovelace", "Ada.Lovelace@example.com")).toBe("Your Organisation");
    expect(await nameFor("New person", null)).toBe("Your Organisation");
    expect(await nameFor("  ", null)).toBe("Your Organisation");
  });

  it("erasing a person renames the Organisation they administered that is still named after them, and no other", async () => {
    await hostedMode();
    const p = await somebody(); const other = await somebody();
    const name = (await db().from("profiles").select("name").eq("id", p).single().throwOnError()).data!.name as string;
    await db().from("profiles").update({ name }).eq("id", other).throwOnError();
    const named = await anOrganisation(p); const renamed = await anOrganisation(p); const theirs = await anOrganisation(other);
    // As organisation_first_admin makes it: the name and whose it is, in one statement.
    const mark = (id: string, who: string) => db().from("organisations").update({ name: `${name}'s Organisation`, named_after: who }).eq("id", id).throwOnError();
    await mark(named.id, p); await mark(theirs.id, other); await mark(renamed.id, p);
    await db().from("organisations").update({ name: "Acme" }).eq("id", renamed.id).throwOnError();
    // A new display name does not hide the old one from erasure.
    await db().from("profiles").update({ name: "Ada Lovelace" }).eq("id", p).throwOnError();
    // What erase_person_rows does first, then the profile is blanked.
    await db().from("organisation_admins").delete().eq("person_id", p).throwOnError();
    await db().from("profiles").update({ name: "Deleted person", erased_at: new Date().toISOString() }).eq("id", p).throwOnError();
    const get = async (id: string) => (await db().from("organisations").select("name").eq("id", id).single().throwOnError()).data!.name;
    expect(await get(named.id)).toBe("Your Organisation");
    expect(await get(renamed.id)).toBe("Acme");
    expect(await get(theirs.id)).toBe(`${name}'s Organisation`);
  });

  it("marks the default name when the first Owner joins, and any change of the name clears the mark", async () => {
    await hostedMode();
    const w = await ws();
    const owner = await w.person("owner");
    const org = await orgOf(w.id);
    const marker = async () => (await db().from("organisations").select("named_after").eq("id", org).single().throwOnError()).data!.named_after;
    expect(await marker()).toBe(owner);
    await db().from("organisations").update({ name: "Acme" }).eq("id", org).throwOnError();
    expect(await marker()).toBeNull();
  });

  it("leaves a default-looking name that an Admin chose, when that Admin leaves", async () => {
    await hostedMode();
    const p = await somebody();
    const o = await anOrganisation(p);
    await db().from("organisations").update({ name: "Org's Organisation" }).eq("id", o.id).throwOnError();
    await db().from("organisation_admins").delete().eq("organisation_id", o.id).throwOnError();
    expect((await db().from("organisations").select("name").eq("id", o.id).single().throwOnError()).data!.name).toBe("Org's Organisation");
  });

  it("refuses tag characters and trims as the app does", async () => {
    expect(await nameFor("Ada\u{e0041}", null)).toBe("Your Organisation");
    expect(await nameFor("\t\u00a0Ada\n", null)).toBe("Ada's Organisation");
    expect(await nameFor("ada", " ada @example.com")).toBe("Your Organisation");
  });
});
