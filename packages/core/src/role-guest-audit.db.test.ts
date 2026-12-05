// A role change from or to Guest and its Audit Log event are one transaction (set_member_role) (GLOSSARY: Guest, Audit Log; spec 0088 ticket 6, D5).
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { setRole } from "./invitations";
import { sealedAuditRow } from "./audit-log";
import { workspace } from "./test/db-fixtures";

const failing = vi.hoisted(() => ({ on: false }));
vi.mock("./audit-log", async (orig) => {
  const real = await orig<typeof import("./audit-log")>();
  return { ...real, sealedAuditRow: (...a: Parameters<typeof real.sealedAuditRow>) => (failing.on ? Promise.reject(new Error("not recorded")) : real.sealedAuditRow(...a)) };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { failing.on = false; for (const c of cleanups.splice(0).reverse()) await c().catch(() => {}); });
const roleOf = async (w: { id: string }, p: string) => (await db().from("memberships").select("role").eq("workspace_id", w.id).eq("user_id", p).single()).data!.role;

describe("setRole and the Audit Log", () => {
  it("writes a Guest change and its event together, and nothing when the event insert fails inside the function", async () => {
    const w = await workspace("Atomic"); cleanups.push(w.cleanup);
    const owner = await w.person("owner"); const m = await w.person("member");
    const actor = w.actor(owner, "owner");
    await setRole(actor, m, "guest");
    expect(await roleOf(w, m)).toBe("guest");
    const events = (await db().from("audit_events").select("id, kind, object_id").eq("workspace_id", w.id).eq("kind", "member.role_changed")).data!;
    expect(events.map((e) => e.object_id)).toEqual([m]);
    // The event insert fails inside the function (its id is taken): the role update made before it is rolled back with it.
    const row = await sealedAuditRow(actor, { kind: "member.role_changed", object: { type: "person", id: m, name: "X" }, details: { from: "guest", to: "member" } });
    const { error } = await db().rpc("set_member_role", { p_workspace: w.id, p_person: m, p_from: "guest", p_to: "member", p_event: { ...row, id: events[0].id } });
    expect(error).not.toBeNull();
    expect(await roleOf(w, m)).toBe("guest");
    // A stale role writes nothing at all, not even the event.
    const stale = await db().rpc("set_member_role", { p_workspace: w.id, p_person: m, p_from: "admin", p_to: "member", p_event: row });
    expect(stale.data).toBe(false);
    expect((await db().from("audit_events").select("id").eq("id", row.id as number)).data).toEqual([]);
  });

  it("refuses an event that names another person, and changes and writes nothing", async () => {
    const w = await workspace("Wrong person"); cleanups.push(w.cleanup);
    const owner = await w.person("owner"); const a = await w.person("member"); const b = await w.person("member");
    const actor = w.actor(owner, "owner");
    const row = await sealedAuditRow(actor, { kind: "member.role_changed", object: { type: "person", id: b, name: "B" }, details: { from: "member", to: "guest" } });
    const { error } = await db().rpc("set_member_role", { p_workspace: w.id, p_person: a, p_from: "member", p_to: "guest", p_event: row });
    expect(error).not.toBeNull();
    expect(await roleOf(w, a)).toBe("member");
    expect((await db().from("audit_events").select("id").eq("id", row.id as number)).data).toEqual([]);
  });

  it("changes nothing from or to Guest when the event cannot be recorded, and still changes other roles", async () => {
    const w = await workspace("Roles"); cleanups.push(w.cleanup);
    const owner = await w.person("owner"); const g = await w.person("guest"); const m = await w.person("member");
    const actor = w.actor(owner, "owner");
    failing.on = true;
    await expect(setRole(actor, g, "member")).rejects.toThrow(/Audit Log/);
    expect(await roleOf(w, g)).toBe("guest");
    await expect(setRole(actor, m, "guest")).rejects.toThrow(/Audit Log/);
    expect(await roleOf(w, m)).toBe("member");
    await setRole(actor, m, "admin");
    expect(await roleOf(w, m)).toBe("admin");
    failing.on = false;
    await setRole(actor, g, "member");
    expect(await roleOf(w, g)).toBe("member");
  });

  it("writes no event when the update is refused in a race for a Guest change", async () => {
    const w = await workspace("Race"); cleanups.push(w.cleanup);
    const owner = await w.person("owner"); const m = await w.person("member");
    const actor = w.actor(owner, "owner");
    const client = db();
    const from = client.from.bind(client);
    let raced = false;
    const spy = vi.spyOn(client, "from").mockImplementation(((table: string) => {
      const query = from(table);
      if (table !== "metrics" || raced) return query;
      raced = true;
      const select = query.select.bind(query);
      query.select = ((...args: Parameters<typeof select>) => {
        const filter = select(...args);
        const then = filter.then.bind(filter);
        // The role changes under the call, after it was read and before it is written.
        filter.then = ((done, failed) => Promise.resolve(from("memberships").update({ role: "admin" }).eq("workspace_id", w.id).eq("user_id", m)).then(() => then(done, failed), failed)) as typeof filter.then;
        return filter;
      }) as typeof query.select;
      return query;
    }) as typeof client.from);
    try {
      await expect(setRole(actor, m, "guest")).rejects.toThrow("The role changed meanwhile; try again.");
    } finally {
      spy.mockRestore();
    }
    expect(raced).toBe(true);
    expect(await roleOf(w, m)).toBe("admin");
    expect((await db().from("audit_events").select("id").eq("workspace_id", w.id).eq("kind", "member.role_changed")).data).toEqual([]);
  });
});
