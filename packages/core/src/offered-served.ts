// Whether the Offer an Alert watches is still served to its person (GLOSSARY: Offer, Offered Metric; spec 0088 ticket 8, #1997).
// Its own file so the Delivery send (internal/delivery-send.ts) can ask it without a cycle through deliveries.ts.
import type { Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { db } from "./db";
import { readOfferedMetrics, type OfferedMetric } from "./offered-metrics";

/** What asking whether an Offer is served can answer: "served" (with the offered Metric as the person reads it), "ended"
 * (for good: the Offer is withdrawn, which includes the sweep ending one whose maker lost the right; or the target no
 * longer accepts Offers; or the source Metric is gone), "person" (they are a Guest now or no longer in the Workspace, or
 * the Installation switch for Offers is off) or "later" (refused for a reason that can pass: the Metric archived, an input
 * withheld, the maker briefly without sight, a read that failed). Nothing is sent for the last two, and nothing is stopped
 * either: the Alert can fire again when the cause passes. */
export type OfferRead = { state: "served"; offered: OfferedMetric } | { state: "ended" | "person" | "later" };

/** What one fan-out shares, so the offered Metric is read once per Metric and a person's role once, not once per Alert.
 * Valid for one Workspace (the target) and one call. */
export type ServedCache = { on?: Promise<boolean>; roles: Map<string, Promise<string | null>>; reads: Map<number, Promise<OfferedMetric | "ended" | "later">> };

/** A fresh cache for one target Workspace and one call. */
export const newServedCache = (): ServedCache => ({ roles: new Map(), reads: new Map() });

async function roleOf(ws: string, person: string): Promise<string | null> {
  const { data, error } = await db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", person).maybeSingle();
  if (error) throw new Error("The membership could not be read.");
  return data ? String(data.role) : null;
}

/** Why a refused read is for good ("ended") or may pass ("later"): only a Workspace that stopped accepting Offers, an Offer
 * no longer live, or a Metric that is gone are for good. Anything else, or a read that fails here, is "later" (fail closed). */
export async function whyRefused(ws: string, metricId: number): Promise<"ended" | "later"> {
  const [target, offer] = await Promise.all([
    db().from("workspaces").select("accepts_offers").eq("id", ws).maybeSingle(),
    db().from("offers").select("source_workspace_id").eq("target_workspace_id", ws).eq("metric_id", metricId).is("withdrawn_at", null).limit(1),
  ]);
  if (target.error || offer.error) return "later";
  if (!target.data || target.data.accepts_offers !== true) return "ended";
  if (!offer.data?.length) return "ended";
  const { data: metric, error } = await db().from("metrics").select("id").eq("id", metricId).maybeSingle();
  if (error) return "later";
  return metric ? "later" : "ended";
}

/** Reads an offered Metric for the person an Alert belongs to, with the cache of one fan-out. Never throws: a failing read is "later". */
export async function readServedOffer(ws: string, person: string, metricId: number, cache: ServedCache = newServedCache()): Promise<OfferRead> {
  try {
    if (!(await (cache.on ??= offersAreOn()))) return { state: "person" };
    const role = await (cache.roles.get(person) ?? cache.roles.set(person, roleOf(ws, person)).get(person)!);
    if (!role || role === "guest") return { state: "person" };
    // For a member the answer does not depend on which member asks (audience `member`), so one read serves every Alert on this Metric.
    const read = await (cache.reads.get(metricId) ?? cache.reads.set(metricId, readOfferedMetrics({ personId: person, workspaceId: ws, role: role as Actor["role"] }, [metricId], "member").then(async (r) => r[metricId] ?? (await whyRefused(ws, metricId)))).get(metricId)!);
    return typeof read === "string" ? { state: read } : { state: "served", offered: read };
  } catch {
    return { state: "later" };
  }
}

/** The state alone, for callers that need no values (the Delivery send, the sweep). */
export async function offerServedTo(ws: string, person: string, metricId: number): Promise<"served" | "ended" | "person" | "later"> {
  return (await readServedOffer(ws, person, metricId)).state;
}

/** Whether any of these Workspaces is held back: closed by the operator or still being imported. Nothing is sent from or to
 * such a Workspace about an Offered Metric. A read that fails throws, so nothing goes. */
export async function anyHeld(workspaceIds: readonly string[]): Promise<boolean> {
  if (!workspaceIds.length) return false;
  const { data, error } = await db().from("workspaces").select("closed_by_admin_at, importing_at").in("id", [...workspaceIds]);
  if (error) throw new Error("The Workspace could not be read.");
  return (data ?? []).some((w) => w.closed_by_admin_at !== null || w.importing_at !== null);
}

/** Whether a Heads-up message about these Offered Metrics may go to this person now (GLOSSARY: Heads-up, Offered Metric):
 * each is still served to them as a non-Guest member, and neither side is held back. Asked before a message is made and
 * again as it leaves (AGENTS.md rule 3). */
export async function mayTellOfOffered(ws: string, person: string, metricIds: readonly number[]): Promise<boolean> {
  if (!metricIds.length) return true;
  const { data, error } = await db().from("offers").select("source_workspace_id").eq("target_workspace_id", ws).in("metric_id", [...metricIds]).is("withdrawn_at", null);
  if (error) throw new Error("The Offer could not be read.");
  if (await anyHeld([ws, ...(data ?? []).map((o) => o.source_workspace_id as string)])) return false;
  for (const id of metricIds) if ((await offerServedTo(ws, person, id)) !== "served") return false;
  return true;
}
