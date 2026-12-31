// Reads the files of a Spreadsheet Source away from the server's own thread (spec 0147). The files are untrusted: the
// size checks before parsing bound what is expected, and this bounds what is not. A worker that passes its time or memory
// limit, or dies, is ended and the files are refused. Server only; there is no reading on the server's own thread.
import { Worker } from "node:worker_threads";
import { SPREADSHEET_WORKER } from "./spreadsheet-read-worker.generated";
import type { ReadingContext, Reading, ReadRefusal, SpreadsheetFile, SpreadsheetSource, WorkbookLimits } from "./spreadsheet-source";

/**
 * What reading one delivery may cost. `megabytes` bounds the worker's objects only; byte arrays lie outside that heap,
 * so `totalMegabytes` bounds how much the whole process may grow while the worker lives (two real finance files of 1 MB
 * take about 300). `unpackedBytes` is what one file may unpack to here (real ones: under 20 MB). `running` are read at
 * once and `waiting` more may wait: one at a time, because a small server has 640 MiB in all.
 */
export const READING_BOUNDS = {
  milliseconds: 30_000,
  megabytes: 384,
  totalMegabytes: 420,
  unpackedBytes: 50 * 1024 * 1024,
  running: 1,
  waiting: 4,
};

/** Whose delivery it is. A person, and a Workspace, has at most one being read or waiting. */
export type ReadingOwner = { personId: string; workspaceId: string };

/** What reading the delivered files answers. */
export type IsolatedReading = { ok: true; reading: Reading } | { ok: false; refusal: ReadRefusal | "busy" };

let running = 0;
const queue: (() => void)[] = [];
/** Who is being read or waiting. */
const inHand = new Set<ReadingOwner>();

const WATCH_EVERY = 50;

function inWorker(workerData: unknown, bounds: typeof READING_BOUNDS): Promise<IsolatedReading> {
  return new Promise((resolve) => {
    const stopped: IsolatedReading = { ok: false, refusal: "too_involved" };
    let worker: Worker;
    const before = process.memoryUsage.rss();
    try {
      worker = new Worker(SPREADSHEET_WORKER, { eval: true, workerData, resourceLimits: { maxOldGenerationSizeMb: bounds.megabytes, maxYoungGenerationSizeMb: 32 } });
    } catch {
      return resolve(stopped);
    }
    let settled = false;
    const settle = (answer: IsolatedReading) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(watch);
      // The place is free only once the worker and its memory are gone.
      void worker.terminate().finally(() => resolve(answer));
    };
    const timer = setTimeout(() => settle(stopped), bounds.milliseconds);
    const watch = setInterval(() => {
      if (process.memoryUsage.rss() - before > bounds.totalMegabytes * 1024 * 1024) settle(stopped);
    }, WATCH_EVERY);
    worker.once("message", (answer: IsolatedReading) => settle(answer));
    // The error's words could repeat what was in a file, so they are dropped here.
    worker.once("error", () => settle(stopped));
    worker.once("exit", () => settle(stopped));
  });
}

/**
 * Opens and reads the files in a worker thread.
 * @param files The delivered files, untrusted.
 * @param source The Spreadsheet Source the key belongs to.
 * @param context What was sent and confirmed before.
 * @param owner Whose key it is, for the one-at-a-time rule: `busy` when theirs is already in hand.
 * @param limits What a file may be.
 * @param bounds Time, memory, unpacked size and how many at once; tests set others.
 */
export async function readIsolated(
  files: SpreadsheetFile[],
  source: SpreadsheetSource,
  context: ReadingContext,
  owner: ReadingOwner,
  limits?: Partial<WorkbookLimits>,
  bounds: typeof READING_BOUNDS = READING_BOUNDS,
): Promise<IsolatedReading> {
  const busy: IsolatedReading = { ok: false, refusal: "busy" };
  // One each in hand, so the queue's order of arrival is also fair between people and Workspaces.
  if ([...inHand].some((o) => o.personId === owner.personId || o.workspaceId === owner.workspaceId)) return busy;
  if (running >= bounds.running && queue.length >= bounds.waiting) return busy;
  const mine = { ...owner };
  inHand.add(mine);
  // The place is handed over by the one that finishes, so it stays counted.
  if (running >= bounds.running) await new Promise<void>((next) => queue.push(next));
  else running++;
  try {
    const unpackedBytes = Math.min(limits?.unpackedBytes ?? bounds.unpackedBytes, bounds.unpackedBytes);
    return await inWorker({ files, source, context, limits: { ...limits, unpackedBytes } }, bounds);
  } finally {
    inHand.delete(mine);
    const next = queue.shift();
    if (next) next();
    else running--;
  }
}
