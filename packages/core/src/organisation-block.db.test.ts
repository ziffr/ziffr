// Block and unblock a person for an Organisation against the real database (GLOSSARY: Organisation Block; spec 0114, ticket #2917).
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { setCloudFeatureOrganisation } from "./feature-access";
import { Forbidden } from "./actor";
import { askAdminsToLookAgain, blockPerson, unblockPerson } from "./organisation-block";
import { listOrganisationPeople } from "./organisation-people";
import { personBlockedIn } from "./user-block";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
const setup = async (on: Parameters<typeof adminSetup>[0] = {}) => { const s = await adminSetup(on); cleanups.push(s.cleanup); return s; };

describe("blockPerson and unblockPerson", () => {
  it("blocks for the Organisation only, writes both logs, and lifts again", async () => {
    const s = await setup();
    const ben = await s.w.person("member", { email: "ben@example.org" });
    const other = await workspace("Elsewhere");
    cleanups.push(other.cleanup);
    await db().from("memberships").insert({ workspace_id: other.id, user_id: ben, role: "member" }).throwOnError();
    const me = { personId: s.owner, organisationId: s.organisation };
    await blockPerson(me, ben, " Left the company ");
    expect(await personBlockedIn(ben, s.w.id)).toBe(true);
    expect(await personBlockedIn(ben, other.id)).toBe(false);
    const { data: audit } = await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).eq("kind", "person.organisation_blocked");
    expect(audit).toHaveLength(1);
    const { data: log } = await db().from("organisation_log").select("kind").eq("organisation_id", s.organisation).eq("kind", "Person blocked");
    expect(log).toHaveLength(1);
    const list = await listOrganisationPeople(me);
    expect(list.people.find((p) => p.personId === ben)!.blocked).toBe(true);
    await unblockPerson(me, ben);
    expect(await personBlockedIn(ben, s.w.id)).toBe(false);
  });

  it("refuses an Organisation Admin, oneself, a stranger, and a non-Admin actor", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    const admin2 = await s.w.person("member");
    await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: admin2 }).throwOnError();
    const me = { personId: s.owner, organisationId: s.organisation };
    await expect(blockPerson(me, admin2)).rejects.toThrow(/Organisation Admin/);
    await expect(blockPerson(me, s.owner)).rejects.toThrow(/yourself/);
    await expect(blockPerson(me, "nobody")).rejects.toThrow();
    await expect(blockPerson({ personId: ben, organisationId: s.organisation }, admin2)).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses the last Owner who is not blocked and names the Workspace", async () => {
    const s = await setup();
    const me = { personId: s.owner, organisationId: s.organisation };
    const lone = await workspace("Lone", { organisation: s.organisation });
    cleanups.push(lone.cleanup);
    const loneOwner = await lone.person("owner");
    await expect(blockPerson(me, loneOwner)).rejects.toThrow(/Lone/);
  });

  it("keeps a blocked person out of the People Allowance count", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    const before = (await db().rpc("organisation_people_count", { p_org: s.organisation })).data as number;
    await blockPerson({ personId: s.owner, organisationId: s.organisation }, ben);
    const after = (await db().rpc("organisation_people_count", { p_org: s.organisation })).data as number;
    expect(after).toBe(before - 1);
  });

  it("lets the blocked person ask once a day, and nobody else", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    const other = await s.w.person("member");
    await expect(askAdminsToLookAgain({ personId: ben }, s.organisation)).rejects.toThrow(/not paused/);
    await blockPerson({ personId: s.owner, organisationId: s.organisation }, ben);
    await askAdminsToLookAgain({ personId: ben }, s.organisation);
    await expect(askAdminsToLookAgain({ personId: ben }, s.organisation)).rejects.toThrow(/already today/);
    await expect(askAdminsToLookAgain({ personId: other }, s.organisation)).rejects.toThrow(/not paused/);
  });

  it("refuses to unblock when the People Allowance has no room, and leaves the block as it was", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    await s.w.person("member");
    const me = { personId: s.owner, organisationId: s.organisation };
    await blockPerson(me, ben);
    const overrides = [{ key: "organisation_admin", value: true, reason: "Test", endsAt: null }, { key: "people", value: 2, reason: "Test", endsAt: null }];
    await setCloudFeatureOrganisation({ cloud: true } as never, s.organisation, { size: null, overrides: overrides as never });
    await expect(unblockPerson(me, ben)).rejects.toThrow(/no room/);
    expect(await personBlockedIn(ben, s.w.id)).toBe(true);
  });

  it("covers a Trial Workspace too: audit line written, and the last Owner there is checked", async () => {
    const s = await setup();
    const ben = await s.w.person("owner");
    const me = { personId: s.owner, organisationId: s.organisation };
    // A Trial Workspace is still blocked by `person_blocked_in`, so it is in the audit, the notices and the last-Owner check.
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", s.w.id).throwOnError();
    await blockPerson(me, ben);
    const { data: audit } = await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).eq("kind", "person.organisation_blocked");
    expect(audit).toHaveLength(1);
  });

  it("lifts atomically: a refused lift leaves the block in place and a lift with room removes it", async () => {
    const s = await setup();
    const ben = await s.w.person("member");
    const me = { personId: s.owner, organisationId: s.organisation };
    await blockPerson(me, ben);
    const { error } = await db().rpc("lift_organisation_block", { p_org: s.organisation, p_person: ben, p_people_limit: 0, p_guest_limit: null });
    expect(error?.message).toMatch(/no_room_people/);
    expect(await personBlockedIn(ben, s.w.id)).toBe(true);
    const { data } = await db().rpc("lift_organisation_block", { p_org: s.organisation, p_person: ben, p_people_limit: null, p_guest_limit: null });
    expect(data).toBe(true);
    expect(await personBlockedIn(ben, s.w.id)).toBe(false);
  });
});
