// The Workspace Export as bytes (GLOSSARY: Workspace Export): the writer and the reader round-trip a file, plain or
// gzipped, and the reader holds an untrusted stream to its limits while it reads. No database.
import { gunzipSync, gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { mkdirSync, existsSync, readdirSync, rmSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as realSleep } from "node:timers/promises";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import { BUILD_MAX_MS, MAX_SPOOLED_EXPORTS, STREAM_IDLE_MS, spooledExportsRunning, sweepSpools, WorkspaceExportBusy, readWorkspaceExport, readWorkspaceExportAll, WorkspaceExportProblem, writeWorkspaceExport, writeWorkspaceExportAll } from "./workspace-export-file";

const metric = { format: "ziffr.metric/1", name: "Orders", period: "month", aggregation: "sum", polarity: "higher" } as const;
const RECORDS: WorkspaceExportRecord[] = [
  { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Acme Ünïcode 日本" } },
  { kind: "group", id: "g1", name: "Sales" },
  { kind: "person", id: "p1", name: "Ada", email: "ada@example.com", role: "member", groups: ["g1"] },
  { kind: "metric", id: "m1", key: "orders", metric, owner: "p1" },
  { kind: "target", metric: "m1", period: "2026-01-01", min: 1, max: 2 },
  { kind: "value", metric: "m1", period: "2026-01-01", value: 14.5, submittedBy: "Ada Lovelace", source: "web_form" },
  { kind: "value", metric: "m1", period: "2026-02-01", value: 15 },
];
const chunks = (b: Uint8Array, size: number) => Readable.from(Array.from({ length: Math.ceil(b.length / size) }, (_, i) => b.subarray(i * size, (i + 1) * size)));
const refused = async (input: AsyncIterable<Uint8Array>, limits?: { fileBytes: number; textBytes: number }) => {
  try {
    for await (const _ of readWorkspaceExport(input, limits)) void _;
  } catch (e) {
    expect(e).toBeInstanceOf(WorkspaceExportProblem);
    return (e as WorkspaceExportProblem).problems;
  }
  throw new Error("was not refused");
};

// A test can hold back the next `mkdtemp` (the folder of a spooled export) to cut the export off while it is pending.
const slowMkdtemp = vi.hoisted(() => ({ gate: null as Promise<void> | null }));
vi.mock("node:fs/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...real,
    mkdtemp: async (...args: Parameters<typeof real.mkdtemp>) => {
      const gate = slowMkdtemp.gate;
      slowMkdtemp.gate = null;
      if (gate) await gate;
      return real.mkdtemp(...args);
    },
  };
});

describe("write and read", () => {
  it("round-trips a file, plain and gzipped, with the end record the writer made", async () => {
    for (const gzip of [false, true]) {
      const file = await writeWorkspaceExportAll(RECORDS, { gzip });
      expect(file[0] === 0x1f).toBe(gzip);
      const read = await readWorkspaceExportAll(file);
      expect(read.map((r) => r.record).slice(0, -1)).toEqual(RECORDS);
      expect(read.at(-1)!.record).toMatchObject({ kind: "end", counts: { value: 2, metric: 1 } });
      expect(read.map((r) => r.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    }
  });
  it("reads a file given in pieces that cut lines and characters in two", async () => {
    for (const gzip of [false, true]) {
      const file = await writeWorkspaceExportAll(RECORDS, { gzip });
      for (const size of [1, 3, 7, 64]) {
        const records: unknown[] = [];
        for await (const r of readWorkspaceExport(chunks(file, size))) records.push(r.record);
        expect(records, `${gzip} ${size}`).toHaveLength(RECORDS.length + 1);
      }
    }
  });
  it("streams: the writer yields before it has read every record", async () => {
    let made = 0;
    async function* source() {
      for (const r of RECORDS) {
        made++;
        yield r;
      }
    }
    const it = writeWorkspaceExport(source(), { gzip: false });
    await it.next();
    await it.next();
    expect(made).toBeLessThan(RECORDS.length);
  });
  it("gzips by default, and stays within the reader's sizes, so what it writes is always read", async () => {
    expect((await writeWorkspaceExportAll(RECORDS))[0]).toBe(0x1f);
    const limits = { fileBytes: 10_000, textBytes: 600 };
    await expect(writeWorkspaceExportAll(RECORDS, { gzip: false, limits })).rejects.toThrow(/larger than 600 bytes of text/);
    await expect(writeWorkspaceExportAll(RECORDS, { gzip: false, limits: { fileBytes: 400, textBytes: 1e9 } })).rejects.toThrow(/larger than 400 bytes/);
    // Just inside both limits: written, and read back by a reader held to the same ones.
    const size = (await writeWorkspaceExportAll(RECORDS, { gzip: false })).length;
    const tight = { fileBytes: size, textBytes: size };
    expect((await readWorkspaceExportAll(await writeWorkspaceExportAll(RECORDS, { gzip: false, limits: tight }), tight)).length).toBe(RECORDS.length + 1);
    await expect(writeWorkspaceExportAll(RECORDS, { gzip: false, limits: { fileBytes: size - 1, textBytes: size } })).rejects.toThrow();
  });
  it("round-trips awkward data the app really stores", async () => {
    const awkward: WorkspaceExportRecord[] = [
      { kind: "header", format: "ziffr.workspace-export/1", ziffr: "0.40.0", exportedAt: "2026-11-22T10:00:00Z", workspace: { name: "Müller & Söhne <GmbH> 🚀", yearStart: 2 } },
      { kind: "group", id: "g1", name: "R&D [core] ~ 100%" },
      { kind: "person", id: "p1", name: "ada@example.com", email: "ada@example.com", role: "guest" },
      { kind: "metric", id: "m1", key: "orders", metric: { ...metric, period: "quarter", name: "Orders @ shop | “net” 🚀", description: "x ".repeat(900), unit: "€/Kg", targetMax: 1e14 }, tags: ["q&a", "日本語"] },
      { kind: "workflow", id: "w1", workflow: { format: "ziffr.workflow-template/1", name: "Monthly @ HQ 🚀 <b>", dueWorkingDays: 3, steps: [{ type: "publish", lock: false }] }, metrics: ["m1"] },
      { kind: "value", metric: "m1", period: "2026-05-01", value: 0.12345678, submittedBy: "Zoë O'Neil <zoe>", breakdown: [{ label: "A/B", value: 1e14 }] },
      { kind: "value", metric: "m1", period: "2026-02-01", value: -123456789012.5 },
    ];
    for (const gzip of [false, true]) expect((await readWorkspaceExportAll(await writeWorkspaceExportAll(awkward, { gzip }))).map((r) => r.record).slice(0, -1)).toEqual(awkward);
    await expect(writeWorkspaceExportAll([awkward[0], { ...(awkward[1] as object), name: "a\u202Eb" } as never])).rejects.toThrow(/direction|allowed|not allowed/);
    await expect(writeWorkspaceExportAll([awkward[0], { ...(awkward[1] as object), name: "a\u0007b" } as never])).rejects.toThrow();
    // A description over what the app keeps is refused, never truncated.
    await expect(writeWorkspaceExportAll([...awkward.slice(0, 3), { ...(awkward[3] as object), metric: { ...metric, description: "x".repeat(2001) } } as never])).rejects.toThrow(/2001|at most 2000/);
  });
  it("refuses to write what the reader would refuse, and a record that is a secret", async () => {
    await expect(writeWorkspaceExportAll([RECORDS[0], { ...RECORDS[1], accessKey: "zf_live_abc" } as never])).rejects.toThrow(/never carries one/);
    await expect(writeWorkspaceExportAll([RECORDS[0], { kind: "value", metric: "nope", period: "2026-01-01", value: 1 }])).rejects.toThrow(/line 2/);
    await expect(writeWorkspaceExportAll([...RECORDS, { kind: "end", counts: {} } as never])).rejects.toThrow(/written by the writer/);
    await expect(writeWorkspaceExportAll(RECORDS.slice(1))).rejects.toThrow(/header/);
  });
});

describe("the reader on an untrusted stream", () => {
  const good = async () => new TextDecoder().decode(await writeWorkspaceExportAll(RECORDS, { gzip: false }));
  it("names the line of the first bad record and stops there", async () => {
    const lines = (await good()).split("\n");
    lines[2] = lines[2].replace("ada@example.com", "nobody");
    const problems = await refused(Readable.from([new TextEncoder().encode(lines.join("\n"))]));
    expect(problems[0]).toMatchObject({ line: 3, path: "email" });
  });
  it("notices a file cut off before its end", async () => {
    const lines = (await good()).split("\n");
    const problems = await refused(Readable.from([new TextEncoder().encode(lines.slice(0, 5).join("\n") + "\n")]));
    expect(problems[0].message).toContain("no end record");
  });
  it("notices a gzip file cut off", async () => {
    const file = await writeWorkspaceExportAll(RECORDS);
    const problems = await refused(Readable.from([file.subarray(0, file.length - 10)]));
    expect(problems[0].message).toContain("gzip");
  });
  it("refuses a file over the size limit while reading, not after", async () => {
    let served = 0;
    async function* endless() {
      for (;;) {
        served += 1024;
        yield new Uint8Array(1024).fill(32);
      }
    }
    const problems = await refused(endless(), { fileBytes: 10_000, textBytes: 1e9 });
    expect(problems[0].message).toContain("larger than 10,000 bytes");
    expect(served).toBeLessThan(20_000);
  });
  it("refuses a zip bomb at the limit of the unzipped text, long before the whole is unzipped", async () => {
    const prefix = RECORDS.slice(0, 4).map((r) => JSON.stringify(r) + "\n").join("");
    const value = JSON.stringify({ kind: "value", metric: "m1", period: "2026-01-01", value: 1 }) + "\n";
    // 60 MB of sound value records: well under 1 MB zipped.
    const bomb = gzipSync(Buffer.from(prefix + value.repeat(Math.ceil((60 * 1024 * 1024) / value.length))));
    expect(bomb.length).toBeLessThan(1024 * 1024);
    const problems = await refused(Readable.from([bomb]), { fileBytes: 10 * 1024 * 1024, textBytes: 2 * 1024 * 1024 });
    expect(problems[0].message).toContain("text of the file is larger");
  });
  it("refuses a line that never ends", async () => {
    const problems = await refused(Readable.from([new TextEncoder().encode(JSON.stringify(RECORDS[0]) + "\n" + '{"kind":"group","name":"' + "x".repeat(2 * 1024 * 1024))]));
    expect(problems[0].message).toContain("A line is longer than");
    expect(problems[0].line).toBe(2);
  });
  it("refuses bytes that are not UTF-8, and a file that is not gzip though it starts like one", async () => {
    const bad = Buffer.concat([Buffer.from(JSON.stringify(RECORDS[0]) + "\n"), Buffer.from([0xff, 0xfe, 0x0a])]);
    expect((await refused(Readable.from([bad])))[0].message).toContain("UTF-8");
    expect((await refused(Readable.from([Buffer.from([0x1f, 0x8b, 0x00, 0x01, 0x02])])))[0].message).toContain("gzip");
  });
  it("accepts an empty stream as an empty file, which the format then refuses", async () => {
    expect((await refused(Readable.from([])))[0].message).toBe("The file is empty.");
  });
  it("does not let a hostile record pollute Object.prototype", async () => {
    const lines = (await good()).split("\n");
    lines[1] = '{"kind":"group","id":"g1","name":"A","__proto__":{"admin":true}}';
    await refused(Readable.from([new TextEncoder().encode(lines.join("\n"))]));
    expect(({} as Record<string, unknown>).admin).toBeUndefined();
  });
  it("lets go of the input when it refuses a line, and counts only real bytes", async () => {
    const lines = (await good()).split("\n");
    lines[2] = "not json";
    const input = Readable.from([new TextEncoder().encode(lines.join("\n"))]);
    await refused(input);
    expect(input.destroyed).toBe(true);
    expect((await refused(Readable.from([new ArrayBuffer(8)] as never)))[0].message).toContain("not bytes");
  });
  it("refuses a bad line of a gzip upload that then stalls, at once, and lets the upload go", async () => {
    const bad = gzipSync(Buffer.from(JSON.stringify(RECORDS[0]) + "\nnot json\n"));
    // The first pieces arrive, then nothing more ever does.
    const stalled = new Readable({ read() {} });
    stalled.push(bad.subarray(0, 8));
    stalled.push(bad.subarray(8));
    const started = Date.now();
    const problems = await refused(stalled);
    expect(problems[0].line).toBe(2);
    expect(Date.now() - started).toBeLessThan(100);
    expect(stalled.destroyed).toBe(true);
  });
  it("reads one long line in tiny pieces without rescanning it", async () => {
    const long = JSON.stringify({ kind: "group", id: "g1", name: "x".repeat(500_000) });
    const started = Date.now();
    const problems = await refused(chunks(new TextEncoder().encode(JSON.stringify(RECORDS[0]) + "\n" + long + "\n"), 10));
    expect(problems[0].path).toBe("name");
    expect(Date.now() - started).toBeLessThan(2000);
  });
  it("refuses a whole line over the limit that arrives in one piece", async () => {
    const huge = '{"kind":"group","id":"g1","name":"' + "x".repeat(2 * 1024 * 1024) + '"}\n';
    const problems = await refused(Readable.from([new TextEncoder().encode(JSON.stringify(RECORDS[0]) + "\n" + huge)]));
    expect(problems[0].message).toContain("A line is longer than");
  });
  it("makes a writer error a problem, not a TypeError, for a record that is not an object", async () => {
    await expect(writeWorkspaceExportAll([RECORDS[0], null as never])).rejects.toBeInstanceOf(WorkspaceExportProblem);
  });
});

describe("protection and digest", () => {
  const spools = () => readdirSync(tmpdir()).filter((n) => n.startsWith("ziffr-export-"));
  const sealed = async (gzip: boolean) => writeWorkspaceExportAll(RECORDS, { gzip, sealed: true });

  it("writes a header with protection none and the digest of the rest, and reads it back; the temp folder is gone", async () => {
    const before = spools().length;
    for (const gzip of [false, true]) {
      const file = await sealed(gzip);
      const text = Buffer.from(gzip ? gunzipSync(file) : file).toString("utf8");
      const [head, ...rest] = text.split("\n");
      expect(JSON.parse(head)).toMatchObject({ protection: "none", digest: expect.stringMatching(/^sha256:[0-9a-f]{64}$/) });
      expect(JSON.parse(head).digest).toBe(`sha256:${createHash("sha256").update(rest.join("\n")).digest("hex")}`);
      const read = await readWorkspaceExportAll(file);
      expect(read.length).toBe(RECORDS.length + 1);
    }
    expect(spools().length).toBe(before);
  });

  it("refuses a changed or cut file before any record is read", async () => {
    const text = Buffer.from(await sealed(false)).toString("utf8");
    await expect(readWorkspaceExportAll(text.replace("Ada", "Eve"))).rejects.toThrow(/does not match the digest/);
    await expect(readWorkspaceExportAll(text.split("\n").slice(0, -2).join("\n") + "\n")).rejects.toThrow(/does not match the digest/);
  });

  it("refuses a protection it does not know, even with no digest, and a malformed digest", async () => {
    const plain = Buffer.from(await writeWorkspaceExportAll(RECORDS, { gzip: false })).toString("utf8").split("\n");
    const withHeader = (extra: object) => [JSON.stringify({ ...RECORDS[0], ...extra }), ...plain.slice(1)].join("\n");
    await expect(readWorkspaceExportAll(withHeader({ protection: "passphrase-1" }))).rejects.toThrow(/does not know/);
    await expect(readWorkspaceExportAll(withHeader({ digest: "sha256:zz" }))).rejects.toThrow(/not a SHA-256 digest/);
  });

  it("still reads an old file with no protection and no digest", async () => {
    const read = await readWorkspaceExportAll(await writeWorkspaceExportAll(RECORDS));
    expect(read.length).toBe(RECORDS.length + 1);
  });

  it("refuses a Workspace over the size cap in plain words and leaves no temp folder", async () => {
    const before = spools().length;
    await expect(writeWorkspaceExportAll(RECORDS, { sealed: true, limits: { fileBytes: 1_000_000, textBytes: 400 } })).rejects.toThrow(/larger than 400 bytes/);
    expect(spools().length).toBe(before);
  });

  it("deletes the temp folder when the download is cut off", async () => {
    const before = spools().length;
    const stream = writeWorkspaceExport(RECORDS, { gzip: false, sealed: true });
    await stream.next();
    expect(spools().length).toBe(before + 1);
    await stream.return(undefined);
    expect(spools().length).toBe(before);
  });

  it("refuses a second export of the same Workspace, never blocks another Workspace, and lets go when one is cut off", async () => {
    const running = spooledExportsRunning();
    const mine = writeWorkspaceExport(RECORDS, { gzip: false, sealed: true, owner: "ws-a" });
    await mine.next();
    let starts = 0;
    await expect(writeWorkspaceExport(RECORDS, { gzip: false, sealed: true, owner: "ws-a", onStart: async () => void starts++ }).next()).rejects.toBeInstanceOf(WorkspaceExportBusy);
    expect(starts).toBe(0);
    const other = writeWorkspaceExport(RECORDS, { gzip: false, sealed: true, owner: "ws-b" });
    await other.next();
    expect(spooledExportsRunning()).toBe(running + 2);
    await mine.return(undefined);
    const again = writeWorkspaceExport(RECORDS, { gzip: false, sealed: true, owner: "ws-a" });
    await again.next();
    await again.return(undefined);
    await other.return(undefined);
    expect(spooledExportsRunning()).toBe(running);
  });

  it("refuses past the server's ceiling", async () => {
    const open: ReturnType<typeof writeWorkspaceExport>[] = [];
    for (let i = spooledExportsRunning(); i < MAX_SPOOLED_EXPORTS; i++) {
      const s = writeWorkspaceExport(RECORDS, { gzip: false, sealed: true, owner: `ws-${i}` });
      await s.next();
      open.push(s);
    }
    await expect(writeWorkspaceExport(RECORDS, { gzip: false, sealed: true, owner: "ws-x" }).next()).rejects.toBeInstanceOf(WorkspaceExportBusy);
    for (const s of open) await s.return(undefined);
    expect(spooledExportsRunning()).toBe(0);
  });

  it("cuts off a download nobody reads and frees its place and folder", async () => {
    const before = spools().length;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const stream = writeWorkspaceExport(RECORDS, { gzip: false, sealed: true, owner: "ws-idle" });
      await stream.next();
      expect(spooledExportsRunning()).toBe(1);
      vi.advanceTimersByTime(STREAM_IDLE_MS + 1000);
      for (let i = 0; i < 100 && spooledExportsRunning() > 0; i++) await realSleep(20);
      expect(spooledExportsRunning()).toBe(0);
      expect(spools().length).toBe(before);
      await expect(stream.next()).rejects.toThrow(/cut off/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("deletes a folder made after the build timeout already fired, and frees both places", async () => {
    const before = spools().length;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let open!: () => void;
      slowMkdtemp.gate = new Promise<void>((r) => (open = r));
      const stream = writeWorkspaceExport(RECORDS, { gzip: false, sealed: true, owner: "ws-late-folder" });
      const caught = stream.next().catch((e) => e);
      for (let i = 0; i < 50 && spooledExportsRunning() === 0; i++) await realSleep(10);
      expect(spooledExportsRunning()).toBe(1);
      vi.advanceTimersByTime(BUILD_MAX_MS + 1000);
      expect(String(await caught)).toMatch(/cut off/);
      expect(spooledExportsRunning()).toBe(0);
      // Only now does the folder get made; it must not stay behind.
      open();
      for (let i = 0; i < 100 && spools().length > before; i++) await realSleep(20);
      await realSleep(100);
      expect(spools().length).toBe(before);
      expect(spooledExportsRunning()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cuts off a build that never produces a chunk at the build timeout and frees both places and the folder", async () => {
    const before = spools().length;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const stalled = (async function* () {
        await new Promise(() => {});
        yield { kind: "end", counts: {} } as never;
      })();
      let starts = 0;
      const stream = writeWorkspaceExport(stalled as never, { gzip: false, sealed: true, owner: "ws-stalled", onStart: async () => void starts++ });
      const first = stream.next();
      const caught = first.catch((e) => e);
      for (let i = 0; i < 50 && spooledExportsRunning() === 0; i++) await realSleep(10);
      expect(spooledExportsRunning()).toBe(1);
      vi.advanceTimersByTime(BUILD_MAX_MS + 1000);
      expect(String(await caught)).toMatch(/cut off/);
      // The attempt got a place, so it was recorded (and counts toward the hour) although no chunk ever came.
      expect(starts).toBe(1);
      for (let i = 0; i < 100 && spools().length > before; i++) await realSleep(20);
      expect(spooledExportsRunning()).toBe(0);
      expect(spools().length).toBe(before);
      // Both places are free again: the same Workspace can start another.
      const again = writeWorkspaceExport(RECORDS, { gzip: false, sealed: true, owner: "ws-stalled" });
      await again.next();
      await again.return(undefined);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops the writing and frees everything when the request is closed", async () => {
    const before = spools().length;
    const ctl = new AbortController();
    ctl.abort();
    await expect(writeWorkspaceExportAll(RECORDS, { sealed: true, signal: ctl.signal })).rejects.toThrow(/closed/);
    expect(spools().length).toBe(before);
    expect(spooledExportsRunning()).toBe(0);
  });

  it("refuses at once, while the gzip file is written, when it would pass the download limit", async () => {
    const before = spools().length;
    const hex = (i: number) => createHash("sha256").update(String(i)).digest("hex");
    const big: WorkspaceExportRecord[] = [RECORDS[0], ...Array.from({ length: 300 }, (_, i) => ({ kind: "group", id: `g${i}`, name: hex(i).slice(0, 30) + hex(i + 1000).slice(0, 30) }) as WorkspaceExportRecord)];
    await expect(writeWorkspaceExportAll(big, { sealed: true, limits: { fileBytes: 2_000, textBytes: 50_000_000 } })).rejects.toThrow(/larger than 2,000 bytes/);
    expect(spools().length).toBe(before);
    expect(spooledExportsRunning()).toBe(0);
  });

  it("sweeps an old leftover folder at start but never a fresh one", async () => {
    const fresh = join(tmpdir(), "ziffr-export-Fr3sh1");
    const old = join(tmpdir(), "ziffr-export-0ldOne");
    mkdirSync(fresh, { recursive: true });
    mkdirSync(old, { recursive: true });
    const long = new Date(Date.now() - 7 * 3_600_000);
    utimesSync(old, long, long);
    await sweepSpools();
    expect(existsSync(fresh)).toBe(true);
    expect(existsSync(old)).toBe(false);
    rmSync(fresh, { recursive: true, force: true });
  });
});
