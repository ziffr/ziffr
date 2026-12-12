// Which Workspaces a calculated Metric reads numbers from (GLOSSARY: Derived Metric, Offered Metric, Offer; spec 0104 ticket 5, decisions 5 and 12):
// the names for "Uses numbers offered by Alder" on its page and for the note in a Workspace Export. Only names, never a Metric of the source,
// a value or an id of the source. Security: read for the target's own Metrics only (the Offer must name this Workspace as its target), and
// shown only to members of it: a Guest never sees a calculated Metric over offered numbers that is closed to outsiders, and the callers do not ask for one.
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { workspaceRows } from "./offered-metrics";
import type { Metric } from "./types";

/** The most names listed in a sentence; a calculation reads at most 10 offered numbers (MAX_OFFERED_INPUTS) so this only guards odd data. */
const MOST_NAMES = 10;

/** What a page says of a calculation over offered numbers. Pure; the names come from `calculationSources`. */
export function usesOfferedWords(names: readonly string[]): string {
  const list = names.length ? names.join(", ") : "another Workspace";
  return `Calculated from offered numbers. Uses numbers offered by ${list}.`;
}

/** What a Workspace Export says in a calculated Metric's note: the formula is not in the file, so the note says where its numbers came from. */
export function exportedCalculationNote(names: readonly string[]): string {
  return `Calculated from numbers offered by ${names.length ? names.join(", ") : "another Workspace"}.`;
}

/** The source Workspace names behind each of these Metrics of `workspaceId` that reads offered numbers, sorted and listed once. A source whose Offer is withdrawn is no longer named. A Metric with
 * no readable source maps to an empty list (the words then say "another Workspace"). A read that fails throws: nothing is guessed. */
export async function calculationSources(actor: Actor, metrics: readonly Pick<Metric, "id">[]): Promise<Map<number, string[]>> {
  // A Guest is refused here, not only by the page: the names are for members of the Workspace.
  if (actor.role === "guest" || (actor as { key?: unknown }).key) throw new Forbidden("Only members of the Workspace see where a calculation takes its numbers from.");
  const workspaceId = actor.workspaceId;
  const out = new Map<number, string[]>();
  // The read below keeps only Metrics that really read offered numbers, so a caller needs no flag of its own (and none is trusted).
  const calculated = metrics;
  if (!calculated.length) return out;
  // The loaders drop `offered_inputs` from the Metric, so it is read here, for this Workspace's own Metrics only.
  const stored = await db().from("metrics").select("id, offered_inputs").eq("workspace_id", workspaceId).eq("uses_offered_inputs", true).in("id", calculated.map((m) => m.id));
  if (stored.error) throw new Error("The numbers this Metric reads could not be looked up.");
  const entries = new Map((stored.data ?? []).map((m) => [m.id as number, (Array.isArray(m.offered_inputs) ? (m.offered_inputs as { offer?: unknown }[]) : []).map((e) => e.offer).filter((o): o is string => typeof o === "string")]));
  const offerIdsOf = (m: Pick<Metric, "id">) => entries.get(m.id) ?? [];
  const ids = [...new Set(calculated.flatMap(offerIdsOf))];
  const offers = ids.length ? await db().from("offers").select("id, source_workspace_id").eq("target_workspace_id", workspaceId).is("withdrawn_at", null).in("id", ids) : { data: [], error: null };
  if (offers.error) throw new Error("The numbers this Metric reads could not be looked up.");
  const sourceOf = new Map((offers.data ?? []).map((o) => [o.id as string, o.source_workspace_id as string]));
  const sources = [...new Set(sourceOf.values())];
  const named = sources.length ? await workspaceRows(sources) : new Map();
  for (const m of calculated) {
    const names = offerIdsOf(m).map((o) => sourceOf.get(o)).map((w) => (w ? String(named.get(w)?.name ?? "").replace(/\s+/g, " ").trim() : "")).filter(Boolean);
    out.set(m.id, [...new Set(names)].sort((a, b) => a.localeCompare(b)).slice(0, MOST_NAMES));
  }
  return out;
}
