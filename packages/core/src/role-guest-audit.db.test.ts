// A role change from or to Guest is refused when the Audit Log cannot record it (GLOSSARY: Guest, Audit Log; spec 0088 ticket 6, D5).
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { setRole } from "./invitations";
import { workspace } from "./test/db-fixtures";

const failing = vi.hoisted(() => ({ on: false }));
vi.mock("./audit-log", async (orig) => {
  const real = await orig<typeof import("./audit-log")>();
  return { ...real, auditOrRefuse: (...a: Parameters<typeof real.auditOrRefuse>) => (failing.on ? Promise.reject(new Error("not recorded")) : real.auditOrRefuse(...a)) };
});

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { failing.on = false; for (const c of cleanups.splice(0).reverse()) await c().catch(() => {}); });
const roleOf = async (w: { id: string }, p: string) => (await db().from("memberships").select("role").eq("workspace_id", w.id).eq("user_id", p).single()).data!.role;

describe("setRole and the Audit Log", () => {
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
