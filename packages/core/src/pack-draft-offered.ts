// Pack Draft (GLOSSARY: Pack, Offered Metric, Offer, Beyond members): the check that a draft's items made from an offered number still may leave the
// members. When an item is taken into a draft, the ids of the Offers it was made from are recorded in the draft's record on the server (never in the
// Pack file, which carries no mark). Whenever the draft is downloaded, previewed for publishing or handed over, those recorded ids are asked again: an
// Offer switched off or withdrawn since refuses the draft until the item is taken out. What the item was taken from is not read, so a source that
// changed, went or is no longer the actor's cannot let an item through. An item that records no Offer is not this check's concern. The answer
// names no Offer, Metric or Workspace.
import { Refused, type Actor } from "./actor";
import { offersReachBeyond } from "./template-offered";
import type { PackDraft } from "./pack-drafts";

/** The keys of the draft's items whose recorded Offers no longer reach beyond the members. Fails closed: an Offer that is not live and on counts as gone. */
export async function itemsWithOffersGone(actor: Actor, draft: PackDraft): Promise<string[]> {
  const gone: string[] = [];
  for (const [key, ids] of Object.entries(draft.offered)) {
    if (ids.length && !(await offersReachBeyond(actor, ids))) gone.push(key);
  }
  return gone;
}

/** Refuses a draft that holds an item whose Offers no longer reach beyond the members, before its file leaves the server. */
export async function assertDraftOffersStay(actor: Actor, draft: PackDraft): Promise<void> {
  if ((await itemsWithOffersGone(actor, draft)).length) throw new Refused("This Starter Kit Draft holds an item made from numbers that are for the members of this Workspace only. Take that item out, then try again.");
}
