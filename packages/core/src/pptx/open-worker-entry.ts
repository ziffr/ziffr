// The body of the worker thread that opens an uploaded .pptx (spec 0118, ticket 5; GLOSSARY: Own PowerPoint). Never imported:
// scripts/generate-pptx-worker.mjs bundles it into open-worker.generated.ts. It answers whether the file passes, and never
// sends anything of the file back.
import { parentPort, workerData } from "node:worker_threads";
import { openPptx } from "./open";
import { PptxRefused } from "./xml";

try {
  const { bytes, unpacked } = workerData as { bytes: Uint8Array; unpacked: number };
  openPptx(bytes, undefined, unpacked);
  parentPort!.postMessage({ ok: true });
} catch (error) {
  parentPort!.postMessage({ ok: false, code: error instanceof PptxRefused ? error.code : null });
}
