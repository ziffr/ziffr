// A Metric's Origin as a person is told it (GLOSSARY: Origin, Pack, Metric Catalog): the installed Pack whose Metric
// Catalog entry the Metric was made from. A Metric records that entry when it is made from one; Metrics made any other way,
// and those whose entry or install is gone (uninstalled), have no Pack and are "made here". Takes the Actor first.
// Security: only for Metrics the actor may see, and only to those who see the Workspace's installed Packs (never a Guest,
// never an Access Key). Of an install only its Pack id and name leave here, never the rest of the manifest.
import { visibleMetricIds } from "./access";
import type { Actor } from "./actor";
import { db } from "./db";
import { seesPacks } from "./installed-pack-guides";
import { allRows, getMetrics } from "./workspace-data";

/** The Pack a Metric was made from: its id, the same for every version, and the name it shows. A stranger's words. */
export type MetricOrigin = { packId: string; name: string };

/** The Pack of each Metric the actor sees that was made from a Pack's entry; a Metric not in the answer is made here, or
 * is not theirs to see. Null when the actor is told no Origin at all, so a screen offers and matches none. */
export async function metricOrigins(actor: Actor): Promise<Map<number, MetricOrigin> | null> {
  if (!seesPacks(actor)) return null;
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const seen = await visibleMetricIds(ws, actor.personId, metrics);
  const made = metrics.filter((m) => seen.has(m.id) && m.from_catalog_id !== null);
  const origins = new Map<number, MetricOrigin>();
  if (!made.length) return origins;
  // Only this Workspace's own entries that an install still holds: the entries every Workspace has belong to no Pack.
  const [entries, { data: installs, error }] = await Promise.all([
    allRows<{ id: number; pack_install_id: number }>((from, to) => db().from("catalog_metrics").select("id, pack_install_id").eq("workspace_id", ws).not("pack_install_id", "is", null).order("id").range(from, to)),
    db().from("pack_installs").select("id, pack_id, name:manifest->>name").eq("workspace_id", ws),
  ]);
  if (error) throw new Error("The installed Starter Kits could not be read.");
  const packs = new Map(((installs ?? []) as unknown as { id: number; pack_id: string; name: string | null }[]).map((i) => [Number(i.id), { packId: String(i.pack_id), name: String(i.name ?? "") }]));
  const byEntry = new Map(entries.map((e) => [Number(e.id), packs.get(Number(e.pack_install_id))]));
  for (const m of made) {
    const pack = byEntry.get(Number(m.from_catalog_id));
    if (pack?.name) origins.set(m.id, pack);
  }
  return origins;
}
