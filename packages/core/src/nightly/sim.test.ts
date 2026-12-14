// The judging of the nightly cells (GLOSSARY: Method): a known fault covers one Method on one kind of series at one length, and only up to its measured rate.
import { describe, expect, it } from "vitest";
import { judge, type Cell, type KnownFault } from "./sim";

const cell = (over: Partial<Cell>): Cell => ({ method: "rank correlation", check: "false alarm", kind: "random walk", n: 24, runs: 1000, rate: 0.3, ok: false, ...over });
const fault = (over: Partial<KnownFault> = {}): KnownFault => ({ method: "rank correlation", kind: "random walk", n: 24, rate: 0.3, issue: 1, why: "w", ...over });

describe("judge", () => {
  it("lets a cell through that its known fault covers and that is no worse", () => {
    expect(judge([cell({ rate: 0.31 })], [fault()]).unexplained).toEqual([]);
  });
  it("fails a cell of the same Method on another kind of series or length: a new fault is not hidden", () => {
    expect(judge([cell({ kind: "carry-over 0.8" })], [fault()]).unexplained).toHaveLength(1);
    expect(judge([cell({ n: 36 })], [fault()]).unexplained).toHaveLength(1);
  });
  it("fails a cell that is worse than its entry (a false alarm above it, a range farther from four in five than it)", () => {
    expect(judge([cell({ rate: 0.5 })], [fault()]).unexplained).toHaveLength(1);
    const narrow = fault({ method: "forecast", check: "range coverage", rate: 0.67 });
    expect(judge([cell({ method: "forecast", check: "range coverage", rate: 0.5 })], [narrow]).unexplained).toHaveLength(1);
    expect(judge([cell({ method: "forecast", check: "range coverage", rate: 0.68 })], [narrow]).unexplained).toEqual([]);
    const wide = fault({ method: "forecast", check: "range coverage", rate: 0.9 });
    expect(judge([cell({ method: "forecast", check: "range coverage", rate: 0.99 })], [wide]).unexplained).toHaveLength(1);
  });
  it("allows 2 points and three standard errors above the entry's rate, 6.7 points at 1,000 runs", () => {
    expect(judge([cell({ rate: 0.367 })], [fault()]).unexplained).toEqual([]);
    expect(judge([cell({ rate: 0.368 })], [fault()]).unexplained).toHaveLength(1);
  });
  it("calls an entry stale when its cell is back inside the tolerance, unless it is borderline", () => {
    expect(judge([cell({ ok: true, rate: 0.04 })], [fault()]).stale).toHaveLength(1);
    expect(judge([cell({ ok: true, rate: 0.04 })], [fault({ borderline: true })]).stale).toEqual([]);
    expect(judge([cell({ rate: 0.3 })], [fault()]).stale).toEqual([]);
  });
});
