import { describe, expect, it } from "vitest";
import { addWorkingDays, arrivalKind, defaultDueWorkingDays, dueDate, STEP_TITLE, stepLabel, unusualReasons, workingPeriod, callMoment, callWords } from "./workflow-rules";
import { metric } from "./test/fixtures";
import { JANUARY, periodEnd } from "./periods";
import { addDaysTo } from "./asking-schedule";

describe("workflow rules", () => {
  it("skips weekends when counting working days", () => {
    // Friday 30 Oct 2026 + 3 working days = Wednesday 4 Nov.
    expect(addWorkingDays("2026-10-30", 3)).toBe("2026-11-04");
  });
  it("puts the due date after the end of the period", () => {
    expect(periodEnd("2026-10-01", "month")).toBe("2026-10-31");
    expect(dueDate("2026-10-01", "month", { dueWorkingDays: 3, steps: [] })).toBe("2026-11-04");
  });
  it("works on the last period that has ended", () => {
    expect(workingPeriod("2026-11-13", "month", JANUARY)).toBe("2026-10-01");
  });
  it("puts a quarter's or year's due date after its last day, of the workspace's fiscal year", () => {
    const cfg = { dueWorkingDays: 5, steps: [] };
    // Q3 2026 ends Wednesday 30 Sep; five working days later is Wednesday 7 Oct.
    expect(dueDate("2026-07-01", "quarter", cfg)).toBe("2026-10-07");
    // 2026 ends Thursday 31 Dec; five working days later is Thursday 7 Jan 2027.
    expect(dueDate("2026-01-01", "year", cfg)).toBe("2027-01-07");
    // With an April year start, FY 2025/26 ends Tuesday 31 Mar 2026.
    expect(dueDate("2025-04-01", "year", cfg)).toBe("2026-04-07");
  });
  it("works on the last quarter or year that has ended", () => {
    expect(workingPeriod("2026-11-13", "quarter", JANUARY)).toBe("2026-07-01");
    expect(workingPeriod("2026-11-13", "year", JANUARY)).toBe("2025-01-01");
    expect(workingPeriod("2026-11-13", "quarter", 4)).toBe("2026-07-01");
    expect(workingPeriod("2026-11-13", "quarter", 2)).toBe("2026-08-01");
    expect(workingPeriod("2026-11-13", "year", 4)).toBe("2025-04-01");
  });
  it("compares a quarter's value with the quarter before", () => {
    const step = { type: "check" as const, changePct: 30, outsideTarget: false };
    expect(unusualReasons(metric({ period: "quarter" }), 150, 100, "2026-04-01", step, JANUARY, "1,234.5")).toEqual(["up 50.0 % on Q2 2026"]);
    expect(unusualReasons(metric({ period: "year" }), 50, 100, "2025-04-01", step, 4, "1,234.5")).toEqual(["down 50.0 % on FY 2025/26"]);
  });
  it("calls a value unusual for a big change or a missed target, and says why", () => {
    const step = { type: "check" as const, changePct: 30, outsideTarget: true };
    expect(unusualReasons(metric(), 150, 100, "2026-09-01", step, JANUARY, "1,234.5", { min: 100, max: null })).toEqual(["up 50.0 % on September 2026"]);
    expect(unusualReasons(metric(), 90, 95, "2026-09-01", step, JANUARY, "1,234.5", { min: 100, max: null })).toEqual(["below target"]);
    expect(unusualReasons(metric(), 101, 100, "2026-09-01", step, JANUARY, "1,234.5", { min: 100, max: null })).toEqual([]);
  });
  it("calls any change from 0 unusual, and a change across zero by the size of the earlier value (spec 0022)", () => {
    const step = { type: "check" as const, changePct: 30, outsideTarget: false };
    expect(unusualReasons(metric(), 1000, 0, "2026-09-01", step, JANUARY, "1,234.5")).toEqual(["up from 0 on September 2026"]);
    expect(unusualReasons(metric(), -3, 0, "2026-09-01", step, JANUARY, "1,234.5")).toEqual(["down from 0 on September 2026"]);
    expect(unusualReasons(metric(), 0, 0, "2026-09-01", step, JANUARY, "1,234.5")).toEqual([]);
    expect(unusualReasons(metric(), 10, -10, "2026-09-01", step, JANUARY, "1,234.5")).toEqual(["up 200.0 % on September 2026"]);
    expect(unusualReasons(metric(), -11, -10, "2026-09-01", step, JANUARY, "1,234.5")).toEqual([]);
    expect(unusualReasons(metric(), 5, undefined, undefined, step, JANUARY, "1,234.5")).toEqual([]);
  });
});

describe("the Tell conditions that wait for the value itself", () => {
  it("names them, and no other condition or a step without one", () => {
    expect(arrivalKind({ condition: { kind: "value_arrives" } })).toBe("value_arrives");
    expect(arrivalKind({ condition: { kind: "all_values_in" } })).toBe("all_values_in");
    expect(arrivalKind({ condition: { kind: "below", value: "1" } })).toBeNull();
    expect(arrivalKind({ condition: null })).toBeNull();
    expect(arrivalKind({})).toBeNull();
  });
  it("says them in words", () => {
    expect(stepLabel({ type: "tell", id: "a", condition: { kind: "value_arrives" }, people: [], groups: [] }, [])).toBe("Tell nobody yet when a value arrives");
    expect(stepLabel({ type: "tell", id: "a", condition: { kind: "all_values_in" }, people: [], groups: [] }, [])).toBe("Tell nobody yet when all values are in");
  });
});

describe("a Workflow step in words", () => {
  const people = [{ id: "sara", name: "Sara Lind" }, { id: "ben", name: "Ben Ito" }] as Parameters<typeof stepLabel>[1];
  it("names each kind of step as the editor shows it", () => {
    expect(stepLabel({ type: "remind", daysBefore: 1 }, people)).toBe("Remind the submitter 1 day before the due date");
    expect(stepLabel({ type: "remind", daysBefore: 3 }, people)).toBe("Remind the submitter 3 days before the due date");
    expect(stepLabel({ type: "escalate", to: "stand-in", daysAfter: 0 }, people)).toBe("On the due date, if still missing: ask the stand-in");
    expect(stepLabel({ type: "escalate", to: "owner", daysAfter: 1 }, people)).toBe("1 day after the due date, if still missing: tell the metric owner");
    expect(stepLabel({ type: "escalate", to: "owner", daysAfter: 2 }, people)).toBe("2 days after the due date, if still missing: tell the metric owner");
    expect(stepLabel({ type: "check", changePct: 20, outsideTarget: true }, people)).toBe("Unusual if it changes more than 20 % or falls outside the target");
    expect(stepLabel({ type: "check", changePct: 20, outsideTarget: false }, people)).toBe("Unusual if it changes more than 20 %");
    expect(stepLabel({ type: "approve", approvers: ["sara", "ben", "gone"] }, people)).toBe("Unusual values approved by Sara, then Ben, then someone; when nobody else can, the submitter checks it");
    expect(stepLabel({ type: "approve", approvers: ["sara", "ben"], values: "unusual" }, people)).toBe("Unusual values approved by Sara, then Ben; when nobody else can, the submitter checks it");
    expect(stepLabel({ type: "approve", approvers: ["sara", "ben"], values: "every" }, people)).toBe("Every value approved by Sara, then Ben; when nobody else can, the submitter checks it");
    expect(stepLabel({ type: "approve", approvers: ["sara"], values: "every", nobodyElse: "count" }, people)).toBe("Every value approved by Sara; when nobody else can, it counts without approval");
    expect(stepLabel({ type: "approve", approvers: [] }, people)).toBe("Approval, nobody chosen yet");
    expect(stepLabel({ type: "tell", id: "a", condition: { kind: "share_of_target", share: "80" }, people: ["sara"], groups: [3] }, people, [{ id: 3, name: "Finance" }])).toBe("Tell Sara, Finance when a value reaches 80 % of its target");
    expect(stepLabel({ type: "tell", id: "a", condition: { kind: "below", value: "10000" }, people: [], groups: [] }, people)).toBe("Tell nobody yet when a value falls below 10000");
    expect(stepLabel({ type: "tell", id: "a", condition: { kind: "at_or_above", value: "5" }, people: ["sara"], groups: [9] }, people)).toBe("Tell Sara, a Group when a value reaches 5");
    expect(stepLabel({ type: "tell", id: "a", condition: { kind: "changed_more", share: "20" }, people: ["sara"], groups: [] }, people)).toBe("Tell Sara when a value changes more than 20 % on the period before");
    expect(stepLabel({ type: "tell", id: "a", condition: { kind: "below", value: "5" }, people: [], groups: [], webhooks: ["w1"] }, people)).toBe("Tell 1 Webhook when a value falls below 5");
    expect(stepLabel({ type: "tell", id: "a", condition: { kind: "below", value: "5" }, people: ["sara"], groups: [], webhooks: ["w1", "w2"] }, people)).toBe("Tell Sara, 2 Webhooks when a value falls below 5");
    expect(stepLabel({ type: "publish", lock: true }, people)).toBe("Publish and lock the period");
    expect(stepLabel({ type: "publish", lock: false }, people)).toBe("Publish");
    const item = { type: "checklist" as const, id: "item-one-aaaa", text: "Invoices must be in by Friday." };
    expect(stepLabel({ ...item, kind: "info", day: 1, people: ["sara"], groups: [3, 9] }, people, [{ id: 3, name: "Finance" }])).toBe("1 working day after the period: tell Sara, Finance, a Group “Invoices must be in by Friday.”");
    expect(stepLabel({ ...item, kind: "info", day: 3, people: [], groups: [] }, people)).toBe("3 working days after the period: tell the people chosen “Invoices must be in by Friday.”");
    expect(stepLabel({ ...item, text: "x".repeat(80), kind: "info", day: 2, people: ["sara"], groups: [] }, people)).toBe(`2 working days after the period: tell Sara “${"x".repeat(60)}…”`);
    expect(stepLabel({ ...item, text: "", kind: "info", day: 2, people: ["sara"], groups: [] }, people)).toBe("2 working days after the period: tell Sara a checklist item");
    expect(stepLabel({ ...item, kind: "tick", assignee: "sara", dueWorkingDays: 1 }, people)).toBe("1 working day after the period: Sara ticks off “Invoices must be in by Friday.”");
    expect(stepLabel({ ...item, kind: "tick", assignee: null, dueWorkingDays: 3 }, people)).toBe("3 working days after the period: nobody yet ticks off “Invoices must be in by Friday.”");
    expect(stepLabel({ ...item, kind: "tick", assignee: "sara", dueWorkingDays: 0 }, people)).toBe("At the end of the period: Sara ticks off “Invoices must be in by Friday.”");
    expect(stepLabel({ type: "send_snapshot", id: "snap-one-aaaa", dashboardId: 1, people: [], groups: [] }, people)).toBe("When everything is in, send the period's Closing Snapshot of a dashboard to nobody yet");
    const send = { type: "send_snapshot" as const, id: "snap-one-aaaa", dashboardId: 7, people: ["ben", "gone"], groups: [2, 9] };
    expect(stepLabel(send, people, [{ id: 2, name: "Board" }], [{ id: 7, name: "Board KPIs" }])).toBe("When everything is in, send the period's Closing Snapshot of Board KPIs to Ben, someone, Board, a Group");
    expect(stepLabel({ ...send, people: ["ben"], groups: [], when: { weekday: 1, time: "08:00" }, sendAnyway: 5 }, people)).toBe("On Monday at 08:00, once everything is in, send the period's Closing Snapshot of a dashboard to Ben; with something missing, on working day 5 after the period");
    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    days.forEach((day, i) => expect(stepLabel({ ...send, when: { weekday: i + 1, time: "08:00" } }, people)).toContain(`On ${day} at 08:00,`));
    expect(stepLabel(send, people, [], [{ id: 1, name: "Other" }, { id: 7, name: "Board KPIs" }])).toContain("Snapshot of Board KPIs to");
    expect(Object.keys(STEP_TITLE)).toEqual(["remind", "escalate", "check", "approve", "tell", "publish", "checklist", "send_snapshot", "call_webhook"]);
  });
  it("adds no working days for none", () => {
    expect(addWorkingDays("2026-10-30", 0)).toBe("2026-10-30");
    expect(dueDate("2026-10-01", "month", { dueWorkingDays: -2, steps: [] })).toBe("2026-10-31");
  });
  it("says why a value is unusual, from 0 and against the target", () => {
    const check = { type: "check" as const, changePct: 10, outsideTarget: true };
    expect(unusualReasons(metric(), -3, 0, "2026-01-01", check, JANUARY, "1,234.5", { min: 0, max: 10 })).toEqual(["down from 0 on January 2026", "below target"]);
    expect(unusualReasons(metric(), 0, 0, "2026-01-01", check, JANUARY, "1,234.5", { min: null, max: -1 })).toEqual(["above target"]);
    expect(unusualReasons(metric(), 5, 0, "2026-01-01", { ...check, outsideTarget: false }, JANUARY, "1,234.5", { min: 10, max: null })).toEqual(["up from 0 on January 2026"]);
  });
  it("calls a value on the target's bound within it", () => {
    const check = { type: "check" as const, changePct: 10, outsideTarget: true };
    expect(unusualReasons(metric(), 10, 10, "2026-01-01", check, JANUARY, "1,234.5", { min: 10, max: 10 })).toEqual([]);
    expect(unusualReasons(metric(), 10, 10, "2026-01-01", check, JANUARY, "1,234.5", { min: null, max: 9 })).toEqual(["above target"]);
  });
});

describe("a Rating and the Unusual Value check (spec 0122)", () => {
  it("finds nothing unusual in a Rating's Steps or in Not applicable (-1), whatever the check says", () => {
    const rating = { ...metric({ period: "week" }), kind: "rating" } as never;
    const check = { type: "check" as const, changePct: 10, outsideTarget: true };
    expect(unusualReasons(rating, -1, 3, "2027-01-04", check, JANUARY, { decimal: ".", thousands: "," } as never, { min: 2, max: null })).toEqual([]);
    expect(unusualReasons(metric({ period: "week" }), -1, 3, "2027-01-04", check, JANUARY, { decimal: ".", thousands: "," } as never, { min: 2, max: null })).not.toEqual([]);
  });
});

describe("the default Due Date of a new Workflow", () => {
  const on = (day: number) => ({ hour: 13, days: { kind: "chosen_weekdays" as const, days: [day] } });
  it("is after the first ask that follows the period, whatever weekday that is", () => {
    expect(defaultDueWorkingDays(on(1), "week")).toBe(2);
    // A week ends on Sunday: asked on Tuesday, due on Wednesday.
    expect(defaultDueWorkingDays(on(2), "week")).toBe(3);
    expect(defaultDueWorkingDays(on(5), "week")).toBe(6);
  });
  it("covers every weekday a month can end on, and no schedule asks every day", () => {
    expect(defaultDueWorkingDays(on(2), "month")).toBe(6);
    expect(defaultDueWorkingDays(undefined, "day")).toBe(2);
  });
  it("counts an every-n-days schedule from its own start, and gives none for a schedule that never asks", () => {
    expect(defaultDueWorkingDays({ hour: 13, days: { kind: "every_n_days", n: 3, from: "2026-01-05" } }, "week")).toBeGreaterThan(0);
    expect(defaultDueWorkingDays({ hour: 13, days: { kind: "chosen_weekdays", days: [] } }, "week")).toBe(0);
  });
  it("never puts a Due Date before the ask, for each of the coming weeks", () => {
    for (let day = 1; day <= 7; day++) {
      const n = defaultDueWorkingDays(on(day), "week");
      const end = "2026-12-27";
      expect(addWorkingDays(end, n) > addDaysTo(end, day)).toBe(true);
    }
  });
});

describe("a Call a Webhook step", () => {
  it("calls working days after the period's end, or around the due date", () => {
    // Friday 30 Oct 2026; due 3 working days later, Wednesday 4 Nov.
    expect(callMoment({ from: "period_end", day: 2 }, "2026-10-30", 3)).toBe("2026-11-03");
    expect(callMoment({ from: "due", day: 0 }, "2026-10-30", 3)).toBe("2026-11-04");
    expect(callMoment({ from: "due", day: -4 }, "2026-10-30", 3)).toBe("2026-10-29"); // over a weekend, backwards
    expect(callMoment({ from: "due", day: 1 }, "2026-10-30", -2)).toBe("2026-11-02"); // never due before the end
  });
  it("says when in words", () => {
    expect(callWords({ from: "period_end", day: 0 })).toBe("When the period ends");
    expect(callWords({ from: "period_end", day: 2 })).toBe("2 working days after the period ends");
    expect(callWords({ from: "due", day: 0 })).toBe("On the due date");
    expect(callWords({ from: "due", day: -1 })).toBe("1 working day before the due date");
    expect(callWords({ from: "due", day: 1 })).toBe("1 working day after the due date");
  });
  it("labels the step with how many Webhooks it calls and its name", () => {
    const label = (more: object) => stepLabel({ type: "call_webhook", from: "due", day: 0, ...more } as never, [], []);
    expect(label({})).toBe("On the due date: call a Webhook");
    expect(label({ webhooks: [] })).toBe("On the due date: call no Webhook yet");
    expect(label({ webhooks: [1], name: "Sync" })).toBe("On the due date: call 1 Webhook (Sync)");
    expect(label({ webhooks: [1, 2] })).toBe("On the due date: call 2 Webhooks");
  });
});
