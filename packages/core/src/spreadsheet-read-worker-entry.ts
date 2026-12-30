// The body of the worker thread that reads the files of a Spreadsheet Source on the server (spec 0147). Never imported:
// scripts/generate-spreadsheet-worker.mjs bundles it into spreadsheet-read-worker.generated.ts. The opened files stay in
// here, so that their cells never take up the server's own memory: only the reading goes back.
import { parentPort, workerData } from "node:worker_threads";
import { spreadsheetReader } from "./spreadsheet-reading";
import type { ReadingContext, SpreadsheetFile, SpreadsheetSource, Workbook, WorkbookLimits } from "./spreadsheet-source";

const { files, source, context, limits } = workerData as { files: SpreadsheetFile[]; source: SpreadsheetSource; context: ReadingContext; limits?: Partial<WorkbookLimits> };

async function run() {
  const workbooks: Workbook[] = [];
  for (const file of files) {
    const read = await spreadsheetReader.read(file, limits);
    // One file that cannot be read stops the whole delivery: it may be the newest one.
    if (!read.ok) return read;
    workbooks.push(read.workbook);
  }
  return { ok: true as const, reading: spreadsheetReader.find(workbooks, source, context) };
}

void run().then((answer) => parentPort!.postMessage(answer));
