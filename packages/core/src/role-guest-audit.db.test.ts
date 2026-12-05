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
    await expect(setRole(actor, g, "member")).rejects.toThrow(/not recorded/);
    expect(await roleOf(w, g)).toBe("guest");
    await expect(setRole(actor, m, "guest")).rejects.toThrow(/not recorded/);
    expect(await roleOf(w, m)).toBe("member");
    await setRole(actor, m, "admin");
    expect(await roleOf(w, m)).toBe("admin");
    failing.on = false;
    await setRole(actor, g, "member");
    expect(await roleOf(w, g)).toBe("member");
  });
});
