// The Theme of a dashboard made from a Pack, against the real database (issue 2185; GLOSSARY: Pack, Theme, Deck
// Template): the one Theme the Pack's Deck Templates name, only on a dashboard just made, and never a reason for a
// Set up to fail.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { installPackFile } from "./packs";
import { packSetupOptions, setUpFromPack } from "./pack-setup";
import { repoFile } from "./test/repo-file";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function withPack() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const install = await installPackFile(w.actor(sara), readFileSync(repoFile("packs/saas-metrics.pack.json"), "utf8"), { unsigned: true, assistantTexts: true });
  const { data: decks } = await db().from("team_templates").select("id, body").eq("workspace_id", w.id).eq("pack_install_id", install).eq("kind", "deck").order("id");
  // This Pack's Theme carries its author's logo, which a Set up never applies: take it off for the other cases.
  const themeId = (decks![0]!.body as { themeId: number }).themeId;
  const { error } = await db().from("themes").update({ slides: {} }).eq("id", themeId);
  if (error) throw new Error(error.message);
  return { w, sara, install, decks: decks! as { id: number; body: { themeId: number | null } }[] };
}
type Packed = Awaited<ReturnType<typeof withPack>>;

/** Sets up the Pack's first dashboard with every Metric its Slots take, and says which Theme it got. */
async function setUp({ w, sara, install }: Packed): Promise<number | null> {
  const options = await packSetupOptions(w.actor(sara), install);
  const dashboard = options.dashboards[0]!;
  const metrics = options.entries.map((e) => e.key);
  const made = await setUpFromPack(w.actor(sara), install, { metrics, dashboard: { key: dashboard.key } });
  const { data } = await db().from("dashboards").select("theme_id").eq("id", made.dashboardId!).single();
  return data!.theme_id as number | null;
}
const name = async (p: Packed, themeId: number | null) => {
  const { error } = await db().from("team_templates").update({ body: { ...p.decks[0]!.body, themeId } }).eq("id", p.decks[0]!.id);
  if (error) throw new Error(error.message);
};

describe("the Theme of a dashboard made from a Pack", () => {
  it("is the one the Pack's decks name, and an earlier dashboard keeps its look", async () => {
    const p = await withPack();
    const theme = p.decks[0]!.body.themeId!;
    expect(theme).toEqual(expect.any(Number));
    const { data: before, error } = await db().from("dashboards").insert({ workspace_id: p.w.id, owner_id: p.sara, name: "Mine" }).select("id").single();
    if (error) throw new Error(error.message);
    expect(await setUp(p)).toBe(theme);
    expect((await db().from("dashboards").select("theme_id").eq("id", before!.id).single()).data!.theme_id).toBeNull();
  });

  it("is left to the team default when the decks differ", async () => {
    const p = await withPack();
    expect(p.decks.length).toBeGreaterThan(1);
    const { data: other, error } = await db().from("themes").insert({ workspace_id: p.w.id, owner_id: p.sara, name: "Other", tokens: {} }).select("id").single();
    if (error) throw new Error(error.message);
    await name(p, other!.id as number);
    expect(await setUp(p)).toBeNull();
  });

  it("is left to the team default when the decks name none", async () => {
    const p = await withPack();
    for (const d of p.decks) await db().from("team_templates").update({ body: { ...d.body, themeId: null } }).eq("id", d.id);
    expect(await setUp(p)).toBeNull();
  });

  it("is left to the team default when the Theme shows a Pack's logo", async () => {
    const p = await withPack();
    const logo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const { data: row } = await db().from("pack_installs").select("manifest").eq("id", p.install).single();
    await db().from("pack_installs").update({ manifest: { ...(row!.manifest as object), logo } }).eq("id", p.install);
    const { error } = await db().from("themes").update({ slides: { logo } }).eq("id", p.decks[0]!.body.themeId!);
    if (error) throw new Error(error.message);
    expect(await setUp(p)).toBeNull();
  });

  it("is left out, and the Set up still succeeds, when the Theme cannot be used", async () => {
    const p = await withPack();
    const other = await workspace("Other"); cleanups.push(other.cleanup);
    const zoe = await other.person("owner");
    const { data: foreign, error } = await db().from("themes").insert({ workspace_id: other.id, owner_id: zoe, name: "Theirs", tokens: {} }).select("id").single();
    if (error) throw new Error(error.message);
    for (const d of p.decks) await db().from("team_templates").update({ body: { ...d.body, themeId: foreign!.id } }).eq("id", d.id);
    expect(await setUp(p)).toBeNull();
  });
});
