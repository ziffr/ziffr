/**
 * The Spreadsheet Source reader against copies that the real applications saved (spec 0147, test table G). The copies are
 * committed in `packages/core/src/test/workbooks/real/`, whose README says how they are made, and are read with the
 * Places of the generated original against the same truth.
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

<<<<<<< HEAD
import { BIG, CORPUS, contextOf, expectReading, file, mapCase, open, reader, truth } from "./corpus";
=======
import { BUILT, CORPUS, WAITING, contextOf, corpusCase, expectReading, file, mapCase, open, reader } from "./corpus";
>>>>>>> origin/main

/** The folder of the real copies, beside the generated ones: the generator never touches it. */
const REAL = join(CORPUS, "../real");
const APPS = ["excel", "google"];

const folders = (path: string) =>
  existsSync(path) ? readdirSync(path, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : [];

<<<<<<< HEAD
// The large workbooks have a truth table of their own.
const cases = [...truth(), ...truth(BIG)];
const caseOf = (id: string) => {
  const found = cases.find((c) => c.id === id);
  if (!found) throw new Error(`No case ${id}`);
  return found;
};
const folderOf = (id: string) => (id.startsWith("big-") ? BIG : CORPUS);

=======
>>>>>>> origin/main
/** One saved version: `<application>/<case id>/v<number>/`. */
const copies = APPS.flatMap((app) =>
  folders(join(REAL, app)).flatMap((id) =>
    folders(join(REAL, app, id)).map((v) => ({ app, id, index: Number(v.slice(1)) - 1, folder: `${app}/${id}/${v}` })),
  ),
);

it("holds, among the real copies, only versions and files of the corpus", () => {
  for (const c of copies) {
<<<<<<< HEAD
    const version = caseOf(c.id).versions[c.index];
=======
    const version = corpusCase(c.id).versions[c.index];
>>>>>>> origin/main
    expect(version, c.folder).toBeDefined();
    const names = version.files.map((f) => f.name);
    for (const name of readdirSync(join(REAL, c.folder))) expect(names, c.folder).toContain(name);
  }
});

<<<<<<< HEAD
const why = !copies.length ? " [skipped: no copies in workbooks/real/ yet; its README says how they are made]" : "";

describe.skipIf(!copies.length)(`copies saved by the real applications${why}`, () => {
  // With no copies there is nothing to list, and a suite without a test is an error: the placeholder is skipped.
  it.each(copies.length ? copies : [{ app: "none", id: "none", index: 0, folder: "none" }])("$folder", async (copy) => {
    const api = await reader();
    const c = caseOf(copy.id);
    const places = await mapCase(api, c, folderOf(copy.id));
=======
const why = !copies.length ? " [skipped: no copies in workbooks/real/ yet; its README says how they are made]" : WAITING;

describe.skipIf(!BUILT || !copies.length)(`copies saved by the real applications${why}`, () => {
  // With no copies there is nothing to list, and a suite without a test is an error: the placeholder is skipped.
  it.each(copies.length ? copies : [{ app: "none", id: "none", index: 0, folder: "none" }])("$folder", async (copy) => {
    const api = await reader();
    const c = corpusCase(copy.id);
    const places = await mapCase(api, c);
>>>>>>> origin/main
    const version = c.versions[copy.index];
    const present = readdirSync(join(REAL, copy.folder));
    const workbooks = await Promise.all(
      version.files
        .filter((f) => present.includes(f.name))
        .map((f) => open(api, { ...file(`${copy.folder}/${f.name}`, f.name, REAL), modified: f.modified })),
    );
    expectReading(c, version, api.find(workbooks, { id: 1, places }, contextOf(c, copy.index)));
  });
});
