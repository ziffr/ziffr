// The Workspace's saved App Looks, the applied one and each person's choice against the real database (GLOSSARY: App
// Look; spec 0121): who manages the list, that a refused look stores nothing, the cap of 20, that nothing but the applied
// look reaches the screens, and that nobody reads or changes another Workspace's looks.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, type Actor, type KeyActor } from "./actor";
import { addAppLook, AppLookRefused, appLookFor, appLookOffers, applyAppLook, deleteAppLook, myAppLookChoice, renameAppLook, saveAppLook, setMyAppLookChoice, workspaceAppLook } from "./app-look-choice";
import { auditLog } from "./audit-log";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
async function setup() {
  const s = await workspace("App Look Co"); cleanups.push(s.cleanup);
  const me = s.actor(await s.person("owner"), "owner");
  return { ...s, me };
}
const look = (colour: string) => ({ light: { "--color-primary": colour, "--color-primary-foreground": "#FFFFFF" } });
const GOOD = look("#8A1538");
const OTHER = look("#1B4D8A");
const rows = async (id: string) => (await db().from("app_looks").select("id, name, applied").eq("workspace_id", id).order("created_at").order("id")).data ?? [];
const worn = async (actor: Actor) => (await workspaceAppLook(actor))?.light["--color-primary"] ?? null;

describe("saved App Looks", () => {
  it("adds without applying, applies, edits, renames and deletes", async () => {
    const s = await setup();
    const a = await addAppLook(s.me, "Red", GOOD);
    expect(await worn(s.me)).toBeNull();
    const b = await addAppLook(s.me, "Red", OTHER);
    expect((await rows(s.id)).map((r) => r.name)).toEqual(["Red", "Red 2"]);
    await applyAppLook(s.me, a.id);
    expect(await worn(s.me)).toBe("#8A1538");
    await saveAppLook(s.me, b.id, look("#0B3D0B"));
    expect(await worn(s.me)).toBe("#8A1538");
    await saveAppLook(s.me, a.id, OTHER);
    expect(await worn(s.me)).toBe("#1B4D8A");
    await renameAppLook(s.me, b.id, "Green");
    expect((await rows(s.id)).map((r) => r.name)).toEqual(["Red", "Green"]);
    await expect(deleteAppLook(s.me, a.id)).rejects.toThrow();
    await applyAppLook(s.me, b.id);
    expect(await worn(s.me)).toBe("#0B3D0B");
    expect((await rows(s.id)).filter((r) => r.applied)).toHaveLength(1);
    const { events } = await auditLog(s.me, { kind: "workspace.app_look_changed" });
    expect(events.map((e) => (e.details as { name?: string }).name)).toContain("Green");
    await deleteAppLook(s.me, a.id);
    await applyAppLook(s.me, null);
    expect(await worn(s.me)).toBeNull();
    await deleteAppLook(s.me, b.id);
    expect(await rows(s.id)).toEqual([]);
  });

  it("lets only Owners and Admins manage the list", async () => {
    const s = await setup();
    const a = await addAppLook(s.me, "Red", GOOD);
    const key: KeyActor = { ...s.me, key: { id: "00000000-0000-4000-8000-000000000001", scopes: ["read", "write"] } };
    const others = [s.actor(await s.person("member"), "member"), s.actor(await s.person("guest"), "guest"), key as unknown as Actor];
    for (const x of others) {
      await expect(addAppLook(x, "Mine", GOOD)).rejects.toThrow(Forbidden);
      await expect(saveAppLook(x, a.id, OTHER)).rejects.toThrow(Forbidden);
      await expect(renameAppLook(x, a.id, "Mine")).rejects.toThrow(Forbidden);
      await expect(applyAppLook(x, a.id)).rejects.toThrow(Forbidden);
      await expect(deleteAppLook(x, a.id)).rejects.toThrow(Forbidden);
    }
    expect(await rows(s.id)).toEqual([{ id: a.id, name: "Red", applied: false }]);
    const admin = s.actor(await s.person("admin"), "admin");
    await applyAppLook(admin, a.id);
    expect(await worn(s.me)).toBe("#8A1538");
  });

  it("refuses a bad look or name and stores nothing", async () => {
    const s = await setup();
    for (const bad of [look("#FFFF99"), { light: { "--color-primary": "url(https://x.test/a)" } }, { light: { "--evil": "#000000" } }, "not json", "x".repeat(30000), null]) {
      await expect(addAppLook(s.me, "Bad", bad)).rejects.toThrow();
    }
    for (const name of ["", "   ", "x".repeat(61), "a\u202Eb", "a\nb"]) await expect(addAppLook(s.me, name, GOOD)).rejects.toThrow();
    expect(await rows(s.id)).toEqual([]);
    const a = await addAppLook(s.me, "Red", GOOD);
    await expect(saveAppLook(s.me, a.id, look("#FFFF99"))).rejects.toThrow(AppLookRefused);
    await expect(renameAppLook(s.me, a.id, "x".repeat(61))).rejects.toThrow();
    await applyAppLook(s.me, a.id);
    expect(await worn(s.me)).toBe("#8A1538");
  });

  it("holds at most 20, also when added at once", async () => {
    const s = await setup();
    for (let i = 0; i < 18; i++) await addAppLook(s.me, `Look ${i}`, GOOD);
    const done = await Promise.allSettled([1, 2, 3, 4, 5].map((i) => addAppLook(s.me, `More ${i}`, GOOD)));
    expect(done.filter((d) => d.status === "fulfilled")).toHaveLength(2);
    expect(await rows(s.id)).toHaveLength(20);
  });

  it("keeps one Workspace's looks from another's", async () => {
    const s = await setup();
    const o = await setup();
    const a = await addAppLook(s.me, "Red", GOOD);
    await applyAppLook(s.me, a.id);
    expect(await worn(o.me)).toBeNull();
    expect((await appLookOffers(o.me)).looks).toEqual([]);
    for (const id of [a.id, "not-an-id"]) {
      await expect(saveAppLook(o.me, id, OTHER)).rejects.toThrow("That App Look is not there any more.");
      await expect(renameAppLook(o.me, id, "Taken")).rejects.toThrow("That App Look is not there any more.");
      await expect(applyAppLook(o.me, id)).rejects.toThrow("That App Look is not there any more.");
      await expect(deleteAppLook(o.me, id)).rejects.toThrow("That App Look is not there any more.");
      await expect(setMyAppLookChoice(o.me, id)).rejects.toThrow();
    }
    await applyAppLook(o.me, null);
    expect(await rows(s.id)).toEqual([{ id: a.id, name: "Red", applied: true }]);
    expect(await worn(s.me)).toBe("#8A1538");
  });

  it("lets each person choose for themselves, per Workspace, and falls back when the choice is gone", async () => {
    const s = await setup();
    const o = await setup();
    const a = await addAppLook(s.me, "Red", GOOD);
    const b = await addAppLook(s.me, "Blue", OTHER);
    await applyAppLook(s.me, a.id);
    const userId = await s.person("member");
    const m = s.actor(userId, "member");
    const two = o.actor(userId, "member");
    await db().from("memberships").insert({ workspace_id: o.id, user_id: userId, role: "member" });
    const wears = async (x: Actor) => (await appLookFor(x))?.light["--color-primary"] ?? null;
    expect(await myAppLookChoice(m)).toBe("workspace");
    await setMyAppLookChoice(m, b.id);
    expect(await wears(m)).toBe("#1B4D8A");
    expect(await myAppLookChoice(two)).toBe("workspace");
    await setMyAppLookChoice(m, "ziffr");
    expect(await wears(m)).toBeNull();
    await setMyAppLookChoice(m, b.id);
    await deleteAppLook(s.me, b.id);
    expect(await wears(m)).toBe("#8A1538");
    const guest = s.actor(await s.person("guest"), "guest");
    expect((await appLookOffers(guest)).looks).toEqual([]);
    await expect(setMyAppLookChoice(guest, a.id)).rejects.toThrow();
    expect(await wears(guest)).toBe("#8A1538");
  });

  it("reads rows that were changed behind our back as no look", async () => {
    const s = await setup();
    const a = await addAppLook(s.me, "Red", GOOD);
    await applyAppLook(s.me, a.id);
    await db().from("app_looks").update({ look: { light: { "--color-primary": "red; x:url(y)" } } }).eq("id", a.id);
    expect(await workspaceAppLook(s.me)).toBeNull();
    expect((await appLookOffers(s.me)).looks[0]?.look).toBeNull();
  });
});
