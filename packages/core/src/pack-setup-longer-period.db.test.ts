// Setting up a Derived Metric over a longer period than its inputs from a starter kit (spec 0108 ticket 4; GLOSSARY: Pack,
// Derived Metric, Workspace Limit): a weekly average of a daily entry is made and counted in the preview, a shorter period
// and Aggregation none are refused before anything is made.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { installPackFile } from "./packs";
import { setUpFromPack } from "./pack-setup";
import { planPackSetup } from "./pack-setup-plan";
import { repoFile } from "./test/repo-file";
import { opened, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function kit() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const install = await installPackFile(w.actor(sara), readFileSync(repoFile("packs/online-shop.pack.json"), "utf8"), { unsigned: true, assistantTexts: true });
  const entry = async (row: Record<string, unknown>) => {
    const { error } = await db().from("catalog_metrics").insert({ workspace_id: w.id, pack_install_id: install, category: "Day", description: "", unit: "", unit_position: "after", format: "number", decimals: 0, period: "day", submission_rule: "overwrite", polarity: "higher", sources: ["web_form"], aggregation: "average", ...row });
    if (error) throw new Error(error.message);
  };
  const made = async () => opened("metrics", w.id, (await db().from("metrics").select("id, name, slug, period, formula, aggregation").eq("workspace_id", w.id).order("id")).data, { dropId: true });
  return { w, sara, install, entry, made };
}

describe("a starter kit's Derived Metric over a longer period", () => {
  it("is counted with its inputs in the preview and made with its own period and a formula over the input's slug", async () => {
    const { w, sara, install, entry, made } = await kit();
    await entry({ name: "Mood", pack_key: "mood" });
    await entry({ name: "Mood, weekly average", pack_key: "mood-weekly", period: "week", formula: "{mood}", sources: [] });
    const plan = await planPackSetup(w.actor(sara), install, { metrics: ["mood-weekly"] });
    expect(plan.makes.metrics).toEqual(["Mood", "Mood, weekly average"]);
    await setUpFromPack(w.actor(sara), install, { metrics: ["mood-weekly"] });
    const by = new Map((await made()).map((m) => [m.name, m]));
    expect(by.get("Mood, weekly average")).toMatchObject({ period: "week", formula: `{${by.get("Mood")!.slug}}` });
    expect(by.get("Mood")).toMatchObject({ period: "day", aggregation: "average" });
  });

  it("refuses a shorter period than its inputs' and Aggregation none, and makes nothing", async () => {
    const { w, sara, install, entry, made } = await kit();
    await entry({ name: "Sales by week", pack_key: "sales-w", period: "week", aggregation: "sum" });
    await entry({ name: "Sales by day", pack_key: "sales-d", period: "day", formula: "{sales-w}", sources: [] });
    await expect(setUpFromPack(w.actor(sara), install, { metrics: ["sales-d"] })).rejects.toThrow(/cannot be split into shorter periods/);
    await entry({ name: "Stress", pack_key: "stress", aggregation: "none" });
    await entry({ name: "Stress, weekly", pack_key: "stress-w", period: "week", formula: "{stress}", sources: [] });
    await expect(setUpFromPack(w.actor(sara), install, { metrics: ["stress-w"] })).rejects.toThrow(/Aggregation none/);
    expect(await made()).toEqual([]);
  });
});
