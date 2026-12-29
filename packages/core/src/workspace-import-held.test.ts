// What an Import holds in memory until the end of the file (spec 0111; GLOSSARY: Snapshot, Approval) stays bounded.
import { describe, expect, it, vi } from "vitest";
import { Held } from "./workspace-import-held";
import { emptyTally } from "./workspace-import-after";

vi.mock("./sending-limit", () => ({ sendingLimit: async () => 2 }));

const snapshot = (takenAt: string, figures: number) => ({ kind: "snapshot" as const, dashboard: "d1", label: "May 2026", start: "2026-05-01", end: "2026-05-31", takenAt, shown: true, figures: Array.from({ length: figures }, () => ({ metric: "m1", period: "2026-05-01", value: 1 })) });

describe("what an Import holds for later", () => {
  it("drops the oldest Snapshots beyond the dashboard's limit and beyond the figures held in all", async () => {
    const held = new Held();
    const tally = emptyTally();
    for (const day of ["01", "03", "02"]) await held.snapshot(snapshot(`2026-06-${day}T00:00:00Z`, 1), tally);
    expect(tally.snapshotsLeftOut).toBe(1);
    await held.snapshot(snapshot("2026-06-04T00:00:00Z", 5), tally, 6);
    expect(tally.snapshotsLeftOut).toBe(2);
  });
  it("counts what figures name as rested on towards what is held in all", async () => {
    const held = new Held();
    const tally = emptyTally();
    const r = snapshot("2026-06-01T00:00:00Z", 1);
    await held.snapshot({ ...r, rests: [{ total: "t", parts: ["a", "b", "c"] }], figures: [{ ...r.figures[0], rests: [0] }] }, tally, 4);
    expect(tally.snapshotsLeftOut).toBe(1);
  });
  it("holds one Approval per Metric and period", () => {
    const held = new Held();
    const r = { kind: "approval" as const, metric: "m1", period: "2026-05-01", text: "Approve", at: "2026-06-01T00:00:00Z" };
    held.approval(r);
    held.approval({ ...r, leftOut: true });
    held.approval(r);
    expect([...held["approvals"].values()]).toEqual([{ ...r, leftOut: true }]);
  });
});
