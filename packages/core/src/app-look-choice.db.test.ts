// The Workspace's App Look and each person's choice against the real database (GLOSSARY: App Look; spec 0121, ticket
// #3229): who may set the Workspace's look, that a refused look stores nothing, that people choose for themselves only,
// and that nobody reads or changes another Workspace's look.
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, type Actor, type KeyActor } from "./actor";
import { AppLookRefused, appLookFor, appLookOffers, myAppLookChoice, setMyAppLookChoice, setWorkspaceAppLook, workspaceAppLook } from "./app-look-choice";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
async function setup() {
  const s = await workspace("App Look Co"); cleanups.push(s.cleanup);
  const me = s.actor(await s.person("owner"), "owner");
  return { ...s, me };
}
const GOOD = { light: { "--color-primary": "#8A1538", "--color-primary-foreground": "#FFFFFF" } };

describe("App Look", () => {
  it("lets Owners and Admins set the Workspace's look and nobody else", async () => {
    const s = await setup();
    expect(await workspaceAppLook(s.me)).toBeNull();
    for (const role of ["member", "guest"] as const) {
      await expect(setWorkspaceAppLook(s.actor(await s.person(role), role), GOOD)).rejects.toThrow(Forbidden);
    }
    const key: KeyActor = { ...s.me, key: { id: "00000000-0000-4000-8000-000000000001", scopes: ["read", "write"] } };
    await expect(setWorkspaceAppLook(key as unknown as Actor, GOOD)).rejects.toThrow(Forbidden);
    expect(await workspaceAppLook(s.me)).toBeNull();
    const admin = s.actor(await s.person("admin"), "admin");
    await setWorkspaceAppLook(admin, GOOD);
    expect((await workspaceAppLook(s.actor(await s.person("member"), "member")))?.light["--color-primary"]).toBe("#8A1538");
    await setWorkspaceAppLook(s.me, null);
    expect(await workspaceAppLook(s.me)).toBeNull();
  });

  it("refuses a look that fails contrast or holds anything but allowed values, and stores nothing", async () => {
    const s = await setup();
    await setWorkspaceAppLook(s.me, GOOD);
    await expect(setWorkspaceAppLook(s.me, { light: { "--color-primary": "#FFFF99", "--color-primary-foreground": "#FFFFFF" } })).rejects.toThrow(AppLookRefused);
    await expect(setWorkspaceAppLook(s.me, { light: { "--color-primary": "url(https://x.test/a)" } })).rejects.toThrow(AppLookRefused);
    await expect(setWorkspaceAppLook(s.me, { light: { "--evil": "#000000" } })).rejects.toThrow(AppLookRefused);
    await expect(setWorkspaceAppLook(s.me, "not json")).rejects.toThrow(AppLookRefused);
    await expect(setWorkspaceAppLook(s.me, "x".repeat(30000))).rejects.toThrow(AppLookRefused);
    expect((await workspaceAppLook(s.me))?.light["--color-primary"]).toBe("#8A1538");
  });

  it("reads a row that was changed behind our back as no look", async () => {
    const s = await setup();
    await db().from("workspaces").update({ app_look: { light: { "--color-primary": "red; x:url(y)" } } }).eq("id", s.id);
    expect(await workspaceAppLook(s.me)).toBeNull();
  });

  it("lets each person choose for themselves, and Ziffr's look wins over the Workspace's", async () => {
    const s = await setup();
    await setWorkspaceAppLook(s.me, GOOD);
    const a = s.actor(await s.person("member"), "member");
    const b = s.actor(await s.person("member"), "member");
    expect(await myAppLookChoice(a)).toBe("workspace");
    expect(await appLookFor(a)).not.toBeNull();
    await setMyAppLookChoice(a, "ziffr");
    expect(await appLookFor(a)).toBeNull();
    expect(await appLookFor(b)).not.toBeNull();
    await expect(setMyAppLookChoice(a, "red")).rejects.toThrow();
    const offers = await appLookOffers(a);
    expect(offers).toMatchObject({ choice: "ziffr", mayEditWorkspace: false });
    expect((await appLookOffers(s.me)).mayEditWorkspace).toBe(true);
  });

  it("keeps one Workspace's look from another's", async () => {
    const s = await setup();
    const o = await setup();
    await setWorkspaceAppLook(s.me, GOOD);
    expect(await workspaceAppLook(o.me)).toBeNull();
    await setWorkspaceAppLook(o.me, null);
    expect(await workspaceAppLook(s.me)).not.toBeNull();
  });
});
