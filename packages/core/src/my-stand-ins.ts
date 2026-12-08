// A person's own Stand-ins (GLOSSARY: Stand-in, Away): who is asked in their place while they are Away.
import type { Actor } from "./actor";
import { visibleMetricIds } from "./access";
import { db } from "./db";
import { openNames } from "./sealed-columns";
import { getMetrics } from "./workspace-data";

/** One Stand-in of the actor's, with the names of the Metrics they cover. */
export type MyStandIn = { name: string; metrics: string[] };

/** Who is asked for the actor's own Metrics while they are Away. Only Metrics the actor sees now are named (AGENTS.md
 * rule 3), and a Guest is told no names, because a Guest does not see who else is in the Workspace. */
export async function myStandIns(actor: Actor): Promise<MyStandIn[]> {
  if (actor.key || actor.role === "guest") return [];
  const ws = actor.workspaceId;
  const { data: tokens } = await db().from("tokens").select("metric_id, stand_in_id").eq("workspace_id", ws).eq("submitter_id", actor.personId).not("stand_in_id", "is", null).is("stands_in_for", null);
  if (!tokens?.length) return [];
  const all = await getMetrics(ws);
  const visible = await visibleMetricIds(ws, actor.personId, all);
  const shown = new Map(all.filter((m) => visible.has(m.id) && !m.archived_at && !m.formula).map((m) => [m.id, m.name]));
  const covered = tokens.filter((t) => shown.has(Number(t.metric_id)));
  if (!covered.length) return [];
  const { data: found } = await db().from("profiles").select("id, name").in("id", [...new Set(covered.map((t) => String(t.stand_in_id)))]);
  const people = await openNames(ws, found);
  return people
    .map((p) => ({ name: String(p.name), metrics: covered.filter((t) => t.stand_in_id === p.id).map((t) => shown.get(Number(t.metric_id))!).sort((a, b) => a.localeCompare(b)) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
