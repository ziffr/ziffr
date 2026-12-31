// Opening a file in the browser (GLOSSARY: Spreadsheet Source; spec 0147): a slow or dead worker is ended and refused.
import { describe, expect, it } from "vitest";
import { openInWorker } from "./open-in-worker";

const file = { name: "a.csv", bytes: new Uint8Array() };
function fake(act: (worker: Worker) => void) {
  const state = { ended: false };
  const worker = { postMessage: () => queueMicrotask(() => act(worker as unknown as Worker)), terminate: () => void (state.ended = true) };
  return { state, create: () => worker as unknown as Worker };
}

describe("openInWorker", () => {
  it("hands over the worker's answer and ends it", async () => {
    const answer = { ok: false, refusal: "unreadable" };
    const { state, create } = fake((w) => w.onmessage!({ data: answer } as MessageEvent));
    expect([await openInWorker(file, 1000, create), state.ended]).toEqual([answer, true]);
  });

  it("ends a worker that takes too long, one that dies, and refuses where none can be started", async () => {
    const slow = fake(() => {});
    expect([await openInWorker(file, 5, slow.create), slow.state.ended]).toEqual([{ ok: false, refusal: "too_involved" }, true]);
    const dead = fake((w) => w.onerror!({} as ErrorEvent));
    expect([await openInWorker(file, 1000, dead.create), dead.state.ended]).toEqual([{ ok: false, refusal: "too_involved" }, true]);
    expect(await openInWorker(file, 1000, () => { throw new Error("none"); })).toEqual({ ok: false, refusal: "too_involved" });
  });
});
