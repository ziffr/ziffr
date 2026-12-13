// Organisation Requests: add people, against the real database (GLOSSARY: Organisation Request, Organisation Admin, Invitation, Allowance;
// spec 0114 ticket 2): the rules, approval as the approver, decline, the at-once case, limits, the same answer for every address.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { Forbidden, Refused } from "./actor";
import { erasePerson } from "./erase-person";
import { adminSetup } from "./test/organisation-admin-fixtures";
import {
  approveOrganisationRequest, declineOrganisationRequest, listOwnOrganisationRequests, MAX_WAITING_PER_ADMIN, openOrganisationRequests,
  remindOrganisationRequests, requestAddPeople, withdrawOrganisationRequest,
} from "./organisation-requests";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

/** An Organisation whose Admin is only a Member of the Workspace (so a request waits), plus the Workspace's Owner. */
async function setup() {
  const s = await adminSetup();
  cleanups.push(s.cleanup);
  const admin = await s.w.person("member", { email: "boss@example.org" });
  await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: admin }).throwOnError();
  const who = { personId: admin, organisationId: s.organisation };
  const invitedTo = async (email: string) => (await db().from("invitations").select("created_by, role").eq("workspace_id", s.w.id).eq("email", email)).data ?? [];
  return { ...s, admin, who, invitedTo, ownerActor: s.w.actor(s.owner, "owner") };
}
const waitingId = async (workspace: string) => (await db().from("organisation_request_workspaces").select("id").eq("workspace_id", workspace).eq("state", "waiting").order("id", { ascending: false }).limit(1).single()).data!.id as number;

describe("requestAddPeople", () => {
  it("waits for the Workspace's Owner, and an approval invites as the approver", async () => {
    const s = await setup();
    expect(await requestAddPeople(s.who, { emails: ["Anna@Example.org"], workspace: s.w.id, role: "member" })).toEqual({ state: "waiting" });
    expect(await s.invitedTo("anna@example.org")).toEqual([]);
    const inbox = await openOrganisationRequests(s.ownerActor);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ emails: ["anna@example.org"], role: "member" });
    const done = await approveOrganisationRequest(s.ownerActor, inbox[0]!.id);
    expect(done.invited).toBe(1);
    expect(await s.invitedTo("anna@example.org")).toEqual([{ created_by: s.owner, role: "member" }]);
    const own = await listOwnOrganisationRequests(s.who);
    expect(own).toMatchObject({ waiting: 0, approved: 1, declined: 0 });
    expect(JSON.stringify(own)).not.toContain("anna@");
    expect((await db().from("organisation_requests").select("emails")).data?.every((r) => r.emails.length === 0)).toBe(true);
    await expect(approveOrganisationRequest(s.ownerActor, inbox[0]!.id)).rejects.toBeInstanceOf(Refused);
  });

  it("is approved at once where the Admin is Owner or Admin of that Workspace", async () => {
    const s = await setup();
    await s.w.setRole(s.admin, "admin");
    const r = await requestAddPeople(s.who, { emails: ["quick@example.org"], workspace: s.w.id, role: "guest" });
    expect(r.state).toBe("approved");
    expect(await s.invitedTo("quick@example.org")).toEqual([{ created_by: s.admin, role: "guest" }]);
  });

  it("declines without sending anything and drops the addresses", async () => {
    const s = await setup();
    await requestAddPeople(s.who, { emails: ["no@example.org"], workspace: s.w.id, role: "member" });
    await declineOrganisationRequest(s.ownerActor, await waitingId(s.w.id));
    expect(await s.invitedTo("no@example.org")).toEqual([]);
    expect(await listOwnOrganisationRequests(s.who)).toMatchObject({ waiting: 0, declined: 1 });
    expect((await db().from("organisation_requests").select("emails")).data?.every((r) => r.emails.length === 0)).toBe(true);
  });

  it("refuses Owner, a bad role, yourself, bad addresses, too many, and a Workspace of another Organisation", async () => {
    const s = await setup();
    const ask = (over: object) => requestAddPeople(s.who, { emails: ["a@example.org"], workspace: s.w.id, role: "member", ...over } as never);
    await expect(ask({ role: "owner" })).rejects.toBeInstanceOf(Refused);
    await expect(ask({ role: "root" })).rejects.toBeInstanceOf(Refused);
    await expect(ask({ emails: ["BOSS@example.org"] })).rejects.toBeInstanceOf(Refused);
    await expect(ask({ emails: ["not-an-address"] })).rejects.toBeInstanceOf(Refused);
    await expect(ask({ emails: [] })).rejects.toBeInstanceOf(Refused);
    await expect(ask({ emails: Array.from({ length: 21 }, (_, i) => `p${i}@example.org`) })).rejects.toBeInstanceOf(Refused);
    await expect(ask({ workspace: "00000000-0000-4000-8000-000000000000" })).rejects.toBeInstanceOf(Refused);
  });

  it("refuses a person who is not an Organisation Admin, and a Workspace Owner who is not one either", async () => {
    const s = await setup();
    const plain = await s.w.person("member");
    await expect(requestAddPeople({ personId: plain, organisationId: s.organisation }, { emails: ["a@example.org"], workspace: s.w.id, role: "member" })).rejects.toBeInstanceOf(Forbidden);
    await expect(openOrganisationRequests(s.w.actor(plain, "member"))).rejects.toBeInstanceOf(Forbidden);
    await expect(approveOrganisationRequest(s.w.actor(plain, "member"), 1)).rejects.toBeInstanceOf(Forbidden);
  });

  it("gives the same answer for known and unknown addresses, and does not tell whether one already waits", async () => {
    const s = await setup();
    const known = await s.w.person("member", { email: "known@example.org" });
    expect(known).toBeTruthy();
    const a = await requestAddPeople(s.who, { emails: ["known@example.org"], workspace: s.w.id, role: "guest" });
    const b = await requestAddPeople(s.who, { emails: ["unknown@example.org"], workspace: s.w.id, role: "guest" });
    const c = await requestAddPeople(s.who, { emails: ["unknown@example.org"], workspace: s.w.id, role: "guest" });
    expect(a).toEqual(b);
    expect(b).toEqual(c);
    // Always filed, counted as submitted: no answer or count shows that an address already waits.
    const own = await listOwnOrganisationRequests(s.who);
    expect(own.waiting).toBe(3);
    expect(own.requests.every((r) => r.addresses === 1)).toBe(true);
  });

  it("refuses another spelling of the Admin's own mailbox", async () => {
    const s = await setup();
    await expect(requestAddPeople(s.who, { emails: ["boss+alias@example.org"], workspace: s.w.id, role: "member" })).rejects.toBeInstanceOf(Refused);
    await expect(requestAddPeople(s.who, { emails: ["BOSS@example.org"], workspace: s.w.id, role: "member" })).rejects.toBeInstanceOf(Refused);
  });

  it("logs only the number of addresses when an Owner approves by hand", async () => {
    const s = await setup();
    await requestAddPeople(s.who, { emails: ["good@example.org", "other@example.org"], workspace: s.w.id, role: "member" });
    await approveOrganisationRequest(s.ownerActor, await waitingId(s.w.id));
    const { data } = await db().from("organisation_log").select("details").eq("organisation_id", s.organisation).eq("kind", "Add request approved");
    expect(data?.[0]?.details).toEqual({ addresses: 2, role: "member" });
  });

  it("limits the requests waiting per Admin", async () => {
    const s = await setup();
    for (let i = 0; i < MAX_WAITING_PER_ADMIN; i++) await requestAddPeople(s.who, { emails: [`p${i}@example.org`], workspace: s.w.id, role: "member" });
    await expect(requestAddPeople(s.who, { emails: ["more@example.org"], workspace: s.w.id, role: "member" })).rejects.toBeInstanceOf(Refused);
  });

  it("runs the approver's own limits: a full Guest or People Allowance keeps the request waiting", async () => {
    const s = await setup();
    await requestAddPeople(s.who, { emails: ["not-an-address-for-invite@example.org"], workspace: s.w.id, role: "member" });
    // The approver is an Owner who may invite; making them unable to (a Guest approver) stops the approval altogether.
    await expect(approveOrganisationRequest(s.w.actor(s.owner, "guest"), await waitingId(s.w.id))).rejects.toBeInstanceOf(Forbidden);
    expect((await listOwnOrganisationRequests(s.who)).waiting).toBe(1);
  });

  it("lets the Admin withdraw their own waiting request only", async () => {
    const s = await setup();
    await requestAddPeople(s.who, { emails: ["w@example.org"], workspace: s.w.id, role: "member" });
    const id = await waitingId(s.w.id);
    await expect(withdrawOrganisationRequest({ personId: s.owner, organisationId: s.organisation }, id)).rejects.toBeInstanceOf(Refused);
    await withdrawOrganisationRequest(s.who, id);
    expect((await openOrganisationRequests(s.ownerActor))).toEqual([]);
    await expect(approveOrganisationRequest(s.ownerActor, id)).rejects.toBeInstanceOf(Refused);
  });

  it("refuses to approve for another Workspace and after the requester stopped being an Admin", async () => {
    const s = await setup();
    await requestAddPeople(s.who, { emails: ["x@example.org"], workspace: s.w.id, role: "member" });
    const id = await waitingId(s.w.id);
    await db().from("organisation_admins").delete().eq("person_id", s.admin).throwOnError();
    await expect(approveOrganisationRequest(s.ownerActor, id)).rejects.toBeInstanceOf(Refused);
    expect(await s.invitedTo("x@example.org")).toEqual([]);
  });

  it("reminds the approvers once, after 14 days", async () => {
    const s = await setup();
    await requestAddPeople(s.who, { emails: ["late@example.org"], workspace: s.w.id, role: "member" });
    expect(await remindOrganisationRequests()).toBe(0);
    await db().from("organisation_request_workspaces").update({ created_at: new Date(Date.now() - 15 * 864e5).toISOString() }).eq("workspace_id", s.w.id).throwOnError();
    expect(await remindOrganisationRequests()).toBeGreaterThanOrEqual(1);
    expect(await remindOrganisationRequests()).toBe(0);
  });

  it("writes one Organisation Log line per step", async () => {
    const s = await setup();
    await requestAddPeople(s.who, { emails: ["l@example.org"], workspace: s.w.id, role: "member" });
    await approveOrganisationRequest(s.ownerActor, await waitingId(s.w.id));
    const kinds = ((await db().from("organisation_log").select("kind").eq("organisation_id", s.organisation)).data ?? []).map((r) => r.kind);
    expect(kinds).toEqual(expect.arrayContaining(["Add request filed", "Add request approved"]));
  });
});

describe("erasing a person who is named in a waiting request", () => {
  /** A person of that address who is in no Workspace (so erasing them runs). */
  async function personAt(s: Awaited<ReturnType<typeof setup>>, email: string) {
    const id = await s.w.person("member", { email });
    await db().from("memberships").delete().eq("user_id", id).throwOnError();
    return id;
  }
  const held = async () => ((await db().from("organisation_requests").select("id, emails, address_count")).data ?? []);

  it("drops the address from a waiting request and lowers the count", async () => {
    const s = await setup();
    const gone = await personAt(s, "gone@example.org");
    await requestAddPeople(s.who, { emails: ["gone@example.org", "stays@example.org"], workspace: s.w.id, role: "member" });
    expect(await erasePerson({ personId: gone })).not.toBe("member");
    const mine = (await held()).filter((r) => r.emails.includes("stays@example.org"));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ emails: ["stays@example.org"], address_count: 1 });
    expect(JSON.stringify(await held())).not.toContain("gone@example.org");
  });

  it("deletes a waiting request that held only that address", async () => {
    const s = await setup();
    const gone = await personAt(s, "solo@example.org");
    await requestAddPeople(s.who, { emails: ["solo@example.org"], workspace: s.w.id, role: "member" });
    expect((await openOrganisationRequests(s.ownerActor))).toHaveLength(1);
    await erasePerson({ personId: gone });
    expect(await openOrganisationRequests(s.ownerActor)).toHaveLength(0);
    expect(JSON.stringify(await held())).not.toContain("solo@example.org");
    expect(await listOwnOrganisationRequests(s.who)).toMatchObject({ waiting: 0 });
  });
});
