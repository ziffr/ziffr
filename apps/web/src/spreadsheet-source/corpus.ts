/**
<<<<<<< HEAD
 * The test corpus of a Spreadsheet Source (spec 0147): loading the generated workbooks and their truth, and the comparison of a reading with the truth.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
=======
 * The test corpus of a Spreadsheet Source (spec 0147): loading the generated workbooks and their truth, the switch that
 * runs the tests of the reader, and the comparison of a reading with the truth.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
>>>>>>> origin/main

import type {
  CellAddress,
  Place,
  PlaceMetric,
  PlaceSettings,
  Reading,
  ReceiveSpreadsheetFile,
  SpreadsheetFile,
  SpreadsheetReader,
  SpreadsheetValue,
} from "@ziffr/core/spreadsheet-source";
import { expect } from "vitest";

/** The generator's folder. */
const WORKBOOKS = join(__dirname, "../../../../packages/core/src/test/workbooks");
/** The committed corpus. */
export const CORPUS = join(WORKBOOKS, "corpus");
<<<<<<< HEAD
/** The committed large workbooks, whose truth table is kept packed. */
export const BIG = join(WORKBOOKS, "big");
=======

/** The one switch. Off until the feature exists: the tests of the reader are then skipped, not failed. */
export const BUILT = process.env.ZIFFR_SPREADSHEET_BUILT === "1";
/** Said in the name of every skipped suite. */
export const WAITING = BUILT ? "" : " [waiting for the build of spec 0147; set ZIFFR_SPREADSHEET_BUILT=1]";
>>>>>>> origin/main

/** A cell the truth points at, with what the file holds there. */
export type Evidence = CellAddress & { raw: number | string | null; formula: boolean; saved: boolean };
/** A figure that must (or may) be sent. */
export type TruthValue = { metric: string; period: string; value: number; change: string; at: Evidence; dateAt: Evidence | null };
/** A figure that must (or may) be held. */
type TruthHeld = { metric: string; period: string | null; reason: string; required: boolean; at: Evidence | null; value?: number };
/** One version of a case: the files of it and what reading them must give. */
export type TruthVersion = {
  files: { path: string; name: string; format: string; modified: string }[];
  /** Which of the files the truth is read from: with two, the newest. */
  main: number;
  today: string;
  previous: number | null;
  confirmed: { metric: string; period: string }[];
  property: string | null;
  expect: { recognised: boolean; values: TruthValue[]; held: TruthHeld[]; may: TruthValue[] };
};
/** One case of the truth table. */
export type TruthCase = {
  id: string;
  traits: string[];
  metrics: Record<string, PlaceMetric>;
  places: {
    metric: string;
    pick: CellAddress;
    label: CellAddress;
    labelText: string;
    suggested: boolean;
    line: CellAddress[];
    settings: PlaceSettings;
  }[];
  versions: TruthVersion[];
};

/** The truth table of a generated folder. */
export function truth(folder = CORPUS): TruthCase[] {
<<<<<<< HEAD
  const plain = join(folder, "truth.json");
  const text = existsSync(plain) ? readFileSync(plain, "utf8") : gunzipSync(readFileSync(`${plain}.gz`)).toString("utf8");
  return JSON.parse(text) as TruthCase[];
=======
  return JSON.parse(readFileSync(join(folder, "truth.json"), "utf8")) as TruthCase[];
>>>>>>> origin/main
}

/** One case of the committed corpus. */
export function corpusCase(id: string): TruthCase {
  const found = truth().find((c) => c.id === id);
  if (!found) throw new Error(`No case ${id}`);
  return found;
}

/** A generated file. */
export function file(path: string, name: string, folder = CORPUS): SpreadsheetFile {
  return { name, bytes: new Uint8Array(readFileSync(join(folder, path))) };
}

/** The files of one version, as they are handed over. */
export function filesOf(version: TruthVersion, folder = CORPUS): SpreadsheetFile[] {
  return version.files.map((f) => ({ ...file(f.path, f.name, folder), modified: f.modified }));
}

/** Runs the generator into a fresh folder, hands it over and removes it. */
export async function generated<T>(args: string[], then: (folder: string) => T | Promise<T>): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), "ziffr-workbooks-"));
  try {
    execFileSync("python3", ["-B", join(WORKBOOKS, "generate.py"), ...args, "--out", folder]);
    return await then(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The reader that is to be built. Loaded by a path in a variable, so that this typechecks while it is missing. */
export async function reader(): Promise<SpreadsheetReader> {
  const path = "@ziffr/core/spreadsheet-reading";
  return ((await import(/* @vite-ignore */ path)) as { spreadsheetReader: SpreadsheetReader }).spreadsheetReader;
}

/** The automatic way that is to be built. */
export async function receiver(): Promise<ReceiveSpreadsheetFile> {
  const path = "@ziffr/core/spreadsheet-receiving";
  return ((await import(/* @vite-ignore */ path)) as { receiveSpreadsheetFile: ReceiveSpreadsheetFile }).receiveSpreadsheetFile;
}

/** Reads a file that must be readable. */
export async function open(api: SpreadsheetReader, f: SpreadsheetFile) {
  const result = await api.read(f);
  if (!result.ok) throw new Error(`${f.name} was refused: ${result.refusal}`);
  return result.workbook;
}

/** Maps every Place of a case on version 1, as the person does by clicking. */
export async function mapCase(api: SpreadsheetReader, c: TruthCase, folder = CORPUS): Promise<Place[]> {
  const [first] = c.versions;
  const workbook = await open(api, file(first.files[0].path, first.files[0].name, folder));
  return c.places.map((p) => {
    const result = api.placeAt(workbook, c.metrics[p.metric], p.pick, p.settings, first.today);
    if (!result.ok) throw new Error(`${c.id}: no Place for ${p.metric} at ${p.pick.tab}!${p.pick.cell}: ${result.reason}`);
    return result.place;
  });
}

/** Everything that was sent once version `index` had been read. */
function sentUpTo(c: TruthCase, index: number | null): SpreadsheetValue[] {
  if (index === null) return [];
  const version = c.versions[index];
  const all = new Map(sentUpTo(c, version.previous).map((v) => [`${v.metricId}|${v.period}`, v]));
  for (const v of version.expect.values) {
    all.set(`${c.metrics[v.metric].id}|${v.period}`, { metricId: c.metrics[v.metric].id, period: v.period, value: v.value });
  }
  return [...all.values()];
}

/** The reading context of one version. */
export function contextOf(c: TruthCase, index: number) {
  const version = c.versions[index];
  return {
    today: version.today,
    previous: sentUpTo(c, version.previous),
    confirmed: version.confirmed.map((x) => ({ metricId: c.metrics[x.metric].id, period: x.period })),
  };
}

/** Reads one version with the Places mapped on version 1. */
export async function readVersion(api: SpreadsheetReader, c: TruthCase, places: Place[], index: number, folder = CORPUS) {
  const workbooks = await Promise.all(filesOf(c.versions[index], folder).map((f) => open(api, f)));
  return api.find(workbooks, { id: 1, places }, contextOf(c, index));
}

/** Compares a reading with the truth: never a wrong value, every certain one, held with its reason. */
export function expectReading(c: TruthCase, version: TruthVersion, reading: Reading) {
  const where = `${c.id} ${version.files.map((f) => f.name).join(" + ")}`;
  const { expect: truthOf } = version;
  expect(reading.recognised, `${where}: recognised`).toBe(truthOf.recognised);
  const id = (metric: string) => c.metrics[metric].id;
  const key = (metricId: number, period: string | null) => `${metricId}|${period}`;
  const allowed = new Map([...truthOf.values, ...truthOf.may].map((v) => [key(id(v.metric), v.period), v]));
  const sent = new Set<string>();
  for (const value of reading.values) {
    const k = key(value.metricId, value.period);
    const expected = allowed.get(k);
    expect(expected, `${where}: sent ${k} = ${value.value}, which must not be sent`).toBeDefined();
    expect(value.value, `${where}: wrong value for ${k}`).toBeCloseTo(expected!.value, 6);
    expect(value.change, `${where}: ${k}`).toBe(expected!.change);
    expect(sent.has(k), `${where}: ${k} sent twice`).toBe(false);
    sent.add(k);
  }
  for (const v of truthOf.values) {
    expect(sent.has(key(id(v.metric), v.period)), `${where}: ${v.metric} ${v.period} not sent`).toBe(true);
  }
  for (const h of truthOf.held.filter((x) => x.required)) {
    const same = (x: { metricId: number; period: string | null }) =>
      x.metricId === id(h.metric) && (h.period === null || x.period === h.period);
    expect(
      reading.held.some((x) => same(x) && x.reason === h.reason),
      `${where}: ${h.metric} ${h.period ?? ""} not held as ${h.reason}`,
    ).toBe(true);
    expect(reading.values.filter(same), `${where}: ${h.metric} held and sent`).toEqual([]);
  }
  for (const h of reading.held) {
    const known = [...truthOf.held, ...truthOf.may].some(
      (x) => id(x.metric) === h.metricId && (x.period === null || h.period === null || x.period === h.period),
    );
    expect(known, `${where}: held ${h.metricId} ${h.period} (${h.reason}) although it can be read`).toBe(true);
    expect(h.message.length, `${where}: a held figure needs words`).toBeGreaterThan(0);
  }
}
