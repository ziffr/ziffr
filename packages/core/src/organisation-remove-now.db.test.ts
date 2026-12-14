// "Remove now" (GLOSSARY: Removal Request, Organisation Admin, Handover; spec 0114 ticket 4), against the real database: it runs at
// once through removeMember, both logs get a line, nothing is orphaned, the Admin gains nothing, and the limits hold.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { MAX_REMOVE_NOW_PER_HOUR, MAX_REMOVE_NOW_PER_WORKSPACE_PER_HOUR, requestRemoval } from "./organisation-removal";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

async function setup() {
  const s = await adminSetup();
  cleanups.push(s.cleanup);
  const admin = await s.w.person("member", { email: `boss-${Math.random().toString(36).slice(2)}@example.org` });
  await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: admin }).throwOnError();
  const second = await s.w.person("owner");
  const anna = await s.w.person("member");
  const metric = await s.w.metric(anna);
  const action = await s.w.action({ metric_id: metric.id, period_start: "2026-01-01", asker_id: s.owner, assignee_id: anna });
  const who = { personId: admin, organisationId: s.organisation };
  const roleOf = async (p: string) => (await db().from("memberships").select("role").eq("workspace_id", s.w.id).eq("user_id", p).maybeSingle()).data?.role ?? null;
  return { ...s, admin, second, anna, metric, action, who, roleOf };
}

describe("remove now", () => {
  it("runs at once, hands everything to an Owner and writes both logs", async () => {
    const s = await setup();
    expect(await requestRemoval(s.who, { personId: s.anna, workspaces: "all", removeNow: true })).toEqual({ state: "removed", workspaces: 1 });
    expect(await s.roleOf(s.anna)).toBeNull();
    const owner = (await db().from("metrics").select("owner_id").eq("id", s.metric.id).single()).data?.owner_id;
    expect([s.owner, s.second]).toContain(owner);
    expect((await db().from("actions").select("assignee_id").eq("id", s.action).single()).data?.assignee_id).toBe(owner);
    const { data: audit } = await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).in("kind", ["member.removed_now", "member.removed"]);
    expect(audit?.map((a) => a.kind).sort()).toEqual(["member.removed", "member.removed_now"]);
    const { data: log } = await db().from("organisation_log").select("kind").eq("organisation_id", s.organisation).eq("kind", "Removed now");
    expect(log).toHaveLength(1);
    const { data: row } = await db().from("organisation_requests").select("remove_now, kind").eq("organisation_id", s.organisation).single();
    expect(row).toEqual({ remove_now: true, kind: "removal" });
  });

  it("gives the Admin no access", async () => {
    const s = await setup();
    await requestRemoval(s.who, { personId: s.anna, workspaces: "all", removeNow: true });
    expect(await s.roleOf(s.admin)).toBe("member");
  });

  it("removes an Owner when another Owner is there, and refuses the sole Owner", async () => {
    const s = await setup();
    await db().from("organisation_admins").delete().eq("organisation_id", s.organisation).eq("person_id", s.owner);
    await requestRemoval(s.who, { personId: s.second, workspaces: "all", removeNow: true });
    expect(await s.roleOf(s.second)).toBeNull();
    await expect(requestRemoval(s.who, { personId: s.owner, workspaces: "all", removeNow: true })).rejects.toThrow(/only Owner/);
    expect(await s.roleOf(s.owner)).toBe("owner");
  });

  it("refuses a non-Admin, an Admin of another Organisation, and yourself", async () => {
    const s = await setup();
    await expect(requestRemoval({ personId: s.anna, organisationId: s.organisation }, { personId: s.second, workspaces: "all", removeNow: true })).rejects.toThrow();
    const other = await adminSetup({ hosted: false });
    cleanups.push(other.cleanup);
    await expect(requestRemoval({ personId: other.owner, organisationId: s.organisation }, { personId: s.anna, workspaces: "all", removeNow: true })).rejects.toThrow();
    await expect(requestRemoval(s.who, { personId: s.admin, workspaces: "all", removeNow: true })).rejects.toThrow();
    expect(await s.roleOf(s.anna)).toBe("member");
  });

  it("stops a runaway: more than the hourly limit is refused", async () => {
    const s = await setup();
    const rows = Array.from({ length: MAX_REMOVE_NOW_PER_HOUR }, () => ({ organisation_id: s.organisation, admin_id: s.admin, workspace_id: s.w.id }));
    await db().from("organisation_removal_claims").insert(rows).throwOnError();
    await expect(requestRemoval(s.who, { personId: s.anna, workspaces: "all", removeNow: true })).rejects.toThrow(/last hour/);
    expect(await s.roleOf(s.anna)).toBe("member");
  });

  it("stops many Workspaces' worth of parallel calls from one Admin at the hourly limit", async () => {
    const s = await setup();
    const sets = await Promise.all(Array.from({ length: MAX_REMOVE_NOW_PER_HOUR + 6 }, async () => {
      const w = await workspace("Many", { organisation: s.organisation });
      const owners = [await w.person("owner"), await w.person("owner")];
      const leaver = await w.person("member");
      cleanups.push(w.cleanup);
      return { w, owners, leaver };
    }));
    const results = await Promise.allSettled(sets.map((x) => requestRemoval(s.who, { personId: x.leaver, workspaces: [x.w.id], removeNow: true })));
    const done = results.filter((r) => r.status === "fulfilled").length;
    expect(done).toBeLessThanOrEqual(MAX_REMOVE_NOW_PER_HOUR);
    const { count } = await db().from("organisation_removal_claims").select("id", { count: "exact", head: true }).eq("admin_id", s.admin);
    expect(count).toBeLessThanOrEqual(MAX_REMOVE_NOW_PER_HOUR);
  });

  it("stops one Workspace at its own hourly limit, whichever Admin asks", async () => {
    const s = await setup();
    const second = await s.w.person("member", { email: `boss2-${Math.random().toString(36).slice(2)}@example.org` });
    await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: second }).throwOnError();
    const rows = Array.from({ length: MAX_REMOVE_NOW_PER_WORKSPACE_PER_HOUR }, (_, i) => ({ organisation_id: s.organisation, admin_id: i % 2 ? s.admin : second, workspace_id: s.w.id }));
    await db().from("organisation_removal_claims").insert(rows).throwOnError();
    await expect(requestRemoval({ personId: second, organisationId: s.organisation }, { personId: s.anna, workspaces: "all", removeNow: true })).rejects.toThrow(/last hour/);
    expect(await s.roleOf(s.anna)).toBe("member");
  });

  it("never hands over to the acting Admin, even when the Admin is an Owner there", async () => {
    const s = await setup();
    await db().from("memberships").update({ role: "owner" }).eq("workspace_id", s.w.id).eq("user_id", s.admin);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.second);
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", s.w.id).eq("user_id", s.owner);
    await expect(requestRemoval(s.who, { personId: s.anna, workspaces: "all", removeNow: true })).rejects.toThrow(/only Owner/);
    expect(await s.roleOf(s.anna)).toBe("member");
  });
});
