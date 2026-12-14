// "Add people without asking", against the real database (GLOSSARY: Organisation Admin, Organisation Request; spec 0114 ticket 7): off by
// default, only an Owner switches it, a Member or Guest is added at once only while it is on and only for the Admin's own Organisation,
// Owner and Admin roles still wait, the Owners are told, it is logged twice, and nothing else can add without asking.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { Forbidden } from "./actor";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { workspace } from "./test/db-fixtures";
import { addWithoutAskingState, AUTO_ADD_PEOPLE_PER_ADMIN_PER_HOUR, AUTO_ADD_PEOPLE_PER_WORKSPACE_PER_HOUR, setAddWithoutAsking } from "./organisation-auto-approval";
import { blockPerson } from "./organisation-block";
import { organisationLog } from "./organisation-log-screen";
import { approveOrganisationRequest, openOrganisationRequests, requestAddPeople } from "./organisation-requests";
import * as deliveries from "./deliveries";

// Pass-through to the real Audit Log, unless a test sets a hook (to fail a line).
const auditHook = { failNext: false, bumpNext: null as null | (() => Promise<void>), bumpOwed: null as null | (() => Promise<void>) };
vi.mock("./audit-log", async (importOriginal) => {
  const real = await importOriginal<typeof import("./audit-log")>();
  return {
    ...real,
    recordAudit: async (...args: Parameters<typeof real.recordAudit>) => {
      if (auditHook.failNext) { auditHook.failNext = false; return false; }
      return real.recordAudit(...args);
    },
    // The switch prepares its lines here and a database function writes them: failing the preparation fails the whole change.
    sealedAuditRowIn: async (...args: Parameters<typeof real.sealedAuditRowIn>) => {
      if (auditHook.failNext) { auditHook.failNext = false; throw new Error("no line"); }
      const row = await real.sealedAuditRowIn(...args);
      if (auditHook.bumpOwed) { const bump = auditHook.bumpOwed; auditHook.bumpOwed = null; await bump(); }
      return row;
    },
    sealedAuditRow: async (...args: Parameters<typeof real.sealedAuditRow>) => {
      if (auditHook.failNext) { auditHook.failNext = false; throw new Error("no line"); }
      const row = await real.sealedAuditRow(...args);
      // Lets a test write a newer line after this one's id was reserved, as a parallel change would.
      if (auditHook.bumpNext) { const bump = auditHook.bumpNext; auditHook.bumpNext = null; await bump(); }
      return row;
    },
  };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { auditHook.failNext = false; auditHook.bumpNext = null; auditHook.bumpOwed = null; vi.restoreAllMocks(); for (const c of cleanups.splice(0).reverse()) await c(); });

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
    expect(await addWithoutAskingState(s.ownerActor)).toEqual({ available: true, on: false, by: null });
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
    // The switch is cleared by the database and reads as off; both logs say so, once.
    const row = (await db().from("workspaces").select("org_auto_add, org_auto_add_by").eq("id", s.w.id).single()).data;
    expect(row).toEqual({ org_auto_add: false, org_auto_add_by: null });
    const other = await s.w.person("owner");
    expect(await addWithoutAskingState(s.w.actor(other, "owner"))).toEqual({ available: true, on: false, by: null });
    expect((await organisationLog(s.who, { kind: "Adding without asking off" })).entries).toHaveLength(1);
    expect((await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).eq("kind", "org_add.off")).data).toHaveLength(1);
  });

  it("an Owner who leaves the Workspace clears the switch", async () => {
    const s = await setup();
    await s.w.person("owner");
    await setAddWithoutAsking(s.ownerActor, true);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.owner).throwOnError();
    expect((await db().from("workspaces").select("org_auto_add").eq("id", s.w.id).single()).data?.org_auto_add).toBe(false);
    expect((await organisationLog(s.who, { kind: "Adding without asking off" })).entries).toHaveLength(1);
  });

  it("a blocked Owner behind the switch: the request waits and the switch reads off", async () => {
    const s = await setup();
    const second = await s.w.person("owner");
    await setAddWithoutAsking(s.w.actor(second, "owner"), true);
    await blockPerson(s.who, second);
    expect(await requestAddPeople(s.who, { emails: ["blk@example.org"], workspace: s.w.id, role: "member" })).toEqual({ state: "waiting" });
    expect(await s.invitedTo("blk@example.org")).toEqual([]);
    expect((await db().from("workspaces").select("org_auto_add, org_auto_add_by").eq("id", s.w.id).single()).data).toEqual({ org_auto_add: false, org_auto_add_by: null });
    expect((await organisationLog(s.who, { kind: "Adding without asking off" })).entries).toHaveLength(1);
  });

  it("the settings card names who switched it on", async () => {
    const s = await setup();
    await setAddWithoutAsking(s.ownerActor, true);
    const state = await addWithoutAskingState(s.ownerActor);
    expect(state.on).toBe(true);
    expect(typeof state.by).toBe("string");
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

  it("counts people, not requests: one request of 20 addresses counts 20", async () => {
    const s = await setup();
    await setAddWithoutAsking(s.ownerActor, true);
    const twenty = (p: string) => Array.from({ length: 20 }, (_, i) => `${p}${i}@example.org`);
    expect((await requestAddPeople(s.who, { emails: twenty("a"), workspace: s.w.id, role: "member" })).state).toBe("approved");
    expect((await requestAddPeople(s.who, { emails: twenty("b"), workspace: s.w.id, role: "member" })).state).toBe("approved");
    expect((await db().from("organisation_request_workspaces").select("auto_people").eq("workspace_id", s.w.id).eq("state", "approved")).data?.map((r) => r.auto_people)).toEqual([20, 20]);
    // 40 so far; 20 more would pass 50 for this Admin: it waits.
    expect(await requestAddPeople(s.who, { emails: twenty("c"), workspace: s.w.id, role: "member" })).toEqual({ state: "waiting" });
    expect(await s.invitedTo("c0@example.org")).toEqual([]);
  });

  it("20 parallel requests of 5 people cannot exceed the cap, and Owners' manual approvals are unaffected", async () => {
    const s = await setup();
    await setAddWithoutAsking(s.ownerActor, true);
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => requestAddPeople(s.who, { emails: [0, 1, 2, 3, 4].map((k) => `q${i}x${k}@example.org`), workspace: s.w.id, role: "member" })));
    const approved = results.filter((r) => r.state === "approved").length;
    expect(approved).toBe(AUTO_ADD_PEOPLE_PER_ADMIN_PER_HOUR / 5);
    expect(AUTO_ADD_PEOPLE_PER_ADMIN_PER_HOUR).toBeLessThanOrEqual(AUTO_ADD_PEOPLE_PER_WORKSPACE_PER_HOUR);
    const sum = (await db().from("organisation_request_workspaces").select("auto_people").eq("workspace_id", s.w.id)).data?.reduce((n, r) => n + r.auto_people, 0);
    expect(sum).toBeLessThanOrEqual(AUTO_ADD_PEOPLE_PER_ADMIN_PER_HOUR);
    // An Owner answers a waiting one by hand: no limit applies.
    const waiting = await openOrganisationRequests(s.ownerActor);
    expect(waiting.length).toBe(20 - approved);
    const done = await approveOrganisationRequest(s.ownerActor, waiting[0].id);
    expect(done.invited).toBe(5);
  });

  it("the Admin hears the same when an address fails, and the Owners' notice lists only those invited", async () => {
    const s = await setup();
    const notice = vi.spyOn(deliveries, "deliverNotice").mockResolvedValue(undefined as never);
    await setAddWithoutAsking(s.ownerActor, true);
    const invitations = await import("./invitations");
    const real = invitations.inviteByEmail;
    vi.spyOn(invitations, "inviteByEmail").mockImplementation(async (a, i) => { if (i.email === "bad@example.org") throw new Error("secret detail"); return real(a, i); });
    expect(await requestAddPeople(s.who, { emails: ["good@example.org", "bad@example.org"], workspace: s.w.id, role: "member" })).toEqual({ state: "approved" });
    expect(await requestAddPeople(s.who, { emails: ["bad@example.org"], workspace: s.w.id, role: "member" })).toEqual({ state: "approved" });
    expect(await openOrganisationRequests(s.ownerActor)).toEqual([]);
    const texts = notice.mock.calls.filter(([, n]) => n.recipientId === s.owner).map(([, n]) => n.text as string);
    const first = texts.find((t) => t.includes("good@example.org"))!;
    expect(first).toMatch(/: good@example\.org\./);
    expect(first).toContain("One address could not be invited (bad@example.org)");
    expect(first).not.toContain("secret detail");
  });

  it("the Organisation Log after a partly failed switch add shows no invited or failed counts", async () => {
    const s = await setup();
    await setAddWithoutAsking(s.ownerActor, true);
    const invitations = await import("./invitations");
    const real = invitations.inviteByEmail;
    vi.spyOn(invitations, "inviteByEmail").mockImplementation(async (a, i) => { if (i.email === "bad@example.org") throw new Error("already a member"); return real(a, i); });
    await requestAddPeople(s.who, { emails: ["good@example.org", "bad@example.org"], workspace: s.w.id, role: "member" });
    const log = JSON.stringify(await organisationLog(s.who));
    expect(log).not.toMatch(/could not be sent/);
    const { data: rows } = await db().from("organisation_log").select("kind, details").eq("organisation_id", s.organisation).eq("kind", "Add request approved");
    expect(rows?.length).toBe(1);
    expect(rows?.[0].details).toEqual(expect.objectContaining({ addresses: 2 }));
    expect(rows?.[0].details).not.toHaveProperty("invited");
    expect(rows?.[0].details).not.toHaveProperty("failed");
  });

  it("one Admin's parallel requests to two Workspaces cannot pass the per-Admin cap", async () => {
    const s = await setup();
    const w2 = await workspace("People two", { organisation: s.organisation });
    cleanups.push(w2.cleanup);
    const owner2 = await w2.person("owner");
    await setAddWithoutAsking(s.ownerActor, true);
    await setAddWithoutAsking(w2.actor(owner2, "owner"), true);
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => requestAddPeople(s.who, { emails: [0, 1, 2, 3, 4].map((k) => `p${i}x${k}@example.org`), workspace: i % 2 ? s.w.id : w2.id, role: "member" })));
    const { data } = await db().from("organisation_request_workspaces").select("auto_people").in("workspace_id", [s.w.id, w2.id]);
    expect(data?.reduce((n, r) => n + r.auto_people, 0)).toBeLessThanOrEqual(AUTO_ADD_PEOPLE_PER_ADMIN_PER_HOUR);
    expect(results.filter((r) => r.state === "approved").length).toBeLessThanOrEqual(AUTO_ADD_PEOPLE_PER_ADMIN_PER_HOUR / 5);
  });

  it("a system switch-off then an Owner switching it on again: the Audit Log has the off line once, then the on line", async () => {
    const s = await setup();
    const other = await s.w.person("owner");
    await setAddWithoutAsking(s.ownerActor, true);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.owner).throwOnError();
    expect((await db().from("workspaces").select("org_auto_add_audit_due").eq("id", s.w.id).single()).data?.org_auto_add_audit_due).toBe(true);
    await setAddWithoutAsking(s.w.actor(other, "owner"), true);
    const kinds = (await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).in("kind", ["org_add.on", "org_add.off"]).order("id")).data?.map((r) => r.kind);
    expect(kinds).toEqual(["org_add.on", "org_add.off", "org_add.on"]);
    expect((await db().from("workspaces").select("org_auto_add_audit_due").eq("id", s.w.id).single()).data?.org_auto_add_audit_due).toBe(false);
  });

  it("a failed Audit Log line keeps the pending off line; switching on stops, and the next try writes it once, before the on line", async () => {
    const s = await setup();
    const other = await s.w.person("owner");
    await setAddWithoutAsking(s.ownerActor, true);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.owner).throwOnError();
    auditHook.failNext = true;
    await expect(setAddWithoutAsking(s.w.actor(other, "owner"), true)).rejects.toThrow();
    expect((await db().from("workspaces").select("org_auto_add_audit_due, org_auto_add").eq("id", s.w.id).single()).data).toMatchObject({ org_auto_add_audit_due: true, org_auto_add: false });
    await setAddWithoutAsking(s.w.actor(other, "owner"), true);
    const kinds = (await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).in("kind", ["org_add.on", "org_add.off"]).order("id")).data?.map((r) => r.kind);
    expect(kinds).toEqual(["org_add.on", "org_add.off", "org_add.on"]);
  });

  it("two Owners switching on at once after a system switch-off: the off line comes before any new on line and the flag ends cleared", async () => {
    const s = await setup();
    const other = await s.w.person("owner");
    const third = await s.w.person("owner");
    await setAddWithoutAsking(s.ownerActor, true);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.owner).throwOnError();
    await Promise.all([setAddWithoutAsking(s.w.actor(other, "owner"), true), setAddWithoutAsking(s.w.actor(third, "owner"), true)]);
    const kinds = (await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).in("kind", ["org_add.on", "org_add.off"]).order("id")).data?.map((r) => r.kind) ?? [];
    expect(kinds).toEqual(["org_add.on", "org_add.off", "org_add.on"]);
    const orgLines = (await db().from("organisation_log").select("kind").eq("workspace_id", s.w.id).order("id")).data?.map((r) => r.kind) ?? [];
    expect(orgLines.filter((k) => k === "Adding without asking on")).toHaveLength(2);
    expect((await db().from("workspaces").select("org_auto_add, org_auto_add_audit_due").eq("id", s.w.id).single()).data).toMatchObject({ org_auto_add: true, org_auto_add_audit_due: false });
  });

  it("a block committed after the page was read is refused: the Owner who was blocked cannot switch it on", async () => {
    const s = await setup();
    const other = await s.w.person("owner");
    const stale = s.w.actor(other, "owner");
    await blockPerson(s.who, other);
    await expect(setAddWithoutAsking(stale, true)).rejects.toBeInstanceOf(Forbidden);
    expect((await db().from("workspaces").select("org_auto_add, org_auto_add_by").eq("id", s.w.id).single()).data).toMatchObject({ org_auto_add: false, org_auto_add_by: null });
  });

  it("a newer line makes it retry with fresh ids, so the newest line is the true one", async () => {
    const s = await setup();
    auditHook.bumpNext = async () => {
      await db().from("audit_events").insert({ workspace_id: s.w.id, actor_id: null, actor_name: "Ziffr", kind: "org_add.off", object_type: "workspace", object_id: s.w.id, object_name: "x", details: {} }).throwOnError();
    };
    await setAddWithoutAsking(s.ownerActor, true);
    const rows = (await db().from("audit_events").select("kind, actor_id").eq("workspace_id", s.w.id).in("kind", ["org_add.on", "org_add.off"]).order("id", { ascending: false })).data ?? [];
    expect(rows[0]).toMatchObject({ kind: "org_add.on", actor_id: s.owner });
    expect((await db().from("workspaces").select("org_auto_add").eq("id", s.w.id).single()).data?.org_auto_add).toBe(true);
  });

  it("the owed off line also takes a fresh id when a newer line got there first", async () => {
    const s = await setup();
    const other = await s.w.person("owner");
    await setAddWithoutAsking(s.ownerActor, true);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.owner).throwOnError();
    auditHook.bumpOwed = async () => {
      await db().from("audit_events").insert({ workspace_id: s.w.id, actor_id: null, actor_name: "Ziffr", kind: "org_add.on", object_type: "workspace", object_id: s.w.id, object_name: "x", details: {} }).throwOnError();
    };
    await addWithoutAskingState(s.w.actor(other, "owner"));
    const kinds = (await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).in("kind", ["org_add.on", "org_add.off"]).order("id")).data?.map((r) => r.kind);
    expect(kinds).toEqual(["org_add.on", "org_add.on", "org_add.off"]);
    expect((await db().from("workspaces").select("org_auto_add_audit_due").eq("id", s.w.id).single()).data?.org_auto_add_audit_due).toBe(false);
  });

  it("a lost race gives an error and writes nothing: a person who stopped being an Owner meanwhile cannot switch it on", async () => {
    const s = await setup();
    const other = await s.w.person("owner");
    const stale = s.w.actor(other, "owner");
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", s.w.id).eq("user_id", other).throwOnError();
    await expect(setAddWithoutAsking(stale, true)).rejects.toBeInstanceOf(Forbidden);
    expect((await db().from("workspaces").select("org_auto_add").eq("id", s.w.id).single()).data?.org_auto_add).toBe(false);
    expect((await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).in("kind", ["org_add.on", "org_add.off"])).data).toEqual([]);
  });

  it("a switch with no Owner behind it adds nobody: there is no override", async () => {
    const s = await setup();
    await db().from("workspaces").update({ org_auto_add: true, org_auto_add_by: null }).eq("id", s.w.id).throwOnError();
    expect(await requestAddPeople(s.who, { emails: ["n@example.org"], workspace: s.w.id, role: "member" })).toEqual({ state: "waiting" });
  });
});
