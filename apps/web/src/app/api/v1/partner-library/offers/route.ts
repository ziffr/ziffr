// POST /api/v1/partner-library/offers (GLOSSARY: Kit Offer): offers one version of the library to one client. Scope
// partner-kits:send, only a program's own Access Key (never an assistant's): it sends content to another organisation.
// The client accepts or declines it in Ziffr; no route does that.
import { offerLibraryKitWithKey } from "@ziffr/ee-partner-kits";
import { json, jsonBody, sensitiveRoute } from "@/lib/api";
import { OfferLibraryKit, PartnerKitOffer } from "../../schemas";

/** Sends the offer. */
export const POST = sensitiveRoute("partner-kits:send", async (actor, req) => {
  const input = OfferLibraryKit.parse(await jsonBody(req));
  return json(PartnerKitOffer.parse(await offerLibraryKitWithKey(actor, input)), 201);
});
