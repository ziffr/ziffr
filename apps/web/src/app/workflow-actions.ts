"use server";
// Workflows (GLOSSARY: Workflow, Stand-in, Away, Approval, Self-check, Lock): thin calls into the core (@ziffr/core/workflows).
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { inDemoVisit } from "@/lib/demo-visit-action";
import { demoTextForVisit } from "@ziffr/core/demo-text";
import * as wf from "@ziffr/core/workflows";
import { refuseInDemo } from "@ziffr/core/demo";
import * as rhythm from "@ziffr/core/schedule-rhythm";
import * as webhookStart from "@ziffr/core/workflow-webhook-start";
import * as questions from "@ziffr/core/questions";
import * as sendStatus from "@ziffr/core/snapshot-status";
import { decideHeldValues } from "@ziffr/core/held-approvals";
import type { WorkflowConfig } from "@ziffr/core/types";

const done = () => revalidatePath("/", "layout");

/** Saves a Workflow; returns its id. */
export async function saveWorkflow(id: number | null, name: string, config: WorkflowConfig) {
  return attempt(async () => {
    const saved = await wf.saveWorkflow(await currentActor(), id === null ? null : Number(id), String(name ?? ""), config);
    done();
    return saved;
  });
}

/** Sets which Workspace Webhooks may start a Workflow (spec 0149). Owners and Admins; the core checks. */
export async function setWorkflowStartWebhooks(id: number, webhookIds: string[]) {
  return attempt(async () => {
    await webhookStart.setWorkflowStartWebhooks(await currentActor(), Number(id), webhookIds);
    done();
  });
}

/** Duplicates a Workflow the person owns; returns the copy's id. */
export async function duplicateWorkflow(id: number) {
  return attempt(async () => {
    const copy = await wf.duplicateWorkflow(await currentActor(), Number(id));
    done();
    return copy;
  });
}

/** Deletes a Workflow. */
export async function deleteWorkflow(id: number) {
  return attempt(async () => {
    const actor = await currentActor();
    // Asked here so the demo's own sentence wins over the core's "a number is waiting".
    refuseInDemo(actor);
    await wf.deleteWorkflow(actor, Number(id));
    done();
  });
}

/** A metric's owner decides which workflow its values take. */
export async function setMetricWorkflow(metricId: number, workflowId: number | null) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await wf.setMetricWorkflow(actor, Number(metricId), workflowId === null ? null : Number(workflowId));
    done();
  });
}

/** The demo: runs its Workflows as of a day you pick, to try what the clock does. */
export async function runWorkflowsNow(asOf: string) {
  // In the demo its Prompts, reminders and escalations go to the Outbox; the whole demo takes one run a minute (spec 0051).
  return attempt(() => inDemoVisit("workflow-actions:runWorkflowsNow", async () => {
    const log = await wf.runWorkflowsAsOf(await currentActor(), String(asOf));
    done();
    return log;
  }, { workflowRun: true }));
}

/** A real workspace: runs today's steps now, once (spec 0005), or one Workflow's own run (spec 0035). Null when today ran already. */
export async function runTodayNow(workflowId?: number) {
  return attempt(async () => {
    const counts = await wf.runTodayNow(await currentActor(), workflowId === undefined ? undefined : Number(workflowId));
    done();
    return counts;
  });
}

/** The approver approves a value. */
export async function approveValue(actionId: number) {
  return attempt(() => inDemoVisit("workflow-actions:approveValue", async () => {
    const r = await wf.approveValue(await currentActor(), Number(actionId));
    done();
    return r;
  }));
}

/** Approves or rejects the held values (outside the Allowed range) a person was shown, in one press; the core decides each one again and reports the ones it left. */
export async function decideHeldGroup(actionIds: number[], decision: "approve" | "reject", note: string) {
  return attempt(() => inDemoVisit("workflow-actions:decideHeldGroup", async (visiting) => {
    if (decision !== "approve" && decision !== "reject") throw new Error("Choose approve or reject.");
    const r = await decideHeldValues(await currentActor(), actionIds, decision, demoTextForVisit(visiting, String(note ?? ""), "message"));
    done();
    return r;
  }));
}

/** The submitter confirms their own value in a Self-check. */
export async function confirmOwnValue(actionId: number) {
  return attempt(() => inDemoVisit("workflow-actions:confirmOwnValue", async () => {
    const r = await wf.confirmOwnValue(await currentActor(), Number(actionId));
    done();
    return r;
  }));
}

/** The submitter corrects their own value in a Self-check. */
export async function correctOwnValue(actionId: number, value: number) {
  return attempt(() => inDemoVisit("workflow-actions:correctOwnValue", async () => {
    const r = await wf.correctOwnValue(await currentActor(), Number(actionId), Number(value));
    done();
    return r;
  }));
}

/** The approver sends a value back. */
export async function sendValueBack(actionId: number, comment: string) {
  return attempt(() => inDemoVisit("workflow-actions:sendValueBack", async (visiting) => {
    // The core requires the note and cuts it at 1000 characters; only the type of browser input is checked here.
    if (typeof comment !== "string") throw new Error("Say what they should check.");
    await wf.sendValueBack(await currentActor(), Number(actionId), demoTextForVisit(visiting, String(comment ?? ""), "message"));
    done();
  }));
}

/** Someone on the Thread (the approver on an Approval) proposes a corrected value instead of approving: a Correction in the Thread (the Metric's owner accepts it, and it goes through approval again). */
export async function proposeValueCorrection(actionId: number, value: number, why: string) {
  return attempt(() => inDemoVisit("workflow-actions:proposeValueCorrection", async (visiting) => {
    const n = typeof value === "number" ? value : NaN;
    if (!Number.isFinite(n)) throw new Error("Enter the corrected value as a number.");
    await questions.reply(await currentActor(), Number(actionId), demoTextForVisit(visiting, String(why ?? ""), "message").slice(0, 1000), n);
    done();
  }));
}

/** The Metric owner locks or unlocks a period. */
export async function lockPeriod(metricId: number, period: string, lock: boolean, reason?: string) {
  return attempt(() => inDemoVisit("workflow-actions:lockPeriod", async (visiting) => {
    await wf.lockPeriod(await currentActor(), Number(metricId), String(period), Boolean(lock), reason === undefined ? undefined : demoTextForVisit(visiting, String(reason), "message"));
    done();
  }));
}

/** The Workflow's owner closes a period. */
export async function closeWorkflowPeriod(workflowId: number, asOf: string) {
  return attempt(() => inDemoVisit("workflow-actions:closeWorkflowPeriod", async () => {
    const n = await wf.closeWorkflowPeriod(await currentActor(), Number(workflowId), String(asOf));
    done();
    return n;
  }));
}

/** The metric owner chooses who stands in for each submitter. */
export async function setStandIn(metricId: number, submitterId: string, standInId: string | null) {
  return attempt(() => inDemoVisit("workflow-actions:setStandIn", async () => {
    await wf.setStandIn(await currentActor(), Number(metricId), String(submitterId), standInId === null ? null : String(standInId));
    done();
  }));
}

/** People set their own away dates; owners and admins can set anyone's. null clears them. */
export async function setAway(userId: string, starts: string | null, ends: string | null) {
  return attempt(() => inDemoVisit("workflow-actions:setAway", async () => {
    await wf.setAway(await currentActor(), String(userId), starts, ends);
    done();
  }));
}

/** Closes a period and sends its Snapshot now, whatever is missing: the Workflow's owner only, once a period. */
export async function sendSnapshotNow(workflowId: number, period: string) {
  return attempt(async () => {
    await sendStatus.sendSnapshotNow(await currentActor(), Number(workflowId), String(period));
    done();
  });
}

/** Reminds whoever a period's Snapshot still waits for; returns how many were reminded. The Workflow's owner only. */
export async function remindMissing(workflowId: number, period: string) {
  return attempt(async () => {
    const n = await sendStatus.remindMissing(await currentActor(), Number(workflowId), String(period));
    done();
    return n;
  });
}

/** "Use a separate one" on a Metric's Settings tab: copies the shared Workflow and moves this Metric to the copy. The
 * core checks that the person may do both. */
export async function separateWorkflow(metricId: number, workflowId: number, confirmed = false) {
  return attempt(async () => {
    const actor = await currentActor();
    // Before the core, which may answer with a confirmation without writing anything.
    refuseInDemo(actor);
    const result = await rhythm.separateMetricWorkflow(actor, Number(metricId), Number(workflowId), confirmed === true);
    if (!result.confirm.length) done();
    return result;
  });
}

/** "Someone approves it first" (an Approver) or "published straight away" (null) for one Metric; the core checks who may. */
export async function setMetricApproval(metricId: number, approver: string | null, opts: { every?: boolean; confirmed?: boolean } = {}) {
  return attempt(async () => {
    const result = await rhythm.setMetricApproval(await currentActor(), Number(metricId), approver, { every: opts?.every === true, confirmed: opts?.confirmed === true });
    if (!result.confirm.length) done();
    return result;
  });
}
