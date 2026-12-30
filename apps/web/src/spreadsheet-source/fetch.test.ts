/**
 * The automatic way of spec 0147, test table E: files a workflow hands over are read in memory, only confirmed values
 * are kept, nothing of the file is stored or logged, the drop-in's limits apply, and only a key of the Source is taken.
 * Also the downloaded workflows, which may only transport.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { FetchedFilePorts, HeldFigure, Place, SpreadsheetFile, SpreadsheetValue } from "@ziffr/core/spreadsheet-source";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

<<<<<<< HEAD
import { contextOf, corpusCase, filesOf, mapCase, reader, receiver, type TruthCase } from "./corpus";
=======
import { BUILT, WAITING, contextOf, corpusCase, filesOf, mapCase, reader, receiver, type TruthCase } from "./corpus";
>>>>>>> origin/main
import { passwordProtected, zipBomb } from "./hostile";

const ROOT = join(__dirname, "../../../..");
const KEY = "key-of-this-source";
<<<<<<< HEAD
const OWNER = { personId: "person", workspaceId: "workspace" };
=======
>>>>>>> origin/main

/** Text in the workbooks that no Place reads: none of it may reach any effect. */
const NEVER_KEPT = [/Monthly OPEX/, /OPEX 2026-11/, /v18act/, /Kosten NEU/, /Notes/, /UEsDB/];

<<<<<<< HEAD
describe("a fetched file", () => {
=======
describe.skipIf(!BUILT)(`a fetched file${WAITING}`, () => {
>>>>>>> origin/main
  let c: TruthCase;
  let places: Place[];
  let receive: Awaited<ReturnType<typeof receiver>>;
  beforeAll(async () => {
    c = corpusCase("b-new_file_name");
    places = await mapCase(await reader(), c);
    receive = await receiver();
  });
  afterEach(() => vi.restoreAllMocks());

  /** Stand-ins for everything receiving may touch, and a note of all that reached them or the console. */
  function world(version = 1) {
    const recorded: SpreadsheetValue[] = [];
    const reported: HeldFigure[] = [];
    const effects: unknown[] = [];
    const note = (...args: unknown[]) => void effects.push(args);
    for (const method of ["log", "info", "warn", "error", "debug", "trace"] as const) vi.spyOn(console, method).mockImplementation(note);
    const ports: FetchedFilePorts = {
<<<<<<< HEAD
      sourceForKey: async (key) => (key === KEY ? { source: { id: 7, places }, context: contextOf(c, version), owner: OWNER } : null),
=======
      sourceForKey: async (key) => (key === KEY ? { source: { id: 7, places }, context: contextOf(c, version) } : null),
>>>>>>> origin/main
      record: async (sourceId, values) => {
        note(sourceId, values);
        recorded.push(...values);
      },
      report: async (sourceId, held) => {
        note(sourceId, held);
        reported.push(...held);
      },
      log: note,
    };
    return { ports, recorded, reported, effects };
  }

  const version = (i: number, name?: string): SpreadsheetFile[] =>
    filesOf(c.versions[i]).map((f) => ({ ...f, name: name ?? f.name }));

  const expected = () =>
    c.versions[1].expect.values.map((v) => `${c.metrics[v.metric].id}|${v.period}|${v.value}`).sort();
  const figures = (values: SpreadsheetValue[]) => values.map((v) => `${v.metricId}|${v.period}|${v.value}`).sort();

  it.each(["next.xlsx", "OPEX (final) ((2)) ü €.XLSX", "no-extension", "../../etc/passwd", "a".repeat(400)])(
    "records the values of a file named %s",
    async (name) => {
      const w = world();
      const result = await receive(w.ports, { key: KEY, files: version(1, name) });
      expect(result).toMatchObject({ ok: true, recognised: true, held: 0 });
      // Unchanged figures need not be recorded again.
      for (const figure of figures(w.recorded)) expect(expected()).toContain(figure);
      const fresh = c.versions[1].expect.values.filter((v) => v.change !== "same");
      expect(w.recorded.length).toBeGreaterThanOrEqual(fresh.length);
    },
  );

  it("keeps nothing but the confirmed values: the file is not stored, logged or answered with", async () => {
    const w = world();
    const files = version(1);
    const result = await receive(w.ports, { key: KEY, files });
    for (const value of w.recorded) expect(Object.keys(value).sort()).toEqual(["metricId", "period", "value"]);
    const seen = JSON.stringify([w.effects, result]);
    for (const text of [...NEVER_KEPT, new RegExp(files[0].name.replace(/[()]/g, "."))]) expect(seen).not.toMatch(text);
    for (const p of places) for (const label of p.anchors) expect(JSON.stringify(result)).not.toContain(label);
    // Short: figures, labels and reasons, never a file.
    expect(seen.length).toBeLessThan(20_000);
  });

  it("has no way to write a file or a row of its own", () => {
    const source = readFileSync(join(ROOT, "packages/core/src/spreadsheet-receiving.ts"), "utf8");
    expect(source).not.toMatch(/node:fs|from "fs|writeFile|createWriteStream|\.storage\b|console\./);
  });

  it.each([["a wrong key", "not-the-key"], ["the key of another Source", "key-of-another-source"], ["no key", ""]])(
    "takes nothing with %s, and does not read the file",
    async (_, key) => {
      const w = world();
      let read = 0;
      const trap = {
        name: "x.xlsx",
        get bytes() {
          read++;
          return version(1)[0].bytes;
        },
      };
      expect(await receive(w.ports, { key, files: [trap] })).toEqual({ ok: false, refusal: "wrong_key" });
      expect([read, w.recorded, w.reported]).toEqual([0, [], []]);
    },
  );

  it("records nothing when there is no new file", async () => {
    const w = world();
    expect(await receive(w.ports, { key: KEY, files: [] })).toMatchObject({ ok: true, recorded: 0 });
    expect([w.recorded, w.reported]).toEqual([[], []]);
  });

  it("records nothing new when the same file comes twice", async () => {
    const same = corpusCase("b-same_file_again");
    const w = world();
<<<<<<< HEAD
    w.ports.sourceForKey = async () => ({ source: { id: 7, places: await mapCase(await reader(), same) }, context: contextOf(same, 1), owner: OWNER });
=======
    w.ports.sourceForKey = async () => ({ source: { id: 7, places: await mapCase(await reader(), same) }, context: contextOf(same, 1) });
>>>>>>> origin/main
    expect(await receive(w.ports, { key: KEY, files: filesOf(same.versions[1]) })).toMatchObject({ recorded: 0 });
    expect(w.recorded).toEqual([]);
  });

  it("records nothing from a half-uploaded file", async () => {
    const w = world();
    const [whole] = version(1);
    const result = await receive(w.ports, { key: KEY, files: [{ name: whole.name, bytes: whole.bytes.slice(0, whole.bytes.length / 2) }] });
    expect(result).toEqual({ ok: false, refusal: "unreadable" });
    expect(w.recorded).toEqual([]);
  });

  it.each([
    ["a locked, password-protected file", "password_protected", () => passwordProtected(), undefined],
    ["a zip bomb", "unpacked_too_large", () => zipBomb(600), undefined],
    ["a file too large", "too_large", () => new Uint8Array(2000), { fileBytes: 1000 }],
  ] as const)("refuses %s like the drop-in", async (_, refusal, bytes, limits) => {
    const w = world();
    expect(await receive(w.ports, { key: KEY, files: [{ name: "x.xlsx", bytes: bytes() }] }, limits)).toEqual({ ok: false, refusal });
    expect(w.recorded).toEqual([]);
  }, 60_000);

  it("does not take a similar file of another kind", async () => {
    const other = corpusCase("b-similar_other_file");
    const w = world();
    const result = await receive(w.ports, { key: KEY, files: filesOf(other.versions[1]) });
    expect(result).toMatchObject({ ok: true, recognised: false, recorded: 0 });
    expect(w.recorded).toEqual([]);
  });

  it("holds both of two candidates that disagree and reports it to whoever looks after the Source", async () => {
    const two = corpusCase("b-two_files_disagree");
    const mapped = await mapCase(await reader(), two);
    const w = world();
<<<<<<< HEAD
    w.ports.sourceForKey = async () => ({ source: { id: 7, places: mapped }, context: contextOf(two, 1), owner: OWNER });
=======
    w.ports.sourceForKey = async () => ({ source: { id: 7, places: mapped }, context: contextOf(two, 1) });
>>>>>>> origin/main
    const result = await receive(w.ports, { key: KEY, files: filesOf(two.versions[1]) });
    for (const h of two.versions[1].expect.held) {
      expect(w.reported).toContainEqual(expect.objectContaining({ metricId: two.metrics[h.metric].id, reason: "files_disagree" }));
    }
    expect(w.recorded).toEqual([]);
    expect(result).toMatchObject({ ok: true, recorded: 0, held: w.reported.length });
  });

  it("uses the newest of two candidates that agree, whatever order they come in", async () => {
    const two = corpusCase("b-two_files_agree");
    const mapped = await mapCase(await reader(), two);
    const fresh = two.versions[1].expect.values.filter((v) => v.change === "new");
    for (const files of [filesOf(two.versions[1]), filesOf(two.versions[1]).reverse()]) {
      const w = world();
<<<<<<< HEAD
      w.ports.sourceForKey = async () => ({ source: { id: 7, places: mapped }, context: contextOf(two, 1), owner: OWNER });
=======
      w.ports.sourceForKey = async () => ({ source: { id: 7, places: mapped }, context: contextOf(two, 1) });
>>>>>>> origin/main
      expect(await receive(w.ports, { key: KEY, files })).toMatchObject({ ok: true, held: 0 });
      for (const v of fresh) {
        expect(w.recorded).toContainEqual({ metricId: two.metrics[v.metric].id, period: v.period, value: v.value });
      }
      expect(w.reported).toEqual([]);
    }
  });
});

<<<<<<< HEAD
describe("the downloaded workflows", () => {
=======
describe.skipIf(!BUILT)(`the downloaded workflows${WAITING}`, () => {
>>>>>>> origin/main
  it.each(["onedrive", "sharepoint", "google-drive"])("the %s workflow only transports the newest file", (where) => {
    const path = join(ROOT, `docs/automations/spreadsheet-${where}-feed.json`);
    expect(existsSync(path), path).toBe(true);
    const text = readFileSync(path, "utf8");
    const types = (JSON.parse(text) as { nodes: { type: string }[] }).nodes.map((n) => n.type);
    // No node that could look inside the file or decide on a value.
    expect(types.filter((t) => /\.(code|function|functionItem|spreadsheetFile|extractFromFile|microsoftExcel|googleSheets)$/i.test(t))).toEqual([]);
    expect(types.some((t) => /httpRequest/i.test(t))).toBe(true);
    expect(text).toMatch(/lastModified|modifiedTime/);
  });
});
