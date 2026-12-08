// A Workflow's Stand-ins (spec 0094; GLOSSARY: Stand-in) when a Metric is attached to it: who does not see the Metric is
// no Stand-in of it any more. Its own module, so creating a Metric can ask it without importing the Workflow operations.
import { visibleMetricIdsStrict } from "./access";
import type { Actor } from "./actor";
import { db } from "./db";
import type { WorkflowConfig } from "./types";
import { ensureBaseline, recordVersion } from "./versions";
import { openWorkflowRow, sealedWorkflowConfig } from "./workflow-rows";
import { getMetrics } from "./workspace-data";

/** Removes the Stand-ins of the Workflow who do not see the Metric just attached to it, as a Version of the Workflow. For
 * the core, after the caller has checked that the actor may attach it. It returns and says nothing about who they are, and
 * never fails the attaching: who may take an Approval is checked again when it moves. */
export async function dropBlindStandIns(actor: Actor, metricId: number, workflowId: number): Promise<void> {
  const ws = actor.workspaceId;
  try {
    // Written only onto the row as read, so an edit meanwhile is never overwritten; read again then.
    for (let tries = 0; tries < 3; tries++) {
      const { data, error } = await db().from("workflows").select("id, config, updated_at").eq("id", workflowId).eq("workspace_id", ws).maybeSingle();
      if (error) throw new Error("The Workflow could not be read.", { cause: error });
      const wf = await openWorkflowRow(ws, data);
      const config = wf?.config as WorkflowConfig | undefined;
      const named = Object.entries(config?.steps.find((s) => s.type === "approve")?.standIns ?? {});
      if (!wf || !config || !named.length) return;
      const metrics = await getMetrics(ws);
      const kept: [string, string][] = [];
      for (const [approver, who] of named) if ((await visibleMetricIdsStrict(ws, who, metrics)).has(metricId)) kept.push([approver, who]);
      if (kept.length === named.length) return;
      const steps = config.steps.map((s) => {
        if (s.type !== "approve") return s;
        const rest = { ...s };
        delete rest.standIns;
        return kept.length ? { ...rest, standIns: Object.fromEntries(kept) } : rest;
      });
      await ensureBaseline("workflow", workflowId, actor.personId);
      const { data: done, error: failed } = await db().from("workflows").update({ config: await sealedWorkflowConfig(ws, workflowId, { ...config, steps }), updated_at: new Date().toISOString() })
        .eq("id", workflowId).eq("workspace_id", ws).eq("updated_at", wf.updated_at as string).select("id");
      if (failed) throw new Error("The Workflow could not be written.", { cause: failed });
      if (!done?.length) continue;
      await recordVersion("workflow", workflowId, actor.personId, { message: "Left out Stand-ins who do not see a Metric added to it" });
      return;
    }
  } catch (e) {
    console.error("The Stand-ins could not be checked for an attached Metric:", e);
  }
}
