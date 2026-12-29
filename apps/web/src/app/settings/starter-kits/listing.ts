// The Marketplace's listing of one Starter Kit, for its pages (spec 0143; GLOSSARY: Marketplace, Starter Kit). The core
// refuses anyone who may not ask the Marketplace.
import type { Actor } from "@ziffr/core/actor";
import { findPacks, searchMarketplace, type MarketplaceListing } from "@ziffr/core/marketplace";

/** The newest list first; a kit beyond it is found by its name. Listing it is also what lets its pictures be fetched. */
export async function findListing(actor: Actor, id: string, name: string): Promise<MarketplaceListing | undefined> {
  const newest = await findPacks(actor, "");
  if (!newest.reachable) return undefined;
  return newest.packs.find((p) => p.id === id) ?? (await searchMarketplace(actor, name).catch(() => [])).find((p) => p.id === id);
}
