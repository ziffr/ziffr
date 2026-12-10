// Offered Metrics beyond the target's members (GLOSSARY: Offered Metric, Offer, View Link, Guest, Deck; spec 0088 ticket 7, #1996).
// The one place View Links (live and frozen), Snapshot links and Deck shares ask for an offered number. Every read here is audience
// `beyond` (D1): it is given only while the Offer's beyond-members switch is ON and everything else still stands (the maker's
// right, the Workspaces, the Metric), because `readOfferedMetrics` decides, never a copy of its rules. A link is built as its
// owner and says so; the owner being a member never makes the audience `member`.
//
// Sent to someone outside: only what an Offer carries (no Owner's name: `beyond` reads null), keyed by the source Metric's id in
// its own `offered` block, never merged by slug into the Workspace's own Metrics.
import type { Actor } from "./actor";
import { offeredForDeck } from "./offered-copies";
import { offeredTiles, type OfferedTile } from "./offered-dashboards";
import { forOutsiders } from "./outsider-cut";
import { offersAreOn } from "./accepts-offers";
import { readOfferedMetrics } from "./offered-metrics";

const asOwner = (workspaceId: string, ownerId: string): Actor => ({ personId: ownerId, workspaceId, role: "member" });

/** The available offered tiles for these Metric ids, read as `beyond` for the owner of a link in `workspaceId`; at most `allowed`
 * when a live link was made with a list. Undefined when there is none (Offers off, switch off, Offer gone). */
export async function offeredForLink(workspaceId: string, ownerId: string, ids: number[], allowed?: readonly number[]): Promise<Record<number, OfferedTile> | undefined> {
  const wanted = allowed ? ids.filter((i) => allowed.includes(i)) : ids;
  const tiles = await offeredTiles(asOwner(workspaceId, ownerId), wanted, "beyond");
  const out = Object.fromEntries(Object.entries(tiles ?? {}).filter(([, t]) => t.state === "available").map(([id, t]) => [id, forOutsiders(t)]));
  return Object.keys(out).length ? out : undefined;
}

/** How many of these Metric ids are Offered Metrics (not the Workspace's own), for the link-making screen's notice: a count, never a
 * name or a value. Zero while Offers are off, so a Workspace without Offers is told nothing. It reads the Offers through `offeredTiles`
 * (values included) only to count and returns just the number; ids come from one Dashboard's stored Widgets, so the read is bounded. */
export async function offeredPlacedCount(actor: Actor, ids: number[]): Promise<number> {
  if (!(await offersAreOn())) return 0;
  // Only ids that resolve as a live Offer for this person: a deleted own Metric is no foreign number and is not counted.
  // No per-Dashboard limit here: over it, every foreign id would read as `too_many` and a stale one would be counted with the live ones.
  const tiles = await offeredTiles(actor, ids, "member", Number.MAX_SAFE_INTEGER);
  return Object.values(tiles ?? {}).filter((t) => t.state === "available").length;
}

/** What a made Deck's link reads of the Metrics its slides list: the same shape `offeredForDeck` gives, as `beyond`. */
export function offeredDeckForLink(workspaceId: string, ownerId: string, listed: ReadonlySet<number>) {
  return offeredForDeck(asOwner(workspaceId, ownerId), listed, "beyond");
}

/** A frozen link's stored tiles, judged again now (D6): a tile whose Offer no longer stands with the switch on (switched off,
 * withdrawn, its maker lost the right) turns dark, `not_available`, and its stored values are dropped; the link stays for its other
 * tiles. The stored values are served, never a fresh read. */
export async function frozenOffered(workspaceId: string, makerId: string, stored: Record<number, OfferedTile> | undefined): Promise<Record<number, OfferedTile> | undefined> {
  if (!stored) return undefined;
  const ids = Object.entries(stored).filter(([, t]) => t.state === "available").map(([id]) => Number(id)).filter((n) => Number.isSafeInteger(n) && n > 0);
  // The Installation's gate (Offers off) is judged here too: `readOfferedMetrics` does not look at it, so with Offers off every stored
  // tile turns dark, as a switched-off one does.
  const live: Record<number, unknown> = ids.length && (await offersAreOn()) ? await readOfferedMetrics(asOwner(workspaceId, makerId), ids, "beyond").catch(() => ({})) : {};
  const out: Record<number, OfferedTile> = {};
  for (const id of Object.keys(stored).map(Number)) {
    const tile = stored[id];
    out[id] = tile.state === "available" && live[id] ? forOutsiders({ state: "available", metric: tile.metric }) : { state: "not_available" };
  }
  return out;
}
