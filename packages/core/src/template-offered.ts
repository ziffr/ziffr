// A template made from an Offered Metric (GLOSSARY: Offered Metric, Offer, Beyond members, Template, Pack, Slot). Templates and Packs follow the rule of
// exports and View Links: an offered number goes in only while its Offer has Beyond members on. The template keeps no copy and no word of the other
// Workspace; the ids of the Offers it was made from sit in its JSON body (no migration), only so the switch can be read again later. A Pack path that
// meets such a template asks again, so an Offer switched off or withdrawn after the save keeps the template out of a Pack.
import { Refused, type Actor } from "./actor";
import { offeredTiles } from "./offered-dashboards";

/** The key a template body carries, holding the ids of the Offers it was made from. Never sent into a Pack file. */
export const OFFERED_MARK = "offered";

/** What a template made from Offered Metrics adds to its body (nothing when it holds none). */
export const offeredMark = (ids: readonly number[]): { offered?: number[] } => (ids.length ? { [OFFERED_MARK]: [...ids] } : {});

/** The ids a stored template body was made from, or null when it holds no offered number. */
export const offeredIdsOf = (body: unknown): number[] | null => {
  const m = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[OFFERED_MARK] : undefined;
  return Array.isArray(m) ? m.filter((n): n is number => typeof n === "number") : null;
};

/** Whether every one of these Offers is live and has Beyond members on, read as the Workspace's own member (as a Share to a Guest is). */
export async function offersReachBeyond(actor: Pick<Actor, "personId" | "workspaceId">, ids: readonly number[]): Promise<boolean> {
  if (!ids.length) return true;
  const tiles = await offeredTiles({ personId: actor.personId, workspaceId: actor.workspaceId, role: "member" }, [...ids], "beyond", Number.MAX_SAFE_INTEGER);
  return ids.every((n) => tiles?.[n]?.state === "available");
}

/** The one answer for every refusal here; it names no Offer, Metric or Workspace. */
export const OFFERS_STAY_MESSAGE = "This holds numbers that are for the members of this Workspace only, so it cannot be saved as a template or put in a Starter Kit.";

/** Refuses, naming nothing, when one of these Offers does not reach beyond the members: a template or Pack would carry the number past them. */
export async function assertOffersReachBeyond(actor: Pick<Actor, "personId" | "workspaceId">, ids: readonly number[]): Promise<void> {
  if (!(await offersReachBeyond(actor, ids))) throw new Refused(OFFERS_STAY_MESSAGE);
}

/** The rows of `team_templates` a Pack may take: a template made from an offered number stays only while its Offers still reach beyond the members. */
export async function packSafeTemplates<T extends { body?: unknown }>(actor: Pick<Actor, "personId" | "workspaceId">, rows: T[]): Promise<T[]> {
  const kept: T[] = [];
  for (const r of rows) { const ids = offeredIdsOf(r.body); if (!ids || (await offersReachBeyond(actor, ids))) kept.push(r); }
  return kept;
}
