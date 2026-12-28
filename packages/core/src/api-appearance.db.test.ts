// Themes, View Designs and the look of a dashboard for programs (spec 0142), against the real database: the scopes, only
// Owners and Admins write, one is matched by name and changed in place, and a widget can be moved.
import { afterEach, describe, expect, it } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import { Forbidden, type KeyActor, type Scope } from "./actor";
import { listThemesWithKey, listViewDesignsWithKey, saveThemeWithKey, saveViewDesignWithKey } from "./api-appearance";
import { addWidgetWithKey, createDashboardWithKey, updateDashboardWithKey, updateWidgetWithKey } from "./api-dashboards";
import { updateMetricWithKey } from "./api-metrics";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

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

  it("refuses a file that is not a Theme file or design file", async () => {
    const { owner, key } = await setup();
    const k = await key(owner, "owner", ["dashboards:read", "workspace:write"]);
    await expect(saveThemeWithKey(k, { name: "x" })).rejects.toThrow();
    await expect(saveViewDesignWithKey(k, { name: "x" })).rejects.toThrow();
    expect(await listViewDesignsWithKey(k)).toEqual([]);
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
