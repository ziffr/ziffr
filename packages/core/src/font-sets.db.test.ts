// Picking a Font Set through the core, against the real database (GLOSSARY: Font Set; spec 0078).
import { afterEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused, type Actor } from "./actor";
import { setDashboardFontSet, createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { readDeck } from "./deck-read";
import { makeDeckFromDashboard } from "./deck-write";
import { createDeck, setDeckFontSet } from "./decks";
import { getCanvasData } from "./access";
import { withFontSet } from "./font-sets";
import { share } from "./sharing";
import { openSnapshot, showSnapshot, takeSnapshot } from "./snapshots";
import { STARTER_THEME } from "./standard-themes";
import { workspace } from "./test/db-fixtures";
import { listVersions, restoreVersion, saveNamedVersion } from "./version-history";
import { createViewLink, openViewLink, previewViewLink } from "./view-links";
import type { CanvasData } from "./types";
import { workspaceLook } from "./workspace-look";
import { setDefaultFontSet } from "./workspace-themes";

vi.mock("./made-decks-on", () => ({ MADE_DECKS_ON: true }));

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
    for (const key of ["surveys", "", "Plex", "plex; }", 3, {}, undefined]) {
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
    await expect(setDefaultFontSet(w.actor(sara), "surveys")).rejects.toBeInstanceOf(Refused);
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

describe.each(KINDS)("the Versions of a $kind", ({ kind, table, create, set }) => {
  it("keep its Font Set, and restoring one from before the pick clears it", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const actor = w.actor(sara);
    const id = await create(actor, "Board");
    await saveNamedVersion(actor, kind, id, "No pick");
    await set(actor, id, "editorial");
    await saveNamedVersion(actor, kind, id, "Picked");
    const version = async (name: string) => (await listVersions(actor, kind, id)).versions.find((v) => v.name === name)!;
    // The pick records a Version of its own, which says "fonts"; naming the state straight after changes nothing more.
    const history = (await listVersions(actor, kind, id)).versions.map((v) => [v.name, v.changes]);
    expect(history).toEqual([["Picked", []], [null, ["fonts"]], ["No pick", ["Created"]]]);
    await restoreVersion(actor, (await version("No pick")).id);
    expect(await stored(table, id)).toBeNull();
    await restoreVersion(actor, (await version("Picked")).id);
    expect(await stored(table, id)).toBe("editorial");
  });
});

/** A dashboard with one value, drawn in the team default Theme of its Workspace, which has the Coral fonts. */
async function shown() {
  const w = await ws(); const sara = await w.person("owner");
  const owner = w.actor(sara);
  await db().from("themes").insert({ workspace_id: w.id, owner_id: sara, name: STARTER_THEME.name, tokens: STARTER_THEME.tokens, slides: STARTER_THEME.slides, is_default: true }).throwOnError();
  const revenue = await w.metric(sara, { name: "Revenue" });
  await w.value(revenue.id, "2026-10-01", 100);
  const dash = await createDashboard(owner, "Board");
  await placeWidget(owner, dash, { type: "metric", id: revenue.id });
  const link = (input: { frozen?: boolean; snapshotId?: number } = {}, type: "dashboard" | "deck" = "dashboard", id = dash) =>
    createViewLink(owner, type, id, { label: "", expires: new Date(Date.now() + 86400000).toISOString().slice(0, 10), frozen: false, ...input });
  return { w, owner, dash, link };
}

/** The headline fonts of the Themes sent, each once; and that no pick is named beside them. */
function sent(view: { data: CanvasData } | null) {
  expect(JSON.stringify(view)).not.toMatch(/teamFontSet|font_set|fontSet/);
  return [...new Set(view!.data.themes.map((t) => t.tokens.fontHeading))];
}

describe("the fonts of a View Link to a dashboard", () => {
  it("are those picked now: the dashboard's own, else the team default, else the Theme's", async () => {
    const { owner, dash, link } = await shown();
    const live = await link();
    expect(sent(await openViewLink(live))).toEqual(["inter"]);
    await setDefaultFontSet(owner, "classic");
    expect(sent(await openViewLink(live))).toEqual(["georgia"]);
    await setDashboardFontSet(owner, dash, "editorial");
    expect(sent(await openViewLink(live))).toEqual(["playfair"]);
    expect(sent(await previewViewLink(owner, dash, null))).toEqual(["playfair"]);
    await db().from("dashboards").update({ font_set: "retired" }).eq("id", dash);
    expect(sent(await openViewLink(live))).toEqual(["georgia"]);
  });

  it("stay as they were on a frozen link, like its colours", async () => {
    const { owner, dash, link } = await shown();
    await setDashboardFontSet(owner, dash, "office");
    const frozen = await link({ frozen: true });
    await setDashboardFontSet(owner, dash, "editorial");
    expect(sent(await openViewLink(frozen))).toEqual(["arial"]);
  });

});

describe("the fonts of a deck", () => {
  it("on its View Link are those picked now, and a frozen link keeps them", async () => {
    const { w, owner, link } = await shown();
    const deck = await createDeck(owner, "Deck");
    await db().from("decks").update({ document: { store: {} } }).eq("id", deck).eq("workspace_id", w.id).throwOnError();
    const live = await link({}, "deck", deck);
    expect(sent(await openViewLink(live))).toEqual(["inter"]);
    await setDefaultFontSet(owner, "classic");
    expect(sent(await openViewLink(live))).toEqual(["georgia"]);
    await setDeckFontSet(owner, deck, "office");
    const frozen = await link({ frozen: true }, "deck", deck);
    await setDeckFontSet(owner, deck, "editorial");
    expect(sent(await openViewLink(live))).toEqual(["playfair"]);
    expect(sent(await openViewLink(frozen))).toEqual(["arial"]);
  });

  it("are drawn on a made deck and its View Link, and only whoever may change it is told the pick", async () => {
    const { w, owner, dash, link } = await shown();
    const deck = await makeDeckFromDashboard(owner, dash);
    const ben = await w.person("member");
    await share(owner, "deck", deck, ben, "viewer");
    await setDefaultFontSet(owner, "classic");
    expect(sent({ data: (await readDeck(w.actor(ben, "member"), deck)).data })).toEqual(["georgia"]);
    await setDeckFontSet(owner, deck, "editorial");
    const viewed = await readDeck(w.actor(ben, "member"), deck);
    expect(sent(viewed)).toEqual(["playfair"]);
    const mine = await readDeck(owner, deck);
    expect(mine.deck.fontSet).toBe("editorial");
    expect(mine.data.themes.map((t) => t.tokens.fontHeading)).toEqual(["playfair"]);
    expect(sent(await openViewLink(await link({}, "deck", deck)))).toEqual(["playfair"]);
  });
});

describe("the fonts of a Snapshot", () => {
  const month = { kind: "month", start: "2026-10-01" } as const;
  const kept = async (id: number) => (await db().from("dashboard_snapshots").select("frozen").eq("id", id).single()).data!.frozen as { fontSet?: string };

  it("keep the dashboard's own pick by name, in the app and on a View Link, whatever is picked later", async () => {
    const { owner, dash, link } = await shown();
    await setDashboardFontSet(owner, dash, "editorial");
    const id = await takeSnapshot(owner, dash, month);
    expect((await kept(id)).fontSet).toBe("editorial");
    await showSnapshot(owner, id);
    await setDashboardFontSet(owner, dash, "office");
    await setDefaultFontSet(owner, "classic");
    expect(sent(await openSnapshot(owner, id))).toEqual(["playfair"]);
    expect(sent(await openViewLink(await link({ snapshotId: id })))).toEqual(["playfair"]);
    expect(sent(await previewViewLink(owner, dash, id))).toEqual(["playfair"]);
  });

  it("keep none where the dashboard had none, as older ones do: the team default of today shows, else the Theme's", async () => {
    const { owner, dash, link } = await shown();
    await setDefaultFontSet(owner, "office");
    // A key Ziffr does not know is not kept either.
    await db().from("dashboards").update({ font_set: "retired" }).eq("id", dash);
    const id = await takeSnapshot(owner, dash, month);
    expect("fontSet" in (await kept(id))).toBe(false);
    await showSnapshot(owner, id);
    const token = await link({ snapshotId: id });
    // A pick made after it was taken is not the Snapshot's.
    await setDashboardFontSet(owner, dash, "editorial");
    expect(sent(await openSnapshot(owner, id))).toEqual(["arial"]);
    await setDefaultFontSet(owner, "classic");
    expect(sent(await openSnapshot(owner, id))).toEqual(["georgia"]);
    expect(sent(await openViewLink(token))).toEqual(["georgia"]);
    await setDefaultFontSet(owner, null);
    expect(sent(await openSnapshot(owner, id))).toEqual(["inter"]);
    expect(sent(await openViewLink(token))).toEqual(["inter"]);
  });
});
