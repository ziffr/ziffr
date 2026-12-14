// The Workspace Export as a stream of bytes (GLOSSARY: Workspace Export): a writer that turns records into the lines of
// a file, optionally gzipped, and a reader that turns an untrusted stream of bytes back into checked records, one at a
// time. The format and its checks live in @ziffr/pack (MIT); this module only moves bytes and has no database, so
// the export (#681) and the import (#682) share exactly one reader and one writer.
// Security: the reader caps the size of the file and of the unzipped text while it reads, never after, so a
// zip bomb or an endless stream stops at the cap; it refuses a line with no end within the line limit, text that is
// not UTF-8, and any record the format's checks refuse, with its line. The writer checks what it writes with the same
// checks, so it can never write a file the reader would refuse, and a secret field cannot be written at all.
import { createGunzip, createGzip } from "node:zlib";
import { Readable, Transform } from "node:stream";
import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, open, readdir, rm, stat, utimes } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WORKSPACE_EXPORT_PROTECTION_NONE, WORKSPACE_EXPORT_LIMITS, WORKSPACE_EXPORT_OPTIONAL_COUNTS, WorkspaceExportChecker, type WorkspaceExportReaderLimits, type WorkspaceExportRecord } from "@ziffr/pack/workspace-export";
import type { Problem } from "@ziffr/pack/json-check";

/** The sizes the reader holds a file to unless an Installation setting says otherwise. */
export const DEFAULT_READER_LIMITS: WorkspaceExportReaderLimits = { fileBytes: WORKSPACE_EXPORT_LIMITS.fileBytes, textBytes: WORKSPACE_EXPORT_LIMITS.textBytes };

/** A file refused: every problem found, the first with its line. Nothing was written anywhere. */
export class WorkspaceExportProblem extends Error {
  constructor(readonly problems: Problem[]) {
    super(problems.map((p) => `${p.line ? `line ${p.line}: ` : ""}${p.path ? `${p.path} ` : ""}${p.message}`).join("\n"));
    this.name = "WorkspaceExportProblem";
  }
}
const refuse = (message: string, line: number | null = null): never => {
  throw new WorkspaceExportProblem([{ path: "", line, message }]);
};

/** Bytes of `chunk`: only a Uint8Array (a Buffer is one) is read; anything else is refused, so a size is always a number. */
const bytes = (chunk: unknown): Uint8Array => (chunk instanceof Uint8Array ? chunk : refuse("The file was given in pieces that are not bytes."));

/** The text of a stream of bytes: gunzipped when it starts with the gzip mark, within both size limits. */
async function* textOf(input: AsyncIterable<Uint8Array>, limits: WorkspaceExportReaderLimits): AsyncGenerator<string> {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let compressed = 0;
  let text = 0;
  const counted = async function* () {
    for await (const chunk of input) {
      const b = bytes(chunk);
      compressed += b.byteLength;
      if (compressed > limits.fileBytes) refuse(`The file is larger than ${limits.fileBytes.toLocaleString("en")} bytes, which is the most this Installation reads.`);
      yield b;
    }
  };
  // The first two bytes say whether it is gzip, so they are read before anything else, however small the pieces are.
  const first = counted()[Symbol.asyncIterator]();
  const head: Uint8Array[] = [];
  let headLength = 0;
  while (headLength < 2) {
    const next = await first.next();
    if (next.done) break;
    head.push(next.value);
    headLength += next.value.length;
  }
  if (headLength === 0) return;
  const rest = async function* () {
    yield* head;
    for (;;) {
      const next = await first.next();
      if (next.done) return;
      yield next.value;
    }
  };
  const mark = Buffer.concat(head.slice(0, 2)).subarray(0, 2);
  const gzipped = mark.length === 2 && mark[0] === 0x1f && mark[1] === 0x8b;
  let source: AsyncIterable<Uint8Array>;
  let cleanup = () => {};
  if (gzipped) {
    const from = Readable.from(rest(), { objectMode: false });
    const gunzip = createGunzip();
    from.on("error", (e) => gunzip.destroy(e));
    from.pipe(gunzip);
    cleanup = () => {
      from.destroy();
      gunzip.destroy();
    };
    source = gunzip;
  } else source = rest();
  try {
    for await (const chunk of source) {
      const b = bytes(chunk);
      text += b.byteLength;
      if (text > limits.textBytes) refuse(`The text of the file is larger than ${limits.textBytes.toLocaleString("en")} bytes, which is the most this Installation reads.`);
      try {
        yield decoder.decode(b, { stream: true });
      } catch {
        return refuse("The file is not text in UTF-8.");
      }
    }
    try {
      const tail = decoder.decode();
      if (tail) yield tail;
    } catch {
      return refuse("The file ends in the middle of a character: it may have been cut off.");
    }
  } catch (e) {
    if (e instanceof WorkspaceExportProblem) throw e;
    return refuse(gzipped ? "The file is not a complete, valid gzip file." : "The file could not be read.");
  } finally {
    cleanup();
    // However reading ended, the input is let go: an upload's socket or a file's handle must not stay open. It is
    // destroyed first and its iterator returned without waiting: a stalled upload has a read pending that never ends.
    (input as { destroy?: () => void }).destroy?.();
    void first.return?.(undefined).catch(() => {});
  }
}

const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;

/**
 * Checks the header's protection and digest BEFORE any record is read (spec 0111): reads the first line, refuses a
 * protection this Ziffr does not know, and, when the header has a digest, hashes the text after the header line and
 * refuses a file that differs (damaged or cut off; the digest does not prove who wrote the file, since anyone can write a new one). A file with no digest (written before it
 * existed) passes unchecked here and by the record checks. The input is read once and let go; read the file again for
 * the records. Untrusted input: only two fields of the first line are looked at, nothing is built from them.
 */
export async function verifyWorkspaceExportDigest(input: AsyncIterable<Uint8Array>, limits: WorkspaceExportReaderLimits = DEFAULT_READER_LIMITS): Promise<void> {
  let head = "";
  let hash: ReturnType<typeof createHash> | null = null;
  let expected = "";
  for await (let text of textOf(input, limits)) {
    if (!hash) {
      head += head ? text : text.replace(/^﻿/, "");
      const at = head.indexOf("\n");
      if (at < 0) {
        if (head.length > WORKSPACE_EXPORT_LIMITS.lineBytes) return refuse(`A line is longer than ${WORKSPACE_EXPORT_LIMITS.lineBytes.toLocaleString("en")} characters.`, 1);
        continue;
      }
      let first: unknown;
      try {
        first = JSON.parse(head.slice(0, at));
      } catch {
        return; // not a header: the record checks refuse it with its line
      }
      const h = first !== null && typeof first === "object" && !Array.isArray(first) ? (first as Record<string, unknown>) : {};
      if (h.protection !== undefined && h.protection !== WORKSPACE_EXPORT_PROTECTION_NONE) return refuse("This file is protected in a way this Ziffr does not know, so it cannot read it. Open it with a newer Ziffr.", 1);
      if (h.digest === undefined) return;
      if (typeof h.digest !== "string" || !DIGEST_PATTERN.test(h.digest)) return refuse("The digest in the header is not a SHA-256 digest (“sha256:” and 64 hex digits).", 1);
      expected = h.digest.slice(7);
      hash = createHash("sha256");
      text = head.slice(at + 1);
    }
    if (text) hash.update(text, "utf8");
  }
  if (!hash) return; // a file of one unfinished line or none: the record checks say why
  const got = hash.digest();
  const want = Buffer.from(expected, "hex");
  if (!timingSafeEqual(got, want)) refuse("The file does not match the digest in its header: it was changed, cut off or damaged after it was written. Download it again.", 1);
}

/** Reads a Workspace Export from a file or bytes that can be opened twice: the header's protection and digest first
 * (before any record is parsed), then the records as `readWorkspaceExport` does. */
export async function* readVerifiedWorkspaceExport(open: () => AsyncIterable<Uint8Array>, limits: WorkspaceExportReaderLimits = DEFAULT_READER_LIMITS): AsyncGenerator<ReadRecord> {
  await verifyWorkspaceExportDigest(open(), limits);
  yield* readWorkspaceExport(open(), limits);
}

/** One record of a file with the line it stands on. */
export type ReadRecord = { record: WorkspaceExportRecord; line: number };

/**
 * Reads a Workspace Export from a stream of bytes (plain or gzipped) and yields each checked record with its line,
 * without holding the file. It throws a `WorkspaceExportProblem` at the first line the format's checks refuse, and at
 * the end if the file as a whole is wrong (no end record, counts that differ); a reader that writes as it goes
 * (the import) must be ready to throw its work away. Sizes are the limits given, or the defaults.
 */
export async function* readWorkspaceExport(input: AsyncIterable<Uint8Array>, limits: WorkspaceExportReaderLimits = DEFAULT_READER_LIMITS): AsyncGenerator<ReadRecord> {
  const checker = new WorkspaceExportChecker();
  // The unfinished line is kept as parts and joined only when its end arrives, so many small pieces cost nothing extra.
  let parts: string[] = [];
  let partsLength = 0;
  let first = true;
  const tooLong = (n: number) => n > WORKSPACE_EXPORT_LIMITS.lineBytes && refuse(`A line is longer than ${WORKSPACE_EXPORT_LIMITS.lineBytes.toLocaleString("en")} characters.`, checker.lines + 1);
  const lineOf = function* (text: string, last: boolean): Generator<string> {
    let from = 0;
    for (;;) {
      const at = text.indexOf("\n", from);
      if (at < 0) break;
      const piece = text.slice(from, at);
      tooLong(partsLength + piece.length);
      const line = parts.length ? parts.join("") + piece : piece;
      parts = [];
      partsLength = 0;
      from = at + 1;
      yield line.endsWith("\r") ? line.slice(0, -1) : line;
    }
    const tail = text.slice(from);
    parts.push(tail);
    partsLength += tail.length;
    // A line that has not ended after the longest line a record may be is not a record.
    tooLong(partsLength);
    if (last && partsLength > 0) {
      const line = parts.join("");
      parts = [];
      partsLength = 0;
      yield line.endsWith("\r") ? line.slice(0, -1) : line;
    }
  };
  const check = function* (line: string): Generator<ReadRecord> {
    const res = checker.line(line);
    if (!res.ok) throw new WorkspaceExportProblem(res.problems);
    yield { record: res.record, line: checker.lines };
  };
  for await (let text of textOf(input, limits)) {
    if (first) {
      text = text.replace(/^﻿/, "");
      first = false;
    }
    for (const line of lineOf(text, false)) yield* check(line);
  }
  for (const line of lineOf("", true)) yield* check(line);
  const problems = checker.finish();
  if (problems.length) throw new WorkspaceExportProblem(problems);
}

/** Reads a Workspace Export held as text or bytes (a small file, a test or a command), into all its records. */
export async function readWorkspaceExportAll(file: string | Uint8Array, limits: WorkspaceExportReaderLimits = DEFAULT_READER_LIMITS): Promise<ReadRecord[]> {
  const out: ReadRecord[] = [];
  const bytes = typeof file === "string" ? new TextEncoder().encode(file) : file;
  for await (const r of readVerifiedWorkspaceExport(() => Readable.from([bytes]), limits)) out.push(r);
  return out;
}

/** What a writer is told: whether to gzip (the default, so large Workspaces fit) and the sizes it must stay within, which are the reader's. */
export type WriterOptions = { gzip?: boolean; limits?: WorkspaceExportReaderLimits; sealed?: boolean; signal?: AbortSignal; owner?: string; onStart?: () => Promise<void> };

/** The records of a file as the lines of its text: each checked by the format's own checks as it passes, and the end
 * record written from what passed, so a file cannot be cut or miscounted by the code that makes it. The text's size is
 * counted against `textBytes`, so it never writes what the reader would refuse for being too large. */
async function* linesOf(records: AsyncIterable<WorkspaceExportRecord> | Iterable<WorkspaceExportRecord>, limits: WorkspaceExportReaderLimits): AsyncGenerator<string> {
  const checker = new WorkspaceExportChecker();
  let size = 0;
  const write = (record: unknown) => {
    const text = JSON.stringify(record);
    const res = checker.line(text);
    if (!res.ok) throw new WorkspaceExportProblem(res.problems);
    const line = `${text}\n`;
    size += Buffer.byteLength(line);
    if (size > limits.textBytes) refuse(`The file would be larger than ${limits.textBytes.toLocaleString("en")} bytes of text, which is the most an Installation reads.`, checker.lines);
    return line;
  };
  for await (const record of records) {
    if (record === null || typeof record !== "object") refuse("A record must be an object.", checker.lines + 1);
    // The writer makes the end record itself: a caller's would be a count it could get wrong.
    if (record.kind === "end") refuse("The end record is written by the writer, not given to it.");
    yield write(record);
  }
  // `total`, `offer` and the kinds of version 4 are declared only where there is one, so a file without any is read by an older Ziffr too.
  const all = checker.recordCounts as Record<string, number>;
  const optional = new Set<string>(WORKSPACE_EXPORT_OPTIONAL_COUNTS);
  yield write({ kind: "end", counts: Object.fromEntries(Object.entries(all).filter(([k, n]) => !optional.has(k) || n > 0)) as never });
  const problems = checker.finish();
  if (problems.length) throw new WorkspaceExportProblem(problems);
}

const SPOOL_PREFIX = "ziffr-export-";
const SPOOL_MAX_AGE_MS = 6 * 3_600_000;
const SPOOL_TOUCH_MS = 60_000;

/** How many spooled exports may run at once on one server: the disk's safety net, never one Workspace's to use up. */
export const MAX_SPOOLED_EXPORTS = 6;
/** A Workspace has one export at a time, so one Workspace cannot hold the places others need. */
export const MAX_SPOOLED_EXPORTS_PER_WORKSPACE = 1;
/** A download that has not been read from for this long is cut off, and its file deleted. */
export const STREAM_IDLE_MS = 120_000;
/** A download is cut off, and its file deleted, after this long however it goes. */
export const STREAM_MAX_MS = 30 * 60_000;
/** Building the file (reading the Workspace and gzipping it) is cut off, and its file deleted, after this long without the first byte being ready. */
export const BUILD_MAX_MS = 10 * 60_000;
let spoolsRunning = 0;
const runningFor = new Map<string, number>();

/** The server is already making as many exports as it allows: asked again, the person is told to try in a few minutes. */
export class WorkspaceExportBusy extends Error {
  constructor(own = false) {
    super(own ? "An export of this Workspace is already running; try again in a few minutes." : "Other exports are running; try again in a few minutes.");
    this.name = "WorkspaceExportBusy";
  }
}

/** How many spooled exports run now (a test reads it). */
export const spooledExportsRunning = (): number => spoolsRunning;

/** One export's place (the server's and the Workspace's) and its folder, freed once however the export ends or is cut off. */
type Lease = { dir: string; released: boolean; release: () => Promise<void> };

/** Takes a place for one export, or refuses with `WorkspaceExportBusy`. */
function takeSlot(owner?: string): Lease {
  if (owner && (runningFor.get(owner) ?? 0) >= MAX_SPOOLED_EXPORTS_PER_WORKSPACE) throw new WorkspaceExportBusy(true);
  if (spoolsRunning >= MAX_SPOOLED_EXPORTS) throw new WorkspaceExportBusy();
  spoolsRunning++;
  if (owner) runningFor.set(owner, (runningFor.get(owner) ?? 0) + 1);
  let freed = false;
  const lease: Lease = {
    dir: "",
    released: false,
    release: async () => {
      if (freed) return;
      freed = true;
      // The folder goes first, so a place is never free while its file is still on the disk.
      if (lease.dir) await rm(lease.dir, { recursive: true, force: true }).catch(() => {});
      // Set after the folder is dealt with: a folder made later (the writer was still waiting) sees it and deletes itself.
      lease.released = true;
      spoolsRunning--;
      if (owner) {
        const n = (runningFor.get(owner) ?? 1) - 1;
        if (n > 0) runningFor.set(owner, n);
        else runningFor.delete(owner);
      }
    },
  };
  return lease;
}

/** Removes spool folders a crashed process left behind (only this module's own names, only ones nobody has touched for
 * hours: a running export refreshes its folder every minute); best effort, never throws. Called at server start and before each export. */
export async function sweepSpools(): Promise<void> {
  try {
    for (const name of await readdir(tmpdir()).catch(() => [] as string[])) {
      if (!/^ziffr-export-[A-Za-z0-9]{6}$/.test(name)) continue;
      const dir = join(tmpdir(), name);
      const info = await stat(dir).catch(() => null);
      if (info?.isDirectory() && Date.now() - info.mtimeMs > SPOOL_MAX_AGE_MS) await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  } catch {
    // Best effort.
  }
}

/**
 * Turns the checked lines of a file (header first) into its bytes with a digest in the header: the lines after the
 * header go to a temporary file while they are hashed, then the header, now with `protection` and `digest`, and the
 * lines are sent (gzipped into a second temporary file first when `gzip`, so the size the person would download is
 * known, and refused past the limit, while it is written and before a byte is sent). The file is the person's own
 * Workspace in the clear, so it lives in a folder of a random name made for this one export, readable by this process
 * only (0600 in a 0700 folder), never holds more than the limits (the export is refused in plain words past them) and
 * is deleted however the stream ends: finished, failed, or cut off by the person closing the download (the generator's
 * `finally`); if the server stops in the middle, the next start sweeps it. At most `MAX_SPOOLED_EXPORTS` run at once.
 * `signal` (the request closing) stops the writing at the next line. No part of the name or place comes from outside.
 */
async function* spooled(lines: AsyncGenerator<string>, limits: WorkspaceExportReaderLimits, gzip: boolean, lease: Lease, signal?: AbortSignal): AsyncGenerator<Uint8Array> {
  let dir = "";
  let touch: ReturnType<typeof setInterval> | undefined;
  try {
    const encoder = new TextEncoder();
    const stopped = () => {
      if (signal?.aborted) refuse("The download was closed before the file was ready.");
    };
    await sweepSpools();
    dir = await mkdtemp(join(tmpdir(), SPOOL_PREFIX));
    lease.dir = dir;
    // Cut off while the folder was being made: release found nothing to delete, so this folder deletes itself.
    if (lease.released) {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      refuse("The download was closed before the file was ready.");
    }
    stopped();
    // A long export keeps its folder fresh, so the sweep never takes it for a leftover.
    touch = setInterval(() => void utimes(dir, new Date(), new Date()).catch(() => {}), SPOOL_TOUCH_MS);
    touch.unref?.();
    const path = join(dir, "body");
    const handle = await open(path, "wx", 0o600);
    const hash = createHash("sha256");
    let header: Record<string, unknown> | null = null;
    let size = 0;
    let pending: string[] = [];
    let pendingLength = 0;
    const flush = async () => {
      if (!pending.length) return;
      const buf = Buffer.from(pending.join(""), "utf8");
      pending = [];
      pendingLength = 0;
      await handle.write(buf);
    };
    try {
      for await (const line of lines) {
        stopped();
        if (!header) {
          header = JSON.parse(line) as Record<string, unknown>;
          continue;
        }
        size += Buffer.byteLength(line);
        if (size > limits.textBytes) refuse(`The file would be larger than ${limits.textBytes.toLocaleString("en")} bytes of text, which is the most an Installation reads. Nothing was kept.`);
        hash.update(line, "utf8");
        pending.push(line);
        pendingLength += line.length;
        if (pendingLength > 65_536) await flush();
      }
      await flush();
    } finally {
      await handle.close();
    }
    if (!header) return refuse("The file has no header.");
    stopped();
    // The header is checked once more as it will be written: the same checks the reader runs.
    const sealed = JSON.stringify({ ...header, protection: WORKSPACE_EXPORT_PROTECTION_NONE, digest: `sha256:${hash.digest("hex")}` });
    const again = new WorkspaceExportChecker().line(sealed);
    if (!again.ok) throw new WorkspaceExportProblem(again.problems);
    if (!gzip) {
      yield encoder.encode(`${sealed}\n`);
      yield* createReadStream(path);
      return;
    }
    const outPath = join(dir, "body.gz");
    let written = 0;
    const whole = async function* () {
      yield encoder.encode(`${sealed}\n`);
      for await (const chunk of createReadStream(path)) {
        stopped();
        yield chunk as Uint8Array;
      }
    };
    // The cap is checked on each piece as the gzip file grows, so a file past the download limit stops being written at once.
    const cap = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        written += chunk.length;
        if (written > limits.fileBytes) return done(new WorkspaceExportProblem([{ path: "", line: null, message: `The file would be larger than ${limits.fileBytes.toLocaleString("en")} bytes, which is the most an Installation reads. Nothing was kept.` }]));
        done(null, chunk);
      },
    });
    await pipeline(Readable.from(whole(), { objectMode: false }), createGzip(), cap, createWriteStream(outPath, { flags: "wx", mode: 0o600 }));
    await rm(path, { force: true });
    yield* createReadStream(outPath);
  } finally {
    if (touch) clearInterval(touch);
    await lease.release();
  }
}

/**
 * Writes a Workspace Export as a stream of bytes, gzipped unless `gzip` is false, from a header and the records after
 * it, in the order the format needs. Nothing is held but the labels the checks keep. Throws a `WorkspaceExportProblem`
 * with the line when a record would not pass the reader or the file would pass its size limits (the file's bytes
 * after gzip, the text's before); the caller streaming it to a person must then end the response with an error
 * rather than a short file. With `sealed` the header gets its `protection` (`none`) and the `digest` of what follows it,
 * which needs the body kept in a temporary file until it is sent (see `spooled`); without it, nothing is kept.
 */
export function writeWorkspaceExport(records: AsyncIterable<WorkspaceExportRecord> | Iterable<WorkspaceExportRecord>, options: WriterOptions = {}): AsyncGenerator<Uint8Array> {
  const limits = options.limits ?? DEFAULT_READER_LIMITS;
  const encoder = new TextEncoder();
  let out = 0;
  const counted = (b: Uint8Array) => {
    out += b.byteLength;
    if (out > limits.fileBytes) refuse(`The file would be larger than ${limits.fileBytes.toLocaleString("en")} bytes, which is the most an Installation reads.`);
    return b;
  };
  if (options.sealed) {
    // The sealed writer gzips itself (into its own temporary file), so the size is known before anything is sent.
    // While the person is not reading, a timer waits: past the idle time, or the longest time, the inner writer is
    // returned, which deletes its folder and frees its places, and the next read ends with a plain refusal.
    return (async function* () {
      const lease = takeSlot(options.owner);
      const stop = new AbortController();
      if (options.signal?.aborted) stop.abort();
      else options.signal?.addEventListener("abort", () => stop.abort(), { once: true });
      let idle: ReturnType<typeof setTimeout> | undefined;
      let total: ReturnType<typeof setTimeout> | undefined;
      let build: ReturnType<typeof setTimeout> | undefined;
      let dead = false;
      let inner: AsyncGenerator<Uint8Array> | undefined;
      let cut!: (e: unknown) => void;
      // Rejects when a timer cuts the export off, so a read that never comes back (a stalled database or disk) is left behind.
      const cutOff = new Promise<never>((_, reject) => (cut = reject));
      cutOff.catch(() => {});
      const gone = "The download stopped being read or took too long, and was cut off. Start it again.";
      const kill = () => {
        if (dead) return;
        dead = true;
        stop.abort();
        // The folder and both places are freed now, whatever the writing is waiting for.
        void lease.release();
        void inner?.return(undefined).catch(() => {});
        cut(new WorkspaceExportProblem([{ path: "", line: null, message: gone }]));
      };
      try {
        // The timers start before anything is built, so a build that never yields cannot hold a place for good.
        total = setTimeout(kill, STREAM_MAX_MS);
        build = setTimeout(kill, BUILD_MAX_MS);
        total.unref?.();
        build.unref?.();
        // The place is taken: the caller records the start now, before anything is built, so every attempt that
        // got a place counts, however it ends. Only a refusal for being busy (above) leaves no trace.
        await options.onStart?.();
        // Cut off while the start was being recorded: nothing is built.
        if (dead) refuse(gone);
        inner = spooled(linesOf(records, limits), limits, options.gzip !== false, lease, stop.signal);
        for (;;) {
          const next = await Promise.race([inner.next(), cutOff]);
          clearTimeout(build);
          if (next.done) return;
          if (dead) refuse(gone);
          idle = setTimeout(kill, STREAM_IDLE_MS);
          idle.unref?.();
          yield counted(next.value);
          clearTimeout(idle);
          if (dead) refuse(gone);
        }
      } finally {
        clearTimeout(idle);
        clearTimeout(total);
        clearTimeout(build);
        await lease.release();
        if (!dead) await inner?.return(undefined).catch(() => {});
      }
    })();
  }
  const plain = async function* () {
    for await (const line of linesOf(records, limits)) yield encoder.encode(line);
  };
  if (options.gzip === false) {
    return (async function* () {
      for await (const b of plain()) yield counted(b);
    })();
  }
  const gzip = createGzip();
  const source = Readable.from(plain(), { objectMode: false });
  source.on("error", (e) => gzip.destroy(e));
  source.pipe(gzip);
  return (async function* () {
    try {
      for await (const chunk of gzip) yield counted(chunk as Uint8Array);
    } finally {
      source.destroy();
      gzip.destroy();
    }
  })();
}

/** Writes a small Workspace Export into one piece of bytes (a test, a command). */
export async function writeWorkspaceExportAll(records: Iterable<WorkspaceExportRecord>, options: WriterOptions = {}): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for await (const chunk of writeWorkspaceExport(records, options)) parts.push(chunk);
  return Buffer.concat(parts);
}
