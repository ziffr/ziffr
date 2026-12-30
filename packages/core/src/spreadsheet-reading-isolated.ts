// Reads the files of a Spreadsheet Source away from the server's own thread (spec 0147). The files are untrusted: the
// size checks before parsing bound what is expected, and this bounds what is not. A worker that passes its time or memory
// limit, or dies, is ended and the files are refused. Server only; there is no reading on the server's own thread.
import { Worker } from "node:worker_threads";
import { SPREADSHEET_WORKER } from "./spreadsheet-read-worker.generated";
import type { ReadingContext, Reading, ReadRefusal, SpreadsheetFile, SpreadsheetSource, WorkbookLimits } from "./spreadsheet-source";

/** How long one delivery may take and how much memory the worker's objects may hold; how many are read at once and how
 * many more may wait. One at a time: two files can hold 400 MB unpacked, and a small server has 640 MiB in all. */
export const READING_BOUNDS = { milliseconds: 30_000, megabytes: 384, running: 1, waiting: 4 };

/** What reading the delivered files answers. */
export type IsolatedReading = { ok: true; reading: Reading } | { ok: false; refusal: ReadRefusal | "busy" };

let running = 0;
const queue: (() => void)[] = [];

function inWorker(workerData: unknown, bounds: typeof READING_BOUNDS): Promise<IsolatedReading> {
  return new Promise((resolve) => {
    const stopped: IsolatedReading = { ok: false, refusal: "too_involved" };
    let worker: Worker;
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
      // The place is free only once the worker and its memory are gone.
      void worker.terminate().finally(() => resolve(answer));
    };
    const timer = setTimeout(() => settle(stopped), bounds.milliseconds);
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
 * @param limits What a file may be.
 * @param bounds Time, memory and how many at once; tests set smaller ones.
 */
export async function readIsolated(
  files: SpreadsheetFile[],
  source: SpreadsheetSource,
  context: ReadingContext,
  limits?: Partial<WorkbookLimits>,
  bounds: typeof READING_BOUNDS = READING_BOUNDS,
): Promise<IsolatedReading> {
  if (running >= bounds.running) {
    if (queue.length >= bounds.waiting) return { ok: false, refusal: "busy" };
    // The place is handed over by the one that finishes, so it stays counted.
    await new Promise<void>((next) => queue.push(next));
  } else running++;
  try {
    return await inWorker({ files, source, context, limits }, bounds);
  } finally {
    const next = queue.shift();
    if (next) next();
    else running--;
  }
}
