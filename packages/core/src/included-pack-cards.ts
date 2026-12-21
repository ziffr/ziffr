// The cards of Ziffr's own Packs on the Packs page (spec 0052; GLOSSARY: Pack, Preview, Sample Data): the listing with
// a small picture drawn from each Pack's own Sample Data.
// Security: the listing decides who is answered and which Packs (Owners and Admins; nobody by Access Key; Ziffr
// operations for Installation Admins only). A picture is made from the Pack's own public file and is the same for every
// Workspace but for how its numbers are written: nothing else of a Workspace is read into it.
import type { Actor } from "./actor";
import { compactValue } from "./format";
import { INCLUDED_PACK_ORDER } from "./included-pack-order";
import { bundledPacks, listIncludedPacks, type IncludedPackListing } from "./included-packs";
import { kitThumb, type KitThumb } from "./kit-thumb";
import { numberStyleOf } from "./workspace-settings";

/** One of Ziffr's own Packs with what its card is drawn from. */
export type IncludedPackCard = IncludedPackListing & { line: string | null; thumb: KitThumb };

/** `listIncludedPacks` with each Pack's card picture (Owners and Admins); empty for everyone else. */
export async function listIncludedPackCards(actor: Actor): Promise<IncludedPackCard[]> {
  const listed = await listIncludedPacks(actor);
  if (!listed.length) return [];
  const style = await numberStyleOf(actor.workspaceId);
  const order = [...INCLUDED_PACK_ORDER] as string[];
  return listed.map((p) => {
    const { pack } = bundledPacks().get(p.id)!;
    return { ...p, line: pack.setUp?.line ?? null, thumb: kitThumb(pack, order.indexOf(p.id), (m, v) => compactValue(m, v, style)) };
  });
}
