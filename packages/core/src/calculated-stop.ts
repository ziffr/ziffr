// A calculated Metric whose Offer ended (GLOSSARY: Offer, Derived Metric; spec 0104 ticket 4, decision 2): it keeps every value it has and takes no new
// ones, says so in plain words that name no Workspace, and its Metric Owner is told once. The mark itself is set by the database in the same
// transaction as the ending (trigger offers_stop_calculations), whatever path ended the Offer; the one writer of values refuses a marked Metric.
// Here: the words, the once-only notice, the mark for the endings the database cannot see (Offers off, the target no longer accepting), and
// the source's count of kept values (a number, no name). Resuming is `resumeCalculatedMetric` (derived-metrics.ts).
import { offersAreOn } from "./accepts-offers";
import { db } from "./db";
import { deliverNotice } from "./deliveries";
import { CALCULATION_STOPPED_NOTICE } from "./calculated-words";
import { isOrdinaryWorkspace, workspaceRows } from "./offered-metrics";

/** Marks a calculated Metric stopped (once; the mark stays until the Owner resumes). True when this call set it. */
export async function markCalculationStopped(metricId: number): Promise<boolean> {
  const { data, error } = await db().from("metrics").update({ calculation_stopped_at: new Date().toISOString(), calculation_queued_at: null }).eq("id", metricId).eq("uses_offered_inputs", true).is("calculation_stopped_at", null).select("id");
  if (error) throw new Error("A calculated Metric could not be stopped.");
  return (data ?? []).length > 0;
}

/** Whether Offers can feed calculations in this target now: Offers are on and the Workspace is an ordinary one that accepts them. Not being so is
 * an ending of its own (spec 0104 decision 11): the database cannot see it, so the run of the Metric marks it. */
export async function targetServesOffers(workspaceId: string): Promise<boolean> {
  const target = (await workspaceRows([workspaceId])).get(workspaceId);
  return Boolean(target && target.accepts_offers === true && isOrdinaryWorkspace(target) && (await offersAreOn()));
}

/** Whether a calculated Metric of this Workspace is stopped, and since when; null for a live one or a Metric that is not calculated over offered
 * numbers. Read on its own, not carried on the Metric that browsers, links and Snapshots are given. */
export async function calculationStoppedAt(workspaceId: string, metricId: number): Promise<string | null> {
  const { data, error } = await db().from("metrics").select("calculation_stopped_at").eq("id", metricId).eq("workspace_id", workspaceId).eq("uses_offered_inputs", true).maybeSingle();
  if (error) throw new Error("This could not be read.");
  return (data?.calculation_stopped_at as string | null | undefined) ?? null;
}

/** Tells the Metric Owner of each newly stopped calculated Metric, once. The claim comes first (the update only touches a Metric not yet
 * told), so a second run or a second job never tells again; a failed delivery is not repeated (fail closed, nothing goes to anyone else). The
 * notice goes to the Owner as a member only, by the usual notice path inside the target; it names no Workspace. Answers how many it told. */
export async function tellStoppedCalculations(limit = 200): Promise<number> {
  const stopped = await db().from("metrics").select("id, slug, workspace_id, owner_id").eq("uses_offered_inputs", true).not("calculation_stopped_at", "is", null).is("calculation_stop_told_at", null).order("calculation_stopped_at").limit(limit);
  if (stopped.error) throw new Error("Stopped calculations could not be listed.");
  let told = 0;
  for (const m of stopped.data ?? []) {
    try {
      const claim = await db().from("metrics").update({ calculation_stop_told_at: new Date().toISOString() }).eq("id", m.id as number).is("calculation_stop_told_at", null).select("id");
      if (claim.error || !(claim.data ?? []).length) continue;
      const member = await db().from("memberships").select("role").eq("workspace_id", m.workspace_id as string).eq("user_id", m.owner_id as string).maybeSingle();
      if (member.error || !member.data || member.data.role === "guest") continue;
      await deliverNotice(m.workspace_id as string, { recipientId: m.owner_id as string, senderId: null, subject: "A calculated Metric stopped", text: CALCULATION_STOPPED_NOTICE, link: `/metrics/${String(m.slug)}`, quiet: true });
      told++;
    } catch (e) {
      console.error("A stopped calculation could not be told:", e instanceof Error ? e.message : e);
    }
  }
  return told;
}

/** For the source's Offer screen: how many values the targets kept per Offer that ended, as numbers only. Counts the calculated values written while
 * the Offer stood (created up to its end) of the Metrics that rested on it; no Metric is named, no value shown. One read of the Metrics and one
 * paged read of their values for all Offers together. Fails closed: an error is thrown, never a made-up number. */
export async function keptValuesByOffer(ended: readonly { id: string; endedAt: string }[]): Promise<Map<string, number>> {
  const out = new Map<string, number>(ended.map((e) => [e.id, 0]));
  if (!ended.length) return out;
  // The ids are uuids read from our own table, never browser text.
  const metrics = await db().from("metrics").select("id, offered_inputs").eq("uses_offered_inputs", true).or(ended.map((e) => `offered_inputs.cs.${JSON.stringify([{ offer: e.id }])}`).join(","));
  if (metrics.error) throw new Error("This could not be read.");
  const offersOf = new Map<number, string[]>();
  for (const r of metrics.data ?? []) offersOf.set(r.id as number, ((r.offered_inputs ?? []) as { offer?: string }[]).map((e) => String(e.offer)));
  if (!offersOf.size) return out;
  const end = new Map(ended.map((e) => [e.id, Date.parse(e.endedAt)]));
  // One value per period, Metric and Offer (a recalculation writes a later row for the same period).
  const seen = new Set<string>();
  const ids = [...offersOf.keys()];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from("observations").select("metric_id, period_start, created_at").in("metric_id", ids).eq("source", "calculated").order("id").range(from, from + 999);
    if (error) throw new Error("This could not be read.");
    for (const r of data ?? []) {
      const at = Date.parse(String(r.created_at));
      for (const offer of offersOf.get(r.metric_id as number) ?? []) {
        const until = end.get(offer);
        const key = `${offer}|${r.metric_id}|${r.period_start}`;
        if (until !== undefined && at <= until && !seen.has(key)) { seen.add(key); out.set(offer, (out.get(offer) ?? 0) + 1); }
      }
    }
    if ((data ?? []).length < 1000) break;
  }
  return out;
}
