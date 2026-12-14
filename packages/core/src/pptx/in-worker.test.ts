// Opening an upload in a worker (spec 0118, ticket 5): it answers as openPptx does, its limits end it, and the checked-in
// worker code is what the sources give today.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deck, paragraph, run, textBox } from "../test/pptx-deck";
import { checkPptxInWorker, PptxTooHeavy, WORKER_LIMITS } from "./in-worker";
import { PptxRefused } from "./xml";

const box = textBox(2, paragraph(run("1")));

describe("opening in a worker", () => {
  it("passes a deck and refuses what is none, with the parser's own words", async () => {
    await expect(checkPptxInWorker(deck(box))).resolves.toBeUndefined();
    const refused = checkPptxInWorker(new TextEncoder().encode("no zip at all"));
    await expect(refused).rejects.toThrow(PptxRefused);
    await expect(refused).rejects.toMatchObject({ code: "not-a-pptx" });
  });

  it("is ended by the time limit and by the memory limit", async () => {
    await expect(checkPptxInWorker(deck(box), { ...WORKER_LIMITS, milliseconds: 1 })).rejects.toThrow(PptxTooHeavy);
    const big = deck(box, { extra: { "ppt/big.xml": `<a>${Array.from({ length: 150_000 }, () => `<b c="${Math.random()}"/>`).join("")}</a>` } });
    await expect(checkPptxInWorker(big, { ...WORKER_LIMITS, megabytes: 4 })).rejects.toThrow(PptxTooHeavy);
  }, 60_000);

  it("refuses a file that unpacks to more than the upload path takes", async () => {
    await expect(checkPptxInWorker(deck(box), { ...WORKER_LIMITS, unpacked: 100 })).rejects.toMatchObject({ code: "too-large" });
  });

  it("has current worker code (node scripts/generate-pptx-worker.mjs)", async () => {
    const script = join(__dirname, "../../../../scripts/generate-pptx-worker.mjs");
    const { generated } = (await import(/* @vite-ignore */ script)) as { generated: () => Promise<string> };
    expect(readFileSync(join(__dirname, "open-worker.generated.ts"), "utf8")).toBe(await generated());
  });
});
