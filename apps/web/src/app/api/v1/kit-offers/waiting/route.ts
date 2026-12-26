// GET /api/v1/kit-offers/waiting (GLOSSARY: Kit Offer): the offers waiting in the key's own Workspace, by name, version
// and who offers each. Scope partner-kits:read, for Owners and Admins. Accepting and declining stay in Ziffr.
import { listWaitingKitOffersForKey } from "@ziffr/ee-partner-kits";
import { json, keyRoute } from "@/lib/api";
import { WaitingKitOffers } from "../../schemas";

/** What waits here. */
export const GET = keyRoute("partner-kits:read", async (actor) => json(WaitingKitOffers.parse(await listWaitingKitOffersForKey(actor))));
