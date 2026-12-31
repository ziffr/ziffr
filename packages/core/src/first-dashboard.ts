// The last chapter of First Steps (spec 0151; GLOSSARY: First Steps, Dashboard, Widget): a first Dashboard of one's own,
// with the person's numbers drawn the way they pick. Only Metrics they own or send, and see, are ever on it.
import { visibleToActor } from "./access";
import { assertCan, Forbidden, type Actor } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { setGuidePerson } from "./setup-guide";
import { getMetrics } from "./workspace-data";
import { DEMO_WORKSPACE_ID } from "./team";

/** The ways of showing a number that are offered first; each is a Widget type of its own. */
export const FIRST_LOOKS = ["big-number", "line", "bars"] as const;
/** One of the offered looks. */
export type FirstLook = (typeof FIRST_LOOKS)[number];

const MOST = 6;

/** The person's own numbers, those they own or send and may see, oldest first and at most six. */
export async function firstDashboardMetrics(actor: Actor): Promise<number[]> {
  if (actor.key) throw new Forbidden();
  const [owned, sent] = await Promise.all([
    db().from("metrics").select("id").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId).is("archived_at", null).is("hierarchy_item_id", null),
    db().from("tokens").select("metric_id, metrics!inner(archived_at)").eq("workspace_id", actor.workspaceId).eq("submitter_id", actor.personId).is("stands_in_for", null).is("metrics.archived_at", null),
  ]);
  if (owned.error || sent.error) throw new Error("Your numbers could not be read.");
  const ids = [...new Set([...owned.data.map((m) => Number(m.id)), ...sent.data.map((t) => Number(t.metric_id))])].sort((a, b) => a - b);
  const seen = await visibleToActor(actor, (await getMetrics(actor.workspaceId)).filter((m) => ids.includes(m.id)));
  return ids.filter((id) => seen.has(id)).slice(0, MOST);
}

/** Makes the first Dashboard with the person's numbers drawn as `look`, and notes that First Steps are done. Gives the
 * Dashboard's id. Refused for those who may not create, in the demo, through a key, and where there is no number yet. */
export async function createFirstDashboard(actor: Actor, look: unknown): Promise<number> {
  if (actor.key || actor.workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden();
  assertCan(actor, "create");
  const template = FIRST_LOOKS.find((l) => l === look);
  if (!template) throw new Forbidden("Pick how the number is shown.");
  const metrics = await firstDashboardMetrics(actor);
  if (!metrics.length) throw new Error("Add a number first.");
  const ws = await db().from("workspaces").select("name").eq("id", actor.workspaceId).single();
  if (ws.error) throw new Error("The Dashboard could not be made.");
  const dashboard = await createDashboard(actor, String(ws.data.name));
  for (const id of metrics) await placeWidget(actor, dashboard, { type: "spec", template, metricIds: [id] });
  if (actor.role === "owner") {
    const { error } = await db().from("setup_guides").update({ first_dashboard_at: new Date().toISOString() }).eq("workspace_id", actor.workspaceId).is("first_dashboard_at", null);
    if (error) throw new Error("First Steps could not be saved.");
  } else {
    // Someone who joined has now had their short start.
    await setGuidePerson(actor, { first_seen_at: new Date().toISOString() });
  }
  return dashboard;
}
