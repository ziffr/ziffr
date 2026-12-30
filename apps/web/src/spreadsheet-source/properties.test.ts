/**
 * The properties of spec 0147, test table C, on seeded random workbooks: C1 never wrong, C2 looks change nothing,
 * C3 moves change nothing, C4 damage only holds, C5 same twice, C6 complete where unambiguous. The release is checked
 * with ZIFFR_WORKBOOK_SEEDS=5000.
 */
import type { Reading } from "@ziffr/core/spreadsheet-source";
import { describe, expect, it } from "vitest";

<<<<<<< HEAD
import { expectReading, generated, mapCase, reader, readVersion, truth } from "./corpus";
=======
import { BUILT, WAITING, expectReading, generated, mapCase, reader, readVersion, truth } from "./corpus";
>>>>>>> origin/main

const SEEDS = Number(process.env.ZIFFR_WORKBOOK_SEEDS ?? 25);
const START = Number(process.env.ZIFFR_WORKBOOK_START ?? 0);

const figures = (reading: Reading) => reading.values.map((v) => `${v.metricId}|${v.period}|${v.value}`).sort();

<<<<<<< HEAD
describe("random workbooks", () => {
=======
describe.skipIf(!BUILT)(`random workbooks${WAITING}`, () => {
>>>>>>> origin/main
  it(`holds its properties on ${SEEDS} seeds from ${START}`, { timeout: 60_000 + SEEDS * 500 }, async () => {
    const api = await reader();
    const failed: string[] = [];
    await generated(["--random", String(SEEDS), "--start", String(START)], async (folder) => {
      for (const c of truth(folder)) {
        try {
          const places = await mapCase(api, c, folder);
          const readings = new Map<string, Reading>();
          for (const [i, version] of c.versions.entries()) {
            const reading = await readVersion(api, c, places, i, folder);
            readings.set(version.property!, reading);
            expectReading(c, version, reading); // C1 never wrong, C6 complete
          }
          const clean = figures(readings.get("complete")!);
          expect(figures(readings.get("looks")!), "C2 looks").toEqual(clean);
          expect(figures(readings.get("swap")!), "C2 typed figure against formula").toEqual(clean);
          expect(figures(readings.get("moves")!), "C3 moves").toEqual(clean);
          for (const figure of figures(readings.get("damage")!)) expect(clean, "C4 damage only holds").toContain(figure);
          const again = readings.get("again")!;
          expect(figures(again), "C5 same twice").toEqual(clean);
          expect(again.values.filter((v) => v.change !== "same"), "C5 nothing new").toEqual([]);
        } catch (error) {
          failed.push(`${c.id}: ${(error as Error).message.split("\n")[0]}`);
        }
      }
    });
    expect(failed, "add each failing seed to packages/core/src/test/workbooks/regressions.json").toEqual([]);
  });
});
