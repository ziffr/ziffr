// "Hide from lists" through Packs against the real database (spec 0119; GLOSSARY: Hidden Metric, Pack, Metric Catalog):
// installing keeps the switch with the entry, setting up makes the Metric hidden, a hidden Total too, an update takes the
// new version's choice and exporting writes it back as ziffr.metric/6.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { exportPack } from "./pack-export";
import { setUpFromPack } from "./pack-setup";
import { updatePackFile } from "./pack-updates";
import { installPackFile } from "./packs";
import { salesTeam } from "./test/sales-team-people";
import { SALES_TEAM } from "./test/sales-team-pack";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const yes = { unsigned: true, assistantTexts: true };

/** The sales team's Pack with a hidden Total of the commits and a formula that reads it. */
function withHidden(version: string, hidden: boolean): string {
  const pack = structuredClone(SALES_TEAM);
  pack.version = version;
  const commit = pack.contents.metrics![0].metric;
  pack.contents.metrics!.push(
    { key: "team-commit", total: { of: "commit", targets: "own" }, metric: { ...commit, format: "ziffr.metric/6", name: "Team commit", ...(hidden ? { hidden: true } : {}) } },
    { key: "left", metric: { ...commit, name: "Left to commit", aggregation: "none", formula: "{quota} - {team-commit}" } },
  );
  pack.contents.metrics!.push({ key: "calls", metric: { ...commit, format: hidden ? "ziffr.metric/6" : "ziffr.metric/1", name: "Calls", ...(hidden ? { hidden: true } : {}) } });
  return JSON.stringify(pack);
}

describe("a Pack with a hidden entry", () => {
  it("installs, sets up a hidden Total, exports and updates it", async () => {
    const t = await salesTeam(cleanups);
    const by = t.w.actor(t.sara);
    const install = await installPackFile(by, withHidden("9.0.0", true), yes);
    // Totals and formulas are not in metricCatalog, so the rows themselves.
    const entry = async (name: string) => (await db().from("catalog_metrics").select("id, hidden_from_lists").eq("workspace_id", t.w.id).eq("pack_install_id", install).eq("name", name).single()).data!;
    expect((await entry("Team commit")).hidden_from_lists).toBe(true);
    expect((await entry("Left to commit")).hidden_from_lists).toBe(false);

    const made = await setUpFromPack(by, install, { ...t.input, metrics: ["left", "gap", "calls"] });
    const stored = async (key: string) => (await db().from("metrics").select("hidden_from_lists").eq("id", made.metrics.find((m) => m.name === key)!.id).single()).data;
    expect(await stored("Team commit")).toEqual({ hidden_from_lists: true });
    expect(await stored("Left to commit")).toEqual({ hidden_from_lists: false });

    const out = await exportPack(by, { id: "acme/out", name: "Out", version: "1.0.0", summary: "Out.", author: "Acme", license: "MIT" }, { catalog: [(await entry("Calls")).id as number] });
    const exported = (JSON.parse(out.text) as { contents: { metrics: { metric: { name: string; format: string; hidden?: boolean } }[] } }).contents.metrics;
    expect(exported[0].metric).toMatchObject({ format: "ziffr.metric/6", hidden: true });

    // The new version says nothing about it: the entry is shown again. The Metric already made keeps its owner's switch.
    await updatePackFile(by, install, withHidden("9.1.0", false), yes);
    expect((await entry("Team commit")).hidden_from_lists).toBe(false);
    expect((await entry("Calls")).hidden_from_lists).toBe(false);
    expect(await stored("Team commit")).toEqual({ hidden_from_lists: true });
  });
});
