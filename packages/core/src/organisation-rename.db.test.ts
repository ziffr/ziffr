// Renaming an Organisation and its default name (GLOSSARY: Organisation, Organisation Admin; ticket #2117), against the real
// database: only a stored Organisation Admin renames, never an Owner of a Workspace who is not one, never the implicit
// Organisation; the name is trimmed and bounded; each of its Workspaces gets an Audit Log entry; and a new Organisation is named
// after the person who made it.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { organisationToRename, renameOrganisation } from "./organisations";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
async function hostedMode() {
  await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
  cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED"); });
}
async function ws() { const w = await workspace(); cleanups.push(w.cleanup); return w; }
const orgOf = async (workspaceId: string) => (await db().from("workspaces").select("organisation_id").eq("id", workspaceId).single().throwOnError()).data!.organisation_id as string;
const nameOf = async (id: string) => (await db().from("organisations").select("name").eq("id", id).single().throwOnError()).data!.name as string;
const renamedEntries = async (workspaceId: string) => (await db().from("audit_events").select("id").eq("workspace_id", workspaceId).eq("kind", "organisation.renamed").throwOnError()).data!.length;

describe("renaming an Organisation (#2117)", () => {
  it("names a new Organisation after its creator, else 'Your Organisation'", async () => {
    await hostedMode();
    const w = await ws();
    const creator = await w.person("owner");
    const { name } = (await db().from("profiles").select("name").eq("id", creator).single().throwOnError()).data!;
    expect(await nameOf(await orgOf(w.id))).toBe(`${name}'s Organisation`);
    // A person with no name: the plain words.
    const w2 = await ws();
    const id = `t-${randomUUID()}`;
    await db().from("profiles").insert({ id, name: "", role: "", color: "#000" }).throwOnError();
    cleanups.push(async () => { await db().from("profiles").delete().eq("id", id); });
    await db().from("memberships").insert({ workspace_id: w2.id, user_id: id, role: "owner" }).throwOnError();
    expect(await nameOf(await orgOf(w2.id))).toBe("Your Organisation");
  });

  it("lets an Organisation Admin rename, trimmed, and records it in each Workspace of the Organisation", async () => {
    await hostedMode();
    const w = await ws();
    const admin = await w.person("owner");
    const org = await orgOf(w.id);
    expect(await organisationToRename({ personId: admin, workspaceId: w.id })).toMatchObject({ id: org });
    const done = await renameOrganisation({ personId: admin }, org, "  Acme   Group ");
    expect(done).toEqual({ id: org, name: "Acme Group" });
    expect(await nameOf(org)).toBe("Acme Group");
    expect(await renamedEntries(w.id)).toBe(1);
    // Which Admin it was, for the Admins only; the Audit Log stays without a person.
    const profile = (await db().from("profiles").select("name").eq("id", admin).single().throwOnError()).data!;
    expect((await organisationToRename({ personId: admin, workspaceId: w.id }))?.lastRename).toMatchObject({ by: profile.name });
    expect((await db().from("organisations").select("renamed_by, named_after").eq("id", org).single().throwOnError()).data).toEqual({ renamed_by: admin, named_after: null });
    expect((await db().from("audit_events").select("actor_id").eq("workspace_id", w.id).eq("kind", "organisation.renamed").single().throwOnError()).data!.actor_id).toBeNull();
    // The same name again changes nothing and records nothing.
    await renameOrganisation({ personId: admin }, org, "Acme Group");
    expect(await renamedEntries(w.id)).toBe(1);
  });

  it("refuses an Owner of a Workspace who is not an Organisation Admin, and a stranger", async () => {
    await hostedMode();
    const w = await ws();
    await w.person("owner");
    const second = await w.person("owner");
    const org = await orgOf(w.id);
    const before = await nameOf(org);
    await expect(renameOrganisation({ personId: second }, org, "Mine now")).rejects.toThrow(Forbidden);
    expect(await organisationToRename({ personId: second, workspaceId: w.id })).toBeNull();
    await expect(renameOrganisation({ personId: "t-nobody" }, org, "Mine now")).rejects.toThrow(Forbidden);
    expect(await nameOf(org)).toBe(before);
  });

  it("never renames the implicit Organisation on a hosted Installation, not even for the operator", async () => {
    await hostedMode();
    const w = await ws();
    const person = await w.person("owner");
    const { data } = await db().from("organisations").select("id, name").eq("implicit", true).limit(1).single();
    await db().from("organisation_admins").upsert({ organisation_id: data!.id, person_id: person }).throwOnError();
    cleanups.push(async () => { await db().from("organisation_admins").delete().eq("organisation_id", data!.id).eq("person_id", person); });
    await db().from("installation_admins").upsert({ person_id: person }).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", person); });
    await expect(renameOrganisation({ personId: person }, data!.id as string, "Other")).rejects.toThrow(Forbidden);
    expect(await nameOf(data!.id as string)).toBe(data!.name);
  });

  it("on a self-hosted Installation the Installation Admin renames the implicit Organisation; an ordinary Owner and a hosted-style Organisation cannot", async () => {
    const w = await ws();
    const operator = await w.person("owner");
    const owner = await w.person("owner");
    const { data } = await db().from("organisations").select("id, name").eq("implicit", true).limit(1).single();
    await expect(renameOrganisation({ personId: owner }, data!.id as string, "Mine")).rejects.toThrow(Forbidden);
    expect(await organisationToRename({ personId: owner, workspaceId: w.id })).toBeNull();
    await db().from("installation_admins").upsert({ person_id: operator }).throwOnError();
    cleanups.push(async () => { await db().from("installation_admins").delete().eq("person_id", operator); });
    cleanups.push(async () => { await db().from("organisations").update({ name: data!.name }).eq("id", data!.id); });
    expect(await organisationToRename({ personId: operator, workspaceId: w.id })).toMatchObject({ id: data!.id });
    await expect(renameOrganisation({ personId: operator }, data!.id as string, " Acme ")).resolves.toEqual({ id: data!.id, name: "Acme" });
    expect(await nameOf(data!.id as string)).toBe("Acme");
    expect(await renamedEntries(w.id)).toBe(1);
  });

  it("refuses an empty, hidden-character or over-long name, and an Access Key", async () => {
    await hostedMode();
    const w = await ws();
    const admin = await w.person("owner");
    const org = await orgOf(w.id);
    const before = await nameOf(org);
    await expect(renameOrganisation({ personId: admin }, org, "   ")).rejects.toThrow(Refused);
    await expect(renameOrganisation({ personId: admin }, org, "Ac​me")).rejects.toThrow(Refused);
    await expect(renameOrganisation({ personId: admin }, org, "x".repeat(81))).rejects.toThrow(Refused);
    await expect(renameOrganisation({ personId: admin }, org, 5)).rejects.toThrow(Refused);
    await expect(renameOrganisation({ personId: admin, key: {} as never }, org, "Fine")).rejects.toThrow(Forbidden);
    expect(await nameOf(org)).toBe(before);
    await expect(renameOrganisation({ personId: admin }, org, "x".repeat(80))).resolves.toMatchObject({ name: "x".repeat(80) });
  });
});
