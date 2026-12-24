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
 * copy. The caller has checked that the hand-over is allowed. Throws rather than let a value pass.
 *
 * Answers what to call once the hand-over has worked, and never for a refused one: it takes those that held the figures
 * off the operations set-up and clears their mark, so the nightly fill leaves them and they count towards limits. */
export async function dropOperationsFigures(ws: string, passing: readonly number[], successorId: string): Promise<() => Promise<void>> {
  const nothing = async () => {};
  if (!passing.length || await isInstallationAdmin({ personId: successorId })) return nothing;
  const fail = () => new Error("The handover did not work; nothing was changed.");
  const metrics = await allRows<{ id: number; slug: string; formula: string | null; installation_figures: boolean }>((a, b) =>
    db().from("metrics").select("id, slug, formula, installation_figures").eq("workspace_id", ws).order("id").range(a, b));
  const tainted = new Set(metrics.filter((m) => m.installation_figures).map((m) => m.id));
  if (!tainted.size) return nothing;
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
  return flagged.length ? () => unmark(ws, flagged) : nothing;
}

/** Mapping first, mark second: stopped in between, a Metric stays marked, so a later hand-over still drops its values.
 * A failure is logged, not thrown, since the hand-over has already happened. */
async function unmark(ws: string, ids: number[]): Promise<void> {
  const setUp = () => db().from("usage_set_ups");
  const { data, error } = await setUp().select("figures").eq("workspace_id", ws).eq("kind", "operations").maybeSingle();
  let failed = error;
  if (!failed && data) {
    const figures = Object.fromEntries(Object.entries(data.figures as Record<string, string>).filter(([id]) => !ids.includes(Number(id))));
    failed = (await setUp().update({ figures }).eq("workspace_id", ws).eq("kind", "operations")).error;
  }
  failed ??= (await db().from("metrics").update({ installation_figures: false }).eq("workspace_id", ws).in("id", ids)).error;
  if (failed) console.error("Ziffr operations: the mark of a handed-over Metric could not be cleared", failed);
}
