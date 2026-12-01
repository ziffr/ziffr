// Picking a Font Set through the core, against the real database (GLOSSARY: Font Set; spec 0078).
import { afterEach, describe, expect, it } from "vitest";
import { Forbidden, Refused, type Actor } from "./actor";
import { setDashboardFontSet, createDashboard } from "./dashboards";
import { createDeck, setDeckFontSet } from "./decks";
import { db } from "./db";
import { getCanvasData } from "./access";
import { withFontSet } from "./font-sets";
import { share } from "./sharing";
import { STARTER_THEME } from "./themes";
import { workspace } from "./test/db-fixtures";
import { listVersions, restoreVersion, saveNamedVersion } from "./version-history";
import { workspaceLook } from "./workspace-look";
import { setDefaultFontSet } from "./workspace-themes";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
const forbidden = expect.any(Forbidden);
const stored = async (table: "dashboards" | "decks" | "workspaces", id: number | string) =>
  (await db().from(table).select("font_set").eq("id", id).single()).data!.font_set as string | null;

const KINDS = [
  { kind: "dashboard", table: "dashboards", create: createDashboard, set: setDashboardFontSet },
  { kind: "deck", table: "decks", create: createDeck, set: setDeckFontSet },
] as const;

describe.each(KINDS)("the Font Set of a $kind", ({ kind, table, create, set }) => {
  it("is picked and cleared by the owner and Editors, not by Viewers, others or another Workspace", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member"); const ada = await w.person("admin");
    const id = await create(w.actor(sara), "Board");
    await set(w.actor(sara), id, "editorial");
    expect(await stored(table, id)).toBe("editorial");
    for (const [person, role] of [[ben, "member"], [ada, "admin"]] as [string, Actor["role"]][]) await expect(set(w.actor(person, role), id, "plex")).rejects.toEqual(forbidden);
    await share(w.actor(sara), kind, id, ben, "viewer");
    await expect(set(w.actor(ben, "member"), id, "plex")).rejects.toEqual(forbidden);
    const other = await ws("Other"); const zoe = await other.person("owner");
    await expect(set(other.actor(zoe), id, "plex")).rejects.toEqual(forbidden);
    expect(await stored(table, id)).toBe("editorial");
    await share(w.actor(sara), kind, id, ben, "editor");
    await set(w.actor(ben, "member"), id, "plex");
    expect(await stored(table, id)).toBe("plex");
    await set(w.actor(sara), id, null);
    expect(await stored(table, id)).toBeNull();
  });

  it("takes only a listed key", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const id = await create(w.actor(sara), "Board");
    await set(w.actor(sara), id, "classic");
    for (const key of ["survey", "", "Plex", "plex; }", 3, {}, undefined]) {
      await expect(set(w.actor(sara), id, key as string), String(key)).rejects.toBeInstanceOf(Refused);
    }
    expect(await stored(table, id)).toBe("classic");
  });
});

describe("the team default Font Set", () => {
  it("is set and cleared by Owners and Admins, in their own Workspace only", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ada = await w.person("admin"); const ben = await w.person("member"); const gus = await w.person("guest");
    const other = await ws("Other");
    await setDefaultFontSet(w.actor(sara), "franklin");
    expect(await stored("workspaces", w.id)).toBe("franklin");
    await setDefaultFontSet(w.actor(ada, "admin"), "office");
    await expect(setDefaultFontSet(w.actor(ben, "member"), "plex")).rejects.toEqual(forbidden);
    await expect(setDefaultFontSet(w.actor(gus, "guest"), null)).rejects.toEqual(forbidden);
    await expect(setDefaultFontSet(w.actor(sara), "survey")).rejects.toBeInstanceOf(Refused);
    expect(await stored("workspaces", w.id)).toBe("office");
    expect(await stored("workspaces", other.id)).toBeNull();
    await setDefaultFontSet(w.actor(sara), null);
    expect(await stored("workspaces", w.id)).toBeNull();
  });

  it("gives way to a dashboard's own pick, and applies where a stored own key is no longer known", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const id = await createDashboard(w.actor(sara), "Board");
    const heading = async () => withFontSet(STARTER_THEME.tokens, await stored("dashboards", id), await stored("workspaces", w.id)).fontHeading;
    expect(await heading()).toBe(STARTER_THEME.tokens.fontHeading);
    await setDefaultFontSet(w.actor(sara), "classic");
    expect(await heading()).toBe("georgia");
    await setDashboardFontSet(w.actor(sara), id, "editorial");
    expect(await heading()).toBe("playfair");
    await db().from("dashboards").update({ font_set: "retired" }).eq("id", id);
    expect(await heading()).toBe("georgia");
  });

  it("is part of what a dashboard is drawn from only while it is set and known", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const sent = async () => (await getCanvasData(w.id, sara)).teamFontSet;
    expect("teamFontSet" in (await getCanvasData(w.id, sara))).toBe(false);
    await setDefaultFontSet(w.actor(sara), "classic");
    expect(await sent()).toBe("classic");
    await db().from("workspaces").update({ font_set: "retired" }).eq("id", w.id);
    expect(await sent()).toBeUndefined();
  });
});

describe("the look outside the app", () => {
  it("is untouched by an empty team default, and takes the fonts of a set one", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const before = await workspaceLook(w.id);
    await setDefaultFontSet(w.actor(sara), "classic");
    expect(await workspaceLook(w.id)).toEqual({ ...before, fontHeading: "georgia", fontBody: "arial" });
    await setDefaultFontSet(w.actor(sara), null);
    expect(await workspaceLook(w.id)).toEqual(before);
  });
});

describe("the Versions of a dashboard", () => {
  it("keep its Font Set, and restoring one from before the pick clears it", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const actor = w.actor(sara);
    const id = await createDashboard(actor, "Board");
    await saveNamedVersion(actor, "dashboard", id, "No pick");
    await setDashboardFontSet(actor, id, "editorial");
    await saveNamedVersion(actor, "dashboard", id, "Picked");
    const version = async (name: string) => (await listVersions(actor, "dashboard", id)).versions.find((v) => v.name === name)!;
    // The pick records a Version of its own, which says "fonts"; naming the state straight after changes nothing more.
    const history = (await listVersions(actor, "dashboard", id)).versions.map((v) => [v.name, v.changes]);
    expect(history).toEqual([["Picked", []], [null, ["fonts"]], ["No pick", ["Created"]]]);
    await restoreVersion(actor, (await version("No pick")).id);
    expect(await stored("dashboards", id)).toBeNull();
    await restoreVersion(actor, (await version("Picked")).id);
    expect(await stored("dashboards", id)).toBe("editorial");
  });
});
