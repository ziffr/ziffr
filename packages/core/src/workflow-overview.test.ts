// The overview row and the summary of a Workflow's rule (GLOSSARY: Workflow, Due Date).
import { describe, expect, it } from "vitest";
import { overviewRow, ruleSummary } from "./workflow-overview";
import type { PeriodState, Profile, WorkflowConfig } from "./types";

const cfg: WorkflowConfig = { dueWorkingDays: 3, steps: [{ type: "remind", daysBefore: 2 }, { type: "escalate", to: "stand-in", daysAfter: 0 }, { type: "publish", lock: true }] };
const months = [{ id: 1, period: "month" as const }, { id: 2, period: "month" as const }];
const state = (metric_id: number, s: PeriodState["state"]) => ({ metric_id, period_start: "2026-11-01", state: s }) as PeriodState;
// November 2026 ends on a Monday: due after three working days, Thursday 3 December.
const row = (states: PeriodState[], today: string) => overviewRow(cfg, months, states, today, 1);

describe("overviewRow", () => {
  it("counts values in and names the next step", () => {
    const r = row([state(1, "published")], "2026-12-01");
    expect(r).toMatchObject({ metrics: 2, rhythm: "monthly", in: 1, of: 2, state: { kind: "running" } });
    expect(r.next.text).toMatch(/^Remind /);
  });
  it("is not started before anything was asked, late after the Due Date, complete once all is published", () => {
    expect(row([], "2026-12-01").state.kind).toBe("not_started");
    expect(row([state(1, "asked")], "2026-12-20").state).toEqual({ kind: "late", label: "2 late" });
    expect(row([state(1, "asked")], "2026-12-20").next.text).toMatch(/^Was due /);
    const done = row([state(1, "locked"), state(2, "published")], "2026-12-20");
    expect(done.state.kind).toBe("complete");
    expect(done.next.text).toBe("Done");
  });
  it("waits for Approval once everything is in", () => {
    expect(row([state(1, "approval"), state(2, "published")], "2026-12-02").next.text).toBe("Approval");
  });
  it("says nothing about a Workflow without Metrics", () => {
    expect(overviewRow(cfg, [], [], "2026-12-01", 1)).toMatchObject({ metrics: 0, of: 0, rhythm: "", next: { text: "–" }, state: { kind: "not_started" } });
  });
});

describe("ruleSummary", () => {
  const people = [{ id: "a", name: "Ann Lee" }] as Profile[];
  it("tells who is asked, when values are due and what follows", () => {
    expect(ruleSummary(cfg, ["month"], ["Stefan", "Ben"], { people })).toEqual([
      "When a month ends, Stefan and Ben are asked.",
      "Values are due after 3 working days.",
      "Whoever has not answered is reminded 2 days before that.",
      "If a value is still missing on the Due Date, the Stand-in is asked.",
      "The period is then published and locked.",
    ]);
  });
  it("calls an Approver the viewer is not shown someone", () => {
    const approve: WorkflowConfig = { dueWorkingDays: 0, steps: [{ type: "approve", approvers: ["a", "hidden"], values: "every", nobodyElse: "count" }] };
    expect(ruleSummary(approve, [], [], { people })).toContain("Every value is approved by Ann, then someone.");
  });
});
