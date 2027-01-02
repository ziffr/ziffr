// A Workflow's Approval (GLOSSARY: Approval) as a Metric's Settings tab reads it. Pure, for server and client.
import type { WorkflowConfig } from "@ziffr/core/types";

/** Who approves, and whether every value or only unusual ones; no scope where nobody is named. */
export function approvalOf(config: WorkflowConfig | undefined): { scope: "every" | "unusual" | null; approvers: string[] } {
  const step = config?.steps.find((s) => s.type === "approve");
  const approvers = step?.type === "approve" ? step.approvers : [];
  return { scope: step?.type === "approve" && approvers.length ? (step.values === "every" ? "every" : "unusual") : null, approvers };
}
