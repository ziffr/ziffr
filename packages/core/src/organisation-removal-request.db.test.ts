// Removal Requests (waiting kind), against the real database (GLOSSARY: Removal Request, Organisation Admin, Handover; spec 0114
// ticket 4): only the Owners answer, the hand-over runs through removeMember, counts, the sole Owner, one open request, state, withdrawal.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { Forbidden, Refused } from "./actor";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { approveRemovalRequest, removalInbox, requestRemoval } from "./organisation-removal";
import { organisationLog } from "./organisation-log-screen";
import { declineOrganisationRequest, listOwnOrganisationRequests, openOrganisationRequests, withdrawOrganisationRequest } from "./organisation-requests";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

/** An Organisation whose Admin is only a Member of the Workspace, two Owners, and Anna who owns a Metric and has an open Action. */
async function setup() {
  const s = await adminSetup();
  cleanups.push(s.cleanup);
  const admin = await s.w.person("member", { email: `boss-${Math.random().toString(36).slice(2)}@example.org` });
  await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: admin }).throwOnError();
  const second = await s.w.person("owner");
  const anna = await s.w.person("member");
  const metric = await s.w.metric(anna);
  await s.w.action({ metric_id: metric.id, period_start: "2026-01-01", asker_id: s.owner, assignee_id: anna });
  const who = { personId: admin, organisationId: s.organisation };
  const ownerActor = s.w.actor(s.owner, "owner");
  const roleOf = async (p: string) => (await db().from("memberships").select("role").eq("workspace_id", s.w.id).eq("user_id", p).maybeSingle()).data?.role ?? null;
  return { ...s, admin, second, anna, metric, who, ownerActor, roleOf };
}
const waitingId = async (workspace: string) => (await db().from("organisation_request_workspaces").select("id").eq("workspace_id", workspace).eq("state", "waiting").order("id", { ascending: false }).limit(1).single()).data!.id as number;

describe("requestRemoval (waiting)", () => {
  it("changes nothing by itself and shows the Owners the numbers", async () => {
    const s = await setup();
    expect(await requestRemoval(s.who, { personId: s.anna, workspaces: [s.w.id], removeNow: false })).toEqual({ state: "waiting", workspaces: 1 });
    expect(await s.roleOf(s.anna)).toBe("member");
    const inbox = await openOrganisationRequests(s.ownerActor);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ kind: "removal", subjectId: s.anna, emails: [] });
    const detail = await removalInbox(s.ownerActor, s.anna);
    expect(detail.counts).toMatchObject({ metrics: 1, openTasks: 1 });
    expect(detail.defaultSuccessorId).toBe(s.owner);
    expect(detail.successors.map((x) => x.id)).not.toContain(s.anna);
  });

  it("is answered only by an Owner: Remove runs the hand-over, an Admin of the Workspace cannot", async () => {
    const s = await setup();
    await requestRemoval(s.who, { personId: s.anna, workspaces: "all", removeNow: false });
    const id = await waitingId(s.w.id);
    const wsAdmin = await s.w.person("admin");
    await expect(approveRemovalRequest(s.w.actor(wsAdmin, "admin"), id, s.second)).rejects.toThrow();
    await expect(declineOrganisationRequest(s.w.actor(wsAdmin, "admin"), id)).rejects.toBeInstanceOf(Forbidden);
    expect(await openOrganisationRequests(s.w.actor(wsAdmin, "admin"))).toEqual([]);
    await approveRemovalRequest(s.ownerActor, id, s.second);
    expect(await s.roleOf(s.anna)).toBeNull();
    expect((await db().from("metrics").select("owner_id").eq("id", s.metric.id).single()).data?.owner_id).toBe(s.second);
    expect((await db().from("actions").select("assignee_id").eq("workspace_id", s.w.id)).data?.every((a) => a.assignee_id !== s.anna)).toBe(true);
    const { data: log } = await db().from("organisation_log").select("kind").eq("organisation_id", s.organisation).in("kind", ["Removal request filed", "Removal request answered"]);
    expect(log?.map((l) => l.kind).sort()).toEqual(["Removal request answered", "Removal request filed"]);
    await expect(approveRemovalRequest(s.ownerActor, id, s.second)).rejects.toThrow();
  });

  it("Not now leaves everything in place and says so in the log", async () => {
    const s = await setup();
    await requestRemoval(s.who, { personId: s.anna, workspaces: [s.w.id], removeNow: false });
    await declineOrganisationRequest(s.ownerActor, await waitingId(s.w.id));
    expect(await s.roleOf(s.anna)).toBe("member");
    const { data } = await db().from("organisation_log").select("details").eq("kind", "Removal request answered").eq("organisation_id", s.organisation);
    expect(data?.[0]?.details).toMatchObject({ removed: false });
    expect(await listOwnOrganisationRequests(s.who)).toBeDefined();
  });

  it("refuses a sole Owner, a second open request, yourself, and a Workspace the person is not in", async () => {
    const s = await setup();
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.second);
    await db().from("organisation_admins").delete().eq("organisation_id", s.organisation).eq("person_id", s.owner);
    await expect(requestRemoval(s.who, { personId: s.owner, workspaces: [s.w.id], removeNow: false })).rejects.toThrow(/only Owner/);
    await requestRemoval(s.who, { personId: s.anna, workspaces: [s.w.id], removeNow: false });
    await expect(requestRemoval(s.who, { personId: s.anna, workspaces: [s.w.id], removeNow: false })).rejects.toBeInstanceOf(Refused);
    await expect(requestRemoval(s.who, { personId: s.admin, workspaces: "all", removeNow: false })).rejects.toBeInstanceOf(Refused);
    await expect(requestRemoval(s.who, { personId: s.anna, workspaces: ["00000000-0000-4000-8000-000000000000"], removeNow: false })).rejects.toBeInstanceOf(Refused);
  });

  it("refuses a hand-over to someone who is not a member", async () => {
    const s = await setup();
    await requestRemoval(s.who, { personId: s.anna, workspaces: [s.w.id], removeNow: false });
    await expect(approveRemovalRequest(s.ownerActor, await waitingId(s.w.id), s.anna)).rejects.toThrow();
    expect(await s.roleOf(s.anna)).toBe("member");
  });

  it("can be withdrawn only by the Admin who filed it, and logs it", async () => {
    const s = await setup();
    await requestRemoval(s.who, { personId: s.anna, workspaces: [s.w.id], removeNow: false });
    const id = await waitingId(s.w.id);
    await expect(withdrawOrganisationRequest({ personId: s.owner, organisationId: s.organisation }, id)).rejects.toThrow();
    await withdrawOrganisationRequest(s.who, id);
    expect((await db().from("organisation_log").select("id").eq("kind", "Removal request withdrawn").eq("organisation_id", s.organisation)).data).toHaveLength(1);
    expect(await openOrganisationRequests(s.ownerActor)).toEqual([]);
  });

  it("is refused for a non-Admin and for an Admin of another Organisation", async () => {
    const s = await setup();
    await expect(requestRemoval({ personId: s.anna, organisationId: s.organisation }, { personId: s.second, workspaces: "all", removeNow: false })).rejects.toThrow();
    const other = await adminSetup({ hosted: false });
    cleanups.push(other.cleanup);
    await expect(requestRemoval({ personId: other.owner, organisationId: s.organisation }, { personId: s.anna, workspaces: "all", removeNow: false })).rejects.toThrow();
    expect(await s.roleOf(s.anna)).toBe("member");
  });

  it("does not carry out a request whose Admin has since stepped down, but Not now still works", async () => {
    const s = await setup();
    await requestRemoval(s.who, { personId: s.anna, workspaces: [s.w.id], removeNow: false });
    const id = await waitingId(s.w.id);
    await db().from("organisation_admins").delete().eq("organisation_id", s.organisation).eq("person_id", s.admin);
    await expect(approveRemovalRequest(s.ownerActor, id, s.second)).rejects.toThrow(/no longer an Organisation Admin/);
    expect(await s.roleOf(s.anna)).toBe("member");
    await declineOrganisationRequest(s.ownerActor, id);
  });

  it("never removes another Organisation Admin, by request or at once", async () => {
    const s = await setup();
    const other = await s.w.person("member");
    await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: other }).throwOnError();
    await expect(requestRemoval(s.who, { personId: other, workspaces: "all", removeNow: false })).rejects.toThrow(/Organisation Admins are not removed this way/);
    await expect(requestRemoval(s.who, { personId: other, workspaces: "all", removeNow: true })).rejects.toThrow(/Organisation Admins are not removed this way/);
    expect(await s.roleOf(other)).toBe("member");
  });

  it("holds one waiting request per person and Workspace even when filed in parallel", async () => {
    const s = await setup();
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => requestRemoval(s.who, { personId: s.anna, workspaces: [s.w.id], removeNow: false })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const { count } = await db().from("organisation_request_workspaces").select("id", { count: "exact", head: true }).eq("workspace_id", s.w.id).eq("state", "waiting");
    expect(count).toBe(1);
  });

  it("shows the numbers only to an Owner, only for a request waiting in this Workspace", async () => {
    const s = await setup();
    await expect(removalInbox(s.ownerActor, s.anna)).rejects.toBeInstanceOf(Refused);
    await requestRemoval(s.who, { personId: s.anna, workspaces: [s.w.id], removeNow: false });
    await expect(removalInbox(s.w.actor(await s.w.person("admin"), "admin"), s.anna)).rejects.toBeInstanceOf(Forbidden);
    await expect(removalInbox(s.ownerActor, s.second)).rejects.toBeInstanceOf(Refused);
  });

  it("shows the Admin no handed-over or open-task counts in the Organisation Log", async () => {
    const s = await setup();
    await requestRemoval(s.who, { personId: s.anna, workspaces: [s.w.id], removeNow: false });
    await approveRemovalRequest(s.ownerActor, await waitingId(s.w.id), s.second);
    const other = await s.w.person("member");
    await requestRemoval(s.who, { personId: other, workspaces: [s.w.id], removeNow: true });
    const { data: stored } = await db().from("organisation_log").select("details").eq("organisation_id", s.organisation);
    expect(JSON.stringify(stored)).not.toMatch(/handedOver|openTasks|handed_over|open_tasks/);
    const log = await organisationLog(s.who);
    const lines = log.entries.filter((e) => /remov/i.test(e.text)).map((e) => e.text);
    expect(lines.length).toBeGreaterThanOrEqual(3);
    for (const t of lines) expect(t).not.toMatch(/handed over|open Task|thing/);
  });
});
