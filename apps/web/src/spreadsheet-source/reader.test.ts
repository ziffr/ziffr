/**
 * The Spreadsheet Source reader against the corpus (spec 0147, test tables A and B): what it suggests, what a click
 * previews, what every version reads and holds, and what leaves the browser.
 */
import { beforeAll, describe, expect, it } from "vitest";

<<<<<<< HEAD
import { expectReading, file, mapCase, open, reader, readVersion, truth } from "./corpus";

describe("reading the corpus", () => {
=======
import { BUILT, WAITING, expectReading, file, mapCase, open, reader, readVersion, truth } from "./corpus";

describe.skipIf(!BUILT)(`reading the corpus${WAITING}`, () => {
>>>>>>> origin/main
  let api: Awaited<ReturnType<typeof reader>>;
  beforeAll(async () => {
    api = await reader();
  });

  describe.each(truth().map((c) => [c.id, c] as const))("%s", (_, c) => {
    const [first] = c.versions;
    const workbook = () => open(api, file(first.files[0].path, first.files[0].name));

    it("suggests only the Metric's own line, and every label that is its name", async () => {
      const suggested = api.suggestPlaces(await workbook(), Object.values(c.metrics));
      for (const s of suggested) {
        const lines = c.places.filter((p) => c.metrics[p.metric].id === s.metricId).flatMap((p) => p.line);
        expect(lines, `suggested ${s.at.tab}!${s.at.cell} for Metric ${s.metricId}`).toContainEqual(s.at);
      }
      for (const p of c.places.filter((x) => x.suggested)) {
        expect(suggested.map((s) => s.metricId), `no suggestion for ${p.labelText}`).toContain(c.metrics[p.metric].id);
      }
    });

    it("previews the right values for each click", async () => {
      const book = await workbook();
      for (const p of c.places) {
        const id = c.metrics[p.metric].id;
        const result = api.placeAt(book, c.metrics[p.metric], p.pick, p.settings, first.today);
        expect(result.ok, `${p.metric} at ${p.pick.cell}`).toBe(true);
        if (!result.ok) continue;
        // A figure that is held only until the person confirms it is shown as well.
        const confirmable = first.expect.held.filter((h) => h.value !== undefined);
        const truthValues: { metric: string; period: string | null; value?: number }[] = [...first.expect.values, ...first.expect.may, ...confirmable].filter((v) => v.metric === p.metric);
        for (const value of result.preview) {
          const expected = truthValues.find((v) => v.period === value.period);
          expect(expected, `previewed ${p.metric} ${value.period} = ${value.value}`).toBeDefined();
          expect(value.value).toBeCloseTo(expected!.value!, 6);
          expect(value.metricId).toBe(id);
        }
        for (const v of first.expect.values.filter((x) => x.metric === p.metric)) {
          expect(result.preview.map((x) => x.period)).toContain(v.period);
        }
      }
    });

    it("stores each Place against the Metric itself, so a rename changes nothing", async () => {
      const book = await workbook();
      for (const p of c.places) {
        const known = c.metrics[p.metric];
        const before = api.placeAt(book, known, p.pick, p.settings, first.today);
        const after = api.placeAt(book, { ...known, name: "Renamed", otherNames: [] }, p.pick, p.settings, first.today);
        expect(after).toEqual(before);
        if (before.ok) expect(before.place.metricId).toBe(known.id);
      }
    });

    it("reads every version with the Places of the first", async () => {
      const places = await mapCase(api, c);
      for (const [i, version] of c.versions.entries()) expectReading(c, version, await readVersion(api, c, places, i));
    });
  });
});
