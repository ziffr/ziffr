// Ziffr operations figures (#2348; GLOSSARY: Installation Admin, Metric Owner): the Installation's totals never pass with a
// Metric to someone who is not an Installation Admin. Their recorded values go instead, so a removal, a hand-over or an
// account deletion still works and the new Metric Owner reads nothing of the Installation.
import { db } from "./db";
import { formulaInputs } from "./formula";
import { isInstallationAdmin } from "./installation-admins";
import { removeValuesAndHistory } from "./metrics";
import { allRows } from "./workspace-data";

/** Before these Metrics pass to `successorId`: unless that is an Installation Admin, deletes what was recorded on those of
 * them that hold operations figures (or are calculated or added up from such a Metric), and the Snapshots that kept a
 * copy. Those that held the figures then lose their mark, so they count towards limits like any Metric. The caller has checked that the hand-over is allowed. Throws rather than let a value pass. */
export async function dropOperationsFigures(ws: string, passing: readonly number[], successorId: string): Promise<void> {
  if (!passing.length || await isInstallationAdmin({ personId: successorId })) return;
  const fail = () => new Error("The handover did not work; nothing was changed.");
  const metrics = await allRows<{ id: number; slug: string; formula: string | null; installation_figures: boolean }>((a, b) =>
    db().from("metrics").select("id, slug, formula, installation_figures").eq("workspace_id", ws).order("id").range(a, b));
  const tainted = new Set(metrics.filter((m) => m.installation_figures).map((m) => m.id));
  if (!tainted.size) return;
  const parts = await allRows<{ total_id: number; part_id: number }>((a, b) =>
    db().from("total_parts").select("total_id, part_id").eq("workspace_id", ws).order("total_id").order("part_id").range(a, b));
  for (let before = 0; before !== tainted.size;) {
    before = tainted.size;
    const slugs = new Set(metrics.filter((m) => tainted.has(m.id)).map((m) => m.slug));
    for (const m of metrics) if (m.formula && formulaInputs(m.formula).some((s) => slugs.has(s))) tainted.add(m.id);
    for (const p of parts) if (tainted.has(p.part_id)) tainted.add(p.total_id);
  }
  const must = (r: { error: unknown }) => { if (r.error) throw fail(); };
  const flagged = passing.filter((id) => metrics.some((m) => m.id === id && m.installation_figures));
  // What is computed from a Metric that loses its mark keeps no stored copy either: no later hand-over would find it.
  for (const id of flagged.length ? [...tainted].filter((m) => !passing.includes(m)) : []) {
    must(await db().from("condensed_values").delete().eq("workspace_id", ws).eq("metric_id", id));
    must(await db().from("dashboard_snapshots").delete().eq("workspace_id", ws).contains("frozen->metricIds", JSON.stringify([id])));
  }
  for (const id of passing.filter((m) => tainted.has(m))) {
    await removeValuesAndHistory(ws, id);
    must(await db().from("condensed_values").delete().eq("workspace_id", ws).eq("metric_id", id));
    must(await db().from("intake_log").delete().eq("workspace_id", ws).eq("metric_id", id));
    // A Snapshot holds copies, and is read by whoever sees the Metric: it goes whole.
    must(await db().from("dashboard_snapshots").delete().eq("workspace_id", ws).contains("frozen->metricIds", JSON.stringify([id])));
  }
  // Only now, with their values gone: from here on they are ordinary Metrics, and the pool counts them (same transaction).
  if (flagged.length) must(await db().from("metrics").update({ installation_figures: false }).eq("workspace_id", ws).in("id", flagged));
}
