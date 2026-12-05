// Heads-ups about an Offered Metric (GLOSSARY: Heads-up, Offer, Offered Metric; spec 0088 ticket 10, #1999): which Offered Metrics the
// Heads-up scan and a person's Heads-up list may pair with the target's own Metrics, and what a Heads-up carries of one.
//
// A pair that names an Offered Metric is derived data about a number the target does not own, so it follows the Offer on every read:
// the offered Metrics are asked of `readOfferedMetrics` (never a copy of its rules), with the audience of the caller, and a pair is
// shown only while its offered Metric is among the ones served now. Nothing here reads the source Workspace on its own. What a
// Heads-up carries of an offered Metric is its id and its name: less than the tile an outsider is given (outsider-cut.ts removes
// description, calculation note and Owner; here the value is not carried either), and never a slug, formula, input or source.
import type { Actor, WorkspaceRoleName } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { db } from "./db";
import { MAX_OFFERED_METRICS, readOfferedMetrics, type OfferAudience, type OfferedMetric } from "./offered-metrics";
import { whyRefused } from "./offered-served";

/** Who the offered Metrics are for: `member` a person in the target for themselves, `beyond` a key or anyone on someone's behalf
 * (needs the Offer's switch), `none` no one (a message that leaves Ziffr never carries one). */
export type OfferedAudience = OfferAudience | "none";

/** The offered Metrics a list or a scan may pair: `served` as the audience reads them now (live, never cached), `sources` where each
 * lives (taken from the Offer row, for the pair table), and `held` the ones whose Offer stands but that are not served for a
 * reason that can pass (archived, the maker briefly without sight): their stored pairs are hidden, not removed. */
export type OfferedNow = { served: OfferedMetric[]; sources: Map<number, string>; held: Set<number> };

const none = (): OfferedNow => ({ served: [], sources: new Map(), held: new Set() });

/** What an offered Metric is called in a Heads-up: the id and the name, nothing else. */
export type OfferedName = { id: number; name: string };

/** The Offered Metrics of `actor`'s Workspace (the target) that `audience` may be told of now. Gate off, no live Offer, a target that
 * does not accept Offers or a read that fails give none: a Heads-up about an offered Metric is only shown when it is certain. */
export async function offeredNow(actor: Actor, audience: OfferedAudience, opts: { withHeld?: boolean } = {}): Promise<OfferedNow> {
  if (audience !== "member" && audience !== "beyond") return none();
  if (!(await offersAreOn())) return none();
  const live = await db().from("offers").select("metric_id, source_workspace_id").eq("target_workspace_id", actor.workspaceId).is("withdrawn_at", null).order("metric_id").limit(MAX_OFFERED_METRICS);
  if (live.error) throw new Error("Heads-ups could not be read. Try again in a moment.");
  const wanted = (live.data ?? []).map((o) => o.metric_id as number);
  if (!wanted.length) return none();
  const read = await readOfferedMetrics(actor, wanted, audience);
  const served = wanted.flatMap((id) => (read[id] ? [read[id]!] : []));
  const sources = new Map((live.data ?? []).map((o) => [o.metric_id as number, o.source_workspace_id as string]));
  const held = new Set<number>();
  if (opts.withHeld) for (const id of wanted) if (!read[id] && (await whyRefused(actor.workspaceId, id)) === "later") held.add(id);
  return { served, sources, held };
}

/** A member of the target who is not a Guest, for a scan that acts for no person: what a `member` read gives does not depend on which
 * member asks (spec 0088 D2). Null where there is none. */
export async function scanActor(ws: string): Promise<Actor | null> {
  const { data, error } = await db().from("memberships").select("user_id, role").eq("workspace_id", ws).in("role", ["owner", "admin", "member"]).order("user_id").limit(1);
  if (error) throw new Error("The scan could not be recorded.");
  const m = data?.[0];
  return m ? { personId: m.user_id as string, workspaceId: ws, role: m.role as WorkspaceRoleName } : null;
}
