// Every Starter Kit file in packs/ says, for each number, how it arrives (GLOSSARY: Comes From, Starter Kit), and the
// kits one button sets up lead with that button, not with a program.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { comesFromWords, ONE_BUTTON_PACKS, packOverview } from "./comes-from.js";
import { checkPack } from "./pack.js";

const PACKS = fileURLToPath(new URL("../../../packs", import.meta.url));
const files = ["", "marketplace-drafts", "marketplace-themes"].flatMap((d) => readdirSync(join(PACKS, d)).filter((f) => f.endsWith(".pack.json")).map((f) => join(PACKS, d, f)));

describe("the kits in packs/", () => {
  it.each(files)("%s says how every number arrives", (file) => {
    const text = readFileSync(file, "utf8");
    const checked = checkPack(text);
    expect(checked.ok ? [] : checked.problems).toEqual([]);
    const pack = JSON.parse(text);
    for (const n of packOverview(pack).numbers) {
      expect(comesFromWords(n).from, n.key).toBeTruthy();
      if (n.by === "system") expect(n.system, n.key).toBeTruthy();
    }
    const one = ONE_BUTTON_PACKS[pack.id];
    if (!one) return;
    for (const text of [pack.setUp.happens[0], ...pack.contents.metrics.map((m: { comesFrom?: { note?: string } }) => m.comesFrom?.note ?? one.button)]) expect(text).toContain(one.button);
    expect(JSON.stringify([pack.setUp, pack.contents.metrics.map((m: { comesFrom?: unknown }) => m.comesFrom)])).not.toMatch(/Usage Feed|Feed Key|Access Key|cron|scheduled job/i);
    for (const n of packOverview(pack).numbers) expect(comesFromWords(n).delivered).toContain(one.button);
  });
  it("covers every kit with a button", () => {
    const ids = files.map((f) => JSON.parse(readFileSync(f, "utf8")).id);
    expect(ids).toEqual(expect.arrayContaining(Object.keys(ONE_BUTTON_PACKS)));
  });
});
