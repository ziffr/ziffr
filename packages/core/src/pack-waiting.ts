// "Waiting for the first run" (spec 0068, amendment 2026-12-09; GLOSSARY: Pack, Feed, Metric): which Metrics on a
// dashboard are fed by the Feed a Pack's set-up made and have no value yet.
// Security: only Owners and Admins, who may see Feeds, and never through a key: for anyone else an empty view must read
// the same whether values do not exist or are kept from them. Only Metrics the person sees are answered about.
import type { Actor } from "./actor";
import { visibleMetricIds } from "./access";
import { db } from "./db";
import { getMetrics } from "./workspace-data";

/** The ids among `metricIds` that wait for the first value from a Pack's Feed. */
export async function waitingForFirstFeed(actor: Actor, metricIds: number[]): Promise<number[]> {
  if ((actor as { key?: unknown }).key || (actor.role !== "owner" && actor.role !== "admin") || !metricIds.length) return [];
  const ws = actor.workspaceId;
  const { data: installs, error } = await db().from("pack_installs").select("feed_id").eq("workspace_id", ws).not("feed_id", "is", null);
  if (error) throw new Error("The Starter Kits could not be read.");
  if (!installs.length) return [];
  const { data: live, error: unread } = await db().from("feeds").select("person_id").eq("workspace_id", ws).is("deleted_at", null).in("person_id", installs.map((i) => String(i.feed_id)));
  if (unread) throw new Error("The Feeds could not be read.");
  if (!live.length) return [];
  const { data: tokens, error: untold } = await db().from("tokens").select("metric_id").eq("workspace_id", ws).in("metric_id", metricIds).in("submitter_id", live.map((f) => String(f.person_id)));
  if (untold) throw new Error("The Feeds could not be read.");
  if (!tokens.length) return [];
  const seen = await visibleMetricIds(ws, actor.personId, await getMetrics(ws));
  const fed = [...new Set(tokens.map((t) => Number(t.metric_id)))].filter((id) => seen.has(id));
  const empty = await Promise.all(fed.map(async (id) => {
    const { data, error: failed } = await db().from("observations").select("id").eq("workspace_id", ws).eq("metric_id", id).limit(1);
    if (failed) throw new Error("The values could not be read.");
    return data.length ? null : id;
  }));
  return empty.filter((id): id is number => id !== null);
}
