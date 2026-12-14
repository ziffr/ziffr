// Opening an uploaded .pptx away from the server's own thread (spec 0118; GLOSSARY: Own PowerPoint): a hostile file can hold
// about 1 GB of memory and minutes of CPU inside openPptx's limits, so it runs in a worker thread with a time limit and a
// memory limit, and the worker is ended when either is passed. Server only.
import { Worker } from "node:worker_threads";
import { OPEN_WORKER } from "./open-worker.generated";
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

/** Runs openPptx on the bytes in a worker. Resolves when the file passes; throws PptxRefused as openPptx does, or
 * PptxTooHeavy when a limit ended the worker. */
export function checkPptxInWorker(bytes: Uint8Array, limits: typeof WORKER_LIMITS = WORKER_LIMITS): Promise<void> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(OPEN_WORKER, {
      eval: true,
      workerData: { bytes, unpacked: limits.unpacked },
      resourceLimits: { maxOldGenerationSizeMb: limits.megabytes, maxYoungGenerationSizeMb: 32 },
    });
    let settled = false;
    const settle = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => settle(new PptxTooHeavy()), limits.milliseconds);
    worker.once("message", (answer: { ok: boolean; code?: PptxRefused["code"] | null }) => {
      // Anything the parser did not refuse by name (a fault on a crafted file) is refused as no presentation.
      settle(answer.ok ? undefined : new PptxRefused(answer.code ?? "not-a-pptx"));
    });
    worker.once("error", (error: NodeJS.ErrnoException) => settle(error.code === "ERR_WORKER_OUT_OF_MEMORY" ? new PptxTooHeavy() : new PptxRefused("not-a-pptx")));
    worker.once("exit", () => settle(new PptxTooHeavy()));
  });
}
