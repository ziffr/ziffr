/**
 * Real workbooks from a folder outside the repository (spec 0147, test table F): mapped on the first file and read
 * again on the later ones. Nothing of them is printed: a failure names only the position in expect.json.
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, relative } from "node:path";

import type { CellAddress, PlaceMetric, PlaceSettings, SpreadsheetValue } from "@ziffr/core/spreadsheet-source";
import { describe, expect, it } from "vitest";

<<<<<<< HEAD
import { open, reader } from "./corpus";
=======
import { BUILT, WAITING, open, reader } from "./corpus";
>>>>>>> origin/main

type Expected = {
  file: string;
  metric: PlaceMetric;
  pick: CellAddress;
  settings: PlaceSettings;
  today: string;
  next?: string[];
  values: { period: string; value: number }[];
};

const FOLDER = process.env.ZIFFR_PRIVATE_WORKBOOKS;

<<<<<<< HEAD
describe.skipIf(!FOLDER)("private workbooks (needs ZIFFR_PRIVATE_WORKBOOKS)", () => {
  const load = (folder: string, name: string) => ({ name, bytes: new Uint8Array(readFileSync(join(folder, name))) });

  // Real files are large and each is opened once per entry.
  it("maps and re-reads them correctly", { timeout: 600_000 }, async () => {
=======
describe.skipIf(!BUILT || !FOLDER)(`private workbooks (needs ZIFFR_PRIVATE_WORKBOOKS)${WAITING}`, () => {
  const load = (folder: string, name: string) => ({ name, bytes: new Uint8Array(readFileSync(join(folder, name))) });

  it("maps and re-reads them correctly", async () => {
>>>>>>> origin/main
    const folder = realpathSync(FOLDER!);
    expect(relative(join(__dirname, "../../../.."), folder).startsWith(".."), "the folder must be outside the repository").toBe(true);
    expect(existsSync(join(folder, "expect.json")), "expect.json is missing").toBe(true);
    const api = await reader();
    const list = JSON.parse(readFileSync(join(folder, "expect.json"), "utf8")) as Expected[];
    const wrong: string[] = [];
    for (const [i, e] of list.entries()) {
      const first = await open(api, load(folder, e.file));
      const mapped = api.placeAt(first, e.metric, e.pick, e.settings, e.today);
      if (!mapped.ok) {
        wrong.push(`entry ${i}: not mapped (${mapped.reason})`);
        continue;
      }
      let previous: SpreadsheetValue[] = [];
      for (const name of [e.file, ...(e.next ?? [])]) {
        const book = await open(api, load(folder, name));
        const reading = api.find([book], { id: 1, places: [mapped.place] }, { today: e.today, previous, confirmed: [] });
        previous = reading.values.map(({ metricId, period, value }) => ({ metricId, period, value }));
      }
      const same =
        previous.length === e.values.length &&
        e.values.every((v) => previous.some((p) => p.period === v.period && Math.abs(p.value - v.value) < 1e-6));
      if (!same) wrong.push(`entry ${i}: values differ`);
    }
    expect(wrong).toEqual([]);
  });
});
