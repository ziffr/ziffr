// Opens a file of a Spreadsheet Source (spec 0147) in a Web Worker with a time limit. A worker that takes too long or
// dies is ended and the file refused; there is no reading on the page's own thread. A browser gives a page no way to
// cap a worker's memory, so the size checks and the time limit are what bound it here.
import type { Book } from "@ziffr/core/spreadsheet-reading-file";
import type { ReadRefusal, SpreadsheetFile } from "@ziffr/core/spreadsheet-source";

/** How long opening one file may take: generous, since a large file on an old phone is slow. */
export const OPEN_MILLISECONDS = 60_000;

/** The opened file, or why it was not opened. */
export type Opened = { ok: true; book: Book } | { ok: false; refusal: ReadRefusal };

const start = () => new Worker(new URL("./read.worker.ts", import.meta.url));

/**
 * Opens one file in a worker of its own.
 * @param file The chosen file.
 * @param milliseconds The time limit.
 * @param create Makes the worker; tests give their own.
 */
export function openInWorker(file: SpreadsheetFile, milliseconds = OPEN_MILLISECONDS, create: () => Worker = start): Promise<Opened> {
  return new Promise((resolve) => {
    const stopped: Opened = { ok: false, refusal: "too_involved" };
    let worker: Worker;
    try {
      worker = create();
    } catch {
      return resolve(stopped);
    }
    const settle = (answer: Opened) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(answer);
    };
    const timer = setTimeout(() => settle(stopped), milliseconds);
    worker.onmessage = (event: MessageEvent<Opened>) => settle(event.data);
    worker.onerror = () => settle(stopped);
    worker.onmessageerror = () => settle(stopped);
    worker.postMessage(file);
  });
}
