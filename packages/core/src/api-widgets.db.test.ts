// A Widget's settings through a key (spec 0142), against the real database: note and number widgets added and changed,
// the list of settings, the scopes, and no words from an assistant on a dashboard shown outside.
import { afterEach, describe, expect, it } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import { Forbidden, type KeyActor, type Scope } from "./actor";
import { Unusable } from "./api-dashboards";
import { getWidgetSettingsWithKey, saveWidgetSettingsWithKey } from "./api-widgets";
import { createDashboard } from "./dashboards";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const key = async (scopes: Scope[]) => (await actorForKey((await createAccessKey(w.actor(owner, "owner"), { name: "Assistant", scopes, expiresOn: inDays(30) })).secret)) as KeyActor;
  const board = await createDashboard(w.actor(owner, "owner"), "Weekly");
  return { w, owner, board, key };
}

describe("a widget's settings through a key", () => {
  it("adds a Note Widget, reads it and changes it", async () => {
    const { board, key } = await setup();
    const k = await key(["dashboards:read", "dashboards:write"]);
    const made = await saveWidgetSettingsWithKey(k, board, { view: "note", title: "Why", settings: { note: "Sales rose.", noteHighlight: true } });
    expect(made).toMatchObject({ view: "note", title: "Why", settings: { note: "Sales rose.", noteHighlight: true } });
    await saveWidgetSettingsWithKey(k, board, { widget: made.id, settings: { note: "Sales fell." } });
    expect((await getWidgetSettingsWithKey(k, board, made.id)).settings).toMatchObject({ note: "Sales fell." });
  });

  it("refuses a setting that is not on the list, and writing without the scope", async () => {
    const { board, key } = await setup();
    const k = await key(["dashboards:read", "dashboards:write"]);
    for (const settings of [{ panels: [] }, { canvas: {} }, { showNotes: "yes" }]) {
      await expect(saveWidgetSettingsWithKey(k, board, { view: "note", settings })).rejects.toBeInstanceOf(Unusable);
    }
    await expect(saveWidgetSettingsWithKey(await key(["dashboards:read"]), board, { view: "note" })).rejects.toBeInstanceOf(Forbidden);
  });

  it("writes no words for an assistant on a dashboard that takes Snapshots", async () => {
    const { board, key } = await setup();
    const k = await key(["dashboards:write"]);
    await db().from("dashboards").update({ snapshot_every: "month" }).eq("id", board).throwOnError();
    await expect(saveWidgetSettingsWithKey(k, board, { view: "note", settings: { note: "Hello" } }, { assistant: true })).rejects.toBeInstanceOf(Unusable);
  });
});
