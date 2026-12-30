// An Organisation Block outlives the blocked person's account (GLOSSARY: Organisation Block; spec 0114), against the real database.
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { unblockDeletedAccount } from "./organisation-block";
import { applyRememberedBlocks, rememberBlocks, rewrapOrganisationBlockKey } from "./organisation-block-memory";
import { listOrganisationPeople } from "./organisation-people";
import { personBlockedIn } from "./user-block";
import { adminSetup, blockInOrganisationOf } from "./test/organisation-admin-fixtures";

vi.mock("./organisation-people", async (importOriginal) => ({ ...(await importOriginal<typeof import("./organisation-people")>()), tell: vi.fn(async () => {}) }));

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

/** A new account's person, as sign-in makes one. */
async function newPerson(name: string, email: string | null): Promise<string> {
  const id = randomUUID();
  await db().from("profiles").insert({ id, name, email, role: "", color: "#000000" }).throwOnError();
  cleanups.push(async () => { await db().from("organisation_blocks").delete().eq("person_id", id); await db().from("profiles").delete().eq("id", id); });
  return id;
}

/** A blocked person of the Organisation who has left its Workspaces and then deleted their account. */
async function blockedThenDeleted() {
  const s = await adminSetup();
  cleanups.push(s.cleanup);
  const email = `gone-${randomUUID()}@example.org`;
  const ben = await s.w.person("member", { email, signIn: true });
  await db().from("profiles").update({ name: "Ben Gone" }).eq("id", ben).throwOnError();
  await blockInOrganisationOf(s.w.id, ben);
  await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", ben).throwOnError();
  await erasePerson({ personId: ben });
  return { s, ben, email, me: { personId: s.owner, organisationId: s.organisation } };
}

const rowsOf = async (organisation: string) =>
  (await db().from("organisation_blocks").select("person_id, match_hashes, former_name").eq("organisation_id", organisation).throwOnError()).data!;

describe("a block after the account is deleted", () => {
  it("keeps a hash and the name, never the address, and shows the Admin the entry", async () => {
    const { s, ben, email, me } = await blockedThenDeleted();
    const [row] = await rowsOf(s.organisation);
    expect(row).toMatchObject({ person_id: ben, former_name: "Ben Gone" });
    // The profile's address and the sign-in's, which differ for this person.
    expect(row.match_hashes).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/), expect.stringMatching(/^[0-9a-f]{64}$/)]);
    expect(JSON.stringify(row)).not.toContain(email);
    const list = await listOrganisationPeople(me);
    expect(list.deletedBlocks).toEqual([expect.objectContaining({ blockId: expect.any(String), name: "Ben Gone" })]);
    expect(JSON.stringify(list.deletedBlocks)).not.toContain(ben);
    expect(JSON.stringify(list)).not.toContain(email);
  });

  it("applies to a later account with that address, however it is written, and to no other", async () => {
    const { s, email, me } = await blockedThenDeleted();
    const stranger = await newPerson("Sam", null);
    await applyRememberedBlocks(stranger, `other-${email}`);
    expect(await personBlockedIn(stranger, s.w.id)).toBe(false);
    const before = (await listOrganisationPeople(me)).deletedBlocks;
    const again = await newPerson("New Name", null);
    await applyRememberedBlocks(again, `  ${email.toUpperCase()} `);
    expect(await personBlockedIn(again, s.w.id)).toBe(true);
    // The Admins see the same entry as before: neither the new name nor that anyone signed up.
    const after = (await listOrganisationPeople(me)).deletedBlocks;
    expect(after).toEqual(before);
    await unblockDeletedAccount(me, after[0].blockId);
    expect(await personBlockedIn(again, s.w.id)).toBe(false);
    expect(await rowsOf(s.organisation)).toEqual([]);
    const { data: log } = await db().from("organisation_log").select("subject_person_id").eq("organisation_id", s.organisation).eq("kind", "Person unblocked").throwOnError();
    expect(log).toEqual([{ subject_person_id: null }]);
  });

  it("is lifted before anyone signs up, and then nothing applies", async () => {
    const { s, email, me } = await blockedThenDeleted();
    await unblockDeletedAccount(me, (await listOrganisationPeople(me)).deletedBlocks[0].blockId);
    const again = await newPerson("Ben Again", null);
    await applyRememberedBlocks(again, email);
    expect(await personBlockedIn(again, s.w.id)).toBe(false);
  });

  it("is never taken from a living account, and never blocks an Organisation Admin", async () => {
    const { s, ben, email, me } = await blockedThenDeleted();
    await applyRememberedBlocks(s.owner, email);
    expect((await rowsOf(s.organisation))[0].person_id).toBe(ben);
    const living = await s.w.person("member", { email: `living-${randomUUID()}@example.org` });
    await blockInOrganisationOf(s.w.id, living);
    await db().from("organisation_blocks").update({ match_hashes: ["x"], former_name: "Living" }).eq("person_id", living).throwOnError();
    const other = await newPerson("Other", null);
    await db().rpc("apply_remembered_organisation_blocks", { p_person: other, p_hashes: ["x"] }).throwOnError();
    expect(await personBlockedIn(other, s.w.id)).toBe(false);
    expect(await personBlockedIn(living, s.w.id)).toBe(true);
    // Stamped but still there: not listed as a deleted account.
    expect((await listOrganisationPeople(me)).deletedBlocks.map((b) => b.name)).toEqual(["Ben Gone"]);
  });

  it("keeps both ways of signing in when one takes the block over, and lifting frees both accounts", async () => {
    const s = await adminSetup();
    cleanups.push(s.cleanup);
    const email = `two-${randomUUID()}@example.org`;
    const identities = [{ provider: "azure", identity_data: { sub: `sub-${randomUUID()}` } }];
    const ben = await s.w.person("member", { email, signIn: true });
    await blockInOrganisationOf(s.w.id, ben);
    await db().from("memberships").delete().eq("user_id", ben).throwOnError();
    const spy = vi.spyOn(db().auth.admin, "getUserById").mockResolvedValue({ data: { user: { app_metadata: { provider: "azure" }, identities } }, error: null } as never);
    await erasePerson({ personId: ben });
    spy.mockRestore();
    const me = { personId: s.owner, organisationId: s.organisation };
    const first = await newPerson("First", null);
    await applyRememberedBlocks(first, email);
    const second = await newPerson("Second", null);
    await applyRememberedBlocks(second, null, identities);
    expect(await personBlockedIn(first, s.w.id)).toBe(true);
    expect(await personBlockedIn(second, s.w.id)).toBe(true);
    const { deletedBlocks } = await listOrganisationPeople(me);
    expect(deletedBlocks).toEqual([expect.objectContaining({ name: expect.any(String) })]);
    // Asking again changes nothing.
    await applyRememberedBlocks(first, email);
    expect(await rowsOf(s.organisation)).toHaveLength(2);
    await unblockDeletedAccount(me, deletedBlocks[0].blockId);
    expect(await rowsOf(s.organisation)).toEqual([]);
    expect(await personBlockedIn(first, s.w.id)).toBe(false);
    expect(await personBlockedIn(second, s.w.id)).toBe(false);
  });

  it("keeps the remembered block for further accounts when a person who is blocked already matches it", async () => {
    const { s, email, me } = await blockedThenDeleted();
    const other = `other-way-${randomUUID()}@example.org`;
    await db().from("organisation_blocks").update({ match_hashes: [...(await rowsOf(s.organisation))[0].match_hashes!, "other-way"] }).eq("organisation_id", s.organisation).throwOnError();
    const cleo = await s.w.person("member", { email: other });
    await blockInOrganisationOf(s.w.id, cleo);
    await applyRememberedBlocks(cleo, email);
    const next = await newPerson("Next", null);
    await db().rpc("apply_remembered_organisation_blocks", { p_person: next, p_hashes: ["other-way"] }).throwOnError();
    expect(await personBlockedIn(next, s.w.id)).toBe(true);
    expect(await personBlockedIn(cleo, s.w.id)).toBe(true);
    // Cleo is listed as herself; the remembered entry keeps its own name.
    expect((await listOrganisationPeople(me)).deletedBlocks.map((b) => b.name)).toEqual(["Ben Gone"]);
  });

  it("remembers the profile's address and the proven sign-in address, on the block that moved on too", async () => {
    const s = await adminSetup();
    cleanups.push(s.cleanup);
    const [shown, proven] = [`shown-${randomUUID()}@example.org`, `proven-${randomUUID()}@example.org`];
    const ben = await s.w.person("member", { email: shown, signIn: true });
    await blockInOrganisationOf(s.w.id, ben);
    await db().from("memberships").delete().eq("user_id", ben).throwOnError();
    const spy = vi.spyOn(db().auth.admin, "getUserById").mockResolvedValue({ data: { user: { email: proven, email_confirmed_at: new Date().toISOString(), app_metadata: { provider: "email" }, identities: [] } }, error: null } as never);
    await erasePerson({ personId: ben });
    spy.mockRestore();
    expect((await rowsOf(s.organisation))[0].match_hashes).toHaveLength(2);
    const first = await newPerson("First", null);
    await applyRememberedBlocks(first, proven);
    const second = await newPerson("Second", null);
    await applyRememberedBlocks(second, shown);
    expect(await personBlockedIn(first, s.w.id)).toBe(true);
    expect(await personBlockedIn(second, s.w.id)).toBe(true);
  });

  it("refuses erasing an account whose block was not remembered", async () => {
    const s = await adminSetup();
    cleanups.push(s.cleanup);
    const ben = await s.w.person("member", { email: `kept-${randomUUID()}@example.org`, signIn: true });
    await blockInOrganisationOf(s.w.id, ben);
    const { error } = await db().from("profiles").update({ erased_at: new Date().toISOString() }).eq("id", ben);
    expect(error?.message).toContain("organisation_block_unremembered");
  });

  it("refuses the deletion of an account whose block has no hash, by any path", async () => {
    const s = await adminSetup();
    cleanups.push(s.cleanup);
    const ben = await s.w.person("member", { email: `lone-${randomUUID()}@example.org`, signIn: true });
    await blockInOrganisationOf(s.w.id, ben);
    await db().from("memberships").delete().eq("user_id", ben).throwOnError();
    const { error } = await db().rpc("delete_lone_person", { p_person: ben });
    expect(error?.message).toContain("organisation_block_unremembered");
    await rememberBlocks(ben);
    await db().rpc("delete_lone_person", { p_person: ben }).throwOnError();
    expect((await rowsOf(s.organisation))[0].former_name).toBeTruthy();
  });

  it("still matches after the Installation's secrets key was changed", async () => {
    const [first, second] = [randomBytes(32).toString("base64"), randomBytes(32).toString("base64")];
    const drop = () => db().from("organisation_block_key").delete().eq("id", 1).throwOnError();
    await drop();
    cleanups.push(async () => { vi.unstubAllEnvs(); await drop(); });
    vi.stubEnv("ZIFFR_SECRETS_KEY", first);
    const { s, email } = await blockedThenDeleted();
    vi.stubEnv("ZIFFR_SECRETS_KEY", second);
    vi.stubEnv("ZIFFR_SECRETS_KEY_PREVIOUS", first);
    await rewrapOrganisationBlockKey();
    vi.stubEnv("ZIFFR_SECRETS_KEY_PREVIOUS", "");
    const again = await newPerson("Ben Again", null);
    await applyRememberedBlocks(again, email);
    expect(await personBlockedIn(again, s.w.id)).toBe(true);
  });

  it.each([
    ["keeps a Microsoft account's block by the provider's id", [{ provider: "azure", id: "row", identity_data: { sub: `sub-${randomUUID()}` } }]],
    ["lists a block even when nothing of the account can be matched", []],
  ])("%s", async (_title, identities) => {
    const s = await adminSetup();
    cleanups.push(s.cleanup);
    const ben = await s.w.person("member", { signIn: true });
    await db().from("profiles").update({ email: null }).eq("id", ben).throwOnError();
    await blockInOrganisationOf(s.w.id, ben);
    await db().from("memberships").delete().eq("user_id", ben).throwOnError();
    expect((await db().rpc("delete_lone_person", { p_person: ben })).error?.message).toContain("organisation_block_unremembered");
    const spy = vi.spyOn(db().auth.admin, "getUserById").mockResolvedValue({ data: { user: { app_metadata: { provider: "azure" }, identities } }, error: null } as never);
    await erasePerson({ personId: ben });
    spy.mockRestore();
    const me = { personId: s.owner, organisationId: s.organisation };
    expect((await listOrganisationPeople(me)).deletedBlocks).toHaveLength(1);
    if (!identities.length) return;
    const other = await newPerson("Other", null);
    await applyRememberedBlocks(other, null, [{ provider: "azure", identity_data: { sub: "someone-else" } }]);
    expect(await personBlockedIn(other, s.w.id)).toBe(false);
    const again = await newPerson("Again", null);
    await applyRememberedBlocks(again, null, identities);
    expect(await personBlockedIn(again, s.w.id)).toBe(true);
  });
});
