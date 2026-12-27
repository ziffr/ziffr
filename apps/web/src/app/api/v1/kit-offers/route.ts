// GET and POST /api/v1/kit-offers (spec 0005, ticket T8; GLOSSARY: Kit Offer, Access Key). A repository pushes its Starter Kit to
// its own Workspace with a key of the scope kits:offer, which may do nothing else. Nothing is installed: an Owner or Admin accepts
// the offer in Ziffr. GET lists what became of the offers this key sent.
import { listKeyKitOffers, offerKitWithKey } from "@ziffr/core/kit-offers-by-key";
import { json, jsonBody, sensitiveRoute } from "@/lib/api";
import { KitOffer, KitOfferList, OfferKit } from "../schemas";

/** A pack.json is at most 1 MiB and its flows 2 MiB together; the body wraps them, and as text they are escaped. */
const MAX_BODY = 4.5 * 1024 * 1024;

/** The offers this key sent, newest first. */
export const GET = sensitiveRoute("kits:offer", async (actor) => json(KitOfferList.parse({ items: await listKeyKitOffers(actor) })));

/** Offers a kit. 201 with the offer; 403 where the Workspace has no Kit Tools or the creator may not; 422 for a kit that fails the checks. */
export const POST = sensitiveRoute("kits:offer", async (actor, req) => {
  const body = OfferKit.parse(await jsonBody(req, MAX_BODY));
  return json(KitOffer.parse(await offerKitWithKey(actor, body)), 201);
});
