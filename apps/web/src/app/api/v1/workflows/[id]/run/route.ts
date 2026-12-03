// POST /api/v1/workflows/{id}/run (ticket #1730; GLOSSARY: Workflow, Asking Schedule): runs a Workflow now, which SENDS Prompts,
// reminders and escalations to people. Scope workflows:run, only a program's own Access Key (sensitiveRoute refuses a call
// from an assistant) whose creator is an Owner or Admin and owns the Workflow. Once a day: the schedule's claim is shared.
import { runWorkflowNowWithKey } from "@ziffr/core/api-workflows";
import { json, sensitiveRoute } from "@/lib/api";
import { idParam, WorkflowRun } from "../../../schemas";

type Ctx = { params: Promise<{ id: string }> };

/** Runs it now: 200 with what was sent, or `ran: false` when today's run was done already. */
export const POST = sensitiveRoute("workflows:run", async (actor, _req, ctx: Ctx) => {
  const id = idParam.parse((await ctx.params).id);
  return json(WorkflowRun.parse(await runWorkflowNowWithKey(actor, id)));
});
