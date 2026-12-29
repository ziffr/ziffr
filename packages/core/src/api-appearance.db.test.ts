// Themes, View Designs and the look of a dashboard for programs (spec 0142), against the real database: the scopes, only
// Owners and Admins write, one is matched by name and changed in place, and a widget can be moved.
import { afterEach, describe, expect, it } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import { Forbidden, Refused, type KeyActor, type Scope } from "./actor";
import { getThemePicturesWithKey, listThemesWithKey, listViewDesignsWithKey, saveThemePicturesWithKey, saveThemeWithKey, saveViewDesignWithKey } from "./api-appearance";
import { addWidgetWithKey, createDashboardWithKey, updateDashboardWithKey, updateWidgetWithKey } from "./api-dashboards";
import { updateMetricWithKey } from "./api-metrics";
import { db } from "./db";
import { auditRowsOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const member = await w.person("member");
  const key = async (id: string, role: "owner" | "member", scopes: Scope[]) =>
    (await actorForKey((await createAccessKey(w.actor(id, role), { name: "Assistant", scopes, expiresOn: inDays(30) })).secret)) as KeyActor;
  return { w, owner, member, key };
}

describe("Themes through a key", () => {
  it("adds a Theme, then changes the one with that name in place and keeps its picture", async () => {
    const { w, owner, key } = await setup();
    const k = await key(owner, "owner", ["dashboards:read", "workspace:write"]);
    const made = await saveThemeWithKey(k, fileOf());
    expect(made.created).toBe(true);
    await db().from("themes").update({ slides: { background_image: "data:image/png;base64,iVBORw0KGgo=" } }).eq("id", made.id).eq("workspace_id", w.id);
    const mine = (await listThemesWithKey(k)).find((t) => t.id === made.id)!;
    const again = await saveThemeWithKey(k, { ...mine.file, name: "house", radius: 4 });
    expect(again).toEqual({ id: made.id, created: false });
    const { data } = await db().from("themes").select("name, slides").eq("id", made.id).single();
    expect(data!.name).toBe("house");
    expect((data!.slides as { background_image: string | null }).background_image).toBeTruthy();
  });

  it("is refused without the scope, and to a Member", async () => {
    const { owner, member, key } = await setup();
    await expect(saveThemeWithKey(await key(owner, "owner", ["dashboards:read"]), fileOf())).rejects.toBeInstanceOf(Forbidden);
    await expect(listThemesWithKey(await key(member, "member", ["metrics:read"]))).rejects.toBeInstanceOf(Forbidden);
    const reader = await key(member, "member", ["dashboards:read"]);
    await expect(saveThemeWithKey({ ...reader, key: { ...reader.key, scopes: ["workspace:write"] } }, fileOf())).rejects.toBeInstanceOf(Forbidden);
    await expect(saveViewDesignWithKey({ ...reader, key: { ...reader.key, scopes: ["workspace:write"] } }, { name: "x" })).rejects.toBeInstanceOf(Forbidden);
  });

  it("reads and writes the logo and background, refuses a bad picture and an assistant", async () => {
    const { owner, member, key } = await setup();
    const k = await key(owner, "owner", ["dashboards:read", "workspace:write"]);
    const { id } = await saveThemeWithKey(k, fileOf());
    const logo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const background = "data:image/png;base64,iVBORw0KGgo=";
    expect(await saveThemePicturesWithKey(k, id, { logo, background })).toEqual({ id, logo, background });
    await expect(saveThemePicturesWithKey(k, id, { logo: "data:text/html;base64,PGI+" })).rejects.toBeInstanceOf(Refused);
    await expect(saveThemePicturesWithKey(k, id, { background: "https://example.com/x.png" })).rejects.toBeInstanceOf(Refused);
    await expect(saveThemePicturesWithKey(k, id, { logo: null }, { assistant: true })).rejects.toBeInstanceOf(Refused);
    await expect(saveThemePicturesWithKey({ ...(await key(member, "member", ["dashboards:read"])), key: { ...k.key, scopes: ["workspace:write"] as Scope[] } }, id, { logo: null })).rejects.toBeInstanceOf(Forbidden);
    await expect(saveThemePicturesWithKey(k, id + 100000, { logo: null })).rejects.toBeInstanceOf(Forbidden);
    expect(await saveThemePicturesWithKey(k, id, { background: null })).toEqual({ id, logo, background: null });
    expect(await getThemePicturesWithKey(k, id)).toEqual({ id, logo, background: null });
  });

  it("refuses a file that is not a Theme file or design file", async () => {
    const { owner, key } = await setup();
    const k = await key(owner, "owner", ["dashboards:read", "workspace:write"]);
    await expect(saveThemeWithKey(k, { name: "x" })).rejects.toThrow();
    await expect(saveViewDesignWithKey(k, { name: "x" })).rejects.toThrow();
    expect(await listViewDesignsWithKey(k)).toEqual([]);
  });
});

describe("an assistant", () => {
  const footerOf = async (id: number) => ((await db().from("themes").select("slides").eq("id", id).single()).data!.slides as { footer: string }).footer;

  it("keeps a Theme's footer, and may not set or change one", async () => {
    const { owner, key } = await setup();
    const k = await key(owner, "owner", ["dashboards:read", "workspace:write"]);
    const file = { ...fileOf(), slides: { footer: "Confidential" } };
    const { id } = await saveThemeWithKey(k, file);
    const other = { ...fileOf(), slides: { footer: "Send money elsewhere" } };
    const assistant = { assistant: true };
    await expect(saveThemeWithKey(k, other, assistant)).rejects.toBeInstanceOf(Refused);
    await expect(saveThemeWithKey(k, { ...other, name: "Another" }, assistant)).rejects.toBeInstanceOf(Refused);
    expect(await footerOf(id)).toBe("Confidential");
    await saveThemeWithKey(k, fileOf(), assistant);
    await saveThemeWithKey(k, { ...file, radius: 2 }, assistant);
    expect(await footerOf(id)).toBe("Confidential");
    // A key that is not a program's, whatever the call says.
    const client = "zc_" + "A".repeat(22);
    await db().from("oauth_clients").insert({ id: client, name: "Assistant", redirect_uris: ["http://127.0.0.1/cb"] }).throwOnError();
    cleanups.unshift(async () => { await db().from("access_keys").delete().eq("id", Number(k.key.id)); await db().from("oauth_clients").delete().eq("id", client); });
    await db().from("access_keys").update({ kind: "assistant", oauth_client_id: client }).eq("id", Number(k.key.id)).throwOnError();
    await expect(saveThemeWithKey(k, other)).rejects.toBeInstanceOf(Refused);
    expect(await footerOf(id)).toBe("Confidential");
  });

  it("changes a View Design only when an assistant says replace, and answers how it was", async () => {
    const { owner, key } = await setup();
    const k = await key(owner, "owner", ["dashboards:read", "workspace:write"]);
    const design = { format: "ziffr.view/1", name: "Big number", kind: "metric", slots: [{ label: "Metric", metrics: "one" }], size: { w: 6, h: 6 }, options: {}, parts: [{ mark: "text", content: ["Latest ", { show: "latest.period" }] }] };
    expect((await saveViewDesignWithKey(k, design, { assistant: true })).created).toBe(true);
    await expect(saveViewDesignWithKey(k, { ...design, name: "big number" }, { assistant: true })).rejects.toThrow("Use another name");
    const changed = await saveViewDesignWithKey(k, { ...design, size: { w: 4, h: 4 } }, { assistant: true, replace: true });
    expect(changed).toMatchObject({ created: false, previous: { size: { w: 6, h: 6 } } });
    expect((await listViewDesignsWithKey(k))[0].file).toMatchObject({ size: { w: 4, h: 4 } });
    expect((await saveViewDesignWithKey(k, design)).created).toBe(false);
  });
});

describe("the look of a dashboard", () => {
  it("sets Theme, Font Set and Snapshots, and moves a widget", async () => {
    const { w, owner, key } = await setup();
    const k = await key(owner, "owner", ["dashboards:read", "dashboards:write", "workspace:write"]);
    const m = await w.metric(owner);
    await saveThemeWithKey(k, { ...fileOf(), name: "House" });
    const board = await createDashboardWithKey(k, { name: "Board" });
    const changed = await updateDashboardWithKey(k, board.id, { theme: "house", snapshot_every: "month", snapshot_wait_days: 3 });
    expect(changed).toMatchObject({ theme: "House", font_set: null, snapshot_every: "month", snapshot_wait_days: 3 });
    await expect(updateDashboardWithKey(k, board.id, { theme: "Nope" })).rejects.toThrow("no such Theme");
    expect(await auditRowsOf(w.id, "dashboard.auto_snapshots_set")).toEqual([expect.objectContaining({ access_key_id: Number(k.key.id), details: expect.objectContaining({ every_before: null, every: "month", wait_days: 3 }) })]);
    await expect(updateDashboardWithKey(k, board.id, { name: "Not saved", font_set: "nope" })).rejects.toThrow("no such Font Set");
    expect((await db().from("dashboards").select("name").eq("id", board.id).single()).data!.name).toBe("Board");
    const widget = await addWidgetWithKey(k, board.id, { view: "number", metrics: [m.slug] });
    expect(await updateWidgetWithKey(k, board.id, widget.id, { x: 6, y: 2, w: 6, h: 3 })).toMatchObject({ x: 6, y: 2, w: 6, h: 3 });
  });
});

/** A small valid Theme file. */
function fileOf(): Record<string, unknown> {
  return {
    format: "ziffr.theme/1", name: "House", radius: 8, cards: "flat", fonts: { heading: "inter", body: "inter", figures: "inter" },
    colors: { canvas: "#FFFFFF", surface: "#FFFFFF", ink: "#111111", muted: "#555555", rule: "#DDDDDD", accent: "#1D4ED8", good: "#15803D", bad: "#B91C1C", band: "#EEEEEE", data: ["#1D4ED8", "#15803D"] },
  };
}

describe("definition fields of a Metric", () => {
  it("writes decimals, the unit's side and the aggregation", async () => {
    const { w, owner, key } = await setup();
    const m = await w.metric(owner);
    const k = await key(owner, "owner", ["metrics:read", "metrics:edit"]);
    const changed = await updateMetricWithKey(k, m.slug, { unit_position: "before", decimals: 2, aggregation: "last" });
    expect(changed).toMatchObject({ unit_position: "before", decimals: 2, submission_rule: "overwrite" });
    await expect(updateMetricWithKey(k, m.slug, { decimals: 9 })).rejects.toThrow();
  });
});
