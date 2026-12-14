// Opening an uploaded .pptx away from the server's own thread (spec 0118; GLOSSARY: Own PowerPoint): a hostile file can hold
// about 1 GB of memory and minutes of CPU inside openPptx's limits, so it runs in a worker thread with a time limit and a
// memory limit, and the worker is ended when either is passed. Server only.
import { Worker } from "node:worker_threads";
import type { ListedSlide } from "./list";
import { OPEN_WORKER } from "./open-worker.generated";
import type { Outcome, Place } from "./places";
import { PptxRefused } from "./xml";

/** How long opening may take, how much memory the worker's objects may hold, and how many bytes it may unpack. Unpacked
 * parts are ArrayBuffers, which the memory limit does not count, so `unpacked` is lower here than openPptx's own. */
export const WORKER_LIMITS = { milliseconds: 30_000, megabytes: 384, unpacked: 100 * 1024 * 1024 };

/** The file needed more time or memory than opening one may take. */
export class PptxTooHeavy extends Error {
  constructor() {
    super("This file takes too long to read, or needs too much memory. Make it smaller and try again.");
    this.name = "PptxTooHeavy";
  }
}

function inWorker<T>(data: Record<string, unknown>, limits: typeof WORKER_LIMITS): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(OPEN_WORKER, {
      eval: true,
      workerData: { ...data, unpacked: limits.unpacked },
      resourceLimits: { maxOldGenerationSizeMb: limits.megabytes, maxYoungGenerationSizeMb: 32 },
    });
    let settled = false;
    const settle = (error?: Error, result?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      if (error) reject(error);
      else resolve(result as T);
    };
    const timer = setTimeout(() => settle(new PptxTooHeavy()), limits.milliseconds);
    worker.once("message", (answer: { ok: boolean; result?: unknown; code?: PptxRefused["code"] | null }) => {
      // The filled file is not listed among the answer's keys: React in development copies every value a page awaited
      // into the page's debug data, which moves a file's memory away and breaks the page.
      const file = (answer.result as { file?: unknown } | undefined)?.file;
      if (file) Object.defineProperty(answer.result, "file", { enumerable: false });
      // Anything the parser did not refuse by name (a fault on a crafted file) is refused as no presentation.
      settle(answer.ok ? undefined : new PptxRefused(answer.code ?? "not-a-pptx"), answer.result);
    });
    worker.once("error", (error: NodeJS.ErrnoException) => settle(error.code === "ERR_WORKER_OUT_OF_MEMORY" ? new PptxTooHeavy() : new PptxRefused("not-a-pptx")));
    worker.once("exit", () => settle(new PptxTooHeavy()));
  });
}

/** Runs openPptx on the bytes in a worker. Resolves when the file passes; throws PptxRefused as openPptx does, or
 * PptxTooHeavy when a limit ended the worker. */
export const checkPptxInWorker = (bytes: Uint8Array, limits: typeof WORKER_LIMITS = WORKER_LIMITS): Promise<void> => inWorker<void>({ bytes }, limits);

/** listPptx in a worker, with the same limits and refusals. */
export const listPptxInWorker = (bytes: Uint8Array, limits: typeof WORKER_LIMITS = WORKER_LIMITS): Promise<ListedSlide[]> => inWorker({ bytes, task: "list" }, limits);

/** fillPptx in a worker, with the same limits and refusals. */
export const fillPptxInWorker = (bytes: Uint8Array, places: Place[], limits: typeof WORKER_LIMITS = WORKER_LIMITS): Promise<{ file: Uint8Array; outcomes: Outcome[]; unlinked: number[] }> => inWorker({ bytes, task: "fill", places }, limits);
