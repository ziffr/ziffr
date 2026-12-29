// A Starter Kit's Metric joins the Kit's Workflow once a Feed provides it (GLOSSARY: Pack, Workflow, Feed, Metric). A
// Set up leaves a number nobody provides off its Workflow, so that nobody is asked and nothing waits; connecting a
// Feed is when it gets one.
// Security: nothing is allowed here that the person could not do on the Metric's page. It goes through
// setMetricWorkflow with all its checks, only for the Metric's owner onto a Workflow they own, and never for a key.
import { db } from "./db";
import type { Actor } from "./actor";
import { takesKitPeriod } from "./checklist-rules";
import type { Metric, WorkflowConfig } from "./types";
import { openWorkflowRows } from "./workflow-rows";
import { setMetricWorkflow } from "./workflows";

type Item = { setup_id: number; line_id: number | null; object_id: number };

const read = <T>({ data, error }: { data: T | null; error: unknown }): T => {
  if (error || data === null) throw new Error("The Starter Kit's record could not be read.");
  return data;
};

/** The Workflow of its Starter Kit that sends a Snapshot and that this Metric belongs on: of its line, else of the
 * whole Kit. Null when no Kit made the Metric, or its Workflow is not one for it. */
async function kitWorkflow(actor: Actor, m: Metric): Promise<number | null> {
  const ws = actor.workspaceId;
  const items = () => db().from("pack_setup_items").select("setup_id, line_id, object_id").eq("workspace_id", ws);
  const [own] = read(await items().eq("kind", "metric").eq("object_id", m.id).limit(1)) as Item[];
  if (!own) return null;
  const [setup] = read(await db().from("pack_setups").select("install_id").eq("workspace_id", ws).eq("id", own.setup_id));
  if (!setup) return null;
  const setups = read(await db().from("pack_setups").select("id").eq("workspace_id", ws).eq("install_id", setup.install_id));
  const made = read(await items().eq("kind", "workflow").in("setup_id", setups.map((s) => s.id)).order("id")) as Item[];
  const ofLine = own.line_id === null ? undefined : made.find((w) => w.line_id === own.line_id);
  const id = (ofLine ?? made.find((w) => w.line_id === null))?.object_id;
  if (id === undefined) return null;
  const rows = read(await db().from("workflows").select("id, name, config").eq("workspace_id", ws).eq("owner_id", actor.personId).eq("id", id));
  const [flow] = await openWorkflowRows(ws, rows);
  const steps = (flow?.config as WorkflowConfig | undefined)?.steps;
  if (!steps?.some((s) => s.type === "send_snapshot") || !takesKitPeriod(steps, m.period)) return null;
  // One period only, or the steps would wait.
  const there = read(await db().from("metrics").select("period, formula, archived_at").eq("workspace_id", ws).eq("workflow_id", id));
  return there.some((x) => !x.formula && !x.archived_at && x.period !== m.period) ? null : Number(id);
}

/** Puts a Metric a Feed now provides on its Starter Kit's Workflow. The Feed is connected by then, so a refusal (an
 * Approver who may not see it, a Kit that is closed) leaves the Metric as it is and fails nothing. */
export async function joinKitWorkflow(actor: Actor, m: Metric): Promise<void> {
  const follows = (m as Metric & { workflow_id?: number | null }).workflow_id;
  if (actor.key || m.owner_id !== actor.personId || m.formula || follows) return;
  try {
    const workflow = await kitWorkflow(actor, m);
    if (workflow !== null) await setMetricWorkflow(actor, m.id, workflow, { from: null });
  } catch (error) {
    console.warn("A Metric did not join its Starter Kit's Workflow.", error instanceof Error ? error.name : "");
  }
}
