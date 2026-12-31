// What a new Workflow (GLOSSARY: Workflow) and a newly added step start with.
import type { WorkflowConfig, WorkflowStep } from "@ziffr/core/types";

/** The step each kind starts as; Tell, Checklist Item, Send Snapshot and Call a Webhook need an id of their own and are made where added. */
export const NEW_STEP: Record<Exclude<WorkflowStep["type"], "tell" | "checklist" | "send_snapshot" | "call_webhook">, WorkflowStep> = {
  remind: { type: "remind", daysBefore: 2 },
  escalate: { type: "escalate", to: "stand-in", daysAfter: 0 },
  check: { type: "check", changePct: 30, outsideTarget: true },
  approve: { type: "approve", approvers: [], values: "unusual", nobodyElse: "self-check" },
  publish: { type: "publish", lock: true },
};

/** The rule of a new Workflow. */
export const BLANK: WorkflowConfig = { dueWorkingDays: 3, steps: [NEW_STEP.remind, NEW_STEP.escalate, NEW_STEP.check, NEW_STEP.approve, NEW_STEP.publish] };
