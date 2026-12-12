// Reading what Metrics are called (spec 0077; GLOSSARY: Metric, Other Name, Submitter). A Metric as it is loaded carries
// no Other Names (`normalizeMetric` drops them), so they are read here, and only for someone who sees the Metric.
// Matching a person's words against these names is for the caller.

import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { otherNamesFrom } from "./other-names";
import { openRows } from "./sealed-columns";
import { assertSeesMetrics } from "./sharing";
import { tokenValid, type TokenRow } from "./tokens";

type NameRow = { id: number; slug: string; name: string; other_names: string | null; formula: string | null; total_targets: string | null; archived_at: string | null };

/** The Metrics of the actor's Workspace with these ids, their sealed names opened. */
async function nameRows(workspaceId: string, ids: number[]): Promise<NameRow[]> {
  const { data, error } = await db().from("metrics").select("id, slug, name, other_names, formula, total_targets, archived_at").eq("workspace_id", workspaceId).in("id", ids).order("id");
  if (error) throw new Error("The Metrics' names could not be read.");
  return openRows("metrics", workspaceId, (data ?? []) as NameRow[]);
}

/** The Other Names of these Metrics, by id, each an empty list where a Metric has none. Refused as a whole when the
 * actor does not see one of them. */
export async function otherNamesOfMetrics(actor: Actor, metricIds: number[]): Promise<Map<number, string[]>> {
  if (actor.key || !metricIds.every((id) => Number.isSafeInteger(id))) throw new Forbidden();
  const ids = [...new Set(metricIds)];
  if (!ids.length) return new Map();
  await assertSeesMetrics(actor, ids);
  return new Map((await nameRows(actor.workspaceId, ids)).map((m) => [m.id, otherNamesFrom(m.other_names)]));
}

/** The Other Names, by Metric id, of those Metrics of the Workspace that are among `visible` (the ids the caller got from
 * visibleMetricIds for the person or key creator). Only Metrics that have any are listed; a Metric not in `visible` is
 * never opened, so what a search compares holds nothing the person may not see. */
export async function otherNamesOfSeen(workspaceId: string, visible: ReadonlySet<number>): Promise<Map<number, string[]>> {
  const { data, error } = await db().from("metrics").select("id, slug, name, other_names, formula, total_targets, archived_at").eq("workspace_id", workspaceId).not("other_names", "is", null).order("id");
  if (error) throw new Error("The Metrics' names could not be read.");
  const rows = await openRows("metrics", workspaceId, ((data ?? []) as NameRow[]).filter((m) => visible.has(m.id)));
  return new Map(rows.map((m) => [m.id, otherNamesFrom(m.other_names)] as const).filter(([, names]) => names.length));
}

/** One Metric a person sends values to, with everything it is called. */
export type SubmittedMetricNames = { metricId: number; slug: string; name: string; otherNames: string[] };

/** What the Metrics the actor sends values to are called: those they hold a Token for that counts today (a stand-in's
 * only while they stand in) and that take values, so no Archived Metric, Derived Metric or Total. The one way to match
 * a person's words to a Metric they may send a value for; it never names a Metric they only see. With `own`, only a
 * Token of their own counts, as for a value an Access Key sends: a key never acts as a Stand-in. */
export async function namesOfSubmittedMetrics(actor: Actor, { own: ownOnly = false }: { own?: boolean } = {}): Promise<SubmittedMetricNames[]> {
  if (actor.key) throw new Forbidden();
  const ws = actor.workspaceId;
  const columns = "metric_id, submitter_id, stand_in_id, stands_in_for, expires_at";
  const own = await db().from("tokens").select(columns).eq("workspace_id", ws).eq("submitter_id", actor.personId);
  if (own.error) throw new Error("The Metrics' names could not be read.");
  const mine = ((own.data ?? []) as TokenRow[]).filter((t) => !ownOnly || !t.stands_in_for);
  if (!mine.length) return [];
  // A stand-in's Token counts only while the Token it stands in for still names them, so those are read beside it.
  const covered = await db().from("tokens").select(columns).eq("workspace_id", ws).in("metric_id", [...new Set(mine.filter((t) => t.stands_in_for).map((t) => t.metric_id))]);
  if (covered.error) throw new Error("The Metrics' names could not be read.");
  const all = [...mine, ...((covered.data ?? []) as TokenRow[])];
  const ids = [...new Set(mine.filter((t) => tokenValid(t, all)).map((t) => t.metric_id))];
  if (!ids.length) return [];
  return (await nameRows(ws, ids))
    .filter((m) => !m.archived_at && !m.formula && !m.total_targets)
    .map((m) => ({ metricId: m.id, slug: m.slug, name: m.name, otherNames: otherNamesFrom(m.other_names) }));
}
