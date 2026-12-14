// The body of the worker thread that reads and fills an uploaded .pptx (spec 0118, tickets 5 and 6; GLOSSARY: Own
// PowerPoint). Never imported: scripts/generate-pptx-worker.mjs bundles it into open-worker.generated.ts. Checking a file
// sends nothing of it back; listing and filling send their result, for the uploader's own eyes.
import { parentPort, workerData } from "node:worker_threads";
import { fillPptx } from "./fill";
import { listPptx } from "./list";
import { openPptx } from "./open";
import type { Place } from "./places";
import { PptxRefused } from "./xml";

try {
  const { bytes, unpacked, task, places } = workerData as { bytes: Uint8Array; unpacked: number; task?: "list" | "fill"; places?: Place[] };
  let result: unknown;
  if (task === "list") result = listPptx(bytes, unpacked);
  else if (task === "fill") result = fillPptx(bytes, places ?? [], unpacked);
  else openPptx(bytes, undefined, unpacked);
  parentPort!.postMessage({ ok: true, result });
} catch (error) {
  parentPort!.postMessage({ ok: false, code: error instanceof PptxRefused ? error.code : null });
}
