// A new Workspace joins its creator's Organisation (GLOSSARY: Organisation; #2103, spec 0086), against the real database:
// on a hosted Installation the second Workspace a person owns lands in the Organisation of the first; being only a Member
// elsewhere joins nothing; the first Workspace gets an Organisation of its own.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { createWorkspace } from "./page-data";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

/** Tells the Installation it is hosted for the rest of the test. */
async function hostedMode() {
  await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError();
  cleanups.push(async () => { await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED"); });
}
async function somebody(): Promise<string> {
  const id = `t-${randomUUID()}`;
  await db().from("profiles").insert({ id, name: `Org ${id.slice(2, 6)}`, role: "", color: "#000" }).throwOnError();
  cleanups.push(async () => { await db().from("profiles").delete().eq("id", id); });
  return id;
}
/** Makes a Workspace through the core and removes it after the test. */
async function made(personId: string, name: string): Promise<string> {
  const id = await createWorkspace(personId, name);
  cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); });
  return id;
}
const orgOf = async (workspaceId: string) => (await db().from("workspaces").select("organisation_id").eq("id", workspaceId).single().throwOnError()).data!.organisation_id as string;

describe("a new Workspace on a hosted Installation (#2103)", () => {
  it("gets a new Organisation for a person's first Workspace", async () => {
    await hostedMode();
    const person = await somebody();
    expect(await orgOf(await made(person, "First"))).toBeTruthy();
  });

  it("joins the Organisation of the earliest Workspace the person owns", async () => {
    await hostedMode();
    const person = await somebody();
    const first = await made(person, "First");
    const second = await made(person, "Second");
    const third = await made(person, "Third");
    expect(await orgOf(second)).toBe(await orgOf(first));
    expect(await orgOf(third)).toBe(await orgOf(first));
  });

  it("does not join an Organisation the person is only a Member of", async () => {
    await hostedMode();
    const other = await workspace("Elsewhere");
    cleanups.push(other.cleanup);
    const person = await somebody();
    await db().from("memberships").insert({ workspace_id: other.id, user_id: person, role: "member" }).throwOnError();
    const mine = await made(person, "Mine");
    expect(await orgOf(mine)).not.toBe(await orgOf(other.id));
  });
});
