/**
 * The large workbooks of a Spreadsheet Source (spec 0147): full-size finance files and their next month, read as a person would.
 */
import { describe, expect, it } from "vitest";

import { BIG, expectReading, file, mapCase, open, reader, readVersion, truth } from "./corpus";

const cases = truth(BIG);

describe("large workbooks", () => {
  it("are about thirty, and large", () => {
    expect(cases.length).toBeGreaterThanOrEqual(30);
    const values = cases.flatMap((c) => c.versions).reduce((n, v) => n + v.expect.values.length, 0);
    expect(values).toBeGreaterThan(40_000);
  });

  it.each(cases.map((c) => [c.id, c] as const))("%s: suggests only the right lines and reads every version", { timeout: 60_000 }, async (_, c) => {
    const api = await reader();
    const [first] = c.versions;
    const book = await open(api, file(first.files[0].path, first.files[0].name, BIG));
    const suggestions = api.suggestPlaces(book, Object.values(c.metrics));
    const found = new Set<string>();
    for (const s of suggestions) {
      const known = c.places.find((p) => c.metrics[p.metric].id === s.metricId)!;
      expect(known.line, `suggested ${known.metric} at ${s.at.tab}!${s.at.cell}`).toContainEqual(expect.objectContaining(s.at));
      found.add(known.metric);
    }
    for (const p of c.places.filter((x) => x.suggested)) expect(found, `${p.metric} was not suggested`).toContain(p.metric);

    const places = await mapCase(api, c, BIG);
    for (const [i, version] of c.versions.entries()) expectReading(c, version, await readVersion(api, c, places, i, BIG));
  });
});
