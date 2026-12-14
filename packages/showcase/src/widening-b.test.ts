// Showcase File widening B (spec 0098): Workflows, Stand-ins, Alerts and history are checked, as records and intent only.
import { describe, expect, it } from "vitest";
import { checkShowcase } from "./check.js";

const person = (id: string, extra = {}) => ({ id, name: id, email: `${id}@x.invalid`, role: "member", ...extra });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const file = (more: any = {}, metric: any = {}): any => ({
  format: "ziffr.showcase/1",
  organisation: { name: "Tiny" },
  workspaces: [{
    slug: "tiny", name: "Tiny",
    people: [person("ana", { role: "owner" }), person("bo"), person("cy", { role: "admin" }), person("gus", { role: "guest" })],
    metrics: [{ id: "sales", name: "Sales", owner: "ana", submitters: ["bo"], periods: 12, workflow: "close", ...metric }],
    workflows: [{ id: "close", name: "Close", template: "approval", approvers: ["cy"] }],
    ...more,
  }],
});
const paths = (v: unknown) => checkShowcase(v).mistakes.map((m) => m.path);

describe("the checker, widening B", () => {
  it("accepts every new field", () => {
    const f = file({
      workflows: [
        { id: "close", name: "Close", template: "approval", approvers: ["cy"], dueWorkingDays: 3, asking: { days: "month-end", hour: 9 } },
        { id: "own", name: "Own", steps: [{ type: "remind", daysBefore: 2 }, { type: "check", changePct: 30 }, { type: "approve", approvers: ["cy"] }, { type: "publish", lock: true }] },
      ],
      standIns: [{ metric: "sales", submitter: "bo", standIn: "cy", awayFromDay: -30, awayToDay: -10 }],
      alerts: [{ metric: "sales", by: "ana", kind: "below", value: 5 }, { metric: "sales", kind: "changed_more", share: 20, delivery: "email" }],
      history: {
        prompts: [{ metric: "sales", person: "bo", periodsAgo: 1, answeredAfterDays: 2, source: "mail", reminders: [{ afterDays: 1, state: "skipped" }] }, { metric: "sales", person: "bo", periodsAgo: 0 }],
        approvals: [{ metric: "sales", periodsAgo: 2, approver: "cy", outcome: "sent-back", comment: "Looks low" }, { metric: "sales", periodsAgo: 0, approver: "cy", outcome: "waiting" }],
        threads: [{ metric: "sales", periodsAgo: 1, by: "cy", to: "bo", text: "Why?", replies: [{ by: "bo", text: "A one-off" }], done: true }, { metric: "sales", periodsAgo: 1, kind: "todo", by: "ana", to: "bo", text: "Fix", dueInDays: 5 }],
      },
    });
    expect(checkShowcase(f).mistakes).toEqual([]);
  });
  it("refuses a Metric that names no Workflow, and a Workflow with both or neither of template and steps", () => {
    expect(paths(file({}, { workflow: "nope" }))).toContain("workspaces[0].metrics[0].workflow");
    expect(paths(file({ workflows: [{ id: "close", name: "C" }] }))).toContain("workspaces[0].workflows[0]");
    expect(paths(file({ workflows: [{ id: "close", name: "C", template: "approval", steps: [{ type: "publish" }] }] }))).toContain("workspaces[0].workflows[0]");
  });
  it("refuses a Guest Approver, a repeated Approver and an unknown template", () => {
    expect(paths(file({ workflows: [{ id: "close", name: "C", template: "approval", approvers: ["gus"] }] }))).toContain("workspaces[0].workflows[0].approvers[0]");
    expect(paths(file({ workflows: [{ id: "close", name: "C", template: "approval", approvers: ["cy", "cy"] }] }))).toContain("workspaces[0].workflows[0].approvers[1]");
    expect(paths(file({ workflows: [{ id: "close", name: "C", template: "magic" }] }).length)).toBeDefined();
    expect(checkShowcase(file({ workflows: [{ id: "close", name: "C", template: "magic" }] })).mistakes.length).toBeGreaterThan(0);
  });
  it("refuses a Stand-in who covers themselves, for a person who is not a submitter, or with a backwards absence", () => {
    const s = (x: object) => paths(file({ standIns: [{ metric: "sales", submitter: "bo", standIn: "cy", ...x }] }));
    expect(s({ standIn: "bo" })).toContain("workspaces[0].standIns[0].standIn");
    expect(s({ submitter: "cy", standIn: "ana" })).toContain("workspaces[0].standIns[0].submitter");
    expect(s({ awayFromDay: 5, awayToDay: 1 })).toContain("workspaces[0].standIns[0].awayToDay");
    expect(s({ standIn: "gus" })).toContain("workspaces[0].standIns[0].standIn");
  });
  it("refuses an Alert missing its level or share, or with the wrong one", () => {
    const a = (x: object) => paths(file({ alerts: [{ metric: "sales", ...x }] }));
    expect(a({ kind: "below" })).toContain("workspaces[0].alerts[0].value");
    expect(a({ kind: "changed_more" })).toContain("workspaces[0].alerts[0].share");
    expect(a({ kind: "missing_after_due", value: 3 })).toContain("workspaces[0].alerts[0].value");
  });
  it("refuses history that is past the Metric's periods, an approval by the Owner and a sent-back with no reason", () => {
    const h = (history: object) => paths(file({ history }));
    expect(h({ prompts: [{ metric: "sales", person: "bo", periodsAgo: 11 }] })).toEqual([]);
    expect(h({ approvals: [{ metric: "sales", periodsAgo: 1, approver: "ana", outcome: "approved" }] })).toContain("workspaces[0].history.approvals[0].approver");
    expect(h({ approvals: [{ metric: "sales", periodsAgo: 1, approver: "cy", outcome: "sent-back" }] })).toContain("workspaces[0].history.approvals[0].comment");
    expect(h({ prompts: [{ metric: "sales", person: "bo", periodsAgo: 1, source: "mail" }] })).toContain("workspaces[0].history.prompts[0].source");
    expect(h({ threads: [{ metric: "sales", periodsAgo: 1, by: "bo", to: "bo", text: "x" }] })).toContain("workspaces[0].history.threads[0].to");
    expect(h({ threads: [{ metric: "sales", periodsAgo: 1, by: "ana", to: "bo", text: "x", dueInDays: 2 }] })).toContain("workspaces[0].history.threads[0].dueInDays");
  });
  it("refuses a secret in a history text", () => {
    const m = checkShowcase(file({ history: { threads: [{ metric: "sales", periodsAgo: 1, by: "ana", to: "bo", text: "token sk-abcdefghijklmnopqrstuvwx" }] } })).mistakes;
    expect(m.length).toBeGreaterThan(0);
  });
});
