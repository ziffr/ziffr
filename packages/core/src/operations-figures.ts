// Ziffr operations figures (#2348; GLOSSARY: Installation Admin, Metric Owner): the Installation's totals never pass with a
// Metric to someone who is not an Installation Admin. Their recorded values go instead, so a removal, a hand-over or an
// account deletion still works and the new Metric Owner reads nothing of the Installation.
import { Refused } from "./actor";
import { db } from "./db";
import { formulaInputs } from "./formula";
import { isInstallationAdmin } from "./installation-admins";
import { removeValuesAndHistory } from "./metrics";
import { allRows } from "./workspace-data";

/** Runs `handOver`, which passes these Metrics to `successorId`. Unless that is an Installation Admin: first deletes what was
 * recorded on those of them that hold operations figures (or are calculated or added up from such a Metric), and the
 * Snapshots that kept a copy. The caller has checked that the hand-over is allowed. Throws rather than let a value pass.
 *
 * Only once the hand-over has worked, and never for a refused one, those that held the figures leave the operations
 * set-up, are emptied again and lose their mark, so they count towards limits. The fill waits meanwhile. */
export async function passOperationsFigures<T>(ws: string, passing: readonly number[], successorId: string, handOver: () => Promise<T>): Promise<T> {
  if (!passing.length || await isInstallationAdmin({ personId: successorId })) return handOver();
  const metrics = await allRows<{ id: number; slug: string; formula: string | null; installation_figures: boolean }>((a, b) =>
    db().from("metrics").select("id, slug, formula, installation_figures").eq("workspace_id", ws).order("id").range(a, b));
  const tainted = new Set(metrics.filter((m) => m.installation_figures).map((m) => m.id));
  if (!tainted.size) return handOver();
  const parts = await allRows<{ total_id: number; part_id: number }>((a, b) =>
    db().from("total_parts").select("total_id, part_id").eq("workspace_id", ws).order("total_id").order("part_id").range(a, b));
  for (let before = 0; before !== tainted.size;) {
    before = tainted.size;
    const slugs = new Set(metrics.filter((m) => tainted.has(m.id)).map((m) => m.slug));
    for (const m of metrics) if (m.formula && formulaInputs(m.formula).some((s) => slugs.has(s))) tainted.add(m.id);
    for (const p of parts) if (tainted.has(p.part_id)) tainted.add(p.total_id);
  }
  const flagged = passing.filter((id) => metrics.some((m) => m.id === id && m.installation_figures));
  const emptied = passing.filter((id) => tainted.has(id));
  if (!emptied.length && !flagged.length) return handOver();
  return withFiguresClaim(ws, async () => {
    // What is computed from a Metric that loses its mark keeps no stored copy either: no later hand-over would find it.
    for (const id of flagged.length ? [...tainted].filter((m) => !passing.includes(m)) : []) await dropCopies(ws, id);
    for (const id of emptied) await empty(ws, id);
    const moved = await handOver();
    if (flagged.length) await unmark(ws, flagged);
    return moved;
  });
}

/** Holds the Workspace's figures for one writer: the fill, or a hand-over. Waits a few seconds, then refuses. A claim left
 * by a run that died lapses after ten minutes. */
export async function withFiguresClaim<T>(ws: string, run: () => Promise<T>): Promise<T> {
  const claims = () => db().from("operations_figures_claims");
  for (let tries = 20; ; tries--) {
    await claims().delete().eq("workspace_id", ws).lt("claimed_at", new Date(Date.now() - 600_000).toISOString());
    const { data: mine, error } = await claims().insert({ workspace_id: ws }).select("claimed_at").single();
    if (mine) {
      try {
        return await run();
      } finally {
        await claims().delete().eq("workspace_id", ws).eq("claimed_at", mine.claimed_at as string);
      }
    }
    if (error?.code !== "23505" || tries <= 1) throw new Refused("Ziffr operations figures are being written. Try again in a moment.");
    await new Promise((r) => setTimeout(r, 250));
  }
}

const must = (r: { error: unknown }) => { if (r.error) throw new Error("The handover did not work; nothing was changed."); };

/** The stored copies of one Metric's values: condensed values and Snapshots. */
async function dropCopies(ws: string, id: number): Promise<void> {
  must(await db().from("condensed_values").delete().eq("workspace_id", ws).eq("metric_id", id));
  // A Snapshot holds copies, and is read by whoever sees the Metric: it goes whole.
  must(await db().from("dashboard_snapshots").delete().eq("workspace_id", ws).contains("frozen->metricIds", JSON.stringify([id])));
}

/** Everything recorded on one Metric. */
async function empty(ws: string, id: number): Promise<void> {
  await removeValuesAndHistory(ws, id);
  must(await db().from("intake_log").delete().eq("workspace_id", ws).eq("metric_id", id));
  await dropCopies(ws, id);
}

/** Mapping first, then emptied again, mark last: stopped in between, a Metric stays marked, so a later hand-over still
 * drops its values. A failure is logged, not thrown, since the hand-over has already happened. */
async function unmark(ws: string, ids: number[]): Promise<void> {
  try {
    const setUp = () => db().from("usage_set_ups");
    const { data, error } = await setUp().select("figures").eq("workspace_id", ws).eq("kind", "operations").maybeSingle();
    must({ error });
    if (data) {
      const figures = Object.fromEntries(Object.entries(data.figures as Record<string, string>).filter(([id]) => !ids.includes(Number(id))));
      must(await setUp().update({ figures }).eq("workspace_id", ws).eq("kind", "operations"));
    }
    for (const id of ids) await empty(ws, id);
    must(await db().from("metrics").update({ installation_figures: false }).eq("workspace_id", ws).in("id", ids));
  } catch (e) {
    console.error("Ziffr operations: the mark of a handed-over Metric could not be cleared", e);
  }
}
