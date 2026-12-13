// "Add people without asking", against the real database (GLOSSARY: Organisation Admin, Organisation Request; spec 0114 ticket 7): off by
// default, only an Owner switches it, a Member or Guest is added at once only while it is on and only for the Admin's own Organisation,
// Owner and Admin roles still wait, the Owners are told, it is logged twice, and nothing else can add without asking.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { Forbidden } from "./actor";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { addWithoutAskingState, AUTO_ADDS_PER_ADMIN_PER_HOUR, setAddWithoutAsking } from "./organisation-auto-approval";
import { organisationLog } from "./organisation-log-screen";
import { openOrganisationRequests, requestAddPeople } from "./organisation-requests";
import * as deliveries from "./deliveries";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const c of cleanups.splice(0).reverse()) await c(); });

/** An Organisation whose Admin is only a Member of the Workspace, plus the Workspace's Owner. */
async function setup() {
  const s = await adminSetup();
  cleanups.push(s.cleanup);
  const admin = await s.w.person("member", { email: "boss@example.org" });
  await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: admin }).throwOnError();
  const who = { personId: admin, organisationId: s.organisation };
  const invitedTo = async (email: string) => (await db().from("invitations").select("created_by, role").eq("workspace_id", s.w.id).eq("email", email)).data ?? [];
  return { ...s, admin, who, invitedTo, ownerActor: s.w.actor(s.owner, "owner") };
}

describe("add people without asking", () => {
  it("is off by default and a request waits", async () => {
    const s = await setup();
    expect(await addWithoutAskingState(s.ownerActor)).toEqual({ available: true, on: false });
    expect(await requestAddPeople(s.who, { emails: ["a@example.org"], workspace: s.w.id, role: "member" })).toEqual({ state: "waiting" });
    expect(await s.invitedTo("a@example.org")).toEqual([]);
    expect(await openOrganisationRequests(s.ownerActor)).toHaveLength(1);
  });

  it("only an Owner of the Workspace may switch it", async () => {
    const s = await setup();
    await expect(setAddWithoutAsking(s.w.actor(s.admin, "member"), true)).rejects.toBeInstanceOf(Forbidden);
    const second = await s.w.person("admin");
    await expect(setAddWithoutAsking(s.w.actor(second, "admin"), true)).rejects.toBeInstanceOf(Forbidden);
    await expect(addWithoutAskingState(s.w.actor(second, "admin"))).rejects.toBeInstanceOf(Forbidden);
    const guest = await s.w.person("guest");
    await expect(setAddWithoutAsking(s.w.actor(guest, "guest"), true)).rejects.toBeInstanceOf(Forbidden);
    const { data } = await db().from("workspaces").select("org_auto_add").eq("id", s.w.id).single();
    expect(data?.org_auto_add).toBe(false);
  });

  it("adds a Member or Guest at once, as the Owner, tells the Owners, and logs both ways", async () => {
    const s = await setup();
    const notice = vi.spyOn(deliveries, "deliverNotice").mockResolvedValue(undefined as never);
    await setAddWithoutAsking(s.ownerActor, true);
    expect(await requestAddPeople(s.who, { emails: ["m@example.org"], workspace: s.w.id, role: "member" })).toEqual({ state: "approved" });
    expect(await requestAddPeople(s.who, { emails: ["g@example.org"], workspace: s.w.id, role: "guest" })).toEqual({ state: "approved" });
    expect(await s.invitedTo("m@example.org")).toEqual([{ created_by: s.owner, role: "member" }]);
    expect(await s.invitedTo("g@example.org")).toEqual([{ created_by: s.owner, role: "guest" }]);
    expect(await openOrganisationRequests(s.ownerActor)).toEqual([]);
    expect(notice.mock.calls.some(([, n]) => n.recipientId === s.owner && /added one person .* as a Member/.test(n.text))).toBe(true);
    const audit = (await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).eq("kind", "org_add.on")).data ?? [];
    expect(audit).toHaveLength(1);
    const log = await organisationLog(s.who, {});
    expect(log.entries.map((e) => e.kind)).toEqual(expect.arrayContaining(["Adding without asking on", "Add request approved"]));
  });

  it("an Owner or Admin role still waits, even with the switch on", async () => {
    const s = await setup();
    await setAddWithoutAsking(s.ownerActor, true);
    expect(await requestAddPeople(s.who, { emails: ["adm@example.org"], workspace: s.w.id, role: "admin" })).toEqual({ state: "waiting" });
    await expect(requestAddPeople(s.who, { emails: ["own@example.org"], workspace: s.w.id, role: "owner" })).rejects.toThrow();
    expect(await s.invitedTo("adm@example.org")).toEqual([]);
    expect(await openOrganisationRequests(s.ownerActor)).toHaveLength(1);
  });

  it("switching off stops it at once, and is logged", async () => {
    const s = await setup();
    await setAddWithoutAsking(s.ownerActor, true);
    await setAddWithoutAsking(s.ownerActor, false);
    expect(await requestAddPeople(s.who, { emails: ["late@example.org"], workspace: s.w.id, role: "member" })).toEqual({ state: "waiting" });
    expect(await s.invitedTo("late@example.org")).toEqual([]);
    const log = await organisationLog(s.who, { kind: "Adding without asking off" });
    expect(log.entries).toHaveLength(1);
    expect((await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).eq("kind", "org_add.off")).data).toHaveLength(1);
  });

  it("does nothing when the Owner who switched it on is no longer an Owner there", async () => {
    const s = await setup();
    await setAddWithoutAsking(s.ownerActor, true);
    await s.w.person("owner");
    await s.w.setRole(s.owner, "member");
    expect(await requestAddPeople(s.who, { emails: ["x@example.org"], workspace: s.w.id, role: "member" })).toEqual({ state: "waiting" });
    expect(await s.invitedTo("x@example.org")).toEqual([]);
  });

  it("an Admin of another Organisation cannot use it, nor flip this Workspace's switch", async () => {
    const s = await setup();
    await setAddWithoutAsking(s.ownerActor, true);
    const other = await adminSetup({ hosted: false });
    cleanups.push(other.cleanup);
    await expect(requestAddPeople({ personId: other.owner, organisationId: other.organisation }, { emails: ["z@example.org"], workspace: s.w.id, role: "member" })).rejects.toThrow();
    expect(await s.invitedTo("z@example.org")).toEqual([]);
    // An Owner elsewhere acts only in their own Workspace: their call changes their own switch, never this one.
    await setAddWithoutAsking(other.w.actor(other.owner, "owner"), true);
    await setAddWithoutAsking(other.w.actor(other.owner, "owner"), false);
    expect((await db().from("workspaces").select("org_auto_add").eq("id", s.w.id).single()).data?.org_auto_add).toBe(true);
  });

  it("the per-Admin hourly limit holds: further requests wait for an Owner", async () => {
    const s = await setup();
    await setAddWithoutAsking(s.ownerActor, true);
    for (let i = 0; i < AUTO_ADDS_PER_ADMIN_PER_HOUR; i++) {
      expect((await requestAddPeople(s.who, { emails: [`p${i}@example.org`], workspace: s.w.id, role: "member" })).state).toBe("approved");
    }
    expect(await requestAddPeople(s.who, { emails: ["over@example.org"], workspace: s.w.id, role: "member" })).toEqual({ state: "waiting" });
    expect(await s.invitedTo("over@example.org")).toEqual([]);
  });

  it("a switch with no Owner behind it adds nobody: there is no override", async () => {
    const s = await setup();
    await db().from("workspaces").update({ org_auto_add: true, org_auto_add_by: null }).eq("id", s.w.id).throwOnError();
    expect(await requestAddPeople(s.who, { emails: ["n@example.org"], workspace: s.w.id, role: "member" })).toEqual({ state: "waiting" });
  });
});
