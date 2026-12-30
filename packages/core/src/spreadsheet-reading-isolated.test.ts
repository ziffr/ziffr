// Reading in a worker (GLOSSARY: Spreadsheet Source; spec 0147): what passes a limit ends the worker, not the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readIsolated, READING_BOUNDS } from "./spreadsheet-reading-isolated";
import type { ReadingContext, SpreadsheetFile, SpreadsheetSource } from "./spreadsheet-source";

const source: SpreadsheetSource = { id: 1, places: [], names: [] };
const context: ReadingContext = { today: "2026-03-10", previous: [], confirmed: [] };
const csv = (text: string): SpreadsheetFile => ({ name: "a.csv", bytes: new TextEncoder().encode(text) });
const read = (file: SpreadsheetFile, bounds: Partial<typeof READING_BOUNDS> = {}) =>
  readIsolated([file], source, context, undefined, { ...READING_BOUNDS, ...bounds });
const big = csv("1,2,3,4,5,6,7,8\n".repeat(90_000));

describe("readIsolated", () => {
  it("reads a file in a worker, and passes the reader's refusal on", async () => {
    expect(await read(csv("a,b\n1,2\n"))).toMatchObject({ ok: true, reading: { recognised: false } });
    expect(await read({ name: "a.xlsx", bytes: new Uint8Array([1, 2, 3]) })).toEqual({ ok: false, refusal: "unreadable" });
  });

  it("ends a worker that takes too long, and one that needs too much memory", async () => {
    expect(await read(big, { milliseconds: 1 })).toEqual({ ok: false, refusal: "too_involved" });
    expect(await read(big, { megabytes: 24 })).toEqual({ ok: false, refusal: "too_involved" });
    expect(await read(csv("a\n1\n"))).toMatchObject({ ok: true });
  });

  it("reads only so many at once, lets a few wait and turns the rest away", async () => {
    const all = await Promise.all([1, 2, 3].map(() => read(csv("a\n1\n"), { waiting: 1 })));
    expect(all.map((a) => a.ok || a.refusal)).toEqual([true, true, "busy"]);
  });

  it("has current worker code (node scripts/generate-spreadsheet-worker.mjs)", async () => {
    const script = join(__dirname, "../../../scripts/generate-spreadsheet-worker.mjs");
    const { generated } = (await import(/* @vite-ignore */ script)) as { generated: () => Promise<string> };
    expect(readFileSync(join(__dirname, "spreadsheet-read-worker.generated.ts"), "utf8")).toBe(await generated());
  });
});
