// A Starter Kit's Metric joins the Kit's Workflow once a Feed provides it (GLOSSARY: Pack, Workflow, Feed, Metric). A
// Set up leaves a number nobody provides off its Workflow, so that nobody is asked and nothing waits; newly
// connecting a Feed is when it gets one, and the person is told, before where a screen asks them to confirm.
// Security: nothing is allowed here that the person could not do on the Metric's page. It goes through
// setMetricWorkflow with all its checks, only for the Metric's owner onto a Workflow they own, and never for a key, neither the key itself nor the Actor made
// from one (`viaKey`): changing which Workflow a Metric follows takes workflows:people, which these calls do not check.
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

type Candidate = Pick<Metric, "id" | "owner_id" | "formula" | "period"> & { workflow_id?: number | null };
type Flow = { id: number; name: string };

/** Only the Metric's owner in the app, for a Metric that takes values and follows no Workflow. */
const mayJoin = (actor: Actor, m: Candidate) => !actor.key && !actor.viaKey && m.owner_id === actor.personId && !m.formula && !m.workflow_id;

/** The Workflow of its Starter Kit that sends a Snapshot and that this Metric belongs on: of its line, else of the
 * whole Kit. Null when no Kit made the Metric, or its Workflow is not one for it. `taken` holds the period a preview
 * already promised to a Workflow. */
async function kitWorkflow(actor: Actor, m: Candidate, taken?: Map<number, string>): Promise<Flow | null> {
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
  const promised = taken?.get(Number(id));
  if ((promised && promised !== m.period) || there.some((x) => !x.formula && !x.archived_at && x.period !== m.period)) return null;
  return { id: Number(id), name: String(flow!.name) };
}

/** Puts a Metric a Feed now provides on its Starter Kit's Workflow and returns the Workflow's name, else null. The Feed
 * is connected by then, so a refusal (an Approver who may not see it, a Kit that is closed) leaves the Metric as it is
 * and fails nothing. */
export async function joinKitWorkflow(actor: Actor, m: Candidate): Promise<string | null> {
  if (!mayJoin(actor, m)) return null;
  try {
    const flow = await kitWorkflow(actor, m);
    if (flow) await setMetricWorkflow(actor, m.id, flow.id, { from: null });
    return flow?.name ?? null;
  } catch (error) {
    console.warn("A Metric did not join its Starter Kit's Workflow.", error instanceof Error ? error.name : "");
    return null;
  }
}

async function candidates(actor: Actor, ids: number[]): Promise<Candidate[]> {
  if (actor.key || actor.viaKey || !ids.length) return [];
  const rows = read(await db().from("metrics").select("id, owner_id, formula, workflow_id, period").eq("workspace_id", actor.workspaceId).in("id", ids)) as Candidate[];
  return ids.flatMap((id) => rows.find((r) => Number(r.id) === id) ?? []);
}

/** `joinKitWorkflow` for several Metrics, for a caller that joins only once all its steps have succeeded (with
 * `addFeedToMetric(…, { join: false })`). Returns the names of the Workflows joined, each once. */
export async function joinKitWorkflows(actor: Actor, metricIds: number[]): Promise<string[]> {
  const names = new Set<string>();
  try {
    for (const m of await candidates(actor, metricIds)) {
      const name = await joinKitWorkflow(actor, m);
      if (name) names.add(name);
    }
  } catch (error) {
    console.warn("Metrics did not join their Starter Kit's Workflow.", error instanceof Error ? error.name : "");
  }
  return [...names];
}

/** What connecting a Feed to these Metrics would do, writing nothing: by Metric id, the name of the Workflow it would
 * join. Only Workflows the person owns are named. */
export async function kitWorkflowsToJoin(actor: Actor, metricIds: number[]): Promise<Map<number, string>> {
  const joins = new Map<number, string>();
  const taken = new Map<number, string>();
  for (const m of await candidates(actor, metricIds)) {
    if (!mayJoin(actor, m)) continue;
    try {
      const flow = await kitWorkflow(actor, m, taken);
      if (!flow) continue;
      await setMetricWorkflow(actor, m.id, flow.id, { from: null, dryRun: true });
      joins.set(Number(m.id), flow.name);
      taken.set(flow.id, m.period);
    } catch {
      // It would be refused, so the Metric joins nothing.
    }
  }
  return joins;
}
