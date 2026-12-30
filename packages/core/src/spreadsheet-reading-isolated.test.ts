// Reading in a worker (GLOSSARY: Spreadsheet Source; spec 0147): what passes a limit ends the worker, not the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readIsolated, READING_BOUNDS } from "./spreadsheet-reading-isolated";
import { receiveSpreadsheetFile } from "./spreadsheet-receiving";
import type { FetchedFilePorts, ReadingContext, SpreadsheetFile, SpreadsheetSource } from "./spreadsheet-source";

const source: SpreadsheetSource = { id: 1, places: [], names: [] };
const context: ReadingContext = { today: "2026-03-10", previous: [], confirmed: [] };
const csv = (text: string): SpreadsheetFile => ({ name: "a.csv", bytes: new TextEncoder().encode(text) });
const owner = (person: number | string, workspace = person) => ({ personId: `p${person}`, workspaceId: `w${workspace}` });
const read = (file: SpreadsheetFile, bounds: Partial<typeof READING_BOUNDS> = {}, who = owner(1)) =>
  readIsolated([file], source, context, who, undefined, { ...READING_BOUNDS, ...bounds });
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

  it("ends a worker with which the process grows past its total, byte arrays included", async () => {
    expect(await read(big, { totalMegabytes: 4 })).toEqual({ ok: false, refusal: "too_involved" });
  });

  it("unpacks less on the server than a file may hold elsewhere, whatever the caller asks", async () => {
    const zip = zipSync({ "[Content_Types].xml": new Uint8Array(3 * 1024 * 1024) });
    const answer = await readIsolated([{ name: "a.xlsx", bytes: zip }], source, context, owner(1), { unpackedBytes: 1e9 }, { ...READING_BOUNDS, unpackedBytes: 1024 * 1024 });
    expect(answer).toEqual({ ok: false, refusal: "unpacked_too_large" });
    expect(READING_BOUNDS.unpackedBytes).toBe(50 * 1024 * 1024);
  });

  const codes = (all: Awaited<ReturnType<typeof read>>[]) => all.map((a) => a.ok || a.refusal);

  it("reads only so many at once, lets a few wait and turns the rest away", async () => {
    const all = await Promise.all([1, 2, 3].map((n) => read(csv("a\n1\n"), { waiting: 1 }, owner(n))));
    expect(codes(all)).toEqual([true, true, "busy"]);
  });

  it("takes one delivery at a time from a person and from a Workspace, so one cannot fill the queue", async () => {
    const who = [owner(1), owner(1), owner(1, 2), owner(2, 1), owner(3)];
    expect(codes(await Promise.all(who.map((o) => read(csv("a\n1\n"), {}, o))))).toEqual([true, "busy", "busy", "busy", true]);
    expect(await read(csv("a\n1\n"))).toMatchObject({ ok: true });
  });

  it("records nothing with a key that ended while its delivery was being read", async () => {
    const effects: string[] = [];
    let asked = 0;
    const ports: FetchedFilePorts = {
      sourceForKey: async () => (asked++ ? null : { source, context, owner: owner(9) }),
      record: async () => void effects.push("record"),
      report: async () => void effects.push("report"),
      log: () => {},
    };
    expect(await receiveSpreadsheetFile(ports, { key: "k", files: [csv("a\n1\n")] })).toEqual({ ok: false, refusal: "wrong_key" });
    expect([asked, effects]).toEqual([2, []]);
  });

  it("has current worker code (node scripts/generate-spreadsheet-worker.mjs)", async () => {
    const script = join(__dirname, "../../../scripts/generate-spreadsheet-worker.mjs");
    const { generated } = (await import(/* @vite-ignore */ script)) as { generated: () => Promise<string> };
    expect(readFileSync(join(__dirname, "spreadsheet-read-worker.generated.ts"), "utf8")).toBe(await generated());
  });
});
