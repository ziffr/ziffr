// Which Organisation a new Workspace joins, said before it is made, and the refusal of one the person does not administer
// (GLOSSARY: Organisation, Organisation Admin; #2105), against the real database.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { createOrganisation } from "./organisations";
import { checkChosenOrganisation, newWorkspacePlacement, NOT_YOUR_ORGANISATION, organisationNamesOfWorkspaces } from "./new-workspace-placement";
import { createWorkspace } from "./page-data";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

async function hostedMode() {
  await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
  cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED"); });
}
async function somebody(): Promise<string> {
  const id = `t-${randomUUID()}`;
  await db().from("profiles").insert({ id, name: `Place ${id.slice(2, 6)}`, role: "", color: "#000" }).throwOnError();
  cleanups.push(async () => { await db().from("profiles").delete().eq("id", id); });
  return id;
}
async function made(personId: string, name: string, organisationId?: string): Promise<string> {
  const id = await createWorkspace(personId, name, organisationId);
  cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); });
  return id;
}
const orgOf = async (workspaceId: string) => (await db().from("workspaces").select("organisation_id").eq("id", workspaceId).single().throwOnError()).data!.organisation_id as string;

describe("where a new Workspace goes (#2105)", () => {
  it("says nothing on a self-hosted Installation", async () => {
    expect(await newWorkspacePlacement(await somebody())).toEqual({ kind: "none" });
  });

  it("says a new Organisation starts for a person who administers none, also for a mere Member elsewhere", async () => {
    await hostedMode();
    const elsewhere = await workspace("Elsewhere");
    cleanups.push(elsewhere.cleanup);
    const person = await somebody();
    await db().from("memberships").insert({ workspace_id: elsewhere.id, user_id: person, role: "member" }).throwOnError();
    expect(await newWorkspacePlacement(person)).toEqual({ kind: "new", name: expect.stringMatching(/Organisation$/) });
  });

  it("names the one Organisation a person administers, and joins it", async () => {
    await hostedMode();
    const person = await somebody();
    const first = await made(person, "First");
    const p = await newWorkspacePlacement(person);
    expect(p.kind).toBe("one");
    if (p.kind === "one") expect(p.organisation.id).toBe(await orgOf(first));
  });

  it("offers a picker with names and counts for two Organisations, the oldest preselected, and honours the choice", async () => {
    await hostedMode();
    const person = await somebody();
    const first = await made(person, "First");
    const second = await createOrganisation({ personId: person }, "Second org");
    cleanups.push(async () => { await db().from("organisations").delete().eq("id", second.id); });
    const p = await newWorkspacePlacement(person);
    expect(p.kind).toBe("pick");
    if (p.kind !== "pick") return;
    expect(p.preselected).toBe(await orgOf(first));
    expect(p.organisations.map((o) => o.id)).toContain(second.id);
    expect(p.organisations.find((o) => o.id === second.id)?.workspaces).toBe(0);
    const chosen = await made(person, "Chosen", second.id);
    expect(await orgOf(chosen)).toBe(second.id);
  });

  it("refuses an Organisation the person does not administer, in plain words, and makes nothing", async () => {
    await hostedMode();
    const admin = await somebody();
    const other = await somebody();
    const theirs = await orgOf(await made(admin, "Theirs"));
    await made(other, "Mine");
    await expect(createWorkspace(other, "Sneaky", theirs)).rejects.toThrow(NOT_YOUR_ORGANISATION);
    await expect(checkChosenOrganisation(other, "not-an-id")).rejects.toThrow(NOT_YOUR_ORGANISATION);
    const { data } = await db().from("workspaces").select("id").eq("name", "Sneaky");
    expect(data ?? []).toHaveLength(0);
  });

  it("refuses a chosen implicit Organisation, even for its admin", async () => {
    await hostedMode();
    const person = await somebody();
    await made(person, "Mine");
    const { data } = await db().from("organisations").select("id").eq("implicit", true).limit(1).single();
    await db().from("organisation_admins").insert({ organisation_id: data!.id, person_id: person }).throwOnError();
    cleanups.push(async () => { await db().from("organisation_admins").delete().eq("organisation_id", data!.id).eq("person_id", person); });
    await expect(checkChosenOrganisation(person, data!.id as string)).rejects.toThrow(NOT_YOUR_ORGANISATION);
  });

  it("counts a Trial Workspace in the picker", async () => {
    await hostedMode();
    const person = await somebody();
    const first = await made(person, "First");
    const second = await createOrganisation({ personId: person }, "Second org");
    cleanups.push(async () => { await db().from("organisations").delete().eq("id", second.id); });
    const trial = await made(person, "Trial", second.id);
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 864e5).toISOString() }).eq("id", trial).throwOnError();
    const p = await newWorkspacePlacement(person);
    expect(p.kind).toBe("pick");
    if (p.kind === "pick") {
      expect(p.organisations.find((o) => o.id === second.id)?.workspaces).toBe(1);
    }
    void first;
  });

  it("refuses any chosen Organisation on a self-hosted Installation", async () => {
    await expect(checkChosenOrganisation(await somebody(), randomUUID())).rejects.toThrow(NOT_YOUR_ORGANISATION);
  });

  it("labels Workspaces by Organisation only for a person in more than one", async () => {
    await hostedMode();
    const person = await somebody();
    const a = await made(person, "A");
    const second = await createOrganisation({ personId: person }, "Second org");
    cleanups.push(async () => { await db().from("organisations").delete().eq("id", second.id); });
    const b = await made(person, "B", second.id);
    const both = await organisationNamesOfWorkspaces([{ id: a, role: "owner" }, { id: b, role: "owner" }]);
    expect(both?.get(b)).toBe("Second org");
    // A Workspace in a real (per-person) Organisation keeps its heading; the implicit one's is never given out (#2116, the
    // rule itself is unit-tested in switcher-organisation-labels.test.ts).
    expect(both?.has(a)).toBe(true);
    expect([...(both?.values() ?? [])]).not.toContain("Installation");
    expect(await organisationNamesOfWorkspaces([{ id: a, role: "owner" }])).toBeNull();
    const a2 = await made(person, "A2");
    expect(await organisationNamesOfWorkspaces([{ id: a, role: "owner" }, { id: a2, role: "owner" }])).toBeNull();
  });
});
