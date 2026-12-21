// The cards of Ziffr's own Packs on the Packs page (spec 0052; GLOSSARY: Pack, Preview, Sample Data): the listing with
// a small picture drawn from each Pack's own Sample Data.
// Security: the listing decides who is answered and which Packs (Owners and Admins; nobody by Access Key; Ziffr
// operations for Installation Admins only). A picture is made from the Pack's own public file and is the same for every
// Workspace: nothing of a Workspace is read into it.
import type { Actor } from "./actor";
import { bundledPacks, listIncludedPacks, type IncludedPackListing } from "./included-packs";
import { cardDrawing, type PackCardDrawing } from "./marketplace-drawings";

/** One of Ziffr's own Packs with what its card is drawn from. */
export type IncludedPackCard = IncludedPackListing & { drawing: PackCardDrawing };

// The bundled files never change while the process runs, so each is drawn once.
const drawn = new Map<string, PackCardDrawing>();

/** `listIncludedPacks` with each Pack's card drawing (Owners and Admins); empty for everyone else. */
export async function listIncludedPackCards(actor: Actor): Promise<IncludedPackCard[]> {
  return (await listIncludedPacks(actor)).map((p) => {
    let drawing = drawn.get(p.id);
    if (!drawing) drawn.set(p.id, (drawing = cardDrawing(bundledPacks().get(p.id)!.pack)));
    return { ...p, drawing };
  });
}
